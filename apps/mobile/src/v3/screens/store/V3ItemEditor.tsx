'use client';

import {
  CATALOG_LIMITS,
  t,
  type CatalogCategory,
  type CurrencyCode,
  type LocaleCode,
} from '@qalart/shared';
import {
  useState,
  type ChangeEvent,
  type MutableRefObject,
} from 'react';
import { resolveSafeImageUrl } from '@/lib/images';
import { ImeInput, normalizeLocalizedNumber, parseLocalizedInt } from '@/lib/input-utils';
import { useDelayedPresence } from '@/lib/motion';
import { buildItemLookKey, type LibraryColorKey, type LibraryEntry } from '@/v3/look';
import type { PhotoChoice, PhotoPickState } from '@/lib/product-photo';
import { Sheet } from '@/v3/motion';
import {
  Button,
  Chips,
  Cut,
  Field,
  Icon,
  IconButton,
  Section,
  Stepper,
  Toggle,
} from '@/v3/ui';
import { V3PicturePicker } from './V3PicturePicker';
import { useV3SlidePage } from './useV3SlidePage';
import {
  DECREASE_VALUE_LABEL,
  INCREASE_VALUE_LABEL,
  buildV3FixedRootStyle,
  formatCurrencySymbol,
  resolveStoreItemLook,
  useV3RootClass,
} from './v3Root';
import './store.css';

export interface V3ItemDraft {
  id: string | null;
  categoryId: string;
  name: string;
  description: string;
  price: string;
  costPrice: string;
  trackStock: boolean;
  stock: string;
  lowStockThreshold: string;
  isAvailable: boolean;
  variants: Array<{ id: string; label: string; price: string }>;
  imagePath: string | null;
  prepared: boolean;
  libId?: string | null;
  colorKey?: LibraryColorKey;
}

export interface V3ItemEditorProps {
  locale: LocaleCode;
  currency: CurrencyCode;
  specialty: string;
  draft: V3ItemDraft;
  categories: CatalogCategory[];
  isNewItem: boolean;
  showDirtyDot: boolean;
  closing?: boolean;
  saving: boolean;
  uploadingPhoto: boolean;
  photoUploading: boolean;
  photoPick: PhotoPickState | null;
  canUploadPhoto: boolean;
  editorError: string | null;
  marginPercent: number | null;
  priceTooHigh: boolean;
  removeVariantLabel: string;
  confirmDeleteItem: boolean;
  confirmDiscardOpen: boolean;
  inlineCatOpen: boolean;
  inlineCatName: string;
  savingCategory: boolean;
  newCatError: string | null;
  hapticsEnabled?: boolean;
  nameInputRef: MutableRefObject<HTMLInputElement | null>;
  descInputRef: MutableRefObject<HTMLInputElement | null>;
  inlineCatInputRef: MutableRefObject<HTMLInputElement | null>;
  variantInputRefs: MutableRefObject<Map<string, HTMLInputElement>>;
  onUpdateDraft: (updater: (prev: V3ItemDraft) => V3ItemDraft) => void;
  onRequestClose: () => void;
  onSave: (addAnother: boolean) => void;
  onDiscard: () => void;
  onConfirmCloseDiscard: () => void;
  onCancelDiscard: () => void;
  onOpenDeleteConfirm: () => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
  onToggleInlineCat: () => void;
  onInlineCatNameChange: (val: string) => void;
  onCreateInlineCategory: () => void;
  onPhotoUpload: (event: ChangeEvent<HTMLInputElement>) => void;
  onPhotoChoiceChange: (choice: PhotoChoice) => void;
  onRemovePhoto: () => void;
}

/**
 * Exact prototype `SC.edit` full-page item editor (`.vw.pg.edv.k-<colorKey>`).
 */
