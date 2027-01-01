import { EventEmitter } from 'node:events';
import type { ServerResponse } from 'node:http';
import { describe, expect, it } from 'vitest';
import { SseHub } from '../src/sse-hub.js';

class FakeResponse extends EventEmitter {
  destroyed = false;
  writableEnded = false;
  writableLength = 0;
  ended = false;
  writeHead(): this {
    return this;
  }
  flushHeaders(): void {}
  write(): boolean {
    return true;
  }
  end(): this {
    this.writableEnded = true;
    this.ended = true;
    return this;
  }
  destroy(): this {
    this.destroyed = true;
    return this;
  }
}

function fakeRes(): { res: ServerResponse; fake: FakeResponse } {
  const fake = new FakeResponse();
  return { res: fake as unknown as ServerResponse, fake };
}

describe('SseHub stream age limit', () => {
  it('closes operator and user streams older than maxOperatorStreamMs but keeps guest streams', () => {
    let now = 1_000_000;
    const hub = new SseHub({
      maxGuest: 10,
      maxOperator: 10,
      maxPerIp: 10,
      heartbeatMs: 60_000,
      maxWritableBytes: 65_536,
      retryAfterSeconds: 5,
      maxOperatorStreamMs: 1000,
      nowMs: () => now,
    });
    try {
      const guest = fakeRes();
      const operator = fakeRes();
      const user = fakeRes();
      expect(
        hub.registerGuestStream({ res: guest.res, queueId: 'q_1', ticketId: 't_1', clientIp: '10.0.0.1' }).ok,
      ).toBe(true);
      expect(
        hub.registerOperatorStream({ res: operator.res, queueId: 'q_1', clientIp: '10.0.0.2' }).ok,
      ).toBe(true);
      expect(
        hub.registerUserStream({ res: user.res, userUid: 'u_1', clientIp: '10.0.0.3' }).ok,
      ).toBe(true);

      const heartbeat = () =>
        (hub as unknown as { sendHeartbeat(): void }).sendHeartbeat();

      now += 500;
      heartbeat();
      expect(hub.activeOperatorStreams).toBe(1);
      expect(hub.activeUserStreams).toBe(1);
      expect(hub.activeGuestStreams).toBe(1);

      // Past the base limit plus the maximum 10% jitter.
      now += 2000;
      heartbeat();
      expect(hub.activeOperatorStreams).toBe(0);
      expect(hub.activeUserStreams).toBe(0);
      expect(hub.activeGuestStreams).toBe(1);
      expect(operator.fake.ended).toBe(true);
      expect(user.fake.ended).toBe(true);
      expect(guest.fake.ended).toBe(false);
    } finally {
      hub.closeAll();
    }
  });
});
