'use client';

import {
  t,
  type CatalogItem,
  type LocaleCode,
  type MainQueue,
  type SubQueue,
} from '@qalart/shared';
import { useEffect, useState, type ChangeEvent } from 'react';
import { resolveSafeImageUrl } from '@/lib/images';
import { buildJoinQrPayload } from '@/lib/qr-encode';
import type { PosterSize } from '@/lib/printer';
import { LIBRARY_COLORS, type LibraryColorKey, type LibraryEntry } from '@/v3/look';
import { resolveItemPicture } from '@/v3/screens/operator/helpers';
import { V3PicturePicker } from '@/v3/screens/store/V3PicturePicker';
import {
  POSTER_CHANGE_PIC_LABEL,
  buildV3FixedRootStyle,
  resolveStoreItemLook,
  useV3RootClass,
  type PosterLookOverride,
} from '@/v3/screens/store/v3Root';
import {
  Button,
  Cut,
  Empty,
  Icon,
  Page,
  Section,
  Segmented,
} from '@/v3/ui';
import { RealQrCode } from '@/components/RealQrCode';
import './sign.css';

export interface V3CounterSignProps {
  locale: LocaleCode;
  storeName: string;
  specialty: string;
  queue: MainQueue | null;
  subQueues: SubQueue[];
  catalogItems: CatalogItem[];
  selectedSubId: string;
  posterSize: PosterSize;
  busy: boolean;
  statusMsg: { kind: 'ok' | 'err'; text: string } | null;
  posterLookOverride: PosterLookOverride | null;
  hapticsEnabled?: boolean;
  onSelectSub: (subId: string) => void;
  onSelectPosterSize: (size: PosterSize) => void;
  onCopyCode: () => void;
  onPrintPoster: (opts: { colorHex: string; imageSrc: string | null; framed?: boolean }) => void;
  onUpdatePosterLook: (override: PosterLookOverride) => void;
  onBack: () => void;
  onOpenCreateQueue?: () => void;
}

/**
 * Exact prototype `SC.sign` page with morphing A4 / A5 / table-tent outline,
 * real first-product picture/colour, and "غيّر الصورة" picker button.
 */
