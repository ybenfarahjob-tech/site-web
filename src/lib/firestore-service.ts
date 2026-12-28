import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase.ts';
import type {
  Gender,
  GenderSource,
  ImportLog,
  PhoneRecord,
  RecordStatus,
  SourceType,
  UserProfile,
} from '../types/phone.ts';
import {
  FIELD_LIMITS,
  normalizeGenderPair,
  sanitizeText,
  validatePhoneRecordPayload,
} from './validation.ts';
import { analyzePhoneNumber } from './phone.ts';

const NUMBERS_SUBCOLLECTION = 'numbers';
const LEGACY_RECORDS_SUBCOLLECTION = 'records';
const IMPORTS_SUBCOLLECTION = 'imports';

function toMillis(value: unknown): number {
  if (value && typeof value === 'object' && 'toMillis' in value) {
    const ts = value as Timestamp;
    if (typeof ts.toMillis === 'function') return ts.toMillis();
  }
  return Date.now();
}

async function assertActiveOwner(uid: string): Promise<void> {
  await auth.authStateReady();
  const current = auth.currentUser;
  if (!current) {
    throw new Error('Vous devez être connecté pour accéder à vos données.');
  }
  if (current.uid !== uid) {
    throw new Error('Accès refusé : identifiant utilisateur non concordant.');
  }
  if (!current.emailVerified) {
    throw new Error('Veuillez vérifier votre adresse e-mail avant d’accéder à vos données.');
  }
}

export async function ensureUserProfile(user: {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}): Promise<UserProfile> {
  await assertActiveOwner(user.uid);
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as UserProfile;
      return {
        uid: data.uid,
        displayName: data.displayName || '',
        email: data.email || '',
        photoURL: data.photoURL || '',
        maskNumbersByDefault: Boolean(data.maskNumbersByDefault),
        defaultCountry:
          typeof data.defaultCountry === 'string' &&
          FIELD_LIMITS.COUNTRY_ISO_PATTERN.test(data.defaultCountry)
            ? data.defaultCountry
            : 'FR',
      };
    }

    const profilePayload = {
      uid: user.uid,
      displayName: sanitizeText(user.displayName || '', FIELD_LIMITS.DISPLAY_NAME_MAX),
      email: sanitizeText(user.email || 'utilisateur@inconnu.local', FIELD_LIMITS.EMAIL_MAX),
      photoURL: sanitizeText(user.photoURL || '', FIELD_LIMITS.PHOTO_URL_MAX),
      maskNumbersByDefault: false,
      defaultCountry: 'FR',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profilePayload);
    return {
      uid: profilePayload.uid,
      displayName: profilePayload.displayName,
      email: profilePayload.email,
      photoURL: profilePayload.photoURL,
      maskNumbersByDefault: profilePayload.maskNumbersByDefault,
      defaultCountry: profilePayload.defaultCountry,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

async function ensureParentProfileExists(uid: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || user.uid !== uid) {
    throw new Error('Session utilisateur introuvable.');
  }
  await ensureUserProfile({
    uid: user.uid,
    displayName: user.displayName,
    email: user.email,
    photoURL: user.photoURL,
  });
}

