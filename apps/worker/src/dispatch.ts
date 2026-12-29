import { signDispatchPayload, type QueueDeltaEvent } from '@qalart/shared';
import type { WorkerEnv } from './types.js';

export type QueueDeltaDispatcher = (event: QueueDeltaEvent) => Promise<void>;

export interface OracleDispatcherOptions {
  fetchImpl?: typeof fetch;
  maxAttempts?: number;
  timeoutMs?: number;
  nowMs?: () => number;
}

const DEFAULT_MAX_ATTEMPTS = 2;
const DEFAULT_TIMEOUT_MS = 4000;

/**
 * Signs and POSTs mutation deltas to the stateless Oracle edge `/internal/dispatch`.
 * Retries up to `maxAttempts` (default 2) on network failure or 5xx responses,
 * and never throws so temporary Oracle unreachability never fails a D1 mutation HTTP response.
 */
export function createOracleDispatcher(
  env: WorkerEnv,
  options: OracleDispatcherOptions = {},
): QueueDeltaDispatcher {
  const fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
  const maxAttempts = Math.max(1, options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS);
  const timeoutMs = Math.max(250, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const nowMs = options.nowMs ?? (() => Date.now());

  return async (event: QueueDeltaEvent): Promise<void> => {
    const baseUrl = (env.ORACLE_DISPATCH_URL || env.PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '');
    const secret = env.HMAC_SECRET?.trim() ?? '';
    if (!baseUrl || secret.length < 16) {
      return;
    }

    const endpoint = `${baseUrl}/internal/dispatch`;
    const rawBody = JSON.stringify(event);

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const signed = await signDispatchPayload(rawBody, secret, nowMs());
        const response = await fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Qalart-Timestamp': signed.timestamp,
            'X-Qalart-Nonce': signed.nonce,
            'X-Qalart-Signature': signed.signature,
          },
          body: rawBody,
          signal: typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(timeoutMs) : undefined,
        });

        if (response.ok || (response.status >= 400 && response.status < 500)) {
          return;
        }
      } catch {
        // Retry once on transient network or timeout failure, never throwing to caller.
      }
    }
  };
}

export function scheduleDispatch(
  ctx: Pick<ExecutionContext, 'waitUntil'> | undefined,
  dispatcher: QueueDeltaDispatcher,
  event: QueueDeltaEvent,
): void {
  const promise = Promise.resolve()
    .then(() => dispatcher(event))
    .catch(() => {
      // Never bubble dispatch failures out of waitUntil or HTTP handlers.
    });

  if (ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(promise);
  }
}

export type OracleImageDeleter = (operatorId: string, imagePath: string) => Promise<void>;

/**
 * Signs and POSTs an internal image deletion request to Oracle Edge `/internal/images/delete`
 * after D1 confirms the image is no longer referenced by any catalog item.
 */
export function createOracleImageDeleter(
  env: WorkerEnv,
  options: OracleDispatcherOptions = {},
): OracleImageDeleter {
  const fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
  const maxAttempts = Math.max(1, options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS);
  const timeoutMs = Math.max(250, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const nowMs = options.nowMs ?? (() => Date.now());

  return async (operatorId: string, imagePath: string): Promise<void> => {
    const baseUrl = (env.ORACLE_DISPATCH_URL || env.PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '');
    const secret = env.HMAC_SECRET?.trim() ?? '';
    if (!baseUrl || secret.length < 16 || !operatorId || !imagePath) {
      return;
    }

    const endpoint = `${baseUrl}/internal/images/delete`;
    const rawBody = JSON.stringify({ operatorId, imagePath });

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const signed = await signDispatchPayload(rawBody, secret, nowMs());
        const response = await fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Qalart-Timestamp': signed.timestamp,
            'X-Qalart-Nonce': signed.nonce,
            'X-Qalart-Signature': signed.signature,
          },
          body: rawBody,
          signal: typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(timeoutMs) : undefined,
        });
        if (response.ok || (response.status >= 400 && response.status < 500)) {
          return;
        }
      } catch {
        // Best-effort cleanup; never throw back to HTTP handler.
      }
    }
  };
}

export function scheduleOracleImageDelete(
  ctx: Pick<ExecutionContext, 'waitUntil'> | undefined,
  deleter: OracleImageDeleter | undefined,
  operatorId: string,
  imagePath: string,
): void {
  if (!deleter || !operatorId || !imagePath) return;
  const promise = Promise.resolve()
    .then(() => deleter(operatorId, imagePath))
    .catch(() => {
      // Never bubble cleanup failures.
    });
  if (ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(promise);
  }
}
