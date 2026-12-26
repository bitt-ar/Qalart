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
import { QIcon, QQrArt } from './QalartArt';

const LONG_PRESS_MS = 480;
const POSITIVE_INT_RE = /^[1-9]\d*$/;
const MAX_CAPACITY = 100_000;

export function parseStrictCapacity(
  raw: string,
): { ok: true; value: number | null } | { ok: false } {
  const trimmed = raw.trim();
  if (trimmed === '') return { ok: true, value: null };
  if (!POSITIVE_INT_RE.test(trimmed)) return { ok: false };
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > MAX_CAPACITY) {
    return { ok: false };
  }
  return { ok: true, value: parsed };
}

export function availabilityLabel(locale: LocaleCode, avail: SubQueueAvailability): string {
  if (avail === 'occupied') return t(locale, 'subq.availabilityOccupied');
  if (avail === 'full') return t(locale, 'subq.availabilityFull');
  if (avail === 'hidden') return t(locale, 'subq.availabilityHidden');
  return t(locale, 'subq.availabilityOpen');
}

export function availabilityChipClass(avail: SubQueueAvailability): string {
  if (avail === 'open') return 'chip mint';
  if (avail === 'full') return 'chip danger';
  if (avail === 'occupied') return 'chip warn';
  return 'chip';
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
    <section aria-label={t(locale, 'subq.sectionTitle')} style={{ marginTop: 14 }}>
      <div className="section-head">
        <h3 className="section-title">{t(locale, 'subq.sectionTitle')}</h3>
        <button
          type="button"
          className="mini-pill aui-ripple"
          onClick={onAdd}
        >
          <QIcon name="plus" size={14} />
          <span>{t(locale, 'subq.addBtn')}</span>
        </button>
      </div>

      {subQueues.length === 0 ? (
        <div className="card empty-mini">
          <div style={{ marginBottom: 4 }}>{t(locale, 'subq.emptyBody')}</div>
        </div>
      ) : (
        <>
          <div className="qp-card">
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
          <p className="q-hint" style={{ marginTop: 2, marginBottom: 0 }}>
            {t(locale, 'subq.emptyHint')}
          </p>
        </>
      )}
    </section>
  );
}

