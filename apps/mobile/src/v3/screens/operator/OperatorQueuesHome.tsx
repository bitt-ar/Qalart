'use client';

import { t, type CatalogItem, type LocaleCode, type MainQueue } from '@qalart/shared';
import { useRef } from 'react';
import { useFlip } from '@/v3/motion';
import { useTapHold } from '@/v3/motion/tapHold';
import { looksForBands, type BandLook } from '@/v3/look';
import { Cut, Digits, Header, Icon, IconButton, PullRefresh } from '@/v3/ui';
import { guestsInQueue, queueStatusLabel } from '../queues/labels';
import { resolveTicketLook } from './helpers';
import { renderStageBanners } from './OperatorStageHome';

export interface OperatorQueuesHomeProps {
  locale: LocaleCode;
  storeName: string;
  queues: MainQueue[];
  catalogItems: readonly CatalogItem[];
  catalogLoading?: boolean;
  specialty?: string | null;
  standardMode: boolean;
  offline: boolean;
  errorMessage: string | null;
  hapticsEnabled?: boolean;
  onOpenDrawer: () => void;
  onOpenQueue: (queue: MainQueue) => void;
  onOpenOptions: (queue: MainQueue) => void;
  onRefresh: () => void | Promise<unknown>;
}

/**
 * Home: every queue is one band of colour from edge to edge, and the bands share the screen.
 * The number is how many guests are in it. A tap goes in, a long press opens its options.
 */
export function OperatorQueuesHome({
  locale,
  storeName,
  queues,
  catalogItems,
  catalogLoading = false,
  specialty,
  standardMode,
  offline,
  errorMessage,
  hapticsEnabled = true,
  onOpenDrawer,
  onOpenQueue,
  onOpenOptions,
  onRefresh,
}: OperatorQueuesHomeProps) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const bind = useTapHold();
  useFlip(listRef, queues.map((q) => q.id).join(','));

  // Pictures, colours and textures come from the shop's own products; two touching bands never share a colour.
  const looks: BandLook[] = standardMode
    ? queues.map((_, i) => resolveTicketLook(null, catalogItems, specialty, true, i))
    : looksForBands(
        queues.map((q) => q.id),
        catalogItems,
        specialty ?? 'cafe_bakery',
      );

  return (
    <div
      className={`vw qhm k-${looks[0]?.colorKey ?? 'a'}${standardMode ? ' ns' : ''}`}
      id="screen-queues"
      data-testid="queues-directory-screen"
    >
      <Header
        left={
          <IconButton icon="menu" data-tour="drawer-btn" ariaLabel={t(locale, 'nav.menu')} onClick={onOpenDrawer} />
        }
        title={storeName}
        right={<span className="ib no" aria-hidden="true" />}
      />
      <div className="scroll">
        <PullRefresh onRefresh={onRefresh} ariaLabel={t(locale, 'queue.refreshBtn')} hapticsEnabled={hapticsEnabled}>
          <div ref={listRef} className="qbs">
            {renderStageBanners({ locale, offline, errorMessage, onRefresh: () => void onRefresh() })}
            {queues.map((q, i) => {
              const look = looks[i]!;
              const count = guestsInQueue(q);
              return (
                <div
                  key={q.id}
                  className={`qb k-${look.colorKey}${q.status === 'paused' ? ' psd' : ''}`}
                  data-flip={q.id}
                  data-testid={`queue-card-${q.code}`}
                >
                  <button
                    type="button"
                    className="qbm"
                    aria-label={`${q.name} ${q.code}, ${count} ${t(locale, 'operator.waitingLabel')}`}
                    {...bind(
                      () => onOpenQueue(q),
                      () => onOpenOptions(q),
                    )}
                  >
                    <span className="qbt">
                      <small>
                        {queueStatusLabel(locale, q)} · <bdi className="num">{q.code}</bdi>
                      </small>
                      <h2>{q.name}</h2>
                    </span>
                    <span className="qbn">
                      <Digits value={count} textureUrl={look.texture} />
                      {!standardMode && !catalogLoading && look.cutout ? (
                        <Cut
                          src={look.cutout}
                          alt=""
                          framed={look.framed === true}
                          fallbackSrc={look.fallbackSrc}
                        />
                      ) : null}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="qbo"
                    aria-label={`${t(locale, 'queue.menuTitle')} ${q.name}`}
                    data-testid={`queue-dir-more-${q.code}`}
                    onClick={() => onOpenOptions(q)}
                  >
                    <Icon name="more" />
                  </button>
                </div>
              );
            })}
          </div>
        </PullRefresh>
      </div>
    </div>
  );
}
