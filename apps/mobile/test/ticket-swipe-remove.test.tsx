import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  MainQueue,
  QueueRepository,
  QueueStateResponse,
  Store,
  StoreRepository,
  Ticket,
} from '@qalart/shared';
import { QueueOptionsSheet } from '@/components/OperatorQueuesView';
import { QalartApp } from '@/components/QalartApp';
import type { AuthBridge } from '@/lib/auth';

const SAMPLE_STORE: Store = {
  id: 'store_swipe',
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

function makeQueue(overrides: Partial<MainQueue> = {}): MainQueue {
  return {
    id: 'q_main_1',
    operatorId: 'uid-1',
    teamId: null,
    name: 'Main Counter',
    code: 'ABC234',
    inviteToken: 'inv_initial_token_123456',
    status: 'open',
    capacity: 30,
    version: 1,
    nextTicketSeq: 3,
    nowServingSeq: 0,
    createdAtMs: 1_766_000_000_000,
    closedAtMs: null,
    waitingCount: 2,
    servingCount: 0,
    ...overrides,
  };
}

function makeTicket(seq: number, overrides: Partial<Ticket> = {}): Ticket {
  return {
    id: `tk_${seq}`,
    queueId: 'q_main_1',
    subQueueId: null,
    ticketSeq: seq,
    eventSeq: 1,
    code: `#${String(seq).padStart(3, '0')}`,
    status: 'waiting',
    guestDeviceId: `dev_guest_${seq}`,
    guestName: `Guest ${seq}`,
    locale: 'en',
    alarmMode: false,
    calledByIdentity: null,
    orderTotalMinor: 0,
    sortOrder: seq,
    createdAtMs: 1_766_000_000_000 + seq * 1000,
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
      session: { idToken: 'tok', uid: 'uid-1', email: 'op@example.test', displayName: 'Owner' },
    }),
    getIdToken: vi.fn().mockResolvedValue('tok'),
    signOut: vi.fn().mockResolvedValue(undefined),
  };
}

function makeStoreRepo(): StoreRepository {
  return {
    getMyStore: vi.fn().mockResolvedValue(SAMPLE_STORE),
    updateMyStore: vi.fn().mockResolvedValue(SAMPLE_STORE),
    deleteAccount: vi.fn(async () => {}),
  };
}

function dispatchPointer(
  el: Element,
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
  init: { clientX: number; clientY: number; pointerId?: number; pointerType?: string },
) {
  const evt = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: init.clientX,
    clientY: init.clientY,
  });
  Object.defineProperty(evt, 'pointerId', { value: init.pointerId ?? 1 });
  Object.defineProperty(evt, 'pointerType', { value: init.pointerType ?? 'touch' });
  fireEvent(el, evt);
}

describe('Queue ticket swipe-remove & plain action sheet icons', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('uses a plain danger ban icon in QueueOptionsSheet Blocked devices row', () => {
    const queue = makeQueue();
    render(
      <QueueOptionsSheet
        locale="en"
        queue={queue}
        showAllQueuesAction={false}
        onClose={vi.fn()}
        onQr={vi.fn()}
        onTv={vi.fn()}
        onTogglePause={vi.fn()}
        onSettings={vi.fn()}
        onBlockedDevices={vi.fn()}
        onAllQueues={vi.fn()}
        onCloseQueue={vi.fn()}
      />,
    );

    const blockedBtn = screen.getByTestId('queue-opt-blocked-devices');
    expect(blockedBtn.querySelector('.row-ico-plain.danger')).not.toBeNull();
    expect(blockedBtn.querySelector('.tone-coral, .tone-lav, .row-sq')).toBeNull();
    expect(blockedBtn.querySelector('.row-ico-plain.danger svg')).not.toBeNull();
  });

  it('wires AppShell swipe-remove to cancelTicket without banning or opening ConfirmBanSheet', async () => {
    let queue = makeQueue({ waitingCount: 2, version: 1 });
    let tickets: Ticket[] = [makeTicket(1), makeTicket(2)];

    const cancelTicket = vi.fn().mockImplementation(async (_qId: string, ticketId: string) => {
      const target = tickets.find((tk) => tk.id === ticketId)!;
      const cancelled = { ...target, status: 'cancelled' as const, eventSeq: target.eventSeq + 1, cancelledAtMs: Date.now() };
      tickets = tickets.map((tk) => (tk.id === ticketId ? cancelled : tk));
      queue = { ...queue, version: queue.version + 1, waitingCount: 1 };
      return { ticket: cancelled, queue };
    });

    const banTicketDevice = vi.fn();

    const queueRepo: QueueRepository = {
      createQueue: vi.fn(),
      listQueues: vi.fn().mockImplementation(async () => [queue]),
      getQueueState: vi.fn().mockImplementation(async () => ({
        queue,
        tickets,
        subQueues: [],
        waitingCount: tickets.filter((tk) => tk.status === 'waiting').length,
        servingCount: 0,
      })),
      updateQueue: vi.fn(),
      rotateInviteToken: vi.fn(),
      callTicket: vi.fn(),
      completeTicket: vi.fn(),
      moveTicketToBack: vi.fn(),
      cancelTicket,
      banTicketDevice,
      createSubQueue: vi.fn(),
      updateSubQueue: vi.fn(),
      deleteSubQueue: vi.fn(),
      restoreSubQueue: vi.fn(),
      lookupPublicQueue: vi.fn(),
      lookupPublicQueueDetails: vi.fn(),
      joinQueueAsGuest: vi.fn(),
      getGuestTicketState: vi.fn(),
      cancelGuestTicket: vi.fn(),
      switchTicketSubQueue: vi.fn(),
    };

    render(
      <QalartApp
        skipPreferencesLoad
        initialOnboardingDone
        initialRole="operator"
        authBridge={makeAuthBridge()}
        storeRepository={makeStoreRepo()}
        queueRepository={queueRepo}
      />,
    );

    await screen.findByTestId('operator-hero-card');
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    const row = await screen.findByTestId('ticket-row-#002');
    const body = row.querySelector('.swi');
    if (!body) throw new Error('Missing .swi');
    dispatchPointer(body, 'pointerdown', { clientX: 200, clientY: 20, pointerType: 'touch', pointerId: 1 });
    dispatchPointer(body, 'pointermove', { clientX: 40, clientY: 20, pointerType: 'touch', pointerId: 1 });
    dispatchPointer(body, 'pointerup', { clientX: 40, clientY: 20, pointerType: 'touch', pointerId: 1 });

    await waitFor(() => {
      expect(cancelTicket).toHaveBeenCalledWith('q_main_1', 'tk_2');
    });
    expect(banTicketDevice).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: 'Remove and ban device?' })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByTestId('ticket-row-#002')).not.toBeInTheDocument();
    });
    expect(await screen.findByTestId('remove-notice-toast')).toHaveTextContent(/Ticket removed · .?002/);
    fireEvent.click(screen.getByRole('button', { name: 'Close search' }));
    await waitFor(() => {
      expect(screen.getByTestId('operator-hero-card')).toHaveTextContent('001');
    });
  });
});
