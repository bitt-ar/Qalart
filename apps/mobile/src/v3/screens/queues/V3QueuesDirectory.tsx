'use client';

import {
  t,
  type LocaleCode,
  type MainQueue,
  type SubQueue,
  type SubQueueAvailability,
} from '@qalart/shared';
import { useEffect, useRef } from 'react';
import { getLibraryEntriesByBusiness } from '@/v3/look';
import {
  buildV3FixedRootStyle,
  useV3RootClass,
} from '@/v3/screens/store/v3Root';
import {
  Button,
  Cut,
  Empty,
  Icon,
  IconButton,
  Page,
  Row,
  Section,
} from '@/v3/ui';
import './queues.css';

const LONG_PRESS_MS = 480;
const CARD_COLOR_CYCLE = ['d', 'f', 'e', 'b'] as const;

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

export interface V3QueuesDirectoryProps {
  locale: LocaleCode;
  queues: MainQueue[];
  activeQueueId: string | null;
  subQueuesByQueueId?: Record<string, SubQueue[]>;
  specialty?: string;
  onSelectQueue: (queue: MainQueue) => void;
  onOpenOptions: (queue: MainQueue) => void;
  onOpenQr?: (queue: MainQueue) => void;
  onAddSubQueue?: (queue: MainQueue) => void;
  onOpenSubQueueOptions?: (queue: MainQueue, subQueue: SubQueue) => void;
  onOpenSubQueueQr?: (subQueue: SubQueue) => void;
  onOpenCreate: () => void;
  onBack?: () => void;
}

function QueueCardV3({
  queue,
  index,
  locale,
  cutoutPool,
  onSelect,
  onOpenOptions,
  onOpenQr,
}: {
  queue: MainQueue;
  index: number;
  locale: LocaleCode;
  cutoutPool: string[];
  onSelect: (queue: MainQueue) => void;
  onOpenOptions: (queue: MainQueue) => void;
  onOpenQr?: (queue: MainQueue) => void;
}) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressedRef = useRef(false);

  const clearPress = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => () => clearPress(), []);

  const waiting = queue.waitingCount ?? 0;
  const fanCount = Math.min(3, Math.max(0, waiting));
  const colorKey = CARD_COLOR_CYCLE[index % CARD_COLOR_CYCLE.length];

  return (
    <div
      className={`qcd k-${colorKey}`}
      data-testid={`queue-card-${queue.code}`}
      onContextMenu={(e) => {
        e.preventDefault();
        clearPress();
        longPressedRef.current = false;
        onOpenOptions(queue);
      }}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement | null)?.closest('.qcf button')) return;
        longPressedRef.current = false;
        clearPress();
        timerRef.current = setTimeout(() => {
          longPressedRef.current = true;
          onOpenOptions(queue);
        }, LONG_PRESS_MS);
      }}
      onPointerUp={clearPress}
      onPointerCancel={clearPress}
      onPointerLeave={clearPress}
    >
      <button
        type="button"
        className="qcm"
        aria-label={`${queue.name} ${queue.code}`}
        onClick={() => {
          if (longPressedRef.current) {
            longPressedRef.current = false;
            return;
          }
          onSelect(queue);
        }}
      >
        <span className="v3-qcm-txt">
          <small>{queueStatusLabel(locale, queue)}</small>
          <h2>{queue.name}</h2>
          <p>
            <b className="num">{waiting}</b> {t(locale, 'operator.waitingLabel')}
          </p>
        </span>
        {fanCount > 0 && cutoutPool.length > 0 && (
          <span className="fan" aria-hidden="true">
            {Array.from({ length: fanCount }).map((_, i) => (
              <Cut key={i} src={cutoutPool[(index + i) % cutoutPool.length]!} alt="" />
            ))}
          </span>
        )}
      </button>
      <div className="qcf">
        <bdi className="num">{queue.code}</bdi>
        {onOpenQr && (
          <button
            type="button"
            aria-label={`${t(locale, 'queue.qrCode')} ${queue.name}`}
            data-testid={`queue-dir-qr-${queue.code}`}
            onClick={() => onOpenQr(queue)}
          >
            <Icon name="qr" />
          </button>
        )}
        <button
          type="button"
          aria-label={t(locale, 'queue.menuTitle')}
          data-testid={`queue-dir-more-${queue.code}`}
          onClick={() => onOpenOptions(queue)}
        >
          <Icon name="more" />
        </button>
      </div>
    </div>
  );
}

