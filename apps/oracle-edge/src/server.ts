import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import {
  QUEUE_DELTA_EVENT_TYPES,
  verifyDispatchSignature,
  verifyToken,
  type QueueDeltaEvent,
  type QueueDeltaEventType,
  type StreamTokenPayload,
  type TicketTokenPayload,
} from '@qalart/shared';
import type { OracleEdgeConfig } from './config.js';
import { NonceCache } from './nonce-cache.js';
import { SseHub } from './sse-hub.js';

const MAX_DISPATCH_BYTES = 64 * 1024;
const DEFAULT_DISPATCH_BODY_TIMEOUT_MS = 10_000;
const FORBIDDEN_QUERY_TOKEN_KEYS = ['token', 'access_token', 'streamToken', 'ticketToken'];
const VALID_EVENT_TYPES = new Set<string>(QUEUE_DELTA_EVENT_TYPES);

export interface OracleEdgeServer {
  server: Server;
  hub: SseHub;
  nonceCache: NonceCache;
  close: () => Promise<void>;
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  extraHeaders?: Record<string, string>,
): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    ...extraHeaders,
  });
  res.end(payload);
}

function getClientIp(req: IncomingMessage, trustCfHeader: boolean): string {
  const rawCf = req.headers['cf-connecting-ip'];
  const cfIp = (Array.isArray(rawCf) ? rawCf[0] : rawCf)?.trim();
  if (trustCfHeader) {
    return cfIp && cfIp.length > 0 && cfIp.length <= 64 ? cfIp : 'missing-cf-ip';
  }
  if (cfIp && cfIp.length > 0 && cfIp.length <= 64) {
    return cfIp;
  }
  return req.socket.remoteAddress || 'local';
}

function hasForbiddenQueryToken(url: URL): boolean {
  for (const key of FORBIDDEN_QUERY_TOKEN_KEYS) {
    if (url.searchParams.has(key)) return true;
  }
  return false;
}

function extractBearerToken(req: IncomingMessage): string | null {
  const raw = req.headers.authorization;
  if (!raw || typeof raw !== 'string') return null;
  if (!raw.startsWith('Bearer ')) return null;
  const token = raw.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

function safeDecode(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

function readRawBody(
  req: IncomingMessage,
  maxBytes: number,
  timeoutMs: number,
): Promise<{ ok: true; body: string } | { ok: false; status: 408 | 413 }> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    const cleanup = () => {
      clearTimeout(timer);
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('error', onError);
      req.off('close', onClose);
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ ok: false, status: 408 });
    }, timeoutMs);
    timer.unref?.();

    const onData = (chunk: Buffer) => {
      if (settled) return;
      total += chunk.byteLength;
      if (total > maxBytes) {
        settled = true;
        cleanup();
        resolve({ ok: false, status: 413 });
        return;
      }
      chunks.push(chunk);
    };

    const onEnd = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ ok: true, body: Buffer.concat(chunks).toString('utf8') });
    };

    const onError = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const onClose = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ ok: false, status: 408 });
    };

    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
    req.on('close', onClose);
  });
}

function parseDeltaEvent(rawBody: string): QueueDeltaEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }
  const obj = parsed as Record<string, unknown>;
  if (typeof obj.type !== 'string' || !VALID_EVENT_TYPES.has(obj.type)) {
    return null;
  }
  if (typeof obj.queueId !== 'string' || obj.queueId.trim().length === 0 || obj.queueId.length > 128) {
    return null;
  }
  if (typeof obj.version !== 'number' || !Number.isSafeInteger(obj.version) || obj.version < 1) {
    return null;
  }
  const event: QueueDeltaEvent = {
    type: obj.type as QueueDeltaEventType,
    queueId: obj.queueId.trim(),
    version: obj.version,
  };
  if (typeof obj.ticketId === 'string' && obj.ticketId.trim().length > 0 && obj.ticketId.length <= 128) {
    event.ticketId = obj.ticketId.trim();
  }
  if (typeof obj.eventSeq === 'number' && Number.isSafeInteger(obj.eventSeq) && obj.eventSeq >= 1) {
    event.eventSeq = obj.eventSeq;
  }
  if (obj.payload && typeof obj.payload === 'object' && !Array.isArray(obj.payload)) {
    event.payload = obj.payload as Record<string, unknown>;
  }
  return event;
}

