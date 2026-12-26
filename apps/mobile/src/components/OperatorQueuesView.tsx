'use client';

import {
  formatTicketCode,
  t,
  type LocaleCode,
  type MainQueue,
  type QueueStateResponse,
  type Ticket,
} from '@qalart/shared';
import { useEffect, useRef, useState } from 'react';
import {
  ArchiveIcon,
  BanIcon,
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  MegaphoneIcon,
  MoveBackIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  QrIcon,
  RefreshIcon,
  SettingsIcon,
  TvIcon,
} from './Icons';
import { SpecialtyArtwork, getSpecialtyMeta } from './SpecialtyArtwork';

export interface QueueCardItemProps {
  queue: MainQueue;
  isSelected: boolean;
  locale: LocaleCode;
  onSelect: (queue: MainQueue) => void;
  onOpenOptions: (queue: MainQueue) => void;
}

const LONG_PRESS_MS = 480;

/**
 * Directory card for a Main Queue.
 * Intentionally has NO 3-dots button: tap opens the queue, press-and-hold or right-click opens options.
 */
function QueueDirectoryCard({
  queue,
  isSelected,
  locale,
  onSelect,
  onOpenOptions,
}: QueueCardItemProps) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressedRef = useRef(false);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => () => clearTimer(), []);

  const handlePointerDown = () => {
    longPressedRef.current = false;
    clearTimer();
    timerRef.current = setTimeout(() => {
      longPressedRef.current = true;
      onOpenOptions(queue);
    }, LONG_PRESS_MS);
  };

  const handlePointerEnd = () => {
    clearTimer();
  };

  const handleClick = () => {
    if (longPressedRef.current) {
      longPressedRef.current = false;
      return;
    }
    onSelect(queue);
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    clearTimer();
    longPressedRef.current = false;
    onOpenOptions(queue);
  };

  const statusLabel =
    queue.status === 'open'
      ? t(locale, 'queue.statusOpen')
      : queue.status === 'paused'
        ? t(locale, 'queue.statusPaused')
        : t(locale, 'queue.statusClosed');

  return (
    <button
      type="button"
      className={`queue-dir-card${isSelected ? ' is-selected' : ''}`}
      data-testid={`queue-card-${queue.code}`}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onPointerLeave={handlePointerEnd}
      onClick={handleClick}
      onContextMenu={handleContextMenu}
    >
      <div style={{ minWidth: 0 }}>
        <div className="section-title" style={{ fontSize: 15.5 }}>
          {queue.name}
        </div>
        <div className="queue-dir-meta">
          <span className="queue-code-pill num">{queue.code}</span>
          <span className="num">
            {queue.waitingCount ?? 0} {t(locale, 'operator.waitingLabel')}
          </span>
          <span className="num">
            {queue.nowServingSeq > 0 ? formatTicketCode(queue.nowServingSeq) : '—'}
          </span>
        </div>
      </div>
      <span className={`status-pill ${queue.status}`}>{statusLabel}</span>
    </button>
  );
}

export interface QueuesDirectoryProps {
  locale: LocaleCode;
  queues: MainQueue[];
  activeQueueId: string | null;
  onSelectQueue: (queue: MainQueue) => void;
  onOpenOptions: (queue: MainQueue) => void;
  onOpenCreate: () => void;
}

