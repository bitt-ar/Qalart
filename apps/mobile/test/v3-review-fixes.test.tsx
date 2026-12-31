import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { t, type CatalogItem, type MainQueue, type QueueStateResponse, type Ticket } from '@qalart/shared';
import { TicketOrderTray } from '@/components/TicketOrderTray';
import { dispatchBackHandler, installDoubleTapGuard } from '@/lib/motion';
import { ITEM_LOOK_STORAGE_KEY, LIBRARY_ENTRIES, lookForItem } from '@/v3/look';
import { OperatorStageHome } from '@/v3/screens/operator';

const ticket: Ticket = {
  id: 'tk-1',
  queueId: 'q1',
  subQueueId: null,
  ticketSeq: 1,
  eventSeq: 1,
  code: '001',
  status: 'called',
  guestDeviceId: 'dev-1',
  guestName: 'Lina',
  locale: 'en',
  alarmMode: false,
  calledByIdentity: null,
  orderItems: [],
  orderTotalMinor: 0,
  sortOrder: 1,
  createdAtMs: 1,
  calledAtMs: 1,
  enRouteAtMs: null,
  completedAtMs: null,
  cancelledAtMs: null,
};

const item: CatalogItem = {
  id: 'it1',
  operatorId: 'op1',
  categoryId: 'c1',
  name: 'Flat white',
  price: 16,
  costPrice: 5,
  description: '',
  imagePath: null,
  foodArt: 'coffee_cup',
  isAvailable: true,
  trackStock: false,
  stock: null,
  lowStockThreshold: null,
  sortOrder: 0,
  variants: [],
  createdAtMs: 0,
  updatedAtMs: 0,
};

const queue: MainQueue = {
  id: 'q1',
  operatorId: 'op1',
  teamId: null,
  name: 'Morning line',
  code: 'RB7K42',
  inviteToken: 'inv',
  status: 'paused',
  capacity: 30,
  version: 1,
  nextTicketSeq: 2,
  nowServingSeq: 1,
  createdAtMs: 0,
  closedAtMs: null,
  waitingCount: 0,
  servingCount: 1,
};

function tray(onSaveOrder: (id: string) => Promise<void>, onBack = vi.fn(), tk = ticket) {
  return (
    <TicketOrderTray
      locale="en"
      currency="USD"
      ticket={tk}
      queueName="Morning line"
      categories={[]}
      catalogItems={[item]}
      initialMode="tray"
      onSaveOrder={onSaveOrder}
      onApproveChange={vi.fn()}
      onDeclineChange={vi.fn()}
      onBack={onBack}
    />
  );
}

const addOne = () => fireEvent.click(screen.getByRole('button', { name: /Add.*Flat white/i }));

afterEach(() => {
  window.localStorage.clear();
});

describe('order tray never loses an edit', () => {
  it('stays open with a message when saving fails', async () => {
    render(tray(vi.fn().mockRejectedValue(new Error('offline'))));
    addOne();
    fireEvent.click(screen.getByTestId('pos-save-order-btn'));
    expect(await screen.findByTestId('order-save-error')).toHaveTextContent(t('en', 'queue.errorGeneric'));
    expect(screen.getByTestId('pos-save-order-btn')).toBeEnabled();
  });

  it('asks before leaving with unsaved changes', async () => {
    const onBack = vi.fn();
    render(tray(vi.fn(), onBack));
    addOne();
    expect(dispatchBackHandler()).toBe(true);
    expect(onBack).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: t('en', 'common.discard') }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('keeps the edit when the queue refreshes in the background', async () => {
    const { rerender } = render(tray(vi.fn()));
    addOne();
    rerender(tray(vi.fn(), vi.fn(), { ...ticket, eventSeq: 2, orderItems: [] }));
    await waitFor(() => expect(screen.getByTestId('pos-save-order-btn')).toBeEnabled());
    expect(document.getElementById('trayTotal')?.textContent).toContain('16');
  });
});

describe('paused queue', () => {
  it('keeps the served guest on screen and offers Resume', () => {
    const onResumeQueue = vi.fn();
    const noop = vi.fn();
    render(
      <OperatorStageHome
        locale="en"
        storeName="Cafe"
        queues={[queue]}
        activeQueue={queue}
        queueState={{ queue, tickets: [ticket], subQueues: [], waitingCount: 0 } as unknown as QueueStateResponse}
        catalogItems={[item]}
        currency="USD"
        standardMode={false}
        offline={false}
        errorMessage={null}
        busy={false}
        subFilterId="all"
        searchOpen={false}
        searchQuery=""
        onOpenDrawer={noop}
        onOpenDirectory={noop}
        onOpenSearch={noop}
        onCloseSearch={noop}
        onSearchChange={noop}
        onOpenQr={noop}
        onSelectQueue={noop}
        onOpenQueueMenu={noop}
        onResumeQueue={onResumeQueue}
        onOpenCreateQueue={noop}
        onRefresh={noop}
        onCallTicket={noop}
        onRingTicket={noop}
        onCompleteTicket={noop}
        onMoveBackTicket={noop}
        onOpenTicket={noop}
        onOpenTicketOptions={noop}
      />,
    );
    expect(screen.getAllByText('Lina').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByTestId('paused-banner'));
    expect(onResumeQueue).toHaveBeenCalledWith(queue);
  });
});

describe('double tap guard', () => {
  it('drops a second tap that lands on another button at the same spot', () => {
    const off = installDoubleTapGuard();
    const first = vi.fn();
    const second = vi.fn();
    render(
      <>
        <button type="button" onClick={first}>one</button>
        <button type="button" onClick={second}>two</button>
      </>,
    );
    const at = { detail: 1, clientX: 100, clientY: 100 };
    fireEvent.click(screen.getByText('one'), at);
    fireEvent.click(screen.getByText('one'), at);
    fireEvent.click(screen.getByText('two'), at);
    expect(first).toHaveBeenCalledTimes(2);
    expect(second).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('two'), { ...at, clientX: 260 });
    expect(second).toHaveBeenCalledTimes(1);
    off();
  });
});

describe('picked product picture', () => {
  it('is used wherever the item is shown', () => {
    const before = lookForItem(item, 'cafe_bakery').id;
    const other = LIBRARY_ENTRIES.find((e) => e.id !== before)!;
    window.localStorage.setItem(ITEM_LOOK_STORAGE_KEY, JSON.stringify({ it1: { libId: other.id } }));
    expect(lookForItem(item, 'cafe_bakery').id).toBe(other.id);
  });
});
