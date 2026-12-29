import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { MainQueue, QueueBanRecord, QueueStateResponse, SubQueue, Ticket } from '@qalart/shared';
import {
  ImeInput,
  formatCatalogMoney,
  formatShortDeviceTag,
  normalizeLocalizedNumber,
  parseLocalizedInt,
  parseLocalizedNumber,
  priceFontScaleClass,
} from '@/lib/input-utils';
import { D1Adapter } from '@/lib/d1-adapter';
import { useDrawerSwipeDismiss } from '@/lib/motion';
import {
  ActiveQueueLivePanel,
  BlockedDevicesScreen,
  ConfirmBanSheet,
} from '@/components/OperatorQueuesView';
import { QToastArt, type QToastArtKind } from '@/components/QalartArt';
import { SubQueueOptionsSheet } from '@/components/SubQueueSheets';
import { TvBoardView } from '@/components/TvBoardView';

function DrawerSwipeHarness({
  isRtl = false,
  open,
  onClose,
}: {
  isRtl?: boolean;
  open: boolean;
  onClose: () => void;
}) {
  const swipe = useDrawerSwipeDismiss(isRtl, open, onClose);
  return (
    <aside
      data-testid="drawer"
      data-swiped-closed={swipe.swipedClosed ? 'true' : 'false'}
      style={swipe.style}
      {...swipe.handlers}
    >
      Drawer
    </aside>
  );
}

const SAMPLE_TICKET: Ticket = {
  id: 'tk_14',
  queueId: 'q_1',
  subQueueId: null,
  ticketSeq: 14,
  eventSeq: 1,
  code: '#014',
  status: 'waiting',
  guestName: 'Ahmed',
  guestDeviceId: 'dev_99a1b2c3a4f2',
  locale: 'en',
  alarmMode: false,
  calledByIdentity: null,
  orderItems: [],
  orderTotalMinor: 0,
  pendingChange: null,
  sortOrder: 14,
  createdAtMs: 1_766_000_000_000,
  calledAtMs: null,
  enRouteAtMs: null,
  completedAtMs: null,
  cancelledAtMs: null,
};

type ExtendedBan = QueueBanRecord & {
  subQueueId?: string | null;
  subQueueName?: string;
};

const SAMPLE_SUB_QUEUES: SubQueue[] = [
  {
    id: 'sq_tbl1',
    queueId: 'q_1',
    operatorId: 'op_1',
    name: 'Table 1',
    code: 'TBL101',
    capacity: 4,
    manualRelease: false,
    availability: 'open',
    effectiveAvailability: 'open',
    activeCount: 1,
    waitingCount: 1,
    deletedAtMs: null,
    createdAtMs: 1_766_000_000_000,
    updatedAtMs: 1_766_000_000_000,
  },
  {
    id: 'sq_tbl2',
    queueId: 'q_1',
    operatorId: 'op_1',
    name: 'Table 2',
    code: 'TBL102',
    capacity: 4,
    manualRelease: false,
    availability: 'open',
    effectiveAvailability: 'open',
    activeCount: 0,
    waitingCount: 0,
    deletedAtMs: null,
    createdAtMs: 1_766_000_000_000,
    updatedAtMs: 1_766_000_000_000,
  },
];

const SAMPLE_QUEUE: MainQueue = {
  id: 'q_1',
  operatorId: 'op_1',
  teamId: null,
  name: 'Main Queue',
  code: 'MAIN01',
  inviteToken: 'inv_1234567890123456',
  status: 'open',
  capacity: 40,
  version: 2,
  nextTicketSeq: 15,
  nowServingSeq: 0,
  createdAtMs: 1_766_000_000_000,
  closedAtMs: null,
  waitingCount: 1,
  servingCount: 0,
};

