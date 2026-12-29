import type { WorkerEnv } from './types.js';

const LOCAL_CAPACITOR_ORIGINS = new Set([
  'https://localhost',
  'http://localhost',
  'http://localhost:3000',
  'http://10.0.2.2:3000',
  'capacitor://localhost',
]);

function normalizeOrigin(urlOrOrigin: string | undefined | null): string | null {
  if (!urlOrOrigin) return null;
  try {
    return new URL(urlOrOrigin).origin;
  } catch {
    return null;
  }
}

export function resolveAllowedOrigin(request: Request, env: WorkerEnv): string | null {
  const origin = normalizeOrigin(request.headers.get('Origin'));
  if (!origin) return null;

  const configuredOrigin = normalizeOrigin(env.PUBLIC_BASE_URL);
  if (configuredOrigin && origin === configuredOrigin) {
    return origin;
  }
  if (LOCAL_CAPACITOR_ORIGINS.has(origin)) {
    return origin;
  }
  return null;
}

export function applySecurityHeaders(
  headers: Headers,
  request: Request,
  env: WorkerEnv,
): Headers {
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Cache-Control', 'no-store');
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Vary', 'Origin');

  const allowedOrigin = resolveAllowedOrigin(request, env);
  if (allowedOrigin) {
    headers.set('Access-Control-Allow-Origin', allowedOrigin);
    headers.set('Access-Control-Allow-Methods', 'GET, PATCH, POST, PUT, DELETE, OPTIONS');
    headers.set(
      'Access-Control-Allow-Headers',
      'Authorization, Content-Type, X-Qalart-Fcm-Token, X-Qalart-Alarm-Mode, X-Qalart-Locale, X-Qalart-Confirm',
    );
    headers.set('Access-Control-Max-Age', '600');
  }
  return headers;
}

export function jsonResponse(
  body: unknown,
  status: number,
  request: Request,
  env: WorkerEnv,
  extraHeaders?: Record<string, string>,
): Response {
  const headers = applySecurityHeaders(
    new Headers({ 'Content-Type': 'application/json; charset=utf-8' }),
    request,
    env,
  );
  if (extraHeaders) {
    for (const [key, value] of Object.entries(extraHeaders)) {
      headers.set(key, value);
    }
  }
  return new Response(JSON.stringify(body), { status, headers });
}

export function errorResponse(
  status: number,
  message: string,
  request: Request,
  env: WorkerEnv,
  extraHeaders?: Record<string, string>,
  code?: string,
): Response {
  const body = code ? { error: message, code } : { error: message };
  return jsonResponse(body, status, request, env, extraHeaders);
}

export function isJsonContentType(request: Request): boolean {
  const ct = request.headers.get('Content-Type') ?? '';
  return ct.toLowerCase().split(';')[0]?.trim() === 'application/json';
}