export async function updateUserPreferences(
  uid: string,
  prefs: Partial<Pick<UserProfile, 'maskNumbersByDefault' | 'defaultCountry'>>
): Promise<void> {
  await assertActiveOwner(uid);
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (typeof prefs.maskNumbersByDefault === 'boolean') {
      payload.maskNumbersByDefault = prefs.maskNumbersByDefault;
    }
    if (prefs.defaultCountry && FIELD_LIMITS.COUNTRY_ISO_PATTERN.test(prefs.defaultCountry)) {
      payload.defaultCountry = prefs.defaultCountry;
    }
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function mapDocToPhoneRecord(id: string, d: Record<string, unknown>, uid: string): PhoneRecord {
  return {
    id,
    ownerId: String(d.ownerId || uid),
    phoneRaw: String(d.phoneRaw || ''),
    phoneNormalized: String(d.phoneNormalized || ''),
    countryCode: String(d.countryCode || 'UNKNOWN'),
    countryName: String(d.countryName || 'Inconnu'),
    dialCode: String(d.dialCode || ''),
    gender: (d.gender || 'Non renseigné') as Gender,
    genderSource: (d.genderSource || 'Non renseigné') as GenderSource,
    status: (d.status || 'À vérifier') as RecordStatus,
    sourceType: (d.sourceType || 'Manuel') as SourceType,
    sourceName: String(d.sourceName || 'Saisie manuelle'),
    notes: String(d.notes || ''),
    createdAtMs: toMillis(d.createdAt),
    updatedAtMs: toMillis(d.updatedAt),
  };
}

/**
 * Seamlessly migrates any legacy documents from users/{uid}/records to users/{uid}/numbers
 * without losing existing user data.
 */
async function migrateLegacyRecordsIfAny(
  uid: string,
  existingNumberIds: Set<string>,
  existingNormalized: Set<string>
): Promise<PhoneRecord[]> {
  const legacyPath = `users/${uid}/${LEGACY_RECORDS_SUBCOLLECTION}`;
  let legacySnap;
  try {
    const legacyQuery = query(
      collection(db, 'users', uid, LEGACY_RECORDS_SUBCOLLECTION),
      where('ownerId', '==', uid),
      limit(200)
    );
    legacySnap = await getDocs(legacyQuery);
  } catch {
    // If legacy collection does not exist or cannot be queried, skip silently
    return [];
  }

  if (legacySnap.empty) return [];

  const migrated: PhoneRecord[] = [];
  const batch = writeBatch(db);
  let hasWrites = false;

  for (const legacyDoc of legacySnap.docs) {
    const d = legacyDoc.data() as Record<string, unknown>;
    const normalizedGender = normalizeGenderPair(
      (d.gender as Gender) || 'Non renseigné',
      (d.genderSource as GenderSource) || 'Non renseigné'
    );
    const cleaned = {
      ownerId: uid,
      phoneRaw: sanitizeText(String(d.phoneRaw || ''), FIELD_LIMITS.PHONE_RAW_MAX),
      phoneNormalized: sanitizeText(
        String(d.phoneNormalized || ''),
        FIELD_LIMITS.PHONE_NORMALIZED_MAX
      ),
      countryCode: sanitizeText(String(d.countryCode || 'UNKNOWN').toUpperCase(), 7),
      countryName: sanitizeText(String(d.countryName || 'Inconnu'), FIELD_LIMITS.COUNTRY_NAME_MAX),
      dialCode: sanitizeText(String(d.dialCode || ''), FIELD_LIMITS.DIAL_CODE_MAX),
      gender: normalizedGender.gender,
      genderSource: normalizedGender.genderSource,
      status: (['Vérifié', 'À vérifier', 'Corrigé'].includes(String(d.status))
        ? d.status
        : 'À vérifier') as RecordStatus,
      sourceType: (['Manuel', 'PDF', 'Word'].includes(String(d.sourceType))
        ? d.sourceType
        : 'Manuel') as SourceType,
      sourceName: sanitizeText(String(d.sourceName || 'Saisie manuelle'), FIELD_LIMITS.SOURCE_NAME_MAX),
      notes: sanitizeText(String(d.notes || ''), FIELD_LIMITS.NOTES_MAX),
    };

    const alreadyMigrated =
      existingNumberIds.has(legacyDoc.id) || existingNormalized.has(cleaned.phoneNormalized);

    if (!alreadyMigrated && !validatePhoneRecordPayload(cleaned)) {
      const targetRef = doc(db, 'users', uid, NUMBERS_SUBCOLLECTION, legacyDoc.id);
      batch.set(targetRef, {
        ...cleaned,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      migrated.push({
        id: legacyDoc.id,
        ...cleaned,
        createdAtMs: toMillis(d.createdAt),
        updatedAtMs: toMillis(d.updatedAt),
      });
      existingNumberIds.add(legacyDoc.id);
      existingNormalized.add(cleaned.phoneNormalized);
      hasWrites = true;
    }

    batch.delete(legacyDoc.ref);
    hasWrites = true;
  }

  if (hasWrites) {
    try {
      await batch.commit();
    } catch (error) {
      console.error('Migration des anciens numéros reportée:', legacyPath, error);
      return [];
    }
  }

  return migrated;
}

export async function fetchUserRecords(uid: string): Promise<PhoneRecord[]> {
  await assertActiveOwner(uid);
  const path = `users/${uid}/${NUMBERS_SUBCOLLECTION}`;
  try {
    // Explicit ownerId filter matches `allow list: if isOwner(userId) && resource.data.ownerId == request.auth.uid`
    const q = query(
      collection(db, 'users', uid, NUMBERS_SUBCOLLECTION),
      where('ownerId', '==', uid),
      limit(500)
    );
    const snap = await getDocs(q);
    const records = snap.docs.map((docSnap) =>
      mapDocToPhoneRecord(docSnap.id, docSnap.data() as Record<string, unknown>, uid)
    );

    const existingIds = new Set(records.map((r) => r.id));
    const existingNormalized = new Set(records.map((r) => r.phoneNormalized));
    const migrated = await migrateLegacyRecordsIfAny(uid, existingIds, existingNormalized);

    const combined = [...records, ...migrated];
    combined.sort((a, b) => b.createdAtMs - a.createdAtMs);
    return combined;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchUserImports(uid: string): Promise<ImportLog[]> {
  await assertActiveOwner(uid);
  const path = `users/${uid}/${IMPORTS_SUBCOLLECTION}`;
  try {
    // Explicit ownerId filter matches `allow list: if isOwner(userId) && resource.data.ownerId == request.auth.uid`
    const q = query(
      collection(db, 'users', uid, IMPORTS_SUBCOLLECTION),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    const logs = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        ownerId: String(d.ownerId || uid),
        fileName: String(d.fileName || 'Document'),
        fileType: (d.fileType === 'Word' ? 'Word' : 'PDF') as 'PDF' | 'Word',
        extractedCount: Number(d.extractedCount || 0),
        duplicatesSkipped: Number(d.duplicatesSkipped || 0),
        savedCount: Number(d.savedCount || 0),
        createdAtMs: toMillis(d.createdAt),
      };
    });
    logs.sort((a, b) => b.createdAtMs - a.createdAtMs);
    return logs;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface SaveRecordInput {
  phoneRaw: string;
  phoneNormalized: string;
  countryCode: string;
  countryName: string;
  dialCode: string;
  gender: Gender;
  genderSource: GenderSource;
  status: RecordStatus;
  sourceType: SourceType;
  sourceName: string;
  notes: string;
}

export async function createPhoneRecord(uid: string, input: SaveRecordInput): Promise<PhoneRecord> {
  await assertActiveOwner(uid);
  await ensureParentProfileExists(uid);

  const normalizedGender = normalizeGenderPair(input.gender, input.genderSource);
  const payload = {
    ownerId: uid,
    phoneRaw: sanitizeText(input.phoneRaw, FIELD_LIMITS.PHONE_RAW_MAX),
    phoneNormalized: sanitizeText(input.phoneNormalized, FIELD_LIMITS.PHONE_NORMALIZED_MAX),
    countryCode: sanitizeText(input.countryCode.toUpperCase(), 7),
    countryName: sanitizeText(input.countryName, FIELD_LIMITS.COUNTRY_NAME_MAX),
    dialCode: sanitizeText(input.dialCode, FIELD_LIMITS.DIAL_CODE_MAX),
    gender: normalizedGender.gender,
    genderSource: normalizedGender.genderSource,
    status: input.status,
    sourceType: input.sourceType,
    sourceName: sanitizeText(input.sourceName, FIELD_LIMITS.SOURCE_NAME_MAX),
    notes: sanitizeText(input.notes, FIELD_LIMITS.NOTES_MAX),
  };

  const validationError = validatePhoneRecordPayload(payload);
  if (validationError) {
    throw new Error(validationError);
  }

  const colRef = collection(db, 'users', uid, NUMBERS_SUBCOLLECTION);
  const newDocRef = doc(colRef);
  const path = `users/${uid}/${NUMBERS_SUBCOLLECTION}/${newDocRef.id}`;
  try {
    await setDoc(newDocRef, {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = Date.now();
    return { id: newDocRef.id, ...payload, createdAtMs: now, updatedAtMs: now };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePhoneRecord(
  uid: string,
  numberId: string,
  updates: {
    phoneRaw: string;
    phoneNormalized: string;
    countryCode: string;
    countryName: string;
    dialCode: string;
    gender: Gender;
    genderSource: GenderSource;
    status: RecordStatus;
    notes: string;
  },
  existingSource: { sourceType: SourceType; sourceName: string }
): Promise<void> {
  await assertActiveOwner(uid);
  const normalizedGender = normalizeGenderPair(updates.gender, updates.genderSource);
  const payload = {
    phoneRaw: sanitizeText(updates.phoneRaw, FIELD_LIMITS.PHONE_RAW_MAX),
    phoneNormalized: sanitizeText(updates.phoneNormalized, FIELD_LIMITS.PHONE_NORMALIZED_MAX),
    countryCode: sanitizeText(updates.countryCode.toUpperCase(), 7),
    countryName: sanitizeText(updates.countryName, FIELD_LIMITS.COUNTRY_NAME_MAX),
    dialCode: sanitizeText(updates.dialCode, FIELD_LIMITS.DIAL_CODE_MAX),
    gender: normalizedGender.gender,
    genderSource: normalizedGender.genderSource,
    status: updates.status,
    notes: sanitizeText(updates.notes, FIELD_LIMITS.NOTES_MAX),
  };

  const validationError = validatePhoneRecordPayload({
    ...payload,
    sourceType: existingSource.sourceType,
    sourceName: existingSource.sourceName,
  });
  if (validationError) {
    throw new Error(validationError);
  }

  const path = `users/${uid}/${NUMBERS_SUBCOLLECTION}/${numberId}`;
  try {
    await updateDoc(doc(db, 'users', uid, NUMBERS_SUBCOLLECTION, numberId), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePhoneRecord(uid: string, numberId: string): Promise<void> {
  await assertActiveOwner(uid);
  const path = `users/${uid}/${NUMBERS_SUBCOLLECTION}/${numberId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, NUMBERS_SUBCOLLECTION, numberId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveImportedBatch(
  uid: string,
  records: SaveRecordInput[],
  importMeta: {
    fileName: string;
    fileType: 'PDF' | 'Word';
    extractedCount: number;
    duplicatesSkipped: number;
  }
): Promise<void> {
  await assertActiveOwner(uid);
  await ensureParentProfileExists(uid);

  const path = `users/${uid}/${NUMBERS_SUBCOLLECTION}`;
  try {
    const colRef = collection(db, 'users', uid, NUMBERS_SUBCOLLECTION);
    for (let i = 0; i < records.length; i += 400) {
      const slice = records.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const item of slice) {
        const normalizedGender = normalizeGenderPair(item.gender, item.genderSource);
        const cleaned = {
          ownerId: uid,
          phoneRaw: sanitizeText(item.phoneRaw, FIELD_LIMITS.PHONE_RAW_MAX),
          phoneNormalized: sanitizeText(item.phoneNormalized, FIELD_LIMITS.PHONE_NORMALIZED_MAX),
          countryCode: sanitizeText(item.countryCode.toUpperCase(), 7),
          countryName: sanitizeText(item.countryName, FIELD_LIMITS.COUNTRY_NAME_MAX),
          dialCode: sanitizeText(item.dialCode, FIELD_LIMITS.DIAL_CODE_MAX),
          gender: normalizedGender.gender,
          genderSource: normalizedGender.genderSource,
          status: item.status,
          sourceType: item.sourceType,
          sourceName: sanitizeText(item.sourceName, FIELD_LIMITS.SOURCE_NAME_MAX),
          notes: sanitizeText(item.notes, FIELD_LIMITS.NOTES_MAX),
        };
        const err = validatePhoneRecordPayload(cleaned);
        if (err) throw new Error(err);
        const newRef = doc(colRef);
        batch.set(newRef, {
          ...cleaned,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }

    const importRef = doc(collection(db, 'users', uid, IMPORTS_SUBCOLLECTION));
    const safeExtracted = Math.min(
      Math.max(0, Math.round(importMeta.extractedCount)),
      FIELD_LIMITS.IMPORT_COUNT_MAX
    );
    const safeSaved = Math.min(Math.max(0, records.length), safeExtracted);
    const safeSkipped = Math.min(
      Math.max(0, Math.round(importMeta.duplicatesSkipped)),
      FIELD_LIMITS.IMPORT_COUNT_MAX
    );

    await setDoc(importRef, {
      ownerId: uid,
      fileName: sanitizeText(importMeta.fileName, FIELD_LIMITS.IMPORT_FILE_NAME_MAX) || 'document',
      fileType: importMeta.fileType,
      extractedCount: safeExtracted,
      duplicatesSkipped: safeSkipped,
      savedCount: safeSaved,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAllUserData(uid: string): Promise<void> {
  await assertActiveOwner(uid);
  const path = `users/${uid}`;
  try {
    const [numbersSnap, importsSnap, legacySnap] = await Promise.all([
      getDocs(
        query(collection(db, 'users', uid, NUMBERS_SUBCOLLECTION), where('ownerId', '==', uid), limit(500))
      ),
      getDocs(
        query(collection(db, 'users', uid, IMPORTS_SUBCOLLECTION), where('ownerId', '==', uid), limit(200))
      ),
      getDocs(
        query(
          collection(db, 'users', uid, LEGACY_RECORDS_SUBCOLLECTION),
          where('ownerId', '==', uid),
          limit(500)
        )
      ),
    ]);
    const allDocs = [...numbersSnap.docs, ...importsSnap.docs, ...legacySnap.docs];

    for (let i = 0; i < allDocs.length; i += 400) {
      const batch = writeBatch(db);
      for (const docSnap of allDocs.slice(i, i + 400)) {
        batch.delete(docSnap.ref);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Explicit user-triggered sample loader (<= 8 entries, never runs automatically on mount).
 */
export async function seedExampleRecords(uid: string): Promise<void> {
  await assertActiveOwner(uid);
  await ensureParentProfileExists(uid);

  const examples: Array<{
    phone: string;
    gender: Gender;
    genderSource: GenderSource;
    status: RecordStatus;
    sourceType: SourceType;
    sourceName: string;
    notes: string;
  }> = [
    {
      phone: '+33 6 12 34 56 78',
      gender: 'Femme',
      genderSource: 'Source vérifiée',
      status: 'Vérifié',
      sourceType: 'Manuel',
      sourceName: 'Saisie manuelle',
      notes: 'Contact CRM validé',
    },
    {
      phone: '+212 6 61 23 45 67',
      gender: 'Homme',
      genderSource: 'Saisie utilisateur',
      status: 'Vérifié',
      sourceType: 'PDF',
      sourceName: 'clients_casablanca.pdf',
      notes: '',
    },
    {
      phone: '+32 470 12 34 56',
      gender: 'Non renseigné',
      genderSource: 'Non renseigné',
      status: 'À vérifier',
      sourceType: 'Word',
      sourceName: 'annuaire_bruxelles.docx',
      notes: 'Genre en attente de confirmation',
    },
    {
      phone: '+41 79 123 45 67',
      gender: 'Femme',
      genderSource: 'Source vérifiée',
      status: 'Vérifié',
      sourceType: 'PDF',
      sourceName: 'partenaires_geneve.pdf',
      notes: '',
    },
    {
      phone: '+1 514 555 0192',
      gender: 'Homme',
      genderSource: 'Saisie utilisateur',
      status: 'Corrigé',
      sourceType: 'Word',
      sourceName: 'leads_montreal.docx',
      notes: 'Indicatif normalisé',
    },
    {
      phone: '+213 5 50 12 34 56',
      gender: 'Non renseigné',
      genderSource: 'Non renseigné',
      status: 'À vérifier',
      sourceType: 'PDF',
      sourceName: 'salon_alger.pdf',
      notes: '',
    },
    {
      phone: '+216 98 123 456',
      gender: 'Femme',
      genderSource: 'Saisie utilisateur',
      status: 'Vérifié',
      sourceType: 'Manuel',
      sourceName: 'Saisie manuelle',
      notes: '',
    },
    {
      phone: '+44 7700 900461',
      gender: 'Homme',
      genderSource: 'Source vérifiée',
      status: 'Vérifié',
      sourceType: 'Word',
      sourceName: 'contacts_uk.docx',
      notes: '',
    },
  ];

  const batch = writeBatch(db);
  const colRef = collection(db, 'users', uid, NUMBERS_SUBCOLLECTION);
  for (const ex of examples) {
    const parsed = analyzePhoneNumber(ex.phone, 'FR');
    const cleaned = {
      ownerId: uid,
      phoneRaw: sanitizeText(parsed.formattedInternational || ex.phone, FIELD_LIMITS.PHONE_RAW_MAX),
      phoneNormalized: sanitizeText(parsed.phoneNormalized, FIELD_LIMITS.PHONE_NORMALIZED_MAX),
      countryCode: sanitizeText(parsed.countryCode.toUpperCase(), 7),
      countryName: sanitizeText(parsed.countryName, FIELD_LIMITS.COUNTRY_NAME_MAX),
      dialCode: sanitizeText(parsed.dialCode, FIELD_LIMITS.DIAL_CODE_MAX),
      gender: ex.gender,
      genderSource: ex.genderSource,
      status: ex.status,
      sourceType: ex.sourceType,
      sourceName: sanitizeText(ex.sourceName, FIELD_LIMITS.SOURCE_NAME_MAX),
      notes: sanitizeText(ex.notes, FIELD_LIMITS.NOTES_MAX),
    };
    const err = validatePhoneRecordPayload(cleaned);
    if (err) throw new Error(err);

    const newRef = doc(colRef);
    batch.set(newRef, {
      ...cleaned,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/${NUMBERS_SUBCOLLECTION}`);
  }
}
