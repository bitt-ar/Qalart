import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { request as httpRequest, type IncomingMessage } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { signToken } from '@qalart/shared';
import { loadConfig } from '../src/config.js';
import { Readable } from 'node:stream';
import { ImagePipeline, streamMultipartImageToTemp } from '../src/images.js';
import { createOracleServer, type OracleEdgeServer } from '../src/server.js';

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  return {
    ...actual,
    mkdir: vi.fn(actual.mkdir),
  };
});

const HMAC_SECRET = 'oracle-image-test-secret-key-32-chars!!';

async function makePngBuffer(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 35, g: 107, b: 67, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

function fakeUploadRequest(): IncomingMessage {
  const req = Readable.from([]) as unknown as IncomingMessage;
  (req as { headers: Record<string, string> }).headers = {
    'content-type': 'multipart/form-data; boundary=----fake-boundary',
  };
  return req;
}

function makeMultipart(fileBuffer: Buffer, filename = 'photo.png', contentType = 'image/png'): FormData {
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(fileBuffer)], { type: contentType }), filename);
  return form;
}

describe('Oracle edge WebP image pipeline (/v1/images)', () => {
  let uploadDir: string;
  let edge: OracleEdgeServer;
  let baseUrl: string;
  let tokenOpA: string;
  let tokenOpB: string;
  let streamTokenOpA: string;

  beforeAll(async () => {
    uploadDir = await mkdtemp(join(tmpdir(), 'qalart-img-test-'));
    const config = {
      ...loadConfig({
        HMAC_SECRET,
        UPLOAD_DIR: uploadDir,
        IMAGE_MAX_BYTES: String(2 * 1024 * 1024),
        TRUST_CF_HEADER: 'false',
      }),
    };
    edge = createOracleServer(config, {
      onBeforeImageTransform: async () => {
        await new Promise((r) => setTimeout(r, 40));
      },
    });
    await new Promise<void>((resolve) => edge.server.listen(0, '127.0.0.1', resolve));
    const addr = edge.server.address();
    if (!addr || typeof addr === 'string') throw new Error('Failed to bind test server');
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const now = Date.now();
    tokenOpA = await signToken(
      { typ: 'stream', scope: 'image_upload', operatorId: 'op_alpha', iat: now, exp: now + 60_000 },
      HMAC_SECRET,
    );
    tokenOpB = await signToken(
      { typ: 'stream', scope: 'image_upload', operatorId: 'op_beta', iat: now, exp: now + 60_000 },
      HMAC_SECRET,
    );
    streamTokenOpA = await signToken(
      { typ: 'stream', scope: 'stream', queueId: 'q_1', operatorId: 'op_alpha', iat: now, exp: now + 60_000 },
      HMAC_SECRET,
    );
  });

  afterAll(async () => {
    await edge.close();
    await rm(uploadDir, { recursive: true, force: true });
  });

  it('converts oversized images to <=1200x1200 WebP, serves immutable headers, and supports owner DELETE only', async () => {
    const bigPng = await makePngBuffer(2000, 1500);
    const uploadRes = await fetch(`${baseUrl}/v1/images`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenOpA}` },
      body: makeMultipart(bigPng),
    });
    expect(uploadRes.status).toBe(201);
    const uploaded = (await uploadRes.json()) as { id: string; path: string };
    expect(uploaded.path).toBe(`/v1/images/op_alpha/${uploaded.id}`);

    const getRes = await fetch(`${baseUrl}${uploaded.path}`);
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get('content-type')).toBe('image/webp');
    expect(getRes.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(getRes.headers.get('x-content-type-options')).toBe('nosniff');

    const served = Buffer.from(await getRes.arrayBuffer());
    const meta = await sharp(served).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(1200);
    expect(meta.height).toBe(900);

    // Cross-operator DELETE rejected
    const forbiddenDel = await fetch(`${baseUrl}${uploaded.path}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenOpB}` },
    });
    expect(forbiddenDel.status).toBe(403);

    // Owner DELETE succeeds with 204, second DELETE returns 404
    const ownerDel = await fetch(`${baseUrl}${uploaded.path}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenOpA}` },
    });
    expect(ownerDel.status).toBe(204);

    const missingDel = await fetch(`${baseUrl}${uploaded.path}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenOpA}` },
    });
    expect(missingDel.status).toBe(404);
    expect(edge.imagePipeline.metrics.activeTempFiles).toBe(0);
  });

  it('serializes concurrent uploads through a 1-permit semaphore using image_upload tokens', async () => {
    const png = await makePngBuffer(600, 400);
    const responses = await Promise.all(
      [1, 2, 3, 4].map(() =>
        fetch(`${baseUrl}/v1/images`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${tokenOpA}` },
          body: makeMultipart(png),
        }),
      ),
    );
    expect(responses.every((r) => r.status === 201)).toBe(true);
    expect(edge.imagePipeline.metrics.maxObservedConcurrency).toBe(1);
    expect(edge.imagePipeline.metrics.activeTempFiles).toBe(0);
  });

  it('rejects queue SSE stream tokens with 403 on POST and DELETE /v1/images (F3)', async () => {
    const png = await makePngBuffer(200, 200);
    const uploadRes = await fetch(`${baseUrl}/v1/images`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenOpA}` },
      body: makeMultipart(png),
    });
    expect(uploadRes.status).toBe(201);
    const uploaded = (await uploadRes.json()) as { id: string; path: string };

    const streamPost = await fetch(`${baseUrl}/v1/images`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${streamTokenOpA}` },
      body: makeMultipart(png),
    });
    expect(streamPost.status).toBe(403);

    const streamDel = await fetch(`${baseUrl}${uploaded.path}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${streamTokenOpA}` },
    });
    expect(streamDel.status).toBe(403);

    // Owner image_upload token still works
    const ownerDel = await fetch(`${baseUrl}${uploaded.path}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenOpA}` },
    });
    expect(ownerDel.status).toBe(204);
  });

  it('returns 503 with Retry-After when concurrent upload gate is saturated (F1)', async () => {
    const satDir = await mkdtemp(join(tmpdir(), 'qalart-img-sat-'));
    let releaseTransform!: () => void;
    const transformBlocked = new Promise<void>((res) => {
      releaseTransform = res;
    });
    const satEdge = createOracleServer(
      {
        ...loadConfig({
          HMAC_SECRET,
          UPLOAD_DIR: satDir,
          IMAGE_MAX_CONCURRENT_UPLOADS: '2',
          TRUST_CF_HEADER: 'false',
        }),
      },
      {
        onBeforeImageTransform: async () => {
          await transformBlocked;
        },
      },
    );
    await new Promise<void>((resolve) => satEdge.server.listen(0, '127.0.0.1', resolve));
    const addr = satEdge.server.address();
    if (!addr || typeof addr === 'string') throw new Error('Failed to bind sat server');
    const satUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const png = await makePngBuffer(120, 120);
      const inFlight = [1, 2].map(() =>
        fetch(`${satUrl}/v1/images`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${tokenOpA}` },
          body: makeMultipart(png),
        }),
      );
      await new Promise((r) => setTimeout(r, 80));

      const overflow = await fetch(`${satUrl}/v1/images`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenOpA}` },
        body: makeMultipart(png),
      });
      expect(overflow.status).toBe(503);
      expect(overflow.headers.get('retry-after')).toBe('2');

      releaseTransform();
      const finished = await Promise.all(inFlight);
      expect(finished.every((r) => r.status === 201)).toBe(true);
      expect(satEdge.imagePipeline.metrics.activeTempFiles).toBe(0);
    } finally {
      releaseTransform();
      await satEdge.close();
      await rm(satDir, { recursive: true, force: true });
    }
  });

  it('cleans up temp file and settles cleanly on mid-upload client abort (D1)', async () => {
    const abortTempDir = await mkdtemp(join(tmpdir(), 'qalart-img-abort-'));
    const abortUploadDir = await mkdtemp(join(tmpdir(), 'qalart-img-abort-out-'));
    const boundary = '----QalartAbortBoundary';
    let streamPromise!: Promise<Awaited<ReturnType<typeof streamMultipartImageToTemp>>>;

    const { createServer } = await import('node:http');
    const server = createServer((req, res) => {
      streamPromise = streamMultipartImageToTemp(req, 5 * 1024 * 1024, abortTempDir, 5_000);
      void streamPromise.then(() => {
        if (!res.destroyed && !res.writableEnded) {
          res.writeHead(400).end();
        }
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Failed to bind abort server');

    try {
      await new Promise<void>((resolve) => {
        const req = httpRequest({
          hostname: '127.0.0.1',
          port: addr.port,
          method: 'POST',
          path: '/upload',
          headers: {
            'Content-Type': `multipart/form-data; boundary=${boundary}`,
          },
        });
        req.on('error', () => {
          // Expected when client destroys socket mid-upload.
        });
        req.write(
          `--${boundary}\r\n` +
            `Content-Disposition: form-data; name="file"; filename="partial.png"\r\n` +
            `Content-Type: image/png\r\n\r\n`,
        );
        req.write(Buffer.alloc(4096, 0x89));
        setTimeout(() => {
          req.destroy();
          resolve();
        }, 40);
      });

      const outcome = await Promise.race([
        streamPromise,
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('stream hung on abort')), 2_000)),
      ]);
      expect(outcome.ok).toBe(false);
      await new Promise((r) => setTimeout(r, 50));
      const leftover = await readdir(abortTempDir);
      expect(leftover).toEqual([]);
    } finally {
      server.close();
      await rm(abortTempDir, { recursive: true, force: true });
      await rm(abortUploadDir, { recursive: true, force: true });
    }
  });

  it('returns 500 instead of 415 on filesystem EACCES/EROFS errors (D2)', async () => {
    const png = await makePngBuffer(120, 120);
    const mockedMkdir = vi.mocked(mkdir);

    for (const code of ['EACCES', 'EROFS'] as const) {
      const fsErr = Object.assign(new Error(`mkdir failed: ${code}`), { code });
      mockedMkdir.mockRejectedValueOnce(fsErr);
      const res = await fetch(`${baseUrl}/v1/images`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenOpA}` },
        body: makeMultipart(png),
      });
      expect(res.status).toBe(500);
      expect(edge.imagePipeline.metrics.activeTempFiles).toBe(0);
    }
  });

  it('cleans temp files on invalid image bytes and rejects oversized payloads with 413', async () => {
    const badRes = await fetch(`${baseUrl}/v1/images`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenOpA}` },
      body: makeMultipart(Buffer.from('not really an image'), 'fake.png', 'image/png'),
    });
    expect(badRes.status).toBe(415);
    expect(edge.imagePipeline.metrics.activeTempFiles).toBe(0);

    const huge = Buffer.alloc(2 * 1024 * 1024 + 50_000, 0x41);
    const bigRes = await fetch(`${baseUrl}/v1/images`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenOpA}` },
      body: makeMultipart(huge, 'huge.bin', 'application/octet-stream'),
    });
    expect(bigRes.status).toBe(413);
    expect(edge.imagePipeline.metrics.activeTempFiles).toBe(0);
  });

  it('rejects path traversal and unauthenticated requests, and supports legacy .jpg fallback', async () => {
    const unauth = await fetch(`${baseUrl}/v1/images`, { method: 'POST' });
    expect(unauth.status).toBe(401);

    for (const badPath of [
      '/v1/images/..%2Fsecret/img1',
      '/v1/images/op_alpha/img.webp',
      '/v1/images/op_alpha/a/b',
    ]) {
      const r = await fetch(`${baseUrl}${badPath}`);
      expect(r.status).toBe(400);
    }

    // Legacy .jpg fallback
    const legacyDir = join(uploadDir, 'op_legacy');
    await mkdir(legacyDir, { recursive: true });
    const jpgBuf = await sharp({
      create: { width: 100, height: 100, channels: 3, background: { r: 200, g: 120, b: 60 } },
    })
      .jpeg()
      .toBuffer();
    await writeFile(join(legacyDir, 'oldphoto1.jpg'), jpgBuf);
    const legacyRes = await fetch(`${baseUrl}/v1/images/op_legacy/oldphoto1`);
    expect(legacyRes.status).toBe(200);
    expect(legacyRes.headers.get('content-type')).toBe('image/jpeg');
    expect(legacyRes.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
  });

  it('returns 409 before reading the body when the operator folder reaches the file cap', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'qalart-img-cap-'));
    try {
      const pipeline = new ImagePipeline({ uploadDir: dir, maxFilesPerOperator: 2 });
      await mkdir(join(dir, 'op_cap'), { recursive: true });
      await writeFile(join(dir, 'op_cap', 'a.webp'), Buffer.from('a'));
      await writeFile(join(dir, 'op_cap', 'b.webp'), Buffer.from('b'));
      const res = await pipeline.handleUpload(fakeUploadRequest(), 'op_cap');
      expect(res).toMatchObject({ ok: false, status: 409, error: 'Image storage limit reached.' });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('returns 429 after the hourly upload cap and recovers once the window passes', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'qalart-img-hourly-'));
    try {
      let now = 1_000_000_000;
      const pipeline = new ImagePipeline({
        uploadDir: dir,
        maxUploadsPerHourPerOperator: 2,
        nowMs: () => now,
      });
      const first = await pipeline.handleUpload(fakeUploadRequest(), 'op_hour');
      expect(first.ok).toBe(false);
      if (!first.ok) expect(first.status).toBe(400);
      const second = await pipeline.handleUpload(fakeUploadRequest(), 'op_hour');
      expect(second.ok).toBe(false);
      if (!second.ok) expect(second.status).toBe(400);

      const limited = await pipeline.handleUpload(fakeUploadRequest(), 'op_hour');
      expect(limited).toMatchObject({ ok: false, status: 429 });
      if (!limited.ok) expect(limited.retryAfterSeconds).toBeGreaterThan(0);

      now += 60 * 60 * 1000 + 1;
      const recovered = await pipeline.handleUpload(fakeUploadRequest(), 'op_hour');
      expect(recovered.ok).toBe(false);
      if (!recovered.ok) expect(recovered.status).toBe(400);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
