'use client';

import {
  t,
  type CatalogItem,
  type LocaleCode,
  type MainQueue,
  type SubQueue,
  type ThemePalette,
} from '@qalart/shared';
import { useCallback, useEffect, useState } from 'react';
import {
  capacitorPrinterBridge,
  type PosterSize,
  type QalartPrinterBridge,
} from '@/lib/printer';
import { V3CounterSign } from '@/v3/screens/sign/V3CounterSign';
import {
  loadPosterLookOverride,
  savePosterLookOverride,
  type PosterLookOverride,
} from '@/v3/screens/store/v3Root';

export interface CounterSignViewProps {
  locale: LocaleCode;
  storeName: string;
  queue: MainQueue | null;
  subQueues?: SubQueue[];
  initialSubQueueId?: string;
  printerBridge?: QalartPrinterBridge;
  onBack: () => void;
  onOpenCreateQueue?: () => void;
  onOpenQueueMenu?: (queue: MainQueue) => void;
  /** Optional v3 props (AppShell can pass these directly once wired). */
  catalogItems?: CatalogItem[];
  specialty?: string;
  theme?: ThemePalette;
  isDark?: boolean;
  hapticsEnabled?: boolean;
}

async function fetchImageAsBase64(
  src: string | null,
): Promise<{ imageBase64: string; imageMimeType: 'image/png' | 'image/jpeg' | 'image/webp' } | null> {
  if (!src) return null;
  if (src.startsWith('data:image/')) {
    const match = /^data:(image\/(?:png|jpeg|webp));base64,/i.exec(src);
    if (!match) return null;
    return {
      imageBase64: src,
      imageMimeType: match[1]!.toLowerCase() as 'image/png' | 'image/jpeg' | 'image/webp',
    };
  }
  if (typeof fetch !== 'function') return null;
  try {
    const res = await fetch(src);
    if (!res.ok) return null;
    const blob = await res.blob();
    const mime = blob.type.toLowerCase();
    const imageMimeType =
      mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/webp' ? mime : 'image/webp';
    const dataUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
    if (!dataUrl) return null;
    return { imageBase64: dataUrl, imageMimeType };
  } catch {
    return null;
  }
}

export function CounterSignView({
  locale,
  storeName,
  queue,
  subQueues = [],
  initialSubQueueId = '',
  printerBridge = capacitorPrinterBridge,
  onBack,
  onOpenCreateQueue,
  catalogItems = [],
  specialty = 'cafe_bakery',
  hapticsEnabled = true,
}: CounterSignViewProps) {
  const [selectedSubId, setSelectedSubId] = useState(initialSubQueueId);
  const [posterSize, setPosterSize] = useState<PosterSize>('a4');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [posterLookOverride, setPosterLookOverride] = useState<PosterLookOverride | null>(() =>
    queue ? loadPosterLookOverride(queue.id) : null,
  );

  useEffect(() => {
    setPosterLookOverride(queue ? loadPosterLookOverride(queue.id) : null);
  }, [queue?.id]);

  const selectedSub = selectedSubId
    ? subQueues.find((sq) => sq.id === selectedSubId) ?? null
    : null;
  const displayName = selectedSub && queue ? `${queue.name} · ${selectedSub.name}` : (queue?.name ?? '');
  const displayCode = selectedSub ? selectedSub.code : (queue?.code ?? '');

  const handleCopyCode = useCallback(async () => {
    if (!displayCode) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(displayCode);
      }
    } catch {
      // Clipboard may be blocked in restricted WebViews.
    }
    setStatusMsg({ kind: 'ok', text: `${t(locale, 'printer.codeCopied')} · ${displayCode}` });
  }, [displayCode, locale]);

  const handlePrintPoster = useCallback(
    async (opts: { colorHex: string; imageSrc: string | null; framed?: boolean }) => {
      if (!queue) return;
      setBusy(true);
      setStatusMsg(null);
      try {
        const pic = await fetchImageAsBase64(opts.imageSrc);
        const res = await printerBridge.printQrPoster({
          storeName: storeName || 'Qalart',
          queueName: displayName,
          code: displayCode,
          ...(selectedSub ? {} : { inviteToken: queue.inviteToken }),
          size: posterSize,
          locale,
          colorHex: opts.colorHex,
          ...(pic
            ? {
                imageBase64: pic.imageBase64,
                imageMimeType: pic.imageMimeType,
                ...(opts.framed ? { framed: true } : {}),
              }
            : {}),
        });
        if (res.ok) {
          setStatusMsg({
            kind: 'ok',
            text: `${t(locale, 'printer.posterReady')} · ${displayCode}`,
          });
        } else {
          setStatusMsg({
            kind: 'err',
            text: res.error || t(locale, 'printer.printFailed'),
          });
        }
      } finally {
        setBusy(false);
      }
    },
    [displayCode, displayName, locale, posterSize, printerBridge, queue, selectedSub, storeName],
  );

  const handleUpdatePosterLook = useCallback(
    (next: PosterLookOverride) => {
      setPosterLookOverride(next);
      if (queue) savePosterLookOverride(queue.id, next);
    },
    [queue],
  );

  return (
    <V3CounterSign
      locale={locale}
      storeName={storeName}
      specialty={specialty}
      queue={queue}
      subQueues={subQueues}
      catalogItems={catalogItems}
      selectedSubId={selectedSubId}
      posterSize={posterSize}
      busy={busy}
      statusMsg={statusMsg}
      posterLookOverride={posterLookOverride}
      hapticsEnabled={hapticsEnabled}
      onSelectSub={setSelectedSubId}
      onSelectPosterSize={setPosterSize}
      onCopyCode={() => void handleCopyCode()}
      onPrintPoster={(opts) => void handlePrintPoster(opts)}
      onUpdatePosterLook={handleUpdatePosterLook}
      onBack={onBack}
      onOpenCreateQueue={onOpenCreateQueue}
    />
  );
}