function SubQueueRowV3({
  queue,
  subQueue,
  locale,
  onOpenOptions,
  onOpenQr,
}: {
  queue: MainQueue;
  subQueue: SubQueue;
  locale: LocaleCode;
  onOpenOptions: (queue: MainQueue, subQueue: SubQueue) => void;
  onOpenQr: (subQueue: SubQueue) => void;
}) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressedRef = useRef(false);

  const clearPress = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => () => clearPress(), []);

  const eff = subQueue.effectiveAvailability;
  const count = subQueue.waitingCount ?? subQueue.activeCount ?? 0;

  return (
    <div
      className="v3-row-collapsing"
      data-testid={`subq-row-${subQueue.code}`}
      onContextMenu={(e) => {
        e.preventDefault();
        clearPress();
        longPressedRef.current = false;
        onOpenOptions(queue, subQueue);
      }}
      onPointerDown={() => {
        longPressedRef.current = false;
        clearPress();
        timerRef.current = setTimeout(() => {
          longPressedRef.current = true;
          onOpenOptions(queue, subQueue);
        }, LONG_PRESS_MS);
      }}
      onPointerUp={clearPress}
      onPointerCancel={clearPress}
      onPointerLeave={clearPress}
    >
      <div className="rw" style={{ paddingInlineEnd: 8 }}>
        <button
          type="button"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            flex: 1,
            minWidth: 0,
            padding: 0,
            background: 'none',
            border: 0,
            color: 'inherit',
            textAlign: 'start',
          }}
          onClick={() => {
            if (longPressedRef.current) {
              longPressedRef.current = false;
              return;
            }
            onOpenOptions(queue, subQueue);
          }}
        >
          <span className="ri">
            <Icon name="door" />
          </span>
          <span className="rt">
            <b>{subQueue.name}</b>
            <small>
              <bdi className="num">{subQueue.code}</bdi> ·{' '}
              <em className={`av ${eff}`}>{availabilityLabel(locale, eff)}</em>
            </small>
          </span>
          <span className="re num">
            {count}
            {subQueue.capacity ? `/${subQueue.capacity}` : ''}
          </span>
        </button>
        <button
          type="button"
          aria-label={`${t(locale, 'subq.qrCode')} ${subQueue.name}`}
          data-testid={`subq-qr-${subQueue.code}`}
          style={{
            width: 36,
            height: 36,
            flex: 'none',
            display: 'grid',
            placeItems: 'center',
            borderRadius: 12,
          }}
          onClick={(e) => {
            e.stopPropagation();
            onOpenQr(subQueue);
          }}
        >
          <Icon name="qr" />
        </button>
      </div>
    </div>
  );
}

/**
 * V3 Queues Directory (`SC.dir` in `op.js`).
 */
export function V3QueuesDirectory({
  locale,
  queues,
  activeQueueId,
  subQueuesByQueueId,
  specialty = 'cafe_bakery',
  onSelectQueue,
  onOpenOptions,
  onOpenQr,
  onAddSubQueue,
  onOpenSubQueueOptions,
  onOpenSubQueueQr,
  onOpenCreate,
  onBack,
}: V3QueuesDirectoryProps) {
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const rootClass = useV3RootClass({ surfaceKey: 't' });
  const cutoutPool = getLibraryEntriesByBusiness(specialty)
    .map((entry) => entry.cutout)
    .filter(Boolean);
  const activeQueue =
    queues.find((q) => q.id === activeQueueId) ?? queues[0] ?? null;
  const activeSubQueues = activeQueue
    ? (subQueuesByQueueId?.[activeQueue.id] ?? [])
    : [];

  return (
    <div
      className={rootClass}
      dir={dir}
      lang={locale}
      style={buildV3FixedRootStyle(45)}
      id="screen-queues"
      data-testid="queues-directory-screen"
    >
      <Page
        title={t(locale, 'queue.directoryTitle')}
        subtitle={t(locale, 'queue.directoryHint')}
        colorKey="t"
        backLabel={t(locale, 'common.back')}
        onBack={onBack}
        right={
          <IconButton
            icon="plus"
            ariaLabel={t(locale, 'queue.createBtn')}
            onClick={onOpenCreate}
          />
        }
      >
        {queues.length === 0 ? (
          <Empty
            imageSrc={cutoutPool[0]}
            title={t(locale, 'queue.noQueuesYet')}
            body={t(locale, 'queue.noQueuesBody')}
            action={
              <Button variant="p" icon="plus" onClick={onOpenCreate}>
                {t(locale, 'queue.createBtn')}
              </Button>
            }
          />
        ) : (
          <>
            <div className="qcds">
              {queues.map((q, index) => (
                <QueueCardV3
                  key={q.id}
                  queue={q}
                  index={index}
                  locale={locale}
                  cutoutPool={cutoutPool}
                  onSelect={onSelectQueue}
                  onOpenOptions={onOpenOptions}
                  onOpenQr={onOpenQr}
                />
              ))}
            </div>

            {activeQueue && (onAddSubQueue || activeSubQueues.length > 0) && (
              <>
                <Section
                  title={t(locale, 'subq.sectionTitle')}
                  end={
                    onAddSubQueue ? (
                      <button
                        type="button"
                        className="lk"
                        onClick={() => onAddSubQueue(activeQueue)}
                      >
                        <Icon name="plus" />
                        {t(locale, 'subq.addBtn')}
                      </button>
                    ) : undefined
                  }
                />
                <p className="hint l">
                  {activeSubQueues.length > 0
                    ? t(locale, 'subq.emptyHint')
                    : t(locale, 'subq.emptyBody')}
                </p>
                {activeSubQueues.length > 0 && (
                  <div className="rws">
                    {activeSubQueues.map((sq) => (
                      <SubQueueRowV3
                        key={sq.id}
                        queue={activeQueue}
                        subQueue={sq}
                        locale={locale}
                        onOpenOptions={(q, s) => onOpenSubQueueOptions?.(q, s)}
                        onOpenQr={(s) => onOpenSubQueueQr?.(s)}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </Page>
    </div>
  );
}
