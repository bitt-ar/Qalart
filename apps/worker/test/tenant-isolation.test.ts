/**
 * Tenant isolation ("row level security"): D1 has no per-row policies, so the API is the only door.
 * A shop with a full set of data is attacked through every route by another signed-in shop, by nobody,
 * and by a guest who holds a valid token for a different Ticket. Nothing may leak and no row may change.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GuestTicketStateResponse, MainQueue, SubQueue, TeamDetailResponse, TeamInvitation } from '@qalart/shared';
import { createWorkerHandler, type JwksDocument } from '../src/index.js';
import type { WorkerEnv } from '../src/types.js';

const PROJECT_ID = 'isolation-test';
const BASE = 'https://api.example.test';
const KID = 'isolation-key';
const SECRET = 'TOPSECRET';
const encoder = new TextEncoder();
const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64url');

type Row = Record<string, unknown>;

describe('tenant isolation', () => {
  let mf: Miniflare;
  let db: D1Database;
  let env: WorkerEnv;
  let worker: ExportedHandler<WorkerEnv>;
  let privateKey: CryptoKey;
  let victim: string;
  let attacker: string;
  const ids: Record<string, string> = {};
  let guestA: GuestTicketStateResponse;
  let guestB: GuestTicketStateResponse;

  async function token(sub: string, email: string): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    const input = [
      { alg: 'RS256', typ: 'JWT', kid: KID },
      {
        iss: `https://securetoken.google.com/${PROJECT_ID}`,
        aud: PROJECT_ID, sub, email, email_verified: true, name: 'Shop', iat: now - 10, exp: now + 3600,
      },
    ].map((part) => b64(encoder.encode(JSON.stringify(part)))).join('.');
    const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, encoder.encode(input));
    return `${input}.${b64(new Uint8Array(sig))}`;
  }

  async function call(method: string, path: string, auth?: string, body?: unknown) {
    const headers = new Headers();
    if (auth) headers.set('Authorization', `Bearer ${auth}`);
    if (body !== undefined) headers.set('Content-Type', 'application/json');
    const tasks: Promise<unknown>[] = [];
    const res = await worker.fetch!(
      new Request(`${BASE}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }) as Request<unknown, IncomingRequestCfProperties>,
      env,
      { waitUntil: (p: Promise<unknown>) => void tasks.push(p), passThroughOnException: () => undefined, props: {} } as unknown as ExecutionContext,
    );
    await Promise.allSettled(tasks);
    return { status: res.status, text: await res.text() };
  }

  async function ok<T>(method: string, path: string, auth?: string, body?: unknown): Promise<T> {
    const res = await call(method, path, auth, body);
    expect(res.status, `${method} ${path}: ${res.text}`).toBeLessThan(300);
    return JSON.parse(res.text) as T;
  }

  /** Every row of every table, except rows that belong to the attacker. */
  async function snapshot(): Promise<Record<string, string[]>> {
    const tables = (await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").all<{ name: string }>()).results;
    const out: Record<string, string[]> = {};
    for (const { name } of tables) {
      const rows = (await db.prepare(`SELECT * FROM "${name}"`).all<Row>()).results;
      out[name] = rows.map((r) => JSON.stringify(r)).filter((r) => !r.includes('uid-attacker')).sort();
    }
    return out;
  }

  /** [method, path, body] for every signed-in route that names someone's row. */
  function routes(): [string, string, unknown?][] {
    const q = `/api/queues/${ids.queue}`;
    const tk = `${q}/tickets/${ids.ticket}`;
    const closed = `/api/queues/${ids.closedQueue}`;
    const team = `/api/teams/${ids.team}`;
    const teamQ = `/api/queues/${ids.teamQueue}`;
    return [
      ['GET', `${q}/state`], ['PATCH', q, { name: 'x' }], ['PATCH', q, { status: 'closed' }],
      ['POST', `${q}/walk-in`, { guestName: 'x', clientRequestId: '11111111-1111-4111-8111-111111111111' }], ['POST', `${q}/stream-token`, {}], ['GET', `${q}/bans`],
      ['DELETE', `${q}/bans/${encodeURIComponent(ids.bannedDevice!)}`], ['POST', `${q}/rotate-invite`, {}],
      ['PUT', `${tk}/order`, { items: [] }], ['POST', `${tk}/change-request/approve`, {}], ['POST', `${tk}/change-request/decline`, {}],
      ['POST', `${tk}/call`, {}], ['POST', `${tk}/complete`, {}], ['POST', `${tk}/move-to-back`, {}],
      ['POST', `${tk}/cancel`, {}], ['POST', `${tk}/ban`, {}],
      ['POST', `${q}/sub-queues`, { name: 'x' }], ['PATCH', `${q}/sub-queues/${ids.sub}`, { name: 'x' }],
      ['DELETE', `${q}/sub-queues/${ids.sub}`], ['POST', `${q}/sub-queues/${ids.sub}/restore`, { undoToken: 'x' }],
      ['GET', `${closed}/state`], ['GET', `/api/archive/queues/${ids.closedQueue}/tickets`],
      ['GET', `${teamQ}/state`], ['PATCH', teamQ, { name: 'x' }], ['POST', `${teamQ}/stream-token`, {}], ['POST', `${teamQ}/walk-in`, { guestName: 'x', clientRequestId: '11111111-1111-4111-8111-111111111111' }],
      ['GET', team], ['PATCH', team, { name: 'x' }], ['DELETE', team], ['POST', `${team}/leave`, {}], ['PATCH', `${team}/me`, { displayName: 'x' }],
      ['POST', `${team}/invitations`, { email: 'attacker@b.test' }], ['DELETE', `${team}/invitations/${ids.invitation}`],
      ['PATCH', `${team}/members/uid-victim`, { permissions: { addGuests: true } }], ['DELETE', `${team}/members/uid-victim`],
      ['POST', `/api/team-invitations/${ids.invitation}/accept`, {}], ['POST', `/api/team-invitations/${ids.invitation}/reject`, {}],
      ['PATCH', `/api/catalog/categories/${ids.category}`, { name: 'x' }], ['DELETE', `/api/catalog/categories/${ids.category}`],
      ['PATCH', `/api/catalog/items/${ids.item}`, { price: 1 }], ['DELETE', `/api/catalog/items/${ids.item}`], ['GET', `/api/catalog/items/${ids.item}/history`],
      ['POST', '/api/catalog/items', { name: 'x', price: 1, categoryId: ids.category }],
      ['DELETE', '/api/ledger/burdens/burden-a'], ['DELETE', '/api/ledger/custom-categories/cat-a'],
      ['POST', '/api/ledger/presets/preset-a/confirm', { month: '2027-01' }], ['POST', '/api/ledger/presets/preset-a/dismiss', { month: '2027-01' }],
      ['DELETE', '/api/ledger/presets/preset-a'],
      ['POST', '/api/queues', { name: 'x', teamId: ids.team }],
    ];
  }

  /** Lists and bulk actions: allowed for everybody, but only ever about the caller's own rows. */
  function ownScopeRoutes(): [string, string, unknown?][] {
    return [
      ['GET', '/api/store/me'], ['GET', '/api/queues'], ['GET', '/api/teams'], ['GET', '/api/catalog'],
      ['GET', '/api/ledger/burdens'], ['GET', '/api/hub/summary'], ['GET', '/api/hub/export'],
      ['GET', '/api/archive/queues'], ['GET', '/api/archive/tickets'],
      ['POST', '/api/archive/queues/delete', { queueIds: [ids.closedQueue] }],
      ['POST', '/api/archive/tickets/delete', { ticketIds: [ids.closedTicket] }],
      ['POST', '/api/catalog/items/bulk', { action: 'delete', itemIds: [ids.item] }],
      ['POST', '/api/catalog/items/bulk', { action: 'set_available', itemIds: [ids.item], isAvailable: false }],
    ];
  }

  beforeAll(async () => {
    const pair = await crypto.subtle.generateKey(
      { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
      true, ['sign', 'verify'],
    );
    privateKey = pair.privateKey;
    const jwks: JwksDocument = { keys: [{ ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: KID, alg: 'RS256', use: 'sig' }] };
    mf = new Miniflare({ modules: true, script: 'export default { fetch() { return new Response("ok"); } }', d1Databases: { DB: 'isolation-db' } });
    db = await mf.getD1Database('DB');
    const dir = resolve(import.meta.dirname, '../migrations');
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
      const sql = readFileSync(resolve(dir, file), 'utf8').split(/\r?\n/).filter((l) => !l.trim().startsWith('--')).join('\n');
      for (const stmt of sql.split(';').map((s) => s.trim()).filter(Boolean)) await db.prepare(stmt).run();
    }
    env = { DB: db, PUBLIC_BASE_URL: BASE, FIREBASE_PROJECT_ID: PROJECT_ID, HMAC_SECRET: 'isolation-hmac-secret-key-32-chars!' };
    worker = createWorkerHandler({ fetchJwks: async () => ({ jwks, maxAgeSeconds: 3600 }), dispatchEvent: async () => undefined });
    victim = await token('uid-victim', 'victim@a.test');
    attacker = await token('uid-attacker', 'attacker@b.test');

    await ok('GET', '/api/store/me', victim);
    await ok('GET', '/api/store/me', attacker);
    const category = await ok<{ id: string }>('POST', '/api/catalog/categories', victim, { name: `${SECRET} cat` });
    ids.category = category.id;
    const item = await ok<{ id: string }>('POST', '/api/catalog/items', victim, { name: `${SECRET} item`, price: 5, costPrice: 2, categoryId: category.id });
    ids.item = item.id;

    const closed = await ok<MainQueue>('POST', '/api/queues', victim, { name: `${SECRET} old` });
    ids.closedQueue = closed.id;
    const old = await ok<GuestTicketStateResponse>('POST', '/api/public/queues/join', undefined, { code: closed.code, guestDeviceId: 'dev-old-guest-1', guestName: `${SECRET} old guest` });
    ids.closedTicket = old.ticket.id;
    await ok('PATCH', `/api/queues/${closed.id}`, victim, { status: 'closed' });

    const queue = await ok<MainQueue>('POST', '/api/queues', victim, { name: `${SECRET} queue` });
    ids.queue = queue.id;
    const sub = await ok<SubQueue | { subQueue: SubQueue }>('POST', `/api/queues/${queue.id}/sub-queues`, victim, { name: `${SECRET} sub` });
    ids.sub = 'subQueue' in sub ? sub.subQueue.id : sub.id;
    const join = (device: string) => ok<GuestTicketStateResponse>('POST', '/api/public/queues/join', undefined, { code: queue.code, guestDeviceId: device, guestName: `${SECRET} guest`, subQueueId: ids.sub });
    guestA = await join('dev-guest-a-1');
    guestB = await join('dev-guest-b-1');
    ids.ticket = guestA.ticket.id;
    const banned = await join('dev-banned-1');
    await ok('POST', `/api/queues/${queue.id}/tickets/${banned.ticket.id}/ban`, victim, {});
    ids.bannedDevice = 'dev-banned-1';

    const team = await ok<TeamDetailResponse>('POST', '/api/teams', victim, { name: `${SECRET} team` });
    ids.team = team.team.id;
    const invitation = await ok<TeamInvitation>('POST', `/api/teams/${ids.team}/invitations`, victim, { email: 'friend@a.test' });
    ids.invitation = invitation.id;
    const now = Date.now();
    await db.batch([
      // A second open queue is not allowed for one shop, so the team's queue is written directly.
      db.prepare("INSERT INTO queues (id, operator_id, team_id, name, code, invite_token, created_at) VALUES ('team-queue', 'uid-victim', ?, ?, 'TEAMQ2', 'invite-token-0123456789', ?)").bind(ids.team, `${SECRET} team queue`, now),
      db.prepare("INSERT INTO burdens (id, operator_id, kind, category_key, title, amount_minor, incurred_at, created_at) VALUES ('burden-a', 'uid-victim', 'operational', 'rent', ?, 500, ?, ?)").bind(`${SECRET} rent`, now, now),
      db.prepare("INSERT INTO burden_custom_categories (id, operator_id, name, created_at) VALUES ('cat-a', 'uid-victim', ?, ?)").bind(`${SECRET} cost`, now),
      db.prepare("INSERT INTO burden_presets (id, operator_id, kind, category_key, title, amount_minor, created_at, updated_at) VALUES ('preset-a', 'uid-victim', 'operational', 'rent', ?, 500, ?, ?)").bind(`${SECRET} monthly`, now, now),
    ]);
    ids.teamQueue = 'team-queue';
  }, 60_000);

  afterAll(async () => { await mf.dispose(); });

  it('the owner can reach these rows, so a refusal below is about identity and not a wrong address', async () => {
    for (const path of [`/api/queues/${ids.queue}/state`, `/api/queues/${ids.queue}/bans`, `/api/teams/${ids.team}`, '/api/catalog', '/api/ledger/burdens', `/api/archive/queues/${ids.closedQueue}/tickets`, `/api/queues/${ids.teamQueue}/state`]) {
      const res = await call('GET', path, victim);
      expect(res.status, path).toBe(200);
      expect(res.text, path).toContain(SECRET);
    }
  });

  it('another shop is refused on every row of the first shop; nothing leaks, nothing changes', async () => {
    const before = await snapshot();
    for (const [method, path, body] of routes()) {
      const res = await call(method, path, attacker, body);
      expect([403, 404], `${method} ${path} -> ${res.status} ${res.text}`).toContain(res.status);
      expect(res.text, `${method} ${path}`).not.toContain(SECRET);
    }
    expect(await snapshot()).toEqual(before);
  });

  it('lists and bulk actions only ever touch the caller’s own rows', async () => {
    const before = await snapshot();
    for (const [method, path, body] of ownScopeRoutes()) {
      const res = await call(method, path, attacker, body);
      expect(res.status, `${method} ${path} ${res.text}`).toBeLessThan(500);
      expect(res.text, `${method} ${path}`).not.toContain(SECRET);
      expect(res.text, `${method} ${path}`).not.toContain('uid-victim');
    }
    expect(await snapshot()).toEqual(before);
  });

  it('without sign-in, or with a guest token, every shop route answers 401', async () => {
    const before = await snapshot();
    for (const [method, path, body] of [...routes(), ...ownScopeRoutes()]) {
      for (const auth of [undefined, guestA.ticketToken]) {
        const res = await call(method, path, auth, body);
        expect(res.status, `${method} ${path}`).toBe(401);
      }
    }
    expect(await snapshot()).toEqual(before);
  });

  it('a guest cannot read or change another guest’s ticket', async () => {
    const before = await snapshot();
    const t = `/api/tickets/${guestA.ticket.id}`;
    const all: [string, string, unknown?][] = [
      ['GET', `${t}/state`], ['POST', `${t}/en-route`, {}], ['POST', `${t}/cancel`, {}], ['PATCH', `${t}/alert-prefs`, { alarmMode: true }],
      ['POST', `${t}/change-request`, { items: [] }], ['DELETE', `${t}/change-request`], ['POST', `${t}/switch-sub-queue`, { subQueueId: ids.sub }],
      ['PUT', `${t}/web-push`, {}], ['DELETE', `${t}/web-push`],
    ];
    for (const [method, path, body] of all) {
      for (const auth of [undefined, guestB.ticketToken, attacker]) {
        const res = await call(method, path, auth, body);
        expect([401, 403], `${method} ${path} -> ${res.status}`).toContain(res.status);
        expect(res.text).not.toContain(SECRET);
      }
    }
    expect(await snapshot()).toEqual(before);
  });

  it('public pages never show cost prices, e-mails, owner ids, device ids or other guests', async () => {
    const code = guestA.queue.code;
    for (const path of [`/api/public/queues/lookup?code=${code}`, `/api/public/queues/${code}/catalog`]) {
      const res = await call('GET', path);
      expect(res.status, path).toBe(200);
      for (const word of ['cost', 'victim@a.test', 'uid-victim', 'dev-guest', 'invite', 'guestName', 'printer']) {
        expect(res.text.toLowerCase(), `${path} shows ${word}`).not.toContain(word.toLowerCase());
      }
    }
  });
});
