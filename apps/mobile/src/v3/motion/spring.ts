export interface SpringConfig {
  stiffness: number;
  damping: number;
  mass?: number;
  precision?: number;
}

export interface SpringState {
  value: number;
  velocity: number;
}

export const SPRING_SHEET: SpringConfig = {
  stiffness: 380,
  damping: 36,
  mass: 1,
  precision: 0.5,
};

export const SPRING_SNAP: SpringConfig = {
  stiffness: 420,
  damping: 38,
  mass: 1,
  precision: 0.002,
};

export const SPRING_PIXELS: SpringConfig = {
  stiffness: 420,
  damping: 38,
  mass: 1,
  precision: 0.4,
};

export const RUBBER_BAND_FACTOR = 0.28;
export const DRAG_SLOP_PX = 6;
export const SWIPE_COMMIT_RATIO = 0.35;
export const SWIPE_COMMIT_VELOCITY = 0.5; // px/ms

export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Applies elastic resistance beyond [min, max] using factor (default 0.28).
 */
export function rubberBand(
  value: number,
  min: number,
  max: number,
  factor = RUBBER_BAND_FACTOR,
): number {
  if (value < min) return min + (value - min) * factor;
  if (value > max) return max + (value - max) * factor;
  return value;
}

/**
 * Single-sided resistance helper (e.g. pulling a sheet upward past 0).
 */
export function rubberBandDelta(delta: number, factor = RUBBER_BAND_FACTOR): number {
  return delta * factor;
}

/**
 * Reading-direction sign: +1 for LTR, -1 for RTL.
 */
export function rtlSign(isRtl: boolean): 1 | -1 {
  return isRtl ? -1 : 1;
}

/**
 * Converts a horizontal screen delta (rawDx) into a start-to-end logical delta.
 * Positive means moving towards the inline end (right in LTR, left in RTL).
 */
export function startToEndDelta(rawDx: number, isRtl: boolean): number {
  return isRtl ? -rawDx : rawDx;
}

/**
 * Converts a horizontal screen delta (rawDx) into carousel slide-index delta.
 * Dragging towards inline start advances to the next slide (+progress).
 */
export function carouselProgressDelta(
  rawDx: number,
  width: number,
  isRtl: boolean,
): number {
  if (width <= 0) return 0;
  return (isRtl ? rawDx : -rawDx) / width;
}

/**
 * Locks gesture direction after crossing slop threshold.
 */
export function resolveAxisLock(
  dx: number,
  dy: number,
  slop = DRAG_SLOP_PX,
  xBias = 1,
): 'x' | 'y' | null {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax < slop && ay < slop) return null;
  return ax >= ay * xBias ? 'x' : 'y';
}

/**
 * Decides whether a released drag commits based on position OR velocity.
 * - Strong flick opposite to commit direction cancels (unless nearly complete).
 * - Past ratio (default 35%) commits.
 * - Velocity >= minVelocity (default 0.5 px/ms) in commit direction commits.
 */
export function shouldCommit(
  distance: number,
  totalDistance: number,
  velocity: number,
  ratio = SWIPE_COMMIT_RATIO,
  minVelocity = SWIPE_COMMIT_VELOCITY,
): boolean {
  if (totalDistance <= 0) return false;
  if (velocity <= -minVelocity && distance < totalDistance * 0.85) {
    return false;
  }
  if (distance >= totalDistance * ratio) return true;
  if (velocity >= minVelocity && distance > 0) return true;
  return false;
}

/**
 * Decides target slide index for a carousel release based on fractional
 * progress and velocity (slides/ms).
 */
export function resolveCarouselTarget(
  progress: number,
  startIndex: number,
  count: number,
  velocitySlidesPerMs: number,
  ratio = SWIPE_COMMIT_RATIO,
  velocityThreshold = 0.0012,
): number {
  if (count <= 0) return 0;
  const maxIndex = count - 1;
  const clamped = clamp(progress, 0, maxIndex);
  const delta = clamped - startIndex;

  if (Math.abs(velocitySlidesPerMs) >= velocityThreshold) {
    const dir = velocitySlidesPerMs > 0 ? 1 : -1;
    const base = dir > 0 ? Math.floor(clamped) : Math.ceil(clamped);
    const projected = base + (Math.abs(clamped - base) > 0.02 ? dir : 0);
    // Ensure a crisp flick from startIndex moves by at least 1 slide in flick direction
    if (projected === startIndex && Math.abs(delta) < 0.8) {
      return clamp(startIndex + dir, 0, maxIndex);
    }
    return clamp(projected, 0, maxIndex);
  }

  if (delta >= ratio) return clamp(Math.ceil(clamped), 0, maxIndex);
  if (delta <= -ratio) return clamp(Math.floor(clamped), 0, maxIndex);
  return clamp(Math.round(clamped), 0, maxIndex);
}

interface VelocitySample {
  position: number;
  time: number;
}

const VELOCITY_WINDOW_MS = 100;
const VELOCITY_IDLE_CUTOFF_MS = 80;

/**
 * Rolling-window pointer velocity tracker (returns units/ms).
 */
export class VelocityTracker {
  private samples: VelocitySample[] = [];

  reset(position?: number, time = nowMs()): void {
    this.samples.length = 0;
    if (position !== undefined) {
      this.samples.push({ position, time });
    }
  }

