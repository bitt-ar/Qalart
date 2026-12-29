import type { QueueDeltaEvent } from '@qalart/shared';

export type SseTokenReason = 'initial' | 'reconnect' | 'unauthorized';
export type SseSyncReason = 'open' | 'reconnect' | 'version_gap';
export type SseConnectionState = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed';

export interface SseClientOptions {
  /** Absolute stream URL, e.g. `${baseUrl}/v2/stream/queues/${queueId}` (never includes query token). */
  url: string;
  /** Supplies the Bearer token sent strictly in the `Authorization` header. */
  getToken: (reason: SseTokenReason) => Promise<string | null>;
  /** Initial known `queues.version` to detect gaps on the very first in-stream event. */
  initialVersion?: number | null;
  /** Skip the unconditional `/state` refetch on initial open (used when fresh state was just fetched). */
  skipInitialSync?: boolean;
  /** Called for sequential in-stream delta events. */
  onEvent?: (event: QueueDeltaEvent) => void;
  /** Called when a single unconditional `/state` self-heal refetch is required. */
  onSyncRequired: (reason: SseSyncReason) => void | Promise<void>;
  /** Optional status listener for diagnostics/UI. */
  onStateChange?: (state: SseConnectionState) => void;
  /** Injectable dependencies for deterministic testing. */
  fetchImpl?: typeof fetch;
  random?: () => number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  maxJitterRatio?: number;
}

export interface SseClientHandle {
  close: () => void;
  getLastSeenVersion: () => number | null;
  updateLastSeenVersion: (version: number) => void;
}

export const MAX_SSE_BUFFER_BYTES = 256 * 1024;

const DIRECT_USER_EVENT_TYPES = new Set<string>([
  'team_kicked',
  'team_invited',
  'team_invitation_cancelled',
  'team_invitation_responded',
  'team_updated',
  'team_member_updated',
  'team_member_left',
]);

const DEFAULT_BASE_DELAY_MS = 1000;
const DEFAULT_MAX_DELAY_MS = 30_000;
const DEFAULT_JITTER_RATIO = 0.3;
const BUFFER_ENCODER = new TextEncoder();

