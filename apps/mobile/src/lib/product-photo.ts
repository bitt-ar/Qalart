import type { SubjectCutoutReason } from './subject-cutout';

export const PREPARED_SIZE = 1024;
export const ALPHA_THRESHOLD = 48;
/** Clear edge around the product, the same share the library cut-outs have. */
export const EDGE_PX = 10;
export const MAX_SOURCE_SIDE = 2048;
export const SMALL_PRODUCT_PX = 320;
export const PLUGIN_MAX_BITMAP_SIDE = 1536;

// Matches the native plugin's 10 MB decoded-byte limit (base64 is 4/3 larger).
const MAX_PLUGIN_DATA_URL_CHARS = Math.floor((10 * 1024 * 1024 * 4) / 3) + 16;

export interface AlphaBounds {
  minX: number;
  minY: number;
  /** Exclusive. */
  maxX: number;
  /** Exclusive. */
  maxY: number;
}

export interface NormalizedFrame {
  canvasWidth: number;
  canvasHeight: number;
  /** Size of the product inside the canvas, `EDGE_PX` from every edge. */
  width: number;
  height: number;
}

export interface PreparedPhotoSource {
  dataUrl: string;
  workingWidth: number;
  workingHeight: number;
  sourceWidth: number;
  sourceHeight: number;
  sourceLongest: number;
}

export interface NormalizedSubjectCutout {
  dataUrl: string;
  blob: Blob;
  mime: string;
  frame: NormalizedFrame;
  subjectBounds: AlphaBounds;
  subjectSourceLongestPx: number;
  tooSmall: boolean;
}

export type PhotoChoice = 'prepared' | 'original';

export interface PhotoPickState {
  phase: 'preparing' | 'ready' | 'fallback';
  sourceUrl: string | null;
  preparedUrl: string | null;
  choice: PhotoChoice;
  tooSmall: boolean;
  moduleDownloading: boolean;
  fallbackReason?: SubjectCutoutReason;
}

/** Bounding box (max exclusive) of pixels whose alpha reaches `threshold`; null when empty. */
export function findAlphaBounds(
  pixels: ArrayLike<number>,
  width: number,
  height: number,
  threshold = ALPHA_THRESHOLD,
): AlphaBounds | null {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * width * 4;
    for (let x = 0; x < width; x += 1) {
      if (pixels[rowOffset + x * 4 + 3]! >= threshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return null;
  return { minX, minY, maxX: maxX + 1, maxY: maxY + 1 };
}

/**
 * The base size: the product is trimmed to its own bounds and its longest side fills the 1024
 * canvas side, exactly as the library cut-outs are made. Every slot in the design then gives an
 * uploaded product the size it gives a library one, however small it was in its photo.
 */
export function computeNormalizedFrame(
  bounds: AlphaBounds,
  baseSize = PREPARED_SIZE,
  edge = EDGE_PX,
): NormalizedFrame | null {
  const w = bounds.maxX - bounds.minX;
  const h = bounds.maxY - bounds.minY;
  if (w <= 0 || h <= 0) return null;
  const scale = (baseSize - edge * 2) / Math.max(w, h);
  const width = Math.max(1, Math.round(w * scale));
  const height = Math.max(1, Math.round(h * scale));
  return { canvasWidth: width + edge * 2, canvasHeight: height + edge * 2, width, height };
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) throw new Error('invalid_data_url');
  const header = dataUrl.slice(5, comma);
  const body = dataUrl.slice(comma + 1);
  const mime = header.split(';')[0] || 'application/octet-stream';
  if (!header.includes(';base64')) {
    return new Blob([decodeURIComponent(body)], { type: mime });
  }
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('read_failed'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('decode_failed'));
    img.src = src;
  });
}

interface DecodedSource {
  source: CanvasImageSource;
  width: number;
  height: number;
  close?: () => void;
}

async function decodeImageFile(file: Blob | File): Promise<DecodedSource> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        close: () => bitmap.close(),
      };
    } catch {
      // Fall through to the <img> decoder.
    }
  }
  const dataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(dataUrl);
  return { source: img, width: img.naturalWidth, height: img.naturalHeight };
}

function renderOnCanvas(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas_unavailable');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  return canvas;
}

/**
 * Downscales a picked photo to at most 2048 px on its longest side (EXIF orientation
 * respected) and encodes a JPEG that fits the native plugin's 10 MB input limit.
 */
