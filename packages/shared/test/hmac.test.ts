import { describe, expect, it } from 'vitest';
import {
  signDispatchPayload,
  signToken,
  verifyDispatchSignature,
  verifyToken,
} from '../src/hmac.js';

const PRIMARY_SECRET = 'primary-secret-key-for-hmac-testing-32bytes';
const PREVIOUS_SECRET = 'previous-secret-key-for-rotation-32bytes';

describe('dual-key HMAC-SHA256 token primitive', () => {
  it('signs and verifies a token payload with the primary secret', async () => {
    const now = 1_766_000_000_000;
    const token = await signToken(
      { sub: 'ticket-123', scope: 'ticket', exp: now + 60_000 },
      PRIMARY_SECRET,
    );

    const verified = await verifyToken<{ sub: string; scope: string; exp: number }>(
      token,
      { primary: PRIMARY_SECRET, previous: PREVIOUS_SECRET },
      { nowMs: now },
    );

    expect(verified).toEqual({
      ok: true,
      payload: { sub: 'ticket-123', scope: 'ticket', exp: now + 60_000 },
      usedPreviousKey: false,
    });
  });

  it('verifies a token signed with HMAC_SECRET_PREV during secret rotation', async () => {
    const now = 1_766_000_000_000;
    const token = await signToken(
      { sub: 'stream-456', exp: now + 30_000 },
      PREVIOUS_SECRET,
    );

    const verified = await verifyToken<{ sub: string; exp: number }>(
      token,
      { primary: PRIMARY_SECRET, previous: PREVIOUS_SECRET },
      { nowMs: now },
    );

    expect(verified).toEqual({
      ok: true,
      payload: { sub: 'stream-456', exp: now + 30_000 },
      usedPreviousKey: true,
    });
  });

  it('rejects tampered payload or tampered signature', async () => {
    const now = 1_766_000_000_000;
    const token = await signToken(
      { sub: 'ticket-789', exp: now + 60_000 },
      PRIMARY_SECRET,
    );
    const [payloadPart, sigPart] = token.split('.');
    const forgedPayload = btoa(JSON.stringify({ sub: 'admin-999', exp: now + 60_000 }))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    const tamperedPayload = await verifyToken(
      `${forgedPayload}.${sigPart}`,
      { primary: PRIMARY_SECRET },
      { nowMs: now },
    );
    expect(tamperedPayload.ok).toBe(false);
    if (!tamperedPayload.ok) expect(tamperedPayload.reason).toBe('invalid_signature');

    const flippedSig = `${payloadPart}.${sigPart?.slice(0, -1)}${sigPart?.endsWith('A') ? 'B' : 'A'}`;
    const tamperedSig = await verifyToken(
      flippedSig,
      { primary: PRIMARY_SECRET },
      { nowMs: now },
    );
    expect(tamperedSig.ok).toBe(false);
    if (!tamperedSig.ok) expect(tamperedSig.reason).toBe('invalid_signature');
  });

  it('rejects expired tokens and unknown secrets', async () => {
    const now = 1_766_000_000_000;
    const expired = await signToken(
      { sub: 'ticket-old', exp: now - 1 },
      PRIMARY_SECRET,
    );

    const expiredResult = await verifyToken(
      expired,
      { primary: PRIMARY_SECRET },
      { nowMs: now },
    );
    expect(expiredResult).toEqual({ ok: false, reason: 'expired' });

    const wrongKeyResult = await verifyToken(
      expired,
      { primary: 'completely-different-secret-value-123456' },
      { nowMs: now - 10_000 },
    );
    expect(wrongKeyResult).toEqual({ ok: false, reason: 'invalid_signature' });
  });

  it('signs and verifies internal dispatch payloads with dual-key rotation and ±60s window', async () => {
    const now = 1_766_000_000_000;
    const rawBody = JSON.stringify({ type: 'ticket_called', queueId: 'q_1', version: 4 });

    const signedPrimary = await signDispatchPayload(rawBody, PRIMARY_SECRET, now, 'nonce-abc');
    const okPrimary = await verifyDispatchSignature(
      rawBody,
      signedPrimary,
      { primary: PRIMARY_SECRET, previous: PREVIOUS_SECRET },
      { nowMs: now + 59_000, maxSkewMs: 60_000 },
    );
    expect(okPrimary).toEqual({ ok: true, usedPreviousKey: false, timestampMs: now });

    const signedPrev = await signDispatchPayload(rawBody, PREVIOUS_SECRET, now, 'nonce-prev');
    const okPrev = await verifyDispatchSignature(
      rawBody,
      signedPrev,
      { primary: PRIMARY_SECRET, previous: PREVIOUS_SECRET },
      { nowMs: now - 59_000, maxSkewMs: 60_000 },
    );
    expect(okPrev).toEqual({ ok: true, usedPreviousKey: true, timestampMs: now });

    const stale = await verifyDispatchSignature(
      rawBody,
      signedPrimary,
      { primary: PRIMARY_SECRET },
      { nowMs: now + 60_001, maxSkewMs: 60_000 },
    );
    expect(stale).toEqual({ ok: false, reason: 'timestamp_out_of_window' });

    const future = await verifyDispatchSignature(
      rawBody,
      signedPrimary,
      { primary: PRIMARY_SECRET },
      { nowMs: now - 60_001, maxSkewMs: 60_000 },
    );
    expect(future).toEqual({ ok: false, reason: 'timestamp_out_of_window' });

    const tamperedBody = await verifyDispatchSignature(
      rawBody.replace('4', '5'),
      signedPrimary,
      { primary: PRIMARY_SECRET },
      { nowMs: now, maxSkewMs: 60_000 },
    );
    expect(tamperedBody).toEqual({ ok: false, reason: 'invalid_signature' });
  });
});
