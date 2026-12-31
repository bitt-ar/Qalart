import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type {
  PublicCatalogItem,
  PublicCatalogResponse,
  PublicQueueLookupResponse,
  PublicSubQueue,
  QueueRepository,
} from '@qalart/shared';
import { GuestQueueView } from '@/components/GuestQueueView';
import { buildItemLookKey } from '@/v3/look';

function makeSub(id: string, name: string, code: string): PublicSubQueue {
  return {
    id,
    queueId: 'q_1',
    name,
    code,
    capacity: null,
    manualRelease: false,
    availability: 'open',
    effectiveAvailability: 'open',
    activeCount: 0,
    createdAtMs: 1,
  };
}

function makeDetails(
  queueCode: string,
  queueMode: 'standard' | 'product_menu',
  subs: PublicSubQueue[],
): PublicQueueLookupResponse {
  return {
    queue: {
      id: `q_${queueCode}`,
      name: 'Morning line',
      code: queueCode,
      status: 'open',
      capacity: null,
      version: 1,
      nowServingSeq: 0,
      createdAtMs: 1,
    },
    store: {
      id: 'store_1',
      displayName: 'Corner Coffee',
      specialty: 'cafe_bakery',
      locale: 'en',
      currency: 'USD',
      openingHours: '',
      queueMode,
      subQueuePickerEnabled: true,
      allowGuestOrders: queueMode === 'product_menu',
      allowJoinWithoutOrdering: true,
    },
    matchedSubQueue: null,
    subQueuePickerEnabled: true,
    availableSubQueues: subs,
  };
}

function makeItem(
  id: string,
  name: string,
  libId: string,
  colorKey: 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g',
  sortOrder: number,
): PublicCatalogItem {
  return {
    id,
    categoryId: 'cat_1',
    name,
    description: '',
    price: 100,
    trackStock: false,
    stock: null,
    isAvailable: true,
    variants: [],
    imagePath: null,
    foodArt: buildItemLookKey({ colorKey, prepared: false, libId }),
    sortOrder,
  };
}

