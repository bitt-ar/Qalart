import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  STREAM_TOKEN_TTL_MS,
  verifyDispatchSignature,
  verifyToken,
  type GuestTicketStateResponse,
  type MainQueue,
  type QueueDeltaEvent,
  type StreamTokenPayload,
  type StreamTokenResponse,
} from '@qalart/shared';
import { createOracleDispatcher } from '../src/dispatch.js';
import { createWorkerHandler, type JwksDocument } from '../src/index.js';
import type { WorkerEnv } from '../src/types.js';

const PROJECT_ID = 'queue-alert-flutter-test';
const PUBLIC_BASE_URL = 'https://api.example.test';
const HMAC_PRIMARY = 'worker-hmac-primary-secret-key-32-chars';
const KID = 'test-rsa-key-sse-1';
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
    keys: [{ ...publicJwk, kid: KID, alg: 'RS256', use: 'sig' }],
  };
  return { privateKey: pair.privateKey, jwks };
}

async function signJwt(payload: Record<string, unknown>, privateKey: CryptoKey): Promise<string> {
  const header = toBase64Url(encoder.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: KID })));
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const input = `${header}.${body}`;
  const sig = new Uint8Array(
    await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, encoder.encode(input)),
  );
  return `${input}.${toBase64Url(sig)}`;
}

function opClaims(sub = 'op-owner-1') {
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    iss: `https://securetoken.google.com/${PROJECT_ID}`,
    aud: PROJECT_ID,
    sub,
    name: 'Garden Counter',
    email: `${sub}@example.test`,
    iat: nowSec - 10,
    exp: nowSec + 3600,
  };
}

