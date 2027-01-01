import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  GuestTicketStateResponse,
  MainQueue,
  ParsedJoinPayload,
  QueueRepository,
  Store,
  StoreRepository,
  Ticket,
} from '@qalart/shared';
import { QalartApp } from '@/components/QalartApp';
import type { AuthBridge } from '@/lib/auth';
import type { QrScannerBridge } from '@/lib/qr-scanner';

const BASE_STORE: Store = {
  id: 'store_21',
  ownerUid: 'uid-21',
  displayName: 'Cedar Roastery',
  specialty: 'cafe_bakery',
  phone: '+1 555 0100',
  address: '10 Pine St',
  openingHours: '08:00 - 20:00',
  locale: 'en',
  currency: 'USD',
  queueMode: 'standard',
  themeMode: 'light',
  subQueuePickerEnabled: false,
  allowGuestOrders: false,
  allowJoinWithoutOrdering: true,
  printerIp: null,
  printerPort: 9100,
  receiptFooter: 'Thanks!',
  createdAtMs: 1_766_000_000_000,
  updatedAtMs: 1_766_000_000_000,
};

function makeAuthBridge(): AuthBridge {
  return {
    signInWithGoogle: vi.fn().mockResolvedValue({
      ok: true,
      session: { idToken: 'tok', uid: 'uid-21', email: 'op@example.test', displayName: 'Owner' },
    }),
    getIdToken: vi.fn().mockResolvedValue('tok'),
    signOut: vi.fn().mockResolvedValue(undefined),
  };
}

function makeQueueRepo(overrides: Partial<QueueRepository> = {}): QueueRepository {
  return {
    createQueue: vi.fn(),
    listQueues: vi.fn().mockResolvedValue([]),
    getQueueState: vi.fn(),
    updateQueue: vi.fn(),
    rotateInviteToken: vi.fn(),
    callTicket: vi.fn(),
    completeTicket: vi.fn(),
    moveTicketToBack: vi.fn(),
    banTicketDevice: vi.fn(),
    createSubQueue: vi.fn(),
    updateSubQueue: vi.fn(),
    deleteSubQueue: vi.fn(),
    restoreSubQueue: vi.fn(),
    lookupPublicQueue: vi.fn(),
    lookupPublicQueueDetails: vi.fn().mockResolvedValue(null),
    joinQueueAsGuest: vi.fn(),
    getGuestTicketState: vi.fn(),
    cancelGuestTicket: vi.fn(),
    switchTicketSubQueue: vi.fn(),
    ...overrides,
  };
}

function makeScannerBridge(overrides: Partial<QrScannerBridge> = {}): QrScannerBridge {
  return {
    scanJoinCode: vi.fn().mockResolvedValue({ cancelled: true, fallbackToManual: false }),
    getPendingDeepLink: vi.fn().mockResolvedValue(null),
    onPendingExternalJoin: vi.fn().mockReturnValue(() => undefined),
    ...overrides,
  };
}

function makeTicketResponse(specialty: Store['specialty'], storeName = 'Oak Clinic'): GuestTicketStateResponse {
  return {
    ticket: {
      id: 'tk_s21',
      queueId: 'q_s21',
      subQueueId: null,
      ticketSeq: 7,
      eventSeq: 1,
      code: '#007',
      status: 'waiting',
      guestName: 'Nadia',
      locale: 'en',
      calledByIdentity: null,
      sortOrder: 7,
      createdAtMs: 1_766_000_000_000,
      calledAtMs: null,
      enRouteAtMs: null,
      completedAtMs: null,
      cancelledAtMs: null,
    },
    queue: {
      id: 'q_s21',
      name: 'Reception',
      code: 'MED234',
      status: 'open',
      capacity: null,
      version: 2,
      nowServingSeq: 4,
      createdAtMs: 1_766_000_000_000,
    },
    store: {
      id: 'store_med',
      displayName: storeName,
      specialty,
      locale: 'en',
      currency: 'USD',
      openingHours: '09:00 - 18:00',
      queueMode: 'standard',
      subQueuePickerEnabled: false,
      allowGuestOrders: false,
  allowJoinWithoutOrdering: true,
    },
    aheadCount: 2,
    ticketToken: 'tok_dl_1',
    reopened: false,
  };
}

