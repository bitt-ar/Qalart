import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { launchConfettiRain } from '@/lib/celebrate';

describe('launchConfettiRain', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '';
    if (typeof document.body.animate !== 'function') {
      Object.defineProperty(document.body, 'animate', { configurable: true, value: vi.fn() });
    }
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('rains confetti over the app and cleans up after itself', () => {
    launchConfettiRain();
    expect(document.querySelectorAll('.fx-rain .fx-bit svg path')).toHaveLength(36);
    vi.advanceTimersByTime(3000);
    expect(document.querySelector('.fx-rain')).toBeNull();
  });
});
