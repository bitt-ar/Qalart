import { Capacitor, registerPlugin } from '@capacitor/core';
import type { LocaleCode, Ticket } from '@qalart/shared';

export interface TvBoardWaitingEntryPayload {
  ticketCode: string;
  guestName?: string;
  subQueueName?: string | null;
  status?: string;
  colorKey?: string | null;
  texture?: string | null;
  cutout?: string | null;
  framed?: boolean;
  fallbackCutout?: string | null;
}

export interface TvBoardStatePayload {
  storeName: string;
  queueName: string;
  queueCode: string;
  joinUrl: string;
  locale: LocaleCode;
  isOffline: boolean;
  isPaused: boolean;
  voiceEnabled?: boolean;
  standardMode?: boolean;
  nowServingCode?: string | null;
  nowServingGuest?: string | null;
  nowServingSubQueue?: string | null;
  nowServingColorKey?: string | null;
  nowServingTexture?: string | null;
  nowServingCutout?: string | null;
  nowServingFramed?: boolean;
  nowServingFallbackCutout?: string | null;
  fallbackColorKey?: string | null;
  fallbackTexture?: string | null;
  fallbackCutout?: string | null;
  fallbackFramed?: boolean;
  fallbackFallbackCutout?: string | null;
  calledByIdentity?: string | null;
  waitingList: TvBoardWaitingEntryPayload[];
  version?: number;
}

export interface TvBoardAnnounceOptions {
  ticketCode: string;
  subQueueName?: string | null;
  calledByIdentity?: string | null;
  counterName?: string | null;
  durationMs?: number;
}

export interface TvBoardStartResult {
  ok: boolean;
  url?: string;
  token?: string;
  ip?: string;
  port?: number;
  detectedIps?: string[];
  setupQrSvg?: string;
  error?: string;
}

function compareByQueueOrder(a: Ticket, b: Ticket): number {
  return a.sortOrder - b.sortOrder || a.ticketSeq - b.ticketSeq || a.createdAtMs - b.createdAtMs;
}

/**
 * Pick the ticket that should appear as NOW SERVING.
 * Priority:
 *   1. `called` tickets beat `en_route` tickets — if #1 confirmed (`en_route`) and
 *      the operator calls #5 (`called`), #5 takes NOW SERVING while #1 moves to UP NEXT.
 *   2. Within the same priority tier (`called`, then `en_route`), keep the lowest
 *      queue-order (`sortOrder` / `ticketSeq`) ticket pinned — e.g. if #2 is still
 *      `called` (not yet confirmed `en_route`) and #5 is called, #2 stays NOW SERVING
 *      while #5 is announced via `announceCall` and highlighted in UP NEXT.
 */
export function pickNowServingTicket(
  tickets: Ticket[],
  _nowServingSeq?: number | null,
): Ticket | null {
  const called = tickets.filter((tk) => tk.status === 'called');
  if (called.length > 0) {
    return [...called].sort(compareByQueueOrder)[0]!;
  }
  const enRoute = tickets.filter((tk) => tk.status === 'en_route');
  if (enRoute.length > 0) {
    return [...enRoute].sort(compareByQueueOrder)[0]!;
  }
  return null;
}

/**
 * Waiting tickets ordered strictly lowest position / ticket number first.
 */
export function filterWaitingTicketsLowestFirst(tickets: Ticket[]): Ticket[] {
  return tickets.filter((tk) => tk.status === 'waiting').sort(compareByQueueOrder);
}

/**
 * UP NEXT list for TV Board: excludes the currently serving ticket so it never
 * appears twice. Orders:
 *   1. Any additional `called` tickets (lowest position first, marked Called)
 *   2. `waiting` tickets (lowest position first — so e.g. #2 is Next after #1 confirmed and #5 was called)
 *   3. Any `en_route` tickets (lowest position first, marked En Route)
 */
export function sortTvWaitingList(tickets: Ticket[], servingId?: string | null): Ticket[] {
  const others = tickets.filter(
    (tk) =>
      tk.id !== servingId &&
      (tk.status === 'waiting' || tk.status === 'called' || tk.status === 'en_route'),
  );
  const otherCalled = others.filter((tk) => tk.status === 'called').sort(compareByQueueOrder);
  const waiting = others.filter((tk) => tk.status === 'waiting').sort(compareByQueueOrder);
  const otherEnRoute = others.filter((tk) => tk.status === 'en_route').sort(compareByQueueOrder);
  return [...otherCalled, ...waiting, ...otherEnRoute];
}

