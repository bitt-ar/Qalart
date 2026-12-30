/**
 * Sheets and quick menus must lie above the tab bar and be measured against the whole
 * phone, wherever they are declared. The shell marks one `.v3` layer with
 * `data-v3-overlay-root`; without it (lab, tests) overlays render in place.
 */
export function getOverlayRoot(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return document.querySelector<HTMLElement>('[data-v3-overlay-root]');
}
