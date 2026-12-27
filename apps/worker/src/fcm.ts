import type { LocaleCode } from '@qalart/shared';
import type { WorkerEnv } from './types.js';

export const FCM_CHANNEL_TICKET_LIVE = 'qalart_ticket_live_v2';
export const FCM_CHANNEL_TURN_ALERT = 'qalart_turn_alert_v2';
export const FCM_CHANNEL_TURN_ALARM = 'qalart_turn_alarm_v2';
export const FCM_CHANNEL_OPERATOR_ALERTS = 'qalart_operator_alerts_v2';

export const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
export const FCM_DEFAULT_TOKEN_URI = 'https://oauth2.googleapis.com/token';
export const FCM_TOKEN_TTL_MS = 55 * 60 * 1000;
export const FCM_MAX_BULK_RECIPIENTS = 40;
export const FCM_TURN_CALLED_MAX_RETRIES = 2;

export interface FcmServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
  token_uri?: string;
}

export interface FcmTurnCalledInput {
  type: 'turn_called';
  ticketId: string;
  queueId: string;
  eventSeq: number;
  ticketCode: string;
  callerIdentity: string | null;
  fcmToken: string;
  locale: LocaleCode;
  alarmMode: boolean;
}

export interface FcmOperatorAlertInput {
  type: 'operator_alert';
  eventKey: string;
  deviceId: string;
  fcmToken: string;
  locale: LocaleCode;
  bodyLocArgs?: string[];
  data?: Record<string, string>;
}

export interface FcmChangeRequestResolvedInput {
  type: 'change_request_resolved';
  ticketId: string;
  queueId: string;
  eventSeq: number;
  ticketCode: string;
  decision: 'approved' | 'declined';
  fcmToken: string;
  locale: LocaleCode;
}

export type FcmNotificationInput =
  | FcmTurnCalledInput
  | FcmOperatorAlertInput
  | FcmChangeRequestResolvedInput;

export interface FcmSendResult {
  ok: boolean;
  status?: number;
  unregistered?: boolean;
  attempts: number;
  skipped?: boolean;
  error?: string;
}

export interface FcmBatchResult {
  skippedBulkGuard: boolean;
  sent: number;
  failed: number;
  pruned: number;
}

export interface FcmDispatcherOptions {
  fetchImpl?: typeof fetch;
  nowMs?: () => number;
  timeoutMs?: number;
  db?: D1Database;
}

export interface FcmDispatcher {
  sendOne(input: FcmNotificationInput): Promise<FcmSendResult>;
  sendBatch(inputs: FcmNotificationInput[]): Promise<FcmBatchResult>;
}

interface CachedCryptoKey {
  pem: string;
  key: CryptoKey;
}

interface CachedAccessToken {
  cacheKey: string;
  accessToken: string;
  expiresAtMs: number;
}

// Isolate-level caches (ADR 0004): zero repeated PEM import or OAuth2 roundtrips on warm Worker isolates.
let cachedKey: CachedCryptoKey | null = null;
let cachedToken: CachedAccessToken | null = null;

/** Reset isolate caches (strictly for deterministic unit tests). */
export function resetFcmCachesForTests(): void {
  cachedKey = null;
  cachedToken = null;
}

const textEncoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function pemToPkcs8Bytes(pem: string): Uint8Array {
  const cleaned = pem
    .replace(/-----BEGIN [A-Z ]+-----/g, '')
    .replace(/-----END [A-Z ]+-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function parseServiceAccountJson(raw: string | undefined): FcmServiceAccount | null {
  if (!raw || raw.trim().length === 0) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (
      typeof parsed.project_id !== 'string' ||
      parsed.project_id.trim().length === 0 ||
      typeof parsed.client_email !== 'string' ||
      parsed.client_email.trim().length === 0 ||
      typeof parsed.private_key !== 'string' ||
      !parsed.private_key.includes('BEGIN PRIVATE KEY')
    ) {
      return null;
    }
    return {
      project_id: parsed.project_id.trim(),
      client_email: parsed.client_email.trim(),
      private_key: parsed.private_key,
      token_uri:
        typeof parsed.token_uri === 'string' && parsed.token_uri.startsWith('https://')
          ? parsed.token_uri
          : FCM_DEFAULT_TOKEN_URI,
    };
  } catch {
    return null;
  }
}

async function importServiceAccountKey(pem: string): Promise<CryptoKey> {
  if (cachedKey && cachedKey.pem === pem) {
    return cachedKey.key;
  }
  const der = pemToPkcs8Bytes(pem);
  const key = await crypto.subtle.importKey(
    'pkcs8',
    der.buffer.slice(der.byteOffset, der.byteOffset + der.byteLength) as ArrayBuffer,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  cachedKey = { pem, key };
  return key;
}

async function buildJwtAssertion(
  account: FcmServiceAccount,
  nowMs: number,
): Promise<string> {
  const tokenUri = account.token_uri ?? FCM_DEFAULT_TOKEN_URI;
  const nowSec = Math.floor(nowMs / 1000);
  const header = toBase64Url(textEncoder.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claim = toBase64Url(
    textEncoder.encode(
      JSON.stringify({
        iss: account.client_email,
        scope: FCM_SCOPE,
        aud: tokenUri,
        iat: nowSec,
        exp: nowSec + 3600,
      }),
    ),
  );
  const signingInput = `${header}.${claim}`;
  const key = await importServiceAccountKey(account.private_key);
  const sig = new Uint8Array(
    await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, textEncoder.encode(signingInput)),
  );
  return `${signingInput}.${toBase64Url(sig)}`;
}

async function getOAuthAccessToken(
  account: FcmServiceAccount,
  fetchImpl: typeof fetch,
  nowMs: number,
  timeoutMs: number,
): Promise<string> {
  const tokenUri = account.token_uri ?? FCM_DEFAULT_TOKEN_URI;
  const cacheKey = `${account.project_id}:${account.client_email}:${tokenUri}`;
  if (cachedToken && cachedToken.cacheKey === cacheKey && cachedToken.expiresAtMs > nowMs) {
    return cachedToken.accessToken;
  }

  const assertion = await buildJwtAssertion(account, nowMs);
  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion,
  });

  const response = await fetchImpl(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(timeoutMs) : undefined,
  });

  if (!response.ok) {
    throw new Error(`FCM OAuth2 token exchange failed with HTTP ${response.status}.`);
  }

  const parsed = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!parsed.access_token || typeof parsed.access_token !== 'string') {
    throw new Error('FCM OAuth2 token response missing access_token.');
  }

  const serverTtlMs =
    typeof parsed.expires_in === 'number' && parsed.expires_in > 300
      ? (parsed.expires_in - 300) * 1000
      : FCM_TOKEN_TTL_MS;
  const effectiveTtlMs = Math.min(FCM_TOKEN_TTL_MS, serverTtlMs);

  cachedToken = {
    cacheKey,
    accessToken: parsed.access_token,
    expiresAtMs: nowMs + effectiveTtlMs,
  };
  return parsed.access_token;
}

const TURN_TITLE_FALLBACK: Record<LocaleCode, string> = {
  en: 'It’s your turn!',
  ar: 'حان دورك!',
  fr: 'C’est votre tour !',
  es: '¡Es tu turno!',
  de: 'Du bist dran!',
  tr: 'Sıra sizde!',
};

const TURN_BODY_FALLBACK: Record<LocaleCode, string> = {
  en: 'Ticket %1$s is called.',
  ar: 'تم استدعاء التذكرة %1$s.',
  fr: 'Le ticket %1$s est appelé.',
  es: 'Se llamó al ticket %1$s.',
  de: 'Ticket %1$s wurde aufgerufen.',
  tr: '%1$s numaralı bilet çağrıldı.',
};

const TURN_BODY_CALLER_FALLBACK: Record<LocaleCode, string> = {
  en: 'Ticket %1$s — go to %2$s.',
  ar: 'التذكرة %1$s — توجه إلى %2$s.',
  fr: 'Ticket %1$s — rendez-vous à %2$s.',
  es: 'Ticket %1$s — ve a %2$s.',
  de: 'Ticket %1$s — bitte zu %2$s.',
  tr: '%1$s — %2$s noktasına geçin.',
};

const OP_ALERT_TITLE_FALLBACK: Record<LocaleCode, string> = {
  en: 'Qalart Counter Update',
  ar: 'تحديث كالارت',
  fr: 'Mise à jour Qalart',
  es: 'Actualización de Qalart',
  de: 'Qalart-Hinweis',
  tr: 'Qalart Güncellemesi',
};

