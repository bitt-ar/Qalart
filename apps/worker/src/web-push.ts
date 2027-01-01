import type { WebPushSubscriptionInput } from '@qalart/shared';
import type { WorkerEnv } from './types.js';

export interface WebPushSubscription {
  ticketId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface WebPushSendResult {
  ok: boolean;
  status?: number;
  gone?: boolean;
  skipped?: boolean;
}

export interface WebPushDispatcherOptions {
  fetchImpl?: typeof fetch;
  nowMs?: () => number;
  timeoutMs?: number;
}

export interface WebPushDispatcher {
  send(subscription: WebPushSubscription, payload: unknown): Promise<WebPushSendResult>;
}

const encoder = new TextEncoder();
const RECORD_SIZE = 4096;
const PUSH_TTL_SECONDS = 120;
/** Contact for the push services; must be an https or mailto address. */
const VAPID_SUBJECT = 'https://qalart.quantomatter.uk';
const VAPID_EXP_SECONDS = 12 * 60 * 60;

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;

function fromBase64Url(value: string): Uint8Array | null {
  if (!BASE64URL_RE.test(value)) return null;
  try {
    const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4);
    return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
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

async function hmacSha256(keyBytes: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, data as BufferSource));
}

export function isAllowedWebPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  return (
    host === 'fcm.googleapis.com' ||
    host === 'updates.push.services.mozilla.com' ||
    host.endsWith('.push.apple.com') ||
    host.endsWith('.notify.windows.com')
  );
}

export function parseWebPushSubscriptionInput(
  raw: unknown,
): { ok: true; value: WebPushSubscriptionInput } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const record = raw as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (key !== 'endpoint' && key !== 'keys') {
      return { ok: false, error: `Field "${key}" is not allowed.` };
    }
  }
  if (typeof record.endpoint !== 'string') {
    return { ok: false, error: 'endpoint is required.' };
  }
  const endpoint = record.endpoint.trim();
  if (endpoint.length === 0 || endpoint.length > 2048 || !isAllowedWebPushEndpoint(endpoint)) {
    return { ok: false, error: 'endpoint is not an allowed push service URL.' };
  }
  if (!record.keys || typeof record.keys !== 'object' || Array.isArray(record.keys)) {
    return { ok: false, error: 'keys is required.' };
  }
  const keys = record.keys as Record<string, unknown>;
  if (typeof keys.p256dh !== 'string' || typeof keys.auth !== 'string') {
    return { ok: false, error: 'keys.p256dh and keys.auth are required.' };
  }
  const p256dh = keys.p256dh.trim();
  const auth = keys.auth.trim();
  const p256dhBytes = fromBase64Url(p256dh);
  const authBytes = fromBase64Url(auth);
  if (!p256dhBytes || p256dhBytes.length !== 65 || p256dhBytes[0] !== 0x04) {
    return { ok: false, error: 'keys.p256dh is invalid.' };
  }
  if (!authBytes || authBytes.length !== 16) {
    return { ok: false, error: 'keys.auth is invalid.' };
  }
  return { ok: true, value: { endpoint, keys: { p256dh, auth } } };
}

/**
 * RFC 8291 `aes128gcm` encryption of a single record (Section 3.3 pseudocode).
 * `salt` and `ephemeralKeyPair` are injectable only so tests can reproduce the RFC vector.
 */
