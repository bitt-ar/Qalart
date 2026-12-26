import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type {
  AlertDiagnosticsResult,
  GuestTicketStateResponse,
  MainQueue,
  QueueRepository,
  QueueStateResponse,
  Store,
  StoreRepository,
  Ticket,
} from '@qalart/shared';
import { AppShell } from '@/components/AppShell';
import { GuestQueueView } from '@/components/GuestQueueView';
import { NotificationSettingsSheet } from '@/components/NotificationSettingsSheet';
import { ActiveQueueLivePanel } from '@/components/OperatorQueuesView';
import { QalartApp } from '@/components/QalartApp';
import type { QalartAlertsBridge } from '@/lib/alerts';

function makeAlertsBridge(
  diagnostics: AlertDiagnosticsResult = {
    hasIssue: false,
    issues: [],
    settingsTarget: 'none',
  },
): QalartAlertsBridge {
  return {
    initChannels: vi.fn(async () => []),
    startTicketTracking: vi.fn(async () => true),
    stopTicketTracking: vi.fn(async () => true),
    markEnRoute: vi.fn(async () => true),
    getDiagnostics: vi.fn(async () => diagnostics),
    openNotificationSettings: vi.fn(async () => true),
    setStatusBarStyle: vi.fn(async () => true),
    onEnRouteFromNotification: vi.fn(() => () => undefined),
    playChimePreview: vi.fn(),
    stopAlertFeedback: vi.fn(),
  };
}

function makeQueue(overrides: Partial<MainQueue> = {}): MainQueue {
  return {
    id: 'q_1',
    operatorId: 'op_1',
    teamId: null,
    name: 'Bakery Counter',
    code: 'BAK123',
    inviteToken: 'inv_1234567890123456',
    status: 'open',
    capacity: null,
    version: 3,
    nextTicketSeq: 7,
    nowServingSeq: 7,
    createdAtMs: 1_700_000_000_000,
    closedAtMs: null,
    waitingCount: 0,
    servingCount: 1,
    ...overrides,
  };
}

function makeCalledGuestState(): GuestTicketStateResponse {
  return {
    ticket: {
      id: 'tk_7',
      queueId: 'q_1',
      subQueueId: null,
      ticketSeq: 7,
      eventSeq: 2,
      code: '#007',
      status: 'called',
      guestName: 'Nadia',
      locale: 'en',
      calledByIdentity: 'Counter 2',
      sortOrder: 7,
      createdAtMs: 1_700_000_000_000,
      calledAtMs: 1_700_000_010_000,
      enRouteAtMs: null,
      completedAtMs: null,
      cancelledAtMs: null,
    },
    queue: {
      id: 'q_1',
      name: 'Bakery Counter',
      code: 'BAK123',
      status: 'open',
      capacity: null,
      version: 3,
      nowServingSeq: 7,
      createdAtMs: 1_700_000_000_000,
    },
    store: {
      id: 's_1',
      displayName: 'Warm Oven',
      specialty: 'cafe_bakery',
      locale: 'en',
      currency: 'USD',
      openingHours: '08:00 - 22:00',
      queueMode: 'standard',
      subQueuePickerEnabled: false,
      allowGuestOrders: false,
    },
    aheadCount: 0,
    ticketToken: 'tok_initial_123456789',
  };
}

function makeStubQueueRepo(overrides: Partial<QueueRepository> = {}): QueueRepository {
  return {
    createQueue: vi.fn(async () => makeQueue()),
    listQueues: vi.fn(async () => [makeQueue()]),
    getQueueState: vi.fn(async () => ({
      queue: makeQueue(),
      tickets: [],
      waitingCount: 0,
      servingCount: 0,
    })),
    updateQueue: vi.fn(async () => makeQueue()),
    rotateInviteToken: vi.fn(async () => makeQueue()),
    callTicket: vi.fn(),
    completeTicket: vi.fn(),
    moveTicketToBack: vi.fn(),
    banTicketDevice: vi.fn(),
    createSubQueue: vi.fn(),
    updateSubQueue: vi.fn(),
    deleteSubQueue: vi.fn(),
    restoreSubQueue: vi.fn(),
    lookupPublicQueue: vi.fn(async () => null),
    lookupPublicQueueDetails: vi.fn(async () => null),
    joinQueueAsGuest: vi.fn(),
    getGuestTicketState: vi.fn(async () => makeCalledGuestState()),
    cancelGuestTicket: vi.fn(),
    switchTicketSubQueue: vi.fn(),
    markTicketEnRoute: vi.fn(async () => {
      const base = makeCalledGuestState();
      return {
        ...base,
        ticket: {
          ...base.ticket,
          status: 'en_route' as const,
          eventSeq: 3,
          enRouteAtMs: 1_700_000_020_000,
        },
        queue: { ...base.queue, version: 4 },
        ticketToken: 'tok_fresh_en_route_12345',
      };
    }),
    updateGuestAlertPrefs: vi.fn(async () => makeCalledGuestState()),
    ...overrides,
  };
}

