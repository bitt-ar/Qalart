import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Store, StoreRepository } from '@qalart/shared';
import { LegalModal } from '@/components/LegalModal';
import { NotificationSettingsSheet } from '@/components/NotificationSettingsSheet';
import { QalartApp } from '@/components/QalartApp';
import { SettingsView } from '@/components/SettingsView';
import { deleteOrSignOutUser, type AuthBridge } from '@/lib/auth';
import { D1Adapter, D1AdapterError } from '@/lib/d1-adapter';
import { dispatchBackHandler } from '@/lib/motion';
import {
  clearCachedStore,
  readCachedStore,
  setScreenCachePersistenceForTest,
  writeCachedStore,
} from '@/lib/screen-cache';

const SAMPLE_STORE: Store = {
  id: 'store_abc',
  ownerUid: 'uid-1',
  displayName: 'Garden Bistro',
  specialty: 'cafe',
  phone: '',
  address: '',
  openingHours: '08:00 - 22:00',
  locale: 'en',
  currency: 'USD',
  queueMode: 'standard',
  themeMode: 'light',
  subQueuePickerEnabled: false,
  allowGuestOrders: false,
  allowJoinWithoutOrdering: true,
  printerIp: null,
  printerPort: 9100,
  receiptFooter: '',
  createdAtMs: 1_766_000_000_000,
  updatedAtMs: 1_766_000_000_000,
};

function collectFiles(dir: string): string[] {
  const entries = readdirSync(dir);
  const files: string[] = [];
  for (const entry of entries) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      files.push(...collectFiles(full));
    } else if (/\.(ts|tsx|css|mjs)$/.test(entry)) {
      files.push(full);
    }
  }
  return files;
}

