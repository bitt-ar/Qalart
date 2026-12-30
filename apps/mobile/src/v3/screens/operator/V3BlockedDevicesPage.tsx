'use client';

import {
  t,
  type LocaleCode,
  type QueueBanRecord,
  type SubQueue,
} from '@qalart/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatShortDeviceTag } from '@/lib/input-utils';
import { useFlip } from '@/v3/motion';
import { Button, Chips, Field, Page, Skeleton, type ChipItem } from '@/v3/ui';
import { formatStageDigits } from './helpers';

type ExtendedBan = QueueBanRecord & {
  subQueueId?: string | null;
  subQueueName?: string;
};

const BLOCKED_FALLBACK = {
  all: {
    en: 'All',
    ar: 'الكل',
    fr: 'Tous',
    es: 'Todos',
    de: 'Alle',
    tr: 'Tümü',
  },
  main: {
    en: 'Main Queue',
    ar: 'الطابور الرئيسي',
    fr: 'File principale',
    es: 'Cola principal',
    de: 'Hauptwarteschlange',
    tr: 'Ana sıra',
  },
  hint: {
    en: 'Blocked devices cannot rejoin this queue or any of its sub-queues.',
    ar: 'لا يمكن للأجهزة المحظورة الانضمام مجددًا إلى هذا الطابور أو أي من طوابيره الفرعية.',
    fr: 'Les appareils bloqués ne peuvent pas rejoindre cette file ni ses sous-files.',
    es: 'Los dispositivos bloqueados no pueden volver a unirse a esta cola ni a sus subcolas.',
    de: 'Gesperrte Geräte können dieser Warteschlange oder ihren Unterwarteschlangen nicht erneut beitreten.',
    tr: 'Engellenen cihazlar bu sıraya veya alt sıralarına tekrar katılamaz.',
  },
} as const;

function safeText(
  locale: LocaleCode,
  key: 'queue.blockedAllScope' | 'queue.blockedMainOnly' | 'queue.blockedHint',
  fallback: Record<LocaleCode, string>,
): string {
  const value = t(locale, key as never);
  return value && value !== key ? value : fallback[locale];
}

function formatBanDate(ms: number, locale: LocaleCode): string {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  try {
    return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-nu-latn' : locale, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
  }
}

export interface V3BlockedDevicesPageProps {
  locale: LocaleCode;
  queueName: string;
  subQueues?: SubQueue[];
  initialSubQueueId?: string | null;
  bans: QueueBanRecord[];
  loading: boolean;
  error: string | null;
  truncated?: boolean;
  busyDeviceId: string | null;
  onBack: () => void;
  onUnban: (ban: QueueBanRecord) => void;
}

/**
 * Blocked devices sub-page matching `SC.bans` in `docs/app-redesign/full-source/op.js`.
 */
