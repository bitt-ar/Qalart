'use client';

import { useState, type ReactNode } from 'react';
import { resolveSafeImageUrl } from '@/lib/images';

/**
 * An uploaded product photo in the place of its library picture (`children`): a rounded crop that
 * never covers the name. Bad paths and load errors fall back to the library picture.
 */
export function ItemPhoto({
  imagePath,
  framed = true,
  children,
}: {
  imagePath: string | null | undefined;
  framed?: boolean;
  children: ReactNode;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const src = resolveSafeImageUrl(imagePath);

  if (!src || failedSrc === src) {
    return <>{children}</>;
  }

  return (
    <img
      src={src}
      alt=""
      className={`cut${framed ? ' v3-own-crop' : ''}`}
      draggable={false}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onDragStart={(e) => e.preventDefault()}
      onError={() => setFailedSrc(src)}
    />
  );
}
