import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MainQueue, SubQueue, TeamDetailResponse, TeamMember } from '@qalart/shared';
import { V3TeamDetailScreen, type V3TeamDetailScreenProps } from '../src/v3/screens/teams/V3TeamDetailScreen';

function makeQueue(overrides: Partial<MainQueue> = {}): MainQueue {
  return {
    id: 'q_team_1',
    operatorId: 'uid-owner',
    teamId: 'team_1',
    name: 'Terrace Line',
    code: 'TER123',
    inviteToken: 'inv_1234567890123456',
    status: 'open',
    capacity: null,
    version: 3,
    nextTicketSeq: 4,
    nowServingSeq: 2,
    createdAtMs: 1_700_000_000_000,
    closedAtMs: null,
    waitingCount: 2,
    servingCount: 1,
    ...overrides,
  };
}

function makeSubQueue(overrides: Partial<SubQueue> = {}): SubQueue {
  return {
    id: 'sq_1',
    queueId: 'q_team_1',
    operatorId: 'uid-owner',
    name: 'Window 1',
    code: 'WIN001',
    capacity: null,
    manualRelease: false,
    availability: 'open',
    effectiveAvailability: 'open',
    activeCount: 1,
    waitingCount: 1,
    deletedAtMs: null,
    createdAtMs: 1_700_000_000_000,
    updatedAtMs: 1_700_000_000_000,
    ...overrides,
  };
}

function makeMember(overrides: Partial<TeamMember> = {}): TeamMember {
  return {
    teamId: 'team_1',
    memberUid: 'uid-staff',
    email: 'sara@garden.test',
    displayName: 'Sara',
    callerIdentity: '',
    role: 'member',
    joinedAtMs: 1_700_000_001_000,
    ...overrides,
  };
}

function makeDetail(
  role: 'owner' | 'member' = 'owner',
  activeQueue: MainQueue = makeQueue(),
  members: TeamMember[] = [],
  subQueues: SubQueue[] = [makeSubQueue()],
): TeamDetailResponse {
  return {
    team: {
      id: 'team_1',
      ownerUid: 'uid-owner',
      name: 'Terrace Crew',
      description: 'Outdoor bar counter',
      logoKey: 'users',
      role,
      ownerName: 'Sami',
      memberCount: 2,
      activeQueue,
      createdAtMs: 1_700_000_000_000,
      updatedAtMs: 1_700_000_000_000,
    },
    members:
      members.length > 0
        ? members
        : [
            makeMember({
              memberUid: 'uid-owner',
              email: 'owner@garden.test',
              displayName: 'Sami',
              callerIdentity: 'Counter 1',
              role: 'owner',
            }),
            makeMember(),
          ],
    invitations: [],
    activeQueue,
    subQueues,
  };
}

function setup(
  detail: TeamDetailResponse,
  currentUserUid = 'uid-owner',
  propOverrides: Partial<V3TeamDetailScreenProps> = {},
) {
  const props: V3TeamDetailScreenProps = {
    locale: 'en',
    detail,
    currentUserUid,
    currentUserEmail: 'owner@garden.test',
    editTeamOpen: false,
    inviteEmail: '',
    inviteErr: null,
    editingMember: null,
    kickTarget: null,
    leaveOpen: false,
    deleteOpen: false,
    isSelfMember: (m) => m.memberUid === currentUserUid,
    onBack: vi.fn(),
    onOpenEditTeam: vi.fn(),
    onCloseEditTeam: vi.fn(),
    onUpdateTeam: vi.fn(async () => undefined),
    onInviteEmailChange: vi.fn(),
    onInviteSubmit: vi.fn(),
    onCancelInvitation: vi.fn(async () => undefined),
    onOpenMember: vi.fn(),
    onCloseMember: vi.fn(),
    onSaveMember: vi.fn(async () => undefined),
    onRequestKick: vi.fn(),
    onCancelKick: vi.fn(),
    onConfirmKick: vi.fn(async () => undefined),
    onOpenLeave: vi.fn(),
    onCancelLeave: vi.fn(),
    onConfirmLeave: vi.fn(async () => undefined),
    onOpenDelete: vi.fn(),
    onCancelDelete: vi.fn(),
    onConfirmDelete: vi.fn(async () => undefined),
    onOpenTeamQueue: vi.fn(),
    onOpenTeamQueueOptions: vi.fn(),
    onOpenTeamQueueQr: vi.fn(),
    onCloseTeamQueue: vi.fn(),
    onOpenNewTeamQueue: vi.fn(),
    onAddSubQueue: vi.fn(),
    onOpenSubQueueOptions: vi.fn(),
    onOpenSubQueueQr: vi.fn(),
    ...propOverrides,
  };
  render(<V3TeamDetailScreen {...props} />);
  return props;
}

