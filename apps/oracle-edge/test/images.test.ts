import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signToken } from '@qalart/shared';
import { loadConfig } from '../src/config.js';
import { createOracleServer, type OracleEdgeServer } from '../src/server.js';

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

  it('serializes concurrent uploads through a 1-permit semaphore and accepts operator streamToken', async () => {
    const png = await makePngBuffer(600, 400);
    const responses = await Promise.all(
      [1, 2, 3, 4].map(() =>
        fetch(`${baseUrl}/v1/images`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${streamTokenOpA}` },
          body: makeMultipart(png),
        }),
      ),
    );
    expect(responses.every((r) => r.status === 201)).toBe(true);
    expect(edge.imagePipeline.metrics.maxObservedConcurrency).toBe(1);
    expect(edge.imagePipeline.metrics.activeTempFiles).toBe(0);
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
});
