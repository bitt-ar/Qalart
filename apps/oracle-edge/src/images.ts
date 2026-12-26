import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, unlink } from 'node:fs/promises';
import type { IncomingMessage } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import Busboy from 'busboy';
import sharp from 'sharp';
import { SAFE_IMAGE_ID_RE } from '@qalart/shared';

// Configure sharp globally for strict 1 GB RAM Oracle VM bounds.
sharp.cache(false);
sharp.concurrency(1);

export const DEFAULT_IMAGE_MAX_BYTES = 12 * 1024 * 1024;
export const DEFAULT_IMAGE_MAX_PIXELS = 25_000_000;
export const MAX_IMAGE_DIMENSION = 1200;
export const WEBP_QUALITY = 78;

export interface ImagePipelineMetrics {
  active: number;
  maxObservedConcurrency: number;
  processed: number;
  activeTempFiles: number;
}

class AsyncSemaphore {
  private permits: number;
  private readonly waiters: Array<() => void> = [];

  constructor(permits = 1) {
    this.permits = permits;
  }

  async acquire(): Promise<() => void> {
    if (this.permits > 0) {
      this.permits -= 1;
      return () => this.release();
    }
    await new Promise<void>((resolveWait) => {
      this.waiters.push(resolveWait);
    });
    return () => this.release();
  }

  private release(): void {
    const next = this.waiters.shift();
    if (next) {
      next();
      return;
    }
    this.permits += 1;
  }
}

export function isSafeImageSegment(segment: string): boolean {
  return (
    SAFE_IMAGE_ID_RE.test(segment) &&
    !segment.includes('..') &&
    !segment.includes('/') &&
    !segment.includes('\\')
  );
}

export function resolveContainedImagePath(
  uploadDir: string,
  operatorId: string,
  imageId: string,
  ext: 'webp' | 'jpg',
): string | null {
  if (!isSafeImageSegment(operatorId) || !isSafeImageSegment(imageId)) {
    return null;
  }
  const root = resolve(uploadDir);
  const target = resolve(root, operatorId, `${imageId}.${ext}`);
  if (!target.startsWith(`${root}${sep}`)) {
    return null;
  }
  return target;
}

export interface StreamedUploadResult {
  tempPath: string;
  mimeType: string;
  bytes: number;
}

export type StreamUploadOutcome =
  | { ok: true; file: StreamedUploadResult }
  | { ok: false; status: 400 | 413 | 415; error: string };

/**
 * Streams a single multipart image upload directly to a disk temp file in `os.tmpdir()`.
 * Never buffers the full upload in RAM, enforces `maxBytes`, and cleans partial files on error.
 */
export function streamMultipartImageToTemp(
  req: IncomingMessage,
  maxBytes: number,
  tempDir = tmpdir(),
): Promise<StreamUploadOutcome> {
  return new Promise((resolveOutcome) => {
    const contentType = req.headers['content-type'] ?? '';
    if (!contentType.toLowerCase().startsWith('multipart/form-data')) {
      resolveOutcome({
        ok: false,
        status: 415,
        error: 'Content-Type must be multipart/form-data.',
      });
      return;
    }

    let settled = false;
    let sawFile = false;
    let truncated = false;
    let bytes = 0;
    let mimeType = '';
    const tempPath = join(tempDir, `qalart-upload-${randomUUID()}.tmp`);
    let writeStream: ReturnType<typeof createWriteStream> | null = null;
    let writeFinished: Promise<void> | null = null;

    const removeTempBestEffort = async () => {
      try {
        await unlink(tempPath);
      } catch {
        // Ignore ENOENT when stream never created file.
      }
    };

    const finish = (outcome: StreamUploadOutcome) => {
      if (settled) return;
      settled = true;
      if (!outcome.ok) {
        const ws = writeStream;
        if (ws && !ws.writableEnded && !ws.destroyed) {
          ws.once('close', () => {
            void removeTempBestEffort().finally(() => resolveOutcome(outcome));
          });
          ws.once('error', () => {
            void removeTempBestEffort().finally(() => resolveOutcome(outcome));
          });
          ws.end();
        } else {
          void removeTempBestEffort().finally(() => resolveOutcome(outcome));
        }
      } else {
        resolveOutcome(outcome);
      }
    };

    let bb: ReturnType<typeof Busboy>;
    try {
      bb = Busboy({
        headers: req.headers,
        limits: {
          fileSize: maxBytes,
          files: 1,
          fields: 5,
          fieldSize: 1024,
        },
      });
    } catch {
      finish({ ok: false, status: 400, error: 'Invalid multipart request.' });
      return;
    }

    bb.on('file', (_fieldname, fileStream, info) => {
      if (sawFile) {
        fileStream.resume();
        return;
      }
      sawFile = true;
      mimeType = info.mimeType || '';
      writeStream = createWriteStream(tempPath, { flags: 'wx' });

      writeFinished = new Promise<void>((res, rej) => {
        writeStream!.once('finish', () => res());
        writeStream!.once('error', (err) => rej(err));
      });
      // Prevent unhandled rejection if the stream is destroyed early on size limit.
      writeFinished.catch(() => {});

      fileStream.on('data', (chunk: Buffer) => {
        bytes += chunk.byteLength;
      });

      fileStream.on('limit', () => {
        truncated = true;
        if (writeStream) {
          fileStream.unpipe(writeStream);
        }
        fileStream.resume();
        finish({
          ok: false,
          status: 413,
          error: `Image exceeds the ${Math.round(maxBytes / (1024 * 1024))} MiB upload limit.`,
        });
      });

      fileStream.on('error', () => {
        finish({ ok: false, status: 400, error: 'Upload stream failed.' });
      });

      fileStream.pipe(writeStream);
    });

    bb.on('error', () => {
      finish({ ok: false, status: 400, error: 'Malformed multipart payload.' });
    });

    bb.on('finish', () => {
      if (settled) return;
      if (truncated) {
        finish({
          ok: false,
          status: 413,
          error: `Image exceeds the ${Math.round(maxBytes / (1024 * 1024))} MiB upload limit.`,
        });
        return;
      }
      if (!sawFile || !writeFinished) {
        finish({ ok: false, status: 400, error: 'No image file field found.' });
        return;
      }
      void writeFinished
        .then(() => {
          if (bytes === 0) {
            finish({ ok: false, status: 400, error: 'Uploaded file is empty.' });
            return;
          }
          finish({ ok: true, file: { tempPath, mimeType, bytes } });
        })
        .catch(() => {
          finish({ ok: false, status: 400, error: 'Failed to buffer upload.' });
        });
    });

    req.pipe(bb);
  });
}

