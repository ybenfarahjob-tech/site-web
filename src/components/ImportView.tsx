import { useRef, useState, type DragEvent } from 'react';
import {
  FileUp,
  Trash2,
  Check,
  AlertCircle,
  Loader2,
  FileText,
} from 'lucide-react';
import { auth } from '../lib/firebase.ts';
import { analyzePhoneNumber, DEFAULT_COUNTRY_OPTIONS } from '../lib/phone.ts';
import type {
  ExtractedCandidate,
  Gender,
  GenderSource,
  ImportLog,
  PhoneRecord,
  RecordStatus,
} from '../types/phone.ts';
import type { SaveRecordInput } from '../lib/firestore-service.ts';

interface ImportViewProps {
  defaultCountry: string;
  existingRecords: PhoneRecord[];
  imports: ImportLog[];
  onSaveBatch: (
    records: SaveRecordInput[],
    meta: {
      fileName: string;
      fileType: 'PDF' | 'Word';
      extractedCount: number;
      duplicatesSkipped: number;
    }
  ) => Promise<void>;
}

interface ReviewRow extends ExtractedCandidate {
  selected: boolean;
  isDuplicateInDb: boolean;
}

export function ImportView({
  defaultCountry,
  existingRecords,
  imports,
  onSaveBatch,
}: ImportViewProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [region, setRegion] = useState(defaultCountry || 'FR');
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [pendingFile, setPendingFile] = useState<{
    fileName: string;
    fileType: 'PDF' | 'Word';
    extractedCount: number;
  } | null>(null);
  const [rows, setRows] = useState<ReviewRow[]>([]);

  const existingSet = new Set(existingRecords.map((r) => r.phoneNormalized));

  const processFile = async (file: File) => {
    setError(null);
    setSuccess(null);

    const ext = file.name.toLowerCase();
    if (!ext.endsWith('.pdf') && !ext.endsWith('.docx')) {
      setError('Format non pris en charge. Veuillez déposer un fichier .pdf ou .docx.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Ce fichier dépasse la limite maximale de 10 Mo.');
      return;
    }

    const user = auth.currentUser;
    if (!user) {
      setError('Session requise pour analyser un document.');
      return;
    }

    setUploading(true);
    try {
      const token = await user.getIdToken();
      const formData = new FormData();
      formData.append('file', file);
      formData.append('defaultCountry', region);

      const response = await fetch('/api/extract', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });

      const payload = (await response.json()) as {
        error?: string;
        fileName?: string;
        fileType?: 'PDF' | 'Word';
        extractedCount?: number;
        candidates?: ExtractedCandidate[];
      };

      if (!response.ok) {
        throw new Error(payload.error || 'Échec de l’extraction du document.');
      }

      const candidates = payload.candidates || [];
      if (candidates.length === 0) {
        setPendingFile(null);
        setRows([]);
        setError(
          'Aucun numéro de téléphone exploitable n’a été détecté dans ce document.'
        );
        return;
      }

      const enriched: ReviewRow[] = candidates.map((c) => {
        const isDupDb = existingSet.has(c.phoneNormalized);
        return {
          ...c,
          isDuplicateInDb: isDupDb,
          selected: !c.isDuplicateInFile && !isDupDb,
        };
      });

      setPendingFile({
        fileName: payload.fileName || file.name,
        fileType: payload.fileType || (ext.endsWith('.docx') ? 'Word' : 'PDF'),
        extractedCount: candidates.length,
      });
      setRows(enriched);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la lecture du fichier.');
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  };

  const updateRowPhone = (tempId: string, nextRaw: string) => {
    const parsed = analyzePhoneNumber(nextRaw, region);
    setRows((prev) =>
      prev.map((row) =>
        row.tempId === tempId
          ? {
              ...row,
              phoneRaw: nextRaw,
              phoneNormalized: parsed.phoneNormalized,
              countryCode: parsed.countryCode,
              countryName: parsed.countryName,
              dialCode: parsed.dialCode,
              isValid: parsed.isValid,
              isDuplicateInDb: parsed.phoneNormalized ? existingSet.has(parsed.phoneNormalized) : false,
              status: 'Corrigé',
            }
          : row
      )
    );
  };

  const updateRowGender = (tempId: string, gender: Gender) => {
    setRows((prev) =>
      prev.map((row) =>
        row.tempId === tempId
          ? {
              ...row,
              gender,
              genderSource:
                gender === 'Non renseigné'
                  ? 'Non renseigné'
                  : row.genderSource === 'Source vérifiée'
                  ? 'Source vérifiée'
                  : 'Saisie utilisateur',
            }
          : row
      )
    );
  };

  const updateRowGenderSource = (tempId: string, genderSource: GenderSource) => {
    setRows((prev) =>
      prev.map((row) => (row.tempId === tempId ? { ...row, genderSource } : row))
    );
  };

  const updateRowStatus = (tempId: string, status: RecordStatus) => {
    setRows((prev) => prev.map((row) => (row.tempId === tempId ? { ...row, status } : row)));
  };

  const toggleRow = (tempId: string) => {
    setRows((prev) =>
      prev.map((row) => (row.tempId === tempId ? { ...row, selected: !row.selected } : row))
    );
  };

  const removeRow = (tempId: string) => {
    setRows((prev) => prev.filter((row) => row.tempId !== tempId));
  };

  const removeDuplicates = () => {
    const seen = new Set<string>();
    setRows((prev) =>
      prev.filter((row) => {
        if (row.isDuplicateInDb) return false;
        if (seen.has(row.phoneNormalized)) return false;
        seen.add(row.phoneNormalized);
        return true;
      })
    );
  };

  const handleConfirmSave = async () => {
    if (!pendingFile) return;
    setError(null);
    setSuccess(null);

    // Deduplicate final selected rows by phoneNormalized
    const seen = new Set<string>();
    const toSave: SaveRecordInput[] = [];
    let skipped = 0;

    for (const row of rows) {
      if (!row.selected) {
        skipped += 1;
        continue;
      }
      if (!row.phoneNormalized || row.phoneNormalized.replace(/\D/g, '').length < 6) {
        skipped += 1;
        continue;
      }
      if (seen.has(row.phoneNormalized) || existingSet.has(row.phoneNormalized)) {
        skipped += 1;
        continue;
      }
      seen.add(row.phoneNormalized);
      toSave.push({
        phoneRaw: row.phoneRaw.trim().slice(0, 40),
        phoneNormalized: row.phoneNormalized,
        countryCode: row.countryCode,
        countryName: row.countryName,
        dialCode: row.dialCode,
        gender: row.gender,
        genderSource: row.gender === 'Non renseigné' ? 'Non renseigné' : row.genderSource,
        status: row.status,
        sourceType: pendingFile.fileType,
        sourceName: pendingFile.fileName.slice(0, 120),
        notes: row.notes,
      });
    }

    if (toSave.length === 0) {
      setError('Aucun nouveau numéro valide sélectionné à enregistrer.');
      return;
    }

    setSaving(true);
    try {
      await onSaveBatch(toSave, {
        fileName: pendingFile.fileName,
        fileType: pendingFile.fileType,
        extractedCount: pendingFile.extractedCount,
        duplicatesSkipped: skipped,
      });
      setSuccess(
        `${toSave.length} numéro(s) enregistré(s) depuis « ${pendingFile.fileName} » (${skipped} doublon(s) ou ligne(s) ignoré(s)).`
      );
      setPendingFile(null);
      setRows([]);
      if (inputRef.current) inputRef.current.value = '';
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.');
    } finally {
      setSaving(false);
    }
  };

  const selectedCount = rows.filter((r) => r.selected).length;
  const dupCount = rows.filter((r) => r.isDuplicateInFile || r.isDuplicateInDb).length;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Import PDF et Word
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Déposez un fichier .pdf ou .docx : les numéros sont extraits sans doublon et restent
            modifiables avant validation.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <label
            htmlFor="import-region"
            className="text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap"
          >
            Pays par défaut :
          </label>
          <select
            id="import-region"
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            className="px-3 py-1.5 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {DEFAULT_COUNTRY_OPTIONS.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name} ({c.dialCode})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`rounded-xl border border-dashed p-10 text-center transition-colors ${
          isDragging
            ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30'
            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void processFile(file);
          }}
          className="hidden"
          id="file-upload-input"
        />
        <div className="mx-auto w-11 h-11 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-blue-600 dark:text-blue-400">
          {uploading ? <Loader2 className="w-5 h-5 animate-spin" /> : <FileUp className="w-5 h-5" />}
        </div>
        <h2 className="mt-4 text-base font-semibold text-slate-900 dark:text-slate-100">
          {uploading ? 'Analyse du document en cours…' : 'Glissez-déposez un document ici'}
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Formats acceptés : PDF (.pdf) et Word (.docx) · Taille maximale 10 Mo
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Aucun genre n’est inféré automatiquement · Fichier traité en mémoire uniquement
        </p>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
        >
          Choisir un fichier
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 p-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-sm text-red-700 dark:text-red-300">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="flex items-center gap-2.5 p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-sm text-emerald-700 dark:text-emerald-300">
          <Check className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* Review Extracted Rows */}
      {pendingFile && rows.length > 0 && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Vérification avant validation · {pendingFile.fileName}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {rows.length} ligne(s) extraite(s) · {selectedCount} sélectionnée(s) · {dupCount}{' '}
                doublon(s) détecté(s)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {dupCount > 0 && (
                <button
                  type="button"
                  onClick={removeDuplicates}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  Retirer les doublons
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setPendingFile(null);
                  setRows([]);
                }}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmSave()}
                disabled={saving || selectedCount === 0}
                className="inline-flex items-center gap-2 px-4 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <Check className="w-3.5 h-3.5" />
                {saving ? 'Enregistrement…' : `Valider (${selectedCount})`}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/40">
                  <th className="py-3 px-4 w-10">Incl.</th>
                  <th className="py-3 px-4">Numéro (modifiable)</th>
                  <th className="py-3 px-4">Pays détecté</th>
                  <th className="py-3 px-4">Genre (saisie manuelle)</th>
                  <th className="py-3 px-4">Source du genre</th>
                  <th className="py-3 px-4">Statut</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {rows.map((row) => (
                  <tr
                    key={row.tempId}
                    className={
                      row.isDuplicateInDb || row.isDuplicateInFile
                        ? 'bg-amber-50/50 dark:bg-amber-950/15'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/30'
                    }
                  >
                    <td className="py-2.5 px-4">
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onChange={() => toggleRow(row.tempId)}
                        aria-label={`Sélectionner ${row.phoneRaw}`}
                        className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                    </td>
                    <td className="py-2.5 px-4 min-w-48">
                      <input
                        type="text"
                        value={row.phoneRaw}
                        onChange={(e) => updateRowPhone(row.tempId, e.target.value)}
                        className="w-full px-2.5 py-1.5 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                      {(row.isDuplicateInDb || row.isDuplicateInFile) && (
                        <p className="mt-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                          {row.isDuplicateInDb ? 'Déjà présent en base' : 'Doublon dans ce fichier'}
                        </p>
                      )}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span className="text-slate-900 dark:text-slate-100">{row.countryName}</span>
                      {row.dialCode ? (
                        <span className="ml-1.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                          {row.dialCode}
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2.5 px-4">
                      <select
                        value={row.gender}
                        onChange={(e) => updateRowGender(row.tempId, e.target.value as Gender)}
                        className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="Non renseigné">Non renseigné</option>
                        <option value="Homme">Homme</option>
                        <option value="Femme">Femme</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-4">
                      <select
                        value={row.genderSource}
                        disabled={row.gender === 'Non renseigné'}
                        onChange={(e) =>
                          updateRowGenderSource(row.tempId, e.target.value as GenderSource)
                        }
                        className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        {row.gender === 'Non renseigné' ? (
                          <option value="Non renseigné">Non renseigné</option>
                        ) : (
                          <>
                            <option value="Saisie utilisateur">Saisie utilisateur</option>
                            <option value="Source vérifiée">Source vérifiée</option>
                          </>
                        )}
                      </select>
                    </td>
                    <td className="py-2.5 px-4">
                      <select
                        value={row.status}
                        onChange={(e) => updateRowStatus(row.tempId, e.target.value as RecordStatus)}
                        className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="À vérifier">À vérifier</option>
                        <option value="Vérifié">Vérifié</option>
                        <option value="Corrigé">Corrigé</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => removeRow(row.tempId)}
                        aria-label="Supprimer cette ligne"
                        className="inline-flex items-center justify-center w-8 h-8 rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Import History */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Historique des imports
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Métadonnées uniquement — les fichiers originaux ne sont pas conservés.
          </p>
        </div>
        {imports.length === 0 ? (
          <p className="p-6 text-sm text-slate-500 dark:text-slate-400">
            Aucun document importé pour le moment.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-6">Document</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4 text-right">Extraits</th>
                  <th className="py-3 px-4 text-right">Ignorés / Doublons</th>
                  <th className="py-3 px-4 text-right">Enregistrés</th>
                  <th className="py-3 px-6 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {imports.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    <td className="py-3 px-6 text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                      <span className="truncate max-w-xs">{log.fileName}</span>
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400">{log.fileType}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {log.extractedCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {log.duplicatesSkipped}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {log.savedCount}
                    </td>
                    <td className="py-3 px-6 text-right font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {new Date(log.createdAtMs).toLocaleDateString('fr-FR')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
