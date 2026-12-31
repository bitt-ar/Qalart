'use client';

import type { LocaleCode } from '@qalart/shared';
import { useEffect, useRef, useState } from 'react';
import { Sheet, triggerHaptic } from '@/v3/motion';
import { Button, Field } from '@/v3/ui';
import { GuestSheetPortal } from './GuestSheetPortal';
import './guest.css';

export interface GuestJoinSheetViewProps {
  open: boolean;
  locale: LocaleCode;
  title: string;
  body: string;
  scanQrLabel: string;
  scanNotice: string | null;
  scanNoticeAction?: { label: string; onPress: () => void } | null;
  codeLabel: string;
  codePlaceholder: string;
  nameLabel: string;
  namePlaceholder: string;
  joinLabel: string;
  joiningLabel: string;
  code: string;
  guestName: string;
  busy: boolean;
  error: string | null;
  codeInputRef?: React.RefObject<HTMLInputElement | null>;
  onCodeChange: (value: string) => void;
  onNameChange: (value: string) => void;
  onScanQr: () => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export function GuestJoinSheetView({
  open,
  locale,
  title,
  body,
  scanQrLabel,
  scanNotice,
  scanNoticeAction = null,
  codeLabel,
  codePlaceholder,
  nameLabel,
  namePlaceholder,
  joinLabel,
  joiningLabel,
  code,
  guestName,
  busy,
  error,
  codeInputRef,
  onCodeChange,
  onNameChange,
  onScanQr,
  onSubmit,
  onClose,
}: GuestJoinSheetViewProps) {
  const [shakeKey, setShakeKey] = useState(0);
  const prevErrorRef = useRef<string | null>(null);

  useEffect(() => {
    if (error && error !== prevErrorRef.current) {
      setShakeKey((k) => k + 1);
      triggerHaptic('warn', true);
    }
    prevErrorRef.current = error;
  }, [error]);

  if (!open) return null;

  return (
    <GuestSheetPortal locale={locale}>
      <Sheet open={open} onClose={onClose} ariaLabel={title} title={title}>
        <form onSubmit={onSubmit}>
          <p className="lead">{body}</p>
          <Button variant="p" icon="scan" disabled={busy} onClick={onScanQr}>
            {scanQrLabel}
          </Button>

          {scanNotice && (
            <div className="bnr" role="status" style={{ marginTop: 10 }}>
              <span>{scanNotice}</span>
              {scanNoticeAction && (
                <b
                  role="button"
                  tabIndex={0}
                  onClick={scanNoticeAction.onPress}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') scanNoticeAction.onPress();
                  }}
                >
                  {scanNoticeAction.label}
                </b>
              )}
            </div>
          )}

          <label className="fd v3-join-code-wrap">
            <span>{codeLabel}</span>
            <div className="v3-join-code-field">
              <input
                ref={codeInputRef}
                id="guestQueueCode"
                className="v3-join-code-input"
                autoCapitalize="characters"
                autoComplete="off"
                maxLength={6}
                placeholder={codePlaceholder}
                aria-label={codeLabel}
                value={code}
                // The boxes show no caret, so typing always goes on after the last letter.
                onSelect={(e) => {
                  const el = e.currentTarget;
                  const end = el.value.length;
                  if (el.selectionStart !== end || el.selectionEnd !== end) {
                    el.setSelectionRange(end, end);
                  }
                }}
                onChange={(e) =>
                  onCodeChange(
                    e.target.value
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, '')
                      .slice(0, 6),
                  )
                }
              />
              <div
                key={shakeKey}
                className={`v3-join-boxes${error && shakeKey > 0 ? ' is-shake' : ''}`}
                aria-hidden="true"
              >
                {Array.from({ length: 6 }).map((_, idx) => {
                  const ch = code[idx] ?? '';
                  const isNext = idx === code.length && code.length < 6;
                  return (
                    <span
                      key={`${idx}-${ch}`}
                      data-ch={ch}
                      className={`v3-join-box num${ch ? ' on' : ''}${isNext ? ' next' : ''}${idx === 3 ? ' split' : ''}`}
                    />
                  );
                })}
              </div>
            </div>
          </label>

          <Field
            id="guestNameInput"
            label={nameLabel}
            placeholder={namePlaceholder}
            dir={locale === 'ar' ? 'rtl' : 'ltr'}
            maxLength={60}
            value={guestName}
            onValueChange={onNameChange}
          />

          {error && (
            <p className="errt" role="alert">
              {error}
            </p>
          )}

          <Button
            type="submit"
            variant="p"
            disabled={busy}
          >
            {busy ? joiningLabel : joinLabel}
          </Button>
        </form>
      </Sheet>
    </GuestSheetPortal>
  );
}
