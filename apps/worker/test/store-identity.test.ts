import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { MainQueue, PublicQueueLookupResponse, Store } from '@qalart/shared';
import { createWorkerHandler, type JwksDocument } from '../src/index.js';
import type { WorkerEnv } from '../src/types.js';

const PROJECT_ID = 'queue-alert-flutter-test';
const PUBLIC_BASE_URL = 'https://api.example.test';
const HMAC_PRIMARY = 'worker-hmac-primary-secret-key-32-chars';
const KID = 'test-rsa-key-identity-1';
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

function sqlStatements(sql: string): string[] {
  return sql
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

describe('Store Identity Worker HTTP + D1 seam (Ticket #21 / migration 0004)', () => {
  let mf: Miniflare;
  let db: D1Database;
  let env: WorkerEnv;
  let opToken: string;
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
    const rsa = await createRsaKeyMaterial();
    const nowSec = Math.floor(Date.now() / 1000);
    opToken = await signJwt(
      {
        iss: `https://securetoken.google.com/${PROJECT_ID}`,
        aud: PROJECT_ID,
        sub: 'op-identity-1',
        name: 'Cedar Roast',
        email: 'cedar@example.test',
        iat: nowSec - 10,
        exp: nowSec + 3600,
      },
      rsa.privateKey,
    );
    mf = new Miniflare({
      modules: true,
      script: 'export default { fetch() { return new Response("ok"); } }',
      d1Databases: { DB: 'test-qalart-v2-store-identity-db' },
    });
    db = (await mf.getD1Database('DB')) as unknown as D1Database;
    env = {
      DB: db,
      PUBLIC_BASE_URL,
      FIREBASE_PROJECT_ID: PROJECT_ID,
      HMAC_SECRET: HMAC_PRIMARY,
    };
    worker = createWorkerHandler({
      fetchJwks: async () => ({ jwks: rsa.jwks, maxAgeSeconds: 300 }),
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

    for (const sql of migrations) {
      for (const stmt of sqlStatements(sql)) {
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

  it('persists Store Identity via PATCH /api/store/me and keeps v_public_stores strictly privacy-safe', async () => {
    const getRes = await call('/api/store/me', {
      headers: { Authorization: `Bearer ${opToken}` },
    });
    expect(getRes.status).toBe(200);
    const initial = (await getRes.json()) as Store;
    expect(initial.openingHours).toBe('08:00 - 22:00');
    expect(initial.phone).toBe('');
    expect(initial.address).toBe('');

    const patchRes = await call('/api/store/me', {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${opToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        displayName: '  Cedar\u0000 Wellness Clinic  ',
        specialty: 'clinic_pharmacy',
        phone: ' +44 20\u0007 7946 0958 ',
        address: ' 12 Oak Lane\nLondon ',
        openingHours: ' 07:30 - 20:00 ',
        currency: 'GBP',
        receiptFooter: ' Take care ',
      }),
    });
    expect(patchRes.status).toBe(200);
    const updated = (await patchRes.json()) as Store;
    expect(updated.displayName).toBe('Cedar Wellness Clinic');
    expect(updated.specialty).toBe('clinic_pharmacy');
    expect(updated.phone).toBe('+44 20 7946 0958');
    expect(updated.address).toBe('12 Oak Lane London');
    expect(updated.openingHours).toBe('07:30 - 20:00');
    expect(updated.currency).toBe('GBP');
    expect(updated.receiptFooter).toBe('Take care');

    // Direct D1 v_public_stores projection check.
    const pubRow = await db
      .prepare('SELECT * FROM v_public_stores WHERE id = ?')
      .bind(updated.id)
      .first<Record<string, unknown>>();
    expect(pubRow).toBeTruthy();
    expect(Object.keys(pubRow!).sort()).toEqual([
      'allow_guest_orders',
      'allow_join_without_ordering',
      'currency',
      'display_name',
      'id',
      'locale',
      'opening_hours',
      'queue_mode',
      'specialty',
      'sub_queue_picker_enabled',
    ]);
    expect(pubRow?.display_name).toBe('Cedar Wellness Clinic');
    expect(pubRow?.specialty).toBe('clinic_pharmacy');
    expect(pubRow?.opening_hours).toBe('07:30 - 20:00');
    expect(pubRow?.currency).toBe('GBP');
    expect('owner_uid' in pubRow!).toBe(false);
    expect('phone' in pubRow!).toBe(false);
    expect('address' in pubRow!).toBe(false);
    expect('printer_ip' in pubRow!).toBe(false);
    expect('printer_port' in pubRow!).toBe(false);
    expect('receipt_footer' in pubRow!).toBe(false);

    // Public queue lookup includes public store fields (no phone/address/owner/printer/footer).
    const qRes = await call('/api/queues', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${opToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: 'Reception' }),
    });
    expect(qRes.status).toBe(201);
    const createdQueue = (await qRes.json()) as MainQueue;

    const lookupRes = await call(`/api/public/queues/lookup?code=${createdQueue.code}`);
    expect(lookupRes.status).toBe(200);
    const lookup = (await lookupRes.json()) as PublicQueueLookupResponse;
    expect(lookup.queue.name).toBe('Reception');
    expect(lookup.store?.displayName).toBe('Cedar Wellness Clinic');
    expect(lookup.store?.specialty).toBe('clinic_pharmacy');
    expect(lookup.store?.openingHours).toBe('07:30 - 20:00');
    expect(lookup.store?.currency).toBe('GBP');
    expect('phone' in (lookup.store ?? {})).toBe(false);
    expect('address' in (lookup.store ?? {})).toBe(false);
    expect('ownerUid' in (lookup.store ?? {})).toBe(false);
    expect('printerIp' in (lookup.store ?? {})).toBe(false);
    expect('receiptFooter' in (lookup.store ?? {})).toBe(false);
  });

  it('fails closed with HTTP 503 when D1 store lookup throws during public queue lookup (F2)', async () => {
    const qRes = await call('/api/queues', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${opToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: 'Main Desk' }),
    });
    expect(qRes.status).toBe(201);
    const createdQueue = (await qRes.json()) as MainQueue;

    // Wrap D1 so v_public_queues succeeds while v_public_stores query throws a transient D1 failure.
    const failingDb: D1Database = {
      ...db,
      prepare(query: string) {
        if (query.includes('v_public_stores')) {
          return {
            bind() {
              return {
                first: async () => {
                  throw new Error('D1_ERROR: transient store read failure');
                },
              };
            },
          } as unknown as D1PreparedStatement;
        }
        return db.prepare(query);
      },
    } as D1Database;

    const res = await worker.fetch!(
      new Request(`${PUBLIC_BASE_URL}/api/public/queues/lookup?code=${createdQueue.code}`) as unknown as Request<
        unknown,
        IncomingRequestCfProperties
      >,
      { ...env, DB: failingDb },
      {} as ExecutionContext,
    );

    expect(res.status).toBe(503);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toMatch(/temporarily unavailable/i);
  });
});