const OP_ALERT_BODY_FALLBACK: Record<LocaleCode, string> = {
  en: 'Check your counter for a new update.',
  ar: 'تحقق من شباكك لوجود تحديث جديد.',
  fr: 'Vérifiez votre comptoir pour une nouvelle mise à jour.',
  es: 'Revisa tu mostrador para ver la nueva actualización.',
  de: 'Prüfe deinen Schalter auf ein neues Update.',
  tr: 'Yeni bir güncelleme için gişenizi kontrol edin.',
};

const CHANGE_APPROVED_TITLE_FALLBACK: Record<LocaleCode, string> = {
  en: 'Order change approved',
  ar: 'تمت الموافقة على تعديل الطلب',
  fr: 'Modification approuvée',
  es: 'Cambio aprobado',
  de: 'Änderung bestätigt',
  tr: 'Değişiklik onaylandı',
};

const CHANGE_DECLINED_TITLE_FALLBACK: Record<LocaleCode, string> = {
  en: 'Order change declined',
  ar: 'تم رفض تعديل الطلب',
  fr: 'Modification refusée',
  es: 'Cambio rechazado',
  de: 'Änderung abgelehnt',
  tr: 'Değişiklik reddedildi',
};

const CHANGE_APPROVED_BODY_FALLBACK: Record<LocaleCode, string> = {
  en: 'Ticket %1$s order was updated.',
  ar: 'تم تحديث طلب التذكرة %1$s.',
  fr: 'La commande du ticket %1$s a été mise à jour.',
  es: 'El pedido del ticket %1$s se actualizó.',
  de: 'Die Bestellung für Ticket %1$s wurde aktualisiert.',
  tr: '%1$s numaralı biletin siparişi güncellendi.',
};

const CHANGE_DECLINED_BODY_FALLBACK: Record<LocaleCode, string> = {
  en: 'Ticket %1$s kept the original order.',
  ar: 'احتفظت التذكرة %1$s بالطلب الأصلي.',
  fr: 'Le ticket %1$s conserve la commande initiale.',
  es: 'El ticket %1$s mantiene el pedido original.',
  de: 'Ticket %1$s behält die ursprüngliche Bestellung.',
  tr: '%1$s numaralı bilet ilk siparişi korudu.',
};

