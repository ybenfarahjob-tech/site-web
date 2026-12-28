import { useEffect, useState } from 'react';
import { Lock, FileSearch, ShieldCheck, Moon, Sun, ArrowRight } from 'lucide-react';
import {
  getFirebaseAuthErrorDetail,
  signInWithGoogle,
  signInWithGoogleRedirect,
  type AuthErrorDetail,
} from '../lib/firebase.ts';

interface AuthGateProps {
  isDark: boolean;
  onToggleTheme: () => void;
  initialAuthError?: AuthErrorDetail | null;
}

export function AuthGate({ isDark, onToggleTheme, initialAuthError = null }: AuthGateProps) {
  const [loading, setLoading] = useState(false);
  const [errorDetail, setErrorDetail] = useState<AuthErrorDetail | null>(initialAuthError);

  useEffect(() => {
    if (initialAuthError) {
      setErrorDetail(initialAuthError);
    }
  }, [initialAuthError]);

  const handleSignIn = async () => {
    setLoading(true);
    setErrorDetail(null);
    try {
      const outcome = await signInWithGoogle();
      if (outcome === 'redirect') {
        return;
      }
    } catch (err) {
      console.error('Erreur de connexion Google:', err);
      setErrorDetail(getFirebaseAuthErrorDetail(err));
    } finally {
      setLoading(false);
    }
  };

  const handleRedirectSignIn = async () => {
    setLoading(true);
    setErrorDetail(null);
    try {
      await signInWithGoogleRedirect();
    } catch (err) {
      console.error('Erreur de redirection Google:', err);
      setErrorDetail(getFirebaseAuthErrorDetail(err));
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="flex items-center justify-between gap-8 px-6 md:px-10 h-16 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <span className="text-lg font-bold tracking-tight whitespace-nowrap shrink-0">
          Numera
        </span>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Passer en mode clair' : 'Passer en mode sombre'}
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center">
            <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
              Plateforme privée d’analyse téléphonique
            </p>
            <h1 className="mt-3 text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-100 [text-wrap:balance]">
              Importez, vérifiez et exportez vos listes de numéros en toute confidentialité.
            </h1>
            <p className="mt-4 text-[15px] leading-relaxed text-slate-600 dark:text-slate-400 max-w-xl">
              Extrayez automatiquement les numéros depuis vos fichiers PDF et Word (.docx),
              détectez le pays via l’indicatif international et centralisez vos résultats dans un
              espace strictement réservé à votre compte.
            </p>

            <div className="mt-8 space-y-4">
              <div className="flex items-start gap-3">
                <FileSearch className="w-4 h-4 mt-1 text-blue-600 dark:text-blue-400 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Extraction documentaire sans stockage de fichiers
                  </p>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Vos documents PDF et Word sont analysés en mémoire uniquement puis immédiatement
                    écartés après extraction.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 mt-1 text-blue-600 dark:text-blue-400 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Aucune inférence automatique du genre
                  </p>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Un numéro de téléphone ne permet jamais de déterminer le genre d’une personne.
                    Cette donnée reste toujours saisie manuellement ou issue d’une source vérifiée.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Lock className="w-4 h-4 mt-1 text-blue-600 dark:text-blue-400 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Accès strictement cloisonné par utilisateur
                  </p>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Chaque liste est associée à votre compte vérifié avec masquage optionnel à
                    l’écran et à l’export.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 flex flex-col justify-center">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8">
              <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                Accéder à votre espace
              </h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                Connectez-vous pour importer vos documents, gérer vos numéros et exporter vos
                rapports Excel, PDF et Word.
              </p>

              {errorDetail && (
                <div className="mt-4 p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-sm text-red-700 dark:text-red-300 space-y-1.5">
                  <p>{errorDetail.message}</p>
                  <p className="text-xs font-mono text-red-600/80 dark:text-red-400/80">
                    Code : {errorDetail.code}
                  </p>
                  {errorDetail.canTryRedirect && (
                    <button
                      type="button"
                      onClick={() => void handleRedirectSignIn()}
                      disabled={loading}
                      className="pt-1 text-xs font-medium text-red-800 dark:text-red-200 underline underline-offset-2 hover:opacity-80 disabled:opacity-50"
                    >
                      Essayer la connexion par redirection
                    </button>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={handleSignIn}
                disabled={loading}
                className="mt-6 w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
              >
                {loading ? 'Connexion en cours…' : 'Continuer avec Google'}
                {!loading && <ArrowRight className="w-4 h-4" />}
              </button>

              <p className="mt-5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                En poursuivant, vos données téléphoniques restent privées dans votre espace
                personnel et ne sont jamais partagées avec d’autres utilisateurs.
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
