'use client';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true',
  );
}

/**
 * Traps Tab / Shift+Tab inside `container` and restores focus to the opener on cleanup.
 */
export function attachFocusTrap(container: HTMLElement): () => void {
  const prevFocused =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;

  const focusables = getFocusableElements(container);
  if (focusables.length > 0 && !container.contains(document.activeElement)) {
    focusables[0]!.focus({ preventScroll: true });
  } else if (!container.contains(document.activeElement)) {
    container.focus({ preventScroll: true });
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Tab') return;
    const items = getFocusableElements(container);
    if (items.length === 0) {
      e.preventDefault();
      container.focus({ preventScroll: true });
      return;
    }
    const first = items[0]!;
    const last = items[items.length - 1]!;
    const active = document.activeElement;

    if (e.shiftKey) {
      if (active === first || !container.contains(active)) {
        e.preventDefault();
        last.focus({ preventScroll: true });
      }
    } else if (active === last || !container.contains(active)) {
      e.preventDefault();
      first.focus({ preventScroll: true });
    }
  };

  container.addEventListener('keydown', onKeyDown);
  return () => {
    container.removeEventListener('keydown', onKeyDown);
    if (prevFocused && prevFocused.isConnected) {
      prevFocused.focus({ preventScroll: true });
    }
  };
}
