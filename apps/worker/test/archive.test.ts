import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  ArchiveDeleteResponse,
  ArchiveQueuesResponse,
  ArchiveTicketsResponse,
  HubSummaryResponse,
} from '@qalart/shared';
import { createWorkerHandler, pruneExpiredClosedTickets, type JwksDocument } from '../src/index.js';
import type { WorkerEnv } from '../src/types.js';

const PROJECT_ID = 'queue-alert-flutter-test';
const PUBLIC_BASE_URL = 'https://api.example.test';
const HMAC_PRIMARY = 'worker-hmac-primary-secret-key-32-chars';
const KID = 'test-rsa-key-archive-1';
const DAY_MS = 24 * 60 * 60 * 1000;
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

function userClaims(sub: string, email: string, name: string) {
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    iss: `https://securetoken.google.com/${PROJECT_ID}`,
    aud: PROJECT_ID,
    sub,
    email,
    email_verified: true,
    name,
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

describe('Archive API & 90-day closed-ticket housekeeping (Ticket #27)', () => {
  let mf: Miniflare;
  let db: D1Database;
  let env: WorkerEnv;
  let rsa: Awaited<ReturnType<typeof createRsaKeyMaterial>>;
  let worker: ExportedHandler<WorkerEnv>;
  let ownerToken: string;
  let otherToken: string;

  const migrationFiles = [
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
  ].map((file) =>
    readFileSync(resolve(import.meta.dirname, `../migrations/${file}`), 'utf8'),
  );

  async function req(path: string, init: RequestInit = {}, token?: string) {
    const headers = new Headers(init.headers);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    return worker.fetch!(
      new Request(`${PUBLIC_BASE_URL}${path}`, { ...init, headers }) as unknown as Request<
        unknown,
        IncomingRequestCfProperties
      >,
      env,
      { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext,
    );
  }

  beforeAll(async () => {
    rsa = await createRsaKeyMaterial();
    mf = new Miniflare({
      modules: true,
      script: 'export default { fetch() { return new Response("ok"); } }',
      d1Databases: { DB: 'test-archive-db' },
    });
    db = (await mf.getD1Database('DB')) as unknown as D1Database;
    env = {
      DB: db,
      PUBLIC_BASE_URL,
      FIREBASE_PROJECT_ID: PROJECT_ID,
      HMAC_SECRET: HMAC_PRIMARY,
    };
    worker = createWorkerHandler({
      fetchJwks: async () => ({ jwks: rsa.jwks, maxAgeSeconds: 3600 }),
    });
    ownerToken = await signJwt(userClaims('uid_owner', 'owner@example.com', 'Owner'), rsa.privateKey);
    otherToken = await signJwt(userClaims('uid_other', 'other@example.com', 'Other'), rsa.privateKey);
  });

  afterAll(async () => {
    await mf.dispose();
  });

  beforeEach(async () => {
    await db.prepare('PRAGMA foreign_keys = OFF').run();
    for (const table of [
      'catalog_price_history',
      'daily_queue_rollups',
      'tickets',
      'sub_queues',
      'queue_bans',
      'queues',
      'burdens',
      'burden_presets',
      'burden_custom_categories',
      'team_invitations',
      'team_members',
      'teams',
      'catalog_items',
      'catalog_categories',
      'operator_devices',
      'stores',
    ]) {
      await db.prepare(`DROP TABLE IF EXISTS ${table}`).run();
    }
    await db.prepare('DROP VIEW IF EXISTS v_public_queues').run();
    await db.prepare('DROP VIEW IF EXISTS v_public_sub_queues').run();
    await db.prepare('DROP VIEW IF EXISTS v_public_stores').run();
    await db.prepare('DROP VIEW IF EXISTS v_public_catalog_items').run();
    await db.prepare('PRAGMA foreign_keys = ON').run();

    for (const sql of migrationFiles) {
      for (const stmt of runMigrationSql(sql)) {
        await db.prepare(stmt).run();
      }
    }
  });

  async function seedArchiveFixtures(nowMs: number) {
    // Owner queues: 2 closed, 1 open, 1 paused
    await db
      .prepare(
        `INSERT INTO queues (id, operator_id, name, code, invite_token, status, capacity, version, next_ticket_seq, now_serving_seq, created_at, closed_at)
         VALUES
           ('q_closed_1', 'uid_owner', 'Morning Counter', 'ARC101', 'tok_closed_1_abcdef123', 'closed', 50, 5, 3, 2, ?, ?),
           ('q_closed_2', 'uid_owner', 'Evening Pickup', 'ARC202', 'tok_closed_2_abcdef123', 'closed', NULL, 4, 2, 1, ?, ?),
           ('q_open_1', 'uid_owner', 'Live Counter', 'LIV999', 'tok_open_1_abcdef1234', 'open', 30, 2, 1, 0, ?, NULL),
           ('q_paused_1', 'uid_owner', 'Paused Counter', 'PAU888', 'tok_paused_1_abcdef12', 'paused', 20, 2, 0, 0, ?, NULL),
           ('q_foreign_1', 'uid_other', 'Other Closed', 'OTH777', 'tok_foreign_1_abcdef1', 'closed', 10, 3, 1, 1, ?, ?)`,
      )
      .bind(
        nowMs - 5 * DAY_MS,
        nowMs - 2 * DAY_MS,
        nowMs - 4 * DAY_MS,
        nowMs - 1 * DAY_MS,
        nowMs - 1 * DAY_MS,
        nowMs - 1 * DAY_MS,
        nowMs - 3 * DAY_MS,
        nowMs - 1 * DAY_MS,
      )
      .run();

    await db
      .prepare(
        `INSERT INTO sub_queues (id, queue_id, operator_id, name, code, capacity, manual_release, availability, created_at, updated_at)
         VALUES ('sq_1', 'q_closed_1', 'uid_owner', 'Window A', 'SUB101', 10, 0, 'open', ?, ?)`,
      )
      .bind(nowMs - 5 * DAY_MS, nowMs - 2 * DAY_MS)
      .run();

    await db
      .prepare(
        `INSERT INTO queue_bans (queue_id, guest_device_id, reason, created_at)
         VALUES ('q_closed_1', 'dev_bad_1', 'spam', ?)`,
      )
      .bind(nowMs - 3 * DAY_MS)
      .run();

    const orderJson = JSON.stringify([
      {
        itemId: 'item_latte',
        variantId: null,
        variantLabel: null,
        name: 'Latte',
        foodArt: 'coffee_cup',
        imagePath: null,
        qty: 2,
        unitPriceMinor: 450,
        lineTotalMinor: 900,
      },
    ]);

    await db
      .prepare(
        `INSERT INTO tickets (
           id, queue_id, sub_queue_id, ticket_seq, event_seq, code, status, guest_device_id, guest_name, locale,
           called_by_identity, order_json, order_total, created_at, called_at, en_route_at, completed_at, cancelled_at, sort_order
         ) VALUES
           ('tk_c1', 'q_closed_1', 'sq_1', 1, 3, 'Q-001', 'completed', 'dev_1', 'Alice', 'en', 'Counter 1', ?, 900, ?, ?, ?, ?, NULL, 1),
           ('tk_c2', 'q_closed_1', NULL, 2, 2, 'Q-002', 'cancelled', 'dev_2', 'Bob', 'en', NULL, NULL, 0, ?, NULL, NULL, NULL, ?, 2),
           ('tk_c3', 'q_closed_2', NULL, 1, 3, 'Q-010', 'completed', 'dev_3', 'Omar', 'ar', 'Sara', NULL, 1200, ?, ?, NULL, ?, NULL, 1),
           ('tk_active_open', 'q_open_1', NULL, 1, 1, 'Q-099', 'waiting', 'dev_4', 'Waiting Guest', 'en', NULL, NULL, 0, ?, NULL, NULL, NULL, NULL, 1),
           ('tk_foreign', 'q_foreign_1', NULL, 1, 2, 'F-001', 'completed', 'dev_9', 'Foreign Guest', 'en', NULL, NULL, 500, ?, NULL, NULL, ?, NULL, 1)`,
      )
      .bind(
        orderJson,
        nowMs - 5 * DAY_MS,
        nowMs - 5 * DAY_MS + 60_000,
        nowMs - 5 * DAY_MS + 90_000,
        nowMs - 5 * DAY_MS + 180_000,
        nowMs - 5 * DAY_MS,
        nowMs - 5 * DAY_MS + 120_000,
        nowMs - 2 * DAY_MS,
        nowMs - 2 * DAY_MS + 60_000,
        nowMs - 2 * DAY_MS + 120_000,
        nowMs - 1 * DAY_MS,
        nowMs - 3 * DAY_MS,
        nowMs - 3 * DAY_MS + 120_000,
      )
      .run();
  }

  it('requires authentication on all Archive endpoints', async () => {
    expect((await req('/api/archive/queues')).status).toBe(401);
    expect((await req('/api/archive/tickets')).status).toBe(401);
    expect((await req('/api/archive/queues/q_closed_1/tickets')).status).toBe(401);
    expect(
      (await req('/api/archive/queues/delete', { method: 'POST', body: JSON.stringify({ ids: ['q_closed_1'] }) })).status,
    ).toBe(401);
    expect(
      (await req('/api/archive/tickets/delete', { method: 'POST', body: JSON.stringify({ ids: ['tk_c1'] }) })).status,
    ).toBe(401);
  });

  it('lists strictly operator-owned closed queues with search, counts, totals, and bounded limit', async () => {
    const nowMs = Date.now();
    await seedArchiveFixtures(nowMs);

    const res = await req('/api/archive/queues', {}, ownerToken);
    expect(res.status).toBe(200);
    const data = (await res.json()) as ArchiveQueuesResponse;
    expect(data.queues.map((q) => q.id)).toEqual(['q_closed_2', 'q_closed_1']);
    expect(data.queues[1]?.servedCount).toBe(1);
    expect(data.queues[1]?.cancelledCount).toBe(1);
    expect(data.queues[1]?.issuedCount).toBe(2);
    expect(data.queues[1]?.revenueTotalMinor).toBe(900);

    // Code search & LIKE wildcard safety
    const searchRes = await req('/api/archive/queues?q=arc101', {}, ownerToken);
    const searchData = (await searchRes.json()) as ArchiveQueuesResponse;
    expect(searchData.queues.map((q) => q.id)).toEqual(['q_closed_1']);

    const wildcardRes = await req('/api/archive/queues?q=%25', {}, ownerToken);
    const wildcardData = (await wildcardRes.json()) as ArchiveQueuesResponse;
    expect(wildcardData.queues).toHaveLength(0);

    // Limit works
    const limitRes = await req('/api/archive/queues?limit=1', {}, ownerToken);
    const limitData = (await limitRes.json()) as ArchiveQueuesResponse;
    expect(limitData.queues).toHaveLength(1);
  });

  it('returns read-only historical tickets for a closed queue and enforces ownership', async () => {
    const nowMs = Date.now();
    await seedArchiveFixtures(nowMs);

    const res = await req('/api/archive/queues/q_closed_1/tickets', {}, ownerToken);
    expect(res.status).toBe(200);
    const data = (await res.json()) as ArchiveTicketsResponse;
    expect(data.queue?.id).toBe('q_closed_1');
    expect(data.tickets.map((t) => t.id)).toEqual(['tk_c1', 'tk_c2']);
    expect(data.tickets[0]?.orderItems).toHaveLength(1);
    expect(data.tickets[0]?.orderTotalMinor).toBe(900);
    expect(data.tickets[0]?.calledByIdentity).toBe('Counter 1');
    expect(data.tickets[0]?.subQueueName).toBe('Window A');

    // Search by guest name
    const byName = await req('/api/archive/queues/q_closed_1/tickets?q=bob', {}, ownerToken);
    expect(((await byName.json()) as ArchiveTicketsResponse).tickets.map((t) => t.id)).toEqual(['tk_c2']);

    // Foreign queue and open queue return 404
    expect((await req('/api/archive/queues/q_foreign_1/tickets', {}, ownerToken)).status).toBe(404);
    expect((await req('/api/archive/queues/q_open_1/tickets', {}, ownerToken)).status).toBe(404);
    expect((await req('/api/archive/queues/q_closed_1/tickets', {}, otherToken)).status).toBe(404);
  });

  it('deletes closed queues atomically in FK-safe order and refuses open/paused/foreign queues', async () => {
    const nowMs = Date.now();
    await seedArchiveFixtures(nowMs);

    // Refuse open queue
    const openDel = await req(
      '/api/archive/queues/delete',
      { method: 'POST', body: JSON.stringify({ ids: ['q_closed_1', 'q_open_1'] }) },
      ownerToken,
    );
    expect(openDel.status).toBe(409);

    // Refuse paused queue
    const pausedDel = await req(
      '/api/archive/queues/delete',
      { method: 'POST', body: JSON.stringify({ ids: ['q_paused_1'] }) },
      ownerToken,
    );
    expect(pausedDel.status).toBe(409);

    // Refuse >50 IDs
    const tooMany = Array.from({ length: 51 }, (_, i) => `q_id_${i}`);
    const maxDel = await req(
      '/api/archive/queues/delete',
      { method: 'POST', body: JSON.stringify({ ids: tooMany }) },
      ownerToken,
    );
    expect(maxDel.status).toBe(400);

    // Foreign queue ID is silently ignored while owned closed queue is deleted atomically
    const delRes = await req(
      '/api/archive/queues/delete',
      { method: 'POST', body: JSON.stringify({ ids: ['q_closed_1', 'q_foreign_1'] }) },
      ownerToken,
    );
    expect(delRes.status).toBe(200);
    const delData = (await delRes.json()) as ArchiveDeleteResponse;
    expect(delData.deletedCount).toBe(1);
    expect(delData.deletedIds).toEqual(['q_closed_1']);

    // Verify dependent rows cleaned up and foreign queue intact
    expect((await db.prepare('SELECT COUNT(*) AS c FROM queues WHERE id = ?').bind('q_closed_1').first<{ c: number }>())?.c).toBe(0);
    expect((await db.prepare('SELECT COUNT(*) AS c FROM tickets WHERE queue_id = ?').bind('q_closed_1').first<{ c: number }>())?.c).toBe(0);
    expect((await db.prepare('SELECT COUNT(*) AS c FROM sub_queues WHERE queue_id = ?').bind('q_closed_1').first<{ c: number }>())?.c).toBe(0);
    expect((await db.prepare('SELECT COUNT(*) AS c FROM queue_bans WHERE queue_id = ?').bind('q_closed_1').first<{ c: number }>())?.c).toBe(0);
    expect((await db.prepare('SELECT COUNT(*) AS c FROM queues WHERE id = ?').bind('q_foreign_1').first<{ c: number }>())?.c).toBe(1);
  });

  it('deletes strictly owned terminal tickets and refuses active tickets', async () => {
    const nowMs = Date.now();
    await seedArchiveFixtures(nowMs);

    // Refuse active waiting ticket
    const activeDel = await req(
      '/api/archive/tickets/delete',
      { method: 'POST', body: JSON.stringify({ ids: ['tk_c1', 'tk_active_open'] }) },
      ownerToken,
    );
    expect(activeDel.status).toBe(409);

    // Delete completed + cancelled tickets while ignoring foreign ticket
    const okDel = await req(
      '/api/archive/tickets/delete',
      { method: 'POST', body: JSON.stringify({ ids: ['tk_c1', 'tk_c2', 'tk_foreign'] }) },
      ownerToken,
    );
    expect(okDel.status).toBe(200);
    const okData = (await okDel.json()) as ArchiveDeleteResponse;
    expect(okData.deletedCount).toBe(2);
    expect(okData.deletedIds.sort()).toEqual(['tk_c1', 'tk_c2']);
    expect((await db.prepare('SELECT COUNT(*) AS c FROM tickets WHERE id = ?').bind('tk_foreign').first<{ c: number }>())?.c).toBe(1);
    expect((await db.prepare('SELECT COUNT(*) AS c FROM tickets WHERE id = ?').bind('tk_c3').first<{ c: number }>())?.c).toBe(1);
  });

  it('prunes ONLY completed/cancelled tickets older than 90 days in bounded chunks', async () => {
    const nowMs = 1_800_000_000_000;
    await db
      .prepare(
        `INSERT INTO queues (id, operator_id, name, code, invite_token, status, capacity, version, next_ticket_seq, now_serving_seq, created_at, closed_at)
         VALUES ('q_house', 'uid_owner', 'Housekeeping Q', 'HSK111', 'tok_hsk_1_abcdef12345', 'open', NULL, 1, 5, 0, ?, NULL)`,
      )
      .bind(nowMs - 150 * DAY_MS)
      .run();

    await db
      .prepare(
        `INSERT INTO tickets (id, queue_id, ticket_seq, event_seq, code, status, guest_device_id, guest_name, locale, order_total, created_at, completed_at, cancelled_at, sort_order)
         VALUES
           ('old_done_1', 'q_house', 1, 2, 'H-001', 'completed', 'dev_h1', 'Old Done 1', 'en', 100, ?, ?, NULL, 1),
           ('old_done_2', 'q_house', 2, 2, 'H-002', 'completed', 'dev_h2', 'Old Done 2', 'en', 200, ?, ?, NULL, 2),
           ('old_cancel', 'q_house', 3, 2, 'H-003', 'cancelled', 'dev_h3', 'Old Cancel', 'en', 0, ?, NULL, ?, 3),
           ('recent_done', 'q_house', 4, 2, 'H-004', 'completed', 'dev_h4', 'Recent Done', 'en', 300, ?, ?, NULL, 4),
           ('old_waiting', 'q_house', 5, 1, 'H-005', 'waiting', 'dev_h5', 'Old Active', 'en', 0, ?, NULL, NULL, 5)`,
      )
      .bind(
        nowMs - 120 * DAY_MS,
        nowMs - 95 * DAY_MS,
        nowMs - 110 * DAY_MS,
        nowMs - 91 * DAY_MS,
        nowMs - 105 * DAY_MS,
        nowMs - 100 * DAY_MS,
        nowMs - 95 * DAY_MS,
        nowMs - 30 * DAY_MS,
        nowMs - 130 * DAY_MS,
      )
      .run();

    const res = await pruneExpiredClosedTickets(db, nowMs, 90, { chunkSize: 2, maxChunks: 5 });
    expect(res.deletedCount).toBe(3);
    expect(res.chunksExecuted).toBe(2);

    const remaining = await db
      .prepare('SELECT id FROM tickets ORDER BY id ASC')
      .all<{ id: string }>();
    expect((remaining.results ?? []).map((r) => r.id)).toEqual(['old_waiting', 'recent_done']);
  });

  it('materializes daily_queue_rollups before pruning so hub summary and archive queue totals stay 100% identical', async () => {
    const nowMs = Date.UTC(2026, 6, 15, 12, 0, 0);
    const oldCreatedMs = nowMs - 120 * DAY_MS;
    const oldCalledMs = oldCreatedMs + 60_000;
    const oldCompletedMs = oldCreatedMs + 180_000;
    const oldCancelledMs = oldCreatedMs + 90_000;
    const fromMs = nowMs - 365 * DAY_MS;
    const toMs = nowMs + DAY_MS;

    await db
      .prepare(
        `INSERT INTO stores (id, owner_uid, display_name, specialty, locale, currency, opening_hours, created_at_ms, updated_at_ms)
         VALUES ('store_owner', 'uid_owner', 'Forest Roasters', 'cafe_bakery', 'en', 'USD', '08:00 - 20:00', ?, ?)`,
      )
      .bind(fromMs, nowMs)
      .run();

    await db
      .prepare(
        `INSERT INTO queues (id, operator_id, name, code, invite_token, status, capacity, version, next_ticket_seq, now_serving_seq, created_at, closed_at)
         VALUES ('q_rollup', 'uid_owner', 'Spring Pop-Up', 'RLP120', 'tok_rlp_120_abcdef123', 'closed', 40, 4, 2, 1, ?, ?)`,
      )
      .bind(oldCreatedMs, oldCompletedMs + 60_000)
      .run();

    await db
      .prepare(
        `INSERT INTO catalog_categories (id, operator_id, name, sort_order, created_at, updated_at)
         VALUES ('cc_espresso', 'uid_owner', 'Coffee', 0, ?, ?)`,
      )
      .bind(oldCreatedMs, oldCreatedMs)
      .run();

    await db
      .prepare(
        `INSERT INTO catalog_items (
           id, operator_id, category_id, name, description, price, cost_price,
           track_stock, stock, is_available, variants_json, sort_order, created_at, updated_at
         ) VALUES ('cat_espresso', 'uid_owner', 'cc_espresso', 'Espresso', '', 10.0, 4.0, 0, NULL, 1, '[]', 0, ?, ?)`,
      )
      .bind(oldCreatedMs, oldCreatedMs)
      .run();

    const legacyOrderJson = JSON.stringify([
      {
        itemId: 'cat_espresso',
        variantId: null,
        variantLabel: null,
        name: 'Espresso',
        foodArt: null,
        imagePath: null,
        qty: 1,
        unitPriceMinor: 1000,
        lineTotalMinor: 1000,
      },
    ]);

    await db
      .prepare(
        `INSERT INTO tickets (
           id, queue_id, ticket_seq, event_seq, code, status, guest_device_id, guest_name, locale,
           order_json, order_total, order_cost_minor, costed_sales_minor,
           no_show_count, created_at, called_at, en_route_at, completed_at, cancelled_at, sort_order
         ) VALUES
           ('old_rlp_done', 'q_rollup', 1, 3, 'R-001', 'completed', 'dev_r1', 'Mona', 'en', NULL, 1500, 450, 1500, 1, ?, ?, ?, ?, NULL, 1),
           ('old_rlp_legacy', 'q_rollup', 2, 3, 'R-002', 'completed', 'dev_r2', 'Tarek', 'en', ?, 1000, NULL, 0, 0, ?, ?, NULL, ?, NULL, 2),
           ('old_rlp_cancel', 'q_rollup', 3, 2, 'R-003', 'cancelled', 'dev_r3', 'Ziad', 'en', NULL, 0, 0, 0, 0, ?, NULL, NULL, NULL, ?, 3)`,
      )
      .bind(
        oldCreatedMs,
        oldCalledMs,
        oldCreatedMs + 90_000,
        oldCompletedMs,
        legacyOrderJson,
        oldCreatedMs,
        oldCalledMs,
        oldCompletedMs,
        oldCreatedMs,
        oldCancelledMs,
      )
      .run();

    // Query BEFORE pruning
    const summaryBeforeRes = await req(
      `/api/hub/summary?from=${fromMs}&to=${toMs}`,
      {},
      ownerToken,
    );
    expect(summaryBeforeRes.status).toBe(200);
    const summaryBefore = (await summaryBeforeRes.json()) as HubSummaryResponse;

    const archiveBeforeRes = await req('/api/archive/queues', {}, ownerToken);
    expect(archiveBeforeRes.status).toBe(200);
    const archiveBefore = (await archiveBeforeRes.json()) as ArchiveQueuesResponse;
    const queueBefore = archiveBefore.queues.find((q) => q.id === 'q_rollup');
    expect(queueBefore).toBeDefined();
    expect(summaryBefore.finance.totalSalesMinor).toBe(2500);
    expect(summaryBefore.finance.productCostMinor).toBe(850);
    expect(summaryBefore.finance.costedSalesMinor).toBe(2500);
    expect(summaryBefore.finance.productGrossMarginMinor).toBe(1650);
    expect(summaryBefore.finance.completedTicketCount).toBe(2);
    expect(summaryBefore.queueOps.servedCount).toBe(2);
    expect(summaryBefore.queueOps.cancelledCount).toBe(1);

    // Prune >90d closed/cancelled tickets
    const pruned = await pruneExpiredClosedTickets(db, nowMs, 90);
    expect(pruned.deletedCount).toBe(3);

    const rollupCogs = await db
      .prepare(
        `SELECT total_product_cost_minor, total_costed_sales_minor
         FROM daily_queue_rollups
         WHERE queue_id = ?`,
      )
      .bind('q_rollup')
      .first<{ total_product_cost_minor: number; total_costed_sales_minor: number }>();
    expect(rollupCogs).toEqual({
      total_product_cost_minor: 850,
      total_costed_sales_minor: 2500,
    });

    // Raw ticket rows are gone
    const remainingRaw = await db
      .prepare('SELECT COUNT(*) AS c FROM tickets WHERE queue_id = ?')
      .bind('q_rollup')
      .first<{ c: number }>();
    expect(remainingRaw?.c).toBe(0);

    // Query AFTER pruning -> MUST be 100% identical!
    const summaryAfterRes = await req(
      `/api/hub/summary?from=${fromMs}&to=${toMs}`,
      {},
      ownerToken,
    );
    expect(summaryAfterRes.status).toBe(200);
    const summaryAfter = (await summaryAfterRes.json()) as HubSummaryResponse;

    const archiveAfterRes = await req('/api/archive/queues', {}, ownerToken);
    expect(archiveAfterRes.status).toBe(200);
    const archiveAfter = (await archiveAfterRes.json()) as ArchiveQueuesResponse;
    const queueAfter = archiveAfter.queues.find((q) => q.id === 'q_rollup');

    expect(summaryAfter.finance.totalSalesMinor).toBe(summaryBefore.finance.totalSalesMinor);
    expect(summaryAfter.finance.productCostMinor).toBe(summaryBefore.finance.productCostMinor);
    expect(summaryAfter.finance.costedSalesMinor).toBe(summaryBefore.finance.costedSalesMinor);
    expect(summaryAfter.finance.productGrossMarginMinor).toBe(
      summaryBefore.finance.productGrossMarginMinor,
    );
    expect(summaryAfter.finance.completedTicketCount).toBe(summaryBefore.finance.completedTicketCount);
    expect(summaryAfter.finance.orderedTicketCount).toBe(summaryBefore.finance.orderedTicketCount);
    expect(summaryAfter.finance.emptyTicketCount).toBe(summaryBefore.finance.emptyTicketCount);
    expect(summaryAfter.finance.dailyTrend).toEqual(summaryBefore.finance.dailyTrend);
    expect(summaryAfter.queueOps.servedCount).toBe(summaryBefore.queueOps.servedCount);
    expect(summaryAfter.queueOps.cancelledCount).toBe(summaryBefore.queueOps.cancelledCount);
    expect(summaryAfter.queueOps.noShowCount).toBe(summaryBefore.queueOps.noShowCount);
    expect(summaryAfter.queueOps.avgWaitSeconds).toBe(summaryBefore.queueOps.avgWaitSeconds);
    expect(summaryAfter.queueOps.avgServiceSeconds).toBe(summaryBefore.queueOps.avgServiceSeconds);

    expect(queueAfter?.servedCount).toBe(queueBefore?.servedCount);
    expect(queueAfter?.cancelledCount).toBe(queueBefore?.cancelledCount);
    expect(queueAfter?.issuedCount).toBe(queueBefore?.issuedCount);
    expect(queueAfter?.revenueTotalMinor).toBe(queueBefore?.revenueTotalMinor);

    // Deleting the archived closed queue removes its daily_queue_rollups atomically too
    const delRes = await req(
      '/api/archive/queues/delete',
      { method: 'POST', body: JSON.stringify({ ids: ['q_rollup'] }) },
      ownerToken,
    );
    expect(delRes.status).toBe(200);
    const remainingRollups = await db
      .prepare('SELECT COUNT(*) AS c FROM daily_queue_rollups WHERE queue_id = ?')
      .bind('q_rollup')
      .first<{ c: number }>();
    expect(remainingRollups?.c).toBe(0);
  });

  it('executes the exact rollup+delete SQL from qalart-d1-backup.sh cleanly in SQLite/D1', async () => {
    const nowMs = Date.UTC(2026, 6, 15, 12, 0, 0);
    const cutoffMs = nowMs - 90 * DAY_MS;
    const oldMs = nowMs - 120 * DAY_MS;

    await db
      .prepare(
        `INSERT INTO queues (id, operator_id, name, code, invite_token, status, capacity, version, next_ticket_seq, now_serving_seq, created_at, closed_at)
         VALUES ('q_sh', 'uid_owner', 'Script Check Q', 'SHQ120', 'tok_shq_120_abcdef123', 'closed', 20, 2, 2, 1, ?, ?)`,
      )
      .bind(oldMs, oldMs + 300_000)
      .run();

    await db
      .prepare(
        `INSERT INTO tickets (id, queue_id, ticket_seq, event_seq, code, status, guest_device_id, guest_name, locale, order_total, no_show_count, created_at, called_at, en_route_at, completed_at, cancelled_at, sort_order)
         VALUES
           ('sh_done', 'q_sh', 1, 3, 'S-001', 'completed', 'dev_s1', 'Salma', 'ar', 2200, 0, ?, ?, ?, ?, NULL, 1),
           ('sh_cancel', 'q_sh', 2, 2, 'S-002', 'cancelled', 'dev_s2', 'Karim', 'en', 0, 1, ?, NULL, NULL, NULL, ?, 2)`,
      )
      .bind(oldMs, oldMs + 60_000, oldMs + 70_000, oldMs + 180_000, oldMs, oldMs + 90_000)
      .run();

    const script = readFileSync(
      resolve(import.meta.dirname, '../../oracle-edge/deploy/qalart-d1-backup.sh'),
      'utf8',
    ).replace(/\r\n/g, '\n');
    const filterMatch = script.match(/^ELIGIBLE_FILTER="(.*)"$/m);
    const rollupMatch = script.match(/^ROLLUP_SQL="(.*)"$/m);
    const deleteMatch = script.match(/^DELETE_SQL="(.*)"$/m);
    expect(filterMatch).not.toBeNull();
    expect(rollupMatch).not.toBeNull();
    expect(deleteMatch).not.toBeNull();

    const eligibleFilter = filterMatch![1]!.replaceAll('${CUTOFF_MS}', String(cutoffMs));
    const rollupSql = rollupMatch![1]!
      .replaceAll('${ELIGIBLE_FILTER}', eligibleFilter)
      .replaceAll('${PRUNE_CHUNK_SIZE}', '500')
      .replace(/;$/, '');
    const deleteSql = deleteMatch![1]!
      .replaceAll('${ELIGIBLE_FILTER}', eligibleFilter)
      .replaceAll('${PRUNE_CHUNK_SIZE}', '500')
      .replace(/;$/, '');

    const res = await db.batch([db.prepare(rollupSql), db.prepare(deleteSql)]);
    expect(res[1]?.meta?.changes).toBe(2);

    const rollup = await db
      .prepare('SELECT * FROM daily_queue_rollups WHERE queue_id = ?')
      .bind('q_sh')
      .first<{
        served_count: number;
        cancelled_count: number;
        no_show_count: number;
        en_route_count: number;
        ordered_ticket_count: number;
        empty_ticket_count: number;
        total_sales_minor: number;
        total_wait_sec: number;
        wait_samples: number;
        total_service_sec: number;
        service_samples: number;
      }>();
    expect(rollup).toMatchObject({
      served_count: 1,
      cancelled_count: 1,
      no_show_count: 1,
      en_route_count: 1,
      ordered_ticket_count: 1,
      empty_ticket_count: 0,
      total_sales_minor: 2200,
      total_wait_sec: 60,
      wait_samples: 1,
      total_service_sec: 120,
      service_samples: 1,
    });
  });
});
