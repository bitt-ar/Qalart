import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  TICKET_TOKEN_TTL_MS,
  signToken,
  verifyToken,
  type DeleteSubQueueResponse,
  type GuestTicketStateResponse,
  type MainQueue,
  type PublicQueueLookupResponse,
  type QueueStateResponse,
  type Store,
  type SubQueue,
  type TicketMutationResponse,
  type TicketTokenPayload,
  type UndoSubQueueTokenPayload,
} from '@qalart/shared';
import { createWorkerHandler, type JwksDocument } from '../src/index.js';
import type { WorkerEnv } from '../src/types.js';

const PROJECT_ID = 'queue-alert-flutter-test';
const PUBLIC_BASE_URL = 'https://api.example.test';
const HMAC_PRIMARY = 'worker-hmac-primary-secret-key-32-chars';
const HMAC_PREV = 'worker-hmac-previous-secret-key-32-chars';
const KID = 'test-rsa-key-subq-1';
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
    name: 'Garden Bistro',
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

describe('Sub-Queues, Sub-Queue Picker, Manual Release & Sub-Queue Switch (Ticket #20)', () => {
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
    mf = new Miniflare({
      modules: true,
      script: 'export default { fetch() { return new Response("ok"); } }',
      d1Databases: { DB: 'test-sub-queues-db' },
    });
    db = await mf.getD1Database('DB');
    env = {
      DB: db,
      PUBLIC_BASE_URL,
      FIREBASE_PROJECT_ID: PROJECT_ID,
      HMAC_SECRET: HMAC_PRIMARY,
      HMAC_SECRET_PREV: HMAC_PREV,
    };
    rsa = await createRsaKeyMaterial();
    opToken = await signJwt(opClaims('op-owner-1'), rsa.privateKey);
    otherOpToken = await signJwt(opClaims('op-owner-2'), rsa.privateKey);
    worker = createWorkerHandler({
      fetchJwks: async () => ({ jwks: rsa.jwks, maxAgeSeconds: 3600 }),
      rateLimit: { joinMaxRequests: 1000, lookupMaxRequests: 1000 },
    });
  });

  afterAll(async () => {
    await mf.dispose();
  });

  beforeEach(async () => {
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
    await db.exec('DROP TABLE IF EXISTS sub_queues;');
    await db.exec('DROP TABLE IF EXISTS queue_bans;');
    await db.exec('DROP TABLE IF EXISTS tickets;');
    await db.exec('DROP TABLE IF EXISTS queues;');
    await db.exec('DROP TABLE IF EXISTS operator_devices;');
    await db.exec('DROP TABLE IF EXISTS stores;');
    for (const sql of migrations) {
      for (const stmt of runMigrationSql(sql)) {
        await db.prepare(stmt).run();
      }
    }
  });

  async function call(path: string, init: RequestInit = {}): Promise<Response> {
    const req = new Request(`${PUBLIC_BASE_URL}${path}`, init);
    return worker.fetch!(req as Request<unknown, IncomingRequestCfProperties>, env, {} as ExecutionContext);
  }

  function opHeaders(token = opToken): HeadersInit {
    return {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };
  }

  function guestHeaders(ticketToken: string): HeadersInit {
    return {
      Authorization: `Bearer ${ticketToken}`,
      'Content-Type': 'application/json',
    };
  }

  async function createStore(pickerEnabled = false, token = opToken): Promise<Store> {
    await call('/api/store/me', { headers: { Authorization: `Bearer ${token}` } });
    const res = await call('/api/store/me', {
      method: 'PATCH',
      headers: opHeaders(token),
      body: JSON.stringify({ subQueuePickerEnabled: pickerEnabled }),
    });
    expect(res.status).toBe(200);
    return (await res.json()) as Store;
  }

  async function createQueue(name = 'Main Line', capacity: number | null = 30, token = opToken): Promise<MainQueue> {
    const res = await call('/api/queues', {
      method: 'POST',
      headers: opHeaders(token),
      body: JSON.stringify({ name, capacity }),
    });
    expect(res.status).toBe(201);
    return (await res.json()) as MainQueue;
  }

  async function createSubQueue(
    queueId: string,
    input: { name: string; capacity?: number | null; manualRelease?: boolean; availability?: string },
    token = opToken,
  ): Promise<SubQueue> {
    const res = await call(`/api/queues/${queueId}/sub-queues`, {
      method: 'POST',
      headers: opHeaders(token),
      body: JSON.stringify(input),
    });
    expect(res.status).toBe(201);
    return (await res.json()) as SubQueue;
  }

  async function joinGuest(
    code: string,
    guestDeviceId: string,
    options: { guestName?: string; subQueueId?: string } = {},
  ): Promise<Response> {
    return call('/api/public/queues/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, guestDeviceId, ...options }),
    });
  }

  it('supports Operator Sub-Queue CRUD, soft-delete Undo restore, ownership checks, closed-queue immutability, and public views', async () => {
    await createStore(true);
    const queue = await createQueue('Main Dining');
    const created = await createSubQueue(queue.id, {
      name: 'Table 1',
      capacity: 4,
      manualRelease: true,
    });

    expect(created.name).toBe('Table 1');
    expect(created.queueId).toBe(queue.id);
    expect(created.code).toMatch(/^[A-Z0-9]{6}$/);
    expect(created.code).not.toBe(queue.code);
    expect(created.capacity).toBe(4);
    expect(created.manualRelease).toBe(true);
    expect(created.availability).toBe('open');
    expect(created.effectiveAvailability).toBe('open');
    expect(created.activeCount).toBe(0);

    // Other operator cannot mutate or delete
    const deniedPatch = await call(`/api/queues/${queue.id}/sub-queues/${created.id}`, {
      method: 'PATCH',
      headers: opHeaders(otherOpToken),
      body: JSON.stringify({ name: 'Hijacked' }),
    });
    expect(deniedPatch.status).toBe(404);

    // Direct view security checks
    const pubSubRow = await db
      .prepare('SELECT * FROM v_public_sub_queues WHERE id = ?')
      .bind(created.id)
      .first<Record<string, unknown>>();
    expect(pubSubRow).toBeTruthy();
    expect(Object.keys(pubSubRow!).sort()).toEqual([
      'availability',
      'capacity',
      'code',
      'created_at',
      'id',
      'manual_release',
      'name',
      'queue_id',
    ]);
    expect('operator_id' in pubSubRow!).toBe(false);
    expect('deleted_at' in pubSubRow!).toBe(false);

    const pubQueueRow = await db
      .prepare('SELECT * FROM v_public_queues WHERE id = ?')
      .bind(queue.id)
      .first<Record<string, unknown>>();
    expect(pubQueueRow?.sub_queue_picker_enabled).toBe(1);
    expect('operator_id' in pubQueueRow!).toBe(false);
    expect('invite_token' in pubQueueRow!).toBe(false);

    // Rename + bump queue version
    const stateBefore = (await (
      await call(`/api/queues/${queue.id}/state`, { headers: opHeaders() })
    ).json()) as QueueStateResponse;
    const renamedRes = await call(`/api/queues/${queue.id}/sub-queues/${created.id}`, {
      method: 'PATCH',
      headers: opHeaders(),
      body: JSON.stringify({ name: 'Booth A', availability: 'occupied' }),
    });
    expect(renamedRes.status).toBe(200);
    const renamed = (await renamedRes.json()) as SubQueue;
    expect(renamed.name).toBe('Booth A');
    expect(renamed.availability).toBe('occupied');
    expect(renamed.effectiveAvailability).toBe('occupied');

    const stateAfterPatch = (await (
      await call(`/api/queues/${queue.id}/state`, { headers: opHeaders() })
    ).json()) as QueueStateResponse;
    expect(stateAfterPatch.queue.version).toBeGreaterThan(stateBefore.queue.version);
    expect(stateAfterPatch.subQueues).toHaveLength(1);

    // Soft-delete with Undo token & exclude from public view and state
    const delRes = await call(`/api/queues/${queue.id}/sub-queues/${created.id}`, {
      method: 'DELETE',
      headers: opHeaders(),
    });
    expect(delRes.status).toBe(200);
    const delBody = (await delRes.json()) as DeleteSubQueueResponse;
    expect(delBody.subQueueId).toBe(created.id);
    expect(delBody.undoToken.length).toBeGreaterThan(8);
    expect(delBody.queueVersion).toBeGreaterThan(stateAfterPatch.queue.version);

    const hiddenAfterDelete = await db
      .prepare('SELECT * FROM v_public_sub_queues WHERE id = ?')
      .bind(created.id)
      .first();
    expect(hiddenAfterDelete).toBeNull();

    // Restore cleanly (Undo) with real HMAC-signed undoToken
    const restoreRes = await call(`/api/queues/${queue.id}/sub-queues/${created.id}/restore`, {
      method: 'POST',
      headers: opHeaders(),
      body: JSON.stringify({ undoToken: delBody.undoToken }),
    });
    expect(restoreRes.status).toBe(200);
    const restored = (await restoreRes.json()) as SubQueue;
    expect(restored.id).toBe(created.id);
    expect(restored.name).toBe('Booth A');
    expect(restored.deletedAtMs).toBeNull();

    // Replaying restore on an already-restored Sub-Queue fails 409 (changes() > 0 check)
    const replayRestore = await call(`/api/queues/${queue.id}/sub-queues/${created.id}/restore`, {
      method: 'POST',
      headers: opHeaders(),
      body: JSON.stringify({ undoToken: delBody.undoToken }),
    });
    expect(replayRestore.status).toBe(409);

    // Closed-queue immutability (409)
    await call(`/api/queues/${queue.id}`, {
      method: 'PATCH',
      headers: opHeaders(),
      body: JSON.stringify({ status: 'closed' }),
    });
    const closedCreate = await call(`/api/queues/${queue.id}/sub-queues`, {
      method: 'POST',
      headers: opHeaders(),
      body: JSON.stringify({ name: 'Late Room' }),
    });
    expect(closedCreate.status).toBe(409);
    const closedPatch = await call(`/api/queues/${queue.id}/sub-queues/${created.id}`, {
      method: 'PATCH',
      headers: opHeaders(),
      body: JSON.stringify({ availability: 'open' }),
    });
    expect(closedPatch.status).toBe(409);
    const closedDelete = await call(`/api/queues/${queue.id}/sub-queues/${created.id}`, {
      method: 'DELETE',
      headers: opHeaders(),
    });
    expect(closedDelete.status).toBe(409);
  });

  it('keeps Manual Release Sub-Queue occupied after completing a Ticket and blocks joins until Operator frees it', async () => {
    const queue = await createQueue('Salon');
    const room = await createSubQueue(queue.id, {
      name: 'Room 1',
      manualRelease: true,
    });

    const joinRes = await joinGuest(room.code, 'guest_room_1', { guestName: 'Sara' });
    expect(joinRes.status).toBe(201);
    const joined = (await joinRes.json()) as GuestTicketStateResponse;
    expect(joined.ticket.subQueueId).toBe(room.id);

    // Operator completes the ticket -> Room 1 must atomically flip to 'occupied'
    const completeRes = await call(
      `/api/queues/${queue.id}/tickets/${joined.ticket.id}/complete`,
      { method: 'POST', headers: opHeaders() },
    );
    expect(completeRes.status).toBe(200);
    const completeBody = (await completeRes.json()) as TicketMutationResponse;
    expect(completeBody.ticket.status).toBe('completed');

    const stateAfterComplete = (await (
      await call(`/api/queues/${queue.id}/state`, { headers: opHeaders() })
    ).json()) as QueueStateResponse;
    const roomState = stateAfterComplete.subQueues?.find((s) => s.id === room.id);
    expect(roomState?.availability).toBe('occupied');
    expect(roomState?.effectiveAvailability).toBe('occupied');

    // New join into occupied Sub-Queue is blocked (409)
    const blockedJoin = await joinGuest(room.code, 'guest_room_2', { guestName: 'Karim' });
    expect(blockedJoin.status).toBe(409);

    // Operator explicitly marks Room 1 available again -> joins succeed
    const freeRes = await call(`/api/queues/${queue.id}/sub-queues/${room.id}`, {
      method: 'PATCH',
      headers: opHeaders(),
      body: JSON.stringify({ availability: 'open' }),
    });
    expect(freeRes.status).toBe(200);

    const retryJoin = await joinGuest(room.code, 'guest_room_2', { guestName: 'Karim' });
    expect(retryJoin.status).toBe(201);
  });

  it('does not clobber hidden or full availability when completing a ticket in a manual_release Sub-Queue (F1/F2)', async () => {
    const queue = await createQueue('Studio');
    const hiddenRoom = await createSubQueue(queue.id, {
      name: 'Hidden Room',
      manualRelease: true,
    });
    const fullRoom = await createSubQueue(queue.id, {
      name: 'Full Room',
      manualRelease: true,
    });

    const jHidden = (await (
      await joinGuest(hiddenRoom.code, 'guest_hidden_mr', { guestName: 'Lina' })
    ).json()) as GuestTicketStateResponse;
    const jFull = (await (
      await joinGuest(fullRoom.code, 'guest_full_mr', { guestName: 'Omar' })
    ).json()) as GuestTicketStateResponse;

    // Operator marks rooms hidden and full while guests hold tickets
    expect(
      (await call(`/api/queues/${queue.id}/sub-queues/${hiddenRoom.id}`, {
        method: 'PATCH',
        headers: opHeaders(),
        body: JSON.stringify({ availability: 'hidden' }),
      })).status,
    ).toBe(200);
    expect(
      (await call(`/api/queues/${queue.id}/sub-queues/${fullRoom.id}`, {
        method: 'PATCH',
        headers: opHeaders(),
        body: JSON.stringify({ availability: 'full' }),
      })).status,
    ).toBe(200);

    // Completing ticket in hidden + manual_release MUST leave availability = 'hidden'
    const cHiddenRes = await call(
      `/api/queues/${queue.id}/tickets/${jHidden.ticket.id}/complete`,
      { method: 'POST', headers: opHeaders() },
    );
    expect(cHiddenRes.status).toBe(200);
    const cHidden = (await cHiddenRes.json()) as TicketMutationResponse;
    expect(cHidden.subQueue?.id).toBe(hiddenRoom.id);
    expect(cHidden.subQueue?.availability).toBe('hidden');

    // Completing ticket in full + manual_release MUST NOT overwrite 'full'
    const cFullRes = await call(
      `/api/queues/${queue.id}/tickets/${jFull.ticket.id}/complete`,
      { method: 'POST', headers: opHeaders() },
    );
    expect(cFullRes.status).toBe(200);
    const cFull = (await cFullRes.json()) as TicketMutationResponse;
    expect(cFull.subQueue?.id).toBe(fullRoom.id);
    expect(cFull.subQueue?.availability).toBe('full');
  });

  it('enforces HMAC-signed short-TTL undoToken on sub-queue restore (F3)', async () => {
    const queue = await createQueue('Roastery');
    const otherQueue = await createQueue('Bakery');
    const sq1 = await createSubQueue(queue.id, { name: 'Bar A' });
    const sq2 = await createSubQueue(queue.id, { name: 'Bar B' });

    const delRes = await call(`/api/queues/${queue.id}/sub-queues/${sq1.id}`, {
      method: 'DELETE',
      headers: opHeaders(),
    });
    expect(delRes.status).toBe(200);
    const delBody = (await delRes.json()) as DeleteSubQueueResponse;

    // Missing token -> 403
    expect(
      (await call(`/api/queues/${queue.id}/sub-queues/${sq1.id}/restore`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${opToken}` },
      })).status,
    ).toBe(403);

    // Invalid token -> 403
    expect(
      (await call(`/api/queues/${queue.id}/sub-queues/${sq1.id}/restore`, {
        method: 'POST',
        headers: opHeaders(),
        body: JSON.stringify({ undoToken: 'undo_forged_token' }),
      })).status,
    ).toBe(403);

    // Wrong subQueueId token -> 403
    const wrongSubToken = await signToken<UndoSubQueueTokenPayload>(
      {
        scope: 'undo_sub_queue',
        queueId: queue.id,
        subQueueId: sq2.id,
        operatorId: 'op-owner-1',
        exp: Date.now() + 60_000,
      },
      HMAC_PRIMARY,
    );
    expect(
      (await call(`/api/queues/${queue.id}/sub-queues/${sq1.id}/restore`, {
        method: 'POST',
        headers: opHeaders(),
        body: JSON.stringify({ undoToken: wrongSubToken }),
      })).status,
    ).toBe(403);

    // Wrong queueId token -> 403
    const wrongQueueToken = await signToken<UndoSubQueueTokenPayload>(
      {
        scope: 'undo_sub_queue',
        queueId: otherQueue.id,
        subQueueId: sq1.id,
        operatorId: 'op-owner-1',
        exp: Date.now() + 60_000,
      },
      HMAC_PRIMARY,
    );
    expect(
      (await call(`/api/queues/${queue.id}/sub-queues/${sq1.id}/restore`, {
        method: 'POST',
        headers: opHeaders(),
        body: JSON.stringify({ undoToken: wrongQueueToken }),
      })).status,
    ).toBe(403);

    // Expired token -> 403
    const expiredToken = await signToken<UndoSubQueueTokenPayload>(
      {
        scope: 'undo_sub_queue',
        queueId: queue.id,
        subQueueId: sq1.id,
        operatorId: 'op-owner-1',
        exp: Date.now() - 1000,
      },
      HMAC_PRIMARY,
    );
    expect(
      (await call(`/api/queues/${queue.id}/sub-queues/${sq1.id}/restore`, {
        method: 'POST',
        headers: opHeaders(),
        body: JSON.stringify({ undoToken: expiredToken }),
      })).status,
    ).toBe(403);

    // Valid token signed with HMAC_SECRET_PREV (key rotation) -> 200
    const prevKeyToken = await signToken<UndoSubQueueTokenPayload>(
      {
        scope: 'undo_sub_queue',
        queueId: queue.id,
        subQueueId: sq1.id,
        operatorId: 'op-owner-1',
        exp: Date.now() + 60_000,
      },
      HMAC_PREV,
    );
    const verifiedDel = await verifyToken<UndoSubQueueTokenPayload>(delBody.undoToken, {
      primary: HMAC_PRIMARY,
      previous: HMAC_PREV,
    });
    expect(verifiedDel.ok).toBe(true);
    if (verifiedDel.ok) {
      expect(verifiedDel.payload.scope).toBe('undo_sub_queue');
      expect(verifiedDel.payload.queueId).toBe(queue.id);
      expect(verifiedDel.payload.subQueueId).toBe(sq1.id);
      expect(verifiedDel.payload.operatorId).toBe('op-owner-1');
    }

    const prevRestoreRes = await call(`/api/queues/${queue.id}/sub-queues/${sq1.id}/restore`, {
      method: 'POST',
      headers: opHeaders(),
      body: JSON.stringify({ undoToken: prevKeyToken }),
    });
    expect(prevRestoreRes.status).toBe(200);
    const restored = (await prevRestoreRes.json()) as SubQueue;
    expect(restored.deletedAtMs).toBeNull();
  });

  it('enforces Sub-Queue capacity (Full) and filters full, occupied, and hidden from Sub-Queue Picker lookup', async () => {
    await createStore(true);
    const queue = await createQueue('Bistro');
    const openSub = await createSubQueue(queue.id, { name: 'Patio', capacity: 2 });
    const fullSub = await createSubQueue(queue.id, { name: 'VIP Booth', capacity: 1 });
    const occupiedSub = await createSubQueue(queue.id, { name: 'Table 4', availability: 'occupied' });
    const hiddenSub = await createSubQueue(queue.id, { name: 'Staff Only', availability: 'hidden' });

    // Fill VIP Booth to capacity=1
    const j1 = await joinGuest(fullSub.code, 'guest_cap_1');
    expect(j1.status).toBe(201);

    // Second join into full VIP Booth must be rejected 409
    const j2 = await joinGuest(fullSub.code, 'guest_cap_2');
    expect(j2.status).toBe(409);

    // Direct joins into occupied and hidden must be rejected 409
    expect((await joinGuest(occupiedSub.code, 'guest_occ_1')).status).toBe(409);
    expect((await joinGuest(hiddenSub.code, 'guest_hid_1')).status).toBe(409);

    // Main Queue lookup with Picker ON excludes full, occupied, and hidden
    const mainLookupRes = await call(`/api/public/queues/lookup?code=${queue.code.toLowerCase()}`);
    expect(mainLookupRes.status).toBe(200);
    const mainLookup = (await mainLookupRes.json()) as PublicQueueLookupResponse;
    expect(mainLookup.subQueuePickerEnabled).toBe(true);
    expect(mainLookup.queue.subQueuePickerEnabled).toBe(true);
    expect(mainLookup.matchedSubQueue).toBeNull();
    expect(mainLookup.availableSubQueues.map((s) => s.id)).toEqual([openSub.id]);

    // Direct Sub-Queue code lookup resolves parent Main Queue + matchedSubQueue
    const subLookupRes = await call(`/api/public/queues/lookup?code=${openSub.code}`);
    expect(subLookupRes.status).toBe(200);
    const subLookup = (await subLookupRes.json()) as PublicQueueLookupResponse;
    expect(subLookup.queue.id).toBe(queue.id);
    expect(subLookup.matchedSubQueue?.id).toBe(openSub.id);
    expect(subLookup.matchedSubQueue?.effectiveAvailability).toBe('open');

    // Join via Main Queue code + subQueueId succeeds for open Sub-Queue
    const pickJoin = await joinGuest(queue.code, 'guest_pick_1', { subQueueId: openSub.id });
    expect(pickJoin.status).toBe(201);
    const pickBody = (await pickJoin.json()) as GuestTicketStateResponse;
    expect(pickBody.ticket.subQueueId).toBe(openSub.id);
    expect(pickBody.subQueue?.id).toBe(openSub.id);
  });

  it('performs fair move-to-back Sub-Queue Switch preserving Order, rejects non-waiting tickets, and blocks cross-Main-Queue switch', async () => {
    await createStore(true);
    const queueA = await createQueue('Counter A');
    const queueB = await createQueue('Counter B');
    const subA1 = await createSubQueue(queueA.id, { name: 'Table 1' });
    const subA2 = await createSubQueue(queueA.id, { name: 'Takeaway' });
    const subAOcc = await createSubQueue(queueA.id, { name: 'Table 9', availability: 'occupied' });
    const subB1 = await createSubQueue(queueB.id, { name: 'Other Window' });

    const g1 = (await (await joinGuest(subA1.code, 'guest_sw_1', { guestName: 'First' })).json()) as GuestTicketStateResponse;
    const g2 = (await (await joinGuest(subA1.code, 'guest_sw_2', { guestName: 'Second' })).json()) as GuestTicketStateResponse;
    expect(g1.aheadCount).toBe(0);
    expect(g2.aheadCount).toBe(1);

    // Attach an order directly in D1 to verify Order preservation
    const orderJson = JSON.stringify([{ itemId: 'p1', name: 'Mint Tea', qty: 2, priceMinor: 400 }]);
    await db
      .prepare('UPDATE tickets SET order_json = ?, order_total = ? WHERE id = ?')
      .bind(orderJson, 800, g1.ticket.id)
      .run();

    // Missing or wrong token rejected
    expect(
      (await call(`/api/tickets/${g1.ticket.id}/switch-sub-queue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetSubQueueId: subA2.id }),
      })).status,
    ).toBe(401);

    // Cross-Main-Queue switch rejected 409
    expect(
      (await call(`/api/tickets/${g1.ticket.id}/switch-sub-queue`, {
        method: 'POST',
        headers: guestHeaders(g1.ticketToken),
        body: JSON.stringify({ targetSubQueueCode: subB1.code }),
      })).status,
    ).toBe(409);

    // Occupied target rejected 409
    expect(
      (await call(`/api/tickets/${g1.ticket.id}/switch-sub-queue`, {
        method: 'POST',
        headers: guestHeaders(g1.ticketToken),
        body: JSON.stringify({ targetSubQueueId: subAOcc.id }),
      })).status,
    ).toBe(409);

    // Valid switch by code moves g1 to back (sort_order > g2.sort_order), bumps event_seq, preserves order
    const beforeSwitch = Date.now();
    const switchRes = await call(`/api/tickets/${g1.ticket.id}/switch-sub-queue`, {
      method: 'POST',
      headers: guestHeaders(g1.ticketToken),
      body: JSON.stringify({ targetSubQueueCode: subA2.code.toLowerCase() }),
    });
    expect(switchRes.status).toBe(200);
    const switched = (await switchRes.json()) as GuestTicketStateResponse;
    expect(switched.ticket.subQueueId).toBe(subA2.id);
    expect(switched.subQueue?.id).toBe(subA2.id);
    expect(switched.ticket.sortOrder).toBeGreaterThan(g2.ticket.sortOrder);
    expect(switched.ticket.eventSeq).toBe(g1.ticket.eventSeq + 1);
    expect(switched.aheadCount).toBe(1);

    // Verify fresh sliding 24h ticketToken
    const verified = await verifyToken<TicketTokenPayload>(switched.ticketToken, {
      primary: HMAC_PRIMARY,
      previous: HMAC_PREV,
    });
    expect(verified.ok).toBe(true);
    if (verified.ok) {
      expect(verified.payload.exp - beforeSwitch).toBeGreaterThan(TICKET_TOKEN_TTL_MS - 5_000);
    }

    // Verify attached Order preserved in D1
    const dbTicket = await db
      .prepare('SELECT order_json, order_total FROM tickets WHERE id = ?')
      .bind(g1.ticket.id)
      .first<{ order_json: string; order_total: number }>();
    expect(dbTicket?.order_json).toBe(orderJson);
    expect(dbTicket?.order_total).toBe(800);

    // Call g1 -> switch MUST now be rejected 409
    await call(`/api/queues/${queueA.id}/tickets/${g1.ticket.id}/call`, {
      method: 'POST',
      headers: opHeaders(),
    });
    expect(
      (await call(`/api/tickets/${g1.ticket.id}/switch-sub-queue`, {
        method: 'POST',
        headers: guestHeaders(switched.ticketToken),
        body: JSON.stringify({ targetSubQueueId: subA1.id }),
      })).status,
    ).toBe(409);

    // Mark en_route -> still rejected 409
    await db
      .prepare("UPDATE tickets SET status = 'en_route', en_route_at = ? WHERE id = ?")
      .bind(Date.now(), g1.ticket.id)
      .run();
    expect(
      (await call(`/api/tickets/${g1.ticket.id}/switch-sub-queue`, {
        method: 'POST',
        headers: guestHeaders(switched.ticketToken),
        body: JSON.stringify({ targetSubQueueId: subA1.id }),
      })).status,
    ).toBe(409);

    // Complete -> still rejected 409
    await call(`/api/queues/${queueA.id}/tickets/${g1.ticket.id}/complete`, {
      method: 'POST',
      headers: opHeaders(),
    });
    expect(
      (await call(`/api/tickets/${g1.ticket.id}/switch-sub-queue`, {
        method: 'POST',
        headers: guestHeaders(switched.ticketToken),
        body: JSON.stringify({ targetSubQueueId: subA1.id }),
      })).status,
    ).toBe(409);

    // Ban g2 -> switch rejected 403
    await call(`/api/queues/${queueA.id}/tickets/${g2.ticket.id}/ban`, {
      method: 'POST',
      headers: opHeaders(),
    });
    expect(
      (await call(`/api/tickets/${g2.ticket.id}/switch-sub-queue`, {
        method: 'POST',
        headers: guestHeaders(g2.ticketToken),
        body: JSON.stringify({ targetSubQueueId: subA2.id }),
      })).status,
    ).toBe(403);
  });

  it('rotates active sub-queue codes alongside main queue code & inviteToken (H1 security fix)', async () => {
    await createStore(true);
    const queue = await createQueue('Protected Counter');
    const sub = await createSubQueue(queue.id, { name: 'Window 1' });
    const existing = (await (await joinGuest(sub.code, 'guest_before_rot', { guestName: 'Maya' })).json()) as GuestTicketStateResponse;

    const rotateRes = await call(`/api/queues/${queue.id}/rotate-invite`, {
      method: 'POST',
      headers: opHeaders(),
    });
    expect(rotateRes.status).toBe(200);
    const rotated = (await rotateRes.json()) as MainQueue;
    expect(rotated.code).not.toBe(queue.code);

    // Old sub-queue code can no longer lookup or join (cannot leak new main code either!)
    expect((await call(`/api/public/queues/lookup?code=${sub.code}`)).status).toBe(404);
    expect((await joinGuest(sub.code, 'guest_old_sub')).status).toBe(404);

    // Fresh sub-queue code works cleanly
    const stateRes = await call(`/api/queues/${queue.id}/state`, { headers: opHeaders() });
    expect(stateRes.status).toBe(200);
    const opState = (await stateRes.json()) as QueueStateResponse;
    const rotatedSub = (opState.subQueues ?? []).find((sq) => sq.id === sub.id)!;
    expect(rotatedSub.code).not.toBe(sub.code);
    expect((await call(`/api/public/queues/lookup?code=${rotatedSub.code}`)).status).toBe(200);
    expect((await joinGuest(rotatedSub.code, 'guest_new_sub')).status).toBe(201);

    // Existing guest remains active and unaffected
    const guestStateRes = await call(`/api/tickets/${existing.ticket.id}/state`, {
      headers: guestHeaders(existing.ticketToken),
    });
    expect(guestStateRes.status).toBe(200);
  });
});
