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
import { clamp, startToEndDelta } from '../motion/spring';
import { Icon, type IconName } from './Icon';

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
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const isRtlRef = useRef(false);
  const draggedRef = useRef(false);
  const [dragChecked, setDragChecked] = useState<boolean | null>(null);

  const drag = usePointerDrag({
    axis: 'x',
    slop: 4,
    enabled: !disabled,
    onPress: () => {
      isRtlRef.current = detectRtl(btnRef.current);
      draggedRef.current = false;
      setDragChecked(null);
    },
    onMove: (state) => {
      const logical = startToEndDelta(state.dx, isRtlRef.current);
      if (Math.abs(logical) > 6) {
        setDragChecked(logical > 0);
      }
    },
    onEnd: (state) => {
      if (!state.started) return;
      const logical = startToEndDelta(state.dx, isRtlRef.current);
      setDragChecked(null);
      if (state.cancelled) return;
      if (Math.abs(logical) >= 10) {
        draggedRef.current = true;
        const next = logical > 0;
        if (next !== checked) {
          triggerHaptic('tick', hapticsEnabled);
          onChange(next);
        }
      }
    },
  });

  const displayChecked = dragChecked ?? checked;

  return (
    <button
      ref={btnRef}
      type="button"
      className={`rw tg${className ? ` ${className}` : ''}`}
      role="switch"
      aria-checked={displayChecked}
      disabled={disabled}
      onPointerDown={drag.onPointerDown}
      onClickCapture={drag.onClickCapture}
      onClick={() => {
        if (disabled) return;
        if (draggedRef.current) {
          draggedRef.current = false;
          return;
        }
        triggerHaptic('tick', hapticsEnabled);
        onChange(!checked);
      }}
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
  const lastDragIdxRef = useRef(activeIdx);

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
  }, [activeIdx, items.length, movePillTo]);

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined' || !wrapRef.current) return;
    const ro = new ResizeObserver(() => movePillTo(activeIdx, true));
    ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, [activeIdx, movePillTo]);

  const pickByClientX = (clientX: number): number => {
    let bestIdx = activeIdx;
    let bestDist = Infinity;
    for (let i = 0; i < items.length; i += 1) {
      const btn = btnRefs.current[i];
      if (!btn) continue;
      const r = btn.getBoundingClientRect();
      const center = r.left + r.width / 2;
      const dist = Math.abs(clientX - center);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    return clamp(bestIdx, 0, Math.max(0, items.length - 1));
  };

  const drag = usePointerDrag({
    axis: 'x',
    slop: 4,
    onPress: () => {
      lastDragIdxRef.current = activeIdx;
    },
    onMove: (state) => {
      const idx = pickByClientX(state.startX + state.dx);
      if (idx !== lastDragIdxRef.current) {
        lastDragIdxRef.current = idx;
        movePillTo(idx, false);
        triggerHaptic('tick', hapticsEnabled);
      }
    },
    onEnd: (state) => {
      if (!state.started || state.cancelled) {
        movePillTo(activeIdx, false);
        return;
      }
      const idx = lastDragIdxRef.current;
      const item = items[idx];
      if (item && item.id !== activeId) {
        onChange(item.id);
      } else {
        movePillTo(activeIdx, false);
      }
    },
  });

  return (
    <div
      ref={wrapRef}
      className={`seg v3-seg${className ? ` ${className}` : ''}`}
      role="group"
      aria-label={ariaLabel}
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
