import { Capacitor, registerPlugin } from '@capacitor/core';
import type { LibraryColorKey } from '@/v3/look';

export type SubjectCutoutReason =
  | 'web'
  | 'no_play_services'
  | 'offline'
  | 'downloading'
  | 'download_failed'
  | 'no_subject'
  | 'invalid_input'
  | 'decode_failed'
  | 'failed';

export type SubjectCutoutResult =
  | {
      ok: true;
      cutoutDataUrl: string;
      colorKey: LibraryColorKey;
      avgRgb: [number, number, number];
    }
  | {
      ok: false;
      reason: SubjectCutoutReason;
    };

interface QalartSubjectCutoutPluginInterface {
  segment(options: { dataUrl: string }): Promise<{
    ok: boolean;
    cutoutDataUrl?: string;
    colorKey?: string;
    avgRgb?: number[];
    reason?: string;
  }>;
  addListener?(
    eventName: 'cutoutModuleState',
    listenerFunc: (event: { state: 'downloading' | 'ready' | 'failed' }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

export async function subscribeCutoutModuleState(
  onState: (state: 'downloading' | 'ready' | 'failed') => void,
): Promise<() => void> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    return () => {};
  }
  try {
    const handle = await QalartSubjectCutout.addListener?.('cutoutModuleState', (ev) => {
      if (ev?.state === 'downloading' || ev?.state === 'ready' || ev?.state === 'failed') {
        onState(ev.state);
      }
    });
    return () => {
      void handle?.remove();
    };
  } catch {
    return () => {};
  }
}

const VALID_COLOR_KEYS: readonly LibraryColorKey[] = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];

const VALID_REASONS: readonly SubjectCutoutReason[] = [
  'web',
  'no_play_services',
  'offline',
  'downloading',
  'download_failed',
  'no_subject',
  'invalid_input',
  'decode_failed',
  'failed',
];

const QalartSubjectCutout =
  registerPlugin<QalartSubjectCutoutPluginInterface>('QalartSubjectCutout');

export function isValidColorKey(value: string | undefined): value is LibraryColorKey {
  return !!value && (VALID_COLOR_KEYS as readonly string[]).includes(value);
}

/**
 * Mirrors `SubjectCutoutColorPicker.kt` to select a contrasting card color key
 * from a foreground subject's average RGB.
 */
export function pickCardColorFromRgb(r: number, g: number, b: number): LibraryColorKey {
  const rc = Math.max(0, Math.min(255, Math.round(r)));
  const gc = Math.max(0, Math.min(255, Math.round(g)));
  const bc = Math.max(0, Math.min(255, Math.round(b)));

  const luma = 0.2126 * rc + 0.7152 * gc + 0.0722 * bc;
  if (luma < 72) return 'a';
  if (luma > 208) return 'c';

  const rf = rc / 255;
  const gf = gc / 255;
  const bf = bc / 255;
  const maxC = Math.max(rf, gf, bf);
  const minC = Math.min(rf, gf, bf);
  const delta = maxC - minC;

  if (delta < 0.12) {
    return luma < 140 ? 'g' : 'c';
  }

  let rawHue: number;
  if (maxC === rf) rawHue = 60 * (((gf - bf) / delta) % 6);
  else if (maxC === gf) rawHue = 60 * ((bf - rf) / delta + 2);
  else rawHue = 60 * ((rf - gf) / delta + 4);
  const hue = rawHue < 0 ? rawHue + 360 : rawHue;

  if (hue < 48 || hue >= 330) return 'e';
  if (hue < 165) return 'b';
  if (hue < 255) return 'g';
  return 'a';
}

function normalizeReason(raw: string | undefined): SubjectCutoutReason {
  if (raw && (VALID_REASONS as readonly string[]).includes(raw)) {
    return raw as SubjectCutoutReason;
  }
  return 'failed';
}

export async function segmentSubjectCutout(dataUrl: string): Promise<SubjectCutoutResult> {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) {
    return { ok: false, reason: 'invalid_input' };
  }
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    return { ok: false, reason: 'web' };
  }
  try {
    const res = await QalartSubjectCutout.segment({ dataUrl });
    if (res.ok && res.cutoutDataUrl && res.cutoutDataUrl.startsWith('data:image/png;base64,')) {
      const avgRgb: [number, number, number] =
        Array.isArray(res.avgRgb) && res.avgRgb.length >= 3
          ? [Number(res.avgRgb[0]) || 0, Number(res.avgRgb[1]) || 0, Number(res.avgRgb[2]) || 0]
          : [128, 128, 128];
      const colorKey = isValidColorKey(res.colorKey)
        ? res.colorKey
        : pickCardColorFromRgb(avgRgb[0], avgRgb[1], avgRgb[2]);
      return {
        ok: true,
        cutoutDataUrl: res.cutoutDataUrl,
        colorKey,
        avgRgb,
      };
    }
    return { ok: false, reason: normalizeReason(res.reason) };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
