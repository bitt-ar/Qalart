import { DISPATCH_CLOCK_SKEW_MS } from '@qalart/shared';

export const DEFAULT_GUEST_WEB_ORIGIN = 'https://qalart.quantomatter.uk';

export interface OracleEdgeConfig {
  host: string;
  port: number;
  hmacSecret: string;
  hmacSecretPrev: string | null;
  sseMaxGuest: number;
  sseMaxOperator: number;
  sseMaxPerIp: number;
  sseHeartbeatMs: number;
  sseMaxWritableBytes: number;
  dispatchWindowMs: number;
  dispatchMaxNonces: number;
  trustCfHeader: boolean;
  retryAfterSeconds: number;
  uploadDir?: string;
  imageMaxBytes?: number;
  imageMaxPixels?: number;
  imageMaxConcurrentUploads?: number;
  imageUploadTimeoutMs?: number;
  imageTransformTimeoutMs?: number;
  publicBaseUrl?: string;
  guestWebOrigin?: string;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

function parseBoolean(raw: string | undefined, fallback: boolean): boolean {
  if (!raw) return fallback;
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
  if (normalized === 'false' || normalized === '0' || normalized === 'no') return false;
  return fallback;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): OracleEdgeConfig {
  const hmacSecret = env.HMAC_SECRET?.trim() ?? '';
  const hmacSecretPrev = env.HMAC_SECRET_PREV?.trim() || null;

  return {
    host: env.HOST?.trim() || '127.0.0.1',
    port: parsePositiveInt(env.PORT, 3001),
    hmacSecret,
    hmacSecretPrev,
    sseMaxGuest: parsePositiveInt(env.SSE_MAX_GUEST, 420),
    sseMaxOperator: parsePositiveInt(env.SSE_MAX_OPERATOR, 80),
    sseMaxPerIp: parsePositiveInt(env.SSE_MAX_PER_IP, 200),
    sseHeartbeatMs: parsePositiveInt(env.SSE_HEARTBEAT_MS, 25_000),
    sseMaxWritableBytes: parsePositiveInt(env.SSE_MAX_WRITABLE_BYTES, 65_536),
    dispatchWindowMs: parsePositiveInt(env.DISPATCH_WINDOW_MS, DISPATCH_CLOCK_SKEW_MS),
    dispatchMaxNonces: parsePositiveInt(env.DISPATCH_MAX_NONCES, 10_000),
    trustCfHeader: parseBoolean(env.TRUST_CF_HEADER, true),
    retryAfterSeconds: parsePositiveInt(env.RETRY_AFTER_SECONDS, 5),
    uploadDir: env.UPLOAD_DIR?.trim() || '/var/lib/qalart-api/uploads',
    imageMaxBytes: parsePositiveInt(env.IMAGE_MAX_BYTES, 12 * 1024 * 1024),
    imageMaxPixels: parsePositiveInt(env.IMAGE_MAX_PIXELS, 25_000_000),
    imageMaxConcurrentUploads: parsePositiveInt(env.IMAGE_MAX_CONCURRENT_UPLOADS, 4),
    imageUploadTimeoutMs: parsePositiveInt(env.IMAGE_UPLOAD_TIMEOUT_MS, 30_000),
    imageTransformTimeoutMs: parsePositiveInt(env.IMAGE_TRANSFORM_TIMEOUT_MS, 15_000),
    publicBaseUrl: env.PUBLIC_BASE_URL?.trim() || '',
    guestWebOrigin: env.GUEST_WEB_ORIGIN?.trim() || DEFAULT_GUEST_WEB_ORIGIN,
  };
}
