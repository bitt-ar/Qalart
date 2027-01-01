import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import {
  STREAM_TOKEN_TTL_MS,
  TICKET_TOKEN_TTL_MS,
  signDispatchPayload,
  signToken,
  type QueueDeltaEvent,
  type StreamTokenPayload,
  type TicketTokenPayload,
} from '@qalart/shared';
import { loadConfig, type OracleEdgeConfig } from '../src/config.js';
import { createOracleServer, type OracleEdgeServer } from '../src/server.js';

const PRIMARY_SECRET = 'oracle-hmac-primary-secret-key-32-bytes';
const PREV_SECRET = 'oracle-hmac-previous-secret-key-32-bytes';

function makeConfig(overrides: Partial<OracleEdgeConfig> = {}): OracleEdgeConfig {
  return {
    host: '127.0.0.1',
    port: 0,
    hmacSecret: PRIMARY_SECRET,
    hmacSecretPrev: PREV_SECRET,
    sseMaxGuest: 420,
    sseMaxOperator: 80,
    sseMaxPerIp: 50,
    sseHeartbeatMs: 25_000,
    sseMaxWritableBytes: 65_536,
    dispatchWindowMs: 60_000,
    dispatchMaxNonces: 1000,
    trustCfHeader: true,
    retryAfterSeconds: 5,
    ...overrides,
  };
}

interface SseClientHandle {
  status: number;
  headers: http.IncomingHttpHeaders;
  events: string[];
  rawChunks: string[];
  waitForText: (substring: string, timeoutMs?: number) => Promise<void>;
  waitForClose: (timeoutMs?: number) => Promise<void>;
  close: () => void;
}

async function openRawSse(
  port: number,
  path: string,
  headers: Record<string, string>,
): Promise<SseClientHandle> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path,
        method: 'GET',
        headers,
      },
      (res) => {
        const events: string[] = [];
        const rawChunks: string[] = [];
        let buffer = '';
        let closed = false;
        const listeners: Array<() => void> = [];
        const closeListeners: Array<() => void> = [];

        const notify = () => {
          for (const fn of [...listeners]) fn();
        };
        const notifyClose = () => {
          if (closed) return;
          closed = true;
          for (const fn of [...closeListeners]) fn();
        };

        res.setEncoding('utf8');
        res.on('data', (chunk: string) => {
          rawChunks.push(chunk);
          buffer += chunk;
          const parts = buffer.split('\n\n');
          buffer = parts.pop() ?? '';
          for (const part of parts) {
            if (part.startsWith('data: ')) {
              events.push(part.slice('data: '.length));
            }
          }
          notify();
        });
        res.on('end', notifyClose);
        res.on('close', notifyClose);
        res.on('error', notifyClose);

        resolve({
          status: res.statusCode ?? 0,
          headers: res.headers,
          events,
          rawChunks,
          waitForText: (substring: string, timeoutMs = 3000) =>
            new Promise<void>((resWait, rejWait) => {
              const joined = () => rawChunks.join('');
              if (joined().includes(substring)) {
                resWait();
                return;
              }
              const timer = setTimeout(() => {
                rejWait(new Error(`Timed out waiting for "${substring}". Got: ${joined()}`));
              }, timeoutMs);
              const check = () => {
                if (joined().includes(substring)) {
                  clearTimeout(timer);
                  const idx = listeners.indexOf(check);
                  if (idx >= 0) listeners.splice(idx, 1);
                  resWait();
                }
              };
              listeners.push(check);
            }),
          waitForClose: (timeoutMs = 3000) =>
            new Promise<void>((resWait, rejWait) => {
              if (closed) {
                resWait();
                return;
              }
              const timer = setTimeout(() => {
                rejWait(new Error('Timed out waiting for SSE close.'));
              }, timeoutMs);
              closeListeners.push(() => {
                clearTimeout(timer);
                resWait();
              });
            }),
          close: () => {
            req.destroy();
            res.destroy();
          },
        });
      },
    );
    req.on('error', reject);
    req.end();
  });
}

async function startServer(
  overrides: Partial<OracleEdgeConfig> = {},
  options: { nowMs?: () => number; dispatchBodyTimeoutMs?: number } = {},
): Promise<{ instance: OracleEdgeServer; port: number; baseUrl: string }> {
  const instance = createOracleServer(makeConfig(overrides), options);
  await new Promise<void>((resolve) => instance.server.listen(0, '127.0.0.1', resolve));
  const { port } = instance.server.address() as AddressInfo;
  return { instance, port, baseUrl: `http://127.0.0.1:${port}` };
}

async function makeTicketToken(
  ticketId: string,
  queueId: string,
  secret = PRIMARY_SECRET,
  nowMs = Date.now(),
  ttlMs = TICKET_TOKEN_TTL_MS,
): Promise<string> {
  const payload: TicketTokenPayload = {
    typ: 'ticket',
    ticketId,
    queueId,
    guestDeviceId: `dev_${ticketId}`,
    iat: nowMs,
    exp: nowMs + ttlMs,
  };
  return signToken(payload, secret);
}

async function makeStreamToken(
  queueId: string,
  operatorId = 'op_1',
  secret = PRIMARY_SECRET,
  nowMs = Date.now(),
  ttlMs = STREAM_TOKEN_TTL_MS,
): Promise<string> {
  const payload: StreamTokenPayload = {
    typ: 'stream',
    scope: 'stream',
    queueId,
    operatorId,
    iat: nowMs,
    exp: nowMs + ttlMs,
  };
  return signToken(payload, secret);
}

