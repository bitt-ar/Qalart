import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { celebrateServed } from '@/lib/celebrate';

describe('celebrateServed (1:1 qalart-app.html stamp & confetti)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '';
    if (typeof document.body.animate !== 'function') {
      Object.defineProperty(document.body, 'animate', {
        configurable: true,
        value: vi.fn(),
      });
    }
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('mounts .fx-stamp with ticket code and .fx-rain confetti bits, then cleans up', () => {
    const anchor = document.createElement('div');
    anchor.getBoundingClientRect = () =>
      ({
        left: 20,
        top: 100,
        right: 360,
        bottom: 260,
        width: 340,
        height: 160,
        x: 20,
        y: 100,
        toJSON: () => ({}),
      }) as DOMRect;
    document.body.appendChild(anchor);

    celebrateServed(anchor, '#A04', 'Served');

    const stamp = document.querySelector('.fx-stamp');
    const rain = document.querySelector('.fx-rain');
    expect(stamp).toBeTruthy();
    expect(stamp?.textContent).toContain('Served');
    expect(stamp?.textContent).toContain('#A04');
    expect(rain).toBeTruthy();
    expect(rain?.querySelectorAll('.fx-bit').length).toBe(36);

    vi.advanceTimersByTime(3000);
    expect(document.querySelector('.fx-stamp')).toBeNull();
    expect(document.querySelector('.fx-rain')).toBeNull();
  });

  it('applies is-long, is-dark, RTL mirroring, and vertical centering on compact Guest cards', () => {
    const root = document.createElement('div');
    root.className = 'q-root q-dark';
    root.setAttribute('dir', 'rtl');
    document.body.appendChild(root);

    const compactCard = document.createElement('div');
    compactCard.getBoundingClientRect = () =>
      ({
        left: 20,
        top: 200,
        right: 360,
        bottom: 320,
        width: 340,
        height: 120,
        x: 20,
        y: 200,
        toJSON: () => ({}),
      }) as DOMRect;
    root.appendChild(compactCard);

    celebrateServed(compactCard, '#004', 'Completed');

    const stamp = document.querySelector('.fx-stamp') as HTMLDivElement | null;
    expect(stamp).toBeTruthy();
    expect(stamp?.classList.contains('is-long')).toBe(true);
    expect(stamp?.classList.contains('is-dark')).toBe(true);
    expect(stamp?.style.left).toBe('108px');
    expect(stamp?.style.top).toBe('260px');
    expect(stamp?.textContent).toContain('✓ Completed');
    expect(stamp?.textContent).toContain('#004');
  });
});
