import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Menu, Moon, Sun, Eye, EyeOff, AlertCircle } from 'lucide-react';
import {
  auth,
  consumeGoogleRedirectResult,
  getFirebaseAuthErrorDetail,
  logOut,
  type AuthErrorDetail,
} from './lib/firebase.ts';
import {
  createPhoneRecord,
  deleteAllUserData,
  deletePhoneRecord,
  ensureUserProfile,
  fetchUserImports,
  fetchUserRecords,
  saveImportedBatch,
  seedExampleRecords,
  updatePhoneRecord,
  updateUserPreferences,
  type SaveRecordInput,
} from './lib/firestore-service.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AuthGate } from './components/AuthGate.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { RecordsTableView } from './components/RecordsTableView.tsx';
import { ImportView } from './components/ImportView.tsx';
import { ManualEntryView } from './components/ManualEntryView.tsx';
import { PrivacyView } from './components/PrivacyView.tsx';
import type {
  AppSection,
  Gender,
  GenderSource,
  ImportLog,
  PhoneRecord,
  RecordStatus,
  UserProfile,
} from './types/phone.ts';

const SECTION_LABELS: Record<AppSection, string> = {
  dashboard: 'Tableau de bord',
  records: 'Base des numéros',
  import: 'Import PDF / Word',
  manual: 'Saisie manuelle',
  privacy: 'Confidentialité',
};

function readInitialTheme(): boolean {
  try {
    const stored = localStorage.getItem('numera-theme');
    if (stored === 'dark') return true;
    if (stored === 'light') return false;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  } catch {
    return false;
  }
}

