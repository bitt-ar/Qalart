'use client';

import { useState, type ReactNode } from 'react';
import { resolveSafeImageUrl } from '@/lib/images';

/**
 * Renders an uploaded product photo as a full-bleed cover overlay over its
 * fallback artwork (`children`). Falls back cleanly on invalid paths or image
 * load errors without retry loops or layout shift.
 */
export function ItemPhoto({
  imagePath,
  children,
}: {
  imagePath: string | null | undefined;
  children: ReactNode;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const src = resolveSafeImageUrl(imagePath);

  if (!src || failedSrc === src) {
    return <>{children}</>;
  }

  return (
    <>
      {children}
      <img
        src={src}
        alt=""
        className="q-item-photo"
        draggable={false}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onDragStart={(e) => e.preventDefault()}
        onError={() => setFailedSrc(src)}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          borderRadius: 'inherit',
          display: 'block',
          pointerEvents: 'none',
          userSelect: 'none',
          WebkitUserSelect: 'none',
          WebkitTouchCallout: 'none',
          zIndex: 0,
        }}
      />
    </>
  );
}
