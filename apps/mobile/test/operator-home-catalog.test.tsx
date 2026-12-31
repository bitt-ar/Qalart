import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CatalogItem, MainQueue } from '@qalart/shared';
import { OperatorQueuesHome } from '@/v3/screens/operator';
import { buildItemLookKey } from '@/v3/look';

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

function makeItem(
  id: string,
  name: string,
  sortOrder: number,
  overrides: Partial<CatalogItem> = {},
): CatalogItem {
  return {
    id,
    operatorId: 'op_1',
    categoryId: 'cat_1',
    name,
    description: '',
    price: 100,
    costPrice: null,
    imagePath: null,
    foodArt: null,
    isAvailable: true,
    trackStock: false,
    stock: null,
    lowStockThreshold: null,
    sortOrder,
    variants: [],
    createdAtMs: 1,
    updatedAtMs: 1,
    ...overrides,
  } as CatalogItem;
}

const imagePath = '/v1/images/op_1/0123456789abcdef0123456789abcdef';

describe('owner home bands from the shop catalogue', () => {
  it('takes one different product per queue with its own colour and picture', () => {
    const items: CatalogItem[] = [
      makeItem('it_1', 'Coffee', 0, {
        foodArt: buildItemLookKey({ colorKey: 'b', prepared: false, libId: 'cafe0' }),
      }),
      makeItem('it_2', 'Cake', 1, {
        foodArt: buildItemLookKey({ colorKey: 'e', prepared: false, libId: 'cafe4' }),
      }),
      makeItem('it_gone', 'Hidden', 2, {
        isAvailable: false,
        foodArt: buildItemLookKey({ colorKey: 'c', prepared: false, libId: 'cafe2' }),
      }),
    ];
    const { container } = render(
      <div className="v3 th-clay">
        <OperatorQueuesHome
          locale="en"
          storeName="Corner Coffee"
          queues={[makeQueue('q1', 'AAA111'), makeQueue('q2', 'BBB222')]}
          catalogItems={items}
          specialty="cafe_bakery"
          standardMode={false}
          offline={false}
          errorMessage={null}
          onOpenDrawer={vi.fn()}
          onOpenQueue={vi.fn()}
          onOpenOptions={vi.fn()}
          onRefresh={vi.fn()}
        />
      </div>,
    );
    const bands = [...container.querySelectorAll('.qb')];
    expect(bands.map((b) => b.className.match(/\bk-[a-g]\b/)?.[0])).toEqual(['k-b', 'k-e']);
    const imgs = bands.map((b) => b.querySelector('.qbn img')?.getAttribute('src'));
    expect(imgs).toEqual(['/assets/library/c_cafe0.webp', '/assets/library/c_cafe4.webp']);
    expect(bands[0]!.querySelector('.qbn .dg')).toHaveStyle({
      backgroundImage: 'url("/assets/library/m_cafe0.webp")',
    });
  });

  it('shows no library picture while the catalogue is loading and draws framed uploads as cards', () => {
    const items: CatalogItem[] = [
      makeItem('it_photo', 'Coffee', 0, { imagePath, foodArt: 'coffee_cup' }),
      makeItem('it_lib', 'Cake', 1, {
        foodArt: buildItemLookKey({ colorKey: 'c', prepared: false, libId: 'cafe4' }),
      }),
    ];
    const props = {
      locale: 'en' as const,
      storeName: 'Corner Coffee',
      queues: [makeQueue('q1', 'AAA111'), makeQueue('q2', 'BBB222')],
      catalogItems: items,
      specialty: 'cafe_bakery',
      standardMode: false,
      offline: false,
      errorMessage: null,
      onOpenDrawer: vi.fn(),
      onOpenQueue: vi.fn(),
      onOpenOptions: vi.fn(),
      onRefresh: vi.fn(),
    };
    const { container, rerender } = render(
      <div className="v3 th-clay">
        <OperatorQueuesHome {...props} catalogLoading />
      </div>,
    );
    expect(container.querySelectorAll('.qbn img')).toHaveLength(0);

    rerender(
      <div className="v3 th-clay">
        <OperatorQueuesHome {...props} catalogLoading={false} />
      </div>,
    );
    const imgs = [...container.querySelectorAll('.qbn img')];
    expect(imgs).toHaveLength(2);
    // Pictures without a background come before framed photos, each in the shop's order.
    expect(imgs[0]).toHaveAttribute('src', '/assets/library/c_cafe4.webp');
    expect(imgs[1]).toHaveAttribute('src', imagePath);
    expect(imgs[1]).toHaveClass('v3-own-crop');
  });
});
