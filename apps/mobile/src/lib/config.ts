/**
 * Runtime environment configuration.
 * API base URL is supplied strictly via `NEXT_PUBLIC_API_BASE_URL` (never hardcoded).
 */

export function getApiBaseUrl(): string {
  const raw = process.env.NEXT_PUBLIC_API_BASE_URL ?? '';
  return raw.trim().replace(/\/+$/, '');
}

export function getApiOrigin(apiBaseUrl = getApiBaseUrl()): string {
  const trimmed = apiBaseUrl.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      parsed.hostname.length > 0
    ) {
      return parsed.origin;
    }
  } catch {
    // Ignore malformed runtime URLs; build-time inject-csp validates strictly.
  }
  return '';
}

export function buildCspPolicy(
  options: { apiBaseUrl?: string; scriptHashes?: string[] } = {},
): string {
  const apiOrigin = getApiOrigin(options.apiBaseUrl ?? getApiBaseUrl());
  const scriptSources = ["'self'", ...(options.scriptHashes ?? [])].join(' ');
  const imgSources = ["'self'", 'data:', 'blob:', ...(apiOrigin ? [apiOrigin] : [])].join(' ');
  const connectSources = [
    "'self'",
    ...(apiOrigin ? [apiOrigin] : []),
    'http://10.0.2.2:*',
    'http://localhost:*',
  ].join(' ');

  return [
    "default-src 'self'",
    `script-src ${scriptSources}`,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    `img-src ${imgSources}`,
    `connect-src ${connectSources}`,
    "object-src 'none'",
    "frame-src 'none'",
    "base-uri 'none'",
  ].join('; ') + ';';
}

export const STATIC_CSP = buildCspPolicy();
