import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { signToken, verifyToken } from '@qalart/shared';
import { FirebaseTokenVerifier } from '../src/auth.js';
import { createWorkerHandler, type JwksDocument } from '../src/index.js';
import type { WorkerEnv } from '../src/types.js';

const PROJECT_ID = 'queue-alert-flutter-test';
const PUBLIC_BASE_URL = 'https://api.example.test';
const HMAC_PRIMARY = 'worker-hmac-primary-secret-key-32-chars';
const HMAC_PREV = 'worker-hmac-previous-secret-key-32-chars';
const KID = 'test-rsa-key-1';

const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function createRsaKeyMaterial() {
  const pair = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  );
  const publicJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const jwks: JwksDocument = {
    keys: [
      {
        ...publicJwk,
        kid: KID,
        alg: 'RS256',
        use: 'sig',
      },
    ],
  };
  return { privateKey: pair.privateKey, jwks };
}

async function signJwt(
  payload: Record<string, unknown>,
  privateKey: CryptoKey,
  kid = KID,
): Promise<string> {
  const header = toBase64Url(encoder.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid })));
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const input = `${header}.${body}`;
  const sig = new Uint8Array(
    await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, encoder.encode(input)),
  );
  return `${input}.${toBase64Url(sig)}`;
}

function validClaims(overrides: Record<string, unknown> = {}) {
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    iss: `https://securetoken.google.com/${PROJECT_ID}`,
    aud: PROJECT_ID,
    sub: 'op-uid-001',
    name: 'Garden Bistro',
    email: 'owner@example.test',
    iat: nowSec - 10,
    exp: nowSec + 3600,
    ...overrides,
  };
}

