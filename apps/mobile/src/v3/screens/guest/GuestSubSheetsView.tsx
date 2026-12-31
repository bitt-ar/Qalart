'use client';

import type { LocaleCode, SubQueueAvailability } from '@qalart/shared';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Sheet, type SurfaceKey } from '@/v3/motion';
import { Button, Cut, Field, Icon, Page, Row } from '@/v3/ui';
import { useV3SlidePage } from '../store/useV3SlidePage';
import { useV3RootProps } from '../entry/v3Scope';
import { GuestSheetPortal } from './GuestSheetPortal';
import './guest.css';

export interface SubQueueOptionItem {
  id: string;
  name: string;
  code: string;
  colorKey: SurfaceKey;
  cutout: string | null;
  framed?: boolean;
  fallbackSrc?: string;
  availability: SubQueueAvailability;
  availabilityLabel: string;
  current?: boolean;
  onSelect: () => void;
}

/** Sub-queue picker/switch are full pages in their own `.v3` portal above both shells. */
function GuestSubPagePortal({
  locale,
  title,
  onClose,
  children,
}: {
  locale: LocaleCode;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const { className, dir, lang } = useV3RootProps(locale, 'v3-guest-fixed v3-subq-overlay');

  useEffect(() => {
    setHost(document.body);
  }, []);

  if (!host) return null;

  return createPortal(
    <SlidingRoot className={className} dir={dir} lang={lang} title={title} onClose={onClose}>
      <div className="v3-guest-col">{children}</div>
    </SlidingRoot>,
    host,
  );
}

function SlidingRoot({
  className,
  dir,
  lang,
  title,
  onClose,
  children,
}: {
  className: string;
  dir: 'rtl' | 'ltr';
  lang: string;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const slide = useV3SlidePage({ onClose, systemBack: true });
  return (
    <div
      ref={slide.ref}
      className={`${className} v3-slide-page`}
      dir={dir}
      lang={lang}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      {...slide.handlers}
    >
      {children}
    </div>
  );
}

export interface GuestSubQueuePickerPageProps {
  open: boolean;
  locale: LocaleCode;
  title: string;
  subtitle: string;
  backLabel: string;
  items: readonly SubQueueOptionItem[];
  onClose: () => void;
}

export function GuestSubQueuePickerPage({
  open,
  locale,
  title,
  subtitle,
  backLabel,
  items,
  onClose,
}: GuestSubQueuePickerPageProps) {
  if (!open) return null;

  return (
    <GuestSubPagePortal locale={locale} title={title} onClose={onClose}>
      <Page
        title={title}
        subtitle={subtitle}
        colorKey={items[0]?.colorKey ?? 't'}
        backLabel={backLabel}
        onBack={onClose}
        className="lp sqpg"
      >
        <div className="sbs" data-testid="subqueue-picker-list">
          {items.map((item) => {
            const closed = item.availability !== 'open';
            return (
              <button
                key={item.id}
                type="button"
                className={`k-${item.colorKey}`}
                aria-disabled={closed}
                onClick={closed ? undefined : item.onSelect}
              >
                <span className="sqt">
                  <small>
                    <em className={`av ${item.availability}`}>{item.availabilityLabel}</em>
                  </small>
                  <b>{item.name}</b>
                </span>
                <Cut
                  src={item.cutout ?? undefined}
                  framed={item.framed}
                  fallbackSrc={item.fallbackSrc}
                />
              </button>
            );
          })}
        </div>
      </Page>
    </GuestSubPagePortal>
  );
}

export interface GuestSwitchSubQueuePageProps {
  open: boolean;
  locale: LocaleCode;
  title: string;
  backLabel: string;
  pickerEnabled: boolean;
  items: readonly SubQueueOptionItem[];
  codeLabel: string;
  codePlaceholder: string;
  code: string;
  error: string | null;
  submitLabel: string;
  busy: boolean;
  onCodeChange: (value: string) => void;
  onSubmitCode: () => void;
  onClose: () => void;
}

export function GuestSwitchSubQueuePage({
  open,
  locale,
  title,
  backLabel,
  pickerEnabled,
  items,
  codeLabel,
  codePlaceholder,
  code,
  error,
  submitLabel,
  busy,
  onCodeChange,
  onSubmitCode,
  onClose,
}: GuestSwitchSubQueuePageProps) {
  if (!open) return null;

  return (
    <GuestSubPagePortal locale={locale} title={title} onClose={onClose}>
      <Page
        title={title}
        colorKey={items[0]?.colorKey ?? 't'}
        backLabel={backLabel}
        onBack={onClose}
        className="lp sqpg"
      >
        {pickerEnabled && items.length > 0 && (
          <div className="sbs" data-testid="switch-subqueue-list">
            {items.map((item) => {
              const current = Boolean(item.current);
              const closed = item.availability !== 'open' && !current;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`k-${item.colorKey}`}
                  aria-pressed={current}
                  aria-disabled={closed}
                  onClick={current || closed ? undefined : item.onSelect}
                >
                  <span className="sqt">
                    <small>
                      {current ? (
                        <Icon name="check" />
                      ) : (
                        <em className={`av ${item.availability}`}>{item.availabilityLabel}</em>
                      )}
                    </small>
                    <b>{item.name}</b>
                  </span>
                  <Cut
                    src={item.cutout ?? undefined}
                    framed={item.framed}
                    fallbackSrc={item.fallbackSrc}
                  />
                </button>
              );
            })}
          </div>
        )}
        <div className="sqform">
          <Field
            id="switchSubQueueCode"
            codeStyle
            label={codeLabel}
            placeholder={codePlaceholder}
            maxLength={6}
            dir="ltr"
            value={code}
            onValueChange={(val) =>
              onCodeChange(
                val
                  .toUpperCase()
                  .replace(/[^A-Z0-9]/g, '')
                  .slice(0, 6),
              )
            }
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onSubmitCode();
              }
            }}
          />
          {error ? <p className="errt">{error}</p> : null}
          <Button variant="p" disabled={busy} onClick={onSubmitCode}>
            {submitLabel}
          </Button>
        </div>
      </Page>
    </GuestSubPagePortal>
  );
}

