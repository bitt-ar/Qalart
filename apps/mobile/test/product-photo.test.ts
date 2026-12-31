import { describe, expect, it } from 'vitest';
import {
  ALPHA_THRESHOLD,
  BOTTOM_MARGIN_RATIO,
  FIT_RATIO,
  PLUGIN_MAX_BITMAP_SIDE,
  PREPARED_SIZE,
  SMALL_PRODUCT_PX,
  computeNormalizedRect,
  dataUrlToBlob,
  findAlphaBounds,
  subjectSourceLongestPx,
} from '@/lib/product-photo';

function rgba(width: number, height: number, pixels: Array<[number, number, number]>): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (const [x, y, alpha] of pixels) {
    const i = (y * width + x) * 4;
    data[i] = 255;
    data[i + 1] = 0;
    data[i + 2] = 0;
    data[i + 3] = alpha;
  }
  return data;
}

describe('findAlphaBounds', () => {
  it('returns null when every pixel is transparent or below the threshold', () => {
    const empty = rgba(4, 3, []);
    expect(findAlphaBounds(empty, 4, 3)).toBeNull();
    const faint = rgba(4, 3, [[1, 1, ALPHA_THRESHOLD - 1]]);
    expect(findAlphaBounds(faint, 4, 3)).toBeNull();
  });

  it('uses an inclusive threshold and exclusive max edges', () => {
    const exact = rgba(4, 3, [[2, 1, ALPHA_THRESHOLD]]);
    expect(findAlphaBounds(exact, 4, 3)).toEqual({ minX: 2, minY: 1, maxX: 3, maxY: 2 });
  });

  it('captures subjects touching every canvas edge', () => {
    const touching = rgba(5, 4, [
      [0, 0, 255],
      [4, 0, 255],
      [0, 3, 255],
      [4, 3, 255],
      [2, 2, 255],
    ]);
    expect(findAlphaBounds(touching, 5, 4)).toEqual({ minX: 0, minY: 0, maxX: 5, maxY: 4 });
  });

  it('ignores trim pixels outside the subject', () => {
    const pixels = rgba(6, 5, [
      [1, 2, 255],
      [3, 2, 255],
      [2, 4, 255],
      [0, 0, 10],
    ]);
    expect(findAlphaBounds(pixels, 6, 5)).toEqual({ minX: 1, minY: 2, maxX: 4, maxY: 5 });
  });
});

describe('computeNormalizedRect', () => {
  const bottom = PREPARED_SIZE * (1 - BOTTOM_MARGIN_RATIO);
  const maxSide = PREPARED_SIZE * FIT_RATIO;

  it('returns an empty rect for empty bounds', () => {
    expect(computeNormalizedRect({ minX: 3, minY: 3, maxX: 3, maxY: 3 })).toEqual({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    });
    expect(computeNormalizedRect({ minX: 5, minY: 5, maxX: 2, maxY: 2 })).toEqual({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    });
  });

  it('scales a tiny 1×1 subject up to the fit box at the base line', () => {
    const rect = computeNormalizedRect({ minX: 0, minY: 0, maxX: 1, maxY: 1 });
    expect(rect.width).toBeCloseTo(maxSide, 6);
    expect(rect.height).toBeCloseTo(maxSide, 6);
    expect(rect.x).toBeCloseTo((PREPARED_SIZE - maxSide) / 2, 6);
    expect(rect.y + rect.height).toBeCloseTo(bottom, 6);
  });

  it('scales a huge 5000×5000 subject down into the canvas', () => {
    const rect = computeNormalizedRect({ minX: 100, minY: 200, maxX: 5100, maxY: 5200 });
    expect(rect.width).toBeCloseTo(maxSide, 6);
    expect(rect.height).toBeCloseTo(maxSide, 6);
    expect(rect.x).toBeGreaterThanOrEqual(0);
    expect(rect.y).toBeGreaterThanOrEqual(0);
    expect(rect.x + rect.width).toBeLessThanOrEqual(PREPARED_SIZE);
    expect(rect.y + rect.height).toBeCloseTo(bottom, 6);
  });

  it('fits a wide 2000×100 subject by width, centred, resting on the base line', () => {
    const rect = computeNormalizedRect({ minX: 10, minY: 50, maxX: 2010, maxY: 150 });
    expect(rect.width).toBeCloseTo(maxSide, 6);
    expect(rect.height).toBeCloseTo((100 / 2000) * maxSide, 6);
    expect(rect.x).toBeCloseTo((PREPARED_SIZE - maxSide) / 2, 6);
    expect(rect.y + rect.height).toBeCloseTo(bottom, 6);
    expect(rect.y).toBeGreaterThan(0);
  });

  it('fits a tall 100×2000 subject by height, centred, resting on the base line', () => {
    const rect = computeNormalizedRect({ minX: 0, minY: 0, maxX: 100, maxY: 2000 });
    expect(rect.height).toBeCloseTo(maxSide, 6);
    expect(rect.width).toBeCloseTo((100 / 2000) * maxSide, 6);
    expect(rect.x + rect.width / 2).toBeCloseTo(PREPARED_SIZE / 2, 6);
    expect(rect.y).toBeCloseTo(bottom - maxSide, 6);
  });

  it('keeps horizontal centring and the base line for an edge-touching subject', () => {
    const rect = computeNormalizedRect({ minX: 0, minY: 0, maxX: 300, maxY: 200 });
    expect(rect.x + rect.width / 2).toBeCloseTo(PREPARED_SIZE / 2, 6);
    expect(rect.y + rect.height).toBeCloseTo(bottom, 6);
    expect(rect.width / rect.height).toBeCloseTo(300 / 200, 6);
  });
});

describe('subjectSourceLongestPx', () => {
  it('maps the subject back to original source pixels', () => {
    expect(subjectSourceLongestPx(300, 1024, 1024)).toBeCloseTo(300, 6);
    expect(subjectSourceLongestPx(400, 2048, 1024)).toBeCloseTo(800, 6);
  });

  it('clamps the working side to the plugin bitmap limit', () => {
    expect(PLUGIN_MAX_BITMAP_SIDE).toBe(1536);
    expect(subjectSourceLongestPx(480, 4096, 4096)).toBeCloseTo((480 * 4096) / 1536, 6);
  });

  it('returns 0 when the prepared side is unknown', () => {
    expect(subjectSourceLongestPx(300, 1024, 0)).toBe(0);
  });

  it('treats exactly 320 source px as large enough and 319 as too small', () => {
    expect(SMALL_PRODUCT_PX).toBe(320);
    expect(subjectSourceLongestPx(SMALL_PRODUCT_PX, 1024, 1024) < SMALL_PRODUCT_PX).toBe(false);
    expect(subjectSourceLongestPx(SMALL_PRODUCT_PX - 1, 1024, 1024) < SMALL_PRODUCT_PX).toBe(true);
  });
});

describe('dataUrlToBlob', () => {
  it('decodes base64 data URLs with their mime type', () => {
    const blob = dataUrlToBlob('data:image/png;base64,SGVsbG8=');
    expect(blob.type).toBe('image/png');
    expect(blob.size).toBe(5);
  });

  it('decodes percent-encoded data URLs', () => {
    const blob = dataUrlToBlob('data:text/plain,Hello%20world');
    expect(blob.type).toBe('text/plain');
    expect(blob.size).toBe(11);
  });

  it('rejects malformed data URLs', () => {
    expect(() => dataUrlToBlob('not-a-data-url')).toThrow('invalid_data_url');
  });
});
