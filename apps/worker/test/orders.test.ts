import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  CatalogCategory,
  CatalogItem,
  GuestTicketStateResponse,
  MainQueue,
  PublicCatalogResponse,
  PublicQueueLookupResponse,
  QueueDeltaEvent,
  Store,
  TicketMutationResponse,
} from '@qalart/shared';
import { createWorkerHandler, type FcmDispatcher, type JwksDocument } from '../src/index.js';
import type { FcmNotificationInput } from '../src/fcm.js';
import type { WorkerEnv } from '../src/types.js';

const PROJECT_ID = 'queue-alert-flutter-test';
const PUBLIC_BASE_URL = 'https://api.example.test';
const HMAC_PRIMARY = 'worker-orders-hmac-secret-key-32-chars';
const KID = 'orders-rsa-key-1';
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

async function signJwt(sub: string, privateKey: CryptoKey): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = toBase64Url(encoder.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: KID })));
  const body = toBase64Url(
    encoder.encode(
      JSON.stringify({
        iss: `https://securetoken.google.com/${PROJECT_ID}`,
        aud: PROJECT_ID,
        sub,
        name: `Store ${sub}`,
        email: `${sub}@example.test`,
        iat: nowSec - 10,
        exp: nowSec + 3600,
      }),
    ),
  );
  const input = `${header}.${body}`;
  const sig = new Uint8Array(
    await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, encoder.encode(input)),
  );
  return `${input}.${toBase64Url(sig)}`;
}

async function execMigration(db: D1Database, filename: string): Promise<void> {
  const sql = readFileSync(resolve(__dirname, '../migrations', filename), 'utf8');
  const statements = sql
    .split(/;\s*(?:\r?\n|$)/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !s.split(/\r?\n/).every((l) => l.trim().startsWith('--') || !l.trim()));
  for (const stmt of statements) {
    await db.prepare(stmt).run();
  }
}

