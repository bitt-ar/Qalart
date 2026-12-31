'use client';

import {
  t,
  type BurdenEntry,
  type BurdenPresetRecord,
  type CatalogItem,
  type CurrencyCode,
  type HubSummaryResponse,
  type LocaleCode,
  type SuggestedCostUpdate,
} from '@qalart/shared';
import { resolveItemPicture } from '@/v3/screens/operator/helpers';
import {
  buildV3FixedRootStyle,
  useV3RootClass,
} from '@/v3/screens/store/v3Root';
import {
  Button,
  Chips,
  Cut,
  Empty,
  Header,
  Icon,
  IconButton,
  Row,
  Section,
  Skeleton,
} from '@/v3/ui';
import {
  FormattedMoney,
  STANDARD_CAT_ICONS,
  formatDateShort,
  formatDurationShort,
  formatTicketTotal,
  standardCatLabel,
  useFirstViewGrow,
  type LedgerFilterKey,
  type PeriodKey,
  type RepPageKey,
} from './helpers';
import './reports.css';

export interface V3ReportsViewProps {
  locale: LocaleCode;
  currency: CurrencyCode;
  storeName: string;
  specialty?: string;
  standardMode?: boolean;
  period: PeriodKey;
  loading: boolean;
  /** A slow refresh is running behind numbers that are already on screen. */
  syncing?: boolean;
  error: string | null;
  notice: string | null;
  busy: boolean;
  summary: HubSummaryResponse | null;
  recentBurdens: BurdenEntry[];
  pendingReminders: BurdenPresetRecord[];
  suggestedCost: SuggestedCostUpdate | null;
  catalogItems: readonly CatalogItem[];
  resolveCategoryLabel: (key: string) => string;
  onOpenDrawer?: () => void;
  onSelectPeriod: (period: PeriodKey) => void;
  onOpenCustomRange: () => void;
  onRetry: () => void;
  onOpenExport: () => void;
  /** Off = the goal tile keeps the target but hides the filling cup. */
  showGoalProgress?: boolean;
  onOpenGoal: () => void;
  onOpenPage: (page: RepPageKey, ledgerFilter?: LedgerFilterKey) => void;
  onConfirmReminder: (presetId: string) => void;
  onDismissReminder: (presetId: string) => void;
  onApplySuggestedCost: () => void;
  onDismissSuggestedCost: () => void;
  onDeleteBurden: (burden: BurdenEntry) => void;
}

export function renderPeriodChips(
  locale: LocaleCode,
  period: PeriodKey,
  onSelectPeriod: (p: PeriodKey) => void,
  onOpenCustomRange: () => void,
) {
  return (
    <Chips<PeriodKey>
      items={[
        { id: 'day', label: t(locale, 'hub.periodDay') },
        { id: '7d', label: t(locale, 'hub.period7d') },
        { id: '30d', label: t(locale, 'hub.period30d') },
        { id: 'month', label: t(locale, 'hub.periodMonth') },
        { id: 'custom', label: t(locale, 'hub.periodCustom') },
      ]}
      activeId={period}
      ariaLabel={t(locale, 'nav.reports')}
      onChange={(next) => {
        if (next === 'custom') onOpenCustomRange();
        else onSelectPeriod(next);
      }}
    />
  );
}

export function LedgerEntryRow({
  entry,
  locale,
  currency,
  resolveCategoryLabel,
  onClick,
}: {
  entry: BurdenEntry;
  locale: LocaleCode;
  currency: CurrencyCode;
  resolveCategoryLabel: (key: string) => string;
  onClick?: () => void;
}) {
  const isStock = entry.kind === 'stock_purchase';
  const icon = isStock
    ? 'bag'
    : (STANDARD_CAT_ICONS[entry.categoryKey as keyof typeof STANDARD_CAT_ICONS] ?? 'tag');
  const title = isStock
    ? entry.title || `${t(locale, 'hub.stockPurchases')}`
    : entry.title || resolveCategoryLabel(entry.categoryKey) || standardCatLabel(locale, entry.categoryKey);
  const subParts = [formatDateShort(entry.incurredAtMs, locale)];
  if (entry.isFixedMonthly) subParts.push(t(locale, 'burden.fixedMonthlyTitle'));

  return (
    <Row
      icon={icon}
      title={title}
      subtitle={<bdi>{subParts.join(' · ')}</bdi>}
      end={
        <FormattedMoney
          minor={entry.amountMinor}
          currency={currency}
          locale={locale}
          sign="−"
          animate={false}
        />
      }
      showChevron={false}
      onClick={onClick}
    />
  );
}

/**
 * Sales of the last seven days of the period, one place per day. The server sends only days with
 * activity, so a day without sales is a real zero; a day outside the period has no bar at all.
 */
