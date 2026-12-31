'use client';

import { ImeInput, type ImeInputProps } from '@/lib/input-utils';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { triggerHaptic } from '../motion/haptics';
import { detectRtl, usePointerDrag } from '../motion/pointer';
import { clamp, lerp, startToEndDelta } from '../motion/spring';
import { Icon, type IconName } from './Icon';

/**
 * Switch gesture: the thumb follows the finger between its ends; release decides by
 * flick velocity, else by position. A press that barely moved stays a tap.
 */
export function useSwitchDrag({
  checked,
  onChange,
  disabled,
  hapticsEnabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled: boolean;
  hapticsEnabled: boolean;
}) {
  const ref = useRef<HTMLButtonElement | null>(null);
  const geo = useRef({ rtl: false, travel: 20, at: 0, moved: 0, tap: false });
  const [dragChecked, setDragChecked] = useState<boolean | null>(null);

  const place = (dx: number) => {
    const g = geo.current;
    g.moved = Math.max(g.moved, Math.abs(dx));
    g.at = clamp((checked ? g.travel : 0) + startToEndDelta(dx, g.rtl), 0, g.travel);
    const btn = ref.current;
    if (!btn) return;
    btn.dataset.drag = '';
    btn.querySelector<HTMLElement>('.sw')?.style.setProperty('--v3-thumb', `${4 + g.at}px`);
    setDragChecked(g.at > g.travel / 2);
  };

  const release = () => {
    const btn = ref.current;
    if (btn) {
      delete btn.dataset.drag;
      btn.querySelector<HTMLElement>('.sw')?.style.removeProperty('--v3-thumb');
    }
    setDragChecked(null);
  };

  const drag = usePointerDrag({
    axis: 'x',
    slop: 4,
    enabled: !disabled,
    onPress: (e) => {
      const sw = e.currentTarget.querySelector<HTMLElement>('.sw');
      ref.current = e.currentTarget as HTMLButtonElement;
      geo.current = {
        rtl: detectRtl(e.currentTarget),
        // The thumb is 4px inside the track on every side.
        travel: sw && sw.offsetWidth > 0 ? sw.offsetWidth - sw.offsetHeight : 20,
        at: 0,
        moved: 0,
        tap: false,
      };
    },
    onMove: (state) => place(state.dx),
    onEnd: (state) => {
      if (!state.started) return;
      place(state.dx);
      const g = geo.current;
      release();
      if (state.cancelled) return;
      if (g.moved < 6) {
        g.tap = true;
        return;
      }
      const v = startToEndDelta(state.vx, g.rtl);
      const next = Math.abs(v) >= 0.3 ? v > 0 : g.at > g.travel / 2;
      if (next !== checked) {
        triggerHaptic('tick', hapticsEnabled);
        onChange(next);
      }
    },
  });

  return {
    checked: dragChecked ?? checked,
    onPointerDown: drag.onPointerDown,
    onClickCapture: (e: React.MouseEvent<HTMLElement>) => {
      if (!geo.current.tap) drag.onClickCapture(e);
    },
    onClick: () => {
      if (disabled) return;
      geo.current.tap = false;
      triggerHaptic('tick', hapticsEnabled);
      onChange(!checked);
    },
  };
}

/**
 * Drag for a highlight pill over a row of buttons: its centre follows the finger,
 * its width blends between neighbours, and release reports the nearest button.
 */