export async function preparePhotoSource(file: Blob | File): Promise<PreparedPhotoSource> {
  const decoded = await decodeImageFile(file);
  try {
    if (decoded.width <= 0 || decoded.height <= 0) throw new Error('decode_failed');
    const sourceLongest = Math.max(decoded.width, decoded.height);
    const scale = Math.min(1, MAX_SOURCE_SIDE / sourceLongest);
    let workingWidth = Math.max(1, Math.round(decoded.width * scale));
    let workingHeight = Math.max(1, Math.round(decoded.height * scale));
    let dataUrl = '';
    const qualities = [0.92, 0.8, 0.65, 0.5, 0.4];
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const canvas = renderOnCanvas(decoded.source, workingWidth, workingHeight);
      for (const quality of qualities) {
        dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length <= MAX_PLUGIN_DATA_URL_CHARS) break;
      }
      if (dataUrl.length <= MAX_PLUGIN_DATA_URL_CHARS) break;
      workingWidth = Math.max(1, Math.round(workingWidth * 0.75));
      workingHeight = Math.max(1, Math.round(workingHeight * 0.75));
    }
    if (dataUrl.length > MAX_PLUGIN_DATA_URL_CHARS) throw new Error('too_large');
    return {
      dataUrl,
      workingWidth,
      workingHeight,
      sourceWidth: decoded.width,
      sourceHeight: decoded.height,
      sourceLongest,
    };
  } finally {
    decoded.close?.();
  }
}

/** Longest side of the subject measured back in the original photo's pixels. */
export function subjectSourceLongestPx(
  subjectWorkingLongest: number,
  sourceLongest: number,
  preparedLongest: number,
): number {
  const workingLongest = Math.min(preparedLongest, PLUGIN_MAX_BITMAP_SIDE);
  return workingLongest > 0 ? (subjectWorkingLongest * sourceLongest) / workingLongest : 0;
}

/**
 * Trims the transparent border of the ML Kit cutout, scales the subject to the base size and
 * encodes WebP (PNG fallback) with alpha.
 * Returns null when the cutout has no visible subject.
 */
export async function normalizeSubjectCutout(
  cutoutDataUrl: string,
  opts: { sourceLongest: number; preparedLongest: number },
): Promise<NormalizedSubjectCutout | null> {
  const img = await loadImage(cutoutDataUrl);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (w <= 0 || h <= 0) throw new Error('decode_failed');

  const readCanvas = document.createElement('canvas');
  readCanvas.width = w;
  readCanvas.height = h;
  const readCtx = readCanvas.getContext('2d');
  if (!readCtx) throw new Error('canvas_unavailable');
  readCtx.drawImage(img, 0, 0);
  const pixels = readCtx.getImageData(0, 0, w, h).data;
  const subjectBounds = findAlphaBounds(pixels, w, h, ALPHA_THRESHOLD);
  if (!subjectBounds) return null;

  const frame = computeNormalizedFrame(subjectBounds);
  if (!frame) return null;
  const out = document.createElement('canvas');
  out.width = frame.canvasWidth;
  out.height = frame.canvasHeight;
  const outCtx = out.getContext('2d');
  if (!outCtx) throw new Error('canvas_unavailable');
  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';
  outCtx.drawImage(
    img,
    subjectBounds.minX,
    subjectBounds.minY,
    subjectBounds.maxX - subjectBounds.minX,
    subjectBounds.maxY - subjectBounds.minY,
    EDGE_PX,
    EDGE_PX,
    frame.width,
    frame.height,
  );

  let dataUrl = out.toDataURL('image/webp', 0.92);
  if (!dataUrl.startsWith('data:image/webp')) {
    dataUrl = out.toDataURL('image/png');
  }
  const blob = dataUrlToBlob(dataUrl);

  const subjectWorkingLongest = Math.max(
    subjectBounds.maxX - subjectBounds.minX,
    subjectBounds.maxY - subjectBounds.minY,
  );
  const sourceLongestPx = subjectSourceLongestPx(
    subjectWorkingLongest,
    opts.sourceLongest,
    opts.preparedLongest,
  );

  return {
    dataUrl,
    blob,
    mime: blob.type,
    frame,
    subjectBounds,
    subjectSourceLongestPx: sourceLongestPx,
    tooSmall: sourceLongestPx < SMALL_PRODUCT_PX,
  };
}
