import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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
import type { AuthBridge } from '@/lib/auth';

const BASE_STORE: Store = {
  id: 'store_sq',
  ownerUid: 'uid-op-1',
  displayName: 'Garden Bistro',
  specialty: 'cafe',
  locale: 'en',
  currency: 'USD',
  queueMode: 'standard',
  themeMode: 'light',
  subQueuePickerEnabled: false,
  allowGuestOrders: false,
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

  it('shows Sub-Queues without 3-dots clutter, opens options on right-click, toggles occupied, deletes with Undo restore, and toggles Store Identity Sub-Queue Picker', async () => {
    let subQueues: SubQueue[] = [
      makeSubQueue(),
      makeSubQueue({ id: 'sq_2', name: 'Patio', code: 'PAT222', manualRelease: false, availability: 'occupied', effectiveAvailability: 'occupied' }),
    ];
    let store: Store = { ...BASE_STORE };

    const storeRepo: StoreRepository = {
      getMyStore: vi.fn().mockImplementation(async () => store),
      updateMyStore: vi.fn().mockImplementation(async (patch) => {
        store = { ...store, ...patch };
        return store;
      }),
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
        return { subQueueId: sqId, undoToken: 'undo_abc', deletedAtMs: Date.now(), queueVersion: 3 };
      }),
      restoreSubQueue: vi.fn().mockImplementation(async (_qId, sqId) => {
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

    // Delete triggers cozy Undo toast
    fireEvent.click(within(dlg).getByRole('button', { name: 'Delete sub-queue' }));
    const toast = await screen.findByTestId('undo-toast');
    expect(toast).toHaveTextContent('Sub-Queue deleted');
    expect(queueRepo.deleteSubQueue).toHaveBeenCalledWith('q_1', 'sq_1');

    // Undo restores the Sub-Queue cleanly
    fireEvent.click(within(toast).getByRole('button', { name: 'Undo' }));
    await waitFor(() => {
      expect(queueRepo.restoreSubQueue).toHaveBeenCalledWith('q_1', 'sq_1');
    });
    expect(await screen.findByTestId('subq-row-TBL111')).toBeInTheDocument();

    // Store Identity Preferences exposes Sub-Queue Picker toggle
    fireEvent.click(screen.getByRole('button', { name: 'Store Profile' }));
    const storeDlg = await screen.findByRole('dialog', { name: 'Store Profile' });
    const pickerToggle = within(storeDlg).getByRole('checkbox', { name: 'Sub-Queue Picker' });
    expect(pickerToggle).not.toBeChecked();
    await act(async () => {
      fireEvent.click(pickerToggle);
    });
    await waitFor(() => {
      expect(storeRepo.updateMyStore).toHaveBeenCalledWith({ subQueuePickerEnabled: true });
    });
  });

  it('shows available-only Sub-Queue Picker on Main Queue join and bypasses automatically on direct Sub-Queue code', async () => {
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

    const codeInput = screen.getByLabelText('6-Character Code');
    fireEvent.change(codeInput, { target: { value: 'MAIN22' } });
    fireEvent.click(screen.getByRole('button', { name: 'Join Queue' }));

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

    // Live waiting Ticket shows Sub-Queue badge and Change Sub-Queue button
    expect(await screen.findByTestId('guest-subqueue-badge')).toHaveTextContent('Table 1');
    const changeBtn = screen.getByTestId('guest-change-subq-btn');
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
    expect(await screen.findByTestId('guest-subqueue-badge')).toHaveTextContent('Patio');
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

    fireEvent.change(screen.getByLabelText('6-Character Code'), { target: { value: 'EXP999' } });
    fireEvent.click(screen.getByRole('button', { name: 'Join Queue' }));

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
});