const SAMPLE_BANS: ExtendedBan[] = [
  {
    queueId: 'q_1',
    guestDeviceId: 'dev_99a1b2c3a4f2',
    deviceTag: '••••A4F2',
    guestName: 'Ahmed',
    ticketCode: '#014',
    subQueueId: null,
    reason: 'Repeated no-show',
    bannedByUid: 'op_1',
    bannedAtMs: 1_766_000_100_000,
  },
  {
    queueId: 'q_1',
    guestDeviceId: 'dev_11223344beef',
    deviceTag: '••••BEEF',
    guestName: 'Layla',
    ticketCode: '#022',
    subQueueId: 'sq_tbl1',
    subQueueName: 'Table 1',
    reason: 'Abusive language',
    bannedByUid: 'op_1',
    bannedAtMs: 1_766_000_200_000,
  },
  {
    queueId: 'q_1',
    guestDeviceId: 'dev_55667788cafe',
    deviceTag: '••••CAFE',
    guestName: 'Omar',
    ticketCode: '#031',
    subQueueId: 'sq_deleted_9',
    subQueueName: 'VIP Booth',
    reason: 'Spam joins',
    bannedByUid: 'op_1',
    bannedAtMs: 1_766_000_300_000,
  },
];

describe('input-utils', () => {
  it('normalizes Arabic-Indic, Persian digits, commas, and thousands separators', () => {
    expect(normalizeLocalizedNumber('١٥٠٠٫٥٠')).toBe('1500.50');
    expect(normalizeLocalizedNumber('۱۲۳۴.۵')).toBe('1234.5');
    expect(normalizeLocalizedNumber('12,50')).toBe('12.50');
    expect(normalizeLocalizedNumber('1,500.75')).toBe('1500.75');
    expect(normalizeLocalizedNumber('١٬٢٣٤٬٥٦٧', { allowDecimal: false })).toBe('1234567');
    expect(parseLocalizedNumber('١٢٥٫٥٠')).toBe(125.5);
    expect(parseLocalizedInt('٠٤٢')).toBe(42);
    expect(Number.isNaN(parseLocalizedNumber(''))).toBe(true);
  });

  it('formats zero-decimal currencies compactly and classifies long prices', () => {
    const jpy = formatCatalogMoney(1500, 'JPY', 'en');
    expect(jpy).not.toContain('.00');
    expect(priceFontScaleClass('$5.00')).toBe('');
    expect(priceFontScaleClass('EGP 10.00')).toBe('');
    expect(priceFontScaleClass('$10,000.00')).toBe('is-long');
    expect(priceFontScaleClass('$1,000,000.00')).toBe('is-xlong');
    expect(formatShortDeviceTag('dev_99a1b2c3a4f2')).toBe('••••A4F2');
  });

  it('emits Arabic IME updates immediately without overwriting the DOM input', () => {
    const onValueChange = vi.fn();
    render(<ImeInput aria-label="item-name" value="" onValueChange={onValueChange} />);
    const input = screen.getByLabelText('item-name') as HTMLInputElement;

    fireEvent.compositionStart(input);
    fireEvent.compositionUpdate(input, { target: { value: 'ق' } });
    fireEvent.change(input, { target: { value: 'قه' } });
    expect(onValueChange).toHaveBeenNthCalledWith(1, 'ق');
    expect(onValueChange).toHaveBeenNthCalledWith(2, 'قه');
    expect(input.value).toBe('قه');

    fireEvent.compositionEnd(input, { target: { value: 'قهوة عربية' } });
    expect(onValueChange).toHaveBeenNthCalledWith(3, 'قهوة عربية');
    expect(input.value).toBe('قهوة عربية');
    expect(input.getAttribute('dir')).toBe('auto');

    fireEvent.change(input, { target: { value: 'لاتيه' } });
    expect(onValueChange).toHaveBeenLastCalledWith('لاتيه');
    expect(input.value).toBe('لاتيه');
  });
});