function WorkspaceApp() {
  const [isDark, setIsDark] = useState<boolean>(readInitialTheme);
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  const [activeSection, setActiveSection] = useState<AppSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [records, setRecords] = useState<PhoneRecord[]>([]);
  const [imports, setImports] = useState<ImportLog[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [maskNumbers, setMaskNumbers] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [authRedirectError, setAuthRedirectError] = useState<AuthErrorDetail | null>(null);

  // Sync Tailwind v4 `.dark` class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem('numera-theme', isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  }, [isDark]);

  // Resolve pending redirect sign-in (if any) and listen to Firebase Auth state
  useEffect(() => {
    let active = true;
    consumeGoogleRedirectResult().catch((err) => {
      console.error('Erreur lors du retour de redirection Google:', err);
      if (active) {
        setAuthRedirectError(getFirebaseAuthErrorDetail(err));
      }
    });
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (user) {
        setAuthRedirectError(null);
      }
      setAuthReady(true);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const refreshData = useCallback(async (uid: string) => {
    const [nextRecords, nextImports] = await Promise.all([
      fetchUserRecords(uid),
      fetchUserImports(uid),
    ]);
    setRecords(nextRecords);
    setImports(nextImports);
  }, []);

  // Load profile + private data once authenticated
  useEffect(() => {
    if (!authReady) return;
    if (!firebaseUser) {
      setProfile(null);
      setRecords([]);
      setImports([]);
      return;
    }

    let cancelled = false;
    setLoadingData(true);
    setGlobalError(null);

    (async () => {
      try {
        if (!firebaseUser.emailVerified) {
          if (!cancelled) {
            setGlobalError(
              'Votre adresse e-mail n’est pas encore vérifiée. Veuillez vous connecter avec un compte Google vérifié pour accéder à vos numéros.'
            );
          }
          return;
        }
        await firebaseUser.getIdToken();
        const ensuredProfile = await ensureUserProfile({
          uid: firebaseUser.uid,
          displayName: firebaseUser.displayName,
          email: firebaseUser.email,
          photoURL: firebaseUser.photoURL,
        });
        if (cancelled) return;
        setProfile(ensuredProfile);
        setMaskNumbers(ensuredProfile.maskNumbersByDefault);
        await refreshData(firebaseUser.uid);
      } catch (err) {
        console.error('Erreur de chargement initial:', err);
        if (!cancelled) {
          let detail =
            'Impossible de charger vos données privées pour le moment. Vérifiez votre connexion ou rechargez la page.';
          if (err instanceof Error) {
            try {
              const parsed = JSON.parse(err.message) as { error?: string };
              if (parsed?.error?.toLowerCase().includes('permission')) {
                detail =
                  'Accès refusé à votre espace privé. Déconnectez-vous puis reconnectez-vous avec votre compte Google vérifié.';
              }
            } catch {
              if (err.message.includes('vérifier')) detail = err.message;
            }
          }
          setGlobalError(detail);
        }
      } finally {
        if (!cancelled) setLoadingData(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser, refreshData]);

  const handleToggleTheme = () => setIsDark((prev) => !prev);

  const handleToggleMask = async (nextValue?: boolean) => {
    const target = typeof nextValue === 'boolean' ? nextValue : !maskNumbers;
    setMaskNumbers(target);
    if (firebaseUser) {
      try {
        await updateUserPreferences(firebaseUser.uid, { maskNumbersByDefault: target });
        setProfile((prev) => (prev ? { ...prev, maskNumbersByDefault: target } : prev));
      } catch (err) {
        console.error('Impossible de sauvegarder la préférence de masquage:', err);
      }
    }
  };

  const handleChangeDefaultCountry = async (code: string) => {
    if (!firebaseUser) return;
    await updateUserPreferences(firebaseUser.uid, { defaultCountry: code });
    setProfile((prev) => (prev ? { ...prev, defaultCountry: code } : prev));
  };

  const handleSaveRecord = async (input: SaveRecordInput) => {
    if (!firebaseUser) return;
    await createPhoneRecord(firebaseUser.uid, input);
    await refreshData(firebaseUser.uid);
  };

  const handleSaveBatch = async (
    batchRecords: SaveRecordInput[],
    meta: {
      fileName: string;
      fileType: 'PDF' | 'Word';
      extractedCount: number;
      duplicatesSkipped: number;
    }
  ) => {
    if (!firebaseUser) return;
    await saveImportedBatch(firebaseUser.uid, batchRecords, meta);
    await refreshData(firebaseUser.uid);
  };

  const handleUpdateRecord = async (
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
  ) => {
    if (!firebaseUser) return;
    await updatePhoneRecord(firebaseUser.uid, record.id, updates, {
      sourceType: record.sourceType,
      sourceName: record.sourceName,
    });
    await refreshData(firebaseUser.uid);
  };

  const handleDeleteRecord = async (recordId: string) => {
    if (!firebaseUser) return;
    await deletePhoneRecord(firebaseUser.uid, recordId);
    await refreshData(firebaseUser.uid);
  };

  const handleDeleteAll = async () => {
    if (!firebaseUser) return;
    await deleteAllUserData(firebaseUser.uid);
    await refreshData(firebaseUser.uid);
  };

  const handleLoadExamples = async () => {
    if (!firebaseUser) return;
    setSeeding(true);
    setGlobalError(null);
    try {
      await seedExampleRecords(firebaseUser.uid);
      await refreshData(firebaseUser.uid);
    } catch (err) {
      console.error('Erreur lors du chargement des exemples:', err);
      setGlobalError('Impossible de charger les données d’exemple.');
    } finally {
      setSeeding(false);
    }
  };

  const handleSignOut = async () => {
    await logOut();
    setActiveSection('dashboard');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <p className="text-sm text-slate-500 dark:text-slate-400">Chargement de la session…</p>
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <AuthGate
        isDark={isDark}
        onToggleTheme={handleToggleTheme}
        initialAuthError={authRedirectError}
      />
    );
  }

  const effectiveProfile: UserProfile = profile || {
    uid: firebaseUser.uid,
    displayName: firebaseUser.displayName || '',
    email: firebaseUser.email || '',
    photoURL: firebaseUser.photoURL || '',
    maskNumbersByDefault: maskNumbers,
    defaultCountry: 'FR',
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        user={effectiveProfile}
        totalCount={records.length}
        onSignOut={() => void handleSignOut()}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-16 px-4 sm:px-8 flex items-center justify-between gap-4 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Ouvrir la navigation"
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-slate-500 dark:text-slate-400 hidden sm:inline">
                Espace privé
              </span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
              <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                {SECTION_LABELS[activeSection]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleToggleMask()}
              aria-label={maskNumbers ? 'Afficher les numéros complets' : 'Masquer les numéros'}
              className="inline-flex items-center gap-1.5 px-3 h-9 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              {maskNumbers ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">
                {maskNumbers ? 'Numéros masqués' : 'Masquer'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label={isDark ? 'Passer en mode clair' : 'Passer en mode sombre'}
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">
          {globalError && (
            <div className="mb-6 flex items-start gap-2.5 p-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-sm text-red-700 dark:text-red-300">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{globalError}</span>
            </div>
          )}

          {activeSection === 'dashboard' && (
            <DashboardView
              records={records}
              imports={imports}
              maskNumbers={maskNumbers}
              isDark={isDark}
              loading={loadingData}
              seeding={seeding}
              onNavigate={setActiveSection}
              onLoadExamples={handleLoadExamples}
            />
          )}

          {activeSection === 'records' && (
            <RecordsTableView
              records={records}
              defaultCountry={effectiveProfile.defaultCountry}
              maskNumbers={maskNumbers}
              onToggleMask={() => void handleToggleMask()}
              onUpdateRecord={handleUpdateRecord}
              onDeleteRecord={handleDeleteRecord}
            />
          )}

          {activeSection === 'import' && (
            <ImportView
              defaultCountry={effectiveProfile.defaultCountry}
              existingRecords={records}
              imports={imports}
              onSaveBatch={handleSaveBatch}
            />
          )}

          {activeSection === 'manual' && (
            <ManualEntryView
              defaultCountry={effectiveProfile.defaultCountry}
              existingRecords={records}
              maskNumbers={maskNumbers}
              onSaveRecord={handleSaveRecord}
            />
          )}

          {activeSection === 'privacy' && (
            <PrivacyView
              profile={effectiveProfile}
              recordCount={records.length}
              importCount={imports.length}
              maskNumbers={maskNumbers}
              onToggleMask={(next) => handleToggleMask(next)}
              onChangeDefaultCountry={handleChangeDefaultCountry}
              onDeleteAll={handleDeleteAll}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}
