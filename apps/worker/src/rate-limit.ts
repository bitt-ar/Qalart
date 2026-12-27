export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
}

export interface RateLimiterOptions {
  maxRequests: number;
  windowMs: number;
  now?: () => number;
  store?: Map<string, number[]>;
  maxKeys?: number;
}

export interface RateLimiter {
  check(key: string): RateLimitResult;
}

const DEFAULT_MAX_KEYS = 4096;

/** Zero-D1-cost in-isolate sliding-window rate limiter keyed by client IP. */
export function createRateLimiter(options: RateLimiterOptions): RateLimiter {
  const { maxRequests, windowMs } = options;
  const now = options.now ?? (() => Date.now());
  const store = options.store ?? new Map<string, number[]>();
  const maxKeys = options.maxKeys ?? DEFAULT_MAX_KEYS;

  const pruneStaleKeys = (cutoffMs: number) => {
    for (const [k, timestamps] of store) {
      let firstValid = 0;
      while (firstValid < timestamps.length && timestamps[firstValid]! <= cutoffMs) {
        firstValid += 1;
      }
      if (firstValid === timestamps.length) {
        store.delete(k);
      } else if (firstValid > 0) {
        store.set(k, timestamps.slice(firstValid));
      }
    }
  };

  return {
    check(key: string): RateLimitResult {
      const currentMs = now();
      const cutoffMs = currentMs - windowMs;

      if (store.size >= maxKeys && !store.has(key)) {
        pruneStaleKeys(cutoffMs);
      }

      const existing = store.get(key);
      const active: number[] = [];
      if (existing) {
        for (let i = 0; i < existing.length; i += 1) {
          const ts = existing[i]!;
          if (ts > cutoffMs) {
            active.push(ts);
          }
        }
      }

      if (active.length >= maxRequests) {
        store.set(key, active);
        const oldestMs = active[0]!;
        const retryAfterMs = Math.max(1, oldestMs + windowMs - currentMs);
        return {
          allowed: false,
          retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
          remaining: 0,
        };
      }

      active.push(currentMs);
      store.set(key, active);
      return {
        allowed: true,
        retryAfterSeconds: 0,
        remaining: Math.max(0, maxRequests - active.length),
      };
    },
  };
}

export function getClientIp(request: Request): string {
  const cfIp = request.headers.get('CF-Connecting-IP')?.trim();
  return cfIp && cfIp.length > 0 ? cfIp : 'local';
}