function firePointer(
  el: HTMLElement,
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
  coords: { clientX: number; clientY: number; pointerId?: number; pointerType?: string },
) {
  const ev = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: coords.clientX,
    clientY: coords.clientY,
    button: 0,
  });
  Object.defineProperty(ev, 'pointerId', { value: coords.pointerId ?? 1 });
  Object.defineProperty(ev, 'pointerType', { value: coords.pointerType ?? 'touch' });
  el.dispatchEvent(ev);
}

describe('useDrawerSwipeDismiss', () => {
  it('pins the closed transform until open becomes true again (LTR)', () => {
    const onClose = vi.fn();
    const { rerender } = render(<DrawerSwipeHarness open onClose={onClose} />);
    const drawer = screen.getByTestId('drawer');

    act(() => {
      firePointer(drawer, 'pointerdown', { pointerId: 1, clientX: 220, clientY: 100 });
      firePointer(drawer, 'pointermove', { pointerId: 1, clientX: 120, clientY: 102 });
      firePointer(drawer, 'pointerup', { pointerId: 1, clientX: 120, clientY: 102 });
    });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(drawer.dataset.swipedClosed).toBe('true');
    expect(drawer.style.transform).toBe('translate3d(-100%, 0, 0)');
    expect(drawer.style.pointerEvents).toBe('none');

    // Trailing click must be swallowed so menu button cannot re-open immediately.
    const trailingClick = new MouseEvent('click', { bubbles: true, cancelable: true });
    const dispatched = document.dispatchEvent(trailingClick);
    expect(dispatched).toBe(false);

    // Re-opening resets swipedClosed cleanly.
    rerender(<DrawerSwipeHarness open={false} onClose={onClose} />);
    rerender(<DrawerSwipeHarness open onClose={onClose} />);
    expect(drawer.dataset.swipedClosed).toBe('false');
    expect(drawer.style.transform).toBe('');
  });

  it('dismisses smoothly in RTL on pointercancel past 45px', () => {
    const onClose = vi.fn();
    render(<DrawerSwipeHarness isRtl open onClose={onClose} />);
    const drawer = screen.getByTestId('drawer');

    act(() => {
      firePointer(drawer, 'pointerdown', { pointerId: 2, clientX: 100, clientY: 100 });
      firePointer(drawer, 'pointermove', { pointerId: 2, clientX: 160, clientY: 102 });
      firePointer(drawer, 'pointercancel', { pointerId: 2, clientX: 160, clientY: 102 });
    });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(drawer.style.transform).toBe('translate3d(100%, 0, 0)');
  });
});