export async function encryptWebPushPayload(input: {
  uaPublicKey: Uint8Array;
  authSecret: Uint8Array;
  plaintext: Uint8Array;
  salt?: Uint8Array;
  ephemeralKeyPair?: CryptoKeyPair;
}): Promise<Uint8Array> {
  const ephemeral =
    input.ephemeralKeyPair ??
    (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']));
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', ephemeral.publicKey));
  const uaPublic = (await crypto.subtle.importKey(
    'raw',
    input.uaPublicKey as BufferSource,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  )) as CryptoKey;
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'ECDH', public: uaPublic },
      ephemeral.privateKey,
      256,
    ),
  );
  const salt = input.salt ?? crypto.getRandomValues(new Uint8Array(16));

  const prkKey = await hmacSha256(input.authSecret, shared);
  const keyInfo = concat([
    encoder.encode('WebPush: info'),
    new Uint8Array([0]),
    input.uaPublicKey,
    asPublic,
  ]);
  const ikm = await hmacSha256(prkKey, concat([keyInfo, new Uint8Array([1])]));
  const prk = await hmacSha256(salt, ikm);
  const cekFull = await hmacSha256(
    prk,
    concat([encoder.encode('Content-Encoding: aes128gcm'), new Uint8Array([0, 1])]),
  );
  const nonceFull = await hmacSha256(
    prk,
    concat([encoder.encode('Content-Encoding: nonce'), new Uint8Array([0, 1])]),
  );
  const cek = cekFull.slice(0, 16);
  const nonce = nonceFull.slice(0, 12);

  const aesKey = await crypto.subtle.importKey(
    'raw',
    cek as BufferSource,
    { name: 'AES-GCM' },
    false,
    ['encrypt'],
  );
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce as BufferSource },
      aesKey,
      concat([input.plaintext, new Uint8Array([2])]) as BufferSource,
    ),
  );

  const header = concat([
    salt,
    new Uint8Array([
      (RECORD_SIZE >>> 24) & 0xff,
      (RECORD_SIZE >>> 16) & 0xff,
      (RECORD_SIZE >>> 8) & 0xff,
      RECORD_SIZE & 0xff,
    ]),
    new Uint8Array([asPublic.length]),
    asPublic,
  ]);
  return concat([header, ciphertext]);
}

let cachedVapidKey: { cacheKey: string; key: CryptoKey } | null = null;

/** Reset isolate cache (strictly for deterministic unit tests). */
export function resetWebPushCachesForTests(): void {
  cachedVapidKey = null;
}

async function importVapidPrivateKey(env: WorkerEnv): Promise<CryptoKey | null> {
  const privateRaw = env.VAPID_PRIVATE_KEY?.trim();
  const publicRaw = env.VAPID_PUBLIC_KEY?.trim();
  if (!privateRaw) return null;
  const cacheKey = `${publicRaw ?? ''}:${privateRaw}`;
  if (cachedVapidKey && cachedVapidKey.cacheKey === cacheKey) return cachedVapidKey.key;
  try {
    const bytes = fromBase64Url(privateRaw);
    if (!bytes) return null;
    let key: CryptoKey;
    if (bytes.length === 32) {
      // Raw P-256 scalar (base64url); the matching public point comes from VAPID_PUBLIC_KEY.
      if (!publicRaw) return null;
      const pub = fromBase64Url(publicRaw);
      if (!pub || pub.length !== 65 || pub[0] !== 0x04) return null;
      key = await crypto.subtle.importKey(
        'jwk',
        {
          kty: 'EC',
          crv: 'P-256',
          d: privateRaw,
          x: toBase64Url(pub.slice(1, 33)),
          y: toBase64Url(pub.slice(33, 65)),
        },
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['sign'],
      );
    } else {
      key = await crypto.subtle.importKey(
        'pkcs8',
        bytes as BufferSource,
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['sign'],
      );
    }
    cachedVapidKey = { cacheKey, key };
    return key;
  } catch {
    resetWebPushCachesForTests();
    return null;
  }
}

async function createVapidAuthorization(
  env: WorkerEnv,
  endpoint: string,
  nowMs: number,
): Promise<string | null> {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  if (!publicKey) return null;
  const key = await importVapidPrivateKey(env);
  if (!key) return null;
  let aud: string;
  try {
    aud = new URL(endpoint).origin;
  } catch {
    return null;
  }
  const header = toBase64Url(encoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = toBase64Url(
    encoder.encode(JSON.stringify({
        aud,
        exp: Math.floor(nowMs / 1000) + VAPID_EXP_SECONDS,
        sub: VAPID_SUBJECT,
      })),
  );
  const signingInput = `${header}.${claims}`;
  const signature = new Uint8Array(
    await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, encoder.encode(signingInput)),
  );
  return `vapid t=${signingInput}.${toBase64Url(signature)}, k=${publicKey}`;
}