function stripQueryTokenParams(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    for (const key of ['token', 'access_token', 'streamToken', 'ticketToken']) {
      parsed.searchParams.delete(key);
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

function parseSseDataFrame(rawFrame: string): QueueDeltaEvent | null {
  const lines = rawFrame.split(/\r?\n/);
  const dataLines: string[] = [];
  for (const line of lines) {
    if (!line || line.startsWith(':')) continue;
    if (line.startsWith('data:')) {
      dataLines.push(line.slice('data:'.length).trimStart());
    }
  }
  if (dataLines.length === 0) return null;
  try {
    const parsed = JSON.parse(dataLines.join('\n')) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const obj = parsed as Record<string, unknown>;
    if (
      typeof obj.type !== 'string' ||
      typeof obj.queueId !== 'string' ||
      typeof obj.version !== 'number' ||
      !Number.isFinite(obj.version)
    ) {
      return null;
    }
    return parsed as QueueDeltaEvent;
  } catch {
    return null;
  }
}

/**
 * Self-healing fetch()-based SSE client.
 * - Sends `Authorization: Bearer <token>` header strictly (NEVER query string!).
 * - Zero `/api` polling timers (`setInterval` is never used).
 * - Executes exactly one `/state` self-heal on stream reopen (skipped on initial join when fresh).
 * - Triggers a single `/state` refetch on any in-stream `queues.version` gap (`incoming > last + 1`).
 */
export function createSseClient(options: SseClientOptions): SseClientHandle {
  const url = stripQueryTokenParams(options.url);
  const fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
  const random = options.random ?? Math.random;
  const baseDelayMs = Math.max(10, options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS);
  const maxDelayMs = Math.max(baseDelayMs, options.maxDelayMs ?? DEFAULT_MAX_DELAY_MS);
  const maxJitterRatio = Math.max(0, options.maxJitterRatio ?? DEFAULT_JITTER_RATIO);

  let closed = false;
  let lastSeenVersion: number | null =
    typeof options.initialVersion === 'number' && Number.isFinite(options.initialVersion)
      ? options.initialVersion
      : null;
  let hasOpenedOnce = false;
  let attempt = 0;
  let unauthorizedRetried = false;
  let abortController: AbortController | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  const setState = (state: SseConnectionState) => {
    options.onStateChange?.(state);
  };

  const clearRetryTimer = () => {
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  };

  const computeBackoffMs = (attemptIndex: number): number => {
    const exp = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, attemptIndex));
    const jitter = exp * maxJitterRatio * random();
    return Math.round(exp + jitter);
  };

  const scheduleReconnect = (nextTokenReason: SseTokenReason) => {
    if (closed) return;
    setState('reconnecting');
    const delayMs = computeBackoffMs(attempt);
    attempt += 1;
    clearRetryTimer();
    retryTimer = setTimeout(() => {
      retryTimer = null;
      void connect(nextTokenReason);
    }, delayMs);
  };

  const handleDeltaEvent = (event: QueueDeltaEvent) => {
    if (DIRECT_USER_EVENT_TYPES.has(event.type)) {
      options.onEvent?.(event);
      return;
    }
    if (lastSeenVersion !== null && event.version <= lastSeenVersion) {
      return;
    }
    if (lastSeenVersion !== null && event.version > lastSeenVersion + 1) {
      lastSeenVersion = event.version;
      void options.onSyncRequired('version_gap');
      return;
    }
    lastSeenVersion = event.version;
    options.onEvent?.(event);
  };

  const consumeStream = async (body: ReadableStream<Uint8Array>) => {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    try {
      while (!closed) {
        const { value, done } = await reader.read();
        if (done) break;
        if (!value) continue;

        buffer += decoder.decode(value, { stream: true });
        if (
          buffer.length > MAX_SSE_BUFFER_BYTES ||
          (buffer.length * 4 > MAX_SSE_BUFFER_BYTES &&
            BUFFER_ENCODER.encode(buffer).byteLength > MAX_SSE_BUFFER_BYTES)
        ) {
          buffer = '';
          break;
        }
        const frames = buffer.split(/\r?\n\r?\n/);
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          const event = parseSseDataFrame(frame);
          if (event) {
            handleDeltaEvent(event);
          }
        }
      }
    } finally {
      try {
        await reader.cancel();
      } catch {
        // Ignore cancel failures on closed streams.
      }
    }
  };

  const connect = async (tokenReason: SseTokenReason): Promise<void> => {
    if (closed) return;
    setState(hasOpenedOnce ? 'reconnecting' : 'connecting');

    let token: string | null = null;
    try {
      token = await options.getToken(tokenReason);
    } catch {
      scheduleReconnect('reconnect');
      return;
    }

    if (closed) return;
    if (!token) {
      scheduleReconnect('reconnect');
      return;
    }

    abortController = new AbortController();
    try {
      const response = await fetchImpl(url, {
        method: 'GET',
        headers: {
          Accept: 'text/event-stream',
          Authorization: `Bearer ${token}`,
        },
        cache: 'no-store',
        signal: abortController.signal,
      });

      if (closed) return;

      if (response.status === 401) {
        if (!unauthorizedRetried) {
          unauthorizedRetried = true;
          // Immediately re-mint / refresh token once on 401 without waiting for backoff.
          void connect('unauthorized');
          return;
        }
        scheduleReconnect('unauthorized');
        return;
      }

      if (!response.ok || !response.body) {
        scheduleReconnect('reconnect');
        return;
      }

      // Connected cleanly.
      const isReconnect = hasOpenedOnce;
      hasOpenedOnce = true;
      attempt = 0;
      unauthorizedRetried = false;
      setState('open');

      if (isReconnect) {
        // Every stream reopen executes EXACTLY ONE unconditional /state self-heal.
        void options.onSyncRequired('reconnect');
      } else if (!options.skipInitialSync) {
        void options.onSyncRequired('open');
      }

      await consumeStream(response.body);
      if (!closed) {
        scheduleReconnect('reconnect');
      }
    } catch {
      if (!closed) {
        scheduleReconnect('reconnect');
      }
    } finally {
      abortController = null;
    }
  };

  void connect('initial');

  return {
    close: () => {
      if (closed) return;
      closed = true;
      clearRetryTimer();
      abortController?.abort();
      abortController = null;
      setState('closed');
    },
    getLastSeenVersion: () => lastSeenVersion,
    updateLastSeenVersion: (version: number) => {
      if (typeof version === 'number' && Number.isFinite(version)) {
        if (lastSeenVersion === null || version > lastSeenVersion) {
          lastSeenVersion = version;
        }
      }
    },
  };
}
