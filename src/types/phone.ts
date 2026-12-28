export type Gender = 'Homme' | 'Femme' | 'Non renseigné';
export type GenderSource = 'Non renseigné' | 'Saisie utilisateur' | 'Source vérifiée';
export type RecordStatus = 'Vérifié' | 'À vérifier' | 'Corrigé';
export type SourceType = 'Manuel' | 'PDF' | 'Word';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  maskNumbersByDefault: boolean;
  defaultCountry: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PhoneRecord {
  id: string;
  ownerId: string;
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
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ImportLog {
  id: string;
  ownerId: string;
  fileName: string;
  fileType: 'PDF' | 'Word';
  extractedCount: number;
  duplicatesSkipped: number;
  savedCount: number;
  createdAtMs: number;
}

export interface ExtractedCandidate {
  tempId: string;
  phoneRaw: string;
  phoneNormalized: string;
  countryCode: string;
  countryName: string;
  dialCode: string;
  isValid: boolean;
  isDuplicateInFile: boolean;
  gender: Gender;
  genderSource: GenderSource;
  status: RecordStatus;
  notes: string;
}

export interface CountryOption {
  code: string;
  name: string;
  dialCode: string;
}

export type AppSection = 'dashboard' | 'records' | 'import' | 'manual' | 'privacy';
