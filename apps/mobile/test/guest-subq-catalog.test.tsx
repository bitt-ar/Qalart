import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type {
  PublicCatalogResponse,
  PublicQueueLookupResponse,
  PublicSubQueue,
  QueueRepository,
} from '@qalart/shared';
import { GuestQueueView } from '@/components/GuestQueueView';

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

describe('Guest sub-queue picker bands', () => {
  it('shows different library pictures at once, without asking for the shop catalogue first', async () => {
    const queueCode = 'CAT123';
    const subs = [makeSub('sq_a', 'Counter A', 'CTRAAA'), makeSub('sq_b', 'Counter B', 'CTRBBB')];
    const repo = makeRepo({
      lookupPublicQueueDetails: vi.fn().mockResolvedValue(makeDetails(queueCode, 'product_menu', subs)),
      getPublicCatalogByQueueCode: vi.fn().mockReturnValue(new Promise(() => undefined)),
    });

    render(<GuestQueueView locale="en" notificationsEnabled queueRepository={repo} openJoinRequestSeq={1} />);
    const list = await openPickerForCode(queueCode);
    const pictures = [...list.querySelectorAll('img.cut')].map((img) => img.getAttribute('src'));
    expect(new Set(pictures).size).toBe(2);
    expect(pictures.every((src) => src?.includes('/assets/library/c_cafe'))).toBe(true);
    expect(repo.getPublicCatalogByQueueCode).not.toHaveBeenCalled();

    // The menu always asks: prices and availability must be today's.
    fireEvent.click(within(list).getByRole('button', { name: /Counter A/ }));
    await waitFor(() => expect(repo.getPublicCatalogByQueueCode).toHaveBeenCalledTimes(1));
  });

  it('shows no picture in standard mode and lets the guest join', async () => {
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
