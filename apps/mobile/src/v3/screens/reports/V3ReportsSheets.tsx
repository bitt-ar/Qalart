'use client';

import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  BURDEN_LIMITS,
  EXPORT_SHEET_IDS,
  STANDARD_BURDEN_CATEGORIES,
  t,
  type BurdenEntry,
  type BurdenKind,
  type BurdenPresetRecord,
  type CatalogItem,
  type CurrencyCode,
  type CustomBurdenCategory,
  type ExportSheetId,
  type LocaleCode,
} from '@qalart/shared';
import { normalizeLocalizedNumber, parseLocalizedInt, parseLocalizedNumber } from '@/lib/input-utils';
import { lookForItem } from '@/v3/look';
import { Sheet } from '@/v3/motion';
import { currencyLabel } from '@/v3/screens/operator/helpers';
import { useV3SlidePage } from '@/v3/screens/store/useV3SlidePage';
import { buildV3FixedRootStyle, useV3RootClass } from '@/v3/screens/store/v3Root';
import {
  Button,
  Chips,
  Cut,
  Field,
  Icon,
  Page,
  Row,
  Section,
  Segmented,
  Stepper,
  Toggle,
} from '@/v3/ui';
import {
  FormattedMoney,
  STANDARD_CAT_ICONS,
  standardCatLabel,
  type PeriodKey,
} from './helpers';
import { LedgerEntryRow, renderPeriodChips } from './V3ReportsView';
import './reports.css';

const EXPORT_LABEL_KEYS: Record<
  ExportSheetId,
  | 'export.sheetExec'
  | 'export.sheetQueue'
  | 'export.sheetSales'
  | 'export.sheetBurdens'
  | 'export.sheetCatalog'
  | 'export.sheetTrend'
> = {
  exec: 'export.sheetExec',
  queue: 'export.sheetQueue',
  sales: 'export.sheetSales',
  burdens: 'export.sheetBurdens',
  catalog: 'export.sheetCatalog',
  trend: 'export.sheetTrend',
};

export function V3CustomRangeSheet({
  locale,
  customFrom,
  customTo,
  error,
  onChangeFrom,
  onChangeTo,
  onApply,
  onClose,
}: {
  locale: LocaleCode;
  customFrom: string;
  customTo: string;
  error: string | null;
  onChangeFrom: (v: string) => void;
  onChangeTo: (v: string) => void;
  onApply: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet open onClose={onClose} ariaLabel={t(locale, 'hub.periodCustom')} title={t(locale, 'hub.periodCustom')}>
      <div className="b2">
        <label className="fd">
          <span>{t(locale, 'hub.fromDate')}</span>
          <input
            type="date"
            value={customFrom}
            aria-label={t(locale, 'hub.fromDate')}
            onChange={(e) => onChangeFrom(e.target.value)}
          />
        </label>
        <label className="fd">
          <span>{t(locale, 'hub.toDate')}</span>
          <input
            type="date"
            value={customTo}
            aria-label={t(locale, 'hub.toDate')}
            onChange={(e) => onChangeTo(e.target.value)}
          />
        </label>
      </div>
      {error && (
        <p className="errt" role="alert">
          <Icon name="warn" />
          <span>{error}</span>
        </p>
      )}
      <Button variant="p" onClick={onApply}>
        {t(locale, 'hub.applyRange')}
      </Button>
    </Sheet>
  );
}

