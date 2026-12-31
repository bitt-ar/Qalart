'use client';

import {
  t,
  type CurrencyCode,
  type LocaleCode,
  type StandardBurdenCategoryKey,
} from '@qalart/shared';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type CSSProperties,
} from 'react';
import { formatCatalogMoney } from '@/lib/input-utils';
import { prefersReducedMotion } from '@/v3/motion/reducedMotion';
import { triggerHaptic } from '@/v3/motion';
import { formatMoneyParts } from '@/v3/screens/operator/helpers';
import type { IconName } from '@/v3/ui';

export type PeriodKey = 'day' | '7d' | '30d' | 'month' | 'custom';
export type RepPageKey = 'history' | 'costs' | 'top' | 'queue' | 'profit';
export type CatalogSortKey = 'qty' | 'revenue' | 'margin';
export type LedgerFilterKey = 'all' | 'sales' | 'burdens' | 'stock';

export const STANDARD_CAT_ICONS: Record<StandardBurdenCategoryKey, IconName> = {
  rent: 'home',
  utilities: 'torch',
  staff: 'users',
  supplies: 'box',
  equipment: 'gear',
  marketing: 'star',
  transport: 'share',
  other: 'more',
};

export function standardCatLabel(locale: LocaleCode, key: string): string {
  switch (key) {
    case 'rent':
      return t(locale, 'burden.cat.rent');
    case 'utilities':
      return t(locale, 'burden.cat.utilities');
    case 'staff':
      return t(locale, 'burden.cat.staff');
    case 'supplies':
      return t(locale, 'burden.cat.supplies');
    case 'equipment':
      return t(locale, 'burden.cat.equipment');
    case 'marketing':
      return t(locale, 'burden.cat.marketing');
    case 'transport':
      return t(locale, 'burden.cat.transport');
    case 'other':
      return t(locale, 'burden.cat.other');
    default:
      return key;
  }
}

export function formatMoneyDisplay(
  minor: number,
  currency: CurrencyCode,
  locale: LocaleCode,
): string {
  if (locale === 'ar') {
    const { num, cur } = formatMoneyParts(minor, currency, locale);
    return `${num} ${cur}`;
  }
  return formatCatalogMoney(minor / 100, currency, locale);
}

export function formatDurationMinutes(seconds: number, locale: LocaleCode): string {
  const val = (Math.max(0, seconds) / 60).toFixed(1);
  if (locale === 'ar') return `${val} د`;
  if (locale === 'tr') return `${val} dk`;
  return `${val}m`;
}

export function formatDurationShort(seconds: number): string {
  const mins = Math.max(0, seconds) / 60;
  return mins >= 10 || Math.abs(mins - Math.round(mins)) < 0.05
    ? String(Math.round(mins))
    : mins.toFixed(1);
}

export function formatTicketTotal(locale: LocaleCode, count: number): string {
  if (locale === 'en') return `${count} ${count === 1 ? 'ticket' : 'tickets'}`;
  if (locale === 'ar') {
    if (count === 1) return 'تذكرة واحدة';
    if (count === 2) return 'تذكرتان';
    const mod100 = count % 100;
    return `${count} ${mod100 >= 3 && mod100 <= 10 ? 'تذاكر' : 'تذكرة'}`;
  }
  if (locale === 'fr') return `${count} ${count === 1 ? 'ticket' : 'tickets'}`;
  if (locale === 'es') return `${count} ${count === 1 ? 'turno' : 'turnos'}`;
  if (locale === 'de') return `${count} ${count === 1 ? 'Ticket' : 'Tickets'}`;
  return `${count} ${t(locale, 'queueOps.ofTickets')}`;
}

export function formatHourRange(h: number): string {
  return `${h}–${(h + 1) % 24}`;
}

export function formatHourShort(h: number): string {
  return String(h);
}

