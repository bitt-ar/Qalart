import { describe, expect, it, vi } from 'vitest';
import {
  SPRING_SHEET,
  SPRING_SNAP,
  VelocityTracker,
  carouselProgressDelta,
  mixHexColor,
  resolveAxisLock,
  resolveCarouselTarget,
  rtlSign,
  rubberBand,
  rubberBandDelta,
  shouldCommit,
  startToEndDelta,
  stepSpring,
  triggerHaptic,
} from '@/v3/motion';

describe('v3 spring & physics math', () => {
  it('converges spring state to target without overshoot instability', () => {
    let state = { value: 0, velocity: 0 };
    let settled = false;
    for (let i = 0; i < 120; i += 1) {
      const res = stepSpring(state, 100, SPRING_SHEET, 16);
      state = res.state;
      if (res.settled) {
        settled = true;
        break;
      }
    }
    expect(settled).toBe(true);
    expect(state.value).toBe(100);
    expect(state.velocity).toBe(0);
  });

  it('clamps huge frame drops to remain numerically stable', () => {
    const res = stepSpring({ value: 0, velocity: 0 }, 1, SPRING_SNAP, 2000);
    expect(Number.isFinite(res.state.value)).toBe(true);
    expect(res.state.value).toBeGreaterThan(0);
    expect(res.state.value).toBeLessThan(2);
  });

  it('applies exact 0.28 rubber-band resistance beyond bounds', () => {
    expect(rubberBand(50, 0, 100)).toBe(50);
    expect(rubberBand(-100, 0, 100)).toBeCloseTo(-28, 5);
    expect(rubberBand(200, 0, 100)).toBeCloseTo(128, 5);
    expect(rubberBandDelta(-50)).toBeCloseTo(-14, 5);
  });

  it('resolves axis lock after crossing slop', () => {
    expect(resolveAxisLock(2, 3, 6)).toBeNull();
    expect(resolveAxisLock(10, 4, 6)).toBe('x');
    expect(resolveAxisLock(4, 12, 6)).toBe('y');
  });

  it('tracks velocity smoothly and resets after idle cutoff', () => {
    const tracker = new VelocityTracker();
    tracker.reset(0, 0);
    tracker.add(20, 20);
    tracker.add(50, 40);
    const v = tracker.getVelocity(50);
    expect(v).toBeGreaterThan(1);
    expect(tracker.getVelocity(200)).toBe(0);
  });

  it('commits based on 35% distance OR 0.5 px/ms flick velocity', () => {
    // Slow release at 20% -> snap back
    expect(shouldCommit(20, 100, 0.1)).toBe(false);
    // Slow release at 60% -> commit
    expect(shouldCommit(60, 100, 0.05)).toBe(true);
    // Fast flick at 15% -> commit
    expect(shouldCommit(15, 100, 0.7)).toBe(true);
    // Strong flick back at 60% -> cancel
    expect(shouldCommit(60, 100, -0.8)).toBe(false);
  });

  it('resolves carousel target for slow drags, flicks, and bounds', () => {
    // Slow drag < 35% returns to start
    expect(resolveCarouselTarget(0.25, 0, 7, 0)).toBe(0);
    // Slow drag > 35% advances
    expect(resolveCarouselTarget(0.42, 0, 7, 0)).toBe(1);
    // Fast flick from 0.1 advances to 1
    expect(resolveCarouselTarget(0.1, 0, 7, 0.0025)).toBe(1);
    // Clamped at ends
    expect(resolveCarouselTarget(-0.3, 0, 7, -0.003)).toBe(0);
    expect(resolveCarouselTarget(6.4, 6, 7, 0.003)).toBe(6);
  });

  it('mirrors horizontal deltas accurately between LTR and RTL', () => {
    expect(rtlSign(false)).toBe(1);
    expect(rtlSign(true)).toBe(-1);

    // Dragging right (+80px): start->end in LTR, end->start in RTL
    expect(startToEndDelta(80, false)).toBe(80);
    expect(startToEndDelta(80, true)).toBe(-80);

    // Dragging left (-195px on 390px wide): +0.5 slide in LTR, -0.5 slide in RTL
    expect(carouselProgressDelta(-195, 390, false)).toBeCloseTo(0.5, 5);
    expect(carouselProgressDelta(-195, 390, true)).toBeCloseTo(-0.5, 5);
  });

  it('interpolates surface hex colors smoothly', () => {
    expect(mixHexColor('#000000', '#ffffff', 0)).toBe('#000000');
    expect(mixHexColor('#000000', '#ffffff', 1)).toBe('#ffffff');
    expect(mixHexColor('#000000', '#ffffff', 0.5)).toBe('#808080');
  });

  it('respects haptics enabled flag and calls navigator.vibrate patterns', () => {
    const vibrate = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      value: vibrate,
    });

    expect(triggerHaptic('tick', false)).toBe(false);
    expect(vibrate).not.toHaveBeenCalled();

    expect(triggerHaptic('tick', true)).toBe(true);
    expect(vibrate).toHaveBeenCalledWith(10);

    triggerHaptic('commit', true);
    expect(vibrate).toHaveBeenCalledWith(25);

    triggerHaptic('warn', true);
    expect(vibrate).toHaveBeenCalledWith([30, 40, 30]);
  });
});
