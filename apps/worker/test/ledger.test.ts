import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  BurdensListResponse,
  CreateBurdenResponse,
  HubExportResponse,
  HubSummaryResponse,
  MainQueue,
  SubQueue,
} from '@qalart/shared';
import { createWorkerHandler, type JwksDocument } from '../src/index.js';
import type { WorkerEnv } from '../src/types.js';

const PROJECT_ID = 'queue-alert-flutter-test';
const PUBLIC_BASE_URL = 'https://api.example.test';
const HMAC_PRIMARY = 'worker-hmac-primary-secret-key-32-chars';
const KID = 'test-rsa-key-ledger-1';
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

describe('Operational Burdens, Stock Purchases, Presets, Hub & Export (Ticket #25)', () => {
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
      d1Databases: ['DB'],
    });
    db = await mf.getD1Database('DB');
    env = {
      DB: db,
      PUBLIC_BASE_URL,
      FIREBASE_PROJECT_ID: PROJECT_ID,
      HMAC_SECRET: HMAC_PRIMARY,
    };
    worker = createWorkerHandler({
      fetchJwks: async () => ({ jwks: rsa.jwks, maxAgeSeconds: 3600 }),
    });
    for (const sql of migrationFiles) {
      for (const stmt of runMigrationSql(sql)) {
        await db.prepare(stmt).run();
      }
    }
    ownerToken = await signJwt(userClaims('op_owner_1', 'owner1@qalart.test', 'Owner One'), rsa.privateKey);
    otherToken = await signJwt(userClaims('op_other_2', 'owner2@qalart.test', 'Owner Two'), rsa.privateKey);
  });

  afterAll(async () => {
    await mf.dispose();
  });

  beforeEach(async () => {
    const tables = [
      'burden_presets',
      'burdens',
      'burden_custom_categories',
      'team_invitations',
      'team_members',
      'teams',
      'queue_bans',
      'tickets',
      'sub_queues',
      'queues',
      'catalog_items',
      'catalog_categories',
      'operator_devices',
      'stores',
    ];
    for (const tbl of tables) {
      await db.prepare(`DELETE FROM ${tbl}`).run();
    }
    // Bootstrap both operator stores
    await req('/api/store/me', { method: 'GET' }, ownerToken);
    await req('/api/store/me', { method: 'GET' }, otherToken);
  });

  it('excludes monthly_goal_minor and owner_email from v_public_stores', async () => {
    await req(
      '/api/hub/goal',
      { method: 'PATCH', body: JSON.stringify({ monthlyGoalMinor: 250000 }) },
      ownerToken,
    );
    const cols = await db.prepare('PRAGMA table_info(v_public_stores)').all<{ name: string }>();
    const names = (cols.results ?? []).map((c) => c.name);
    expect(names).not.toContain('monthly_goal_minor');
    expect(names).not.toContain('owner_email');
    expect(names).not.toContain('owner_uid');
  });

  it('enforces atomic <= 10 custom burden category cap per operator and tenant isolation', async () => {
    for (let i = 1; i <= 10; i += 1) {
      const res = await req(
        '/api/ledger/custom-categories',
        { method: 'POST', body: JSON.stringify({ name: `Cat ${i}` }) },
        ownerToken,
      );
      expect(res.status).toBe(201);
    }
    const eleventh = await req(
      '/api/ledger/custom-categories',
      { method: 'POST', body: JSON.stringify({ name: 'Cat 11' }) },
      ownerToken,
    );
    expect(eleventh.status).toBe(409);

    // Other operator still has full 10 quota.
    const otherCat = await req(
      '/api/ledger/custom-categories',
      { method: 'POST', body: JSON.stringify({ name: 'Cat 1' }) },
      otherToken,
    );
    expect(otherCat.status).toBe(201);
  });

  it('atomically replenishes tracked catalog stock and suggests costPrice update without blind mutation', async () => {
    const catRes = await req(
      '/api/catalog/categories',
      { method: 'POST', body: JSON.stringify({ name: 'Beans' }) },
      ownerToken,
    );
    const cat = (await catRes.json()) as { id: string };

    const itemRes = await req(
      '/api/catalog/items',
      {
        method: 'POST',
        body: JSON.stringify({
          categoryId: cat.id,
          name: 'Espresso Pack',
          price: 10.0,
          costPrice: 4.0,
          trackStock: true,
          stock: 5,
        }),
      },
      ownerToken,
    );
    const item = (await itemRes.json()) as { id: string };

    // Cross-operator stock link must be rejected.
    const crossRes = await req(
      '/api/ledger/burdens',
      {
        method: 'POST',
        body: JSON.stringify({
          kind: 'stock_purchase',
          quantity: 2,
          unitPriceMinor: 500,
          catalogItemId: item.id,
          replenishStock: true,
        }),
      },
      otherToken,
    );
    expect(crossRes.status).toBe(404);

    // First stock purchase: replenish stock, do NOT blindly mutate cost_price.
    const purchase1Res = await req(
      '/api/ledger/burdens',
      {
        method: 'POST',
        body: JSON.stringify({
          kind: 'stock_purchase',
          title: 'Bean Restock',
          quantity: 10,
          unitPriceMinor: 450,
          catalogItemId: item.id,
          replenishStock: true,
          updateCostPrice: false,
          amountMinor: 999999, // Must be ignored/rejected? Validator rejects extra? Wait: check server computes qty * unitPriceMinor
        }),
      },
      ownerToken,
    );
    expect(purchase1Res.status).toBe(201);
    const p1 = (await purchase1Res.json()) as CreateBurdenResponse;
    expect(p1.burden.amountMinor).toBe(4500); // Server computed 10 * 450!
    expect(p1.replenishedStock).toEqual({ catalogItemId: item.id, newStock: 15 });
    expect(p1.updatedCostPrice).toBeNull();
    expect(p1.suggestedCostUpdate).toEqual({
      catalogItemId: item.id,
      itemName: 'Espresso Pack',
      currentCostPriceMinor: 400,
      suggestedCostPriceMinor: 450,
    });

    // Confirm catalog cost_price was NOT mutated.
    const check1 = await db
      .prepare('SELECT stock, cost_price FROM catalog_items WHERE id = ?')
      .bind(item.id)
      .first<{ stock: number; cost_price: number }>();
    expect(check1?.stock).toBe(15);
    expect(check1?.cost_price).toBe(4);

    // Second stock purchase WITH updateCostPrice = true updates cost_price in major units (4.75).
    const purchase2Res = await req(
      '/api/ledger/burdens',
      {
        method: 'POST',
        body: JSON.stringify({
          kind: 'stock_purchase',
          quantity: 4,
          unitPriceMinor: 475,
          catalogItemId: item.id,
          replenishStock: true,
          updateCostPrice: true,
        }),
      },
      ownerToken,
    );
    expect(purchase2Res.status).toBe(201);
    const p2 = (await purchase2Res.json()) as CreateBurdenResponse;
    expect(p2.replenishedStock?.newStock).toBe(19);
    expect(p2.updatedCostPrice?.newCostPriceMinor).toBe(475);

    const check2 = await db
      .prepare('SELECT stock, cost_price FROM catalog_items WHERE id = ?')
      .bind(item.id)
      .first<{ stock: number; cost_price: number }>();
    expect(check2?.stock).toBe(19);
    expect(check2?.cost_price).toBeCloseTo(4.75, 4);
  });

  it('handles confirmation-based monthly reminders without auto-logging or double-confirm', async () => {
    const presetRes = await req(
      '/api/ledger/presets',
      {
        method: 'POST',
        body: JSON.stringify({
          kind: 'operational',
          categoryKey: 'rent',
          title: 'Shop Rent',
          amountMinor: 150000,
          isFixedMonthly: true,
          dueDay: 1,
        }),
      },
      ownerToken,
    );
    expect(presetRes.status).toBe(201);
    const preset = (await presetRes.json()) as { id: string };

    // Listing burdens MUST show pending reminder and zero auto-logged burdens.
    const list1 = (await (await req('/api/ledger/burdens', { method: 'GET' }, ownerToken)).json()) as BurdensListResponse;
    expect(list1.burdens).toHaveLength(0);
    expect(list1.pendingReminders.map((p) => p.id)).toContain(preset.id);

    // Confirm once -> creates 1 burden row and clears pending reminder.
    const confirm1 = await req(`/api/ledger/presets/${preset.id}/confirm`, { method: 'POST' }, ownerToken);
    expect(confirm1.status).toBe(201);

    // Double-confirm in same month -> 409 Conflict!
    const confirm2 = await req(`/api/ledger/presets/${preset.id}/confirm`, { method: 'POST' }, ownerToken);
    expect(confirm2.status).toBe(409);

    const list2 = (await (await req('/api/ledger/burdens', { method: 'GET' }, ownerToken)).json()) as BurdensListResponse;
    expect(list2.burdens).toHaveLength(1);
    expect(list2.pendingReminders).toHaveLength(0);

    // Cross-operator cannot confirm/delete owner's preset.
    const crossConfirm = await req(`/api/ledger/presets/${preset.id}/confirm`, { method: 'POST' }, otherToken);
    expect(crossConfirm.status).toBe(404);
    const crossDel = await req(`/api/ledger/burdens/${list2.burdens[0]!.id}`, { method: 'DELETE' }, otherToken);
    expect(crossDel.status).toBe(404);
  });

  it('computes anti-double-counting Net Cash Profit, True AOV, Daily Fixed Overhead & Queue Ops accurately', async () => {
    // Fixed reference window: Dec 2026 (31 days).
    const baseMs = Date.UTC(2026, 11, 10, 10, 0, 0);
    const fromMs = Date.UTC(2026, 11, 1, 0, 0, 0);
    const toMs = Date.UTC(2026, 11, 31, 23, 59, 59);

    // Catalog item: price $10.00, cost $3.00 -> gross margin $7.00 per unit.
    const catRes = await req(
      '/api/catalog/categories',
      { method: 'POST', body: JSON.stringify({ name: 'Drinks' }) },
      ownerToken,
    );
    const cat = (await catRes.json()) as { id: string };
    const itemRes = await req(
      '/api/catalog/items',
      {
        method: 'POST',
        body: JSON.stringify({
          categoryId: cat.id,
          name: 'Latte',
          price: 10.0,
          costPrice: 3.0,
          trackStock: false,
        }),
      },
      ownerToken,
    );
    const item = (await itemRes.json()) as { id: string };

    // Create Main Queue + Sub-Queue
    const qRes = await req('/api/queues', { method: 'POST', body: JSON.stringify({ name: 'Coffee Line' }) }, ownerToken);
    const queue = (await qRes.json()) as MainQueue;
    const sqRes = await req(
      `/api/queues/${queue.id}/sub-queues`,
      { method: 'POST', body: JSON.stringify({ name: 'Table 1' }) },
      ownerToken,
    );
    const subQueue = (await sqRes.json()) as SubQueue;

    // Seed completed tickets directly for deterministic timestamps:
    // t1 (ordered): $20.00 (2x Latte), wait 120s, service 60s, Caller "Sara", Sub-Queue Table 1, hour 10 UTC.
    // t2 (ordered): $10.00 (1x Latte), wait 240s, service 120s, Caller "Ali", Sub-Queue Table 1, hour 10 UTC.
    // t3 (EMPTY completed): $0.00, wait 60s, service 30s, Caller "Sara", hour 14 UTC.
    // t4 (cancelled): hour 14 UTC.
    // t5 (en_route): hour 10 UTC.
    const order2 = JSON.stringify([
      {
        itemId: item.id,
        variantId: null,
        variantLabel: null,
        name: 'Latte',
        foodArt: 'coffee_cup',
        imagePath: null,
        qty: 2,
        unitPriceMinor: 1000,
        lineTotalMinor: 2000,
      },
    ]);
    const order1 = JSON.stringify([
      {
        itemId: item.id,
        variantId: null,
        variantLabel: null,
        name: 'Latte',
        foodArt: 'coffee_cup',
        imagePath: null,
        qty: 1,
        unitPriceMinor: 1000,
        lineTotalMinor: 1000,
      },
    ]);
    const insTicket = db.prepare(
      `INSERT INTO tickets (
        id, queue_id, sub_queue_id, ticket_seq, event_seq, code, status,
        guest_device_id, guest_name, locale, called_by_identity,
        order_json, order_total, created_at, called_at, completed_at, cancelled_at, sort_order
      ) VALUES (?, ?, ?, ?, 1, ?, ?, ?, '', 'en', ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    await db.batch([
      insTicket.bind('t1', queue.id, subQueue.id, 1, '#001', 'completed', 'dev_1', 'Sara', order2, 2000, baseMs, baseMs + 120_000, baseMs + 180_000, null, 1),
      insTicket.bind('t2', queue.id, subQueue.id, 2, '#002', 'completed', 'dev_2', 'Ali', order1, 1000, baseMs, baseMs + 240_000, baseMs + 360_000, null, 2),
      insTicket.bind('t3', queue.id, null, 3, '#003', 'completed', 'dev_3', 'Sara', null, 0, baseMs + 4 * 3_600_000, baseMs + 4 * 3_600_000 + 60_000, baseMs + 4 * 3_600_000 + 90_000, null, 3),
      insTicket.bind('t4', queue.id, null, 4, '#004', 'cancelled', 'dev_4', null, null, 0, baseMs + 4 * 3_600_000, null, null, baseMs + 4 * 3_600_000 + 30_000, 4),
      insTicket.bind('t5', queue.id, subQueue.id, 5, '#005', 'en_route', 'dev_5', 'Ali', null, 0, baseMs, baseMs + 60_000, null, null, 5),
      db.prepare('UPDATE tickets SET no_show_count = 1 WHERE id = ?').bind('t5'),
      // queue_bans must NOT inflate noShowCount (no double-counting with cancelledCount).
      db
        .prepare('INSERT INTO queue_bans (queue_id, guest_device_id, reason, created_at) VALUES (?, ?, ?, ?)')
        .bind(queue.id, 'dev_ban', 'no_show', baseMs),
    ]);

    // Log operational fixed monthly burden ($31.00 -> $1.00/day in 31-day December) + stock purchase ($5.00).
    await req(
      '/api/ledger/burdens',
      {
        method: 'POST',
        body: JSON.stringify({
          kind: 'operational',
          categoryKey: 'rent',
          title: 'Rent',
          amountMinor: 3100,
          isFixedMonthly: true,
          incurredAtMs: baseMs,
        }),
      },
      ownerToken,
    );
    await req(
      '/api/ledger/burdens',
      {
        method: 'POST',
        body: JSON.stringify({
          kind: 'stock_purchase',
          title: 'Cups',
          quantity: 5,
          unitPriceMinor: 100,
          incurredAtMs: baseMs,
        }),
      },
      ownerToken,
    );

    // Total Sales = 3000 ($30.00)
    // Operational Burdens = 3100 ($31.00), Stock Purchases = 500 ($5.00) -> Total Costs = 3600 ($36.00)
    // Net Cash Profit = 3000 - 3600 = -600 (-$6.00)  [MUST NOT subtract Product Gross Margin!]
    // Product Gross Margin = (1000 - 300) * 3 = 2100 ($21.00)
    // True AOV = 3000 / 2 ordered tickets = 1500 ($15.00)  [NOT 3000 / 3 = 1000!]
    // Daily Fixed Overhead = 3100 / 31 = 100 ($1.00/day)
    const sumRes = await req(`/api/hub/summary?from=${fromMs}&to=${toMs}`, { method: 'GET' }, ownerToken);
    expect(sumRes.status).toBe(200);
    const summary = (await sumRes.json()) as HubSummaryResponse;

    expect(summary.finance.totalSalesMinor).toBe(3000);
    expect(summary.finance.operationalBurdensMinor).toBe(3100);
    expect(summary.finance.stockPurchasesMinor).toBe(500);
    expect(summary.finance.totalCostsMinor).toBe(3600);
    expect(summary.finance.netCashProfitMinor).toBe(-600);
    expect(summary.finance.productGrossMarginMinor).toBe(2100);
    expect(summary.finance.marginCoverageRatio).toBe(1);
    expect(summary.finance.completedTicketCount).toBe(3);
    expect(summary.finance.orderedTicketCount).toBe(2);
    expect(summary.finance.emptyTicketCount).toBe(1);
    expect(summary.finance.trueAovMinor).toBe(1500);
    expect(summary.finance.daysInReferenceMonth).toBe(31);
    expect(summary.finance.dailyFixedOverheadMinor).toBe(100);

    // Queue Ops assertions
    expect(summary.queueOps.servedCount).toBe(3);
    expect(summary.queueOps.noShowCount).toBe(1);
    expect(summary.queueOps.cancelledCount).toBe(1);
    expect(summary.queueOps.enRouteCount).toBe(1);
    // Wait times: 120, 240, 60, 60 -> avg 120s
    expect(summary.queueOps.avgWaitSeconds).toBe(120);
    // Service times (completed): 60, 120, 30 -> avg 70s
    expect(summary.queueOps.avgServiceSeconds).toBe(70);
    expect(summary.queueOps.peakHours).toHaveLength(24);
    expect(summary.queueOps.peakHours[10]).toBe(3);
    expect(summary.queueOps.peakHours[14]).toBe(2);
    expect(summary.queueOps.subQueueDistribution[0]).toMatchObject({
      subQueueId: subQueue.id,
      name: 'Table 1',
      ticketCount: 3,
      servedCount: 2,
    });
    const sara = summary.queueOps.callerIdentityStats.find((c) => c.callerIdentity === 'Sara');
    const ali = summary.queueOps.callerIdentityStats.find((c) => c.callerIdentity === 'Ali');
    expect(sara).toMatchObject({ callerIdentity: 'Sara', calledCount: 2, servedCount: 2, avgServiceSeconds: 45 });
    expect(ali).toMatchObject({ callerIdentity: 'Ali', calledCount: 2, servedCount: 1, avgServiceSeconds: 120 });

    // Window cap > 12 months rejected with 400
    const badRange = await req(
      `/api/hub/summary?from=${fromMs}&to=${fromMs + 400 * 86_400_000}`,
      { method: 'GET' },
      ownerToken,
    );
    expect(badRange.status).toBe(400);

    // Export endpoint returns bounded dataset for owner and rejects > 12 months
    const expRes = await req(`/api/hub/export?from=${fromMs}&to=${toMs}`, { method: 'GET' }, ownerToken);
    expect(expRes.status).toBe(200);
    const expData = (await expRes.json()) as HubExportResponse;
    expect(expData.salesLedger).toHaveLength(3);
    expect(expData.burdensLedger).toHaveLength(2);
    expect(expData.truncated).toBe(false);

    // Other operator sees zero sales/burdens (tenant isolation)
    const otherSum = (await (
      await req(`/api/hub/summary?from=${fromMs}&to=${toMs}`, { method: 'GET' }, otherToken)
    ).json()) as HubSummaryResponse;
    expect(otherSum.finance.totalSalesMinor).toBe(0);
    expect(otherSum.finance.operationalBurdensMinor).toBe(0);
    expect(otherSum.queueOps.servedCount).toBe(0);
  });

  it('D1: handles 105 historical queues with constant bound params on summary and export', async () => {
    const baseMs = Date.UTC(2026, 11, 10, 12, 0, 0);
    const fromMs = Date.UTC(2026, 11, 1, 0, 0, 0);
    const toMs = Date.UTC(2026, 11, 31, 23, 59, 59);

    const stmts: D1PreparedStatement[] = [];
    for (let i = 1; i <= 105; i += 1) {
      const qId = `q_hist_${i}`;
      const code = `H${String(i).padStart(5, '0')}`;
      stmts.push(
        db
          .prepare(
            `INSERT INTO queues (
              id, operator_id, team_id, name, code, invite_token,
              status, capacity, version, next_ticket_seq, now_serving_seq, created_at, closed_at
            ) VALUES (?, ?, NULL, ?, ?, ?, 'closed', NULL, 1, 1, 0, ?, ?)`,
          )
          .bind(qId, 'op_owner_1', `Hist Queue ${i}`, code, `inv_hist_token_${String(i).padStart(4, '0')}`, baseMs - i * 1000, baseMs),
      );
    }
    stmts.push(
      db
        .prepare(
          `INSERT INTO tickets (
            id, queue_id, sub_queue_id, ticket_seq, event_seq, code, status,
            guest_device_id, guest_name, locale, called_by_identity,
            order_json, order_total, created_at, called_at, completed_at, cancelled_at, sort_order, no_show_count
          ) VALUES (?, ?, NULL, 1, 1, '#001', 'completed', 'dev_h1', 'Guest', 'en', 'Desk 1', NULL, 1500, ?, ?, ?, NULL, 1, 0)`,
        )
        .bind('t_hist_105', 'q_hist_105', baseMs, baseMs + 60_000, baseMs + 120_000),
    );
    await db.batch(stmts);

    const sumRes = await req(`/api/hub/summary?from=${fromMs}&to=${toMs}`, { method: 'GET' }, ownerToken);
    expect(sumRes.status).toBe(200);
    const summary = (await sumRes.json()) as HubSummaryResponse;
    expect(summary.finance.totalSalesMinor).toBe(1500);
    expect(summary.queueOps.servedCount).toBe(1);

    const expRes = await req(`/api/hub/export?from=${fromMs}&to=${toMs}`, { method: 'GET' }, ownerToken);
    expect(expRes.status).toBe(200);
    const exp = (await expRes.json()) as HubExportResponse;
    expect(exp.salesLedger).toHaveLength(1);
    expect(exp.truncated).toBe(false);
  });

  it('F1: computes multi-month daily fixed overhead as mean of each UTC month rate (100/day across 3 months)', async () => {
    const fromMs = Date.UTC(2026, 9, 1, 0, 0, 0); // Oct 1 2026
    const toMs = Date.UTC(2026, 11, 31, 23, 59, 59); // Dec 31 2026 (92 days)

    const entries = [
      { title: 'Oct Rent', amountMinor: 3100, incurredAtMs: Date.UTC(2026, 9, 5, 12, 0, 0) }, // 3100 / 31 = 100
      { title: 'Nov Rent', amountMinor: 3000, incurredAtMs: Date.UTC(2026, 10, 5, 12, 0, 0) }, // 3000 / 30 = 100
      { title: 'Dec Rent', amountMinor: 3100, incurredAtMs: Date.UTC(2026, 11, 5, 12, 0, 0) }, // 3100 / 31 = 100
    ];
    for (const e of entries) {
      const res = await req(
        '/api/ledger/burdens',
        {
          method: 'POST',
          body: JSON.stringify({
            kind: 'operational',
            categoryKey: 'rent',
            title: e.title,
            amountMinor: e.amountMinor,
            isFixedMonthly: true,
            incurredAtMs: e.incurredAtMs,
          }),
        },
        ownerToken,
      );
      expect(res.status).toBe(201);
    }

    const sumRes = await req(`/api/hub/summary?from=${fromMs}&to=${toMs}`, { method: 'GET' }, ownerToken);
    expect(sumRes.status).toBe(200);
    const summary = (await sumRes.json()) as HubSummaryResponse;
    expect(summary.finance.monthlyFixedBurdensMinor).toBe(9200);
    expect(summary.finance.dailyFixedOverheadMinor).toBe(100);
  });

  it('F2: move-to-back increments no_show_count without inflating cancelledCount', async () => {
    const nowMs = Date.now();
    const fromMs = nowMs - 86_400_000;
    const toMs = nowMs + 86_400_000;

    const qRes = await req('/api/queues', { method: 'POST', body: JSON.stringify({ name: 'NoShow Line' }) }, ownerToken);
    expect(qRes.status).toBe(201);
    const queue = (await qRes.json()) as MainQueue;

    const joinRes = await req(
      '/api/public/queues/join',
      {
        method: 'POST',
        body: JSON.stringify({ code: queue.code, guestDeviceId: 'guest_ns_1', guestName: 'Late Guest', locale: 'en' }),
      },
    );
    expect(joinRes.status).toBe(201);
    const joined = (await joinRes.json()) as { ticket: { id: string } };

    const callRes = await req(
      `/api/queues/${queue.id}/tickets/${joined.ticket.id}/call`,
      { method: 'POST', body: JSON.stringify({ callerIdentity: 'Counter A' }) },
      ownerToken,
    );
    expect(callRes.status).toBe(200);

    const backRes = await req(
      `/api/queues/${queue.id}/tickets/${joined.ticket.id}/move-to-back`,
      { method: 'POST' },
      ownerToken,
    );
    expect(backRes.status).toBe(200);

    const sumRes = await req(`/api/hub/summary?from=${fromMs}&to=${toMs}`, { method: 'GET' }, ownerToken);
    expect(sumRes.status).toBe(200);
    const summary = (await sumRes.json()) as HubSummaryResponse;
    expect(summary.queueOps.noShowCount).toBe(1);
    expect(summary.queueOps.cancelledCount).toBe(0);

    // Move to back again -> increments to 2
    const backRes2 = await req(
      `/api/queues/${queue.id}/tickets/${joined.ticket.id}/move-to-back`,
      { method: 'POST' },
      ownerToken,
    );
    expect(backRes2.status).toBe(200);

    const sum2 = (await (
      await req(`/api/hub/summary?from=${fromMs}&to=${toMs}`, { method: 'GET' }, ownerToken)
    ).json()) as HubSummaryResponse;
    expect(sum2.queueOps.noShowCount).toBe(2);
    expect(sum2.queueOps.cancelledCount).toBe(0);
  });

  it('F4: buckets peak hours using validated tzOffsetMinutes', async () => {
    const fromMs = Date.UTC(2026, 11, 1, 0, 0, 0);
    const toMs = Date.UTC(2026, 11, 31, 23, 59, 59);
    const createdAt = Date.UTC(2026, 11, 10, 22, 30, 0); // 22:30 UTC

    const qRes = await req('/api/queues', { method: 'POST', body: JSON.stringify({ name: 'TZ Line' }) }, ownerToken);
    const queue = (await qRes.json()) as MainQueue;
    await db
      .prepare(
        `INSERT INTO tickets (
          id, queue_id, sub_queue_id, ticket_seq, event_seq, code, status,
          guest_device_id, guest_name, locale, called_by_identity,
          order_json, order_total, created_at, called_at, completed_at, cancelled_at, sort_order
        ) VALUES ('t_tz_1', ?, NULL, 1, 1, '#001', 'waiting', 'dev_tz', 'TZ Guest', 'en', NULL, NULL, 0, ?, NULL, NULL, NULL, 1)`,
      )
      .bind(queue.id, createdAt)
      .run();

    // Default UTC -> hour 22
    const utcSum = (await (
      await req(`/api/hub/summary?from=${fromMs}&to=${toMs}`, { method: 'GET' }, ownerToken)
    ).json()) as HubSummaryResponse;
    expect(utcSum.queueOps.peakHours[22]).toBe(1);
    expect(utcSum.queueOps.tzOffsetMinutes).toBe(0);

    // UTC+3 (+180 min) -> 22:30 + 3:00 = 01:30 -> hour 1
    const plus3Sum = (await (
      await req(`/api/hub/summary?from=${fromMs}&to=${toMs}&tzOffsetMinutes=180`, { method: 'GET' }, ownerToken)
    ).json()) as HubSummaryResponse;
    expect(plus3Sum.queueOps.peakHours[1]).toBe(1);
    expect(plus3Sum.queueOps.peakHours[22]).toBe(0);
    expect(plus3Sum.queueOps.tzOffsetMinutes).toBe(180);

    // UTC-5 (-300 min) -> 22:30 - 5:00 = 17:30 -> hour 17
    const minus5Sum = (await (
      await req(`/api/hub/summary?from=${fromMs}&to=${toMs}&tzOffsetMinutes=-300`, { method: 'GET' }, ownerToken)
    ).json()) as HubSummaryResponse;
    expect(minus5Sum.queueOps.peakHours[17]).toBe(1);
    expect(minus5Sum.queueOps.tzOffsetMinutes).toBe(-300);

    // Out-of-range tzOffsetMinutes -> 400
    const badTz = await req(
      `/api/hub/summary?from=${fromMs}&to=${toMs}&tzOffsetMinutes=999`,
      { method: 'GET' },
      ownerToken,
    );
    expect(badTz.status).toBe(400);
  });

  it('rejects oversized UTF-8 JSON payloads by byte length rather than UTF-16 code units', async () => {
    // 6,000 emoji/Arabic 3-byte chars -> JS .length is ~6020 (<16384), UTF-8 byteLength is >18000 (>16384).
    const bigNote = 'ع'.repeat(9000); // 2 bytes each in UTF-8 -> 18,000 bytes, 9,000 code units
    const res = await req(
      '/api/ledger/burdens',
      {
        method: 'POST',
        body: JSON.stringify({
          kind: 'operational',
          categoryKey: 'other',
          title: 'UTF8 Test',
          amountMinor: 100,
          note: bigNote,
        }),
      },
      ownerToken,
    );
    expect(res.status).toBe(413);
  });
});