  add(position: number, time = nowMs()): void {
    const cutoff = time - VELOCITY_WINDOW_MS;
    while (this.samples.length > 0 && this.samples[0]!.time < cutoff) {
      this.samples.shift();
    }
    const last = this.samples[this.samples.length - 1];
    if (last && time <= last.time) {
      last.position = position;
      return;
    }
    this.samples.push({ position, time });
    if (this.samples.length > 24) {
      this.samples.shift();
    }
  }

  getVelocity(now = nowMs()): number {
    if (this.samples.length < 2) return 0;
    const latest = this.samples[this.samples.length - 1]!;
    if (now - latest.time > VELOCITY_IDLE_CUTOFF_MS) return 0;

    // Weighted average favoring the most recent span
    const first = this.samples[0]!;
    const totalDt = latest.time - first.time;
    if (totalDt <= 0) return 0;
    const overall = (latest.position - first.position) / totalDt;

    const prev = this.samples[this.samples.length - 2]!;
    const lastDt = latest.time - prev.time;
    if (lastDt <= 0) return overall;
    const recent = (latest.position - prev.position) / lastDt;

    return overall * 0.4 + recent * 0.6;
  }
}

export function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/**
 * Advances a damped harmonic oscillator toward `target` over `dtMs` using
 * sub-stepped semi-implicit Euler integration for stability at any FPS.
 */
export function stepSpring(
  state: SpringState,
  target: number,
  config: SpringConfig,
  dtMs: number,
): { state: SpringState; settled: boolean } {
  const mass = config.mass ?? 1;
  const precision = config.precision ?? 0.5;
  const clampedDtSec = Math.min(Math.max(dtMs, 0), 32) / 1000;
  const subSteps = Math.max(1, Math.ceil(clampedDtSec / 0.002));
  const step = clampedDtSec / subSteps;

  let value = state.value;
  let velocity = state.velocity;

  for (let i = 0; i < subSteps; i += 1) {
    const displacement = value - target;
    const springForce = -config.stiffness * displacement;
    const dampingForce = -config.damping * velocity;
    const accel = (springForce + dampingForce) / mass;
    velocity += accel * step;
    value += velocity * step;
  }

  // Velocity threshold in units/sec scaled gently with precision
  const velThreshold = Math.max(precision * 4, 0.05);
  if (Math.abs(value - target) <= precision && Math.abs(velocity) <= velThreshold) {
    return {
      state: { value: target, velocity: 0 },
      settled: true,
    };
  }

  return {
    state: { value, velocity },
    settled: false,
  };
}

export interface SpringAnimationHandle {
  stop: () => void;
  isRunning: () => boolean;
  getState: () => SpringState;
}

/**
 * Drives a spring animation with `requestAnimationFrame`.
 * Velocity is passed in units/ms (matching VelocityTracker) and converted internally.
 */
export function animateSpring(options: {
  from: number;
  to: number;
  velocityPerMs?: number;
  config?: SpringConfig;
  reducedMotion?: boolean;
  onUpdate: (value: number) => void;
  onComplete?: () => void;
}): SpringAnimationHandle {
  const config = options.config ?? SPRING_PIXELS;
  let state: SpringState = {
    value: options.from,
    velocity: (options.velocityPerMs ?? 0) * 1000,
  };
  let running = true;
  let rafId: number | null = null;
  let lastTime = nowMs();

  if (options.reducedMotion || typeof requestAnimationFrame === 'undefined') {
    options.onUpdate(options.to);
    state = { value: options.to, velocity: 0 };
    running = false;
    options.onComplete?.();
    return {
      stop: () => {
        running = false;
      },
      isRunning: () => false,
      getState: () => state,
    };
  }

  const tick = (time: number) => {
    if (!running) return;
    const dt = time - lastTime;
    lastTime = time;
    const res = stepSpring(state, options.to, config, dt);
    state = res.state;
    options.onUpdate(state.value);
    if (res.settled) {
      running = false;
      rafId = null;
      options.onComplete?.();
      return;
    }
    rafId = requestAnimationFrame(tick);
  };

  rafId = requestAnimationFrame(tick);

  return {
    stop: () => {
      running = false;
      if (rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    },
    isRunning: () => running,
    getState: () => ({
      value: state.value,
      velocity: state.velocity / 1000,
    }),
  };
}

/**
 * Linearly interpolates two #RRGGBB hex colors.
 */
export function mixHexColor(a: string, b: string, t: number): string {
  const p = clamp(t, 0, 1);
  if (p <= 0) return a;
  if (p >= 1) return b;

  const parse = (hex: string): [number, number, number] => {
    const clean = hex.replace('#', '');
    const full =
      clean.length === 3
        ? clean
            .split('')
            .map((ch) => ch + ch)
            .join('')
        : clean;
    const n = parseInt(full, 16);
    if (Number.isNaN(n)) return [0, 0, 0];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };

  const [r1, g1, b1] = parse(a);
  const [r2, g2, b2] = parse(b);
  const r = Math.round(lerp(r1, r2, p));
  const g = Math.round(lerp(g1, g2, p));
  const bl = Math.round(lerp(b1, b2, p));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${bl.toString(16).padStart(2, '0')}`;
}
