import { useEffect } from 'react';
import type { QalartAlertsBridge } from './alerts';

type Rgba = [number, number, number, number];

function parseColor(value: string): Rgba | null {
  const srgb = value.startsWith('color(srgb');
  if (!srgb && !value.startsWith('rgb')) return null;
  const n = (value.slice(value.indexOf('(') + 1).match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map(Number);
  if (n.length < 3) return null;
  const k = srgb ? 1 : 1 / 255;
  return [n[0]! * k, n[1]! * k, n[2]! * k, n[3] ?? 1];
}

/** Colour a person sees at one point: every layer there, from the top one down to the first solid. */
function colorAt(x: number, y: number): Rgba | null {
  if (typeof document.elementsFromPoint !== 'function') return null;
  const seen: Rgba = [0, 0, 0, 0];
  for (const el of document.elementsFromPoint(x, y)) {
    const css = getComputedStyle(el);
    // A product surface paints its colour as a gradient; the plain colour is in --b.
    const raw = el.classList.contains('stg') ? css.getPropertyValue('--b').trim() : css.backgroundColor;
    const c = parseColor(raw) ?? parseHex(raw);
    if (!c || c[3] === 0) continue;
    const share = (1 - seen[3]) * c[3] * Number(css.opacity || 1);
    for (let i = 0; i < 3; i += 1) seen[i]! += c[i]! * share;
    seen[3] += share;
    if (seen[3] > 0.98) return seen;
  }
  return null;
}

function parseHex(value: string): Rgba | null {
  const m = /^#([\da-f]{6})$/i.exec(value);
  if (!m) return null;
  const v = Number.parseInt(m[1]!, 16);
  return [(v >> 16) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255, 1];
}

function isDark(points: Array<Rgba | null>): boolean | null {
  const known = points.filter((p): p is Rgba => p !== null);
  if (known.length === 0) return null;
  const lum = known.reduce((sum, [r, g, b]) => {
    const [lr, lg, lb] = [r, g, b].map((c) =>
      c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
    );
    return sum + 0.2126 * lr! + 0.7152 * lg! + 0.0722 * lb!;
  }, 0);
  // Below this, white icons have more contrast than black ones.
  return lum / known.length < 0.179;
}

/**
 * Keeps the clock, battery and bottom bar readable on whatever is really behind them: a page, a
 * product colour, a dimmed sheet. It looks at the screen instead of trusting the theme, because the
 * stage and the turn screen take the product's colour.
 */
export function useSystemBarContrast(
  bridge: QalartAlertsBridge,
  themeDark: boolean,
  forceDark: boolean,
): void {
  useEffect(() => {
    let last = '';
    let timer: number | null = null;
    let again = false;

    const look = (force = false) => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      // The tour darkens the page with the shadow of its spotlight, which no point on it reports.
      const dimmed = forceDark || document.querySelector('[data-dims-page]') !== null;
      const top = dimmed ? true : (isDark([colorAt(w * 0.12, 12), colorAt(w * 0.88, 12)]) ?? themeDark);
      const bottom = dimmed ? true : (isDark([colorAt(w * 0.3, h - 6), colorAt(w * 0.7, h - 6)]) ?? top);
      const next = `${top}|${bottom}`;
      if (!force && next === last) return;
      last = next;
      if (bottom === top) void bridge.setStatusBarStyle(top);
      else void bridge.setStatusBarStyle(top, bottom);
    };

    // Movement changes the page many times a second; look at most every 200 ms, and once more after
    // the last change so the final state always counts.
    const soon = () => {
      if (timer !== null) {
        again = true;
        return;
      }
      timer = window.setTimeout(() => {
        timer = null;
        look();
        if (again) {
          again = false;
          soon();
        }
      }, 200);
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        look(true);
        soon();
      }
    };

    look(true);
    // Colours fade in over up to half a second without touching the page's nodes.
    const late = window.setTimeout(() => look(), 700);
    const watch =
      typeof MutationObserver === 'undefined'
        ? null
        : new MutationObserver(soon);
    watch?.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'data-theme'],
    });
    document.addEventListener('transitionend', soon, true);
    document.addEventListener('animationend', soon, true);
    document.addEventListener('scroll', soon, true);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('resize', soon);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      window.clearTimeout(late);
      watch?.disconnect();
      document.removeEventListener('transitionend', soon, true);
      document.removeEventListener('animationend', soon, true);
      document.removeEventListener('scroll', soon, true);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('resize', soon);
    };
  }, [bridge, themeDark, forceDark]);
}
