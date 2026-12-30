import { t } from '@qalart/shared';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { V3ArchiveScreen } from '@/v3/screens/archive';
import { V3BlockedDevicesPage } from '@/v3/screens/operator/V3BlockedDevicesPage';
import { V3SettingsScreen } from '@/v3/screens/settings';
import { V3Drawer } from '@/v3/screens/shell';
import { V3TeamsScreen } from '@/v3/screens/teams';
import { V3TeamDetailScreen } from '@/v3/screens/teams/V3TeamDetailScreen';

describe('Round 3 v3 port fixes', () => {
  it('exposes the Help page entry in V3Drawer for signed-in operators', () => {
    const onOpenLegal = vi.fn();
    const onClose = vi.fn();
    render(
      <V3Drawer
        open
        onClose={onClose}
        role="operator"
        locale="ar"
        storeName="قهوة الركن"
        specialty="cafe_bakery"
        hasStore
        ownerDisplayName="يوسف علي"
        queuesCount={2}
        teamsCount={2}
        invitationsCount={1}
        colorKey="a"
        onOpenQueues={vi.fn()}
        onOpenArchive={vi.fn()}
        onOpenTeams={vi.fn()}
        onOpenTvBoard={vi.fn()}
        onOpenSettings={vi.fn()}
        onAuthAction={vi.fn()}
        onOpenLegal={onOpenLegal}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: t('ar', 'common.help') }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onOpenLegal).toHaveBeenCalledWith('page');
  });

  it('formats blocked-device dates left to right without hidden marks under Arabic', () => {
    const ms = new Date(2026, 11, 28, 19, 40, 0).getTime();
    render(
      <V3BlockedDevicesPage
        locale="ar"
        queueName="طابور الصباح"
        bans={[
          {
            queueId: 'q1',
            guestDeviceId: 'dev-a91f-77c2',
            deviceTag: 'a91f-77c2',
            guestName: '',
            ticketCode: '031',
            reason: 'Test',
            bannedByUid: 'u1',
            bannedAtMs: ms,
          },
        ]}
        loading={false}
        error={null}
        busyDeviceId={null}
        onBack={vi.fn()}
        onUnban={vi.fn()}
      />,
    );

    const bdi = screen.getByText(/28\/12 · 19:40/);
    expect(bdi).toHaveAttribute('dir', 'ltr');
    expect(bdi.textContent).toContain('a91f-77c2 · 28/12 · 19:40');
  });

  it('shows the Create Team action in the empty Teams state', () => {
    const onOpenCreate = vi.fn();
    render(
      <V3TeamsScreen
        locale="ar"
        teams={[]}
        invitations={[]}
        ownedCount={0}
        activeTeamId={null}
        activeTab="teams"
        createOpen={false}
        onBack={vi.fn()}
        onSelectTab={vi.fn()}
        onOpenCreate={onOpenCreate}
        onCloseCreate={vi.fn()}
        onOpenTeam={vi.fn()}
        onCreateTeam={vi.fn(async () => undefined)}
        onAcceptInvitation={vi.fn(async () => undefined)}
        onRejectInvitation={vi.fn(async () => undefined)}
      />,
    );

    const createButtons = screen.getAllByRole('button', { name: t('ar', 'teams.createBtn') });
    expect(createButtons.length).toBeGreaterThanOrEqual(2);
    fireEvent.click(createButtons[createButtons.length - 1]!);
    expect(onOpenCreate).toHaveBeenCalledTimes(1);
  });

  it('keeps the Select button rendered but disabled on empty Archive and omits redundant count in confirm body', () => {
    const { rerender } = render(
      <V3ArchiveScreen
        role="operator"
        locale="ar"
        currency="SAR"
        tab="queues"
        drillQueue={null}
        search=""
        debouncedSearch=""
        loading={false}
        busy={false}
        error={null}
        toastMsg={null}
        visibleQueues={[]}
        visibleTickets={[]}
        visibleGuestPasses={[]}
        allQueuesCount={0}
        allTicketsCount={0}
        currentListCount={0}
        visibleListIds={[]}
        allVisibleSelected={false}
        selecting={false}
        selectedIds={[]}
        confirmDeleteOpen={false}
        inspector={null}
        activeDeleteKind="queues"
        onBack={vi.fn()}
        onSwitchTab={vi.fn()}
        onSearchChange={vi.fn()}
        onClearSearch={vi.fn()}
        onEnterSelect={vi.fn()}
        onDoneSelect={vi.fn()}
        onEnterSelectWith={vi.fn()}
        onToggleSelectId={vi.fn()}
        onSetSelectedIds={vi.fn()}
        onToggleSelectAll={vi.fn()}
        onOpenConfirmDelete={vi.fn()}
        onCloseConfirmDelete={vi.fn()}
        onConfirmDelete={vi.fn()}
        onInspect={vi.fn()}
        onDrillIntoQueue={vi.fn()}
        onPrintTicket={vi.fn()}
        onPrintGuestPass={vi.fn()}
      />,
    );

    expect(screen.getByTestId('archive-enter-select')).toBeDisabled();

    rerender(
      <V3ArchiveScreen
        role="operator"
        locale="ar"
        currency="SAR"
        tab="tickets"
        drillQueue={null}
        search=""
        debouncedSearch=""
        loading={false}
        busy={false}
        error={null}
        toastMsg={null}
        visibleQueues={[]}
        visibleTickets={[]}
        visibleGuestPasses={[]}
        allQueuesCount={3}
        allTicketsCount={5}
        currentListCount={1}
        visibleListIds={['t1']}
        allVisibleSelected
        selecting
        selectedIds={['t1']}
        confirmDeleteOpen
        inspector={null}
        activeDeleteKind="tickets"
        onBack={vi.fn()}
        onSwitchTab={vi.fn()}
        onSearchChange={vi.fn()}
        onClearSearch={vi.fn()}
        onEnterSelect={vi.fn()}
        onDoneSelect={vi.fn()}
        onEnterSelectWith={vi.fn()}
        onToggleSelectId={vi.fn()}
        onSetSelectedIds={vi.fn()}
        onToggleSelectAll={vi.fn()}
        onOpenConfirmDelete={vi.fn()}
        onCloseConfirmDelete={vi.fn()}
        onConfirmDelete={vi.fn()}
        onInspect={vi.fn()}
        onDrillIntoQueue={vi.fn()}
        onPrintTicket={vi.fn()}
        onPrintGuestPass={vi.fn()}
      />,
    );

    const sheet = screen.getByTestId('archive-delete-confirm-sheet');
    expect(sheet.querySelector('.lead')?.textContent).toBe(t('ar', 'archive.deleteConfirmBody'));
    expect(screen.getByTestId('archive-confirm-delete-btn')).toHaveTextContent(
      t('ar', 'archive.deleteSelected'),
    );
  });

  it('renders the kicked member name separately above the kick confirmation body', () => {
    const member = {
      teamId: 't1',
      memberUid: 'm2',
      email: 'reem@example.com',
      displayName: 'ريم فهد',
      callerIdentity: 'السيارة',
      role: 'member' as const,
      joinedAtMs: Date.now(),
    };
    render(
      <V3TeamDetailScreen
        locale="ar"
        detail={{
          team: {
            id: 't1',
            ownerUid: 'u1',
            name: 'فريق الصباح',
            description: '',
            logoKey: 'store',
            role: 'owner',
            memberCount: 2,
            activeQueue: null,
            createdAtMs: Date.now(),
            updatedAtMs: Date.now(),
          },
          members: [member],
          invitations: [],
          activeQueue: null,
          subQueues: [],
        }}
        currentUserUid="u1"
        currentUserEmail="owner@example.com"
        editTeamOpen={false}
        inviteEmail=""
        inviteErr={null}
        editingMember={null}
        kickTarget={member}
        leaveOpen={false}
        isSelfMember={() => false}
        onBack={vi.fn()}
        onOpenEditTeam={vi.fn()}
        onCloseEditTeam={vi.fn()}
        onUpdateTeam={vi.fn(async () => undefined)}
        onInviteEmailChange={vi.fn()}
        onInviteSubmit={vi.fn()}
        onCancelInvitation={vi.fn(async () => undefined)}
        onOpenMember={vi.fn()}
        onCloseMember={vi.fn()}
        onSaveMember={vi.fn(async () => undefined)}
        onRequestKick={vi.fn()}
        onCancelKick={vi.fn()}
        onConfirmKick={vi.fn(async () => undefined)}
        onOpenLeave={vi.fn()}
        onCancelLeave={vi.fn()}
        onConfirmLeave={vi.fn(async () => undefined)}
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

    const dialog = screen.getByRole('dialog', { name: t('ar', 'teams.kickConfirmTitle') });
    expect(within(dialog).getByText(t('ar', 'teams.kickConfirmBody'))).toBeInTheDocument();
    expect(within(dialog).getByText('ريم فهد', { selector: 'b' })).toBeInTheDocument();
  });

  it('renders the delete-account error text without a leading warning icon', () => {
    render(
      <V3SettingsScreen
        role="operator"
        locale="ar"
        isDark={false}
        theme="clay"
        bg="cafe"
        aboutNotice={null}
        deleteConfirmOpen
        deletingAccount={false}
        deleteError={t('ar', 'settings.deleteAccountError')}
        onBack={vi.fn()}
        onChangeLocale={vi.fn()}
        onChangeTheme={vi.fn()}
        onChangeBg={vi.fn()}
        onToggleDarkMode={vi.fn()}
        onOpenNotifications={vi.fn()}
        onOpenStoreIdentity={vi.fn()}
        onReplayWalkthrough={vi.fn()}
        onOpenLegal={vi.fn()}
        onShareApp={vi.fn()}
        onRateApp={vi.fn()}
        onCancelDeleteAccount={vi.fn()}
        onConfirmDeleteAccount={vi.fn()}
      />,
    );

    const err = screen.getByTestId('delete-account-error');
    expect(err.querySelector('svg')).toBeNull();
    expect(err.textContent).toBe(t('ar', 'settings.deleteAccountError'));
  });
});