/** Build a zero-PII FCM HTTP v1 payload for turn_called or operator_alert. */
export function buildFcmV1Payload(input: FcmNotificationInput): {
  message: Record<string, unknown>;
} {
  if (input.type === 'turn_called') {
    const channelId = input.alarmMode ? FCM_CHANNEL_TURN_ALARM : FCM_CHANNEL_TURN_ALERT;
    const tag = `qalart_${input.ticketId}_${input.eventSeq}`;
    const hasCaller = Boolean(input.callerIdentity && input.callerIdentity.trim().length > 0);
    const caller = hasCaller ? input.callerIdentity!.trim() : '';
    const bodyLocKey = hasCaller ? 'qalart_turn_body_caller' : 'qalart_turn_body';
    const bodyLocArgs = hasCaller ? [input.ticketCode, caller] : [input.ticketCode];
    const fallbackTitle = TURN_TITLE_FALLBACK[input.locale] ?? TURN_TITLE_FALLBACK.en;
    const fallbackBody = hasCaller
      ? (TURN_BODY_CALLER_FALLBACK[input.locale] ?? TURN_BODY_CALLER_FALLBACK.en)
          .replace('%1$s', input.ticketCode)
          .replace('%2$s', caller)
      : (TURN_BODY_FALLBACK[input.locale] ?? TURN_BODY_FALLBACK.en).replace(
          '%1$s',
          input.ticketCode,
        );

    const data: Record<string, string> = {
      type: 'turn_called',
      ticketId: input.ticketId,
      queueId: input.queueId,
      eventSeq: String(input.eventSeq),
      ticketCode: input.ticketCode,
      channelId,
      alarmMode: input.alarmMode ? '1' : '0',
      tag,
    };
    if (hasCaller) {
      data.callerIdentity = caller;
    }

    return {
      message: {
        token: input.fcmToken,
        notification: {
          title: fallbackTitle,
          body: fallbackBody,
        },
        data,
        android: {
          priority: 'HIGH',
          ttl: '120s',
          notification: {
            channel_id: channelId,
            tag,
            title_loc_key: 'qalart_turn_title',
            body_loc_key: bodyLocKey,
            body_loc_args: bodyLocArgs,
            sound: 'turn_alert',
            notification_priority: 'PRIORITY_MAX',
            visibility: 'PUBLIC',
          },
        },
      },
    };
  }

  if (input.type === 'change_request_resolved') {
    const tag = `qalart_${input.ticketId}_${input.eventSeq}`;
    const approved = input.decision === 'approved';
    const fallbackTitle = approved
      ? (CHANGE_APPROVED_TITLE_FALLBACK[input.locale] ?? CHANGE_APPROVED_TITLE_FALLBACK.en)
      : (CHANGE_DECLINED_TITLE_FALLBACK[input.locale] ?? CHANGE_DECLINED_TITLE_FALLBACK.en);
    const fallbackBody = (
      approved
        ? (CHANGE_APPROVED_BODY_FALLBACK[input.locale] ?? CHANGE_APPROVED_BODY_FALLBACK.en)
        : (CHANGE_DECLINED_BODY_FALLBACK[input.locale] ?? CHANGE_DECLINED_BODY_FALLBACK.en)
    ).replace('%1$s', input.ticketCode);
    return {
      message: {
        token: input.fcmToken,
        notification: {
          title: fallbackTitle,
          body: fallbackBody,
        },
        data: {
          type: 'change_request_resolved',
          decision: input.decision,
          ticketId: input.ticketId,
          queueId: input.queueId,
          eventSeq: String(input.eventSeq),
          ticketCode: input.ticketCode,
          channelId: FCM_CHANNEL_TICKET_LIVE,
          tag,
        },
        android: {
          priority: 'HIGH',
          ttl: '300s',
          notification: {
            channel_id: FCM_CHANNEL_TICKET_LIVE,
            tag,
            title_loc_key: approved ? 'qalart_change_approved_title' : 'qalart_change_declined_title',
            body_loc_key: approved ? 'qalart_change_approved_body' : 'qalart_change_declined_body',
            body_loc_args: [input.ticketCode],
          },
        },
      },
    };
  }

  const tag = `qalart_op_${input.eventKey}`;
  const fallbackTitle = OP_ALERT_TITLE_FALLBACK[input.locale] ?? OP_ALERT_TITLE_FALLBACK.en;
  const fallbackBody = OP_ALERT_BODY_FALLBACK[input.locale] ?? OP_ALERT_BODY_FALLBACK.en;

  return {
    message: {
      token: input.fcmToken,
      notification: {
        title: fallbackTitle,
        body: fallbackBody,
      },
      data: {
        ...(input.data ?? {}),
        type: 'operator_alert',
        eventKey: input.eventKey,
        channelId: FCM_CHANNEL_OPERATOR_ALERTS,
        tag,
      },
      android: {
        priority: 'HIGH',
        ttl: '300s',
        notification: {
          channel_id: FCM_CHANNEL_OPERATOR_ALERTS,
          tag,
          title_loc_key: 'qalart_operator_alert_title',
          body_loc_key: 'qalart_operator_alert_body',
          ...(input.bodyLocArgs && input.bodyLocArgs.length > 0
            ? { body_loc_args: input.bodyLocArgs }
            : {}),
          sound: 'turn_alert',
        },
      },
    },
  };
}

async function isUnregisteredResponse(response: Response): Promise<boolean> {
  if (response.status !== 404) return false;
  try {
    const body = (await response.json()) as {
      error?: {
        status?: string;
        message?: string;
        details?: Array<{ errorCode?: string }>;
      };
    };
    const errorCode = body?.error?.details?.find((d) => d.errorCode === 'UNREGISTERED');
    if (errorCode) return true;
    const msg = `${body?.error?.status ?? ''} ${body?.error?.message ?? ''}`;
    return /\bUNREGISTERED\b/i.test(msg);
  } catch {
    return false;
  }
}

