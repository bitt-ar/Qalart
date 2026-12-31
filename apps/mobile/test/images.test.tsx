import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PublicCatalogCategory, PublicCatalogItem } from '@qalart/shared';
import { GuestMenuView } from '../src/components/GuestMenuView';
import { ItemPhoto } from '../src/components/ItemPhoto';
import { resolveSafeImageUrl } from '../src/lib/images';

vi.mock('../src/lib/config', () => ({
  getApiBaseUrl: () => 'https://api.example.test',
}));

const CATEGORY: PublicCatalogCategory = {
  id: 'cat-1',
  name: 'Coffee',
  sortOrder: 0,
};

function makePublicItem(overrides: Partial<PublicCatalogItem> = {}): PublicCatalogItem {
  return {
    id: 'item-1',
    categoryId: 'cat-1',
    name: 'Flat White',
    description: '',
    price: 4.1,
    trackStock: false,
    stock: null,
    isAvailable: true,
    variants: [],
    imagePath: '/v1/images/opAbc-1/img_DEADBEEF1234',
    foodArt: 'coffee_cup',
    sortOrder: 0,
    ...overrides,
  };
}

describe('resolveSafeImageUrl', () => {
  it('accepts valid operator image paths and prefixes API base URL', () => {
    expect(resolveSafeImageUrl('/v1/images/opAbc-1/img_DEADBEEF1234')).toBe(
      'https://api.example.test/v1/images/opAbc-1/img_DEADBEEF1234',
    );
  });

  it('rejects malformed, traversal, query, fragment, and external URLs', () => {
    const rejected = [
      null,
      undefined,
      '',
      'https://evil.example/x.png',
      '//evil.example/x',
      '/v1/images/../img_1',
      '/v1/images/a/b?x=1',
      '/v1/images/a/b#frag',
      '/v1/images/a/b/c',
      'javascript:alert(1)',
      'data:image/png;base64,AAAA',
      '/v1/images/a/b%2Fc',
      '/v1/images/a b',
    ];
    for (const bad of rejected) {
      expect(resolveSafeImageUrl(bad)).toBeNull();
    }
  });
});

describe('ItemPhoto & GuestMenuView safe image rendering', () => {
  it('falls back cleanly to artwork on image load error without retry loops', () => {
    const { container } = render(
      <ItemPhoto imagePath="/v1/images/opAbc-1/img_1234">
        <svg data-testid="fallback-art" />
      </ItemPhoto>,
    );
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect(img?.getAttribute('src')).toBe('https://api.example.test/v1/images/opAbc-1/img_1234');
    expect(img?.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(img?.getAttribute('draggable')).toBe('false');
    // The photo stands in the place of the picture, it does not lie over the card.
    expect(img?.className).toBe('cut v3-own-crop');
    expect(screen.queryByTestId('fallback-art')).not.toBeInTheDocument();

    fireEvent.error(img!);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByTestId('fallback-art')).toBeInTheDocument();
  });

  it('renders valid photos in GuestMenuView and rejects malicious imagePath values', () => {
    const valid = makePublicItem({ id: 'ok-1', name: 'Flat White' });
    const evil = makePublicItem({
      id: 'bad-1',
      name: 'Evil Drink',
      imagePath: 'https://evil.example/tracker.png',
    });

    render(
      <GuestMenuView
        locale="en"
        currency="USD"
        queueName="Espresso Bar"
        mode="join"
        categories={[CATEGORY]}
        items={[valid, evil]}
        allowJoinWithoutOrdering={false}
        onBack={() => {}}
        onConfirm={() => {}}
      />,
    );

    const okCard = screen.getByTestId('menu-item-ok-1');
    const okImg = okCard.querySelector('img[referrerpolicy="no-referrer"]');
    expect(okImg).not.toBeNull();
    expect(okImg?.getAttribute('src')).toBe(
      'https://api.example.test/v1/images/opAbc-1/img_DEADBEEF1234',
    );

    const badCard = screen.getByTestId('menu-item-bad-1');
    const badImgs = Array.from(badCard.querySelectorAll('img'));
    expect(badImgs.every((img) => !img.getAttribute('src')?.includes('evil.example'))).toBe(true);
    expect(badImgs.some((img) => /^\/assets\/library\/c_/.test(img.getAttribute('src') ?? ''))).toBe(true);
  });
});