describe('V3 team detail queue card', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('owner sees QR and Close inside the card, and each calls only its own callback', async () => {
    const user = userEvent.setup();
    const detail = makeDetail('owner');
    const props = setup(detail);

    const card = screen.getByTestId('team-queue-card').closest('.v3-tmk');
    expect(card).not.toBeNull();
    const qrButton = screen.getByRole('button', { name: 'QR code' });
    const closeButton = screen.getByRole('button', { name: 'Close Queue' });
    expect(card).toContainElement(qrButton);
    expect(card).toContainElement(closeButton);

    await user.click(qrButton);
    expect(props.onOpenTeamQueueQr).toHaveBeenCalledTimes(1);
    expect(props.onOpenTeamQueueQr).toHaveBeenCalledWith(detail.activeQueue);
    expect(props.onCloseTeamQueue).not.toHaveBeenCalled();
    expect(props.onOpenTeamQueue).not.toHaveBeenCalled();

    await user.click(closeButton);
    expect(props.onCloseTeamQueue).toHaveBeenCalledTimes(1);
    expect(props.onCloseTeamQueue).toHaveBeenCalledWith(detail.activeQueue);
    expect(props.onOpenTeamQueueQr).toHaveBeenCalledTimes(1);
    expect(props.onOpenTeamQueue).not.toHaveBeenCalled();
  });

  it('a plain member sees neither QR nor Close in the card, nor the plus', () => {
    setup(makeDetail('member'), 'uid-staff');

    expect(screen.getByTestId('team-queue-card')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'QR code' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close Queue' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add Sub-Queue' })).not.toBeInTheDocument();
  });

  it('a plain member with no sub-queues sees no sub-queues section at all', () => {
    setup(makeDetail('member', makeQueue(), [], []), 'uid-staff');

    expect(screen.queryByText('Sub-Queues')).not.toBeInTheDocument();
    expect(screen.queryByTestId('team-subq-WIN001')).not.toBeInTheDocument();
  });

  it('hold on a member row opens the sheet once, and a tap also opens it once', async () => {
    vi.useFakeTimers();
    const props = setup(makeDetail('owner'));
    const row = screen.getByTestId('caller-chip-uid-owner');

    fireEvent.pointerDown(row, { clientX: 10, clientY: 10 });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    fireEvent.pointerUp(row);
    fireEvent.click(row);
    expect(props.onOpenMember).toHaveBeenCalledTimes(1);

    fireEvent.pointerDown(row, { clientX: 10, clientY: 10 });
    fireEvent.pointerUp(row);
    fireEvent.click(row);
    expect(props.onOpenMember).toHaveBeenCalledTimes(2);
  });

  it('shows no "Set caller name" instruction for a member without a caller identity', () => {
    setup(makeDetail('owner'));

    expect(screen.queryByText(/Set caller name/i)).not.toBeInTheDocument();
    expect(screen.getByTestId('team-members-list')).toHaveTextContent('Since');
  });

  it('gives a 5-digit serving number the small size via data-len', () => {
    setup(makeDetail('owner', makeQueue({ nowServingSeq: 12345, nextTicketSeq: 12346 })));

    const dg = screen.getByTestId('team-queue-card').querySelector('.dg');
    expect(dg).not.toBeNull();
    expect(dg).toHaveTextContent('12345');
    expect(dg).toHaveAttribute('data-len', '5');
  });

  it('owner gets labelled Edit Team and Delete Team rows, one Add Sub-Queue row button, and the pencil/plus icons are gone', async () => {
    const user = userEvent.setup();
    const detail = makeDetail('owner');
    const props = setup(detail);

    // Exactly one edit control, and it is the labelled row.
    expect(screen.getAllByRole('button', { name: 'Edit Team' })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Edit Team' }));
    expect(props.onOpenEditTeam).toHaveBeenCalledTimes(1);

    const deleteBtn = screen.getByTestId('delete-team-btn');
    expect(deleteBtn).toHaveTextContent('Delete Team');
    await user.click(deleteBtn);
    expect(props.onOpenDelete).toHaveBeenCalledTimes(1);

    // Exactly one Add Sub-Queue control: the full row under the Sub-Queue rows.
    expect(screen.getAllByRole('button', { name: 'Add Sub-Queue' })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Add Sub-Queue' }));
    expect(props.onAddSubQueue).toHaveBeenCalledTimes(1);
    expect(props.onAddSubQueue).toHaveBeenCalledWith('q_team_1');
  });

  it('member sees no delete or edit team rows', () => {
    setup(makeDetail('member'), 'uid-staff');

    expect(screen.queryByTestId('delete-team-btn')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit Team' })).not.toBeInTheDocument();
    expect(screen.getByTestId('leave-team-btn')).toBeInTheDocument();
  });

  it('delete confirm sheet with an open queue names the team, warns about members and the queue, and confirms once', async () => {
    const user = userEvent.setup();
    const detail = makeDetail('owner');
    const props = setup(detail, 'uid-owner', { deleteOpen: true });

    expect(screen.getByText('Delete team?')).toBeInTheDocument();
    expect(screen.getAllByText('Terrace Crew').length).toBeGreaterThan(0);
    expect(screen.getByText('Members lose access, your reports stay.')).toBeInTheDocument();
    expect(screen.getByText('The open queue will be closed too.')).toBeInTheDocument();

    await user.click(screen.getByTestId('confirm-delete-btn'));
    expect(props.onConfirmDelete).toHaveBeenCalledTimes(1);
    expect(props.onConfirmDelete).toHaveBeenCalledWith('team_1');
    expect(props.onCancelDelete).toHaveBeenCalledTimes(1);
  });

  it('delete confirm sheet without an open queue uses the plain delete label', async () => {
    const user = userEvent.setup();
    const detail = makeDetail('owner', makeQueue({ status: 'closed' }));
    setup(detail, 'uid-owner', { deleteOpen: true });

    expect(screen.queryByText('The open queue will be closed too.')).not.toBeInTheDocument();
    const confirm = screen.getByTestId('confirm-delete-btn');
    expect(confirm).toHaveTextContent('Delete Team');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
  });

  it('a failed delete keeps the sheet open, shows the error in it, and blocks double taps while busy', async () => {
    const user = userEvent.setup();
    let rejectDelete: (err: Error) => void = () => undefined;
    const onConfirmDelete = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectDelete = reject;
        }),
    );
    const props = setup(makeDetail('owner'), 'uid-owner', {
      deleteOpen: true,
      onConfirmDelete,
    });

    const confirm = screen.getByTestId('confirm-delete-btn');
    await user.click(confirm);
    expect(confirm).toBeDisabled();
    await user.click(confirm);
    expect(onConfirmDelete).toHaveBeenCalledTimes(1);
    expect(props.onCancelDelete).not.toHaveBeenCalled();

    await act(async () => {
      rejectDelete(new Error('Could not close the queue.'));
    });
    expect(screen.getByTestId('delete-error')).toHaveTextContent('Could not complete team action. Try again.');
    expect(props.onCancelDelete).not.toHaveBeenCalled();
    expect(screen.getByTestId('confirm-delete-btn')).toBeEnabled();
  });
});
