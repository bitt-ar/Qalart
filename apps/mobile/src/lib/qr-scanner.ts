import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { parseJoinPayload, type ParsedJoinPayload } from '@qalart/shared';

export interface QrScanOptions {
  promptText?: string;
  invalidQrText?: string;
  manualFallbackText?: string;
  torchText?: string;
  closeText?: string;
}

export type QrScanResult =
  | {
      cancelled: false;
      fallbackToManual: false;
      code: string;
      inviteToken?: string;
      rawPayload: string;
    }
  | {
      cancelled: false;
      fallbackToManual: false;
      pending: true;
    }
  | {
      cancelled: false;
      fallbackToManual: true;
    }
  | {
      cancelled: true;
      fallbackToManual: false;
      invalid?: true;
    }
  | {
      cancelled: false;
      fallbackToManual: true;
      unavailable: true;
    }
  | {
      cancelled: false;
      fallbackToManual: true;
      cameraDenied: true;
    };

interface NativePendingPayload {
  code?: string;
  inviteToken?: string;
  rawPayload?: string;
}

interface QalartQrScannerNativePlugin {
  scanJoinCode(options?: QrScanOptions): Promise<QrScanResult>;
  getPendingDeepLink(): Promise<{ pending: NativePendingPayload | null }>;
  addListener(
    eventName: 'pendingExternalJoin',
    listenerFunc: (payload: NativePendingPayload) => void,
  ): Promise<PluginListenerHandle>;
}

const NativeQrScanner = registerPlugin<QalartQrScannerNativePlugin>('QalartQrScanner');

export interface QrScannerBridge {
  scanJoinCode(options?: QrScanOptions): Promise<QrScanResult>;
  /** Optional demo camera: resolve the current frame when the scanner frame is tapped. */
  captureFrame?(): QrScanResult | null;
  getPendingDeepLink(): Promise<ParsedJoinPayload | null>;
  onPendingExternalJoin(listener: (payload: ParsedJoinPayload) => void): () => void;
}

function validateNativePayload(raw: NativePendingPayload | null | undefined): ParsedJoinPayload | null {
  if (!raw?.rawPayload) return null;
  // Re-validate defensively across the JS bridge using the exact same strict parser contract.
  return parseJoinPayload(raw.rawPayload);
}

export const capacitorQrScannerBridge: QrScannerBridge = {
  async scanJoinCode(options?: QrScanOptions): Promise<QrScanResult> {
    if (!Capacitor.isNativePlatform()) {
      return {
        cancelled: false,
        fallbackToManual: true,
        unavailable: true,
      };
    }

    try {
      const result = await NativeQrScanner.scanJoinCode(options);
      if (result.cancelled || result.fallbackToManual) {
        return result;
      }
      if (!('rawPayload' in result)) {
        return { cancelled: true, fallbackToManual: false };
      }
      const parsed = parseJoinPayload(result.rawPayload);
      if (!parsed) {
        return { cancelled: true, fallbackToManual: false, invalid: true };
      }
      return {
        cancelled: false,
        fallbackToManual: false,
        code: parsed.code,
        ...(parsed.inviteToken ? { inviteToken: parsed.inviteToken } : {}),
        rawPayload: parsed.rawPayload,
      };
    } catch {
      return { cancelled: false, fallbackToManual: true, unavailable: true };
    }
  },

  async getPendingDeepLink(): Promise<ParsedJoinPayload | null> {
    if (!Capacitor.isNativePlatform()) return null;
    try {
      const res = await NativeQrScanner.getPendingDeepLink();
      return validateNativePayload(res.pending);
    } catch {
      return null;
    }
  },

  onPendingExternalJoin(listener: (payload: ParsedJoinPayload) => void): () => void {
    if (!Capacitor.isNativePlatform()) {
      return () => undefined;
    }
    let disposed = false;
    let handle: PluginListenerHandle | null = null;

    void NativeQrScanner.addListener('pendingExternalJoin', (raw) => {
      const parsed = validateNativePayload(raw);
      if (parsed && !disposed) {
        listener(parsed);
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
};
