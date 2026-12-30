import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type {
  AlertDiagnosticsResult,
  CatalogRepository,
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
import { OnboardingFlow } from '@/components/OnboardingFlow';
import { ActiveQueueLivePanel } from '@/components/OperatorQueuesView';
import { QalartApp } from '@/components/QalartApp';
import type { QalartAlertsBridge, TicketStreamEvent } from '@/lib/alerts';
import { D1Adapter } from '@/lib/d1-adapter';
import * as sseClientModule from '@/lib/sse-client';

function makeStubCatalogRepo(): CatalogRepository {
  return {
    getCatalog: vi.fn(async () => ({ categories: [], items: [] })),
    createCategory: vi.fn(),
    updateCategory: vi.fn(),
    deleteCategory: vi.fn(),
    createItem: vi.fn(),
    updateItem: vi.fn(),
    deleteItem: vi.fn(),
    bulkItems: vi.fn(),
    importCsvRows: vi.fn(),
    mintImageUploadToken: vi.fn(),
  };
}

function makeAlertsBridge(
  diagnostics: AlertDiagnosticsResult = {
    hasIssue: false,
    issues: [],
    settingsTarget: 'none',
  },
  overrides: Partial<QalartAlertsBridge> = {},
): QalartAlertsBridge {
  return {
    isNativeAndroid: vi.fn(() => false),
    initChannels: vi.fn(async () => []),
    getFcmToken: vi.fn(async () => null),
    requestNotificationPermission: vi.fn(async () => true),
    startTicketTracking: vi.fn(async () => true),
    stopTicketTracking: vi.fn(async () => true),
    markEnRoute: vi.fn(async () => true),
    getDiagnostics: vi.fn(async () => diagnostics),
    openNotificationSettings: vi.fn(async () => true),
    setStatusBarStyle: vi.fn(async () => true),
    onEnRouteFromNotification: vi.fn(() => () => undefined),
    onFcmTokenRefreshed: vi.fn(() => () => undefined),
    onTicketStreamEvent: vi.fn(() => () => undefined),
    playChimePreview: vi.fn(),
    stopAlertFeedback: vi.fn(),
    ...overrides,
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
  allowJoinWithoutOrdering: true,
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
  it('keeps the fullscreen Turn Alert dedicated to the lock-screen alarm and transitions Guest pass to En Route from the Pass screen', async () => {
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

    // Turn Alert overlay opens automatically when the Guest ticket is called.
    expect(await screen.findByTestId('turn-alert-overlay')).toBeInTheDocument();
    expect(alerts.playChimePreview).toHaveBeenCalledWith({ sound: true, vibration: true });
    expect(alerts.startTicketTracking).toHaveBeenCalled();

    const onMyWayBtn = await screen.findByTestId('turn-on-my-way-btn');
    await user.click(onMyWayBtn);

    expect(alerts.stopAlertFeedback).toHaveBeenCalled();
    expect(alerts.markEnRoute).toHaveBeenCalledWith('tk_7');
    expect(qRepo.markTicketEnRoute).toHaveBeenCalledTimes(1);
    expect(qRepo.markTicketEnRoute).toHaveBeenCalledWith('tk_7', 'tok_initial_123456789');
    expect(await screen.findByText('En Route')).toBeInTheDocument();
    expect(screen.queryByTestId('turn-alert-overlay')).not.toBeInTheDocument();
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
    const onChangeAlertSound = vi.fn();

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
        onChangeAlertSound={onChangeAlertSound}
        onClose={vi.fn()}
      />,
    );

    await waitFor(() => expect(healthyAlerts.getDiagnostics).toHaveBeenCalled());
    expect(screen.queryByTestId('oem-diagnostics-banner')).not.toBeInTheDocument();

    await user.click(screen.getByTestId('loud-alarm-toggle'));
    expect(onToggleAlarm).toHaveBeenCalledWith(true);

    // Replaces old Test Chime button with 10-sound picker sheet.
    expect(screen.queryByTestId('test-chime-btn')).not.toBeInTheDocument();
    await user.click(screen.getByTestId('alert-sound-picker-row'));
    const soundSheet = await screen.findByTestId('alert-sound-sheet');
    expect(soundSheet.querySelectorAll('[data-testid^="alert-sound-option-"]')).toHaveLength(10);

    await user.click(screen.getByTestId('alert-sound-option-qalart_sound_02_crystal_chime'));
    expect(onChangeAlertSound).toHaveBeenCalledWith('qalart_sound_02_crystal_chime');
    expect(healthyAlerts.playChimePreview).toHaveBeenCalledWith({
      sound: true,
      vibration: true,
      soundId: 'qalart_sound_02_crystal_chime',
    });
    await user.click(screen.getByTestId('alert-sound-back-btn'));
    expect(screen.queryByTestId('alert-sound-sheet')).not.toBeInTheDocument();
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
  allowJoinWithoutOrdering: true,
        printerIp: null,
        printerPort: 9100,
        receiptFooter: '',
        createdAtMs: 0,
        updatedAtMs: 0,
      })),
      updateMyStore: vi.fn(),
      deleteAccount: vi.fn(async () => {}),
    };

    const { unmount } = render(
      <QalartApp
        skipPreferencesLoad
        initialOnboardingDone
        initialRole="guest"
        initialThemeMode="light"
        storeRepository={storeRepo}
        queueRepository={makeStubQueueRepo()}
        catalogRepository={makeStubCatalogRepo()}
        alertsBridge={alerts}
      />,
    );

    await waitFor(() => expect(alerts.setStatusBarStyle).toHaveBeenCalledWith(false));
    await user.click(screen.getByRole('button', { name: 'Hub' }));
    await user.click(screen.getByRole('button', { name: /Settings/i }));
    await user.click(screen.getByRole('checkbox', { name: 'Dark Mode' }));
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
        catalogRepository={makeStubCatalogRepo()}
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

  it('requests POST_NOTIFICATIONS on Onboarding Slide 4 toggle and rolls back if denied (F1)', async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn();
    const alerts = makeAlertsBridge(undefined, {
      requestNotificationPermission: vi.fn(async () => false),
    });

    const onToggleAlarm = vi.fn();
    render(
      <OnboardingFlow
        locale="en"
        notificationsEnabled={false}
        alertsBridge={alerts}
        onToggleNotifications={onToggle}
        onToggleAlarmMode={onToggleAlarm}
        onComplete={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('tab', { name: /Step 4/i }));
    await user.click(screen.getByRole('button', { name: 'Enable notifications & alarm' }));
    await waitFor(() => expect(alerts.requestNotificationPermission).toHaveBeenCalledTimes(1));
    expect(onToggle).toHaveBeenNthCalledWith(1, true);
    expect(onToggleAlarm).toHaveBeenNthCalledWith(1, true);
    await waitFor(() => expect(onToggle).toHaveBeenNthCalledWith(2, false));
    expect(onToggleAlarm).toHaveBeenNthCalledWith(2, false);
  });

  it('acquires FCM token for Guest & Operator, refreshes on fcmTokenRefreshed, and piggybacks headers in D1Adapter (F1)', async () => {
    let emitGuestToken: ((ev: { token: string }) => void) | null = null;
    const guestAlerts = makeAlertsBridge(undefined, {
      getFcmToken: vi.fn(async () => 'fcm_guest_initial_token_12345'),
      onFcmTokenRefreshed: vi.fn((cb) => {
        emitGuestToken = cb;
        return () => undefined;
      }),
    });
    let emitEnRoute: ((ev: { ticketId: string; ok: boolean }) => void) | null = null;
    guestAlerts.onEnRouteFromNotification = vi.fn((cb) => {
      emitEnRoute = cb;
      return () => undefined;
    });

    const guestRepo = makeStubQueueRepo();
    const waitingState = makeCalledGuestState();
    waitingState.ticket.status = 'waiting';

    const { unmount } = render(
      <GuestQueueView
        locale="en"
        notificationsEnabled
        alarmMode
        queueRepository={guestRepo}
        alertsBridge={guestAlerts}
        initialTicketState={waitingState}
      />,
    );

    await waitFor(() => {
      expect(guestRepo.updateGuestAlertPrefs).toHaveBeenCalledWith(
        'tk_7',
        'tok_initial_123456789',
        { fcmToken: 'fcm_guest_initial_token_12345', alarmMode: true, locale: 'en' },
      );
    });

    emitGuestToken!({ token: 'fcm_guest_refreshed_token_999' });
    await waitFor(() => {
      expect(guestRepo.updateGuestAlertPrefs).toHaveBeenCalledWith(
        'tk_7',
        'tok_initial_123456789',
        { fcmToken: 'fcm_guest_refreshed_token_999', alarmMode: true, locale: 'en' },
      );
    });

    emitEnRoute!({ ticketId: 'tk_7', ok: true });
    await waitFor(() => {
      expect(guestRepo.getGuestTicketState).toHaveBeenCalledWith(
        'tk_7',
        'tok_initial_123456789',
        {
          fcmToken: 'fcm_guest_refreshed_token_999',
          alarmMode: true,
          locale: 'en',
        },
      );
    });
    unmount();

    // Operator device registration + refresh.
    let emitOpToken: ((ev: { token: string }) => void) | null = null;
    const opAlerts = makeAlertsBridge(undefined, {
      getFcmToken: vi.fn(async () => 'fcm_operator_token_initial_123'),
      onFcmTokenRefreshed: vi.fn((cb) => {
        emitOpToken = cb;
        return () => undefined;
      }),
    });
    const registerOperatorDevice = vi.fn(async (input) => ({
      id: input.deviceId,
      storeId: 's_1',
      operatorUid: 'op_1',
      callerIdentity: 'Counter 1',
      fcmToken: input.fcmToken ?? null,
      platform: 'android' as const,
      locale: 'en' as const,
      alarmMode: false,
      createdAtMs: 0,
      updatedAtMs: 0,
    }));

    render(
      <AppShell
        role="operator"
        locale="en"
        themeMode="light"
        notificationsEnabled
        alarmMode={false}
        store={null}
        storeStatus="idle"
        queueRepository={makeStubQueueRepo({ registerOperatorDevice })}
        catalogRepository={makeStubCatalogRepo()}
        alertsBridge={opAlerts}
        onChangeLocale={vi.fn()}
        onChangeTheme={vi.fn()}
        onToggleNotifications={vi.fn()}
        onUpdateStore={vi.fn(async () => undefined)}
        onSwitchRole={vi.fn()}
        onReplayOnboarding={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(registerOperatorDevice).toHaveBeenCalledWith(
        expect.objectContaining({
          fcmToken: 'fcm_operator_token_initial_123',
          locale: 'en',
          alarmMode: false,
        }),
      );
    });

    emitOpToken!({ token: 'fcm_operator_token_rotated_456' });
    await waitFor(() => {
      expect(registerOperatorDevice).toHaveBeenCalledWith(
        expect.objectContaining({
          fcmToken: 'fcm_operator_token_rotated_456',
          locale: 'en',
          alarmMode: false,
        }),
      );
    });

    // D1Adapter piggybacks X-Qalart-* headers on GET /api/tickets/:id/state.
    const fetchSpy = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify(waitingState), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    const adapter = new D1Adapter({
      baseUrl: 'https://api.example.test',
      getIdToken: async () => null,
      fetchImpl: fetchSpy,
    });
    await adapter.getGuestTicketState('tk_7', 'tok_abc', {
      fcmToken: 'fcm_header_token_123456',
      alarmMode: true,
      locale: 'ar',
    });
    const init = fetchSpy.mock.calls[0]?.[1];
    const headers = new Headers(init?.headers);
    expect(headers.get('X-Qalart-Fcm-Token')).toBe('fcm_header_token_123456');
    expect(headers.get('X-Qalart-Alarm-Mode')).toBe('1');
    expect(headers.get('X-Qalart-Locale')).toBe('ar');
  });

  it('uses native Android FGS as SOLE Guest SSE owner (zero duplicate WebView streams) and reacts to ticketStreamEvent', async () => {
    const sseSpy = vi.spyOn(sseClientModule, 'createSseClient');
    let emitStreamEvent: ((ev: TicketStreamEvent) => void) | null = null;

    const nativeAlerts = makeAlertsBridge(undefined, {
      isNativeAndroid: vi.fn(() => true),
      onTicketStreamEvent: vi.fn((cb) => {
        emitStreamEvent = cb;
        return () => undefined;
      }),
    });

    const waitingState = makeCalledGuestState();
    waitingState.ticket.status = 'waiting';
    waitingState.queue.version = 3;

    const qRepo = makeStubQueueRepo({
      getGuestTicketState: vi.fn(async () => ({
        ...waitingState,
        queue: { ...waitingState.queue, version: 4 },
      })),
    });

    render(
      <GuestQueueView
        locale="en"
        notificationsEnabled
        queueRepository={qRepo}
        alertsBridge={nativeAlerts}
        initialTicketState={waitingState}
      />,
    );

    await waitFor(() => {
      expect(nativeAlerts.onTicketStreamEvent).toHaveBeenCalledTimes(1);
    });
    expect(sseSpy).not.toHaveBeenCalled();

    // Duplicate/stale version (<= 3) must be ignored.
    act(() => {
      emitStreamEvent?.({
        type: 'queue_updated',
        queueId: 'q_1',
        ticketId: 'tk_7',
        version: 3,
      });
    });
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(qRepo.getGuestTicketState).not.toHaveBeenCalled();

    // Sequential delta (version 4) schedules a 300ms debounced refresh.
    act(() => {
      emitStreamEvent?.({
        type: 'queue_updated',
        queueId: 'q_1',
        ticketId: 'tk_7',
        version: 4,
      });
    });
    await waitFor(() => {
      expect(qRepo.getGuestTicketState).toHaveBeenCalledTimes(1);
    });

    // Version gap (version 7 > 4 + 1) triggers immediate self-heal refresh.
    act(() => {
      emitStreamEvent?.({
        type: 'ticket_called',
        queueId: 'q_1',
        ticketId: 'tk_7',
        version: 7,
        eventSeq: 4,
      });
    });
    await waitFor(() => {
      expect(qRepo.getGuestTicketState).toHaveBeenCalledTimes(2);
    });

    // Reconnect signal triggers immediate self-heal refresh.
    act(() => {
      emitStreamEvent?.({
        type: 'queue_updated',
        ticketId: 'tk_7',
        reason: 'reconnected',
      });
    });
    await waitFor(() => {
      expect(qRepo.getGuestTicketState).toHaveBeenCalledTimes(3);
    });

    // Still ZERO WebView SSE streams opened.
    expect(sseSpy).not.toHaveBeenCalled();
    sseSpy.mockRestore();
  });
});