export interface GuestConfirmSwitchSheetProps {
  open: boolean;
  locale: LocaleCode;
  title: string;
  highlight: string;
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
  highlight,
  body,
  cancelLabel,
  confirmLabel,
  busy,
  onCancel,
  onConfirm,
}: GuestConfirmSwitchSheetProps) {
  if (!open) return null;

  return (
    <GuestSheetPortal locale={locale}>
      <Sheet open={open} onClose={onCancel} ariaLabel={title} title={title}>
        <p className="lead">
          <b>{highlight}</b>
          {` — ${body}`}
        </p>
        <div className="b2">
          <Button variant="s" disabled={busy} onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button variant="p" disabled={busy} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </Sheet>
    </GuestSheetPortal>
  );
}

export interface GuestPassMenuSheetProps {
  open: boolean;
  locale: LocaleCode;
  title: string;
  openLabel?: string;
  archiveLabel?: string;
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
  openLabel,
  archiveLabel,
  leaveLabel,
  showLeave,
  onOpen,
  onArchive,
  onLeave,
  onClose,
}: GuestPassMenuSheetProps) {
  if (!open) return null;

  return (
    <GuestSheetPortal locale={locale}>
      <Sheet open={open} onClose={onClose} ariaLabel={title} title={title}>
        <div className="rws" data-testid="guest-pass-menu-sheet">
          {openLabel ? <Row icon="ticket" title={openLabel} onClick={onOpen} /> : null}
          {archiveLabel ? <Row icon="box" title={archiveLabel} onClick={onArchive} /> : null}
          {showLeave && leaveLabel && (
            <Row icon="out" title={leaveLabel} danger onClick={onLeave} />
          )}
        </div>
      </Sheet>
    </GuestSheetPortal>
  );
}
