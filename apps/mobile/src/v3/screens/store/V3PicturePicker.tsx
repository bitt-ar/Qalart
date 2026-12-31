'use client';

import { t, type LocaleCode } from '@qalart/shared';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type AnimationEvent,
  type ChangeEvent,
  type CSSProperties,
} from 'react';
import {
  LIBRARY_COLORS,
  getLibraryEntriesByBusiness,
  matchLibraryByName,
  type LibraryColorKey,
  type LibraryEntry,
} from '@/v3/look';
import {
  segmentSubjectCutout,
  subscribeCutoutModuleState,
  type SubjectCutoutReason,
} from '@/lib/subject-cutout';
import type { PhotoChoice, PhotoPickState } from '@/lib/product-photo';
import {
  Button,
  Chips,
  Cut,
  Icon,
  Page,
  Segmented,
} from '@/v3/ui';
import { triggerHaptic } from '@/v3/motion';
import {
  Sparkle,
  V3PrepareStars,
  V3RevealStars,
  useV3PageVisible,
} from './V3AiStars';
import { useV3SlidePage } from './useV3SlidePage';
import {
  OWN_PHOTO_HONEST_HINT,
  V3_ALL_COLOR_KEYS,
  buildV3FixedRootStyle,
  useV3RootClass,
} from './v3Root';
import './store.css';

const CUTOUT_COPY: Record<
  LocaleCode,
  {
    before: string;
    after: string;
    processing: string;
    cutoutReady: string;
    fallbackOffline: string;
    fallbackDownloading: string;
    fallbackUnavailable: string;
    fallbackNoSubject: string;
  }
> = {
  en: {
    before: 'Before',
    after: 'After',
    processing: 'Cutting out background on this device…',
    cutoutReady: 'Background removed on-device. Your photo never leaves this phone.',
    fallbackOffline: 'Offline before first download — kept in a clean rounded crop.',
    fallbackDownloading: 'Downloading on-device cutout tool — kept in a rounded crop for now.',
    fallbackUnavailable: 'On-device cutout unavailable — kept in a clean rounded crop.',
    fallbackNoSubject: 'No clear subject found — kept in a clean rounded crop.',
  },
  ar: {
    before: 'قبل',
    after: 'بعد',
    processing: 'جارٍ فصل الخلفية على الجهاز…',
    cutoutReady: 'فُصلت الخلفية على جهازك. صورتك لا تغادر الهاتف.',
    fallbackOffline: 'دون اتصال قبل أول تنزيل — تُعرض الصورة بقصّ دائري نظيف.',
    fallbackDownloading: 'جارٍ تنزيل أداة القصّ على الجهاز — تُعرض بقصّ دائري حالياً.',
    fallbackUnavailable: 'القصّ على الجهاز غير متاح هنا — تُعرض بقصّ دائري نظيف.',
    fallbackNoSubject: 'لم يُعثر على عنصر واضح — تُعرض بقصّ دائري نظيف.',
  },
  fr: {
    before: 'Avant',
    after: 'Après',
    processing: 'Détourage sur l’appareil…',
    cutoutReady: 'Fond retiré sur l’appareil. La photo ne quitte jamais ce téléphone.',
    fallbackOffline: 'Hors ligne avant le premier téléchargement — cadrage arrondi conservé.',
    fallbackDownloading: 'Téléchargement de l’outil local — cadrage arrondi pour le moment.',
    fallbackUnavailable: 'Détourage local indisponible — cadrage arrondi conservé.',
    fallbackNoSubject: 'Sujet peu clair — cadrage arrondi conservé.',
  },
  de: {
    before: 'Vorher',
    after: 'Nachher',
    processing: 'Hintergrund wird auf dem Gerät entfernt…',
    cutoutReady: 'Hintergrund lokal entfernt. Das Foto verlässt dieses Gerät nie.',
    fallbackOffline: 'Offline vor dem ersten Download — runder Zuschnitt bleibt aktiv.',
    fallbackDownloading: 'Lokales Freistell-Modul wird geladen — vorerst runder Zuschnitt.',
    fallbackUnavailable: 'Lokales Freistellen nicht verfügbar — runder Zuschnitt bleibt aktiv.',
    fallbackNoSubject: 'Kein klares Motiv erkannt — runder Zuschnitt bleibt aktiv.',
  },
  es: {
    before: 'Antes',
    after: 'Después',
    processing: 'Recortando fondo en el dispositivo…',
    cutoutReady: 'Fondo quitado en el dispositivo. Tu foto nunca sale del teléfono.',
    fallbackOffline: 'Sin conexión antes de la primera descarga — recorte redondeado.',
    fallbackDownloading: 'Descargando herramienta local — recorte redondeado por ahora.',
    fallbackUnavailable: 'Recorte local no disponible — recorte redondeado limpio.',
    fallbackNoSubject: 'No se detectó un sujeto claro — recorte redondeado limpio.',
  },
  tr: {
    before: 'Önce',
    after: 'Sonra',
    processing: 'Arka plan cihazda kaldırılıyor…',
    cutoutReady: 'Arka plan cihazda kaldırıldı. Fotoğraf telefonunuzdan çıkmaz.',
    fallbackOffline: 'İlk indirme öncesi çevrimdışı — yuvarlatılmış kırpma kullanılıyor.',
    fallbackDownloading: 'Cihaz içi kesme aracı indiriliyor — şimdilik yuvarlatılmış kırpma.',
    fallbackUnavailable: 'Cihaz içi kesme kullanılamıyor — temiz yuvarlatılmış kırpma.',
    fallbackNoSubject: 'Net bir nesne bulunamadı — temiz yuvarlatılmış kırpma.',
  },
};

