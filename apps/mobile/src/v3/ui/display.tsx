'use client';

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { prefersReducedMotion } from '../motion/reducedMotion';

export interface DigitsProps {
  value: string | number;
  variant?: 'dg' | 'gh' | 'hrd';
  textureUrl?: string;
  rolling?: boolean;
  sharedId?: string;
  className?: string;
  style?: CSSProperties;
}

/**
 * Photo-filled monumental digits (`.dg` / `.gh`) with optional per-digit roll animation
 * (420 ms, 40 ms stagger per digit).
 */
export function Digits({
  value,
  variant = 'dg',
  textureUrl,
  rolling = true,
  sharedId,
  className = '',
  style,
}: DigitsProps) {
  const str = String(value);
  const prevRef = useRef(str);
  const dirRef = useRef<1 | -1>(1);

  if (prevRef.current !== str) {
    const a = Number(prevRef.current);
    const b = Number(str);
    dirRef.current = !Number.isNaN(a) && !Number.isNaN(b) && b < a ? -1 : 1;
    prevRef.current = str;
  }

  const mergedStyle: CSSProperties = {
    ...(textureUrl ? { backgroundImage: `url("${textureUrl}")` } : null),
    ...style,
  };

  if (!rolling) {
    return (
      <b
        className={`num ${variant}${className ? ` ${className}` : ''}`}
        data-shared={sharedId}
        style={mergedStyle}
      >
        {str}
      </b>
    );
  }

  return (
    <b
      className={`num ${variant} v3-digits${className ? ` ${className}` : ''}`}
      data-shared={sharedId}
      style={{ ...mergedStyle, ['--n' as string]: Array.from(str).length }}
    >
      {Array.from(str).map((ch, i) => (
        <span
          key={`${i}-${ch}`}
          className={`v3-digit-slot${dirRef.current < 0 ? ' is-down' : ' is-up'}`}
          style={{ animationDelay: `${i * 40}ms`, ['--i' as string]: i }}
        >
          {ch}
        </span>
      ))}
    </b>
  );
}

export interface CountUpProps {
  value: number;
  currency?: string;
  durationMs?: number;
  maximumFractionDigits?: number;
  size?: 'default' | 'lg' | 'xl';
  className?: string;
}

/**
 * Animated money/total counter (700 ms ease-out).
 */
export function CountUp({
  value,
  currency,
  durationMs = 700,
  maximumFractionDigits = 2,
  size = 'default',
  className = '',
}: CountUpProps) {
  const [display, setDisplay] = useState(value);
  const currentRef = useRef(value);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const from = currentRef.current;
    const to = value;
    if (from === to) return;

    if (prefersReducedMotion() || typeof requestAnimationFrame === 'undefined') {
      currentRef.current = to;
      setDisplay(to);
      return;
    }

    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - t, 3);
      const val = from + (to - from) * eased;
      currentRef.current = val;
      setDisplay(val);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
        currentRef.current = to;
        setDisplay(to);
      }
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [durationMs, value]);

  const formatted = display.toLocaleString('en', { maximumFractionDigits });
  const sizeCls = size === 'default' ? '' : ` ${size}`;

  return (
    <bdi className={`mny${sizeCls}${className ? ` ${className}` : ''}`}>
      <span className="num">{formatted}</span>
      {currency ? <> <small>{currency}</small></> : null}
    </bdi>
  );
}
