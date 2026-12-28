import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type UserCredential,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const resolvedConfig = {
  ...firebaseConfig,
  // Optional override for Vercel custom domains using a same-origin /__/auth proxy
  authDomain:
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_FIREBASE_AUTH_DOMAIN) ||
    firebaseConfig.authDomain,
};

const app = getApps().length ? getApp() : initializeApp(resolvedConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export function isEmbeddedInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

let persistenceReady: Promise<void> | null = null;

function ensureAuthPersistence(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (!persistenceReady) {
    persistenceReady = setPersistence(auth, browserLocalPersistence).catch(() =>
      setPersistence(auth, browserSessionPersistence).catch(() => {
        // Keep default memory persistence if storage is blocked (e.g. strict private browsing)
      })
    );
  }
  return persistenceReady;
}

void ensureAuthPersistence();

export interface AuthErrorDetail {
  code: string;
  message: string;
  canTryRedirect: boolean;
}

export function getFirebaseAuthErrorDetail(error: unknown): AuthErrorDetail {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
  const embedded = isEmbeddedInIframe();

  switch (code) {
    case 'auth/unauthorized-domain':
      return {
        code,
        message: `Le domaine « ${hostname || 'actuel'} » n’est pas encore autorisé dans Firebase Authentication (Authentication → Settings → Authorized domains).`,
        canTryRedirect: false,
      };
    case 'auth/unauthorized-continue-uri':
      return {
        code,
        message: `L’URL de retour pour « ${hostname || 'actuel'} » n’est pas autorisée dans Firebase Authentication ou Google OAuth.`,
        canTryRedirect: false,
      };
    case 'auth/popup-blocked':
      return {
        code,
        message:
          'La fenêtre contextuelle Google a été bloquée par votre navigateur. Autorisez les fenêtres contextuelles ou utilisez la redirection.',
        canTryRedirect: !embedded,
      };
    case 'auth/popup-closed-by-user':
      return {
        code,
        message: 'La fenêtre de connexion Google a été fermée avant la fin de l’authentification.',
        canTryRedirect: !embedded,
      };
    case 'auth/cancelled-popup-request':
      return {
        code,
        message: 'Une autre tentative de connexion était déjà en cours. Veuillez réessayer.',
        canTryRedirect: false,
      };
    case 'auth/operation-not-supported-in-this-environment':
      return {
        code,
        message:
          'Ce navigateur ne prend pas en charge la fenêtre contextuelle. Essayez la connexion par redirection.',
        canTryRedirect: !embedded,
      };
    case 'auth/web-storage-unsupported':
      return {
        code,
        message:
          'Le stockage du navigateur est désactivé (mode privé strict ou cookies bloqués). Activez les cookies puis réessayez.',
        canTryRedirect: false,
      };
    case 'auth/network-request-failed':
      return {
        code,
        message: 'Erreur réseau lors de la connexion à Google. Vérifiez votre connexion internet.',
        canTryRedirect: false,
      };
    case 'auth/internal-error':
      return {
        code,
        message:
          'Erreur interne Firebase Authentication. Vérifiez que le domaine actuel est autorisé et que le client Google OAuth accepte son URL de redirection.',
        canTryRedirect: !embedded,
      };
    case 'auth/configuration-not-found':
    case 'auth/operation-not-allowed':
      return {
        code,
        message:
          'Le fournisseur Google n’est pas activé ou la configuration Firebase Authentication est incomplète dans la console.',
        canTryRedirect: false,
      };
    case 'auth/invalid-api-key':
      return {
        code,
        message: 'La clé API Firebase configurée est invalide ou restreinte pour ce domaine.',
        canTryRedirect: false,
      };
    case 'auth/redirect-cancelled-by-user':
    case 'auth/redirect-operation-pending':
      return {
        code,
        message: 'La redirection de connexion Google a été interrompue. Veuillez réessayer.',
        canTryRedirect: !embedded,
      };
    default: {
      const rawMessage =
        error instanceof Error && error.message ? error.message : 'Erreur inconnue.';
      return {
        code: code || 'auth/unknown',
        message: `Échec de la connexion Google (${code || 'inconnu'}). ${rawMessage}`,
        canTryRedirect: !embedded,
      };
    }
  }
}

export async function signInWithGoogle(): Promise<UserCredential | 'redirect'> {
  try {
    // Call signInWithPopup immediately inside the click gesture so Safari/iOS does not block it
    return await signInWithPopup(auth, googleAuthProvider);
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: unknown }).code || '')
        : '';

    const shouldFallbackToRedirect =
      !isEmbeddedInIframe() &&
      (code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment');

    if (shouldFallbackToRedirect) {
      await ensureAuthPersistence();
      await signInWithRedirect(auth, googleAuthProvider);
      return 'redirect';
    }

    throw error;
  }
}

export async function signInWithGoogleRedirect(): Promise<void> {
  await ensureAuthPersistence();
  await signInWithRedirect(auth, googleAuthProvider);
}

export async function consumeGoogleRedirectResult(): Promise<void> {
  await ensureAuthPersistence();
  await getRedirectResult(auth);
}

export const logOut = () => signOut(auth);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Veuillez vérifier votre configuration Firebase.');
    }
  }
}

void testConnection();