function fallbackNoteForReason(
  locale: LocaleCode,
  reason: SubjectCutoutReason | undefined,
): string {
  const copy = CUTOUT_COPY[locale];
  if (reason === 'offline') return copy.fallbackOffline;
  if (reason === 'downloading') return copy.fallbackDownloading;
  if (reason === 'no_subject') return copy.fallbackNoSubject;
  if (reason === 'web' || reason === 'no_play_services') return OWN_PHOTO_HONEST_HINT[locale];
  return copy.fallbackUnavailable;
}

const cutoutCache = new Map<string, { cutoutDataUrl: string; colorKey: LibraryColorKey }>();

/** Results whose reveal burst already played; compact keys so data URLs are not retained. */
const revealedResults = new Set<string>();

function revealKeyFor(
  sourceUrl: string | null | undefined,
  preparedUrl: string,
): string {
  const source = sourceUrl ?? '';
  return `${source.length}:${source.slice(-48)}|${preparedUrl.length}:${preparedUrl.slice(-48)}`;
}

/**
 * Stores a completed on-device subject cut-out so reopening the picker for the
 * same photo shows the `.baf` before/after view immediately without re-running ML Kit.
 */
export function primeCutoutCache(
  sourceUrl: string,
  cutoutDataUrl: string,
  colorKey: LibraryColorKey,
): void {
  if (!sourceUrl || !cutoutDataUrl) return;
  cutoutCache.set(sourceUrl, { cutoutDataUrl, colorKey });
}

export interface V3PicturePickerProps {
  closing?: boolean;
  locale: LocaleCode;
  specialty: string;
  itemName: string;
  colorKey: LibraryColorKey;
  selectedLibId: string | null;
  uploadedPhotoUrl: string | null;
  uploadedFramed?: boolean;
  photoPick?: PhotoPickState | null;
  uploading?: boolean;
  canUpload?: boolean;
  hapticsEnabled?: boolean;
  onSelectLibrary: (entry: LibraryEntry) => void;
  onSelectColor: (colorKey: LibraryColorKey) => void;
  onUploadFile?: (event: ChangeEvent<HTMLInputElement>) => void;
  onPhotoChoiceChange?: (choice: PhotoChoice) => void;
  onRemovePhoto?: () => void;
  onClose: () => void;
}

function libraryEntryLabel(entry: LibraryEntry, locale: LocaleCode): string {
  if (entry.labelKey) return t(locale, entry.labelKey as Parameters<typeof t>[1]);
  const list = entry.keywords[locale] ?? entry.keywords.en;
  const label = list[0] ?? entry.id;
  return label.charAt(0).toLocaleUpperCase(locale) + label.slice(1);
}

type PhotoSampleId = 'p_cake' | 'p_shoe' | 'p_shampoo';
const PHOTO_SAMPLE_ORDER: readonly PhotoSampleId[] = ['p_cake', 'p_shoe', 'p_shampoo'];
const PHOTO_SAMPLES: Record<
  PhotoSampleId,
  { src: string; cutout: string; texture: string; colorKey: LibraryColorKey; labelKey: string }
