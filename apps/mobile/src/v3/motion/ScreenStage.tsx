'use client';

import { Component, useCallback, useEffect, useRef, type ReactNode } from 'react';
import { canMove, copyOf, isOffScreen, setShellMoves } from './leave';
import { detectRtl, isInsideHorizontalScroller, usePointerDrag } from './pointer';
import { SPRING_SHEET, animateSpring, rtlSign, shouldCommit, startToEndDelta, type SpringAnimationHandle } from './spring';

export type StageDirection = 'tab' | 'forward' | 'back';

/** Tells its parent right before and right after React replaces the screen. */
class SwapWatch extends Component<{
  stageKey: string;
  before: (key: string) => void;
  after: () => void;
  children: ReactNode;
}> {
  getSnapshotBeforeUpdate(prev: { stageKey: string }): boolean {
    const swaps = prev.stageKey !== this.props.stageKey;
    if (swaps) this.props.before(prev.stageKey);
    return swaps;
  }

  componentDidUpdate(_prev: unknown, _state: unknown, swapped?: boolean): void {
    if (swapped) this.props.after();
  }

  render(): ReactNode {
    return this.props.children;
  }
}

interface Layer {
  key: string;
  el: HTMLDivElement;
  /** Language and width it was taken in. */
  taken: string;
}

function setting(el: Element): string {
  return `${el.querySelector('.v3')?.getAttribute('lang') ?? ''}|${window.innerWidth}`;
}
const themeOf = (el: Element) => Array.from(el.classList).filter((c) => c.startsWith('th-') || c === 'dk');

const PAGE = { duration: 340, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)' } as const;
/** How far the lower page trails behind, and how much it dims. */
const TRAIL = 0.3;
const DIM = 0.72;

export interface ScreenStageProps {
  stageKey: string;
  direction?: StageDirection;
  /** Given on pages that lie over another one: dragging from the reading start closes the page. */
  onSwipeBack?: () => void;
  children: ReactNode;
}

/**
 * Holds the current screen of the shell and moves whole screens: tabs rise, pages slide over the
 * one they came from and follow the finger back. The lower page is kept as a still copy.
 */