async function sendDispatch(
  baseUrl: string,
  event: QueueDeltaEvent,
  options: { secret?: string; timestampMs?: number; nonce?: string; rawBody?: string } = {},
): Promise<Response> {
  const rawBody = options.rawBody ?? JSON.stringify(event);
  const signed = await signDispatchPayload(
    rawBody,
    options.secret ?? PRIMARY_SECRET,
    options.timestampMs ?? Date.now(),
    options.nonce,
  );
  return fetch(`${baseUrl}/internal/dispatch`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Qalart-Timestamp': signed.timestamp,
      'X-Qalart-Nonce': signed.nonce,
      'X-Qalart-Signature': signed.signature,
    },
    body: rawBody,
  });
}

describe('Oracle Edge (qalart-api) HTTP/SSE seam', () => {
  const servers: OracleEdgeServer[] = [];

  afterEach(async () => {
    while (servers.length > 0) {
      await servers.pop()!.close();
    }
  });

  it('serves /ping and /health with active stream counters', async () => {
    const { instance, baseUrl, port } = await startServer();
    servers.push(instance);

    const ping = await fetch(`${baseUrl}/ping`);
    expect(ping.status).toBe(200);
    expect(await ping.json()).toEqual({ pong: true });

    const health0 = await fetch(`${baseUrl}/health`);
    expect(health0.status).toBe(200);
    expect(await health0.json()).toEqual({
      status: 'ok',
      activeGuestStreams: 0,
      activeOperatorStreams: 0,
    });

    const gTok = await makeTicketToken('tk_1', 'q_1');
    const opTok = await makeStreamToken('q_1');
    const gStream = await openRawSse(port, '/v2/stream/tickets/tk_1', {
      Authorization: `Bearer ${gTok}`,
      'CF-Connecting-IP': '198.51.100.1',
    });
    const opStream = await openRawSse(port, '/v2/stream/queues/q_1', {
      Authorization: `Bearer ${opTok}`,
      'CF-Connecting-IP': '198.51.100.2',
    });

    expect(gStream.status).toBe(200);
    expect(opStream.status).toBe(200);

    const health1 = await (await fetch(`${baseUrl}/health`)).json();
    expect(health1).toEqual({
      status: 'ok',
      activeGuestStreams: 1,
      activeOperatorStreams: 1,
    });

    gStream.close();
    opStream.close();
  });

  it('enforces Authorization header only (rejects query-string tokens), dual-key rotation, expiry, and ID matching', async () => {
    const { instance, port } = await startServer();
    servers.push(instance);

    const gTok = await makeTicketToken('tk_1', 'q_1');
    const opTok = await makeStreamToken('q_1');
    const gTokPrev = await makeTicketToken('tk_prev', 'q_1', PREV_SECRET);
    const opTokPrev = await makeStreamToken('q_1', 'op_prev', PREV_SECRET);
    const expired = await makeTicketToken('tk_exp', 'q_1', PRIMARY_SECRET, Date.now() - 10_000, 1000);

    // Query-string tokens strictly rejected even with valid Authorization header.
    const qRejected1 = await openRawSse(port, `/v2/stream/tickets/tk_1?token=${gTok}`, {
      Authorization: `Bearer ${gTok}`,
      'CF-Connecting-IP': '198.51.100.1',
    });
    expect(qRejected1.status).toBe(401);
    qRejected1.close();

    const qRejected2 = await openRawSse(port, `/v2/stream/queues/q_1?streamToken=${opTok}`, {
      Authorization: `Bearer ${opTok}`,
      'CF-Connecting-IP': '198.51.100.1',
    });
    expect(qRejected2.status).toBe(401);
    qRejected2.close();

    // Missing Authorization rejected.
    const missingAuth = await openRawSse(port, '/v2/stream/tickets/tk_1', {
      'CF-Connecting-IP': '198.51.100.1',
    });
    expect(missingAuth.status).toBe(401);
    missingAuth.close();

    // Mismatched ticketId / queueId rejected with 403.
    const wrongTicket = await openRawSse(port, '/v2/stream/tickets/tk_other', {
      Authorization: `Bearer ${gTok}`,
      'CF-Connecting-IP': '198.51.100.1',
    });
    expect(wrongTicket.status).toBe(403);
    wrongTicket.close();

    const wrongQueue = await openRawSse(port, '/v2/stream/queues/q_other', {
      Authorization: `Bearer ${opTok}`,
      'CF-Connecting-IP': '198.51.100.1',
    });
    expect(wrongQueue.status).toBe(403);
    wrongQueue.close();

    // Expired token rejected with 401.
    const expRes = await openRawSse(port, '/v2/stream/tickets/tk_exp', {
      Authorization: `Bearer ${expired}`,
      'CF-Connecting-IP': '198.51.100.1',
    });
    expect(expRes.status).toBe(401);
    expRes.close();

    // Wrong scope: guest ticketToken cannot open operator queue stream.
    const crossScope = await openRawSse(port, '/v2/stream/queues/q_1', {
      Authorization: `Bearer ${gTok}`,
      'CF-Connecting-IP': '198.51.100.1',
    });
    expect(crossScope.status).toBe(401);
    crossScope.close();

    // Dual-key rotation: HMAC_SECRET_PREV accepted for both Guest & Operator streams.
    const prevGuest = await openRawSse(port, '/v2/stream/tickets/tk_prev', {
      Authorization: `Bearer ${gTokPrev}`,
      'CF-Connecting-IP': '198.51.100.1',
    });
    expect(prevGuest.status).toBe(200);
    const prevOp = await openRawSse(port, '/v2/stream/queues/q_1', {
      Authorization: `Bearer ${opTokPrev}`,
      'CF-Connecting-IP': '198.51.100.2',
    });
    expect(prevOp.status).toBe(200);

    prevGuest.close();
    prevOp.close();
  });

  it('evicts previous stream for the same ticketToken even when at maxGuest capacity', async () => {
    const { instance, port, baseUrl } = await startServer({ sseMaxGuest: 1 });
    servers.push(instance);

    const tok1 = await makeTicketToken('tk_1', 'q_1');
    const tok2 = await makeTicketToken('tk_2', 'q_1');

    const first = await openRawSse(port, '/v2/stream/tickets/tk_1', {
      Authorization: `Bearer ${tok1}`,
      'CF-Connecting-IP': '198.51.100.10',
    });
    expect(first.status).toBe(200);

    // Different ticketToken hits graceful 503 with Retry-After.
    const saturated = await openRawSse(port, '/v2/stream/tickets/tk_2', {
      Authorization: `Bearer ${tok2}`,
      'CF-Connecting-IP': '198.51.100.11',
    });
    expect(saturated.status).toBe(503);
    expect(saturated.headers['retry-after']).toBe('5');
    saturated.close();

    // Same ticketToken cleanly evicts old connection and succeeds with 200.
    const replacement = await openRawSse(port, '/v2/stream/tickets/tk_1', {
      Authorization: `Bearer ${tok1}`,
      'CF-Connecting-IP': '198.51.100.10',
    });
    expect(replacement.status).toBe(200);
    await first.waitForClose();

    const health = await (await fetch(`${baseUrl}/health`)).json();
    expect(health).toEqual({
      status: 'ok',
      activeGuestStreams: 1,
      activeOperatorStreams: 0,
    });

    replacement.close();
  });

  it('evicts previous stream for the same ticketId even when a freshly rotated ticketToken is used (D1)', async () => {
    const { instance, port, baseUrl } = await startServer({ sseMaxGuest: 1 });
    servers.push(instance);

    const now = Date.now();
    const tok1 = await makeTicketToken('tk_rotate', 'q_1', PRIMARY_SECRET, now);
    const tok2 = await makeTicketToken('tk_rotate', 'q_1', PRIMARY_SECRET, now + 1000);
    expect(tok2).not.toBe(tok1);

    const first = await openRawSse(port, '/v2/stream/tickets/tk_rotate', {
      Authorization: `Bearer ${tok1}`,
      'CF-Connecting-IP': '198.51.100.30',
    });
    expect(first.status).toBe(200);
    await first.waitForText(': connected\n\n');

    // Freshly minted second ticketToken for the SAME ticketId must evict the first connection.
    const second = await openRawSse(port, '/v2/stream/tickets/tk_rotate', {
      Authorization: `Bearer ${tok2}`,
      'CF-Connecting-IP': '198.51.100.30',
    });
    expect(second.status).toBe(200);
    await first.waitForClose();

    const health = await (await fetch(`${baseUrl}/health`)).json();
    expect(health).toEqual({
      status: 'ok',
      activeGuestStreams: 1,
      activeOperatorStreams: 0,
    });

    second.close();
  });

  it('returns 408 Request Timeout when /internal/dispatch body stalls past the read deadline (F3)', async () => {
    const { instance, port } = await startServer({}, { dispatchBodyTimeoutMs: 120 });
    servers.push(instance);

    const status = await new Promise<number>((resolve, reject) => {
      const req = http.request(
        {
          host: '127.0.0.1',
          port,
          path: '/internal/dispatch',
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Transfer-Encoding': 'chunked',
          },
        },
        (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        },
      );
      req.on('error', reject);
      // Send partial chunk and deliberately never call req.end().
      req.write('{"type":"queue_updated"');
    });

    expect(status).toBe(408);
  });

  it('retains replay nonces for the full 2 * windowMs clock-skew window (sweep)', async () => {
    let now = 1_766_000_000_000;
    const { instance, baseUrl } = await startServer(
      { dispatchWindowMs: 60_000 },
      { nowMs: () => now },
    );
    servers.push(instance);

    const event: QueueDeltaEvent = {
      type: 'queue_updated',
      queueId: 'q_nonce',
      version: 1,
    };

    const first = await sendDispatch(baseUrl, event, {
      timestampMs: now,
      nonce: 'n-two-window',
    });
    expect(first.status).toBe(200);

    // At +119s with a valid fresh timestamp (+119s), the nonce must still be rejected.
    now += 119_000;
    const stillReplayed = await sendDispatch(baseUrl, event, {
      timestampMs: now,
      nonce: 'n-two-window',
    });
    expect(stillReplayed.status).toBe(403);

    // Once >= 2 * windowMs (120s) has elapsed, the nonce expires and is accepted again.
    now += 1_000;
    const afterExpiry = await sendDispatch(baseUrl, event, {
      timestampMs: now,
      nonce: 'n-two-window',
    });
    expect(afterExpiry.status).toBe(200);
  });

  it('enforces global operator cap and per-CF-Connecting-IP flood backstop with 503', async () => {
    const { instance, port } = await startServer({
      sseMaxGuest: 10,
      sseMaxOperator: 1,
      sseMaxPerIp: 2,
    });
    servers.push(instance);

    const op1Tok = await makeStreamToken('q_1');
    const op2Tok = await makeStreamToken('q_2');
    const g1Tok = await makeTicketToken('tk_1', 'q_1');
    const g2Tok = await makeTicketToken('tk_2', 'q_1');

    const op1 = await openRawSse(port, '/v2/stream/queues/q_1', {
      Authorization: `Bearer ${op1Tok}`,
      'CF-Connecting-IP': '203.0.113.5',
    });
    expect(op1.status).toBe(200);

    // Operator cap (1) blocks second operator from a different IP.
    const op2 = await openRawSse(port, '/v2/stream/queues/q_2', {
      Authorization: `Bearer ${op2Tok}`,
      'CF-Connecting-IP': '203.0.113.9',
    });
    expect(op2.status).toBe(503);
    expect(op2.headers['retry-after']).toBe('5');
    op2.close();

    // Same CF-Connecting-IP allows 1 more guest (total 2 on IP), then blocks 3rd with 503.
    const g1 = await openRawSse(port, '/v2/stream/tickets/tk_1', {
      Authorization: `Bearer ${g1Tok}`,
      'CF-Connecting-IP': '203.0.113.5',
    });
    expect(g1.status).toBe(200);

    const g2Blocked = await openRawSse(port, '/v2/stream/tickets/tk_2', {
      Authorization: `Bearer ${g2Tok}`,
      'CF-Connecting-IP': '203.0.113.5',
    });
    expect(g2Blocked.status).toBe(503);
    g2Blocked.close();

    // Different CF-Connecting-IP still succeeds cleanly.
    const g2Ok = await openRawSse(port, '/v2/stream/tickets/tk_2', {
      Authorization: `Bearer ${g2Tok}`,
      'CF-Connecting-IP': '203.0.113.6',
    });
    expect(g2Ok.status).toBe(200);

    op1.close();
    g1.close();
    g2Ok.close();
  });

  it('emits shared : keepalive\\n\\n heartbeat frames', async () => {
    const { instance, port } = await startServer({ sseHeartbeatMs: 60 });
    servers.push(instance);

    const gTok = await makeTicketToken('tk_hb', 'q_hb');
    const gStream = await openRawSse(port, '/v2/stream/tickets/tk_hb', {
      Authorization: `Bearer ${gTok}`,
      'CF-Connecting-IP': '198.51.100.20',
    });
    expect(gStream.status).toBe(200);

    await gStream.waitForText(': keepalive\n\n', 1000);
    gStream.close();
  });

  it('evicts slow consumers when writable buffer exceeds maxWritableBytes', async () => {
    const { instance, port } = await startServer({ sseMaxWritableBytes: 1024 });
    servers.push(instance);

    const mockRes = new http.ServerResponse(new http.IncomingMessage(null as never));
    let destroyed = false;
    Object.defineProperty(mockRes, 'writableLength', { get: () => 2048 });
    mockRes.writeHead = () => mockRes;
    mockRes.flushHeaders = () => {};
    mockRes.write = () => true;
    mockRes.destroy = () => {
      destroyed = true;
      return mockRes;
    };

    const reg = instance.hub.registerOperatorStream({
      res: mockRes,
      queueId: 'q_slow',
      clientIp: '198.51.100.55',
    });
    expect(reg.ok).toBe(true);
    // Initial `: connected` frame immediately detects > maxWritableBytes and evicts.
    expect(destroyed).toBe(true);
    expect(instance.hub.activeOperatorStreams).toBe(0);

    // Also ensure a real socket on the server still works after slow-consumer eviction.
    const opTok = await makeStreamToken('q_slow');
    const healthy = await openRawSse(port, '/v2/stream/queues/q_slow', {
      Authorization: `Bearer ${opTok}`,
      'CF-Connecting-IP': '198.51.100.56',
    });
    expect(healthy.status).toBe(200);
    healthy.close();
  });

  it('validates /internal/dispatch dual-key HMAC, ±60s window, and replay nonce cache', async () => {
    let now = 1_766_000_000_000;
    const { instance, baseUrl } = await startServer({}, { nowMs: () => now });
    servers.push(instance);

    const event: QueueDeltaEvent = {
      type: 'ticket_called',
      queueId: 'q_1',
      ticketId: 'tk_1',
      version: 2,
      eventSeq: 2,
    };

    // Out-of-window timestamp rejected (401).
    const staleRes = await sendDispatch(baseUrl, event, {
      timestampMs: now - 60_001,
      nonce: 'n-stale',
    });
    expect(staleRes.status).toBe(401);

    // Bad HMAC rejected (401) and does NOT consume nonce!
    const badSigRes = await sendDispatch(baseUrl, event, {
      secret: 'completely-wrong-secret-key-32-chars',
      timestampMs: now,
      nonce: 'n-reusable-after-bad-sig',
    });
    expect(badSigRes.status).toBe(401);

    // Same nonce with valid primary HMAC succeeds (200).
    const okRes = await sendDispatch(baseUrl, event, {
      secret: PRIMARY_SECRET,
      timestampMs: now,
      nonce: 'n-reusable-after-bad-sig',
    });
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({ delivered: 0 });

    // Replaying that exact nonce inside the window is rejected with 403!
    const replayRes = await sendDispatch(baseUrl, event, {
      secret: PRIMARY_SECRET,
      timestampMs: now + 5000,
      nonce: 'n-reusable-after-bad-sig',
    });
    expect(replayRes.status).toBe(403);

    // HMAC_SECRET_PREV is accepted during rotation.
    const prevRes = await sendDispatch(baseUrl, event, {
      secret: PREV_SECRET,
      timestampMs: now,
      nonce: 'n-prev-secret',
    });
    expect(prevRes.status).toBe(200);

    // Advance past the 60s window and verify invalid payload returns 400.
    now += 61_000;
    const badPayload = await sendDispatch(baseUrl, event, {
      timestampMs: now,
      nonce: 'n-bad-body',
      rawBody: JSON.stringify({ type: 'unknown_event', queueId: '', version: 0 }),
    });
    expect(badPayload.status).toBe(400);
  });

  it('propagates signed dispatch deltas live across Operator and Guest clients without cross-guest PII leak', async () => {
    const { instance, baseUrl, port } = await startServer();
    servers.push(instance);

    const opTok = await makeStreamToken('q_live');
    const g1Tok = await makeTicketToken('tk_1', 'q_live');
    const g2Tok = await makeTicketToken('tk_2', 'q_live');

    const opStream = await openRawSse(port, '/v2/stream/queues/q_live', {
      Authorization: `Bearer ${opTok}`,
      'CF-Connecting-IP': '198.51.100.1',
    });
    const g1Stream = await openRawSse(port, '/v2/stream/tickets/tk_1', {
      Authorization: `Bearer ${g1Tok}`,
      'CF-Connecting-IP': '198.51.100.2',
    });
    const g2Stream = await openRawSse(port, '/v2/stream/tickets/tk_2', {
      Authorization: `Bearer ${g2Tok}`,
      'CF-Connecting-IP': '198.51.100.3',
    });

    await Promise.all([
      opStream.waitForText(': connected\n\n'),
      g1Stream.waitForText(': connected\n\n'),
      g2Stream.waitForText(': connected\n\n'),
    ]);

    const t0 = performance.now();
    const res = await sendDispatch(baseUrl, {
      type: 'ticket_called',
      queueId: 'q_live',
      ticketId: 'tk_1',
      version: 7,
      eventSeq: 2,
      payload: { guestName: 'Private Guest Name' },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ delivered: 3 });

    await Promise.all([
      opStream.waitForText('"version":7'),
      g1Stream.waitForText('"version":7'),
      g2Stream.waitForText('"version":7'),
    ]);
    const elapsedMs = performance.now() - t0;
    expect(elapsedMs).toBeLessThan(1000);

    // Operator and matching Guest receive the full event.
    expect(JSON.parse(opStream.events[0]!)).toMatchObject({
      type: 'ticket_called',
      queueId: 'q_live',
      ticketId: 'tk_1',
      version: 7,
      eventSeq: 2,
    });
    expect(JSON.parse(g1Stream.events[0]!)).toMatchObject({
      type: 'ticket_called',
      queueId: 'q_live',
      ticketId: 'tk_1',
      version: 7,
      eventSeq: 2,
    });

    // Other Guest receives ONLY a sanitized queue version bump (no ticketId, no guestName PII!).
    const g2Event = JSON.parse(g2Stream.events[0]!) as Record<string, unknown>;
    expect(g2Event).toEqual({
      type: 'queue_updated',
      queueId: 'q_live',
      version: 7,
    });
    expect('ticketId' in g2Event).toBe(false);
    expect('payload' in g2Event).toBe(false);

    opStream.close();
    g1Stream.close();
    g2Stream.close();
  });

  it('delivers team_kicked ONLY to the kicked targetUid, closes that socket, rejects pre-kick token with 403, and allows freshly minted token after re-invite', async () => {
    let fakeNow = Date.now();
    const { instance, baseUrl, port } = await startServer({}, { nowMs: () => fakeNow });
    servers.push(instance);

    const ownerToken = await signToken<StreamTokenPayload>(
      {
        typ: 'stream',
        scope: 'stream',
        queueId: 'q_team_1',
        operatorId: 'uid-owner',
        memberUid: 'uid-owner',
        iat: fakeNow,
        exp: fakeNow + STREAM_TOKEN_TTL_MS,
      },
      PRIMARY_SECRET,
    );
    const kickedToken = await signToken<StreamTokenPayload>(
      {
        typ: 'stream',
        scope: 'stream',
        queueId: 'q_team_1',
        operatorId: 'uid-staff',
        memberUid: 'uid-staff',
        iat: fakeNow,
        exp: fakeNow + STREAM_TOKEN_TTL_MS,
      },
      PRIMARY_SECRET,
    );
    const guestToken = await signToken<TicketTokenPayload>(
      {
        typ: 'ticket',
        ticketId: 'tk_team_g1',
        queueId: 'q_team_1',
        guestDeviceId: 'dev_team_g1',
        iat: fakeNow,
        exp: fakeNow + TICKET_TOKEN_TTL_MS,
      },
      PRIMARY_SECRET,
    );

    const ownerStream = await openRawSse(port, '/v2/stream/queues/q_team_1', {
      Authorization: `Bearer ${ownerToken}`,
      'CF-Connecting-IP': '198.51.100.30',
    });
    const kickedStream = await openRawSse(port, '/v2/stream/queues/q_team_1', {
      Authorization: `Bearer ${kickedToken}`,
      'CF-Connecting-IP': '198.51.100.31',
    });
    const guestStream = await openRawSse(port, '/v2/stream/tickets/tk_team_g1', {
      Authorization: `Bearer ${guestToken}`,
      'CF-Connecting-IP': '198.51.100.32',
    });

    await Promise.all([
      ownerStream.waitForText(': connected'),
      kickedStream.waitForText(': connected'),
      guestStream.waitForText(': connected'),
    ]);

    // Advance clock slightly so revocation timestamp > pre-kick iat.
    fakeNow += 1000;
    const kickRes = await sendDispatch(baseUrl, {
      type: 'team_kicked',
      queueId: 'q_team_1',
      teamId: 'team_1',
      targetUid: 'uid-staff',
      version: 9,
    });
    expect(kickRes.status).toBe(200);
    expect(await kickRes.json()).toEqual({ delivered: 1 });

    // Kicked member receives team_kicked AND socket closes immediately.
    await kickedStream.waitForText('"type":"team_kicked"');
    await kickedStream.waitForClose();
    expect(JSON.parse(kickedStream.events[0]!)).toMatchObject({
      type: 'team_kicked',
      queueId: 'q_team_1',
      teamId: 'team_1',
      targetUid: 'uid-staff',
      version: 9,
    });

    // Reconnecting with the SAME pre-kick streamToken is rejected with 403.
    const rejectedReconnect = await openRawSse(port, '/v2/stream/queues/q_team_1', {
      Authorization: `Bearer ${kickedToken}`,
      'CF-Connecting-IP': '198.51.100.31',
    });
    expect(rejectedReconnect.status).toBe(403);
    rejectedReconnect.close();

    // Owner and Guest stay connected and do NOT receive team_kicked.
    expect(instance.hub.activeOperatorStreams).toBe(1);
    expect(instance.hub.activeGuestStreams).toBe(1);
    expect(ownerStream.events).toHaveLength(0);
    expect(guestStream.events).toHaveLength(0);

    // Owner still receives subsequent queue updates.
    const nextRes = await sendDispatch(baseUrl, {
      type: 'queue_updated',
      queueId: 'q_team_1',
      version: 10,
    });
    expect(nextRes.status).toBe(200);
    await ownerStream.waitForText('"version":10');

    // Re-invited member gets a freshly minted streamToken with iat > revokedAt -> succeeds with 200!
    fakeNow += 1000;
    const reinvitedToken = await signToken<StreamTokenPayload>(
      {
        typ: 'stream',
        scope: 'stream',
        queueId: 'q_team_1',
        operatorId: 'uid-staff',
        memberUid: 'uid-staff',
        iat: fakeNow,
        exp: fakeNow + STREAM_TOKEN_TTL_MS,
      },
      PRIMARY_SECRET,
    );
    const reinvitedStream = await openRawSse(port, '/v2/stream/queues/q_team_1', {
      Authorization: `Bearer ${reinvitedToken}`,
      'CF-Connecting-IP': '198.51.100.31',
    });
    expect(reinvitedStream.status).toBe(200);
    await reinvitedStream.waitForText(': connected');

    reinvitedStream.close();
    ownerStream.close();
    guestStream.close();
  });

  it('handles OPTIONS preflight and attaches CORS headers to all /v2/stream/* responses in local dev (trustCfHeader: false)', async () => {
    const { instance, baseUrl, port } = await startServer({
      publicBaseUrl: 'https://app.qalart.test',
      trustCfHeader: false,
      sseMaxGuest: 1,
    });
    servers.push(instance);

    // Allowed origins mirror: PUBLIC_BASE_URL, https://localhost, http://localhost, capacitor://localhost,
    // plus any-port http://127.0.0.1:* and http://10.0.2.2:* when trustCfHeader is false.
    const allowedOrigins = [
      'https://app.qalart.test',
      'https://localhost',
      'http://localhost',
      'capacitor://localhost',
      'http://127.0.0.1:4173',
      'http://10.0.2.2:5173',
    ];

    for (const origin of allowedOrigins) {
      const preflight = await fetch(`${baseUrl}/v2/stream/tickets/tk_cors`, {
        method: 'OPTIONS',
        headers: { Origin: origin },
      });
      expect(preflight.status).toBe(204);
      expect(preflight.headers.get('access-control-allow-origin')).toBe(origin);
      expect(preflight.headers.get('access-control-allow-methods')).toBe('GET, OPTIONS');
      expect(preflight.headers.get('access-control-allow-headers')).toBe(
        'Authorization, Cache-Control, Last-Event-ID',
      );
      expect(preflight.headers.get('vary')).toBe('Origin');
    }

    // Queue stream preflight also returns 204 + CORS headers.
    const queuePreflight = await fetch(`${baseUrl}/v2/stream/queues/q_cors`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://localhost' },
    });
    expect(queuePreflight.status).toBe(204);
    expect(queuePreflight.headers.get('access-control-allow-origin')).toBe('https://localhost');

    // Disallowed origin must NOT receive Access-Control-Allow-Origin.
    const deniedPreflight = await fetch(`${baseUrl}/v2/stream/tickets/tk_cors`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example.com' },
    });
    expect(deniedPreflight.status).toBe(204);
    expect(deniedPreflight.headers.get('access-control-allow-origin')).toBeNull();

    // 401 unauthorized carries CORS headers.
    const res401 = await openRawSse(port, '/v2/stream/tickets/tk_cors', {
      Origin: 'http://10.0.2.2:5173',
      'CF-Connecting-IP': '198.51.100.80',
    });
    expect(res401.status).toBe(401);
    expect(res401.headers['access-control-allow-origin']).toBe('http://10.0.2.2:5173');
    expect(res401.headers.vary).toBe('Origin');
    res401.close();

    // 403 mismatched token carries CORS headers.
    const gTok = await makeTicketToken('tk_cors', 'q_cors');
    const res403 = await openRawSse(port, '/v2/stream/tickets/tk_other', {
      Authorization: `Bearer ${gTok}`,
      Origin: 'https://localhost',
      'CF-Connecting-IP': '198.51.100.80',
    });
    expect(res403.status).toBe(403);
    expect(res403.headers['access-control-allow-origin']).toBe('https://localhost');
    res403.close();

    // 200 text/event-stream carries CORS headers.
    const res200 = await openRawSse(port, '/v2/stream/tickets/tk_cors', {
      Authorization: `Bearer ${gTok}`,
      Origin: 'https://localhost',
      'CF-Connecting-IP': '198.51.100.80',
    });
    expect(res200.status).toBe(200);
    expect(res200.headers['access-control-allow-origin']).toBe('https://localhost');
    expect(res200.headers.vary).toBe('Origin');

    // 503 capacity limit carries CORS headers.
    const gTok2 = await makeTicketToken('tk_cors_2', 'q_cors');
    const res503 = await openRawSse(port, '/v2/stream/tickets/tk_cors_2', {
      Authorization: `Bearer ${gTok2}`,
      Origin: 'capacitor://localhost',
      'CF-Connecting-IP': '198.51.100.81',
    });
    expect(res503.status).toBe(503);
    expect(res503.headers['access-control-allow-origin']).toBe('capacitor://localhost');
    expect(res503.headers['retry-after']).toBe('5');
    res503.close();

    res200.close();
  });

  it('rejects arbitrary-port loopback origins when trustCfHeader is true while keeping allowlisted origins', async () => {
    const { instance, baseUrl, port } = await startServer({
      publicBaseUrl: 'https://app.qalart.test',
      trustCfHeader: true,
    });
    servers.push(instance);

    for (const origin of ['https://app.qalart.test', 'https://localhost', 'capacitor://localhost']) {
      const preflight = await fetch(`${baseUrl}/v2/stream/tickets/tk_cors`, {
        method: 'OPTIONS',
        headers: { Origin: origin },
      });
      expect(preflight.status).toBe(204);
      expect(preflight.headers.get('access-control-allow-origin')).toBe(origin);
    }

    const deniedPreflight = await fetch(`${baseUrl}/v2/stream/tickets/tk_cors`, {
      method: 'OPTIONS',
      headers: { Origin: 'http://127.0.0.1:4173' },
    });
    expect(deniedPreflight.status).toBe(204);
    expect(deniedPreflight.headers.get('access-control-allow-origin')).toBeNull();

    const deniedSse = await openRawSse(port, '/v2/stream/tickets/tk_cors', {
      Origin: 'http://127.0.0.1:4173',
      'CF-Connecting-IP': '198.51.100.82',
    });
    expect(deniedSse.status).toBe(401);
    expect(deniedSse.headers['access-control-allow-origin']).toBeUndefined();
    deniedSse.close();
  });

  it('defaults SSE_MAX_PER_IP to 200, keeps the guest total at 420, and defaults the web guest origin', () => {
    expect(loadConfig({}).sseMaxPerIp).toBe(200);
    expect(loadConfig({}).sseMaxGuest).toBe(420);
    expect(loadConfig({}).guestWebOrigin).toBe('https://qalart.quantomatter.uk');
    expect(loadConfig({ GUEST_WEB_ORIGIN: 'https://guest.example.test' }).guestWebOrigin).toBe(
      'https://guest.example.test',
    );
  });

  it('allows the web origin only for the guest ticket stream, and a refused stream stays readable', async () => {
    const { instance, baseUrl, port } = await startServer({ sseMaxPerIp: 1 });
    servers.push(instance);
    const webOrigin = 'https://qalart.quantomatter.uk';

    // Guest ticket stream: preflight and stream carry the web origin.
    const guestPreflight = await fetch(`${baseUrl}/v2/stream/tickets/tk_web`, {
      method: 'OPTIONS',
      headers: { Origin: webOrigin },
    });
    expect(guestPreflight.status).toBe(204);
    expect(guestPreflight.headers.get('access-control-allow-origin')).toBe(webOrigin);
    expect(guestPreflight.headers.get('access-control-allow-methods')).toBe('GET, OPTIONS');

    const gTok = await makeTicketToken('tk_web', 'q_web');
    const guest = await openRawSse(port, '/v2/stream/tickets/tk_web', {
      Authorization: `Bearer ${gTok}`,
      Origin: webOrigin,
      'CF-Connecting-IP': '203.0.113.60',
    });
    expect(guest.status).toBe(200);
    expect(guest.headers['access-control-allow-origin']).toBe(webOrigin);

    // Limit reached (1 per address): the web page can read the refusal and Retry-After.
    const gTok2 = await makeTicketToken('tk_web_2', 'q_web');
    const refused = await openRawSse(port, '/v2/stream/tickets/tk_web_2', {
      Authorization: `Bearer ${gTok2}`,
      Origin: webOrigin,
      'CF-Connecting-IP': '203.0.113.60',
    });
    expect(refused.status).toBe(503);
    expect(refused.headers['retry-after']).toBe('5');
    expect(refused.headers['access-control-expose-headers']).toBe('Retry-After');
    expect(refused.headers['access-control-allow-origin']).toBe(webOrigin);
    refused.close();

    // Unknown origin still refused on the guest stream.
    const unknownPreflight = await fetch(`${baseUrl}/v2/stream/tickets/tk_web`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example.com' },
    });
    expect(unknownPreflight.headers.get('access-control-allow-origin')).toBeNull();

    // The web origin gains nothing else: operator/user streams and image routes.
    for (const path of ['/v2/stream/queues/q_web', '/v2/stream/user']) {
      const preflight = await fetch(`${baseUrl}${path}`, {
        method: 'OPTIONS',
        headers: { Origin: webOrigin },
      });
      expect(preflight.headers.get('access-control-allow-origin')).toBeNull();
    }
    const operatorDenied = await openRawSse(port, '/v2/stream/queues/q_web', {
      Origin: webOrigin,
      'CF-Connecting-IP': '203.0.113.61',
    });
    expect(operatorDenied.status).toBe(401);
    expect(operatorDenied.headers['access-control-allow-origin']).toBeUndefined();
    operatorDenied.close();

    const imagePreflight = await fetch(`${baseUrl}/v1/images`, {
      method: 'OPTIONS',
      headers: { Origin: webOrigin },
    });
    expect(imagePreflight.headers.get('access-control-allow-origin')).toBeNull();
    const imageUpload = await fetch(`${baseUrl}/v1/images`, {
      method: 'POST',
      headers: { Origin: webOrigin },
    });
    expect(imageUpload.status).toBe(401);
    expect(imageUpload.headers.get('access-control-allow-origin')).toBeNull();
    const imageDelete = await fetch(`${baseUrl}/v1/images/op_1/img_1`, {
      method: 'DELETE',
      headers: { Origin: webOrigin },
    });
    expect(imageDelete.status).toBe(401);
    expect(imageDelete.headers.get('access-control-allow-origin')).toBeNull();

    guest.close();
  });

  it('honours an overridden guest web origin instead of the default', async () => {
    const { instance, baseUrl } = await startServer({
      guestWebOrigin: 'https://guest.example.test',
    });
    servers.push(instance);

    const overridden = await fetch(`${baseUrl}/v2/stream/tickets/tk_x`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://guest.example.test' },
    });
    expect(overridden.headers.get('access-control-allow-origin')).toBe(
      'https://guest.example.test',
    );
    const defaulted = await fetch(`${baseUrl}/v2/stream/tickets/tk_x`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://qalart.quantomatter.uk' },
    });
    expect(defaulted.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('allows 200 guest streams from one address and prints memory per stream', async () => {
    const { instance, port, baseUrl } = await startServer({
      sseMaxGuest: 420,
      sseMaxPerIp: 200,
    });
    servers.push(instance);
    const webOrigin = 'https://qalart.quantomatter.uk';
    const tokens = await Promise.all(
      Array.from({ length: 200 }, (_, i) => makeTicketToken(`tk_mem_${i}`, 'q_mem')),
    );

    const before = process.memoryUsage();
    const streams: SseClientHandle[] = [];
    try {
      for (let i = 0; i < 200; i += 1) {
        streams.push(
          await openRawSse(port, `/v2/stream/tickets/tk_mem_${i}`, {
            Authorization: `Bearer ${tokens[i]}`,
            Origin: webOrigin,
            'CF-Connecting-IP': '203.0.113.200',
          }),
        );
      }
      expect(streams.every((s) => s.status === 200)).toBe(true);
      const health = await (await fetch(`${baseUrl}/health`)).json();
      expect(health.activeGuestStreams).toBe(200);

      const after = process.memoryUsage();
      const rssPerStreamKiB = (after.rss - before.rss) / 200 / 1024;
      console.log(
        `[guest-stream-memory] 200 open streams (server+client, same process): ` +
          `rss delta ${rssPerStreamKiB.toFixed(1)} KiB/stream (heapUsed delta ` +
          `${((after.heapUsed - before.heapUsed) / 200 / 1024).toFixed(1)} KiB/stream)`,
      );
      expect(Number.isFinite(rssPerStreamKiB)).toBe(true);

      // The 201st stream from the same address is refused, readable by the page.
      const extraTok = await makeTicketToken('tk_mem_extra', 'q_mem');
      const extra = await openRawSse(port, '/v2/stream/tickets/tk_mem_extra', {
        Authorization: `Bearer ${extraTok}`,
        Origin: webOrigin,
        'CF-Connecting-IP': '203.0.113.200',
      });
      expect(extra.status).toBe(503);
      expect(extra.headers['retry-after']).toBe('5');
      expect(extra.headers['access-control-allow-origin']).toBe(webOrigin);
      extra.close();
    } finally {
      for (const stream of streams) stream.close();
    }
  });
});
