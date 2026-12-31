'use client';

import type { LocaleCode } from '@qalart/shared';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button, IconButton } from '@/v3/ui';
import { useLeave } from '@/v3/motion';
import { useV3RootProps } from '../entry/v3Scope';
import { GuestScannerQr } from './GuestScannerQr';
import './guest.css';

export type GuestScannerPhase = 'prompt' | 'invalid' | 'unavailable';

export interface GuestScannerViewProps {
  locale: LocaleCode;
  phase: GuestScannerPhase;
  backdropUrl: string;
  message: string;
  closeLabel: string;
  torchLabel: string;
  manualFallbackLabel: string;
  torchOn: boolean;
  onToggleTorch: () => void;
  onFrameTap: () => void;
  onManualFallback: () => void;
  onClose: () => void;
}

export function GuestScannerView({
  locale,
  phase,
  backdropUrl,
  message,
  closeLabel,
  torchLabel,
  manualFallbackLabel,
  torchOn,
  onToggleTorch,
  onFrameTap,
  onManualFallback,
  onClose,
}: GuestScannerViewProps) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const fadeRef = useLeave<HTMLDivElement>('fade', true);
  const { className, dir, lang } = useV3RootProps(locale, 'v3-guest-fixed v3-scan-overlay');

  useEffect(() => {
    setHost(document.body);
  }, []);

  if (!host) return null;

  return createPortal(
    <div ref={fadeRef} className={className} dir={dir} lang={lang}>
      <div className="v3-guest-col">
        <div
          className="vw scn"
          role="dialog"
          aria-modal="true"
          aria-label={message}
          data-testid="guest-scanner-overlay"
          data-phase={phase}
        >
          <img src={backdropUrl} alt="" className="scb" />
          <div className="ph2r">
            <IconButton icon="x" ariaLabel={closeLabel} onClick={onClose} />
            <span />
            <IconButton
              icon="torch"
              ariaLabel={torchLabel}
              active={torchOn}
              onClick={onToggleTorch}
            />
          </div>
          <div
            className="frm"
            data-testid="guest-scanner-frame"
            onClick={onFrameTap}
          >
            <i />
            <div className="qrs">
              <GuestScannerQr />
            </div>
          </div>
          <p>{message}</p>
          <Button variant="s" onClick={onManualFallback}>
            {manualFallbackLabel}
          </Button>
        </div>
      </div>
    </div>,
    host,
  );
}
