/**
 * Firebase Auth RS256 ID Token verification using Web Crypto API and cached Google JWKS.
 * Injectable JWKS fetcher keeps Worker HTTP seam tests hermetic and fast.
 */

const GOOGLE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

const CLOCK_SKEW_SECONDS = 60;
const MIN_CACHE_SECONDS = 60;
const MAX_CACHE_SECONDS = 21_600;
const textDecoder = new TextDecoder();
const textEncoder = new TextEncoder();

export interface JwkKey extends JsonWebKey {
  kid?: string;
  alg?: string;
  use?: string;
}

export interface JwksDocument {
  keys: JwkKey[];
}

export interface JwksFetchResult {
  jwks: JwksDocument;
  maxAgeSeconds: number;
}

export type JwksFetcher = () => Promise<JwksFetchResult>;

export interface VerifiedFirebaseUser {
  uid: string;
  email: string | null;
  emailVerified?: boolean;
  name: string | null;
}

export type AuthVerifyResult =
  | { ok: true; user: VerifiedFirebaseUser }
  | { ok: false; error: string };

interface JwtHeader {
  alg?: unknown;
  kid?: unknown;
}

interface JwtPayload {
  iss?: unknown;
  aud?: unknown;
  sub?: unknown;
  exp?: unknown;
  iat?: unknown;
  email?: unknown;
  email_verified?: unknown;
  name?: unknown;
}