> = {
  p_cake: {
    src: '/assets/samples/p_cake.webp',
    cutout: '/assets/samples/p_cake_c.webp',
    texture: '/assets/samples/p_cake_t.webp',
    colorKey: 'e',
    labelKey: 'v3.sampleCake',
  },
  p_shoe: {
    src: '/assets/samples/p_shoe.webp',
    cutout: '/assets/samples/p_shoe_c.webp',
    texture: '/assets/samples/p_shoe_t.webp',
    colorKey: 'g',
    labelKey: 'v3.sampleShoe',
  },
  p_shampoo: {
    src: '/assets/samples/p_shampoo.webp',
    cutout: '/assets/samples/p_shampoo_c.webp',
    texture: '/assets/samples/p_shampoo_t.webp',
    colorKey: 'b',
    labelKey: 'v3.sampleShampoo',
  },
};

/**
 * V3 Picture Picker page (`SH.photo` / `LONG` in `op2.js`).
 * Supports library search/matching and owner-uploaded photos:
 * - On Android with ML Kit Subject Segmentation available on-device, shows the
 *   prototype `.baf` before/after comparison and auto-picks a contrasting card color.
 * - On web, offline before first module download, without Play Services, or on
 *   failure, falls back cleanly to a rounded crop with an honest status note.
 */
