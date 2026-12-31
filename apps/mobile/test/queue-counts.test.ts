import type { MainQueue } from '@qalart/shared';
import { describe, expect, it } from 'vitest';
import { mergeQueueCounts } from '@/lib/queue-counts';

const q = (id: string, waitingCount: number, version = 1) =>
  ({ id, waitingCount, version }) as unknown as MainQueue;

describe('waiting counts of the queues that are not open', () => {
  it('takes the fresh count, keeps the live entry of the open queue', () => {
    const before = [q('a', 3, 9), q('b', 0)];
    const out = mergeQueueCounts(before, before, [q('a', 1, 8), q('b', 1, 2)], 'a');
    expect(out.map((x) => [x.id, x.waitingCount])).toEqual([['a', 3], ['b', 1]]);
  });

  it('keeps a queue made and drops a queue closed while the list was on its way', () => {
    const before = [q('a', 0), q('b', 0)];
    const now = [q('a', 0), q('new', 0)];
    const out = mergeQueueCounts(before, now, [q('a', 0), q('b', 2)], 'a');
    expect(out.map((x) => x.id)).toEqual(['a', 'new']);
  });

  it('shows a queue opened elsewhere and removes one closed elsewhere', () => {
    const before = [q('a', 0), q('b', 0)];
    const out = mergeQueueCounts(before, before, [q('a', 0), q('c', 4)], 'a');
    expect(out.map((x) => x.id)).toEqual(['a', 'c']);
  });
});
