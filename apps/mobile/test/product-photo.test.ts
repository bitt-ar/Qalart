import { describe, expect, it } from 'vitest';
import {
  ALPHA_THRESHOLD,
  EDGE_PX,
  PLUGIN_MAX_BITMAP_SIDE,
  PREPARED_SIZE,
  SMALL_PRODUCT_PX,
  computeNormalizedFrame,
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

describe('computeNormalizedFrame', () => {
  const box = (width: number, height: number, at = 0) => ({
    minX: at,
    minY: at,
    maxX: at + width,
    maxY: at + height,
  });
  const full = PREPARED_SIZE - EDGE_PX * 2;

  it('gives the same product the same size whether it was tiny or huge in its photo', () => {
    const tiny = computeNormalizedFrame(box(40, 30, 700));
    const huge = computeNormalizedFrame(box(4000, 3000));
    expect(tiny).toEqual(huge);
    expect(tiny).toMatchObject({ canvasWidth: PREPARED_SIZE, width: full });
  });

  it('keeps the proportions of wide and tall products, trimmed on all sides', () => {
    const wide = computeNormalizedFrame(box(2000, 500))!;
    expect(wide).toMatchObject({ width: full, height: full / 4, canvasHeight: full / 4 + EDGE_PX * 2 });
    const tall = computeNormalizedFrame(box(500, 2000))!;
    expect(tall).toMatchObject({ height: full, width: full / 4, canvasWidth: full / 4 + EDGE_PX * 2 });
  });

  it('never makes an empty side and refuses empty bounds', () => {
    expect(computeNormalizedFrame(box(5000, 1))!.height).toBe(1);
    expect(computeNormalizedFrame(box(0, 0, 3))).toBeNull();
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