export function V3PicturePicker({
  closing = false,
  locale,
  specialty,
  itemName,
  colorKey,
  selectedLibId,
  uploadedPhotoUrl,
  uploadedFramed = true,
  photoPick = null,
  uploading = false,
  canUpload = false,
  hapticsEnabled = true,
  onSelectLibrary,
  onSelectColor,
  onUploadFile,
  onPhotoChoiceChange,
  onRemovePhoto,
  onClose,
}: V3PicturePickerProps) {
  const [mode, setMode] = useState<'lib' | 'mine'>(
    uploadedPhotoUrl || photoPick ? 'mine' : 'lib',
  );
  const [sample, setSample] = useState<{
    id: PhotoSampleId;
    src: string;
    cutout: string;
    texture: string;
  } | null>(null);
  const [floodState, setFloodState] = useState<{
    id: number;
    color: string;
    x: number;
    y: number;
  } | null>(null);
  const [revealState, setRevealState] = useState<{
    key: string;
    active: boolean;
  } | null>(null);
  const [cutoutState, setCutoutState] = useState<{
    status: 'idle' | 'processing' | 'cutout' | 'fallback';
    sourceUrl: string | null;
    cutoutDataUrl: string | null;
    reason?: SubjectCutoutReason;
  }>(() => {
    const cached = uploadedPhotoUrl ? cutoutCache.get(uploadedPhotoUrl) : undefined;
    if (cached && uploadedPhotoUrl) {
      return {
        status: 'cutout',
        sourceUrl: uploadedPhotoUrl,
        cutoutDataUrl: cached.cutoutDataUrl,
      };
    }
    return { status: 'idle', sourceUrl: null, cutoutDataUrl: null };
  });
  const previewRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const onSelectColorRef = useRef(onSelectColor);
  onSelectColorRef.current = onSelectColor;
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const pageVisible = useV3PageVisible();
  const rootClass = useV3RootClass({ surfaceKey: 't' });
  const copy = CUTOUT_COPY[locale];
  const slide = useV3SlidePage({ closing, onClose, systemBack: true });

  useEffect(() => {
    if (uploadedPhotoUrl) setSample(null);
  }, [uploadedPhotoUrl]);

  useEffect(() => {
    if (!uploadedPhotoUrl) {
      setCutoutState({ status: 'idle', sourceUrl: null, cutoutDataUrl: null });
      return;
    }
    const cached = cutoutCache.get(uploadedPhotoUrl);
    if (cached) {
      setCutoutState({
        status: 'cutout',
        sourceUrl: uploadedPhotoUrl,
        cutoutDataUrl: cached.cutoutDataUrl,
      });
      return;
    }
    if (!uploadedPhotoUrl.startsWith('data:image/')) {
      setCutoutState({ status: 'idle', sourceUrl: uploadedPhotoUrl, cutoutDataUrl: null });
      return;
    }
    let cancelled = false;
    let cleanupListener: (() => void) | null = null;
    setCutoutState({ status: 'processing', sourceUrl: uploadedPhotoUrl, cutoutDataUrl: null });
    void subscribeCutoutModuleState((state) => {
      if (cancelled) return;
      if (state === 'downloading') {
        setCutoutState({
          status: 'fallback',
          sourceUrl: uploadedPhotoUrl,
          cutoutDataUrl: null,
          reason: 'downloading',
        });
      }
    }).then((fn) => {
      if (cancelled) fn();
      else cleanupListener = fn;
    });
    void segmentSubjectCutout(uploadedPhotoUrl).then((result) => {
      if (cancelled) return;
      if (result.ok) {
        cutoutCache.set(uploadedPhotoUrl, {
          cutoutDataUrl: result.cutoutDataUrl,
          colorKey: result.colorKey,
        });
        setCutoutState({
          status: 'cutout',
          sourceUrl: uploadedPhotoUrl,
          cutoutDataUrl: result.cutoutDataUrl,
        });
        onSelectColorRef.current(result.colorKey);
      } else {
        setCutoutState({
          status: 'fallback',
          sourceUrl: uploadedPhotoUrl,
          cutoutDataUrl: null,
          reason: result.reason,
        });
      }
    });
    return () => {
      cancelled = true;
      cleanupListener?.();
    };
  }, [uploadedPhotoUrl]);

  const matched = useMemo(() => {
    const primary = matchLibraryByName(itemName, getLibraryEntriesByBusiness(specialty)[0]?.business);
    return primary ? [primary] : [];
  }, [itemName, specialty]);

  const entries = useMemo(() => {
    const businessList = getLibraryEntriesByBusiness(specialty);
    const ordered: LibraryEntry[] = [];
    for (const item of [...matched, ...businessList]) {
      if (!ordered.some((existing) => existing.id === item.id)) {
        ordered.push(item);
      }
    }
    return ordered;
  }, [matched, specialty]);

  const activePreviewLib = useMemo(
    () =>
      entries.find((e) => e.id === selectedLibId) ??
      matched[0] ??
      entries[0] ??
      null,
    [entries, matched, selectedLibId],
  );

  const handleColorPick = (nextKey: LibraryColorKey, btn: HTMLButtonElement | null) => {
    const rect = previewRef.current?.getBoundingClientRect();
    const btnRect = btn?.getBoundingClientRect();
    const x =
      rect && btnRect && rect.width > 0
        ? Math.round(((btnRect.left + btnRect.width / 2 - rect.left) / rect.width) * 100)
        : 50;
    const y =
      rect && btnRect && rect.height > 0
        ? Math.round(((btnRect.top + btnRect.height / 2 - rect.top) / rect.height) * 100)
        : 50;
    setFloodState({
      id: Date.now(),
      color: LIBRARY_COLORS[nextKey].bg,
      x: Math.max(0, Math.min(100, x)),
      y: Math.max(0, Math.min(100, y)),
    });
    triggerHaptic('tick', hapticsEnabled);
    onSelectColor(nextKey);
  };

  const floodStyle: CSSProperties | undefined = floodState
    ? ({
        '--flood-color': floodState.color,
        '--flood-x': `${floodState.x}%`,
        '--flood-y': `${floodState.y}%`,
      } as CSSProperties)
    : undefined;

  const showCutout =
    Boolean(uploadedPhotoUrl) &&
    cutoutState.status === 'cutout' &&
    cutoutState.sourceUrl === uploadedPhotoUrl &&
    Boolean(cutoutState.cutoutDataUrl);

  const previewUrl = photoPick?.sourceUrl ?? uploadedPhotoUrl;

  const baf = sample
    ? { before: sample.src, cutout: sample.cutout, texture: sample.texture as string | null }
    : showCutout && uploadedPhotoUrl && cutoutState.cutoutDataUrl
      ? {
          before: uploadedPhotoUrl,
          cutout: cutoutState.cutoutDataUrl,
          texture: activePreviewLib?.texture ?? null,
        }
      : null;

  const preparedUrl =
    !sample &&
    photoPick?.phase === 'ready' &&
    photoPick.choice === 'prepared'
      ? photoPick.preparedUrl
      : null;
  const preparedKey = preparedUrl
    ? revealKeyFor(photoPick?.sourceUrl ?? uploadedPhotoUrl, preparedUrl)
    : null;

  useEffect(() => {
    if (!preparedKey) {
      setRevealState((prev) => (prev?.active ? { ...prev, active: false } : prev));
      return;
    }
    if (revealedResults.has(preparedKey)) return;
    revealedResults.add(preparedKey);
    setRevealState({ key: preparedKey, active: true });
  }, [preparedKey]);

  const revealActive =
    preparedKey !== null &&
    ((revealState?.key === preparedKey && revealState.active) ||
      !revealedResults.has(preparedKey));

  const handleRevealEnd = (event: AnimationEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    setRevealState((prev) => (prev?.active ? { ...prev, active: false } : prev));
  };

  const uploadWithSampleClear = (event: ChangeEvent<HTMLInputElement>) => {
    setSample(null);
    onUploadFile?.(event);
  };

  return (
    <div
      ref={slide.ref}
      className={`${rootClass} v3-slide-page`}
      dir={dir}
      lang={locale}
      style={buildV3FixedRootStyle(46)}
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'v3.photo')}
      data-testid="v3-picture-picker"
      onPointerDown={slide.handlers.onPointerDown}
      onClickCapture={slide.handlers.onClickCapture}
    >
      <Page
        title={t(locale, 'v3.photo')}
        colorKey="t"
        className="lp"
        backLabel={t(locale, 'common.back')}
        onBack={onClose}
        footer={
          <Button variant="p" onClick={onClose}>
            {t(locale, 'v3.use')}
          </Button>
        }
      >
        <Segmented
          items={[
            { id: 'lib', label: t(locale, 'v3.lib') },
            { id: 'mine', label: t(locale, 'v3.mine') },
          ]}
          activeId={mode}
          onChange={setMode}
          ariaLabel={t(locale, 'v3.photo')}
          hapticsEnabled={hapticsEnabled}
        />

        {mode === 'lib' ? (
          <>
            <p className="lead">
              {matched.length > 0 && itemName.trim()
                ? `${t(locale, 'v3.libS')}: ${itemName.trim()}`
                : t(locale, 'v3.nomatch')}
            </p>
            <div className="lbg" role="group" aria-label={t(locale, 'v3.lib')}>
              {entries.map((entry) => {
                const isSelected = !uploadedPhotoUrl && (selectedLibId ?? activePreviewLib?.id) === entry.id;
                const label = libraryEntryLabel(entry, locale);
                return (
                  <button
                    key={entry.id}
                    type="button"
                    className={`k-${entry.colorKey}`}
                    aria-pressed={isSelected}
                    aria-label={label}
                    onClick={() => {
                      triggerHaptic('tick', hapticsEnabled);
                      onSelectLibrary(entry);
                    }}
                  >
                    <img src={entry.cutout} alt="" draggable={false} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <>
            <p className="lead" role="status" aria-live="polite">
              {t(locale, 'v3.mineS')}
            </p>
            {photoPick && !sample ? (
              <>
                {photoPick.phase === 'preparing' ? (
                  uploading ? (
                    <div
                      ref={previewRef}
                      key={floodState?.id ?? 'preparing'}
                      className={`v3-photo-preview-card v3-picker-flood k-${colorKey}${floodState ? ' is-flooding' : ''}`}
                      style={floodStyle}
                    >
                      {previewUrl ? (
                        <img
                          src={previewUrl}
                          alt={itemName || t(locale, 'v3.photo')}
                          className="v3-own-crop"
                          draggable={false}
                        />
                      ) : null}
                      <span className="v3-store-upl-badge" role="status" aria-live="polite">
                        {t(locale, 'catalog.uploadingPhoto')}
                      </span>
                    </div>
                  ) : (
                    <div
                      ref={previewRef}
                      key={floodState?.id ?? 'preparing'}
                      className={`v3-photo-preview-card v3-photo-preview-card--preparing v3-picker-flood k-${colorKey}${floodState ? ' is-flooding' : ''}`}
                      style={floodStyle}
                    >
                      {previewUrl ? (
                        <div className="v3-ai-photo">
                          <img
                            src={previewUrl}
                            alt={itemName || t(locale, 'v3.photo')}
                            className="v3-own-crop"
                            draggable={false}
                          />
                          <V3PrepareStars paused={!pageVisible} />
                        </div>
                      ) : null}
                      <p className="v3-photo-status" role="status" aria-live="polite">
                        <Sparkle className="v3-photo-status-star" />
                        <span>{copy.processing}</span>
                      </p>
                    </div>
                  )
                ) : photoPick.phase === 'ready' &&
                  photoPick.choice === 'prepared' &&
                  photoPick.preparedUrl ? (
                  <div className="baf" ref={previewRef} data-testid="v3-cutout-compare">
                    <figure>
                      <img
                        src={previewUrl ?? ''}
                        alt={t(locale, 'v3.before')}
                        draggable={false}
                      />
                      <figcaption>{t(locale, 'v3.before')}</figcaption>
                    </figure>
                    <figure
                      key={floodState?.id ?? 'cutout'}
                      className={`k-${colorKey} v3-picker-flood${floodState ? ' is-flooding' : ''}`}
                      style={floodStyle}
                    >
                      {activePreviewLib?.texture ? (
                        <b
                          className="num dg"
                          style={{ backgroundImage: `url(${activePreviewLib.texture})` }}
                          aria-hidden="true"
                        >
                          07
                        </b>
                      ) : null}
                      <Cut src={photoPick.preparedUrl} alt={t(locale, 'v3.after')} />
                      {revealActive ? (
                        <div
                          className={`v3-reveal${pageVisible ? '' : ' is-motion-paused'}`}
                          data-testid="v3-reveal"
                          aria-hidden="true"
                          onAnimationEnd={handleRevealEnd}
                        >
                          <span className="v3-reveal-photo">
                            {previewUrl ? (
                              <img src={previewUrl} alt="" draggable={false} />
                            ) : null}
                          </span>
                          <V3RevealStars />
                        </div>
                      ) : null}
                      <figcaption>{t(locale, 'v3.after')}</figcaption>
                      {uploading && !revealActive ? (
                        <span className="v3-store-upl-badge" role="status" aria-live="polite">
                          {t(locale, 'catalog.uploadingPhoto')}
                        </span>
                      ) : null}
                    </figure>
                  </div>
                ) : (
                  <div
                    ref={previewRef}
                    key={floodState?.id ?? 'preview'}
                    className={`v3-photo-preview-card v3-picker-flood k-${colorKey}${floodState ? ' is-flooding' : ''}`}
                    style={floodStyle}
                  >
                    {previewUrl ? (
                      <img
                        src={previewUrl}
                        alt={itemName || t(locale, 'v3.photo')}
                        className="v3-own-crop"
                        draggable={false}
                      />
                    ) : null}
                    {uploading ? (
                      <span className="v3-store-upl-badge" role="status" aria-live="polite">
                        {t(locale, 'catalog.uploadingPhoto')}
                      </span>
                    ) : null}
                  </div>
                )}

                {photoPick.phase === 'preparing' && photoPick.moduleDownloading ? (
                  <p className="v3-photo-fallback-note" role="status" aria-live="polite">
                    {fallbackNoteForReason(locale, 'downloading')}
                  </p>
                ) : null}

                {photoPick.phase === 'fallback' ? (
                  <p className="v3-photo-fallback-note" role="status" aria-live="polite">
                    {fallbackNoteForReason(locale, photoPick.fallbackReason)}
                  </p>
                ) : null}

                {photoPick.tooSmall ? (
                  <>
                    <p className="v3-photo-fallback-note" role="status" aria-live="polite">
                      {t(locale, 'v3.smallPhoto')}
                    </p>
                    <div className="b2">
                      <button
                        type="button"
                        className="lk"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        {t(locale, 'v3.another')}
                      </button>
                      <button
                        type="button"
                        className="lk"
                        onClick={() => setMode('lib')}
                      >
                        {t(locale, 'v3.chooseLibrary')}
                      </button>
                    </div>
                  </>
                ) : null}

                {photoPick.phase === 'ready' && onPhotoChoiceChange ? (
                  <Chips
                    items={[
                      { id: 'prepared', label: t(locale, 'v3.withoutBg') },
                      { id: 'original', label: t(locale, 'v3.originalPhoto') },
                    ]}
                    activeId={photoPick.choice}
                    onChange={(id) => onPhotoChoiceChange(id as PhotoChoice)}
                    ariaLabel={t(locale, 'v3.photo')}
                  />
                ) : null}
              </>
            ) : baf ? (
              <div className="baf" ref={previewRef} data-testid="v3-cutout-compare">
                <figure>
                  <img src={baf.before} alt={t(locale, 'v3.before')} draggable={false} />
                  <figcaption>{t(locale, 'v3.before')}</figcaption>
                </figure>
                <figure
                  key={floodState?.id ?? 'cutout'}
                  className={`k-${colorKey} v3-picker-flood${floodState ? ' is-flooding' : ''}`}
                  style={floodStyle}
                >
                  {baf.texture ? (
                    <b
                      className="num dg"
                      style={{ backgroundImage: `url(${baf.texture})` }}
                      aria-hidden="true"
                    >
                      07
                    </b>
                  ) : null}
                  <Cut src={baf.cutout} alt={t(locale, 'v3.after')} />
                  <figcaption>{t(locale, 'v3.after')}</figcaption>
                </figure>
              </div>
            ) : uploadedPhotoUrl ? (
              <div
                ref={previewRef}
                key={floodState?.id ?? 'preview'}
                className={`v3-photo-preview-card v3-picker-flood k-${colorKey}${floodState ? ' is-flooding' : ''}`}
                style={floodStyle}
              >
                <img
                  src={uploadedPhotoUrl}
                  alt={itemName || t(locale, 'v3.photo')}
                  className={uploadedFramed ? 'v3-own-crop' : undefined}
                  draggable={false}
                />
                {(uploading || cutoutState.status === 'processing') && (
                  <span className="v3-store-upl-badge" role="status" aria-live="polite">
                    {uploading ? t(locale, 'catalog.uploadingPhoto') : copy.processing}
                  </span>
                )}
              </div>
            ) : null}

            {!photoPick && uploadedPhotoUrl && cutoutState.status === 'fallback' && !sample ? (
              <p className="v3-photo-fallback-note" role="status" aria-live="polite">
                {fallbackNoteForReason(locale, cutoutState.reason)}
              </p>
            ) : null}

            <div className="smp">
              {/* Example photos show the effect in the demo only: a real shop must not pick a photo that is never saved. */}
              {(process.env.NEXT_PUBLIC_QALART_DEMO === '1' ? PHOTO_SAMPLE_ORDER : []).map((id) => {
                const preset = PHOTO_SAMPLES[id];
                return (
                  <button
                    key={id}
                    type="button"
                    aria-label={t(locale, preset.labelKey as Parameters<typeof t>[1])}
                    aria-pressed={sample?.id === id}
                    onClick={() => {
                      triggerHaptic('tick', hapticsEnabled);
                      setSample({
                        id,
                        src: preset.src,
                        cutout: preset.cutout,
                        texture: preset.texture,
                      });
                      onSelectColor(preset.colorKey);
                    }}
                  >
                    <img src={preset.src} alt="" draggable={false} />
                  </button>
                );
              })}
              <label
                className="upl"
                aria-label={t(locale, 'catalog.uploadPhoto')}
                aria-disabled={uploading || !canUpload}
              >
                <Icon name="cam" />
                <span>{uploading ? t(locale, 'catalog.uploadingPhoto') : t(locale, 'catalog.uploadPhoto')}</span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  disabled={uploading || !canUpload}
                  onChange={uploadWithSampleClear}
                  data-testid="v3-picker-file-input"
                />
              </label>
            </div>

            {(sample || uploadedPhotoUrl || photoPick) && onRemovePhoto && (
              <Button
                variant="s"
                icon="trash"
                onClick={() => {
                  if (sample) {
                    setSample(null);
                    return;
                  }
                  onRemovePhoto();
                }}
              >
                {t(locale, 'catalog.removePhoto')}
              </Button>
            )}
          </>
        )}

        <div className="lbl" style={{ marginTop: 14 }}>
          {t(locale, 'v3.colour')}
        </div>
        <div className="cls" role="group" aria-label={t(locale, 'v3.colour')}>
          {V3_ALL_COLOR_KEYS.map((key) => (
            <button
              key={key}
              type="button"
              className={`k-${key}`}
              aria-pressed={colorKey === key}
              aria-label={t(locale, `v3.colour.${key}` as Parameters<typeof t>[1])}
              onClick={(e) => handleColorPick(key, e.currentTarget)}
            />
          ))}
        </div>
      </Page>
    </div>
  );
}