export function V3CounterSign({
  locale,
  storeName,
  specialty,
  queue,
  subQueues,
  catalogItems,
  selectedSubId,
  posterSize,
  busy,
  statusMsg,
  posterLookOverride,
  hapticsEnabled = true,
  onSelectSub,
  onSelectPosterSize,
  onCopyCode,
  onPrintPoster,
  onUpdatePosterLook,
  onBack,
  onOpenCreateQueue,
}: V3CounterSignProps) {
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => {
    if (!pickerOpen || typeof window === 'undefined') return;
    const win = window as Window & { __QALART_HANDLE_BACK__?: () => boolean };
    const prev = win.__QALART_HANDLE_BACK__;
    win.__QALART_HANDLE_BACK__ = () => {
      setPickerOpen(false);
      return true;
    };
    return () => {
      win.__QALART_HANDLE_BACK__ = prev;
    };
  }, [pickerOpen]);
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const rootClass = useV3RootClass({ surfaceKey: 't' });

  const selectedSub = selectedSubId
    ? subQueues.find((sq) => sq.id === selectedSubId) ?? null
    : null;
  const displayName = selectedSub && queue ? `${queue.name} · ${selectedSub.name}` : (queue?.name ?? '');
  const displayCode = selectedSub ? selectedSub.code : (queue?.code ?? '');

  const firstItem = catalogItems[0] ?? null;
  const defaultLook = resolveStoreItemLook(
    firstItem,
    specialty,
    posterLookOverride
      ? { libId: posterLookOverride.libId, colorKey: posterLookOverride.colorKey }
      : undefined,
  );

  const activeColorKey: LibraryColorKey = posterLookOverride?.colorKey ?? defaultLook.colorKey;
  const activeColorHex = LIBRARY_COLORS[activeColorKey].bg;
  const activeImageSrc = posterLookOverride?.imageSrc ?? defaultLook.cutout;
  const isUploaded = Boolean(
    posterLookOverride?.isUploaded ||
      (!posterLookOverride?.libId && firstItem && resolveSafeImageUrl(firstItem.imagePath)),
  );
  const itemPic = resolveItemPicture(firstItem, specialty);
  const activeFramed =
    posterLookOverride?.isUploaded === true ||
    (!posterLookOverride?.libId &&
      !posterLookOverride?.imageSrc &&
      itemPic.framed === true);
  const activeFallback = activeFramed
    ? (itemPic.fallbackSrc ?? (itemPic.look.kind === 'library' ? itemPic.look.cutout : undefined))
    : undefined;

  const handleSelectLib = (entry: LibraryEntry) => {
    onUpdatePosterLook({
      libId: entry.id,
      imageSrc: entry.cutout,
      colorKey: entry.colorKey,
      isUploaded: false,
    });
  };

  const handleUploadPosterPic = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || typeof FileReader === 'undefined') return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdatePosterLook({
          imageSrc: reader.result,
          colorKey: activeColorKey,
          isUploaded: true,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div
      className={rootClass}
      dir={dir}
      lang={locale}
      style={buildV3FixedRootStyle(45)}
      id="screen-counter-sign"
      data-testid="counter-sign-screen"
    >
      <Page
        title={t(locale, 'printer.counterSignTitle')}
        colorKey="t"
        className="full"
        backLabel={t(locale, 'common.back')}
        onBack={onBack}
        footer={
          queue ? (
            <>
              <Button
                variant="p"
                icon="print"
                data-testid="open-poster-dialog-btn"
                disabled={busy}
                onClick={() =>
                  onPrintPoster({
                    colorHex: activeColorHex,
                    imageSrc: activeImageSrc,
                    framed: activeFramed,
                  })
                }
              >
                {t(locale, 'printer.printStand')}
              </Button>
            </>
          ) : undefined
        }
      >
        {!queue ? (
          <Empty
            imageSrc={defaultLook.cutout ?? undefined}
            imageFramed={defaultLook.framed === true}
            imageFallbackSrc={itemPic.fallbackSrc}
            title={t(locale, 'printer.noCounterTitle')}
            body={t(locale, 'printer.noCounterBody')}
            action={
              onOpenCreateQueue ? (
                <Button variant="p" onClick={onOpenCreateQueue}>
                  {t(locale, 'queue.createBtn')}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            {subQueues.length > 0 && (
              <div className="chs" role="group" aria-label={t(locale, 'printer.counterSignTitle')}>
                <button
                  type="button"
                  aria-pressed={selectedSubId === ''}
                  onClick={() => onSelectSub('')}
                >
                  {`${t(locale, 'printer.allChip')} · ${
                    queue.status === 'paused' ? t(locale, 'printer.pausedChip') : t(locale, 'printer.liveChip')
                  }`}
                </button>
                {subQueues.map((sq) => (
                  <button
                    key={sq.id}
                    type="button"
                    aria-pressed={selectedSubId === sq.id}
                    data-testid={`counter-sign-subq-${sq.code}`}
                    onClick={() => onSelectSub(sq.id)}
                  >
                    {sq.name}
                  </button>
                ))}
              </div>
            )}

            {statusMsg && (
              <div
                className={`v3-stand-status${statusMsg.kind === 'err' ? ' is-err' : ''}`}
                role="status"
                data-testid="counter-sign-status"
              >
                {statusMsg.text}
              </div>
            )}

            <div className="v3-stand-wrap">
              <button
                type="button"
                className={`stand v3-stand-card is-${posterSize} k-${activeColorKey}`}
                aria-label={t(locale, 'printer.copyCode')}
                onClick={onCopyCode}
              >
                <h2>{storeName || 'Qalart'}</h2>
                <small>{displayName}</small>
                <div className="qrs">
                  <RealQrCode
                    payload={buildJoinQrPayload(displayCode, selectedSub ? null : queue.inviteToken)}
                    size={224}
                    margin={4}
                    label={displayName}
                  />
                </div>
                <b className="num">{displayCode}</b>
              </button>
            </div>

            <Section title={t(locale, 'printer.printPosterTitle')} />
            <Segmented
              items={[
                { id: 'a4', label: t(locale, 'printer.sizeA4') },
                { id: 'a5', label: t(locale, 'printer.sizeA5') },
                { id: 'table_tent', label: t(locale, 'printer.sizeTableTent') },
              ]}
              activeId={posterSize}
              onChange={onSelectPosterSize}
              ariaLabel={t(locale, 'printer.printPosterTitle')}
              hapticsEnabled={hapticsEnabled}
            />

            <div className="v3-stand-meta" style={{ marginTop: 12 }}>
              <p className="v3-stand-hint">{t(locale, 'v3.posterHint')}</p>
              <button
                type="button"
                className="v3-stand-pic-btn"
                data-testid="counter-sign-change-pic-btn"
                onClick={() => setPickerOpen(true)}
              >
                <Icon name="cam" />
                <span>{POSTER_CHANGE_PIC_LABEL[locale]}</span>
              </button>
            </div>
          </>
        )}
      </Page>

      {pickerOpen && queue && (
        <V3PicturePicker
          locale={locale}
          specialty={specialty}
          itemName={firstItem?.name ?? ''}
          colorKey={activeColorKey}
          selectedLibId={posterLookOverride?.libId ?? (defaultLook.kind === 'library' ? defaultLook.id : null)}
          uploadedPhotoUrl={isUploaded ? activeImageSrc : null}
          canUpload
          hapticsEnabled={hapticsEnabled}
          onSelectLibrary={handleSelectLib}
          onSelectColor={(nextKey) =>
            onUpdatePosterLook({
              ...(posterLookOverride ?? {}),
              colorKey: nextKey,
            })
          }
          onUploadFile={handleUploadPosterPic}
          onRemovePhoto={() =>
            onUpdatePosterLook({
              colorKey: activeColorKey,
              isUploaded: false,
            })
          }
          onClose={() => setPickerOpen(false)}
        />
      )}
    </div>
  );
}
