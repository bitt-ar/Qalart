import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, readdir, readFile, unlink } from 'node:fs/promises';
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
export const DEFAULT_IMAGE_MAX_CONCURRENT_UPLOADS = 4;
export const DEFAULT_IMAGE_UPLOAD_TIMEOUT_MS = 30_000;
export const DEFAULT_IMAGE_TRANSFORM_TIMEOUT_MS = 15_000;
export const IMAGE_BUSY_RETRY_AFTER_SECONDS = 2;
export const DEFAULT_MAX_FILES_PER_OPERATOR = 600;
export const DEFAULT_MAX_UPLOADS_PER_HOUR_PER_OPERATOR = 120;
export const UPLOAD_RATE_WINDOW_MS = 60 * 60 * 1000;
export const MAX_IMAGE_DIMENSION = 1200;
export const WEBP_QUALITY = 78;

const FS_ERROR_CODES = new Set(['EROFS', 'EACCES', 'EPERM', 'ENOSPC', 'EMFILE', 'ENFILE']);

function isFsError(err: unknown): boolean {
  const code = (err as NodeJS.ErrnoException | null | undefined)?.code;
  return typeof code === 'string' && FS_ERROR_CODES.has(code);
}

class ImageTransformTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Image transform exceeded ${timeoutMs}ms deadline.`);
    this.name = 'ImageTransformTimeoutError';
  }
}

export interface ImagePipelineMetrics {
  active: number;
  activeUploads: number;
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
  | { ok: false; status: 400 | 408 | 413 | 415 | 500; error: string };

/**
 * Streams a single multipart image upload directly to a disk temp file in `os.tmpdir()`.
 * Never buffers the full upload in RAM, enforces `maxBytes` and `uploadTimeoutMs`,
 * cleans up FDs and partial files on abort/error/close/timeout.
 */
export function streamMultipartImageToTemp(
  req: IncomingMessage,
  maxBytes: number,
  tempDir = tmpdir(),
  uploadTimeoutMs = DEFAULT_IMAGE_UPLOAD_TIMEOUT_MS,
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
    let bb: ReturnType<typeof Busboy> | null = null;

    const removeTempBestEffort = async () => {
      try {
        await unlink(tempPath);
      } catch {
        // Ignore ENOENT when stream never created file.
      }
    };

    const cleanupListeners = () => {
      clearTimeout(deadlineTimer);
      req.off('error', onReqError);
      req.off('aborted', onReqAborted);
      req.off('close', onReqClose);
    };

    const destroyTransport = () => {
      if (bb) {
        req.unpipe(bb);
        if (!bb.destroyed) {
          bb.destroy();
        }
      }
      if (!req.destroyed) {
        req.destroy();
      }
    };

    const finish = (outcome: StreamUploadOutcome, abortTransport = false) => {
      if (settled) return;
      settled = true;
      cleanupListeners();

      if (abortTransport) {
        destroyTransport();
      }

      if (!outcome.ok) {
        const ws = writeStream;
        if (ws && !ws.closed && !ws.destroyed) {
          let finalized = false;
          const finalize = () => {
            if (finalized) return;
            finalized = true;
            void removeTempBestEffort().finally(() => resolveOutcome(outcome));
          };
          ws.once('close', finalize);
          ws.once('error', finalize);
          ws.destroy();
        } else {
          void removeTempBestEffort().finally(() => resolveOutcome(outcome));
        }
      } else {
        resolveOutcome(outcome);
      }
    };

    const deadlineTimer = setTimeout(() => {
      finish({ ok: false, status: 408, error: 'Image upload timed out.' }, true);
    }, uploadTimeoutMs);
    deadlineTimer.unref?.();

    const onReqError = () => {
      finish({ ok: false, status: 400, error: 'Upload request stream failed.' }, true);
    };

    const onReqAborted = () => {
      finish({ ok: false, status: 400, error: 'Upload aborted by client.' }, true);
    };

    const onReqClose = () => {
      if (!req.readableEnded) {
        finish({ ok: false, status: 400, error: 'Upload connection closed prematurely.' }, true);
      }
    };

    req.on('error', onReqError);
    req.on('aborted', onReqAborted);
    req.on('close', onReqClose);

    try {
      bb = Busboy({
        headers: req.headers,
        limits: {
          fileSize: maxBytes,
          files: 1,
          fields: 5,
          fieldSize: 1024,
          parts: 8,
        },
      });
    } catch {
      finish({ ok: false, status: 400, error: 'Invalid multipart request.' }, true);
      return;
    }

    bb.on('file', (_fieldname, fileStream, info) => {
      if (settled || sawFile) {
        fileStream.resume();
        return;
      }
      sawFile = true;
      mimeType = info.mimeType || '';
      const ws = createWriteStream(tempPath, { flags: 'wx' });
      writeStream = ws;

      writeFinished = new Promise<void>((res, rej) => {
        ws.once('finish', () => res());
        ws.once('error', (err) => rej(err));
      });
      // Prevent unhandled rejection if the stream is destroyed early on size limit/abort.
      writeFinished.catch(() => {});

      ws.on('error', (err) => {
        fileStream.unpipe(ws);
        fileStream.resume();
        if (isFsError(err)) {
          finish({ ok: false, status: 500, error: 'Image storage is temporarily unavailable.' }, true);
        } else {
          finish({ ok: false, status: 400, error: 'Failed to buffer upload.' }, true);
        }
      });

      fileStream.on('data', (chunk: Buffer) => {
        bytes += chunk.byteLength;
      });

      fileStream.on('limit', () => {
        truncated = true;
        fileStream.unpipe(ws);
        fileStream.resume();
        finish({
          ok: false,
          status: 413,
          error: `Image exceeds the ${Math.round(maxBytes / (1024 * 1024))} MiB upload limit.`,
        });
      });

      fileStream.on('error', () => {
        finish({ ok: false, status: 400, error: 'Upload stream failed.' }, true);
      });

      fileStream.pipe(ws);
    });

    bb.on('error', () => {
      finish({ ok: false, status: 400, error: 'Malformed multipart payload.' }, true);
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
        .catch((err) => {
          if (isFsError(err)) {
            finish({ ok: false, status: 500, error: 'Image storage is temporarily unavailable.' }, true);
          } else {
            finish({ ok: false, status: 400, error: 'Failed to buffer upload.' }, true);
          }
        });
    });

    req.pipe(bb);
  });
}

export class ImagePipeline {
  readonly uploadDir: string;
  readonly tempDir: string;
  readonly maxBytes: number;
  readonly maxPixels: number;
  readonly maxConcurrentUploads: number;
  readonly uploadTimeoutMs: number;
  readonly transformTimeoutMs: number;
  readonly maxFilesPerOperator: number;
  readonly maxUploadsPerHourPerOperator: number;
  private readonly nowMs: () => number;
  private readonly uploadsByOperator = new Map<string, number[]>();
  private readonly semaphore = new AsyncSemaphore(1);
  private readonly onBeforeTransform?: () => Promise<void> | void;
  readonly metrics: ImagePipelineMetrics = {
    active: 0,
    activeUploads: 0,
    maxObservedConcurrency: 0,
    processed: 0,
    activeTempFiles: 0,
  };

  constructor(options: {
    uploadDir: string;
    tempDir?: string;
    maxBytes?: number;
    maxPixels?: number;
    maxConcurrentUploads?: number;
    uploadTimeoutMs?: number;
    transformTimeoutMs?: number;
    maxFilesPerOperator?: number;
    maxUploadsPerHourPerOperator?: number;
    nowMs?: () => number;
    onBeforeTransform?: () => Promise<void> | void;
  }) {
    this.uploadDir = resolve(options.uploadDir);
    this.tempDir = options.tempDir ?? tmpdir();
    this.maxBytes = options.maxBytes ?? DEFAULT_IMAGE_MAX_BYTES;
    this.maxPixels = options.maxPixels ?? DEFAULT_IMAGE_MAX_PIXELS;
    this.maxConcurrentUploads =
      options.maxConcurrentUploads ?? DEFAULT_IMAGE_MAX_CONCURRENT_UPLOADS;
    this.uploadTimeoutMs = options.uploadTimeoutMs ?? DEFAULT_IMAGE_UPLOAD_TIMEOUT_MS;
    this.transformTimeoutMs =
      options.transformTimeoutMs ?? DEFAULT_IMAGE_TRANSFORM_TIMEOUT_MS;
    this.maxFilesPerOperator = options.maxFilesPerOperator ?? DEFAULT_MAX_FILES_PER_OPERATOR;
    this.maxUploadsPerHourPerOperator =
      options.maxUploadsPerHourPerOperator ?? DEFAULT_MAX_UPLOADS_PER_HOUR_PER_OPERATOR;
    this.nowMs = options.nowMs ?? (() => Date.now());
    this.onBeforeTransform = options.onBeforeTransform;
  }

  private pruneUploadLog(now: number): void {
    const cutoff = now - UPLOAD_RATE_WINDOW_MS;
    for (const [operatorId, timestamps] of this.uploadsByOperator) {
      const fresh = timestamps.filter((ts) => ts > cutoff);
      if (fresh.length === 0) {
        this.uploadsByOperator.delete(operatorId);
      } else if (fresh.length !== timestamps.length) {
        this.uploadsByOperator.set(operatorId, fresh);
      }
    }
  }

  /**
   * Enforces a bounded concurrent-upload gate, streams upload to disk temp file,
   * processes via 1-permit sharp semaphore with deadline into WebP <= 1200x1200,
   * writes to `UPLOAD_DIR/:operatorId/:imageId.webp`, and cleans temp files in `finally`.
   */
  async handleUpload(
    req: IncomingMessage,
    operatorId: string,
  ): Promise<
    | { ok: true; id: string; path: string; width: number; height: number }
    | {
        ok: false;
        status: 400 | 408 | 409 | 413 | 415 | 429 | 500 | 503 | 504;
        error: string;
        retryAfterSeconds?: number;
      }
  > {
    if (!isSafeImageSegment(operatorId)) {
      return { ok: false, status: 400, error: 'Invalid operator identifier.' };
    }

    try {
      const entries = await readdir(resolve(this.uploadDir, operatorId), { withFileTypes: true });
      const fileCount = entries.filter((entry) => entry.isFile()).length;
      if (fileCount >= this.maxFilesPerOperator) {
        return { ok: false, status: 409, error: 'Image storage limit reached.' };
      }
    } catch {
      // Missing operator folder counts as zero files.
    }

    const now = this.nowMs();
    if (this.uploadsByOperator.size > 4096) {
      this.pruneUploadLog(now);
    }
    const cutoff = now - UPLOAD_RATE_WINDOW_MS;
    const recent = (this.uploadsByOperator.get(operatorId) ?? []).filter((ts) => ts > cutoff);
    if (recent.length >= this.maxUploadsPerHourPerOperator) {
      const oldest = recent[0] ?? now;
      return {
        ok: false,
        status: 429,
        error: 'Too many image uploads. Please try again later.',
        retryAfterSeconds: Math.max(1, Math.ceil((oldest + UPLOAD_RATE_WINDOW_MS - now) / 1000)),
      };
    }
    recent.push(now);
    this.uploadsByOperator.set(operatorId, recent);

    if (this.metrics.activeUploads >= this.maxConcurrentUploads) {
      return {
        ok: false,
        status: 503,
        error: 'Image upload capacity reached. Please retry shortly.',
        retryAfterSeconds: IMAGE_BUSY_RETRY_AFTER_SECONDS,
      };
    }

    this.metrics.activeUploads += 1;
    this.metrics.activeTempFiles += 1;
    let tempPath: string | null = null;

    try {
      const upload = await streamMultipartImageToTemp(
        req,
        this.maxBytes,
        this.tempDir,
        this.uploadTimeoutMs,
      );
      if (!upload.ok) {
        return upload;
      }

      tempPath = upload.file.tempPath;
      const release = await this.semaphore.acquire();
      this.metrics.active += 1;
      if (this.metrics.active > this.metrics.maxObservedConcurrency) {
        this.metrics.maxObservedConcurrency = this.metrics.active;
      }

      let destPath: string | null = null;
      try {
        if (this.onBeforeTransform) {
          await this.onBeforeTransform();
        }

        const imageId = `img_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
        destPath = resolveContainedImagePath(this.uploadDir, operatorId, imageId, 'webp');
        if (!destPath) {
          return { ok: false, status: 400, error: 'Invalid destination image path.' };
        }
        await mkdir(resolve(this.uploadDir, operatorId), { recursive: true });

        const targetPath = destPath;
        const timeoutSeconds = Math.max(1, Math.ceil(this.transformTimeoutMs / 1000));
        const sharpTask = sharp(tempPath, {
          limitInputPixels: this.maxPixels,
          failOn: 'error',
        })
          .timeout({ seconds: timeoutSeconds })
          .rotate()
          .resize(MAX_IMAGE_DIMENSION, MAX_IMAGE_DIMENSION, {
            fit: 'inside',
            withoutEnlargement: true,
          })
          .webp({ quality: WEBP_QUALITY })
          .toFile(targetPath);

        // Prevent unhandled rejection if deadline timer wins the race and unlink partial output.
        sharpTask.catch(() => {
          void unlink(targetPath).catch(() => {});
        });

        let transformTimer: ReturnType<typeof setTimeout> | undefined;
        const info = await Promise.race([
          sharpTask,
          new Promise<never>((_, reject) => {
            transformTimer = setTimeout(() => {
              reject(new ImageTransformTimeoutError(this.transformTimeoutMs));
            }, this.transformTimeoutMs);
            transformTimer.unref?.();
          }),
        ]).finally(() => {
          if (transformTimer) clearTimeout(transformTimer);
        });

        this.metrics.processed += 1;
        return {
          ok: true,
          id: imageId,
          path: `/v1/images/${operatorId}/${imageId}`,
          width: info.width,
          height: info.height,
        };
      } catch (err) {
        if (destPath) {
          await unlink(destPath).catch(() => {});
        }
        if (isFsError(err)) {
          return { ok: false, status: 500, error: 'Image storage is temporarily unavailable.' };
        }
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (
          err instanceof ImageTransformTimeoutError ||
          msg.includes('timeout') ||
          msg.includes('timed out')
        ) {
          return { ok: false, status: 504, error: 'Image processing timed out.' };
        }
        if (msg.includes('pixel limit') || msg.includes('exceeds pixel')) {
          return { ok: false, status: 400, error: 'Image dimensions exceed pixel limit.' };
        }
        return { ok: false, status: 415, error: 'Invalid or unsupported image format.' };
      } finally {
        this.metrics.active -= 1;
        release();
      }
    } finally {
      if (tempPath) {
        try {
          await unlink(tempPath);
        } catch {
          // Temp file already cleaned or never existed.
        }
      }
      this.metrics.activeTempFiles = Math.max(0, this.metrics.activeTempFiles - 1);
      this.metrics.activeUploads = Math.max(0, this.metrics.activeUploads - 1);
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