function makeRepo(overrides: Partial<QueueRepository> = {}): QueueRepository {
  return {
    createQueue: vi.fn(),
    listQueues: vi.fn(),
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
    lookupPublicQueueDetails: vi.fn(),
    joinQueueAsGuest: vi.fn(),
    getGuestTicketState: vi.fn(),
    cancelGuestTicket: vi.fn(),
    switchTicketSubQueue: vi.fn(),
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function openPickerForCode(code: string, seq = 1) {
  const input = await screen.findByLabelText('6-Character Code');
  fireEvent.change(input, { target: { value: code } });
  fireEvent.click(screen.getByRole('button', { name: 'Join Queue' }));
  return screen.findByTestId('subqueue-picker-list');
}

describe('Guest sub-queue picker catalogue bands', () => {
  it('shows no picture until the catalogue answers, then draws the shop products in order and caches the fetch', async () => {
    const pending = deferred<PublicCatalogResponse>();
    const queueCode = 'CAT123';
    const subs = [makeSub('sq_a', 'Counter A', 'CTRAAA'), makeSub('sq_b', 'Counter B', 'CTRBBB')];
    const repo = makeRepo({
      lookupPublicQueueDetails: vi.fn().mockResolvedValue(makeDetails(queueCode, 'product_menu', subs)),
      getPublicCatalogByQueueCode: vi.fn().mockReturnValue(pending.promise),
    });

    const { rerender } = render(
      <GuestQueueView locale="en" notificationsEnabled queueRepository={repo} openJoinRequestSeq={1} />,
    );
    const list = await openPickerForCode(queueCode);
    expect(repo.getPublicCatalogByQueueCode).toHaveBeenCalledTimes(1);
    expect(repo.getPublicCatalogByQueueCode).toHaveBeenCalledWith(queueCode);
    expect(within(list).getByText('Counter A')).toBeInTheDocument();
    expect(list.querySelectorAll('img.cut')).toHaveLength(0);

    await act(async () => {
      pending.resolve({
        operatorId: 'op_1',
        categories: [],
        items: [
          makeItem('it_1', 'Coffee', 'cafe0', 'a', 0),
          makeItem('it_2', 'Croissant', 'cafe2', 'c', 1),
        ],
      });
      await pending.promise;
    });

    await waitFor(() => expect(list.querySelectorAll('img.cut')).toHaveLength(2));
    const imgs = [...list.querySelectorAll('img.cut')].map((img) => img.getAttribute('src'));
    expect(imgs).toEqual(['/assets/library/c_cafe0.webp', '/assets/library/c_cafe2.webp']);
    const buttons = within(list).getAllByRole('button');
    expect(buttons[0]).toHaveClass('k-a');
    expect(buttons[1]).toHaveClass('k-c');

    // Closing and reopening the same queue keeps the catalogue for the session.
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    rerender(
      <GuestQueueView locale="en" notificationsEnabled queueRepository={repo} openJoinRequestSeq={2} />,
    );
    const again = await openPickerForCode(queueCode, 2);
    expect(within(again).getByText('Counter A')).toBeInTheDocument();
    expect(again.querySelectorAll('img.cut')).toHaveLength(2);
    expect(repo.getPublicCatalogByQueueCode).toHaveBeenCalledTimes(1);

    // The menu itself never opens from memory: prices and availability must be today's.
    fireEvent.click(within(again).getByRole('button', { name: /Counter A/ }));
    await waitFor(() => expect(repo.getPublicCatalogByQueueCode).toHaveBeenCalledTimes(2));
  });

  it('keeps the bands working with different library pictures when the catalogue fails', async () => {
    const queueCode = 'FAIL23';
    const subs = [makeSub('sq_a', 'Counter A', 'CTRAAA'), makeSub('sq_b', 'Counter B', 'CTRBBB')];
    const repo = makeRepo({
      lookupPublicQueueDetails: vi.fn().mockResolvedValue(makeDetails(queueCode, 'product_menu', subs)),
      getPublicCatalogByQueueCode: vi.fn().mockRejectedValue(new Error('offline')),
    });

    render(<GuestQueueView locale="en" notificationsEnabled queueRepository={repo} openJoinRequestSeq={1} />);
    const list = await openPickerForCode(queueCode);
    await waitFor(() => expect(repo.getPublicCatalogByQueueCode).toHaveBeenCalledTimes(1));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(within(list).getByText('Counter A')).toBeInTheDocument();
    expect(within(list).getByRole('button', { name: /Counter A/ })).toBeEnabled();
    const pictures = [...list.querySelectorAll('img.cut')].map((img) => img.getAttribute('src'));
    expect(new Set(pictures).size).toBe(2);
  });

  it('ignores a late catalogue answer for another queue', async () => {
    const first = deferred<PublicCatalogResponse>();
    const second = deferred<PublicCatalogResponse>();
    const detailsA = makeDetails('QAAA11', 'product_menu', [makeSub('sq_a', 'Counter A', 'CTRAAA')]);
    const detailsB = makeDetails('QBBB22', 'product_menu', [makeSub('sq_b', 'Counter B', 'CTRBBB')]);
    const repo = makeRepo({
      lookupPublicQueueDetails: vi.fn().mockImplementation(async (code: string) =>
        code === 'QAAA11' ? detailsA : detailsB,
      ),
      getPublicCatalogByQueueCode: vi.fn().mockImplementation((code: string) =>
        code === 'QAAA11' ? first.promise : second.promise,
      ),
    });

    const { rerender } = render(
      <GuestQueueView locale="en" notificationsEnabled queueRepository={repo} openJoinRequestSeq={1} />,
    );
    await openPickerForCode('QAAA11');
    expect(repo.getPublicCatalogByQueueCode).toHaveBeenCalledWith('QAAA11');

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    rerender(
      <GuestQueueView locale="en" notificationsEnabled queueRepository={repo} openJoinRequestSeq={2} />,
    );
    const listB = await openPickerForCode('QBBB22', 2);
    expect(repo.getPublicCatalogByQueueCode).toHaveBeenCalledWith('QBBB22');

    await act(async () => {
      first.resolve({
        operatorId: 'op_1',
        categories: [],
        items: [makeItem('it_a', 'Coffee', 'cafe0', 'a', 0)],
      });
      await Promise.resolve();
    });
    expect(listB.querySelectorAll('img.cut')).toHaveLength(0);

    await act(async () => {
      second.resolve({
        operatorId: 'op_1',
        categories: [],
        items: [makeItem('it_b', 'Cake', 'cafe4', 'e', 0)],
      });
      await Promise.resolve();
    });
    await waitFor(() => expect(listB.querySelectorAll('img.cut')).toHaveLength(1));
    expect(listB.querySelector('img.cut')).toHaveAttribute('src', '/assets/library/c_cafe4.webp');
  });

  it('lets a guest join before the catalogue answers and shows no picture in standard mode', async () => {
    const pending = deferred<PublicCatalogResponse>();
    const queueCode = 'STD123';
    const subs = [makeSub('sq_a', 'Counter A', 'CTRAAA')];
    const repo = makeRepo({
      lookupPublicQueueDetails: vi.fn().mockResolvedValue(makeDetails(queueCode, 'standard', subs)),
      getPublicCatalogByQueueCode: vi.fn().mockReturnValue(pending.promise),
      joinQueueAsGuest: vi.fn().mockReturnValue(new Promise(() => undefined)),
    });

    render(<GuestQueueView locale="en" notificationsEnabled queueRepository={repo} openJoinRequestSeq={1} />);
    const list = await openPickerForCode(queueCode);
    expect(list.querySelectorAll('img.cut')).toHaveLength(0);
    fireEvent.click(within(list).getByRole('button', { name: /Counter A/ }));
    await waitFor(() =>
      expect(repo.joinQueueAsGuest).toHaveBeenCalledWith(
        expect.objectContaining({ code: queueCode, subQueueId: 'sq_a' }),
      ),
    );
    expect(list.querySelectorAll('img.cut')).toHaveLength(0);
  });
});
