import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { AlertDiagnosticsResult, AlertSettingsTarget } from '@qalart/shared';
import {
  DEFAULT_ALERT_SOUND_ID,
  getAlertSoundById,
  type AlertSoundId,
} from './alert-sounds';

export interface StartTicketTrackingInput {
  ticketId: string;
  ticketToken: string;
  ticketCode: string;
  queueName?: string;
  aheadCount: number;
  status?: string;
  alarmMode: boolean;
}

export interface TurnLookInput {
  color: string;
  ink: string;
  texture: string;
  standard: boolean;
  pictures: { libraryId: string; imagePath?: string; framed?: boolean }[];
  storeName: string;
  locale: string;
  title: string;
  showCode: string;
  onMyWay: string;
}

export interface TrackedTicketInput {
  ticketId: string;
  ticketToken: string;
  ticketCode: string;
  queueName: string;
  aheadCount: number;
  status: string;
  alarmMode: boolean;
  /** Look of the locked-phone alarm; Android keeps it for calls that arrive by push. */
  look?: TurnLookInput;
}

export interface EnRouteNotificationEvent {
  ticketId: string;
  ok: boolean;
}

export interface FcmTokenRefreshedEvent {
  token: string;
}

export interface TicketStreamEvent {
  type: string;
  queueId?: string;
  ticketId?: string;
  version?: number;
  eventSeq?: number;
  reason?: 'reconnected';
}

interface QalartAlertsNativePlugin {
  initChannels(): Promise<{ channels: string[] }>;
  getFcmToken(): Promise<{ token: string | null }>;
  requestNotificationPermission(): Promise<{ granted: boolean }>;
  startTicketTracking(input: StartTicketTrackingInput): Promise<{ started: boolean }>;
  syncTrackedTickets(input: { tickets: TrackedTicketInput[] }): Promise<{ started: boolean; count?: number }>;
  stopTicketTracking(): Promise<{ stopped: boolean }>;
  /** Silences/cancels local ringing turn alert notifications (does NOT fire HTTP POST). */
  markEnRoute(input: { ticketId: string }): Promise<{ ok: boolean }>;
  getDiagnostics(input: { alarmMode: boolean }): Promise<AlertDiagnosticsResult>;
  openNotificationSettings(input: { target?: AlertSettingsTarget }): Promise<{ opened: boolean }>;
  setStatusBarStyle(input: {
    dark: boolean;
    navDark?: boolean;
    statusBarColor?: string;
    navigationBarColor?: string;
  }): Promise<{ applied: boolean }>;
  shareLink(input: { title: string; text: string }): Promise<{ opened: boolean }>;
  setAlertSound(input: { soundId: string }): Promise<{ applied: boolean; soundId?: string }>;
  addListener(
    eventName: 'enRouteFromNotification',
    listenerFunc: (event: EnRouteNotificationEvent) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'fcmTokenRefreshed',
    listenerFunc: (event: FcmTokenRefreshedEvent) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'ticketStreamEvent',
    listenerFunc: (event: TicketStreamEvent) => void,
  ): Promise<PluginListenerHandle>;
}

const NativeAlerts = registerPlugin<QalartAlertsNativePlugin>('QalartAlerts');

export interface QalartAlertsBridge {
  isNativeAndroid(): boolean;
  initChannels(): Promise<string[]>;
  getFcmToken(): Promise<string | null>;
  requestNotificationPermission(): Promise<boolean>;
  startTicketTracking(input: StartTicketTrackingInput): Promise<boolean>;
  syncTrackedTickets?(tickets: TrackedTicketInput[]): Promise<boolean>;
  stopTicketTracking(): Promise<boolean>;
  /** Silences/cancels local ringing turn alert notifications (does NOT fire HTTP POST). */
  markEnRoute(ticketId: string): Promise<boolean>;
  getDiagnostics(alarmMode: boolean): Promise<AlertDiagnosticsResult>;
  openNotificationSettings(target?: AlertSettingsTarget): Promise<boolean>;
  /** Light icons for a dark surface. navDark is for the bottom bar when its surface differs. */
  setStatusBarStyle(
    dark: boolean,
    navDark?: boolean,
    statusBarColor?: string,
    navigationBarColor?: string,
  ): Promise<boolean>;
  /** Opens the phone's own share sheet; false when there is none. */
  shareLink?(title: string, text: string): Promise<boolean>;
  setAlertSound?(soundId: AlertSoundId): Promise<boolean>;
  onEnRouteFromNotification(listener: (event: EnRouteNotificationEvent) => void): () => void;
  onFcmTokenRefreshed(listener: (event: FcmTokenRefreshedEvent) => void): () => void;
  onTicketStreamEvent(listener: (event: TicketStreamEvent) => void): () => void;
  playChimePreview(options?: { sound?: boolean; vibration?: boolean; soundId?: AlertSoundId }): void;
  stopAlertFeedback(): void;
}

