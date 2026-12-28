import { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { ArrowRight, FileUp, PhoneCall, Sparkles } from 'lucide-react';
import { maskPhoneNumber } from '../lib/phone.ts';
import type { AppSection, ImportLog, PhoneRecord } from '../types/phone.ts';

interface DashboardViewProps {
  records: PhoneRecord[];
  imports: ImportLog[];
  maskNumbers: boolean;
  isDark: boolean;
  loading: boolean;
  seeding: boolean;
  onNavigate: (section: AppSection) => void;
  onLoadExamples: () => Promise<void>;
}

const SOURCE_COLORS = {
  Manuel: '#2563EB',
  PDF: '#0EA5E9',
  Word: '#6366F1',
};

const GENDER_COLORS = {
  Homme: '#2563EB',
  Femme: '#0D9488',
  'Non renseigné': '#94A3B8',
};

export function DashboardView({
  records,
  imports,
  maskNumbers,
  isDark,
  loading,
  seeding,
  onNavigate,
  onLoadExamples,
}: DashboardViewProps) {
  const stats = useMemo(() => {
    const total = records.length;
    const imported = records.filter((r) => r.sourceType === 'PDF' || r.sourceType === 'Word').length;
    const manual = records.filter((r) => r.sourceType === 'Manuel').length;
    const pdfCount = records.filter((r) => r.sourceType === 'PDF').length;
    const wordCount = records.filter((r) => r.sourceType === 'Word').length;
    const countries = new Map<string, number>();
    let men = 0;
    let women = 0;
    let unspecified = 0;

    for (const r of records) {
      countries.set(r.countryName, (countries.get(r.countryName) || 0) + 1);
      if (r.gender === 'Homme') men += 1;
      else if (r.gender === 'Femme') women += 1;
      else unspecified += 1;
    }

    const countryData = Array.from(countries.entries())
      .map(([country, count]) => ({ country, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    const sourceData = [
      { name: 'Manuel', value: manual, color: SOURCE_COLORS.Manuel },
      { name: 'PDF', value: pdfCount, color: SOURCE_COLORS.PDF },
      { name: 'Word', value: wordCount, color: SOURCE_COLORS.Word },
    ].filter((d) => d.value > 0);

    const genderData = [
      { name: 'Homme', value: men, color: GENDER_COLORS.Homme },
      { name: 'Femme', value: women, color: GENDER_COLORS.Femme },
      { name: 'Non renseigné', value: unspecified, color: GENDER_COLORS['Non renseigné'] },
    ];

    return {
      total,
      imported,
      manual,
      countryCount: countries.size,
      countryData,
      sourceData,
      genderData,
      verifiedCount: records.filter((r) => r.status === 'Vérifié').length,
    };
  }, [records]);

  const axisColor = isDark ? '#94A3B8' : '#64748B';
  const gridColor = isDark ? '#1E293B' : '#E2E8F0';
  const tooltipStyle = {
    backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
    borderColor: isDark ? '#334155' : '#E2E8F0',
    borderRadius: '8px',
    color: isDark ? '#F8FAFC' : '#0F172A',
    fontSize: '12px',
    boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-56 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-28 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 h-80 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
          <div className="h-80 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Tableau de bord
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Synthèse en temps réel de vos numéros enregistrés, de leur origine et des pays détectés.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('manual')}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <PhoneCall className="w-4 h-4" />
            Ajouter
          </button>
          <button
            type="button"
            onClick={() => onNavigate('import')}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <FileUp className="w-4 h-4" />
            Importer PDF / Word
          </button>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total des numéros
          </p>
          <p className="mt-2 text-3xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {stats.total}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {stats.verifiedCount} vérifié(s)
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Numéros importés
          </p>
          <p className="mt-2 text-3xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {stats.imported}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {imports.length} document(s) traité(s)
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Saisies manuelles
          </p>
          <p className="mt-2 text-3xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {stats.manual}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {stats.total > 0 ? Math.round((stats.manual / stats.total) * 100) : 0}% de la base
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Pays détectés
          </p>
          <p className="mt-2 text-3xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {stats.countryCount}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Détection par indicatif ITU
          </p>
        </div>
      </div>

      {records.length === 0 ? (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Votre base est prête
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-lg mx-auto">
            Importez un fichier PDF ou Word (.docx) pour extraire automatiquement des numéros,
            saisissez un numéro manuellement ou chargez un jeu d’exemples pour explorer les
            graphiques interactifs.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('import')}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <FileUp className="w-4 h-4" />
              Importer un document
            </button>
            <button
              type="button"
              onClick={() => onNavigate('manual')}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <PhoneCall className="w-4 h-4" />
              Saisie manuelle
            </button>
            <button
              type="button"
              onClick={() => void onLoadExamples()}
              disabled={seeding}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" />
              {seeding ? 'Chargement…' : 'Charger 8 exemples'}
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <section className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
              <div className="flex items-baseline justify-between gap-4 mb-5">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Répartition par pays
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Top {stats.countryData.length} pays détectés à partir de l’indicatif téléphonique
                  </p>
                </div>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={stats.countryData}
                    margin={{ top: 8, right: 12, left: -12, bottom: 20 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                    <XAxis
                      dataKey="country"
                      tick={{ fill: axisColor, fontSize: 12 }}
                      axisLine={{ stroke: gridColor }}
                      tickLine={false}
                      interval={0}
                      angle={stats.countryData.length > 5 ? -20 : 0}
                      textAnchor={stats.countryData.length > 5 ? 'end' : 'middle'}
                      height={48}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fill: axisColor, fontSize: 12 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      cursor={{ fill: isDark ? 'rgba(51,65,85,0.35)' : 'rgba(226,232,240,0.45)' }}
                      formatter={(val: unknown) => [`${val} numéro(s)`, 'Volume']}
                    />
                    <Bar dataKey="count" fill="#2563EB" radius={[6, 6, 0, 0]} maxBarSize={48} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Origine des numéros
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Manuel vs fichiers PDF et Word
                </p>
              </div>
              <div className="h-52 w-full mt-2">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={stats.sourceData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={54}
                      outerRadius={78}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {stats.sourceData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(val: unknown, name: unknown) => [
                        `${val} numéro(s)`,
                        String(name),
                      ]}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-auto pt-3 space-y-2 border-t border-slate-100 dark:border-slate-800">
                {stats.sourceData.map((entry) => (
                  <div
                    key={entry.name}
                    className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300"
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: entry.color }}
                      />
                      {entry.name}
                    </span>
                    <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {entry.value} · {Math.round((entry.value / stats.total) * 100)}%
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Gender distribution + Recent entries */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <section className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Genres renseignés
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Données saisies manuellement ou vérifiées uniquement
              </p>
              <div className="mt-6 space-y-4">
                {stats.genderData.map((item) => {
                  const pct = stats.total > 0 ? Math.round((item.value / stats.total) * 100) : 0;
                  return (
                    <div key={item.name}>
                      <div className="flex items-center justify-between text-sm mb-1.5">
                        <span className="text-slate-700 dark:text-slate-300 font-medium">
                          {item.name}
                        </span>
                        <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                          {item.value} · {pct}%
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${pct}%`, backgroundColor: item.color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Ajouts récents
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Les 5 derniers numéros enregistrés dans votre base
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('records')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  Voir tout
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-6">Numéro</th>
                      <th className="py-3 px-4">Pays</th>
                      <th className="py-3 px-4">Genre</th>
                      <th className="py-3 px-6 text-right">Source</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                    {records.slice(0, 5).map((r) => (
                      <tr
                        key={r.id}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-6 font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {maskNumbers ? maskPhoneNumber(r.phoneRaw) : r.phoneRaw}
                        </td>
                        <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {r.countryName}
                          {r.dialCode ? (
                            <span className="text-slate-400 dark:text-slate-500 font-mono text-xs ml-1.5">
                              {r.dialCode}
                            </span>
                          ) : null}
                        </td>
                        <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {r.gender}
                        </td>
                        <td className="py-3 px-6 text-right text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {r.sourceType === 'Manuel' ? 'Manuel' : `${r.sourceType} · ${r.sourceName}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
