import { useEffect, useMemo, useRef, type MouseEvent, type PointerEvent } from 'react';

const HOLD_MS = 480;

/**
 * One element, two gestures: a tap and a long press. `bind(tap, hold)` gives the handlers of one
 * element; a moved finger is neither, and the click after a hold is swallowed.
 */
export function useTapHold() {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const held = useRef(false);

  const api = useMemo(() => {
    const clear = () => {
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
    };
    const bind = (tap: () => void, hold?: () => void) => ({
      onPointerDown: (e: PointerEvent) => {
        held.current = false;
        start.current = { x: e.clientX, y: e.clientY };
        clear();
        if (!hold) return;
        timer.current = setTimeout(() => {
          timer.current = null;
          held.current = true;
          hold();
        }, HOLD_MS);
      },
      onPointerMove: (e: PointerEvent) => {
        const s = start.current;
        if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 8) clear();
      },
      onPointerUp: clear,
      onPointerCancel: clear,
      onPointerLeave: clear,
      onContextMenu: (e: MouseEvent) => {
        if (!hold) return;
        e.preventDefault();
        clear();
        if (held.current) return;
        held.current = true;
        hold();
      },
      onClick: () => {
        if (held.current) {
          held.current = false;
          return;
        }
        tap();
      },
    });
    return { bind, clear };
  }, []);

  useEffect(() => api.clear, [api]);
  return api.bind;
}
