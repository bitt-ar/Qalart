'use client';

const SVG_NS = 'http://www.w3.org/2000/svg';

const COLORS = [
  'var(--t236B43,#236B43)',
  'var(--t639E7C,#639E7C)',
  '#E5A23C',
  '#D9744A',
  '#F4CE5C',
] as const;

type SvgSpec = ReadonlyArray<{
  tag: 'path' | 'ellipse' | 'circle';
  attrs: Readonly<Record<string, string>>;
}>;

const SHAPES: ReadonlyArray<SvgSpec> = [
  // leaf
  [
    { tag: 'path', attrs: { d: 'M3 21C3 9 11 3 21 3c0 10-6 18-18 18Z', fill: 'currentColor' } },
    { tag: 'path', attrs: { d: 'M5 19 16 8', stroke: '#fff', 'stroke-width': '1.4', opacity: '.6' } },
  ],
  // coffee bean
  [
    {
      tag: 'ellipse',
      attrs: { cx: '12', cy: '12', rx: '7', ry: '10', fill: 'currentColor', transform: 'rotate(35 12 12)' },
    },
    {
      tag: 'path',
      attrs: { d: 'M7 18c5-3 3-9 10-12', fill: 'none', stroke: '#fff', 'stroke-width': '1.6', opacity: '.7' },
    },
  ],
  // sparkle
  [
    {
      tag: 'path',
      attrs: { d: 'M12 1q1.6 9.4 11 11q-9.4 1.6-11 11q-1.6-9.4-11-11q9.4-1.6 11-11Z', fill: 'currentColor' },
    },
  ],
  // ring
  [
    {
      tag: 'circle',
      attrs: { cx: '12', cy: '12', r: '7', fill: 'none', stroke: 'currentColor', 'stroke-width': '3.5' },
    },
  ],
  // ribbon
  [
    {
      tag: 'path',
      attrs: { d: 'M3 15q4-9 9-3t9-3', fill: 'none', stroke: 'currentColor', 'stroke-width': '3.5', 'stroke-linecap': 'round' },
    },
  ],
];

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
  const spec = SHAPES[index % SHAPES.length]!;
  for (const part of spec) {
    const node = document.createElementNS(SVG_NS, part.tag);
    for (const [k, v] of Object.entries(part.attrs)) {
      node.setAttribute(k, v);
    }
    svg.appendChild(node);
  }
  return svg;
}

/**
 * Exact 1:1 qalart-app.html confetti rain (`rain()`), built with safe DOM APIs (zero innerHTML)
 * and GPU-composited `translate3d` Web Animations.
 */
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

/**
 * Exact 1:1 qalart-app.html Served rubber stamp + confetti celebration (`celebrate()`).
 */
export function celebrateServed(
  anchorEl: Element | null | undefined,
  ticketCode: string,
  servedLabel = 'Served',
): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  if (prefersReducedMotion()) return;

  launchConfettiRain(36);

  const existing = document.querySelector('.fx-stamp');
  if (existing) existing.remove();

  const rootEl = document.querySelector('.q-root');
  const isRtl = rootEl?.getAttribute('dir') === 'rtl';
  const isDark = Boolean(rootEl?.classList.contains('q-dark'));
  const normalizedLabel = servedLabel.trim();

  const rect = anchorEl?.getBoundingClientRect();
  const preferredX = rect ? (isRtl ? rect.left + 88 : rect.right - 88) : window.innerWidth / 2;
  const cx = rect ? Math.min(window.innerWidth - 70, Math.max(70, preferredX)) : window.innerWidth / 2;
  const cy = rect
    ? rect.height < 160
      ? Math.min(window.innerHeight - 80, Math.max(76, rect.top + rect.height / 2))
      : Math.min(window.innerHeight - 100, Math.max(96, rect.top + 90))
    : window.innerHeight * 0.36;

  const stamp = document.createElement('div');
  stamp.className = `fx-stamp${normalizedLabel.length > 7 ? ' is-long' : ''}${isDark ? ' is-dark' : ''}`;
  stamp.setAttribute('aria-hidden', 'true');
  stamp.style.left = `${cx}px`;
  stamp.style.top = `${cy}px`;

  const label = document.createElement('span');
  label.textContent = `✓ ${normalizedLabel}`;
  const small = document.createElement('small');
  small.textContent = ticketCode;

  stamp.appendChild(label);
  stamp.appendChild(small);
  document.body.appendChild(stamp);

  window.setTimeout(() => {
    stamp.remove();
  }, 1520);
}