function runMigrationSql(sql: string): string[] {
  return sql
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

describe('Worker stream-token & Oracle dispatch seam (Ticket #18)', () => {
  let mf: Miniflare;
  let db: D1Database;
  let env: WorkerEnv;
  let rsa: Awaited<ReturnType<typeof createRsaKeyMaterial>>;
  let opToken: string;
  let otherOpToken: string;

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
    rsa = await createRsaKeyMaterial();
    opToken = await signJwt(opClaims('op-owner-1'), rsa.privateKey);
    otherOpToken = await signJwt(opClaims('op-other-2'), rsa.privateKey);
    mf = new Miniflare({
      modules: true,
      script: 'export default { fetch() { return new Response("ok"); } }',
      d1Databases: { DB: 'test-qalart-v2-sse-dispatch-db' },
    });
    db = (await mf.getD1Database('DB')) as unknown as D1Database;
    env = {
      DB: db,
      PUBLIC_BASE_URL,
      ORACLE_DISPATCH_URL: 'https://oracle.example.test',
      FIREBASE_PROJECT_ID: PROJECT_ID,
      HMAC_SECRET: HMAC_PRIMARY,
    };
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

    for (const sql of migrations) {
      for (const stmt of runMigrationSql(sql)) {
        await db.prepare(stmt).run();
      }
    }
  });

  afterAll(async () => {
    await mf.dispose();
  });

  const makeCtx = () => {
    const pending: Promise<unknown>[] = [];
    const ctx = {
      waitUntil(promise: Promise<unknown>) {
        pending.push(promise);
      },
      passThroughOnException() {},
    } as unknown as ExecutionContext;
    return { ctx, flush: () => Promise.all(pending) };
  };

  it('mints 15-minute streamToken scoped to the queue and rejects unauthorized operators', async () => {
    const worker = createWorkerHandler({
      fetchJwks: async () => ({ jwks: rsa.jwks, maxAgeSeconds: 300 }),
      dispatchEvent: async () => {},
    });

    const createRes = await worker.fetch!(
      new Request(`${PUBLIC_BASE_URL}/api/queues`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${opToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: 'Stream Desk' }),
      }) as unknown as Request<unknown, IncomingRequestCfProperties>,
      env,
      makeCtx().ctx,
    );
    const queue = (await createRes.json()) as MainQueue;

    // Missing auth -> 401
    const unauth = await worker.fetch!(
      new Request(`${PUBLIC_BASE_URL}/api/queues/${queue.id}/stream-token`, {
        method: 'POST',
      }) as unknown as Request<unknown, IncomingRequestCfProperties>,
      env,
      makeCtx().ctx,
    );
    expect(unauth.status).toBe(401);

    // Other operator -> 404
    const forbidden = await worker.fetch!(
      new Request(`${PUBLIC_BASE_URL}/api/queues/${queue.id}/stream-token`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${otherOpToken}` },
      }) as unknown as Request<unknown, IncomingRequestCfProperties>,
      env,
      makeCtx().ctx,
    );
    expect(forbidden.status).toBe(404);

    // Owner -> 200 with 15-minute HMAC-signed streamToken
    const beforeMs = Date.now();
    const okRes = await worker.fetch!(
      new Request(`${PUBLIC_BASE_URL}/api/queues/${queue.id}/stream-token`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${opToken}` },
      }) as unknown as Request<unknown, IncomingRequestCfProperties>,
      env,
      makeCtx().ctx,
    );
    expect(okRes.status).toBe(200);
    const body = (await okRes.json()) as StreamTokenResponse;
    expect(body.queueId).toBe(queue.id);
    expect(body.expiresAtMs - beforeMs).toBeGreaterThanOrEqual(STREAM_TOKEN_TTL_MS - 5000);
    expect(body.expiresAtMs - beforeMs).toBeLessThanOrEqual(STREAM_TOKEN_TTL_MS + 5000);

    const verified = await verifyToken<StreamTokenPayload>(body.streamToken, {
      primary: HMAC_PRIMARY,
    });
    expect(verified.ok).toBe(true);
    if (verified.ok) {
      expect(verified.payload.typ).toBe('stream');
      expect(verified.payload.scope).toBe('stream');
      expect(verified.payload.queueId).toBe(queue.id);
      expect(verified.payload.operatorId).toBe('op-owner-1');
    }
  });

  it('emits delta events via waitUntil on every queue and ticket mutation', async () => {
    const dispatched: QueueDeltaEvent[] = [];
    const worker = createWorkerHandler({
      fetchJwks: async () => ({ jwks: rsa.jwks, maxAgeSeconds: 300 }),
      dispatchEvent: async (ev) => {
        dispatched.push(ev);
      },
    });
    const { ctx, flush } = makeCtx();

    const req = (path: string, init?: RequestInit) =>
      worker.fetch!(
        new Request(`${PUBLIC_BASE_URL}${path}`, init) as unknown as Request<
          unknown,
          IncomingRequestCfProperties
        >,
        env,
        ctx,
      );

    const created = (await (
      await req('/api/queues', {
        method: 'POST',
        headers: { Authorization: `Bearer ${opToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Live Line' }),
      })
    ).json()) as MainQueue;

    // Guest joins (ticket_joined)
    const g1 = (await (
      await req('/api/public/queues/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: created.code, guestDeviceId: 'dev_sse_1', guestName: 'A' }),
      })
    ).json()) as GuestTicketStateResponse;

    // Reopen existing ticket MUST NOT emit duplicate dispatch event
    await req('/api/public/queues/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: created.code, guestDeviceId: 'dev_sse_1', guestName: 'A' }),
    });

    // Call -> Move to back -> Complete
    await req(`/api/queues/${created.id}/tickets/${g1.ticket.id}/call`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${opToken}` },
    });
    await req(`/api/queues/${created.id}/tickets/${g1.ticket.id}/move-to-back`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${opToken}` },
    });
    await req(`/api/queues/${created.id}/tickets/${g1.ticket.id}/complete`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${opToken}` },
    });

    // Guest 2 joins & cancels, Guest 3 joins & gets banned
    const g2 = (await (
      await req('/api/public/queues/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: created.code, guestDeviceId: 'dev_sse_2' }),
      })
    ).json()) as GuestTicketStateResponse;
    await req(`/api/tickets/${g2.ticket.id}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${g2.ticketToken}` },
    });

    const g3 = (await (
      await req('/api/public/queues/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: created.code, guestDeviceId: 'dev_sse_3' }),
      })
    ).json()) as GuestTicketStateResponse;
    await req(`/api/queues/${created.id}/tickets/${g3.ticket.id}/ban`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${opToken}` },
    });

    // Update queue (pause) & close queue
    await req(`/api/queues/${created.id}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${opToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'paused' }),
    });
    await req(`/api/queues/${created.id}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${opToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'closed' }),
    });

    await flush();

    expect(dispatched.map((e) => e.type)).toEqual([
      'ticket_joined',
      'ticket_called',
      'ticket_moved_to_back',
      'ticket_completed',
      'ticket_joined',
      'ticket_cancelled',
      'ticket_joined',
      'ticket_banned',
      'queue_updated',
      'queue_closed',
    ]);
    // Versions must be strictly increasing across all mutations.
    for (let i = 1; i < dispatched.length; i += 1) {
      expect(dispatched[i]!.version).toBeGreaterThan(dispatched[i - 1]!.version);
    }
  });

  it('signs dispatch payloads, retries once on failure, and never throws if Oracle is unreachable', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(new Response(JSON.stringify({ delivered: 2 }), { status: 200 }));

    const dispatch = createOracleDispatcher(env, {
      fetchImpl: fetchMock,
      maxAttempts: 2,
      nowMs: () => 1_766_000_000_000,
    });

    const event: QueueDeltaEvent = {
      type: 'ticket_called',
      queueId: 'q_1',
      ticketId: 'tk_1',
      version: 5,
      eventSeq: 2,
    };

    await dispatch(event);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const [url, init] = fetchMock.mock.calls[1]!;
    expect(url).toBe('https://oracle.example.test/internal/dispatch');
    const headers = new Headers(init?.headers);
    const body = String(init?.body ?? '');
    const verified = await verifyDispatchSignature(
      body,
      {
        timestamp: headers.get('X-Qalart-Timestamp'),
        nonce: headers.get('X-Qalart-Nonce'),
        signature: headers.get('X-Qalart-Signature'),
      },
      { primary: HMAC_PRIMARY },
      { nowMs: 1_766_000_000_000, maxSkewMs: 60_000 },
    );
    expect(verified).toEqual({ ok: true, usedPreviousKey: false, timestampMs: 1_766_000_000_000 });

    // Even if both attempts fail, dispatcher swallows error cleanly.
    const failingFetch = vi.fn().mockRejectedValue(new Error('still down'));
    const failingDispatch = createOracleDispatcher(env, {
      fetchImpl: failingFetch,
      maxAttempts: 2,
    });
    await expect(failingDispatch(event)).resolves.toBeUndefined();
    expect(failingFetch).toHaveBeenCalledTimes(2);
  });

  it('emits delta events via waitUntil on sub-queue create, update, delete, restore, and switch-sub-queue', async () => {
    const dispatched: QueueDeltaEvent[] = [];
    const worker = createWorkerHandler({
      fetchJwks: async () => ({ jwks: rsa.jwks, maxAgeSeconds: 300 }),
      dispatchEvent: async (ev) => {
        dispatched.push(ev);
      },
    });
    const { ctx, flush } = makeCtx();

    const req = (path: string, init?: RequestInit) =>
      worker.fetch!(
        new Request(`${PUBLIC_BASE_URL}${path}`, init) as unknown as Request<
          unknown,
          IncomingRequestCfProperties
        >,
        env,
        ctx,
      );

    const created = (await (
      await req('/api/queues', {
        method: 'POST',
        headers: { Authorization: `Bearer ${opToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'SubQ SSE Line' }),
      })
    ).json()) as MainQueue;

    // 1. Create two sub-queues (2x queue_updated)
    const sq1 = (await (
      await req(`/api/queues/${created.id}/sub-queues`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${opToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Table 1' }),
      })
    ).json()) as { id: string; code: string };
    const sq2 = (await (
      await req(`/api/queues/${created.id}/sub-queues`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${opToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Table 2' }),
      })
    ).json()) as { id: string; code: string };

    // 2. Update sub-queue (queue_updated)
    await req(`/api/queues/${created.id}/sub-queues/${sq1.id}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${opToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Table 1 VIP' }),
    });

    // 3. Delete sub-queue (queue_updated)
    const delRes = (await (
      await req(`/api/queues/${created.id}/sub-queues/${sq2.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${opToken}` },
      })
    ).json()) as { undoToken: string };

    // 4. Restore sub-queue (queue_updated)
    await req(`/api/queues/${created.id}/sub-queues/${sq2.id}/restore`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${opToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ undoToken: delRes.undoToken }),
    });

    // 5. Guest joins sq1 and switches to sq2 (ticket_joined + ticket_moved_to_back)
    const g = (await (
      await req('/api/public/queues/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: sq1.code, guestDeviceId: 'dev_sq_sse_1' }),
      })
    ).json()) as GuestTicketStateResponse;
    await req(`/api/tickets/${g.ticket.id}/switch-sub-queue`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${g.ticketToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ targetSubQueueId: sq2.id }),
    });

    await flush();

    expect(dispatched.map((e) => e.type)).toEqual([
      'queue_updated',
      'queue_updated',
      'queue_updated',
      'queue_updated',
      'queue_updated',
      'ticket_joined',
      'ticket_moved_to_back',
    ]);
    expect(dispatched[6]!.ticketId).toBe(g.ticket.id);
    for (let i = 1; i < dispatched.length; i += 1) {
      expect(dispatched[i]!.version).toBeGreaterThan(dispatched[i - 1]!.version);
    }
  });
});
