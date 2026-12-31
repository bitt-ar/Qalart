'use client';

import {
  t,
  type CatalogItem,
  type LocaleCode,
  type MainQueue,
  type SubQueue,
  type Ticket,
} from '@qalart/shared';
import { useCallback, useEffect, useState } from 'react';
import { registerBackHandler } from '@/lib/motion';
import { pickNowServingTicket, previewTvBoardChime, sortTvWaitingList } from '@/lib/tv-board';
import { V3TvBoardView } from '@/v3/screens/tv';

export interface TvBoardSessionInfo {
  broadcasting: boolean;
  url: string | null;
  ip: string | null;
  port: number | null;
  detectedIps: string[];
  setupQrSvg: string | null;
  clients: number;
  error: string | null;
}

export interface TvBoardViewProps {
  locale: LocaleCode;
  storeName: string;
  specialty?: string;
  standardMode?: boolean;
  catalogItems?: readonly CatalogItem[];
  queue: MainQueue | null;
  tickets: Ticket[];
  subQueues?: SubQueue[];
  isOffline?: boolean;
  session: TvBoardSessionInfo;
  voiceEnabled?: boolean;
  onToggleVoice?: () => void;
  lastAnnouncement?: {
    ticketCode: string;
    calledByIdentity?: string | null;
    subQueueName?: string | null;
  } | null;
  onBack: () => void;
  onToggleBroadcast: () => void;
  onOpenCreateQueue?: () => void;
  onOpenQueueMenu?: (queue: MainQueue) => void;
}

/**
 * Thin container around `V3TvBoardView` owning state, copy/open side effects,
 * and hardware back registration for the background broadcast sheet.
 */
export function TvBoardView({
  locale,
  storeName,
  specialty = 'cafe_bakery',
  standardMode = false,
  catalogItems = [],
  queue,
  tickets,
  subQueues = [],
  isOffline = false,
  session,
  voiceEnabled = true,
  onToggleVoice,
  lastAnnouncement = null,
  onBack,
  onToggleBroadcast,
  onOpenCreateQueue,
  onOpenQueueMenu,
}: TvBoardViewProps) {
  const [ipsOpen, setIpsOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [toastText, setToastText] = useState<string | null>(null);

  const handleCloseInfo = useCallback(() => {
    setInfoOpen(false);
  }, []);

  useEffect(() => {
    if (!infoOpen) return;
    return registerBackHandler(() => {
      handleCloseInfo();
      return true;
    });
  }, [handleCloseInfo, infoOpen]);

  const activeTickets = tickets.filter(
    (tk) => tk.status === 'waiting' || tk.status === 'called' || tk.status === 'en_route',
  );
  const serving = pickNowServingTicket(activeTickets, queue?.nowServingSeq);
  const waitingOnly = sortTvWaitingList(activeTickets, serving?.id);

  const displayUrl = session.url ?? '';

  const copyUrl = async (urlToCopy: string) => {
    if (!urlToCopy) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(urlToCopy);
      }
    } catch {
      // Ignore clipboard restrictions.
    }
    setToastText(`${t(locale, 'tv.copied')} · ${urlToCopy}`);
  };

  const openUrl = () => {
    if (!displayUrl) return;
    try {
      if (typeof window !== 'undefined' && typeof window.open === 'function') {
        window.open(displayUrl, '_blank', 'noopener,noreferrer');
      }
    } catch {
      // Ignore popup restrictions.
    }
  };

  return (
    <V3TvBoardView
      locale={locale}
      storeName={storeName}
      specialty={specialty}
      standardMode={standardMode}
      catalogItems={catalogItems}
      queue={queue}
      serving={serving}
      waitingOnly={waitingOnly}
      subQueues={subQueues}
      isOffline={isOffline}
      session={session}
      voiceEnabled={voiceEnabled}
      lastAnnouncement={lastAnnouncement}
      toastText={toastText}
      onToastDismiss={() => setToastText(null)}
      infoOpen={infoOpen}
      ipsOpen={ipsOpen}
      onBack={onBack}
      onOpenInfo={() => setInfoOpen(true)}
      onCloseInfo={handleCloseInfo}
      onToggleIps={() => setIpsOpen((prev) => !prev)}
      onToggleBroadcast={onToggleBroadcast}
      onToggleVoice={() => onToggleVoice?.()}
      onPreviewChime={previewTvBoardChime}
      onCopyUrl={(url) => void copyUrl(url)}
      onOpenUrl={openUrl}
      onOpenCreateQueue={onOpenCreateQueue}
      onOpenQueueMenu={onOpenQueueMenu}
    />
  );
}
