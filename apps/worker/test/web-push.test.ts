import { describe, expect, it } from 'vitest';
import {
  encryptWebPushPayload,
  isAllowedWebPushEndpoint,
  parseWebPushSubscriptionInput,
} from '../src/web-push.js';

const encoder = new TextEncoder();

function fromBase64Url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

describe('RFC 8291 aes128gcm example vector', () => {
  it('encrypts the RFC 8291 Section 5 inputs to the exact Section 5 body', async () => {
    const asPublic = fromBase64Url(
      'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
    );
    const asPrivate = fromBase64Url('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw');
    const ephemeralPrivate = (await crypto.subtle.importKey(
      'jwk',
      {
        kty: 'EC',
        crv: 'P-256',
        d: toBase64Url(asPrivate),
        x: toBase64Url(asPublic.slice(1, 33)),
        y: toBase64Url(asPublic.slice(33, 65)),
      },
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveBits'],
    )) as CryptoKey;
    const ephemeralPublic = (await crypto.subtle.importKey(
      'raw',
      asPublic as BufferSource,
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      [],
    )) as CryptoKey;

    const body = await encryptWebPushPayload({
      uaPublicKey: fromBase64Url(
        'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
      ),
      authSecret: fromBase64Url('BTBZMqHH6r4Tts7J_aSIgg'),
      plaintext: encoder.encode('When I grow up, I want to be a watermelon'),
      salt: fromBase64Url('DGv6ra1nlYgDCS1FRnbzlw'),
      ephemeralKeyPair: { publicKey: ephemeralPublic, privateKey: ephemeralPrivate },
    });

    expect(toBase64Url(body)).toBe(
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIg' +
        'Dll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
    );
  });
});

describe('endpoint allow list', () => {
  it('accepts only https default-port endpoints on known push services', () => {
    expect(isAllowedWebPushEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
    expect(isAllowedWebPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/abc')).toBe(true);
    expect(isAllowedWebPushEndpoint('https://web.push.apple.com/abc')).toBe(true);
    expect(isAllowedWebPushEndpoint('https://wns2-abc.notify.windows.com/?token=x')).toBe(true);
    expect(isAllowedWebPushEndpoint('https://fcm.googleapis.com:443/abc')).toBe(true);

    expect(isAllowedWebPushEndpoint('http://fcm.googleapis.com/abc')).toBe(false);
    expect(isAllowedWebPushEndpoint('https://fcm.googleapis.com:8443/abc')).toBe(false);
    expect(isAllowedWebPushEndpoint('https://user:pass@fcm.googleapis.com/abc')).toBe(false);
    expect(isAllowedWebPushEndpoint('https://evil-fcm.googleapis.com/abc')).toBe(false);
    expect(isAllowedWebPushEndpoint('https://fcm.googleapis.com.evil.test/abc')).toBe(false);
    expect(isAllowedWebPushEndpoint('https://push.apple.com/abc')).toBe(false);
    expect(isAllowedWebPushEndpoint('https://notify.windows.com/abc')).toBe(false);
    expect(isAllowedWebPushEndpoint('not a url')).toBe(false);
  });
});

describe('subscription input parsing', () => {
  const p256dh = toBase64Url(new Uint8Array([4, ...new Uint8Array(64).fill(7)]));
  const auth = toBase64Url(new Uint8Array(16).fill(3));

  it('accepts a valid subscription and rejects malformed keys without echoing them', () => {
    const ok = parseWebPushSubscriptionInput({
      endpoint: 'https://web.push.apple.com/abc',
      keys: { p256dh, auth },
    });
    expect(ok.ok).toBe(true);

    const bad = parseWebPushSubscriptionInput({
      endpoint: 'https://web.push.apple.com/abc',
      keys: { p256dh: 'short', auth },
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).not.toContain('short');

    expect(
      parseWebPushSubscriptionInput({
        endpoint: 'https://example.com/abc',
        keys: { p256dh, auth },
      }).ok,
    ).toBe(false);
    expect(parseWebPushSubscriptionInput({ endpoint: 'https://web.push.apple.com/a' }).ok).toBe(false);
    expect(parseWebPushSubscriptionInput('nope').ok).toBe(false);
  });
});
