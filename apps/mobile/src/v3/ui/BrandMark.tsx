import type { CSSProperties } from 'react';
import './brand-mark.css';

export type BrandMarkState = 'idle' | 'progress' | 'loading' | 'success';

export interface BrandMarkProps {
  state?: BrandMarkState;
  /** Pull progress from 0 to 1, used when `state === 'progress'`. */
  progress?: number;
  /** Rendered width and height in CSS pixels. */
  size?: number;
  /** Optional foreground colour for the arms (defaults to #FFF3DF). */
  color?: string;
  /** Optional accent colour for the stepped-out Q tail (defaults to #FF5A26). */
  accentColor?: string;
  /** Accessible label when `decorative` is false. */
  ariaLabel?: string;
  /** When true, hides the mark from assistive technology. */
  decorative?: boolean;
  className?: string;
  style?: CSSProperties;
}

const ARM_PATHS = [
  'M244.0 361.0L244.0 363.0',
  'M161.3 326.7L154.5 333.5',
  'M127.0 244.0L109.8 244.0',
  'M161.3 161.3L143.7 143.7',
  'M244.0 127.0L244.0 94.6',
  'M326.7 161.3L355.0 133.0',
  'M361.0 244.0L408.6 244.0',
  'M326.7 326.7L401.0 401.0',
] as const;

const TAIL_STUB_OFFSET = 53;
const DIM_OPACITY = 0.22;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function armOpacity(index: number, state: BrandMarkState, progress: number): number | undefined {
  if (state !== 'progress') return undefined;
  const slice = 1 / ARM_PATHS.length;
  const local = clamp01((progress - index * slice) / slice);
  return Number((DIM_OPACITY + (1 - DIM_OPACITY) * local).toFixed(3));
}

export function BrandMark({
  state = 'idle',
  progress = 0,
  size = 48,
  color,
  accentColor,
  ariaLabel = 'Qalart',
  decorative = false,
  className,
  style,
}: BrandMarkProps) {
  const clamped = clamp01(progress);
  const tailExtend = state === 'progress' ? clamp01((clamped - 0.875) / 0.125) : 1;
  const tailDashOffset =
    state === 'progress' ? Number((TAIL_STUB_OFFSET * (1 - tailExtend)).toFixed(2)) : undefined;
  const tailStroke =
    state === 'progress'
      ? clamped >= 0.92
        ? 'var(--bm-accent, #FF5A26)'
        : 'var(--bm-fg, #FFF3DF)'
      : undefined;

  const mergedStyle: CSSProperties = {
    width: size,
    height: size,
    ...style,
    ...(color ? ({ '--bm-fg': color } as CSSProperties) : {}),
    ...(accentColor ? ({ '--bm-accent': accentColor } as CSSProperties) : {}),
  };

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      width={size}
      height={size}
      className={className ? `v3-brand-mark ${className}` : 'v3-brand-mark'}
      data-state={state}
      data-progress={state === 'progress' ? clamped.toFixed(3) : undefined}
      style={mergedStyle}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : ariaLabel}
      aria-hidden={decorative ? true : undefined}
    >
      {ARM_PATHS.map((d, index) => {
        const isTail = index === ARM_PATHS.length - 1;
        const opacity = armOpacity(index, state, clamped);
        const pathStyle: CSSProperties | undefined =
          state === 'progress'
            ? {
                opacity,
                ...(isTail
                  ? {
                      strokeDashoffset: tailDashOffset,
                      stroke: tailStroke,
                    }
                  : {}),
              }
            : undefined;
        return (
          <path
            key={index}
            d={d}
            className={isTail ? `bm-arm bm-a${index} bm-tail` : `bm-arm bm-a${index}`}
            style={pathStyle}
          />
        );
      })}
    </svg>
  );
}