export function QueuesDirectory({
  locale,
  queues,
  activeQueueId,
  onSelectQueue,
  onOpenOptions,
  onOpenCreate,
}: QueuesDirectoryProps) {
  return (
    <section aria-label={t(locale, 'queue.directoryTitle')}>
      <div className="section-head">
        <h2 className="section-title">{t(locale, 'queue.directoryTitle')}</h2>
        <button
          type="button"
          className="q-btn q-btn-forest q-btn-sm"
          onClick={onOpenCreate}
        >
          <PlusIcon size={16} />
          <span>{t(locale, 'queue.createBtn')}</span>
        </button>
      </div>

      {queues.length === 0 ? (
        <div className="q-card empty-state">
          <h3 className="empty-title">{t(locale, 'queue.noQueuesYet')}</h3>
          <p className="empty-body">{t(locale, 'queue.noQueuesBody')}</p>
          <button
            type="button"
            className="q-btn q-btn-forest q-btn-sm"
            style={{ marginTop: 6 }}
            onClick={onOpenCreate}
          >
            {t(locale, 'queue.createBtn')}
          </button>
        </div>
      ) : (
        <>
          <p className="queue-hint">{t(locale, 'queue.directoryHint')}</p>
          <div className="ticket-list">
            {queues.map((q) => (
              <QueueDirectoryCard
                key={q.id}
                queue={q}
                isSelected={q.id === activeQueueId}
                locale={locale}
                onSelect={onSelectQueue}
                onOpenOptions={onOpenOptions}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

export interface ActiveQueueLivePanelProps {
  locale: LocaleCode;
  specialty?: string | null;
  activeQueue: MainQueue | null;
  queueState: QueueStateResponse | null;
  busy: boolean;
  errorMessage: string | null;
  onOpenQueueMenu: (queue: MainQueue) => void;
  onOpenCreate: () => void;
  onRefresh: () => void;
  onCallTicket: (ticket: Ticket) => void;
  onCompleteTicket: (ticket: Ticket) => void;
  onMoveBackTicket: (ticket: Ticket) => void;
  onRequestBanTicket: (ticket: Ticket) => void;
}

export function ActiveQueueLivePanel({
  locale,
  specialty,
  activeQueue,
  queueState,
  busy,
  errorMessage,
  onOpenQueueMenu,
  onOpenCreate,
  onRefresh,
  onCallTicket,
  onCompleteTicket,
  onMoveBackTicket,
  onRequestBanTicket,
}: ActiveQueueLivePanelProps) {
  const specMeta = getSpecialtyMeta(specialty);

  if (!activeQueue) {
    return (
      <>
        <section
          className={`hero-card ${specMeta.toneClass}`}
          aria-label={t(locale, 'operator.mainQueueTitle')}
          data-specialty={specMeta.id}
          data-testid="operator-hero-card"
        >
          <div className="hero-lead">
            <span className="hero-art-badge">
              <SpecialtyArtwork specialty={specMeta.id} size={32} />
            </span>
            <div>
              <div className="hero-label">{t(locale, 'operator.servingLabel')}</div>
              <div className="hero-metric num">—</div>
            </div>
          </div>
          <div className="hero-waiting num">
            <span>0</span>
            <span>{t(locale, 'operator.waitingLabel')}</span>
          </div>
        </section>

        <div className="q-card empty-state" style={{ marginBottom: 16 }}>
          <h3 className="empty-title">{t(locale, 'operator.emptyQueueTitle')}</h3>
          <p className="empty-body">{t(locale, 'operator.emptyQueueBody')}</p>
          <button
            type="button"
            className="q-btn q-btn-forest q-btn-sm"
            style={{ marginTop: 8 }}
            onClick={onOpenCreate}
          >
            <PlusIcon size={16} />
            <span>{t(locale, 'queue.createBtn')}</span>
          </button>
        </div>
      </>
    );
  }

  const tickets = queueState?.tickets ?? [];
  const activeTickets = tickets.filter(
    (tk) => tk.status === 'waiting' || tk.status === 'called' || tk.status === 'en_route',
  );
  const waitingCount = queueState?.waitingCount ?? activeQueue.waitingCount ?? 0;
  const nowServingText =
    activeQueue.nowServingSeq > 0 ? formatTicketCode(activeQueue.nowServingSeq) : '—';
  const statusLabel =
    activeQueue.status === 'open'
      ? t(locale, 'queue.statusOpen')
      : activeQueue.status === 'paused'
        ? t(locale, 'queue.statusPaused')
        : t(locale, 'queue.statusClosed');

  return (
    <>
      <div className="queue-chip-row">
        <button
          type="button"
          className="active-queue-chip"
          aria-label={t(locale, 'queue.menuTitle')}
          data-testid="active-queue-chip"
          onClick={() => onOpenQueueMenu(activeQueue)}
        >
          <span className="queue-chip-name">{activeQueue.name}</span>
          <span className="queue-code-pill num">{activeQueue.code}</span>
          <span className={`status-pill ${activeQueue.status}`}>{statusLabel}</span>
          <ChevronDownIcon size={16} />
        </button>

        <button
          type="button"
          className="q-icon-btn"
          aria-label={t(locale, 'queue.refreshBtn')}
          disabled={busy}
          onClick={onRefresh}
        >
          <RefreshIcon size={17} />
        </button>
      </div>

      {errorMessage && (
        <div className="info-banner danger" role="alert">
          {errorMessage}
        </div>
      )}

      <section
        className={`hero-card ${specMeta.toneClass}`}
        aria-label={t(locale, 'operator.mainQueueTitle')}
        data-specialty={specMeta.id}
        data-testid="operator-hero-card"
      >
        <div className="hero-lead">
          <span className="hero-art-badge">
            <SpecialtyArtwork specialty={specMeta.id} size={32} />
          </span>
          <div>
            <div className="hero-label">{t(locale, 'operator.servingLabel')}</div>
            <div className="hero-metric num">{nowServingText}</div>
          </div>
        </div>
        <div className="hero-waiting num">
          <span>{waitingCount}</span>
          <span>{t(locale, 'operator.waitingLabel')}</span>
        </div>
      </section>

      <div className="section-head">
        <h2 className="section-title">{t(locale, 'queue.upNextTitle')}</h2>
        <span className="queue-code-pill num">
          v{activeQueue.version}
        </span>
      </div>

      {activeTickets.length === 0 ? (
        <div className="q-card empty-state" style={{ marginBottom: 16 }}>
          <h3 className="empty-title">{t(locale, 'queue.noTicketsTitle')}</h3>
          <p className="empty-body">{t(locale, 'queue.noTicketsBody')}</p>
        </div>
      ) : (
        <div className="ticket-list" data-testid="operator-ticket-list">
          {activeTickets.map((tk) => {
            const isCalled = tk.status === 'called' || tk.status === 'en_route';
            const statusText =
              tk.status === 'called'
                ? t(locale, 'guest.statusCalled')
                : tk.status === 'en_route'
                  ? t(locale, 'guest.statusEnRoute')
                  : t(locale, 'guest.statusWaiting');
            return (
              <article
                key={tk.id}
                className={`op-ticket-row${isCalled ? ' is-called' : ''}`}
                data-testid={`ticket-row-${tk.code}`}
                data-specialty={specMeta.id}
              >
                <div className="op-ticket-top">
                  <div className="op-ticket-id">
                    <span className={`op-ticket-spec ${specMeta.toneClass}`}>
                      <SpecialtyArtwork specialty={specMeta.id} size={20} />
                    </span>
                    <span className="op-ticket-num num">{tk.code}</span>
                    {tk.guestName && <span className="op-ticket-guest">{tk.guestName}</span>}
                  </div>
                  <span className={`status-pill ${tk.status}`}>{statusText}</span>
                </div>
                <div className="op-ticket-actions">
                  <button
                    type="button"
                    className="q-btn q-btn-forest q-btn-sm"
                    disabled={busy}
                    onClick={() => onCallTicket(tk)}
                  >
                    <MegaphoneIcon size={15} />
                    <span>{t(locale, 'queue.callBtn')}</span>
                  </button>
                  <button
                    type="button"
                    className="q-btn q-btn-surface q-btn-sm"
                    disabled={busy}
                    onClick={() => onCompleteTicket(tk)}
                  >
                    <CheckIcon size={15} />
                    <span>{t(locale, 'queue.completeBtn')}</span>
                  </button>
                  <button
                    type="button"
                    className="q-btn q-btn-well q-btn-sm"
                    disabled={busy}
                    onClick={() => onMoveBackTicket(tk)}
                  >
                    <MoveBackIcon size={15} />
                    <span>{t(locale, 'queue.moveBackBtn')}</span>
                  </button>
                  <button
                    type="button"
                    className="q-btn q-btn-danger-soft q-btn-sm"
                    disabled={busy}
                    onClick={() => onRequestBanTicket(tk)}
                  >
                    <BanIcon size={15} />
                    <span>{t(locale, 'queue.banBtn')}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Operator Queue Sheets
// ---------------------------------------------------------------------------

export function CreateQueueSheet({
  locale,
  busy,
  onClose,
  onCreate,
}: {
  locale: LocaleCode;
  busy: boolean;
  onClose: () => void;
  onCreate: (input: { name: string; capacity: number | null }) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [capText, setCapText] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const parsedCap = capText.trim() ? Number.parseInt(capText.trim(), 10) : null;
    const capacity = parsedCap && Number.isInteger(parsedCap) && parsedCap > 0 ? parsedCap : null;
    await onCreate({ name: trimmed, capacity });
  };

  return (
    <div
      className="q-scrim"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'queue.createTitle')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h2 className="sheet-title">{t(locale, 'queue.createTitle')}</h2>
          <button
            type="button"
            className="q-icon-btn"
            aria-label={t(locale, 'common.close')}
            onClick={onClose}
          >
            <CloseIcon size={18} />
          </button>
        </div>
        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="q-field">
            <label className="q-label" htmlFor="newQueueName">
              {t(locale, 'queue.nameLabel')}
            </label>
            <input
              id="newQueueName"
              className="q-input"
              maxLength={80}
              required
              placeholder={t(locale, 'queue.namePlaceholder')}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="q-field">
            <label className="q-label" htmlFor="newQueueCap">
              {t(locale, 'queue.capacityLabel')}
            </label>
            <input
              id="newQueueCap"
              type="number"
              min={1}
              max={100000}
              inputMode="numeric"
              className="q-input num"
              placeholder={t(locale, 'queue.capacityPlaceholder')}
              value={capText}
              onChange={(e) => setCapText(e.target.value)}
            />
          </div>
          <button type="submit" className="q-btn q-btn-forest q-btn-block" disabled={busy || !name.trim()}>
            {t(locale, 'queue.createBtn')}
          </button>
        </form>
      </div>
    </div>
  );
}

export function QueueOptionsSheet({
  locale,
  queue,
  showAllQueuesAction,
  onClose,
  onQr,
  onTv,
  onTogglePause,
  onSettings,
  onAllQueues,
  onCloseQueue,
}: {
  locale: LocaleCode;
  queue: MainQueue;
  showAllQueuesAction: boolean;
  onClose: () => void;
  onQr: () => void;
  onTv: () => void;
  onTogglePause: () => void;
  onSettings: () => void;
  onAllQueues: () => void;
  onCloseQueue: () => void;
}) {
  return (
    <div
      className="q-scrim"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'queue.menuTitle')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <div>
            <h2 className="sheet-title">{queue.name}</h2>
            <span className="queue-code-pill num">{queue.code}</span>
          </div>
          <button
            type="button"
            className="q-icon-btn"
            aria-label={t(locale, 'common.close')}
            onClick={onClose}
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <div className="q-card-group" style={{ boxShadow: 'none', background: 'var(--well)' }}>
          <button type="button" className="q-list-row" onClick={onQr}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
              <QrIcon size={18} />
              <strong>{t(locale, 'queue.qrCode')}</strong>
            </span>
          </button>
          <button type="button" className="q-list-row" onClick={onTv}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
              <TvIcon size={18} />
              <strong>{t(locale, 'queue.tvDisplay')}</strong>
            </span>
          </button>
          <button type="button" className="q-list-row" onClick={onTogglePause}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
              {queue.status === 'paused' ? <PlayIcon size={18} /> : <PauseIcon size={18} />}
              <strong>
                {queue.status === 'paused' ? t(locale, 'queue.resume') : t(locale, 'queue.pause')}
              </strong>
            </span>
          </button>
          <button type="button" className="q-list-row" onClick={onSettings}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
              <SettingsIcon size={18} />
              <strong>{t(locale, 'common.settings')}</strong>
            </span>
          </button>
          {showAllQueuesAction && (
            <button type="button" className="q-list-row" onClick={onAllQueues}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                <ArchiveIcon size={18} />
                <strong>{t(locale, 'queue.allQueues')}</strong>
              </span>
            </button>
          )}
          <button
            type="button"
            className="q-list-row"
            style={{ color: 'var(--danger)' }}
            onClick={onCloseQueue}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
              <CloseIcon size={18} />
              <strong>{t(locale, 'queue.closeQueue')}</strong>
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function QueueQrSheet({
  locale,
  queue,
  busy,
  rotatedNotice,
  onClose,
  onRotateInvite,
}: {
  locale: LocaleCode;
  queue: MainQueue;
  busy: boolean;
  rotatedNotice: boolean;
  onClose: () => void;
  onRotateInvite: () => void;
}) {
  return (
    <div
      className="q-scrim"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'queue.qrCode')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h2 className="sheet-title">{t(locale, 'queue.qrCode')}</h2>
          <button
            type="button"
            className="q-icon-btn"
            aria-label={t(locale, 'common.close')}
            onClick={onClose}
          >
            <CloseIcon size={18} />
          </button>
        </div>
        <div className="qr-preview-box">
          <QrIcon size={56} />
          <span className="tk-label">{t(locale, 'queue.joinCodeLabel')}</span>
          <div className="qr-big-code num">{queue.code}</div>
          <span className="tk-label" style={{ marginTop: 6 }}>
            {t(locale, 'queue.inviteTokenLabel')}
          </span>
          <code className="num" style={{ fontSize: 12, color: 'var(--muted)', wordBreak: 'break-all' }}>
            {queue.inviteToken}
          </code>
        </div>
        {rotatedNotice && (
          <div className="info-banner mint">{t(locale, 'queue.inviteRotated')}</div>
        )}
        <button
          type="button"
          className="q-btn q-btn-well q-btn-block"
          disabled={busy}
          onClick={onRotateInvite}
        >
          <RefreshIcon size={16} />
          <span>{t(locale, 'queue.rotateInvite')}</span>
        </button>
      </div>
    </div>
  );
}

export function QueueTvSheet({
  locale,
  queue,
  waitingCount,
  onClose,
}: {
  locale: LocaleCode;
  queue: MainQueue;
  waitingCount: number;
  onClose: () => void;
}) {
  return (
    <div
      className="q-scrim"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'queue.tvDisplay')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h2 className="sheet-title">{t(locale, 'queue.tvDisplay')}</h2>
          <button
            type="button"
            className="q-icon-btn"
            aria-label={t(locale, 'common.close')}
            onClick={onClose}
          >
            <CloseIcon size={18} />
          </button>
        </div>
        <div className="tv-board-preview">
          <div className="tv-board-label">{queue.name}</div>
          <div className="tv-board-num num">
            {queue.nowServingSeq > 0 ? formatTicketCode(queue.nowServingSeq) : '—'}
          </div>
          <div className="num" style={{ fontSize: 13, fontWeight: 700, color: '#CFEAD9' }}>
            {waitingCount} {t(locale, 'operator.waitingLabel')} · {queue.code}
          </div>
        </div>
        <p className="empty-body" style={{ maxWidth: 'none' }}>
          {t(locale, 'queue.tvPreviewHint')}
        </p>
      </div>
    </div>
  );
}

export function QueueSettingsSheet({
  locale,
  queue,
  busy,
  onClose,
  onSave,
  onRotateInvite,
}: {
  locale: LocaleCode;
  queue: MainQueue;
  busy: boolean;
  onClose: () => void;
  onSave: (patch: { name: string; capacity: number | null }) => Promise<void>;
  onRotateInvite: () => void;
}) {
  const [name, setName] = useState(queue.name);
  const [capText, setCapText] = useState(queue.capacity !== null ? String(queue.capacity) : '');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const parsedCap = capText.trim() ? Number.parseInt(capText.trim(), 10) : null;
    const capacity = parsedCap && Number.isInteger(parsedCap) && parsedCap > 0 ? parsedCap : null;
    await onSave({ name: trimmed, capacity });
  };

  return (
    <div
      className="q-scrim"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'common.settings')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h2 className="sheet-title">{queue.name}</h2>
          <button
            type="button"
            className="q-icon-btn"
            aria-label={t(locale, 'common.close')}
            onClick={onClose}
          >
            <CloseIcon size={18} />
          </button>
        </div>
        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="q-field">
            <label className="q-label" htmlFor="editQueueName">
              {t(locale, 'queue.nameLabel')}
            </label>
            <input
              id="editQueueName"
              className="q-input"
              maxLength={80}
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="q-field">
            <label className="q-label" htmlFor="editQueueCap">
              {t(locale, 'queue.capacityLabel')}
            </label>
            <input
              id="editQueueCap"
              type="number"
              min={1}
              max={100000}
              inputMode="numeric"
              className="q-input num"
              placeholder={t(locale, 'queue.capacityPlaceholder')}
              value={capText}
              onChange={(e) => setCapText(e.target.value)}
            />
          </div>
          <button type="submit" className="q-btn q-btn-forest q-btn-block" disabled={busy || !name.trim()}>
            {t(locale, 'queue.saveChanges')}
          </button>
        </form>
        <div style={{ marginTop: 12 }}>
          <button
            type="button"
            className="q-btn q-btn-well q-btn-block"
            disabled={busy}
            onClick={onRotateInvite}
          >
            <RefreshIcon size={16} />
            <span>{t(locale, 'queue.rotateInvite')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function ConfirmActionSheet({
  locale,
  title,
  body,
  confirmLabel,
  busy,
  onClose,
  onConfirm,
}: {
  locale: LocaleCode;
  title: string;
  body: string;
  confirmLabel: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <div
      className="q-scrim"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h2 className="sheet-title">{title}</h2>
          <button
            type="button"
            className="q-icon-btn"
            aria-label={t(locale, 'common.close')}
            onClick={onClose}
          >
            <CloseIcon size={18} />
          </button>
        </div>
        <p className="empty-body" style={{ maxWidth: 'none', marginBottom: 16 }}>
          {body}
        </p>
        <div className="q-btn-row">
          <button type="button" className="q-btn q-btn-well" disabled={busy} onClick={onClose}>
            {t(locale, 'common.cancel')}
          </button>
          <button
            type="button"
            className="q-btn q-btn-danger-soft"
            disabled={busy}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
