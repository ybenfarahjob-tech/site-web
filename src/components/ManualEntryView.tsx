import { useMemo, useState, type FormEvent } from 'react';
import { Check, AlertCircle, PhoneCall } from 'lucide-react';
import { analyzePhoneNumber, DEFAULT_COUNTRY_OPTIONS, maskPhoneNumber } from '../lib/phone.ts';
import type {
  Gender,
  GenderSource,
  PhoneRecord,
  RecordStatus,
} from '../types/phone.ts';
import type { SaveRecordInput } from '../lib/firestore-service.ts';

interface ManualEntryViewProps {
  defaultCountry: string;
  existingRecords: PhoneRecord[];
  maskNumbers: boolean;
  onSaveRecord: (input: SaveRecordInput) => Promise<void>;
}

export function ManualEntryView({
  defaultCountry,
  existingRecords,
  maskNumbers,
  onSaveRecord,
}: ManualEntryViewProps) {
  const [phoneInput, setPhoneInput] = useState('');
  const [fallbackRegion, setFallbackRegion] = useState(defaultCountry || 'FR');
  const [gender, setGender] = useState<Gender>('Non renseigné');
  const [genderSource, setGenderSource] = useState<GenderSource>('Non renseigné');
  const [status, setStatus] = useState<RecordStatus>('Vérifié');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const analysis = useMemo(
    () => (phoneInput.trim() ? analyzePhoneNumber(phoneInput, fallbackRegion) : null),
    [phoneInput, fallbackRegion]
  );

  const isDuplicate = useMemo(() => {
    if (!analysis?.phoneNormalized) return false;
    return existingRecords.some((r) => r.phoneNormalized === analysis.phoneNormalized);
  }, [analysis, existingRecords]);

  const recentManual = useMemo(
    () => existingRecords.filter((r) => r.sourceType === 'Manuel').slice(0, 6),
    [existingRecords]
  );

  const handleGenderChange = (next: Gender) => {
    setGender(next);
    if (next === 'Non renseigné') {
      setGenderSource('Non renseigné');
    } else if (genderSource === 'Non renseigné') {
      setGenderSource('Saisie utilisateur');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!analysis || !analysis.phoneNormalized || analysis.phoneNormalized.replace(/\D/g, '').length < 6) {
      setError('Veuillez saisir un numéro de téléphone valide (au moins 6 chiffres).');
      return;
    }

    if (isDuplicate) {
      setError('Ce numéro existe déjà dans votre base (doublon bloqué).');
      return;
    }

    setSubmitting(true);
    try {
      await onSaveRecord({
        phoneRaw: analysis.formattedInternational || analysis.phoneRaw,
        phoneNormalized: analysis.phoneNormalized,
        countryCode: analysis.countryCode,
        countryName: analysis.countryName,
        dialCode: analysis.dialCode,
        gender,
        genderSource: gender === 'Non renseigné' ? 'Non renseigné' : genderSource,
        status,
        sourceType: 'Manuel',
        sourceName: 'Saisie manuelle',
        notes: notes.trim(),
      });
      setPhoneInput('');
      setGender('Non renseigné');
      setGenderSource('Non renseigné');
      setStatus('Vérifié');
      setNotes('');
      setSuccess('Numéro enregistré avec succès.');
      setTimeout(() => setSuccess(null), 3500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’enregistrement.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Saisie manuelle
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Ajoutez un numéro individuel, vérifiez le pays détecté automatiquement et renseignez le
          genre uniquement s’il est connu ou vérifié.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label
                htmlFor="manual-phone"
                className="block text-sm font-medium text-slate-900 dark:text-slate-100 mb-1.5"
              >
                Numéro de téléphone
              </label>
              <input
                id="manual-phone"
                type="tel"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="+33 6 12 34 56 78"
                maxLength={40}
                className="w-full px-3.5 py-2.5 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label
                htmlFor="manual-region"
                className="block text-sm font-medium text-slate-900 dark:text-slate-100 mb-1.5"
              >
                Pays local par défaut
              </label>
              <select
                id="manual-region"
                value={fallbackRegion}
                onChange={(e) => setFallbackRegion(e.target.value)}
                className="w-full px-3 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {DEFAULT_COUNTRY_OPTIONS.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name} ({c.dialCode})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Live Detection Summary */}
          <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Détection en direct
                </p>
                {analysis ? (
                  <p className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">
                    {analysis.countryName}
                    {analysis.dialCode ? (
                      <span className="ml-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                        {analysis.countryCode} · {analysis.dialCode}
                      </span>
                    ) : null}
                  </p>
                ) : (
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    Saisissez un numéro pour identifier automatiquement le pays.
                  </p>
                )}
              </div>
              {analysis && (
                <div className="text-xs font-medium">
                  {isDuplicate ? (
                    <span className="text-amber-700 dark:text-amber-400">
                      Doublon déjà présent
                    </span>
                  ) : analysis.isValid ? (
                    <span className="text-emerald-700 dark:text-emerald-400">
                      Format international valide
                    </span>
                  ) : (
                    <span className="text-amber-700 dark:text-amber-400">
                      Format à vérifier
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Explicit Gender Selection */}
          <div className="space-y-3">
            <div>
              <span className="block text-sm font-medium text-slate-900 dark:text-slate-100">
                Genre (sélection manuelle)
              </span>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Le genre n’est jamais déduit automatiquement du numéro de téléphone.
              </p>
            </div>
            <div className="inline-flex flex-wrap gap-1 p-1 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
              {(['Non renseigné', 'Homme', 'Femme'] as Gender[]).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => handleGenderChange(opt)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    gender === opt
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>

            {gender !== 'Non renseigné' && (
              <div className="pt-1">
                <label
                  htmlFor="manual-gender-source"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Origine de l’information de genre
                </label>
                <select
                  id="manual-gender-source"
                  value={genderSource}
                  onChange={(e) => setGenderSource(e.target.value as GenderSource)}
                  className="w-full sm:w-64 px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="Saisie utilisateur">Saisie utilisateur</option>
                  <option value="Source vérifiée">Source vérifiée / autorisée</option>
                </select>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="manual-status"
                className="block text-sm font-medium text-slate-900 dark:text-slate-100 mb-1.5"
              >
                Statut de traitement
              </label>
              <select
                id="manual-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as RecordStatus)}
                className="w-full px-3 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="Vérifié">Vérifié</option>
                <option value="À vérifier">À vérifier</option>
                <option value="Corrigé">Corrigé</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="manual-notes"
                className="block text-sm font-medium text-slate-900 dark:text-slate-100 mb-1.5"
              >
                Notes (optionnel)
              </label>
              <input
                id="manual-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={240}
                placeholder="Ex. Contact validé par formulaire"
                className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-sm text-red-700 dark:text-red-300">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="flex items-center gap-2 p-3 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-sm text-emerald-700 dark:text-emerald-300">
              <Check className="w-4 h-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          <div className="flex items-center justify-end pt-2">
            <button
              type="submit"
              disabled={submitting || !phoneInput.trim() || isDuplicate}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <PhoneCall className="w-4 h-4" />
              {submitting ? 'Enregistrement…' : 'Enregistrer le numéro'}
            </button>
          </div>
        </form>

        <aside className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Dernières saisies manuelles
            </h2>
          </div>
          {recentManual.length === 0 ? (
            <p className="p-6 text-sm text-slate-500 dark:text-slate-400">
              Aucun numéro saisi manuellement pour le moment.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentManual.map((item) => (
                <li
                  key={item.id}
                  className="px-6 py-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="font-mono tabular-nums text-sm text-slate-900 dark:text-slate-100 truncate">
                      {maskNumbers ? maskPhoneNumber(item.phoneRaw) : item.phoneRaw}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {item.countryName} · {item.gender}
                    </p>
                  </div>
                  <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {item.status}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}