describe('ConfirmBanSheet & BlockedDevicesScreen', () => {
  it('displays guest name, ticket code, device tag and passes trimmed reason', () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(
      <ConfirmBanSheet
        locale="en"
        ticket={SAMPLE_TICKET}
        busy={false}
        onClose={onClose}
        onConfirm={onConfirm}
      />,
    );

    const card = screen.getByTestId('ban-identity-card');
    expect(card.textContent).toContain('#014');
    expect(card.textContent).toContain('Ahmed');
    expect(card.textContent).toContain('••••A4F2');

    const input = screen.getByTestId('ban-reason-input');
    fireEvent.change(input, { target: { value: '  No-show twice  ' } });
    fireEvent.click(screen.getByTestId('confirm-ban-submit'));

    expect(onConfirm).toHaveBeenCalledWith('No-show twice');
  });

  it('renders full-page BlockedDevicesScreen with back, hint, sub-queue pills, badges, search, and unblock', () => {
    const onUnban = vi.fn();
    const onBack = vi.fn();
    render(
      <BlockedDevicesScreen
        locale="en"
        queueName="Main Queue"
        subQueues={SAMPLE_SUB_QUEUES}
        bans={SAMPLE_BANS}
        loading={false}
        error={null}
        busyDeviceId={null}
        onBack={onBack}
        onUnban={onUnban}
      />,
    );

    expect(screen.getByTestId('blocked-devices-screen')).toBeTruthy();
    expect(screen.getByTestId('blocked-devices-hint').textContent).toContain('cannot rejoin');
    expect(screen.getByTestId('blocked-devices-count').textContent).toBe('3');
    expect(screen.getByTestId('blocked-scope-all')).toBeTruthy();
    expect(screen.getByTestId('blocked-scope-main')).toBeTruthy();
    expect(screen.getByTestId('blocked-scope-sq_tbl1')).toBeTruthy();
    // Historical soft-deleted sub-queue appears in filter pills
    expect(screen.getByTestId('blocked-scope-sq_deleted_9').textContent).toContain('VIP Booth');
    // Sub-queue badge pill rendered on matching rows
    expect(screen.getByTestId('blocked-device-subqueue-dev_11223344beef').textContent).toBe(
      'Table 1',
    );
    expect(screen.getByTestId('blocked-device-subqueue-dev_55667788cafe').textContent).toBe(
      'VIP Booth',
    );

    // Filter by sub-queue pill
    fireEvent.click(screen.getByTestId('blocked-scope-main'));
    expect(screen.getByTestId('blocked-device-row-dev_99a1b2c3a4f2')).toBeTruthy();
    expect(screen.queryByTestId('blocked-device-row-dev_11223344beef')).toBeNull();

    // Reset to All and search by sub-queue name
    fireEvent.click(screen.getByTestId('blocked-scope-all'));
    const search = screen.getByTestId('blocked-devices-search');
    fireEvent.change(search, { target: { value: 'VIP Booth' } });
    expect(screen.queryByTestId('blocked-device-row-dev_99a1b2c3a4f2')).toBeNull();
    expect(screen.getByTestId('blocked-device-row-dev_55667788cafe')).toBeTruthy();

    // Search by device tag & 1-tap unblock
    fireEvent.change(search, { target: { value: 'BEEF' } });
    expect(screen.getByTestId('blocked-device-row-dev_11223344beef')).toBeTruthy();
    fireEvent.click(screen.getByTestId('unban-device-dev_11223344beef'));
    expect(onUnban).toHaveBeenCalledWith(SAMPLE_BANS[1]);

    // Empty state
    fireEvent.change(search, { target: { value: 'no-such-device' } });
    expect(screen.getByTestId('blocked-devices-empty')).toBeTruthy();

    // Back button
    fireEvent.click(screen.getByTestId('blocked-devices-back'));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('pre-selects initialSubQueueId only when matching bans exist, otherwise falls back to All', () => {
    const { rerender } = render(
      <BlockedDevicesScreen
        locale="en"
        queueName="Main Queue"
        subQueues={SAMPLE_SUB_QUEUES}
        initialSubQueueId="sq_tbl1"
        bans={SAMPLE_BANS}
        loading={false}
        error={null}
        busyDeviceId={null}
        onBack={() => undefined}
        onUnban={() => undefined}
      />,
    );
    expect(screen.getByTestId('blocked-scope-sq_tbl1').getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByTestId('blocked-device-row-dev_99a1b2c3a4f2')).toBeNull();
    expect(screen.getByTestId('blocked-device-row-dev_11223344beef')).toBeTruthy();

    rerender(
      <BlockedDevicesScreen
        key="no-match"
        locale="en"
        queueName="Main Queue"
        subQueues={SAMPLE_SUB_QUEUES}
        initialSubQueueId="sq_tbl2"
        bans={SAMPLE_BANS}
        loading={false}
        error={null}
        busyDeviceId={null}
        onBack={() => undefined}
        onUnban={() => undefined}
      />,
    );
    expect(screen.getByTestId('blocked-scope-all').getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('blocked-device-row-dev_99a1b2c3a4f2')).toBeTruthy();
  });
});

describe('Blocked Devices entry points & QToastArt & companion fixes', () => {
  it('exposes Blocked Devices in SubQueueOptionsSheet and invokes onBlockedDevices', () => {
    const onBlockedDevices = vi.fn();
    render(
      <SubQueueOptionsSheet
        locale="en"
        subQueue={SAMPLE_SUB_QUEUES[0]!}
        busy={false}
        onClose={() => undefined}
        onQr={() => undefined}
        onRename={() => undefined}
        onToggleOccupied={() => undefined}
        onSettings={() => undefined}
        onBlockedDevices={onBlockedDevices}
        onDelete={() => undefined}
      />,
    );

    const btn = screen.getByTestId('subq-opt-blocked-devices');
    expect(btn).toBeTruthy();
    fireEvent.click(btn);
    expect(onBlockedDevices).toHaveBeenCalledTimes(1);
  });

  it('exposes Blocked Devices in the Ticket Action Sheet right below Ban Device', () => {
    const onOpenBlockedDevices = vi.fn();
    const state: QueueStateResponse = {
      queue: SAMPLE_QUEUE,
      subQueues: SAMPLE_SUB_QUEUES,
      tickets: [SAMPLE_TICKET],
      waitingCount: 1,
      servingCount: 0,
    };
    render(
      <ActiveQueueLivePanel
        locale="en"
        queues={[SAMPLE_QUEUE]}
        activeQueue={SAMPLE_QUEUE}
        queueState={state}
        busy={false}
        errorMessage={null}
        onOpenQueueMenu={() => undefined}
        onOpenCreate={() => undefined}
        onRefresh={() => undefined}
        onCallTicket={() => undefined}
        onCompleteTicket={() => undefined}
        onMoveBackTicket={() => undefined}
        onRequestBanTicket={() => undefined}
        onOpenBlockedDevices={onOpenBlockedDevices}
      />,
    );

    const innerRow =
      screen.getByTestId('ticket-row-#014').querySelector('.q-swipe-fg, article.row-card') ??
      screen.getByTestId('ticket-row-#014');
    fireEvent.contextMenu(innerRow);
    const blockedOpt = screen.getByTestId('ticket-opt-blocked-devices');
    expect(blockedOpt).toBeTruthy();
    fireEvent.click(blockedOpt);
    expect(onOpenBlockedDevices).toHaveBeenCalledWith(SAMPLE_TICKET);
  });

  it('renders QToastArt emblems cleanly across all 5 toast kinds', () => {
    const kinds: QToastArtKind[] = ['ban', 'unban', 'delete', 'print', 'spark'];
    const { container } = render(
      <div>
        {kinds.map((kind) => (
          <QToastArt key={kind} kind={kind} size={22} />
        ))}
      </div>,
    );

    for (const kind of kinds) {
      const svg = container.querySelector(`svg[data-toast-art="${kind}"]`);
      expect(svg).not.toBeNull();
      expect(svg?.getAttribute('width')).toBe('22');
      expect(svg?.getAttribute('height')).toBe('22');
    }
  });

  it('sends X-Qalart-Confirm: DELETE header on D1Adapter.deleteAccount()', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ deleted: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const adapter = new D1Adapter({
      baseUrl: 'https://api.example.test',
      getIdToken: vi.fn().mockResolvedValue('tok-abc'),
      fetchImpl: fetchMock,
    });
    await adapter.deleteAccount();
    const sentHeaders = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
    expect(sentHeaders.get('X-Qalart-Confirm')).toBe('DELETE');
  });

  it('keeps TvBoardView broadcast URL dir="ltr" in Arabic RTL mode', () => {
    render(
      <TvBoardView
        locale="ar"
        storeName="Garden Bistro"
        queue={SAMPLE_QUEUE}
        tickets={[SAMPLE_TICKET]}
        session={{
          broadcasting: true,
          url: 'http://10.0.2.15:2000/board/MAIN01',
          ip: '10.0.2.15',
          port: 2000,
          detectedIps: ['10.0.2.15', '192.168.1.42'],
          setupQrSvg: null,
          clients: 1,
          error: null,
        }}
        onBack={() => undefined}
        onToggleBroadcast={() => undefined}
      />,
    );

    expect(screen.getByTestId('tv-lan-url').getAttribute('dir')).toBe('ltr');
  });
});
