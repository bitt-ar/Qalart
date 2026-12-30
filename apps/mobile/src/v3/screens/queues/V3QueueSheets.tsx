'use client';

import {
  formatTicketCode,
  t,
  type LocaleCode,
  type MainQueue,
  type SubQueue,
} from '@qalart/shared';
import { useState, type FormEvent } from 'react';
import { RealQrCode } from '@/components/RealQrCode';
import { normalizeLocalizedNumber, parseLocalizedInt } from '@/lib/input-utils';
import { buildJoinQrPayload } from '@/lib/qr-encode';
import { getLibraryEntriesByBusiness } from '@/v3/look';
import { Sheet } from '@/v3/motion';
import {
  Button,
  Chips,
  Cut,
  Field,
  Icon,
  Row,
} from '@/v3/ui';
import { queueStatusLabel } from './V3QueuesDirectory';
import './queues.css';

export function V3CreateQueueSheet({
  locale,
  busy,
  defaultName = '',
  onClose,
  onCreate,
}: {
  locale: LocaleCode;
  busy: boolean;
  defaultName?: string;
  onClose: () => void;
  onCreate: (input: { name: string; capacity: number | null }) => Promise<void>;
}) {
  const [name, setName] = useState(defaultName);
  const [capText, setCapText] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const parsedCap = capText.trim() ? parseLocalizedInt(capText) : null;
    const capacity =
      parsedCap && Number.isInteger(parsedCap) && parsedCap > 0 ? parsedCap : null;
    await onCreate({ name: trimmed, capacity });
  };

  return (
    <Sheet
      open
      onClose={onClose}
      ariaLabel={t(locale, 'queue.createTitle')}
      title={t(locale, 'queue.createTitle')}
    >
      <form className="q-sheet-form" onSubmit={(e) => void handleSubmit(e)}>
        <Field
          id="newQueueName"
          label={t(locale, 'queue.nameLabel')}
          placeholder={t(locale, 'queue.namePlaceholder')}
          maxLength={80}
          required
          value={name}
          onValueChange={setName}
        />
        <Field
          id="newQueueCap"
          label={t(locale, 'queue.capacityLabel')}
          placeholder={t(locale, 'queue.capacityPlaceholder')}
          inputMode="numeric"
          dir="ltr"
          value={capText}
          onValueChange={(next) =>
            setCapText(normalizeLocalizedNumber(next, { allowDecimal: false }))
          }
        />
        <Button
          type="submit"
          variant="p"
          icon="plus"
          disabled={busy || !name.trim()}
        >
          {t(locale, 'queue.createBtn')}
        </Button>
      </form>
    </Sheet>
  );
}