export interface V3CostSheetProps {
  locale: LocaleCode;
  currency: CurrencyCode;
  specialty?: string;
  busy: boolean;
  costMode: BurdenKind;
  catKey: string;
  costTitle: string;
  costAmount: string;
  costDate: string;
  costNote: string;
  fixedMonthly: boolean;
  dueDay: string;
  saveAsPreset: boolean;
  stockItemId: string;
  stockQty: string;
  stockUnitCost: string;
  /** Total typed directly instead of quantity × unit cost. */
  stockDirect: boolean;
  replenishStock: boolean;
  updateCostPrice: boolean;
  newCustomCatOpen: boolean;
  newCustomCatName: string;
  costErr: string | null;
  liveTotalMinor: number;
  presets: BurdenPresetRecord[];
  customCategories: CustomBurdenCategory[];
  catalogItems: readonly CatalogItem[];
  onClose: () => void;
  onChangeMode: (mode: BurdenKind) => void;
  onSelectCat: (key: string) => void;
  onChangeTitle: (v: string) => void;
  onChangeAmount: (v: string) => void;
  onChangeDate: (v: string) => void;
  onChangeNote: (v: string) => void;
  onChangeFixedMonthly: (v: boolean) => void;
  onChangeDueDay: (v: string) => void;
  onChangeSaveAsPreset: (v: boolean) => void;
  onSelectStockItem: (id: string) => void;
  onChangeStockQty: (v: string) => void;
  onChangeStockUnitCost: (v: string) => void;
  onChangeStockDirect: (next: boolean) => void;
  onChangeReplenishStock: (v: boolean) => void;
  onChangeUpdateCostPrice: (v: boolean) => void;
  onToggleNewCustomCat: () => void;
  onChangeNewCustomCatName: (v: string) => void;
  onAddCustomCat: () => void;
  onRemoveCustomCat: (id: string) => void;
  onApplyPreset: (preset: BurdenPresetRecord) => void;
  onSave: () => void;
}

