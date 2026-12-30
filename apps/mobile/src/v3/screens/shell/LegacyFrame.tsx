'use client';

import type { CSSProperties, ReactNode } from 'react';

export interface LegacyFrameProps {
  hasHeader?: boolean;
  hasNav?: boolean;
  className?: string;
  children: ReactNode;
}

/**
 * Hosts unported screens outside `.v3` so they retain their exact legacy
 * `qalart-design.css` look while fitting cleanly inside the v3 shell column.
 */
export function LegacyFrame({
  hasHeader = false,
  hasNav = false,
  className = '',
  children,
}: LegacyFrameProps) {
  const style: CSSProperties = {
    position: 'relative',
    width: '100%',
    height: '100%',
    overflowY: 'auto',
    overflowX: 'hidden',
    paddingTop: hasHeader ? 'calc(env(safe-area-inset-top, 0px) + 64px)' : undefined,
    paddingBottom: hasNav ? 'calc(max(12px, env(safe-area-inset-bottom, 0px) + 10px) + 78px)' : undefined,
    boxSizing: 'border-box',
  };

  return (
    <div
      className={`q-legacy-frame${hasHeader ? ' has-v3-hd' : ''}${hasNav ? ' has-v3-nav' : ''}${className ? ` ${className}` : ''}`}
      style={style}
    >
      {children}
    </div>
  );
}
