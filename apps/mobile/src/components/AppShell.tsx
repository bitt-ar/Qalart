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
import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { GuestQueueView } from './GuestQueueView';
import {
  BellIcon,
  CatalogIcon,
  CloseIcon,
  HomeIcon,
  PlusIcon,
  QrIcon,
  ReceiptIcon,
  SearchIcon,
  SettingsIcon,
  StoreIcon,
  TicketIcon,
  UsersIcon,
} from './Icons';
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
import { QalartLogo } from './QalartLogo';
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

  // Operator queue state (strictly event-driven, zero polling timers)
  const [queues, setQueues] = useState<MainQueue[]>([]);
  const [activeQueueId, setActiveQueueId] = useState<string | null>(null);
  const [queueState, setQueueState] = useState<QueueStateResponse | null>(null);
  const [queueBusy, setQueueBusy] = useState(false);
  const [queueError, setQueueError] = useState<string | null>(null);

  const isRtl = getLocaleDirection(locale) === 'rtl';

  const activeQueue =
    queues.find((q) => q.id === activeQueueId) ??
    (queueState?.queue && queueState.queue.status !== 'closed' ? queueState.queue : null) ??
    queues[0] ??
    null;

  const refreshQueueState = useCallback(
    async (queueId: string) => {
      setQueueBusy(true);
      setQueueError(null);
      try {
        const nextState = await queueRepository.getQueueState(queueId);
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
    setQueueState((prev) => (prev && prev.queue.id === updated.id ? { ...prev, queue: updated } : prev));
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

  const handleDeleteSubQueue = async (queueId: string, subQueue: SubQueue) => {
    setQueueBusy(true);
    setQueueError(null);
    try {
      await queueRepository.deleteSubQueue(queueId, subQueue.id);
      setSubQueueSheet(null);
      setUndoToast({
        message: `${t(locale, 'subq.deletedToast')}: ${subQueue.name}`,
        queueId,
        subQueueId: subQueue.id,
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
    const { queueId, subQueueId } = undoToast;
    setQueueBusy(true);
    setQueueError(null);
    try {
      await queueRepository.restoreSubQueue(queueId, subQueueId);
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

  const arcRadius = 92;
  const arcItems = [
    { id: 'queue', label: t(locale, 'arc.newQueue'), deg: -62, icon: <StoreIcon size={18} /> },
    { id: 'subq', label: t(locale, 'arc.newSubQueue'), deg: -21, icon: <UsersIcon size={18} /> },
    { id: 'burden', label: t(locale, 'arc.recordBurden'), deg: 21, icon: <ReceiptIcon size={18} /> },
    { id: 'join', label: t(locale, 'arc.joinTicket'), deg: 62, icon: <QrIcon size={18} /> },
  ];

  const openStoreEditor = () => {
    setDraftName(store?.displayName ?? 'My Qalart Store');
    setSheet('store');
  };

  const activeQueueWaitingCount =
    queueState?.waitingCount ?? activeQueue?.waitingCount ?? 0;

  return (
    <div className="shell-wrap">
      {/* Top bar: Operator Home strictly has ONLY Search and Bell (no QR button). */}
      <header className="top-bar">
        <div className="brand-row">
          <QalartLogo size={34} />
          <span className="brand-title">
            {role === 'operator' && store?.displayName
              ? store.displayName
              : t(locale, 'app.name')}
          </span>
          <span className="role-chip">
            {t(locale, role === 'operator' ? 'operator.badge' : 'guest.badge')}
          </span>
        </div>

        <div className="top-actions">
          <button
            type="button"
            className="q-icon-btn"
            aria-label={t(locale, 'common.search')}
            onClick={() => setSheet('search')}
          >
            <SearchIcon size={18} />
          </button>
          <button
            type="button"
            className="q-icon-btn"
            aria-label={t(locale, 'common.notifications')}
            onClick={() => setSheet('bell')}
          >
            <BellIcon size={18} />
          </button>
        </div>
      </header>

      <main className="shell-main">
        {role === 'operator' ? (
          <div className="split-layout is-operator">
            <div className="split-pane-left">
              {storeStatus !== 'idle' && (
                <div
                  className={`sync-banner ${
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

              {tab === 'tickets' ? (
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
                  onOpenCreate={() => setSheet('create_queue')}
                />
              ) : (
                <>
                  <ActiveQueueLivePanel
                    locale={locale}
                    activeQueue={activeQueue}
                    queueState={queueState}
                    busy={queueBusy}
                    errorMessage={queueError}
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

                  <div className="tile-grid">
                    <button
                      type="button"
                      className="pastel-tile tile-butter"
                      onClick={() => setTab('catalog')}
                    >
                      <CatalogIcon size={20} />
                      <span>{t(locale, 'nav.catalog')}</span>
                    </button>
                    <button
                      type="button"
                      className="pastel-tile tile-peach"
                      onClick={() => setTab('tickets')}
                    >
                      <TicketIcon size={20} />
                      <span>{t(locale, 'nav.queues')}</span>
                    </button>
                    <button
                      type="button"
                      className="pastel-tile tile-sky"
                      onClick={openStoreEditor}
                    >
                      <StoreIcon size={20} />
                      <span>{t(locale, 'settings.storeProfile')}</span>
                    </button>
                    <button
                      type="button"
                      className="pastel-tile tile-lav"
                      onClick={() => setSheet('settings')}
                    >
                      <SettingsIcon size={20} />
                      <span>{t(locale, 'common.settings')}</span>
                    </button>
                  </div>

                  <div className="section-head">
                    <h2 className="section-title">{t(locale, 'operator.mainQueueTitle')}</h2>
                    <button
                      type="button"
                      className="q-btn q-btn-well q-btn-sm"
                      onClick={() => onSwitchRole('guest')}
                    >
                      {t(locale, 'operator.quickGuest')}
                    </button>
                  </div>
                </>
              )}
            </div>

            <aside className="split-pane-right q-card" aria-label={t(locale, 'settings.title')}>
              <div className="section-head">
                <h2 className="section-title">{t(locale, 'settings.storeProfile')}</h2>
              </div>
              <div className="q-card-group">
                <button type="button" className="q-list-row" onClick={openStoreEditor}>
                  <span>{t(locale, 'operator.storeNameLabel')}</span>
                  <strong>{store?.displayName ?? t(locale, 'app.name')}</strong>
                </button>
                <button type="button" className="q-list-row" onClick={() => setSheet('settings')}>
                  <span>{t(locale, 'settings.language')}</span>
                  <strong>{LOCALE_META[locale].nativeName}</strong>
                </button>
                <button type="button" className="q-list-row" onClick={() => setSheet('settings')}>
                  <span>{t(locale, 'settings.appearance')}</span>
                  <strong>{themeMode}</strong>
                </button>
              </div>
            </aside>
          </div>
        ) : (
          <GuestQueueView
            locale={locale}
            notificationsEnabled={notificationsEnabled}
            queueRepository={queueRepository}
            onSwitchToOperator={() => onSwitchRole('signed_out')}
            onOpenSettings={() => setSheet('settings')}
          />
        )}
      </main>

      {/* Curved radial arc menu triggered by center + FAB */}
      {arcOpen && (
        <>
          <div className="arc-scrim" onClick={() => setArcOpen(false)} />
          <div className="arc-menu" role="menu" aria-label={t(locale, 'nav.quickActions')}>
            {arcItems.map((item) => {
              const deg = isRtl ? -item.deg : item.deg;
              const rad = (deg * Math.PI) / 180;
              const ax = Math.round(Math.sin(rad) * arcRadius);
              const ay = Math.round(-Math.cos(rad) * arcRadius) - 8;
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
                      else setSheet('search');
                    } else if (item.id === 'subq') {
                      if (role === 'operator' && activeQueue) {
                        setSubQueueSheet({ kind: 'create', queueId: activeQueue.id });
                      } else if (role === 'operator') {
                        setSheet('create_queue');
                      } else {
                        setSheet('search');
                      }
                    } else if (item.id === 'join') {
                      onSwitchRole('guest');
                    } else {
                      setSheet('settings');
                    }
                  }}
                >
                  <span className="arc-bubble">{item.icon}</span>
                  <span className="arc-label">{item.label}</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Floating pill bottom dock (440px centered on tablet) */}
      <nav className="bottom-dock" aria-label="Primary navigation">
        <button
          type="button"
          className={`dock-item${tab === 'home' ? ' active' : ''}`}
          onClick={() => setTab('home')}
        >
          <HomeIcon size={20} />
          <span>{t(locale, 'nav.home')}</span>
        </button>

        <button
          type="button"
          className={`dock-item${tab === 'catalog' ? ' active' : ''}`}
          onClick={() => setTab('catalog')}
        >
          <CatalogIcon size={20} />
          <span>{t(locale, 'nav.catalog')}</span>
        </button>

        <div className="dock-fab-wrap">
          <button
            type="button"
            className={`dock-fab${arcOpen ? ' open' : ''}`}
            aria-label={t(locale, 'nav.quickActions')}
            aria-expanded={arcOpen}
            onClick={() => setArcOpen((prev) => !prev)}
          >
            <PlusIcon size={24} />
          </button>
        </div>

        <button
          type="button"
          className={`dock-item${tab === 'tickets' ? ' active' : ''}`}
          onClick={() => setTab('tickets')}
        >
          <TicketIcon size={20} />
          <span>{role === 'operator' ? t(locale, 'nav.queues') : t(locale, 'nav.tickets')}</span>
        </button>

        <button
          type="button"
          className={`dock-item${tab === 'hub' ? ' active' : ''}`}
          onClick={() => {
            setTab('hub');
            setSheet('settings');
          }}
        >
          <SettingsIcon size={20} />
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
          className="q-scrim"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'common.search')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSheet(null);
          }}
        >
          <div className="q-sheet">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <h2 className="sheet-title">{t(locale, 'common.search')}</h2>
              <button
                type="button"
                className="q-icon-btn"
                aria-label={t(locale, 'common.close')}
                onClick={() => setSheet(null)}
              >
                <CloseIcon size={18} />
              </button>
            </div>
            <input
              type="search"
              className="q-input"
              placeholder={t(locale, 'operator.searchPlaceholder')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>
      )}

      {/* Bell Notifications Sheet */}
      {sheet === 'bell' && (
        <div
          className="q-scrim"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'common.notifications')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSheet(null);
          }}
        >
          <div className="q-sheet">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <h2 className="sheet-title">{t(locale, 'common.notifications')}</h2>
              <button
                type="button"
                className="q-icon-btn"
                aria-label={t(locale, 'common.close')}
                onClick={() => setSheet(null)}
              >
                <CloseIcon size={18} />
              </button>
            </div>
            <p className="empty-body" style={{ maxWidth: 'none', marginBottom: 14 }}>
              {t(locale, 'operator.bellEmpty')}
            </p>
            <div className="onb-perm-pill" style={{ maxWidth: 'none', marginTop: 0 }}>
              <span className="onb-perm-title">{t(locale, 'settings.turnAlerts')}</span>
              <label className="q-switch">
                <input
                  type="checkbox"
                  checked={notificationsEnabled}
                  aria-label={t(locale, 'settings.turnAlerts')}
                  onChange={(e) => onToggleNotifications(e.target.checked)}
                />
                <span className="q-switch-track" />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* Settings / Locale / Theme Sheet */}
      {sheet === 'settings' && (
        <div
          className="q-scrim"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'settings.title')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSheet(null);
          }}
        >
          <div className="q-sheet">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <h2 className="sheet-title">{t(locale, 'settings.title')}</h2>
              <button
                type="button"
                className="q-icon-btn"
                aria-label={t(locale, 'common.close')}
                onClick={() => setSheet(null)}
              >
                <CloseIcon size={18} />
              </button>
            </div>

            <div className="q-field">
              <span className="q-label">{t(locale, 'settings.language')}</span>
              <div className="chip-grid">
                {SUPPORTED_LOCALES.map((code) => (
                  <button
                    key={code}
                    type="button"
                    className={`q-chip${locale === code ? ' active' : ''}`}
                    onClick={() => onChangeLocale(code)}
                  >
                    {LOCALE_META[code].nativeName}
                  </button>
                ))}
              </div>
            </div>

            <div className="q-field">
              <span className="q-label">{t(locale, 'settings.appearance')}</span>
              <div className="chip-grid">
                {THEME_MODES.map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className={`q-chip${themeMode === mode ? ' active' : ''}`}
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

            <div className="q-field">
              <button
                type="button"
                className="q-btn q-btn-well q-btn-block"
                onClick={() => {
                  setSheet(null);
                  onReplayOnboarding();
                }}
              >
                {t(locale, 'settings.replayOnboarding')}
              </button>
            </div>

            <button
              type="button"
              className="q-btn q-btn-danger-soft q-btn-block"
              onClick={() => {
                setSheet(null);
                onSwitchRole('signed_out');
              }}
            >
              {t(locale, 'auth.signOut')}
            </button>
          </div>
        </div>
      )}

      {/* Store Profile Editor Sheet */}
      {sheet === 'store' && (
        <div
          className="q-scrim"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'settings.storeProfile')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSheet(null);
          }}
        >
          <div className="q-sheet">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <h2 className="sheet-title">{t(locale, 'settings.storeProfile')}</h2>
              <button
                type="button"
                className="q-icon-btn"
                aria-label={t(locale, 'common.close')}
                onClick={() => setSheet(null)}
              >
                <CloseIcon size={18} />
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
              <div className="q-field">
                <label className="q-label" htmlFor="storeNameInput">
                  {t(locale, 'operator.storeNameLabel')}
                </label>
                <input
                  id="storeNameInput"
                  className="q-input"
                  maxLength={80}
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                />
              </div>
              <div className="q-switch-row">
                <div className="q-switch-copy">
                  <span className="q-switch-title">{t(locale, 'subq.pickerSettingTitle')}</span>
                  <span className="q-switch-hint">{t(locale, 'subq.pickerSettingHint')}</span>
                </div>
                <label className="q-switch">
                  <input
                    type="checkbox"
                    aria-label={t(locale, 'subq.pickerSettingTitle')}
                    checked={Boolean(store?.subQueuePickerEnabled)}
                    onChange={(e) => {
                      void onUpdateStore({ subQueuePickerEnabled: e.target.checked });
                    }}
                  />
                  <span className="q-switch-track" />
                </label>
              </div>
              <button type="submit" className="q-btn q-btn-forest q-btn-block">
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
        <div className="q-toast" role="status" aria-live="polite" data-testid="undo-toast">
          <span>{undoToast.message}</span>
          <button
            type="button"
            className="q-toast-action"
            disabled={queueBusy}
            onClick={() => void handleUndoDeleteSubQueue()}
          >
            {t(locale, 'subq.undo')}
          </button>
        </div>
      )}
    </div>
  );
}
