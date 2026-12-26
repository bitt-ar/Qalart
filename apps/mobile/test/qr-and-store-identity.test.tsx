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
    lookupPublicQueue: vi.fn(),
    joinQueueAsGuest: vi.fn(),
    getGuestTicketState: vi.fn(),
    cancelGuestTicket: vi.fn(),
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
      },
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
    expect(modal.querySelector('[data-specialty-art="clinic_pharmacy"]')).toBeTruthy();
    expect(joinQueueAsGuest).not.toHaveBeenCalled();

    // Cancel must dismiss without joining.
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

    // Resulting Guest Ticket pass dynamically renders clinic_pharmacy bespoke SVG artwork.
    const pass = await screen.findByTestId('guest-ticket-card');
    expect(pass).toHaveAttribute('data-specialty', 'clinic_pharmacy');
    expect(pass.querySelector('[data-specialty-art="clinic_pharmacy"]')).toBeTruthy();
    expect(within(pass).getByText('Clinic & Pharmacy')).toBeInTheDocument();
  });

  it('wires Guest Scan QR button to QalartQrScanner.scanJoinCode() with manual fallback', async () => {
    const joinQueueAsGuest = vi.fn().mockResolvedValue(makeTicketResponse('barber_salon', 'Trim Studio'));
    const scanJoinCode = vi
      .fn()
      .mockResolvedValueOnce({ cancelled: false, fallbackToManual: true, unavailable: true })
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

    // Web/manual fallback surfaces gentle unavailable message & focuses code input.
    fireEvent.click(screen.getByRole('button', { name: 'Scan QR' }));
    expect(
      await screen.findByText(/Camera scanning runs inside the Qalart Android app/i),
    ).toBeInTheDocument();
    expect(joinQueueAsGuest).not.toHaveBeenCalled();

    // Native valid scan joins with inviteToken & renders barber_salon artwork on ticket pass.
    fireEvent.click(screen.getByRole('button', { name: 'Scan QR' }));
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
    expect(pass.querySelector('[data-specialty-art="barber_salon"]')).toBeTruthy();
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

    // Initial Operator hero & ticket cards adapt to cafe_bakery once store loads.
    await waitFor(() => {
      const heroBefore = screen.getByTestId('operator-hero-card');
      expect(heroBefore).toHaveAttribute('data-specialty', 'cafe_bakery');
      expect(heroBefore.querySelector('[data-specialty-art="cafe_bakery"]')).toBeTruthy();
    });

    // Open Store Identity sheet via Store Profile tile.
    fireEvent.click(screen.getByRole('button', { name: 'Store Profile' }));
    const dialog = await screen.findByRole('dialog', { name: 'Store Identity' });

    // Assert vertical list (biz-list radiogroup, NOT a 2-column grid) with all 6 bespoke SVGs.
    const list = within(dialog).getByTestId('specialty-vertical-list');
    expect(list.className).toContain('biz-list');
    expect(list.className).not.toContain('tile-grid');
    expect(within(list).getAllByRole('radio')).toHaveLength(6);

    for (const [id, title] of [
      ['cafe_bakery', 'Café & Bakery'],
      ['restaurant_dining', 'Restaurant & Dining'],
      ['clinic_pharmacy', 'Clinic & Pharmacy'],
      ['barber_salon', 'Barber & Salon'],
      ['bank_service', 'Bank & Service Desk'],
      ['retail_general', 'Retail & General'],
    ] as const) {
      expect(within(list).getByText(title)).toBeInTheDocument();
      expect(list.querySelector(`[data-specialty-art="${id}"]`)).toBeTruthy();
    }

    // Select Bank & Service Desk and update Basic Information, Opening Hours, and Currency.
    fireEvent.click(within(list).getByTestId('specialty-option-bank_service'));
    fireEvent.change(within(dialog).getByLabelText('Phone'), { target: { value: '+49 30 123456' } });
    fireEvent.change(within(dialog).getByLabelText('Address'), { target: { value: '7 Market Square' } });
    fireEvent.change(within(dialog).getByLabelText('Opening Hours'), { target: { value: '09:00 - 17:00' } });
    fireEvent.change(within(dialog).getByLabelText('Currency'), { target: { value: 'EUR' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save Store' }));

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

    // Operator hero AND ticket row immediately adapt to bank_service!
    const heroAfter = await screen.findByTestId('operator-hero-card');
    expect(heroAfter).toHaveAttribute('data-specialty', 'bank_service');
    expect(heroAfter.querySelector('[data-specialty-art="bank_service"]')).toBeTruthy();
    const ticketRow = screen.getByTestId('ticket-row-#002');
    expect(ticketRow).toHaveAttribute('data-specialty', 'bank_service');
    expect(ticketRow.querySelector('[data-specialty-art="bank_service"]')).toBeTruthy();
  });
});
