'use client';

import {
  LOCALE_META,
  SUPPORTED_LOCALES,
  THEME_MODES,
  getLocaleDirection,
  t,
  type LocaleCode,
  type MainQueue,
  type QueueRepository,
  type CreateSubQueueInput,
  type QueueStateResponse,
  type Store,
  type StoreUpdateInput,
  type SubQueue,
  type ThemeMode,
  type Ticket,
  type UpdateSubQueueInput,
} from '@qalart/shared';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { getApiBaseUrl } from '@/lib/config';
import { createSseClient, type SseClientHandle } from '@/lib/sse-client';
import { GuestQueueView } from './GuestQueueView';
import {
  ActiveQueueLivePanel,
  ConfirmActionSheet,
  CreateQueueSheet,
  QueueOptionsSheet,
  QueueQrSheet,
  QueueSettingsSheet,
  QueueTvSheet,
  QueuesDirectory,
} from './OperatorQueuesView';
import { QalartBrandLogo, QIcon, type QalartIconName } from './QalartArt';
import {
  CreateSubQueueSheet,
  SubQueueOptionsSheet,
  SubQueueQrSheet,
  SubQueueRenameSheet,
  SubQueueSettingsSheet,
} from './SubQueueSheets';

interface AppShellProps {
  role: 'operator' | 'guest';
  locale: LocaleCode;
  themeMode: ThemeMode;
  notificationsEnabled: boolean;
  store: Store | null;
  storeStatus: 'idle' | 'syncing' | 'synced' | 'offline';
  queueRepository: QueueRepository;
  onChangeLocale: (locale: LocaleCode) => void;
  onChangeTheme: (mode: ThemeMode) => void;
  onToggleNotifications: (enabled: boolean) => void;
  onUpdateStore: (patch: StoreUpdateInput) => Promise<void>;
  onSwitchRole: (role: 'operator' | 'guest' | 'signed_out') => void;
  onReplayOnboarding: () => void;
}

type ActiveTab = 'home' | 'catalog' | 'tickets' | 'hub';
type ActiveSheet = 'search' | 'bell' | 'settings' | 'store' | 'create_queue' | null;
type QueueSheetState =
  | { kind: 'options'; queue: MainQueue }
  | { kind: 'qr'; queue: MainQueue; rotatedNotice: boolean }
  | { kind: 'tv'; queue: MainQueue }
  | { kind: 'settings'; queue: MainQueue }
  | { kind: 'confirm_close'; queue: MainQueue }
  | { kind: 'confirm_ban'; queue: MainQueue; ticket: Ticket }
  | null;

type SubQueueSheetState =
  | { kind: 'create'; queueId: string }
  | { kind: 'options'; queueId: string; subQueue: SubQueue }
  | { kind: 'qr'; subQueue: SubQueue }
  | { kind: 'rename'; queueId: string; subQueue: SubQueue }
  | { kind: 'settings'; queueId: string; subQueue: SubQueue }
  | null;

type UndoToastState = {
  message: string;
  queueId: string;
  subQueueId: string;
  undoToken: string;
} | null;

