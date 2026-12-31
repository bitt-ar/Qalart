'use client';

import { useEffect } from 'react';

const MIN_KEYBOARD_PX = 120;

/**
 * Android draws the keyboard over the page. This lifts the page's save bar and
 * list above it (`--kb`) and keeps the focused field in view. Sheets move themselves.
 */
export function useKeyboardInset(): void {
  useEffect(() => {
    const vv = typeof window === 'undefined' ? null : window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    let shown = 0;

    const update = () => {
      const field = document.activeElement as HTMLElement | null;
      const typing = Boolean(field?.matches('input, textarea, [contenteditable]'));
      const gap = vv.scale > 1.01 ? 0 : Math.round(window.innerHeight - vv.height);
      const next = typing && gap > MIN_KEYBOARD_PX && !field?.closest('.ov') ? gap : 0;
      if (next === shown) return;
      shown = next;
      root.style.setProperty('--kb', `${next}px`);
      root.classList.toggle('kb-open', next > 0);
      if (next > 0) requestAnimationFrame(() => field?.scrollIntoView?.({ block: 'nearest' }));
    };

    vv.addEventListener('resize', update);
    document.addEventListener('focusin', update);
    return () => {
      vv.removeEventListener('resize', update);
      document.removeEventListener('focusin', update);
      root.classList.remove('kb-open');
      root.style.removeProperty('--kb');
    };
  }, []);
}
