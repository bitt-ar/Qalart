import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  TEAM_PERMISSION_DENIED_CODE,
  type CatalogCategory,
  type CatalogItem,
  type GuestTicketStateResponse,
  type MainQueue,
  type QueueDeltaEvent,
  type TeamDetailResponse,
  type TeamInvitation,
  type TeamsListResponse,
  type TicketMutationResponse,
} from '@qalart/shared';
import { createWorkerHandler, type JwksDocument } from '../src/index.js';
import { teamMemberPermissionsFromRow } from '../src/queues.js';
import type { WorkerEnv } from '../src/types.js';

const PROJECT_ID = 'queue-alert-flutter-test';
const PUBLIC_BASE_URL = 'https://api.example.test';
const HMAC_PRIMARY = 'worker-hmac-primary-secret-key-32-chars';
const KID = 'test-rsa-key-walk-in-1';
const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)), (c) => c.charCodeAt(0));
}

function concat(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

async function hmac(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', key as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data as BufferSource));
}

async function createRsaKeyMaterial() {
  const pair = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  );
  const publicJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  return { privateKey: pair.privateKey, jwks: { keys: [{ ...publicJwk, kid: KID, alg: 'RS256', use: 'sig' }] } as JwksDocument };
}

async function signJwt(payload: Record<string, unknown>, privateKey: CryptoKey): Promise<string> {
  const header = toBase64Url(encoder.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: KID })));
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const input = `${header}.${body}`;
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, encoder.encode(input)));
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

const PUSH_ENDPOINT = 'https://web.push.apple.com/test-subscription';
const AUTH_SECRET = new Uint8Array(16).map((_, i) => i + 1);

interface CapturedPush {
  url: string;
  init: RequestInit;
}

