'use client';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** The look colours of the tickets, plus the logo's orange. */
const COLORS = ['#FF5A26', '#FFC73A', '#F9C4D2', '#BDE5C8', '#2540E8', '#F6E3C5'] as const;

/** Little tickets, dots and rounded bars like the arms of the logo. */
const SHAPES = [
  'M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v3a2.5 2.5 0 0 0 0 5v3a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5v-3a2.5 2.5 0 0 0 0-5Z',
  'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z',
  'M8 6a4 4 0 0 1 8 0v12a4 4 0 0 1-8 0Z',
] as const;

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function buildShapeSvg(index: number, size: number): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', SHAPES[index % SHAPES.length]!);
  path.setAttribute('fill', 'currentColor');
  svg.appendChild(path);
  return svg;
}

/** Confetti over the whole app, moved only with transforms. */
export function launchConfettiRain(count = 36): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  if (prefersReducedMotion()) return;
  if (typeof document.body.animate !== 'function') return;

  const root = document.querySelector('.q-root');
  const area = root
    ? root.getBoundingClientRect()
    : {
        left: 0,
        top: 0,
        width: window.innerWidth,
        height: window.innerHeight,
      };
  const top = Math.max(0, area.top);
  const bottom = Math.min(window.innerHeight, area.top + area.height);
  const width = Math.max(1, area.width);
  const height = Math.max(1, bottom - top);

  const layer = document.createElement('div');
  layer.className = 'fx-rain';
  layer.setAttribute('aria-hidden', 'true');
  layer.style.left = `${area.left}px`;
  layer.style.top = `${top}px`;
  layer.style.width = `${width}px`;
  layer.style.height = `${height}px`;
  document.body.appendChild(layer);

  let lastEnd = 0;
  const at = (px: number, py: number, r: number, flip: number) =>
    `translate3d(${px}px, ${py}px, 0) rotate(${r}deg) scaleX(${flip})`;

  for (let i = 0; i < count; i += 1) {
    const bit = document.createElement('span');
    bit.className = 'fx-bit';
    bit.style.color = COLORS[i % COLORS.length]!;
    bit.appendChild(buildShapeSvg(i, 9 + Math.random() * 10));
    layer.appendChild(bit);

    let x = ((i + Math.random()) / count) * width - 8;
    x = (x + i * width * 0.382) % width;
    const sway = 14 + Math.random() * 24;
    const spin = (Math.random() - 0.5) * 680;
    const delay = Math.random() * 380;
    const duration = 1250 + Math.random() * 750;
    lastEnd = Math.max(lastEnd, delay + duration);

    if (typeof bit.animate === 'function') {
      bit.animate(
        [
          { transform: at(x, -24, 0, 1), opacity: 1 },
          { transform: at(x + sway, height * 0.32, spin * 0.3, -1), opacity: 1, offset: 0.33 },
          { transform: at(x - sway * 0.6, height * 0.66, spin * 0.65, 1), opacity: 1, offset: 0.66 },
          { transform: at(x + sway * 0.4, height + 24, spin, -0.6), opacity: 0.45 },
        ],
        {
          duration,
          delay,
          easing: 'cubic-bezier(.35,.15,.65,.9)',
          fill: 'both',
        },
      );
    }
  }

  window.setTimeout(() => {
    layer.remove();
  }, lastEnd + 120);
}