const HEALTHY_DIAGNOSTICS: AlertDiagnosticsResult = {
  hasIssue: false,
  issues: [],
  settingsTarget: 'none',
  notificationsEnabled: true,
  turnChannelBlocked: false,
  alarmChannelBlocked: false,
  dndActive: false,
};

let turnChimeRun = 0;
/** Time the phone needs to put its own notification up after the call arrived. */
const NATIVE_ALERT_WAIT_MS = 600;

const TURN_VIBRATE_PATTERN = [250, 120, 250, 120, 400];

let activeSoundId: AlertSoundId = DEFAULT_ALERT_SOUND_ID;
let activePreviewAudio: HTMLAudioElement | null = null;

function stopPreviewAudio(): void {
  if (!activePreviewAudio) return;
  try {
    activePreviewAudio.pause();
    activePreviewAudio.currentTime = 0;
  } catch {
    // Ignore media teardown errors in headless WebViews.
  }
  activePreviewAudio = null;
}

function playSelectedAudio(soundId?: AlertSoundId): void {
  stopPreviewAudio();
  if (typeof Audio === 'undefined') {
    playWebChime();
    return;
  }
  const sound = getAlertSoundById(soundId ?? activeSoundId);
  try {
    const audio = new Audio(sound.assetPath);
    audio.preload = 'auto';
    activePreviewAudio = audio;
    audio.addEventListener('ended', () => {
      if (activePreviewAudio === audio) {
        activePreviewAudio = null;
      }
    });
    const maybePromise = audio.play();
    if (maybePromise && typeof maybePromise.catch === 'function') {
      maybePromise.catch(() => {
        if (activePreviewAudio === audio) {
          activePreviewAudio = null;
        }
        playWebChime();
      });
    }
  } catch {
    playWebChime();
  }
}

function playWebChime(): void {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const playTone = (freq: number, startOffset: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.18, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + dur + 0.02);
    };
    playTone(783.99, 0, 0.45);
    playTone(987.77, 0.24, 0.65);
    setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 1100);
  } catch {
    // Web Audio may be blocked until user gesture; never throw.
  }
}

