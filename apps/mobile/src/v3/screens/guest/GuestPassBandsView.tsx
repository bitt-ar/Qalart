'use client';

import type { LocaleCode } from '@qalart/shared';
import { useRef } from 'react';
import { useFlip } from '@/v3/motion';
import { Button, Empty } from '@/v3/ui';
import type { SurfaceKey } from '@/v3/motion';
import { useV3RootProps } from '../entry/v3Scope';
import './guest.css';

export interface GuestBandItem {
  id: string;
  code: string;
  colorKey: SurfaceKey;
  textureUrl: string;
  statusLine: string;
  title: string;
  subtitle?: string;
  subQueueName?: string | null;
  done?: boolean;
  onTap: () => void;
  onHold?: () => void;
}

export interface GuestPassBandsViewProps {
  locale: LocaleCode;
  activeHeading: string;
  completedHeading: string;
  emptyTitle: string;
  emptyImageUrl?: string;
  joinBtnLabel: string;
  activeBands: readonly GuestBandItem[];
  completedBands: readonly GuestBandItem[];
  errorMessage?: string | null;
  onOpenJoin: () => void;
  lifecycleSlot?: React.ReactNode;
  children?: React.ReactNode;
}

const LONG_PRESS_MS = 480;

export function GuestPassBandsView({
  locale,
  activeHeading,
  completedHeading,
  emptyTitle,
  emptyImageUrl = '/assets/library/c_cafe0.webp',
  joinBtnLabel,
  activeBands,
  completedBands,
  errorMessage,
  onOpenJoin,
  lifecycleSlot,
  children,
}: GuestPassBandsViewProps) {
  const { className, dir, lang } = useV3RootProps(locale, 'v3-guest-root gls');
  const listRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heldRef = useRef(false);

  const flipKey = [...activeBands, ...completedBands].map((b) => b.id).join(',');
  useFlip(listRef, flipKey);

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const renderBand = (band: GuestBandItem) => (
    <button
      key={band.id}
      type="button"
      className={`gbn k-${band.colorKey}${band.done ? ' dn' : ''}`}
      data-flip={band.id}
      data-testid="guest-ticket-card"
      onPointerDown={() => {
        heldRef.current = false;
        clearTimer();
        if (band.onHold) {
          timerRef.current = setTimeout(() => {
            heldRef.current = true;
            band.onHold?.();
          }, LONG_PRESS_MS);
        }
      }}
      onPointerUp={clearTimer}
      onPointerCancel={clearTimer}
      onPointerLeave={clearTimer}
      onContextMenu={(e) => {
        if (!band.onHold) return;
        e.preventDefault();
        clearTimer();
        heldRef.current = false;
        band.onHold();
      }}
      onClick={() => {
        if (heldRef.current) {
          heldRef.current = false;
          return;
        }
        band.onTap();
      }}
    >
      <span>
        <small>{band.statusLine}</small>
        <strong>{band.title}</strong>
        {band.subtitle && <em>{band.subtitle}</em>}
        {band.subQueueName && (
          <span className="gbn-sq" data-testid="guest-subqueue-badge">
            {band.subQueueName}
          </span>
        )}
        {band.done && (
          <span className="gbn-sq" data-testid="guest-pass-done-stamp">
            {band.statusLine}
          </span>
        )}
      </span>
      <b
        className="num dg"
        data-shared={`pass-num-${band.id}`}
        style={{ backgroundImage: `url(${band.textureUrl})` }}
      >
        {band.code}
      </b>
    </button>
  );

  const hasAny = activeBands.length > 0 || completedBands.length > 0;

  return (
    <div
      className={className}
      dir={dir}
      lang={lang}
      id="screen-guest-home"
      data-tour="guest-join-area"
    >
      {errorMessage && (
        <div className="bnr er" role="alert" style={{ margin: '10px 14px' }}>
          <span>{errorMessage}</span>
        </div>
      )}

      {hasAny ? (
        <div ref={listRef}>
          {activeBands.length > 0 && (
            <>
              <div className="tabb plain">
                <h2>{activeHeading}</h2>
                <b className="num">{activeBands.length}</b>
              </div>
              {activeBands.map(renderBand)}
            </>
          )}
          {completedBands.length > 0 && (
            <>
              <div className="tabb plain">
                <h2>{completedHeading}</h2>
                <b className="num">{completedBands.length}</b>
              </div>
              {completedBands.map(renderBand)}
            </>
          )}
        </div>
      ) : (
        <div style={{ padding: '44px 20px' }}>
          <Empty
            title={emptyTitle}
            imageSrc={emptyImageUrl}
            action={
              <Button variant="p" icon="scan" onClick={onOpenJoin}>
                {joinBtnLabel}
              </Button>
            }
          />
        </div>
      )}

      {lifecycleSlot}
      {children}
    </div>
  );
}
