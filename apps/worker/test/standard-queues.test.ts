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
  type QueueBansResponse,
  type QueueStateResponse,
  type SubQueue,
  type TicketMutationResponse,
  type TicketTokenPayload,
  type UnbanDeviceResponse,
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

async function expectedMaskedGuestDeviceId(queueId: string, rawId: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(HMAC_PRIMARY),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(`guest-device:${queueId}:${rawId}`),
  );
  const hex = Array.from(new Uint8Array(signature), (b) => b.toString(16).padStart(2, '0')).join('');
  return `gd_${hex.slice(0, 32)}`;
}

function expectedDeviceTag(maskedId: string): string {
  const alnum = maskedId.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return `••••${alnum.slice(-4)}`;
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
  });

  beforeEach(async () => {
    worker = createWorkerHandler({
      fetchJwks: async () => ({ jwks: rsa.jwks, maxAgeSeconds: 300 }),
    });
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

    // Rotate invite token -> version bumps to 3, BOTH code and token change
    const rotateRes = await call(`/api/queues/${created.id}/rotate-invite`, {
      method: 'POST',
      ...authJson(opToken),
    });
    expect(rotateRes.status).toBe(200);
    const rotated = (await rotateRes.json()) as MainQueue;
    expect(rotated.code).toMatch(/^[A-Z0-9]{6}$/);
    expect(rotated.code).not.toBe(created.code);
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

    // Old code and old invite token rejected on join; new code + new invite token accepted
    expect((await joinGuest(created.code, 'dev_guest_old_code', 'Ali')).status).toBe(404);
    expect((await joinGuest(created.code, 'dev_guest_old_qr', 'Ali', created.inviteToken)).status).toBe(404);
    expect((await joinGuest(rotated.code, 'dev_guest_old_inv', 'Ali', created.inviteToken)).status).toBe(403);
    const joinedOk = await joinGuest(rotated.code, 'dev_guest_new_inv', 'Ali', rotated.inviteToken);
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
    expect((await joinGuest(rotated.code, 'dev_guest_closed')).status).toBe(409);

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
      'sub_queue_picker_enabled',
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
      'subQueuePickerEnabled',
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

  it('guards concurrent/stale ticket mutations without bumping queues.version (F1/D1/D3)', async () => {
    const created = await createQueue('Atomic Guard Desk');
    const g1 = (await (await joinGuest(created.code, 'dev_atomic_1', 'A')).json()) as GuestTicketStateResponse;
    const g2 = (await (await joinGuest(created.code, 'dev_atomic_2', 'B')).json()) as GuestTicketStateResponse;
    const g3 = (await (await joinGuest(created.code, 'dev_atomic_3', 'C')).json()) as GuestTicketStateResponse;
    const g4 = (await (await joinGuest(created.code, 'dev_atomic_4', 'D')).json()) as GuestTicketStateResponse;

    // Directly test D1 batch() changes() guard: if ticket is already cancelled/completed, version MUST NOT bump.
    await db
      .prepare(`UPDATE tickets SET status = 'cancelled', cancelled_at = ? WHERE id IN (?, ?, ?)`)
      .bind(Date.now(), g1.ticket.id, g2.ticket.id, g3.ticket.id)
      .run();
    await db
      .prepare(`UPDATE tickets SET status = 'completed', completed_at = ? WHERE id = ?`)
      .bind(Date.now(), g4.ticket.id)
      .run();

    const versionBefore = (
      await db.prepare('SELECT version, now_serving_seq FROM queues WHERE id = ?').bind(created.id).first<{
        version: number;
        now_serving_seq: number;
      }>()
    )!;

    // call on cancelled ticket -> 409, no version/now_serving_seq bump
    const callRes = await call(`/api/queues/${created.id}/tickets/${g1.ticket.id}/call`, {
      method: 'POST',
      ...authJson(opToken),
    });
    expect(callRes.status).toBe(409);

    // complete on cancelled ticket -> 409, no version bump
    const completeRes = await call(`/api/queues/${created.id}/tickets/${g2.ticket.id}/complete`, {
      method: 'POST',
      ...authJson(opToken),
    });
    expect(completeRes.status).toBe(409);

    // move-to-back on cancelled ticket -> 409, no version bump
    const moveRes = await call(`/api/queues/${created.id}/tickets/${g3.ticket.id}/move-to-back`, {
      method: 'POST',
      ...authJson(opToken),
    });
    expect(moveRes.status).toBe(409);

    // guest cancel on completed ticket -> 409, no version bump
    const guestCancelRes = await call(`/api/tickets/${g4.ticket.id}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${g4.ticketToken}` },
    });
    expect(guestCancelRes.status).toBe(409);

    // Verify SQLite changes() inside batch() directly leaves queue version untouched when 0 ticket rows match.
    const batchCheck = await db.batch([
      db
        .prepare(
          `UPDATE tickets SET status = 'called', event_seq = event_seq + 1
           WHERE id = ? AND queue_id = ? AND status IN ('waiting', 'called', 'en_route')`,
        )
        .bind(g1.ticket.id, created.id),
      db
        .prepare(
          `UPDATE queues SET now_serving_seq = 99, version = version + 1
           WHERE id = ? AND changes() > 0`,
        )
        .bind(created.id),
    ]);
    expect(batchCheck[0]?.meta?.changes).toBe(0);
    expect(batchCheck[1]?.meta?.changes).toBe(0);

    const versionAfter = (
      await db.prepare('SELECT version, now_serving_seq FROM queues WHERE id = ?').bind(created.id).first<{
        version: number;
        now_serving_seq: number;
      }>()
    )!;
    expect(versionAfter.version).toBe(versionBefore.version);
    expect(versionAfter.now_serving_seq).toBe(versionBefore.now_serving_seq);

    // Closed queue with a waiting ticket still blocks call/complete/move-to-back via EXISTS guard
    const g5 = (await (await joinGuest(created.code, 'dev_atomic_5', 'E')).json()) as GuestTicketStateResponse;
    await db.prepare(`UPDATE queues SET status = 'closed', closed_at = ? WHERE id = ?`).bind(Date.now(), created.id).run();
    const versionClosed = (
      await db.prepare('SELECT version FROM queues WHERE id = ?').bind(created.id).first<{ version: number }>()
    )!.version;

    expect(
      (await call(`/api/queues/${created.id}/tickets/${g5.ticket.id}/call`, { method: 'POST', ...authJson(opToken) })).status,
    ).toBe(409);
    expect(
      (await call(`/api/queues/${created.id}/tickets/${g5.ticket.id}/complete`, { method: 'POST', ...authJson(opToken) })).status,
    ).toBe(409);
    expect(
      (await call(`/api/queues/${created.id}/tickets/${g5.ticket.id}/move-to-back`, { method: 'POST', ...authJson(opToken) })).status,
    ).toBe(409);

    const versionClosedAfter = (
      await db.prepare('SELECT version FROM queues WHERE id = ?').bind(created.id).first<{ version: number }>()
    )!.version;
    expect(versionClosedAfter).toBe(versionClosed);
  });

  it('preserves completed ticket status when banning its device and blocks banned guests on state/cancel (D1/D2)', async () => {
    const created = await createQueue('Ban Guard Desk');
    const g1 = (await (await joinGuest(created.code, 'dev_ban_completed', 'Done Guest')).json()) as GuestTicketStateResponse;
    const g2 = (await (await joinGuest(created.code, 'dev_ban_active', 'Active Guest')).json()) as GuestTicketStateResponse;

    // Complete g1 first
    const compRes = await call(`/api/queues/${created.id}/tickets/${g1.ticket.id}/complete`, {
      method: 'POST',
      ...authJson(opToken),
    });
    expect(compRes.status).toBe(200);
    const versionBeforeBan = ((await compRes.json()) as TicketMutationResponse).queue.version;

    // Ban g1's device -> status stays 'completed', queue_bans entry created, version bumps
    const banCompletedRes = await call(`/api/queues/${created.id}/tickets/${g1.ticket.id}/ban`, {
      method: 'POST',
      ...authJson(opToken, { reason: 'Post-service abuse' }),
    });
    expect(banCompletedRes.status).toBe(200);
    const banCompleted = (await banCompletedRes.json()) as TicketMutationResponse;
    expect(banCompleted.ticket.status).toBe('completed');
    expect(banCompleted.queue.version).toBe(versionBeforeBan + 1);

    const banRow = await db
      .prepare('SELECT reason FROM queue_bans WHERE queue_id = ? AND guest_device_id = ?')
      .bind(created.id, 'dev_ban_completed')
      .first<{ reason: string }>();
    expect(banRow?.reason).toBe('Post-service abuse');

    // Ban g2's device while active -> ticket cancelled + state/cancel rejected with 403 and no refreshed ticketToken
    const banActiveRes = await call(`/api/queues/${created.id}/tickets/${g2.ticket.id}/ban`, {
      method: 'POST',
      ...authJson(opToken, { reason: 'Spam' }),
    });
    expect(banActiveRes.status).toBe(200);

    const stateRes = await call(`/api/tickets/${g2.ticket.id}/state`, {
      headers: { Authorization: `Bearer ${g2.ticketToken}` },
    });
    expect(stateRes.status).toBe(403);
    const stateBody = (await stateRes.json()) as Record<string, unknown>;
    expect('ticketToken' in stateBody).toBe(false);

    const cancelRes = await call(`/api/tickets/${g2.ticket.id}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${g2.ticketToken}` },
    });
    expect(cancelRes.status).toBe(403);
    const cancelBody = (await cancelRes.json()) as Record<string, unknown>;
    expect('ticketToken' in cancelBody).toBe(false);

    // Join is also blocked with 403
    expect((await joinGuest(created.code, 'dev_ban_active', 'Retry')).status).toBe(403);
  });

  it('reopens existing active tickets even when queue is paused or invite token rotated (F5)', async () => {
    const created = await createQueue('Reopen Desk');
    const joined = (await (
      await joinGuest(created.code, 'dev_reopen_1', 'Maya', created.inviteToken)
    ).json()) as GuestTicketStateResponse;

    // Rotate invite token AND pause queue
    const rotated = (await (
      await call(`/api/queues/${created.id}/rotate-invite`, { method: 'POST', ...authJson(opToken) })
    ).json()) as MainQueue;
    expect(rotated.code).toMatch(/^[A-Z0-9]{6}$/);
    expect(rotated.code).not.toBe(created.code);
    expect(rotated.inviteToken).not.toBe(created.inviteToken);

    const pauseRes = await call(`/api/queues/${created.id}`, {
      method: 'PATCH',
      ...authJson(opToken, { status: 'paused' }),
    });
    expect(pauseRes.status).toBe(200);

    // Old code no longer resolves after rotation
    expect((await joinGuest(created.code, 'dev_reopen_1', 'Maya', created.inviteToken)).status).toBe(404);

    // Existing active ticket STILL reopens via new code with old invite token while paused!
    const reopenRes = await joinGuest(rotated.code, 'dev_reopen_1', 'Maya', created.inviteToken);
    expect(reopenRes.status).toBe(200);
    const reopened = (await reopenRes.json()) as GuestTicketStateResponse;
    expect(reopened.reopened).toBe(true);
    expect(reopened.ticket.id).toBe(joined.ticket.id);
    expect(reopened.ticketToken).toBeTruthy();

    // A brand-new device is rejected while paused (409)
    expect((await joinGuest(rotated.code, 'dev_new_while_paused', 'New', rotated.inviteToken)).status).toBe(409);

    // If device is banned, reopen is blocked with 403 even while paused
    await call(`/api/queues/${created.id}/tickets/${joined.ticket.id}/ban`, {
      method: 'POST',
      ...authJson(opToken),
    });
    expect((await joinGuest(rotated.code, 'dev_reopen_1', 'Maya', rotated.inviteToken)).status).toBe(403);
  });

  it('rotates both 6-char join code and inviteToken while keeping existing guests active', async () => {
    const created = await createQueue('Rotate Both Desk');
    const existingRes = await joinGuest(created.code, 'dev_before_rotate', 'Lina', created.inviteToken);
    expect(existingRes.status).toBe(201);
    const existing = (await existingRes.json()) as GuestTicketStateResponse;

    const rotateRes = await call(`/api/queues/${created.id}/rotate-invite`, {
      method: 'POST',
      ...authJson(opToken),
    });
    expect(rotateRes.status).toBe(200);
    const rotated = (await rotateRes.json()) as MainQueue;
    expect(rotated.code).toMatch(/^[A-Z0-9]{6}$/);
    expect(rotated.code).not.toBe(created.code);
    expect(rotated.inviteToken).not.toBe(created.inviteToken);
    expect(rotated.version).toBe(existing.queue.version + 1);

    // Old code alone, old QR (oldCode + oldToken), and newCode + oldToken are all rejected
    expect((await joinGuest(created.code, 'dev_old_code_only', 'Old1')).status).toBe(404);
    expect((await joinGuest(created.code, 'dev_old_qr', 'Old2', created.inviteToken)).status).toBe(404);
    expect((await joinGuest(rotated.code, 'dev_new_code_old_tok', 'Old3', created.inviteToken)).status).toBe(403);

    // Old code lookup returns 404; new code lookup succeeds
    expect((await call(`/api/public/queues/lookup?code=${created.code}`)).status).toBe(404);
    expect((await call(`/api/public/queues/lookup?code=${rotated.code}`)).status).toBe(200);

    // New code alone and new QR (newCode + newToken) both succeed
    expect((await joinGuest(rotated.code, 'dev_new_code_only', 'New1')).status).toBe(201);
    expect((await joinGuest(rotated.code, 'dev_new_qr', 'New2', rotated.inviteToken)).status).toBe(201);

    // Existing guest who joined before rotation stays active and unaffected
    const stateRes = await call(`/api/tickets/${existing.ticket.id}/state`, {
      headers: { Authorization: `Bearer ${existing.ticketToken}` },
    });
    expect(stateRes.status).toBe(200);
    const state = (await stateRes.json()) as GuestTicketStateResponse;
    expect(state.ticket.id).toBe(existing.ticket.id);
    expect(state.ticket.status).toBe('waiting');
    expect(state.queue.code).toBe(rotated.code);
  });

  it('treats closed queues as immutable/read-only (F4) and rejects explicit empty inviteToken (F2)', async () => {
    const created = await createQueue('Archive Desk');
    const closeRes = await call(`/api/queues/${created.id}`, {
      method: 'PATCH',
      ...authJson(opToken, { status: 'closed' }),
    });
    expect(closeRes.status).toBe(200);

    const reopenRes = await call(`/api/queues/${created.id}`, {
      method: 'PATCH',
      ...authJson(opToken, { status: 'open' }),
    });
    expect(reopenRes.status).toBe(409);

    const renameRes = await call(`/api/queues/${created.id}`, {
      method: 'PATCH',
      ...authJson(opToken, { name: 'Renamed' }),
    });
    expect(renameRes.status).toBe(409);

    // Explicit empty inviteToken rejected with 400
    const emptyInvRes = await call('/api/public/queues/join', {
      method: 'POST',
      ...jsonBody({ code: created.code, guestDeviceId: 'dev_empty_inv', inviteToken: '' }),
    });
    expect(emptyInvRes.status).toBe(400);
  });

  it('enforces per-IP sliding-window rate limits on public join/lookup endpoints (F3)', async () => {
    let nowMs = 1_766_000_000_000;
    const rlWorker = createWorkerHandler({
      fetchJwks: async () => ({ jwks: rsa.jwks, maxAgeSeconds: 300 }),
      rateLimit: { now: () => nowMs },
    });
    const rlCall = (path: string, ip: string, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      headers.set('CF-Connecting-IP', ip);
      return rlWorker.fetch!(
        new Request(`${PUBLIC_BASE_URL}${path}`, { ...init, headers }) as unknown as Request<
          unknown,
          IncomingRequestCfProperties
        >,
        env,
        {} as ExecutionContext,
      );
    };

    // 30 join requests allowed, 31st rejected with 429 + Retry-After
    for (let i = 0; i < 30; i += 1) {
      const res = await rlCall('/api/public/queues/join', '203.0.113.10', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: 'ZZZZZZ', guestDeviceId: `dev_rl_${i}` }),
      });
      expect(res.status).toBe(404);
    }
    const limitedJoin = await rlCall('/api/public/queues/join', '203.0.113.10', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'ZZZZZZ', guestDeviceId: 'dev_rl_over' }),
    });
    expect(limitedJoin.status).toBe(429);
    expect(Number(limitedJoin.headers.get('Retry-After'))).toBeGreaterThanOrEqual(1);

    // Different IP is unaffected
    const otherIpJoin = await rlCall('/api/public/queues/join', '203.0.113.11', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'ZZZZZZ', guestDeviceId: 'dev_rl_other' }),
    });
    expect(otherIpJoin.status).toBe(404);

    // Advancing clock past 60s clears the window
    nowMs += 60_001;
    const recoveredJoin = await rlCall('/api/public/queues/join', '203.0.113.10', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'ZZZZZZ', guestDeviceId: 'dev_rl_recovered' }),
    });
    expect(recoveredJoin.status).toBe(404);

    // 60 lookup requests allowed, 61st rejected with 429 + Retry-After
    for (let i = 0; i < 60; i += 1) {
      const res = await rlCall('/api/public/queues/lookup?code=ZZZZZZ', '203.0.113.20');
      expect(res.status).toBe(404);
    }
    const limitedLookup = await rlCall('/api/public/queues/lookup?code=ZZZZZZ', '203.0.113.20');
    expect(limitedLookup.status).toBe(429);
    expect(Number(limitedLookup.headers.get('Retry-After'))).toBeGreaterThanOrEqual(1);
  });

  it('rejects multibyte UTF-8 bodies exceeding MAX_BODY_BYTES (F7)', async () => {
    // 6000 3-byte UTF-8 chars = 6000 JS length (< 16384), 18000 bytes (> 16384)
    const multibytePayload = JSON.stringify({ name: 'é'.repeat(9000) });
    expect(multibytePayload.length).toBeLessThan(16 * 1024);
    expect(encoder.encode(multibytePayload).byteLength).toBeGreaterThan(16 * 1024);

    const res = await call('/api/queues', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${opToken}`,
        'Content-Type': 'application/json',
      },
      body: multibytePayload,
    });
    expect(res.status).toBe(413);
  });

  it('bounds handleGetQueueState terminal ticket history to 50 most recent while keeping all active tickets', async () => {
    const created = await createQueue('History Bound Desk');
    const nowMs = Date.now();
    const inserts: D1PreparedStatement[] = [];
    for (let i = 1; i <= 55; i += 1) {
      inserts.push(
        db
          .prepare(
            `INSERT INTO tickets (
              id, queue_id, sub_queue_id, ticket_seq, event_seq, code, status,
              guest_device_id, guest_name, locale, alarm_mode, order_total,
              created_at, completed_at, sort_order
            ) VALUES (?, ?, NULL, ?, 2, ?, 'completed', ?, '', 'en', 0, 0, ?, ?, ?)`,
          )
          .bind(
            `tk_done_${i}`,
            created.id,
            i,
            `#${String(i).padStart(3, '0')}`,
            `dev_done_${i}`,
            nowMs + i,
            nowMs + i,
            i,
          ),
      );
    }
    inserts.push(
      db
        .prepare(
          `INSERT INTO tickets (
            id, queue_id, sub_queue_id, ticket_seq, event_seq, code, status,
            guest_device_id, guest_name, locale, alarm_mode, order_total,
            created_at, sort_order
          ) VALUES ('tk_active_tail', ?, NULL, 56, 1, '#056', 'waiting', 'dev_active_tail', '', 'en', 0, 0, ?, 56)`,
        )
        .bind(created.id, nowMs + 100),
    );
    await db.batch(inserts);

    const stateRes = await call(`/api/queues/${created.id}/state`, authJson(opToken));
    expect(stateRes.status).toBe(200);
    const state = (await stateRes.json()) as QueueStateResponse;
    expect(state.waitingCount).toBe(1);
    const terminal = state.tickets.filter((t) => t.status === 'completed');
    expect(terminal).toHaveLength(50);
    // Most recent terminal tickets (#055 down to #006) are kept
    expect(terminal.some((t) => t.id === 'tk_done_55')).toBe(true);
    expect(terminal.some((t) => t.id === 'tk_done_1')).toBe(false);
    expect(state.tickets[0]?.id).toBe('tk_active_tail');
  });

  it('caps unlimited queues at MAX_ACTIVE_TICKETS_PER_QUEUE (1000) on guest join (F3)', async () => {
    const created = await createQueue('Unlimited Desk', null);
    const nowMs = Date.now();
    await db
      .prepare(
        `WITH RECURSIVE cnt(x) AS (
           SELECT 1
           UNION ALL
           SELECT x + 1 FROM cnt WHERE x < 1000
         )
         INSERT INTO tickets (
           id, queue_id, sub_queue_id, ticket_seq, event_seq, code, status,
           guest_device_id, guest_name, locale, alarm_mode, order_total,
           created_at, sort_order
         )
         SELECT
           'tk_cap_' || x, ?, NULL, x, 1, '#' || printf('%03d', x), 'waiting',
           'dev_cap_' || x, '', 'en', 0, 0, ? + x, x
         FROM cnt`,
      )
      .bind(created.id, nowMs)
      .run();

    const versionBefore = (
      await db.prepare('SELECT version FROM queues WHERE id = ?').bind(created.id).first<{ version: number }>()
    )!.version;

    const blockedRes = await joinGuest(created.code, 'dev_cap_1001', 'Overflow');
    expect(blockedRes.status).toBe(409);

    const versionAfter = (
      await db.prepare('SELECT version FROM queues WHERE id = ?').bind(created.id).first<{ version: number }>()
    )!.version;
    expect(versionAfter).toBe(versionBefore);
  });

  it('decrements aheadCount immediately on cancel ahead and mid-queue call, and returns accurate 100-ahead count', async () => {
    const created = await createQueue('Order Position Check');
    const guests: GuestTicketStateResponse[] = [];
    for (let i = 1; i <= 5; i += 1) {
      const res = await joinGuest(created.code, `dev_pos_${i}`, `Guest ${i}`);
      expect(res.status).toBe(201);
      guests.push((await res.json()) as GuestTicketStateResponse);
    }

    const getState = async (idx: number) => {
      const g = guests[idx]!;
      const res = await call(`/api/tickets/${g.ticket.id}/state`, {
        headers: { Authorization: `Bearer ${g.ticketToken}` },
      });
      expect(res.status).toBe(200);
      return (await res.json()) as GuestTicketStateResponse;
    };

    // Initial FIFO waiting aheadCounts: 0, 1, 2, 3, 4
    expect([
      (await getState(0)).aheadCount,
      (await getState(1)).aheadCount,
      (await getState(2)).aheadCount,
      (await getState(3)).aheadCount,
      (await getState(4)).aheadCount,
    ]).toEqual([0, 1, 2, 3, 4]);

    // Cancel #002 -> #003, #004, #005 all drop by 1 (1, 2, 3)
    const cancelRes = await call(`/api/tickets/${guests[1]!.ticket.id}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${guests[1]!.ticketToken}` },
    });
    expect(cancelRes.status).toBe(200);
    expect([
      (await getState(0)).aheadCount,
      (await getState(2)).aheadCount,
      (await getState(3)).aheadCount,
      (await getState(4)).aheadCount,
    ]).toEqual([0, 1, 2, 3]);

    // Call #004 from the middle -> #004 gets 0, #005 drops by 1 (3 -> 2), #001 & #003 unchanged
    const callMidRes = await call(`/api/queues/${created.id}/tickets/${guests[3]!.ticket.id}/call`, {
      method: 'POST',
      ...authJson(opToken),
    });
    expect(callMidRes.status).toBe(200);
    const callMid = (await callMidRes.json()) as TicketMutationResponse;
    expect(callMid.queue.nowServingSeq).toBe(4);
    expect([
      (await getState(0)).aheadCount,
      (await getState(2)).aheadCount,
      (await getState(3)).aheadCount,
      (await getState(4)).aheadCount,
    ]).toEqual([0, 1, 0, 2]);

    // Calling #001 while #004 is still called sets nowServingSeq=1 and drops #003 from 1 -> 0
    const callFirstRes = await call(`/api/queues/${created.id}/tickets/${guests[0]!.ticket.id}/call`, {
      method: 'POST',
      ...authJson(opToken),
    });
    expect(callFirstRes.status).toBe(200);
    const callFirst = (await callFirstRes.json()) as TicketMutationResponse;
    expect(callFirst.queue.nowServingSeq).toBe(1);
    expect([
      (await getState(0)).aheadCount,
      (await getState(2)).aheadCount,
      (await getState(3)).aheadCount,
      (await getState(4)).aheadCount,
    ]).toEqual([0, 0, 0, 1]);

    // Move #004 to back -> returns to waiting behind #005 with aheadCount = 2 (#003, #005)
    const moveRes = await call(`/api/queues/${created.id}/tickets/${guests[3]!.ticket.id}/move-to-back`, {
      method: 'POST',
      ...authJson(opToken),
    });
    expect(moveRes.status).toBe(200);
    expect((await getState(3)).aheadCount).toBe(2);
    expect((await getState(4)).aheadCount).toBe(1);

    // Seed 98 more waiting tickets ahead of a new #104 ticket -> verify aheadCount = 100
    const q100 = await createQueue('Hundred Ahead Queue', null);
    const nowMs = Date.now();
    await db
      .prepare(
        `WITH RECURSIVE cnt(x) AS (
           SELECT 1
           UNION ALL
           SELECT x + 1 FROM cnt WHERE x < 100
         )
         INSERT INTO tickets (
           id, queue_id, sub_queue_id, ticket_seq, event_seq, code, status,
           guest_device_id, guest_name, locale, alarm_mode, order_total,
           created_at, sort_order
         )
         SELECT
           'tk_100_' || x, ?, NULL, x, 1, '#' || printf('%03d', x), 'waiting',
           'dev_100_' || x, '', 'en', 0, 0, ? + x, x
         FROM cnt`,
      )
      .bind(q100.id, nowMs)
      .run();
    const g101Res = await joinGuest(q100.code, 'dev_100_101', 'Guest 101');
    expect(g101Res.status).toBe(201);
    const g101 = (await g101Res.json()) as GuestTicketStateResponse;
    expect(g101.aheadCount).toBe(100);
  });

  it('records identifiable ban metadata, lists bans, enforces ownership, and unbans devices', async () => {
    const created = await createQueue('Ban Management Queue', null);
    const join1 = await joinGuest(created.code, 'dev_ban_a4f2', 'سارة أحمد');
    expect(join1.status).toBe(201);
    const g1 = (await join1.json()) as GuestTicketStateResponse;

    const join2 = await joinGuest(created.code, 'dev_ban_b999', 'Jean-Luc');
    expect(join2.status).toBe(201);
    const g2 = (await join2.json()) as GuestTicketStateResponse;

    // Ban g1 with a reason and verify returned bannedDevice metadata.
    const ban1Res = await call(`/api/queues/${created.id}/tickets/${g1.ticket.id}/ban`, {
      method: 'POST',
      ...authJson(opToken, { reason: 'طلبات وهمية متكررة' }),
    });
    expect(ban1Res.status).toBe(200);
    const ban1 = (await ban1Res.json()) as TicketMutationResponse;
    const maskedA4f2 = await expectedMaskedGuestDeviceId(created.id, 'dev_ban_a4f2');
    const maskedB999 = await expectedMaskedGuestDeviceId(created.id, 'dev_ban_b999');
    expect(ban1.ticket.guestDeviceId).toBe(maskedA4f2);
    expect(ban1.bannedDevice).toMatchObject({
      queueId: created.id,
      guestDeviceId: maskedA4f2,
      deviceTag: expectedDeviceTag(maskedA4f2),
      guestName: 'سارة أحمد',
      ticketCode: '#001',
      reason: 'طلبات وهمية متكررة',
      bannedByUid: 'op-owner-1',
    });
    expect(ban1.bannedDevice?.bannedAtMs).toBeGreaterThan(0);

    // Re-banning g1 with an empty reason preserves the previous reason.
    const rebanRes = await call(`/api/queues/${created.id}/tickets/${g1.ticket.id}/ban`, {
      method: 'POST',
      ...authJson(opToken, { reason: '' }),
    });
    expect(rebanRes.status).toBe(200);
    const reban = (await rebanRes.json()) as TicketMutationResponse;
    expect(reban.bannedDevice?.reason).toBe('طلبات وهمية متكررة');

    // Ban g2 without a reason.
    const ban2Res = await call(`/api/queues/${created.id}/tickets/${g2.ticket.id}/ban`, {
      method: 'POST',
      ...authJson(opToken, {}),
    });
    expect(ban2Res.status).toBe(200);

    // Other operator cannot list or unban devices in this queue.
    const otherListRes = await call(`/api/queues/${created.id}/bans`, {
      method: 'GET',
      ...authJson(otherOpToken),
    });
    expect(otherListRes.status).toBe(404);
    const otherUnbanRes = await call(`/api/queues/${created.id}/bans/dev_ban_a4f2`, {
      method: 'DELETE',
      ...authJson(otherOpToken),
    });
    expect(otherUnbanRes.status).toBe(404);

    // Owner lists bans ordered newest-first.
    const listRes = await call(`/api/queues/${created.id}/bans`, {
      method: 'GET',
      ...authJson(opToken),
    });
    expect(listRes.status).toBe(200);
    const listed = (await listRes.json()) as QueueBansResponse;
    expect(listed.bans).toHaveLength(2);
    expect(listed.truncated).toBe(false);
    expect(listed.nextCursor).toBeNull();
    expect(listed.bans[0]?.guestDeviceId).toBe(maskedB999);
    expect(listed.bans[0]?.deviceTag).toBe(expectedDeviceTag(maskedB999));
    expect(listed.bans[1]?.guestDeviceId).toBe(maskedA4f2);
    expect(listed.bans[1]?.guestName).toBe('سارة أحمد');

    // L2: cursor parameter filters older rows and rejects invalid cursors.
    const cursorRes = await call(
      `/api/queues/${created.id}/bans?cursor=${listed.bans[0]!.bannedAtMs}`,
      { method: 'GET', ...authJson(opToken) },
    );
    expect(cursorRes.status).toBe(200);
    const cursorPage = (await cursorRes.json()) as QueueBansResponse;
    expect(cursorPage.truncated).toBe(false);
    expect(cursorPage.nextCursor).toBeNull();
    const badCursorRes = await call(`/api/queues/${created.id}/bans?cursor=abc`, {
      method: 'GET',
      ...authJson(opToken),
    });
    expect(badCursorRes.status).toBe(400);

    // Banned device cannot rejoin.
    expect((await joinGuest(created.code, 'dev_ban_a4f2', 'سارة')).status).toBe(403);

    // Unban g1 via its masked id and verify queue version increments & guest can rejoin.
    const unbanRes = await call(`/api/queues/${created.id}/bans/${encodeURIComponent(maskedA4f2)}`, {
      method: 'DELETE',
      ...authJson(opToken),
    });
    expect(unbanRes.status).toBe(200);
    const unbanned = (await unbanRes.json()) as UnbanDeviceResponse;
    expect(unbanned.unbanned).toBe(true);
    expect(unbanned.guestDeviceId).toBe(maskedA4f2);
    expect(unbanned.queue.version).toBeGreaterThan(reban.queue.version);

    // L1: Unbanning again (or an unknown valid device ID) is idempotent, returns unbanned: false,
    // and does NOT bump queue.version.
    const unbanAgainRes = await call(`/api/queues/${created.id}/bans/dev_ban_a4f2`, {
      method: 'DELETE',
      ...authJson(opToken),
    });
    expect(unbanAgainRes.status).toBe(200);
    const unbannedAgain = (await unbanAgainRes.json()) as UnbanDeviceResponse;
    expect(unbannedAgain.unbanned).toBe(false);
    expect(unbannedAgain.queue.version).toBe(unbanned.queue.version);

    const unbanUnknownRes = await call(`/api/queues/${created.id}/bans/dev_never_banned`, {
      method: 'DELETE',
      ...authJson(opToken),
    });
    expect(unbanUnknownRes.status).toBe(200);
    const unbannedUnknown = (await unbanUnknownRes.json()) as UnbanDeviceResponse;
    expect(unbannedUnknown.unbanned).toBe(false);
    expect(unbannedUnknown.queue.version).toBe(unbanned.queue.version);

    // Guest can now rejoin cleanly.
    const rejoinRes = await joinGuest(created.code, 'dev_ban_a4f2', 'سارة أحمد');
    expect(rejoinRes.status).toBe(201);

    // L3: Invalid or malformed device IDs return 400.
    for (const badId of ['x'.repeat(129), 'x', 'bad%00id']) {
      const badIdRes = await call(`/api/queues/${created.id}/bans/${badId}`, {
        method: 'DELETE',
        ...authJson(opToken),
      });
      expect(badIdRes.status, `expected 400 for ${badId}`).toBe(400);
    }
  });

  it('stores sub-queue metadata on ban records while blocking across main queue and sibling sub-queues', async () => {
    const created = await createQueue('SubQueue Ban Scope', null);

    const sqARes = await call(`/api/queues/${created.id}/sub-queues`, {
      method: 'POST',
      ...authJson(opToken, { name: 'VIP Counter' }),
    });
    expect(sqARes.status).toBe(201);
    const sqA = (await sqARes.json()) as SubQueue;

    const sqBRes = await call(`/api/queues/${created.id}/sub-queues`, {
      method: 'POST',
      ...authJson(opToken, { name: 'Express Lane' }),
    });
    expect(sqBRes.status).toBe(201);
    const sqB = (await sqBRes.json()) as SubQueue;

    // Guest joins Sub-Queue A.
    const joinARes = await call('/api/public/queues/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: sqA.code,
        guestDeviceId: 'dev_sq_ban_01',
        guestName: 'Sub Queue Guest',
      }),
    });
    expect(joinARes.status).toBe(201);
    const joinedA = (await joinARes.json()) as GuestTicketStateResponse;

    // Ban ticket from Sub-Queue A.
    const banRes = await call(`/api/queues/${created.id}/tickets/${joinedA.ticket.id}/ban`, {
      method: 'POST',
      ...authJson(opToken, { reason: 'repeated no-show' }),
    });
    expect(banRes.status).toBe(200);
    const banned = (await banRes.json()) as TicketMutationResponse;
    const maskedSqBan = await expectedMaskedGuestDeviceId(created.id, 'dev_sq_ban_01');
    expect(banned.bannedDevice).toMatchObject({
      queueId: created.id,
      guestDeviceId: maskedSqBan,
      subQueueId: sqA.id,
      subQueueName: 'VIP Counter',
      reason: 'repeated no-show',
    });

    // Listing bans returns subQueueId and subQueueName.
    const listRes = await call(`/api/queues/${created.id}/bans`, {
      method: 'GET',
      ...authJson(opToken),
    });
    expect(listRes.status).toBe(200);
    const listed = (await listRes.json()) as QueueBansResponse;
    expect(listed.truncated).toBe(false);
    expect(listed.nextCursor).toBeNull();
    expect(listed.bans[0]).toMatchObject({
      guestDeviceId: maskedSqBan,
      subQueueId: sqA.id,
      subQueueName: 'VIP Counter',
    });

    // Device is blocked from joining the Main Queue AND sibling Sub-Queue B AND Sub-Queue A.
    expect((await joinGuest(created.code, 'dev_sq_ban_01', 'Retry Main')).status).toBe(403);
    const joinBRes = await call('/api/public/queues/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: sqB.code,
        guestDeviceId: 'dev_sq_ban_01',
        guestName: 'Retry Sub B',
      }),
    });
    expect(joinBRes.status).toBe(403);
    const joinARetryRes = await call('/api/public/queues/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: sqA.code,
        guestDeviceId: 'dev_sq_ban_01',
        guestName: 'Retry Sub A',
      }),
    });
    expect(joinARetryRes.status).toBe(403);
  });

  it('cancels an active ticket via POST /api/queues/:id/tickets/:tid/cancel without banning the device', async () => {
    const created = await createQueue('Swipe Cancel Desk');
    const joinRes = await joinGuest(created.code, 'dev_swipe_cancel_01', 'Cancelable Guest');
    expect(joinRes.status).toBe(201);
    const joined = (await joinRes.json()) as GuestTicketStateResponse;

    const cancelRes = await call(`/api/queues/${created.id}/tickets/${joined.ticket.id}/cancel`, {
      method: 'POST',
      ...authJson(opToken),
    });
    expect(cancelRes.status).toBe(200);
    const cancelled = (await cancelRes.json()) as TicketMutationResponse;
    expect(cancelled.ticket.status).toBe('cancelled');
    expect(cancelled.ticket.cancelledAtMs).not.toBeNull();
    expect(cancelled.ticket.eventSeq).toBe(joined.ticket.eventSeq + 1);
    expect(cancelled.queue.version).toBe(joined.queue.version + 1);
    expect(cancelled.bannedDevice).toBeUndefined();

    // Repeating cancel on an already-cancelled ticket returns 409 without bumping version.
    const replayRes = await call(`/api/queues/${created.id}/tickets/${joined.ticket.id}/cancel`, {
      method: 'POST',
      ...authJson(opToken),
    });
    expect(replayRes.status).toBe(409);

    const stateAfterReplay = (await (
      await call(`/api/queues/${created.id}/state`, authJson(opToken))
    ).json()) as QueueStateResponse;
    expect(stateAfterReplay.queue.version).toBe(cancelled.queue.version);

    // Device is NOT added to queue_bans.
    const bansRes = await call(`/api/queues/${created.id}/bans`, {
      method: 'GET',
      ...authJson(opToken),
    });
    expect(bansRes.status).toBe(200);
    const bans = (await bansRes.json()) as QueueBansResponse;
    expect(bans.bans).toEqual([]);

    // Same guest device can immediately rejoin the queue.
    const rejoinRes = await joinGuest(created.code, 'dev_swipe_cancel_01', 'Returning Guest');
    expect(rejoinRes.status).toBe(201);
    const rejoined = (await rejoinRes.json()) as GuestTicketStateResponse;
    expect(rejoined.ticket.id).not.toBe(joined.ticket.id);
    expect(rejoined.ticket.status).toBe('waiting');
  });
});