export function V3ItemEditor({
  locale,
  currency,
  specialty,
  draft,
  categories,
  isNewItem,
  showDirtyDot,
  closing = false,
  saving,
  uploadingPhoto,
  photoUploading,
  photoPick,
  canUploadPhoto,
  editorError,
  marginPercent,
  priceTooHigh,
  removeVariantLabel,
  confirmDeleteItem,
  confirmDiscardOpen,
  inlineCatOpen,
  inlineCatName,
  savingCategory,
  newCatError,
  hapticsEnabled = true,
  nameInputRef,
  descInputRef,
  inlineCatInputRef,
  variantInputRefs,
  onUpdateDraft,
  onRequestClose,
  onSave,
  onDiscard,
  onConfirmCloseDiscard,
  onCancelDiscard,
  onOpenDeleteConfirm,
  onCancelDelete,
  onConfirmDelete,
  onToggleInlineCat,
  onInlineCatNameChange,
  onCreateInlineCategory,
  onPhotoUpload,
  onPhotoChoiceChange,
  onRemovePhoto,
}: V3ItemEditorProps) {
  const [photoPickerOpen, setPhotoPickerOpen] = useState(false);
  const pickerPresence = useDelayedPresence(photoPickerOpen, 300);
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const slide = useV3SlidePage({
    closing,
    onClose: onRequestClose,
    dirty: showDirtyDot,
    disabled: photoPickerOpen,
  });

  const look = resolveStoreItemLook(
    {
      id: draft.id ?? draft.name,
      name: draft.name,
      imagePath: draft.imagePath,
      foodArt: buildItemLookKey({
        colorKey: draft.colorKey ?? null,
        prepared: Boolean(draft.imagePath) && draft.prepared,
        libId: draft.libId ?? null,
      }),
    },
    specialty,
    { libId: draft.libId ?? undefined, colorKey: draft.colorKey },
  );

  const rootClass = useV3RootClass({ surfaceKey: look.colorKey });
  const uploadedUrl = draft.imagePath ? resolveSafeImageUrl(draft.imagePath) : null;
  const currencySym = formatCurrencySymbol(currency, locale);
  const stockNum = Math.max(0, Number.isFinite(parseLocalizedInt(draft.stock)) ? parseLocalizedInt(draft.stock) : 0);
  const lowNum = Math.max(
    0,
    Number.isFinite(parseLocalizedInt(draft.lowStockThreshold))
      ? parseLocalizedInt(draft.lowStockThreshold)
      : 0,
  );

  const NEW_CAT_ID = '__new_cat__';
  const categoryChips = [
    ...categories.map((cat) => ({ id: cat.id, label: cat.name })),
    {
      id: NEW_CAT_ID,
      label: `+ ${t(locale, 'catalog.newCategoryShort')}`,
    },
  ];

  const handleSelectLibrary = (entry: LibraryEntry) => {
    onRemovePhoto();
    onUpdateDraft((prev) => ({
      ...prev,
      imagePath: null,
      prepared: false,
      libId: entry.id,
      colorKey: entry.colorKey,
    }));
  };

  return (
    <div
      ref={slide.ref}
      className={`${rootClass} v3-slide-page`}
      dir={dir}
      lang={locale}
      style={buildV3FixedRootStyle(45)}
      role="dialog"
      aria-modal="true"
      aria-label={draft.id ? t(locale, 'catalog.editItem') : t(locale, 'catalog.newItem')}
      data-testid="catalog-item-editor"
      onPointerDown={slide.handlers.onPointerDown}
      onClickCapture={slide.handlers.onClickCapture}
    >
      <div className={`vw pg edv k-${look.colorKey}`}>
        <header className="edh">
          <div className="ph2r">
            <IconButton
              icon="bk"
              ariaLabel={t(locale, 'common.back')}
              onClick={onRequestClose}
            />
            <b className={showDirtyDot ? 'v3-ed-title-dirty' : undefined}>
              {draft.id ? t(locale, 'catalog.editItem') : t(locale, 'catalog.newItem')}
            </b>
            {draft.id ? (
              <IconButton
                icon="trash"
                ariaLabel={t(locale, 'catalog.deleteItem')}
                data-testid="editor-delete-icon-btn"
                disabled={saving}
                onClick={onOpenDeleteConfirm}
              />
            ) : (
              <span className="ib no" aria-hidden="true" />
            )}
          </div>
          <button
            type="button"
            className="edp v3-ed-photo-btn"
            aria-label={t(locale, 'v3.photo')}
            data-testid="editor-photo-picker-btn"
            onClick={() => setPhotoPickerOpen(true)}
          >
            {look.cutout ? <Cut src={look.cutout} alt="" framed={look.framed === true} /> : null}
            <span>
              {uploadingPhoto ? (
                t(locale, 'catalog.uploadingPhoto')
              ) : (
                <>
                  <Icon name="cam" />
                  {t(locale, 'v3.photo')}
                </>
              )}
            </span>
          </button>
        </header>

        <div className="scroll pb">
          <label className="fd">
            <span>{t(locale, 'catalog.namePlaceholder')}</span>
            <ImeInput
              ref={nameInputRef}
              aria-label={t(locale, 'catalog.namePlaceholder')}
              maxLength={CATALOG_LIMITS.maxItemName}
              placeholder={t(locale, 'catalog.namePlaceholder')}
              value={draft.name}
              onValueChange={(next) => onUpdateDraft((prev) => ({ ...prev, name: next }))}
            />
          </label>

          <div className="b2">
            <Field
              label={t(locale, 'catalog.priceLabel')}
              ariaLabel={t(locale, 'catalog.priceLabel')}
              type="text"
              inputMode="decimal"
              dir="ltr"
              placeholder="0.00"
              value={draft.price}
              onValueChange={(next) =>
                onUpdateDraft((prev) => ({
                  ...prev,
                  price: normalizeLocalizedNumber(next, { allowDecimal: true }),
                }))
              }
              end={<i>{currencySym}</i>}
            />
            <Field
              label={t(locale, 'catalog.costPriceLabel')}
              ariaLabel={t(locale, 'catalog.costPriceLabel')}
              type="text"
              inputMode="decimal"
              dir="ltr"
              placeholder={t(locale, 'catalog.costPriceOptional')}
              value={draft.costPrice}
              onValueChange={(next) =>
                onUpdateDraft((prev) => ({
                  ...prev,
                  costPrice: normalizeLocalizedNumber(next, { allowDecimal: true }),
                }))
              }
              end={<i>{currencySym}</i>}
            />
          </div>

          {priceTooHigh && <p className="errt">{t(locale, 'catalog.priceTooHigh')}</p>}
          {marginPercent !== null && (
            <p className="mgn">
              {t(locale, 'catalog.marginLabel')} <b className="num">{`${marginPercent}%`}</b>
            </p>
          )}

          <div className="lbl">{t(locale, 'catalog.categoryLabel')}</div>
          <Chips
            items={categoryChips}
            activeId={draft.categoryId}
            ariaLabel={t(locale, 'catalog.categoryLabel')}
            onChange={(id) => {
              if (id === NEW_CAT_ID) {
                onToggleInlineCat();
                return;
              }
              onUpdateDraft((prev) => ({ ...prev, categoryId: id }));
            }}
          />

          {inlineCatOpen && (
            <div className="b2 al" style={{ marginBottom: 10 }}>
              <label className="fd">
                <span></span>
                <ImeInput
                  ref={inlineCatInputRef}
                  aria-label={t(locale, 'catalog.newCategoryTitle')}
                  maxLength={CATALOG_LIMITS.maxCategoryName}
                  placeholder={t(locale, 'catalog.newCategoryTitle')}
                  value={inlineCatName}
                  onValueChange={onInlineCatNameChange}
                />
              </label>
              <Button
                variant="p"
                disabled={savingCategory}
                onClick={onCreateInlineCategory}
              >
                {t(locale, 'catalog.addCategory')}
              </Button>
            </div>
          )}
          {newCatError && <p className="errt">{newCatError}</p>}

          <label className="fd">
            <span>{t(locale, 'catalog.descPlaceholder')}</span>
            <ImeInput
              ref={descInputRef}
              aria-label={t(locale, 'catalog.descPlaceholder')}
              maxLength={CATALOG_LIMITS.maxDescription}
              placeholder={t(locale, 'catalog.descPlaceholder')}
              value={draft.description}
              onValueChange={(next) => onUpdateDraft((prev) => ({ ...prev, description: next }))}
            />
          </label>

          <div className="rws">
            <Toggle
              label={t(locale, 'catalog.availableLabel')}
              checked={draft.isAvailable}
              hapticsEnabled={hapticsEnabled}
              onChange={(checked) => onUpdateDraft((prev) => ({ ...prev, isAvailable: checked }))}
            />
            <Toggle
              label={t(locale, 'catalog.trackStockLabel')}
              checked={draft.trackStock}
              hapticsEnabled={hapticsEnabled}
              onChange={(checked) => onUpdateDraft((prev) => ({ ...prev, trackStock: checked }))}
            />
            {draft.trackStock ? (
              <>
                <div className="rw">
                  <span className="rt">
                    <b>{t(locale, 'catalog.inStockLabel')}</b>
                  </span>
                  <span className="re">
                    <Stepper
                      value={stockNum}
                      min={0}
                      max={CATALOG_LIMITS.maxStock}
                      decreaseLabel={`${DECREASE_VALUE_LABEL[locale]} ${t(locale, 'catalog.inStockLabel')}`}
                      increaseLabel={`${INCREASE_VALUE_LABEL[locale]} ${t(locale, 'catalog.inStockLabel')}`}
                      hapticsEnabled={hapticsEnabled}
                      onChange={(next) => onUpdateDraft((prev) => ({ ...prev, stock: String(next) }))}
                    />
                  </span>
                </div>
                <div className="rw">
                  <span className="rt">
                    <b>{t(locale, 'catalog.lowThresholdLabel')}</b>
                  </span>
                  <span className="re">
                    <Stepper
                      value={lowNum}
                      min={0}
                      max={CATALOG_LIMITS.maxStock}
                      decreaseLabel={`${DECREASE_VALUE_LABEL[locale]} ${t(locale, 'catalog.lowThresholdLabel')}`}
                      increaseLabel={`${INCREASE_VALUE_LABEL[locale]} ${t(locale, 'catalog.lowThresholdLabel')}`}
                      hapticsEnabled={hapticsEnabled}
                      onChange={(next) =>
                        onUpdateDraft((prev) => ({ ...prev, lowStockThreshold: String(next) }))
                      }
                    />
                  </span>
                </div>
              </>
            ) : null}
          </div>

          <Section
            title={t(locale, 'catalog.variantsLabel')}
            end={
              <button
                type="button"
                className="lk"
                disabled={draft.variants.length >= CATALOG_LIMITS.maxVariants}
                onClick={() =>
                  onUpdateDraft((prev) => ({
                    ...prev,
                    variants: [
                      ...prev.variants,
                      { id: `var_${Date.now()}`, label: '', price: '' },
                    ],
                  }))
                }
              >
                <Icon name="plus" />
                {t(locale, 'catalog.addVariant')}
              </button>
            }
          />

          {draft.variants.map((v, idx) => (
            <div className="vrr" key={v.id}>
              <label className="fd">
                <span></span>
                <ImeInput
                  ref={(el: HTMLInputElement | null) => {
                    if (el) variantInputRefs.current.set(v.id, el);
                    else variantInputRefs.current.delete(v.id);
                  }}
                  maxLength={CATALOG_LIMITS.maxVariantLabel}
                  placeholder={t(locale, 'catalog.variantNamePlaceholder')}
                  aria-label={t(locale, 'catalog.variantNamePlaceholder')}
                  value={v.label}
                  onValueChange={(nextVal) =>
                    onUpdateDraft((prev) => {
                      const next = [...prev.variants];
                      next[idx] = { ...v, label: nextVal };
                      return { ...prev, variants: next };
                    })
                  }
                />
              </label>
              <Field
                type="text"
                inputMode="decimal"
                dir="ltr"
                placeholder={t(locale, 'catalog.variantPriceDefault')}
                ariaLabel={t(locale, 'catalog.variantPriceDefault')}
                value={v.price}
                onValueChange={(nextVal) =>
                  onUpdateDraft((prev) => {
                    const next = [...prev.variants];
                    next[idx] = {
                      ...v,
                      price: normalizeLocalizedNumber(nextVal, { allowDecimal: true }),
                    };
                    return { ...prev, variants: next };
                  })
                }
              />
              <IconButton
                icon="x"
                ariaLabel={removeVariantLabel}
                onClick={() =>
                  onUpdateDraft((prev) => ({
                    ...prev,
                    variants: prev.variants.filter((_, i) => i !== idx),
                  }))
                }
              />
            </div>
          ))}

        </div>

        <div className="foot" data-testid="editor-action-bar">
          {editorError && (
            <p className="errt" role="alert">
              {editorError}
            </p>
          )}
          {isNewItem ? (
            <>
              <Button variant="s" disabled={saving || uploadingPhoto} onClick={() => onSave(true)}>
                {t(locale, 'catalog.saveAndAddAnother')}
              </Button>
              <Button variant="p" disabled={saving || uploadingPhoto} onClick={() => onSave(false)}>
                {t(locale, 'catalog.addItem')}
              </Button>
            </>
          ) : (
            <>
              <Button variant="s" disabled={saving || uploadingPhoto || !showDirtyDot} onClick={onDiscard}>
                {t(locale, 'common.discard')}
              </Button>
              <Button variant="p" disabled={saving || uploadingPhoto} onClick={() => onSave(false)}>
                {t(locale, 'common.save')}
              </Button>
            </>
          )}
        </div>
      </div>

      {pickerPresence.mounted && (
        <V3PicturePicker
          closing={!photoPickerOpen}
          locale={locale}
          specialty={specialty}
          itemName={draft.name}
          colorKey={look.colorKey}
          selectedLibId={draft.libId ?? (look.kind === 'library' ? look.id : null)}
          uploadedPhotoUrl={uploadedUrl}
          uploadedFramed={look.framed !== false}
          photoPick={photoPick}
          uploading={photoPick ? photoUploading : uploadingPhoto}
          canUpload={canUploadPhoto}
          hapticsEnabled={hapticsEnabled}
          onSelectLibrary={handleSelectLibrary}
          onSelectColor={(nextKey) => onUpdateDraft((prev) => ({ ...prev, colorKey: nextKey }))}
          onUploadFile={onPhotoUpload}
          onPhotoChoiceChange={onPhotoChoiceChange}
          onRemovePhoto={onRemovePhoto}
          onClose={() => setPhotoPickerOpen(false)}
        />
      )}

      <Sheet
        open={confirmDeleteItem && Boolean(draft.id)}
        onClose={onCancelDelete}
        ariaLabel={t(locale, 'catalog.deleteConfirmTitle')}
        title={t(locale, 'catalog.deleteConfirmTitle')}
      >
        <div className="b2">
          <Button variant="s" onClick={onCancelDelete}>
            {t(locale, 'common.cancel')}
          </Button>
          <Button variant="d" disabled={saving} onClick={onConfirmDelete}>
            {t(locale, 'catalog.deleteItem')}
          </Button>
        </div>
      </Sheet>

      <Sheet
        open={confirmDiscardOpen}
        onClose={onCancelDiscard}
        ariaLabel={t(locale, 'catalog.unsavedTitle')}
        title={t(locale, 'catalog.unsavedTitle')}
      >
        <p className="lead">{t(locale, 'catalog.unsavedBody')}</p>
        <div className="b2">
          <Button variant="s" onClick={onCancelDiscard}>
            {t(locale, 'common.cancel')}
          </Button>
          <Button variant="d" onClick={onConfirmCloseDiscard}>
            {t(locale, 'common.discard')}
          </Button>
        </div>
      </Sheet>
    </div>
  );
}
