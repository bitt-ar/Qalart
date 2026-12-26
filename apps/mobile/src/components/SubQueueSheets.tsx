'use client';

import {
  SUB_QUEUE_AVAILABILITIES,
  t,
  type CreateSubQueueInput,
  type LocaleCode,
  type SubQueue,
  type SubQueueAvailability,
  type UpdateSubQueueInput,
} from '@qalart/shared';
import { useEffect, useRef, useState } from 'react';
import {
  CheckIcon,
  CloseIcon,
  PauseIcon,
  PlusIcon,
  QrIcon,
  SettingsIcon,
} from './Icons';

const LONG_PRESS_MS = 480;

export function availabilityLabel(locale: LocaleCode, avail: SubQueueAvailability): string {
  if (avail === 'occupied') return t(locale, 'subq.availabilityOccupied');
  if (avail === 'full') return t(locale, 'subq.availabilityFull');
  if (avail === 'hidden') return t(locale, 'subq.availabilityHidden');
  return t(locale, 'subq.availabilityOpen');
}

export function SubQueueListSection({
  locale,
  subQueues,
  onAdd,
  onOpenOptions,
  onOpenQr,
}: {
  locale: LocaleCode;
  subQueues: SubQueue[];
  onAdd: () => void;
  onOpenOptions: (subQueue: SubQueue) => void;
  onOpenQr: (subQueue: SubQueue) => void;
}) {
  return (
    <section className="subq-section" aria-label={t(locale, 'subq.sectionTitle')}>
      <div className="section-head">
        <h3 className="section-title" style={{ fontSize: 15.5 }}>
          {t(locale, 'subq.sectionTitle')}
        </h3>
        <button
          type="button"
          className="q-btn q-btn-well q-btn-sm"
          onClick={onAdd}
        >
          <PlusIcon size={15} />
          <span>{t(locale, 'subq.addBtn')}</span>
        </button>
      </div>

      {subQueues.length === 0 ? (
        <p className="queue-hint" style={{ marginBottom: 4 }}>
          {t(locale, 'subq.emptyBody')}
        </p>
      ) : (
        <>
          <div className="subq-list">
            {subQueues.map((sq) => (
              <SubQueueRowCard
                key={sq.id}
                locale={locale}
                subQueue={sq}
                onOpenOptions={onOpenOptions}
                onOpenQr={onOpenQr}
              />
            ))}
          </div>
          <p className="queue-hint" style={{ marginTop: 8, marginBottom: 0 }}>
            {t(locale, 'subq.emptyHint')}
          </p>
        </>
      )}
    </section>
  );
}

/**
 * Cozy Sub-Queue row intentionally with NO 3-dots menu button.
 * Aligned QR icon button sits on the trailing column; long-press or right-click opens options.
 */
function SubQueueRowCard({
  locale,
  subQueue,
  onOpenOptions,
  onOpenQr,
}: {
  locale: LocaleCode;
  subQueue: SubQueue;
  onOpenOptions: (subQueue: SubQueue) => void;
  onOpenQr: (subQueue: SubQueue) => void;
}) {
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
      onOpenOptions(subQueue);
    }, LONG_PRESS_MS);
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    clearTimer();
    longPressedRef.current = false;
    onOpenOptions(subQueue);
  };

  const handleClick = () => {
    if (longPressedRef.current) {
      longPressedRef.current = false;
      return;
    }
    onOpenOptions(subQueue);
  };

  const eff = subQueue.effectiveAvailability;
  return (
    <div
      className="subq-row"
      data-testid={`subq-row-${subQueue.code}`}
      onContextMenu={handleContextMenu}
    >
      <button
        type="button"
        className="subq-main"
        data-testid={`subq-main-${subQueue.code}`}
        onPointerDown={handlePointerDown}
        onPointerUp={clearTimer}
        onPointerCancel={clearTimer}
        onPointerLeave={clearTimer}
        onClick={handleClick}
      >
        <div className="subq-meta">
          <span className="subq-name">{subQueue.name}</span>
          <span className="subq-sub num">
            <span className="queue-code-pill num">{subQueue.code}</span>
            <span>
              {subQueue.activeCount}
              {subQueue.capacity !== null ? `/${subQueue.capacity}` : ''}
            </span>
          </span>
        </div>
        <span className={`status-pill ${eff}`}>{availabilityLabel(locale, eff)}</span>
      </button>
      <button
        type="button"
        className="subq-qr-btn"
        aria-label={`${t(locale, 'subq.qrCode')} ${subQueue.name}`}
        data-testid={`subq-qr-${subQueue.code}`}
        onClick={() => onOpenQr(subQueue)}
      >
        <QrIcon size={18} />
      </button>
    </div>
  );
}