export function V3QueueOptionsSheet({
  locale,
  queue,
  waitingCount,
  subQueues = [],
  activeSubFilterId = '',
  bannedCount,
  showAllQueuesAction = true,
  onSelectSubFilter,
  onClose,
  onQr,
  onTv,
  onTogglePause,
  onSettings,
  onBlockedDevices,
  onAllQueues,
  onCloseQueue,
}: {
  locale: LocaleCode;
  queue: MainQueue;
  waitingCount?: number;
  subQueues?: SubQueue[];
  activeSubFilterId?: string;
  bannedCount?: number;
  showAllQueuesAction?: boolean;
  onSelectSubFilter?: (subId: string) => void;
  onClose: () => void;
  onQr: () => void;
  onTv: () => void;
  onTogglePause: () => void;
  onSettings: () => void;
  onBlockedDevices?: () => void;
  onAllQueues: () => void;
  onCloseQueue: () => void;
}) {
  const waitNum = waitingCount ?? queue.waitingCount ?? 0;

  return (
    <Sheet
      open
      onClose={onClose}
      ariaLabel={t(locale, 'queue.menuTitle')}
      header={
        <div>
          <h2>{queue.name}</h2>
          <small aria-label={t(locale, 'queue.menuTitle')}>
            {queueStatusLabel(locale, queue)} · {t(locale, 'operator.waitingLabel')}{' '}
            <b className="num">{waitNum}</b>
          </small>
        </div>
      }
    >
      {subQueues.length > 0 && onSelectSubFilter && (
        <Chips
          items={[
            {
              id: '',
              label: t(locale, 'printer.allChip'),
              count: waitNum,
            },
            ...subQueues.map((sq) => ({
              id: sq.id,
              label: sq.name,
              count: sq.waitingCount ?? sq.activeCount ?? 0,
            })),
          ]}
          activeId={activeSubFilterId}
          ariaLabel={t(locale, 'subq.sectionTitle')}
          onChange={onSelectSubFilter}
        />
      )}
      <div className="rws">
        <Row
          icon="qr"
          title={t(locale, 'queue.qrCode')}
          ariaLabel={t(locale, 'queue.qrCode')}
          end={<bdi className="num">{queue.code}</bdi>}
          onClick={onQr}
        />
        <Row
          icon="tv"
          title={t(locale, 'queue.tvDisplay')}
          onClick={onTv}
        />
        <Row
          icon={queue.status === 'paused' ? 'play' : 'pause'}
          title={
            queue.status === 'paused'
              ? t(locale, 'queue.resume')
              : t(locale, 'queue.pause')
          }
          onClick={onTogglePause}
          showChevron={false}
        />
        <Row
          icon="gear"
          title={t(locale, 'common.settings')}
          onClick={onSettings}
        />
        {onBlockedDevices && (
          <button
            type="button"
            className="rw"
            data-testid="queue-opt-blocked-devices"
            onClick={onBlockedDevices}
          >
            <span className="ri row-ico-plain danger" aria-hidden="true">
              <Icon name="ban" />
            </span>
            <span className="rt">
              <b>{t(locale, 'queue.bannedDevices')}</b>
            </span>
            {typeof bannedCount === 'number' && (
              <span className="re num">{bannedCount}</span>
            )}
            <Icon name="fw" />
          </button>
        )}
        {showAllQueuesAction && (
          <Row
            icon="list"
            title={t(locale, 'queue.allQueues')}
            onClick={onAllQueues}
          />
        )}
        <Row
          icon="x"
          title={t(locale, 'queue.closeQueue')}
          danger
          onClick={onCloseQueue}
          showChevron={false}
        />
      </div>
    </Sheet>
  );
}

