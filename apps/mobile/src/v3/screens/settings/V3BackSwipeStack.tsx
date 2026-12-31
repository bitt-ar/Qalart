'use client';

import type { LocaleCode, ThemePalette } from '@qalart/shared';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { OverlayRootContext, PageStack, useLeave, type StackPageEntry } from '@/v3/motion';
import { buildV3FixedRootStyle, useV3RootClass } from '@/v3/screens/store/v3Root';
import './settings.css';

export interface V3BackSwipeHostProps {
  locale: LocaleCode;
  pages: StackPageEntry[];
  onPop: () => void;
  zIndex?: number;
  theme?: ThemePalette;
  isDark?: boolean;
  surfaceKey?: 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 't';
  id?: string;
  testId?: string;
  ariaLabel?: string;
  role?: 'dialog';
  ariaModal?: boolean;
  portalToQRoot?: boolean;
  extraClass?: string;
  /** Optional portal overlay rendered inside the same `.v3` theme host (e.g. Sheets). */
  overlay?: ReactNode;
}

/**
 * Full-screen `.v3` host backed by `PageStack` so every sub-page pushes from
 * the reading end and drags back 1:1 from the start edge (mirrored in Arabic,
 * interruptible mid-settle). Dragging back on the root page calls `onPop()`.
 */
export function V3BackSwipeHost({
  locale,
  pages,
  onPop,
  zIndex = 45,
  theme,
  isDark,
  surfaceKey = 't',
  id,
  testId,
  ariaLabel,
  role,
  ariaModal,
  portalToQRoot = false,
  extraClass = '',
  overlay,
}: V3BackSwipeHostProps) {
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const rootClass = useV3RootClass({
    theme,
    isDark,
    surfaceKey,
    extra: `v3-settings-host${pages.length === 1 ? ' is-last' : ''}${extraClass ? ` ${extraClass}` : ''}`,
  });
  const moveRef = useLeave<HTMLDivElement>('page', true);
  const [overlayHost, setOverlayHost] = useState<HTMLDivElement | null>(null);
  const [portalHost, setPortalHost] = useState<Element | null>(() =>
    portalToQRoot && typeof document !== 'undefined'
      ? document.querySelector('.q-root')
      : null,
  );

  useEffect(() => {
    if (portalToQRoot && !portalHost && typeof document !== 'undefined') {
      const rootEl = document.querySelector('.q-root');
      if (rootEl) setPortalHost(rootEl);
    }
  }, [portalHost, portalToQRoot]);

  const stackPages = useMemo<StackPageEntry[]>(
    () => [
      {
        key: '__v3_exit_backdrop__',
        render: () => <div className="v3-exit-layer" aria-hidden="true" />,
      },
      ...pages,
    ],
    [pages],
  );

  const node = (
    <div
      ref={moveRef}
      className={rootClass}
      dir={dir}
      lang={locale}
      id={id}
      data-testid={testId}
      role={role}
      aria-modal={ariaModal}
      aria-label={ariaLabel}
      style={buildV3FixedRootStyle(zIndex)}
    >
      <OverlayRootContext.Provider value={overlayHost}>
        <PageStack pages={stackPages} onPop={onPop} />
        <div
          ref={setOverlayHost}
          className="v3-local-overlay-root"
          data-v3-overlay-root=""
        />
        {overlay}
      </OverlayRootContext.Provider>
    </div>
  );

  return portalToQRoot && portalHost ? createPortal(node, portalHost) : node;
}