export function createWebPushDispatcher(
  env: WorkerEnv,
  options: WebPushDispatcherOptions = {},
): WebPushDispatcher {
  const fetchImpl = options.fetchImpl ?? fetch;
  const nowMs = options.nowMs ?? (() => Date.now());
  const timeoutMs = options.timeoutMs ?? 10_000;

  const send = async (
    subscription: WebPushSubscription,
    payload: unknown,
  ): Promise<WebPushSendResult> => {
    if (!env.VAPID_PUBLIC_KEY?.trim() || !env.VAPID_PRIVATE_KEY?.trim()) {
      return { ok: false, skipped: true };
    }
    if (!isAllowedWebPushEndpoint(subscription.endpoint)) {
      return { ok: false, skipped: true };
    }
    const uaPublicKey = fromBase64Url(subscription.p256dh);
    const authSecret = fromBase64Url(subscription.auth);
    if (!uaPublicKey || uaPublicKey.length !== 65 || uaPublicKey[0] !== 0x04 || !authSecret || authSecret.length !== 16) {
      return { ok: false, skipped: true };
    }
    try {
      const authorization = await createVapidAuthorization(env, subscription.endpoint, nowMs());
      if (!authorization) return { ok: false, skipped: true };
      const body = await encryptWebPushPayload({
        uaPublicKey,
        authSecret,
        plaintext: encoder.encode(JSON.stringify(payload)),
      });
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetchImpl(subscription.endpoint, {
          method: 'POST',
          headers: {
            Authorization: authorization,
            'Content-Encoding': 'aes128gcm',
            'Content-Type': 'application/json',
            TTL: String(PUSH_TTL_SECONDS),
            Urgency: 'high',
          },
          body: body as BufferSource,
          redirect: 'manual',
          signal: controller.signal,
        });
        if (res.status === 404 || res.status === 410) {
          return { ok: false, status: res.status, gone: true };
        }
        return res.ok ? { ok: true, status: res.status } : { ok: false, status: res.status };
      } finally {
        clearTimeout(timer);
      }
    } catch {
      return { ok: false };
    }
  };

  return { send };
}

export async function hasWebPushSubscriptionsTable(db: D1Database): Promise<boolean> {
  const row = await db
    .prepare(
      "SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = 'web_push_subscriptions' LIMIT 1",
    )
    .first<{ ok: number }>();
  return Boolean(row);
}

export async function loadWebPushSubscription(
  db: D1Database,
  ticketId: string,
): Promise<WebPushSubscription | null> {
  if (!(await hasWebPushSubscriptionsTable(db))) return null;
  const row = await db
    .prepare('SELECT ticket_id, endpoint, p256dh, auth FROM web_push_subscriptions WHERE ticket_id = ? LIMIT 1')
    .bind(ticketId)
    .first<{ ticket_id: string; endpoint: string; p256dh: string; auth: string }>();
  return row ? { ticketId: row.ticket_id, endpoint: row.endpoint, p256dh: row.p256dh, auth: row.auth } : null;
}

/** Prepared delete for one Ticket's subscription, or for every Ticket of one Main Queue. */
export function deleteWebPushSubscriptionsStmt(
  db: D1Database,
  scope: { ticketId: string } | { queueId: string },
): D1PreparedStatement {
  return 'ticketId' in scope
    ? db.prepare('DELETE FROM web_push_subscriptions WHERE ticket_id = ?').bind(scope.ticketId)
    : db
        .prepare('DELETE FROM web_push_subscriptions WHERE ticket_id IN (SELECT id FROM tickets WHERE queue_id = ?)')
        .bind(scope.queueId);
}

export async function deleteWebPushSubscription(db: D1Database, ticketId: string): Promise<void> {
  if (!(await hasWebPushSubscriptionsTable(db))) return;
  await deleteWebPushSubscriptionsStmt(db, { ticketId }).run();
}

/** Send to the ticket's subscription if any; deletes it on 404/410. Never throws. */
export async function sendWebPushToTicket(
  db: D1Database,
  dispatcher: WebPushDispatcher | undefined,
  ticketId: string,
  payload: unknown,
): Promise<void> {
  if (!dispatcher) return;
  try {
    const subscription = await loadWebPushSubscription(db, ticketId);
    if (!subscription) return;
    const result = await dispatcher.send(subscription, payload);
    if (result.gone) await deleteWebPushSubscription(db, ticketId);
  } catch {
    // A failing Web Push must never fail the call itself.
  }
}

export function scheduleWebPushToTicket(
  ctx: Pick<ExecutionContext, 'waitUntil'> | undefined,
  dispatcher: WebPushDispatcher | undefined,
  db: D1Database,
  ticketId: string,
  payload: unknown,
): void {
  if (!dispatcher) return;
  const task = sendWebPushToTicket(db, dispatcher, ticketId, payload);
  if (ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(task);
  }
}
