import type { WorkerEnv } from './types.js';

const encoder = new TextEncoder();

async function importMaskKey(secret: string | undefined): Promise<CryptoKey | null> {
  if (!secret || secret.length < 16) return null;
  try {
    return await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
  } catch {
    return null;
  }
}

async function signMask(key: CryptoKey, queueId: string, rawId: string): Promise<string> {
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(`guest-device:${queueId}:${rawId}`),
  );
  const bytes = new Uint8Array(signature);
  let hex = '';
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return `gd_${hex.slice(0, 32)}`;
}

export async function createGuestDeviceMasker(
  secret: string | undefined,
): Promise<(queueId: string, rawId: string) => Promise<string>> {
  const key = await importMaskKey(secret);
  if (!key) return async () => 'gd_unavailable';
  return (queueId: string, rawId: string) => signMask(key, queueId, rawId);
}

export async function maskGuestDeviceIdWithSecret(
  secret: string | undefined,
  queueId: string,
  rawId: string,
): Promise<string> {
  const mask = await createGuestDeviceMasker(secret);
  return mask(queueId, rawId);
}

export async function maskGuestDeviceId(
  env: WorkerEnv,
  queueId: string,
  rawId: string,
): Promise<string> {
  return maskGuestDeviceIdWithSecret(env.HMAC_SECRET, queueId, rawId);
}

export async function maskGuestDeviceIds(
  env: WorkerEnv,
  queueId: string,
  rawIds: readonly string[],
): Promise<string[]> {
  const mask = await createGuestDeviceMasker(env.HMAC_SECRET);
  return Promise.all(rawIds.map((rawId) => mask(queueId, rawId)));
}
