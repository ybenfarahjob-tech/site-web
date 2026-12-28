import { useState } from 'react';
import { Eye, EyeOff, Trash2, Check } from 'lucide-react';
import { DEFAULT_COUNTRY_OPTIONS } from '../lib/phone.ts';
import type { UserProfile } from '../types/phone.ts';

interface PrivacyViewProps {
  profile: UserProfile;
  recordCount: number;
  importCount: number;
  maskNumbers: boolean;
  onToggleMask: (next: boolean) => Promise<void>;
  onChangeDefaultCountry: (code: string) => Promise<void>;
  onDeleteAll: () => Promise<void>;
}

export function PrivacyView({
  profile,
  recordCount,
  importCount,
  maskNumbers,
  onToggleMask,
  onChangeDefaultCountry,
  onDeleteAll,
}: PrivacyViewProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);

  const showSaved = (msg: string) => {
    setSavedFeedback(msg);
    setTimeout(() => setSavedFeedback(null), 2600);
  };

  const handleMaskSwitch = async () => {
    await onToggleMask(!maskNumbers);
    showSaved('Préférence de masquage mise à jour.');
  };

  const handleCountryChange = async (code: string) => {
    await onChangeDefaultCountry(code);
    showSaved('Pays par défaut enregistré.');
  };

  const handleConfirmDeleteAll = async () => {
    setDeleting(true);
    try {
      await onDeleteAll();
      setConfirmOpen(false);
      showSaved('Toutes vos données ont été supprimées.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-8 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Confidentialité et protection des données
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Gérez vos règles de masquage, vos paramètres régionaux et le cycle de vie de vos
            données personnelles.
          </p>
        </div>
        {savedFeedback && (
          <div className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-400">
            <Check className="w-4 h-4" />
            {savedFeedback}
          </div>
        )}
      </div>

      {/* Principles */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
        <div className="p-6">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            01. Aucune inférence automatique du genre
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Un numéro de téléphone ne révèle jamais le genre d’une personne. Lors de chaque import
            PDF ou Word, le champ genre est systématiquement initialisé à « Non renseigné ». Seule
            une saisie explicite de votre part ou une source autorisée et vérifiée peut définir la
            valeur « Homme » ou « Femme ».
          </p>
        </div>
        <div className="p-6">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            02. Traitement en mémoire des documents
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Les fichiers .pdf et .docx déposés sont lus temporairement en mémoire vive afin
            d’extraire les numéros. Aucun document brut n’est archivé sur le serveur ni dans la base
            de données : seules les métadonnées (nom de fichier, compteurs, date) sont conservées
            dans votre journal privé.
          </p>
        </div>
        <div className="p-6">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            03. Isolation des accès et respect des données personnelles
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Vos numéros sont strictement rattachés à votre compte vérifié ({profile.email}). Des
            règles d’accès côté base empêchent tout autre utilisateur de consulter, lister ou
            modifier vos enregistrements.
          </p>
        </div>
      </section>

      {/* Preferences */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
        <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Masquage partiel des numéros
            </h3>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Affiche par exemple <span className="font-mono">+33 6 •• •• •• 78</span> dans les
              tableaux et dans vos exports PDF, Excel ou Word.
            </p>
          </div>
          <button
            type="button"
            onClick={handleMaskSwitch}
            className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              maskNumbers
                ? 'bg-blue-600 text-white border-blue-600 hover:bg-blue-700'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {maskNumbers ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            {maskNumbers ? 'Masquage actif' : 'Numéros visibles'}
          </button>
        </div>

        <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Pays par défaut pour numéros nationaux
            </h3>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Utilisé uniquement lorsqu’un numéro saisi ou extrait ne comporte pas d’indicatif
              international (+ ou 00).
            </p>
          </div>
          <select
            value={profile.defaultCountry}
            onChange={(e) => void handleCountryChange(e.target.value)}
            className="px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 min-w-52"
          >
            {DEFAULT_COUNTRY_OPTIONS.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name} ({c.dialCode})
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Danger zone */}
      <section className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/60 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-red-700 dark:text-red-400">
            Effacement intégral des données
          </h3>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 tabular-nums">
            Supprime définitivement {recordCount} numéro(s) et {importCount} entrée(s) d’historique
            d’import associés à votre compte.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setConfirmOpen(true)}
          disabled={recordCount === 0 && importCount === 0}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/50 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
        >
          <Trash2 className="w-4 h-4" />
          Tout supprimer
        </button>
      </section>

      {confirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-all-title"
        >
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <h2
              id="delete-all-title"
              className="text-lg font-semibold text-slate-900 dark:text-slate-100"
            >
              Confirmer la suppression définitive
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Cette action supprimera les {recordCount} numéros enregistrés et l’historique de vos
              imports. Elle est irréversible.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                disabled={deleting}
                className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteAll()}
                disabled={deleting}
                className="px-4 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg transition-colors"
              >
                {deleting ? 'Suppression…' : 'Supprimer définitivement'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