export function CreateSubQueueSheet({
  locale,
  busy,
  onClose,
  onCreate,
}: {
  locale: LocaleCode;
  busy: boolean;
  onClose: () => void;
  onCreate: (input: CreateSubQueueInput) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [capText, setCapText] = useState('');
  const [manualRelease, setManualRelease] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const parsedCap = capText.trim() ? Number.parseInt(capText.trim(), 10) : null;
    const capacity = parsedCap && Number.isInteger(parsedCap) && parsedCap > 0 ? parsedCap : null;
    await onCreate({ name: trimmed, capacity, manualRelease });
  };

  return (
    <div
      className="q-scrim"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'subq.createTitle')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h2 className="sheet-title">{t(locale, 'subq.createTitle')}</h2>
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
            <label className="q-label" htmlFor="newSubQueueName">
              {t(locale, 'subq.nameLabel')}
            </label>
            <input
              id="newSubQueueName"
              className="q-input"
              maxLength={80}
              required
              placeholder={t(locale, 'subq.namePlaceholder')}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="q-field">
            <label className="q-label" htmlFor="newSubQueueCap">
              {t(locale, 'subq.capacityLabel')}
            </label>
            <input
              id="newSubQueueCap"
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
          <div className="q-switch-row">
            <div className="q-switch-copy">
              <span className="q-switch-title">{t(locale, 'subq.manualReleaseLabel')}</span>
              <span className="q-switch-hint">{t(locale, 'subq.manualReleaseHint')}</span>
            </div>
            <label className="q-switch">
              <input
                type="checkbox"
                checked={manualRelease}
                onChange={(e) => setManualRelease(e.target.checked)}
              />
              <span className="q-switch-track" />
            </label>
          </div>
          <button type="submit" className="q-btn q-btn-forest q-btn-block" disabled={busy || !name.trim()}>
            {t(locale, 'subq.addBtn')}
          </button>
        </form>
      </div>
    </div>
  );
}

export function SubQueueOptionsSheet({
  locale,
  subQueue,
  busy,
  onClose,
  onQr,
  onRename,
  onToggleOccupied,
  onSettings,
  onDelete,
}: {
  locale: LocaleCode;
  subQueue: SubQueue;
  busy: boolean;
  onClose: () => void;
  onQr: () => void;
  onRename: () => void;
  onToggleOccupied: () => void;
  onSettings: () => void;
  onDelete: () => void;
}) {
  const isOccupied = subQueue.availability === 'occupied';
  return (
    <div
      className="q-scrim"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'subq.optionsTitle')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <div>
            <h2 className="sheet-title">{subQueue.name}</h2>
            <span className="queue-code-pill num">{subQueue.code}</span>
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
        <div className="q-card-group">
          <button type="button" className="q-list-row" disabled={busy} onClick={onQr}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
              <QrIcon size={18} />
              {t(locale, 'subq.qrCode')}
            </span>
          </button>
          <button type="button" className="q-list-row" disabled={busy} onClick={onRename}>
            <span>{t(locale, 'subq.rename')}</span>
          </button>
          <button type="button" className="q-list-row" disabled={busy} onClick={onToggleOccupied}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
              {isOccupied ? <CheckIcon size={18} /> : <PauseIcon size={18} />}
              {isOccupied ? t(locale, 'subq.markAvailable') : t(locale, 'subq.markOccupied')}
            </span>
          </button>
          <button type="button" className="q-list-row" disabled={busy} onClick={onSettings}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
              <SettingsIcon size={18} />
              {t(locale, 'subq.settings')}
            </span>
          </button>
          <button
            type="button"
            className="q-list-row"
            disabled={busy}
            style={{ color: 'var(--danger)' }}
            onClick={onDelete}
          >
            <span>{t(locale, 'subq.delete')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function SubQueueQrSheet({
  locale,
  subQueue,
  onClose,
}: {
  locale: LocaleCode;
  subQueue: SubQueue;
  onClose: () => void;
}) {
  return (
    <div
      className="q-scrim"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'subq.qrCode')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h2 className="sheet-title">{subQueue.name}</h2>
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
          <QrIcon size={72} />
          <div className="qr-big-code num">{subQueue.code}</div>
          <span className={`status-pill ${subQueue.effectiveAvailability}`}>
            {availabilityLabel(locale, subQueue.effectiveAvailability)}
          </span>
        </div>
      </div>
    </div>
  );
}

export function SubQueueRenameSheet({
  locale,
  subQueue,
  busy,
  onClose,
  onSave,
}: {
  locale: LocaleCode;
  subQueue: SubQueue;
  busy: boolean;
  onClose: () => void;
  onSave: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState(subQueue.name);
  return (
    <div
      className="q-scrim"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'subq.rename')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h2 className="sheet-title">{t(locale, 'subq.rename')}</h2>
          <button
            type="button"
            className="q-icon-btn"
            aria-label={t(locale, 'common.close')}
            onClick={onClose}
          >
            <CloseIcon size={18} />
          </button>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            void onSave(name.trim());
          }}
        >
          <div className="q-field">
            <label className="q-label" htmlFor="renameSubQueueInput">
              {t(locale, 'subq.nameLabel')}
            </label>
            <input
              id="renameSubQueueInput"
              className="q-input"
              maxLength={80}
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <button type="submit" className="q-btn q-btn-forest q-btn-block" disabled={busy || !name.trim()}>
            {t(locale, 'queue.saveChanges')}
          </button>
        </form>
      </div>
    </div>
  );
}

