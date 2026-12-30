'use client';

import { ToastHost, type ToastItem } from '@/v3/ui';

export interface ActiveShellToast {
  id: string;
  testId: string;
  message: string;
  error?: boolean;
  undoLabel?: string;
  undoTestId?: string;
  dismissTestId?: string;
  dismissLabel?: string;
  onUndo?: () => void;
  onDismiss: () => void;
  durationMs?: number;
}

export interface V3ToastHostProps {
  toast: ActiveShellToast | null;
}

/**
 * Adapter around v3 `ToastHost` preserving test IDs for undo/remove/ban/print toasts
 * while adding swipe-away dismissal and the draining undo bar.
 */
export function V3ToastHost({ toast }: V3ToastHostProps) {
  if (!toast) return null;

  const item: ToastItem = {
    id: toast.id,
    message: toast.message,
    error: toast.error,
    undoLabel: toast.undoLabel,
    onUndo: toast.onUndo,
    durationMs: toast.durationMs,
    testId: toast.testId,
    undoTestId: toast.undoTestId,
    dismissTestId: toast.dismissTestId,
    dismissLabel: toast.dismissLabel,
  };

  return <ToastHost toast={item} onDismiss={toast.onDismiss} />;
}
