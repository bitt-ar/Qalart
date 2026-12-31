'use client';

import { useState } from 'react';
import type {
  ButtonHTMLAttributes,
  ComponentPropsWithRef,
  CSSProperties,
  ReactNode,
} from 'react';
import type { SurfaceKey } from '../motion/Stage';
import { Icon, type IconName } from './Icon';

export interface IconButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'children'> {
  icon: IconName;
  ariaLabel: string;
  active?: boolean;
  hiddenSlot?: boolean;
  filled?: boolean;
}

export function IconButton({
  icon,
  ariaLabel,
  active = false,
  hiddenSlot = false,
  filled = false,
  className = '',
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      className={`ib${active ? ' on' : ''}${hiddenSlot ? ' no' : ''}${className ? ` ${className}` : ''}`}
      aria-label={ariaLabel}
      {...rest}
    >
      <Icon name={icon} filled={filled} />
    </button>
  );
}

export type ButtonVariant = 'p' | 's' | 'd' | 'g' | 'sm' | 'q' | 'gg' | 'gs';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  icon?: IconName;
  children: ReactNode;
}

export function Button({
  variant = 'p',
  icon,
  className = '',
  type = 'button',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`bt ${variant}${className ? ` ${className}` : ''}`}
      {...rest}
    >
      {icon && <Icon name={icon} />}
      <span>{children}</span>
    </button>
  );
}

export interface RowProps {
  icon?: IconName;
  leading?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  end?: ReactNode;
  danger?: boolean;
  showChevron?: boolean;
  onClick?: () => void;
  flipKey?: string;
  className?: string;
  ariaLabel?: string;
  testId?: string;
}

export function Row({
  icon,
  leading,
  title,
  subtitle,
  end,
  danger = false,
  showChevron,
  onClick,
  flipKey,
  className = '',
  ariaLabel,
  testId,
}: RowProps) {
  const chevron = showChevron ?? Boolean(onClick);
  const content = (
    <>
      {leading ??
        (icon ? (
          <span className="ri">
            <Icon name={icon} />
          </span>
        ) : null)}
      <span className="rt">
        <b>{title}</b>
        {subtitle ? <small>{subtitle}</small> : null}
      </span>
      {end !== undefined ? <span className="re">{end}</span> : null}
      {chevron ? <Icon name="fw" /> : null}
    </>
  );

  const cls = `rw${danger ? ' dg' : ''}${className ? ` ${className}` : ''}`;

  if (onClick) {
    return (
      <button
        type="button"
        className={cls}
        onClick={onClick}
        aria-label={ariaLabel}
        data-flip={flipKey}
        data-testid={testId}
      >
        {content}
      </button>
    );
  }

  return (
    <div className={cls} data-flip={flipKey} data-testid={testId}>
      {content}
    </div>
  );
}

export interface SectionProps {
  title: ReactNode;
  end?: ReactNode;
  className?: string;
}

export function Section({ title, end, className = '' }: SectionProps) {
  return (
    <div className={`sec${className ? ` ${className}` : ''}`}>
      <h2>{title}</h2>
      {end}
    </div>
  );
}

export type PillVariant = 'default' | 'act' | 'ok' | 'wr';

export interface PillProps {
  variant?: PillVariant;
  icon?: IconName;
  className?: string;
  children: ReactNode;
}

export function Pill({ variant = 'default', icon, className = '', children }: PillProps) {
  const vCls = variant === 'default' ? '' : ` ${variant}`;
  return (
    <span className={`pi${vCls}${className ? ` ${className}` : ''}`}>
      {icon && <Icon name={icon} />}
      {children}
    </span>
  );
}

export interface CutProps {
  src?: string;
  alt?: string;
  plate?: boolean;
  sharedId?: string;
  className?: string;
  style?: CSSProperties;
  /** Uploaded photo with its background: drawn as the framed square card. */
  framed?: boolean;
  /** Library picture shown when `src` cannot load. */
  fallbackSrc?: string;
}

export function Cut({
  src,
  alt = '',
  plate = false,
  sharedId,
  className = '',
  style,
  framed = false,
  fallbackSrc,
}: CutProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [failedFallback, setFailedFallback] = useState<string | null>(null);
  if (!src) return null;
  if (failedSrc === src) {
    const fb = fallbackSrc && fallbackSrc !== src ? fallbackSrc : null;
    if (!fb || failedFallback === fb) return null;
    return (
      <img
        src={fb}
        alt={alt}
        className={`cut${plate ? ' plate' : ''}${className ? ` ${className}` : ''}`}
        data-shared={sharedId}
        style={style}
        draggable={false}
        onError={() => setFailedFallback(fb)}
      />
    );
  }
  const cls = `cut${plate ? ' plate' : ''}${framed ? ' v3-own-crop' : ''}${className ? ` ${className}` : ''}`;
  return (
    <img
      src={src}
      alt={alt}
      className={cls}
      data-shared={sharedId}
      style={style}
      draggable={false}
      onError={() => setFailedSrc(src)}
    />
  );
}

