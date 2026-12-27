'use client';

import { t, type LocaleCode } from '@qalart/shared';
import { useEffect } from 'react';
import { QIcon } from './QalartArt';

export interface TurnAlertOverlayProps {
  locale: LocaleCode;
  ticketCode: string;
  callerIdentity: string | null;
  queueName: string;
  storeName?: string | null;
  busy?: boolean;
  onOnMyWay: () => void;
  onDismiss: () => void;
}

const BUNTING_COLORS = ['#FCE9A6', '#E88A63', '#A9DCC0', '#FBF4E2'] as const;

function TurnStar({ x, y, r, fill }: { x: number; y: number; r: number; fill: string }) {
  const d =
    `M${x} ${y - r}` +
    `q${r * 0.2} ${r * 0.8} ${r} ${r}` +
    `q${-r * 0.8} ${r * 0.2} ${-r} ${r}` +
    `q${-r * 0.2} ${-r * 0.8} ${-r} ${-r}` +
    `q${r * 0.8} ${-r * 0.2} ${r} ${-r}z`;
  return <path className="tb-star" d={d} fill={fill} stroke="none" />;
}

/**
 * Fullscreen Forest Garden Cozy turn alert overlay ported 1:1 from `qalart-app.html`
 * (`your-turn` module, L12743-12856) using pure React JSX SVGs (zero raw HTML injection).
 */
export function TurnAlertOverlay({
  locale,
  ticketCode,
  callerIdentity,
  queueName,
  storeName,
  busy = false,
  onOnMyWay,
  onDismiss,
}: TurnAlertOverlayProps) {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onDismiss();
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [busy, onDismiss]);

  const counterLabel =
    callerIdentity && callerIdentity.trim().length > 0
      ? callerIdentity.trim()
      : null;

  return (
    <div
      className="turn"
      role="alertdialog"
      aria-modal="true"
      aria-label={t(locale, 'turn.ariaLabel')}
      data-testid="turn-alert-overlay"
    >
      {/* Festive bunting across the top */}
      <svg
        className="turn-bunting"
        viewBox="0 0 390 58"
        preserveAspectRatio="xMidYMin slice"
        aria-hidden="true"
      >
        <g stroke="#12301F" strokeWidth="1.8" strokeLinejoin="round">
          {Array.from({ length: 11 }).map((_, i) => {
            const frac = (i + 0.5) / 11;
            const x = 390 * frac;
            const y = 6 + 56 * frac * (1 - frac);
            return (
              <path
                key={i}
                d={`M${x - 12} ${y}h24l-12 24z`}
                fill={BUNTING_COLORS[i % BUNTING_COLORS.length]}
              />
            );
          })}
          <path d="M0 6Q195 34 390 6" fill="none" stroke="#FBF4E2" />
        </g>
      </svg>

      {/* Soft garden hills at the bottom */}
      <svg
        className="turn-hills"
        viewBox="0 0 390 210"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d="M0 62C70 20 150 92 240 58S340 24 390 50V210H0Z"
          fill="#4AA873"
          opacity=".18"
        />
        <path
          d="M0 118C80 86 140 140 232 116S334 90 390 112V210H0Z"
          fill="#4AA873"
          opacity=".2"
        />
      </svg>

      <div className="turn-mid">
        {/* Ribboned bell artwork (1:1 port of turnBell) */}
        <svg className="turn-art" viewBox="0 0 240 190" aria-hidden="true">
          <ellipse cx="120" cy="104" rx="102" ry="82" fill="#FDECA8" opacity=".12" />
          <ellipse cx="120" cy="106" rx="74" ry="62" fill="#FDECA8" opacity=".12" />
          <g
            stroke="#12301F"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M72 170C40 168 20 146 18 122c28 0 52 18 54 48z" fill="#4AA873" />
            <path d="M66 166C50 154 36 140 28 130" fill="none" />
            <path d="M168 170c32-2 52-24 54-48-28 0-52 18-54 48z" fill="#7BC497" />
            <path d="M174 166c16-12 30-26 38-36" fill="none" />
            <g className="tb-swing">
              <circle className="tb-clap" cx="120" cy="163" r="12" fill="#E0A93A" />
              <path
                d="M120 48C90 48 78 74 78 102c0 28-8 38-20 46h124c-12-8-20-18-20-46 0-28-12-54-42-54z"
                fill="#F4C65C"
              />
              <path
                d="M140 54c15 9 22 28 22 48 0 28 8 38 20 46h-30c-5-10-8-24-8-46 0-20-1-36-4-48z"
                fill="#E0A93A"
                stroke="none"
              />
              <path
                d="M120 48C90 48 78 74 78 102c0 28-8 38-20 46h124c-12-8-20-18-20-46 0-28-12-54-42-54z"
                fill="none"
              />
              <path
                d="M91 112V98c0-16 6-28 17-34"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="5"
              />
              <rect x="50" y="144" width="140" height="14" rx="7" fill="#FBF4E2" />
              <path
                d="M115 45l-13 24 9-2 4 8 9-27zM125 45l13 24-9-2-4 8-9-27z"
                fill="#C9603C"
              />
              <path
                d="M118 44C104 24 84 28 88 41s22 9 30 3zM122 44c14-20 34-16 30-3s-22 9-30 3z"
                fill="#E88A63"
              />
              <rect x="112" y="37" width="16" height="14" rx="6" fill="#E88A63" />
            </g>
          </g>
          <g fill="none" stroke="#FDECA8" strokeWidth="4" strokeLinecap="round">
            <path className="tb-ding a" d="M66 78q-12 11-14 28M174 78q12 11 14 28" />
            <path className="tb-ding b" d="M55 60q-23 18-27 47M185 60q23 18 27 47" />
          </g>
          <TurnStar x={120} y={4} r={9} fill="#FDECA8" />
          <TurnStar x={30} y={46} r={8} fill="#FFFFFF" />
          <TurnStar x={212} y={38} r={9} fill="#FDECA8" />
          <TurnStar x={188} y={66} r={5} fill="#FFFFFF" />
          <g stroke="#12301F" strokeWidth="1.6">
            <rect
              x="56"
              y="22"
              width="7"
              height="14"
              rx="3"
              fill="#A9DCC0"
              transform="rotate(-34 60 29)"
            />
            <rect
              x="172"
              y="22"
              width="7"
              height="14"
              rx="3"
              fill="#A9DCC0"
              transform="rotate(30 176 29)"
            />
            <circle cx="80" cy="40" r="4" fill="#FDECA8" />
            <circle cx="164" cy="36" r="4" fill="#A9DCC0" />
          </g>
        </svg>

        <h2>{t(locale, 'turn.title')}</h2>
        <div className="turn-num num">{ticketCode}</div>
        {counterLabel && (
          <div className="turn-counter" data-testid="turn-caller-identity">
            <QIcon name="store" size={19} />
            <span>{counterLabel}</span>
          </div>
        )}
        <div className="turn-store">
          {queueName}
          {storeName ? ` · ${storeName}` : ''}
        </div>
      </div>

      <div className="turn-foot">
        <div className="turn-code">
          {t(locale, 'turn.showCode')} <b className="num">{ticketCode}</b>
        </div>
        <button
          type="button"
          className="turn-go aui-ripple"
          data-testid="turn-on-my-way-btn"
          disabled={busy}
          onClick={onOnMyWay}
        >
          {busy ? t(locale, 'turn.sending') : t(locale, 'turn.onMyWay')}
        </button>
      </div>
    </div>
  );
}