/**
 * 1:1 Forest Garden Sub-Queue row using .qp-line.sub / .qp-main / .qp-btn.
 * Intentionally has ZERO 3-dots menu button: long-press or right-click opens options,
 * and the aligned trailing QR button opens the QR sheet directly.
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
      className={`qp-line sub${eff === 'open' ? ' on' : ''}`}
      data-testid={`subq-row-${subQueue.code}`}
      onContextMenu={handleContextMenu}
    >
      <button
        type="button"
        className="qp-main"
        data-testid={`subq-main-${subQueue.code}`}
        onPointerDown={handlePointerDown}
        onPointerUp={clearTimer}
        onPointerCancel={clearTimer}
        onPointerLeave={clearTimer}
        onClick={handleClick}
      >
        <span className="qp-txt">
          <b>{subQueue.name}</b>
          <small className="num" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span className="code-chip num" style={{ height: 22, padding: '0 7px', fontSize: 10.5 }}>
              {subQueue.code}
            </span>
            <span>
              {subQueue.activeCount}
              {subQueue.capacity !== null ? `/${subQueue.capacity}` : ''}
            </span>
          </small>
        </span>
        <span className={availabilityChipClass(eff)}>{availabilityLabel(locale, eff)}</span>
      </button>
      <button
        type="button"
        className="qp-btn aui-ripple"
        aria-label={`${t(locale, 'subq.qrCode')} ${subQueue.name}`}
        data-testid={`subq-qr-${subQueue.code}`}
        onClick={() => onOpenQr(subQueue)}
      >
        <QIcon name="qr" size={18} />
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
  const [capError, setCapError] = useState<string | null>(null);
  const [manualRelease, setManualRelease] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const capCheck = parseStrictCapacity(capText);
    if (!capCheck.ok) {
      setCapError(t(locale, 'subq.errorCapacity'));
      return;
    }
    setCapError(null);
    await onCreate({ name: trimmed, capacity: capCheck.value, manualRelease });
  };

  return (
    <div
      className="q-scrim open"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'subq.createTitle')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet open">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h2 className="sheet-title">{t(locale, 'subq.createTitle')}</h2>
          <button
            type="button"
            className="icon-btn flat"
            aria-label={t(locale, 'common.close')}
            onClick={onClose}
          >
            <QIcon name="close" size={18} />
          </button>
        </div>
        <form noValidate onSubmit={(e) => void handleSubmit(e)}>
          <div className="field">
            <label className="label" htmlFor="newSubQueueName">
              {t(locale, 'subq.nameLabel')}
            </label>
            <input
              id="newSubQueueName"
              className="input"
              maxLength={80}
              required
              placeholder={t(locale, 'subq.namePlaceholder')}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="label" htmlFor="newSubQueueCap">
              {t(locale, 'subq.capacityLabel')}
            </label>
            <input
              id="newSubQueueCap"
              type="text"
              inputMode="numeric"
              className="input num"
              placeholder={t(locale, 'queue.capacityPlaceholder')}
              aria-invalid={capError ? 'true' : undefined}
              value={capText}
              onChange={(e) => {
                setCapText(e.target.value);
                if (capError) setCapError(null);
              }}
            />
            {capError && (
              <div className="form-err" role="alert" data-testid="subq-capacity-error">
                {capError}
              </div>
            )}
          </div>
          <div className="sw-row" style={{ marginBottom: 14 }}>
            <span className="row-sq bg-butter">
              <QIcon name="pause" size={18} />
            </span>
            <span className="sw-txt">
              <span className="row-title">{t(locale, 'subq.manualReleaseLabel')}</span>
              <span className="row-sub">{t(locale, 'subq.manualReleaseHint')}</span>
            </span>
            <label className="q-sw">
              <input
                type="checkbox"
                checked={manualRelease}
                onChange={(e) => setManualRelease(e.target.checked)}
              />
              <span />
            </label>
          </div>
          <button
            type="submit"
            className="btn forest q-solid-forest sheet-full aui-ripple"
            disabled={busy || !name.trim()}
          >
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
      className="q-scrim open"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'subq.optionsTitle')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet open">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <div>
            <h2 className="sheet-title">{subQueue.name}</h2>
            <span className="code-chip num" style={{ marginTop: 4 }}>
              {subQueue.code}
            </span>
          </div>
          <button
            type="button"
            className="icon-btn flat"
            aria-label={t(locale, 'common.close')}
            onClick={onClose}
          >
            <QIcon name="close" size={18} />
          </button>
        </div>
        <div className="card-group">
          <button type="button" className="set-row" disabled={busy} onClick={onQr}>
            <span className="row-sq bg-mint">
              <QIcon name="qr" size={18} />
            </span>
            <span className="row-txt">
              <span className="row-title">{t(locale, 'subq.qrCode')}</span>
            </span>
          </button>
          <button type="button" className="set-row" disabled={busy} onClick={onRename}>
            <span className="row-sq bg-sky">
              <QIcon name="edit" size={18} />
            </span>
            <span className="row-txt">
              <span className="row-title">{t(locale, 'subq.rename')}</span>
            </span>
          </button>
          <button type="button" className="set-row" disabled={busy} onClick={onToggleOccupied}>
            <span className="row-sq bg-butter">
              <QIcon name={isOccupied ? 'check' : 'pause'} size={18} />
            </span>
            <span className="row-txt">
              <span className="row-title">
                {isOccupied ? t(locale, 'subq.markAvailable') : t(locale, 'subq.markOccupied')}
              </span>
            </span>
          </button>
          <button type="button" className="set-row" disabled={busy} onClick={onSettings}>
            <span className="row-sq bg-lav">
              <QIcon name="settings" size={18} />
            </span>
            <span className="row-txt">
              <span className="row-title">{t(locale, 'subq.settings')}</span>
            </span>
          </button>
          <button type="button" className="set-row" disabled={busy} onClick={onDelete}>
            <span
              className="row-sq"
              style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}
            >
              <QIcon name="trash" size={18} />
            </span>
            <span className="row-txt">
              <span className="row-title" style={{ color: 'var(--danger)' }}>
                {t(locale, 'subq.delete')}
              </span>
            </span>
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
      className="q-scrim open"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'subq.qrCode')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet open">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h2 className="sheet-title">{subQueue.name}</h2>
          <button
            type="button"
            className="icon-btn flat"
            aria-label={t(locale, 'common.close')}
            onClick={onClose}
          >
            <QIcon name="close" size={18} />
          </button>
        </div>
        <div className="qr-preview-box">
          <QQrArt name="qr_badge" size={126} />
          <div className="qr-big-code num">{subQueue.code}</div>
          <span className={availabilityChipClass(subQueue.effectiveAvailability)}>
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
      className="q-scrim open"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'subq.rename')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet open">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h2 className="sheet-title">{t(locale, 'subq.rename')}</h2>
          <button
            type="button"
            className="icon-btn flat"
            aria-label={t(locale, 'common.close')}
            onClick={onClose}
          >
            <QIcon name="close" size={18} />
          </button>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            void onSave(name.trim());
          }}
        >
          <div className="field">
            <label className="label" htmlFor="renameSubQueueInput">
              {t(locale, 'subq.nameLabel')}
            </label>
            <input
              id="renameSubQueueInput"
              className="input"
              maxLength={80}
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <button
            type="submit"
            className="btn forest q-solid-forest sheet-full aui-ripple"
            disabled={busy || !name.trim()}
          >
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
  const [capText, setCapText] = useState(
    subQueue.capacity !== null ? String(subQueue.capacity) : '',
  );
  const [capError, setCapError] = useState<string | null>(null);
  const [manualRelease, setManualRelease] = useState(subQueue.manualRelease);
  const [availability, setAvailability] = useState<SubQueueAvailability>(subQueue.availability);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const capCheck = parseStrictCapacity(capText);
    if (!capCheck.ok) {
      setCapError(t(locale, 'subq.errorCapacity'));
      return;
    }
    setCapError(null);
    await onSave({ name: trimmed, capacity: capCheck.value, manualRelease, availability });
  };

  return (
    <div
      className="q-scrim open"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'subq.settings')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet open">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h2 className="sheet-title">{subQueue.name}</h2>
          <button
            type="button"
            className="icon-btn flat"
            aria-label={t(locale, 'common.close')}
            onClick={onClose}
          >
            <QIcon name="close" size={18} />
          </button>
        </div>
        <form noValidate onSubmit={(e) => void handleSubmit(e)}>
          <div className="field">
            <label className="label" htmlFor="editSubQueueName">
              {t(locale, 'subq.nameLabel')}
            </label>
            <input
              id="editSubQueueName"
              className="input"
              maxLength={80}
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="label" htmlFor="editSubQueueCap">
              {t(locale, 'subq.capacityLabel')}
            </label>
            <input
              id="editSubQueueCap"
              type="text"
              inputMode="numeric"
              className="input num"
              placeholder={t(locale, 'queue.capacityPlaceholder')}
              aria-invalid={capError ? 'true' : undefined}
              value={capText}
              onChange={(e) => {
                setCapText(e.target.value);
                if (capError) setCapError(null);
              }}
            />
            {capError && (
              <div className="form-err" role="alert" data-testid="subq-capacity-error">
                {capError}
              </div>
            )}
          </div>
          <div className="sw-row" style={{ marginBottom: 14 }}>
            <span className="row-sq bg-butter">
              <QIcon name="pause" size={18} />
            </span>
            <span className="sw-txt">
              <span className="row-title">{t(locale, 'subq.manualReleaseLabel')}</span>
              <span className="row-sub">{t(locale, 'subq.manualReleaseHint')}</span>
            </span>
            <label className="q-sw">
              <input
                type="checkbox"
                checked={manualRelease}
                onChange={(e) => setManualRelease(e.target.checked)}
              />
              <span />
            </label>
          </div>
          <div className="field">
            <span className="label">{t(locale, 'subq.availabilityLabel')}</span>
            <div className="q-settings-chips">
              {SUB_QUEUE_AVAILABILITIES.filter((a) => a !== 'full').map((a) => (
                <button
                  key={a}
                  type="button"
                  className={`q-settings-chip${availability === a ? ' on' : ''}`}
                  onClick={() => setAvailability(a)}
                >
                  {availabilityLabel(locale, a)}
                </button>
              ))}
            </div>
          </div>
          <button
            type="submit"
            className="btn forest q-solid-forest sheet-full aui-ripple"
            disabled={busy || !name.trim()}
          >
            {t(locale, 'queue.saveChanges')}
          </button>
        </form>
      </div>
    </div>
  );
}