export function usePillDrag({
  pillRef,
  buttons,
  onRelease,
  onCancel,
  xBias,
  hapticsEnabled = true,
}: {
  pillRef: { current: HTMLSpanElement | null };
  buttons: () => Array<HTMLButtonElement | null | undefined>;
  onRelease: (index: number) => void;
  onCancel: () => void;
  xBias?: number;
  hapticsEnabled?: boolean;
}) {
  const g = useRef<{ wrap: HTMLElement | null; grab: number; hot: number }>({ wrap: null, grab: 0, hot: -1 });

  const place = (x: number, y: number) => {
    const { wrap, grab } = g.current;
    const pill = pillRef.current;
    if (!wrap || !pill) return;
    const rect = wrap.getBoundingClientRect();
    const all = buttons().flatMap((el, i) =>
      el
        ? [{ i, el, c: el.offsetLeft + el.offsetWidth / 2, w: el.offsetWidth, top: el.offsetTop, h: el.offsetHeight }]
        : [],
    );
    if (all.length === 0) return;
    const px = x + grab - rect.left - wrap.clientLeft + wrap.scrollLeft;
    const py = y - rect.top - wrap.clientTop;
    // A wrapped control has more than one row: stay on the row nearest the finger.
    const near = all.reduce((a, b) => (Math.abs(b.top + b.h / 2 - py) < Math.abs(a.top + a.h / 2 - py) ? b : a));
    const row = all.filter((b) => Math.abs(b.top - near.top) < 2).sort((a, b) => a.c - b.c);
    const c = clamp(px, row[0]!.c, row[row.length - 1]!.c);
    const right = row.findIndex((b) => b.c >= c);
    const hi = row[right]!;
    const lo = row[right - 1] ?? hi;
    const t = hi.c > lo.c ? (c - lo.c) / (hi.c - lo.c) : 0;
    const w = lerp(lo.w, hi.w, t);
    pill.style.transition = 'none';
    pill.style.width = `${w}px`;
    pill.style.height = `${near.h}px`;
    pill.style.transform = `translate3d(${(c - w / 2).toFixed(2)}px, ${near.top}px, 0)`;
    pill.style.opacity = '1';

    const hot = t > 0.5 ? hi : lo;
    wrap.dataset.drag = '';
    all.forEach((b) => b.el.toggleAttribute('data-hot', b === hot));
    if (g.current.hot >= 0 && g.current.hot !== hot.i) triggerHaptic('tick', hapticsEnabled);
    g.current.hot = hot.i;
  };

  return usePointerDrag({
    axis: 'x',
    slop: 4,
    xBias,
    onPress: (e) => {
      const pill = pillRef.current;
      const r = pill?.getBoundingClientRect();
      // Grabbing the pill keeps it where it is under the finger; elsewhere it centres on the finger.
      const held =
        r && r.width > 0 && pill!.style.opacity === '1' && e.clientX >= r.left && e.clientX <= r.right;
      g.current = { wrap: e.currentTarget, grab: held ? r.left + r.width / 2 - e.clientX : 0, hot: -1 };
    },
    onMove: (state) => place(state.startX + state.dx, state.startY + state.dy),
    onEnd: (state) => {
      if (!state.started) return;
      if (!state.cancelled) place(state.startX + state.dx, state.startY + state.dy);
      const { wrap, hot } = g.current;
      if (pillRef.current) pillRef.current.style.transition = '';
      if (wrap) delete wrap.dataset.drag;
      buttons().forEach((el) => el?.removeAttribute('data-hot'));
      if (state.cancelled || hot < 0) onCancel();
      else onRelease(hot);
    },
  });
}

export interface ToggleProps {
  label: ReactNode;
  subtitle?: ReactNode;
  icon?: IconName;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  hapticsEnabled?: boolean;
  className?: string;
}

/**
 * Switch row with draggable thumb (RTL-aware) and tap support.
 */
export function Toggle({
  label,
  subtitle,
  icon,
  checked,
  onChange,
  disabled = false,
  hapticsEnabled = true,
  className = '',
}: ToggleProps) {
  const sw = useSwitchDrag({ checked, onChange, disabled, hapticsEnabled });

  return (
    <button
      type="button"
      className={`rw tg${className ? ` ${className}` : ''}`}
      role="switch"
      aria-checked={sw.checked}
      data-no-back=""
      disabled={disabled}
      onPointerDown={sw.onPointerDown}
      onClickCapture={sw.onClickCapture}
      onClick={sw.onClick}
    >
      {icon ? (
        <span className="ri">
          <Icon name={icon} />
        </span>
      ) : null}
      <span className="rt">
        <b>{label}</b>
        {subtitle ? <small>{subtitle}</small> : null}
      </span>
      <i className="sw" aria-hidden="true" />
    </button>
  );
}

export interface FieldProps extends Omit<ImeInputProps, 'aria-label'> {
  label?: string;
  ariaLabel?: string;
  end?: ReactNode;
  codeStyle?: boolean;
  className?: string;
}

/**
 * Form input built on the existing Arabic/CJK IME-safe `ImeInput`.
 */
export function Field({
  label,
  ariaLabel,
  placeholder,
  end,
  codeStyle = false,
  className = '',
  dir,
  ...rest
}: FieldProps) {
  return (
    <label className={`fd${codeStyle ? ' cdi' : ''}${className ? ` ${className}` : ''}`}>
      <span>{label ?? ''}</span>
      <ImeInput
        {...rest}
        dir={dir}
        placeholder={placeholder}
        aria-label={ariaLabel ?? label ?? placeholder ?? ''}
      />
      {end}
    </label>
  );
}

export interface ChipItem<T extends string = string> {
  id: T;
  label: ReactNode;
  count?: number;
}

