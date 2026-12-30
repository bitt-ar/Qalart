'use client';

import { t, type LocaleCode } from '@qalart/shared';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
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
import {
  Button,
  Cut,
  Icon,
  Page,
  Segmented,
} from '@/v3/ui';
import { triggerHaptic } from '@/v3/motion';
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
  locale: LocaleCode;
  specialty: string;
  itemName: string;
  colorKey: LibraryColorKey;
  selectedLibId: string | null;
  uploadedPhotoUrl: string | null;
  uploading?: boolean;
  canUpload?: boolean;
  hapticsEnabled?: boolean;
  onSelectLibrary: (entry: LibraryEntry) => void;
  onSelectColor: (colorKey: LibraryColorKey) => void;
  onUploadFile?: (event: ChangeEvent<HTMLInputElement>) => void;
  onRemovePhoto?: () => void;
  onClose: () => void;
}

function libraryEntryLabel(entry: LibraryEntry, locale: LocaleCode): string {
  const list = entry.keywords[locale] ?? entry.keywords.en;
  return list[0] ?? entry.id;
}

/**
 * V3 Picture Picker page (`SH.photo` / `LONG` in `op2.js`).
 * Supports library search/matching and owner-uploaded photos:
 * - On Android with ML Kit Subject Segmentation available on-device, shows the
 *   prototype `.baf` before/after comparison and auto-picks a contrasting card color.
 * - On web, offline before first module download, without Play Services, or on
 *   failure, falls back cleanly to a rounded crop with an honest status note.
 */
export function V3PicturePicker({
  locale,
  specialty,
  itemName,
  colorKey,
  selectedLibId,
  uploadedPhotoUrl,
  uploading = false,
  canUpload = false,
  hapticsEnabled = true,
  onSelectLibrary,
  onSelectColor,
  onUploadFile,
  onRemovePhoto,
  onClose,
}: V3PicturePickerProps) {
  const [mode, setMode] = useState<'lib' | 'mine'>(uploadedPhotoUrl ? 'mine' : 'lib');
  const [floodState, setFloodState] = useState<{
    id: number;
    color: string;
    x: number;
    y: number;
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
  const onSelectColorRef = useRef(onSelectColor);
  onSelectColorRef.current = onSelectColor;
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const rootClass = useV3RootClass({ surfaceKey: 't' });
  const copy = CUTOUT_COPY[locale];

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
    return ordered.slice(0, 12);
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

  const mineLeadText = !uploadedPhotoUrl
    ? OWN_PHOTO_HONEST_HINT[locale]
    : cutoutState.status === 'processing'
      ? copy.processing
      : showCutout
        ? copy.cutoutReady
        : fallbackNoteForReason(locale, cutoutState.reason);

  return (
    <div
      className={rootClass}
      dir={dir}
      lang={locale}
      style={buildV3FixedRootStyle(46)}
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'v3.photo')}
      data-testid="v3-picture-picker"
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
              {mineLeadText}
            </p>
            {showCutout && uploadedPhotoUrl && cutoutState.cutoutDataUrl ? (
              <div className="baf" ref={previewRef} data-testid="v3-cutout-compare">
                <figure>
                  <img src={uploadedPhotoUrl} alt={copy.before} draggable={false} />
                  <figcaption>{copy.before}</figcaption>
                </figure>
                <figure
                  key={floodState?.id ?? 'cutout'}
                  className={`k-${colorKey} v3-picker-flood${floodState ? ' is-flooding' : ''}`}
                  style={floodStyle}
                >
                  <Cut src={cutoutState.cutoutDataUrl} alt={copy.after} />
                  <figcaption>{copy.after}</figcaption>
                </figure>
              </div>
            ) : (
              <div
                ref={previewRef}
                key={floodState?.id ?? 'preview'}
                className={`v3-photo-preview-card v3-picker-flood k-${colorKey}${floodState ? ' is-flooding' : ''}`}
                style={floodStyle}
              >
                {uploadedPhotoUrl ? (
                  <img
                    src={uploadedPhotoUrl}
                    alt={itemName || t(locale, 'v3.photo')}
                    className="v3-own-crop"
                    draggable={false}
                  />
                ) : activePreviewLib ? (
                  <Cut src={activePreviewLib.cutout} alt="" />
                ) : null}
                {(uploading || cutoutState.status === 'processing') && (
                  <span className="v3-store-upl-badge" role="status" aria-live="polite">
                    {uploading ? t(locale, 'catalog.uploadingPhoto') : copy.processing}
                  </span>
                )}
              </div>
            )}

            <div className="smp">
              <label
                className="upl"
                aria-label={t(locale, 'catalog.uploadPhoto')}
                aria-disabled={uploading || !canUpload}
              >
                <Icon name="cam" />
                <span>{uploading ? t(locale, 'catalog.uploadingPhoto') : t(locale, 'catalog.uploadPhoto')}</span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploading || !canUpload}
                  onChange={onUploadFile}
                  data-testid="v3-picker-file-input"
                />
              </label>
              {entries.slice(0, 3).map((entry) => (
                <button
                  key={`smp-${entry.id}`}
                  type="button"
                  aria-label={libraryEntryLabel(entry, locale)}
                  aria-pressed={!uploadedPhotoUrl && (selectedLibId ?? activePreviewLib?.id) === entry.id}
                  className={`k-${entry.colorKey}`}
                  style={{
                    border:
                      !uploadedPhotoUrl && (selectedLibId ?? activePreviewLib?.id) === entry.id
                        ? '3px solid var(--tx)'
                        : '0',
                    background: LIBRARY_COLORS[entry.colorKey].bg,
                    padding: 4,
                  }}
                  onClick={() => {
                    triggerHaptic('tick', hapticsEnabled);
                    onSelectLibrary(entry);
                  }}
                >
                  <img
                    src={entry.cutout}
                    alt=""
                    draggable={false}
                    style={{ objectFit: 'contain' }}
                  />
                </button>
              ))}
            </div>

            {uploadedPhotoUrl && onRemovePhoto && (
              <div style={{ marginTop: 10 }}>
                <Button variant="s" icon="trash" onClick={onRemovePhoto}>
                  {t(locale, 'catalog.removePhoto')}
                </Button>
              </div>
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
              aria-label={key}
              onClick={(e) => handleColorPick(key, e.currentTarget)}
            />
          ))}
        </div>
      </Page>
    </div>
  );
}