interface QalartTvBoardNativePlugin {
  start(options?: Partial<TvBoardStatePayload>): Promise<TvBoardStartResult>;
  stop(): Promise<{ ok: boolean }>;
  pushState(options: TvBoardStatePayload): Promise<{ ok: boolean; clients?: number; error?: string }>;
  announceCall(
    options: TvBoardAnnounceOptions,
  ): Promise<{ ok: boolean; expiresAtMs?: number; clients?: number; error?: string }>;
  addListener?(
    eventName: 'tvBoardStopped',
    listenerFunc: () => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

const NativeTvBoard = registerPlugin<QalartTvBoardNativePlugin>('QalartTvBoard');

export interface QalartTvBoardBridge {
  start(initialState?: Partial<TvBoardStatePayload>): Promise<TvBoardStartResult>;
  stop(): Promise<{ ok: boolean }>;
  pushState(state: TvBoardStatePayload): Promise<{ ok: boolean; clients?: number; error?: string }>;
  announceCall(
    options: TvBoardAnnounceOptions,
  ): Promise<{ ok: boolean; expiresAtMs?: number; clients?: number; error?: string }>;
  onStopped?(cb: () => void): () => void;
}

export const capacitorTvBoardBridge: QalartTvBoardBridge = {
  async start(initialState?: Partial<TvBoardStatePayload>): Promise<TvBoardStartResult> {
    if (!Capacitor.isNativePlatform()) {
      const token = 'web-preview-session';
      return {
        ok: true,
        ip: '192.168.1.24',
        port: 2000,
        token,
        url: `http://192.168.1.24:2000/board/${token}/`,
        detectedIps: ['192.168.1.24'],
      };
    }
    try {
      return await NativeTvBoard.start(initialState);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to start TV Board.',
      };
    }
  },

  async stop(): Promise<{ ok: boolean }> {
    if (!Capacitor.isNativePlatform()) {
      return { ok: true };
    }
    try {
      return await NativeTvBoard.stop();
    } catch {
      return { ok: false };
    }
  },

  async pushState(
    state: TvBoardStatePayload,
  ): Promise<{ ok: boolean; clients?: number; error?: string }> {
    if (!Capacitor.isNativePlatform()) {
      return { ok: true, clients: 0 };
    }
    try {
      return await NativeTvBoard.pushState(state);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to push TV Board state.',
      };
    }
  },

  async announceCall(
    options: TvBoardAnnounceOptions,
  ): Promise<{ ok: boolean; expiresAtMs?: number; clients?: number; error?: string }> {
    if (!Capacitor.isNativePlatform()) {
      return { ok: true, expiresAtMs: Date.now() + (options.durationMs ?? 10_000), clients: 0 };
    }
    try {
      return await NativeTvBoard.announceCall(options);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to announce call.',
      };
    }
  },

  onStopped(cb: () => void): () => void {
    if (!Capacitor.isNativePlatform() || typeof NativeTvBoard.addListener !== 'function') {
      return () => undefined;
    }
    let disposed = false;
    let handle: { remove: () => Promise<void> } | null = null;
    void Promise.resolve(
      NativeTvBoard.addListener('tvBoardStopped', () => {
        if (!disposed) cb();
      }),
    )
      .then((h) => {
        if (disposed) {
          void h.remove();
        } else {
          handle = h;
        }
      })
      .catch(() => undefined);
    return () => {
      disposed = true;
      if (handle) {
        void handle.remove();
        handle = null;
      }
    };
  },
};

/**
 * Clean eviction hook for Ticket #26 (`QalartTvBoard`).
 * Called synchronously whenever an Operator is kicked from or leaves a Team,
 * or receives a `403` / `team_kicked` SSE frame.
 */

export type LocalTvBoardStopHandler = (teamId: string) => void;

const handlers = new Set<LocalTvBoardStopHandler>();
let activeHostedTeamId: string | null = null;
let activeBridge: QalartTvBoardBridge = capacitorTvBoardBridge;

export function setActiveTvBoardHost(
  teamId: string | null,
  bridge: QalartTvBoardBridge = capacitorTvBoardBridge,
): void {
  activeHostedTeamId = teamId;
  activeBridge = bridge;
}

export function registerLocalTvBoardStopHandler(
  handler: LocalTvBoardStopHandler,
): () => void {
  handlers.add(handler);
  return () => {
    handlers.delete(handler);
  };
}

export function getActiveTvBoardHost(): string | null {
  return activeHostedTeamId;
}

export function stopAnyActiveTvBoard(): void {
  const evictedTeamId = activeHostedTeamId;
  activeHostedTeamId = null;
  void activeBridge.stop();
  for (const handler of [...handlers]) {
    try {
      handler(evictedTeamId ?? '');
    } catch {
      // Never block shutdown cleanup if a TV board listener throws.
    }
  }
}

export function stopLocalTvBoardIfHosting(teamId: string): void {
  if (!teamId) return;
  if (activeHostedTeamId === teamId) {
    activeHostedTeamId = null;
    void activeBridge.stop();
  }
  for (const handler of [...handlers]) {
    try {
      handler(teamId);
    } catch {
      // Never block eviction cleanup if a TV board listener throws.
    }
  }
}

const TV_VOICE_STORAGE_KEY = 'qalart_tv_voice_enabled';
let previewChimeAudio: HTMLAudioElement | null = null;

export function loadTvVoiceEnabled(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return true;
    const raw = window.localStorage.getItem(TV_VOICE_STORAGE_KEY);
    if (raw === '0' || raw === 'false') return false;
  } catch {
    // Ignore storage access restrictions.
  }
  return true;
}

export function saveTvVoiceEnabled(enabled: boolean): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(TV_VOICE_STORAGE_KEY, enabled ? '1' : '0');
    }
  } catch {
    // Ignore storage access restrictions.
  }
}

export function previewTvBoardChime(): void {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return;
  try {
    if (previewChimeAudio) {
      previewChimeAudio.pause();
      previewChimeAudio.currentTime = 0;
    }
    const audio = new Audio('/sounds/tv-board-chime.mp3');
    previewChimeAudio = audio;
    const p = audio.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => undefined);
    }
  } catch {
    // Ignore audio playback restrictions in non-browser/jsdom environments.
  }
}
