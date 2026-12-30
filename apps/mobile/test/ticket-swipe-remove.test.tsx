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
import { ActiveQueueLivePanel, QueueOptionsSheet } from '@/components/OperatorQueuesView';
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

function swipeRow(rowContainer: HTMLElement, deltaX: number) {
  const body = rowContainer.querySelector('.q-swipe-body');
  if (!body) throw new Error('Missing .q-swipe-body');
  const startX = 200;
  dispatchPointer(body, 'pointerdown', { clientX: startX, clientY: 20, pointerType: 'touch', pointerId: 1 });
  dispatchPointer(body, 'pointermove', { clientX: startX + deltaX, clientY: 20, pointerType: 'touch', pointerId: 1 });
  dispatchPointer(body, 'pointerup', { clientX: startX + deltaX, clientY: 20, pointerType: 'touch', pointerId: 1 });
}

describe('Queue ticket swipe-remove & plain action sheet icons', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('swiping left removes directly, swiping right calls, and long-press sheet keeps Ban Device + Blocked devices with plain icons', async () => {
    const queue = makeQueue();
    const ticket = makeTicket(1);
    const state: QueueStateResponse = {
      queue,
      tickets: [ticket],
      subQueues: [],
      waitingCount: 1,
      servingCount: 0,
    };

    const onCallTicket = vi.fn();
    const onRemoveTicket = vi.fn();
    const onRequestBanTicket = vi.fn();
    const onOpenBlockedDevices = vi.fn();

    render(
      <ActiveQueueLivePanel
        locale="en"
        queues={[queue]}
        activeQueue={queue}
        queueState={state}
        busy={false}
        errorMessage={null}
        onOpenQueueMenu={vi.fn()}
        onOpenCreate={vi.fn()}
        onRefresh={vi.fn()}
        onCallTicket={onCallTicket}
        onCompleteTicket={vi.fn()}
        onMoveBackTicket={vi.fn()}
        onRemoveTicket={onRemoveTicket}
        onRequestBanTicket={onRequestBanTicket}
        onOpenBlockedDevices={onOpenBlockedDevices}
      />,
    );

    const row = screen.getByTestId('ticket-row-#001');
    expect(row.querySelector('.swipe-del')?.textContent).toContain('Delete');
    expect(row.querySelector('.swipe-del')?.textContent).not.toContain('Ban Device');

    // Swipe right -> Call
    swipeRow(row, 160);
    expect(onCallTicket).toHaveBeenCalledTimes(1);
    expect(onCallTicket).toHaveBeenCalledWith(ticket);
    expect(onRemoveTicket).not.toHaveBeenCalled();
    expect(onRequestBanTicket).not.toHaveBeenCalled();

    // Swipe left -> Remove directly (never Ban)
    swipeRow(row, -160);
    await waitFor(() => {
      expect(onRemoveTicket).toHaveBeenCalledTimes(1);
    });
    expect(onRemoveTicket).toHaveBeenCalledWith(ticket);
    expect(onRequestBanTicket).not.toHaveBeenCalled();

    // Context menu / long-press -> opens ticket-actions-sheet with Ban Device and Blocked devices
    const body = row.querySelector('.q-swipe-body') as HTMLElement;
    fireEvent.contextMenu(body);
    const sheet = await screen.findByTestId('ticket-actions-sheet');

    const banBtn = within(sheet).getByRole('button', { name: 'Ban Device' });
    const banIconWrap = banBtn.querySelector('.row-ico-plain.danger');
    expect(banIconWrap).not.toBeNull();
    expect(banBtn.querySelector('.tone-coral, .tone-lav, .row-sq')).toBeNull();
    expect(banBtn.querySelector('svg[data-toast-art="ban"]')).not.toBeNull();

    const blockedBtn = within(sheet).getByTestId('ticket-opt-blocked-devices');
    const blockedIconWrap = blockedBtn.querySelector('.row-ico-plain');
    expect(blockedIconWrap).not.toBeNull();
    expect(blockedBtn.querySelector('.tone-coral, .tone-lav, .row-sq')).toBeNull();
    expect(blockedBtn.querySelector('svg[data-toast-art="ban"]')).not.toBeNull();
    expect(blockedBtn.querySelector('rect, circle[fill*="toast-accent-soft"]')).toBeNull();

    fireEvent.click(banBtn);
    expect(onRequestBanTicket).toHaveBeenCalledTimes(1);
    expect(onRequestBanTicket).toHaveBeenCalledWith(ticket);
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
    expect(blockedBtn.querySelector('svg[data-toast-art="ban"]')).not.toBeNull();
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
        initialQueueListView
        authBridge={makeAuthBridge()}
        storeRepository={makeStoreRepo()}
        queueRepository={queueRepo}
      />,
    );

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
    expect(await screen.findByTestId('remove-notice-toast')).toHaveTextContent('Ticket removed · #002');
    expect(screen.getByTestId('operator-hero-card')).toHaveTextContent('001');
  });
});