export function V3QueueQrSheet({
  locale,
  queue,
  busy,
  onClose,
  onRotateInvite,
  onOpenCounterSign,
}: {
  locale: LocaleCode;
  queue: MainQueue;
  busy: boolean;
  onClose: () => void;
  onRotateInvite: () => void;
  onOpenCounterSign?: () => void;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    try {
      void navigator.clipboard?.writeText(queue.code);
    } catch {
      // Ignore clipboard failures in restricted environments.
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  };

  return (
    <Sheet
      open
      onClose={onClose}
      ariaLabel={t(locale, 'queue.qrCode')}
      title={t(locale, 'queue.qrCode')}
    >
      <div className="qrs">
        <RealQrCode
          payload={buildJoinQrPayload(queue.code, queue.inviteToken)}
          size={196}
          margin={4}
          label={t(locale, 'queue.qrCode')}
        />
      </div>
      <button type="button" className="code" onClick={handleCopy}>
        <small>{t(locale, 'queue.joinCodeLabel')}</small>
        <b className="num">{queue.code}</b>
      </button>
      {copied && (
        <div className="v3-q-hint-copy" role="status">
          {t(locale, 'printer.copyCode')}
        </div>
      )}
      <div className="b2" style={{ marginTop: 12 }}>
        {onOpenCounterSign && (
          <Button
            variant="s"
            icon="print"
            data-testid="open-counter-sign-btn"
            onClick={onOpenCounterSign}
          >
            {t(locale, 'printer.printStand')}
          </Button>
        )}
        <Button
          variant="s"
          icon="end"
          disabled={busy}
          onClick={onRotateInvite}
        >
          {t(locale, 'queue.rotateInvite')}
        </Button>
      </div>
    </Sheet>
  );
}

export function V3QueueTvSheet({
  locale,
  queue,
  waitingCount,
  specialty = 'cafe_bakery',
  onOpenTvBoard,
  onClose,
}: {
  locale: LocaleCode;
  queue: MainQueue;
  waitingCount: number;
  specialty?: string;
  onOpenTvBoard?: () => void;
  onClose: () => void;
}) {
  const hero = getLibraryEntriesByBusiness(specialty)[0];
  const servingLabel =
    queue.nowServingSeq > 0 ? formatTicketCode(queue.nowServingSeq) : '—';

  return (
    <Sheet
      open
      onClose={onClose}
      ariaLabel={t(locale, 'queue.tvDisplay')}
      title={t(locale, 'queue.tvDisplay')}
    >
      <div className={`tvs k-${hero?.colorKey ?? 'a'}`}>
        <div className="tva">
          <small>
            {queue.nowServingSeq > 0 ? t(locale, 'tv.nowServing') : t(locale, 'tv.waitingNextGuest')}
            {queue.status === 'paused' ? ` · ${t(locale, 'printer.pausedChip')}` : ''}
          </small>
          <b className="num dg">{servingLabel}</b>
          <span>{queue.name}</span>
        </div>
        {hero?.cutout ? <Cut src={hero.cutout} alt="" /> : null}
        <div className="tvb">
          <small>{t(locale, 'tv.upNext')}</small>
          {waitingCount > 0 ? (
            <b className="num">{waitingCount}</b>
          ) : (
            <b className="num">—</b>
          )}
        </div>
      </div>
      <p className="lead">
        {waitingCount} {t(locale, 'operator.waitingLabel')} ·{' '}
        <bdi className="num">{queue.code}</bdi>
      </p>
      <p className="lead">{t(locale, 'queue.tvPreviewHint')}</p>
      {onOpenTvBoard && (
        <Button variant="p" icon="tv" onClick={onOpenTvBoard}>
          {t(locale, 'tv.openBoard')}
        </Button>
      )}
    </Sheet>
  );
}

export function V3QueueSettingsSheet({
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
  const [capText, setCapText] = useState(
    queue.capacity !== null ? String(queue.capacity) : '',
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const parsedCap = capText.trim() ? parseLocalizedInt(capText) : null;
    const capacity =
      parsedCap && Number.isInteger(parsedCap) && parsedCap > 0 ? parsedCap : null;
    await onSave({ name: trimmed, capacity });
  };

  return (
    <Sheet
      open
      onClose={onClose}
      ariaLabel={t(locale, 'common.settings')}
      title={t(locale, 'common.settings')}
    >
      <form className="q-sheet-form" onSubmit={(e) => void handleSubmit(e)}>
        <Field
          id="editQueueName"
          label={t(locale, 'queue.nameLabel')}
          maxLength={80}
          required
          value={name}
          onValueChange={setName}
        />
        <Field
          id="editQueueCap"
          label={t(locale, 'queue.capacityLabel')}
          placeholder={t(locale, 'queue.capacityPlaceholder')}
          inputMode="numeric"
          dir="ltr"
          value={capText}
          onValueChange={(next) =>
            setCapText(normalizeLocalizedNumber(next, { allowDecimal: false }))
          }
        />
        <Button type="submit" variant="p" disabled={busy || !name.trim()}>
          {t(locale, 'queue.saveChanges')}
        </Button>
      </form>
      <div className="b2" style={{ marginTop: 10 }}>
        <Button variant="s" icon="qr" disabled={busy} onClick={onRotateInvite}>
          {t(locale, 'queue.rotateInvite')}
        </Button>
        <Button variant="s" onClick={onClose}>
          {t(locale, 'common.cancel')}
        </Button>
      </div>
    </Sheet>
  );
}

export function V3ConfirmActionSheet({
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
    <Sheet open onClose={onClose} ariaLabel={title} title={title}>
      <p className="lead">{body}</p>
      <div className="b2" style={{ marginTop: 12 }}>
        <Button variant="s" disabled={busy} onClick={onClose}>
          {t(locale, 'common.cancel')}
        </Button>
        <Button variant="d" disabled={busy} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </Sheet>
  );
}
