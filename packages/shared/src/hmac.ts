/**
 * Dual-key HMAC-SHA256 signing and verification primitive (Web Crypto API).
 * Compatible with Cloudflare Workers and Node.js 20+ without external dependencies.
 * Supports seamless secret rotation via `HMAC_SECRET` (primary) and `HMAC_SECRET_PREV`.
 */

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export interface TokenPayloadBase {
  exp?: number;
  iat?: number;
  [key: string]: unknown;
}

export interface VerifyKeyRing {
  primary: string;
  previous?: string | null;
}

export interface VerifyOptions {
  nowMs?: number;
  clockSkewMs?: number;
}

export type VerifyTokenResult<T extends TokenPayloadBase> =
  | { ok: true; payload: T; usedPreviousKey: boolean }
  | { ok: false; reason: 'malformed' | 'invalid_signature' | 'expired' | 'not_configured' };

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(encoded: string): Uint8Array | null {
  if (!/^[A-Za-z0-9\-_]+$/.test(encoded)) return null;
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  try {
    const binary = atob(padded + '='.repeat(padLen));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
}

/** Constant-time byte array comparison to prevent signature timing leaks. */
export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i += 1) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

async function hmacSha256(message: string, secret: string): Promise<Uint8Array> {
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, textEncoder.encode(message));
  return new Uint8Array(sig);
}

export async function signToken<T extends TokenPayloadBase>(
  payload: T,
  secret: string,
): Promise<string> {
  if (!secret || secret.length < 16) {
    throw new Error('HMAC secret must be at least 16 characters.');
  }
  const encodedPayload = bytesToBase64Url(textEncoder.encode(JSON.stringify(payload)));
  const signature = await hmacSha256(encodedPayload, secret);
  return `${encodedPayload}.${bytesToBase64Url(signature)}`;
}

export async function verifyToken<T extends TokenPayloadBase>(
  token: string,
  keys: VerifyKeyRing,
  options: VerifyOptions = {},
): Promise<VerifyTokenResult<T>> {
  if (!keys.primary) {
    return { ok: false, reason: 'not_configured' };
  }
  if (typeof token !== 'string') {
    return { ok: false, reason: 'malformed' };
  }

  const parts = token.split('.');
  if (parts.length !== 2) {
    return { ok: false, reason: 'malformed' };
  }

  const [encodedPayload, encodedSig] = parts;
  if (!encodedPayload || !encodedSig) {
    return { ok: false, reason: 'malformed' };
  }

  const providedSig = base64UrlToBytes(encodedSig);
  const payloadBytes = base64UrlToBytes(encodedPayload);
  if (!providedSig || !payloadBytes) {
    return { ok: false, reason: 'malformed' };
  }

  const primarySig = await hmacSha256(encodedPayload, keys.primary);
  let matched = constantTimeEqual(providedSig, primarySig);
  let usedPreviousKey = false;

  if (!matched && keys.previous) {
    const prevSig = await hmacSha256(encodedPayload, keys.previous);
    if (constantTimeEqual(providedSig, prevSig)) {
      matched = true;
      usedPreviousKey = true;
    }
  }

  if (!matched) {
    return { ok: false, reason: 'invalid_signature' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(textDecoder.decode(payloadBytes));
  } catch {
    return { ok: false, reason: 'malformed' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, reason: 'malformed' };
  }

  const payload = parsed as T;
  const nowMs = options.nowMs ?? Date.now();
  const clockSkewMs = options.clockSkewMs ?? 0;

  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
    return { ok: false, reason: 'malformed' };
  }
  if (nowMs - clockSkewMs > payload.exp) {
    return { ok: false, reason: 'expired' };
  }

  return { ok: true, payload, usedPreviousKey };
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i]!.toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!/^[0-9a-fA-F]+$/.test(hex) || hex.length % 2 !== 0) return null;
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export interface SignedDispatchHeaders {
  timestamp: string;
  nonce: string;
  signature: string;
}

export type VerifyDispatchResult =
  | { ok: true; usedPreviousKey: boolean; timestampMs: number }
  | { ok: false; reason: 'not_configured' | 'missing_headers' | 'invalid_timestamp' | 'timestamp_out_of_window' | 'malformed_signature' | 'invalid_signature' };

/** Sign an internal Worker -> Oracle dispatch payload with HMAC-SHA256 over `timestamp.nonce.rawBody`. */
export async function signDispatchPayload(
  rawBody: string,
  secret: string,
  timestampMs = Date.now(),
  nonce = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(16))),
): Promise<SignedDispatchHeaders> {
  if (!secret || secret.length < 16) {
    throw new Error('HMAC secret must be at least 16 characters.');
  }
  const timestamp = String(Math.trunc(timestampMs));
  const message = `${timestamp}.${nonce}.${rawBody}`;
  const sig = await hmacSha256(message, secret);
  return {
    timestamp,
    nonce,
    signature: bytesToHex(sig),
  };
}

/** Verify an internal Worker -> Oracle dispatch request using dual-key HMAC-SHA256 and strict ±window clock check. */
export async function verifyDispatchSignature(
  rawBody: string,
  headers: { timestamp: string | null; nonce: string | null; signature: string | null },
  keys: VerifyKeyRing,
  options: { nowMs?: number; maxSkewMs?: number } = {},
): Promise<VerifyDispatchResult> {
  if (!keys.primary) {
    return { ok: false, reason: 'not_configured' };
  }
  const timestamp = headers.timestamp?.trim() ?? '';
  const nonce = headers.nonce?.trim() ?? '';
  const signature = headers.signature?.trim() ?? '';
  if (!timestamp || !nonce || !signature) {
    return { ok: false, reason: 'missing_headers' };
  }
  if (!/^\d{10,16}$/.test(timestamp)) {
    return { ok: false, reason: 'invalid_timestamp' };
  }
  const timestampMs = Number.parseInt(timestamp, 10);
  if (!Number.isSafeInteger(timestampMs)) {
    return { ok: false, reason: 'invalid_timestamp' };
  }
  const nowMs = options.nowMs ?? Date.now();
  const maxSkewMs = options.maxSkewMs ?? 60_000;
  if (Math.abs(nowMs - timestampMs) > maxSkewMs) {
    return { ok: false, reason: 'timestamp_out_of_window' };
  }

  const providedSig = hexToBytes(signature);
  if (!providedSig) {
    return { ok: false, reason: 'malformed_signature' };
  }

  const message = `${timestamp}.${nonce}.${rawBody}`;
  const primarySig = await hmacSha256(message, keys.primary);
  if (constantTimeEqual(providedSig, primarySig)) {
    return { ok: true, usedPreviousKey: false, timestampMs };
  }
  if (keys.previous) {
    const prevSig = await hmacSha256(message, keys.previous);
    if (constantTimeEqual(providedSig, prevSig)) {
      return { ok: true, usedPreviousKey: true, timestampMs };
    }
  }
  return { ok: false, reason: 'invalid_signature' };
}
