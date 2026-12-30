export type HapticKind = 'tick' | 'commit' | 'warn';

const PATTERNS: Record<HapticKind, number | number[]> = {
  tick: 10,
  commit: 25,
  warn: [30, 40, 30],
};

/**
 * Fires a subtle haptic pulse via `navigator.vibrate`, respecting the user's
 * vibration setting and failing silently when unsupported.
 */
export function triggerHaptic(kind: HapticKind, enabled = true): boolean {
  if (!enabled) return false;
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return false;
  }
  try {
    return navigator.vibrate(PATTERNS[kind]);
  } catch {
    return false;
  }
}
