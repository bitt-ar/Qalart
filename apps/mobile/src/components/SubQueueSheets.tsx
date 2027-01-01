'use client';

import type {
  CreateSubQueueInput,
  LocaleCode,
  SubQueue,
  UpdateSubQueueInput,
} from '@qalart/shared';
import {
  V3CreateSubQueueSheet,
  V3SubQueueOptionsSheet,
  V3SubQueueQrSheet,
  V3SubQueueRenameSheet,
  V3SubQueueSettingsSheet,
} from '@/v3/screens/queues';

const POSITIVE_INT_RE = /^[1-9]\d*$/;
const MAX_CAPACITY = 100_000;

export function parseStrictCapacity(
  raw: string,
): { ok: true; value: number | null } | { ok: false } {
  const trimmed = raw.trim();
  if (trimmed === '') return { ok: true, value: null };
  if (!POSITIVE_INT_RE.test(trimmed)) return { ok: false };
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > MAX_CAPACITY) {
    return { ok: false };
  }
  return { ok: true, value: parsed };
}

export function CreateSubQueueSheet(props: {
  locale: LocaleCode;
  busy: boolean;
  onClose: () => void;
  onCreate: (input: CreateSubQueueInput) => Promise<void>;
}) {
  return <V3CreateSubQueueSheet {...props} />;
}

export function SubQueueOptionsSheet(props: {
  locale: LocaleCode;
  subQueue: SubQueue;
  busy: boolean;
  onClose: () => void;
  onQr: () => void;
  onRename?: () => void;
  onToggleOccupied?: () => void;
  onSettings?: () => void;
  onBlockedDevices?: () => void;
  onDelete?: () => void;
}) {
  return <V3SubQueueOptionsSheet {...props} />;
}

export function SubQueueQrSheet(props: {
  locale: LocaleCode;
  subQueue: SubQueue;
  onClose: () => void;
}) {
  return <V3SubQueueQrSheet {...props} />;
}

export function SubQueueRenameSheet(props: {
  locale: LocaleCode;
  subQueue: SubQueue;
  busy: boolean;
  onClose: () => void;
  onSave: (name: string) => Promise<void>;
}) {
  return <V3SubQueueRenameSheet {...props} />;
}

export function SubQueueSettingsSheet(props: {
  locale: LocaleCode;
  subQueue: SubQueue;
  busy: boolean;
  onClose: () => void;
  onSave: (patch: UpdateSubQueueInput) => Promise<void>;
}) {
  return <V3SubQueueSettingsSheet {...props} />;
}