export const capacitorAlertsBridge: QalartAlertsBridge = {
  isNativeAndroid(): boolean {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  },

  async initChannels(): Promise<string[]> {
    if (!Capacitor.isNativePlatform()) return [];
    try {
      const res = await NativeAlerts.initChannels();
      return res.channels ?? [];
    } catch {
      return [];
    }
  },

  async getFcmToken(): Promise<string | null> {
    if (!Capacitor.isNativePlatform()) return null;
    try {
      const res = await NativeAlerts.getFcmToken();
      return typeof res.token === 'string' && res.token.trim().length > 0
        ? res.token.trim()
        : null;
    } catch {
      return null;
    }
  },

  async requestNotificationPermission(): Promise<boolean> {
    if (!Capacitor.isNativePlatform()) return true;
    try {
      const res = await NativeAlerts.requestNotificationPermission();
      return Boolean(res.granted);
    } catch {
      return false;
    }
  },

  async startTicketTracking(input: StartTicketTrackingInput): Promise<boolean> {
    if (!Capacitor.isNativePlatform()) return false;
    try {
      const res = await NativeAlerts.startTicketTracking(input);
      return Boolean(res.started);
    } catch {
      return false;
    }
  },

  async syncTrackedTickets(tickets: TrackedTicketInput[]): Promise<boolean> {
    if (!Capacitor.isNativePlatform()) return false;
    try {
      const res = await NativeAlerts.syncTrackedTickets({ tickets });
      return Boolean(res.started);
    } catch {
      return false;
    }
  },

  async stopTicketTracking(): Promise<boolean> {
    if (!Capacitor.isNativePlatform()) return false;
    try {
      const res = await NativeAlerts.stopTicketTracking();
      return Boolean(res.stopped);
    } catch {
      return false;
    }
  },

  async markEnRoute(ticketId: string): Promise<boolean> {
    if (!Capacitor.isNativePlatform()) return false;
    try {
      const res = await NativeAlerts.markEnRoute({ ticketId });
      return Boolean(res.ok);
    } catch {
      return false;
    }
  },

  async getDiagnostics(alarmMode: boolean): Promise<AlertDiagnosticsResult> {
    if (!Capacitor.isNativePlatform()) return HEALTHY_DIAGNOSTICS;
    try {
      return await NativeAlerts.getDiagnostics({ alarmMode });
    } catch {
      return HEALTHY_DIAGNOSTICS;
    }
  },

  async openNotificationSettings(target?: AlertSettingsTarget): Promise<boolean> {
    if (!Capacitor.isNativePlatform()) return false;
    try {
      const res = await NativeAlerts.openNotificationSettings({ target });
      return Boolean(res.opened);
    } catch {
      return false;
    }
  },

  async shareLink(title: string, text: string): Promise<boolean> {
    if (!Capacitor.isNativePlatform()) return false;
    try {
      const res = await NativeAlerts.shareLink({ title, text });
      return Boolean(res.opened);
    } catch {
      return false;
    }
  },

  async setStatusBarStyle(
    dark: boolean,
    navDark: boolean = dark,
    statusBarColor?: string,
    navigationBarColor?: string,
  ): Promise<boolean> {
    if (!Capacitor.isNativePlatform()) return false;
    try {
      const res = await NativeAlerts.setStatusBarStyle({
        dark,
        navDark,
        ...(statusBarColor ? { statusBarColor } : {}),
        ...(navigationBarColor ? { navigationBarColor } : {}),
      });
      return Boolean(res.applied);
    } catch {
      return false;
    }
  },

  async setAlertSound(soundId: AlertSoundId): Promise<boolean> {
    activeSoundId = soundId;
    if (!Capacitor.isNativePlatform()) return true;
    try {
      const res = await NativeAlerts.setAlertSound({ soundId });
      return Boolean(res.applied);
    } catch {
      return false;
    }
  },

  onEnRouteFromNotification(listener: (event: EnRouteNotificationEvent) => void): () => void {
    if (!Capacitor.isNativePlatform()) return () => undefined;
    let disposed = false;
    let handle: PluginListenerHandle | null = null;
    void NativeAlerts.addListener('enRouteFromNotification', (event) => {
      if (!disposed) listener(event);
    }).then((attached) => {
      if (disposed) {
        void attached.remove();
      } else {
        handle = attached;
      }
    });
    return () => {
      disposed = true;
      if (handle) {
        void handle.remove();
        handle = null;
      }
    };
  },

  onFcmTokenRefreshed(listener: (event: FcmTokenRefreshedEvent) => void): () => void {
    if (!Capacitor.isNativePlatform()) return () => undefined;
    let disposed = false;
    let handle: PluginListenerHandle | null = null;
    void NativeAlerts.addListener('fcmTokenRefreshed', (event) => {
      if (!disposed && typeof event.token === 'string' && event.token.trim().length > 0) {
        listener({ token: event.token.trim() });
      }
    }).then((attached) => {
      if (disposed) {
        void attached.remove();
      } else {
        handle = attached;
      }
    });
    return () => {
      disposed = true;
      if (handle) {
        void handle.remove();
        handle = null;
      }
    };
  },

  onTicketStreamEvent(listener: (event: TicketStreamEvent) => void): () => void {
    if (!Capacitor.isNativePlatform()) return () => undefined;
    let disposed = false;
    let handle: PluginListenerHandle | null = null;
    void NativeAlerts.addListener('ticketStreamEvent', (event) => {
      if (!disposed && event && typeof event.type === 'string') {
        listener(event);
      }
    }).then((attached) => {
      if (disposed) {
        void attached.remove();
      } else {
        handle = attached;
      }
    });
    return () => {
      disposed = true;
      if (handle) {
        void handle.remove();
        handle = null;
      }
    };
  },

  playChimePreview(options?: { sound?: boolean; vibration?: boolean; soundId?: AlertSoundId }): void {
    const sound = options?.sound ?? true;
    const vibration = options?.vibration ?? true;
    if (sound) {
      playSelectedAudio(options?.soundId);
    }
    if (
      vibration &&
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function'
    ) {
      try {
        navigator.vibrate(TURN_VIBRATE_PATTERN);
      } catch {
        // Requires user activation on some browsers.
      }
    }
  },

  stopAlertFeedback(): void {
    turnChimeRun += 1;
    stopPreviewAudio();
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(0);
      } catch {
        // Ignore.
      }
    }
  },
};

/**
 * The call sound inside the app. On Android the "your turn" notification rings on its own, and two
 * sounds at once are hard to make out, so the app stays quiet while that notification is up. When
 * the phone shows none (notifications off, channel blocked, no connection), the app rings.
 */
export function playTurnChime(
  bridge: QalartAlertsBridge,
  alarmMode: boolean,
  options: { sound?: boolean; vibration?: boolean; soundId?: AlertSoundId },
): void {
  if (!bridge.isNativeAndroid()) {
    bridge.playChimePreview(options);
    return;
  }
  turnChimeRun += 1;
  const run = turnChimeRun;
  setTimeout(() => {
    if (run !== turnChimeRun) return;
    void bridge.getDiagnostics(alarmMode).then(
      (d) => {
        if (run === turnChimeRun && !d.turnAlertShown) bridge.playChimePreview(options);
      },
      () => bridge.playChimePreview(options),
    );
  }, NATIVE_ALERT_WAIT_MS);
}