export class ImagePipeline {
  readonly uploadDir: string;
  readonly maxBytes: number;
  readonly maxPixels: number;
  private readonly semaphore = new AsyncSemaphore(1);
  private readonly onBeforeTransform?: () => Promise<void> | void;
  readonly metrics: ImagePipelineMetrics = {
    active: 0,
    maxObservedConcurrency: 0,
    processed: 0,
    activeTempFiles: 0,
  };

  constructor(options: {
    uploadDir: string;
    maxBytes?: number;
    maxPixels?: number;
    onBeforeTransform?: () => Promise<void> | void;
  }) {
    this.uploadDir = resolve(options.uploadDir);
    this.maxBytes = options.maxBytes ?? DEFAULT_IMAGE_MAX_BYTES;
    this.maxPixels = options.maxPixels ?? DEFAULT_IMAGE_MAX_PIXELS;
    this.onBeforeTransform = options.onBeforeTransform;
  }

  /**
   * Streams upload to disk temp file, processes via 1-permit sharp semaphore into WebP <= 1200x1200,
   * writes to `UPLOAD_DIR/:operatorId/:imageId.webp`, and removes temp file unconditionally in `finally`.
   */
  async handleUpload(
    req: IncomingMessage,
    operatorId: string,
  ): Promise<
    | { ok: true; id: string; path: string; width: number; height: number }
    | { ok: false; status: 400 | 413 | 415 | 500; error: string }
  > {
    if (!isSafeImageSegment(operatorId)) {
      return { ok: false, status: 400, error: 'Invalid operator identifier.' };
    }

    const upload = await streamMultipartImageToTemp(req, this.maxBytes);
    if (!upload.ok) {
      return upload;
    }

    const { tempPath } = upload.file;
    this.metrics.activeTempFiles += 1;
    const release = await this.semaphore.acquire();
    this.metrics.active += 1;
    if (this.metrics.active > this.metrics.maxObservedConcurrency) {
      this.metrics.maxObservedConcurrency = this.metrics.active;
    }

    try {
      if (this.onBeforeTransform) {
        await this.onBeforeTransform();
      }

      const imageId = `img_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
      const destPath = resolveContainedImagePath(this.uploadDir, operatorId, imageId, 'webp');
      if (!destPath) {
        return { ok: false, status: 400, error: 'Invalid destination image path.' };
      }
      await mkdir(resolve(this.uploadDir, operatorId), { recursive: true });

      const info = await sharp(tempPath, {
        limitInputPixels: this.maxPixels,
        failOn: 'error',
      })
        .rotate()
        .resize(MAX_IMAGE_DIMENSION, MAX_IMAGE_DIMENSION, {
          fit: 'inside',
          withoutEnlargement: true,
        })
        .webp({ quality: WEBP_QUALITY })
        .toFile(destPath);

      this.metrics.processed += 1;
      return {
        ok: true,
        id: imageId,
        path: `/v1/images/${operatorId}/${imageId}`,
        width: info.width,
        height: info.height,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (msg.includes('pixel limit') || msg.includes('exceeds pixel')) {
        return { ok: false, status: 400, error: 'Image dimensions exceed pixel limit.' };
      }
      return { ok: false, status: 415, error: 'Invalid or unsupported image format.' };
    } finally {
      this.metrics.active -= 1;
      release();
      try {
        await unlink(tempPath);
      } catch {
        // Temp file already cleaned or never existed.
      } finally {
        this.metrics.activeTempFiles = Math.max(0, this.metrics.activeTempFiles - 1);
      }
    }
  }

  async readImage(
    operatorId: string,
    imageId: string,
  ): Promise<{ buffer: Buffer; contentType: 'image/webp' | 'image/jpeg' } | null> {
    const webpPath = resolveContainedImagePath(this.uploadDir, operatorId, imageId, 'webp');
    if (!webpPath) return null;

    try {
      const buffer = await readFile(webpPath);
      return { buffer, contentType: 'image/webp' };
    } catch {
      // Fallback to legacy .jpg if present.
    }

    const jpgPath = resolveContainedImagePath(this.uploadDir, operatorId, imageId, 'jpg');
    if (!jpgPath) return null;
    try {
      const buffer = await readFile(jpgPath);
      return { buffer, contentType: 'image/jpeg' };
    } catch {
      return null;
    }
  }

  async deleteImage(operatorId: string, imageId: string): Promise<boolean> {
    const webpPath = resolveContainedImagePath(this.uploadDir, operatorId, imageId, 'webp');
    const jpgPath = resolveContainedImagePath(this.uploadDir, operatorId, imageId, 'jpg');
    if (!webpPath || !jpgPath) return false;

    let deleted = false;
    for (const candidate of [webpPath, jpgPath]) {
      try {
        await unlink(candidate);
        deleted = true;
      } catch {
        // Not found; continue checking fallback extension.
      }
    }
    return deleted;
  }
}
