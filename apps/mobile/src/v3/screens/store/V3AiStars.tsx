'use client';

import { useEffect, useState, type CSSProperties } from 'react';

type StarSize = 's' | 'm' | 'l';
type StarTone = 'ink' | 'bg' | 'white';

interface StarDef {
  x: number;
  y: number;
  size: StarSize;
  tone: StarTone;
  delay: number;
}

/** Fixed layout: the 2.4s light band crosses left-to-right (inline start to end); each star peaks as the band reaches its x. */
const PREPARE_STARS: readonly StarDef[] = [
  { x: 12, y: 26, size: 's', tone: 'white', delay: 0.15 },
  { x: 19, y: 66, size: 'm', tone: 'ink', delay: 0.25 },
  { x: 28, y: 40, size: 's', tone: 'bg', delay: 0.38 },
  { x: 37, y: 76, size: 'l', tone: 'white', delay: 0.51 },
  { x: 46, y: 22, size: 's', tone: 'ink', delay: 0.63 },
  { x: 55, y: 56, size: 'm', tone: 'ink', delay: 0.76 },
  { x: 64, y: 34, size: 's', tone: 'white', delay: 0.89 },
  { x: 72, y: 72, size: 'm', tone: 'white', delay: 1.0 },
  { x: 81, y: 44, size: 'l', tone: 'ink', delay: 1.13 },
  { x: 90, y: 24, size: 's', tone: 'bg', delay: 1.25 },
];

/** A few small stars just outside the photo edge, still on the card. */
const FLOAT_STARS: readonly StarDef[] = [
  { x: -5, y: 28, size: 's', tone: 'ink', delay: -0.09 },
  { x: 104, y: 40, size: 's', tone: 'ink', delay: 1.45 },
  { x: 99, y: 82, size: 's', tone: 'ink', delay: 1.38 },
];

const REVEAL_STARS: readonly StarDef[] = [
  { x: 22, y: 30, size: 's', tone: 'white', delay: 0 },
  { x: 52, y: 16, size: 'm', tone: 'ink', delay: 0.05 },
  { x: 78, y: 28, size: 'l', tone: 'white', delay: 0.08 },
  { x: 86, y: 56, size: 's', tone: 'white', delay: 0.1 },
  { x: 14, y: 58, size: 's', tone: 'bg', delay: 0.12 },
  { x: 50, y: 42, size: 's', tone: 'bg', delay: 0.13 },
  { x: 36, y: 78, size: 'm', tone: 'white', delay: 0.16 },
  { x: 66, y: 76, size: 's', tone: 'ink', delay: 0.18 },
];

/** Concave four-pointed AI sparkle. */
export function Sparkle({ className = '' }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 1.5C12.6 7.4 16.6 11.4 22.5 12C16.6 12.6 12.6 16.6 12 22.5C11.4 16.6 7.4 12.6 1.5 12C7.4 11.4 11.4 7.4 12 1.5Z" />
    </svg>
  );
}

function Stars({ stars }: { stars: readonly StarDef[] }) {
  return (
    <>
      {stars.map((star) => (
        <span
          key={`${star.x}-${star.y}`}
          className={`v3-ai-star v3-ai-${star.size} v3-ai-tone-${star.tone}`}
          style={
            {
              insetInlineStart: `${star.x}%`,
              top: `${star.y}%`,
              animationDelay: `${star.delay}s`,
            } as CSSProperties
          }
        >
          <Sparkle />
        </span>
      ))}
    </>
  );
}

export function V3PrepareStars({ paused = false }: { paused?: boolean }) {
  return (
    <div
      className={`v3-ai-stars${paused ? ' is-motion-paused' : ''}`}
      aria-hidden="true"
      data-testid="v3-ai-stars"
    >
      <div className="v3-ai-clip">
        <span className="v3-ai-sweep" />
        <Stars stars={PREPARE_STARS} />
      </div>
      <div className="v3-ai-float">
        <Stars stars={FLOAT_STARS} />
      </div>
    </div>
  );
}

export function V3RevealStars() {
  return (
    <div className="v3-reveal-stars" aria-hidden="true" data-testid="v3-reveal-burst">
      <Stars stars={REVEAL_STARS} />
    </div>
  );
}

export function useV3PageVisible(): boolean {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const sync = () => setVisible(document.visibilityState !== 'hidden');
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);
  return visible;
}
