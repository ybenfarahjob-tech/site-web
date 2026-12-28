import type { Gender, GenderSource, RecordStatus, SourceType } from '../types/phone.ts';

// Synchronized verbatim with firebase-blueprint.json constraints
export const FIELD_LIMITS = {
  UID_MAX: 128,
  UID_PATTERN: /^[a-zA-Z0-9_\-]+$/,
  DISPLAY_NAME_MAX: 120,
  EMAIL_MIN: 3,
  EMAIL_MAX: 180,
  PHOTO_URL_MAX: 500,
  COUNTRY_ISO_PATTERN: /^[A-Z]{2}$/,
  COUNTRY_CODE_PATTERN: /^[A-Z]{2,7}$/,
  PHONE_RAW_MIN: 3,
  PHONE_RAW_MAX: 40,
  PHONE_NORMALIZED_MIN: 4,
  PHONE_NORMALIZED_MAX: 25,
  PHONE_NORMALIZED_PATTERN: /^\+?[0-9]{4,20}$/,
  COUNTRY_NAME_MIN: 2,
  COUNTRY_NAME_MAX: 80,
  DIAL_CODE_MAX: 10,
  DIAL_CODE_PATTERN: /^(\+[0-9]{1,5})?$/,
  SOURCE_NAME_MIN: 1,
  SOURCE_NAME_MAX: 120,
  NOTES_MAX: 240,
  IMPORT_FILE_NAME_MAX: 160,
  IMPORT_COUNT_MAX: 5000,
};

export const VALID_GENDERS: Gender[] = ['Homme', 'Femme', 'Non renseigné'];
export const VALID_GENDER_SOURCES: GenderSource[] = [
  'Non renseigné',
  'Saisie utilisateur',
  'Source vérifiée',
];
export const VALID_STATUSES: RecordStatus[] = ['Vérifié', 'À vérifier', 'Corrigé'];
export const VALID_SOURCE_TYPES: SourceType[] = ['Manuel', 'PDF', 'Word'];

export function normalizeGenderPair(
  gender: Gender,
  preferredSource?: GenderSource
): { gender: Gender; genderSource: GenderSource } {
  if (gender === 'Non renseigné') {
    return { gender: 'Non renseigné', genderSource: 'Non renseigné' };
  }
  const source: GenderSource =
    preferredSource === 'Source vérifiée' ? 'Source vérifiée' : 'Saisie utilisateur';
  return { gender, genderSource: source };
}

export function sanitizeText(value: string, maxLength: number): string {
  return value.trim().replace(/[\u0000-\u001F\u007F]/g, '').slice(0, maxLength);
}

export function validatePhoneRecordPayload(input: {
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
}): string | null {
  if (
    input.phoneRaw.length < FIELD_LIMITS.PHONE_RAW_MIN ||
    input.phoneRaw.length > FIELD_LIMITS.PHONE_RAW_MAX
  ) {
    return 'Le numéro de téléphone doit contenir entre 3 et 40 caractères.';
  }
  if (
    input.phoneNormalized.length < FIELD_LIMITS.PHONE_NORMALIZED_MIN ||
    input.phoneNormalized.length > FIELD_LIMITS.PHONE_NORMALIZED_MAX ||
    !FIELD_LIMITS.PHONE_NORMALIZED_PATTERN.test(input.phoneNormalized)
  ) {
    return 'Le format du numéro normalisé est invalide.';
  }
  if (!FIELD_LIMITS.COUNTRY_CODE_PATTERN.test(input.countryCode)) {
    return 'Le code pays est invalide.';
  }
  if (
    input.countryName.length < FIELD_LIMITS.COUNTRY_NAME_MIN ||
    input.countryName.length > FIELD_LIMITS.COUNTRY_NAME_MAX
  ) {
    return 'Le nom du pays est invalide.';
  }
  if (
    input.dialCode.length > FIELD_LIMITS.DIAL_CODE_MAX ||
    !FIELD_LIMITS.DIAL_CODE_PATTERN.test(input.dialCode)
  ) {
    return "L'indicatif téléphonique est invalide.";
  }
  if (!VALID_GENDERS.includes(input.gender)) {
    return 'Genre sélectionné invalide.';
  }
  if (input.gender === 'Non renseigné' && input.genderSource !== 'Non renseigné') {
    return "La source du genre doit être « Non renseigné » lorsque le genre n'est pas saisi.";
  }
  if (
    (input.gender === 'Homme' || input.gender === 'Femme') &&
    input.genderSource === 'Non renseigné'
  ) {
    return 'Veuillez indiquer une source valide pour le genre renseigné.';
  }
  if (!VALID_STATUSES.includes(input.status)) {
    return 'Statut de traitement invalide.';
  }
  if (!VALID_SOURCE_TYPES.includes(input.sourceType)) {
    return 'Source invalide.';
  }
  if (
    input.sourceName.length < FIELD_LIMITS.SOURCE_NAME_MIN ||
    input.sourceName.length > FIELD_LIMITS.SOURCE_NAME_MAX
  ) {
    return 'Le nom de la source doit contenir entre 1 et 120 caractères.';
  }
  if (input.notes.length > FIELD_LIMITS.NOTES_MAX) {
    return 'Les notes ne peuvent pas dépasser 240 caractères.';
  }
  return null;
}
