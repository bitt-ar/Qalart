import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { MainQueue } from '@qalart/shared';
import { OperatorQueuesHome } from '@/v3/screens/operator';
import { getLibraryEntriesByBusiness } from '@/v3/look';

function makeQueue(id: string, code: string, overrides: Partial<MainQueue> = {}): MainQueue {
  return {
    id,
    operatorId: 'op_1',
    teamId: null,
    name: `Queue ${code}`,
    code,
    status: 'open',
    inviteToken: 'inv',
    capacity: null,
    waitingCount: 1,
    nowServingSeq: 0,
    nextTicketSeq: 1,
    version: 1,
    createdAtMs: 1,
    closedAtMs: null,
    ...overrides,
  } as MainQueue;
}

const props = {
  locale: 'en' as const,
  storeName: 'Corner Coffee',
  queues: [makeQueue('q1', 'AAA111'), makeQueue('q2', 'BBB222'), makeQueue('q3', 'CCC333')],
  standardMode: false,
  offline: false,
  errorMessage: null,
  onOpenDrawer: vi.fn(),
  onOpenQueue: vi.fn(),
  onOpenOptions: vi.fn(),
  onRefresh: vi.fn(),
};

describe('owner home bands', () => {
  it('take different library pictures of the trade, each with its own colour and number texture', () => {
    const { container } = render(<OperatorQueuesHome {...props} specialty="cafe_bakery" />);
    const bands = [...container.querySelectorAll('.qb')];
    const own = getLibraryEntriesByBusiness('cafe_bakery');
    const shown = bands.map((band) => {
      const src = band.querySelector('.qbn img')?.getAttribute('src');
      const entry = own.find((e) => e.cutout === src)!;
      expect(entry).toBeDefined();
      expect(band).toHaveClass(`k-${entry.colorKey}`);
      expect(band.querySelector('.qbn .dg')).toHaveStyle({ backgroundImage: `url("${entry.texture}")` });
      return entry;
    });
    expect(new Set(shown.map((e) => e.id)).size).toBe(3);
    expect(shown[1]!.colorKey).not.toBe(shown[0]!.colorKey);
    expect(shown[2]!.colorKey).not.toBe(shown[1]!.colorKey);
  });

  it('show no picture until the trade of the shop is known, and keep the pictures on refresh', () => {
    const { container, rerender } = render(<OperatorQueuesHome {...props} specialty={null} />);
    const pictures = () => [...container.querySelectorAll('.qbn img')].map((img) => img.getAttribute('src'));
    expect(pictures()).toHaveLength(0);
    rerender(<OperatorQueuesHome {...props} specialty="retail_general" />);
    const first = pictures();
    expect(first).toHaveLength(3);
    expect(first.every((src) => src?.includes('/c_retail'))).toBe(true);
    rerender(<OperatorQueuesHome {...props} queues={[...props.queues]} specialty="retail_general" />);
    expect(pictures()).toEqual(first);
  });
});
