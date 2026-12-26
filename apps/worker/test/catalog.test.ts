import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { verifyToken, type ImageUploadTokenPayload } from '@qalart/shared';
import { createWorkerHandler, type JwksDocument } from '../src/index.js';
import type { WorkerEnv } from '../src/types.js';

const PROJECT_ID = 'queue-alert-flutter-test';
const PUBLIC_BASE_URL = 'https://api.example.test';
const HMAC_PRIMARY = 'worker-hmac-primary-secret-key-32-chars';
const KID = 'catalog-rsa-key-1';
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

describe('Worker Catalog v2 HTTP + D1 seam (Ticket #22)', () => {
  let mf: Miniflare;
  let db: D1Database;
  let privateKey: CryptoKey;
  let handler: ExportedHandler<WorkerEnv>;
  let env: WorkerEnv;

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
      {} as ExecutionContext,
    );
  }

  beforeAll(async () => {
    const keys = await createRsaKeyMaterial();
    privateKey = keys.privateKey;
    mf = new Miniflare({
      modules: true,
      script: 'export default { fetch() { return new Response("ok"); } }',
      d1Databases: { DB: 'catalog-v2-test-db' },
    });
    db = (await mf.getD1Database('DB')) as unknown as D1Database;

    const mig0001 = readFileSync(resolve(import.meta.dirname, '../migrations/0001_initial_stores.sql'), 'utf8');
    const mig0005 = readFileSync(resolve(import.meta.dirname, '../migrations/0005_catalog_v2.sql'), 'utf8');
    for (const stmt of `${mig0001}\n${mig0005}`.split(/;\s*(?:\r?\n|$)/)) {
      const cleaned = stmt.trim();
      if (cleaned) await db.prepare(cleaned).run();
    }

    handler = createWorkerHandler({
      fetchJwks: async () => ({ jwks: keys.jwks, maxAgeSeconds: 3600 }),
    });
    env = {
      DB: db,
      PUBLIC_BASE_URL,
      FIREBASE_PROJECT_ID: PROJECT_ID,
      HMAC_SECRET: HMAC_PRIMARY,
    };
  });

  afterAll(async () => {
    await mf.dispose();
  });

  beforeEach(async () => {
    await db.prepare('DELETE FROM catalog_items').run();
    await db.prepare('DELETE FROM catalog_categories').run();
  });

  it('supports CRUD, enforces owner-only cost_price isolation in v_public_catalog_items, and blocks cross-operator access', async () => {
    const opA = await signJwt('op_alpha', privateKey);
    const opB = await signJwt('op_beta', privateKey);

    const catRes = await api('/api/catalog/categories', {
      method: 'POST',
      token: opA,
      body: { name: 'Coffee Bar' },
    });
    expect(catRes.status).toBe(201);
    const cat = (await catRes.json()) as { id: string; name: string };

    const itemRes = await api('/api/catalog/items', {
      method: 'POST',
      token: opA,
      body: {
        categoryId: cat.id,
        name: '  Oat\u0000 Latte ',
        description: 'Velvety oat milk latte',
        price: 4.5,
        costPrice: 1.35,
        trackStock: true,
        stock: 5,
        lowStockThreshold: 2,
        isAvailable: true,
        variants: [
          { label: 'Small', price: 4.0 },
          { label: 'Large', price: 5.2 },
        ],
        imagePath: '/v1/images/op_alpha/img_latte01',
        foodArt: 'coffee_cup',
      },
    });
    expect(itemRes.status).toBe(201);
    const item = (await itemRes.json()) as { id: string; name: string; costPrice: number; stock: number };
    expect(item.name).toBe('Oat Latte');
    expect(item.costPrice).toBe(1.35);

    // Paused item should not appear in public catalog
    await api('/api/catalog/items', {
      method: 'POST',
      token: opA,
      body: { categoryId: cat.id, name: 'Secret Cake', price: 12, costPrice: 4, isAvailable: false },
    });

    // Reject linking another operator's imagePath
    const badImg = await api('/api/catalog/items', {
      method: 'POST',
      token: opA,
      body: { categoryId: cat.id, name: 'Hijack', price: 2, imagePath: '/v1/images/op_beta/stolen' },
    });
    expect(badImg.status).toBe(403);

    // Quick stock delta PATCH
    const deltaRes = await api(`/api/catalog/items/${item.id}`, {
      method: 'PATCH',
      token: opA,
      body: { stockDelta: -2 },
    });
    expect(deltaRes.status).toBe(200);
    expect(((await deltaRes.json()) as { stock: number }).stock).toBe(3);

    // Operator B cannot mutate Operator A's item
    const crossPatch = await api(`/api/catalog/items/${item.id}`, {
      method: 'PATCH',
      token: opB,
      body: { price: 0.01 },
    });
    expect(crossPatch.status).toBe(404);

    // Public Guest catalog reads strictly from v_public_catalog_items and NEVER leaks cost_price / costPrice
    const pubRes = await api('/api/public/catalog/op_alpha');
    expect(pubRes.status).toBe(200);
    const rawPubText = await pubRes.text();
    expect(rawPubText).not.toContain('cost_price');
    expect(rawPubText).not.toContain('costPrice');
    expect(rawPubText).not.toContain('1.35');
    expect(rawPubText).not.toContain('Secret Cake');
    const pub = JSON.parse(rawPubText) as { categories: unknown[]; items: Array<{ name: string; price: number }> };
    expect(pub.categories).toHaveLength(1);
    expect(pub.items).toHaveLength(1);
    expect(pub.items[0]?.name).toBe('Oat Latte');

    // View schema itself physically excludes cost_price
    const viewCols = await db.prepare('PRAGMA table_info(v_public_catalog_items)').all<{ name: string }>();
    expect(viewCols.results.map((c) => c.name)).not.toContain('cost_price');
  });

  it('enforces the 20-category and 200-item catalog caps', async () => {
    const opA = await signJwt('op_caps', privateKey);

    for (let i = 0; i < 20; i += 1) {
      const r = await api('/api/catalog/categories', {
        method: 'POST',
        token: opA,
        body: { name: `Cat ${i + 1}` },
      });
      expect(r.status).toBe(201);
    }
    const cat21 = await api('/api/catalog/categories', {
      method: 'POST',
      token: opA,
      body: { name: 'Cat 21' },
    });
    expect(cat21.status).toBe(409);

    const catRow = await db
      .prepare('SELECT id FROM catalog_categories WHERE operator_id = ? LIMIT 1')
      .bind('op_caps')
      .first<{ id: string }>();
    const now = Date.now();
    const inserts = Array.from({ length: 200 }, (_, i) =>
      db
        .prepare(
          `INSERT INTO catalog_items (id, operator_id, category_id, name, price, created_at, updated_at)
           VALUES (?, 'op_caps', ?, ?, 1.0, ?, ?)`,
        )
        .bind(`seed_${i}`, catRow!.id, `Item ${i}`, now, now),
    );
    await db.batch(inserts);

    const item201 = await api('/api/catalog/items', {
      method: 'POST',
      token: opA,
      body: { categoryId: catRow!.id, name: 'Item 201', price: 2.0 },
    });
    expect(item201.status).toBe(409);
  });

  it('runs atomic bulk actions scoped strictly to operator_id', async () => {
    const opA = await signJwt('op_bulk_a', privateKey);
    const opB = await signJwt('op_bulk_b', privateKey);

    const cat1 = (await (await api('/api/catalog/categories', { method: 'POST', token: opA, body: { name: 'Drinks' } })).json()) as { id: string };
    const cat2 = (await (await api('/api/catalog/categories', { method: 'POST', token: opA, body: { name: 'Bakery' } })).json()) as { id: string };
    const catB = (await (await api('/api/catalog/categories', { method: 'POST', token: opB, body: { name: 'Other' } })).json()) as { id: string };

    const i1 = (await (await api('/api/catalog/items', { method: 'POST', token: opA, body: { categoryId: cat1.id, name: 'Tea', price: 2 } })).json()) as { id: string };
    const i2 = (await (await api('/api/catalog/items', { method: 'POST', token: opA, body: { categoryId: cat1.id, name: 'Juice', price: 3 } })).json()) as { id: string };
    const iB = (await (await api('/api/catalog/items', { method: 'POST', token: opB, body: { categoryId: catB.id, name: 'Foreign', price: 9 } })).json()) as { id: string };

    const moveRes = await api('/api/catalog/items/bulk', {
      method: 'POST',
      token: opA,
      body: { action: 'move_category', itemIds: [i1.id, i2.id, iB.id], categoryId: cat2.id },
    });
    expect(moveRes.status).toBe(200);
    expect(((await moveRes.json()) as { affected: number }).affected).toBe(2);

    const pauseRes = await api('/api/catalog/items/bulk', {
      method: 'POST',
      token: opA,
      body: { action: 'set_available', itemIds: [i1.id, iB.id], isAvailable: false },
    });
    expect(((await pauseRes.json()) as { affected: number }).affected).toBe(1);

    const delRes = await api('/api/catalog/items/bulk', {
      method: 'POST',
      token: opA,
      body: { action: 'delete', itemIds: [i1.id, i2.id, iB.id] },
    });
    expect(((await delRes.json()) as { affected: number }).affected).toBe(2);

    // Foreign item untouched
    const snapB = (await (await api('/api/catalog', { token: opB })).json()) as { items: Array<{ id: string; isAvailable: boolean; categoryId: string }> };
    expect(snapB.items).toHaveLength(1);
    expect(snapB.items[0]).toMatchObject({ id: iB.id, isAvailable: true, categoryId: catB.id });
  });

  it('commits CSV import atomically (update vs skip) and rolls back cleanly when exceeding caps', async () => {
    const opA = await signJwt('op_csv', privateKey);

    const first = await api('/api/catalog/import', {
      method: 'POST',
      token: opA,
      body: {
        duplicatePolicy: 'update',
        rows: [
          { category: 'Cold Bar', name: 'Mint Lemonade', price: 3.8, trackStock: true, stock: 10, costPrice: 1.1 },
          { category: 'Bakery', name: 'Croissant', price: 2.5, trackStock: false },
        ],
      },
    });
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({
      createdCategories: 2,
      createdItems: 2,
      updatedItems: 0,
      skippedItems: 0,
    });

    // Skip duplicates
    const skipRes = await api('/api/catalog/import', {
      method: 'POST',
      token: opA,
      body: {
        duplicatePolicy: 'skip',
        rows: [
          { category: 'Cold Bar', name: 'Mint Lemonade', price: 9.99, trackStock: false },
          { category: 'Sweets', name: 'Baklava', price: 5.5, trackStock: false },
        ],
      },
    });
    expect(skipRes.status).toBe(200);
    expect(await skipRes.json()).toEqual({
      createdCategories: 1,
      createdItems: 1,
      updatedItems: 0,
      skippedItems: 1,
    });

    // Update duplicates
    const updateRes = await api('/api/catalog/import', {
      method: 'POST',
      token: opA,
      body: {
        duplicatePolicy: 'update',
        rows: [{ category: 'Cold Bar', name: 'mint lemonade', price: 4.2, trackStock: false }],
      },
    });
    expect(updateRes.status).toBe(200);
    expect(await updateRes.json()).toEqual({
      createdCategories: 0,
      createdItems: 0,
      updatedItems: 1,
      skippedItems: 0,
    });

    // Exceeding 20 categories mid-batch must reject without creating any partial category/item
    const tooManyCats = Array.from({ length: 18 }, (_, i) => ({
      category: `OverflowCat${i}`,
      name: `OverflowItem${i}`,
      price: 1,
      trackStock: false,
    }));
    const failRes = await api('/api/catalog/import', {
      method: 'POST',
      token: opA,
      body: { duplicatePolicy: 'update', rows: tooManyCats },
    });
    expect(failRes.status).toBe(409);

    const snap = (await (await api('/api/catalog', { token: opA })).json()) as {
      categories: unknown[];
      items: Array<{ name: string; price: number }>;
    };
    expect(snap.categories).toHaveLength(3);
    expect(snap.items).toHaveLength(3);
    expect(snap.items.find((i) => i.name.toLowerCase() === 'mint lemonade')?.price).toBe(4.2);
  });

  it('enforces case-insensitive unique category names at API and SQL index layers (F4)', async () => {
    const opA = await signJwt('op_uniq', privateKey);
    const first = await api('/api/catalog/categories', {
      method: 'POST',
      token: opA,
      body: { name: 'Coffee Bar' },
    });
    expect(first.status).toBe(201);
    const firstCat = (await first.json()) as { id: string };

    const dupApi = await api('/api/catalog/categories', {
      method: 'POST',
      token: opA,
      body: { name: 'coffee bar' },
    });
    expect(dupApi.status).toBe(409);

    // Direct SQL insert must also be rejected by unique index idx_catalog_categories_op_lower_name.
    const now = Date.now();
    await expect(
      db
        .prepare(
          `INSERT INTO catalog_categories (id, operator_id, name, sort_order, created_at, updated_at)
           VALUES (?, 'op_uniq', 'COFFEE BAR', 9, ?, ?)`,
        )
        .bind('cat_dup_sql', now, now)
        .run(),
    ).rejects.toThrow(/unique constraint/i);

    // Renaming another category to collide case-insensitively also returns 409.
    const second = await api('/api/catalog/categories', {
      method: 'POST',
      token: opA,
      body: { name: 'Bakery' },
    });
    expect(second.status).toBe(201);
    const secondCat = (await second.json()) as { id: string };
    const renameDup = await api(`/api/catalog/categories/${secondCat.id}`, {
      method: 'PATCH',
      token: opA,
      body: { name: 'COFFEE BAR' },
    });
    expect(renameDup.status).toBe(409);
    expect(firstCat.id).not.toBe(secondCat.id);
  });

  it('does not clobber name or price during a concurrent stockDelta PATCH (F6)', async () => {
    const opA = await signJwt('op_race', privateKey);
    const cat = (await (
      await api('/api/catalog/categories', {
        method: 'POST',
        token: opA,
        body: { name: 'Hot Drinks' },
      })
    ).json()) as { id: string };

    const created = (await (
      await api('/api/catalog/items', {
        method: 'POST',
        token: opA,
        body: {
          categoryId: cat.id,
          name: 'Original Latte',
          price: 4.5,
          costPrice: 1.5,
          trackStock: true,
          stock: 10,
        },
      })
    ).json()) as { id: string };

    // Intercept the SELECT inside handleUpdateCatalogItem and mutate name/price concurrently
    // before the stockDelta UPDATE executes.
    let injected = false;
    const racingDb = new Proxy(db, {
      get(target, prop, receiver) {
        if (prop === 'prepare') {
          return (query: string) => {
            const stmt = target.prepare(query);
            if (!injected && query.includes('SELECT * FROM catalog_items WHERE id = ?')) {
              return new Proxy(stmt, {
                get(sTarget, sProp, sReceiver) {
                  if (sProp === 'bind') {
                    return (...args: unknown[]) => {
                      const bound = sTarget.bind(...args);
                      return new Proxy(bound, {
                        get(bTarget, bProp, bReceiver) {
                          if (bProp === 'first') {
                            return async () => {
                              const row = await bTarget.first();
                              if (!injected) {
                                injected = true;
                                await target
                                  .prepare(
                                    'UPDATE catalog_items SET name = ?, price = ?, cost_price = ? WHERE id = ?',
                                  )
                                  .bind('Renamed Latte', 7.25, 2.1, created.id)
                                  .run();
                              }
                              return row;
                            };
                          }
                          return Reflect.get(bTarget, bProp, bReceiver);
                        },
                      });
                    };
                  }
                  return Reflect.get(sTarget, sProp, sReceiver);
                },
              });
            }
            return stmt;
          };
        }
        return Reflect.get(target, prop, receiver);
      },
    }) as D1Database;

    const raceRes = await handler.fetch!(
      new Request(`${PUBLIC_BASE_URL}/api/catalog/items/${created.id}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${opA}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ stockDelta: -2 }),
      }) as Parameters<NonNullable<ExportedHandler<WorkerEnv>['fetch']>>[0],
      { ...env, DB: racingDb },
      {} as ExecutionContext,
    );
    expect(raceRes.status).toBe(200);
    const updated = (await raceRes.json()) as {
      name: string;
      price: number;
      costPrice: number;
      stock: number;
    };
    expect(injected).toBe(true);
    expect(updated.stock).toBe(8);
    expect(updated.name).toBe('Renamed Latte');
    expect(updated.price).toBe(7.25);
    expect(updated.costPrice).toBe(2.1);
  });

  it('mints short-lived 15-min image upload streamToken scoped to the operator', async () => {
    const opA = await signJwt('op_img_01', privateKey);
    const res = await api('/api/images/upload-token', { method: 'POST', token: opA });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { streamToken: string; expiresAtMs: number; operatorId: string };
    expect(body.operatorId).toBe('op_img_01');
    const verified = await verifyToken<ImageUploadTokenPayload>(body.streamToken, { primary: HMAC_PRIMARY });
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;
    expect(verified.payload.scope).toBe('image_upload');
    expect(verified.payload.operatorId).toBe('op_img_01');
    expect(verified.payload.exp - verified.payload.iat).toBe(15 * 60 * 1000);
  });
});
