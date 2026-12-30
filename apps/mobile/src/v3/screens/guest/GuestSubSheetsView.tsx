'use client';

import type { LocaleCode } from '@qalart/shared';
import { Sheet, type SurfaceKey } from '@/v3/motion';
import { Button, Field, Row } from '@/v3/ui';
import { useV3RootProps } from '../entry/v3Scope';
import './guest.css';

export interface SubQueueOptionItem {
  id: string;
  name: string;
  code: string;
  colorKey: SurfaceKey;
  onSelect: () => void;
}

export interface GuestSubQueuePickerSheetProps {
  open: boolean;
  locale: LocaleCode;
  title: string;
  items: readonly SubQueueOptionItem[];
  onClose: () => void;
}

export function GuestSubQueuePickerSheet({
  open,
  locale,
  title,
  items,
  onClose,
}: GuestSubQueuePickerSheetProps) {
  const { className, dir, lang } = useV3RootProps(locale, 'v3-guest-overlay');
  if (!open) return null;

  return (
    <div className={className} dir={dir} lang={lang}>
      <Sheet open={open} onClose={onClose} ariaLabel={title} title={title}>
        <div className="sbs" data-testid="subqueue-picker-list">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`k-${item.colorKey}`}
              onClick={item.onSelect}
            >
              <b>{item.name}</b>
              <small className="num">{item.code}</small>
            </button>
          ))}
        </div>
      </Sheet>
    </div>
  );
}

export interface GuestSwitchSubQueueSheetProps {
  open: boolean;
  locale: LocaleCode;
  title: string;
  pickerEnabled: boolean;
  items: readonly SubQueueOptionItem[];
  codeLabel: string;
  codePlaceholder: string;
  code: string;
  submitLabel: string;
  busy: boolean;
  onCodeChange: (value: string) => void;
  onSubmitCode: (e: React.FormEvent) => void;
  onClose: () => void;
}

export function GuestSwitchSubQueueSheet({
  open,
  locale,
  title,
  pickerEnabled,
  items,
  codeLabel,
  codePlaceholder,
  code,
  submitLabel,
  busy,
  onCodeChange,
  onSubmitCode,
  onClose,
}: GuestSwitchSubQueueSheetProps) {
  const { className, dir, lang } = useV3RootProps(locale, 'v3-guest-overlay');
  if (!open) return null;

  return (
    <div className={className} dir={dir} lang={lang}>
      <Sheet open={open} onClose={onClose} ariaLabel={title} title={title}>
        {pickerEnabled && items.length > 0 && (
          <div className="rws" data-testid="switch-subqueue-list" style={{ marginBottom: 14 }}>
            {items.map((item) => (
              <Row
                key={item.id}
                icon="ticket"
                title={item.name}
                end={<bdi className="num">{item.code}</bdi>}
                onClick={item.onSelect}
              />
            ))}
          </div>
        )}
        <form onSubmit={onSubmitCode}>
          <Field
            id="switchSubQueueCode"
            codeStyle
            label={codeLabel}
            placeholder={codePlaceholder}
            maxLength={6}
            value={code}
            onValueChange={(val) =>
              onCodeChange(
                val
                  .toUpperCase()
                  .replace(/[^A-Z0-9]/g, '')
                  .slice(0, 6),
              )
            }
          />
          <Button type="submit" variant="p" disabled={busy || code.length !== 6}>
            {submitLabel}
          </Button>
        </form>
      </Sheet>
    </div>
  );
}

export interface GuestConfirmSwitchSheetProps {
  open: boolean;
  locale: LocaleCode;
  title: string;
  body: string;
  cancelLabel: string;
  confirmLabel: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function GuestConfirmSwitchSheet({
  open,
  locale,
  title,
  body,
  cancelLabel,
  confirmLabel,
  busy,
  onCancel,
  onConfirm,
}: GuestConfirmSwitchSheetProps) {
  const { className, dir, lang } = useV3RootProps(locale, 'v3-guest-overlay');
  if (!open) return null;

  return (
    <div className={className} dir={dir} lang={lang}>
      <Sheet open={open} onClose={onCancel} ariaLabel={title} title={title}>
        <p className="lead">{body}</p>
        <div className="b2">
          <Button variant="s" disabled={busy} onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button variant="p" disabled={busy} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </Sheet>
    </div>
  );
}

export interface GuestPassMenuSheetProps {
  open: boolean;
  locale: LocaleCode;
  title: string;
  queueName: string;
  ticketCode: string;
  openLabel: string;
  archiveLabel: string;
  leaveLabel?: string;
  showLeave: boolean;
  onOpen: () => void;
  onArchive: () => void;
  onLeave: () => void;
  onClose: () => void;
}

export function GuestPassMenuSheet({
  open,
  locale,
  title,
  queueName,
  ticketCode,
  openLabel,
  archiveLabel,
  leaveLabel,
  showLeave,
  onOpen,
  onArchive,
  onLeave,
  onClose,
}: GuestPassMenuSheetProps) {
  const { className, dir, lang } = useV3RootProps(locale, 'v3-guest-overlay');
  if (!open) return null;

  return (
    <div className={className} dir={dir} lang={lang}>
      <Sheet open={open} onClose={onClose} ariaLabel={title} title={title}>
        <div className="rws" data-testid="guest-pass-menu-sheet">
          <Row icon="ticket" title={openLabel} subtitle={queueName} onClick={onOpen} />
          <Row icon="box" title={archiveLabel} subtitle={ticketCode} onClick={onArchive} />
          {showLeave && leaveLabel && (
            <Row icon="out" title={leaveLabel} subtitle={queueName} danger onClick={onLeave} />
          )}
        </div>
      </Sheet>
    </div>
  );
}
