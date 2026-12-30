import { fireEvent, render, screen } from '@testing-library/react';
import type { MainQueue, QueueStateResponse, Ticket } from '@qalart/shared';
import { describe, expect, it, vi } from 'vitest';
import { V3TabletLeftPane } from '@/v3/screens/order/V3TabletLeftPane';

const queue = {
  id: 'q1',
  name: 'Morning',
  code: 'RB7K42',
  status: 'open',
  waitingCount: 7,
} as unknown as MainQueue;

function ticket(seq: number, status: Ticket['status']): Ticket {
  return {
    id: `t${seq}`,
    mainQueueId: 'q1',
    ticketSeq: seq,
    code: String(seq).padStart(3, '0'),
    status,
    guestName: `Guest ${seq}`,
    subQueueId: null,
    orderItems: [],
    orderTotalMinor: 0,
    pendingChange: null,
    createdAtMs: Date.now() - 60_000 * seq,
    calledAtMs: null,
  } as unknown as Ticket;
}

function setup(tickets: Ticket[]) {
  const props = {
    onOpenDrawer: vi.fn(),
    onOpenSearch: vi.fn(),
    onOpenQr: vi.fn(),
    onSelectQueue: vi.fn(),
    onOpenQueueMenu: vi.fn(),
    onSelectTicket: vi.fn(),
    onCallTicket: vi.fn(),
    onCompleteTicket: vi.fn(),
    onRemoveTicket: vi.fn(),
    onOpenTicketOptions: vi.fn(),
  };
  render(
    <V3TabletLeftPane
      locale="en"
      queues={[queue]}
      activeQueue={queue}
      queueState={{ tickets, subQueues: [], waitingCount: 7 } as unknown as QueueStateResponse}
      specialty="cafe_bakery"
      selectedTicketId={null}
      {...props}
    />,
  );
  return props;
}

describe('Tablet left pane', () => {
  it('lists every waiting guest, not only the first four', () => {
    setup([ticket(1, 'called'), ...[2, 3, 4, 5, 6, 7, 8].map((n) => ticket(n, 'waiting'))]);
    expect(screen.getAllByTestId(/^tablet-strip-/)).toHaveLength(7);
  });

  it('keeps menu, search and QR within reach', () => {
    const p = setup([ticket(1, 'called')]);
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    fireEvent.click(screen.getByRole('button', { name: 'QR code' }));
    expect(p.onOpenDrawer).toHaveBeenCalledOnce();
    expect(p.onOpenSearch).toHaveBeenCalledOnce();
    expect(p.onOpenQr).toHaveBeenCalledOnce();
  });

  it('offers to call, never to hand over, a guest who is still waiting', () => {
    const p = setup([ticket(2, 'waiting')]);
    fireEvent.click(screen.getByRole('button', { name: /call/i }));
    expect(p.onCallTicket).toHaveBeenCalledOnce();
    expect(p.onCompleteTicket).not.toHaveBeenCalled();
  });
});
