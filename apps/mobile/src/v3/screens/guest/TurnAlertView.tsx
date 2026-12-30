'use client';

import type { LocaleCode } from '@qalart/shared';
import { Button, Cut } from '@/v3/ui';
import type { SurfaceKey } from '@/v3/motion';
import { useV3RootProps } from '../entry/v3Scope';
import './guest.css';

export interface TurnAlertViewProps {
  locale: LocaleCode;
  ariaLabel: string;
  title: string;
  ticketCode: string;
  callerLabel: string;
  subtitle: string;
  showCodeLabel: string;
  onMyWayLabel: string;
  sendingLabel: string;
  busy: boolean;
  colorKey: SurfaceKey;
  textureUrl: string;
  cutoutUrl: string | null;
  onOnMyWay: () => void;
}

export function TurnAlertView({
  locale,
  ariaLabel,
  title,
  ticketCode,
  callerLabel,
  subtitle,
  showCodeLabel,
  onMyWayLabel,
  sendingLabel,
  busy,
  colorKey,
  textureUrl,
  cutoutUrl,
  onOnMyWay,
}: TurnAlertViewProps) {
  const { className, dir, lang } = useV3RootProps(locale, 'v3-guest-fixed');
  const chars = Array.from(ticketCode);

  return (
    <div
      className={className}
      dir={dir}
      lang={lang}
      role="alertdialog"
      aria-modal="true"
      aria-label={ariaLabel}
      data-testid="turn-alert-overlay"
    >
      <div className="v3-guest-col">
        <div className={`trn k-${colorKey}`}>
          <div className="rv" aria-hidden="true" />

          <h1 className="trn-title">{title}</h1>

          <div className="trn-digits" aria-label={ticketCode}>
            {chars.map((ch, idx) => (
              <span
                key={`${ch}-${idx}`}
                className="v3-td num"
                style={
                  {
                    backgroundImage: `url(${textureUrl})`,
                    '--di': idx,
                  } as React.CSSProperties
                }
              >
                {ch}
              </span>
            ))}
          </div>

          {cutoutUrl && (
            <div className="trn-hero" aria-hidden="true">
              <Cut src={cutoutUrl} alt="" />
            </div>
          )}

          <div className="trn-foot">
            {callerLabel && (
              <h2 data-testid="turn-caller-identity">{callerLabel}</h2>
            )}
            <p>{subtitle}</p>
            <p className="shw">
              {showCodeLabel} <b className="num">{ticketCode}</b>
            </p>
            <Button
              variant="p"
              data-testid="turn-on-my-way-btn"
              disabled={busy}
              onClick={onOnMyWay}
            >
              {busy ? (
                <>
                  <svg className="trn-check-svg" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="m5 12.5 4.5 4.5L19 7.5" />
                  </svg>
                  <span>{sendingLabel}</span>
                </>
              ) : (
                onMyWayLabel
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
