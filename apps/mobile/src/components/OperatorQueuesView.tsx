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
  V3QueuesDirectory,
} from '@/v3/screens/queues';

export interface QueuesDirectoryProps {
  locale: LocaleCode;
  queues: MainQueue[];
  activeQueueId: string | null;
  subQueuesByQueueId?: Record<string, SubQueue[]>;
  specialty?: string;
  onSelectQueue: (queue: MainQueue) => void;
  onOpenOptions: (queue: MainQueue) => void;
  onOpenQr?: (queue: MainQueue) => void;
  onAddSubQueue?: (queueId: string) => void;
  onOpenSubQueueOptions?: (queueId: string, subQueue: SubQueue) => void;
  onOpenSubQueueQr?: (subQueue: SubQueue) => void;
  onOpenCreate: () => void;
  onBack?: () => void;
}

export function QueuesDirectory({
  onAddSubQueue,
  onOpenSubQueueOptions,
  onOpenSubQueueQr,
  ...rest
}: QueuesDirectoryProps) {
  return (
    <V3QueuesDirectory
      {...rest}
      onAddSubQueue={onAddSubQueue ? (q) => onAddSubQueue(q.id) : undefined}
      onOpenSubQueueOptions={
        onOpenSubQueueOptions ? (q, sq) => onOpenSubQueueOptions(q.id, sq) : undefined
      }
      onOpenSubQueueQr={onOpenSubQueueQr ? (sq) => onOpenSubQueueQr(sq) : undefined}
    />
  );
}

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
  subQueues,
  activeSubFilterId,
  bannedCount,
  onSelectSubFilter,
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
  subQueues?: SubQueue[];
  activeSubFilterId?: string;
  bannedCount?: number;
  onSelectSubFilter?: (subId: string) => void;
  showAllQueuesAction?: boolean;
  onClose: () => void;
  onQr: () => void;
  onTv: () => void;
  onTogglePause: () => void;
  onSettings: () => void;
  onBlockedDevices?: () => void;
  onAllQueues: () => void;
  onCloseQueue: () => void;
}) {
  return (
    <V3QueueOptionsSheet
      locale={locale}
      queue={queue}
      waitingCount={waitingCount}
      subQueues={subQueues}
      activeSubFilterId={activeSubFilterId}
      bannedCount={bannedCount}
      onSelectSubFilter={onSelectSubFilter}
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
  onRotateInvite: () => void;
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
  onRotateInvite: () => void;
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