function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9\-_]+$/.test(input)) return null;
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  try {
    const binary = atob(padded + '='.repeat(padLen));
    const bytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function parseMaxAge(cacheControl: string | null): number {
  if (!cacheControl) return 3600;
  const match = /max-age=(\d+)/i.exec(cacheControl);
  if (!match?.[1]) return 3600;
  const parsed = Number.parseInt(match[1], 10);
  if (!Number.isFinite(parsed)) return 3600;
  return Math.min(MAX_CACHE_SECONDS, Math.max(MIN_CACHE_SECONDS, parsed));
}

export async function defaultGoogleJwksFetcher(): Promise<JwksFetchResult> {
  const response = await fetch(GOOGLE_JWKS_URL, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch Google JWKS: HTTP ${response.status}`);
  }
  const jwks = (await response.json()) as JwksDocument;
  if (!jwks || !Array.isArray(jwks.keys)) {
    throw new Error('Malformed Google JWKS document.');
  }
  return {
    jwks,
    maxAgeSeconds: parseMaxAge(response.headers.get('Cache-Control')),
  };
}

export interface FirebaseTokenVerifierOptions {
  /** Minimum cooldown between forced JWKS refreshes on unknown `kid` (ms). Defaults to MIN_CACHE_SECONDS * 1000. */
  refreshCooldownMs?: number;
  /** Injectable clock for deterministic testing. Defaults to `Date.now`. */
  now?: () => number;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export class FirebaseTokenVerifier {
  private readonly fetchJwks: JwksFetcher;
  private readonly refreshCooldownMs: number;
  private readonly now: () => number;
  private cachedKeys: JwkKey[] = [];
  private cacheExpiresAtMs = 0;
  private lastRefreshAtMs = 0;
  private inFlightRefresh: Promise<void> | null = null;

  constructor(
    fetchJwks: JwksFetcher = defaultGoogleJwksFetcher,
    options: FirebaseTokenVerifierOptions = {},
  ) {
    this.fetchJwks = fetchJwks;
    this.refreshCooldownMs =
      options.refreshCooldownMs !== undefined
        ? Math.max(0, options.refreshCooldownMs)
        : MIN_CACHE_SECONDS * 1000;
    this.now = options.now ?? Date.now;
  }

  private async getKeyByKid(kid: string): Promise<JwkKey | null> {
    const nowMs = this.now();
    if (nowMs >= this.cacheExpiresAtMs || this.cachedKeys.length === 0) {
      await this.refreshCache();
    }
    const found = this.cachedKeys.find((k) => k.kid === kid);
    if (found) return found;

    // Handle Google key rotation gracefully while preventing unknown-kid fetch amplification.
    const elapsedSinceRefresh = this.now() - this.lastRefreshAtMs;
    if (this.inFlightRefresh !== null || elapsedSinceRefresh >= this.refreshCooldownMs) {
      await this.refreshCache();
    }
    return this.cachedKeys.find((k) => k.kid === kid) ?? null;
  }

  private refreshCache(): Promise<void> {
    if (this.inFlightRefresh) {
      return this.inFlightRefresh;
    }

    this.lastRefreshAtMs = this.now();
    const promise = (async () => {
      const result = await this.fetchJwks();
      this.cachedKeys = result.jwks.keys;
      const ttlSeconds = Math.min(
        MAX_CACHE_SECONDS,
        Math.max(MIN_CACHE_SECONDS, result.maxAgeSeconds),
      );
      this.cacheExpiresAtMs = this.now() + ttlSeconds * 1000;
    })().finally(() => {
      this.inFlightRefresh = null;
    });

    this.inFlightRefresh = promise;
    return promise;
  }

  async verifyIdToken(
    authorizationHeader: string | null,
    projectId: string,
    nowMs = this.now(),
  ): Promise<AuthVerifyResult> {
    if (!projectId) {
      return { ok: false, error: 'Server auth is not configured.' };
    }
    if (!authorizationHeader || !authorizationHeader.startsWith('Bearer ')) {
      return { ok: false, error: 'Missing bearer token.' };
    }
    const token = authorizationHeader.slice('Bearer '.length).trim();
    const parts = token.split('.');
    if (parts.length !== 3) {
      return { ok: false, error: 'Malformed ID token.' };
    }

    const [headerPart, payloadPart, sigPart] = parts;
    if (!headerPart || !payloadPart || !sigPart) {
      return { ok: false, error: 'Malformed ID token.' };
    }

    const headerBytes = base64UrlToBytes(headerPart);
    const payloadBytes = base64UrlToBytes(payloadPart);
    const sigBytes = base64UrlToBytes(sigPart);
    if (!headerBytes || !payloadBytes || !sigBytes) {
      return { ok: false, error: 'Invalid base64url encoding in ID token.' };
    }

    let parsedHeader: unknown;
    let parsedPayload: unknown;
    try {
      parsedHeader = JSON.parse(textDecoder.decode(headerBytes));
      parsedPayload = JSON.parse(textDecoder.decode(payloadBytes));
    } catch {
      return { ok: false, error: 'Invalid JSON in ID token.' };
    }

    if (!isPlainObject(parsedHeader) || !isPlainObject(parsedPayload)) {
      return { ok: false, error: 'ID token header and payload must be JSON objects.' };
    }

    const header = parsedHeader as JwtHeader;
    const payload = parsedPayload as JwtPayload;

    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || header.kid.length === 0) {
      return { ok: false, error: 'Unsupported token algorithm or missing key ID.' };
    }

    const expectedIssuer = `https://securetoken.google.com/${projectId}`;
    if (payload.iss !== expectedIssuer) {
      return { ok: false, error: 'Invalid token issuer.' };
    }
    if (payload.aud !== projectId) {
      return { ok: false, error: 'Invalid token audience.' };
    }
    if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) {
      return { ok: false, error: 'Invalid token subject.' };
    }

    const nowSec = Math.floor(nowMs / 1000);
    if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
      return { ok: false, error: 'Missing token expiry.' };
    }
    if (payload.exp <= nowSec - CLOCK_SKEW_SECONDS) {
      return { ok: false, error: 'Token has expired.' };
    }
    if (typeof payload.iat !== 'number' || !Number.isFinite(payload.iat)) {
      return { ok: false, error: 'Missing token issued-at timestamp.' };
    }
    if (payload.iat > nowSec + CLOCK_SKEW_SECONDS) {
      return { ok: false, error: 'Token issued-at is in the future.' };
    }

    let jwk: JwkKey | null;
    try {
      jwk = await this.getKeyByKid(header.kid);
    } catch {
      return { ok: false, error: 'Unable to load signing keys.' };
    }
    if (!jwk) {
      return { ok: false, error: 'Signing key not found.' };
    }

    let cryptoKey: CryptoKey;
    try {
      cryptoKey = await crypto.subtle.importKey(
        'jwk',
        jwk,
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify'],
      );
    } catch {
      return { ok: false, error: 'Invalid signing key.' };
    }

    const signedData = textEncoder.encode(`${headerPart}.${payloadPart}`);
    const verified = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      cryptoKey,
      sigBytes,
      signedData,
    );
    if (!verified) {
      return { ok: false, error: 'Invalid token signature.' };
    }

    return {
      ok: true,
      user: {
        uid: payload.sub,
        email: typeof payload.email === 'string' ? payload.email : null,
        emailVerified:
          typeof payload.email_verified === 'boolean' ? payload.email_verified : undefined,
        name: typeof payload.name === 'string' ? payload.name : null,
      },
    };
  }
}
