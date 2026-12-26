/**
 * Runtime environment configuration.
 * API base URL is supplied strictly via `NEXT_PUBLIC_API_BASE_URL` (never hardcoded).
 */

export function getApiBaseUrl(): string {
  const raw = process.env.NEXT_PUBLIC_API_BASE_URL ?? '';
  return raw.trim().replace(/\/+$/, '');
}

export const STATIC_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https: http://10.0.2.2:* http://localhost:*",
  "object-src 'none'",
  "frame-src 'none'",
  "base-uri 'none'",
].join('; ');
