'use client';

import type { LocaleCode } from '@qalart/shared';
import { useRef, type ReactNode } from 'react';
import { ImeInput } from '@/lib/input-utils';
import { useFlip } from '@/v3/motion';
import type { SurfaceKey } from '@/v3/motion';
import { Button, Empty, Header, Icon, IconButton } from '@/v3/ui';
import { useV3RootProps } from '../entry/v3Scope';
import './guest.css';

export interface GuestBandItem {
  id: string;
  code: string;
  colorKey: SurfaceKey;
  textureUrl: string;
  statusLine: string;
  title: string;
  subtitle?: ReactNode;
  subQueueName?: string | null;
  done?: boolean;
  onTap: () => void;
  onHold?: () => void;
}

export interface GuestPassBandsViewProps {
  locale: LocaleCode;
  headerTitle: string;
  headerSubtitle: string;
  menuLabel: string;
  searchBtnLabel: string;
  closeSearchLabel: string;
  searchPlaceholder: string;
  scanBtnLabel: string;
  showSearchBtn?: boolean;
  searchOpen?: boolean;
  searchQuery?: string;
  onOpenMenu?: () => void;
  onOpenSearch?: () => void;
  onCloseSearch?: () => void;
  onSearchQueryChange?: (q: string) => void;
  onOpenScan?: () => void;
  operatorJoinMode?: boolean;
  joinCodeBtnLabel?: string;
  activeHeading: string;
  completedHeading: string;
  emptyTitle: string;
  emptyBody?: string;
  emptyImageUrl?: string;
  joinBtnLabel: string;
  activeBands: readonly GuestBandItem[];
  completedBands: readonly GuestBandItem[];
  errorMessage?: string | null;
  onOpenJoin: () => void;
  lifecycleSlot?: ReactNode;
  children?: ReactNode;
}

const LONG_PRESS_MS = 480;

export function GuestPassBandsView({
  locale,
  headerTitle,
  headerSubtitle,
  menuLabel,
  searchBtnLabel,
  closeSearchLabel,
  searchPlaceholder,
  scanBtnLabel,
  showSearchBtn = false,
  searchOpen = false,
  searchQuery = '',
  onOpenMenu,
  onOpenSearch,
  onCloseSearch,
  onSearchQueryChange,
  onOpenScan,
  operatorJoinMode = false,
  joinCodeBtnLabel,
  activeHeading,
  completedHeading,
  emptyTitle,
  emptyBody,
  emptyImageUrl = '/assets/library/c_cafe0.webp',
  joinBtnLabel,
  activeBands,
  completedBands,
  errorMessage,
  onOpenJoin,
  lifecycleSlot,
  children,
}: GuestPassBandsViewProps) {
  const { className, dir, lang } = useV3RootProps(locale, 'v3-guest-fixed v3-guest-home-root');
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
        <small
          data-testid={
            band.done
              ? 'guest-pass-done-stamp'
              : band.subQueueName
                ? 'guest-subqueue-badge'
                : undefined
          }
        >
          {band.subQueueName ? `${band.statusLine} · ${band.subQueueName}` : band.statusLine}
        </small>
        <strong>{band.title}</strong>
        {band.subtitle ? <em>{band.subtitle}</em> : null}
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

  const hasQuery = searchOpen && searchQuery.trim().length > 0;
  const hasAny = activeBands.length > 0 || completedBands.length > 0;

  return (
    <div
      className={className}
      dir={dir}
      lang={lang}
      id="screen-guest-home"
      data-tour="guest-join-area"
    >
      <div className="vw gho gls v3-guest-col">
        {searchOpen && !operatorJoinMode ? (
          <header className="hd sr">
            <label className="sf">
              <Icon name="search" />
              <ImeInput
                type="text"
                autoComplete="off"
                spellCheck={false}
                autoFocus
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                value={searchQuery}
                onValueChange={(next) => onSearchQueryChange?.(next)}
              />
            </label>
            <IconButton
              icon="x"
              ariaLabel={closeSearchLabel}
              onClick={() => onCloseSearch?.()}
            />
          </header>
        ) : (
          <Header
            left={
              <IconButton
                icon="menu"
                ariaLabel={menuLabel}
                data-tour="drawer-btn"
                onClick={() => onOpenMenu?.()}
              />
            }
            title={headerTitle}
            subtitle={headerSubtitle}
            right={
              <>
                {showSearchBtn && !operatorJoinMode && (
                  <IconButton
                    icon="search"
                    ariaLabel={searchBtnLabel}
                    onClick={() => onOpenSearch?.()}
                  />
                )}
                <IconButton
                  icon="scan"
                  ariaLabel={scanBtnLabel}
                  onClick={() => onOpenScan?.()}
                />
              </>
            }
          />
        )}

        <div className="scroll pb" data-sc="gh">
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
                  <div className="pss">{activeBands.map(renderBand)}</div>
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
          ) : hasQuery ? (
            <p className="nob">{emptyTitle}</p>
          ) : (
            <div className="pss">
              <Empty
                title={emptyTitle}
                body={emptyBody}
                imageSrc={emptyImageUrl}
                action={
                  operatorJoinMode ? (
                    <>
                      <Button variant="p" icon="scan" onClick={() => onOpenScan?.()}>
                        {scanBtnLabel}
                      </Button>
                      <Button variant="s" onClick={onOpenJoin}>
                        {joinCodeBtnLabel || joinBtnLabel}
                      </Button>
                    </>
                  ) : (
                    <Button variant="p" icon="scan" onClick={onOpenJoin}>
                      {joinBtnLabel}
                    </Button>
                  )
                }
              />
            </div>
          )}

          {lifecycleSlot}
        </div>
      </div>

      {children}
    </div>
  );
}