export function V3CostSheet({
  locale,
  currency,
  specialty = 'cafe_bakery',
  busy,
  costMode,
  catKey,
  costTitle,
  costAmount,
  costDate,
  costNote,
  fixedMonthly,
  dueDay,
  saveAsPreset,
  stockItemId,
  stockQty,
  stockUnitCost,
  stockDirect,
  replenishStock,
  updateCostPrice,
  newCustomCatOpen,
  newCustomCatName,
  costErr,
  liveTotalMinor,
  presets,
  customCategories,
  catalogItems,
  onClose,
  onChangeMode,
  onSelectCat,
  onChangeTitle,
  onChangeAmount,
  onChangeDate,
  onChangeNote,
  onChangeFixedMonthly,
  onChangeDueDay,
  onChangeSaveAsPreset,
  onSelectStockItem,
  onChangeStockQty,
  onChangeStockUnitCost,
  onChangeStockDirect,
  onChangeReplenishStock,
  onChangeUpdateCostPrice,
  onToggleNewCustomCat,
  onChangeNewCustomCatName,
  onAddCustomCat,
  onRemoveCustomCat,
  onApplyPreset,
  onSave,
}: V3CostSheetProps) {
  const isStock = costMode === 'stock_purchase';
  const curLabel = currencyLabel(currency, locale);
  const selectedItem = catalogItems.find((it) => it.id === stockItemId) ?? null;
  const dueDayNum = Math.max(1, Math.min(28, parseLocalizedInt(dueDay) || 1));
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const rootClass = useV3RootClass({ surfaceKey: 't' });
  const slide = useV3SlidePage({ onClose, systemBack: true });
  const errRef = useRef<HTMLParagraphElement | null>(null);

  const amountField = (
    <label className="amt">
      <span>{t(locale, 'burden.amountLabel')}</span>
      <input
        id="expAmount"
        type="text"
        dir="ltr"
        inputMode="decimal"
        placeholder="0"
        aria-label={t(locale, 'burden.amountLabel')}
        value={costAmount}
        onChange={(e) =>
          onChangeAmount(normalizeLocalizedNumber(e.target.value, { allowDecimal: true }))
        }
      />
      <i>{curLabel}</i>
    </label>
  );

  useEffect(() => {
    if (costErr && errRef.current) {
      errRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [costErr]);

  return (
    <div
      ref={slide.ref}
      className={`${rootClass} v3-slide-page`}
      dir={dir}
      lang={locale}
      style={buildV3FixedRootStyle(48)}
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'burden.sheetTitle')}
      onPointerDown={slide.handlers.onPointerDown}
      onClickCapture={slide.handlers.onClickCapture}
    >
    <Page
      title={t(locale, 'burden.sheetTitle')}
      colorKey="t"
      className="lp"
      backLabel={t(locale, 'common.back')}
      onBack={slide.dismiss}
      footer={
        <>
          {isStock && (
            <div className="tft">
              <span>{t(locale, 'burden.totalLabel')}</span>
              <FormattedMoney
                minor={liveTotalMinor}
                currency={currency}
                locale={locale}
                animate={false}
              />
            </div>
          )}
          <Button variant="p" disabled={busy} onClick={onSave}>
            {t(locale, 'burden.saveBtn')}
          </Button>
        </>
      }
    >
      <Segmented<BurdenKind>
        items={[
          { id: 'operational', label: t(locale, 'burden.modeOperational') },
          { id: 'stock_purchase', label: t(locale, 'burden.modeStock') },
        ]}
        activeId={costMode}
        ariaLabel={t(locale, 'burden.sheetTitle')}
        onChange={onChangeMode}
      />

      {costErr && (
        <p ref={errRef} className="errt" role="alert">
          <Icon name="warn" />
          <span>{costErr}</span>
        </p>
      )}

      {isStock ? (
        <>
          <Section title={t(locale, 'burden.linkItemLabel')} />
          <div className="lki" role="group" aria-label={t(locale, 'burden.linkItemLabel')}>
            <button
              type="button"
              aria-pressed={stockItemId === ''}
              onClick={() => onSelectStockItem('')}
            >
              {t(locale, 'burden.noLinkedItem')}
            </button>
            {catalogItems.map((it) => {
              const look = lookForItem(it, specialty);
              return (
                <button
                  key={it.id}
                  type="button"
                  className={`v3-lki-btn k-${look.colorKey}`}
                  aria-pressed={stockItemId === it.id}
                  aria-label={it.name}
                  onClick={() => onSelectStockItem(it.id)}
                >
                  {look.cutout ? <Cut src={look.cutout} alt="" /> : it.name}
                </button>
              );
            })}
          </div>

          {stockDirect ? (
            amountField
          ) : (
            <div className="b2">
              <label className="fd">
                <span>{t(locale, 'burden.quantityLabel')}</span>
                <input
                  type="text"
                  dir="ltr"
                  inputMode="numeric"
                  value={stockQty}
                  aria-label={t(locale, 'burden.quantityLabel')}
                  onChange={(e) =>
                    onChangeStockQty(normalizeLocalizedNumber(e.target.value, { allowDecimal: false }))
                  }
                />
              </label>
              <label className="fd">
                <span>{t(locale, 'burden.unitPriceLabel')}</span>
                <input
                  type="text"
                  dir="ltr"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={stockUnitCost}
                  aria-label={t(locale, 'burden.unitPriceLabel')}
                  onChange={(e) =>
                    onChangeStockUnitCost(normalizeLocalizedNumber(e.target.value, { allowDecimal: true }))
                  }
                />
              </label>
            </div>
          )}

          <div className="rws">
            <Toggle
              label={t(locale, 'burden.directAmount')}
              checked={stockDirect}
              onChange={onChangeStockDirect}
            />
            {selectedItem && !stockDirect && (
              <>
                <Toggle
                  label={t(locale, 'burden.replenishTitle')}
                  subtitle={t(locale, 'burden.replenishSub')}
                  disabled={!selectedItem.trackStock}
                  checked={selectedItem.trackStock && replenishStock}
                  onChange={onChangeReplenishStock}
                />
                <Toggle
                  label={t(locale, 'burden.updateCostTitle')}
                  subtitle={t(locale, 'burden.updateCostSub')}
                  checked={updateCostPrice}
                  onChange={onChangeUpdateCostPrice}
                />
              </>
            )}
          </div>

          <Field
            label={t(locale, 'burden.nameLabel')}
            placeholder={t(locale, 'burden.namePlaceholder')}
            maxLength={BURDEN_LIMITS.maxTitle}
            value={costTitle}
            onValueChange={onChangeTitle}
          />
        </>
      ) : (
        <>
          {amountField}

          {presets.length > 0 && (
            <>
              <div className="lbl">
                {t(locale, 'burden.presetsLabel')} <small>{t(locale, 'burden.presetHint')}</small>
              </div>
              <div className="v3-cost-chips" role="group" aria-label={t(locale, 'burden.presetsLabel')}>
                {presets.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onApplyPreset(p)}
                  >
                    <span>{p.title} ·</span>
                    <FormattedMoney
                      minor={p.amountMinor}
                      currency={currency}
                      locale={locale}
                      animate={false}
                    />
                  </button>
                ))}
              </div>
            </>
          )}

          <div className="ctg" role="group" aria-label={t(locale, 'hub.burdenBreakdown')}>
            {STANDARD_BURDEN_CATEGORIES.map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={catKey === key}
                onClick={() => onSelectCat(key)}
              >
                <Icon name={STANDARD_CAT_ICONS[key]} />
                <span>{standardCatLabel(locale, key)}</span>
              </button>
            ))}
            {customCategories.map((cc) => {
              const cKey = `custom:${cc.id}`;
              return (
                <button
                  key={cc.id}
                  type="button"
                  aria-pressed={catKey === cKey}
                  onClick={() => onSelectCat(cKey)}
                >
                  <Icon name="tag" />
                  <span>{cc.name}</span>
                </button>
              );
            })}
            <button
              type="button"
              aria-expanded={newCustomCatOpen}
              onClick={onToggleNewCustomCat}
            >
              <Icon name="plus" />
              <span>{t(locale, 'burden.addCustomCat')}</span>
            </button>
          </div>

          {newCustomCatOpen && (
            <>
              <div className="b2 al">
                <Field
                  placeholder={t(locale, 'burden.customCatPlaceholder')}
                  maxLength={BURDEN_LIMITS.maxCustomCategoryName}
                  value={newCustomCatName}
                  onValueChange={onChangeNewCustomCatName}
                />
                <Button variant="s" disabled={busy} onClick={onAddCustomCat}>
                  {t(locale, 'common.save')}
                </Button>
              </div>
              <p className="hint l">{t(locale, 'burden.customCatLimit')}</p>
            </>
          )}

          {catKey.startsWith('custom:') && (
            <button
              type="button"
              className="lk"
              disabled={busy}
              onClick={() => onRemoveCustomCat(catKey.slice('custom:'.length))}
            >
              <Icon name="trash" />
              <span>{t(locale, 'burden.removeCat')}</span>
            </button>
          )}

          <Field
            label={t(locale, 'burden.nameLabel')}
            placeholder={t(locale, 'burden.namePlaceholder')}
            maxLength={BURDEN_LIMITS.maxTitle}
            value={costTitle}
            onValueChange={onChangeTitle}
          />

          <div className="rws">
            <Toggle
              label={t(locale, 'burden.fixedMonthlyTitle')}
              subtitle={t(locale, 'burden.fixedMonthlySub')}
              checked={fixedMonthly}
              onChange={onChangeFixedMonthly}
            />
            {fixedMonthly && (
              <Row
                title={t(locale, 'burden.dueDayLabel')}
                end={
                  <Stepper
                    value={dueDayNum}
                    min={1}
                    max={28}
                    decreaseLabel="-"
                    increaseLabel="+"
                    onChange={(next) => onChangeDueDay(String(next))}
                  />
                }
                showChevron={false}
              />
            )}
            <Toggle
              label={t(locale, 'burden.saveAsPresetTitle')}
              subtitle={t(locale, 'burden.saveAsPresetSub')}
              checked={saveAsPreset}
              onChange={onChangeSaveAsPreset}
            />
          </div>
        </>
      )}

      <div className="b2" style={{ marginTop: 10 }}>
        <label className="fd">
          <span>{t(locale, 'burden.dateLabel')}</span>
          <input
            type="date"
            value={costDate}
            aria-label={t(locale, 'burden.dateLabel')}
            onChange={(e) => onChangeDate(e.target.value)}
          />
        </label>
        <Field
          label={t(locale, 'burden.noteLabel')}
          placeholder={t(locale, 'burden.notePlaceholder')}
          maxLength={BURDEN_LIMITS.maxNote}
          value={costNote}
          onValueChange={onChangeNote}
        />
      </div>
    </Page>
    </div>
  );
}