describe('Ticket #19 — Turn Alert Overlay, En Route, Loud Alarm Mode & OEM Diagnostics UI', () => {
  it('shows fullscreen Turn Alert overlay with Caller Identity and transitions Guest pass to En Route', async () => {
    const user = userEvent.setup();
    const alerts = makeAlertsBridge();
    const qRepo = makeStubQueueRepo();

    render(
      <GuestQueueView
        locale="en"
        notificationsEnabled
        notifSound
        notifVib
        alarmMode={false}
        queueRepository={qRepo}
        alertsBridge={alerts}
        initialTicketState={makeCalledGuestState()}
      />,
    );

    const overlay = await screen.findByTestId('turn-alert-overlay');
    expect(overlay).toBeInTheDocument();
    expect(screen.getByTestId('turn-caller-identity')).toHaveTextContent('Counter 2');
    expect(alerts.playChimePreview).toHaveBeenCalledWith({ sound: true, vibration: true });
    expect(alerts.startTicketTracking).toHaveBeenCalled();

    await user.click(screen.getByTestId('turn-on-my-way-btn'));

    await waitFor(() => {
      expect(screen.queryByTestId('turn-alert-overlay')).not.toBeInTheDocument();
    });
    expect(alerts.stopAlertFeedback).toHaveBeenCalled();
    expect(alerts.markEnRoute).toHaveBeenCalledWith('tk_7');
    expect(qRepo.markTicketEnRoute).toHaveBeenCalledWith('tk_7', 'tok_initial_123456789');
    expect(await screen.findByTestId('guest-en-route-banner')).toBeInTheDocument();
  });

  it('shows En Route badge and calms No-Show row on Operator Now Serving card', () => {
    const queue = makeQueue();
    const calledTicket: Ticket = {
      id: 'tk_7',
      queueId: 'q_1',
      subQueueId: null,
      ticketSeq: 7,
      eventSeq: 2,
      code: '#007',
      status: 'called',
      guestDeviceId: 'dev_1',
      guestName: 'Nadia',
      locale: 'en',
      alarmMode: false,
      calledByIdentity: 'Counter 2',
      orderTotalMinor: 0,
      sortOrder: 7,
      createdAtMs: 1_700_000_000_000,
      calledAtMs: 1_700_000_010_000,
      enRouteAtMs: null,
      completedAtMs: null,
      cancelledAtMs: null,
    };

    const calledState: QueueStateResponse = {
      queue,
      tickets: [calledTicket],
      waitingCount: 0,
      servingCount: 1,
    };

    const { rerender } = render(
      <ActiveQueueLivePanel
        locale="en"
        activeQueue={queue}
        queueState={calledState}
        busy={false}
        errorMessage={null}
        onOpenQueueMenu={vi.fn()}
        onOpenCreate={vi.fn()}
        onRefresh={vi.fn()}
        onCallTicket={vi.fn()}
        onCompleteTicket={vi.fn()}
        onMoveBackTicket={vi.fn()}
        onRequestBanTicket={vi.fn()}
      />,
    );

    expect(screen.getByTestId('operator-noshow-row')).toBeInTheDocument();
    expect(screen.queryByTestId('operator-en-route-banner')).not.toBeInTheDocument();

    const enRouteState: QueueStateResponse = {
      queue: { ...queue, version: 4 },
      tickets: [{ ...calledTicket, status: 'en_route', eventSeq: 3, enRouteAtMs: 1_700_000_020_000 }],
      waitingCount: 0,
      servingCount: 1,
    };

    rerender(
      <ActiveQueueLivePanel
        locale="en"
        activeQueue={queue}
        queueState={enRouteState}
        busy={false}
        errorMessage={null}
        onOpenQueueMenu={vi.fn()}
        onOpenCreate={vi.fn()}
        onRefresh={vi.fn()}
        onCallTicket={vi.fn()}
        onCompleteTicket={vi.fn()}
        onMoveBackTicket={vi.fn()}
        onRequestBanTicket={vi.fn()}
      />,
    );

    expect(screen.getByTestId('operator-serving-status-pill')).toHaveTextContent('En Route');
    expect(screen.getByTestId('operator-en-route-banner')).toBeInTheDocument();
    expect(screen.queryByTestId('operator-noshow-row')).not.toBeInTheDocument();
  });

  it('hides OEM diagnostics banner when healthy and displays fix CTA when an issue exists, plus Loud Alarm toggle', async () => {
    const user = userEvent.setup();
    const healthyAlerts = makeAlertsBridge({
      hasIssue: false,
      issues: [],
      settingsTarget: 'none',
    });
    const onToggleAlarm = vi.fn();

    const { unmount } = render(
      <NotificationSettingsSheet
        locale="en"
        notificationsEnabled
        notifSound
        notifVib
        alarmMode={false}
        alertsBridge={healthyAlerts}
        onToggleNotifications={vi.fn()}
        onToggleSound={vi.fn()}
        onToggleVib={vi.fn()}
        onToggleAlarmMode={onToggleAlarm}
        onClose={vi.fn()}
      />,
    );

    await waitFor(() => expect(healthyAlerts.getDiagnostics).toHaveBeenCalled());
    expect(screen.queryByTestId('oem-diagnostics-banner')).not.toBeInTheDocument();

    await user.click(screen.getByTestId('loud-alarm-toggle'));
    expect(onToggleAlarm).toHaveBeenCalledWith(true);

    await user.click(screen.getByTestId('test-chime-btn'));
    expect(healthyAlerts.playChimePreview).toHaveBeenCalled();
    unmount();

    const issueAlerts = makeAlertsBridge({
      hasIssue: true,
      issues: ['notifications_disabled', 'oem_background_limit'],
      settingsTarget: 'app_notifications',
      manufacturer: 'samsung',
    });

    render(
      <NotificationSettingsSheet
        locale="en"
        notificationsEnabled
        notifSound
        notifVib
        alarmMode={false}
        alertsBridge={issueAlerts}
        onToggleNotifications={vi.fn()}
        onToggleSound={vi.fn()}
        onToggleVib={vi.fn()}
        onToggleAlarmMode={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const banner = await screen.findByTestId('oem-diagnostics-banner');
    expect(banner).toBeInTheDocument();
    await user.click(screen.getByTestId('oem-diagnostics-fix-btn'));
    expect(issueAlerts.openNotificationSettings).toHaveBeenCalledWith('app_notifications');
  });

  it('calls setStatusBarStyle on theme changes and localizes Arabic stepper aria-label', async () => {
    const user = userEvent.setup();
    const alerts = makeAlertsBridge();
    const storeRepo: StoreRepository = {
      getMyStore: vi.fn(async (): Promise<Store> => ({
        id: 's_1',
        ownerUid: 'op_1',
        displayName: 'Warm Oven',
        specialty: 'cafe_bakery',
        phone: '',
        address: '',
        openingHours: '08:00 - 22:00',
        locale: 'en',
        currency: 'USD',
        queueMode: 'standard',
        themeMode: 'light',
        subQueuePickerEnabled: false,
        allowGuestOrders: false,
        printerIp: null,
        printerPort: 9100,
        receiptFooter: '',
        createdAtMs: 0,
        updatedAtMs: 0,
      })),
      updateMyStore: vi.fn(),
    };

    const { unmount } = render(
      <QalartApp
        skipPreferencesLoad
        initialOnboardingDone
        initialRole="guest"
        initialThemeMode="light"
        storeRepository={storeRepo}
        queueRepository={makeStubQueueRepo()}
        alertsBridge={alerts}
      />,
    );

    await waitFor(() => expect(alerts.setStatusBarStyle).toHaveBeenCalledWith(false));
    await user.click(screen.getByRole('button', { name: 'Hub' }));
    await user.click(screen.getByRole('button', { name: 'Dark' }));
    await waitFor(() => expect(alerts.setStatusBarStyle).toHaveBeenCalledWith(true));
    unmount();

    const arState = makeCalledGuestState();
    arState.ticket.status = 'waiting';
    render(
      <AppShell
        role="guest"
        locale="ar"
        themeMode="light"
        notificationsEnabled
        store={null}
        storeStatus="idle"
        queueRepository={makeStubQueueRepo()}
        alertsBridge={alerts}
        guestTicketSeed={arState}
        onChangeLocale={vi.fn()}
        onChangeTheme={vi.fn()}
        onToggleNotifications={vi.fn()}
        onUpdateStore={vi.fn(async () => undefined)}
        onSwitchRole={vi.fn()}
        onReplayOnboarding={vi.fn()}
      />,
    );

    expect(screen.getByLabelText('تقدم التذكرة')).toBeInTheDocument();
  });
});
