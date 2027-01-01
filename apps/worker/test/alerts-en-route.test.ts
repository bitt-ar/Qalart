import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  GuestTicketStateResponse,
  MainQueue,
  OperatorDevice,
  QueueDeltaEvent,
  TicketMutationResponse,
} from '@qalart/shared';
import {
  FCM_CHANNEL_OPERATOR_ALERTS,
  FCM_CHANNEL_TURN_ALARM,
  FCM_CHANNEL_TURN_ALERT,
  FCM_MAX_BULK_RECIPIENTS,
  FCM_TOKEN_TTL_MS,
  buildFcmV1Payload,
  createFcmDispatcher,
  resetFcmCachesForTests,
} from '../src/fcm.js';
import { createWorkerHandler, type JwksDocument } from '../src/index.js';
import type { WorkerEnv } from '../src/types.js';

const PROJECT_ID = 'queue-alert-flutter-test';
const PUBLIC_BASE_URL = 'https://api.example.test';
const HMAC_PRIMARY = 'worker-hmac-primary-secret-key-32-chars';
const KID = 'test-rsa-key-alerts-1';
const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function toPkcs8Pem(bytes: ArrayBuffer): string {
  const arr = new Uint8Array(bytes);
  let binary = '';
  for (let i = 0; i < arr.length; i += 1) {
    binary += String.fromCharCode(arr[i]!);
  }
  const b64 = btoa(binary);
  const lines = b64.match(/.{1,64}/g) ?? [];
  return `-----BEGIN PRIVATE KEY-----\n${lines.join('\n')}\n-----END PRIVATE KEY-----`;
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
  const pkcs8 = await crypto.subtle.exportKey('pkcs8', pair.privateKey);
  const jwks: JwksDocument = {
    keys: [{ ...publicJwk, kid: KID, alg: 'RS256', use: 'sig' }],
  };
  return { privateKey: pair.privateKey, privateKeyPem: toPkcs8Pem(pkcs8), jwks };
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

function opClaims(sub = 'op-alerts-1') {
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

function splitSql(sql: string): string[] {
  return sql
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

describe('Ticket #19 — Worker FCM HTTP v1 & En Route API (Miniflare + D1)', () => {
  let mf: Miniflare;
  let db: D1Database;
  let rsa: Awaited<ReturnType<typeof createRsaKeyMaterial>>;
  let opToken: string;
  let otherOpToken: string;
  let serviceAccountJson: string;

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
    opToken = await signJwt(opClaims('op-alerts-1'), rsa.privateKey);
    otherOpToken = await signJwt(opClaims('op-alerts-2'), rsa.privateKey);
    serviceAccountJson = JSON.stringify({
      project_id: PROJECT_ID,
      client_email: `fcm-worker@${PROJECT_ID}.iam.gserviceaccount.com`,
      private_key: rsa.privateKeyPem,
      token_uri: 'https://oauth2.googleapis.com/token',
    });

    mf = new Miniflare({
      modules: true,
      script: 'export default { fetch() { return new Response("ok"); } }',
      d1Databases: { DB: 'test-qalart-v2-alerts-db' },
    });
    db = (await mf.getD1Database('DB')) as unknown as D1Database;
  });

  afterAll(async () => {
    await mf.dispose();
  });

  beforeEach(async () => {
    resetFcmCachesForTests();
    for (const view of ['v_public_catalog_items', 'v_public_sub_queues', 'v_public_queues', 'v_public_stores']) {
      await db.prepare(`DROP VIEW IF EXISTS ${view}`).run();
    }
    for (const table of [
      'catalog_price_history',
      'daily_queue_rollups',
      'burden_presets',
      'burdens',
      'burden_custom_categories',
      'team_invitations',
      'team_members',
      'teams',
      'catalog_items',
      'catalog_categories',
      'queue_bans',
      'tickets',
      'sub_queues',
      'queues',
      'operator_devices',
      'stores',
    ]) {
      await db.prepare(`DROP TABLE IF EXISTS ${table}`).run();
    }
    for (const sql of migrations) {
      for (const stmt of splitSql(sql)) {
        await db.prepare(stmt).run();
      }
    }
  });

  function makeReq(url: string, init?: RequestInit): Request<unknown, IncomingRequestCfProperties> {
    return new Request(url, init) as unknown as Request<unknown, IncomingRequestCfProperties>;
  }

  function makeEnv(withFcm = true): WorkerEnv {
    return {
      DB: db,
      PUBLIC_BASE_URL,
      FIREBASE_PROJECT_ID: PROJECT_ID,
      HMAC_SECRET: HMAC_PRIMARY,
      ...(withFcm ? { FCM_SERVICE_ACCOUNT_JSON: serviceAccountJson } : {}),
    };
  }

  function makeCtx() {
    const pending: Promise<unknown>[] = [];
    const ctx = {
      waitUntil(promise: Promise<unknown>) {
        pending.push(promise);
      },
      passThroughOnException() {},
    } as unknown as ExecutionContext;
    return {
      ctx,
      flush: async () => {
        await Promise.all(pending);
      },
    };
  }

  async function seedQueueAndTicket(
    worker: ExportedHandler<WorkerEnv>,
    env: WorkerEnv,
    guestName = 'Alice Secret Name',
  ) {
    const ctxWrap = makeCtx();
    const qRes = await worker.fetch!(
      makeReq(`${PUBLIC_BASE_URL}/api/queues`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${opToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: 'Bakery Counter' }),
      }),
      env,
      ctxWrap.ctx,
    );
    expect(qRes.status).toBe(201);
    const queue = (await qRes.json()) as MainQueue;

    const joinRes = await worker.fetch!(
      makeReq(`${PUBLIC_BASE_URL}/api/public/queues/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: queue.code,
          guestDeviceId: 'guest-device-001',
          guestName,
          locale: 'ar',
        }),
      }),
      env,
      ctxWrap.ctx,
    );
    expect(joinRes.status).toBe(201);
    const joined = (await joinRes.json()) as GuestTicketStateResponse;
    await ctxWrap.flush();
    return { queue, joined };
  }

  it('builds zero-PII data-only FCM HTTP v1 payloads for turn_called and localized notification payloads for operator alerts', () => {
    const standard = buildFcmV1Payload({
      type: 'turn_called',
      ticketId: 'tk_abc123',
      queueId: 'q_1',
      eventSeq: 4,
      ticketCode: '#007',
      callerIdentity: 'Counter 2',
      fcmToken: 'fcm_token_valid_1234567890',
      locale: 'ar',
      alarmMode: false,
    });
    const android = standard.message.android as {
      priority: string;
      ttl: string;
      notification?: Record<string, unknown>;
    };
    expect(android.priority).toBe('HIGH');
    expect(android.ttl).toBe('120s');
    // Must stay data-only so Android invokes QalartFirebaseMessagingService when killed.
    expect(standard.message.notification).toBeUndefined();
    expect(android.notification).toBeUndefined();
    expect(standard.message.data).toMatchObject({
      type: 'turn_called',
      ticketId: 'tk_abc123',
      queueId: 'q_1',
      eventSeq: '4',
      ticketCode: '#007',
      callerIdentity: 'Counter 2',
      channelId: FCM_CHANNEL_TURN_ALERT,
      alarmMode: '0',
      tag: 'qalart_tk_abc123_4',
    });

    const alarm = buildFcmV1Payload({
      type: 'turn_called',
      ticketId: 'tk_abc123',
      queueId: 'q_1',
      eventSeq: 5,
      ticketCode: '#007',
      callerIdentity: null,
      fcmToken: 'fcm_token_valid_1234567890',
      locale: 'en',
      alarmMode: true,
    });
    const alarmAndroid = alarm.message.android as {
      priority: string;
      notification?: Record<string, unknown>;
    };
    expect(alarmAndroid.priority).toBe('HIGH');
    expect(alarm.message.notification).toBeUndefined();
    expect(alarmAndroid.notification).toBeUndefined();
    expect(alarm.message.data).toMatchObject({
      type: 'turn_called',
      ticketCode: '#007',
      channelId: FCM_CHANNEL_TURN_ALARM,
      alarmMode: '1',
      tag: 'qalart_tk_abc123_5',
    });
    expect((alarm.message.data as Record<string, unknown>).callerIdentity).toBeUndefined();

    const op = buildFcmV1Payload({
      type: 'operator_alert',
      eventKey: 'cr_9',
      deviceId: 'dev_op_1',
      fcmToken: 'fcm_token_valid_1234567890',
      locale: 'fr',
      bodyLocArgs: ['#007'],
    });
    const opAndroid = op.message.android as { notification: Record<string, unknown> };
    expect(opAndroid.notification.channel_id).toBe(FCM_CHANNEL_OPERATOR_ALERTS);
  });

  it('caches OAuth2 bearer token for 55m, retries turn_called x2 on 5xx, and enforces >40 bulk guard', async () => {
    let clock = 1_700_000_000_000;
    let oauthCalls = 0;
    let fcmCalls = 0;
    const fcm = createFcmDispatcher(makeEnv(true), {
      nowMs: () => clock,
      db,
      fetchImpl: async (input) => {
        const url = String(input);
        if (url.includes('oauth2.googleapis.com')) {
          oauthCalls += 1;
          return new Response(
            JSON.stringify({ access_token: `oauth_tok_${oauthCalls}`, expires_in: 3600 }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        fcmCalls += 1;
        if (fcmCalls <= 2) {
          return new Response('temporary failure', { status: 503 });
        }
        return new Response(JSON.stringify({ name: 'projects/test/messages/1' }), { status: 200 });
      },
    });

    const first = await fcm.sendOne({
      type: 'turn_called',
      ticketId: 'tk_1',
      queueId: 'q_1',
      eventSeq: 2,
      ticketCode: '#001',
      callerIdentity: 'Window A',
      fcmToken: 'tok_retry_123456789012345',
      locale: 'en',
      alarmMode: false,
    });
    expect(first.ok).toBe(true);
    expect(first.attempts).toBe(3); // initial + 2 retries
    expect(oauthCalls).toBe(1);

    // Warm isolate within 55m reuses cached OAuth2 token.
    clock += 10 * 60 * 1000;
    const second = await fcm.sendOne({
      type: 'turn_called',
      ticketId: 'tk_2',
      queueId: 'q_1',
      eventSeq: 2,
      ticketCode: '#002',
      callerIdentity: null,
      fcmToken: 'tok_warm_123456789012345',
      locale: 'en',
      alarmMode: true,
    });
    expect(second.ok).toBe(true);
    expect(oauthCalls).toBe(1);

    // Past 55m refreshes OAuth2 token.
    clock += FCM_TOKEN_TTL_MS;
    await fcm.sendOne({
      type: 'turn_called',
      ticketId: 'tk_3',
      queueId: 'q_1',
      eventSeq: 2,
      ticketCode: '#003',
      callerIdentity: null,
      fcmToken: 'tok_refresh_123456789012345',
      locale: 'en',
      alarmMode: false,
    });
    expect(oauthCalls).toBe(2);

    // >40 recipients guard skips bulk fan-out completely.
    const callsBeforeBulk = fcmCalls;
    const tooMany = Array.from({ length: FCM_MAX_BULK_RECIPIENTS + 1 }, (_, i) => ({
      type: 'operator_alert' as const,
      eventKey: `bulk_${i}`,
      deviceId: `op_dev_${i}`,
      fcmToken: `tok_bulk_${i}_123456789012345`,
      locale: 'en' as const,
    }));
    const bulkResult = await fcm.sendBatch(tooMany);
    expect(bulkResult.skippedBulkGuard).toBe(true);
    expect(fcmCalls).toBe(callsBeforeBulk);
  });

  it('prunes stale fcm_token on 404 UNREGISTERED for both tickets and operator_devices', async () => {
    const env = makeEnv(true);
    const worker = createWorkerHandler({
      fetchJwks: async () => ({ jwks: rsa.jwks, maxAgeSeconds: 300 }),
      dispatchEvent: async () => {},
    });
    const { joined } = await seedQueueAndTicket(worker, env);
    const staleToken = 'stale_fcm_token_123456789012345';

    await db
      .prepare('UPDATE tickets SET fcm_token = ? WHERE id = ?')
      .bind(staleToken, joined.ticket.id)
      .run();

    // Register operator device first via API.
    const opDevRes = await worker.fetch!(
      makeReq(`${PUBLIC_BASE_URL}/api/operator/devices`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${opToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          device_id: 'op_dev_stale_1',
          caller_identity: 'Counter 1',
          fcm_token: staleToken,
          locale: 'en',
          alarm_mode: 1,
        }),
      }),
      env,
      makeCtx().ctx,
    );
    expect(opDevRes.status).toBe(200);
    const opDev = (await opDevRes.json()) as OperatorDevice;
    expect(opDev.alarmMode).toBe(true);

    const fcm = createFcmDispatcher(env, {
      db,
      fetchImpl: async (input) => {
        if (String(input).includes('oauth2.googleapis.com')) {
          return new Response(JSON.stringify({ access_token: 'tok', expires_in: 3600 }), {
            status: 200,
          });
        }
        return new Response(
          JSON.stringify({
            error: {
              code: 404,
              status: 'NOT_FOUND',
              message: 'Requested entity was not found.',
              details: [{ errorCode: 'UNREGISTERED' }],
            },
          }),
          { status: 404, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    const batch = await fcm.sendBatch([
      {
        type: 'turn_called',
        ticketId: joined.ticket.id,
        queueId: joined.queue.id,
        eventSeq: 2,
        ticketCode: joined.ticket.code,
        callerIdentity: 'Counter 1',
        fcmToken: staleToken,
        locale: 'ar',
        alarmMode: false,
      },
      {
        type: 'operator_alert',
        eventKey: 'ev_1',
        deviceId: 'op_dev_stale_1',
        fcmToken: staleToken,
        locale: 'en',
      },
    ]);
    expect(batch.pruned).toBe(2);

    const tkRow = await db
      .prepare('SELECT fcm_token FROM tickets WHERE id = ?')
      .bind(joined.ticket.id)
      .first<{ fcm_token: string | null }>();
    expect(tkRow?.fcm_token).toBeNull();

    const opRow = await db
      .prepare('SELECT id FROM operator_devices WHERE id = ?')
      .bind('op_dev_stale_1')
      .first<{ id: string }>();
    expect(opRow).toBeNull();
  });

  it('triggers turn_called FCM push on handleCallTicket (zero PII) & supports En Route + alert prefs rotation + operator device auth guard', async () => {
    const sentPayloads: Array<Record<string, unknown>> = [];
    const dispatchedEvents: QueueDeltaEvent[] = [];
    const env = makeEnv(true);
    const worker = createWorkerHandler({
      fetchJwks: async () => ({ jwks: rsa.jwks, maxAgeSeconds: 300 }),
      dispatchEvent: async (ev) => {
        dispatchedEvents.push(ev);
      },
      fcmOptions: {
        fetchImpl: async (input, init) => {
          if (String(input).includes('oauth2.googleapis.com')) {
            return new Response(JSON.stringify({ access_token: 'tok', expires_in: 3600 }), {
              status: 200,
            });
          }
          sentPayloads.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);
          return new Response(JSON.stringify({ name: 'projects/test/messages/9' }), { status: 200 });
        },
      },
    });

    const { queue, joined } = await seedQueueAndTicket(worker, env, 'Private Guest Name');

    // En-route BEFORE called -> atomic 409.
    const earlyRes = await worker.fetch!(
      makeReq(`${PUBLIC_BASE_URL}/api/tickets/${joined.ticket.id}/en-route`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${joined.ticketToken}` },
      }),
      env,
      makeCtx().ctx,
    );
    expect(earlyRes.status).toBe(409);

    // Piggybacked FCM token & alarm mode rotation on GET /api/tickets/:id/state.
    const piggyToken = 'piggybacked_fcm_token_abcdef123456';
    const stateRes = await worker.fetch!(
      makeReq(`${PUBLIC_BASE_URL}/api/tickets/${joined.ticket.id}/state`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${joined.ticketToken}`,
          'X-Qalart-Fcm-Token': piggyToken,
          'X-Qalart-Alarm-Mode': '1',
        },
      }),
      env,
      makeCtx().ctx,
    );
    expect(stateRes.status).toBe(200);
    const rotated = (await stateRes.json()) as GuestTicketStateResponse;

    // PATCH alert-prefs can also update token/locale cleanly.
    const finalToken = 'patched_fcm_token_abcdef123456';
    const patchRes = await worker.fetch!(
      makeReq(`${PUBLIC_BASE_URL}/api/tickets/${joined.ticket.id}/alert-prefs`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${rotated.ticketToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ fcmToken: finalToken, alarmMode: true, locale: 'ar' }),
      }),
      env,
      makeCtx().ctx,
    );
    expect(patchRes.status).toBe(200);
    const patchedState = (await patchRes.json()) as GuestTicketStateResponse;

    // Dead POST /device-token alias was removed (F3).
    const removedAliasRes = await worker.fetch!(
      makeReq(`${PUBLIC_BASE_URL}/api/tickets/${joined.ticket.id}/device-token`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${patchedState.ticketToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ fcmToken: finalToken }),
      }),
      env,
      makeCtx().ctx,
    );
    expect(removedAliasRes.status).toBe(404);

    // Piggybacked header already persisted token; PATCH alert-prefs updated it to finalToken.
    const storedAfterPatch = await db
      .prepare('SELECT fcm_token FROM tickets WHERE id = ?')
      .bind(joined.ticket.id)
      .first<{ fcm_token: string | null }>();
    expect(storedAfterPatch?.fcm_token).toBe(finalToken);

    // Operator calls ticket -> triggers waitUntil FCM push on qalart_turn_alarm_v2 with ZERO PII!
    const callCtx = makeCtx();
    const callRes = await worker.fetch!(
      makeReq(`${PUBLIC_BASE_URL}/api/queues/${queue.id}/tickets/${joined.ticket.id}/call`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${opToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ callerIdentity: 'Counter 3' }),
      }),
      env,
      callCtx.ctx,
    );
    expect(callRes.status).toBe(200);
    const called = (await callRes.json()) as TicketMutationResponse;
    await callCtx.flush();

    expect(sentPayloads).toHaveLength(1);
    const serialized = JSON.stringify(sentPayloads[0]);
    expect(serialized).not.toContain('Private Guest Name');
    expect(serialized).not.toContain('guest-device-001');
    const msg = sentPayloads[0]!.message as {
      token: string;
      notification?: Record<string, unknown>;
      data: Record<string, string>;
      android: { priority: string; notification?: Record<string, unknown> };
    };
    expect(msg.token).toBe(finalToken);
    expect(msg.notification).toBeUndefined();
    expect(msg.android.priority).toBe('HIGH');
    expect(msg.android.notification).toBeUndefined();
    expect(msg.data.channelId).toBe(FCM_CHANNEL_TURN_ALARM);
    expect(msg.data.tag).toBe(
      `qalart_${joined.ticket.id}_${called.ticket.eventSeq}`,
    );

    // Guest taps "I'm on my way" -> called -> en_route + bumps event_seq + dispatches ticket_en_route.
    const erCtx = makeCtx();
    const erRes = await worker.fetch!(
      makeReq(`${PUBLIC_BASE_URL}/api/tickets/${joined.ticket.id}/en-route`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${patchedState.ticketToken}` },
      }),
      env,
      erCtx.ctx,
    );
    expect(erRes.status).toBe(200);
    const enRoute = (await erRes.json()) as GuestTicketStateResponse;
    await erCtx.flush();

    expect(enRoute.ticket.status).toBe('en_route');
    expect(enRoute.ticket.enRouteAtMs).not.toBeNull();
    expect(enRoute.ticket.eventSeq).toBe(called.ticket.eventSeq + 1);
    expect(enRoute.queue.version).toBe(called.queue.version + 1);
    expect(enRoute.ticketToken.length).toBeGreaterThan(20);
    expect(dispatchedEvents.some((e) => e.type === 'ticket_en_route')).toBe(true);

    // Second en-route call returns 200 idempotently with fresh sliding ticketToken (D1).
    const dupRes = await worker.fetch!(
      makeReq(`${PUBLIC_BASE_URL}/api/tickets/${joined.ticket.id}/en-route`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${enRoute.ticketToken}` },
      }),
      env,
      makeCtx().ctx,
    );
    expect(dupRes.status).toBe(200);
    const dupBody = (await dupRes.json()) as GuestTicketStateResponse;
    expect(dupBody.ticket.status).toBe('en_route');
    expect(dupBody.ticket.eventSeq).toBe(enRoute.ticket.eventSeq);
    expect(dupBody.ticketToken.length).toBeGreaterThan(20);
    expect(dupBody.queue.version).toBe(enRoute.queue.version);

    // Banned device gets 403 on en-route.
    await db
      .prepare('INSERT INTO queue_bans (queue_id, guest_device_id, reason, created_at) VALUES (?, ?, ?, ?)')
      .bind(queue.id, 'guest-device-001', 'test', Date.now())
      .run();
    const bannedRes = await worker.fetch!(
      makeReq(`${PUBLIC_BASE_URL}/api/tickets/${joined.ticket.id}/en-route`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${enRoute.ticketToken}` },
      }),
      env,
      makeCtx().ctx,
    );
    expect(bannedRes.status).toBe(403);

    // Cross-operator device_id hijack returns 403.
    const dev1 = await worker.fetch!(
      makeReq(`${PUBLIC_BASE_URL}/api/operator/devices`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${opToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ deviceId: 'shared_dev_01', fcmToken: finalToken }),
      }),
      env,
      makeCtx().ctx,
    );
    expect(dev1.status).toBe(200);
    const dev2 = await worker.fetch!(
      makeReq(`${PUBLIC_BASE_URL}/api/operator/devices`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${otherOpToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ deviceId: 'shared_dev_01', fcmToken: finalToken }),
      }),
      env,
      makeCtx().ctx,
    );
    expect(dev2.status).toBe(403);
  });

  it('allows X-Qalart-Fcm-Token, X-Qalart-Alarm-Mode, and X-Qalart-Locale on OPTIONS preflight (F2)', async () => {
    const env = makeEnv(false);
    const worker = createWorkerHandler({
      fetchJwks: async () => ({ jwks: rsa.jwks, maxAgeSeconds: 300 }),
      dispatchEvent: async () => {},
    });

    const res = await worker.fetch!(
      makeReq(`${PUBLIC_BASE_URL}/api/tickets/tk_123/state`, {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://localhost',
          'Access-Control-Request-Method': 'GET',
          'Access-Control-Request-Headers':
            'Authorization, X-Qalart-Fcm-Token, X-Qalart-Alarm-Mode, X-Qalart-Locale',
        },
      }),
      env,
      makeCtx().ctx,
    );
    expect(res.status).toBe(204);
    const allowHeaders = res.headers.get('Access-Control-Allow-Headers') ?? '';
    expect(allowHeaders).toContain('Authorization');
    expect(allowHeaders).toContain('Content-Type');
    expect(allowHeaders).toContain('X-Qalart-Fcm-Token');
    expect(allowHeaders).toContain('X-Qalart-Alarm-Mode');
    expect(allowHeaders).toContain('X-Qalart-Locale');
  });

  it('does NOT prune fcm_token on malformed 404 JSON or generic NOT_FOUND without UNREGISTERED (F6)', async () => {
    const env = makeEnv(true);
    const worker = createWorkerHandler({
      fetchJwks: async () => ({ jwks: rsa.jwks, maxAgeSeconds: 300 }),
      dispatchEvent: async () => {},
    });
    const { joined } = await seedQueueAndTicket(worker, env);
    const validToken = 'keep_this_fcm_token_123456789012';
    await db
      .prepare('UPDATE tickets SET fcm_token = ? WHERE id = ?')
      .bind(validToken, joined.ticket.id)
      .run();

    const malformedFcm = createFcmDispatcher(env, {
      db,
      fetchImpl: async (input) => {
        if (String(input).includes('oauth2.googleapis.com')) {
          return new Response(JSON.stringify({ access_token: 'tok', expires_in: 3600 }), {
            status: 200,
          });
        }
        return new Response('<html>404 Not Found</html>', {
          status: 404,
          headers: { 'Content-Type': 'text/html' },
        });
      },
    });
    const malformedRes = await malformedFcm.sendOne({
      type: 'turn_called',
      ticketId: joined.ticket.id,
      queueId: joined.queue.id,
      eventSeq: 2,
      ticketCode: joined.ticket.code,
      callerIdentity: null,
      fcmToken: validToken,
      locale: 'en',
      alarmMode: false,
    });
    expect(malformedRes.ok).toBe(false);
    expect(malformedRes.unregistered).toBeUndefined();

    const genericNotFoundFcm = createFcmDispatcher(env, {
      db,
      fetchImpl: async (input) => {
        if (String(input).includes('oauth2.googleapis.com')) {
          return new Response(JSON.stringify({ access_token: 'tok', expires_in: 3600 }), {
            status: 200,
          });
        }
        return new Response(
          JSON.stringify({
            error: {
              code: 404,
              status: 'NOT_FOUND',
              message: 'Requested entity was not found.',
            },
          }),
          { status: 404, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });
    const genericRes = await genericNotFoundFcm.sendOne({
      type: 'turn_called',
      ticketId: joined.ticket.id,
      queueId: joined.queue.id,
      eventSeq: 2,
      ticketCode: joined.ticket.code,
      callerIdentity: null,
      fcmToken: validToken,
      locale: 'en',
      alarmMode: false,
    });
    expect(genericRes.ok).toBe(false);
    expect(genericRes.unregistered).toBeUndefined();

    const tkRow = await db
      .prepare('SELECT fcm_token FROM tickets WHERE id = ?')
      .bind(joined.ticket.id)
      .first<{ fcm_token: string | null }>();
    expect(tkRow?.fcm_token).toBe(validToken);
  });
});