describe('QR scanner, deep-link guard & Store Identity (Ticket #21)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('requires explicit store-name confirmation for external qalart:// deep links and never auto-joins', async () => {
    const deepLink: ParsedJoinPayload = {
      code: 'MED234',
      inviteToken: 'inv_DeepLink_99',
      rawPayload: 'qalart://join?code=MED234&t=inv_DeepLink_99',
    };

    const joinQueueAsGuest = vi.fn().mockResolvedValue(makeTicketResponse('clinic_pharmacy', 'Oak Clinic'));
    const lookupPublicQueueDetails = vi.fn().mockResolvedValue({
      queue: {
        id: 'q_s21',
        name: 'Reception',
        code: 'MED234',
        status: 'open',
        capacity: null,
        version: 2,
        nowServingSeq: 4,
        createdAtMs: 1_766_000_000_000,
      },
      store: {
        id: 'store_med',
        displayName: 'Oak Clinic',
        specialty: 'clinic_pharmacy',
        locale: 'en',
        currency: 'USD',
        openingHours: '09:00 - 18:00',
        queueMode: 'standard',
        subQueuePickerEnabled: false,
        allowGuestOrders: false,
  allowJoinWithoutOrdering: true,
      },
      matchedSubQueue: null,
      subQueuePickerEnabled: false,
      availableSubQueues: [],
    });

    const warmLinkHolder: { emit: ((p: ParsedJoinPayload) => void) | null } = { emit: null };
    const scanner = makeScannerBridge({
      getPendingDeepLink: vi.fn().mockResolvedValue(deepLink),
      onPendingExternalJoin: vi.fn().mockImplementation((listener) => {
        warmLinkHolder.emit = listener;
        return () => undefined;
      }),
    });

    const qRepo = makeQueueRepo({ lookupPublicQueueDetails, joinQueueAsGuest });

    render(
      <QalartApp
        skipPreferencesLoad
        initialOnboardingDone
        initialRole="guest"
        queueRepository={qRepo}
        qrScannerBridge={scanner}
      />,
    );

    // Modal MUST appear showing store & queue name, while joinQueueAsGuest MUST NOT have fired!
    const modal = await screen.findByTestId('deeplink-confirm-modal');
    expect(await within(modal).findByText('Oak Clinic')).toBeInTheDocument();
    expect(within(modal).getByText('Reception')).toBeInTheDocument();
    expect(within(modal).getByText('MED234')).toBeInTheDocument();
    expect(joinQueueAsGuest).not.toHaveBeenCalled();

    // Cancel must dismiss without joining (and sheet has no × close button, accent pill CTA matching prototype).
    expect(within(modal).queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
    expect(within(modal).getByRole('button', { name: 'Confirm & Join' }).className).toBe('bt p');
    expect(within(modal).getByRole('button', { name: 'Cancel' }).className).toBe('bt s');
    fireEvent.click(within(modal).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByTestId('deeplink-confirm-modal')).not.toBeInTheDocument();
    });
    expect(joinQueueAsGuest).not.toHaveBeenCalled();

    // Malicious / invalid external deep links are silently dropped.
    warmLinkHolder.emit?.({ code: 'ABC123', rawPayload: 'https://evil.test/join?code=ABC123' });
    warmLinkHolder.emit?.({ code: 'ABC123', rawPayload: 'ABC123' });
    warmLinkHolder.emit?.({ code: 'ABC123', rawPayload: 'qalart://join?code=ABC123%26x=1' });
    expect(screen.queryByTestId('deeplink-confirm-modal')).not.toBeInTheDocument();
    expect(joinQueueAsGuest).not.toHaveBeenCalled();

    // Warm-start external deep link also triggers confirmation modal, then Confirm & Join joins.
    warmLinkHolder.emit?.(deepLink);
    const modal2 = await screen.findByTestId('deeplink-confirm-modal');
    expect(await within(modal2).findByText('Oak Clinic')).toBeInTheDocument();
    fireEvent.click(within(modal2).getByRole('button', { name: 'Confirm & Join' }));

    await waitFor(() => {
      expect(joinQueueAsGuest).toHaveBeenCalledWith(
        expect.objectContaining({
          code: 'MED234',
          inviteToken: 'inv_DeepLink_99',
        }),
      );
    });

    // Resulting Guest Ticket pass dynamically renders clinic artwork from QalartArt.tsx.
    const pass = await screen.findByTestId('guest-ticket-card');
    expect(pass).toHaveAttribute('data-specialty', 'clinic_pharmacy');
    expect(within(pass).getByText('Oak Clinic')).toBeInTheDocument();
  });

  it('ignores stale out-of-order deep-link lookups so slow lookup A cannot spoof deep link B (D2)', async () => {
    const linkA: ParsedJoinPayload = {
      code: 'SLW234',
      inviteToken: 'inv_Slow_111',
      rawPayload: 'qalart://join?code=SLW234&t=inv_Slow_111',
    };
    const linkB: ParsedJoinPayload = {
      code: 'FST567',
      inviteToken: 'inv_Fast_222',
      rawPayload: 'qalart://join?code=FST567&t=inv_Fast_222',
    };

    let resolveA!: (value: {
      queue: GuestTicketStateResponse['queue'];
      store: NonNullable<GuestTicketStateResponse['store']>;
    }) => void;
    let resolveB!: (value: {
      queue: GuestTicketStateResponse['queue'];
      store: NonNullable<GuestTicketStateResponse['store']>;
    }) => void;

    const lookupPublicQueueDetails = vi.fn().mockImplementation((code: string) => {
      if (code === 'SLW234') {
        return new Promise((res) => {
          resolveA = res;
        });
      }
      return new Promise((res) => {
        resolveB = res;
      });
    });

    const joinQueueAsGuest = vi
      .fn()
      .mockResolvedValue(makeTicketResponse('bank_service', 'Real Bank'));

    const warmLinkHolder: { emit: ((p: ParsedJoinPayload) => void) | null } = { emit: null };
    const scanner = makeScannerBridge({
      onPendingExternalJoin: vi.fn().mockImplementation((listener) => {
        warmLinkHolder.emit = listener;
        return () => undefined;
      }),
    });

    render(
      <QalartApp
        skipPreferencesLoad
        initialOnboardingDone
        initialRole="guest"
        queueRepository={makeQueueRepo({ lookupPublicQueueDetails, joinQueueAsGuest })}
        qrScannerBridge={scanner}
      />,
    );

    // Emit deep link A (slow), then supersede it with deep link B (fast).
    warmLinkHolder.emit?.(linkA);
    const modal = await screen.findByTestId('deeplink-confirm-modal');
    expect(within(modal).getByRole('status')).toHaveTextContent('Looking up store details...');
    expect(within(modal).queryByRole('button', { name: 'Confirm & Join' })).not.toBeInTheDocument();

    warmLinkHolder.emit?.(linkB);

    // Deep link B resolves first with Real Bank / FST567.
    resolveB({
      queue: {
        id: 'q_fast',
        name: 'Teller Desk',
        code: 'FST567',
        status: 'open',
        capacity: null,
        version: 1,
        nowServingSeq: 1,
        createdAtMs: 1_766_000_000_000,
      },
      store: {
        id: 'store_fast',
        displayName: 'Real Bank',
        specialty: 'bank_service',
        locale: 'en',
        currency: 'USD',
        openingHours: '09:00 - 17:00',
        queueMode: 'standard',
        subQueuePickerEnabled: false,
        allowGuestOrders: false,
  allowJoinWithoutOrdering: true,
      },
    });

    expect(await within(modal).findByText('Real Bank')).toBeInTheDocument();
    expect(within(modal).getByText('FST567')).toBeInTheDocument();

    // Now stale lookup A resolves late with a spoofed store name — MUST be ignored completely!
    resolveA({
      queue: {
        id: 'q_slow',
        name: 'Evil Counter',
        code: 'SLW234',
        status: 'open',
        capacity: null,
        version: 1,
        nowServingSeq: 1,
        createdAtMs: 1_766_000_000_000,
      },
      store: {
        id: 'store_slow',
        displayName: 'Spoof Cafe',
        specialty: 'cafe_bakery',
        locale: 'en',
        currency: 'USD',
        openingHours: '08:00 - 20:00',
        queueMode: 'standard',
        subQueuePickerEnabled: false,
        allowGuestOrders: false,
  allowJoinWithoutOrdering: true,
      },
    });

    await waitFor(() => {
      expect(within(modal).queryByText('Spoof Cafe')).not.toBeInTheDocument();
      expect(within(modal).getByText('Real Bank')).toBeInTheDocument();
      expect(within(modal).getByText('FST567')).toBeInTheDocument();
    });

    const confirmBtn = within(modal).getByRole('button', { name: 'Confirm & Join' });
    expect(confirmBtn).not.toBeDisabled();
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(joinQueueAsGuest).toHaveBeenCalledTimes(1);
      expect(joinQueueAsGuest).toHaveBeenCalledWith(
        expect.objectContaining({
          code: 'FST567',
          inviteToken: 'inv_Fast_222',
        }),
      );
    });
  });

  it('wires Guest Scan QR button to QalartQrScanner.scanJoinCode() with manual fallback', async () => {
    const joinQueueAsGuest = vi.fn().mockResolvedValue(makeTicketResponse('barber_salon', 'Trim Studio'));
    const scanJoinCode = vi
      .fn()
      .mockResolvedValueOnce({ cancelled: false, fallbackToManual: true, unavailable: true })
      .mockResolvedValueOnce({ cancelled: true, fallbackToManual: false })
      .mockResolvedValueOnce({
        cancelled: false,
        fallbackToManual: false,
        code: 'TRM456',
        inviteToken: 'inv_Salon_1234',
        rawPayload: 'qalart://join?code=TRM456&t=inv_Salon_1234',
      });

    const scanner = makeScannerBridge({ scanJoinCode });
    const qRepo = makeQueueRepo({ joinQueueAsGuest });

    render(
      <QalartApp
        skipPreferencesLoad
        initialOnboardingDone
        initialRole="guest"
        queueRepository={qRepo}
        qrScannerBridge={scanner}
      />,
    );

    // Open Quick Join sheet first in 1:1 Guest Home UI.
    fireEvent.click(screen.getByRole('button', { name: 'Join queue' }));
    const joinDialog = await screen.findByRole('dialog', { name: 'Join a Queue' });

    // The native scanner is its own surface; the join sheet stays on screen and says why nothing opened.
    fireEvent.click(within(joinDialog).getByRole('button', { name: 'Scan QR' }));
    expect(
      await within(joinDialog).findByText(/Camera scanning runs inside the Qalart Android app/i),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('guest-scanner-overlay')).toBeNull();
    expect(joinQueueAsGuest).not.toHaveBeenCalled();

    // Cancelling leaves the person on the join sheet where they were.
    fireEvent.click(within(joinDialog).getByRole('button', { name: 'Scan QR' }));
    await waitFor(() => expect(joinDialog).toBeInTheDocument());
    expect(screen.queryByTestId('guest-scanner-overlay')).toBeNull();
    expect(within(joinDialog).getByRole('button', { name: 'Scan QR' })).toBeEnabled();

    // Native valid scan joins with inviteToken & renders salon artwork on ticket pass.
    fireEvent.click(within(joinDialog).getByRole('button', { name: 'Scan QR' }));
    await waitFor(() => {
      expect(joinQueueAsGuest).toHaveBeenCalledWith(
        expect.objectContaining({
          code: 'TRM456',
          inviteToken: 'inv_Salon_1234',
        }),
      );
    });
    const pass = await screen.findByTestId('guest-ticket-card');
    expect(pass).toHaveAttribute('data-specialty', 'barber_salon');
    expect(screen.queryByTestId('guest-scanner-overlay')).toBeNull();
  });

  it('shows the invalid QR notice in the join sheet without an overlay for the native scanner', async () => {
    const joinQueueAsGuest = vi.fn();
    render(
      <QalartApp
        skipPreferencesLoad
        initialOnboardingDone
        initialRole="guest"
        queueRepository={makeQueueRepo({ joinQueueAsGuest })}
        qrScannerBridge={makeScannerBridge({
          scanJoinCode: vi
            .fn()
            .mockResolvedValue({ cancelled: true, fallbackToManual: false, invalid: true }),
        })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Join queue' }));
    const joinDialog = await screen.findByRole('dialog', { name: 'Join a Queue' });
    fireEvent.click(within(joinDialog).getByRole('button', { name: 'Scan QR' }));
    expect(await within(joinDialog).findByText('Not a Qalart queue QR')).toBeInTheDocument();
    expect(screen.queryByTestId('guest-scanner-overlay')).toBeNull();
    expect(joinQueueAsGuest).not.toHaveBeenCalled();
  });

  it('says why the camera did not open when its permission is refused', async () => {
    render(
      <QalartApp
        skipPreferencesLoad
        initialOnboardingDone
        initialRole="guest"
        queueRepository={makeQueueRepo({})}
        qrScannerBridge={makeScannerBridge({
          scanJoinCode: vi
            .fn()
            .mockResolvedValue({ cancelled: false, fallbackToManual: true, cameraDenied: true }),
        })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Join queue' }));
    const joinDialog = await screen.findByRole('dialog', { name: 'Join a Queue' });
    fireEvent.click(within(joinDialog).getByRole('button', { name: 'Scan QR' }));
    expect(await within(joinDialog).findByText(/camera is blocked/i)).toBeInTheDocument();
    expect(within(joinDialog).getByRole('button', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.queryByTestId('guest-scanner-overlay')).toBeNull();
  });

  it('renders scanner prompt and invalid phases, closes, toggles torch, and joins on captured frame', async () => {
    const joinQueueAsGuest = vi.fn().mockResolvedValue(makeTicketResponse('cafe_bakery', 'Cedar Roastery'));
    const scanJoinCode = vi
      .fn()
      .mockResolvedValueOnce({ cancelled: false, fallbackToManual: false, pending: true })
      .mockResolvedValueOnce({ cancelled: true, fallbackToManual: false, invalid: true })
      .mockResolvedValueOnce({ cancelled: false, fallbackToManual: false, pending: true });
    const captureFrame = vi.fn().mockReturnValue({
      cancelled: false,
      fallbackToManual: false,
      code: 'CED234',
      rawPayload: 'qalart://join?code=CED234',
    });

    render(
      <QalartApp
        skipPreferencesLoad
        initialOnboardingDone
        initialRole="guest"
        queueRepository={makeQueueRepo({ joinQueueAsGuest })}
        qrScannerBridge={makeScannerBridge({ scanJoinCode, captureFrame })}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Join queue' }));
    const joinDialog = await screen.findByRole('dialog', { name: 'Join a Queue' });

    fireEvent.click(within(joinDialog).getByRole('button', { name: 'Scan QR' }));
    const overlay = await screen.findByTestId('guest-scanner-overlay');
    expect(overlay).toHaveAttribute('data-phase', 'prompt');
    expect(within(overlay).getByText('Align the Qalart queue QR inside the frame')).toBeInTheDocument();
    expect(overlay.querySelector('img.scb')).toHaveAttribute('src', '/assets/library/c_cafe0.webp');
    expect(overlay.querySelector('.frm .qrs svg')).toBeTruthy();
    const torch = within(overlay).getByRole('button', { name: 'Flash' });
    fireEvent.click(torch);
    expect(torch).toHaveClass('on');
    fireEvent.click(within(overlay).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByTestId('guest-scanner-overlay')).toBeNull());
    expect(joinQueueAsGuest).not.toHaveBeenCalled();

    fireEvent.click(within(joinDialog).getByRole('button', { name: 'Scan QR' }));
    const invalidOverlay = await screen.findByTestId('guest-scanner-overlay');
    expect(invalidOverlay).toHaveAttribute('data-phase', 'invalid');
    expect(within(invalidOverlay).getByText('Not a Qalart queue QR')).toBeInTheDocument();
    fireEvent.click(within(invalidOverlay).getByRole('button', { name: 'Enter code instead' }));
    await waitFor(() => expect(screen.queryByTestId('guest-scanner-overlay')).toBeNull());

    fireEvent.click(within(joinDialog).getByRole('button', { name: 'Scan QR' }));
    const promptOverlay = await screen.findByTestId('guest-scanner-overlay');
    expect(promptOverlay).toHaveAttribute('data-phase', 'prompt');
    fireEvent.click(within(promptOverlay).getByTestId('guest-scanner-frame'));
    await waitFor(() => {
      expect(joinQueueAsGuest).toHaveBeenCalledWith(expect.objectContaining({ code: 'CED234' }));
    });
    await waitFor(() => expect(screen.queryByTestId('guest-scanner-overlay')).toBeNull());
  });

  it('renders vertical Queue & Business Type list with 6 bespoke SVGs and adapts Operator artwork', async () => {
    let storeState: Store = { ...BASE_STORE };
    const queue: MainQueue = {
      id: 'q_op_1',
      operatorId: 'uid-21',
      teamId: null,
      name: 'Main Desk',
      code: 'OPR123',
      inviteToken: 'inv_operator_123456',
      status: 'open',
      capacity: null,
      version: 1,
      nextTicketSeq: 2,
      nowServingSeq: 1,
      createdAtMs: 1_766_000_000_000,
      closedAtMs: null,
      waitingCount: 1,
      servingCount: 0,
    };
    const ticket: Ticket = {
      id: 'tk_op_1',
      queueId: 'q_op_1',
      subQueueId: null,
      ticketSeq: 2,
      eventSeq: 1,
      code: '#002',
      status: 'waiting',
      guestDeviceId: 'dev_1',
      guestName: 'Omar',
      locale: 'en',
      alarmMode: false,
      calledByIdentity: null,
      orderTotalMinor: 0,
      sortOrder: 2,
      createdAtMs: 1_766_000_000_000,
      calledAtMs: null,
      enRouteAtMs: null,
      completedAtMs: null,
      cancelledAtMs: null,
    };

    const storeRepo: StoreRepository = {
      getMyStore: vi.fn().mockImplementation(async () => storeState),
      updateMyStore: vi.fn().mockImplementation(async (patch) => {
        storeState = { ...storeState, ...patch };
        return storeState;
      }),
      deleteAccount: vi.fn(async () => {}),
    };
    const qRepo = makeQueueRepo({
      listQueues: vi.fn().mockResolvedValue([queue]),
      getQueueState: vi.fn().mockResolvedValue({
        queue,
        tickets: [ticket],
        waitingCount: 1,
        servingCount: 0,
      }),
    });

    render(
      <QalartApp
        skipPreferencesLoad
        initialOnboardingDone
        initialRole="operator"
        authBridge={makeAuthBridge()}
        storeRepository={storeRepo}
        queueRepository={qRepo}
      />,
    );

    // Initial Operator hero & ticket cards adapt to cafe_bakery (QalartArt key 'cafe') once store loads.
    await waitFor(() => {
      const heroBefore = screen.getByTestId('operator-hero-card');
      expect(heroBefore).toHaveAttribute('data-specialty', 'cafe_bakery');
      expect(heroBefore.querySelector('[data-specialty-art="cafe"]')).toBeTruthy();
    });

    // Open Store Identity sheet via Drawer -> Settings -> Store & Printer.
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.click(await screen.findByRole('button', { name: /^Settings$/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Store/i }));
    const dialog = await screen.findByRole('dialog', { name: 'Store Identity' });

    // Open dedicated Queue & Business Type picker page.
    fireEvent.click(within(dialog).getByTestId('open-biztype-row'));
    const bizSheet = await screen.findByTestId('biztype-sheet');
    const list = within(bizSheet).getByTestId('specialty-vertical-list');
    expect(list.className).toContain('bzs');
    expect(list.className).not.toContain('tile-grid');
    expect(within(list).getAllByRole('radio')).toHaveLength(6);

    for (const [bizKey, title] of [
      ['cafe', 'Café'],
      ['restaurant', 'Restaurant'],
      ['clinic', 'Clinic'],
      ['salon', 'Salon'],
      ['office', 'Service Desk'],
      ['retail', 'Retail'],
    ] as const) {
      expect(within(list).getByText(title)).toBeInTheDocument();
      expect(list.querySelector(`[data-specialty-art="${bizKey}"]`)).toBeTruthy();
    }

    // Select Bank & Service Desk (auto-saves and returns to Store Identity).
    fireEvent.click(within(list).getByTestId('specialty-option-bank_service'));
    const mainDialog = await screen.findByRole('dialog', { name: 'Store Identity' });

    // Opening Hours live directly inside Basic Information; Currency opens a clean dedicated picker sheet.
    expect(within(mainDialog).queryByTestId('open-hours-currency-row')).not.toBeInTheDocument();
    expect(within(mainDialog).queryByRole('button', { name: 'Save Store' })).not.toBeInTheDocument();
    fireEvent.change(within(mainDialog).getByLabelText('Opening Time'), { target: { value: '09:00' } });
    fireEvent.change(within(mainDialog).getByLabelText('Closing Time'), { target: { value: '17:00' } });
    fireEvent.click(within(mainDialog).getByTestId('open-currency-picker-btn'));
    const curSheet = await screen.findByTestId('currency-picker-sheet');
    fireEvent.click(within(curSheet).getByTestId('currency-option-EUR'));
    const refreshedMain = await screen.findByRole('dialog', { name: 'Store Identity' });
    fireEvent.change(within(refreshedMain).getByLabelText('Phone'), { target: { value: '+49 30 123456' } });
    fireEvent.change(within(refreshedMain).getByLabelText('Address'), { target: { value: '7 Market Square' } });
    fireEvent.click(within(refreshedMain).getByRole('button', { name: 'Back' }));

    await waitFor(() => {
      expect(storeRepo.updateMyStore).toHaveBeenCalledWith({
        displayName: 'Cedar Roastery',
        specialty: 'bank_service',
        phone: '+49 30 123456',
        address: '7 Market Square',
        openingHours: '09:00 - 17:00',
        currency: 'EUR',
        receiptFooter: 'Thanks!',
      });
    });

    // Return from Settings to Home to inspect adapted Operator artwork.
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    // Operator hero (single waiting ticket #002) immediately adapts to bank_service (QalartArt key 'office')!
    const heroAfter = await screen.findByTestId('operator-hero-card');
    expect(heroAfter).toHaveAttribute('data-specialty', 'bank_service');
    expect(heroAfter.querySelector('[data-specialty-art="office"]')).toBeTruthy();
    expect(heroAfter).toHaveTextContent('002');
  });

  it('routes confirmed product_menu + subQueuePicker deep links into Sub-Queue Picker -> Menu Mode without calling joinQueueAsGuest prematurely', async () => {
    const deepLink: ParsedJoinPayload = {
      code: 'MNU456',
      inviteToken: 'inv_MenuLink_42',
      rawPayload: 'qalart://join?code=MNU456&t=inv_MenuLink_42',
    };

    const joinQueueAsGuest = vi.fn().mockResolvedValue(makeTicketResponse('cafe_bakery', 'Roast Lab'));
    const getPublicCatalogByQueueCode = vi.fn().mockResolvedValue({
      operatorId: 'op_mnu',
      categories: [{ id: 'cat_1', name: 'Drinks', sortOrder: 1 }],
      items: [
        {
          id: 'item_latte',
          categoryId: 'cat_1',
          name: 'Oat Latte',
          price: 5.5,
          foodArt: 'coffee_cup',
          imagePath: null,
          trackStock: false,
          stock: null,
          variants: [],
        },
      ],
    });
    const lookupPublicQueueDetails = vi.fn().mockResolvedValue({
      queue: {
        id: 'q_mnu_1',
        name: 'Espresso Bar',
        code: 'MNU456',
        status: 'open',
        capacity: null,
        version: 1,
        nowServingSeq: 0,
        createdAtMs: 1_766_000_000_000,
      },
      store: {
        id: 'store_mnu',
        displayName: 'Roast Lab',
        specialty: 'cafe_bakery',
        locale: 'en',
        currency: 'USD',
        openingHours: '07:00 - 19:00',
        queueMode: 'product_menu',
        subQueuePickerEnabled: true,
        allowGuestOrders: true,
        allowJoinWithoutOrdering: true,
      },
      matchedSubQueue: null,
      subQueuePickerEnabled: true,
      availableSubQueues: [
        { id: 'sq_tbl_1', code: 'TBL111', name: 'Table 1' },
        { id: 'sq_tbl_2', code: 'TBL222', name: 'Patio 2' },
      ],
    });

    const scanner = makeScannerBridge({
      getPendingDeepLink: vi.fn().mockResolvedValue(deepLink),
    });

    render(
      <QalartApp
        skipPreferencesLoad
        initialOnboardingDone
        initialRole="guest"
        queueRepository={makeQueueRepo({
          lookupPublicQueueDetails,
          getPublicCatalogByQueueCode,
          joinQueueAsGuest,
        })}
        qrScannerBridge={scanner}
      />,
    );

    // Step 1: Deep-link confirmation sheet opens.
    const modal = await screen.findByTestId('deeplink-confirm-modal');
    expect(await within(modal).findByText('Roast Lab')).toBeInTheDocument();
    expect(joinQueueAsGuest).not.toHaveBeenCalled();

    // Step 2: Confirm & Join hands off to Sub-Queue Picker — STILL zero joinQueueAsGuest call!
    fireEvent.click(within(modal).getByRole('button', { name: 'Confirm & Join' }));
    const pickerList = await screen.findByTestId('subqueue-picker-list');
    expect(within(pickerList).getByText('Table 1')).toBeInTheDocument();
    expect(within(pickerList).getByText('Patio 2')).toBeInTheDocument();
    expect(screen.queryByTestId('deeplink-confirm-modal')).not.toBeInTheDocument();
    expect(joinQueueAsGuest).not.toHaveBeenCalled();

    // Step 3: Selecting a Sub-Queue opens Product Menu Mode — STILL zero ghost ticket!
    fireEvent.click(within(pickerList).getByText('Table 1'));
    const menuView = await screen.findByTestId('guest-menu-view');
    expect(await within(menuView).findByText('Oat Latte')).toBeInTheDocument();
    expect(within(menuView).getByTestId('guest-menu-subqueue-badge')).toHaveTextContent('Table 1');
    expect(getPublicCatalogByQueueCode).toHaveBeenCalledWith('MNU456');
    expect(joinQueueAsGuest).not.toHaveBeenCalled();

    // Step 4: Only tapping "Join queue without ordering" (or confirming an order) creates the ticket.
    fireEvent.click(within(menuView).getByTestId('join-without-ordering-link'));
    await waitFor(() => {
      expect(joinQueueAsGuest).toHaveBeenCalledWith(
        expect.objectContaining({
          code: 'MNU456',
          subQueueId: 'sq_tbl_1',
          inviteToken: 'inv_MenuLink_42',
        }),
      );
    });
  });

  it('closes Settings and opens Sub-Queue Picker / Menu when a product_menu deep link is confirmed while on Settings', async () => {
    const deepLink: ParsedJoinPayload = {
      code: 'MNU789',
      inviteToken: 'inv_SettingsLink_7',
      rawPayload: 'qalart://join?code=MNU789&t=inv_SettingsLink_7',
    };

    const joinQueueAsGuest = vi.fn().mockResolvedValue(makeTicketResponse('cafe_bakery', 'Roast Lab'));
    const getPublicCatalogByQueueCode = vi.fn().mockResolvedValue({
      operatorId: 'op_mnu2',
      categories: [{ id: 'cat_1', name: 'Drinks', sortOrder: 1 }],
      items: [
        {
          id: 'item_matcha',
          categoryId: 'cat_1',
          name: 'Matcha Latte',
          price: 6.0,
          foodArt: 'matcha_cup',
          imagePath: null,
          trackStock: false,
          stock: null,
          variants: [],
        },
      ],
    });
    const lookupPublicQueueDetails = vi.fn().mockResolvedValue({
      queue: {
        id: 'q_mnu_2',
        name: 'Matcha Bar',
        code: 'MNU789',
        status: 'open',
        capacity: null,
        version: 1,
        nowServingSeq: 0,
        createdAtMs: 1_766_000_000_000,
      },
      store: {
        id: 'store_mnu2',
        displayName: 'Roast Lab',
        specialty: 'cafe_bakery',
        locale: 'en',
        currency: 'USD',
        openingHours: '07:00 - 19:00',
        queueMode: 'product_menu',
        subQueuePickerEnabled: true,
        allowGuestOrders: true,
        allowJoinWithoutOrdering: true,
      },
      matchedSubQueue: null,
      subQueuePickerEnabled: true,
      availableSubQueues: [
        { id: 'sq_tbl_a', code: 'TBLAAA', name: 'Counter A' },
      ],
    });

    const warmLinkHolder: { emit: ((p: ParsedJoinPayload) => void) | null } = { emit: null };
    const scanner = makeScannerBridge({
      onPendingExternalJoin: vi.fn().mockImplementation((listener) => {
        warmLinkHolder.emit = listener;
        return () => undefined;
      }),
    });

    render(
      <QalartApp
        skipPreferencesLoad
        initialOnboardingDone
        initialRole="guest"
        queueRepository={makeQueueRepo({
          lookupPublicQueueDetails,
          getPublicCatalogByQueueCode,
          joinQueueAsGuest,
        })}
        qrScannerBridge={scanner}
      />,
    );

    // Navigate to Settings (GuestQueueView unmounts).
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Menu' }));
    const drawer = screen.getByTestId('app-drawer');
    fireEvent.click(within(drawer).getByRole('button', { name: 'Settings' }));
    expect(screen.queryByTestId('app-drawer')).not.toBeInTheDocument();
    expect(await screen.findByTestId('settings-screen')).toBeInTheDocument();

    // Emit warm deep link while on Settings and confirm.
    warmLinkHolder.emit?.(deepLink);
    const modal = await screen.findByTestId('deeplink-confirm-modal');
    expect(await within(modal).findByText('Roast Lab')).toBeInTheDocument();
    fireEvent.click(within(modal).getByRole('button', { name: 'Confirm & Join' }));

    // Settings must close and GuestQueueView must mount directly into Sub-Queue Picker -> Menu.
    const pickerList = await screen.findByTestId('subqueue-picker-list');
    expect(screen.queryByTestId('settings-screen')).not.toBeInTheDocument();
    expect(within(pickerList).getByText('Counter A')).toBeInTheDocument();
    expect(screen.queryByTestId('deeplink-confirm-modal')).not.toBeInTheDocument();
    expect(joinQueueAsGuest).not.toHaveBeenCalled();

    fireEvent.click(within(pickerList).getByText('Counter A'));
    const menuView = await screen.findByTestId('guest-menu-view');
    expect(await within(menuView).findByText('Matcha Latte')).toBeInTheDocument();
    expect(joinQueueAsGuest).not.toHaveBeenCalled();
  });

  it('keeps completed ticket visible with Completed stamp (not Active passes) until cleared, and hides cancelled tickets', async () => {
    const completedState: GuestTicketStateResponse = {
      ...makeTicketResponse('cafe_bakery', 'Roast Lab'),
      ticket: {
        ...makeTicketResponse('cafe_bakery', 'Roast Lab').ticket,
        status: 'completed',
        completedAtMs: 1_766_000_050_000,
      },
    };
    const onTicketCompleted = vi.fn();
    const { GuestQueueView } = await import('@/components/GuestQueueView');
    const { unmount } = render(
      <GuestQueueView
        locale="en"
        notificationsEnabled
        queueRepository={makeQueueRepo()}
        initialTicketState={completedState}
        onTicketCompleted={onTicketCompleted}
      />,
    );

    // Completed pass is visible on the Pass screen with the goodbye headline, Completed
    // status, without replaying confetti/stamp or
    // inflating completedTicketsCount on mount.
    expect(await screen.findByTestId('guest-ticket-card')).toBeInTheDocument();
    expect(document.querySelector('.stpb')).toBeNull();
    expect(document.querySelector('.hro .pi.act')?.textContent).toContain('Completed');
    expect(screen.getByText('Enjoy')).toBeInTheDocument();
    // The round nav button on this screen already joins another queue.
    expect(screen.queryByTestId('guest-new-join-btn')).not.toBeInTheDocument();
    expect(onTicketCompleted).not.toHaveBeenCalled();
    expect(document.querySelector('.fx-stamp')).toBeNull();
    expect(document.querySelector('.fx-rain')).toBeNull();
    // Navigating back to Guest Home keeps the completed card visible with the .is-done stamp,
    // NOT listed under "Active passes".
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    const homeCard = await screen.findByTestId('guest-ticket-card');
    expect(homeCard.className).toContain('dn');
    expect(screen.getByTestId('guest-pass-done-stamp')).toBeInTheDocument();
    expect(screen.queryByText('Active passes')).not.toBeInTheDocument();
    // Right-click / long-press opens exact Pass Options sheet (Open Pass, Move to Archive; no Leave Queue on completed).
    fireEvent.contextMenu(homeCard);
    const passMenu = await screen.findByTestId('guest-pass-menu-sheet');
    expect(passMenu).toHaveTextContent('Open Pass');
    expect(passMenu).toHaveTextContent('Move to Archive');
    expect(passMenu).not.toHaveTextContent('Leave Queue');
    fireEvent.click(within(passMenu).getByRole('button', { name: /Open Pass/i }));
    // Joining again is the round nav button; the finished pass does not repeat it.
    expect(screen.queryByRole('button', { name: 'Join Another Queue' })).not.toBeInTheDocument();
    expect(screen.getByTestId('guest-ticket-card')).toBeInTheDocument();
    // Moving to Archive explicitly clears it from Join Home back to "No active passes".
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.contextMenu(await screen.findByTestId('guest-ticket-card'));
    const archiveMenu = await screen.findByTestId('guest-pass-menu-sheet');
    fireEvent.click(within(archiveMenu).getByRole('button', { name: /Move to Archive/i }));
    expect(await screen.findByText('No active passes')).toBeInTheDocument();
    unmount();

    const cancelledState: GuestTicketStateResponse = {
      ...makeTicketResponse('cafe_bakery', 'Roast Lab'),
      ticket: {
        ...makeTicketResponse('cafe_bakery', 'Roast Lab').ticket,
        status: 'cancelled',
        cancelledAtMs: 1_766_000_050_000,
      },
    };
    render(
      <GuestQueueView
        locale="en"
        notificationsEnabled
        queueRepository={makeQueueRepo()}
        initialTicketState={cancelledState}
      />,
    );
    expect(document.querySelector('.hd small')?.textContent).toBe('Cancelled');
    expect(document.querySelector('.stpb')).toBeNull();
    expect(document.querySelector('.hro .pi')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Join Another Queue' })).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Back' }));
    expect(await screen.findByText('No active passes')).toBeInTheDocument();
  });

  it('renders active pass menu title-only rows and leave confirm card above both shells', async () => {
    const state = makeTicketResponse('cafe_bakery', 'Roast Lab');
    const cancelled: GuestTicketStateResponse = {
      ...state,
      ticket: { ...state.ticket, status: 'cancelled', cancelledAtMs: 1_766_000_050_000 },
    };
    const cancelGuestTicket = vi.fn().mockResolvedValue(cancelled);
    const { GuestQueueView } = await import('@/components/GuestQueueView');
    render(
      <GuestQueueView
        locale="en"
        notificationsEnabled
        queueRepository={makeQueueRepo({ cancelGuestTicket })}
        initialTicketState={state}
      />,
    );

    // On the pass itself Leave is already on the page, so there is no second menu for it.
    await screen.findByRole('button', { name: 'Leave queue' });
    expect(screen.queryByRole('button', { name: 'Queue Options' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.contextMenu(await screen.findByRole('button', { name: /007/ }));
    const passMenu = await screen.findByTestId('guest-pass-menu-sheet');
    expect(within(passMenu).queryByRole('button', { name: /Archive/i })).toBeNull();
    expect(passMenu.querySelectorAll('.rt small')).toHaveLength(0);
    const menuDialog = passMenu.closest('[role="dialog"]');
    expect(menuDialog?.closest('.v3-guest-overlay')?.parentElement).toBe(document.body);
    fireEvent.click(within(passMenu).getByRole('button', { name: /Leave Queue/i }));

    const confirm = await screen.findByRole('dialog', { name: 'Cancel your ticket?' });
    expect(confirm.querySelector('.tkh .dg')?.textContent).toBe('007');
    expect(within(confirm).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Keep Ticket',
      'Leave queue',
    ]);
    expect(confirm.querySelector('.b2')).toBeNull();
    expect(confirm.querySelector('.bt.p')).toBeTruthy();
    expect(confirm.querySelector('.bt.d')).toBeTruthy();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Keep Ticket' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Cancel your ticket?' })).toBeNull(),
    );
    expect(cancelGuestTicket).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Leave queue' }));
    const confirmAgain = await screen.findByRole('dialog', { name: 'Cancel your ticket?' });
    fireEvent.click(within(confirmAgain).getByRole('button', { name: 'Leave queue' }));
    await waitFor(() =>
      expect(cancelGuestTicket).toHaveBeenCalledWith('tk_s21', 'tok_dl_1'),
    );
  });
});