async function pruneUnregisteredToken(
  db: D1Database | undefined,
  input: FcmNotificationInput,
): Promise<boolean> {
  if (!db) return false;
  try {
    if (input.type === 'turn_called' || input.type === 'change_request_resolved') {
      const res = await db
        .prepare('UPDATE tickets SET fcm_token = NULL WHERE id = ? AND fcm_token = ?')
        .bind(input.ticketId, input.fcmToken)
        .run();
      return (res.meta?.changes ?? 0) > 0;
    }
    const res = await db
      .prepare('DELETE FROM operator_devices WHERE id = ? AND fcm_token = ?')
      .bind(input.deviceId, input.fcmToken)
      .run();
    return (res.meta?.changes ?? 0) > 0;
  } catch {
    return false;
  }
}

export function createFcmDispatcher(
  env: WorkerEnv,
  options: FcmDispatcherOptions = {},
): FcmDispatcher {
  const fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
  const nowMs = options.nowMs ?? (() => Date.now());
  const timeoutMs = Math.max(250, options.timeoutMs ?? 4500);
  const db = options.db ?? env.DB;

  const sendOne = async (input: FcmNotificationInput): Promise<FcmSendResult> => {
    const account = parseServiceAccountJson(env.FCM_SERVICE_ACCOUNT_JSON);
    if (!account) {
      return { ok: false, skipped: true, attempts: 0, error: 'fcm_not_configured' };
    }
    if (!input.fcmToken || input.fcmToken.trim().length < 16) {
      return { ok: false, skipped: true, attempts: 0, error: 'missing_token' };
    }

    const endpoint = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(account.project_id)}/messages:send`;
    const bodyJson = JSON.stringify(buildFcmV1Payload(input));
    const maxAttempts = input.type === 'turn_called' ? 1 + FCM_TURN_CALLED_MAX_RETRIES : 1;

    let accessToken: string;
    try {
      accessToken = await getOAuthAccessToken(account, fetchImpl, nowMs(), timeoutMs);
    } catch (err) {
      return {
        ok: false,
        attempts: 1,
        error: err instanceof Error ? err.message : 'oauth_failed',
      };
    }

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const response = await fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: bodyJson,
          signal:
            typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(timeoutMs) : undefined,
        });

        if (response.ok) {
          return { ok: true, status: response.status, attempts: attempt };
        }

        if (response.status === 404 && (await isUnregisteredResponse(response))) {
          await pruneUnregisteredToken(db, input);
          return {
            ok: false,
            status: 404,
            unregistered: true,
            attempts: attempt,
          };
        }

        if (response.status >= 500 && attempt < maxAttempts) {
          continue;
        }

        return {
          ok: false,
          status: response.status,
          attempts: attempt,
          error: `fcm_http_${response.status}`,
        };
      } catch (err) {
        if (attempt < maxAttempts) {
          continue;
        }
        return {
          ok: false,
          attempts: attempt,
          error: err instanceof Error ? err.message : 'network_error',
        };
      }
    }

    return { ok: false, attempts: maxAttempts, error: 'exhausted' };
  };

  const sendBatch = async (inputs: FcmNotificationInput[]): Promise<FcmBatchResult> => {
    if (inputs.length > FCM_MAX_BULK_RECIPIENTS) {
      return { skippedBulkGuard: true, sent: 0, failed: 0, pruned: 0 };
    }
    const settled = await Promise.allSettled(inputs.map((item) => sendOne(item)));
    let sent = 0;
    let failed = 0;
    let pruned = 0;
    for (const outcome of settled) {
      if (outcome.status === 'fulfilled') {
        if (outcome.value.ok) sent += 1;
        else if (!outcome.value.skipped) failed += 1;
        if (outcome.value.unregistered) pruned += 1;
      } else {
        failed += 1;
      }
    }
    return { skippedBulkGuard: false, sent, failed, pruned };
  };

  return { sendOne, sendBatch };
}

export function scheduleFcmNotification(
  ctx: Pick<ExecutionContext, 'waitUntil'> | undefined,
  dispatcher: FcmDispatcher | undefined,
  inputs: FcmNotificationInput | FcmNotificationInput[],
): void {
  if (!dispatcher) return;
  const list = Array.isArray(inputs) ? inputs : [inputs];
  if (list.length === 0) return;

  const task = Promise.resolve()
    .then(() => dispatcher.sendBatch(list))
    .catch(() => {
      // Never throw out of waitUntil or fail primary HTTP responses.
    });

  if (ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(task);
  }
}
