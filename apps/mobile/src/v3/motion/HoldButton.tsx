'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { triggerHaptic } from './haptics';
import { prefersReducedMotion } from './reducedMotion';
import { clamp, nowMs } from './spring';

export interface HoldButtonProps {
  label: string;
  hint: string;
  onConfirm: () => void | Promise<unknown>;
  durationMs?: number;
  drainMs?: number;
  ariaLabel?: string;
  endSlot?: ReactNode;
  disabled?: boolean;
  hapticsEnabled?: boolean;
  className?: string;
}

export function HoldButton({
  label,
  hint,
  onConfirm,
  durationMs = 750,
  drainMs = 180,
  ariaLabel,
  endSlot,
  disabled = false,
  hapticsEnabled = true,
  className = '',
}: HoldButtonProps) {
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const fillRef = useRef<HTMLElement | null>(null);
  const rectRef = useRef<DOMRect | null>(null);
  const rafRef = useRef<number | null>(null);
  const tipTimerRef = useRef<number | null>(null);
  const progressRef = useRef(0);
  const modeRef = useRef<'idle' | 'holding' | 'draining' | 'pending'>('idle');
  const startTimeRef = useRef(0);
  const startProgressRef = useRef(0);
  const pointerIdRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const [holding, setHolding] = useState(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [tipActive, setTipActive] = useState(false);

  const stopRaf = useCallback(() => {
    if (rafRef.current !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const writeFill = useCallback((p: number) => {
    progressRef.current = p;
    if (fillRef.current) {
      fillRef.current.style.transform = `scaleX(${p.toFixed(4)})`;
    }
  }, []);

  const triggerTip = useCallback(() => {
    if (prefersReducedMotion()) return;
    setTipActive(false);
    if (tipTimerRef.current !== null) window.clearTimeout(tipTimerRef.current);
    // Restart animation on next tick
    window.requestAnimationFrame(() => {
      setTipActive(true);
      tipTimerRef.current = window.setTimeout(() => {
        setTipActive(false);
        tipTimerRef.current = null;
      }, 900);
    });
  }, []);

  const startDrain = useCallback(
    (showTip: boolean) => {
      stopRaf();
      pointerIdRef.current = null;
      setHolding(false);
      modeRef.current = 'draining';
      const from = progressRef.current;
      if (showTip) triggerTip();

      if (from <= 0 || prefersReducedMotion() || typeof requestAnimationFrame === 'undefined') {
        writeFill(0);
        modeRef.current = 'idle';
        return;
      }

      startProgressRef.current = from;
      startTimeRef.current = nowMs();
      const totalDrain = Math.max(60, drainMs * from);

      const tick = (t: number) => {
        const elapsed = t - startTimeRef.current;
        const next = clamp(from * (1 - elapsed / totalDrain), 0, 1);
        writeFill(next);
        if (next <= 0.001) {
          writeFill(0);
          modeRef.current = 'idle';
          rafRef.current = null;
          return;
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [drainMs, stopRaf, triggerTip, writeFill],
  );

  const commit = useCallback(() => {
    stopRaf();
    pointerIdRef.current = null;
    setHolding(false);
    setFailed(false);
    writeFill(1);
    modeRef.current = 'idle';
    triggerHaptic('commit', hapticsEnabled);

    const result = onConfirm();
    if (result && typeof (result as PromiseLike<unknown>).then === 'function') {
      modeRef.current = 'pending';
      setPending(true);
      Promise.resolve(result).then(
        () => {
          if (!mountedRef.current) return;
          setPending(false);
          modeRef.current = 'idle';
          startDrain(false);
        },
        () => {
          if (!mountedRef.current) return;
          setPending(false);
          setFailed(true);
          triggerHaptic('warn', hapticsEnabled);
          startDrain(true);
        },
      );
      return;
    }

    if (fillRef.current) {
      startDrain(false);
    }
  }, [hapticsEnabled, onConfirm, startDrain, stopRaf, writeFill]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopRaf();
      if (tipTimerRef.current !== null) window.clearTimeout(tipTimerRef.current);
    };
  }, [stopRaf]);

  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();

    stopRaf();
    pointerIdRef.current = e.pointerId;
    rectRef.current = e.currentTarget.getBoundingClientRect();
    setHolding(true);
    setTipActive(false);
    modeRef.current = 'holding';
    triggerHaptic('tick', hapticsEnabled);

    const existing = progressRef.current;
    startProgressRef.current = existing;
    startTimeRef.current = nowMs();
    const effectiveDuration = Math.max(120, durationMs * (1 - existing));

    const tick = (t: number) => {
      if (modeRef.current !== 'holding') return;
      const elapsed = t - startTimeRef.current;
      const next = clamp(existing + (1 - existing) * (elapsed / effectiveDuration), 0, 1);
      writeFill(next);
      if (next >= 1) {
        commit();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (modeRef.current !== 'holding' || e.pointerId !== pointerIdRef.current) return;
    const rect = rectRef.current;
    if (!rect) return;
    const slop = 10;
    const outOfBounds =
      e.clientX < rect.left - slop ||
      e.clientX > rect.right + slop ||
      e.clientY < rect.top - slop ||
      e.clientY > rect.bottom + slop;
    if (outOfBounds) {
      startDrain(true);
    }
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (modeRef.current !== 'holding' || e.pointerId !== pointerIdRef.current) return;
    startDrain(progressRef.current < 0.99);
  };

  const onPointerCancel = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (modeRef.current !== 'holding' || e.pointerId !== pointerIdRef.current) return;
    startDrain(false);
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      commit();
    }
  };

  return (
    <button
      ref={btnRef}
      type="button"
      disabled={disabled}
      aria-label={ariaLabel ?? `${label}, ${hint}`}
      aria-pressed={holding}
      aria-busy={pending ? true : undefined}
      className={`hold v3-hold${holding ? ' is-holding' : ''}${failed ? ' is-failed' : ''}${tipActive ? ' tip' : ''}${className ? ` ${className}` : ''}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse' && modeRef.current === 'holding') {
          startDrain(true);
        }
      }}
      onKeyDown={onKeyDown}
    >
      <i ref={fillRef} aria-hidden="true" style={{ transform: 'scaleX(0)' }} />
      <span>
        <b>{label}</b>
        <small>{hint}</small>
      </span>
      {endSlot}
    </button>
  );
}
