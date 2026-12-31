'use client';

import type { ReactNode } from 'react';
import { Icon, type IconName } from '@/v3/ui';
import { useSwitchDrag } from '../../ui/controls';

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
  const sw = useSwitchDrag({ checked, onChange, disabled, hapticsEnabled });

  return (
    <button
      id={id}
      type="button"
      className="rw tg"
      role="switch"
      aria-label={ariaLabel}
      aria-checked={sw.checked}
      data-testid={testId}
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
