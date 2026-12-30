'use client';

import type { LocaleCode } from '@qalart/shared';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { OverlayRootContext } from '@/v3/motion';
import { useV3RootProps } from '../entry/v3Scope';
import './guest.css';

/** Guest sheets render in their own top `.v3` layer above both app shells. */
export function GuestSheetPortal({
  locale,
  children,
}: {
  locale: LocaleCode;
  children: ReactNode;
}) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const { className, dir, lang } = useV3RootProps(locale, 'v3-guest-overlay');

  useEffect(() => {
    setHost(document.body);
  }, []);

  if (!host) return null;

  return createPortal(
    <div className={className} dir={dir} lang={lang}>
      <div className="v3-guest-col">
        <OverlayRootContext.Provider value={null}>{children}</OverlayRootContext.Provider>
      </div>
    </div>,
    host,
  );
}
