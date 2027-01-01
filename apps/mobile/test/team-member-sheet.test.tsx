import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { TeamDetailResponse, TeamMember } from '@qalart/shared';
import { TeamDetailView } from '../src/components/TeamDetailView';
import { V3MemberProfileSheet } from '../src/v3/screens/teams/V3TeamSheets';

const PERMISSIONS = {
  editOrders: true,
  removeGuests: true,
  manageQueue: false,
  manageSubQueues: false,
  addGuests: false,
};

function makeMember(overrides: Partial<TeamMember> = {}): TeamMember {
  return {
    teamId: 'team_1',
    memberUid: 'uid-staff',
    email: 'sara@garden.test',
    displayName: 'Sara',
    callerIdentity: 'Counter 2',
    role: 'member',
    permissions: { ...PERMISSIONS },
    joinedAtMs: 1_700_000_001_000,
    ...overrides,
  };
}

function renderSheet(
  member: TeamMember,
  opts: { canKick?: boolean; onSave?: (patch: never) => Promise<void> } = {},
) {
  const onSave = opts.onSave ?? vi.fn(async () => undefined);
  render(
    <div className="v3 th-clay">
      <V3MemberProfileSheet
        open
        locale="en"
        teamName="Terrace Crew"
        member={member}
        canKick={opts.canKick ?? true}
        onClose={vi.fn()}
        onSave={onSave as never}
        onRequestKick={vi.fn()}
      />
    </div>,
  );
  return onSave;
}

describe('V3MemberProfileSheet permissions', () => {
  it('shows the four switches for an owner editing a member with permissions, titled with the member name', () => {
    renderSheet(makeMember({ displayName: 'Sara Longname' }));

    expect(screen.getByRole('heading', { name: 'Sara Longname' })).toBeInTheDocument();
    expect(screen.getByText('Permissions')).toBeInTheDocument();
    for (const key of ['editOrders', 'removeGuests', 'manageQueue', 'manageSubQueues']) {
      expect(screen.getByTestId(`perm-${key}`)).toBeInTheDocument();
      expect(screen.getByTestId(`perm-${key}`)).toHaveAttribute('role', 'switch');
    }
    expect(screen.getByTestId('perm-editOrders')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('perm-manageQueue')).toHaveAttribute('aria-checked', 'false');
  });

  it('hides the switches when the viewer cannot kick (self editing, or a non-owner viewer)', () => {
    renderSheet(makeMember(), { canKick: false });

    expect(screen.queryByText('Permissions')).not.toBeInTheDocument();
    expect(screen.queryByTestId('perm-editOrders')).not.toBeInTheDocument();
  });

  it('hides the switches for an owner target', () => {
    renderSheet(makeMember({ role: 'owner', memberUid: 'uid-boss' }));

    expect(screen.queryByTestId('perm-editOrders')).not.toBeInTheDocument();
  });

  it('hides the switches when an older server did not send permissions', () => {
    renderSheet(makeMember({ permissions: undefined }));

    expect(screen.queryByText('Permissions')).not.toBeInTheDocument();
    expect(screen.queryByTestId('perm-editOrders')).not.toBeInTheDocument();
  });

  it('sends only the permission keys that changed', async () => {
    const user = userEvent.setup();
    const onSave = renderSheet(makeMember());

    await user.click(screen.getByTestId('perm-manageQueue'));
    await user.click(screen.getByTestId('perm-editOrders'));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith({
      displayName: 'Sara',
      callerIdentity: 'Counter 2',
      permissions: { manageQueue: true, editOrders: false },
    });
  });

  it('sends no permissions key at all when nothing changed', async () => {
    const user = userEvent.setup();
    const onSave = renderSheet(makeMember());

    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const patch = (onSave as ReturnType<typeof vi.fn>).mock.calls[0]![0] as object;
    expect(patch).not.toHaveProperty('permissions');
    expect(patch).toEqual({ displayName: 'Sara', callerIdentity: 'Counter 2' });
  });

  it('keeps the sheet open with its values and shows the error when the save fails', async () => {
    const user = userEvent.setup();
    const onSave = renderSheet(makeMember(), {
      onSave: vi.fn(async () => {
        throw new Error('network down');
      }) as never,
    });

    const nameInput = screen.getByLabelText('Display Name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Sara New');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Could not complete team action');
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Display Name')).toHaveValue('Sara New');
    expect(screen.getByTestId('perm-manageQueue')).toBeInTheDocument();
  });
});

describe('TeamDetailView self save', () => {
  it('never sends permissions on the "me" path', async () => {
    const user = userEvent.setup();
    const member: TeamMember = makeMember({
      memberUid: 'uid-staff',
      permissions: { ...PERMISSIONS },
    });
    const detail: TeamDetailResponse = {
      team: {
        id: 'team_1',
        ownerUid: 'uid-owner',
        name: 'Terrace Crew',
        description: '',
        logoKey: 'users',
        role: 'member',
        permissions: { ...PERMISSIONS, manageQueue: false },
        ownerName: 'Sami',
        memberCount: 1,
        activeQueue: null,
        createdAtMs: 1_700_000_000_000,
        updatedAtMs: 1_700_000_000_000,
      },
      members: [member],
      invitations: [],
      activeQueue: null,
      subQueues: [],
    };
    const onUpdateMyProfile = vi.fn(async () => undefined);

    render(
      <TeamDetailView
        locale="en"
        detail={detail}
        currentUserUid="uid-staff"
        currentUserEmail="sara@garden.test"
        onBack={vi.fn()}
        onUpdateTeam={vi.fn(async () => undefined)}
        onInviteMember={vi.fn(async () => undefined)}
        onCancelInvitation={vi.fn(async () => undefined)}
        onUpdateMyProfile={onUpdateMyProfile}
        onUpdateMemberProfile={vi.fn(async () => undefined)}
        onKickMember={vi.fn(async () => undefined)}
        onLeaveTeam={vi.fn(async () => undefined)}
        onDeleteTeam={vi.fn(async () => undefined)}
        onOpenTeamQueue={vi.fn()}
        onOpenTeamQueueOptions={vi.fn()}
        onOpenTeamQueueQr={vi.fn()}
        onCloseTeamQueue={vi.fn()}
        onOpenNewTeamQueue={vi.fn()}
        onAddSubQueue={vi.fn()}
        onOpenSubQueueOptions={vi.fn()}
        onOpenSubQueueQr={vi.fn()}
      />,
    );

    await user.click(screen.getByTestId('caller-chip-uid-staff'));
    expect(screen.queryByTestId('perm-editOrders')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(onUpdateMyProfile).toHaveBeenCalledTimes(1));
    const patch = (
      onUpdateMyProfile as unknown as { mock: { calls: Array<[string, unknown]> } }
    ).mock.calls[0]![1] as object;
    expect(patch).not.toHaveProperty('permissions');
  });
});