export function lastSevenDaysSales(
  trend: ReadonlyArray<{ date: string; salesMinor: number }>,
  fromMs = 0,
  toMs = Number.POSITIVE_INFINITY,
  nowMs = Date.now(),
): Array<number | null> {
  const pad = (n: number) => String(n).padStart(2, '0');
  const key = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const byDay = new Map(trend.map((pt) => [pt.date, Math.max(0, pt.salesMinor)]));
  const end = new Date(Math.min(toMs, nowMs));
  const first = key(new Date(fromMs));
  return Array.from({ length: 7 }, (_, i) => {
    const day = key(new Date(end.getFullYear(), end.getMonth(), end.getDate() - (6 - i)));
    return day < first ? null : (byDay.get(day) ?? 0);
  });
}

/**
 * Exact prototype `SC.reports` bento dashboard.
 */
export function V3ReportsView({
  locale,
  currency,
  storeName,
  specialty = 'cafe_bakery',
  standardMode = false,
  period,
  loading,
  syncing = false,
  error,
  notice,
  busy,
  summary,
  recentBurdens,
  pendingReminders,
  suggestedCost,
  catalogItems,
  resolveCategoryLabel,
  onOpenDrawer,
  onSelectPeriod,
  onOpenCustomRange,
  onRetry,
  onOpenExport,
  showGoalProgress = true,
  onOpenGoal,
  onOpenPage,
  onConfirmReminder,
  onDismissReminder,
  onApplySuggestedCost,
  onDismissSuggestedCost,
  onDeleteBurden,
}: V3ReportsViewProps) {
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const rootClass = useV3RootClass({});
  const growOnMount = useFirstViewGrow();

  const fin = summary?.finance;
  const ops = summary?.queueOps;

  const netProfit = fin?.netCashProfitMinor ?? 0;
  const totalSales = fin?.totalSalesMinor ?? 0;
  const opBurdens = fin?.operationalBurdensMinor ?? 0;
  const stockCosts = fin?.stockPurchasesMinor ?? 0;
  const totalCosts = opBurdens + stockCosts;
  const productCostMinor =
    fin?.productCostMinor ??
    (fin ? Math.max(0, fin.costedSalesMinor - fin.productGrossMarginMinor) : 0);
  const completedCount = fin?.completedTicketCount ?? 0;

  const goalMinor = fin?.monthlyGoalMinor ?? null;
  const goalPct = goalMinor && goalMinor > 0 ? Math.max(0, Math.min(100, Math.round((netProfit / goalMinor) * 100))) : 0;

  const topItem = fin?.topCatalogItems?.[0] ?? null;
  const topCatalogMeta = topItem ? catalogItems.find((it) => it.id === topItem.itemId) : null;
  const topPic = topItem
    ? resolveItemPicture(
        {
          id: topItem.itemId,
          name: topItem.name,
          imagePath: topCatalogMeta?.imagePath ?? null,
          foodArt: topItem.foodArt ?? topCatalogMeta?.foodArt ?? null,
        },
        specialty,
      )
    : null;
  const topLook = topPic?.look ?? null;
  const firstCatalogPic = catalogItems[0]
    ? resolveItemPicture(catalogItems[0], specialty)
    : null;

  const sparkSource = lastSevenDaysSales(fin?.dailyTrend ?? [], summary?.fromMs, summary?.toMs);
  const sparkMax = Math.max(1, ...sparkSource.map((v) => v ?? 0));

  const peakHours = ops?.peakHours?.length === 24 ? ops.peakHours.slice(8, 20) : new Array<number>(12).fill(0);
  const peakMax = Math.max(1, ...peakHours);
  let peakIdx = 0;
  for (let i = 1; i < peakHours.length; i += 1) {
    if ((peakHours[i] ?? 0) > (peakHours[peakIdx] ?? 0)) peakIdx = i;
  }

  const totalReminderMinor = pendingReminders.reduce(
    (sum, r) => sum + (Number(r.amountMinor) || 0),
    0,
  );

  return (
    <div
      className={rootClass}
      dir={dir}
      lang={locale}
      style={buildV3FixedRootStyle(45)}
      id="screen-account"
    >
      <div className="vw rpv">
        <Header
          left={
            <IconButton
              icon="menu"
              ariaLabel={t(locale, 'nav.menu')}
              onClick={onOpenDrawer}
            />
          }
          title={t(locale, 'nav.reports')}
          subtitle={storeName}
          right={
            <IconButton
              icon="down"
              ariaLabel={t(locale, 'hub.exportXlsx')}
              onClick={onOpenExport}
            />
          }
        />

        <div className="scroll pb" data-sc="rp">
          {((loading && !summary) || syncing) && !error && (
            <div className="bnr" role="status">
              <Icon name="wifi" />
              <span>{t(locale, 'operator.storeSyncing')}</span>
            </div>
          )}

          {error && (
            <div className="bnr er" role="alert">
              <Icon name="warn" />
              <span>{error}</span>
              <button
                type="button"
                className="v3-rp-err-act"
                disabled={loading}
                onClick={onRetry}
              >
                {t(locale, 'common.retry')}
              </button>
            </div>
          )}

          {notice && (
            <div className="bnr" role="status">
              <Icon name="check" />
              <span>{notice}</span>
            </div>
          )}

          {renderPeriodChips(locale, period, onSelectPeriod, onOpenCustomRange)}

          {pendingReminders.length > 0 && (
            <div
              className="due k-g v3-due-card"
              id="bmReminder"
              data-reminder-id={pendingReminders[0]!.id}
            >
              <div>
                <b>{t(locale, 'hub.monthlyDueTitle')}</b>
              </div>
              <FormattedMoney
                minor={totalReminderMinor}
                currency={currency}
                locale={locale}
                animate={false}
              />
              <div className="b2">
                <Button
                  variant="s"
                  disabled={busy}
                  onClick={() => onDismissReminder(pendingReminders[0]!.id)}
                >
                  {t(locale, 'hub.notNow')}
                </Button>
                <Button
                  variant="p"
                  disabled={busy}
                  onClick={() => onConfirmReminder(pendingReminders[0]!.id)}
                >
                  {t(locale, 'hub.confirmAndLog')}
                </Button>
              </div>
            </div>
          )}

          {suggestedCost && (
            <div className="due k-e v3-due-card" id="bmCostSuggestion">
              <div>
                <b>{t(locale, 'hub.suggestedCostTitle')}</b>
                <small>{suggestedCost.itemName}</small>
              </div>
              <FormattedMoney
                minor={suggestedCost.suggestedCostPriceMinor}
                currency={currency}
                locale={locale}
                animate={false}
              />
              <div className="b2">
                <Button variant="s" disabled={busy} onClick={onDismissSuggestedCost}>
                  {t(locale, 'hub.notNow')}
                </Button>
                <Button variant="p" disabled={busy} onClick={onApplySuggestedCost}>
                  {t(locale, 'hub.suggestedCostApply')}
                </Button>
              </div>
            </div>
          )}

          {!summary ? (
            loading ? <Skeleton variant="card" lines={4} /> : null
          ) : standardMode ? (
            <div className="bn">
              <button
                type="button"
                className="tl net k-c"
                onClick={() => onOpenPage('queue')}
              >
                <small>{t(locale, 'queueOps.served')}</small>
                <b className="num sv0">{ops?.servedCount ?? 0}</b>
                <span className="spk" aria-hidden="true">
                  {peakHours.map((h, i) => {
                    const ratio = Math.max(0.08, h / peakMax);
                    return (
                      <i
                        key={i}
                        className={`v3-bar-y${i === peakIdx ? ' on' : ''}${growOnMount ? ' v3-bar-grow-y' : ''}`}
                        style={
                          {
                            height: '100%',
                            transform: `scaleY(${ratio.toFixed(3)})`,
                            ['--bar-i' as string]: String(i),
                          } as React.CSSProperties
                        }
                      />
                    );
                  })}
                </span>
              </button>
              <button
                type="button"
                className="tl k-e"
                onClick={() => onOpenPage('queue')}
              >
                <small>{t(locale, 'queueOps.avgWait')}</small>
                <b className="num sv1">{formatDurationShort(ops?.avgWaitSeconds ?? 0)}</b>
              </button>
              <button
                type="button"
                className="tl k-b"
                onClick={() => onOpenPage('queue')}
              >
                <small>{t(locale, 'queueOps.avgService')}</small>
                <b className="num sv1">{formatDurationShort(ops?.avgServiceSeconds ?? 0)}</b>
              </button>
              <button
                type="button"
                className="tl k-a wd"
                onClick={() => onOpenPage('costs')}
              >
                <small>{t(locale, 'hub.costs')}</small>
                <FormattedMoney minor={opBurdens} currency={currency} locale={locale} size="lg" />
              </button>
            </div>
          ) : (
            <div className="bn">
              <button
                type="button"
                className="tl net k-f"
                id="hubWallet"
                data-testid="hub-open-profit-btn"
                onClick={() => onOpenPage('profit')}
              >
                <small>
                  {t(locale, 'hub.netCashProfit')} · {t(locale, 'hub.cashBasis')}
                </small>
                <span id="hubProfit">
                  <FormattedMoney
                    minor={netProfit}
                    currency={currency}
                    locale={locale}
                    size="xl"
                    sign={netProfit > 0 ? '+' : netProfit < 0 ? '−' : ''}
                  />
                </span>
                <span className="spk" aria-hidden="true">
                  {sparkSource.map((val, i) => {
                    const ratio = val === null ? 0 : Math.max(0.08, val / sparkMax);
                    return (
                      <i
                        key={i}
                        className={`v3-bar-y${i === sparkSource.length - 1 ? ' on' : ''}${growOnMount ? ' v3-bar-grow-y' : ''}`}
                        style={
                          {
                            height: '100%',
                            transform: `scaleY(${ratio.toFixed(3)})`,
                            ['--bar-i' as string]: String(i),
                          } as React.CSSProperties
                        }
                      />
                    );
                  })}
                </span>
              </button>

              <button
                type="button"
                className="tl k-e"
                onClick={() => onOpenPage('history', 'sales')}
              >
                <small>{t(locale, 'hub.sales')}</small>
                <FormattedMoney minor={totalSales} currency={currency} locale={locale} size="lg" />
                <em>
                  {formatTicketTotal(locale, completedCount)}
                </em>
              </button>

              <button
                type="button"
                className="tl k-b"
                onClick={() => onOpenPage('costs')}
              >
                <small>{t(locale, 'hub.costs')}</small>
                <FormattedMoney minor={totalCosts} currency={currency} locale={locale} size="lg" />
                <em>
                  {t(locale, 'hub.burdens')} · {t(locale, 'hub.stockPurchases')}
                </em>
              </button>

              <button
                type="button"
                className="tl gol"
                aria-label={t(locale, 'goal.editAria')}
                onClick={onOpenGoal}
              >
                {goalMinor ? (
                  <>
                    {showGoalProgress && (
                      <div className="cup">
                        <i style={{ transform: `scaleY(${(goalPct / 100).toFixed(3)})` }} />
                        <b className="num">{goalPct}%</b>
                      </div>
                    )}
                    <div>
                      <small>{t(locale, 'goal.sheetTitle')}</small>
                      <b>
                        {t(locale, 'goal.ofLabel')}{' '}
                        <FormattedMoney
                          minor={goalMinor}
                          currency={currency}
                          locale={locale}
                          animate={false}
                        />
                      </b>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <small>{t(locale, 'goal.sheetTitle')}</small>
                      <b>{t(locale, 'goal.setPrompt')}</b>
                    </div>
                    <Icon name="plus" />
                  </>
                )}
              </button>

              <button
                type="button"
                className={`tl tpt k-${topLook?.colorKey ?? 'a'}`}
                onClick={() => onOpenPage('top')}
              >
                <small>{t(locale, 'hub.topCatalogItems')}</small>
                <b>{topItem ? topItem.name : '—'}</b>
                <span>
                  <b className="num">{topItem?.unitsSold ?? 0}</b> {t(locale, 'hub.soldShort')}
                </span>
                {topLook?.cutout ? (
                  <Cut
                    src={topLook.cutout}
                    alt=""
                    framed={topPic?.framed === true}
                    fallbackSrc={topPic?.fallbackSrc}
                  />
                ) : null}
              </button>

              <button
                type="button"
                className="tl ops k-c"
                onClick={() => onOpenPage('queue')}
              >
                <small>{t(locale, 'hub.tabQueueOps')}</small>
                <div>
                  <span>
                    <b className="num">{formatDurationShort(ops?.avgWaitSeconds ?? 0)}</b>
                    <small>{t(locale, 'queueOps.avgWait')}</small>
                  </span>
                  <span>
                    <b className="num">{formatDurationShort(ops?.avgServiceSeconds ?? 0)}</b>
                    <small>{t(locale, 'queueOps.avgService')}</small>
                  </span>
                  <span>
                    <b className="num">{ops?.servedCount ?? 0}</b>
                    <small>{t(locale, 'queueOps.served')}</small>
                  </span>
                </div>
              </button>
            </div>
          )}

          {summary && (
          <>
          <Section
            title={t(locale, 'hub.history')}
            end={
              <button
                type="button"
                className="lk"
                onClick={() => onOpenPage('history', 'all')}
              >
                {t(locale, 'hub.seeAll')}
              </button>
            }
          />

          <div className="rws">
            {recentBurdens.length > 0 ? (
              recentBurdens.slice(0, 4).map((b) => (
                <LedgerEntryRow
                  key={b.id}
                  entry={b}
                  locale={locale}
                  currency={currency}
                  resolveCategoryLabel={resolveCategoryLabel}
                  onClick={() => onDeleteBurden(b)}
                />
              ))
            ) : (
              <Empty
                title={t(locale, 'hub.noLedgerYet')}
                body={t(locale, 'hub.noLedgerBody')}
                imageSrc={standardMode ? undefined : (firstCatalogPic?.look.cutout ?? undefined)}
                imageFramed={firstCatalogPic?.framed === true}
                imageFallbackSrc={firstCatalogPic?.fallbackSrc}
              />
            )}
          </div>
          </>
          )}
        </div>
      </div>
    </div>
  );
}
