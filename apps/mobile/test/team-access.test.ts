import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TEAM_MEMBER_PERMISSIONS,
  TEAM_PERMISSION_DENIED_CODE,
  type MainQueue,
  type Team,
} from '@qalart/shared';
import { D1AdapterError } from '../src/lib/d1-adapter';
import { isPermissionDenied, isTeamEviction, queueAccess } from '../src/lib/team-access';

function makeTeam(overrides: Partial<Team> = {}): Team {
  return {
    id: 'team_1',
    ownerUid: 'uid-owner',
    name: 'Terrace Crew',
    description: '',
    logoKey: 'users',
    role: 'member',
    ownerName: 'Sami',
    memberCount: 2,
    activeQueue: null,
    createdAtMs: 1_700_000_000_000,
    updatedAtMs: 1_700_000_000_000,
    ...overrides,
  };
}

const teamQueue = { teamId: 'team_1' } as Pick<MainQueue, 'teamId'>;

describe('queueAccess', () => {
  it('gives a solo queue (or no queue) full owner access', () => {
    const solo = queueAccess({ teamId: null }, []);
    expect(solo.isOwner).toBe(true);
    expect(solo.can).toEqual({
      editOrders: true,
      removeGuests: true,
      manageQueue: true,
      manageSubQueues: true,
      addGuests: true,
    });
    expect(queueAccess(undefined, [])).toEqual(solo);
    expect(queueAccess(null, [])).toEqual(solo);
  });

  it('gives an unknown team full owner access so a real owner is never locked out', () => {
    const access = queueAccess(teamQueue, [makeTeam({ id: 'team_other', role: 'member' })]);
    expect(access.isOwner).toBe(true);
    expect(access.can.manageQueue).toBe(true);
  });

  it('finds the team in the detail team when the list has not matched it yet', () => {
    const detailTeam = makeTeam({
      permissions: { editOrders: false, removeGuests: true, manageQueue: true, manageSubQueues: false, addGuests: false },
    });
    const access = queueAccess(teamQueue, [], detailTeam);
    expect(access.isOwner).toBe(false);
    expect(access.can.editOrders).toBe(false);
    expect(access.can.manageQueue).toBe(true);
  });

  it('prefers the listed team over the detail team', () => {
    const listed = makeTeam({ permissions: { ...DEFAULT_TEAM_MEMBER_PERMISSIONS, manageQueue: true } });
    const detail = makeTeam({ permissions: { ...DEFAULT_TEAM_MEMBER_PERMISSIONS, manageQueue: false } });
    expect(queueAccess(teamQueue, [listed], detail).can.manageQueue).toBe(true);
  });

  it('gives the owner everything regardless of any permissions value', () => {
    const access = queueAccess(teamQueue, [
      makeTeam({ role: 'owner', permissions: { ...DEFAULT_TEAM_MEMBER_PERMISSIONS } }),
    ]);
    expect(access.isOwner).toBe(true);
    expect(access.can).toEqual({
      editOrders: true,
      removeGuests: true,
      manageQueue: true,
      manageSubQueues: true,
      addGuests: true,
    });
  });

  it('falls back to the default member permissions when an old server sends none', () => {
    const access = queueAccess(teamQueue, [makeTeam()]);
    expect(access.isOwner).toBe(false);
    expect(access.can).toEqual(DEFAULT_TEAM_MEMBER_PERMISSIONS);
  });

  it('uses the member permissions the server sent', () => {
    const permissions = {
      editOrders: false,
      removeGuests: false,
      manageQueue: true,
      manageSubQueues: true,
      addGuests: false,
    };
    expect(queueAccess(teamQueue, [makeTeam({ permissions })]).can).toEqual(permissions);
  });
});

describe('eviction vs permission denial', () => {
  it('a plain 403 evicts', () => {
    const err = new D1AdapterError(403, 'You are not a member of this team.');
    expect(isTeamEviction(err)).toBe(true);
    expect(isPermissionDenied(err)).toBe(false);
  });

  it('a denial-code 403 does not evict and is a permission denial', () => {
    const err = new D1AdapterError(403, 'denied', TEAM_PERMISSION_DENIED_CODE);
    expect(isTeamEviction(err)).toBe(false);
    expect(isPermissionDenied(err)).toBe(true);
  });

  it('other statuses and other errors are neither', () => {
    expect(isTeamEviction(new D1AdapterError(404, 'gone'))).toBe(false);
    expect(isPermissionDenied(new D1AdapterError(404, 'gone', TEAM_PERMISSION_DENIED_CODE))).toBe(false);
    expect(isTeamEviction(new Error('boom'))).toBe(false);
    expect(isPermissionDenied(null)).toBe(false);
    expect(isPermissionDenied('nope')).toBe(false);
  });
});
