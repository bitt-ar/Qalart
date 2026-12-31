'use client';

import type { LocaleCode } from '@qalart/shared';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button, Cut } from '@/v3/ui';
import { useLeave, type SurfaceKey } from '@/v3/motion';
import { useV3RootProps } from '../entry/v3Scope';
import { stageDigitScaleClass } from '../operator/helpers';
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
  standard?: boolean;
  reveal?: boolean;
  colorKey: SurfaceKey;
  textureUrl: string;
  cuts: readonly { src: string | null; framed: boolean; fallbackSrc: string | null }[];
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
  standard = false,
  reveal = false,
  colorKey,
  textureUrl,
  cuts,
  onOnMyWay,
}: TurnAlertViewProps) {
  const [portalHost, setPortalHost] = useState<HTMLElement | null>(null);
  const fadeRef = useLeave<HTMLDivElement>('fade');
  const { className, dir, lang } = useV3RootProps(
    locale,
    `v3-guest-fixed v3-turn-overlay k-${colorKey}${reveal ? ' in9' : ''}`,
  );

  useEffect(() => {
    setPortalHost(document.body);
  }, []);

  if (!portalHost) return null;

  return createPortal(
    <div ref={fadeRef} className={className} dir={dir} lang={lang}>
      <div className="v3-guest-col">
        <div
          className={`vw trn${standard ? ' nn' : ''} k-${colorKey}`}
          role="alertdialog"
          aria-modal="true"
          aria-label={ariaLabel}
          data-testid="turn-alert-overlay"
        >
          <div className="rv" aria-hidden="true" />
          {standard && (
            <div className="wvs" aria-hidden="true">
              <i />
              <i />
              <i />
            </div>
          )}
          <div className="dw">{title}</div>
          <b
            className={`gh num ${stageDigitScaleClass(ticketCode)}`.trimEnd()}
            style={{ backgroundImage: `url("${textureUrl}")` }}
          >
            {ticketCode}
          </b>
          <div className={`pr n${cuts.length}`} aria-hidden="true">
            {cuts.map((cut, idx) =>
              cut.src ? (
                <Cut
                  key={`${cut.src}-${idx}`}
                  src={cut.src}
                  alt=""
                  framed={cut.framed}
                  fallbackSrc={cut.fallbackSrc ?? undefined}
                />
              ) : null,
            )}
          </div>
          <div className="tx">
            {callerLabel && <h2 data-testid="turn-caller-identity">{callerLabel}</h2>}
            <p>{subtitle}</p>
            <p className="shw">
              {showCodeLabel} <b className="num">{ticketCode}</b>
            </p>
            <Button
              variant="p"
              data-testid="turn-on-my-way-btn"
              disabled={busy}
              aria-busy={busy}
              onClick={onOnMyWay}
            >
              {busy ? sendingLabel : onMyWayLabel}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    portalHost,
  );
}