export function V3GoalSheet({
  locale,
  currency,
  goalInput,
  goalErr,
  busy,
  showProgress,
  onChangeGoal,
  onChangeShowProgress,
  onSave,
  onClear,
  onClose,
}: {
  locale: LocaleCode;
  currency: CurrencyCode;
  goalInput: string;
  goalErr: string | null;
  busy: boolean;
  showProgress: boolean;
  onChangeGoal: (v: string) => void;
  onChangeShowProgress: (next: boolean) => void;
  onSave: () => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const curLabel = currencyLabel(currency, locale);
  const parsed = parseLocalizedNumber(goalInput);
  return (
    <Sheet
      open
      onClose={onClose}
      ariaLabel={t(locale, 'goal.sheetTitle')}
      title={t(locale, 'goal.sheetTitle')}
    >
      <label className="fd">
        <span>{t(locale, 'goal.label')}</span>
        <input
          id="bmGoalValue"
          type="text"
          dir="ltr"
          inputMode="decimal"
          placeholder="0"
          aria-label={t(locale, 'goal.label')}
          value={goalInput}
          onChange={(e) =>
            onChangeGoal(normalizeLocalizedNumber(e.target.value, { allowDecimal: true }))
          }
        />
        <i>{curLabel}</i>
      </label>
      {goalErr && (
        <p className="errt" role="alert">
          <Icon name="warn" />
          <span>{goalErr}</span>
        </p>
      )}
      <Toggle
        label={t(locale, 'goal.showRing')}
        checked={showProgress}
        onChange={onChangeShowProgress}
      />
      <div className="b2">
        <Button variant="s" disabled={busy} onClick={onClear}>
          {t(locale, 'goal.clearBtn')}
        </Button>
        <Button variant="p" disabled={busy || (!goalInput && !Number.isFinite(parsed))} onClick={onSave}>
          {t(locale, 'goal.saveBtn')}
        </Button>
      </div>
    </Sheet>
  );
}

export function V3ExportSheet({
  locale,
  period,
  pickedSheets,
  busy,
  progressState,
  onSelectPeriod,
  onOpenCustomRange,
  onToggleSheet,
  onDownload,
  onOpenFile,
  onBackToPicker,
  onClose,
  allowDemoOpenFile = false,
}: {
  locale: LocaleCode;
  period: PeriodKey;
  pickedSheets: Record<ExportSheetId, boolean>;
  busy: boolean;
  progressState: {
    progress: number;
    done: boolean;
    filename: string;
    sizeBytes?: number;
    savedNative?: boolean;
    truncated: boolean;
    error: string | null;
  } | null;
  onSelectPeriod: (p: PeriodKey) => void;
  onOpenCustomRange: () => void;
  onToggleSheet: (id: ExportSheetId, next: boolean) => void;
  onDownload: () => void;
  onOpenFile: () => void;
  onBackToPicker: () => void;
  onClose: () => void;
  allowDemoOpenFile?: boolean;
}) {
  const pickedCount = EXPORT_SHEET_IDS.filter((id) => pickedSheets[id]).length;
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const rootClass = useV3RootClass({ surfaceKey: 't' });
  const slide = useV3SlidePage({ onClose, systemBack: true });

  return (
    <div
      ref={slide.ref}
      className={`${rootClass} v3-slide-page`}
      dir={dir}
      lang={locale}
      style={buildV3FixedRootStyle(48)}
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'export.sheetTitle')}
      onPointerDown={slide.handlers.onPointerDown}
      onClickCapture={slide.handlers.onClickCapture}
    >
    <Page
      title={t(locale, 'export.sheetTitle')}
      colorKey="t"
      className="lp"
      backLabel={t(locale, 'common.back')}
      onBack={slide.dismiss}
      footer={
        !progressState ? (
          <Button
            variant="p"
            icon="down"
            disabled={busy || pickedCount === 0}
            onClick={onDownload}
          >
            {t(locale, 'export.downloadBtn')}
          </Button>
        ) : undefined
      }
    >
      {progressState ? (
        <div data-testid="export-progress-view">
          {progressState.done ? (
            <>
              <div className="b2 stt">
                <div className="k-e">
                  <b>
                    <Icon name="check" />
                  </b>
                  <span>{t(locale, 'export.downloaded')}</span>
                </div>
              </div>
              <p className="lead">
                {t(locale, 'export.savedFolder')} · <bdi>{progressState.filename}</bdi>
                {progressState.sizeBytes && progressState.sizeBytes > 0 ? (
                  <>
                    {' · '}
                    <bdi dir="ltr">{Math.max(1, Math.round(progressState.sizeBytes / 1024))} KB</bdi>
                  </>
                ) : null}
              </p>
              {progressState.truncated && (
                <p className="hint l">{t(locale, 'export.truncated')}</p>
              )}
              <div className="b2">
                {((progressState.savedNative && Capacitor.isNativePlatform()) || allowDemoOpenFile) && (
                  <Button variant="s" onClick={onOpenFile}>
                    {t(locale, 'export.openFile')}
                  </Button>
                )}
                <Button variant="p" onClick={onClose}>
                  {t(locale, 'common.done')}
                </Button>
              </div>
            </>
          ) : progressState.error ? (
            <>
              <p className="errt" role="alert">
                <Icon name="warn" />
                <span>{progressState.error}</span>
              </p>
              <Button variant="s" onClick={onBackToPicker}>
                {t(locale, 'common.back')}
              </Button>
            </>
          ) : (
            <>
              <div className="prg" role="progressbar" aria-valuenow={Math.round(progressState.progress)} aria-valuemin={0} aria-valuemax={100}>
                <i
                  className="v3-export-prog-bar"
                  style={{
                    width: '100%',
                    animation: 'none',
                    transform: `scaleX(${Math.max(0.05, Math.min(1, progressState.progress / 100)).toFixed(3)})`,
                  }}
                />
              </div>
              <div className="v3-export-prog-meta">
                <span>{t(locale, 'export.saving')}</span>
                <b className="num">{Math.round(progressState.progress)}%</b>
              </div>
            </>
          )}
        </div>
      ) : (
        <>
          {renderPeriodChips(locale, period, onSelectPeriod, onOpenCustomRange)}
          <div className="rws">
            {EXPORT_SHEET_IDS.map((id) => (
              <Toggle
                key={id}
                label={t(locale, EXPORT_LABEL_KEYS[id])}
                checked={pickedSheets[id]}
                onChange={(next) => onToggleSheet(id, next)}
              />
            ))}
          </div>
          {pickedCount === 0 && (
            <p className="errt" role="alert">
              <Icon name="warn" />
              <span>{t(locale, 'export.pickOne')}</span>
            </p>
          )}
        </>
      )}
    </Page>
    </div>
  );
}

export function V3DeleteBurdenSheet({
  locale,
  currency,
  burden,
  busy,
  resolveCategoryLabel,
  onConfirm,
  onClose,
}: {
  locale: LocaleCode;
  currency: CurrencyCode;
  burden: BurdenEntry;
  busy: boolean;
  resolveCategoryLabel: (key: string) => string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet
      open
      onClose={onClose}
      ariaLabel={t(locale, 'hub.deleteEntry')}
      title={t(locale, 'hub.deleteEntry')}
    >
      <div className="rws">
        <LedgerEntryRow
          entry={burden}
          locale={locale}
          currency={currency}
          resolveCategoryLabel={resolveCategoryLabel}
        />
      </div>
      <p className="lead">{t(locale, 'hub.deleteConfirm')}</p>
      <div className="b2">
        <Button variant="s" onClick={onClose}>
          {t(locale, 'common.cancel')}
        </Button>
        <Button variant="d" disabled={busy} onClick={onConfirm}>
          {t(locale, 'hub.deleteEntry')}
        </Button>
      </div>
    </Sheet>
  );
}