export function AppShell({
  role,
  locale,
  themeMode,
  notificationsEnabled,
  store,
  storeStatus,
  queueRepository,
  onChangeLocale,
  onChangeTheme,
  onToggleNotifications,
  onUpdateStore,
  onSwitchRole,
  onReplayOnboarding,
}: AppShellProps) {
  const [tab, setTab] = useState<ActiveTab>('home');
  const [arcOpen, setArcOpen] = useState(false);
  const [sheet, setSheet] = useState<ActiveSheet>(null);
  const [queueSheet, setQueueSheet] = useState<QueueSheetState>(null);
  const [subQueueSheet, setSubQueueSheet] = useState<SubQueueSheetState>(null);
  const [undoToast, setUndoToast] = useState<UndoToastState>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [draftName, setDraftName] = useState(store?.displayName ?? 'My Qalart Store');
  const [guestJoinSeq, setGuestJoinSeq] = useState(0);
  const [guestPassSeq, setGuestPassSeq] = useState(0);

  // Operator queue state (strictly event-driven, zero polling timers)
  const [queues, setQueues] = useState<MainQueue[]>([]);
  const [activeQueueId, setActiveQueueId] = useState<string | null>(null);
  const [queueState, setQueueState] = useState<QueueStateResponse | null>(null);
  const [queueBusy, setQueueBusy] = useState(false);
  const [queueError, setQueueError] = useState<string | null>(null);
  const sseRef = useRef<SseClientHandle | null>(null);
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelScheduledRefresh = useCallback(() => {
    if (refreshTimerRef.current !== null) {
      clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = null;
    }
  }, []);

  const isRtl = getLocaleDirection(locale) === 'rtl';

  const activeQueue =
    queues.find((q) => q.id === activeQueueId) ??
    (queueState?.queue && queueState.queue.status !== 'closed' ? queueState.queue : null) ??
    queues[0] ??
    null;

  const silentRefreshQueueState = useCallback(
    async (queueId: string) => {
      try {
        const nextState = await queueRepository.getQueueState(queueId);
        sseRef.current?.updateLastSeenVersion(nextState.queue.version);
        setQueueState(nextState);
        setQueues((prev) =>
          prev.map((q) => (q.id === nextState.queue.id ? nextState.queue : q)),
        );
      } catch {
        // Keep current rendered state; SSE reconnect will self-heal.
      }
    },
    [queueRepository],
  );

  const scheduleSilentRefresh = useCallback(
    (queueId: string) => {
      cancelScheduledRefresh();
      refreshTimerRef.current = setTimeout(() => {
        refreshTimerRef.current = null;
        void silentRefreshQueueState(queueId);
      }, 300);
    },
    [cancelScheduledRefresh, silentRefreshQueueState],
  );

  const refreshQueueState = useCallback(
    async (queueId: string) => {
      setQueueBusy(true);
      setQueueError(null);
      try {
        const nextState = await queueRepository.getQueueState(queueId);
        sseRef.current?.updateLastSeenVersion(nextState.queue.version);
        setQueueState(nextState);
        setQueues((prev) =>
          prev.map((q) => (q.id === nextState.queue.id ? nextState.queue : q)),
        );
      } catch {
        setQueueError(t(locale, 'queue.errorGeneric'));
      } finally {
        setQueueBusy(false);
      }
    },
    [locale, queueRepository],
  );

  const loadOperatorQueues = useCallback(async () => {
    try {
      const list = await queueRepository.listQueues();
      setQueues(list);
      const targetId =
        activeQueueId && list.some((q) => q.id === activeQueueId)
          ? activeQueueId
          : list[0]?.id ?? null;
      setActiveQueueId(targetId);
      if (targetId) {
        const st = await queueRepository.getQueueState(targetId);
        sseRef.current?.updateLastSeenVersion(st.queue.version);
        setQueueState(st);
      } else {
        setQueueState(null);
      }
    } catch {
      // Keep UI usable offline/when unconfigured.
    }
  }, [activeQueueId, queueRepository]);

  useEffect(() => {
    if (role !== 'operator') return;
    void loadOperatorQueues();
    // Load once when entering Operator role (no polling).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  // Self-healing Operator SSE stream (zero /api polling).
  const activeQueueStreamId =
    role === 'operator' && activeQueue && activeQueue.status !== 'closed'
      ? activeQueue.id
      : null;

  useEffect(() => {
    const baseUrl = getApiBaseUrl();
    const mintStreamToken = queueRepository.mintStreamToken?.bind(queueRepository);
    if (!activeQueueStreamId || !baseUrl || !mintStreamToken) {
      return;
    }

    const handle = createSseClient({
      url: `${baseUrl}/v2/stream/queues/${encodeURIComponent(activeQueueStreamId)}`,
      initialVersion: queueState?.queue.id === activeQueueStreamId ? queueState.queue.version : null,
      skipInitialSync: true,
      getToken: async () => {
        const res = await mintStreamToken(activeQueueStreamId);
        return res.streamToken;
      },
      onEvent: () => {
        scheduleSilentRefresh(activeQueueStreamId);
      },
      onSyncRequired: () => {
        cancelScheduledRefresh();
        void silentRefreshQueueState(activeQueueStreamId);
      },
    });
    sseRef.current = handle;

    return () => {
      cancelScheduledRefresh();
      handle.close();
      if (sseRef.current === handle) {
        sseRef.current = null;
      }
    };
    // Reconnect strictly when the active queue ID changes (never on every version bump).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeQueueStreamId, cancelScheduledRefresh, queueRepository, scheduleSilentRefresh, silentRefreshQueueState]);

  const handleCreateQueue = async (input: { name: string; capacity: number | null }) => {
    setQueueBusy(true);
    setQueueError(null);
    try {
      const created = await queueRepository.createQueue(input);
      setQueues((prev) => [created, ...prev]);
      setActiveQueueId(created.id);
      setQueueState({
        queue: created,
        tickets: [],
        waitingCount: 0,
        servingCount: 0,
      });
      setSheet(null);
      setTab('home');
    } catch {
      setQueueError(t(locale, 'queue.errorGeneric'));
    } finally {
      setQueueBusy(false);
    }
  };

  const applyQueueUpdate = (updated: MainQueue) => {
    if (updated.status === 'closed') {
      const next = queues.filter((q) => q.id !== updated.id);
      setQueues(next);
      if (activeQueueId === updated.id) {
        const fallback = next[0]?.id ?? null;
        setActiveQueueId(fallback);
        if (fallback) {
          void refreshQueueState(fallback);
        } else {
          setQueueState(null);
        }
      }
      return;
    }
    setQueues((prev) => prev.map((q) => (q.id === updated.id ? updated : q)));
    setQueueState((prev) =>
      prev && prev.queue.id === updated.id ? { ...prev, queue: updated } : prev,
    );
  };

  const handleTogglePause = async (target: MainQueue) => {
    setQueueBusy(true);
    setQueueError(null);
    try {
      const updated = await queueRepository.updateQueue(target.id, {
        status: target.status === 'paused' ? 'open' : 'paused',
      });
      applyQueueUpdate(updated);
      setQueueSheet(null);
    } catch {
      setQueueError(t(locale, 'queue.errorGeneric'));
    } finally {
      setQueueBusy(false);
    }
  };

  const handleSaveQueueSettings = async (
    target: MainQueue,
    patch: { name: string; capacity: number | null },
  ) => {
    setQueueBusy(true);
    setQueueError(null);
    try {
      const updated = await queueRepository.updateQueue(target.id, patch);
      applyQueueUpdate(updated);
      setQueueSheet(null);
    } catch {
      setQueueError(t(locale, 'queue.errorGeneric'));
    } finally {
      setQueueBusy(false);
    }
  };

  const handleRotateInvite = async (target: MainQueue) => {
    setQueueBusy(true);
    setQueueError(null);
    try {
      const updated = await queueRepository.rotateInviteToken(target.id);
      applyQueueUpdate(updated);
      setQueueSheet({ kind: 'qr', queue: updated, rotatedNotice: true });
    } catch {
      setQueueError(t(locale, 'queue.errorGeneric'));
    } finally {
      setQueueBusy(false);
    }
  };

  const handleConfirmCloseQueue = async (target: MainQueue) => {
    setQueueBusy(true);
    setQueueError(null);
    try {
      const updated = await queueRepository.updateQueue(target.id, { status: 'closed' });
      applyQueueUpdate(updated);
      setQueueSheet(null);
    } catch {
      setQueueError(t(locale, 'queue.errorGeneric'));
    } finally {
      setQueueBusy(false);
    }
  };

  const handleCreateSubQueue = async (queueId: string, input: CreateSubQueueInput) => {
    setQueueBusy(true);
    setQueueError(null);
    try {
      await queueRepository.createSubQueue(queueId, input);
      setSubQueueSheet(null);
      await refreshQueueState(queueId);
    } catch {
      setQueueError(t(locale, 'queue.errorGeneric'));
    } finally {
      setQueueBusy(false);
    }
  };

  const handleUpdateSubQueue = async (
    queueId: string,
    subQueueId: string,
    patch: UpdateSubQueueInput,
  ) => {
    setQueueBusy(true);
    setQueueError(null);
    try {
      await queueRepository.updateSubQueue(queueId, subQueueId, patch);
      setSubQueueSheet(null);
      await refreshQueueState(queueId);
    } catch {
      setQueueError(t(locale, 'queue.errorGeneric'));
    } finally {
      setQueueBusy(false);
    }
  };

  useEffect(() => {
    if (!undoToast) return;
    const timer = setTimeout(() => {
      setUndoToast(null);
    }, 6000);
    return () => clearTimeout(timer);
  }, [undoToast]);

  const handleDeleteSubQueue = async (queueId: string, subQueue: SubQueue) => {
    setQueueBusy(true);
    setQueueError(null);
    try {
      const deleted = await queueRepository.deleteSubQueue(queueId, subQueue.id);
      setSubQueueSheet(null);
      setUndoToast({
        message: `${t(locale, 'subq.deletedToast')}: ${subQueue.name}`,
        queueId,
        subQueueId: subQueue.id,
        undoToken: deleted.undoToken,
      });
      await refreshQueueState(queueId);
    } catch {
      setQueueError(t(locale, 'queue.errorGeneric'));
    } finally {
      setQueueBusy(false);
    }
  };

  const handleUndoDeleteSubQueue = async () => {
    if (!undoToast) return;
    const { queueId, subQueueId, undoToken } = undoToast;
    setQueueBusy(true);
    setQueueError(null);
    try {
      await queueRepository.restoreSubQueue(queueId, subQueueId, undoToken);
      setUndoToast(null);
      await refreshQueueState(queueId);
    } catch {
      setQueueError(t(locale, 'queue.errorGeneric'));
    } finally {
      setQueueBusy(false);
    }
  };

  const runTicketMutation = async (
    fn: () => Promise<{ ticket: Ticket; queue: MainQueue }>,
    after?: () => void,
  ) => {
    setQueueBusy(true);
    setQueueError(null);
    try {
      const res = await fn();
      applyQueueUpdate(res.queue);
      await refreshQueueState(res.queue.id);
      after?.();
    } catch {
      setQueueError(t(locale, 'queue.errorGeneric'));
    } finally {
      setQueueBusy(false);
    }
  };

  const arcRadius = 96;
  const arcItems: ReadonlyArray<{
    id: string;
    label: string;
    deg: number;
    icon: QalartIconName;
  }> = [
    { id: 'queue', label: t(locale, 'arc.newQueue'), deg: -64, icon: 'store' },
    { id: 'subq', label: t(locale, 'arc.newSubQueue'), deg: -22, icon: 'users' },
    { id: 'burden', label: t(locale, 'arc.recordBurden'), deg: 22, icon: 'receipt' },
    { id: 'join', label: t(locale, 'arc.joinTicket'), deg: 64, icon: 'qr' },
  ];

  const openStoreEditor = () => {
    setDraftName(store?.displayName ?? 'My Qalart Store');
    setSheet('store');
  };

  const activeQueueWaitingCount =
    queueState?.waitingCount ?? activeQueue?.waitingCount ?? 0;

  return (
    <div className="q-app-shell has-nav">
      {/* Top Bar: Operator strictly has ONLY Search and Bell icons (no QR button!) */}
      <header className="top-bar">
        <span className="brand-mark" aria-hidden="true">
          <QalartBrandLogo size={34} />
        </span>

        <div className="q-store">
          <div className="q-store-title">
            <strong>
              {role === 'operator' && store?.displayName
                ? store.displayName
                : t(locale, 'app.name')}
            </strong>
          </div>
          <span className="q-store-sub num">
            <i className={activeQueue?.status === 'paused' ? 'off' : ''} />
            {role === 'operator'
              ? activeQueue
                ? `${activeQueue.status === 'paused' ? t(locale, 'queue.statusPaused') : t(locale, 'queue.statusOpen')} · ${activeQueue.code}`
                : t(locale, 'operator.badge')
              : t(locale, 'guest.badge')}
          </span>
        </div>

        <button
          type="button"
          className="icon-btn aui-ripple"
          aria-label={t(locale, 'common.search')}
          onClick={() => setSheet('search')}
        >
          <QIcon name="search" size={19} />
        </button>
        <button
          type="button"
          className="icon-btn aui-ripple"
          aria-label={t(locale, 'common.notifications')}
          onClick={() => setSheet('bell')}
        >
          <QIcon name="bell" size={19} />
        </button>
      </header>

      <main className="q-scroll">
        {role === 'operator' ? (
          tab === 'tickets' ? (
            <QueuesDirectory
              locale={locale}
              queues={queues}
              activeQueueId={activeQueue?.id ?? null}
              onSelectQueue={(q) => {
                setActiveQueueId(q.id);
                setTab('home');
                void refreshQueueState(q.id);
              }}
              onOpenOptions={(q) => setQueueSheet({ kind: 'options', queue: q })}
              onOpenQr={(q) =>
                setQueueSheet({ kind: 'qr', queue: q, rotatedNotice: false })
              }
              onOpenCreate={() => setSheet('create_queue')}
              onBack={() => setTab('home')}
            />
          ) : (
            <div className="screen">
              {storeStatus !== 'idle' && (
                <div
                  className={`q-sync-pill ${
                    storeStatus === 'synced'
                      ? 'ok'
                      : storeStatus === 'offline'
                        ? 'warn'
                        : ''
                  }`}
                >
                  {storeStatus === 'syncing'
                    ? t(locale, 'operator.storeSyncing')
                    : storeStatus === 'offline'
                      ? t(locale, 'operator.storeOffline')
                      : t(locale, 'operator.storeSynced')}
                </div>
              )}

              <div className="q-split-pane">
                <div>
                  <ActiveQueueLivePanel
                    locale={locale}
                    queues={queues}
                    activeQueue={activeQueue}
                    queueState={queueState}
                    specialty={store?.specialty ?? 'cafe'}
                    busy={queueBusy}
                    errorMessage={queueError}
                    onSelectQueue={(q) => {
                      setActiveQueueId(q.id);
                      void refreshQueueState(q.id);
                    }}
                    onOpenQueueMenu={(q) => setQueueSheet({ kind: 'options', queue: q })}
                    onOpenCreate={() => setSheet('create_queue')}
                    onRefresh={() => {
                      if (activeQueue) void refreshQueueState(activeQueue.id);
                      else void loadOperatorQueues();
                    }}
                    onCallTicket={(tk) => {
                      if (!activeQueue) return;
                      void runTicketMutation(() =>
                        queueRepository.callTicket(activeQueue.id, tk.id),
                      );
                    }}
                    onCompleteTicket={(tk) => {
                      if (!activeQueue) return;
                      void runTicketMutation(() =>
                        queueRepository.completeTicket(activeQueue.id, tk.id),
                      );
                    }}
                    onMoveBackTicket={(tk) => {
                      if (!activeQueue) return;
                      void runTicketMutation(() =>
                        queueRepository.moveTicketToBack(activeQueue.id, tk.id),
                      );
                    }}
                    onRequestBanTicket={(tk) => {
                      if (!activeQueue) return;
                      setQueueSheet({ kind: 'confirm_ban', queue: activeQueue, ticket: tk });
                    }}
                    onAddSubQueue={() => {
                      if (!activeQueue) return;
                      setSubQueueSheet({ kind: 'create', queueId: activeQueue.id });
                    }}
                    onOpenSubQueueOptions={(sq) => {
                      if (!activeQueue) return;
                      setSubQueueSheet({ kind: 'options', queueId: activeQueue.id, subQueue: sq });
                    }}
                    onOpenSubQueueQr={(sq) => setSubQueueSheet({ kind: 'qr', subQueue: sq })}
                  />
                </div>

                {/* Day Summary & Quick Store Actions */}
                <div>
                  <div className="section-head">
                    <h2 className="section-title">{t(locale, 'settings.storeProfile')}</h2>
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => onSwitchRole('guest')}
                    >
                      {t(locale, 'operator.quickGuest')}
                    </button>
                  </div>
                  <div className="card-group">
                    <button type="button" className="set-row" onClick={openStoreEditor}>
                      <span className="row-sq bg-butter">
                        <QIcon name="store" size={18} />
                      </span>
                      <span className="row-txt">
                        <span className="row-title">{t(locale, 'operator.storeNameLabel')}</span>
                        <span className="row-sub">
                          {store?.displayName ?? t(locale, 'app.name')}
                        </span>
                      </span>
                      <span className="chev">
                        <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
                      </span>
                    </button>
                    <button
                      type="button"
                      className="set-row"
                      onClick={() => setTab('tickets')}
                    >
                      <span className="row-sq bg-mint">
                        <QIcon name="users" size={18} />
                      </span>
                      <span className="row-txt">
                        <span className="row-title">{t(locale, 'nav.queues')}</span>
                        <span className="row-sub num">{queues.length}</span>
                      </span>
                      <span className="chev">
                        <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
                      </span>
                    </button>
                    <button
                      type="button"
                      className="set-row"
                      onClick={() => setSheet('settings')}
                    >
                      <span className="row-sq bg-lav">
                        <QIcon name="settings" size={18} />
                      </span>
                      <span className="row-txt">
                        <span className="row-title">{t(locale, 'common.settings')}</span>
                        <span className="row-sub">
                          {LOCALE_META[locale].nativeName} · {themeMode}
                        </span>
                      </span>
                      <span className="chev">
                        <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )
        ) : (
          <GuestQueueView
            locale={locale}
            notificationsEnabled={notificationsEnabled}
            queueRepository={queueRepository}
            onToggleNotifications={onToggleNotifications}
            openJoinRequestSeq={guestJoinSeq}
            openPassRequestSeq={guestPassSeq}
          />
        )}
      </main>

      {/* Curved Radial + Arc Menu (1:1 arc-fab) */}
      {arcOpen && (
        <>
          <div className="arc-scrim open" onClick={() => setArcOpen(false)} />
          <div
            className="arc-menu open"
            role="menu"
            aria-label={t(locale, 'nav.quickActions')}
          >
            {arcItems.map((item) => {
              const deg = isRtl ? -item.deg : item.deg;
              const rad = (deg * Math.PI) / 180;
              const ax = Math.round(Math.sin(rad) * arcRadius);
              const ay = Math.round(-Math.cos(rad) * arcRadius) - 10;
              const style = {
                '--ax': `${ax}px`,
                '--ay': `${ay}px`,
              } as CSSProperties;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  className="arc-item"
                  style={style}
                  onClick={() => {
                    setArcOpen(false);
                    if (item.id === 'queue') {
                      if (role === 'operator') setSheet('create_queue');
                      else setGuestJoinSeq((n) => n + 1);
                    } else if (item.id === 'subq') {
                      if (role === 'operator' && activeQueue) {
                        setSubQueueSheet({ kind: 'create', queueId: activeQueue.id });
                      } else if (role === 'operator') {
                        setSheet('create_queue');
                      } else {
                        setGuestJoinSeq((n) => n + 1);
                      }
                    } else if (item.id === 'join') {
                      if (role === 'guest') setGuestJoinSeq((n) => n + 1);
                      else onSwitchRole('guest');
                    } else {
                      setSheet('settings');
                    }
                  }}
                >
                  <span className="arc-bubble">
                    <QIcon name={item.icon} size={20} />
                  </span>
                  <span className="arc-lbl">{item.label}</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Floating Bottom Navigation with Raised Center + FAB (1:1 renderBottomNav) */}
      <nav className="bottom-nav" aria-label="Primary navigation">
        <button
          type="button"
          className={`bn-item${tab === 'home' ? ' on' : ''}`}
          onClick={() => setTab('home')}
        >
          <QIcon name="home" size={22} />
          <span>{t(locale, 'nav.home')}</span>
        </button>

        {role === 'operator' ? (
          <button
            type="button"
            className={`bn-item${tab === 'catalog' ? ' on' : ''}`}
            onClick={() => setTab('catalog')}
          >
            <QIcon name="store" size={22} />
            <span>{t(locale, 'nav.catalog')}</span>
          </button>
        ) : (
          <button
            type="button"
            className={`bn-item${tab === 'tickets' ? ' on' : ''}`}
            onClick={() => {
              setTab('tickets');
              setGuestPassSeq((n) => n + 1);
            }}
          >
            <QIcon name="ticket" size={22} />
            <span>{t(locale, 'nav.tickets')}</span>
          </button>
        )}

        <div className="bn-center">
          <div className="fab-wrap">
            <button
              type="button"
              className={`bn-fab aui-ripple${arcOpen ? ' arc-open' : ''}`}
              aria-label={t(locale, 'nav.quickActions')}
              aria-expanded={arcOpen}
              onClick={() => setArcOpen((prev) => !prev)}
            >
              <QIcon name="plus" size={24} />
            </button>
          </div>
        </div>

        {role === 'operator' ? (
          <button
            type="button"
            className={`bn-item${tab === 'tickets' ? ' on' : ''}`}
            onClick={() => setTab('tickets')}
          >
            <QIcon name="users" size={22} />
            <span>{t(locale, 'nav.queues')}</span>
          </button>
        ) : (
          <button
            type="button"
            className="bn-item"
            onClick={() => setGuestJoinSeq((n) => n + 1)}
          >
            <QIcon name="qr" size={22} />
            <span>{t(locale, 'nav.join')}</span>
          </button>
        )}

        <button
          type="button"
          className={`bn-item${tab === 'hub' ? ' on' : ''}`}
          onClick={() => {
            setTab('hub');
            setSheet('settings');
          }}
        >
          <QIcon name="user" size={22} />
          <span>{t(locale, 'nav.hub')}</span>
        </button>
      </nav>

      {/* Operator Queue Sheets */}
      {sheet === 'create_queue' && (
        <CreateQueueSheet
          locale={locale}
          busy={queueBusy}
          onClose={() => setSheet(null)}
          onCreate={handleCreateQueue}
        />
      )}

      {queueSheet?.kind === 'options' && (
        <QueueOptionsSheet
          locale={locale}
          queue={queueSheet.queue}
          showAllQueuesAction={tab !== 'tickets'}
          onClose={() => setQueueSheet(null)}
          onQr={() =>
            setQueueSheet({ kind: 'qr', queue: queueSheet.queue, rotatedNotice: false })
          }
          onTv={() => setQueueSheet({ kind: 'tv', queue: queueSheet.queue })}
          onTogglePause={() => void handleTogglePause(queueSheet.queue)}
          onSettings={() => setQueueSheet({ kind: 'settings', queue: queueSheet.queue })}
          onAllQueues={() => {
            setQueueSheet(null);
            setTab('tickets');
          }}
          onCloseQueue={() =>
            setQueueSheet({ kind: 'confirm_close', queue: queueSheet.queue })
          }
        />
      )}

      {queueSheet?.kind === 'qr' && (
        <QueueQrSheet
          locale={locale}
          queue={queueSheet.queue}
          busy={queueBusy}
          rotatedNotice={queueSheet.rotatedNotice}
          onClose={() => setQueueSheet(null)}
          onRotateInvite={() => void handleRotateInvite(queueSheet.queue)}
        />
      )}

      {queueSheet?.kind === 'tv' && (
        <QueueTvSheet
          locale={locale}
          queue={queueSheet.queue}
          waitingCount={
            queueSheet.queue.id === activeQueue?.id
              ? activeQueueWaitingCount
              : (queueSheet.queue.waitingCount ?? 0)
          }
          onClose={() => setQueueSheet(null)}
        />
      )}

      {queueSheet?.kind === 'settings' && (
        <QueueSettingsSheet
          locale={locale}
          queue={queueSheet.queue}
          busy={queueBusy}
          onClose={() => setQueueSheet(null)}
          onSave={(patch) => handleSaveQueueSettings(queueSheet.queue, patch)}
          onRotateInvite={() => void handleRotateInvite(queueSheet.queue)}
        />
      )}

      {queueSheet?.kind === 'confirm_close' && (
        <ConfirmActionSheet
          locale={locale}
          title={t(locale, 'queue.closeConfirmTitle')}
          body={t(locale, 'queue.closeConfirmBody')}
          confirmLabel={t(locale, 'queue.closeQueue')}
          busy={queueBusy}
          onClose={() => setQueueSheet(null)}
          onConfirm={() => void handleConfirmCloseQueue(queueSheet.queue)}
        />
      )}

      {queueSheet?.kind === 'confirm_ban' && (
        <ConfirmActionSheet
          locale={locale}
          title={t(locale, 'queue.banConfirmTitle')}
          body={t(locale, 'queue.banConfirmBody')}
          confirmLabel={t(locale, 'queue.banBtn')}
          busy={queueBusy}
          onClose={() => setQueueSheet(null)}
          onConfirm={() => {
            const { queue, ticket } = queueSheet;
            void runTicketMutation(
              () => queueRepository.banTicketDevice(queue.id, ticket.id),
              () => setQueueSheet(null),
            );
          }}
        />
      )}

      {/* Search Sheet */}
      {sheet === 'search' && (
        <div
          className="q-scrim open"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'common.search')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSheet(null);
          }}
        >
          <div className="q-sheet open">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <h2 className="sheet-title">{t(locale, 'common.search')}</h2>
              <button
                type="button"
                className="icon-btn flat"
                aria-label={t(locale, 'common.close')}
                onClick={() => setSheet(null)}
              >
                <QIcon name="close" size={18} />
              </button>
            </div>
            <div className="search-pill sheet-search" style={{ width: '100%' }}>
              <QIcon name="search" size={18} />
              <input
                type="search"
                placeholder={t(locale, 'operator.searchPlaceholder')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>
        </div>
      )}

      {/* Bell Notifications Sheet */}
      {sheet === 'bell' && (
        <div
          className="q-scrim open"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'common.notifications')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSheet(null);
          }}
        >
          <div className="q-sheet open">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <h2 className="sheet-title">{t(locale, 'common.notifications')}</h2>
              <button
                type="button"
                className="icon-btn flat"
                aria-label={t(locale, 'common.close')}
                onClick={() => setSheet(null)}
              >
                <QIcon name="close" size={18} />
              </button>
            </div>
            <p className="dlg-text" style={{ marginBottom: 14 }}>
              {t(locale, 'operator.bellEmpty')}
            </p>
            <div className="sw-row">
              <span className="row-sq bg-mint">
                <QIcon name="bell" size={18} />
              </span>
              <span className="sw-txt">
                <span className="row-title">{t(locale, 'settings.turnAlerts')}</span>
              </span>
              <label className="q-sw">
                <input
                  type="checkbox"
                  checked={notificationsEnabled}
                  aria-label={t(locale, 'settings.turnAlerts')}
                  onChange={(e) => onToggleNotifications(e.target.checked)}
                />
                <span />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* Settings / Hub Sheet (6 Locales + Arabic RTL, Theme, Role Switcher) */}
      {sheet === 'settings' && (
        <div
          className="q-scrim open"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'settings.title')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSheet(null);
          }}
        >
          <div className="q-sheet open">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <h2 className="sheet-title">{t(locale, 'settings.title')}</h2>
              <button
                type="button"
                className="icon-btn flat"
                aria-label={t(locale, 'common.close')}
                onClick={() => setSheet(null)}
              >
                <QIcon name="close" size={18} />
              </button>
            </div>

            <div className="field">
              <span className="label">{t(locale, 'settings.language')}</span>
              <div className="q-settings-chips">
                {SUPPORTED_LOCALES.map((code) => (
                  <button
                    key={code}
                    type="button"
                    className={`q-settings-chip${locale === code ? ' on' : ''}`}
                    onClick={() => onChangeLocale(code)}
                  >
                    {LOCALE_META[code].nativeName}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <span className="label">{t(locale, 'settings.appearance')}</span>
              <div className="q-settings-chips">
                {THEME_MODES.map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className={`q-settings-chip${themeMode === mode ? ' on' : ''}`}
                    onClick={() => onChangeTheme(mode)}
                  >
                    {mode === 'light'
                      ? t(locale, 'settings.themeLight')
                      : mode === 'dark'
                        ? t(locale, 'settings.themeDark')
                        : t(locale, 'settings.themeSystem')}
                  </button>
                ))}
              </div>
            </div>

            <div className="card-group" style={{ marginBottom: 12 }}>
              <div className="set-row">
                <span className="row-sq bg-mint">
                  <QIcon name="bell" size={18} />
                </span>
                <span className="row-txt">
                  <span className="row-title">{t(locale, 'settings.turnAlerts')}</span>
                </span>
                <label className="q-sw">
                  <input
                    type="checkbox"
                    checked={notificationsEnabled}
                    aria-label={t(locale, 'settings.turnAlerts')}
                    onChange={(e) => onToggleNotifications(e.target.checked)}
                  />
                  <span />
                </label>
              </div>
              {role === 'guest' && (
                <button
                  type="button"
                  className="set-row"
                  onClick={() => {
                    setSheet(null);
                    onSwitchRole('signed_out');
                  }}
                >
                  <span className="row-sq bg-butter">
                    <QIcon name="login" size={18} />
                  </span>
                  <span className="row-txt">
                    <span className="row-title">{t(locale, 'guest.signInOperator')}</span>
                  </span>
                </button>
              )}
              <button
                type="button"
                className="set-row"
                onClick={() => {
                  setSheet(null);
                  onReplayOnboarding();
                }}
              >
                <span className="row-sq bg-sky">
                  <QIcon name="refresh" size={18} />
                </span>
                <span className="row-txt">
                  <span className="row-title">{t(locale, 'settings.replayOnboarding')}</span>
                </span>
              </button>
            </div>

            {role === 'operator' && (
              <button
                type="button"
                className="btn danger sheet-full aui-ripple"
                onClick={() => {
                  setSheet(null);
                  onSwitchRole('signed_out');
                }}
              >
                {t(locale, 'auth.signOut')}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Store Profile Editor Sheet */}
      {sheet === 'store' && (
        <div
          className="q-scrim open"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'settings.storeProfile')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSheet(null);
          }}
        >
          <div className="q-sheet open">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <h2 className="sheet-title">{t(locale, 'settings.storeProfile')}</h2>
              <button
                type="button"
                className="icon-btn flat"
                aria-label={t(locale, 'common.close')}
                onClick={() => setSheet(null)}
              >
                <QIcon name="close" size={18} />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!draftName.trim()) return;
                await onUpdateStore({ displayName: draftName.trim() });
                setSheet(null);
              }}
            >
              <div className="field">
                <label className="label" htmlFor="storeNameInput">
                  {t(locale, 'operator.storeNameLabel')}
                </label>
                <input
                  id="storeNameInput"
                  className="input"
                  maxLength={80}
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                />
              </div>
              <div className="sw-row" style={{ marginBottom: 14 }}>
                <span className="row-sq bg-mint">
                  <QIcon name="users" size={18} />
                </span>
                <span className="sw-txt">
                  <span className="row-title">{t(locale, 'subq.pickerSettingTitle')}</span>
                  <span className="row-sub">{t(locale, 'subq.pickerSettingHint')}</span>
                </span>
                <label className="q-sw">
                  <input
                    type="checkbox"
                    aria-label={t(locale, 'subq.pickerSettingTitle')}
                    checked={Boolean(store?.subQueuePickerEnabled)}
                    onChange={(e) => {
                      void onUpdateStore({ subQueuePickerEnabled: e.target.checked });
                    }}
                  />
                  <span />
                </label>
              </div>
              <button
                type="submit"
                className="btn forest q-solid-forest sheet-full aui-ripple"
              >
                {t(locale, 'operator.saveStore')}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Sub-Queue Sheets */}
      {subQueueSheet?.kind === 'create' && (
        <CreateSubQueueSheet
          locale={locale}
          busy={queueBusy}
          onClose={() => setSubQueueSheet(null)}
          onCreate={(input) => handleCreateSubQueue(subQueueSheet.queueId, input)}
        />
      )}

      {subQueueSheet?.kind === 'options' && (
        <SubQueueOptionsSheet
          locale={locale}
          subQueue={subQueueSheet.subQueue}
          busy={queueBusy}
          onClose={() => setSubQueueSheet(null)}
          onQr={() => setSubQueueSheet({ kind: 'qr', subQueue: subQueueSheet.subQueue })}
          onRename={() =>
            setSubQueueSheet({
              kind: 'rename',
              queueId: subQueueSheet.queueId,
              subQueue: subQueueSheet.subQueue,
            })
          }
          onToggleOccupied={() =>
            void handleUpdateSubQueue(subQueueSheet.queueId, subQueueSheet.subQueue.id, {
              availability:
                subQueueSheet.subQueue.availability === 'occupied' ? 'open' : 'occupied',
            })
          }
          onSettings={() =>
            setSubQueueSheet({
              kind: 'settings',
              queueId: subQueueSheet.queueId,
              subQueue: subQueueSheet.subQueue,
            })
          }
          onDelete={() =>
            void handleDeleteSubQueue(subQueueSheet.queueId, subQueueSheet.subQueue)
          }
        />
      )}

      {subQueueSheet?.kind === 'qr' && (
        <SubQueueQrSheet
          locale={locale}
          subQueue={subQueueSheet.subQueue}
          onClose={() => setSubQueueSheet(null)}
        />
      )}

      {subQueueSheet?.kind === 'rename' && (
        <SubQueueRenameSheet
          locale={locale}
          subQueue={subQueueSheet.subQueue}
          busy={queueBusy}
          onClose={() => setSubQueueSheet(null)}
          onSave={(name) =>
            handleUpdateSubQueue(subQueueSheet.queueId, subQueueSheet.subQueue.id, { name })
          }
        />
      )}

      {subQueueSheet?.kind === 'settings' && (
        <SubQueueSettingsSheet
          locale={locale}
          subQueue={subQueueSheet.subQueue}
          busy={queueBusy}
          onClose={() => setSubQueueSheet(null)}
          onSave={(patch) =>
            handleUpdateSubQueue(subQueueSheet.queueId, subQueueSheet.subQueue.id, patch)
          }
        />
      )}

      {undoToast && (
        <div className="toast-host" role="status" aria-live="polite" data-testid="undo-toast">
          <div className="cozy-toast">
            <span className="toast-badge" aria-hidden="true">
              <QIcon name="trash" size={16} />
            </span>
            <span className="toast-txt">
              <span className="toast-title">{undoToast.message}</span>
            </span>
            <button
              type="button"
              className="toast-act aui-ripple"
              disabled={queueBusy}
              onClick={() => void handleUndoDeleteSubQueue()}
            >
              {t(locale, 'subq.undo')}
            </button>
            <button
              type="button"
              className="icon-btn flat"
              style={{ width: 28, height: 28, flex: '0 0 28px' }}
              aria-label={t(locale, 'common.close')}
              data-testid="undo-toast-dismiss"
              onClick={() => setUndoToast(null)}
            >
              <QIcon name="close" size={15} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