describe('Worker Product Menu Mode, POS Orders & Change Requests (Ticket #23)', () => {
  let mf: Miniflare;
  let db: D1Database;
  let privateKey: CryptoKey;
  let handler: ExportedHandler<WorkerEnv>;
  let env: WorkerEnv;
  let dispatchedEvents: QueueDeltaEvent[];
  let sentPushes: FcmNotificationInput[];

  async function api(
    path: string,
    init: { method?: string; token?: string; body?: unknown } = {},
  ): Promise<Response> {
    const headers: Record<string, string> = {};
    if (init.token) headers.Authorization = `Bearer ${init.token}`;
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';
    return handler.fetch!(
      new Request(`${PUBLIC_BASE_URL}${path}`, {
        method: init.method ?? 'GET',
        headers,
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      }) as Parameters<NonNullable<ExportedHandler<WorkerEnv>['fetch']>>[0],
      env,
      {
        waitUntil(promise: Promise<unknown>) {
          void promise;
        },
        passThroughOnException() {
          // noop
        },
      } as ExecutionContext,
    );
  }

  async function seedStoreAndCatalog(opToken: string) {
    // Bootstrap store + switch to Product Menu Mode
    const storeRes = await api('/api/store/me', {
      method: 'PATCH',
      token: opToken,
      body: { queueMode: 'product_menu', allowJoinWithoutOrdering: false },
    });
    expect(storeRes.status).toBe(200);
    const store = (await storeRes.json()) as Store;

    const catRes = await api('/api/catalog/categories', {
      method: 'POST',
      token: opToken,
      body: { name: 'Drinks' },
    });
    expect(catRes.status).toBe(201);
    const category = (await catRes.json()) as CatalogCategory;

    // Untracked item with variants
    const coffeeRes = await api('/api/catalog/items', {
      method: 'POST',
      token: opToken,
      body: {
        categoryId: category.id,
        name: 'Specialty Latte',
        price: 4.5,
        costPrice: 1.2,
        trackStock: false,
        variants: [
          { id: 'v_sm', label: 'Small', price: 4.5 },
          { id: 'v_lg', label: 'Large', price: 6.25 },
        ],
      },
    });
    expect(coffeeRes.status).toBe(201);
    const coffee = (await coffeeRes.json()) as CatalogItem;

    // Stock-tracked item (stock = 3)
    const pastryRes = await api('/api/catalog/items', {
      method: 'POST',
      token: opToken,
      body: {
        categoryId: category.id,
        name: 'Almond Croissant',
        price: 3.75,
        costPrice: 1.0,
        trackStock: true,
        stock: 3,
      },
    });
    expect(pastryRes.status).toBe(201);
    const pastry = (await pastryRes.json()) as CatalogItem;

    // Out-of-stock tracked item (stock = 0)
    const muffinRes = await api('/api/catalog/items', {
      method: 'POST',
      token: opToken,
      body: {
        categoryId: category.id,
        name: 'Sold Out Muffin',
        price: 2.5,
        trackStock: true,
        stock: 0,
      },
    });
    expect(muffinRes.status).toBe(201);
    const muffin = (await muffinRes.json()) as CatalogItem;

    const queueRes = await api('/api/queues', {
      method: 'POST',
      token: opToken,
      body: { name: 'Main Bar' },
    });
    expect(queueRes.status).toBe(201);
    const queue = (await queueRes.json()) as MainQueue;

    return { store, category, coffee, pastry, muffin, queue };
  }

  beforeAll(async () => {
    const keys = await createRsaKeyMaterial();
    privateKey = keys.privateKey;
    dispatchedEvents = [];
    sentPushes = [];

    const mockFcm: FcmDispatcher = {
      async sendOne(input) {
        sentPushes.push(input);
        return { ok: true, status: 200, attempts: 1 };
      },
      async sendBatch(inputs) {
        sentPushes.push(...inputs);
        return { skippedBulkGuard: false, sent: inputs.length, failed: 0, pruned: 0 };
      },
    };

    handler = createWorkerHandler({
      fetchJwks: async () => ({ jwks: keys.jwks, maxAgeSeconds: 3600 }),
      dispatchEvent: async (evt) => {
        dispatchedEvents.push(evt);
      },
      fcmDispatcher: mockFcm,
    });

    mf = new Miniflare({
      modules: true,
      script: 'export default { fetch() { return new Response("ok"); } }',
      d1Databases: { DB: 'qalart-orders-test-db' },
    });
    db = await mf.getD1Database('DB');
    for (const file of [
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
    ]) {
      await execMigration(db, file);
    }

    env = {
      DB: db,
      PUBLIC_BASE_URL,
      FIREBASE_PROJECT_ID: PROJECT_ID,
      HMAC_SECRET: HMAC_PRIMARY,
    };
  });

  beforeEach(async () => {
    dispatchedEvents = [];
    sentPushes = [];
    await db.prepare('DELETE FROM queue_bans').run();
    await db.prepare('DELETE FROM tickets').run();
    await db.prepare('DELETE FROM sub_queues').run();
    await db.prepare('DELETE FROM queues').run();
    await db.prepare('DELETE FROM catalog_price_history').run();
    await db.prepare('DELETE FROM catalog_items').run();
    await db.prepare('DELETE FROM catalog_categories').run();
    await db.prepare('DELETE FROM operator_devices').run();
    await db.prepare('DELETE FROM stores').run();
  });

  afterAll(async () => {
    await mf.dispose();
  });

  it('exposes queueMode & allowJoinWithoutOrdering in v_public_stores and keeps private fields hidden', async () => {
    const opToken = await signJwt('op_store_1', privateKey);
    const { queue } = await seedStoreAndCatalog(opToken);

    const lookupRes = await api(`/api/public/queues/lookup?code=${queue.code}`);
    expect(lookupRes.status).toBe(200);
    const lookup = (await lookupRes.json()) as PublicQueueLookupResponse;
    expect(lookup.store?.queueMode).toBe('product_menu');
    expect(lookup.store?.allowJoinWithoutOrdering).toBe(false);
    expect(lookup.store).not.toHaveProperty('ownerUid');
    expect(lookup.store).not.toHaveProperty('phone');
    expect(lookup.store).not.toHaveProperty('printerIp');

    // Privacy-safe public catalog lookup by queue code (zero ownerUid, zero costPrice)
    const catRes = await api(`/api/public/queues/${queue.code}/catalog`);
    expect(catRes.status).toBe(200);
    const pubCatalog = (await catRes.json()) as PublicCatalogResponse;
    expect(pubCatalog.operatorId).toBe(queue.code);
    expect(pubCatalog.items.length).toBe(3);
    for (const item of pubCatalog.items) {
      expect(item).not.toHaveProperty('costPrice');
    }
  });

  it('enforces Product Menu Mode empty-order policy and ignores client-tampered prices on join', async () => {
    const opToken = await signJwt('op_join_1', privateKey);
    const { queue, coffee, pastry, muffin } = await seedStoreAndCatalog(opToken);

    // 1. Empty join blocked when Product Menu Mode ON + allowJoinWithoutOrdering = false
    const blockedRes = await api('/api/public/queues/join', {
      method: 'POST',
      body: { code: queue.code, guestDeviceId: 'guest_dev_001', orderItems: [] },
    });
    expect(blockedRes.status).toBe(400);

    // 2. Out-of-stock tracked item rejected with 409
    const oosRes = await api('/api/public/queues/join', {
      method: 'POST',
      body: {
        code: queue.code,
        guestDeviceId: 'guest_dev_001',
        orderItems: [{ itemId: muffin.id, qty: 1 }],
      },
    });
    expect(oosRes.status).toBe(409);

    // 3. Valid order with TAMPERED client prices + over-stock qty (5 vs stock 3)
    const joinRes = await api('/api/public/queues/join', {
      method: 'POST',
      body: {
        code: queue.code,
        guestDeviceId: 'guest_dev_001',
        guestName: 'Nadia',
        orderItems: [
          // Client attempts to spoof price to $0.01 for Large Latte (real price $6.25 = 625)
          { itemId: coffee.id, variantId: 'v_lg', qty: 2, price: 0.01, unitPriceMinor: 1 },
          // Client requests 5 croissants when stock is 3 -> clamped to 3 ($3.75 = 375 each -> 1125)
          { itemId: pastry.id, qty: 5, price: 0.01 },
        ],
      },
    });
    expect(joinRes.status).toBe(201);
    const joined = (await joinRes.json()) as GuestTicketStateResponse;

    expect(joined.ticket.orderItems).toHaveLength(2);
    expect(joined.ticket.orderItems?.[0]).toMatchObject({
      itemId: coffee.id,
      variantId: 'v_lg',
      variantLabel: 'Large',
      qty: 2,
      unitPriceMinor: 625,
      lineTotalMinor: 1250,
    });
    expect(joined.ticket.orderItems?.[1]).toMatchObject({
      itemId: pastry.id,
      qty: 3,
      unitPriceMinor: 375,
      lineTotalMinor: 1125,
    });
    // Authoritative total = 1250 + 1125 = 2375
    expect(joined.ticket.orderTotalMinor).toBe(2375);

    // 4. Enable allowJoinWithoutOrdering -> empty join succeeds cleanly
    await api('/api/store/me', {
      method: 'PATCH',
      token: opToken,
      body: { allowJoinWithoutOrdering: true },
    });
    const emptyOk = await api('/api/public/queues/join', {
      method: 'POST',
      body: { code: queue.code, guestDeviceId: 'guest_dev_002' },
    });
    expect(emptyOk.status).toBe(201);
    const emptyJoined = (await emptyOk.json()) as GuestTicketStateResponse;
    expect(emptyJoined.ticket.orderTotalMinor).toBe(0);
    expect(emptyJoined.ticket.orderItems).toEqual([]);
  });

  it('allows Operator POS order updates and atomically decrements tracked stock once on completion', async () => {
    const opToken = await signJwt('op_pos_1', privateKey);
    const otherOpToken = await signJwt('op_intruder', privateKey);
    const { queue, coffee, pastry } = await seedStoreAndCatalog(opToken);

    const joinRes = await api('/api/public/queues/join', {
      method: 'POST',
      body: {
        code: queue.code,
        guestDeviceId: 'guest_pos_001',
        orderItems: [{ itemId: coffee.id, variantId: 'v_sm', qty: 1 }],
      },
    });
    expect(joinRes.status).toBe(201);
    const joined = (await joinRes.json()) as GuestTicketStateResponse;

    // Cross-operator update blocked
    const forbidden = await api(`/api/queues/${queue.id}/tickets/${joined.ticket.id}/order`, {
      method: 'PUT',
      token: otherOpToken,
      body: { items: [{ itemId: coffee.id, qty: 1 }] },
    });
    expect(forbidden.status).toBe(404);

    // Operator updates order (untracked coffee + tracked pastry qty 2), ignoring tampered price
    dispatchedEvents = [];
    const updateRes = await api(`/api/queues/${queue.id}/tickets/${joined.ticket.id}/order`, {
      method: 'PUT',
      token: opToken,
      body: {
        items: [
          { itemId: coffee.id, variantId: 'v_lg', qty: 1, price: 0.01 },
          { itemId: pastry.id, qty: 2, unitPriceMinor: 1 },
        ],
      },
    });
    expect(updateRes.status).toBe(200);
    const updated = (await updateRes.json()) as TicketMutationResponse;
    expect(updated.ticket.orderTotalMinor).toBe(625 + 750);
    expect(dispatchedEvents.some((e) => e.type === 'ticket_updated')).toBe(true);

    // Complete ticket -> pastry stock drops 3 -> 1, coffee remains untracked (null)
    const compRes = await api(`/api/queues/${queue.id}/tickets/${joined.ticket.id}/complete`, {
      method: 'POST',
      token: opToken,
    });
    expect(compRes.status).toBe(200);

    const pastryRow1 = await db
      .prepare('SELECT stock, track_stock FROM catalog_items WHERE id = ?')
      .bind(pastry.id)
      .first<{ stock: number; track_stock: number }>();
    const coffeeRow1 = await db
      .prepare('SELECT stock, track_stock FROM catalog_items WHERE id = ?')
      .bind(coffee.id)
      .first<{ stock: number | null; track_stock: number }>();
    expect(pastryRow1).toEqual({ stock: 1, track_stock: 1 });
    expect(coffeeRow1).toEqual({ stock: null, track_stock: 0 });

    // Replayed completion returns 409 and MUST NOT double-decrement stock
    const replayRes = await api(`/api/queues/${queue.id}/tickets/${joined.ticket.id}/complete`, {
      method: 'POST',
      token: opToken,
    });
    expect(replayRes.status).toBe(409);

    const pastryRow2 = await db
      .prepare('SELECT stock FROM catalog_items WHERE id = ?')
      .bind(pastry.id)
      .first<{ stock: number }>();
    expect(pastryRow2?.stock).toBe(1);

    // Updating order on completed ticket blocked with 409
    const closedUpdate = await api(`/api/queues/${queue.id}/tickets/${joined.ticket.id}/order`, {
      method: 'PUT',
      token: opToken,
      body: { items: [{ itemId: coffee.id, qty: 1 }] },
    });
    expect(closedUpdate.status).toBe(409);
  });

  it('handles Guest Change Requests without overwriting order_json, alerts Operator via SSE+FCM, and supports Approve/Decline', async () => {
    const opToken = await signJwt('op_chg_1', privateKey);
    const { queue, coffee, pastry } = await seedStoreAndCatalog(opToken);

    // Register Operator device for FCM alerts
    const devRes = await api('/api/operator/devices', {
      method: 'POST',
      token: opToken,
      body: {
        deviceId: 'op_dev_001',
        callerIdentity: 'Bar 1',
        fcmToken: 'fcm_op_token_placeholder_1234567890',
        locale: 'en',
      },
    });
    expect(devRes.status).toBe(200);

    // Guest joins with 1 Small Latte ($4.50 = 450)
    const joinRes = await api('/api/public/queues/join', {
      method: 'POST',
      body: {
        code: queue.code,
        guestDeviceId: 'guest_chg_001',
        orderItems: [{ itemId: coffee.id, variantId: 'v_sm', qty: 1 }],
      },
    });
    expect(joinRes.status).toBe(201);
    const joined = (await joinRes.json()) as GuestTicketStateResponse;

    // Save guest FCM token so Guest receives resolution push
    await api(`/api/tickets/${joined.ticket.id}/alert-prefs`, {
      method: 'PATCH',
      token: joined.ticketToken,
      body: { fcmToken: 'fcm_guest_token_placeholder_987654321' },
    });

    // Guest submits Change Request: 2 Large Lattes + 1 Croissant (spoofed price ignored!)
    dispatchedEvents = [];
    sentPushes = [];
    const reqRes = await api(`/api/tickets/${joined.ticket.id}/change-request`, {
      method: 'POST',
      token: joined.ticketToken,
      body: {
        items: [
          { itemId: coffee.id, variantId: 'v_lg', qty: 2, price: 0.01 },
          { itemId: pastry.id, qty: 1, unitPriceMinor: 5 },
        ],
      },
    });
    expect(reqRes.status).toBe(200);
    const afterReq = (await reqRes.json()) as GuestTicketStateResponse;
    // Active confirmed order MUST remain untouched!
    expect(afterReq.ticket.orderTotalMinor).toBe(450);
    expect(afterReq.ticket.orderItems).toHaveLength(1);
    expect(afterReq.ticket.pendingChange?.totalMinor).toBe(1250 + 375);
    expect(dispatchedEvents.some((e) => e.type === 'change_request_submitted')).toBe(true);
    expect(sentPushes.some((p) => p.type === 'operator_alert')).toBe(true);

    // Operator declines -> clears pendingChange, keeps original order_json intact
    dispatchedEvents = [];
    sentPushes = [];
    const declineRes = await api(
      `/api/queues/${queue.id}/tickets/${joined.ticket.id}/change-request/decline`,
      { method: 'POST', token: opToken },
    );
    expect(declineRes.status).toBe(200);
    const declined = (await declineRes.json()) as TicketMutationResponse;
    expect(declined.ticket.pendingChange).toBeNull();
    expect(declined.ticket.orderTotalMinor).toBe(450);
    expect(dispatchedEvents.some((e) => e.type === 'change_request_resolved')).toBe(true);
    expect(
      sentPushes.some((p) => p.type === 'change_request_resolved' && p.decision === 'declined'),
    ).toBe(true);

    // Replaying decline returns 409
    const declineAgain = await api(
      `/api/queues/${queue.id}/tickets/${joined.ticket.id}/change-request/decline`,
      { method: 'POST', token: opToken },
    );
    expect(declineAgain.status).toBe(409);

    // Guest submits another Change Request, then Operator approves -> promotes into order_json!
    await api(`/api/tickets/${joined.ticket.id}/change-request`, {
      method: 'POST',
      token: joined.ticketToken,
      body: { items: [{ itemId: coffee.id, variantId: 'v_lg', qty: 2 }] },
    });
    dispatchedEvents = [];
    sentPushes = [];
    const approveRes = await api(
      `/api/queues/${queue.id}/tickets/${joined.ticket.id}/change-request/approve`,
      { method: 'POST', token: opToken },
    );
    expect(approveRes.status).toBe(200);
    const approved = (await approveRes.json()) as TicketMutationResponse;
    expect(approved.ticket.pendingChange).toBeNull();
    expect(approved.ticket.orderTotalMinor).toBe(1250);
    expect(approved.ticket.orderItems?.[0]).toMatchObject({ variantId: 'v_lg', qty: 2 });
    expect(dispatchedEvents.some((e) => e.type === 'change_request_resolved')).toBe(true);
    expect(
      sentPushes.some((p) => p.type === 'change_request_resolved' && p.decision === 'approved'),
    ).toBe(true);

    // Call ticket -> Change Request blocked (409) once called!
    await api(`/api/queues/${queue.id}/tickets/${joined.ticket.id}/call`, {
      method: 'POST',
      token: opToken,
    });
    const lateReq = await api(`/api/tickets/${joined.ticket.id}/change-request`, {
      method: 'POST',
      token: joined.ticketToken,
      body: { items: [{ itemId: pastry.id, qty: 1 }] },
    });
    expect(lateReq.status).toBe(409);
  });

  it('rejects banned guest Change Requests, supports guest cancellation, 1-char variant IDs, PUT /order clearing pendingChange, and concurrent approve conflict', async () => {
    const opToken = await signJwt('op_edges_1', privateKey);
    const { queue, category, coffee, pastry } = await seedStoreAndCatalog(opToken);

    // Item with 1-char and 2-char variant IDs ("S", "M", "lg")
    const teaRes = await api('/api/catalog/items', {
      method: 'POST',
      token: opToken,
      body: {
        categoryId: category.id,
        name: 'Matcha Tea',
        price: 3.5,
        trackStock: false,
        variants: [
          { id: 'S', label: 'Small', price: 3.5 },
          { id: 'M', label: 'Medium', price: 4.5 },
          { id: 'lg', label: 'Large', price: 5.5 },
        ],
      },
    });
    expect(teaRes.status).toBe(201);
    const tea = (await teaRes.json()) as CatalogItem;

    // 1. Order a 1-char variant ID ("S") end-to-end
    const joinRes = await api('/api/public/queues/join', {
      method: 'POST',
      body: {
        code: queue.code,
        guestDeviceId: 'guest_edge_001',
        orderItems: [{ itemId: tea.id, variantId: 'S', qty: 2 }],
      },
    });
    expect(joinRes.status).toBe(201);
    const joined = (await joinRes.json()) as GuestTicketStateResponse;
    expect(joined.ticket.orderItems?.[0]).toMatchObject({
      itemId: tea.id,
      variantId: 'S',
      variantLabel: 'Small',
      qty: 2,
      unitPriceMinor: 350,
      lineTotalMinor: 700,
    });
    expect(joined.ticket.orderTotalMinor).toBe(700);

    // 2. Guest submits a Change Request and then cancels it via DELETE
    const submitRes = await api(`/api/tickets/${joined.ticket.id}/change-request`, {
      method: 'POST',
      token: joined.ticketToken,
      body: { items: [{ itemId: coffee.id, variantId: 'v_lg', qty: 1 }] },
    });
    expect(submitRes.status).toBe(200);

    dispatchedEvents = [];
    const cancelRes = await api(`/api/tickets/${joined.ticket.id}/change-request`, {
      method: 'DELETE',
      token: joined.ticketToken,
    });
    expect(cancelRes.status).toBe(200);
    const cancelled = (await cancelRes.json()) as GuestTicketStateResponse;
    expect(cancelled.ticket.pendingChange).toBeNull();
    expect(
      dispatchedEvents.some(
        (e) =>
          e.type === 'change_request_resolved' &&
          (e.payload as { decision?: string } | undefined)?.decision === 'cancelled',
      ),
    ).toBe(true);

    // 3. Operator PUT /order clears any stale pending Change Request (F4)
    await api(`/api/tickets/${joined.ticket.id}/change-request`, {
      method: 'POST',
      token: joined.ticketToken,
      body: { items: [{ itemId: pastry.id, qty: 2 }] },
    });
    const putOrderRes = await api(`/api/queues/${queue.id}/tickets/${joined.ticket.id}/order`, {
      method: 'PUT',
      token: opToken,
      body: { items: [{ itemId: coffee.id, variantId: 'v_sm', qty: 1 }] },
    });
    expect(putOrderRes.status).toBe(200);
    const afterPut = (await putOrderRes.json()) as TicketMutationResponse;
    expect(afterPut.ticket.pendingChange).toBeNull();
    expect(afterPut.ticket.orderTotalMinor).toBe(450);

    // 4. Concurrent guest resubmission conflict (409) on approve (F1)
    await api(`/api/tickets/${joined.ticket.id}/change-request`, {
      method: 'POST',
      token: joined.ticketToken,
      body: { items: [{ itemId: pastry.id, qty: 1 }] },
    });
    // Intercept the atomic batch() update to simulate a concurrent resubmission changing
    // pending_change_json between the initial SELECT and the batch UPDATE.
    const realPrepare = db.prepare.bind(db);
    let injected = false;
    const origDb = env.DB;
    const raceDb = new Proxy(origDb, {
      get(target, prop) {
        if (prop === 'batch') {
          return async (stmts: D1PreparedStatement[]) => {
            if (!injected) {
              injected = true;
              await realPrepare(
                'UPDATE tickets SET pending_change_json = ? WHERE id = ?',
              )
                .bind(
                  JSON.stringify({
                    items: [
                      {
                        itemId: coffee.id,
                        variantId: 'v_lg',
                        variantLabel: 'Large',
                        name: coffee.name,
                        foodArt: null,
                        imagePath: null,
                        qty: 3,
                        unitPriceMinor: 625,
                        lineTotalMinor: 1875,
                      },
                    ],
                    totalMinor: 1875,
                    submittedAtMs: Date.now() + 1,
                  }),
                  joined.ticket.id,
                )
                .run();
            }
            return target.batch(stmts);
          };
        }
        const value = Reflect.get(target, prop);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    env.DB = raceDb as D1Database;
    try {
      const conflictApprove = await api(
        `/api/queues/${queue.id}/tickets/${joined.ticket.id}/change-request/approve`,
        { method: 'POST', token: opToken },
      );
      expect(conflictApprove.status).toBe(409);
    } finally {
      env.DB = origDb;
    }

    // 5. Banned guest submitting a Change Request -> 403
    await db
      .prepare(
        'INSERT INTO queue_bans (queue_id, guest_device_id, reason, created_at) VALUES (?, ?, ?, ?)',
      )
      .bind(queue.id, 'guest_edge_001', 'test ban', Date.now())
      .run();
    const bannedSubmit = await api(`/api/tickets/${joined.ticket.id}/change-request`, {
      method: 'POST',
      token: joined.ticketToken,
      body: { items: [{ itemId: coffee.id, variantId: 'v_sm', qty: 1 }] },
    });
    expect(bannedSubmit.status).toBe(403);
    const bannedCancel = await api(`/api/tickets/${joined.ticket.id}/change-request`, {
      method: 'DELETE',
      token: joined.ticketToken,
    });
    expect(bannedCancel.status).toBe(403);
  });

  it('falls back to the base item price when a variant has price 0', async () => {
    const opToken = await signJwt('op_var_zero', privateKey);
    const { category, queue } = await seedStoreAndCatalog(opToken);

    const pizzaRes = await api('/api/catalog/items', {
      method: 'POST',
      token: opToken,
      body: {
        categoryId: category.id,
        name: 'House Pizza',
        price: 1.0,
        costPrice: 0.5,
        trackStock: false,
        variants: [
          { id: 'v_m', label: 'M', price: 0 },
          { id: 'v_xl', label: 'XL', price: 2.5 },
        ],
      },
    });
    expect(pizzaRes.status).toBe(201);
    const pizza = (await pizzaRes.json()) as CatalogItem;

    // Guest joins with variant priced at 0 -> inherits base $1.00 (100 minor units)
    const joinRes = await api('/api/public/queues/join', {
      method: 'POST',
      body: {
        code: queue.code,
        guestDeviceId: 'guest_var_zero_1',
        orderItems: [
          { itemId: pizza.id, variantId: 'v_m', qty: 2 },
          { itemId: pizza.id, variantId: 'v_xl', qty: 1 },
        ],
      },
    });
    expect(joinRes.status).toBe(201);
    const joined = (await joinRes.json()) as GuestTicketStateResponse;
    expect(joined.ticket.orderItems).toHaveLength(2);
    expect(joined.ticket.orderItems?.[0]?.unitPriceMinor).toBe(100);
    expect(joined.ticket.orderItems?.[0]?.lineTotalMinor).toBe(200);
    expect(joined.ticket.orderItems?.[1]?.unitPriceMinor).toBe(250);
    expect(joined.ticket.orderTotalMinor).toBe(450);
  });

  it('freezes order unitCostMinor, order_cost_minor, and costed_sales_minor across joins, edits, change requests, and uncosted items (V1-V6)', async () => {
    const opToken = await signJwt('op_cogs_v1_v6', privateKey);
    const { category, queue } = await seedStoreAndCatalog(opToken);

    const itemRes = await api('/api/catalog/items', {
      method: 'POST',
      token: opToken,
      body: {
        categoryId: category.id,
        name: 'Signature Roast',
        price: 10,
        costPrice: 3,
        trackStock: false,
      },
    });
    expect(itemRes.status).toBe(201);
    const roast = (await itemRes.json()) as CatalogItem;

    const uncostedRes = await api('/api/catalog/items', {
      method: 'POST',
      token: opToken,
      body: {
        categoryId: category.id,
        name: 'Filtered Water',
        price: 2,
        costPrice: null,
        trackStock: false,
      },
    });
    expect(uncostedRes.status).toBe(201);
    const water = (await uncostedRes.json()) as CatalogItem;

    // V1: Item price 10 / cost 3; guest joins with qty 2 -> DB 600 / 2000, raw unitCostMinor 300
    const joinRes = await api('/api/public/queues/join', {
      method: 'POST',
      body: {
        code: queue.code,
        guestDeviceId: 'guest_cogs_1',
        orderItems: [{ itemId: roast.id, qty: 2 }],
      },
    });
    expect(joinRes.status).toBe(201);
    const joinBody = (await joinRes.json()) as GuestTicketStateResponse;
    expect(JSON.stringify(joinBody).includes('unitCostMinor')).toBe(false);

    const rowAfterJoin = await db
      .prepare('SELECT order_json, order_total, order_cost_minor, costed_sales_minor FROM tickets WHERE id = ?')
      .bind(joinBody.ticket.id)
      .first<{
        order_json: string | null;
        order_total: number;
        order_cost_minor: number | null;
        costed_sales_minor: number;
      }>();
    expect(rowAfterJoin?.order_total).toBe(2000);
    expect(rowAfterJoin?.order_cost_minor).toBe(600);
    expect(rowAfterJoin?.costed_sales_minor).toBe(2000);
    const rawJoinItems = JSON.parse(rowAfterJoin?.order_json ?? '[]') as Array<Record<string, unknown>>;
    expect(rawJoinItems[0]?.unitCostMinor).toBe(300);

    // V2: Edit cost_price to 5; PUT .../order same items -> DB 1000 / 2000
    const editCost5 = await api(`/api/catalog/items/${roast.id}`, {
      method: 'PATCH',
      token: opToken,
      body: { costPrice: 5 },
    });
    expect(editCost5.status).toBe(200);

    const putCost5 = await api(`/api/queues/${queue.id}/tickets/${joinBody.ticket.id}/order`, {
      method: 'PUT',
      token: opToken,
      body: { items: [{ itemId: roast.id, qty: 2 }] },
    });
    expect(putCost5.status).toBe(200);
    const putCost5Body = (await putCost5.json()) as TicketMutationResponse;
    expect(JSON.stringify(putCost5Body).includes('unitCostMinor')).toBe(false);

    const rowAfterCost5 = await db
      .prepare('SELECT order_total, order_cost_minor, costed_sales_minor FROM tickets WHERE id = ?')
      .bind(joinBody.ticket.id)
      .first<{ order_total: number; order_cost_minor: number | null; costed_sales_minor: number }>();
    expect(rowAfterCost5?.order_total).toBe(2000);
    expect(rowAfterCost5?.order_cost_minor).toBe(1000);
    expect(rowAfterCost5?.costed_sales_minor).toBe(2000);

    // V2 cont.: Edit price to 12; PUT .../order same items -> order_total 2400, costed_sales_minor 2400
    const editPrice12 = await api(`/api/catalog/items/${roast.id}`, {
      method: 'PATCH',
      token: opToken,
      body: { price: 12 },
    });
    expect(editPrice12.status).toBe(200);

    const putPrice12 = await api(`/api/queues/${queue.id}/tickets/${joinBody.ticket.id}/order`, {
      method: 'PUT',
      token: opToken,
      body: { items: [{ itemId: roast.id, qty: 2 }] },
    });
    expect(putPrice12.status).toBe(200);
    const rowAfterPrice12 = await db
      .prepare('SELECT order_total, order_cost_minor, costed_sales_minor FROM tickets WHERE id = ?')
      .bind(joinBody.ticket.id)
      .first<{ order_total: number; order_cost_minor: number | null; costed_sales_minor: number }>();
    expect(rowAfterPrice12?.order_total).toBe(2400);
    expect(rowAfterPrice12?.order_cost_minor).toBe(1000);
    expect(rowAfterPrice12?.costed_sales_minor).toBe(2400);

    // V3 & V5: Guest submits change request; owner changes cost_price; owner approves
    // -> promoted order preserves submission-time unitCostMinor (500), and guest responses leak no unitCostMinor
    const submitRes = await api(`/api/tickets/${joinBody.ticket.id}/change-request`, {
      method: 'POST',
      token: joinBody.ticketToken,
      body: { items: [{ itemId: roast.id, qty: 3 }] },
    });
    expect(submitRes.status).toBe(200);
    const submitBody = (await submitRes.json()) as GuestTicketStateResponse;
    expect(JSON.stringify(submitBody).includes('unitCostMinor')).toBe(false);

    // Change cost_price to 7 AFTER guest submitted the change request
    const editCost7 = await api(`/api/catalog/items/${roast.id}`, {
      method: 'PATCH',
      token: opToken,
      body: { costPrice: 7 },
    });
    expect(editCost7.status).toBe(200);

    const approveRes = await api(
      `/api/queues/${queue.id}/tickets/${joinBody.ticket.id}/change-request/approve`,
      { method: 'POST', token: opToken },
    );
    expect(approveRes.status).toBe(200);
    const approveBody = (await approveRes.json()) as TicketMutationResponse;
    expect(JSON.stringify(approveBody).includes('unitCostMinor')).toBe(false);

    const rowAfterApprove = await db
      .prepare('SELECT order_json, order_total, order_cost_minor, costed_sales_minor FROM tickets WHERE id = ?')
      .bind(joinBody.ticket.id)
      .first<{
        order_json: string | null;
        order_total: number;
        order_cost_minor: number | null;
        costed_sales_minor: number;
      }>();
    expect(rowAfterApprove?.order_total).toBe(3600);
    expect(rowAfterApprove?.order_cost_minor).toBe(1500);
    expect(rowAfterApprove?.costed_sales_minor).toBe(3600);
    const rawPromotedItems = JSON.parse(rowAfterApprove?.order_json ?? '[]') as Array<Record<string, unknown>>;
    expect(rawPromotedItems[0]?.unitCostMinor).toBe(500);

    // V5: Guest GET ticket state contains NO unitCostMinor anywhere
    const guestGetRes = await api(`/api/tickets/${joinBody.ticket.id}/state`, {
      token: joinBody.ticketToken,
    });
    expect(guestGetRes.status).toBe(200);
    const guestGetBody = (await guestGetRes.json()) as GuestTicketStateResponse;
    expect(JSON.stringify(guestGetBody).includes('unitCostMinor')).toBe(false);

    // V4: Item with cost_price = null -> raw order_json[0].unitCostMinor === null, DB 0 / 0
    const uncostedJoinRes = await api('/api/public/queues/join', {
      method: 'POST',
      body: {
        code: queue.code,
        guestDeviceId: 'guest_cogs_null',
        orderItems: [{ itemId: water.id, qty: 2 }],
      },
    });
    expect(uncostedJoinRes.status).toBe(201);
    const uncostedJoinBody = (await uncostedJoinRes.json()) as GuestTicketStateResponse;
    expect(JSON.stringify(uncostedJoinBody).includes('unitCostMinor')).toBe(false);

    const rowUncosted = await db
      .prepare('SELECT order_json, order_total, order_cost_minor, costed_sales_minor FROM tickets WHERE id = ?')
      .bind(uncostedJoinBody.ticket.id)
      .first<{
        order_json: string | null;
        order_total: number;
        order_cost_minor: number | null;
        costed_sales_minor: number;
      }>();
    expect(rowUncosted?.order_total).toBe(400);
    expect(rowUncosted?.order_cost_minor).toBe(0);
    expect(rowUncosted?.costed_sales_minor).toBe(0);
    const rawUncostedItems = JSON.parse(rowUncosted?.order_json ?? '[]') as Array<Record<string, unknown>>;
    expect(rawUncostedItems[0]).toHaveProperty('unitCostMinor', null);

    // V6: Public catalog GET still returns NO cost_price / costPrice / unitCostMinor
    const pubCatRes = await api(`/api/public/queues/${queue.code}/catalog`);
    expect(pubCatRes.status).toBe(200);
    const pubCatText = JSON.stringify(await pubCatRes.json());
    expect(pubCatText.includes('cost_price')).toBe(false);
    expect(pubCatText.includes('costPrice')).toBe(false);
    expect(pubCatText.includes('unitCostMinor')).toBe(false);
  });
});
