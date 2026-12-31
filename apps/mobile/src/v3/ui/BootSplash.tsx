'use client';

import { Capacitor } from '@capacitor/core';
import { useEffect, useState } from 'react';
import { BrandMark } from './BrandMark';
import './boot-splash.css';

export type BootPhase = 'hold' | 'open' | 'done';

/** Keep in step with `is-open` in boot-splash.css. */
const OPEN_MS = 1000;
/** Length of the intro in boot-splash.css, for places without the Android splash. */
const INTRO_MS = 1700;
/** Never keep the app waiting for a signal that does not come. */
const NATIVE_CAP_MS = 4000;

declare global {
  interface Window {
    /** Set by MainActivity once its splash is gone and this page is on screen. */
    __QALART_SPLASH_DONE__?: boolean;
  }
}

/**
 * hold: the logo covers the app. open: the app opens out of the orange arm. done: nothing left.
 * On Android the system splash plays the intro and hands over to the same still picture here.
 */
export function useBootSplash(enabled: boolean, ready: boolean): BootPhase {
  const [introDone, setIntroDone] = useState(!enabled);
  const [phase, setPhase] = useState<BootPhase>(enabled ? 'hold' : 'done');

  useEffect(() => {
    if (!enabled) return;
    const finish = () => setIntroDone(true);
    if (window.__QALART_SPLASH_DONE__) {
      finish();
      return;
    }
    window.addEventListener('qalart:splash-done', finish);
    const timer = window.setTimeout(
      finish,
      Capacitor.getPlatform() === 'android' ? NATIVE_CAP_MS : INTRO_MS,
    );
    return () => {
      window.removeEventListener('qalart:splash-done', finish);
      window.clearTimeout(timer);
    };
  }, [enabled]);

  useEffect(() => {
    if (phase !== 'hold' || !introDone || !ready) return;
    // Two frames so the first app screen is painted before it opens.
    let second = 0;
    const first = window.requestAnimationFrame(() => {
      second = window.requestAnimationFrame(() => setPhase('open'));
    });
    return () => {
      window.cancelAnimationFrame(first);
      window.cancelAnimationFrame(second);
    };
  }, [introDone, phase, ready]);

  useEffect(() => {
    if (phase !== 'open') return;
    const timer = window.setTimeout(() => setPhase('done'), OPEN_MS + 60);
    return () => window.clearTimeout(timer);
  }, [phase]);

  return phase;
}

export function BootSplash({ phase }: { phase: BootPhase }) {
  if (phase === 'done') return null;
  return (
    <div className={`q-boot is-${phase}`} aria-hidden="true" data-testid="boot-splash">
      <BrandMark size={192} decorative />
      <i />
      <i />
    </div>
  );
}