function getHeaderString(req: IncomingMessage, name: string): string | null {
  const val = req.headers[name.toLowerCase()];
  if (typeof val === 'string') return val;
  if (Array.isArray(val) && typeof val[0] === 'string') return val[0];
  return null;
}

export function createOracleServer(
  config: OracleEdgeConfig,
  options: { nowMs?: () => number; dispatchBodyTimeoutMs?: number } = {},
): OracleEdgeServer {
  const nowMs = options.nowMs ?? (() => Date.now());
  const dispatchBodyTimeoutMs =
    options.dispatchBodyTimeoutMs ?? DEFAULT_DISPATCH_BODY_TIMEOUT_MS;

  const hub = new SseHub({
    maxGuest: config.sseMaxGuest,
    maxOperator: config.sseMaxOperator,
    maxPerIp: config.sseMaxPerIp,
    heartbeatMs: config.sseHeartbeatMs,
    maxWritableBytes: config.sseMaxWritableBytes,
    retryAfterSeconds: config.retryAfterSeconds,
  });

  const nonceCache = new NonceCache({
    maxEntries: config.dispatchMaxNonces,
    windowMs: config.dispatchWindowMs,
  });

  const keys = {
    primary: config.hmacSecret,
    previous: config.hmacSecretPrev,
  };

  const server = createServer(async (req, res) => {
    try {
      const method = (req.method ?? 'GET').toUpperCase();
      const url = new URL(req.url ?? '/', 'http://oracle-edge.internal');
      const { pathname } = url;

      if (pathname === '/ping') {
        if (method !== 'GET') {
          sendJson(res, 405, { error: 'Method not allowed.' });
          return;
        }
        sendJson(res, 200, { pong: true });
        return;
      }

      if (pathname === '/health') {
        if (method !== 'GET') {
          sendJson(res, 405, { error: 'Method not allowed.' });
          return;
        }
        sendJson(res, 200, {
          status: 'ok',
          activeGuestStreams: hub.activeGuestStreams,
          activeOperatorStreams: hub.activeOperatorStreams,
        });
        return;
      }

      // Operator/Team SSE: GET /v2/stream/queues/:queueId
      const queueStreamMatch = /^\/v2\/stream\/queues\/([^/]+)$/.exec(pathname);
      if (queueStreamMatch?.[1]) {
        if (method !== 'GET') {
          sendJson(res, 405, { error: 'Method not allowed.' });
          return;
        }
        if (hasForbiddenQueryToken(url)) {
          sendJson(res, 401, {
            error: 'Tokens must be provided in the Authorization header, never in the query string.',
          });
          return;
        }
        const queueId = safeDecode(queueStreamMatch[1]);
        if (!queueId) {
          sendJson(res, 400, { error: 'Invalid queue identifier.' });
          return;
        }
        const bearer = extractBearerToken(req);
        if (!bearer) {
          sendJson(res, 401, { error: 'Missing Authorization bearer token.' });
          return;
        }
        const verified = await verifyToken<StreamTokenPayload>(bearer, keys, {
          nowMs: nowMs(),
        });
        if (!verified.ok) {
          const status = verified.reason === 'not_configured' ? 500 : 401;
          sendJson(res, status, { error: `Invalid stream token: ${verified.reason}.` });
          return;
        }
        if (
          verified.payload.scope !== 'stream' ||
          typeof verified.payload.queueId !== 'string' ||
          (verified.payload.typ !== undefined && verified.payload.typ !== 'stream')
        ) {
          sendJson(res, 401, { error: 'Invalid stream token scope.' });
          return;
        }
        if (verified.payload.queueId !== queueId) {
          sendJson(res, 403, { error: 'Stream token does not match this queue.' });
          return;
        }

        const result = hub.registerOperatorStream({
          res,
          queueId,
          clientIp: getClientIp(req, config.trustCfHeader),
        });
        if (!result.ok) {
          sendJson(res, result.status, { error: result.reason }, {
            'Retry-After': String(result.retryAfterSeconds),
          });
        }
        return;
      }

      // Guest SSE: GET /v2/stream/tickets/:ticketId
      const ticketStreamMatch = /^\/v2\/stream\/tickets\/([^/]+)$/.exec(pathname);
      if (ticketStreamMatch?.[1]) {
        if (method !== 'GET') {
          sendJson(res, 405, { error: 'Method not allowed.' });
          return;
        }
        if (hasForbiddenQueryToken(url)) {
          sendJson(res, 401, {
            error: 'Tokens must be provided in the Authorization header, never in the query string.',
          });
          return;
        }
        const ticketId = safeDecode(ticketStreamMatch[1]);
        if (!ticketId) {
          sendJson(res, 400, { error: 'Invalid ticket identifier.' });
          return;
        }
        const bearer = extractBearerToken(req);
        if (!bearer) {
          sendJson(res, 401, { error: 'Missing Authorization bearer token.' });
          return;
        }
        const verified = await verifyToken<TicketTokenPayload>(bearer, keys, {
          nowMs: nowMs(),
        });
        if (!verified.ok) {
          const status = verified.reason === 'not_configured' ? 500 : 401;
          sendJson(res, status, { error: `Invalid ticket token: ${verified.reason}.` });
          return;
        }
        if (
          verified.payload.typ !== 'ticket' ||
          typeof verified.payload.ticketId !== 'string' ||
          typeof verified.payload.queueId !== 'string'
        ) {
          sendJson(res, 401, { error: 'Invalid ticket token payload.' });
          return;
        }
        if (verified.payload.ticketId !== ticketId) {
          sendJson(res, 403, { error: 'Ticket token does not match this ticket.' });
          return;
        }

        const result = hub.registerGuestStream({
          res,
          queueId: verified.payload.queueId,
          ticketId,
          clientIp: getClientIp(req, config.trustCfHeader),
        });
        if (!result.ok) {
          sendJson(res, result.status, { error: result.reason }, {
            'Retry-After': String(result.retryAfterSeconds),
          });
        }
        return;
      }

      // Worker -> Oracle internal signed delta dispatch
      if (pathname === '/internal/dispatch') {
        if (method !== 'POST') {
          sendJson(res, 405, { error: 'Method not allowed.' });
          return;
        }
        const bodyResult = await readRawBody(req, MAX_DISPATCH_BYTES, dispatchBodyTimeoutMs);
        if (!bodyResult.ok) {
          if (bodyResult.status === 408) {
            if (!res.writableEnded && !res.destroyed) {
              sendJson(res, 408, { error: 'Request timeout.' }, { Connection: 'close' });
              res.once('finish', () => req.destroy());
            } else {
              req.destroy();
            }
            return;
          }
          sendJson(res, 413, { error: 'Dispatch payload too large.' });
          return;
        }

        const timestamp = getHeaderString(req, 'x-qalart-timestamp');
        const nonce = getHeaderString(req, 'x-qalart-nonce');
        const signature = getHeaderString(req, 'x-qalart-signature');
        const currentNowMs = nowMs();

        const verified = await verifyDispatchSignature(
          bodyResult.body,
          { timestamp, nonce, signature },
          keys,
          { nowMs: currentNowMs, maxSkewMs: config.dispatchWindowMs },
        );
        if (!verified.ok) {
          const status = verified.reason === 'not_configured' ? 500 : 401;
          sendJson(res, status, { error: `Dispatch rejected: ${verified.reason}.` });
          return;
        }

        // Only insert nonce AFTER HMAC verification succeeds to prevent unauthenticated cache pollution.
        if (!nonceCache.claim(nonce!, currentNowMs)) {
          sendJson(res, 403, { error: 'Dispatch rejected: replay nonce detected.' });
          return;
        }

        const event = parseDeltaEvent(bodyResult.body);
        if (!event) {
          sendJson(res, 400, { error: 'Invalid dispatch event payload.' });
          return;
        }

        const delivered = hub.broadcast(event);
        sendJson(res, 200, { delivered });
        return;
      }

      sendJson(res, 404, { error: 'Not found.' });
    } catch {
      if (!res.headersSent) {
        sendJson(res, 500, { error: 'Internal server error.' });
      } else if (!res.destroyed) {
        res.destroy();
      }
    }
  });

  // Disable Node's default 5-minute request timeout for long-lived SSE streams.
  server.requestTimeout = 0;
  server.headersTimeout = 30_000;
  server.keepAliveTimeout = 65_000;

  return {
    server,
    hub,
    nonceCache,
    close: () =>
      new Promise<void>((resolve) => {
        hub.closeAll();
        server.close(() => resolve());
      }),
  };
}
