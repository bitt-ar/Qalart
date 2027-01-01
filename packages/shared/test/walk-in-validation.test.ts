import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TEAM_MEMBER_PERMISSIONS,
  TEAM_PERMISSIONS,
  WALK_IN_DEVICE_PREFIX,
  isWalkInDeviceId,
  validateGuestJoinInput,
  validateWalkInTicketInput,
} from '../src/index.js';

const UUID = '550e8400-e29b-41d4-a716-446655440000';

describe('walk-in validation (#57)', () => {
  it('addGuests is a team permission, off by default', () => {
    expect(TEAM_PERMISSIONS).toContain('addGuests');
    expect(DEFAULT_TEAM_MEMBER_PERMISSIONS.addGuests).toBe(false);
  });

  it('GuestJoinInput accepts client web, rejects other values and unknown fields', () => {
    expect(
      validateGuestJoinInput({ code: 'ABC123', guestDeviceId: 'dev_abc12345', client: 'web' }),
    ).toMatchObject({ ok: true, value: { client: 'web' } });
    expect(
      validateGuestJoinInput({ code: 'ABC123', guestDeviceId: 'dev_abc12345', client: 'app' }).ok,
    ).toBe(false);
    expect(
      validateGuestJoinInput({ code: 'ABC123', guestDeviceId: 'dev_abc12345', other: 1 }).ok,
    ).toBe(false);
  });

  it('walk-in device prefix helper matches only walk-in device ids', () => {
    expect(WALK_IN_DEVICE_PREFIX).toBe('walkin_');
    expect(isWalkInDeviceId(`walkin_${UUID.replace(/-/g, '')}`)).toBe(true);
    expect(isWalkInDeviceId('web-abc123')).toBe(false);
    expect(isWalkInDeviceId(null)).toBe(false);
    expect(isWalkInDeviceId(undefined)).toBe(false);
  });

  it('public join refuses a walkin_ device id', () => {
    const r = validateGuestJoinInput({
      code: 'ABC123',
      guestDeviceId: `walkin_${UUID.replace(/-/g, '')}`,
    });
    expect(r.ok).toBe(false);
  });

  it('WalkInTicketInput: uuid required, fields cleaned like a guest join', () => {
    expect(validateWalkInTicketInput({ clientRequestId: UUID })).toMatchObject({
      ok: true,
      value: { clientRequestId: UUID },
    });
    expect(validateWalkInTicketInput({}).ok).toBe(false);
    expect(validateWalkInTicketInput({ clientRequestId: 'not-a-uuid' }).ok).toBe(false);
    expect(validateWalkInTicketInput({ clientRequestId: UUID, code: 'ABC123' }).ok).toBe(false);
    expect(validateWalkInTicketInput({ clientRequestId: UUID, locale: 'xx' }).ok).toBe(false);
    expect(
      validateWalkInTicketInput({ clientRequestId: UUID, subQueueId: 'sq_abc123' }).ok,
    ).toBe(true);
    expect(validateWalkInTicketInput({ clientRequestId: UUID, subQueueId: '!!' }).ok).toBe(false);
    expect(
      validateWalkInTicketInput({
        clientRequestId: UUID,
        orderItems: [{ itemId: 'item_abc123', qty: 2 }],
      }).ok,
    ).toBe(true);
    expect(
      validateWalkInTicketInput({
        clientRequestId: UUID,
        orderItems: [{ itemId: 'item_abc123', qty: 0 }],
      }).ok,
    ).toBe(false);
  });
});