export function V3BlockedDevicesPage({
  locale,
  queueName,
  subQueues = [],
  initialSubQueueId = null,
  bans,
  loading,
  error,
  truncated = false,
  busyDeviceId,
  onBack,
  onUnban,
}: V3BlockedDevicesPageProps) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<string>('all');
  const userPickedRef = useRef(false);
  const autoSelectedForRef = useRef<string | null>(null);

  const extBans = bans as ExtendedBan[];

  const subOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const sq of subQueues) map.set(sq.id, sq.name);
    for (const b of extBans) {
      if (b.subQueueId && !map.has(b.subQueueId)) {
        map.set(b.subQueueId, b.subQueueName?.trim() || b.subQueueId);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [extBans, subQueues]);

  useEffect(() => {
    if (loading || userPickedRef.current) return;
    const key = initialSubQueueId ?? '';
    if (!initialSubQueueId || autoSelectedForRef.current === key) return;
    autoSelectedForRef.current = key;
    const match = extBans.some((b) => b.subQueueId === initialSubQueueId);
    setScope(match ? initialSubQueueId : 'all');
  }, [extBans, initialSubQueueId, loading]);

  const subNameById = useMemo(
    () => new Map(subOptions.map((o) => [o.id, o.name])),
    [subOptions],
  );

  const countByScope = useMemo(() => {
    const counts = new Map<string, number>();
    let main = 0;
    for (const b of extBans) {
      if (b.subQueueId) counts.set(b.subQueueId, (counts.get(b.subQueueId) ?? 0) + 1);
      else main += 1;
    }
    return { main, counts };
  }, [extBans]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return extBans.filter((b) => {
      if (scope === 'main' && b.subQueueId) return false;
      if (scope !== 'all' && scope !== 'main' && b.subQueueId !== scope) return false;
      if (!needle) return true;
      const subName = b.subQueueName?.trim() || (b.subQueueId ? (subNameById.get(b.subQueueId) ?? '') : '');
      return `${b.guestName} ${b.ticketCode} ${subName} ${b.reason} ${b.deviceTag} ${b.guestDeviceId}`
        .toLowerCase()
        .includes(needle);
    });
  }, [extBans, query, scope, subNameById]);

  useFlip(listRef, filtered.map((b) => b.guestDeviceId).join('|'));

  const chipItems: Array<ChipItem<string>> = [
    {
      id: 'all',
      label: safeText(locale, 'queue.blockedAllScope', BLOCKED_FALLBACK.all),
      count: bans.length,
    },
    {
      id: 'main',
      label: safeText(locale, 'queue.blockedMainOnly', BLOCKED_FALLBACK.main),
      count: countByScope.main,
    },
    ...subOptions.map((opt) => ({
      id: opt.id,
      label: opt.name,
      count: countByScope.counts.get(opt.id) ?? 0,
    })),
  ];

  const showChips = subOptions.length > 0;

  return (
    <div data-testid="blocked-devices-screen" id="screen-blocked-devices" className="v3-bans-host">
      <Page
        title={t(locale, 'queue.bannedDevices')}
        subtitle={`${queueName} · ${safeText(locale, 'queue.blockedHint', BLOCKED_FALLBACK.hint)}`}
        backLabel={t(locale, 'common.back')}
        onBack={onBack}
        right={
          <span className="pi num" data-testid="blocked-devices-count">
            {bans.length}
          </span>
        }
      >
        <Field
          type="search"
          data-testid="blocked-devices-search"
          placeholder={t(locale, 'queue.bannedSearchPlaceholder')}
          ariaLabel={t(locale, 'queue.bannedSearchPlaceholder')}
          value={query}
          onValueChange={setQuery}
        />

        {showChips ? (
          <Chips
            items={chipItems}
            activeId={scope}
            ariaLabel={t(locale, 'queue.bannedDevices')}
            onChange={(next) => {
              userPickedRef.current = true;
              setScope(next);
            }}
          />
        ) : null}

        {truncated ? (
          <p className="lead" role="status">
            {t(locale, 'archive.truncatedBanner' as never) !== 'archive.truncatedBanner'
              ? t(locale, 'archive.truncatedBanner' as never)
              : `${bans.length}+`}
          </p>
        ) : null}

        {error ? (
          <p className="errt" role="alert">
            {error}
          </p>
        ) : null}

        {loading ? (
          <Skeleton variant="list" lines={3} />
        ) : filtered.length === 0 ? (
          <p className="nob" data-testid="blocked-devices-empty">
            {t(locale, 'queue.bannedEmpty')}
          </p>
        ) : (
          <div ref={listRef} className="rws" data-testid="blocked-devices-list">
            {filtered.map((ban) => {
              const name = ban.guestName?.trim() || t(locale, 'queue.banAnonymousGuest');
              const digits = ban.ticketCode ? formatStageDigits(ban.ticketCode) : '—';
              const tag = formatShortDeviceTag(ban.guestDeviceId, ban.deviceTag);
              const dateLabel = formatBanDate(ban.bannedAtMs, locale);
              const subName =
                ban.subQueueName?.trim() ||
                (ban.subQueueId ? (subNameById.get(ban.subQueueId) ?? '') : '');
              const isBusy = busyDeviceId === ban.guestDeviceId;

              return (
                <div
                  key={ban.guestDeviceId}
                  className="rw bnc"
                  data-flip={ban.guestDeviceId}
                  data-testid={`blocked-device-row-${ban.guestDeviceId}`}
                >
                  <b className="num bn">{digits}</b>
                  <span className="rt">
                    <b>
                      {name}
                      {subName ? (
                        <small
                          className="v3-ban-sub"
                          data-testid={`blocked-device-subqueue-${ban.guestDeviceId}`}
                        >
                          {' '}· {subName}
                        </small>
                      ) : null}
                    </b>
                    {ban.reason?.trim() ? <small>{ban.reason.trim()}</small> : null}
                    <small>
                      <bdi className="num">
                        {tag}
                        {dateLabel ? ` · ${dateLabel}` : ''}
                      </bdi>
                    </small>
                  </span>
                  <Button
                    variant="sm"
                    className="s"
                    disabled={isBusy}
                    data-testid={`unban-device-${ban.guestDeviceId}`}
                    onClick={() => onUnban(ban)}
                  >
                    {t(locale, 'queue.unbanBtn')}
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </Page>
    </div>
  );
}
