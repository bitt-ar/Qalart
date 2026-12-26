import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  TICKET_TOKEN_TTL_MS,
  signToken,
  verifyToken,
  type GuestTicketStateResponse,
  type MainQueue,
  type PublicQueue,
  type QueueStateResponse,
  type TicketMutationResponse,
  type TicketTokenPayload,
} from '@qalart/shared';
import { createWorkerHandler, type JwksDocument } from '../src/index.js';
import type { WorkerEnv } from '../src/types.js';

const PROJECT_ID = 'queue-alert-flutter-test';
const PUBLIC_BASE_URL = 'https://api.example.test';
const HMAC_PRIMARY = 'worker-hmac-primary-secret-key-32-chars';
const HMAC_PREV = 'worker-hmac-previous-secret-key-32-chars';
const KID = 'test-rsa-key-queues-1';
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

describe('Standard Queue Mode Worker HTTP + D1 seam (Ticket #17)', () => {
  let mf: Miniflare;
  let db: D1Database;
  let env: WorkerEnv;
  let rsa: Awaited<ReturnType<typeof createRsaKeyMaterial>>;
  let worker: ExportedHandler<WorkerEnv>;
  let opToken: string;
  let otherOpToken: string;

  const migration0001 = readFileSync(
    resolve(import.meta.dirname, '../migrations/0001_initial_stores.sql'),
    'utf8',
  );
  const migration0002 = readFileSync(
    resolve(import.meta.dirname, '../migrations/0002_standard_queues_and_tickets.sql'),
    'utf8',
  );

  beforeAll(async () => {
    rsa = await createRsaKeyMaterial();
    opToken = await signJwt(opClaims('op-owner-1'), rsa.privateKey);
    otherOpToken = await signJwt(opClaims('op-other-2'), rsa.privateKey);
    mf = new Miniflare({
      modules: true,
      script: 'export default { fetch() { return new Response("ok"); } }',
      d1Databases: { DB: 'test-qalart-v2-queues-db' },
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
      fetchJwks: async () => ({ jwks: rsa.jwks, maxAgeSeconds: 300 }),
    });
  });

  beforeEach(async () => {
    await db.exec('PRAGMA foreign_keys = OFF;');
    await db.exec('DROP VIEW IF EXISTS v_public_queues;');
    await db.exec('DROP TABLE IF EXISTS queue_bans;');
    await db.exec('DROP TABLE IF EXISTS tickets;');
    await db.exec('DROP TABLE IF EXISTS queues;');
    await db.exec('DROP VIEW IF EXISTS v_public_stores;');
    await db.exec('DROP TABLE IF EXISTS operator_devices;');
    await db.exec('DROP TABLE IF EXISTS stores;');
    await db.exec('PRAGMA foreign_keys = ON;');

    for (const stmt of [...runMigrationSql(migration0001), ...runMigrationSql(migration0002)]) {
      await db.prepare(stmt).run();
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

  const authJson = (token: string, body?: unknown) => ({
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  const jsonBody = (body: unknown) => ({
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  async function createQueue(name = 'Main Counter', capacity: number | null = null) {
    const res = await call('/api/queues', {
      method: 'POST',
      ...authJson(opToken, { name, capacity }),
    });
    expect(res.status).toBe(201);
    return (await res.json()) as MainQueue;
  }

  async function joinGuest(code: string, guestDeviceId: string, guestName?: string, inviteToken?: string) {
    return call('/api/public/queues/join', {
      method: 'POST',
      ...jsonBody({
        code,
        guestDeviceId,
        ...(guestName ? { guestName } : {}),
        ...(inviteToken ? { inviteToken } : {}),
      }),
    });
  }

  it('supports Main Queue CRUD, pause/resume, invite rotation, close/archive, and operator isolation', async () => {
    // Unauthenticated rejected
    expect((await call('/api/queues')).status).toBe(401);

    const created = await createQueue('Morning Express', 10);
    expect(created.name).toBe('Morning Express');
    expect(created.code).toMatch(/^[A-Z0-9]{6}$/);
    expect(created.status).toBe('open');
    expect(created.capacity).toBe(10);
    expect(created.version).toBe(1);
    expect(created.inviteToken.length).toBeGreaterThanOrEqual(16);

    // Other operator cannot view or mutate
    expect((await call(`/api/queues/${created.id}/state`, authJson(otherOpToken))).status).toBe(404);
    expect(
      (
        await call(`/api/queues/${created.id}`, {
          method: 'PATCH',
          ...authJson(otherOpToken, { status: 'paused' }),
        })
      ).status,
    ).toBe(404);

    // Pause queue -> version bumps to 2
    const pausedRes = await call(`/api/queues/${created.id}`, {
      method: 'PATCH',
      ...authJson(opToken, { name: 'Main Express', status: 'paused', capacity: 20 }),
    });
    expect(pausedRes.status).toBe(200);
    const paused = (await pausedRes.json()) as MainQueue;
    expect(paused.status).toBe('paused');
    expect(paused.name).toBe('Main Express');
    expect(paused.capacity).toBe(20);
    expect(paused.version).toBe(2);

    // Joining while paused fails with 409
    expect((await joinGuest(created.code, 'dev_guest_paused')).status).toBe(409);

    // Rotate invite token -> version bumps to 3, token changes
    const rotateRes = await call(`/api/queues/${created.id}/rotate-invite`, {
      method: 'POST',
      ...authJson(opToken),
    });
    expect(rotateRes.status).toBe(200);
    const rotated = (await rotateRes.json()) as MainQueue;
    expect(rotated.inviteToken).not.toBe(created.inviteToken);
    expect(rotated.version).toBe(3);

    // Resume -> version bumps to 4
    const resumedRes = await call(`/api/queues/${created.id}`, {
      method: 'PATCH',
      ...authJson(opToken, { status: 'open' }),
    });
    const resumed = (await resumedRes.json()) as MainQueue;
    expect(resumed.status).toBe('open');
    expect(resumed.version).toBe(4);

    // Old invite token rejected on join; new invite token accepted
    expect((await joinGuest(created.code, 'dev_guest_old_inv', 'Ali', created.inviteToken)).status).toBe(403);
    const joinedOk = await joinGuest(created.code, 'dev_guest_new_inv', 'Ali', rotated.inviteToken);
    expect(joinedOk.status).toBe(201);

    // Listed in active queues with waitingCount = 1
    const listRes = await call('/api/queues', authJson(opToken));
    const listed = (await listRes.json()) as { queues: MainQueue[] };
    expect(listed.queues).toHaveLength(1);
    expect(listed.queues[0]?.waitingCount).toBe(1);

    // Close queue -> moves to Archive, cancels active tickets, bumps version
    const closeRes = await call(`/api/queues/${created.id}`, {
      method: 'PATCH',
      ...authJson(opToken, { status: 'closed' }),
    });
    expect(closeRes.status).toBe(200);
    const closed = (await closeRes.json()) as MainQueue;
    expect(closed.status).toBe('closed');
    expect(closed.closedAtMs).toBeTruthy();
    expect(closed.version).toBeGreaterThan(resumed.version);

    const listAfterClose = (await (await call('/api/queues', authJson(opToken))).json()) as {
      queues: MainQueue[];
    };
    expect(listAfterClose.queues).toHaveLength(0);
    expect((await joinGuest(created.code, 'dev_guest_closed')).status).toBe(409);

    const stateAfterClose = (await (
      await call(`/api/queues/${created.id}/state`, authJson(opToken))
    ).json()) as QueueStateResponse;
    expect(stateAfterClose.waitingCount).toBe(0);
    expect(stateAfterClose.tickets[0]?.status).toBe('cancelled');
  });

  it('exposes ONLY public fields via v_public_queues and /api/public/queues/lookup', async () => {
    const created = await createQueue('Clinic Desk', 15);

    // Direct DB view inspection
    const row = await db
      .prepare('SELECT * FROM v_public_queues WHERE id = ?')
      .bind(created.id)
      .first<Record<string, unknown>>();
    expect(row).toBeTruthy();
    expect(Object.keys(row!).sort()).toEqual([
      'capacity',
      'code',
      'created_at',
      'id',
      'name',
      'now_serving_seq',
      'status',
      'version',
    ]);
    expect('operator_id' in row!).toBe(false);
    expect('invite_token' in row!).toBe(false);
    expect('team_id' in row!).toBe(false);
    expect('next_ticket_seq' in row!).toBe(false);

    // Public HTTP lookup (case-insensitive)
    const res = await call(`/api/public/queues/lookup?code=${created.code.toLowerCase()}`);
    expect(res.status).toBe(200);
    const pub = (await res.json()) as { queue: PublicQueue };
    expect(Object.keys(pub.queue).sort()).toEqual([
      'capacity',
      'code',
      'createdAtMs',
      'id',
      'name',
      'nowServingSeq',
      'status',
      'version',
    ]);
    expect(pub.queue.code).toBe(created.code);
    expect(pub.queue.name).toBe('Clinic Desk');

    expect((await call('/api/public/queues/lookup?code=ZZZZZZ')).status).toBe(404);
    expect((await call('/api/public/queues/lookup?code=BAD')).status).toBe(400);
  });

  it('enforces D1 partial unique active-ticket constraint, idempotently reopens, and checks capacity', async () => {
    const created = await createQueue('Bakery Line', 2);

    const g1 = await joinGuest(created.code, 'dev_guest_0001', 'Sara');
    expect(g1.status).toBe(201);
    const j1 = (await g1.json()) as GuestTicketStateResponse;
    expect(j1.ticket.code).toBe('#001');
    expect(j1.aheadCount).toBe(0);
    expect(j1.reopened).toBe(false);

    // Direct D1 insert with same (queue_id, guest_device_id) while active MUST fail via partial UNIQUE index
    await expect(
      db
        .prepare(
          `INSERT INTO tickets (
            id, queue_id, sub_queue_id, ticket_seq, event_seq, code, status,
            guest_device_id, guest_name, locale, alarm_mode, order_total, created_at, sort_order
          ) VALUES (?, ?, NULL, 99, 1, '#099', 'waiting', ?, 'Dup', 'en', 0, 0, ?, 99)`,
        )
        .bind('tk_dup_test', created.id, 'dev_guest_0001', Date.now())
        .run(),
    ).rejects.toThrow();

    // Re-joining via API reopens the existing active Ticket with NO duplicate and a fresh token
    const reopenRes = await joinGuest(created.code, 'dev_guest_0001', 'Sara');
    expect(reopenRes.status).toBe(200);
    const reopened = (await reopenRes.json()) as GuestTicketStateResponse;
    expect(reopened.ticket.id).toBe(j1.ticket.id);
    expect(reopened.ticket.code).toBe('#001');
    expect(reopened.reopened).toBe(true);
    expect(reopened.ticketToken).toBeTruthy();

    // Second guest fills capacity (2/2)
    const g2 = await joinGuest(created.code, 'dev_guest_0002', 'Omar');
    expect(g2.status).toBe(201);
    const j2 = (await g2.json()) as GuestTicketStateResponse;
    expect(j2.ticket.code).toBe('#002');
    expect(j2.aheadCount).toBe(1);

    // Third guest rejected at capacity (409)
    expect((await joinGuest(created.code, 'dev_guest_0003', 'Nora')).status).toBe(409);

    // Guest 1 cancels -> frees capacity slot & allows Guest 1 to join again later
    const cancelRes = await call(`/api/tickets/${j1.ticket.id}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${reopened.ticketToken}` },
    });
    expect(cancelRes.status).toBe(200);
    const cancelled = (await cancelRes.json()) as GuestTicketStateResponse;
    expect(cancelled.ticket.status).toBe('cancelled');
    expect(cancelled.ticketToken).toBeTruthy();

    const g3 = await joinGuest(created.code, 'dev_guest_0003', 'Nora');
    expect(g3.status).toBe(201);
  });

  it('refreshes sliding 24h ticketToken on every Guest response and accepts HMAC_SECRET_PREV rotation', async () => {
    const created = await createQueue('Tea Bar');
    const j1 = (await (await joinGuest(created.code, 'dev_sliding_1', 'Lina')).json()) as GuestTicketStateResponse;

    const beforeMs = Date.now();
    const verified1 = await verifyToken<TicketTokenPayload>(j1.ticketToken, {
      primary: env.HMAC_SECRET!,
      previous: env.HMAC_SECRET_PREV,
    });
    expect(verified1.ok).toBe(true);
    if (verified1.ok) {
      expect(verified1.payload.ticketId).toBe(j1.ticket.id);
      expect(verified1.payload.exp - beforeMs).toBeGreaterThan(TICKET_TOKEN_TTL_MS - 10_000);
    }

    // Token signed with previous secret is accepted & upgraded to a fresh primary-signed token
    const prevToken = await signToken<TicketTokenPayload>(
      {
        typ: 'ticket',
        ticketId: j1.ticket.id,
        queueId: created.id,
        guestDeviceId: 'dev_sliding_1',
        iat: Date.now() - 3600_000,
        exp: Date.now() + 3600_000,
      },
      env.HMAC_SECRET_PREV!,
    );

    const stateRes = await call(`/api/tickets/${j1.ticket.id}/state`, {
      headers: { Authorization: `Bearer ${prevToken}` },
    });
    expect(stateRes.status).toBe(200);
    const state = (await stateRes.json()) as GuestTicketStateResponse;
    expect(state.ticket.id).toBe(j1.ticket.id);
    const verifiedRefreshed = await verifyToken<TicketTokenPayload>(state.ticketToken, {
      primary: env.HMAC_SECRET!,
    });
    expect(verifiedRefreshed.ok).toBe(true);
    if (verifiedRefreshed.ok) {
      expect(verifiedRefreshed.usedPreviousKey).toBe(false);
    }

    // Wrong ticketId or missing/invalid token rejected with 401/403
    expect(
      (
        await call('/api/tickets/tk_other_id/state', {
          headers: { Authorization: `Bearer ${state.ticketToken}` },
        })
      ).status,
    ).toBe(403);
    expect((await call(`/api/tickets/${j1.ticket.id}/state`)).status).toBe(401);
  });

  it('supports out-of-order call & direct completion, no-show move-to-back preserving ticketToken, and device ban', async () => {
    const created = await createQueue('Pharmacy');
    const guests: GuestTicketStateResponse[] = [];
    for (let i = 1; i <= 5; i += 1) {
      const res = await joinGuest(created.code, `dev_pharm_${i}`, `Guest ${i}`);
      guests.push((await res.json()) as GuestTicketStateResponse);
    }
    const [g1, g2, g3, g4, g5] = guests as [
      GuestTicketStateResponse,
      GuestTicketStateResponse,
      GuestTicketStateResponse,
      GuestTicketStateResponse,
      GuestTicketStateResponse,
    ];
    let lastVersion = g5.queue.version;
    expect(lastVersion).toBe(6); // create(1) + 5 joins

    // Call #005 OUT OF ORDER while #001-#004 stay ordered
    const call5Res = await call(`/api/queues/${created.id}/tickets/${g5.ticket.id}/call`, {
      method: 'POST',
      ...authJson(opToken, { callerIdentity: 'Window 2' }),
    });
    expect(call5Res.status).toBe(200);
    const call5 = (await call5Res.json()) as TicketMutationResponse;
    expect(call5.ticket.status).toBe('called');
    expect(call5.ticket.calledByIdentity).toBe('Window 2');
    expect(call5.ticket.eventSeq).toBe(2);
    expect(call5.queue.nowServingSeq).toBe(5);
    expect(call5.queue.version).toBe(lastVersion + 1);
    lastVersion = call5.queue.version;

    // Complete #005 directly
    const comp5Res = await call(`/api/queues/${created.id}/tickets/${g5.ticket.id}/complete`, {
      method: 'POST',
      ...authJson(opToken),
    });
    expect(comp5Res.status).toBe(200);
    const comp5 = (await comp5Res.json()) as TicketMutationResponse;
    expect(comp5.ticket.status).toBe('completed');
    expect(comp5.queue.version).toBe(lastVersion + 1);
    lastVersion = comp5.queue.version;

    // Verify #001, #002, #003, #004 remain strictly ordered waiting
    const midState = (await (
      await call(`/api/queues/${created.id}/state`, authJson(opToken))
    ).json()) as QueueStateResponse;
    const activeOrder = midState.tickets
      .filter((t) => t.status === 'waiting')
      .map((t) => t.code);
    expect(activeOrder).toEqual(['#001', '#002', '#003', '#004']);

    // Call #001, then mark no-show -> move-to-back while preserving Guest 1's sliding ticketToken
    await call(`/api/queues/${created.id}/tickets/${g1.ticket.id}/call`, {
      method: 'POST',
      ...authJson(opToken),
    });
    const moveRes = await call(`/api/queues/${created.id}/tickets/${g1.ticket.id}/move-to-back`, {
      method: 'POST',
      ...authJson(opToken),
    });
    expect(moveRes.status).toBe(200);
    const moved = (await moveRes.json()) as TicketMutationResponse;
    expect(moved.ticket.status).toBe('waiting');
    expect(moved.ticket.calledAtMs).toBeNull();
    expect(moved.ticket.eventSeq).toBe(3);
    expect(moved.queue.version).toBeGreaterThan(lastVersion);

    // Guest 1's original sliding ticketToken is STILL valid & aheadCount is now 3 (#002, #003, #004)
    const g1StateRes = await call(`/api/tickets/${g1.ticket.id}/state`, {
      headers: { Authorization: `Bearer ${g1.ticketToken}` },
    });
    expect(g1StateRes.status).toBe(200);
    const g1State = (await g1StateRes.json()) as GuestTicketStateResponse;
    expect(g1State.ticket.status).toBe('waiting');
    expect(g1State.aheadCount).toBe(3);

    // Order is now #002, #003, #004, #001
    const afterMoveState = (await (
      await call(`/api/queues/${created.id}/state`, authJson(opToken))
    ).json()) as QueueStateResponse;
    expect(afterMoveState.tickets.filter((t) => t.status === 'waiting').map((t) => t.code)).toEqual([
      '#002',
      '#003',
      '#004',
      '#001',
    ]);

    // Ban Guest 2's device -> ticket cancelled, future joins blocked with 403
    const banRes = await call(`/api/queues/${created.id}/tickets/${g2.ticket.id}/ban`, {
      method: 'POST',
      ...authJson(opToken, { reason: 'Spam joins' }),
    });
    expect(banRes.status).toBe(200);
    const banned = (await banRes.json()) as TicketMutationResponse;
    expect(banned.ticket.status).toBe('cancelled');
    expect(banned.queue.version).toBeGreaterThan(afterMoveState.queue.version);

    const rejoinBanned = await joinGuest(created.code, 'dev_pharm_2', 'Guest 2');
    expect(rejoinBanned.status).toBe(403);

    // Guest 3 and 4 remain ahead of Guest 1 (aheadCount = 2)
    const g1AfterBan = (await (
      await call(`/api/tickets/${g1.ticket.id}/state`, {
        headers: { Authorization: `Bearer ${g1State.ticketToken}` },
      })
    ).json()) as GuestTicketStateResponse;
    expect(g1AfterBan.aheadCount).toBe(2);
    expect(g3.ticket.code).toBe('#003');
    expect(g4.ticket.code).toBe('#004');
  });
});