export function ScreenStage({ stageKey, direction = 'tab', onSwipeBack, children }: ScreenStageProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const underRef = useRef<HTMLDivElement | null>(null);
  const layersRef = useRef<Layer[]>([]);
  const topRef = useRef<HTMLDivElement | null>(null);
  const leftRef = useRef(false);
  const pressedRef = useRef(stageKey);
  const offsetRef = useRef(0);
  const animRef = useRef<SpringAnimationHandle | null>(null);
  const live = useRef({ stageKey, direction, onSwipeBack });
  live.current = { stageKey, direction, onSwipeBack };

  const pages = () => Array.from(stageRef.current?.children ?? []) as HTMLElement[];

  const photograph = (z: number): HTMLDivElement | null => {
    const stage = stageRef.current;
    if (!stage) return null;
    const box = stage.getBoundingClientRect();
    const { copy, settle } = copyOf(stage);
    copy.className = 'q-stage-copy v3-copy';
    copy.style.cssText = `position:absolute;left:${box.left}px;top:${box.top}px;width:${box.width}px;min-height:100dvh`;
    const el = document.createElement('div');
    el.className = 'q-stage-layer';
    el.style.zIndex = String(z);
    el.appendChild(copy);
    underRef.current?.appendChild(el);
    settle();
    return el;
  };

  /** A lower page follows a new theme; in another language or width a plain ground takes its place. */
  const refresh = useCallback(() => {
    const stage = stageRef.current;
    const root = stage?.querySelector('.v3');
    if (!stage || !root || layersRef.current.length === 0) return;
    const now = setting(stage);
    const theme = themeOf(root);
    layersRef.current.forEach((layer) => {
      if (layer.taken !== now) {
        layer.el.replaceChildren();
        return;
      }
      layer.el.querySelectorAll('.v3').forEach((el) => {
        el.classList.remove(...themeOf(el));
        el.classList.add(...theme);
      });
    });
  }, []);
  useEffect(refresh);
  // The colour choice changes the page itself, not this component.
  const watchedRef = useRef<{ root: Element; mo: MutationObserver } | null>(null);
  useEffect(() => {
    const root = stageRef.current?.querySelector('.v3') ?? null;
    if (!root || watchedRef.current?.root === root || typeof MutationObserver === 'undefined') return;
    watchedRef.current?.mo.disconnect();
    const mo = new MutationObserver(refresh);
    mo.observe(root, { attributes: true, attributeFilter: ['class'] });
    watchedRef.current = { root, mo };
  });
  useEffect(
    () => () => {
      watchedRef.current?.mo.disconnect();
      watchedRef.current = null;
    },
    [],
  );
  useEffect(() => {
    window.addEventListener('resize', refresh);
    return () => window.removeEventListener('resize', refresh);
  }, [refresh]);

  const before = useCallback((key: string) => {
    animRef.current?.stop();
    animRef.current = null;
    topRef.current = null;
    if (!canMove()) return;
    const { direction: dir } = live.current;
    // A page that was dragged away has already left.
    const stack = stageRef.current?.querySelector('.v3-stack-top');
    leftRef.current = Math.abs(offsetRef.current) > 2 || Boolean(stack && isOffScreen(stack));
    if (dir === 'forward') {
      const el = photograph(0);
      if (el && stageRef.current) layersRef.current.push({ key, el, taken: setting(stageRef.current) });
    } else if (dir === 'back' && !leftRef.current) {
      topRef.current = photograph(70);
    }
    setShellMoves(true);
  }, []);

  const after = useCallback(() => {
    setShellMoves(false);
    offsetRef.current = 0;
    pages().forEach((p) => { p.style.transform = ''; });
    const { direction: dir, stageKey: key } = live.current;
    const layers = layersRef.current;
    const drop = (list: Layer[]) => list.forEach((l) => l.el.remove());
    if (dir === 'tab') drop(layers.splice(0));
    else if (dir === 'back') {
      const at = layers.findIndex((l) => l.key === key);
      // Not among them: the page was never below this one, so what lies there stays there,
      // unless this is the first page and nothing can lie below it.
      if (at !== -1) drop(layers.splice(at));
      else if (!live.current.onSwipeBack) drop(layers.splice(0));
    }
    const stage = stageRef.current;
    if (!stage || !canMove()) return;
    if (dir === 'tab') {
      pages().forEach((p) => p.animate(
        [{ opacity: 0, transform: 'translate3d(0, 8px, 0) scale(.992)' }, { opacity: 1, transform: 'none' }],
        { duration: 340, easing: 'cubic-bezier(.22, 1, .36, 1)' },
      ));
      return;
    }
    if (dir === 'back' && leftRef.current) {
      leftRef.current = false;
      return;
    }
    const w = (pages()[0]?.getBoundingClientRect().width || window.innerWidth) * rtlSign(detectRtl(stage));
    const trail = `translate3d(${-TRAIL * w}px, 0, 0)`;
    const side = `translate3d(${w}px, 0, 0)`;
    if (dir === 'forward') {
      pages().forEach((p) => p.animate([{ transform: side }, { transform: 'none' }], PAGE));
      const under = layers[layers.length - 1]?.el;
      under?.animate([{ transform: 'none' }, { transform: trail }], PAGE);
      // Only the picture dims: its ground stays solid, so older pages do not shine through.
      under?.firstElementChild?.animate([{ opacity: 1 }, { opacity: DIM }], PAGE);
      return;
    }
    pages().forEach((p) => p.animate([{ transform: trail, opacity: DIM }, { transform: 'none', opacity: 1 }], PAGE));
    const top = topRef.current;
    topRef.current = null;
    if (!top) return;
    const slide = top.animate([{ transform: 'none' }, { transform: side }], { ...PAGE, fill: 'forwards' });
    const gone = () => top.remove();
    slide.finished.then(gone, gone);
    window.setTimeout(gone, 900);
  }, []);

  const follow = (x: number) => {
    offsetRef.current = x;
    const w = window.innerWidth || 390;
    const p = Math.min(1, Math.abs(x) / w);
    const sign = rtlSign(detectRtl(stageRef.current));
    pages().forEach((el) => { el.style.transform = x === 0 ? '' : `translate3d(${x.toFixed(2)}px, 0, 0)`; });
    const under = layersRef.current[layersRef.current.length - 1]?.el;
    if (under) {
      under.style.transform = x === 0 ? '' : `translate3d(${(-TRAIL * (1 - p) * w * sign).toFixed(2)}px, 0, 0)`;
      const picture = under.firstElementChild as HTMLElement | null;
      if (picture) picture.style.opacity = x === 0 ? '' : (DIM + (1 - DIM) * p).toFixed(3);
    }
  };

  const drag = usePointerDrag({
    axis: 'x',
    slop: 8,
    xBias: 1.25,
    enabled: Boolean(onSwipeBack),
    shouldStart: (e) => {
      const stage = stageRef.current;
      const target = e.target as HTMLElement | null;
      // Sheets are portalled out of the stage but their events still bubble here.
      if (!stage || !target || !stage.contains(target)) return false;
      if (target.closest('input, textarea, select, [data-no-back], .v3-stack[data-pops], .v3-slide-page')) return false;
      if (target.closest('.ov, .sheet, .mnu, .toast, [data-v3-overlay-root]')) return false;
      // Stages can be nested: the innermost page is the one under the finger.
      if (target.closest('[data-swipes]') !== stage) return false;
      if (isInsideHorizontalScroller(target, stage)) return false;
      const w = window.innerWidth;
      const x = detectRtl(stage) ? w - e.clientX : e.clientX;
      return x <= w * 0.45;
    },
    onPress: () => {
      pressedRef.current = live.current.stageKey;
      animRef.current?.stop();
    },
    onMove: (s) => {
      if (pressedRef.current !== live.current.stageKey) return;
      const rtl = detectRtl(stageRef.current);
      follow(startToEndDelta(s.dx, rtl) > 0 ? s.dx : 0);
    },
    onEnd: (s) => {
      if (pressedRef.current !== live.current.stageKey) return;
      const rtl = detectRtl(stageRef.current);
      const w = window.innerWidth || 390;
      const dist = Math.max(0, startToEndDelta(offsetRef.current, rtl));
      const go = s.started && !s.cancelled && shouldCommit(dist, w, startToEndDelta(s.vx, rtl), 0.35, 0.5);
      if (!go && Math.abs(offsetRef.current) < 0.5) return;
      animRef.current = animateSpring({
        from: offsetRef.current,
        to: go ? w * rtlSign(rtl) : 0,
        velocityPerMs: s.vx,
        config: go ? { ...SPRING_SHEET, precision: 2 } : SPRING_SHEET,
        onUpdate: follow,
        onComplete: () => {
          animRef.current = null;
          if (!go) {
            follow(0);
            return;
          }
          const from = live.current.stageKey;
          live.current.onSwipeBack?.();
          // The owner may keep the page open (e.g. to ask first): bring it back then.
          window.setTimeout(() => {
            if (live.current.stageKey === from && offsetRef.current !== 0) follow(0);
          }, 400);
        },
      });
    },
  });

  return (
    <>
      <div ref={underRef} aria-hidden="true" />
      <div
        ref={stageRef}
        data-stage={stageKey}
        data-swipes={onSwipeBack ? '' : undefined}
        className="q-stage"
        onPointerDown={drag.onPointerDown}
        onClickCapture={drag.onClickCapture}
      >
        <SwapWatch stageKey={stageKey} before={before} after={after}>
          {children}
        </SwapWatch>
      </div>
    </>
  );
}
