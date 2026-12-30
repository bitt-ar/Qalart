'use client';

import { useRef, useState, type ReactNode } from 'react';
import { detectRtl, triggerHaptic, usePointerDrag, startToEndDelta } from '@/v3/motion';
import { Icon, type IconName } from '@/v3/ui';

export interface V3SwitchRowProps {
  id?: string;
  testId?: string;
  ariaLabel: string;
  icon?: IconName;
  label: ReactNode;
  subtitle?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  hapticsEnabled?: boolean;
  onChange: (checked: boolean) => void;
}

/**
 * Draggable & tappable switch row (RTL-aware) supporting `id`, `data-testid`,
 * and crisp `aria-label` so screen readers and tests don't include long hints.
 */
export function V3SwitchRow({
  id,
  testId,
  ariaLabel,
  icon,
  label,
  subtitle,
  checked,
  disabled = false,
  hapticsEnabled = true,
  onChange,
}: V3SwitchRowProps) {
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
      id={id}
      type="button"
      className="rw tg"
      role="switch"
      aria-label={ariaLabel}
      aria-checked={displayChecked}
      data-testid={testId}
      data-no-back=""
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
