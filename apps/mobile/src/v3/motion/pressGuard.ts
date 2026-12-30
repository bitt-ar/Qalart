/**
 * A layer that opens while the finger is still down (long press, press-and-slide menu)
 * must not receive the click produced by lifting that same finger: the click lands on
 * whatever the layer has just put under it (e.g. "delete" in the ticket sheet).
 *
 * `belongsToOpeningPress(openedAt)` is true for a click whose press began before the layer opened.
 */
let lastPressAt = 0;

if (typeof window !== 'undefined') {
  window.addEventListener(
    'pointerdown',
    () => {
      lastPressAt = performance.now();
    },
    { capture: true, passive: true },
  );
}

export function pressClock(): number {
  return typeof performance === 'undefined' ? 0 : performance.now();
}

export function belongsToOpeningPress(openedAt: number, clickDetail: number): boolean {
  // Keyboard and assistive-technology clicks have detail 0 and are always intentional.
  return clickDetail > 0 && lastPressAt > 0 && lastPressAt <= openedAt;
}
