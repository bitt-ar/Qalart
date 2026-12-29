import { afterEach, describe, expect, it, vi } from 'vitest';
import type { QueueDeltaEvent } from '@qalart/shared';
import { D1Adapter } from '@/lib/d1-adapter';
import {
  MAX_SSE_BUFFER_BYTES,
  createSseClient,
  type SseSyncReason,
  type SseTokenReason,
} from '@/lib/sse-client';

const encoder = new TextEncoder();

interface ControlledStream {
  response: Response;
  push: (chunk: string) => void;
  close: () => void;
}

function makeControlledSseResponse(): ControlledStream {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start(ctrl) {
      controller = ctrl;
    },
  });
  return {
    response: new Response(stream, {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' },
    }),
    push: (chunk: string) => {
      controller.enqueue(encoder.encode(chunk));
    },
    close: () => {
      try {
        controller.close();
      } catch {
        // Already closed.
      }
    },
  };
}

describe('Self-healing SSE client (Ticket #18)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('sends Bearer token only in Authorization header (strips query tokens) and skips initial sync when fresh', async () => {
    const stream = makeControlledSseResponse();
    const fetchMock = vi.fn().mockResolvedValue(stream.response);
    const syncs: SseSyncReason[] = [];
    const events: QueueDeltaEvent[] = [];

    const client = createSseClient({
      url: 'https://api.example.test/v2/stream/tickets/tk_1?token=leak-me&streamToken=leak-2',
      initialVersion: 5,
      skipInitialSync: true,
      getToken: async () => 'secret-ticket-token',
      fetchImpl: fetchMock,
      onSyncRequired: (reason) => {
        syncs.push(reason);
      },
      onEvent: (ev) => {
        events.push(ev);
      },
    });

    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    const [requestedUrl, init] = fetchMock.mock.calls[0]!;
    expect(requestedUrl).toBe('https://api.example.test/v2/stream/tickets/tk_1');
    expect(String(requestedUrl)).not.toContain('token');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer secret-ticket-token');
    expect(syncs).toEqual([]);

    // Sequential version (6 = 5 + 1) triggers onEvent, NOT onSyncRequired.
    stream.push(': keepalive\n\n');
    stream.push('data: {"type":"ticket_called","queueId":"q_1","ticketId":"tk_1","version":6}\n\n');
    await vi.waitFor(() => {
      expect(events).toHaveLength(1);
    });
    expect(syncs).toEqual([]);
    expect(client.getLastSeenVersion()).toBe(6);

    // Duplicate/stale version (<= 6) ignored.
    stream.push('data: {"type":"ticket_called","queueId":"q_1","ticketId":"tk_1","version":6}\n\n');
    stream.push('data: {"type":"ticket_called","queueId":"q_1","ticketId":"tk_1","version":4}\n\n');

    // Version gap (9 > 6 + 1) triggers EXACTLY ONE version_gap self-heal refetch.
    stream.push('data: {"type":"ticket_completed","queueId":"q_1","ticketId":"tk_1","version":9}\n\n');
    await vi.waitFor(() => {
      expect(syncs).toEqual(['version_gap']);
    });
    expect(events).toHaveLength(1);
    expect(client.getLastSeenVersion()).toBe(9);

    client.close();
    stream.close();
  });

  it('performs exactly one unconditional self-heal on stream reopen and re-mints token on reconnect/401', async () => {
    vi.useFakeTimers();
    const s1 = makeControlledSseResponse();
    const s2 = makeControlledSseResponse();
    const s3 = makeControlledSseResponse();

    const tokenReasons: SseTokenReason[] = [];
    const syncs: SseSyncReason[] = [];

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(s1.response)
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'expired' }), { status: 401 }))
      .mockResolvedValueOnce(s2.response)
      .mockResolvedValueOnce(s3.response);

    const client = createSseClient({
      url: 'https://api.example.test/v2/stream/queues/q_1',
      initialVersion: 2,
      skipInitialSync: false,
      baseDelayMs: 100,
      maxDelayMs: 1000,
      random: () => 0,
      getToken: async (reason) => {
        tokenReasons.push(reason);
        return `tok-${tokenReasons.length}`;
      },
      fetchImpl: fetchMock,
      onSyncRequired: (reason) => {
        syncs.push(reason);
      },
    });

    await vi.advanceTimersByTimeAsync(0);
    expect(syncs).toEqual(['open']);
    expect(tokenReasons).toEqual(['initial']);

    // Drop first stream -> reconnects after backoff, hits 401 -> immediately re-mints token -> opens s2 with 1 reconnect sync.
    s1.close();
    await vi.advanceTimersByTimeAsync(150);
    expect(tokenReasons).toEqual(['initial', 'reconnect', 'unauthorized']);
    expect(syncs).toEqual(['open', 'reconnect']);

    // Drop second stream -> opens s3 with 1 more reconnect sync.
    s2.close();
    await vi.advanceTimersByTimeAsync(150);
    expect(syncs).toEqual(['open', 'reconnect', 'reconnect']);

    // Verify ZERO /api polling timers fire while idle for 5 full minutes.
    const callsBeforeIdle = fetchMock.mock.calls.length;
    await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
    expect(fetchMock.mock.calls.length).toBe(callsBeforeIdle);
    expect(syncs).toEqual(['open', 'reconnect', 'reconnect']);

    client.close();
    s3.close();
  });

  it('wires D1Adapter.mintStreamToken to POST /api/queues/:queueId/stream-token', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          streamToken: 'hmac-stream-tok',
          expiresAtMs: Date.now() + 900_000,
          queueId: 'q_live',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const adapter = new D1Adapter({
      baseUrl: 'https://api.example.test',
      getIdToken: async () => 'op-firebase-jwt',
      fetchImpl: fetchMock,
    });

    const res = await adapter.mintStreamToken('q_live');
    expect(res.streamToken).toBe('hmac-stream-tok');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.test/api/queues/q_live/stream-token',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('Authorization')).toBe(
      'Bearer op-firebase-jwt',
    );
  });

  it('cancels the reader and reconnects when the SSE frame buffer exceeds MAX_SSE_BUFFER_BYTES (F1)', async () => {
    vi.useFakeTimers();
    const cancelSpy = vi.fn().mockResolvedValue(undefined);
    let ctrl!: ReadableStreamDefaultController<Uint8Array>;
    const oversizedStream = new ReadableStream<Uint8Array>({
      start(c) {
        ctrl = c;
      },
      cancel: cancelSpy,
    });
    const recovery = makeControlledSseResponse();

    const syncs: SseSyncReason[] = [];
    const events: QueueDeltaEvent[] = [];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(oversizedStream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        }),
      )
      .mockResolvedValueOnce(recovery.response);

    const client = createSseClient({
      url: 'https://api.example.test/v2/stream/queues/q_buf',
      initialVersion: 1,
      skipInitialSync: true,
      baseDelayMs: 100,
      maxDelayMs: 1000,
      random: () => 0,
      getToken: async () => 'tok-buf',
      fetchImpl: fetchMock,
      onSyncRequired: (reason) => {
        syncs.push(reason);
      },
      onEvent: (ev) => {
        events.push(ev);
      },
    });

    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Enqueue a single incomplete frame larger than MAX_SSE_BUFFER_BYTES (no \n\n delimiter).
    ctrl.enqueue(encoder.encode('data: ' + 'x'.repeat(MAX_SSE_BUFFER_BYTES + 1)));

    await vi.advanceTimersByTimeAsync(150);
    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(events).toHaveLength(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(syncs).toEqual(['reconnect']);

    client.close();
    recovery.close();
  });

  it('delivers all direct user/team SSE events immediately even with equal or gapped timestamp versions', async () => {
    const stream = makeControlledSseResponse();
    const fetchMock = vi.fn().mockResolvedValue(stream.response);
    const syncs: SseSyncReason[] = [];
    const events: QueueDeltaEvent[] = [];

    const client = createSseClient({
      url: 'https://api.example.test/v2/stream/user',
      skipInitialSync: true,
      getToken: async () => 'user-stream-tok',
      fetchImpl: fetchMock,
      onSyncRequired: (reason) => {
        syncs.push(reason);
      },
      onEvent: (ev) => {
        events.push(ev);
      },
    });

    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    // Two events inside the same second (equal version) + one 15s later (gapped version).
    stream.push('data: {"type":"team_invited","queueId":"team:t1","teamId":"t1","version":1766950000}\n\n');
    stream.push('data: {"type":"team_invitation_cancelled","queueId":"team:t1","teamId":"t1","version":1766950000}\n\n');
    stream.push('data: {"type":"team_invitation_responded","queueId":"team:t1","teamId":"t1","version":1766950015}\n\n');

    await vi.waitFor(() => {
      expect(events).toHaveLength(3);
    });
    expect(events.map((e) => e.type)).toEqual([
      'team_invited',
      'team_invitation_cancelled',
      'team_invitation_responded',
    ]);
    expect(syncs).toEqual([]);

    client.close();
    stream.close();
  });
});
