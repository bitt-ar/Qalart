import { beforeEach, describe, expect, it, vi } from 'vitest';

const pluginMocks = vi.hoisted(() => ({
  signInWithGoogle: vi.fn(),
  getIdToken: vi.fn(),
  signOut: vi.fn(),
  isNativePlatform: vi.fn(() => true),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: pluginMocks.isNativePlatform,
  },
  registerPlugin: () => ({
    signInWithGoogle: pluginMocks.signInWithGoogle,
    getIdToken: pluginMocks.getIdToken,
    signOut: pluginMocks.signOut,
  }),
}));

import { capacitorAuthBridge } from '@/lib/auth';

describe('capacitorAuthBridge.signInWithGoogle fallback', () => {
  beforeEach(() => {
    pluginMocks.isNativePlatform.mockReturnValue(true);
    pluginMocks.signInWithGoogle.mockReset();
    pluginMocks.getIdToken.mockReset();
    pluginMocks.signOut.mockReset();
  });

  it('falls back to legacy GoogleSignInClient when Credential Manager reports no credentials available', async () => {
    pluginMocks.signInWithGoogle
      .mockRejectedValueOnce(new Error('No credentials available'))
      .mockResolvedValueOnce({
        user: { uid: 'uid-1', email: 'shop@example.com', displayName: 'Shop' },
      });
    pluginMocks.getIdToken.mockResolvedValueOnce({ token: 'id-token-123' });

    const res = await capacitorAuthBridge.signInWithGoogle();

    expect(res).toEqual({
      ok: true,
      session: {
        idToken: 'id-token-123',
        uid: 'uid-1',
        email: 'shop@example.com',
        displayName: 'Shop',
      },
    });
    expect(pluginMocks.signInWithGoogle).toHaveBeenNthCalledWith(1, {
      useCredentialManager: true,
    });
    expect(pluginMocks.signInWithGoogle).toHaveBeenNthCalledWith(2, {
      useCredentialManager: false,
    });
  });

  it('does not fall back when the user cancels Credential Manager sign-in', async () => {
    pluginMocks.signInWithGoogle.mockRejectedValueOnce(
      new Error('activity is cancelled by the user'),
    );

    const res = await capacitorAuthBridge.signInWithGoogle();

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('cancelled');
    }
    expect(pluginMocks.signInWithGoogle).toHaveBeenCalledTimes(1);
  });
});
