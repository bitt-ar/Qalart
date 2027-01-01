'use client';

import type { LocaleCode, MainQueue, SubQueue } from '@qalart/shared';
import type { ComponentProps } from 'react';
import {
  V3ConfirmActionSheet,
  V3CreateQueueSheet,
  V3QueueOptionsSheet,
  V3QueueQrSheet,
  V3QueueSettingsSheet,
  V3QueueTvSheet,
} from '@/v3/screens/queues';

// ---------------------------------------------------------------------------
// Operator Queue Sheets (1:1 Qalart Soft Bottom Sheets)
// ---------------------------------------------------------------------------

export function CreateQueueSheet(props: {
  locale: LocaleCode;
  busy: boolean;
  defaultName?: string;
  onClose: () => void;
  onCreate: (input: { name: string; capacity: number | null }) => Promise<void>;
}) {
  return <V3CreateQueueSheet {...props} />;
}

export function QueueOptionsSheet({
  locale,
  queue,
  busy: _busy,
  waitingCount,
  bannedCount,
  showAllQueuesAction = true,
  onClose,
  onQr,
  onTv,
  onTogglePause,
  onSettings,
  onBlockedDevices,
  onAllQueues,
  onCloseQueue,
}: {
  locale: LocaleCode;
  queue: MainQueue;
  busy?: boolean;
  waitingCount?: number;
  bannedCount?: number;
  showAllQueuesAction?: boolean;
  onClose: () => void;
  onQr: () => void;
  onTv: () => void;
  onTogglePause?: () => void;
  onSettings?: () => void;
  onBlockedDevices?: () => void;
  onAllQueues: () => void;
  onCloseQueue?: () => void;
}) {
  return (
    <V3QueueOptionsSheet
      locale={locale}
      queue={queue}
      waitingCount={waitingCount}
      bannedCount={bannedCount}
      showAllQueuesAction={showAllQueuesAction}
      onClose={onClose}
      onQr={onQr}
      onTv={onTv}
      onTogglePause={onTogglePause}
      onSettings={onSettings}
      onBlockedDevices={onBlockedDevices}
      onAllQueues={onAllQueues}
      onCloseQueue={onCloseQueue}
    />
  );
}

export function QueueQrSheet({
  locale,
  queue,
  busy,
  rotatedNotice: _rotatedNotice,
  onClose,
  onRotateInvite,
  onOpenCounterSign,
}: {
  locale: LocaleCode;
  queue: MainQueue;
  busy: boolean;
  rotatedNotice: boolean;
  onClose: () => void;
  onRotateInvite?: () => void;
  onOpenCounterSign?: () => void;
}) {
  return (
    <V3QueueQrSheet
      locale={locale}
      queue={queue}
      busy={busy}
      onClose={onClose}
      onRotateInvite={onRotateInvite}
      onOpenCounterSign={onOpenCounterSign}
    />
  );
}

export function QueueTvSheet(props: ComponentProps<typeof V3QueueTvSheet>) {
  return <V3QueueTvSheet {...props} />;
}

export function QueueSettingsSheet(props: {
  locale: LocaleCode;
  queue: MainQueue;
  busy: boolean;
  onClose: () => void;
  onSave: (patch: { name: string; capacity: number | null }) => Promise<void>;
  onRotateInvite?: () => void;
}) {
  return <V3QueueSettingsSheet {...props} />;
}

export function ConfirmActionSheet(props: {
  locale: LocaleCode;
  title: string;
  body: string;
  confirmLabel: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return <V3ConfirmActionSheet {...props} />;
}

