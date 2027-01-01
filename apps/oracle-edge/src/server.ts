import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import {
  QUEUE_DELTA_EVENT_TYPES,
  verifyDispatchSignature,
  verifyToken,
  type QueueDeltaEvent,
  type QueueDeltaEventType,
  type StreamTokenPayload,
  type TicketTokenPayload,
  type UserStreamTokenPayload,
} from '@qalart/shared';
import { DEFAULT_GUEST_WEB_ORIGIN, type OracleEdgeConfig } from './config.js';
import { ImagePipeline, isSafeImageSegment } from './images.js';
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
  imagePipeline: ImagePipeline;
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
  if (trustCfHeader) {
    const rawCf = req.headers['cf-connecting-ip'];
    const cfIp = (Array.isArray(rawCf) ? rawCf[0] : rawCf)?.trim();
    return cfIp && cfIp.length > 0 && cfIp.length <= 64 ? cfIp : 'missing-cf-ip';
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
  if (typeof obj.teamId === 'string' && obj.teamId.trim().length > 0 && obj.teamId.length <= 128) {
    event.teamId = obj.teamId.trim();
  }
  if (typeof obj.targetUid === 'string' && obj.targetUid.trim().length > 0 && obj.targetUid.length <= 128) {
    event.targetUid = obj.targetUid.trim();
  }
  if (Array.isArray(obj.targetUids)) {
    const uids = obj.targetUids
      .filter((u): u is string => typeof u === 'string' && u.trim().length > 0 && u.length <= 128)
      .map((u) => u.trim())
      .slice(0, 50);
    if (uids.length > 0) event.targetUids = uids;
  }
  if (Array.isArray(obj.targetEmails)) {
    const emails = obj.targetEmails
      .filter((e): e is string => typeof e === 'string' && e.trim().length > 0 && e.length <= 254)
      .map((e) => e.trim().toLowerCase())
      .slice(0, 50);
    if (emails.length > 0) event.targetEmails = emails;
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
  options: {
    nowMs?: () => number;
    dispatchBodyTimeoutMs?: number;
    onBeforeImageTransform?: () => Promise<void> | void;
  } = {},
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
    nowMs,
  });

  const nonceCache = new NonceCache({
    maxEntries: config.dispatchMaxNonces,
    windowMs: config.dispatchWindowMs,
  });

  const imagePipeline = new ImagePipeline({
    uploadDir: config.uploadDir ?? '/var/lib/qalart-api/uploads',
    maxBytes: config.imageMaxBytes,
    maxPixels: config.imageMaxPixels,
    maxConcurrentUploads: config.imageMaxConcurrentUploads,
    uploadTimeoutMs: config.imageUploadTimeoutMs,
    transformTimeoutMs: config.imageTransformTimeoutMs,
    onBeforeTransform: options.onBeforeImageTransform,
  });

  const allowedOrigins = new Set([
    'https://localhost',
    'http://localhost',
    'http://localhost:3000',
    'http://10.0.2.2:3000',
    'capacitor://localhost',
  ]);
  if (config.publicBaseUrl) {
    try {
      allowedOrigins.add(new URL(config.publicBaseUrl).origin);
    } catch {
      // Ignore malformed env URL.
    }
  }

  const guestWebOrigin =
    normalizeOrigin(config.guestWebOrigin?.trim() || DEFAULT_GUEST_WEB_ORIGIN) ??
    DEFAULT_GUEST_WEB_ORIGIN;

  const LOOPBACK_ORIGIN_RE = /^http:\/\/(?:127\.0\.0\.1|10\.0\.2\.2)(?::\d+)?$/;

  function isAllowedOrigin(origin: string, allowGuestWebOrigin = false): boolean {
    if (origin === guestWebOrigin) return allowGuestWebOrigin;
    return (
      allowedOrigins.has(origin) ||
      (!config.trustCfHeader && LOOPBACK_ORIGIN_RE.test(origin))
    );
  }

  function normalizeOrigin(raw: string): string | null {
    const trimmed = raw.trim();
    try {
      const parsed = new URL(trimmed);
      // Non-special schemes like capacitor:// serialize .origin as "null" per WHATWG URL spec.
      if (parsed.protocol === 'capacitor:') {
        return parsed.host ? `capacitor://${parsed.host}` : null;
      }
      return parsed.origin === 'null' ? null : parsed.origin;
    } catch {
      return null;
    }
  }

  function corsHeaders(
    req: IncomingMessage,
    options?: { methods?: string; headers?: string; allowGuestWebOrigin?: boolean },
  ): Record<string, string> {
    const rawOrigin = getHeaderString(req, 'origin');
    if (!rawOrigin) return {};
    const origin = normalizeOrigin(rawOrigin);
    if (!origin || !isAllowedOrigin(origin, options?.allowGuestWebOrigin ?? false)) return {};
    return {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': options?.methods ?? 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': options?.headers ?? 'Authorization, Content-Type',
      'Access-Control-Max-Age': '600',
      Vary: 'Origin',
    };
  }

  function streamCorsHeaders(
    req: IncomingMessage,
    allowGuestWebOrigin = false,
  ): Record<string, string> {
    const headers = corsHeaders(req, {
      methods: 'GET, OPTIONS',
      headers: 'Authorization, Cache-Control, Last-Event-ID',
      allowGuestWebOrigin,
    });
    // A browser page cannot read Retry-After of a refused stream unless it is exposed.
    if (headers['Access-Control-Allow-Origin']) {
      headers['Access-Control-Expose-Headers'] = 'Retry-After';
    }
    return headers;
  }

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

      // ============================================================
      // Stateless WebP Image Pipeline (/v1/images)
      // ============================================================
      if (pathname === '/v1/images' || pathname === '/v1/images/' || pathname.startsWith('/v1/images/')) {
        if (method === 'OPTIONS') {
          res.writeHead(204, {
            'X-Content-Type-Options': 'nosniff',
            ...corsHeaders(req),
          });
          res.end();
          return;
        }

        // POST /v1/images (Operator upload authenticated via Worker-minted streamToken)
        if (pathname === '/v1/images' || pathname === '/v1/images/') {
          if (method !== 'POST') {
            sendJson(res, 405, { error: 'Method not allowed.' }, corsHeaders(req));
            return;
          }
          const bearer = extractBearerToken(req);
          if (!bearer) {
            sendJson(res, 401, { error: 'Missing Authorization bearer token.' }, corsHeaders(req));
            return;
          }
          const verified = await verifyToken<Record<string, unknown>>(bearer, keys, {
            nowMs: nowMs(),
          });
          if (!verified.ok) {
            const status = verified.reason === 'not_configured' ? 500 : 401;
            sendJson(res, status, { error: `Invalid stream token: ${verified.reason}.` }, corsHeaders(req));
            return;
          }
          const scope = verified.payload.scope;
          const operatorId = verified.payload.operatorId;
          if (scope !== 'image_upload') {
            sendJson(res, 403, { error: 'Forbidden: image_upload token scope required.' }, corsHeaders(req));
            return;
          }
          if (typeof operatorId !== 'string' || !isSafeImageSegment(operatorId)) {
            sendJson(res, 401, { error: 'Invalid image upload token payload.' }, corsHeaders(req));
            return;
          }

          const result = await imagePipeline.handleUpload(req, operatorId);
          if (!result.ok) {
            const extraHeaders: Record<string, string> = { ...corsHeaders(req) };
            if (result.retryAfterSeconds !== undefined) {
              extraHeaders['Retry-After'] = String(result.retryAfterSeconds);
            }
            sendJson(res, result.status, { error: result.error }, extraHeaders);
            return;
          }
          sendJson(
            res,
            201,
            { id: result.id, path: result.path },
            corsHeaders(req),
          );
          return;
        }

        // GET / DELETE /v1/images/:operatorId/:imageId
        const rawPath = (req.url ?? '').split('?')[0] ?? '';
        const imageMatch = /^\/v1\/images\/([^/]+)\/([^/]+)$/.exec(rawPath);
        if (!imageMatch?.[1] || !imageMatch[2]) {
          sendJson(res, 400, { error: 'Invalid image path.' }, corsHeaders(req));
          return;
        }
        const operatorId = imageMatch[1];
        const imageId = imageMatch[2];
        if (!isSafeImageSegment(operatorId) || !isSafeImageSegment(imageId)) {
          sendJson(res, 400, { error: 'Invalid image identifier.' }, corsHeaders(req));
          return;
        }

        if (method === 'GET') {
          const found = await imagePipeline.readImage(operatorId, imageId);
          if (!found) {
            sendJson(res, 404, { error: 'Image not found.' }, corsHeaders(req));
            return;
          }
          res.writeHead(200, {
            'Content-Type': found.contentType,
            'Cache-Control': 'public, max-age=31536000, immutable',
            'X-Content-Type-Options': 'nosniff',
            'Cross-Origin-Resource-Policy': 'cross-origin',
            'Access-Control-Allow-Origin': '*',
            'Content-Length': String(found.buffer.byteLength),
          });
          res.end(found.buffer);
          return;
        }

        if (method === 'DELETE') {
          const bearer = extractBearerToken(req);
          if (!bearer) {
            sendJson(res, 401, { error: 'Missing Authorization bearer token.' }, corsHeaders(req));
            return;
          }
          const verified = await verifyToken<Record<string, unknown>>(bearer, keys, {
            nowMs: nowMs(),
          });
          if (!verified.ok) {
            const status = verified.reason === 'not_configured' ? 500 : 401;
            sendJson(res, status, { error: `Invalid stream token: ${verified.reason}.` }, corsHeaders(req));
            return;
          }
          const scope = verified.payload.scope;
          const tokenOpId = verified.payload.operatorId;
          if (scope !== 'image_upload') {
            sendJson(res, 403, { error: 'Forbidden: image_upload token scope required.' }, corsHeaders(req));
            return;
          }
          if (typeof tokenOpId !== 'string') {
            sendJson(res, 401, { error: 'Invalid image token payload.' }, corsHeaders(req));
            return;
          }
          if (tokenOpId !== operatorId) {
            sendJson(res, 403, { error: 'Cannot delete another operator image.' }, corsHeaders(req));
            return;
          }
          const deleted = await imagePipeline.deleteImage(operatorId, imageId);
          if (!deleted) {
            sendJson(res, 404, { error: 'Image not found.' }, corsHeaders(req));
            return;
          }
          res.writeHead(204, {
            'X-Content-Type-Options': 'nosniff',
            ...corsHeaders(req),
          });
          res.end();
          return;
        }

        sendJson(res, 405, { error: 'Method not allowed.' }, corsHeaders(req));
        return;
      }

      // User/Team real-time SSE: GET /v2/stream/user
      if (pathname === '/v2/stream/user') {
        const streamCors = streamCorsHeaders(req);
        if (method === 'OPTIONS') {
          res.writeHead(204, {
            'X-Content-Type-Options': 'nosniff',
            ...streamCors,
          });
          res.end();
          return;
        }
        if (method !== 'GET') {
          sendJson(res, 405, { error: 'Method not allowed.' }, streamCors);
          return;
        }
        if (hasForbiddenQueryToken(url)) {
          sendJson(
            res,
            401,
            {
              error: 'Tokens must be provided in the Authorization header, never in the query string.',
            },
            streamCors,
          );
          return;
        }
        const bearer = extractBearerToken(req);
        if (!bearer) {
          sendJson(res, 401, { error: 'Missing Authorization bearer token.' }, streamCors);
          return;
        }
        const verified = await verifyToken<UserStreamTokenPayload>(bearer, keys, {
          nowMs: nowMs(),
        });
        if (!verified.ok) {
          const status = verified.reason === 'not_configured' ? 500 : 401;
          sendJson(res, status, { error: `Invalid user stream token: ${verified.reason}.` }, streamCors);
          return;
        }
        if (
          verified.payload.typ !== 'user_stream' ||
          verified.payload.scope !== 'user_stream' ||
          typeof verified.payload.sub !== 'string' ||
          verified.payload.sub.trim().length === 0
        ) {
          sendJson(res, 401, { error: 'Invalid user stream token scope.' }, streamCors);
          return;
        }

        const result = hub.registerUserStream({
          res,
          userUid: verified.payload.sub.trim(),
          ...(typeof verified.payload.email === 'string' && verified.payload.email.trim().length > 0
            ? { userEmail: verified.payload.email.trim().toLowerCase() }
            : {}),
          clientIp: getClientIp(req, config.trustCfHeader),
          corsHeaders: streamCors,
        });
        if (!result.ok) {
          sendJson(res, result.status, { error: result.reason }, {
            ...streamCors,
            'Retry-After': String(result.retryAfterSeconds),
          });
        }
        return;
      }

      // Operator/Team SSE: GET /v2/stream/queues/:queueId
      const queueStreamMatch = /^\/v2\/stream\/queues\/([^/]+)$/.exec(pathname);
      if (queueStreamMatch?.[1]) {
        const streamCors = streamCorsHeaders(req);
        if (method === 'OPTIONS') {
          res.writeHead(204, {
            'X-Content-Type-Options': 'nosniff',
            ...streamCors,
          });
          res.end();
          return;
        }
        if (method !== 'GET') {
          sendJson(res, 405, { error: 'Method not allowed.' }, streamCors);
          return;
        }
        if (hasForbiddenQueryToken(url)) {
          sendJson(
            res,
            401,
            {
              error: 'Tokens must be provided in the Authorization header, never in the query string.',
            },
            streamCors,
          );
          return;
        }
        const queueId = safeDecode(queueStreamMatch[1]);
        if (!queueId) {
          sendJson(res, 400, { error: 'Invalid queue identifier.' }, streamCors);
          return;
        }
        const bearer = extractBearerToken(req);
        if (!bearer) {
          sendJson(res, 401, { error: 'Missing Authorization bearer token.' }, streamCors);
          return;
        }
        const verified = await verifyToken<StreamTokenPayload>(bearer, keys, {
          nowMs: nowMs(),
        });
        if (!verified.ok) {
          const status = verified.reason === 'not_configured' ? 500 : 401;
          sendJson(res, status, { error: `Invalid stream token: ${verified.reason}.` }, streamCors);
          return;
        }
        if (
          verified.payload.scope !== 'stream' ||
          typeof verified.payload.queueId !== 'string' ||
          (verified.payload.typ !== undefined && verified.payload.typ !== 'stream')
        ) {
          sendJson(res, 401, { error: 'Invalid stream token scope.' }, streamCors);
          return;
        }
        if (verified.payload.queueId !== queueId) {
          sendJson(res, 403, { error: 'Stream token does not match this queue.' }, streamCors);
          return;
        }

        const memberUid =
          typeof verified.payload.memberUid === 'string' &&
          verified.payload.memberUid.trim().length > 0
            ? verified.payload.memberUid.trim()
            : typeof verified.payload.operatorId === 'string' &&
                verified.payload.operatorId.trim().length > 0
              ? verified.payload.operatorId.trim()
              : undefined;

        const tokenIssuedAt =
          typeof verified.payload.iat === 'number' && Number.isFinite(verified.payload.iat)
            ? verified.payload.iat
            : 0;
        if (memberUid && hub.isMemberRevoked(queueId, memberUid, tokenIssuedAt)) {
          sendJson(res, 403, { error: 'Team membership revoked.' }, streamCors);
          return;
        }

        const result = hub.registerOperatorStream({
          res,
          queueId,
          ...(memberUid ? { memberUid } : {}),
          clientIp: getClientIp(req, config.trustCfHeader),
          corsHeaders: streamCors,
        });
        if (!result.ok) {
          sendJson(res, result.status, { error: result.reason }, {
            ...streamCors,
            'Retry-After': String(result.retryAfterSeconds),
          });
        }
        return;
      }

      // Guest SSE: GET /v2/stream/tickets/:ticketId
      const ticketStreamMatch = /^\/v2\/stream\/tickets\/([^/]+)$/.exec(pathname);
      if (ticketStreamMatch?.[1]) {
        const streamCors = streamCorsHeaders(req, true);
        if (method === 'OPTIONS') {
          res.writeHead(204, {
            'X-Content-Type-Options': 'nosniff',
            ...streamCors,
          });
          res.end();
          return;
        }
        if (method !== 'GET') {
          sendJson(res, 405, { error: 'Method not allowed.' }, streamCors);
          return;
        }
        if (hasForbiddenQueryToken(url)) {
          sendJson(
            res,
            401,
            {
              error: 'Tokens must be provided in the Authorization header, never in the query string.',
            },
            streamCors,
          );
          return;
        }
        const ticketId = safeDecode(ticketStreamMatch[1]);
        if (!ticketId) {
          sendJson(res, 400, { error: 'Invalid ticket identifier.' }, streamCors);
          return;
        }
        const bearer = extractBearerToken(req);
        if (!bearer) {
          sendJson(res, 401, { error: 'Missing Authorization bearer token.' }, streamCors);
          return;
        }
        const verified = await verifyToken<TicketTokenPayload>(bearer, keys, {
          nowMs: nowMs(),
        });
        if (!verified.ok) {
          const status = verified.reason === 'not_configured' ? 500 : 401;
          sendJson(res, status, { error: `Invalid ticket token: ${verified.reason}.` }, streamCors);
          return;
        }
        if (
          verified.payload.typ !== 'ticket' ||
          typeof verified.payload.ticketId !== 'string' ||
          typeof verified.payload.queueId !== 'string'
        ) {
          sendJson(res, 401, { error: 'Invalid ticket token payload.' }, streamCors);
          return;
        }
        if (verified.payload.ticketId !== ticketId) {
          sendJson(res, 403, { error: 'Ticket token does not match this ticket.' }, streamCors);
          return;
        }

        const result = hub.registerGuestStream({
          res,
          queueId: verified.payload.queueId,
          ticketId,
          clientIp: getClientIp(req, config.trustCfHeader),
          corsHeaders: streamCors,
        });
        if (!result.ok) {
          sendJson(res, result.status, { error: result.reason }, {
            ...streamCors,
            'Retry-After': String(result.retryAfterSeconds),
          });
        }
        return;
      }

      // Worker -> Oracle internal signed orphan image deletion
      if (pathname === '/internal/images/delete') {
        if (method !== 'POST') {
          sendJson(res, 405, { error: 'Method not allowed.' });
          return;
        }
        const bodyResult = await readRawBody(req, MAX_DISPATCH_BYTES, dispatchBodyTimeoutMs);
        if (!bodyResult.ok) {
          sendJson(res, bodyResult.status, { error: 'Invalid request body.' });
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
          sendJson(res, status, { error: `Image delete rejected: ${verified.reason}.` });
          return;
        }
        if (!nonceCache.claim(nonce!, currentNowMs)) {
          sendJson(res, 403, { error: 'Image delete rejected: replay nonce detected.' });
          return;
        }

        let parsed: unknown;
        try {
          parsed = JSON.parse(bodyResult.body);
        } catch {
          sendJson(res, 400, { error: 'Invalid JSON payload.' });
          return;
        }
        const obj = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
        const operatorId = typeof obj?.operatorId === 'string' ? obj.operatorId.trim() : '';
        const imagePath = typeof obj?.imagePath === 'string' ? obj.imagePath.trim() : '';
        const parts = imagePath.split('/');
        if (
          !operatorId ||
          parts.length !== 5 ||
          parts[0] !== '' ||
          parts[1] !== 'v1' ||
          parts[2] !== 'images' ||
          parts[3] !== operatorId ||
          !isSafeImageSegment(operatorId) ||
          !isSafeImageSegment(parts[4]!)
        ) {
          sendJson(res, 400, { error: 'Invalid operatorId or imagePath.' });
          return;
        }
        const deleted = await imagePipeline.deleteImage(operatorId, parts[4]!);
        sendJson(res, 200, { deleted });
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
    imagePipeline,
    close: () =>
      new Promise<void>((resolve) => {
        hub.closeAll();
        server.close(() => resolve());
      }),
  };
}
