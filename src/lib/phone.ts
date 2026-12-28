import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';
import type { ExtractedCandidate } from '../types/phone.ts';

const FALLBACK_COUNTRY_NAMES: Record<string, string> = {
  FR: 'France',
  MA: 'Maroc',
  DZ: 'Algérie',
  TN: 'Tunisie',
  BE: 'Belgique',
  CH: 'Suisse',
  CA: 'Canada',
  US: 'États-Unis',
  GB: 'Royaume-Uni',
  DE: 'Allemagne',
  ES: 'Espagne',
  IT: 'Italie',
  PT: 'Portugal',
  NL: 'Pays-Bas',
  LU: 'Luxembourg',
  SN: 'Sénégal',
  CI: "Côte d'Ivoire",
  CM: 'Cameroun',
  GA: 'Gabon',
  ML: 'Mali',
  NE: 'Niger',
  BF: 'Burkina Faso',
  TG: 'Togo',
  BJ: 'Bénin',
  MG: 'Madagascar',
  AE: 'Émirats arabes unis',
  SA: 'Arabie saoudite',
  EG: 'Égypte',
  TR: 'Turquie',
  BR: 'Brésil',
  JP: 'Japon',
  CN: 'Chine',
  UNKNOWN: 'Inconnu',
};

export const DEFAULT_COUNTRY_OPTIONS = [
  { code: 'FR', name: 'France', dialCode: '+33' },
  { code: 'MA', name: 'Maroc', dialCode: '+212' },
  { code: 'DZ', name: 'Algérie', dialCode: '+213' },
  { code: 'TN', name: 'Tunisie', dialCode: '+216' },
  { code: 'BE', name: 'Belgique', dialCode: '+32' },
  { code: 'CH', name: 'Suisse', dialCode: '+41' },
  { code: 'CA', name: 'Canada', dialCode: '+1' },
  { code: 'US', name: 'États-Unis', dialCode: '+1' },
  { code: 'GB', name: 'Royaume-Uni', dialCode: '+44' },
  { code: 'DE', name: 'Allemagne', dialCode: '+49' },
  { code: 'ES', name: 'Espagne', dialCode: '+34' },
  { code: 'IT', name: 'Italie', dialCode: '+39' },
  { code: 'PT', name: 'Portugal', dialCode: '+351' },
  { code: 'SN', name: 'Sénégal', dialCode: '+221' },
  { code: 'CI', name: "Côte d'Ivoire", dialCode: '+225' },
  { code: 'CM', name: 'Cameroun', dialCode: '+237' },
  { code: 'AE', name: 'Émirats arabes unis', dialCode: '+971' },
];

const displayNamesFr = (() => {
  try {
    return typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function'
      ? new Intl.DisplayNames(['fr'], { type: 'region' })
      : null;
  } catch {
    return null;
  }
})();

export function getCountryNameFr(code: string | undefined): string {
  if (!code || code === 'UNKNOWN') return 'Inconnu';
  const upper = code.toUpperCase();
  try {
    const localized = displayNamesFr?.of(upper);
    if (localized && localized !== upper) {
      return localized;
    }
  } catch {
    // Fallback below
  }
  return FALLBACK_COUNTRY_NAMES[upper] || upper;
}

export interface ParsedPhoneResult {
  phoneRaw: string;
  phoneNormalized: string;
  countryCode: string;
  countryName: string;
  dialCode: string;
  isValid: boolean;
  formattedInternational: string;
}

