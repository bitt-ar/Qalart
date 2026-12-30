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
import { QIcon, QToastArt } from './QalartArt';
import { RealQrCode } from './RealQrCode';
import { buildJoinQrPayload } from '@/lib/qr-encode';
import {
  V3CreateSubQueueSheet,
  V3SubQueueOptionsSheet,
  V3SubQueueQrSheet,
  V3SubQueueRenameSheet,
  V3SubQueueSettingsSheet,
} from '@/v3/screens/queues';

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
 * 1:1 qalart-app.html renderQueues Sub-Queue row using .qp-line.sub / .qp-main / .qp-btn.
 * Intentionally has ZERO 3-dots menu button, ZERO code chip badge, and ZERO "Open" pill:
 * long-press or right-click opens options, and the trailing QR button opens the QR sheet.
 */
export function SubQueueRowCard({
  locale,
  subQueue,
  isSelected = false,
  onOpenOptions,
  onOpenQr,
}: {
  locale: LocaleCode;
  subQueue: SubQueue;
  isSelected?: boolean;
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
  const count = subQueue.waitingCount ?? subQueue.activeCount ?? 0;
  return (
    <div
      className={`qp-line sub${isSelected ? ' on' : ''}`}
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
          {eff !== 'open' && (
            <small style={{ color: eff === 'full' ? 'var(--danger)' : 'var(--warn)' }}>
              {availabilityLabel(locale, eff)}
            </small>
          )}
        </span>
        {count > 0 && <span className="qp-count num">{count}</span>}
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

export function CreateSubQueueSheet(props: {
  locale: LocaleCode;
  busy: boolean;
  onClose: () => void;
  onCreate: (input: CreateSubQueueInput) => Promise<void>;
}) {
  return <V3CreateSubQueueSheet {...props} />;
}

export function SubQueueOptionsSheet(props: {
  locale: LocaleCode;
  subQueue: SubQueue;
  busy: boolean;
  onClose: () => void;
  onQr: () => void;
  onRename: () => void;
  onToggleOccupied: () => void;
  onSettings: () => void;
  onBlockedDevices?: () => void;
  onDelete: () => void;
}) {
  return <V3SubQueueOptionsSheet {...props} />;
}

export function SubQueueQrSheet(props: {
  locale: LocaleCode;
  subQueue: SubQueue;
  onClose: () => void;
}) {
  return <V3SubQueueQrSheet {...props} />;
}

export function SubQueueRenameSheet(props: {
  locale: LocaleCode;
  subQueue: SubQueue;
  busy: boolean;
  onClose: () => void;
  onSave: (name: string) => Promise<void>;
}) {
  return <V3SubQueueRenameSheet {...props} />;
}

export function SubQueueSettingsSheet(props: {
  locale: LocaleCode;
  subQueue: SubQueue;
  busy: boolean;
  onClose: () => void;
  onSave: (patch: UpdateSubQueueInput) => Promise<void>;
}) {
  return <V3SubQueueSettingsSheet {...props} />;
}