export interface ChipsProps<T extends string = string> {
  items: Array<ChipItem<T>>;
  activeId: T;
  onChange: (id: T) => void;
  wrap?: boolean;
  ariaLabel?: string;
  className?: string;
}

/**
 * Horizontal chip strip with sliding active pill.
 */
export function Chips<T extends string = string>({
  items,
  activeId,
  onChange,
  wrap = false,
  ariaLabel,
  className = '',
}: ChipsProps<T>) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const pillRef = useRef<HTMLSpanElement | null>(null);
  const btnRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const syncPill = useCallback(() => {
    const container = wrapRef.current;
    const pill = pillRef.current;
    const active = btnRefs.current.get(activeId);
    if (!container || !pill || !active || wrap) return;
    pill.style.width = `${active.offsetWidth}px`;
    pill.style.height = `${active.offsetHeight}px`;
    pill.style.transform = `translate3d(${active.offsetLeft}px, ${active.offsetTop}px, 0)`;
    pill.style.opacity = '1';
  }, [activeId, wrap]);

  useLayoutEffect(() => {
    syncPill();
  }, [syncPill, items.length]);

  // A chosen chip that sits outside the row is brought in, wherever the choice came from.
  useEffect(() => {
    const row = wrapRef.current;
    const active = btnRefs.current.get(activeId);
    if (wrap || !row || !active || typeof row.scrollBy !== 'function') return;
    const r = row.getBoundingClientRect();
    const a = active.getBoundingClientRect();
    const edge = 16;
    const left =
      a.left < r.left + edge
        ? a.left - r.left - edge
        : a.right > r.right - edge
          ? a.right - r.right + edge
          : 0;
    if (left !== 0) row.scrollBy({ left, behavior: 'smooth' });
  }, [activeId, items.length, wrap]);

  useEffect(() => {
    if (wrap || typeof ResizeObserver === 'undefined' || !wrapRef.current) return;
    const ro = new ResizeObserver(syncPill);
    ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, [syncPill, wrap]);

  return (
    <div
      ref={wrapRef}
      className={`chs v3-chs${wrap ? ' wrap' : ''}${className ? ` ${className}` : ''}`}
      role="group"
      aria-label={ariaLabel}
      data-hscroll={wrap ? undefined : ''}
    >
      {!wrap && <span ref={pillRef} className="v3-chip-pill" aria-hidden="true" />}
      {items.map((item) => {
        const selected = item.id === activeId;
        return (
          <button
            key={item.id}
            ref={(node) => {
              if (node) btnRefs.current.set(item.id, node);
              else btnRefs.current.delete(item.id);
            }}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(item.id)}
          >
            {item.label}
            {item.count !== undefined ? <b className="num">{item.count}</b> : null}
          </button>
        );
      })}
    </div>
  );
}

export interface SegmentedItem<T extends string = string> {
  id: T;
  label: ReactNode;
}

export interface SegmentedProps<T extends string = string> {
  items: Array<SegmentedItem<T>>;
  activeId: T;
  onChange: (id: T) => void;
  ariaLabel?: string;
  hapticsEnabled?: boolean;
  className?: string;
}

/**
 * Segmented control whose highlight pill slides and can be dragged across options.
 */
