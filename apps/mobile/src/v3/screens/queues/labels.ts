import { t, type LocaleCode, type MainQueue, type SubQueueAvailability } from '@qalart/shared';

export function availabilityLabel(locale: LocaleCode, avail: SubQueueAvailability): string {
  if (avail === 'occupied') return t(locale, 'subq.availabilityOccupied');
  if (avail === 'full') return t(locale, 'subq.availabilityFull');
  if (avail === 'hidden') return t(locale, 'subq.availabilityHidden');
  return t(locale, 'subq.availabilityOpen');
}

const QUEUE_OPEN_LABEL: Record<LocaleCode, string> = {
  en: 'Open',
  ar: 'مفتوح',
  fr: 'Ouvert',
  de: 'Offen',
  es: 'Abierto',
  tr: 'Açık',
};

export function queueStatusLabel(locale: LocaleCode, queue: MainQueue): string {
  if (queue.status === 'paused') return t(locale, 'printer.pausedChip');
  if (queue.status === 'closed') return t(locale, 'queue.closeQueue');
  return QUEUE_OPEN_LABEL[locale];
}

/** Everyone still in the queue: a guest who was called counts until the order is handed over. */
export function guestsInQueue(queue: MainQueue): number {
  return (queue.waitingCount ?? 0) + (queue.servingCount ?? 0);
}
