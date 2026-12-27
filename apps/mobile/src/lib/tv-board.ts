import { Capacitor, registerPlugin } from '@capacitor/core';
import type { LocaleCode } from '@qalart/shared';

export interface TvBoardWaitingEntryPayload {
  ticketCode: string;
  guestName?: string;
  subQueueName?: string | null;
  status?: string;
}

export interface TvBoardStatePayload {
  storeName: string;
  queueName: string;
  queueCode: string;
  joinUrl: string;
  locale: LocaleCode;
  isOffline: boolean;
  isPaused: boolean;
  nowServingCode?: string | null;
  nowServingGuest?: string | null;
  nowServingSubQueue?: string | null;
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

interface QalartTvBoardNativePlugin {
  start(options?: Partial<TvBoardStatePayload>): Promise<TvBoardStartResult>;
  stop(): Promise<{ ok: boolean }>;
  pushState(options: TvBoardStatePayload): Promise<{ ok: boolean; clients?: number; error?: string }>;
  announceCall(
    options: TvBoardAnnounceOptions,
  ): Promise<{ ok: boolean; expiresAtMs?: number; clients?: number; error?: string }>;
}

const NativeTvBoard = registerPlugin<QalartTvBoardNativePlugin>('QalartTvBoard');

export interface QalartTvBoardBridge {
  start(initialState?: Partial<TvBoardStatePayload>): Promise<TvBoardStartResult>;
  stop(): Promise<{ ok: boolean }>;
  pushState(state: TvBoardStatePayload): Promise<{ ok: boolean; clients?: number; error?: string }>;
  announceCall(
    options: TvBoardAnnounceOptions,
  ): Promise<{ ok: boolean; expiresAtMs?: number; clients?: number; error?: string }>;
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