export function SubQueueSettingsSheet({
  locale,
  subQueue,
  busy,
  onClose,
  onSave,
}: {
  locale: LocaleCode;
  subQueue: SubQueue;
  busy: boolean;
  onClose: () => void;
  onSave: (patch: UpdateSubQueueInput) => Promise<void>;
}) {
  const [name, setName] = useState(subQueue.name);
  const [capText, setCapText] = useState(subQueue.capacity !== null ? String(subQueue.capacity) : '');
  const [manualRelease, setManualRelease] = useState(subQueue.manualRelease);
  const [availability, setAvailability] = useState<SubQueueAvailability>(subQueue.availability);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const parsedCap = capText.trim() ? Number.parseInt(capText.trim(), 10) : null;
    const capacity = parsedCap && Number.isInteger(parsedCap) && parsedCap > 0 ? parsedCap : null;
    await onSave({ name: trimmed, capacity, manualRelease, availability });
  };

  return (
    <div
      className="q-scrim"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'subq.settings')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h2 className="sheet-title">{subQueue.name}</h2>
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
            <label className="q-label" htmlFor="editSubQueueName">
              {t(locale, 'subq.nameLabel')}
            </label>
            <input
              id="editSubQueueName"
              className="q-input"
              maxLength={80}
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="q-field">
            <label className="q-label" htmlFor="editSubQueueCap">
              {t(locale, 'subq.capacityLabel')}
            </label>
            <input
              id="editSubQueueCap"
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
          <div className="q-switch-row">
            <div className="q-switch-copy">
              <span className="q-switch-title">{t(locale, 'subq.manualReleaseLabel')}</span>
              <span className="q-switch-hint">{t(locale, 'subq.manualReleaseHint')}</span>
            </div>
            <label className="q-switch">
              <input
                type="checkbox"
                checked={manualRelease}
                onChange={(e) => setManualRelease(e.target.checked)}
              />
              <span className="q-switch-track" />
            </label>
          </div>
          <div className="q-field">
            <span className="q-label">{t(locale, 'subq.availabilityLabel')}</span>
            <div className="chip-grid">
              {SUB_QUEUE_AVAILABILITIES.filter((a) => a !== 'full').map((a) => (
                <button
                  key={a}
                  type="button"
                  className={`q-chip${availability === a ? ' active' : ''}`}
                  onClick={() => setAvailability(a)}
                >
                  {availabilityLabel(locale, a)}
                </button>
              ))}
            </div>
          </div>
          <button type="submit" className="q-btn q-btn-forest q-btn-block" disabled={busy || !name.trim()}>
            {t(locale, 'queue.saveChanges')}
          </button>
        </form>
      </div>
    </div>
  );
}
