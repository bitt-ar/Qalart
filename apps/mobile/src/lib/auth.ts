import { Capacitor, registerPlugin } from '@capacitor/core';
import type { AuthSession } from '@qalart/shared';

interface NativeFirebaseUser {
  uid?: string | null;
  email?: string | null;
  displayName?: string | null;
}

interface NativeFirebaseAuthPlugin {
  signInWithGoogle(options?: {
    useCredentialManager?: boolean;
  }): Promise<{ user?: NativeFirebaseUser | null }>;
  getIdToken(options?: { forceRefresh?: boolean }): Promise<{ token?: string }>;
  deleteUser?(): Promise<void>;
  signOut(): Promise<void>;
}

/**
 * Bound strictly to the native Android `@capacitor-firebase/authentication` plugin.
 * Never imports the `firebase/auth` web SDK so WebView OAuth cannot be triggered.
 */
const NativeFirebaseAuth = registerPlugin<NativeFirebaseAuthPlugin>(
  'FirebaseAuthentication',
);

export type NativeGoogleSignInResult =
  | { ok: true; session: AuthSession }
  | { ok: false; code: 'native_only' | 'cancelled' | 'failed'; message: string };

export interface AuthBridge {
  signInWithGoogle(): Promise<NativeGoogleSignInResult>;
  getIdToken(forceRefresh?: boolean): Promise<string | null>;
  deleteUser?(): Promise<void>;
  signOut(): Promise<void>;
}

export const capacitorAuthBridge: AuthBridge = {
  async signInWithGoogle(): Promise<NativeGoogleSignInResult> {
    if (!Capacitor.isNativePlatform()) {
      return {
        ok: false,
        code: 'native_only',
        message: 'Native Google Sign-In requires the Qalart Android app.',
      };
    }

    try {
      let signIn: { user?: NativeFirebaseUser | null };
      try {
        signIn = await NativeFirebaseAuth.signInWithGoogle({
          useCredentialManager: true,
        });
      } catch (credError) {
        const credText =
          credError instanceof Error ? credError.message : String(credError);
        // Credential Manager throws NoCredentialException ("No credentials available")
        // when the device has no Google account signed in yet or no eligible credential.
        // Fall back to legacy GoogleSignInClient so the user can add/select an account.
        if (/no credentials? available|NoCredentialException|28433/i.test(credText)) {
          signIn = await NativeFirebaseAuth.signInWithGoogle({
            useCredentialManager: false,
          });
        } else {
          throw credError;
        }
      }
      const user = signIn.user;
      if (!user?.uid) {
        return {
          ok: false,
          code: 'failed',
          message: 'No user account returned from Google Sign-In.',
        };
      }
      const tokenRes = await NativeFirebaseAuth.getIdToken({ forceRefresh: false });
      if (!tokenRes.token) {
        return {
          ok: false,
          code: 'failed',
          message: 'Could not retrieve Firebase ID token.',
        };
      }
      return {
        ok: true,
        session: {
          idToken: tokenRes.token,
          uid: user.uid,
          email: user.email ?? null,
          displayName: user.displayName ?? null,
        },
      };
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      if (/cancel/i.test(text)) {
        return { ok: false, code: 'cancelled', message: text };
      }
      return { ok: false, code: 'failed', message: text };
    }
  },

  async getIdToken(forceRefresh = false): Promise<string | null> {
    if (!Capacitor.isNativePlatform()) return null;
    try {
      const res = await NativeFirebaseAuth.getIdToken({ forceRefresh });
      return res.token ?? null;
    } catch {
      return null;
    }
  },

  async deleteUser(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    await NativeFirebaseAuth.deleteUser?.();
  },

  async signOut(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    try {
      await NativeFirebaseAuth.signOut();
    } catch {
      // Best-effort sign out.
    }
  },
};

/**
 * Attempts to delete the current Firebase Auth user when supported and always
 * signs out afterward (even if deleteUser throws `requires-recent-login`),
 * because backend data has already been permanently deleted by DELETE /api/account.
 */
export async function deleteOrSignOutUser(
  bridge: AuthBridge = capacitorAuthBridge,
): Promise<void> {
  try {
    await bridge.deleteUser?.();
  } catch {
    // Best-effort Auth user deletion; signOut still runs in finally.
  } finally {
    await bridge.signOut();
  }
}