describe('Qalart v2.0 mobile client seams', () => {
  it('walks through all 4 onboarding slides with Help, no battery prompt, and reaches Sign In', async () => {
    const { container } = render(
      <QalartApp skipPreferencesLoad initialOnboardingDone={false} initialRole="signed_out" />,
    );

    expect(screen.getByText('Smart Queue Management')).toBeInTheDocument();
    expect(container.textContent?.toLowerCase()).not.toContain('battery optimization');
    // No goofy "Step 1/4" pill in top bar — matches qalart-app.html 1:1.
    expect(screen.queryByText('Step 1/4')).not.toBeInTheDocument();

    // Open and close the Help guide sheet.
    fireEvent.click(screen.getByRole('button', { name: 'Help' }));
    expect(screen.getByRole('dialog', { name: 'Guide' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    // Swipe horizontally from Slide 1 -> Slide 2 -> Slide 3 -> Slide 4.
    const viewport = screen.getByTestId('onboarding-viewport');
    for (const [stepIdx, expectedTitle] of [
      [1, 'Order with Ease'],
      [2, 'Fast Pickup'],
      [3, 'Turn Alerts'],
    ] as const) {
      fireEvent.touchStart(viewport, { touches: [{ clientX: 280 }] });
      fireEvent.touchMove(viewport, { touches: [{ clientX: 120 }] });
      fireEvent.touchEnd(viewport);
      expect(viewport).toHaveAttribute('data-step', String(stepIdx));
      expect(screen.getByText(expectedTitle)).toBeInTheDocument();
    }

    // Toggle Turn Alerts switch on Slide 4 (enables notifications + alarm mode) and tap Get Started.
    const notifSwitch = screen.getByRole('switch', { name: /Enable notifications & alarm/ });
    expect(notifSwitch).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(notifSwitch);
    expect(screen.getByRole('switch', { name: /Notifications & alarm on/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Get Started' }));
    await waitFor(() => {
      expect(screen.getByText('Welcome to Qalart')).toBeInTheDocument();
    });
    expect(screen.getByRole('img', { name: 'Qalart' })).toBeInTheDocument();
  });

  it('supports Skip on Onboarding, Terms/Privacy modals, and Guest entry with zero account creation', () => {
    render(
      <QalartApp skipPreferencesLoad initialOnboardingDone={false} initialRole="signed_out" />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(screen.getByText('Welcome to Qalart')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Terms' }));
    const termsDlg = screen.getByRole('dialog', { name: 'Terms of Use' });
    expect(termsDlg).toBeInTheDocument();
    fireEvent.click(within(termsDlg).getByRole('button', { name: 'Back' }));

    fireEvent.click(screen.getByRole('button', { name: 'Privacy Policy' }));
    const privacyDlg = screen.getByRole('dialog', { name: 'Privacy Policy' });
    expect(privacyDlg).toBeInTheDocument();
    fireEvent.click(within(privacyDlg).getByRole('button', { name: 'Back' }));

    fireEvent.click(screen.getByRole('button', { name: 'Continue as Guest' }));
    expect(screen.getByText('No active passes')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Join Queue' })).toBeInTheDocument();
  });

  it('handles Google Sign-In failure fallback, retry, and Operator Home with Menu + QR only', async () => {
    const signInMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        code: 'failed',
        message: 'Network error',
      })
      .mockResolvedValueOnce({
        ok: true,
        session: {
          idToken: 'fake-id-token',
          uid: 'uid-1',
          email: 'owner@example.test',
          displayName: 'Garden Bistro',
        },
      });

    const authBridge: AuthBridge = {
      signInWithGoogle: signInMock,
      getIdToken: vi.fn().mockResolvedValue('fake-id-token'),
      signOut: vi.fn().mockResolvedValue(undefined),
    };

    const storeRepository: StoreRepository = {
      getMyStore: vi.fn().mockResolvedValue(SAMPLE_STORE),
      updateMyStore: vi.fn().mockImplementation(async (patch) => ({
        ...SAMPLE_STORE,
        ...patch,
      })),
      deleteAccount: vi.fn(async () => {}),
    };

    render(
      <QalartApp
        skipPreferencesLoad
        initialOnboardingDone
        initialRole="signed_out"
        authBridge={authBridge}
        storeRepository={storeRepository}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));
    expect((await screen.findAllByText('Garden Bistro')).length).toBeGreaterThanOrEqual(1);

    // No-queue top bar matches the approved prototype: Menu + queues title + QR only.
    const header = screen.getByRole('banner');
    const headerButtons = header.querySelectorAll('button');
    expect(headerButtons).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Menu' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'All queues' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'QR code' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Search' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Notifications' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Scan QR' })).not.toBeInTheDocument();

    // Exact v3 Operator bottom-nav tabs in standard mode: Home | Join | Reports | + (Store hidden).
    const nav = screen.getByRole('navigation', { name: 'Primary navigation' });
    expect(nav.querySelectorAll('button')).toHaveLength(4);
    expect(nav).toHaveTextContent('Home');
    expect(nav).toHaveTextContent('Join');
    expect(nav).not.toHaveTextContent('Store');
    expect(nav).toHaveTextContent('Reports');

    // Opening Join keeps the owner signed in inside the operator shell (no switch to Guest mode / logout).
    fireEvent.click(screen.getByRole('button', { name: 'Join queue' }));
    expect(await screen.findByText('No active passes')).toBeInTheDocument();
    // v3 operator join screen (SC.ojoin) has Scan QR in both the header and the empty-state CTA.
    expect(screen.getAllByRole('button', { name: 'Scan QR' }).length).toBeGreaterThanOrEqual(1);
    const navOnJoin = screen.getByRole('navigation', { name: 'Primary navigation' });
    expect(navOnJoin).not.toHaveTextContent('Store');
    expect(navOnJoin).toHaveTextContent('Reports');
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    const joinDrawer = screen.getByTestId('app-drawer');
    expect(joinDrawer).toHaveTextContent('Hello, Garden');
    expect(joinDrawer).toHaveTextContent('Garden Bistro');
    expect(joinDrawer).toHaveTextContent('Log out');
    expect(joinDrawer).not.toHaveTextContent('Guest mode');
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByTestId('app-drawer')).not.toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Home' }));
    expect(await screen.findByRole('button', { name: 'All queues' })).toBeInTheDocument();

    // Exact 1:1 Drawer opens from Menu button — NO × close button, NO Language/Dark Mode inside Drawer.
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    const drawer = screen.getByTestId('app-drawer');
    expect(drawer).toHaveTextContent('Hello, Garden');
    expect(drawer).toHaveTextContent('Garden Bistro');
    expect(drawer).toHaveTextContent('Archive');
    expect(drawer).not.toHaveTextContent('Notifications');
    expect(drawer).toHaveTextContent('Teams');
    expect(drawer).toHaveTextContent('Fullscreen Display');
    // Reports has its own tab in the bar; the approved design does not repeat it in the drawer.
    expect(screen.getByRole('button', { name: 'Reports', hidden: true })).toBeInTheDocument();
    expect(drawer).toHaveTextContent('Settings');
    expect(drawer).toHaveTextContent('Log out');
    expect(drawer).toHaveTextContent('FAQ');
    expect(drawer).toHaveTextContent('Terms');
    expect(drawer).toHaveTextContent('Privacy');
    expect(drawer).toHaveTextContent('Contact Us');
    expect(drawer.querySelector('.q-drawer-close')).toBeNull();
    expect(drawer).not.toHaveTextContent('Dark Mode');
    expect(drawer).not.toHaveTextContent('Dark mode');
    expect(drawer).not.toHaveTextContent('Language');
    // Closes via Escape (animated Drawer unmounts after exit transition).
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByTestId('app-drawer')).not.toBeInTheDocument();
    });
    // Reopen and close via Escape.
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    expect(screen.getByTestId('app-drawer')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByTestId('app-drawer')).not.toBeInTheDocument();
    });

    // Tapping + opens the v3 PlusMenu with 4 quick actions (no extra close menuitem).
    fireEvent.click(screen.getByRole('button', { name: 'Quick actions' }));
    expect(screen.getByRole('menu', { name: 'Quick actions' })).toBeInTheDocument();
    expect(screen.getAllByRole('menuitem')).toHaveLength(4);
  });

  it('renders q-bg, full SettingsView sub-screen, 6 color themes, 4 bg patterns, Arabic RTL, Dark Mode & About App', () => {
    const storeRepository: StoreRepository = {
      getMyStore: vi.fn().mockResolvedValue(SAMPLE_STORE),
      updateMyStore: vi.fn().mockResolvedValue(SAMPLE_STORE),
      deleteAccount: vi.fn(async () => {}),
    };

    const { container } = render(
      <QalartApp
        skipPreferencesLoad
        initialOnboardingDone
        initialRole="guest"
        storeRepository={storeRepository}
      />,
    );

    // Background pattern layer exists and defaults to forest + cafe.
    expect(container.querySelector('.q-bg')).toBeTruthy();
    expect(document.documentElement.getAttribute('data-theme')).toBe('forest');
    expect(document.documentElement.getAttribute('data-bg')).toBe('cafe');

    // Navigate to Guest Hub -> Settings sub-screen (hides top-bar & bottom-nav).
    fireEvent.click(screen.getByRole('button', { name: 'Hub' }));
    expect(screen.getByTestId('guest-hub-screen')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Settings/i }));
    expect(screen.getByTestId('settings-screen')).toBeInTheDocument();
    expect(document.querySelector('.top-bar')).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Primary navigation' })).not.toBeInTheDocument();

    // Open Theme full-page sheet: verify 6 themes & 12 backgrounds.
    fireEvent.click(screen.getByTestId('settings-theme-row'));
    const themeSheet = screen.getByTestId('theme-sheet');
    expect(themeSheet.querySelectorAll('.ths button')).toHaveLength(6);
    expect(themeSheet.querySelectorAll('.bgs button')).toHaveLength(12);
    expect(themeSheet.querySelector('[aria-label="Close"]')).toBeNull();

    // Switch color palette & background pattern (including a newly added pattern).
    fireEvent.click(themeSheet.querySelector('[data-theme-id="ocean"]')!);
    fireEvent.click(themeSheet.querySelector('[data-bg-id="botanical"]')!);
    expect(document.documentElement.getAttribute('data-theme')).toBe('ocean');
    expect(document.documentElement.getAttribute('data-bg')).toBe('botanical');
    fireEvent.click(themeSheet.querySelector('[data-bg-id="waves"]')!);
    expect(document.documentElement.getAttribute('data-bg')).toBe('waves');

    // Go back to Settings via back arrow.
    fireEvent.click(themeSheet.querySelector('[aria-label="Back"]')!);
    expect(screen.queryByTestId('theme-sheet')).not.toBeInTheDocument();

    // Open About App full-page sheet.
    fireEvent.click(screen.getByTestId('settings-about-row'));
    const aboutSheet = screen.getByTestId('about-sheet');
    expect(aboutSheet).toHaveTextContent('Version 2.0.0');
    expect(aboutSheet).toHaveTextContent('Share App');
    expect(aboutSheet).toHaveTextContent('Rate App');
    expect(aboutSheet).toHaveTextContent('FAQ');
    fireEvent.click(aboutSheet.querySelector('[aria-label="Back"]')!);

    // Toggle Dark Mode — MUST keep data-theme="ocean" while adding .q-dark on .q-root!
    fireEvent.click(screen.getByRole('switch', { name: 'Dark Mode' }));
    const root = screen.getByTestId('qalart-root');
    expect(root.className).toContain('q-dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('ocean');

    // Open Language full-page sheet and select Arabic RTL.
    fireEvent.click(screen.getByRole('button', { name: /Language/i }));
    fireEvent.click(screen.getByRole('button', { name: /العربية/i }));
    expect(root).toHaveAttribute('dir', 'rtl');
    expect(root).toHaveAttribute('lang', 'ar');
  });

  it('persists color theme and background pattern in storage preferences', async () => {
    const { loadPreferences, savePreference } = await import('@/lib/storage');
    window.localStorage.clear();
    const defaults = await loadPreferences();
    expect(defaults.theme).toBe('forest');
    expect(defaults.bg).toBe('cafe');

    await savePreference('theme', 'lavender');
    await savePreference('bg', 'dots');
    const saved = await loadPreferences();
    expect(saved.theme).toBe('lavender');
    expect(saved.bg).toBe('dots');
  });

  it('sends authenticated GET and PATCH requests through D1Adapter without hardcoded hosts', async () => {
    const fetchMock = vi.fn().mockImplementation(
      async () =>
        new Response(JSON.stringify(SAMPLE_STORE), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );

    const missingUrlAdapter = new D1Adapter({
      baseUrl: '',
      getIdToken: async () => 'tok',
      fetchImpl: fetchMock,
    });
    await expect(missingUrlAdapter.getMyStore()).rejects.toBeInstanceOf(D1AdapterError);

    const adapter = new D1Adapter({
      baseUrl: 'https://api.example.test/',
      getIdToken: async () => 'tok-123',
      fetchImpl: fetchMock,
    });

    await adapter.getMyStore();
    expect(fetchMock).toHaveBeenLastCalledWith(
      'https://api.example.test/api/store/me',
      expect.objectContaining({ method: 'GET', cache: 'no-store' }),
    );
    const getHeaders = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
    expect(getHeaders.get('Authorization')).toBe('Bearer tok-123');

    await adapter.updateMyStore({ displayName: 'Cedar Bakery' });
    expect(fetchMock).toHaveBeenLastCalledWith(
      'https://api.example.test/api/store/me',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ displayName: 'Cedar Bakery' }),
      }),
    );

    await adapter.deleteAccount();
    expect(fetchMock).toHaveBeenLastCalledWith(
      'https://api.example.test/api/account',
      expect.objectContaining({ method: 'DELETE', cache: 'no-store' }),
    );
  });

  it('clears persisted operator session and returns to Sign In on HTTP 401 from getMyStore', async () => {
    window.localStorage.setItem('qalart.v2.role', 'operator');
    setScreenCachePersistenceForTest(true);
    writeCachedStore(SAMPLE_STORE);
    const signOutMock = vi.fn().mockResolvedValue(undefined);
    const authBridge: AuthBridge = {
      signInWithGoogle: vi.fn(),
      getIdToken: vi.fn().mockResolvedValue('expired-token'),
      signOut: signOutMock,
    };
    const storeRepository: StoreRepository = {
      getMyStore: vi.fn().mockRejectedValue(new D1AdapterError(401, 'Token has expired.')),
      updateMyStore: vi.fn(),
      deleteAccount: vi.fn(async () => {}),
    };

    render(
      <QalartApp
        skipPreferencesLoad
        initialOnboardingDone
        initialRole="operator"
        authBridge={authBridge}
        storeRepository={storeRepository}
      />,
    );

    expect(await screen.findByRole('heading', { name: 'Session expired' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Your session expired. Please sign in again to continue.',
    );
    expect(signOutMock).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(window.localStorage.getItem('qalart.v2.role')).toBe('signed_out');
    });
    expect(screen.queryByText('Working offline with saved store profile.')).not.toBeInTheDocument();
    expect(readCachedStore()).toBeNull();
    setScreenCachePersistenceForTest(null);
  });

  it('keeps operator offline state on non-401 network errors from getMyStore', async () => {
    window.localStorage.setItem('qalart.v2.role', 'operator');
    setScreenCachePersistenceForTest(true);
    writeCachedStore({ ...SAMPLE_STORE, displayName: 'Cached Bistro' });
    const signOutMock = vi.fn().mockResolvedValue(undefined);
    const authBridge: AuthBridge = {
      signInWithGoogle: vi.fn(),
      getIdToken: vi.fn().mockResolvedValue('valid-token'),
      signOut: signOutMock,
    };
    const storeRepository: StoreRepository = {
      getMyStore: vi.fn().mockRejectedValue(new TypeError('Failed to fetch')),
      updateMyStore: vi.fn(),
      deleteAccount: vi.fn(async () => {}),
    };

    render(
      <QalartApp
        skipPreferencesLoad
        initialOnboardingDone
        initialRole="operator"
        authBridge={authBridge}
        storeRepository={storeRepository}
      />,
    );

    expect(await screen.findByText('Your counter is ready')).toBeInTheDocument();
    expect((await screen.findAllByText('Cached Bistro')).length).toBeGreaterThanOrEqual(1);
    expect(signOutMock).not.toHaveBeenCalled();
    expect(screen.queryByText('Welcome to Qalart')).not.toBeInTheDocument();
    expect(window.localStorage.getItem('qalart.v2.role')).toBe('operator');
    clearCachedStore();
    setScreenCachePersistenceForTest(null);
  });

  it('enforces zero hardcoded public hostnames, zero /api polling, and zero dangerouslySetInnerHTML', () => {
    const dirs = [
      resolve(import.meta.dirname, '../src'),
      resolve(import.meta.dirname, '../../worker/src'),
    ];
    for (const dir of dirs) {
      for (const file of collectFiles(dir)) {
        const content = readFileSync(file, 'utf8');
        expect(content, file).not.toContain('qalart-22edwadwq134r.quantomatter.uk');
        expect(content, file).not.toContain('qalart.quantomatter.uk');
        expect(content, file).not.toContain('dangerouslySetInnerHTML');
        expect(content, file).not.toMatch(/setInterval\s*\(/);
        expect(content, file).not.toContain('USE_FULL_SCREEN_INTENT');
        expect(content, file).not.toContain('REQUEST_IGNORE_BATTERY_OPTIMIZATIONS');
      }
    }
  });

  it('uses updated v2.0 copy in LegalModal FAQ and Privacy tabs', () => {
    const { rerender } = render(<LegalModal kind="faq" locale="en" onClose={vi.fn()} />);
    const dialog = screen.getByRole('dialog', { name: 'Help' });
    fireEvent.click(within(dialog).getByRole('button', { name: /Do notifications and team invites sync/i }));
    expect(dialog.textContent).not.toMatch(/Bell sheet|demo session|seeded store records/i);
    expect(dialog.textContent).toMatch(/Notification Settings/i);

    rerender(<LegalModal kind="privacy" locale="en" onClose={vi.fn()} />);
    const privacyDialog = screen.getByRole('dialog', { name: 'Privacy Policy' });
    expect(privacyDialog.textContent).not.toMatch(/Bell sheet|demo session|seeded store records/i);
    expect(privacyDialog.textContent).toMatch(/Notification Settings/i);
  });

  it('portals LegalModal to .q-root as a full-screen page outside .guest-login and keeps .fx-host from demoting .q-scrim', () => {
    const css = readFileSync(
      resolve(import.meta.dirname, '../src/styles/qalart-design.css'),
      'utf8',
    );
    expect(css).toContain(
      '.fx-host > *:not(.fx-decor):not(.q-scrim):not(.q-drawer-scrim):not(.toast-host)',
    );
    expect(css).toMatch(/\.q-root\s+\.q-scrim\.full\s*\{[^}]*position:\s*fixed/s);

    const onClose = vi.fn();
    render(
      <div className="q-root">
        <div className="screen guest-login fx-host">
          <LegalModal kind="terms" locale="en" onClose={onClose} />
        </div>
      </div>,
    );

    const root = document.querySelector('.q-root') as HTMLElement;
    const login = document.querySelector('.guest-login') as HTMLElement;
    const dialog = screen.getByRole('dialog');
    expect(dialog.parentElement).toBe(root);
    expect(login.contains(dialog)).toBe(false);
    expect(dialog.className).toContain('v3');
    expect(dialog.style.position).toBe('fixed');
  });

  it('renders inline alert sounds in NotificationSettingsSheet and intercepts Hardware Back', async () => {
    const win = window as Window & { __QALART_HANDLE_BACK__?: () => boolean };
    const parentBack = vi.fn(() => true);
    win.__QALART_HANDLE_BACK__ = parentBack;
    const onClose = vi.fn();

    try {
      render(
        <NotificationSettingsSheet
          locale="en"
          notificationsEnabled
          notifSound
          notifVib
          alarmMode={false}
          onToggleNotifications={vi.fn()}
          onToggleSound={vi.fn()}
          onToggleVib={vi.fn()}
          onToggleAlarmMode={vi.fn()}
          onClose={onClose}
        />,
      );

      expect(screen.getAllByRole('radio')).toHaveLength(10);

      let handled = false;
      act(() => {
        handled = dispatchBackHandler();
      });
      expect(handled).toBe(true);
      expect(parentBack).not.toHaveBeenCalled();
      await waitFor(() => {
        expect(onClose).toHaveBeenCalledTimes(1);
      });
    } finally {
      delete win.__QALART_HANDLE_BACK__;
    }
  });

  it('supports operator Delete Account flow, hides it for guests, and opens Play Store from About Rate App', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const shareSpy = vi.fn().mockResolvedValue(undefined);
    const originalShare = navigator.share;
    Object.defineProperty(navigator, 'share', {
      value: shareSpy,
      configurable: true,
      writable: true,
    });

    try {
      // Guest must NOT see Delete Account row
      const guestRender = render(
        <SettingsView
          role="guest"
          locale="en"
          isDark={false}
          theme="forest"
          bg="cafe"
          onBack={vi.fn()}
          onChangeLocale={vi.fn()}
          onChangeTheme={vi.fn()}
          onChangeBg={vi.fn()}
          onToggleDarkMode={vi.fn()}
          onOpenNotifications={vi.fn()}
          onOpenStoreIdentity={vi.fn()}
          onReplayWalkthrough={vi.fn()}
          onOpenLegal={vi.fn()}
          onDeleteAccount={vi.fn(async () => {})}
        />,
      );
      expect(screen.queryByTestId('settings-delete-account-row')).not.toBeInTheDocument();
      guestRender.unmount();

      // Operator sees Delete Account row, confirmation sheet has ZERO × button, errors show inline, confirm invokes handler
      const onDeleteAccount = vi
        .fn<() => Promise<void>>()
        .mockRejectedValueOnce(new Error('network'))
        .mockResolvedValueOnce(undefined);

      render(
        <SettingsView
          role="operator"
          locale="en"
          isDark={false}
          theme="forest"
          bg="cafe"
          onBack={vi.fn()}
          onChangeLocale={vi.fn()}
          onChangeTheme={vi.fn()}
          onChangeBg={vi.fn()}
          onToggleDarkMode={vi.fn()}
          onOpenNotifications={vi.fn()}
          onOpenStoreIdentity={vi.fn()}
          onReplayWalkthrough={vi.fn()}
          onOpenLegal={vi.fn()}
          onDeleteAccount={onDeleteAccount}
        />,
      );

      // About sheet Rate App & Share App
      fireEvent.click(screen.getByTestId('settings-about-row'));
      fireEvent.click(screen.getByTestId('about-rate-btn'));
      expect(openSpy).toHaveBeenCalledWith(
        'https://play.google.com/store/apps/details?id=com.qalart',
        '_blank',
        'noopener,noreferrer',
      );
      fireEvent.click(screen.getByTestId('about-share-btn'));
      await waitFor(() => {
        expect(shareSpy).toHaveBeenCalledWith({
          title: 'Qalart',
          url: 'https://play.google.com/store/apps/details?id=com.qalart',
        });
      });
      fireEvent.click(within(screen.getByTestId('about-sheet')).getByRole('button', { name: 'Back' }));

      // Open Delete Account confirm sheet and dismiss via Hardware Back
      fireEvent.click(screen.getByTestId('settings-delete-account-row'));
      const confirmSheet = screen.getByTestId('delete-account-confirm-sheet');
      expect(confirmSheet.querySelector('.sheet-close')).toBeNull();
      expect(confirmSheet.querySelector('[aria-label="Close"]')).toBeNull();
      let handled = false;
      act(() => {
        handled = dispatchBackHandler();
      });
      expect(handled).toBe(true);
      await waitFor(() => {
        expect(screen.queryByTestId('delete-account-confirm-sheet')).not.toBeInTheDocument();
      });

      // Reopen, trigger failure -> inline error banner stays visible
      fireEvent.click(screen.getByTestId('settings-delete-account-row'));
      fireEvent.click(screen.getByTestId('delete-account-confirm-btn'));
      expect(await screen.findByTestId('delete-account-error')).toBeInTheDocument();
      expect(onDeleteAccount).toHaveBeenCalledTimes(1);

      // Retry confirm -> succeeds and closes sheet
      fireEvent.click(screen.getByTestId('delete-account-confirm-btn'));
      await waitFor(() => {
        expect(onDeleteAccount).toHaveBeenCalledTimes(2);
        expect(screen.queryByTestId('delete-account-confirm-sheet')).not.toBeInTheDocument();
      });

      // deleteOrSignOutUser always signs out even if deleteUser rejects with requires-recent-login
      const signOutSpy = vi.fn().mockResolvedValue(undefined);
      const deleteUserSpy = vi.fn().mockRejectedValue(new Error('auth/requires-recent-login'));
      await deleteOrSignOutUser({
        signInWithGoogle: vi.fn(),
        getIdToken: vi.fn().mockResolvedValue(null),
        deleteUser: deleteUserSpy,
        signOut: signOutSpy,
      });
      expect(deleteUserSpy).toHaveBeenCalledTimes(1);
      expect(signOutSpy).toHaveBeenCalledTimes(1);
    } finally {
      openSpy.mockRestore();
      Object.defineProperty(navigator, 'share', {
        value: originalShare,
        configurable: true,
        writable: true,
      });
    }
  });
});