export function formatDateShort(msOrIso: number | string, locale: LocaleCode): string {
  const d = typeof msOrIso === 'number' ? new Date(msOrIso) : new Date(msOrIso);
  if (!Number.isFinite(d.getTime())) return typeof msOrIso === 'string' ? msOrIso : '';
  const fmtLocale = locale === 'ar' ? 'ar-u-nu-latn' : `${locale}-u-nu-latn`;
  try {
    return new Intl.DateTimeFormat(fmtLocale, { month: '2-digit', day: '2-digit' }).format(d);
  } catch {
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${mm}/${dd}`;
  }
}

/** Width of the amount in its own font size, and of the small currency in pixels, for the fit rules in reports.css. */
function moneyFitVars(num: string, currency: string): CSSProperties {
  let em = 0;
  for (const char of num) em += /\d/.test(char) ? 0.54 : /[.,\s]/.test(char) ? 0.28 : 0.6;
  return { '--mny-em': em.toFixed(2), '--mny-cur': `${currency.length * 9 + 6}px` } as CSSProperties;
}

function numScaleClass(text: string): string {
  const len = text.length;
  if (len >= 14) return ' v3-num-sm';
  if (len >= 10) return ' v3-num-md';
  return '';
}

/**
 * Formats and animates money through the app's own formatters (`formatMoneyParts`
 * for Arabic local symbol `ر.س`, `formatCatalogMoney` for all other locales).
 * Changing value smoothly morphs digits instead of replacing them.
 */
export function FormattedMoney({
  minor,
  currency,
  locale,
  size = 'default',
  sign = '',
  showPlus = false,
  animate = true,
  className = '',
}: {
  minor: number;
  currency: CurrencyCode;
  locale: LocaleCode;
  size?: 'default' | 'lg' | 'xl';
  sign?: '' | '+' | '−' | '-';
  /** The plus is only read aloud unless the row needs to show it (sales in the ledger). */
  showPlus?: boolean;
  animate?: boolean;
  className?: string;
}) {
  const [displayMinor, setDisplayMinor] = useState(minor);
  const currentRef = useRef(minor);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const from = currentRef.current;
    const to = minor;
    if (from === to) return;

    if (!animate || prefersReducedMotion() || typeof requestAnimationFrame === 'undefined') {
      currentRef.current = to;
      setDisplayMinor(to);
      return;
    }

    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const durationMs = 520;

    const tick = (now: number) => {
      const p = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      const next = Math.round(from + (to - from) * eased);
      currentRef.current = next;
      setDisplayMinor(next);
      if (p < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
        currentRef.current = to;
        setDisplayMinor(to);
      }
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [animate, minor]);

  const sizeCls = size === 'default' ? '' : ` ${size}`;
  const absMinor = Math.abs(displayMinor);
  const effectiveSign =
    sign === ''
      ? displayMinor < 0
        ? '−'
        : ''
      : sign;

  const signNode =
    effectiveSign === '+' && !showPlus ? (
      <span className="sr-only">+</span>
    ) : effectiveSign ? (
      effectiveSign
    ) : null;

  if (locale === 'ar') {
    const { num, cur } = formatMoneyParts(absMinor, currency, locale);
    const scaleCls = size !== 'default' ? numScaleClass(`${effectiveSign}${num} ${cur}`) : '';
    return (
      <bdi
        className={`mny${sizeCls}${className ? ` ${className}` : ''}`}
        style={size === 'default' ? undefined : moneyFitVars(`${effectiveSign}${num}`, cur)}
      >
        <span className={`num${scaleCls}`}>
          {signNode}
          {num}
        </span>{' '}
        <small>{cur}</small>
      </bdi>
    );
  }

  const formatted = formatCatalogMoney(absMinor / 100, currency, locale);
  const full = `${effectiveSign}${formatted}`;
  const scaleCls = size !== 'default' ? numScaleClass(full) : '';
  // On the tiles the currency is written small, as in Arabic, so the number fits.
  const [, pre = '', gap = '', num = formatted, tail = '', post = ''] =
    (size === 'default' ? null : /^(\D*?)(\s*)(\d(?:.*\d)?)(\s*)(\D*)$/.exec(formatted)) ?? [];
  return (
    <bdi
      className={`mny${sizeCls}${className ? ` ${className}` : ''}`}
      dir="ltr"
      style={size === 'default' ? undefined : moneyFitVars(`${effectiveSign}${num}`, pre || post)}
    >
      {/* The sign stays in front of the currency, at the number's size. */}
      {pre && signNode && <span className={`num${scaleCls}`}>{signNode}</span>}
      {pre && <small>{pre}</small>}
      {gap}
      <span className={`num${scaleCls}`}>
        {!pre && signNode}
        {num}
      </span>
      {tail}
      {post && <small>{post}</small>}
    </bdi>
  );
}

/**
 * Returns true only during the initial mount window so charts grow in once
 * on first view and do not replay on subsequent refreshes or period changes.
 */
export function useFirstViewGrow(): boolean {
  const [growing, setGrowing] = useState(() => !prefersReducedMotion());
  useEffect(() => {
    if (!growing) return;
    const id = window.setTimeout(() => setGrowing(false), 900);
    return () => window.clearTimeout(id);
  }, [growing]);
  return growing;
}

/**
 * Interactive Peak Hours bar chart: dragging a finger (or mouse) across the chart
 * moves a marker 1:1 with the pointer, updates the selected hour and readout
 * tooltip, clamps the tooltip at the left/right edges, and fires a tick haptic
 * when crossing into a new hour.
 */
export function PeakHoursScrubChart({
  peakHours,
  selectedHour,
  locale,
  hapticsEnabled = true,
  growOnMount,
  onSelectHour,
}: {
  peakHours: readonly number[];
  selectedHour: number;
  locale: LocaleCode;
  hapticsEnabled?: boolean;
  growOnMount: boolean;
  onSelectHour: (hour: number) => void;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<HTMLDivElement | null>(null);
  const markerRef = useRef<HTMLDivElement | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const activePointerRef = useRef<number | null>(null);
  const lastHourRef = useRef(selectedHour);
  lastHourRef.current = selectedHour;

  const activeIndices: number[] = [];
  for (let i = 0; i < peakHours.length; i += 1) {
    if ((peakHours[i] ?? 0) > 0) activeIndices.push(i);
  }
  let startHour = 8;
  let endHour = 19;
  if (activeIndices.length > 0 && peakHours.length > 0) {
    startHour = activeIndices[0]!;
    endHour = activeIndices[activeIndices.length - 1]!;
    while (endHour - startHour + 1 < Math.min(8, peakHours.length)) {
      if (startHour > 0) startHour -= 1;
      if (endHour - startHour + 1 < Math.min(8, peakHours.length) && endHour < peakHours.length - 1) {
        endHour += 1;
      }
      if (startHour === 0 && endHour === peakHours.length - 1) break;
    }
  } else if (peakHours.length < 20) {
    startHour = 0;
    endHour = Math.max(0, peakHours.length - 1);
  }
  const visibleHours: Array<{ hour: number; count: number }> = [];
  for (let h = startHour; h <= endHour && h < peakHours.length; h += 1) {
    visibleHours.push({ hour: h, count: peakHours[h] ?? 0 });
  }
  const peakMax = Math.max(1, ...visibleHours.map((v) => v.count));
  const [scrubbing, setScrubbing] = useState(false);

  const updateMarkerAndHour = useCallback(
    (clientX: number, commitHaptic: boolean) => {
      const wrapEl = wrapRef.current;
      const chartEl = chartRef.current;
      if (!wrapEl || !chartEl || visibleHours.length === 0) return;
      const rect = chartEl.getBoundingClientRect();
      if (rect.width <= 0) return;

      const rawX = clientX - rect.left;
      const clampedX = Math.max(0, Math.min(rect.width, rawX));
      const ratio = clampedX / rect.width;
      const idx = Math.max(0, Math.min(visibleHours.length - 1, Math.floor(ratio * visibleHours.length)));
      const hour = visibleHours[idx]!.hour;

      const markerEl = markerRef.current;
      if (markerEl) {
        markerEl.style.transform = `translate3d(${clampedX.toFixed(1)}px, 0, 0)`;
      }

      const tipEl = tipRef.current;
      if (tipEl) {
        const wrapWidth = wrapEl.clientWidth || rect.width;
        const tipWidth = tipEl.offsetWidth || 100;
        const idealLeft = clampedX - tipWidth / 2;
        const safeLeft = Math.max(0, Math.min(Math.max(0, wrapWidth - tipWidth), idealLeft));
        tipEl.style.transform = `translate3d(${safeLeft.toFixed(1)}px, 0, 0)`;
      }

      if (hour !== lastHourRef.current) {
        lastHourRef.current = hour;
        if (commitHaptic) triggerHaptic('tick', hapticsEnabled);
        onSelectHour(hour);
      }
    },
    [hapticsEnabled, onSelectHour, visibleHours],
  );

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    draggingRef.current = true;
    activePointerRef.current = e.pointerId;
    setScrubbing(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer capture failures.
    }
    updateMarkerAndHour(e.clientX, true);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || activePointerRef.current !== e.pointerId) return;
    updateMarkerAndHour(e.clientX, true);
  };

  const finishDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || activePointerRef.current !== e.pointerId) return;
    draggingRef.current = false;
    activePointerRef.current = null;
    setScrubbing(false);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release failures.
    }
  };

  const selectedCount = peakHours[selectedHour] ?? 0;

  return (
    <div className="v3-hrs-wrap" ref={wrapRef} data-testid="peak-hours-scrub">
      <div
        ref={tipRef}
        className={`v3-hrs-tip${scrubbing ? ' is-active' : ''}`}
        aria-hidden="true"
        data-testid="peak-hours-tooltip"
      >
        <bdi className="num">{formatHourRange(selectedHour)}</bdi> ·{' '}
        <b className="num">{selectedCount}</b> {t(locale, 'queueOps.ofTickets')}
      </div>
      <div
        ref={markerRef}
        className={`v3-hrs-marker${scrubbing ? ' is-active' : ''}`}
        aria-hidden="true"
        data-testid="peak-hours-marker"
      />
      <div
        ref={chartRef}
        className="hrs"
        dir="ltr"
        role="group"
        aria-label={t(locale, 'queueOps.peakLabel')}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
      >
        {visibleHours.map(({ hour: h, count }, idx) => {
          const ratio = count > 0 ? Math.max(0.05, count / peakMax) : 0.02;
          const labelStep = visibleHours.length <= 12 ? 2 : 3;
          const showLabel = idx % labelStep === 0;
          return (
            <button
              key={h}
              type="button"
              aria-pressed={h === selectedHour}
              aria-label={`${formatHourRange(h)}: ${count}`}
              onClick={() => {
                if (h !== selectedHour) {
                  triggerHaptic('tick', hapticsEnabled);
                  onSelectHour(h);
                }
              }}
            >
              <span className="v3-hrs-track">
                <i
                  className={growOnMount ? 'v3-bar-grow-y' : undefined}
                  style={
                    {
                      ['--bar-scale' as string]: String(ratio),
                      ['--bar-i' as string]: String(idx),
                      opacity: count > 0 ? 1 : 0.35,
                    } as React.CSSProperties
                  }
                />
              </span>
              <small className="num">{showLabel ? formatHourShort(h) : ''}</small>
            </button>
          );
        })}
      </div>
    </div>
  );
}
