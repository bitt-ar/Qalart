import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  GuestTicketStateResponse,
  MainQueue,
  PublicQueueLookupResponse,
  PublicSubQueue,
  QueueRepository,
  QueueStateResponse,
  Store,
  StoreRepository,
  SubQueue,
  Ticket,
} from '@qalart/shared';
import { QalartApp } from '@/components/QalartApp';
import { CreateSubQueueSheet, SubQueueSettingsSheet } from '@/components/SubQueueSheets';
import type { AuthBridge } from '@/lib/auth';

const BASE_STORE: Store = {
  id: 'store_sq',
  ownerUid: 'uid-op-1',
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

function makeQueue(overrides: Partial<MainQueue> = {}): MainQueue {
  return {
    id: 'q_1',
    operatorId: 'uid-op-1',
    teamId: null,
    name: 'Main Dining',
    code: 'MAIN22',
    inviteToken: 'inv_1234567890123456',
    status: 'open',
    capacity: 30,
    version: 2,
    nextTicketSeq: 3,
    nowServingSeq: 0,
    createdAtMs: 1_766_000_000_000,
    closedAtMs: null,
    waitingCount: 1,
    servingCount: 0,
    ...overrides,
  };
}

function makeSubQueue(overrides: Partial<SubQueue> = {}): SubQueue {
  return {
    id: 'sq_1',
    queueId: 'q_1',
    operatorId: 'uid-op-1',
    name: 'Table 1',
    code: 'TBL111',
    capacity: 4,
    manualRelease: true,
    availability: 'open',
    effectiveAvailability: 'open',
    activeCount: 1,
    waitingCount: 1,
    deletedAtMs: null,
    createdAtMs: 1_766_000_000_000,
    updatedAtMs: 1_766_000_000_000,
    ...overrides,
  };
}

function makePublicSubQueue(overrides: Partial<PublicSubQueue> = {}): PublicSubQueue {
  return {
    id: 'sq_1',
    queueId: 'q_1',
    name: 'Table 1',
    code: 'TBL111',
    capacity: 4,
    manualRelease: false,
    availability: 'open',
    effectiveAvailability: 'open',
    activeCount: 0,
    createdAtMs: 1_766_000_000_000,
    ...overrides,
  };
}

function makeTicket(overrides: Partial<Ticket> = {}): Ticket {
  return {
    id: 'tk_1',
    queueId: 'q_1',
    subQueueId: 'sq_1',
    ticketSeq: 1,
    eventSeq: 1,
    code: '#001',
    status: 'waiting',
    guestDeviceId: 'dev_1',
    guestName: 'Sara',
    locale: 'en',
    alarmMode: false,
    calledByIdentity: null,
    orderTotalMinor: 0,
    sortOrder: 1,
    createdAtMs: 1_766_000_000_000,
    calledAtMs: null,
    enRouteAtMs: null,
    completedAtMs: null,
    cancelledAtMs: null,
    ...overrides,
  };
}

function makeAuthBridge(): AuthBridge {
  return {
    signInWithGoogle: vi.fn().mockResolvedValue({
      ok: true,
      session: { idToken: 'tok', uid: 'uid-op-1', email: 'op@test', displayName: 'Owner' },
    }),
    getIdToken: vi.fn().mockResolvedValue('tok'),
    signOut: vi.fn().mockResolvedValue(undefined),
  };
}

function makeBaseQueueRepo(overrides: Partial<QueueRepository> = {}): QueueRepository {
  return {
    createQueue: vi.fn(),
    listQueues: vi.fn().mockResolvedValue([makeQueue()]),
    getQueueState: vi.fn().mockResolvedValue({
      queue: makeQueue(),
      tickets: [makeTicket()],
      subQueues: [makeSubQueue()],
      waitingCount: 1,
      servingCount: 0,
    } satisfies QueueStateResponse),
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
    lookupPublicQueue: vi.fn().mockResolvedValue(null),
    lookupPublicQueueDetails: vi.fn().mockResolvedValue(null),
    joinQueueAsGuest: vi.fn(),
    getGuestTicketState: vi.fn(),
    cancelGuestTicket: vi.fn(),
    switchTicketSubQueue: vi.fn(),
    ...overrides,
  };
}

describe('Sub-Queues, Picker, Manual Release & Switch client seams (Ticket #20)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows Sub-Queues without 3-dots clutter, opens options on right-click, toggles occupied, deletes with HMAC Undo token restore, and toggles Store Identity Sub-Queue Picker', async () => {
    let subQueues: SubQueue[] = [
      makeSubQueue(),
      makeSubQueue({
        id: 'sq_2',
        name: 'Patio',
        code: 'PAT222',
        manualRelease: false,
        availability: 'occupied',
        effectiveAvailability: 'occupied',
      }),
    ];
    let store: Store = { ...BASE_STORE };

    const storeRepo: StoreRepository = {
      getMyStore: vi.fn().mockImplementation(async () => store),
      updateMyStore: vi.fn().mockImplementation(async (patch) => {
        store = { ...store, ...patch };
        return store;
      }),
      deleteAccount: vi.fn(async () => {}),
    };

    const queueRepo = makeBaseQueueRepo({
      getQueueState: vi.fn().mockImplementation(async () => ({
        queue: makeQueue(),
        tickets: [makeTicket()],
        subQueues: [...subQueues],
        waitingCount: 1,
        servingCount: 0,
      })),
      updateSubQueue: vi.fn().mockImplementation(async (_qId, sqId, patch) => {
        subQueues = subQueues.map((s) =>
          s.id === sqId
            ? {
                ...s,
                ...patch,
                effectiveAvailability: patch.availability ?? s.effectiveAvailability,
              }
            : s,
        );
        return subQueues.find((s) => s.id === sqId)!;
      }),
      deleteSubQueue: vi.fn().mockImplementation(async (_qId, sqId) => {
        subQueues = subQueues.filter((s) => s.id !== sqId);
        return {
          subQueueId: sqId,
          undoToken: 'signed.undo_abc',
          deletedAtMs: Date.now(),
          queueVersion: 3,
        };
      }),
      restoreSubQueue: vi.fn().mockImplementation(async (_qId, sqId, _undoToken) => {
        const restored = makeSubQueue({ id: sqId });
        subQueues = [restored, ...subQueues];
        return restored;
      }),
    });

    render(
      <QalartApp
        skipPreferencesLoad
        initialOnboardingDone
        initialRole="operator"
        initialLocale="en"
        authBridge={makeAuthBridge()}
        storeRepository={storeRepo}
        queueRepository={queueRepo}
      />,
    );

    // Home stays 1:1 clean (no Sub-Queues list on Home); Sub-Queues live inside Queues directory
    await screen.findByTestId('operator-hero-card');
    expect(screen.queryByTestId('subq-row-TBL111')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'All queues' }));

    const row = await screen.findByTestId('subq-row-TBL111');
    expect(within(row).getByTestId('subq-qr-TBL111')).toBeInTheDocument();
    // Zero 3-dots menu button clutter
    expect(within(row).queryByText('...')).not.toBeInTheDocument();
    expect(within(row).queryByText('⋮')).not.toBeInTheDocument();
    expect(within(row).queryByLabelText(/more/i)).not.toBeInTheDocument();

    // Right-click opens Sub-Queue Options menu
    fireEvent.contextMenu(row);
    const dlg = await screen.findByRole('dialog', { name: 'Sub-Queue Options' });
    expect(within(dlg).getByRole('button', { name: 'QR code' })).toBeInTheDocument();
    expect(within(dlg).getByRole('button', { name: 'Rename' })).toBeInTheDocument();
    expect(within(dlg).getByRole('button', { name: 'Mark occupied' })).toBeInTheDocument();
    expect(within(dlg).getByRole('button', { name: 'Settings' })).toBeInTheDocument();

    // Delete triggers cozy Undo toast with close button
    fireEvent.click(within(dlg).getByRole('button', { name: 'Delete sub-queue' }));
    const toast = await screen.findByTestId('undo-toast');
    expect(toast).toHaveTextContent('Sub-Queue deleted');
    expect(within(toast).getByTestId('undo-toast-dismiss')).toBeInTheDocument();
    expect(queueRepo.deleteSubQueue).toHaveBeenCalledWith('q_1', 'sq_1');

    // Undo passes the HMAC undoToken to restoreSubQueue
    fireEvent.click(within(toast).getByRole('button', { name: 'Undo' }));
    await waitFor(() => {
      expect(queueRepo.restoreSubQueue).toHaveBeenCalledWith('q_1', 'sq_1', 'signed.undo_abc');
    });
    expect(await screen.findByTestId('subq-row-TBL111')).toBeInTheDocument();

    // Store Identity Preferences exposes Sub-Queue Picker toggle (back to Home -> Drawer -> Settings)
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Menu' }));
    fireEvent.click(await screen.findByRole('button', { name: /^Settings$/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Store/i }));
    const storeDlg = await screen.findByRole('dialog', { name: 'Store Identity' });
    const pickerToggle = within(storeDlg).getByRole('switch', { name: 'Sub-Queue Picker' });
    expect(pickerToggle).not.toBeChecked();
    await act(async () => {
      fireEvent.click(pickerToggle);
    });
    await waitFor(() => {
      expect(storeRepo.updateMyStore).toHaveBeenCalledWith({ subQueuePickerEnabled: true });
    });
  });

  it('auto-dismisses undo toast after 6 seconds and supports manual dismiss button (F6)', async () => {
    let subQueues: SubQueue[] = [makeSubQueue()];
    const queueRepo = makeBaseQueueRepo({
      getQueueState: vi.fn().mockImplementation(async () => ({
        queue: makeQueue(),
        tickets: [makeTicket()],
        subQueues: [...subQueues],
        waitingCount: 1,
        servingCount: 0,
      })),
      deleteSubQueue: vi.fn().mockImplementation(async (_qId, sqId) => {
        subQueues = subQueues.filter((s) => s.id !== sqId);
        return {
          subQueueId: sqId,
          undoToken: 'signed.undo_timer',
          deletedAtMs: Date.now(),
          queueVersion: 3,
        };
      }),
    });

    render(
      <QalartApp
        skipPreferencesLoad
        initialOnboardingDone
        initialRole="operator"
        initialLocale="en"
        authBridge={makeAuthBridge()}
        storeRepository={{
          getMyStore: vi.fn().mockResolvedValue(BASE_STORE),
          updateMyStore: vi.fn().mockResolvedValue(BASE_STORE),
          deleteAccount: vi.fn(async () => {}),
        }}
        queueRepository={queueRepo}
      />,
    );

    // Home stays 1:1 clean (no Sub-Queues list on Home); Sub-Queues live inside Queues directory
    await screen.findByTestId('operator-hero-card');
    expect(screen.queryByTestId('subq-row-TBL111')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'All queues' }));

    const row = await screen.findByTestId('subq-row-TBL111');
    vi.useFakeTimers();

    fireEvent.contextMenu(row);
    const dlg = screen.getByRole('dialog', { name: 'Sub-Queue Options' });
    await act(async () => {
      fireEvent.click(within(dlg).getByRole('button', { name: 'Delete sub-queue' }));
    });
    expect(screen.getByTestId('undo-toast')).toBeInTheDocument();

    // Still visible at 5.9s
    await act(async () => {
      vi.advanceTimersByTime(5900);
    });
    expect(screen.getByTestId('undo-toast')).toBeInTheDocument();

    // Auto-dismissed at 6.0s
    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    expect(screen.queryByTestId('undo-toast')).not.toBeInTheDocument();
  });

  it('allows manual dismiss of undo toast via close button (F6)', async () => {
    let subQueues: SubQueue[] = [makeSubQueue()];
    const queueRepo = makeBaseQueueRepo({
      getQueueState: vi.fn().mockImplementation(async () => ({
        queue: makeQueue(),
        tickets: [makeTicket()],
        subQueues: [...subQueues],
        waitingCount: 1,
        servingCount: 0,
      })),
      deleteSubQueue: vi.fn().mockImplementation(async (_qId, sqId) => {
        subQueues = subQueues.filter((s) => s.id !== sqId);
        return {
          subQueueId: sqId,
          undoToken: 'signed.undo_x',
          deletedAtMs: Date.now(),
          queueVersion: 3,
        };
      }),
    });

    render(
      <QalartApp
        skipPreferencesLoad
        initialOnboardingDone
        initialRole="operator"
        initialLocale="en"
        authBridge={makeAuthBridge()}
        storeRepository={{
          getMyStore: vi.fn().mockResolvedValue(BASE_STORE),
          updateMyStore: vi.fn().mockResolvedValue(BASE_STORE),
          deleteAccount: vi.fn(async () => {}),
        }}
        queueRepository={queueRepo}
      />,
    );

    // Home stays 1:1 clean (no Sub-Queues list on Home); Sub-Queues live inside Queues directory
    await screen.findByTestId('operator-hero-card');
    expect(screen.queryByTestId('subq-row-TBL111')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.click(within(screen.getByTestId('app-drawer')).getByRole('button', { name: /^Queues/ }));

    const row = await screen.findByTestId('subq-row-TBL111');
    fireEvent.contextMenu(row);
    const dlg = await screen.findByRole('dialog', { name: 'Sub-Queue Options' });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Delete sub-queue' }));
    const toast = await screen.findByTestId('undo-toast');

    fireEvent.click(within(toast).getByTestId('undo-toast-dismiss'));
    expect(screen.queryByTestId('undo-toast')).not.toBeInTheDocument();
  });

  it('shows available-only Sub-Queue Picker on Main Queue join and supports switching with move-to-back confirm', async () => {
    const pubSub1 = makePublicSubQueue({ id: 'sq_open', name: 'Table 1', code: 'TBL111' });
    const pubSub2 = makePublicSubQueue({ id: 'sq_patio', name: 'Patio', code: 'PAT222' });

    const joinResponse: GuestTicketStateResponse = {
      ticket: {
        id: 'tk_10',
        queueId: 'q_1',
        subQueueId: 'sq_open',
        ticketSeq: 10,
        eventSeq: 1,
        code: '#010',
        status: 'waiting',
        guestName: 'Nadia',
        locale: 'en',
        calledByIdentity: null,
        sortOrder: 10,
        createdAtMs: 1_766_000_000_000,
        calledAtMs: null,
        enRouteAtMs: null,
        completedAtMs: null,
        cancelledAtMs: null,
      },
      queue: {
        id: 'q_1',
        name: 'Main Dining',
        code: 'MAIN22',
        status: 'open',
        capacity: 30,
        version: 4,
        nowServingSeq: 0,
        createdAtMs: 1_766_000_000_000,
        subQueuePickerEnabled: true,
      },
      subQueue: pubSub1,
      availableSubQueues: [pubSub2],
      subQueuePickerEnabled: true,
      aheadCount: 2,
      ticketToken: 'tok_guest_10',
    };

    const queueRepo = makeBaseQueueRepo({
      lookupPublicQueueDetails: vi.fn().mockImplementation(async (code: string): Promise<PublicQueueLookupResponse> => {
        if (code === 'MAIN22') {
          return {
            queue: joinResponse.queue,
            matchedSubQueue: null,
            subQueuePickerEnabled: true,
            availableSubQueues: [pubSub1, pubSub2],
          };
        }
        return {
          queue: joinResponse.queue,
          matchedSubQueue: pubSub1,
          subQueuePickerEnabled: true,
          availableSubQueues: [pubSub1, pubSub2],
        };
      }),
      joinQueueAsGuest: vi.fn().mockResolvedValue(joinResponse),
      switchTicketSubQueue: vi.fn().mockResolvedValue({
        ...joinResponse,
        ticket: { ...joinResponse.ticket, subQueueId: 'sq_patio', eventSeq: 2, sortOrder: 15 },
        subQueue: pubSub2,
        availableSubQueues: [pubSub1],
        aheadCount: 4,
      }),
    });

    render(
      <QalartApp
        skipPreferencesLoad
        initialOnboardingDone
        initialRole="guest"
        initialLocale="en"
        authBridge={makeAuthBridge()}
        queueRepository={queueRepo}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Join Queue' }));
    const joinDlg = await screen.findByRole('dialog', { name: 'Join a Queue' });
    fireEvent.change(within(joinDlg).getByLabelText('6-Character Code'), {
      target: { value: 'MAIN22' },
    });
    fireEvent.click(within(joinDlg).getByRole('button', { name: 'Join Queue' }));

    // Sub-Queue Picker pop-up opens with ONLY available options
    const picker = await screen.findByRole('dialog', { name: 'Choose a Sub-Queue' });
    expect(within(picker).getByRole('button', { name: /Table 1/i })).toBeInTheDocument();
    expect(within(picker).getByRole('button', { name: /Patio/i })).toBeInTheDocument();

    fireEvent.click(within(picker).getByRole('button', { name: /Table 1/i }));
    await waitFor(() => {
      expect(queueRepo.joinQueueAsGuest).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'MAIN22', subQueueId: 'sq_open' }),
      );
    });

    // Live waiting Ticket shows Change Sub-Queue row INSIDE guest-ticket-card
    const changeBtn = await screen.findByTestId('guest-change-subq-btn');
    expect(changeBtn).toHaveTextContent('Table 1');
    expect(screen.getByTestId('guest-ticket-card').contains(changeBtn)).toBe(true);
    fireEvent.click(changeBtn);

    const switchDlg = await screen.findByRole('dialog', { name: 'Switch Sub-Queue' });
    fireEvent.click(within(switchDlg).getByRole('button', { name: /Patio/i }));

    // Move-to-back fairness confirmation dialog
    const confirmDlg = await screen.findByRole('dialog', { name: 'Move to back of queue?' });
    expect(confirmDlg).toHaveTextContent('back of the Main Queue');
    fireEvent.click(within(confirmDlg).getByRole('button', { name: 'Switch & Move to Back' }));

    await waitFor(() => {
      expect(queueRepo.switchTicketSubQueue).toHaveBeenCalledWith('tk_10', 'tok_guest_10', {
        targetSubQueueId: 'sq_patio',
      });
    });
    expect(await screen.findByTestId('guest-change-subq-btn')).toHaveTextContent('Patio');
  });

  it('allows waiting Guest to switch by Sub-Queue code even when Sub-Queue Picker is OFF, including via Join sheet (F4)', async () => {
    const pubSub1 = makePublicSubQueue({ id: 'sq_a', name: 'Table 1', code: 'TBL111' });
    const pubSub2 = makePublicSubQueue({ id: 'sq_b', name: 'Patio', code: 'PAT222' });

    const waitingResp: GuestTicketStateResponse = {
      ticket: {
        id: 'tk_33',
        queueId: 'q_1',
        subQueueId: 'sq_a',
        ticketSeq: 33,
        eventSeq: 1,
        code: '#033',
        status: 'waiting',
        guestName: 'Amine',
        locale: 'en',
        calledByIdentity: null,
        sortOrder: 33,
        createdAtMs: 1_766_000_000_000,
        calledAtMs: null,
        enRouteAtMs: null,
        completedAtMs: null,
        cancelledAtMs: null,
      },
      queue: {
        id: 'q_1',
        name: 'Main Dining',
        code: 'MAIN22',
        status: 'open',
        capacity: 30,
        version: 4,
        nowServingSeq: 0,
        createdAtMs: 1_766_000_000_000,
        subQueuePickerEnabled: false,
      },
      subQueue: pubSub1,
      availableSubQueues: [pubSub2],
      subQueuePickerEnabled: false,
      aheadCount: 1,
      ticketToken: 'tok_guest_33',
    };

    const queueRepo = makeBaseQueueRepo({
      lookupPublicQueueDetails: vi.fn().mockImplementation(async (code: string): Promise<PublicQueueLookupResponse> => ({
        queue: waitingResp.queue,
        matchedSubQueue: code === 'PAT222' ? pubSub2 : pubSub1,
        subQueuePickerEnabled: false,
        availableSubQueues: [pubSub1, pubSub2],
      })),
      joinQueueAsGuest: vi.fn().mockResolvedValue(waitingResp),
      switchTicketSubQueue: vi.fn().mockResolvedValue({
        ...waitingResp,
        ticket: { ...waitingResp.ticket, subQueueId: 'sq_b', eventSeq: 2, sortOrder: 40 },
        subQueue: pubSub2,
      }),
    });

    render(
      <QalartApp
        skipPreferencesLoad
        initialOnboardingDone
        initialRole="guest"
        initialLocale="en"
        authBridge={makeAuthBridge()}
        queueRepository={queueRepo}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Join Queue' }));
    const joinDlg = await screen.findByRole('dialog', { name: 'Join a Queue' });
    fireEvent.change(within(joinDlg).getByLabelText('6-Character Code'), {
      target: { value: 'TBL111' },
    });
    fireEvent.click(within(joinDlg).getByRole('button', { name: 'Join Queue' }));

    // Picker OFF: secondary "Switch by Sub-Queue code" button is STILL available on waiting ticket
    const switchBtn = await screen.findByTestId('guest-change-subq-btn');
    expect(switchBtn).toHaveTextContent('Switch by Sub-Queue code');
    fireEvent.click(switchBtn);

    const switchDlg = await screen.findByRole('dialog', { name: 'Switch Sub-Queue' });
    // Picker list is NOT rendered when Picker is OFF; full page closes via its Back button.
    expect(within(switchDlg).queryByTestId('switch-subqueue-list')).not.toBeInTheDocument();
    expect(within(switchDlg).queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
    fireEvent.click(within(switchDlg).getByRole('button', { name: 'Switch by Sub-Queue code' }));
    expect(within(switchDlg).getByText('Enter a 6-character queue code.')).toHaveClass('errt');
    fireEvent.click(within(switchDlg).getByRole('button', { name: 'Back' }));

    // Guest Pass keeps the v3 bottom nav; go back to Guest Home to reopen Join sheet via center + FAB.
    expect(screen.queryByRole('navigation', { name: 'Primary navigation' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Join queue' }));
    const joinDlg2 = await screen.findByRole('dialog', { name: 'Join a Queue' });
    fireEvent.change(within(joinDlg2).getByLabelText('6-Character Code'), {
      target: { value: 'PAT222' },
    });
    fireEvent.click(within(joinDlg2).getByRole('button', { name: 'Join Queue' }));

    const confirmDlg = await screen.findByRole('dialog', { name: 'Move to back of queue?' });
    expect(confirmDlg).toHaveTextContent('Patio');
    fireEvent.click(within(confirmDlg).getByRole('button', { name: 'Switch & Move to Back' }));

    await waitFor(() => {
      expect(queueRepo.switchTicketSubQueue).toHaveBeenCalledWith('tk_33', 'tok_guest_33', {
        targetSubQueueCode: 'PAT222',
      });
    });
    expect(queueRepo.joinQueueAsGuest).toHaveBeenCalledTimes(1);
    expect(await screen.findByTestId('guest-change-subq-btn')).toHaveTextContent('Patio');
  });

  it('bypasses Sub-Queue Picker on direct Sub-Queue code and hides Change Sub-Queue once Ticket is called', async () => {
    const pubSub = makePublicSubQueue({ id: 'sq_direct', name: 'Express', code: 'EXP999' });
    const calledResp: GuestTicketStateResponse = {
      ticket: {
        id: 'tk_22',
        queueId: 'q_1',
        subQueueId: 'sq_direct',
        ticketSeq: 22,
        eventSeq: 2,
        code: '#022',
        status: 'called',
        guestName: '',
        locale: 'en',
        calledByIdentity: 'Counter 1',
        sortOrder: 22,
        createdAtMs: 1_766_000_000_000,
        calledAtMs: 1_766_000_010_000,
        enRouteAtMs: null,
        completedAtMs: null,
        cancelledAtMs: null,
      },
      queue: {
        id: 'q_1',
        name: 'Main Dining',
        code: 'MAIN22',
        status: 'open',
        capacity: 30,
        version: 5,
        nowServingSeq: 22,
        createdAtMs: 1_766_000_000_000,
        subQueuePickerEnabled: true,
      },
      subQueue: pubSub,
      availableSubQueues: [],
      subQueuePickerEnabled: true,
      aheadCount: 0,
      ticketToken: 'tok_guest_22',
    };

    const queueRepo = makeBaseQueueRepo({
      lookupPublicQueueDetails: vi.fn().mockResolvedValue({
        queue: calledResp.queue,
        matchedSubQueue: pubSub,
        subQueuePickerEnabled: true,
        availableSubQueues: [pubSub],
      } satisfies PublicQueueLookupResponse),
      joinQueueAsGuest: vi.fn().mockResolvedValue(calledResp),
    });

    render(
      <QalartApp
        skipPreferencesLoad
        initialOnboardingDone
        initialRole="guest"
        initialLocale="en"
        authBridge={makeAuthBridge()}
        queueRepository={queueRepo}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Join Queue' }));
    const joinDlg = await screen.findByRole('dialog', { name: 'Join a Queue' });
    fireEvent.change(within(joinDlg).getByLabelText('6-Character Code'), {
      target: { value: 'EXP999' },
    });
    fireEvent.click(within(joinDlg).getByRole('button', { name: 'Join Queue' }));

    await waitFor(() => {
      expect(queueRepo.joinQueueAsGuest).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'EXP999' }),
      );
    });
    expect(screen.queryByRole('dialog', { name: 'Choose a Sub-Queue' })).not.toBeInTheDocument();
    expect(await screen.findByTestId('guest-ticket-card')).toBeInTheDocument();
    // Switch button hidden once ticket is called!
    expect(screen.queryByTestId('guest-change-subq-btn')).not.toBeInTheDocument();
  });

  it('rejects invalid non-positive-integer capacity in CreateSubQueueSheet and SubQueueSettingsSheet instead of coercing to null (F5)', async () => {
    const onCreate = vi.fn().mockResolvedValue(undefined);
    const { unmount } = render(
      <CreateSubQueueSheet locale="en" busy={false} onClose={vi.fn()} onCreate={onCreate} />,
    );

    fireEvent.change(screen.getByLabelText('Sub-Queue Name'), { target: { value: 'Booth 1' } });
    for (const bad of ['0', '-5', '3.5', '100001', 'abc']) {
      fireEvent.change(screen.getByLabelText('Capacity (optional)'), { target: { value: bad } });
      fireEvent.click(screen.getByRole('button', { name: 'Add Sub-Queue' }));
      expect(screen.getByTestId('subq-capacity-error')).toBeInTheDocument();
      expect(onCreate).not.toHaveBeenCalled();
    }

    fireEvent.change(screen.getByLabelText('Capacity (optional)'), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Sub-Queue' }));
    await waitFor(() => {
      expect(onCreate).toHaveBeenCalledWith({
        name: 'Booth 1',
        capacity: 12,
        manualRelease: false,
      });
    });
    unmount();

    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <SubQueueSettingsSheet
        locale="en"
        subQueue={makeSubQueue({ capacity: 4 })}
        busy={false}
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );
    fireEvent.change(screen.getByLabelText('Capacity (optional)'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    expect(screen.getByTestId('subq-capacity-error')).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Capacity (optional)'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith({
        name: 'Table 1',
        capacity: null,
        manualRelease: true,
        availability: 'open',
      });
    });
  });
});