describe('Cloudflare Worker HTTP + D1 seam', () => {
  let mf: Miniflare;
  let db: D1Database;
  let env: WorkerEnv;
  let rsaPrimary: Awaited<ReturnType<typeof createRsaKeyMaterial>>;
  let rsaOther: Awaited<ReturnType<typeof createRsaKeyMaterial>>;
  let worker: ExportedHandler<WorkerEnv>;
  const migrations = [
    '0001_initial_stores.sql',
    '0002_standard_queues_and_tickets.sql',
    '0003_sub_queues.sql',
    '0004_store_identity.sql',
    '0005_catalog_v2.sql',
    '0006_alerts.sql',
    '0007_orders.sql',
    '0008_teams.sql',
    '0009_burdens_and_ledger.sql',
    '0010_archive_daily_rollups.sql',
    '0011_indexes_and_perf.sql',
    '0012_immutable_order_cost_and_price_history.sql',
    '0013_queue_bans_metadata.sql',
    '0014_queue_bans_subqueue.sql',
    '0015_team_member_permissions.sql',
  ].map((file) => readFileSync(resolve(import.meta.dirname, `../migrations/${file}`), 'utf8'));

  beforeAll(async () => {
    rsaPrimary = await createRsaKeyMaterial();
    rsaOther = await createRsaKeyMaterial();
    mf = new Miniflare({
      modules: true,
      script: 'export default { fetch() { return new Response("ok"); } }',
      d1Databases: { DB: 'test-qalart-v2-db' },
    });
    db = (await mf.getD1Database('DB')) as unknown as D1Database;
    env = {
      DB: db,
      PUBLIC_BASE_URL,
      FIREBASE_PROJECT_ID: PROJECT_ID,
      HMAC_SECRET: HMAC_PRIMARY,
      HMAC_SECRET_PREV: HMAC_PREV,
    };
    worker = createWorkerHandler({
      fetchJwks: async () => ({
        jwks: rsaPrimary.jwks,
        maxAgeSeconds: 300,
      }),
    });
  });

  beforeEach(async () => {
    await db.exec('PRAGMA foreign_keys = OFF;');
    await db.exec('DROP VIEW IF EXISTS v_public_catalog_items;');
    await db.exec('DROP VIEW IF EXISTS v_public_sub_queues;');
    await db.exec('DROP VIEW IF EXISTS v_public_queues;');
    await db.exec('DROP VIEW IF EXISTS v_public_stores;');
    await db.exec('DROP TABLE IF EXISTS catalog_price_history;');
    await db.exec('DROP TABLE IF EXISTS daily_queue_rollups;');
    await db.exec('DROP TABLE IF EXISTS burden_presets;');
    await db.exec('DROP TABLE IF EXISTS burdens;');
    await db.exec('DROP TABLE IF EXISTS burden_custom_categories;');
    await db.exec('DROP TABLE IF EXISTS team_invitations;');
    await db.exec('DROP TABLE IF EXISTS team_members;');
    await db.exec('DROP TABLE IF EXISTS teams;');
    await db.exec('DROP TABLE IF EXISTS catalog_items;');
    await db.exec('DROP TABLE IF EXISTS catalog_categories;');
    await db.exec('DROP TABLE IF EXISTS queue_bans;');
    await db.exec('DROP TABLE IF EXISTS tickets;');
    await db.exec('DROP TABLE IF EXISTS sub_queues;');
    await db.exec('DROP TABLE IF EXISTS queues;');
    await db.exec('DROP TABLE IF EXISTS operator_devices;');
    await db.exec('DROP TABLE IF EXISTS stores;');
    await db.exec('PRAGMA foreign_keys = ON;');
    const execSql = async (sql: string) => {
      const withoutComments = sql
        .split(/\r?\n/)
        .filter((line) => !line.trim().startsWith('--'))
        .join('\n');
      for (const stmt of withoutComments
        .split(';')
        .map((s) => s.trim())
        .filter((s) => s.length > 0)) {
        await db.prepare(stmt).run();
      }
    };
    for (const sql of migrations) {
      await execSql(sql);
    }
  });

  afterAll(async () => {
    await mf.dispose();
  });

  const call = (path: string, init?: RequestInit) =>
    worker.fetch!(
      new Request(`${PUBLIC_BASE_URL}${path}`, init) as unknown as Request<
        unknown,
        IncomingRequestCfProperties
      >,
      env,
      {} as ExecutionContext,
    );

  it('serves GET /api/health with security headers', async () => {
    const res = await call('/api/health');
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.json()).toEqual({
      status: 'ok',
      service: 'qalart-worker',
      version: '2.0.0',
    });
  });

  it('rejects unauthenticated, expired, bad-signature, wrong-aud, and wrong-iss tokens', async () => {
    const missing = await call('/api/store/me');
    expect(missing.status).toBe(401);

    const expiredToken = await signJwt(
      validClaims({ exp: Math.floor(Date.now() / 1000) - 60 }),
      rsaPrimary.privateKey,
    );
    const expiredRes = await call('/api/store/me', {
      headers: { Authorization: `Bearer ${expiredToken}` },
    });
    expect(expiredRes.status).toBe(401);

    const badSigToken = await signJwt(validClaims(), rsaOther.privateKey);
    const badSigRes = await call('/api/store/me', {
      headers: { Authorization: `Bearer ${badSigToken}` },
    });
    expect(badSigRes.status).toBe(401);

    const wrongAudToken = await signJwt(
      validClaims({ aud: 'other-firebase-project' }),
      rsaPrimary.privateKey,
    );
    const wrongAudRes = await call('/api/store/me', {
      headers: { Authorization: `Bearer ${wrongAudToken}` },
    });
    expect(wrongAudRes.status).toBe(401);

    const wrongIssToken = await signJwt(
      validClaims({ iss: `https://evil.example/${PROJECT_ID}` }),
      rsaPrimary.privateKey,
    );
    const wrongIssRes = await call('/api/store/me', {
      headers: { Authorization: `Bearer ${wrongIssToken}` },
    });
    expect(wrongIssRes.status).toBe(401);
  });

  it('auto-bootstraps a store row on first GET /api/store/me and updates it via PATCH', async () => {
    const token = await signJwt(validClaims(), rsaPrimary.privateKey);
    const firstGet = await call('/api/store/me', {
      headers: {
        Authorization: `Bearer ${token}`,
        Origin: PUBLIC_BASE_URL,
      },
    });
    expect(firstGet.status).toBe(200);
    expect(firstGet.headers.get('Access-Control-Allow-Origin')).toBe(PUBLIC_BASE_URL);
    const created = (await firstGet.json()) as Record<string, unknown>;
    expect(created.ownerUid).toBe('op-uid-001');
    expect(created.displayName).toBe('Garden Bistro');
    expect(created.locale).toBe('en');
    expect(created.queueMode).toBe('standard');

    // Second GET returns the exact same store ID (idempotent bootstrap).
    const secondGet = await call('/api/store/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const fetched = (await secondGet.json()) as Record<string, unknown>;
    expect(fetched.id).toBe(created.id);

    // PATCH requires JSON content type.
    const badCt = await call('/api/store/me', {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'text/plain',
      },
      body: JSON.stringify({ displayName: 'Cedar Cafe' }),
    });
    expect(badCt.status).toBe(415);

    // Valid PATCH updates and sanitizes control characters.
    const patchRes = await call('/api/store/me', {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        displayName: '  Cedar\u0000 Bakery  ',
        specialty: 'bakery',
        locale: 'ar',
        currency: 'SAR',
        queueMode: 'product_menu',
        themeMode: 'dark',
      }),
    });
    expect(patchRes.status).toBe(200);
    const updated = (await patchRes.json()) as Record<string, unknown>;
    expect(updated.displayName).toBe('Cedar Bakery');
    expect(updated.specialty).toBe('bakery');
    expect(updated.locale).toBe('ar');
    expect(updated.currency).toBe('SAR');
    expect(updated.queueMode).toBe('product_menu');
    expect(updated.themeMode).toBe('dark');

    // v_public_stores structurally excludes private config columns.
    const publicRow = await db
      .prepare('SELECT * FROM v_public_stores WHERE id = ?')
      .bind(created.id)
      .first<Record<string, unknown>>();
    expect(publicRow).toBeTruthy();
    expect(publicRow?.display_name).toBe('Cedar Bakery');
    expect('owner_uid' in (publicRow ?? {})).toBe(false);
    expect('printer_ip' in (publicRow ?? {})).toBe(false);
    expect('printer_port' in (publicRow ?? {})).toBe(false);
    expect('receipt_footer' in (publicRow ?? {})).toBe(false);
  });

  it('rejects disallowed origins on CORS preflight and supports dual-key HMAC rotation', async () => {
    const evilPreflight = await call('/api/store/me', {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.attacker.test' },
    });
    expect(evilPreflight.headers.get('Access-Control-Allow-Origin')).toBeNull();

    const okPreflight = await call('/api/store/me', {
      method: 'OPTIONS',
      headers: { Origin: 'https://localhost' },
    });
    expect(okPreflight.status).toBe(204);
    expect(okPreflight.headers.get('Access-Control-Allow-Origin')).toBe('https://localhost');

    // Verify dual-key HMAC using Worker env secrets.
    const signedPrev = await signToken(
      { sub: 'q-invite-1', exp: Date.now() + 60_000 },
      env.HMAC_SECRET_PREV!,
    );
    const verifiedPrev = await verifyToken(signedPrev, {
      primary: env.HMAC_SECRET!,
      previous: env.HMAC_SECRET_PREV,
    });
    expect(verifiedPrev.ok).toBe(true);
    if (verifiedPrev.ok) expect(verifiedPrev.usedPreviousKey).toBe(true);

    const tampered = await verifyToken(`${signedPrev}x`, {
      primary: env.HMAC_SECRET!,
      previous: env.HMAC_SECRET_PREV,
    });
    expect(tampered.ok).toBe(false);
  });

  it('returns 401 (never 500) for forged JWTs with null or array JSON header/payload', async () => {
    const nullB64 = toBase64Url(encoder.encode('null'));
    const arrayB64 = toBase64Url(encoder.encode('[]'));
    const validHeaderB64 = toBase64Url(
      encoder.encode(JSON.stringify({ alg: 'RS256', kid: KID })),
    );
    const validPayloadB64 = toBase64Url(encoder.encode(JSON.stringify(validClaims())));
    const fakeSig = toBase64Url(new Uint8Array([1, 2, 3, 4]));

    const forgedTokens = [
      `${nullB64}.${validPayloadB64}.${fakeSig}`,
      `${validHeaderB64}.${nullB64}.${fakeSig}`,
      `${nullB64}.${nullB64}.${fakeSig}`,
      `${arrayB64}.${validPayloadB64}.${fakeSig}`,
      `${validHeaderB64}.${arrayB64}.${fakeSig}`,
    ];

    for (const token of forgedTokens) {
      const res = await call('/api/store/me', {
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(res.status).toBe(401);
    }
  });

  it('coalesces concurrent JWKS refreshes and enforces cooldown on repeated unknown kids', async () => {
    let nowMs = 1_766_000_000_000;
    let fetchCount = 0;
    let resolveFirstFetch: (() => void) | undefined;
    const firstFetchStarted = new Promise<void>((resolve) => {
      resolveFirstFetch = resolve;
    });
    let releaseFirstFetch: (() => void) | undefined;
    const firstFetchGate = new Promise<void>((resolve) => {
      releaseFirstFetch = resolve;
    });

    const rotatedKeyPair = await createRsaKeyMaterial();
    const rotatedKid = 'rotated-rsa-key-2';
    const rotatedJwks: JwksDocument = {
      keys: [
        ...rsaPrimary.jwks.keys,
        { ...rotatedKeyPair.jwks.keys[0]!, kid: rotatedKid },
      ],
    };

    const verifier = new FirebaseTokenVerifier(
      async () => {
        fetchCount += 1;
        if (fetchCount === 1) {
          resolveFirstFetch?.();
          await firstFetchGate;
          return { jwks: rsaPrimary.jwks, maxAgeSeconds: 300 };
        }
        return { jwks: rotatedJwks, maxAgeSeconds: 300 };
      },
      {
        refreshCooldownMs: 60_000,
        now: () => nowMs,
      },
    );

    const unknownToken1 = await signJwt(
      validClaims({ iat: Math.floor(nowMs / 1000) - 10, exp: Math.floor(nowMs / 1000) + 3600 }),
      rsaPrimary.privateKey,
      'unknown-kid-1',
    );
    const unknownToken2 = await signJwt(
      validClaims({ iat: Math.floor(nowMs / 1000) - 10, exp: Math.floor(nowMs / 1000) + 3600 }),
      rsaPrimary.privateKey,
      'unknown-kid-2',
    );
    const unknownToken3 = await signJwt(
      validClaims({ iat: Math.floor(nowMs / 1000) - 10, exp: Math.floor(nowMs / 1000) + 3600 }),
      rsaPrimary.privateKey,
      'unknown-kid-3',
    );

    // 3 concurrent requests coalesce onto a single JWKS fetch.
    const pending = [
      verifier.verifyIdToken(`Bearer ${unknownToken1}`, PROJECT_ID, nowMs),
      verifier.verifyIdToken(`Bearer ${unknownToken2}`, PROJECT_ID, nowMs),
      verifier.verifyIdToken(`Bearer ${unknownToken3}`, PROJECT_ID, nowMs),
    ];
    await firstFetchStarted;
    releaseFirstFetch?.();
    const results = await Promise.all(pending);
    for (const r of results) {
      expect(r.ok).toBe(false);
    }
    expect(fetchCount).toBe(1);

    // Repeated unknown kid requests inside 60s cooldown must NOT trigger extra fetches.
    nowMs += 15_000;
    const withinCooldown = await verifier.verifyIdToken(
      `Bearer ${unknownToken1}`,
      PROJECT_ID,
      nowMs,
    );
    expect(withinCooldown.ok).toBe(false);
    expect(fetchCount).toBe(1);

    // Once cooldown expires, a rotated kid triggers one refresh and succeeds.
    nowMs += 45_000;
    const rotatedToken = await signJwt(
      validClaims({ iat: Math.floor(nowMs / 1000) - 10, exp: Math.floor(nowMs / 1000) + 3600 }),
      rotatedKeyPair.privateKey,
      rotatedKid,
    );
    const rotatedResult = await verifier.verifyIdToken(
      `Bearer ${rotatedToken}`,
      PROJECT_ID,
      nowMs,
    );
    expect(rotatedResult.ok).toBe(true);
    expect(fetchCount).toBe(2);
  });

  it('rejects unauthenticated and non-DELETE requests to /api/account', async () => {
    const unauth = await call('/api/account', { method: 'DELETE' });
    expect(unauth.status).toBe(401);

    const token = await signJwt(validClaims(), rsaPrimary.privateKey);
    const wrongMethod = await call('/api/account', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(wrongMethod.status).toBe(405);
  });

  it('DELETE /api/account deletes all Operator A data atomically while leaving Operator B untouched', async () => {
    const now = Date.now();
    const tokenA = await signJwt(
      validClaims({
        sub: 'op-uid-a',
        email: 'op-a@example.test',
        email_verified: true,
        name: 'Store A',
      }),
      rsaPrimary.privateKey,
    );
    const tokenB = await signJwt(
      validClaims({
        sub: 'op-uid-b',
        email: 'op-b@example.test',
        email_verified: true,
        name: 'Store B',
      }),
      rsaPrimary.privateKey,
    );

    // Bootstrap stores via API so both operators have real store rows.
    const storeARes = await call('/api/store/me', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const storeBRes = await call('/api/store/me', {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(storeARes.status).toBe(200);
    expect(storeBRes.status).toBe(200);
    const storeA = (await storeARes.json()) as { id: string };
    const storeB = (await storeBRes.json()) as { id: string };

    const seedOperator = async (
      tag: 'a' | 'b',
      uid: string,
      storeId: string,
      email: string,
    ) => {
      await db.batch([
        db
          .prepare(
            `INSERT INTO operator_devices (id, store_id, operator_uid, caller_identity, fcm_token, platform, locale, created_at_ms, updated_at_ms)
             VALUES (?, ?, ?, ?, ?, 'android', 'en', ?, ?)`,
          )
          .bind(`dev-${tag}`, storeId, uid, `Desk ${tag}`, `fcm-${tag}`, now, now),
        db
          .prepare(
            `INSERT INTO queues (id, operator_id, name, code, invite_token, status, version, next_ticket_seq, now_serving_seq, created_at)
             VALUES (?, ?, ?, ?, ?, 'open', 1, 1, 0, ?)`,
          )
          .bind(`q-${tag}`, uid, `Queue ${tag}`, tag === 'a' ? 'AAAAAA' : 'BBBBBB', `invite-token-${tag}-0123456789`, now),
        db
          .prepare(
            `INSERT INTO sub_queues (id, queue_id, operator_id, name, code, availability, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, 'open', ?, ?)`,
          )
          .bind(`sq-${tag}`, `q-${tag}`, uid, `Sub ${tag}`, tag === 'a' ? 'SUBAAA' : 'SUBBBB', now, now),
        db
          .prepare(
            `INSERT INTO tickets (id, queue_id, sub_queue_id, ticket_seq, event_seq, code, status, guest_device_id, guest_name, locale, created_at, sort_order)
             VALUES (?, ?, ?, 1, 1, ?, 'waiting', ?, ?, 'en', ?, 1)`,
          )
          .bind(`t-${tag}`, `q-${tag}`, `sq-${tag}`, tag === 'a' ? 'A01' : 'B01', `guest-${tag}`, `Guest ${tag}`, now),
        db
          .prepare(
            `INSERT INTO queue_bans (queue_id, guest_device_id, reason, created_at)
             VALUES (?, ?, 'spam', ?)`,
          )
          .bind(`q-${tag}`, `banned-${tag}`, now),
        db
          .prepare(
            `INSERT INTO daily_queue_rollups (queue_id, operator_id, day_utc, served_count)
             VALUES (?, ?, '2026-12-29', 3)`,
          )
          .bind(`q-${tag}`, uid),
        db
          .prepare(
            `INSERT INTO burden_custom_categories (id, operator_id, name, created_at)
             VALUES (?, ?, ?, ?)`,
          )
          .bind(`bc-${tag}`, uid, `Custom ${tag}`, now),
        db
          .prepare(
            `INSERT INTO burdens (id, operator_id, kind, category_key, title, amount_minor, is_fixed_monthly, incurred_at, note, created_at)
             VALUES (?, ?, 'operational', 'rent', ?, 5000, 0, ?, '', ?)`,
          )
          .bind(`b-${tag}`, uid, `Rent ${tag}`, now, now),
        db
          .prepare(
            `INSERT INTO burden_presets (id, operator_id, kind, category_key, title, amount_minor, is_fixed_monthly, note, created_at, updated_at)
             VALUES (?, ?, 'operational', 'rent', ?, 5000, 1, '', ?, ?)`,
          )
          .bind(`bp-${tag}`, uid, `Preset ${tag}`, now, now),
        db
          .prepare(
            `INSERT INTO catalog_categories (id, operator_id, name, sort_order, created_at, updated_at)
             VALUES (?, ?, ?, 0, ?, ?)`,
          )
          .bind(`cat-${tag}`, uid, `Category ${tag}`, now, now),
        db
          .prepare(
            `INSERT INTO catalog_items (id, operator_id, category_id, name, price, image_path, sort_order, created_at, updated_at)
             VALUES (?, ?, ?, ?, 9.5, ?, 0, ?, ?)`,
          )
          .bind(`item-${tag}`, uid, `cat-${tag}`, `Item ${tag}`, `/v1/images/${uid}/pic-${tag}.webp`, now, now),
        db
          .prepare(
            `INSERT INTO catalog_price_history (id, operator_id, catalog_item_id, change_kind, price_minor, effective_at)
             VALUES (?, ?, ?, 'create', 950, ?)`,
          )
          .bind(`ph-${tag}`, uid, `item-${tag}`, now),
        db
          .prepare(
            `INSERT INTO teams (id, owner_uid, name, description, logo_key, created_at, updated_at)
             VALUES (?, ?, ?, '', 'users', ?, ?)`,
          )
          .bind(`team-${tag}`, uid, `Team ${tag}`, now, now),
        db
          .prepare(
            `INSERT INTO team_members (team_id, member_uid, email, display_name, caller_identity, role, joined_at)
             VALUES (?, ?, ?, ?, ?, 'owner', ?)`,
          )
          .bind(`team-${tag}`, uid, email, `User ${tag}`, `Desk ${tag}`, now),
        db
          .prepare(
            `INSERT INTO team_invitations (id, team_id, inviter_uid, invitee_email, role, status, created_at)
             VALUES (?, ?, ?, ?, 'member', 'pending', ?)`,
          )
          .bind(`inv-${tag}`, `team-${tag}`, uid, `friend-${tag}@example.test`, now),
      ]);
    };

    await seedOperator('a', 'op-uid-a', storeA.id, 'op-a@example.test');
    await seedOperator('b', 'op-uid-b', storeB.id, 'op-b@example.test');

    // Add Operator A as a member of Operator B's team and add a pending invitation addressed to Operator A.
    await db.batch([
      db
        .prepare(
          `INSERT INTO team_members (team_id, member_uid, email, display_name, caller_identity, role, joined_at)
           VALUES ('team-b', 'op-uid-a', 'op-a@example.test', 'User a', 'Guest a', 'member', ?)`,
        )
        .bind(now),
      db
        .prepare(
          `INSERT INTO team_invitations (id, team_id, inviter_uid, invitee_email, role, status, created_at)
           VALUES ('inv-b-to-a', 'team-b', 'op-uid-b', 'op-a@example.test', 'member', 'pending', ?)`,
        )
        .bind(now),
    ]);

    const deletedImages: string[] = [];
    const customWorker = createWorkerHandler({
      fetchJwks: async () => ({ jwks: rsaPrimary.jwks, maxAgeSeconds: 300 }),
      dispatcherOptions: {
        fetchImpl: async (input, init) => {
          if (String(input).endsWith('/internal/images/delete')) {
            const payload = JSON.parse(String(init?.body ?? '{}')) as { imagePath?: string };
            if (payload.imagePath) deletedImages.push(payload.imagePath);
          }
          return new Response('{}', { status: 200 });
        },
      },
    });

    const count = async (sql: string, ...binds: unknown[]) => {
      const row = await db.prepare(sql).bind(...binds).first<{ cnt: number }>();
      return Number(row?.cnt ?? -1);
    };

    // H1: DELETE /api/account without explicit confirmation returns 400 and leaves Operator A intact.
    const missingConfirmRes = await customWorker.fetch!(
      new Request(`${PUBLIC_BASE_URL}/api/account`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tokenA}` },
      }) as unknown as Request<unknown, IncomingRequestCfProperties>,
      env,
      {} as ExecutionContext,
    );
    expect(missingConfirmRes.status).toBe(400);
    expect(await missingConfirmRes.json()).toEqual({
      error: 'Missing account deletion confirmation.',
    });
    expect(await count('SELECT COUNT(*) AS cnt FROM stores WHERE owner_uid = ?', 'op-uid-a')).toBe(1);
    expect(await count('SELECT COUNT(*) AS cnt FROM queues WHERE operator_id = ?', 'op-uid-a')).toBe(1);
    expect(deletedImages).toEqual([]);

    const delRes = await customWorker.fetch!(
      new Request(`${PUBLIC_BASE_URL}/api/account`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${tokenA}`,
          'X-Qalart-Confirm': 'DELETE',
        },
      }) as unknown as Request<unknown, IncomingRequestCfProperties>,
      env,
      {} as ExecutionContext,
    );
    expect(delRes.status).toBe(200);
    expect(await delRes.json()).toEqual({ deleted: true });
    expect(deletedImages).toEqual(['/v1/images/op-uid-a/pic-a.webp']);

    // Operator A rows are completely gone.
    expect(await count('SELECT COUNT(*) AS cnt FROM stores WHERE owner_uid = ?', 'op-uid-a')).toBe(0);
    expect(await count('SELECT COUNT(*) AS cnt FROM operator_devices WHERE operator_uid = ?', 'op-uid-a')).toBe(0);
    expect(await count('SELECT COUNT(*) AS cnt FROM queues WHERE operator_id = ?', 'op-uid-a')).toBe(0);
    expect(await count('SELECT COUNT(*) AS cnt FROM sub_queues WHERE operator_id = ?', 'op-uid-a')).toBe(0);
    expect(await count('SELECT COUNT(*) AS cnt FROM tickets WHERE id = ?', 't-a')).toBe(0);
    expect(await count('SELECT COUNT(*) AS cnt FROM queue_bans WHERE queue_id = ?', 'q-a')).toBe(0);
    expect(await count('SELECT COUNT(*) AS cnt FROM daily_queue_rollups WHERE operator_id = ?', 'op-uid-a')).toBe(0);
    expect(await count('SELECT COUNT(*) AS cnt FROM burden_custom_categories WHERE operator_id = ?', 'op-uid-a')).toBe(0);
    expect(await count('SELECT COUNT(*) AS cnt FROM burdens WHERE operator_id = ?', 'op-uid-a')).toBe(0);
    expect(await count('SELECT COUNT(*) AS cnt FROM burden_presets WHERE operator_id = ?', 'op-uid-a')).toBe(0);
    expect(await count('SELECT COUNT(*) AS cnt FROM catalog_categories WHERE operator_id = ?', 'op-uid-a')).toBe(0);
    expect(await count('SELECT COUNT(*) AS cnt FROM catalog_items WHERE operator_id = ?', 'op-uid-a')).toBe(0);
    expect(await count('SELECT COUNT(*) AS cnt FROM catalog_price_history WHERE operator_id = ?', 'op-uid-a')).toBe(0);
    expect(await count('SELECT COUNT(*) AS cnt FROM teams WHERE owner_uid = ?', 'op-uid-a')).toBe(0);
    expect(await count('SELECT COUNT(*) AS cnt FROM team_members WHERE member_uid = ?', 'op-uid-a')).toBe(0);
    expect(await count('SELECT COUNT(*) AS cnt FROM team_invitations WHERE team_id = ?', 'team-a')).toBe(0);
    expect(await count('SELECT COUNT(*) AS cnt FROM team_invitations WHERE id = ?', 'inv-b-to-a')).toBe(0);

    // Operator B rows remain 100% untouched.
    expect(await count('SELECT COUNT(*) AS cnt FROM stores WHERE owner_uid = ?', 'op-uid-b')).toBe(1);
    expect(await count('SELECT COUNT(*) AS cnt FROM operator_devices WHERE operator_uid = ?', 'op-uid-b')).toBe(1);
    expect(await count('SELECT COUNT(*) AS cnt FROM queues WHERE operator_id = ?', 'op-uid-b')).toBe(1);
    expect(await count('SELECT COUNT(*) AS cnt FROM sub_queues WHERE operator_id = ?', 'op-uid-b')).toBe(1);
    expect(await count('SELECT COUNT(*) AS cnt FROM tickets WHERE id = ?', 't-b')).toBe(1);
    expect(await count('SELECT COUNT(*) AS cnt FROM queue_bans WHERE queue_id = ?', 'q-b')).toBe(1);
    expect(await count('SELECT COUNT(*) AS cnt FROM daily_queue_rollups WHERE operator_id = ?', 'op-uid-b')).toBe(1);
    expect(await count('SELECT COUNT(*) AS cnt FROM burden_custom_categories WHERE operator_id = ?', 'op-uid-b')).toBe(1);
    expect(await count('SELECT COUNT(*) AS cnt FROM burdens WHERE operator_id = ?', 'op-uid-b')).toBe(1);
    expect(await count('SELECT COUNT(*) AS cnt FROM burden_presets WHERE operator_id = ?', 'op-uid-b')).toBe(1);
    expect(await count('SELECT COUNT(*) AS cnt FROM catalog_categories WHERE operator_id = ?', 'op-uid-b')).toBe(1);
    expect(await count('SELECT COUNT(*) AS cnt FROM catalog_items WHERE operator_id = ?', 'op-uid-b')).toBe(1);
    expect(await count('SELECT COUNT(*) AS cnt FROM catalog_price_history WHERE operator_id = ?', 'op-uid-b')).toBe(1);
    expect(await count('SELECT COUNT(*) AS cnt FROM teams WHERE owner_uid = ?', 'op-uid-b')).toBe(1);
    expect(await count('SELECT COUNT(*) AS cnt FROM team_members WHERE team_id = ? AND member_uid = ?', 'team-b', 'op-uid-b')).toBe(1);
    expect(await count('SELECT COUNT(*) AS cnt FROM team_invitations WHERE id = ?', 'inv-b')).toBe(1);
  });
});