export interface EmptyProps {
  title: ReactNode;
  body?: ReactNode;
  imageSrc?: string;
  imageFramed?: boolean;
  imageFallbackSrc?: string;
  action?: ReactNode;
  className?: string;
}

export function Empty({
  title,
  body,
  imageSrc,
  imageFramed,
  imageFallbackSrc,
  action,
  className = '',
}: EmptyProps) {
  return (
    <div className={`emp${className ? ` ${className}` : ''}`}>
      {imageSrc ? (
        <Cut src={imageSrc} framed={imageFramed} fallbackSrc={imageFallbackSrc} />
      ) : null}
      <h2>{title}</h2>
      <p>{body}</p>
      {action}
    </div>
  );
}

export interface PageProps {
  title: ReactNode;
  subtitle?: ReactNode;
  colorKey?: SurfaceKey | 't';
  backLabel?: string;
  onBack?: () => void;
  right?: ReactNode;
  headerImageSrc?: string;
  headerExtra?: ReactNode;
  footer?: ReactNode;
  className?: string;
  /** For pages that are dragged away themselves: ref and pointer handlers of the page element. */
  rootProps?: ComponentPropsWithRef<'div'>;
  children: ReactNode;
}

export function Page({
  title,
  subtitle,
  colorKey = 't',
  backLabel,
  onBack,
  right,
  headerImageSrc,
  headerExtra,
  footer,
  className = '',
  rootProps,
  children,
}: PageProps) {
  return (
    <div {...rootProps} className={`vw pg k-${colorKey}${className ? ` ${className}` : ''}`}>
      <header className={`ph2${headerImageSrc ? ' im' : ''}`}>
        <div className="ph2r">
          {onBack && backLabel ? (
            <IconButton icon="bk" ariaLabel={backLabel} onClick={onBack} />
          ) : (
            <span />
          )}
          <span />
          {right}
        </div>
        <h1>{title}</h1>
        {subtitle ? <p>{subtitle}</p> : null}
        {headerImageSrc ? <Cut src={headerImageSrc} /> : null}
        {headerExtra}
      </header>
      <div className="scroll pb">{children}</div>
      {footer ? <div className="foot">{footer}</div> : null}
    </div>
  );
}

export interface HeaderProps {
  left?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  right?: ReactNode;
  onTitleClick?: () => void;
  titleAriaLabel?: string;
  className?: string;
}

export function Header({
  left,
  title,
  subtitle,
  right,
  onTitleClick,
  titleAriaLabel,
  className = '',
}: HeaderProps) {
  return (
    <header className={`hd${className ? ` ${className}` : ''}`}>
      {left}
      {onTitleClick ? (
        <button type="button" className="tt" onClick={onTitleClick} aria-label={titleAriaLabel}>
          <b>{title}</b>
          {subtitle ? <small>{subtitle}</small> : null}
        </button>
      ) : (
        <div className="tt">
          <b>{title}</b>
          {subtitle ? <small>{subtitle}</small> : null}
        </div>
      )}
      {right ? <span className="hr">{right}</span> : null}
    </header>
  );
}

export interface SkeletonProps {
  lines?: number;
  variant?: 'list' | 'stage' | 'card';
  className?: string;
}

export function Skeleton({
  lines = 4,
  variant = 'list',
  className = '',
}: SkeletonProps) {
  if (variant === 'stage') {
    return (
      <div className={`v3-skel v3-skel-stage${className ? ` ${className}` : ''}`} aria-hidden="true">
        <div className="v3-skel-block v3-skel-hero-num" />
        <div className="v3-skel-block v3-skel-hero-pic" />
        <div className="v3-skel-block v3-skel-hero-title" />
        <div className="v3-skel-block v3-skel-hero-cta" />
      </div>
    );
  }
  if (variant === 'card') {
    return (
      <div className={`v3-skel v3-skel-card${className ? ` ${className}` : ''}`} aria-hidden="true">
        <div className="v3-skel-block v3-skel-line lg" />
        <div className="v3-skel-block v3-skel-line sm" />
        <div className="v3-skel-block v3-skel-line md" />
      </div>
    );
  }
  return (
    <div className={`v3-skel v3-skel-list${className ? ` ${className}` : ''}`} aria-hidden="true">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="v3-skel-row">
          <div className="v3-skel-block v3-skel-avatar" />
          <div className="v3-skel-col">
            <div className="v3-skel-block v3-skel-line md" />
            <div className="v3-skel-block v3-skel-line sm" />
          </div>
        </div>
      ))}
    </div>
  );
}