export function Segmented<T extends string = string>({
  items,
  activeId,
  onChange,
  ariaLabel,
  hapticsEnabled = true,
  className = '',
}: SegmentedProps<T>) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const pillRef = useRef<HTMLSpanElement | null>(null);
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeIdx = Math.max(0, items.findIndex((i) => i.id === activeId));
  // Re-runs the pill placement after a drag, also when the value did not change.
  const [drops, setDrops] = useState(0);
  const movePillTo = useCallback((idx: number, instant = false) => {
    const pill = pillRef.current;
    const target = btnRefs.current[idx];
    if (!pill || !target) return;
    pill.style.transition = instant
      ? 'none'
      : 'transform 260ms cubic-bezier(.2,.9,.25,1), width 260ms cubic-bezier(.2,.9,.25,1)';
    pill.style.width = `${target.offsetWidth}px`;
    pill.style.height = `${target.offsetHeight}px`;
    pill.style.transform = `translate3d(${target.offsetLeft}px, ${target.offsetTop}px, 0)`;
    pill.style.opacity = '1';
  }, []);

  useLayoutEffect(() => {
    movePillTo(activeIdx, false);
  }, [activeIdx, items.length, movePillTo, drops]);

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined' || !wrapRef.current) return;
    const ro = new ResizeObserver(() => {
      if (wrapRef.current?.dataset.drag === undefined) movePillTo(activeIdx, true);
    });
    ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, [activeIdx, movePillTo]);

  const drag = usePillDrag({
    pillRef,
    buttons: () => btnRefs.current.slice(0, items.length),
    hapticsEnabled,
    onRelease: (idx) => {
      setDrops((n) => n + 1);
      const item = items[idx];
      if (item && item.id !== activeId) onChange(item.id);
    },
    onCancel: () => movePillTo(activeIdx, false),
  });

  return (
    <div
      ref={wrapRef}
      className={`seg v3-seg${className ? ` ${className}` : ''}`}
      role="group"
      aria-label={ariaLabel}
      data-no-back=""
      onPointerDown={drag.onPointerDown}
      onClickCapture={drag.onClickCapture}
    >
      <span ref={pillRef} className="v3-seg-pill" aria-hidden="true" />
      {items.map((item, i) => (
        <button
          key={item.id}
          ref={(node) => {
            btnRefs.current[i] = node;
          }}
          type="button"
          aria-pressed={item.id === activeId}
          onClick={() => onChange(item.id)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export interface StepperProps {
  value: number;
  min?: number;
  max?: number;
  onChange: (next: number) => void;
  decreaseLabel: string;
  increaseLabel: string;
  disabled?: boolean;
  hapticsEnabled?: boolean;
  className?: string;
}

/**
 * Rolling-number stepper with hold-to-repeat (after 400 ms, every 90 ms, tick each).
 */
export function Stepper({
  value,
  min = 0,
  max = 999,
  onChange,
  decreaseLabel,
  increaseLabel,
  disabled = false,
  hapticsEnabled = true,
  className = '',
}: StepperProps) {
  const prevRef = useRef(value);
  const dirRef = useRef<1 | -1>(1);
  if (prevRef.current !== value) {
    dirRef.current = value >= prevRef.current ? 1 : -1;
    prevRef.current = value;
  }

  const valueRef = useRef(value);
  valueRef.current = value;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const holdTimeoutRef = useRef<number | null>(null);
  const repeatTimeoutRef = useRef<number | null>(null);
  const repeatedRef = useRef(false);

  const stopRepeat = useCallback(() => {
    if (holdTimeoutRef.current !== null) {
      window.clearTimeout(holdTimeoutRef.current);
      holdTimeoutRef.current = null;
    }
    if (repeatTimeoutRef.current !== null) {
      window.clearTimeout(repeatTimeoutRef.current);
      repeatTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => stopRepeat, [stopRepeat]);

  const step = useCallback(
    (delta: 1 | -1) => {
      const next = clamp(valueRef.current + delta, min, max);
      if (next !== valueRef.current) {
        triggerHaptic('tick', hapticsEnabled);
        onChangeRef.current(next);
      }
    },
    [hapticsEnabled, max, min],
  );

  const startHold = (delta: 1 | -1) => {
    if (disabled) return;
    stopRepeat();
    repeatedRef.current = false;
    const repeat = () => {
      step(delta);
      repeatTimeoutRef.current = window.setTimeout(repeat, 90);
    };
    holdTimeoutRef.current = window.setTimeout(() => {
      repeatedRef.current = true;
      repeat();
    }, 400);
  };

  const canDec = !disabled && value > min;
  const canInc = !disabled && value < max;

  return (
    <span className={`stp v3-stp${className ? ` ${className}` : ''}`}>
      <button
        type="button"
        aria-label={decreaseLabel}
        disabled={!canDec}
        onPointerDown={() => startHold(-1)}
        onPointerUp={stopRepeat}
        onPointerCancel={stopRepeat}
        onPointerLeave={stopRepeat}
        onClick={() => {
          if (repeatedRef.current) {
            repeatedRef.current = false;
            return;
          }
          step(-1);
        }}
      >
        <Icon name="minus" />
      </button>
      <b className="num v3-stp-val">
        <span
          key={value}
          className={`v3-roll-num${dirRef.current >= 0 ? ' is-up' : ' is-down'}`}
        >
          {value}
        </span>
      </b>
      <button
        type="button"
        aria-label={increaseLabel}
        disabled={!canInc}
        onPointerDown={() => startHold(1)}
        onPointerUp={stopRepeat}
        onPointerCancel={stopRepeat}
        onPointerLeave={stopRepeat}
        onClick={() => {
          if (repeatedRef.current) {
            repeatedRef.current = false;
            return;
          }
          step(1);
        }}
      >
        <Icon name="plus" />
      </button>
    </span>
  );
}
