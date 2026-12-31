'use client';

import { useCallback, useRef } from 'react';
import { detectRtl } from './pointer';
import { prefersReducedMotion } from './reducedMotion';

/**
 * React removes an element in one frame. To let it leave with a movement, a lifeless copy takes
 * its place for a moment and slides, sinks or fades away, whichever way the element was closed.
 */
export type LeaveKind = 'page' | 'sheet' | 'menu' | 'toast' | 'fade';

const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const PAGE_EASE = 'cubic-bezier(0.2, 0.9, 0.25, 1)';

/** While the shell swaps whole screens it moves everything inside its stage itself. */
let shellMoves = false;
export function setShellMoves(on: boolean): void {
  shellMoves = on;
}
function movedByShell(node: Element): boolean {
  return shellMoves && Boolean(node.closest('[data-stage]'));
}

export function canMove(): boolean {
  return (
    typeof document !== 'undefined' &&
    typeof Element.prototype.animate === 'function' &&
    !prefersReducedMotion()
  );
}

export function isOffScreen(el: Element): boolean {
  const r = el.getBoundingClientRect();
  return (
    r.width === 0 ||
    r.height === 0 ||
    r.right <= 2 ||
    r.left >= window.innerWidth - 2 ||
    r.bottom <= 2 ||
    r.top >= window.innerHeight - 2
  );
}

const DROPPED = ['id', 'name', 'data-testid', 'data-tour', 'data-flip', 'data-shared', 'data-v3-overlay-root', 'data-stage', 'data-swipes'];

/** A picture of `node` made of real elements: same looks and scroll position, no life. */
export function copyOf(node: HTMLElement): { copy: HTMLElement; settle: () => void } {
  const copy = node.cloneNode(true) as HTMLElement;
  const from = [node, ...node.querySelectorAll<HTMLElement>('*')];
  const to = [copy, ...copy.querySelectorAll<HTMLElement>('*')];
  const scrolled: Array<[HTMLElement, number, number]> = [];
  from.forEach((src, i) => {
    const dst = to[i];
    if (!dst) return;
    DROPPED.forEach((a) => dst.removeAttribute(a));
    if (src.scrollTop || src.scrollLeft) scrolled.push([dst, src.scrollTop, src.scrollLeft]);
    if (src instanceof HTMLInputElement || src instanceof HTMLTextAreaElement || src instanceof HTMLSelectElement) {
      (dst as HTMLInputElement).value = src.value;
    } else if (src instanceof HTMLCanvasElement && src.width > 0 && src.height > 0) {
      (dst as HTMLCanvasElement).getContext('2d')?.drawImage(src, 0, 0);
    }
  });
  copy.classList.add('v3-copy');
  copy.setAttribute('aria-hidden', 'true');
  copy.setAttribute('inert', '');
  copy.style.pointerEvents = 'none';
  return {
    copy,
    settle: () => scrolled.forEach(([el, top, left]) => { el.scrollTop = top; el.scrollLeft = left; }),
  };
}

function matrixOf(el: Element): DOMMatrix {
  const raw = getComputedStyle(el).transform;
  return raw && raw !== 'none' ? new DOMMatrix(raw) : new DOMMatrix();
}

/** `host` holds the copy; give it when the parent of `node` is removed as well. */
export function leaveBehind(node: HTMLElement, kind: LeaveKind, host: HTMLElement | null = node.parentElement): void {
  if (!canMove() || !node.isConnected || !host || movedByShell(node)) return;
  const face = kind === 'sheet' ? node.querySelector<HTMLElement>('.sheet') : node;
  if (!face || isOffScreen(face)) return;
  const cs = getComputedStyle(node);
  if (cs.position !== 'fixed' && cs.position !== 'absolute') return;
  if (parseFloat(cs.opacity) < 0.05 || cs.visibility === 'hidden') return;

  const at = matrixOf(face);
  const box = face.getBoundingClientRect();
  const rtl = detectRtl(node);
  const backdrop = cs.backgroundColor;
  const { copy, settle } = copyOf(node);
  host.appendChild(copy);
  settle();

  const moves: Animation[] = [];
  const here = at.toString();
  const by = (x: number, y: number, s = 1) => at.translate(x, y).scale(s).toString();
  if (kind === 'page') {
    const w = (box.width + 40) * (rtl ? -1 : 1);
    moves.push(
      copy.animate([{ transform: here }, { transform: by(w - at.e, 0) }], { duration: 300, easing: PAGE_EASE, fill: 'forwards' }),
    );
  } else if (kind === 'sheet') {
    const sheet = copy.querySelector<HTMLElement>('.sheet')!;
    copy.style.transition = 'none';
    sheet.style.transition = 'none';
    moves.push(
      sheet.animate([{ transform: here }, { transform: by(0, box.height + 40) }], { duration: 280, easing: EASE, fill: 'forwards' }),
      copy.animate([{ backgroundColor: backdrop }, { backgroundColor: 'rgba(0, 0, 0, 0)' }], { duration: 240, easing: 'ease-out', fill: 'forwards' }),
    );
  } else if (kind === 'toast') {
    const out = Math.abs(at.e) > Math.abs(at.f) ? by(at.e > 0 ? 140 : -140, 0) : by(0, -56);
    moves.push(
      copy.animate([{ transform: here, opacity: cs.opacity }, { transform: out, opacity: 0 }], { duration: 220, easing: 'ease-in', fill: 'forwards' }),
    );
  } else {
    moves.push(copy.animate([{ opacity: cs.opacity }, { opacity: 0 }], { duration: kind === 'menu' ? 160 : 240, easing: 'ease-out', fill: 'forwards' }));
    if (kind === 'menu') {
      Array.from(copy.children).forEach((el) => {
        moves.push(el.animate([{ transform: 'none' }, { transform: 'translate3d(0, 10px, 0) scale(.96)' }], { duration: 160, easing: 'ease-in', fill: 'forwards' }));
      });
    }
  }
  const gone = () => copy.remove();
  void Promise.allSettled(moves.map((m) => m.finished)).then(gone);
  window.setTimeout(gone, 900);
}

/** Slides a page in from the reading end, unless the shell is already moving it. */
export function enterPage(node: HTMLElement): void {
  if (!canMove() || movedByShell(node)) return;
  const w = (node.getBoundingClientRect().width || 390) * (detectRtl(node) ? -1 : 1);
  node.animate([{ transform: `translate3d(${w}px, 0, 0)` }, { transform: 'translate3d(0, 0, 0)' }], {
    duration: 340,
    easing: PAGE_EASE,
  });
}

/** Ref for an element that must not vanish flat; `enter` also moves it in when it appears. */
export function useLeave<T extends HTMLElement>(kind: LeaveKind, enter = false): (node: T | null) => void | (() => void) {
  const enterRef = useRef(enter);
  enterRef.current = enter;
  return useCallback(
    (node: T | null) => {
      if (!node) return undefined;
      if (enterRef.current && canMove()) {
        if (kind === 'page') enterPage(node);
        else if (!movedByShell(node)) node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
      }
      return () => leaveBehind(node, kind);
    },
    [kind],
  );
}