describe('Walk-In Tickets, addGuests permission and Web Push (#57)', () => {
  let mf: Miniflare;
  let db: D1Database;
  let env: WorkerEnv;
  let rsa: Awaited<ReturnType<typeof createRsaKeyMaterial>>;
  let worker: ExportedHandler<WorkerEnv>;
  let ownerToken: string;
  let staffToken: string;
  let thirdToken: string;
  let dispatched: QueueDeltaEvent[];
  let pushCalls: CapturedPush[];
  let pushStatus: number;
  let uaPrivateKey: CryptoKey;
  let uaPublicB64: string;
  let vapidPublicB64: string;
  let vapidPrivateB64: string;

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
    '0016_walk_in_and_web_push.sql',
  ].map((file) => readFileSync(resolve(import.meta.dirname, `../migrations/${file}`), 'utf8'));

  async function req(path: string, init: RequestInit = {}, token?: string): Promise<Response> {
    const headers = new Headers(init.headers);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    if (init.body !== undefined && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const waitTasks: Promise<unknown>[] = [];
    const ctx = {
      waitUntil: (p: Promise<unknown>) => {
        waitTasks.push(p);
      },
      passThroughOnException: () => undefined,
      props: {},
    } as unknown as ExecutionContext;
    const res = await worker.fetch!(
      new Request(`${PUBLIC_BASE_URL}${path}`, { ...init, headers }) as Request<unknown, IncomingRequestCfProperties>,
      env,
      ctx,
    );
    await Promise.allSettled(waitTasks);
    return res;
  }

  const jsonBody = (value: unknown) => ({ body: JSON.stringify(value) });

  async function createSoloQueue(body: Record<string, unknown> = {}): Promise<MainQueue> {
    const res = await req('/api/queues', { method: 'POST', ...jsonBody({ name: 'Main Line', ...body }) }, ownerToken);
    expect(res.status).toBe(201);
    return (await res.json()) as MainQueue;
  }

  async function setupTeamQueue(): Promise<{ team: TeamDetailResponse; queue: MainQueue }> {
    const teamRes = await req('/api/teams', { method: 'POST', ...jsonBody({ name: 'Crew' }) }, ownerToken);
    expect(teamRes.status).toBe(201);
    const team = (await teamRes.json()) as TeamDetailResponse;
    const invRes = await req(`/api/teams/${team.team.id}/invitations`, { method: 'POST', ...jsonBody({ email: 'sara@garden.test' }) }, ownerToken);
    expect(invRes.status).toBe(201);
    const inv = (await invRes.json()) as TeamInvitation;
    expect((await req(`/api/team-invitations/${inv.id}/accept`, { method: 'POST' }, staffToken)).status).toBe(200);
    const qRes = await req('/api/queues', { method: 'POST', ...jsonBody({ name: 'Main Line', teamId: team.team.id }) }, ownerToken);
    expect(qRes.status).toBe(201);
    return { team, queue: (await qRes.json()) as MainQueue };
  }

  async function setAddGuests(teamId: string, value: boolean): Promise<Response> {
    return req(`/api/teams/${teamId}/members/uid-staff`, { method: 'PATCH', ...jsonBody({ permissions: { addGuests: value } }) }, ownerToken);
  }

  async function walkIn(queueId: string, token: string, body: Record<string, unknown> = {}): Promise<Response> {
    return req(`/api/queues/${queueId}/walk-in`, { method: 'POST', ...jsonBody({ clientRequestId: crypto.randomUUID(), ...body }) }, token);
  }

  async function joinGuest(code: string, guestDeviceId: string, extra: Record<string, unknown> = {}): Promise<Response> {
    return req('/api/public/queues/join', { method: 'POST', ...jsonBody({ code, guestDeviceId, ...extra }) });
  }

  async function ticketRow(ticketId: string) {
    return db.prepare('SELECT * FROM tickets WHERE id = ?').bind(ticketId).first<Record<string, unknown>>();
  }

  async function subscriptionRow(ticketId: string) {
    return db.prepare('SELECT * FROM web_push_subscriptions WHERE ticket_id = ?').bind(ticketId).first<Record<string, unknown>>();
  }

  async function subscribe(ticketId: string, ticketToken: string): Promise<Response> {
    return req(
      `/api/tickets/${ticketId}/web-push`,
      { method: 'PUT', ...jsonBody({ endpoint: PUSH_ENDPOINT, keys: { p256dh: uaPublicB64, auth: toBase64Url(AUTH_SECRET) } }) },
      ticketToken,
    );
  }

  async function decryptPush(bodyBytes: Uint8Array): Promise<unknown> {
    const salt = bodyBytes.slice(0, 16);
    const keyIdLen = bodyBytes[20]!;
    const asPublic = bodyBytes.slice(21, 21 + keyIdLen);
    const ciphertext = bodyBytes.slice(21 + keyIdLen);
    const asPubKey = (await crypto.subtle.importKey('raw', asPublic as BufferSource, { name: 'ECDH', namedCurve: 'P-256' }, false, [])) as CryptoKey;
    const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asPubKey }, uaPrivateKey, 256));
    const uaPubBytes = fromBase64Url(uaPublicB64);
    const prkKey = await hmac(AUTH_SECRET, shared);
    const keyInfo = concat([encoder.encode('WebPush: info'), new Uint8Array([0]), uaPubBytes, asPublic]);
    const ikm = await hmac(prkKey, concat([keyInfo, new Uint8Array([1])]));
    const prk = await hmac(salt, ikm);
    const cek = (await hmac(prk, concat([encoder.encode('Content-Encoding: aes128gcm'), new Uint8Array([0, 1])]))).slice(0, 16);
    const nonce = (await hmac(prk, concat([encoder.encode('Content-Encoding: nonce'), new Uint8Array([0, 1])]))).slice(0, 12);
    const key = await crypto.subtle.importKey('raw', cek as BufferSource, { name: 'AES-GCM' }, false, ['decrypt']);
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce as BufferSource }, key, ciphertext as BufferSource));
    expect(plain[plain.length - 1]).toBe(2);
    return JSON.parse(new TextDecoder().decode(plain.slice(0, -1)));
  }

  beforeAll(async () => {
    rsa = await createRsaKeyMaterial();
    mf = new Miniflare({
      modules: true,
      script: 'export default { fetch() { return new Response("ok"); } }',
      d1Databases: { DB: 'test-walk-in-db' },
    });
    db = await mf.getD1Database('DB');
    for (const sql of migrationFiles) {
      for (const stmt of runMigrationSql(sql)) {
        await db.prepare(stmt).run();
      }
    }
    env = { DB: db, PUBLIC_BASE_URL, FIREBASE_PROJECT_ID: PROJECT_ID, HMAC_SECRET: HMAC_PRIMARY };
    dispatched = [];
    pushCalls = [];
    pushStatus = 201;
    const fakePushFetch = (async (input: unknown, init?: RequestInit) => {
      pushCalls.push({ url: String(input), init: init ?? {} });
      return new Response(null, { status: pushStatus });
    }) as typeof fetch;
    worker = createWorkerHandler({
      fetchJwks: async () => ({ jwks: rsa.jwks, maxAgeSeconds: 3600 }),
      dispatchEvent: async (ev) => {
        dispatched.push(ev);
      },
      fcmDispatcher: { sendOne: async () => ({ ok: true, status: 200, attempts: 1 }), sendBatch: async (inputs) => ({ skippedBulkGuard: false, sent: inputs.length, failed: 0, pruned: 0 }) },
      webPushOptions: { fetchImpl: fakePushFetch },
    });
    ownerToken = await signJwt(userClaims('uid-owner', 'owner@garden.test', 'Owner'), rsa.privateKey);
    staffToken = await signJwt(userClaims('uid-staff', 'sara@garden.test', 'Sara'), rsa.privateKey);
    thirdToken = await signJwt(userClaims('uid-third', 'other@garden.test', 'Third'), rsa.privateKey);

    // UA (browser) ECDH keypair and server VAPID keypair, generated per run.
    const uaPair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    uaPrivateKey = uaPair.privateKey;
    uaPublicB64 = toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', uaPair.publicKey)));
    const vapidPair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const vapidJwk = await crypto.subtle.exportKey('jwk', vapidPair.privateKey);
    const pub = concat([
      new Uint8Array([4]),
      fromBase64Url(vapidJwk.x!),
      fromBase64Url(vapidJwk.y!),
    ]);
    vapidPublicB64 = toBase64Url(pub);
    vapidPrivateB64 = vapidJwk.d!;
  });

  afterAll(async () => {
    await mf.dispose();
  });

  beforeEach(async () => {
    dispatched = [];
    pushCalls = [];
    pushStatus = 201;
    delete env.VAPID_PUBLIC_KEY;
    delete env.VAPID_PRIVATE_KEY;
    await db.batch([
      db.prepare('DELETE FROM web_push_subscriptions'),
      db.prepare('DELETE FROM queue_bans'),
      db.prepare('DELETE FROM tickets'),
      db.prepare('DELETE FROM sub_queues'),
      db.prepare('DELETE FROM queues'),
      db.prepare('DELETE FROM team_invitations'),
      db.prepare('DELETE FROM team_members'),
      db.prepare('DELETE FROM teams'),
      db.prepare('DELETE FROM catalog_items'),
      db.prepare('DELETE FROM catalog_categories'),
      db.prepare('DELETE FROM operator_devices'),
      db.prepare('DELETE FROM stores'),
    ]);
  });

  function enableVapidKeys() {
    env.VAPID_PUBLIC_KEY = vapidPublicB64;
    env.VAPID_PRIVATE_KEY = vapidPrivateB64;
  }

  it('permission row without can_add_guests behaves like the 0015 columns: member default false, owner true', () => {
    const member = teamMemberPermissionsFromRow({ role: 'member' } as never);
    expect(member.addGuests).toBe(false);
    const owner = teamMemberPermissionsFromRow({ role: 'owner' } as never);
    expect(owner.addGuests).toBe(true);
  });

  it('owner creates a walk-in on a solo queue; same clientRequestId returns the same ticket with 200', async () => {
    const queue = await createSoloQueue();
    const clientRequestId = crypto.randomUUID();
    const first = await walkIn(queue.id, ownerToken, { clientRequestId, guestName: 'Walked In' });
    expect(first.status).toBe(201);
    const body = (await first.json()) as TicketMutationResponse;
    expect(body.ticket.walkIn).toBe(true);
    expect(body.ticket.guestName).toBe('Walked In');
    expect(body.ticket.guestDeviceId).toMatch(/^gd_[0-9a-f]{32}$/);
    expect(body.queue.id).toBe(queue.id);
    expect(body.ticket.subQueueId).toBeNull();

    const raw = await ticketRow(body.ticket.id);
    expect(String(raw?.guest_device_id)).toBe(`walkin_${clientRequestId.replace(/-/g, '')}`);

    const again = await walkIn(queue.id, ownerToken, { clientRequestId, guestName: 'Walked In' });
    expect(again.status).toBe(200);
    const againBody = (await again.json()) as TicketMutationResponse;
    expect(againBody.ticket.id).toBe(body.ticket.id);
    const count = await db.prepare('SELECT COUNT(*) AS cnt FROM tickets WHERE queue_id = ?').bind(queue.id).first<{ cnt: number }>();
    expect(count?.cnt).toBe(1);
    expect(dispatched.filter((e) => e.type === 'ticket_joined')).toHaveLength(1);

    // A late retry, after the guest was already served, still makes no second ticket.
    await db.prepare("UPDATE tickets SET status = 'completed' WHERE id = ?").bind(body.ticket.id).run();
    const late = await walkIn(queue.id, ownerToken, { clientRequestId, guestName: 'Walked In' });
    expect(late.status).toBe(200);
    expect(((await late.json()) as TicketMutationResponse).ticket.id).toBe(body.ticket.id);
  });

  it('team member without addGuests is denied with the coded 403; with it, allowed; other-team user is 403', async () => {
    const { team, queue } = await setupTeamQueue();
    const denied = await walkIn(queue.id, staffToken);
    expect(denied.status).toBe(403);
    expect(await denied.json()).toMatchObject({ code: TEAM_PERMISSION_DENIED_CODE });

    const otherTeam = await walkIn(queue.id, thirdToken);
    expect(otherTeam.status).toBe(403);

    expect((await setAddGuests(team.team.id, true)).status).toBe(200);
    const memberRow = await db.prepare('SELECT can_add_guests FROM team_members WHERE team_id = ? AND member_uid = ?').bind(team.team.id, 'uid-staff').first<{ can_add_guests: number }>();
    expect(memberRow?.can_add_guests).toBe(1);

    expect((await walkIn(queue.id, staffToken)).status).toBe(201);
    // Team owner is allowed without any explicit grant.
    expect((await walkIn(queue.id, ownerToken)).status).toBe(201);
  });

  it('paused and closed queues refuse walk-ins with 409', async () => {
    const queue = await createSoloQueue();
    expect((await req(`/api/queues/${queue.id}`, { method: 'PATCH', ...jsonBody({ status: 'paused' }) }, ownerToken)).status).toBe(200);
    expect((await walkIn(queue.id, ownerToken)).status).toBe(409);
    expect((await req(`/api/queues/${queue.id}`, { method: 'PATCH', ...jsonBody({ status: 'closed' }) }, ownerToken)).status).toBe(200);
    expect((await walkIn(queue.id, ownerToken)).status).toBe(409);
  });

  it('capacity is enforced with 409', async () => {
    const queue = await createSoloQueue({ capacity: 1 });
    expect((await walkIn(queue.id, ownerToken)).status).toBe(201);
    expect((await walkIn(queue.id, ownerToken)).status).toBe(409);
  });

  it('sub-queue: valid id joins it, unknown id is 404', async () => {
    const queue = await createSoloQueue();
    const sqRes = await req(`/api/queues/${queue.id}/sub-queues`, { method: 'POST', ...jsonBody({ name: 'Table 1' }) }, ownerToken);
    expect(sqRes.status).toBe(201);
    const sq = (await sqRes.json()) as { id: string };
    const ok = await walkIn(queue.id, ownerToken, { subQueueId: sq.id });
    expect(ok.status).toBe(201);
    expect(((await ok.json()) as TicketMutationResponse).ticket.subQueueId).toBe(sq.id);
    expect((await walkIn(queue.id, ownerToken, { subQueueId: 'sq_does_not_exist_1' })).status).toBe(404);
  });

  it('order prices come from D1, never from the client', async () => {
    const queue = await createSoloQueue();
    const catRes = await req('/api/catalog/categories', { method: 'POST', ...jsonBody({ name: 'Drinks' }) }, ownerToken);
    const category = (await catRes.json()) as CatalogCategory;
    const itemRes = await req('/api/catalog/items', { method: 'POST', ...jsonBody({ categoryId: category.id, name: 'Latte', price: 4.5 }) }, ownerToken);
    expect(itemRes.status).toBe(201);
    const item = (await itemRes.json()) as CatalogItem;
    const res = await walkIn(queue.id, ownerToken, { orderItems: [{ itemId: item.id, qty: 2 }] });
    expect(res.status).toBe(201);
    const body = (await res.json()) as TicketMutationResponse;
    expect(body.ticket.orderTotalMinor).toBe(900);
    expect(body.ticket.orderItems?.[0]?.unitPriceMinor).toBe(450);
  });

  it('the 31st walk-in within a minute in one Main Queue is 429', async () => {
    const queue = await createSoloQueue();
    for (let i = 0; i < 30; i += 1) {
      expect((await walkIn(queue.id, ownerToken)).status).toBe(201);
    }
    expect((await walkIn(queue.id, ownerToken)).status).toBe(429);
  });

  it('public join refuses a walkin_ device id', async () => {
    const queue = await createSoloQueue();
    const res = await joinGuest(queue.code, `walkin_${crypto.randomUUID().replace(/-/g, '')}`);
    expect(res.status).toBe(400);
  });

  it('banning a walk-in ticket device is refused with 409 and the ticket stays waiting', async () => {
    const queue = await createSoloQueue();
    const created = (await (await walkIn(queue.id, ownerToken)).json()) as TicketMutationResponse;
    const ban = await req(`/api/queues/${queue.id}/tickets/${created.ticket.id}/ban`, { method: 'POST', ...jsonBody({ reason: 'nope' }) }, ownerToken);
    expect(ban.status).toBe(409);
    expect((await ticketRow(created.ticket.id))?.status).toBe('waiting');
    const bans = await db.prepare('SELECT COUNT(*) AS cnt FROM queue_bans WHERE queue_id = ?').bind(queue.id).first<{ cnt: number }>();
    expect(bans?.cnt).toBe(0);
  });

  it('web client keeps the order-required rule (walk-in stays free); an existing web ticket reopens without an order', async () => {
    const queue = await createSoloQueue();
    const first = (await (await joinGuest(queue.code, 'dev_web_reopen_1', { client: 'web' })).json()) as GuestTicketStateResponse;
    expect((await req('/api/store/me', { method: 'PATCH', ...jsonBody({ queueMode: 'product_menu', allowJoinWithoutOrdering: false }) }, ownerToken)).status).toBe(200);
    // The ticket this device already holds reopens even with no order, as in the app.
    const reopened = await joinGuest(queue.code, 'dev_web_reopen_1', { client: 'web' });
    expect(reopened.status).toBe(200);
    expect(((await reopened.json()) as GuestTicketStateResponse).ticket.id).toBe(first.ticket.id);
    expect((await joinGuest(queue.code, 'dev_app_no_order_1')).status).toBe(400);
    expect((await joinGuest(queue.code, 'dev_web_no_order_1', { client: 'web' })).status).toBe(400);
    expect((await walkIn(queue.id, ownerToken)).status).toBe(201);
    expect((await joinGuest(queue.code, 'dev_app_no_order_2', { client: 'app' })).status).toBe(400);
  });

  it('web-push-key is null without keys and the configured public key with them', async () => {
    const missing = await req('/api/public/web-push-key', { method: 'GET' });
    expect(missing.status).toBe(200);
    expect(await missing.json()).toEqual({ publicKey: null });
    enableVapidKeys();
    const present = await req('/api/public/web-push-key', { method: 'GET' });
    expect(await present.json()).toEqual({ publicKey: vapidPublicB64 });
  });

  it('PUT stores one subscription per ticket (upsert), DELETE removes it, bad endpoint is 400', async () => {
    const queue = await createSoloQueue();
    const joined = (await (await joinGuest(queue.code, 'dev_push_1')).json()) as GuestTicketStateResponse;
    expect((await subscribe(joined.ticket.id, joined.ticketToken)).status).toBe(200);
    expect((await subscriptionRow(joined.ticket.id))?.endpoint).toBe(PUSH_ENDPOINT);

    const bad = await req(
      `/api/tickets/${joined.ticket.id}/web-push`,
      { method: 'PUT', ...jsonBody({ endpoint: 'https://example.com/push', keys: { p256dh: uaPublicB64, auth: toBase64Url(AUTH_SECRET) } }) },
      joined.ticketToken,
    );
    expect(bad.status).toBe(400);
    const badText = await bad.text();
    expect(badText).not.toContain('example.com');

    expect((await subscribe(joined.ticket.id, joined.ticketToken)).status).toBe(200);
    const count = await db.prepare('SELECT COUNT(*) AS cnt FROM web_push_subscriptions').first<{ cnt: number }>();
    expect(count?.cnt).toBe(1);

    const del = await req(`/api/tickets/${joined.ticket.id}/web-push`, { method: 'DELETE' }, joined.ticketToken);
    expect(del.status).toBe(200);
    expect(await subscriptionRow(joined.ticket.id)).toBeNull();
  });

  it('only an active, not banned ticket may subscribe', async () => {
    const queue = await createSoloQueue();
    const done = (await (await joinGuest(queue.code, 'dev_push_done')).json()) as GuestTicketStateResponse;
    expect((await req(`/api/queues/${queue.id}/tickets/${done.ticket.id}/complete`, { method: 'POST' }, ownerToken)).status).toBe(200);
    expect((await subscribe(done.ticket.id, done.ticketToken)).status).toBe(409);

    const banned = (await (await joinGuest(queue.code, 'dev_push_banned')).json()) as GuestTicketStateResponse;
    expect((await req(`/api/queues/${queue.id}/tickets/${banned.ticket.id}/ban`, { method: 'POST', ...jsonBody({ reason: 'spam' }) }, ownerToken)).status).toBe(200);
    expect((await subscribe(banned.ticket.id, banned.ticketToken)).status).toBe(403);
  });

  it('calling a ticket sends Web Push beside FCM with the turn payload; missing keys send nothing but the call works', async () => {
    const queue = await createSoloQueue({ name: 'Terrace' });
    const joined = (await (await joinGuest(queue.code, 'dev_push_call')).json()) as GuestTicketStateResponse;
    expect((await subscribe(joined.ticket.id, joined.ticketToken)).status).toBe(200);

    // No VAPID keys: call succeeds, nothing is sent.
    let call = await req(`/api/queues/${queue.id}/tickets/${joined.ticket.id}/call`, { method: 'POST', ...jsonBody({}) }, ownerToken);
    expect(call.status).toBe(200);
    expect(pushCalls).toHaveLength(0);

    enableVapidKeys();
    call = await req(`/api/queues/${queue.id}/tickets/${joined.ticket.id}/call`, { method: 'POST', ...jsonBody({ callerIdentity: 'Counter 1' }) }, ownerToken);
    expect(call.status).toBe(200);
    expect(pushCalls).toHaveLength(1);
    const sent = pushCalls[0]!;
    expect(sent.url).toBe(PUSH_ENDPOINT);
    const headers = sent.init.headers as Record<string, string>;
    expect(headers['Content-Encoding']).toBe('aes128gcm');
    expect(headers['TTL']).toBeDefined();
    expect(headers['Urgency']).toBe('high');
    expect(headers['Authorization']).toMatch(/^vapid t=/);
    expect(headers['Authorization']).toContain(`k=${vapidPublicB64}`);
    expect(sent.init.redirect).toBe('manual');
    const payload = await decryptPush(new Uint8Array(sent.init.body as ArrayBuffer));
    expect(payload).toMatchObject({
      type: 'turn_called',
      ticketId: joined.ticket.id,
      ticketCode: joined.ticket.code,
      queueName: 'Terrace',
      queueCode: queue.code,
      caller: 'Counter 1',
    });
  });

  it('a 410 from the push service deletes the subscription and never fails the call', async () => {
    enableVapidKeys();
    pushStatus = 410;
    const queue = await createSoloQueue();
    const joined = (await (await joinGuest(queue.code, 'dev_push_gone')).json()) as GuestTicketStateResponse;
    expect((await subscribe(joined.ticket.id, joined.ticketToken)).status).toBe(200);
    const call = await req(`/api/queues/${queue.id}/tickets/${joined.ticket.id}/call`, { method: 'POST', ...jsonBody({}) }, ownerToken);
    expect(call.status).toBe(200);
    expect(pushCalls).toHaveLength(1);
    expect(await subscriptionRow(joined.ticket.id)).toBeNull();
  });

  it('subscription is deleted when the ticket completes and when its queue closes', async () => {
    enableVapidKeys();
    const queue = await createSoloQueue();
    const first = (await (await joinGuest(queue.code, 'dev_push_complete')).json()) as GuestTicketStateResponse;
    expect((await subscribe(first.ticket.id, first.ticketToken)).status).toBe(200);
    expect((await req(`/api/queues/${queue.id}/tickets/${first.ticket.id}/complete`, { method: 'POST' }, ownerToken)).status).toBe(200);
    expect(await subscriptionRow(first.ticket.id)).toBeNull();

    const second = (await (await joinGuest(queue.code, 'dev_push_close')).json()) as GuestTicketStateResponse;
    expect((await subscribe(second.ticket.id, second.ticketToken)).status).toBe(200);
    expect((await req(`/api/queues/${queue.id}`, { method: 'PATCH', ...jsonBody({ status: 'closed' }) }, ownerToken)).status).toBe(200);
    expect(await subscriptionRow(second.ticket.id)).toBeNull();
  });

  it('ticket state reads are limited per address+ticket (60/min) and per address (600/min)', async () => {
    const ip = '203.0.113.10';
    const headers = { 'CF-Connecting-IP': ip };
    for (let i = 0; i < 60; i += 1) {
      const res = await req('/api/tickets/tk_limit_test_1/state', { method: 'GET', headers });
      expect(res.status).not.toBe(429);
    }
    expect((await req('/api/tickets/tk_limit_test_1/state', { method: 'GET', headers })).status).toBe(429);

    // A different ticket from the same address still has its own per-ticket budget.
    expect((await req('/api/tickets/tk_limit_test_2/state', { method: 'GET', headers })).status).not.toBe(429);

    const ip2 = '203.0.113.11';
    let saw429 = false;
    for (let i = 0; i < 650 && !saw429; i += 1) {
      const res = await req(`/api/tickets/tk_limit_rot_${i}/state`, { method: 'GET', headers: { 'CF-Connecting-IP': ip2 } });
      saw429 = res.status === 429;
    }
    expect(saw429).toBe(true);
  });

  it('GET /api/teams carries addGuests for the granted member and for the owner', async () => {
    const { team } = await setupTeamQueue();
    expect((await setAddGuests(team.team.id, true)).status).toBe(200);

    const staffRes = await req('/api/teams', { method: 'GET' }, staffToken);
    expect(staffRes.status).toBe(200);
    const staffBody = (await staffRes.json()) as TeamsListResponse;
    expect(staffBody.teams.find((t) => t.id === team.team.id)?.permissions?.addGuests).toBe(true);

    const ownerRes = await req('/api/teams', { method: 'GET' }, ownerToken);
    expect(ownerRes.status).toBe(200);
    const ownerBody = (await ownerRes.json()) as TeamsListResponse;
    expect(ownerBody.teams.find((t) => t.id === team.team.id)?.permissions?.addGuests).toBe(true);
  });

  it('a walk-in retry with the same clientRequestId returns the same ticket also at the limit', async () => {
    const queue = await createSoloQueue();
    const clientRequestId = crypto.randomUUID();
    const first = await walkIn(queue.id, ownerToken, { clientRequestId });
    expect(first.status).toBe(201);
    const firstId = ((await first.json()) as TicketMutationResponse).ticket.id;
    for (let i = 0; i < 29; i += 1) {
      expect((await walkIn(queue.id, ownerToken)).status).toBe(201);
    }
    expect((await walkIn(queue.id, ownerToken)).status).toBe(429);
    const retry = await walkIn(queue.id, ownerToken, { clientRequestId });
    expect(retry.status).toBe(200);
    expect(((await retry.json()) as TicketMutationResponse).ticket.id).toBe(firstId);
  });

  it('parallel walk-ins never pass the 30 per minute limit', async () => {
    const queue = await createSoloQueue();
    const results = await Promise.all(Array.from({ length: 40 }, () => walkIn(queue.id, ownerToken)));
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(30);
    expect(statuses.filter((s) => s === 429)).toHaveLength(10);
  });

  it('permission revoked between the check and the insert answers the coded 403, not capacity', async () => {
    const { team, queue } = await setupTeamQueue();
    expect((await setAddGuests(team.team.id, true)).status).toBe(200);
    // The sequence update in the guarded batch revokes the grant (as if the owner
    // removed it meanwhile); the insert that follows must not answer "capacity".
    if (!/^[A-Za-z0-9_]+$/.test(team.team.id)) throw new Error('unexpected team id shape');
    await db
      .prepare(
        `CREATE TRIGGER revoke_add_guests_on_seq
         AFTER UPDATE OF next_ticket_seq ON queues
         BEGIN
           UPDATE team_members SET can_add_guests = 0
           WHERE team_id = '${team.team.id}' AND member_uid = 'uid-staff';
         END`,
      )
      .run();
    try {
      const res = await walkIn(queue.id, staffToken);
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ code: TEAM_PERMISSION_DENIED_CODE });
    } finally {
      await db.prepare('DROP TRIGGER IF EXISTS revoke_add_guests_on_seq').run();
    }
  });

  it('a web-push PUT whose ticket ends while the body is read stores nothing and answers 409', async () => {
    const queue = await createSoloQueue();
    const joined = (await (await joinGuest(queue.code, 'dev_push_race')).json()) as GuestTicketStateResponse;
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        controller = c;
      },
    });
    const putPromise = req(
      `/api/tickets/${joined.ticket.id}/web-push`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: stream,
        duplex: 'half',
      } as unknown as RequestInit,
      joined.ticketToken,
    );
    // Let the handler pass its active-ticket check and block reading the body.
    await new Promise((r) => setTimeout(r, 250));
    expect(
      (await req(`/api/queues/${queue.id}/tickets/${joined.ticket.id}/complete`, { method: 'POST', ...jsonBody({}) }, ownerToken)).status,
    ).toBe(200);
    controller.enqueue(
      encoder.encode(JSON.stringify({ endpoint: PUSH_ENDPOINT, keys: { p256dh: uaPublicB64, auth: toBase64Url(AUTH_SECRET) } })),
    );
    controller.close();
    const res = await putPromise;
    expect(res.status).toBe(409);
    expect(await subscriptionRow(joined.ticket.id)).toBeNull();
  });
});