export function analyzePhoneNumber(rawInput: string, defaultCountry: string = 'FR'): ParsedPhoneResult {
  const cleanedRaw = rawInput.trim().replace(/\s+/g, ' ').slice(0, 40);
  // Replace leading 00 with + for international notation
  const candidate = cleanedRaw.startsWith('00') ? `+${cleanedRaw.slice(2)}` : cleanedRaw;
  const fallbackRegion = (defaultCountry && /^[A-Z]{2}$/.test(defaultCountry)
    ? defaultCountry
    : 'FR') as CountryCode;

  const parsed =
    parsePhoneNumberFromString(candidate) ||
    parsePhoneNumberFromString(candidate, fallbackRegion);

  if (parsed) {
    const iso = (parsed.country || 'UNKNOWN').toUpperCase();
    const dialCode = parsed.countryCallingCode ? `+${parsed.countryCallingCode}` : '';
    const isValid = parsed.isValid();
    return {
      phoneRaw: cleanedRaw,
      phoneNormalized: parsed.number,
      countryCode: iso === 'UNKNOWN' ? 'UNKNOWN' : iso,
      countryName: getCountryNameFr(iso),
      dialCode,
      isValid,
      formattedInternational: parsed.formatInternational() || parsed.number,
    };
  }

  // Fallback digits-only normalization when prefix is unknown
  const digitsOnly = cleanedRaw.replace(/[^0-9]/g, '');
  const hasPlus = cleanedRaw.startsWith('+') || rawInput.trim().startsWith('00');
  const normalized = digitsOnly.length >= 4
    ? `${hasPlus ? '+' : ''}${digitsOnly}`.slice(0, 25)
    : '';

  return {
    phoneRaw: cleanedRaw,
    phoneNormalized: normalized,
    countryCode: 'UNKNOWN',
    countryName: 'Inconnu',
    dialCode: '',
    isValid: false,
    formattedInternational: cleanedRaw,
  };
}

export function maskPhoneNumber(phone: string): string {
  const trimmed = phone.trim();
  if (trimmed.length <= 4) return '••••';
  const visibleEnd = trimmed.slice(-2);
  let digitCount = 0;
  const totalDigits = (trimmed.match(/\d/g) || []).length;
  const preserveStart = totalDigits > 8 ? 3 : 2;
  let preservedEndRemaining = 2;

  // Mask interior digits while keeping country code / spaces / separators readable
  const chars = trimmed.split('');
  const result = chars.map((ch, idx) => {
    if (!/\d/.test(ch)) return ch;
    digitCount += 1;
    if (digitCount <= preserveStart) return ch;
    // Check if near the very end
    const remainingDigitsAfter = chars.slice(idx).filter((c) => /\d/.test(c)).length;
    if (remainingDigitsAfter <= preservedEndRemaining) return ch;
    return '•';
  });
  const masked = result.join('');
  return masked.includes('•') ? masked : `•••• ${visibleEnd}`;
}

/**
 * Extracts phone number candidates from raw document text.
 * NEVER attempts to infer gender — gender is always initialized to 'Non renseigné'.
 */
export function extractPhoneCandidatesFromText(
  text: string,
  defaultCountry: string = 'FR'
): ExtractedCandidate[] {
  const pattern = /(?:\+|00)?\d(?:[\s.\-()\/]?\d){5,16}/g;
  const matches = text.match(pattern) || [];
  const seenNormalized = new Set<string>();
  const results: ExtractedCandidate[] = [];

  for (let i = 0; i < matches.length && results.length < 500; i += 1) {
    const raw = matches[i].trim().replace(/^[\s.\-()\/]+|[\s.\-()\/]+$/g, '');
    const digits = raw.replace(/\D/g, '');
    // Ignore short codes, years, dates (like 2026-12-28), or overly long IDs
    if (digits.length < 7 || digits.length > 15) continue;
    if (/^(19|20)\d{2}[\-.\/](0[1-9]|1[0-2])[\-.\/](0[1-9]|[12]\d|3[01])$/.test(raw)) continue;
    if (/^(0[1-9]|[12]\d|3[01])[\-.\/](0[1-9]|1[0-2])[\-.\/](19|20)\d{2}$/.test(raw)) continue;
    // Ignore obvious repeated sequences like 00000000
    if (/^(\d)\1{6,}$/.test(digits)) continue;

    const analysis = analyzePhoneNumber(raw, defaultCountry);
    if (!analysis.phoneNormalized || analysis.phoneNormalized.replace(/\D/g, '').length < 6) {
      continue;
    }

    const isDup = seenNormalized.has(analysis.phoneNormalized);
    seenNormalized.add(analysis.phoneNormalized);

    results.push({
      tempId: `cand-${i}-${digits.slice(-4)}`,
      phoneRaw: analysis.formattedInternational || raw,
      phoneNormalized: analysis.phoneNormalized,
      countryCode: analysis.countryCode,
      countryName: analysis.countryName,
      dialCode: analysis.dialCode,
      isValid: analysis.isValid,
      isDuplicateInFile: isDup,
      gender: 'Non renseigné',
      genderSource: 'Non renseigné',
      status: analysis.isValid ? 'À vérifier' : 'À vérifier',
      notes: '',
    });
  }

  return results;
}
