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

import type { CSSProperties } from 'react';

function TurnStar({
  x,
  y,
  r,
  fill,
  dx,
  dyPeak,
  dyEnd,
  rot,
  delay,
  dur,
}: {
  x: number;
  y: number;
  r: number;
  fill: string;
  dx: number;
  dyPeak: number;
  dyEnd: number;
  rot: number;
  delay: string;
  dur: string;
}) {
  const d =
    `M${x} ${y - r}` +
    `q${r * 0.2} ${r * 0.8} ${r} ${r}` +
    `q${-r * 0.8} ${r * 0.2} ${-r} ${r}` +
    `q${-r * 0.2} ${-r * 0.8} ${-r} ${-r}` +
    `q${r * 0.8} ${-r * 0.2} ${r} ${-r}z`;
  const style = {
    '--tb-dx': `${dx}px`,
    '--tb-dy-peak': `${dyPeak}px`,
    '--tb-dy-end': `${dyEnd}px`,
    '--tb-rot': `${rot}deg`,
    animationDelay: delay,
    animationDuration: dur,
  } as CSSProperties;
  return <path className="tb-star-fall" d={d} fill={fill} stroke="none" style={style} />;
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
        {/* Ribboned bell artwork (continuous pendulum swing, clapper strike, falling stars — no leaves) */}
        <svg className="turn-art" viewBox="0 0 240 198" aria-hidden="true">
          <ellipse cx="120" cy="104" rx="102" ry="82" fill="#FDECA8" opacity=".12" />
          <ellipse cx="120" cy="106" rx="74" ry="62" fill="#FDECA8" opacity=".12" />

          {/* Falling stars bursting outward from the swinging bell */}
          <TurnStar x={120} y={56} r={8.5} fill="#FDECA8" dx={-58} dyPeak={-32} dyEnd={86} rot={-180} delay="0s" dur="1.8s" />
          <TurnStar x={120} y={54} r={7.5} fill="#FFFFFF" dx={64} dyPeak={-28} dyEnd={94} rot={210} delay="0.35s" dur="1.9s" />
          <TurnStar x={98} y={136} r={8} fill="#FDECA8" dx={-68} dyPeak={-22} dyEnd={46} rot={-150} delay="0.6s" dur="1.7s" />
          <TurnStar x={142} y={136} r={7} fill="#FFFFFF" dx={72} dyPeak={-24} dyEnd={48} rot={160} delay="0.95s" dur="1.75s" />
          <TurnStar x={120} y={48} r={6} fill="#FDECA8" dx={-30} dyPeak={-36} dyEnd={108} rot={-220} delay="1.2s" dur="2.0s" />
          <TurnStar x={120} y={50} r={5.5} fill="#A9DCC0" dx={38} dyPeak={-34} dyEnd={106} rot={195} delay="0.15s" dur="2.1s" />
          <TurnStar x={88} y={120} r={5} fill="#FFFFFF" dx={-52} dyPeak={-18} dyEnd={58} rot={-140} delay="1.45s" dur="1.85s" />
          <TurnStar x={152} y={120} r={5.5} fill="#FDECA8" dx={54} dyPeak={-20} dyEnd={60} rot={175} delay="0.8s" dur="1.95s" />

          <g
            stroke="#12301F"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <g className="tb-swing">
              {/* Clapper swings independently out-of-phase inside the bell rim */}
              <g className="tb-clap">
                <line x1="120" y1="96" x2="120" y2="156" stroke="#12301F" strokeWidth="4.2" />
                <circle cx="120" cy="161" r="12.5" fill="#E0A93A" />
                <circle cx="116" cy="157" r="3.2" fill="#FFF3C8" stroke="none" opacity="0.7" />
              </g>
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
          {/* Alternating left/right ring sound arcs */}
          <g fill="none" stroke="#FDECA8" strokeWidth="4" strokeLinecap="round">
            <g className="tb-ding-l">
              <path d="M62 80q-12 11-14 28" />
              <path d="M50 62q-23 18-27 47" />
            </g>
            <g className="tb-ding-r">
              <path d="M178 80q12 11 14 28" />
              <path d="M190 62q23 18 27 47" />
            </g>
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
