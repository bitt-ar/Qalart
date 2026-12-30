'use client';

import { t, type LocaleCode } from '@qalart/shared';
import {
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
  Button,
  Cut,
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
 * Supports library search/matching and clean rounded crops for owner-uploaded photos
 * without any fake background-removal claim.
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
  const previewRef = useRef<HTMLDivElement | null>(null);
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const rootClass = useV3RootClass({ surfaceKey: 't' });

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

  return (
    <div
      className={rootClass}
      dir={dir}
      lang={locale}
      style={buildV3FixedRootStyle(45)}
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
            <p className="lead">{OWN_PHOTO_HONEST_HINT[locale]}</p>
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
              {uploading && (
                <span className="v3-store-upl-badge" role="status" aria-live="polite">
                  {t(locale, 'catalog.uploadingPhoto')}
                </span>
              )}
            </div>

            <div className="smp">
              <label
                className="upl"
                aria-label={t(locale, 'catalog.uploadPhoto')}
                aria-disabled={uploading || !canUpload}
              >
                <span>{uploading ? t(locale, 'catalog.uploadingPhoto') : t(locale, 'catalog.uploadPhoto')}</span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploading || !canUpload}
                  onChange={onUploadFile}
                  data-testid="v3-picker-file-input"
                />
              </label>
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
