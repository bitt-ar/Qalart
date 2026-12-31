import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Cut } from '@/v3/ui';

describe('Cut framed photo fallback', () => {
  it('frames an uploaded photo and falls back to the unframed library picture on load error', () => {
    const { container, rerender } = render(
      <Cut src="/v1/images/op_1/broken" framed fallbackSrc="/assets/library/c_cafe0.webp" alt="Coffee" />,
    );
    const first = container.querySelector('img');
    expect(first?.className).toBe('cut v3-own-crop');
    expect(first?.getAttribute('src')).toBe('/v1/images/op_1/broken');

    fireEvent.error(first!);
    const fallback = container.querySelector('img');
    expect(fallback?.className).toBe('cut');
    expect(fallback?.getAttribute('src')).toBe('/assets/library/c_cafe0.webp');

    fireEvent.error(fallback!);
    expect(container.querySelector('img')).toBeNull();

    rerender(<Cut src="/v1/images/op_1/next" framed alt="Coffee" />);
    const next = container.querySelector('img');
    expect(next?.className).toBe('cut v3-own-crop');
    expect(next?.getAttribute('src')).toBe('/v1/images/op_1/next');
  });
});
