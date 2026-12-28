import { useMemo, useState, type FormEvent } from 'react';
import {
  Search,
  Download,
  Eye,
  EyeOff,
  Pencil,
  Trash2,
  X,
  RotateCcw,
} from 'lucide-react';
import { analyzePhoneNumber, maskPhoneNumber } from '../lib/phone.ts';
import {
  exportRecordsToExcel,
  exportRecordsToPdf,
  exportRecordsToWord,
} from '../lib/exports.ts';
import type {
  Gender,
  GenderSource,
  PhoneRecord,
  RecordStatus,
} from '../types/phone.ts';

interface RecordsTableViewProps {
  records: PhoneRecord[];
  defaultCountry: string;
  maskNumbers: boolean;
  onToggleMask: () => void;
  onUpdateRecord: (
    record: PhoneRecord,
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
    }
  ) => Promise<void>;
  onDeleteRecord: (recordId: string) => Promise<void>;
}

const STATUS_TEXT_CLASS: Record<RecordStatus, string> = {
  Vérifié: 'text-emerald-700 dark:text-emerald-400',
  'À vérifier': 'text-amber-700 dark:text-amber-400',
  Corrigé: 'text-blue-700 dark:text-blue-400',
};

export function RecordsTableView({
  records,
  defaultCountry,
  maskNumbers,
  onToggleMask,
  onUpdateRecord,
  onDeleteRecord,
}: RecordsTableViewProps) {
  const [search, setSearch] = useState('');
  const [countryFilter, setCountryFilter] = useState('ALL');
  const [genderFilter, setGenderFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [exportOpen, setExportOpen] = useState(false);
  const [exportingWord, setExportingWord] = useState(false);

  const [editing, setEditing] = useState<PhoneRecord | null>(null);
  const [editPhone, setEditPhone] = useState('');
  const [editGender, setEditGender] = useState<Gender>('Non renseigné');
  const [editGenderSource, setEditGenderSource] = useState<GenderSource>('Non renseigné');
  const [editStatus, setEditStatus] = useState<RecordStatus>('Vérifié');
  const [editNotes, setEditNotes] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [pendingDelete, setPendingDelete] = useState<PhoneRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const countryOptions = useMemo(() => {
    const names = Array.from(new Set(records.map((r) => r.countryName))).sort((a, b) =>
      a.localeCompare(b, 'fr')
    );
    return names;
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (countryFilter !== 'ALL' && r.countryName !== countryFilter) return false;
      if (genderFilter !== 'ALL' && r.gender !== genderFilter) return false;
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (sourceFilter !== 'ALL' && r.sourceType !== sourceFilter) return false;
      if (q) {
        const haystack = `${r.phoneRaw} ${r.phoneNormalized} ${r.countryName} ${r.dialCode} ${r.sourceName} ${r.notes}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [records, search, countryFilter, genderFilter, statusFilter, sourceFilter]);

  const hasActiveFilters =
    Boolean(search.trim()) ||
    countryFilter !== 'ALL' ||
    genderFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    sourceFilter !== 'ALL';

  const resetFilters = () => {
    setSearch('');
    setCountryFilter('ALL');
    setGenderFilter('ALL');
    setStatusFilter('ALL');
    setSourceFilter('ALL');
  };

  const openEdit = (record: PhoneRecord) => {
    setEditing(record);
    setEditPhone(record.phoneRaw);
    setEditGender(record.gender);
    setEditGenderSource(record.genderSource);
    setEditStatus(record.status);
    setEditNotes(record.notes);
    setEditError(null);
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setEditError(null);

    const parsed = analyzePhoneNumber(editPhone, defaultCountry);
    if (!parsed.phoneNormalized || parsed.phoneNormalized.replace(/\D/g, '').length < 6) {
      setEditError('Veuillez saisir un numéro de téléphone valide.');
      return;
    }

    const dup = records.some(
      (r) => r.id !== editing.id && r.phoneNormalized === parsed.phoneNormalized
    );
    if (dup) {
      setEditError('Un autre enregistrement utilise déjà ce numéro normalisé.');
      return;
    }

    setSavingEdit(true);
    try {
      await onUpdateRecord(editing, {
        phoneRaw: parsed.formattedInternational || parsed.phoneRaw,
        phoneNormalized: parsed.phoneNormalized,
        countryCode: parsed.countryCode,
        countryName: parsed.countryName,
        dialCode: parsed.dialCode,
        gender: editGender,
        genderSource:
          editGender === 'Non renseigné'
            ? 'Non renseigné'
            : editGenderSource === 'Source vérifiée'
            ? 'Source vérifiée'
            : 'Saisie utilisateur',
        status: editStatus,
        notes: editNotes.trim(),
      });
      setEditing(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Erreur lors de la mise à jour.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await onDeleteRecord(pendingDelete.id);
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleExportWord = async () => {
    setExportOpen(false);
    setExportingWord(true);
    try {
      await exportRecordsToWord(filteredRecords, maskNumbers);
    } finally {
      setExportingWord(false);
    }
  };

  const editPreview = editPhone.trim()
    ? analyzePhoneNumber(editPhone, defaultCountry)
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Base des numéros
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 tabular-nums">
            {filteredRecords.length} résultat(s) affiché(s) sur {records.length} enregistré(s).
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onToggleMask}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            {maskNumbers ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            {maskNumbers ? 'Afficher' : 'Masquer'}
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setExportOpen((v) => !v)}
              disabled={filteredRecords.length === 0 || exportingWord}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              {exportingWord ? 'Export…' : 'Exporter'}
            </button>

            {exportOpen && (
              <>
                <div
                  className="fixed inset-0 z-20"
                  onClick={() => setExportOpen(false)}
                  aria-hidden="true"
                />
                <div className="absolute right-0 mt-2 w-48 z-30 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg py-1">
                  <button
                    type="button"
                    onClick={() => {
                      setExportOpen(false);
                      exportRecordsToExcel(filteredRecords, maskNumbers);
                    }}
                    className="w-full text-left px-4 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Excel (.xlsx)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExportOpen(false);
                      exportRecordsToPdf(filteredRecords, maskNumbers);
                    }}
                    className="w-full text-left px-4 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    PDF (.pdf)
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportWord()}
                    className="w-full text-left px-4 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Word (.docx)
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Filters toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col xl:flex-row gap-3">
        <div className="relative flex-1 min-w-56">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un numéro, un pays, un fichier…"
            className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
            aria-label="Filtrer par pays"
            className="px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">Tous les pays</option>
            {countryOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={genderFilter}
            onChange={(e) => setGenderFilter(e.target.value)}
            aria-label="Filtrer par genre"
            className="px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">Tous les genres</option>
            <option value="Homme">Homme</option>
            <option value="Femme">Femme</option>
            <option value="Non renseigné">Non renseigné</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filtrer par statut"
            className="px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">Tous les statuts</option>
            <option value="Vérifié">Vérifié</option>
            <option value="À vérifier">À vérifier</option>
            <option value="Corrigé">Corrigé</option>
          </select>

          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            aria-label="Filtrer par source"
            className="px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">Toutes sources</option>
            <option value="Manuel">Manuel</option>
            <option value="PDF">PDF</option>
            <option value="Word">Word</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Réinitialiser
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filteredRecords.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              {records.length === 0
                ? 'Aucun numéro enregistré dans votre base.'
                : 'Aucun résultat ne correspond aux filtres sélectionnés.'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="mt-3 text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                Réinitialiser les filtres
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/40">
                  <th className="py-3 px-6">Numéro de téléphone</th>
                  <th className="py-3 px-4">Pays</th>
                  <th className="py-3 px-4">Genre renseigné</th>
                  <th className="py-3 px-4">Statut</th>
                  <th className="py-3 px-4">Source</th>
                  <th className="py-3 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {filteredRecords.map((r) => (
                  <tr
                    key={r.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/35 transition-colors"
                  >
                    <td className="py-3 px-6 whitespace-nowrap">
                      <p className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {maskNumbers ? maskPhoneNumber(r.phoneRaw) : r.phoneRaw}
                      </p>
                      {r.notes && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-52">
                          {r.notes}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="text-slate-900 dark:text-slate-100">{r.countryName}</span>
                      <span className="ml-1.5 text-xs font-mono text-slate-500 dark:text-slate-400">
                        {r.countryCode}
                        {r.dialCode ? ` · ${r.dialCode}` : ''}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="text-slate-900 dark:text-slate-100">{r.gender}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {r.genderSource}
                      </p>
                    </td>
                    <td className={`py-3 px-4 whitespace-nowrap text-xs font-medium ${STATUS_TEXT_CLASS[r.status]}`}>
                      {r.status}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-600 dark:text-slate-400">
                      {r.sourceType === 'Manuel'
                        ? 'Saisie manuelle'
                        : `${r.sourceType} · ${r.sourceName}`}
                    </td>
                    <td className="py-3 px-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(r)}
                          aria-label={`Modifier ${r.phoneRaw}`}
                          className="inline-flex items-center justify-center w-8 h-8 rounded-md text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDelete(r)}
                          aria-label={`Supprimer ${r.phoneRaw}`}
                          className="inline-flex items-center justify-center w-8 h-8 rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Edit Modal */}
      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-modal-title"
        >
          <form
            onSubmit={(e) => void handleSaveEdit(e)}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2
                id="edit-modal-title"
                className="text-lg font-semibold text-slate-900 dark:text-slate-100"
              >
                Modifier l’entrée
              </h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                aria-label="Fermer"
                className="w-8 h-8 inline-flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Numéro de téléphone
              </label>
              <input
                type="tel"
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                maxLength={40}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              {editPreview && (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Pays détecté : {editPreview.countryName}{' '}
                  {editPreview.dialCode ? `(${editPreview.dialCode})` : ''}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Genre
                </label>
                <select
                  value={editGender}
                  onChange={(e) => {
                    const next = e.target.value as Gender;
                    setEditGender(next);
                    if (next === 'Non renseigné') setEditGenderSource('Non renseigné');
                    else if (editGenderSource === 'Non renseigné') {
                      setEditGenderSource('Saisie utilisateur');
                    }
                  }}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="Non renseigné">Non renseigné</option>
                  <option value="Homme">Homme</option>
                  <option value="Femme">Femme</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Source du genre
                </label>
                <select
                  value={editGenderSource}
                  disabled={editGender === 'Non renseigné'}
                  onChange={(e) => setEditGenderSource(e.target.value as GenderSource)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {editGender === 'Non renseigné' ? (
                    <option value="Non renseigné">Non renseigné</option>
                  ) : (
                    <>
                      <option value="Saisie utilisateur">Saisie utilisateur</option>
                      <option value="Source vérifiée">Source vérifiée</option>
                    </>
                  )}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Statut
                </label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as RecordStatus)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="Vérifié">Vérifié</option>
                  <option value="À vérifier">À vérifier</option>
                  <option value="Corrigé">Corrigé</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Notes
                </label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  maxLength={240}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            {editError && (
              <p className="text-sm text-red-600 dark:text-red-400">{editError}</p>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                disabled={savingEdit}
                className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg"
              >
                {savingEdit ? 'Enregistrement…' : 'Enregistrer'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {pendingDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Supprimer ce numéro ?
            </h2>
            <p className="mt-2 text-sm font-mono text-slate-600 dark:text-slate-400">
              {maskNumbers ? maskPhoneNumber(pendingDelete.phoneRaw) : pendingDelete.phoneRaw}
            </p>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                disabled={deleting}
                className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                disabled={deleting}
                className="px-4 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg"
              >
                {deleting ? 'Suppression…' : 'Supprimer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
