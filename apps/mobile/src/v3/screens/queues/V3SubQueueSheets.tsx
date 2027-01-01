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
import { useState, type FormEvent } from 'react';
import { RealQrCode } from '@/components/RealQrCode';
import { buildJoinQrPayload } from '@/lib/qr-encode';
import { Sheet } from '@/v3/motion';
import {
  Button,
  Field,
  Icon,
  Row,
  Section,
  Segmented,
  Toggle,
} from '@/v3/ui';
import { availabilityLabel } from './labels';
import './queues.css';

const POSITIVE_INT_RE = /^[1-9]\d*$/;
const MAX_CAPACITY = 100_000;

export function parseSubQueueCapacity(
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

export function V3CreateSubQueueSheet({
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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const capCheck = parseSubQueueCapacity(capText);
    if (!capCheck.ok) {
      setCapError(t(locale, 'subq.errorCapacity'));
      return;
    }
    setCapError(null);
    await onCreate({ name: trimmed, capacity: capCheck.value, manualRelease });
  };

  return (
    <Sheet
      open
      onClose={onClose}
      ariaLabel={t(locale, 'subq.createTitle')}
      title={t(locale, 'subq.createTitle')}
    >
      <form className="q-sheet-form" noValidate onSubmit={(e) => void handleSubmit(e)}>
        <Field
          id="newSubQueueName"
          label={t(locale, 'subq.nameLabel')}
          placeholder={t(locale, 'subq.namePlaceholder')}
          maxLength={80}
          required
          value={name}
          onValueChange={setName}
        />
        <Field
          id="newSubQueueCap"
          label={t(locale, 'subq.capacityLabel')}
          placeholder={t(locale, 'queue.capacityPlaceholder')}
          inputMode="numeric"
          dir="ltr"
          aria-invalid={capError ? 'true' : undefined}
          value={capText}
          onValueChange={(next) => {
            setCapText(next);
            if (capError) setCapError(null);
          }}
        />
        <Toggle
          label={t(locale, 'subq.manualReleaseLabel')}
          checked={manualRelease}
          onChange={setManualRelease}
        />
        {capError && (
          <p className="errt" role="alert" data-testid="subq-capacity-error">
            {capError}
          </p>
        )}
        <Button type="submit" variant="p" icon="plus" disabled={busy || !name.trim()}>
          {t(locale, 'subq.addBtn')}
        </Button>
      </form>
    </Sheet>
  );
}

export function V3SubQueueOptionsSheet({
  locale,
  subQueue,
  busy,
  onClose,
  onQr,
  onRename,
  onToggleOccupied,
  onSettings,
  onBlockedDevices,
  onDelete,
}: {
  locale: LocaleCode;
  subQueue: SubQueue;
  busy: boolean;
  onClose: () => void;
  onQr: () => void;
  onRename?: () => void;
  onToggleOccupied?: () => void;
  onSettings?: () => void;
  onBlockedDevices?: () => void;
  onDelete?: () => void;
}) {
  const isOccupied = subQueue.availability === 'occupied';
  const eff = subQueue.effectiveAvailability;

  return (
    <Sheet
      open
      onClose={onClose}
      ariaLabel={t(locale, 'subq.optionsTitle')}
      header={
        <div aria-label={t(locale, 'subq.optionsTitle')}>
          <h2>{subQueue.name}</h2>
          <em className={`av ${eff}`}>{availabilityLabel(locale, eff)}</em>
        </div>
      }
    >
      <div className="rws">
        <Row
          icon="qr"
          title={t(locale, 'subq.qrCode')}
          ariaLabel={t(locale, 'subq.qrCode')}
          end={<bdi className="num">{subQueue.code}</bdi>}
          onClick={() => { if (!busy) onQr(); }}
        />
        {onRename && (
          <Row
            icon="edit"
            title={t(locale, 'subq.rename')}
            onClick={() => { if (!busy) onRename(); }}
          />
        )}
        {onToggleOccupied && (
          <Row
            icon={isOccupied ? 'check' : 'users'}
            title={
              isOccupied ? t(locale, 'subq.markAvailable') : t(locale, 'subq.markOccupied')
            }
            onClick={() => { if (!busy) onToggleOccupied(); }}
            showChevron={false}
          />
        )}
        {onSettings && (
          <Row
            icon="gear"
            title={t(locale, 'subq.settings')}
            onClick={() => { if (!busy) onSettings(); }}
          />
        )}
        {onBlockedDevices && (
          <button
            type="button"
            className="rw"
            data-testid="subq-opt-blocked-devices"
            disabled={busy}
            onClick={onBlockedDevices}
          >
            <span className="ri row-ico-plain danger" aria-hidden="true">
              <Icon name="ban" />
            </span>
            <span className="rt">
              <b>{t(locale, 'queue.bannedDevices')}</b>
            </span>
            <Icon name="fw" />
          </button>
        )}
        {onDelete && (
          <Row
            icon="trash"
            title={t(locale, 'subq.delete')}
            danger
            onClick={() => { if (!busy) onDelete(); }}
            showChevron={false}
          />
        )}
      </div>
    </Sheet>
  );
}

export function V3SubQueueQrSheet({
  locale,
  subQueue,
  onClose,
}: {
  locale: LocaleCode;
  subQueue: SubQueue;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    try {
      void navigator.clipboard?.writeText(subQueue.code);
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
      ariaLabel={t(locale, 'subq.qrCode')}
      title={t(locale, 'subq.qrCode')}
    >
      <div className="qrs">
        <RealQrCode
          payload={buildJoinQrPayload(subQueue.code)}
          size={196}
          margin={4}
          label={t(locale, 'subq.qrCode')}
        />
      </div>
      <button type="button" className="code" onClick={handleCopy}>
        <small>{subQueue.name}</small>
        <b className="num">{subQueue.code}</b>
      </button>
      {copied && (
        <div className="v3-q-hint-copy" role="status">
          {t(locale, 'printer.copyCode')}
        </div>
      )}
    </Sheet>
  );
}

export function V3SubQueueRenameSheet({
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
    <Sheet
      open
      onClose={onClose}
      ariaLabel={t(locale, 'subq.rename')}
      title={t(locale, 'subq.rename')}
    >
      <form
        className="q-sheet-form"
        onSubmit={(e) => {
          e.preventDefault();
          const trimmed = name.trim();
          if (!trimmed) return;
          void onSave(trimmed);
        }}
      >
        <Field
          id="renameSubQueueInput"
          label={t(locale, 'subq.nameLabel')}
          maxLength={80}
          required
          value={name}
          onValueChange={setName}
        />
        <Button type="submit" variant="p" disabled={busy || !name.trim()}>
          {t(locale, 'common.save')}
        </Button>
      </form>
    </Sheet>
  );
}

export function V3SubQueueSettingsSheet({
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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const capCheck = parseSubQueueCapacity(capText);
    if (!capCheck.ok) {
      setCapError(t(locale, 'subq.errorCapacity'));
      return;
    }
    setCapError(null);
    await onSave({ name: trimmed, capacity: capCheck.value, manualRelease, availability });
  };

  return (
    <Sheet
      open
      onClose={onClose}
      ariaLabel={t(locale, 'subq.settings')}
      title={t(locale, 'subq.settings')}
    >
      <form className="q-sheet-form" noValidate onSubmit={(e) => void handleSubmit(e)}>
        <Section title={t(locale, 'subq.availabilityLabel')} />
        <Segmented
          className="v3-subq-seg"
          items={SUB_QUEUE_AVAILABILITIES.map((avail) => ({
            id: avail,
            label: availabilityLabel(locale, avail),
          }))}
          activeId={availability}
          onChange={setAvailability}
          ariaLabel={t(locale, 'subq.availabilityLabel')}
        />
        <Field
          id="editSubQueueName"
          label={t(locale, 'subq.nameLabel')}
          maxLength={80}
          required
          value={name}
          onValueChange={setName}
        />
        <Field
          id="editSubQueueCap"
          label={t(locale, 'subq.capacityLabel')}
          placeholder={t(locale, 'queue.capacityPlaceholder')}
          inputMode="numeric"
          dir="ltr"
          aria-invalid={capError ? 'true' : undefined}
          value={capText}
          onValueChange={(next) => {
            setCapText(next);
            if (capError) setCapError(null);
          }}
        />
        {capError && (
          <p className="errt" role="alert" data-testid="subq-capacity-error">
            {capError}
          </p>
        )}
        <Toggle
          label={t(locale, 'subq.manualReleaseLabel')}
          checked={manualRelease}
          onChange={setManualRelease}
        />
        <Button type="submit" variant="p" disabled={busy || !name.trim()}>
          {t(locale, 'queue.saveChanges')}
        </Button>
      </form>
    </Sheet>
  );
}
