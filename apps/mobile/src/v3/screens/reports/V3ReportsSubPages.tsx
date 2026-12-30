'use client';

import {
  t,
  type BurdenEntry,
  type CatalogItem,
  type CurrencyCode,
  type HubSummaryResponse,
  type LocaleCode,
} from '@qalart/shared';
import { lookForItem } from '@/v3/look';
import { buildV3FixedRootStyle, useV3RootClass } from '@/v3/screens/store/v3Root';
import {
  Button,
  Chips,
  Cut,
  Empty,
  Page,
  Row,
  Section,
} from '@/v3/ui';
import {
  FormattedMoney,
  PeakHoursScrubChart,
  formatDurationShort,
  formatHourRange,
  useFirstViewGrow,
  type CatalogSortKey,
  type LedgerFilterKey,
  type PeriodKey,
  type RepPageKey,
} from './helpers';
import { LedgerEntryRow, renderPeriodChips } from './V3ReportsView';
import './reports.css';

export interface V3ReportsSubPageProps {
  page: RepPageKey;
  locale: LocaleCode;
  currency: CurrencyCode;
  specialty?: string;
  period: PeriodKey;
  summary: HubSummaryResponse | null;
  burdens: BurdenEntry[];
  catalogItems: readonly CatalogItem[];
  ledgerFilter: LedgerFilterKey;
  catalogSort: CatalogSortKey;
  selectedHour: number;
  hapticsEnabled?: boolean;
  resolveCategoryLabel: (key: string) => string;
  onBack: () => void;
  onSelectPeriod: (p: PeriodKey) => void;
  onOpenCustomRange: () => void;
  onChangeLedgerFilter: (f: LedgerFilterKey) => void;
  onChangeCatalogSort: (s: CatalogSortKey) => void;
  onSelectHour: (hour: number) => void;
  onOpenPage: (page: RepPageKey, ledgerFilter?: LedgerFilterKey) => void;
  onOpenLogCost: () => void;
  onDeleteBurden: (burden: BurdenEntry) => void;
}

function HorizontalBar({
  label,
  value,
  max,
  end,
  isOps = false,
  growOnMount,
  index,
}: {
  label: React.ReactNode;
  value: number;
  max: number;
  end: React.ReactNode;
  isOps?: boolean;
  growOnMount: boolean;
  index: number;
}) {
  const ratio = max > 0 ? Math.max(0.03, Math.min(1, value / max)) : 0.03;
  return (
    <div className="hb">
      <span>{label}</span>
      <span className="v3-hb-track">
        <span
          className={`v3-hb-fill${isOps ? ' is-ops' : ''}${growOnMount ? ' v3-bar-grow-x' : ''}`}
          style={
            {
              transform: `scaleX(${ratio.toFixed(3)})`,
              ['--bar-i' as string]: String(index),
            } as React.CSSProperties
          }
        />
      </span>
      {end}
    </div>
  );
}

function arabicPluralSold(count: number): string {
  const n = Math.abs(Math.trunc(count));
  const mod100 = n % 100;
  if (n === 1 || n === 2) return 'مبيعة';
  if (mod100 >= 3 && mod100 <= 10) return 'مبيعات';
  return 'مبيعة';
}

function formatSoldCount(locale: LocaleCode, count: number): string {
  if (locale === 'ar') return `${count} ${arabicPluralSold(count)}`;
  return `${count} ${t(locale, 'hub.soldShort')}`;
}

function formatOfTicketsLabel(locale: LocaleCode, count: number): string {
  if (locale === 'en') {
    return `of ${count} ${count === 1 ? 'ticket' : 'tickets'}`;
  }
  if (locale === 'ar') {
    if (count === 2) return 'من تذكرتين';
    return `من ${count} ${t(locale, 'hub.tickets')}`;
  }
  if (locale === 'fr') return `sur ${count} ${count === 1 ? 'ticket' : 'tickets'}`;
  if (locale === 'es') return `de ${count} ${count === 1 ? 'turno' : 'turnos'}`;
  if (locale === 'de') return `von ${count} ${count === 1 ? 'Ticket' : 'Tickets'}`;
  return `${count} ${t(locale, 'queueOps.ofTickets')}`;
}

/**
 * Full-page Report sub-pages matching prototype `SC.rhist`, `SC.rcosts`, `SC.rprofit`,
 * `SC.rtop`, and `SC.rqueue`.
 */
export function V3ReportsSubPage({
  page,
  locale,
  currency,
  specialty = 'cafe_bakery',
  period,
  summary,
  burdens,
  catalogItems,
  ledgerFilter,
  catalogSort,
  selectedHour,
  hapticsEnabled = true,
  resolveCategoryLabel,
  onBack,
  onSelectPeriod,
  onOpenCustomRange,
  onChangeLedgerFilter,
  onChangeCatalogSort,
  onSelectHour,
  onOpenPage,
  onOpenLogCost,
  onDeleteBurden,
}: V3ReportsSubPageProps) {
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const rootClass = useV3RootClass({ surfaceKey: 't' });
  const growOnMount = useFirstViewGrow();

  const fin = summary?.finance;
  const ops = summary?.queueOps;

  const salesMinor = fin?.totalSalesMinor ?? 0;
  const opBurdensMinor = fin?.operationalBurdensMinor ?? 0;
  const stockMinor = fin?.stockPurchasesMinor ?? 0;
  const totalCostsMinor = opBurdensMinor + stockMinor;
  const productCostMinor =
    fin?.productCostMinor ??
    (fin ? Math.max(0, fin.costedSalesMinor - fin.productGrossMarginMinor) : 0);
  const trueNetProfitMinor = salesMinor - (productCostMinor + opBurdensMinor);
  const grossProfitMinor = salesMinor - productCostMinor;
  const netMarginPct = salesMinor > 0 ? Math.round((trueNetProfitMinor / salesMinor) * 100) : 0;
  const coveragePct = Math.round((fin?.marginCoverageRatio ?? 0) * 100);
  const completedTotal = fin?.completedTicketCount ?? 0;
  const orderedPct =
    completedTotal > 0 ? Math.round(((fin?.orderedTicketCount ?? 0) / completedTotal) * 100) : 0;
  const emptyPct = completedTotal > 0 ? 100 - orderedPct : 0;

  const pageTitle =
    page === 'history'
      ? t(locale, 'hub.history')
      : page === 'costs'
        ? t(locale, 'hub.costs')
        : page === 'profit'
          ? t(locale, 'hub.profitBreakdown')
          : page === 'top'
            ? t(locale, 'hub.topItems')
            : t(locale, 'hub.tabQueueOps');

  const pageSubtitle =
    page === 'costs' ? (
      <FormattedMoney minor={totalCostsMinor} currency={currency} locale={locale} animate={false} />
    ) : undefined;

  const filteredBurdens =
    ledgerFilter === 'burdens'
      ? burdens.filter((b) => b.kind === 'operational')
      : ledgerFilter === 'stock'
        ? burdens.filter((b) => b.kind === 'stock_purchase')
        : ledgerFilter === 'sales'
          ? []
          : burdens;

  const sortedTopItems = [...(fin?.topCatalogItems ?? [])].sort((a, b) => {
    if (catalogSort === 'revenue') {
      return b.revenueMinor - a.revenueMinor || b.unitsSold - a.unitsSold;
    }
    if (catalogSort === 'margin') {
      const am = a.hasCostPrice && a.grossMarginMinor !== null ? a.grossMarginMinor : -1e12;
      const bm = b.hasCostPrice && b.grossMarginMinor !== null ? b.grossMarginMinor : -1e12;
      return bm - am || b.revenueMinor - a.revenueMinor;
    }
    return b.unitsSold - a.unitsSold || b.revenueMinor - a.revenueMinor;
  });

  const peakHours = ops?.peakHours?.length === 24 ? ops.peakHours : new Array<number>(24).fill(0);
  const peakMax = Math.max(1, ...peakHours);
  let bestHour = 0;
  for (let i = 1; i < peakHours.length; i += 1) {
    if ((peakHours[i] ?? 0) > (peakHours[bestHour] ?? 0)) bestHour = i;
  }
  const opsTotal = (ops?.servedCount ?? 0) + (ops?.noShowCount ?? 0) + (ops?.cancelledCount ?? 0);

  return (
    <div
      className={rootClass}
      dir={dir}
      lang={locale}
      style={buildV3FixedRootStyle(46)}
      data-testid={`rep-page-${page}`}
    >
      <Page
        title={pageTitle}
        subtitle={pageSubtitle}
        colorKey="t"
        className="v3-rep-subpage"
        backLabel={t(locale, 'common.back')}
        onBack={onBack}
        footer={
          page === 'costs' ? (
            <Button variant="p" icon="plus" onClick={onOpenLogCost}>
              {t(locale, 'hub.logCost')}
            </Button>
          ) : undefined
        }
      >
        {page === 'history' && (
          <>
            <Chips<LedgerFilterKey>
              items={[
                { id: 'all', label: t(locale, 'hub.filterAll') },
                { id: 'sales', label: t(locale, 'hub.sales') },
                { id: 'burdens', label: t(locale, 'hub.burdens') },
                { id: 'stock', label: t(locale, 'hub.stockPurchases') },
              ]}
              activeId={ledgerFilter}
              ariaLabel={t(locale, 'hub.history')}
              onChange={onChangeLedgerFilter}
            />

            {(ledgerFilter === 'all' || ledgerFilter === 'sales') && completedTotal > 0 && (
              <div className="rws" style={{ marginBottom: 8 }}>
                <Row
                  icon="ticket"
                  title={t(locale, 'hub.sales')}
                  subtitle={`${completedTotal} ${t(locale, 'hub.tickets')} · ${t(locale, 'hub.trueAov')}`}
                  end={
                    <FormattedMoney
                      minor={salesMinor}
                      currency={currency}
                      locale={locale}
                      sign="+"
                      animate={false}
                    />
                  }
                  showChevron={false}
                />
              </div>
            )}

            {filteredBurdens.length > 0 ? (
              <div className="rws">
                {filteredBurdens.map((b) => (
                  <LedgerEntryRow
                    key={b.id}
                    entry={b}
                    locale={locale}
                    currency={currency}
                    resolveCategoryLabel={resolveCategoryLabel}
                    onClick={() => onDeleteBurden(b)}
                  />
                ))}
              </div>
            ) : (ledgerFilter !== 'sales' || completedTotal === 0) ? (
              <Empty
                title={t(locale, 'hub.noLedgerYet')}
                body={t(locale, 'hub.noLedgerBody')}
                imageSrc={lookForItem(null, specialty).cutout ?? undefined}
              />
            ) : null}
          </>
        )}

        {page === 'costs' && (
          <>
            {renderPeriodChips(locale, period, onSelectPeriod, onOpenCustomRange)}
            <Section
              title={t(locale, 'hub.burdenBreakdown')}
              end={
                <FormattedMoney
                  minor={opBurdensMinor}
                  currency={currency}
                  locale={locale}
                  animate={false}
                />
              }
            />
            {(fin?.burdensByCategory ?? []).length === 0 ? (
              <p className="nob">{t(locale, 'hub.noBurdensInPeriod')}</p>
            ) : (
              (fin?.burdensByCategory ?? []).map((cat, idx) => (
                <HorizontalBar
                  key={cat.categoryKey}
                  label={resolveCategoryLabel(cat.categoryKey)}
                  value={cat.amountMinor}
                  max={fin?.burdensByCategory[0]?.amountMinor || 1}
                  end={
                    <FormattedMoney
                      minor={cat.amountMinor}
                      currency={currency}
                      locale={locale}
                      animate={false}
                    />
                  }
                  growOnMount={growOnMount}
                  index={idx}
                />
              ))
            )}

            <div className="rws">
              <Row
                icon="store"
                title={t(locale, 'hub.stockPurchases')}
                end={
                  <FormattedMoney
                    minor={stockMinor}
                    currency={currency}
                    locale={locale}
                    animate={false}
                  />
                }
                onClick={() => onOpenPage('history', 'stock')}
              />
              <Row
                icon="clock"
                title={t(locale, 'hub.dailyFixedOverhead')}
                end={
                  <span>
                    <FormattedMoney
                      minor={fin?.dailyFixedOverheadMinor ?? 0}
                      currency={currency}
                      locale={locale}
                      animate={false}
                    />{' '}
                    <small>{t(locale, 'hub.perDay')}</small>
                  </span>
                }
                showChevron={false}
              />
            </div>

            <div className="v3-rp-gross-card" id="hubGrossMarginCard">
              <Section
                title={t(locale, 'hub.productGrossMargin')}
                end={
                  <FormattedMoney
                    minor={fin?.productGrossMarginMinor ?? 0}
                    currency={currency}
                    locale={locale}
                    animate={false}
                  />
                }
              />
              <p className="lead">
                {t(locale, 'hub.marginCoverage')} <b className="num">{coveragePct}%</b>
              </p>
              <p className="hint l">{t(locale, 'hub.marginAnalyticalNote')}</p>
            </div>
          </>
        )}

        {page === 'profit' && (
          <div data-testid="hub-profit-page">
            {renderPeriodChips(locale, period, onSelectPeriod, onOpenCustomRange)}
            {salesMinor === 0 ? (
              <Empty
                title={t(locale, 'hub.noProfitData')}
                imageSrc={lookForItem(null, specialty).cutout ?? undefined}
              />
            ) : (
              <>
                <div className="bigp" data-testid="hub-profit-donut">
                  <small>{t(locale, 'hub.trueNetProfit')}</small>
                  <FormattedMoney
                    minor={trueNetProfitMinor}
                    currency={currency}
                    locale={locale}
                    size="xl"
                    sign={trueNetProfitMinor > 0 ? '+' : trueNetProfitMinor < 0 ? '−' : ''}
                  />
                  <em>
                    {t(locale, 'hub.netMargin')}{' '}
                    <b className="num">
                      <bdi dir="ltr">{netMarginPct}%</bdi>
                    </b>
                  </em>
                </div>

                <div className="stb" role="img" aria-label={t(locale, 'hub.profitBreakdown')}>
                  {productCostMinor > 0 && (
                    <i className="s-cg v3-stb-seg" style={{ flexGrow: productCostMinor }} />
                  )}
                  {opBurdensMinor > 0 && (
                    <i className="s-b v3-stb-seg" style={{ flexGrow: opBurdensMinor }} />
                  )}
                  {trueNetProfitMinor > 0 && (
                    <i className="s-n v3-stb-seg" style={{ flexGrow: trueNetProfitMinor }} />
                  )}
                </div>

                <div className="rws" data-testid="hub-profit-waterfall">
                  <Row
                    leading={<i className="dot s-cg" aria-hidden="true" />}
                    title={t(locale, 'hub.productCost')}
                    subtitle={
                      salesMinor > 0 ? (
                        <span className="num">
                          {Math.round((productCostMinor / salesMinor) * 100)}%
                        </span>
                      ) : undefined
                    }
                    end={
                      <FormattedMoney
                        minor={productCostMinor}
                        currency={currency}
                        locale={locale}
                        animate={false}
                      />
                    }
                    showChevron={false}
                  />
                  <Row
                    leading={<i className="dot s-b" aria-hidden="true" />}
                    title={t(locale, 'hub.dailyCosts')}
                    subtitle={
                      salesMinor > 0 ? (
                        <span className="num">
                          {Math.round((opBurdensMinor / salesMinor) * 100)}%
                        </span>
                      ) : undefined
                    }
                    end={
                      <FormattedMoney
                        minor={opBurdensMinor}
                        currency={currency}
                        locale={locale}
                        animate={false}
                      />
                    }
                    onClick={() => onOpenPage('costs')}
                  />
                  <Row
                    leading={<i className="dot s-n" aria-hidden="true" />}
                    title={t(locale, 'hub.trueNetProfit')}
                    subtitle={<span className="num">{netMarginPct}%</span>}
                    end={
                      <FormattedMoney
                        minor={trueNetProfitMinor}
                        currency={currency}
                        locale={locale}
                        animate={false}
                      />
                    }
                    showChevron={false}
                  />
                  <Row
                    title={t(locale, 'hub.grossProfit')}
                    end={
                      <FormattedMoney
                        minor={grossProfitMinor}
                        currency={currency}
                        locale={locale}
                        animate={false}
                      />
                    }
                    showChevron={false}
                  />
                  <Row
                    title={t(locale, 'hub.sales')}
                    subtitle={
                      <>
                        {t(locale, 'hub.costCoverage')} <span className="num">{coveragePct}%</span>
                      </>
                    }
                    end={
                      <FormattedMoney
                        minor={salesMinor}
                        currency={currency}
                        locale={locale}
                        animate={false}
                      />
                    }
                    showChevron={false}
                  />
                </div>

                <Section
                  title={t(locale, 'hub.productGrossMargin')}
                  end={<b className="num bgn">{salesMinor > 0 ? `${Math.round(((fin?.productGrossMarginMinor ?? 0) / salesMinor) * 100)}%` : '0%'}</b>}
                />
                <p className="lead">
                  {t(locale, 'hub.marginCoverage')} <b className="num">{coveragePct}%</b>
                </p>
                <p className="hint l">{t(locale, 'hub.marginAnalyticalNote')}</p>

                <Section
                  title={t(locale, 'hub.trueAov')}
                  end={
                    <FormattedMoney
                      minor={fin?.trueAovMinor ?? 0}
                      currency={currency}
                      locale={locale}
                      animate={false}
                    />
                  }
                />
                <p className="hint l">{t(locale, 'hub.orderedOnly')}</p>

                <Section title={t(locale, 'hub.orderedVsEmpty')} />
                <div className="stb">
                  <i className="s-n v3-stb-seg" style={{ flexGrow: Math.max(orderedPct, 0.001) }} />
                  <i className="s-e v3-stb-seg" style={{ flexGrow: Math.max(emptyPct, 0.001) }} />
                </div>
                <div className="lgd">
                  <span>
                    <i className="dot s-n" />
                    {t(locale, 'hub.ordered')} <b className="num">{orderedPct}%</b>
                  </span>
                  <span>
                    <i className="dot s-e" />
                    {t(locale, 'hub.empty')} <b className="num">{emptyPct}%</b>
                  </span>
                </div>
              </>
            )}
          </div>
        )}

        {page === 'top' && (
          <>
            {renderPeriodChips(locale, period, onSelectPeriod, onOpenCustomRange)}
            <Chips<CatalogSortKey>
              items={[
                { id: 'qty', label: t(locale, 'hub.sortQty') },
                { id: 'revenue', label: t(locale, 'hub.sortRevenue') },
                { id: 'margin', label: t(locale, 'hub.sortMargin') },
              ]}
              activeId={catalogSort}
              ariaLabel={t(locale, 'hub.topItems')}
              onChange={onChangeCatalogSort}
            />
            {sortedTopItems.length === 0 ? (
              <Empty
                title={t(locale, 'hub.noLedgerYet')}
                imageSrc={lookForItem(null, specialty).cutout ?? undefined}
              />
            ) : (
              sortedTopItems.slice(0, 12).map((item, idx) => {
                const maxVal = Math.max(
                  1,
                  catalogSort === 'revenue'
                    ? (sortedTopItems[0]?.revenueMinor ?? 1)
                    : catalogSort === 'margin'
                      ? Math.max(...sortedTopItems.map((x) => x.grossMarginMinor ?? 0), 1)
                      : (sortedTopItems[0]?.unitsSold ?? 1),
                );
                const curVal =
                  catalogSort === 'revenue'
                    ? item.revenueMinor
                    : catalogSort === 'margin'
                      ? Math.max(0, item.grossMarginMinor ?? 0)
                      : item.unitsSold;
                const ratio = Math.max(0.04, Math.min(1, curVal / maxVal));
                const meta = catalogItems.find((c) => c.id === item.itemId);
                const look = lookForItem(
                  {
                    id: item.itemId,
                    name: item.name,
                    imagePath: meta?.imagePath ?? null,
                    foodArt: item.foodArt ?? meta?.foodArt ?? null,
                  },
                  specialty,
                );
                const hasMargin = item.hasCostPrice && item.grossMarginMinor !== null;
                const marginPct =
                  hasMargin && item.revenueMinor > 0
                    ? Math.round(((item.grossMarginMinor ?? 0) / item.revenueMinor) * 100)
                    : 0;

                return (
                  <div key={item.itemId} className={`tpr k-${look.colorKey}`}>
                    <span className="th">
                      {look.cutout ? <Cut src={look.cutout} alt="" /> : null}
                    </span>
                    <div>
                      <b>{item.name}</b>
                      <u>
                        <i
                          className={`v3-tpr-fill${growOnMount ? ' v3-bar-grow-x' : ''}`}
                          style={
                            {
                              transform: `scaleX(${ratio.toFixed(3)})`,
                              backgroundImage: look.texture ? `url("${look.texture}")` : undefined,
                              backgroundColor: look.texture ? undefined : 'var(--k)',
                              ['--bar-i' as string]: String(idx),
                            } as React.CSSProperties
                          }
                        />
                      </u>
                    <div className="tpr-sub">
                      <small>
                        {catalogSort === 'qty' && (
                          <>
                            <FormattedMoney
                              minor={item.revenueMinor}
                              currency={currency}
                              locale={locale}
                              animate={false}
                            />
                            {hasMargin && (
                              <>
                                {' · '}
                                {t(locale, 'hub.profitShort')}{' '}
                                <FormattedMoney
                                  minor={item.grossMarginMinor ?? 0}
                                  currency={currency}
                                  locale={locale}
                                  animate={false}
                                />
                              </>
                            )}
                          </>
                        )}
                        {catalogSort === 'revenue' && (
                          <>
                            {formatSoldCount(locale, item.unitsSold)}
                            {hasMargin && (
                              <>
                                {' · '}
                                {t(locale, 'hub.costShort')}{' '}
                                <FormattedMoney
                                  minor={Math.max(0, item.revenueMinor - (item.grossMarginMinor ?? 0))}
                                  currency={currency}
                                  locale={locale}
                                  animate={false}
                                />
                              </>
                            )}
                          </>
                        )}
                        {catalogSort === 'margin' &&
                          (!hasMargin ? (
                            t(locale, 'hub.noCostPrice')
                          ) : (
                            <>
                              {formatSoldCount(locale, item.unitsSold)} · {t(locale, 'hub.costShort')}{' '}
                              <FormattedMoney
                                minor={Math.max(0, item.revenueMinor - (item.grossMarginMinor ?? 0))}
                                currency={currency}
                                locale={locale}
                                animate={false}
                              />
                            </>
                          ))}
                      </small>
                    </div>
                    </div>
                    <strong className="tpr-end">
                      {catalogSort === 'revenue' ? (
                        <FormattedMoney
                          minor={item.revenueMinor}
                          currency={currency}
                          locale={locale}
                          animate={false}
                        />
                      ) : catalogSort === 'margin' ? (
                        <b className={`num${hasMargin ? ((item.grossMarginMinor ?? 0) < 0 ? ' v3-neg' : ' v3-pos') : ''}`}>
                          {hasMargin ? (
                            <FormattedMoney
                              minor={item.grossMarginMinor ?? 0}
                              currency={currency}
                              locale={locale}
                              animate={false}
                            />
                          ) : (
                            '—'
                          )}
                        </b>
                      ) : (
                        <>
                          <b className="num">{item.unitsSold}</b>
                          <small className="tpr-unit">{formatSoldCount(locale, item.unitsSold).replace(/^\d+\s*/, '')}</small>
                          {hasMargin ? (
                            <small className={`num${marginPct < 0 ? ' v3-neg' : ''}`}>
                              <bdi dir="ltr">{marginPct}%</bdi>
                            </small>
                          ) : null}
                        </>
                      )}
                      {catalogSort !== 'qty' && hasMargin && (
                        <small className={`num${marginPct < 0 ? ' v3-neg' : ''}`}>
                          <bdi dir="ltr">{marginPct}%</bdi>
                        </small>
                      )}
                    </strong>
                  </div>
                );
              })
            )}
          </>
        )}

        {page === 'queue' && (
          <>
            {renderPeriodChips(locale, period, onSelectPeriod, onOpenCustomRange)}
            <div className="b2 stt">
              <div className="k-f">
                <b className="num">{formatDurationShort(ops?.avgWaitSeconds ?? 0)}</b>
                <span>{t(locale, 'queueOps.avgWait')}</span>
              </div>
              <div className="k-d">
                <b className="num">{formatDurationShort(ops?.avgServiceSeconds ?? 0)}</b>
                <span>{t(locale, 'queueOps.avgService')}</span>
              </div>
            </div>

            <div className="qst">
              <div>
                <b className="num">{ops?.servedCount ?? 0}</b>
                <span>{t(locale, 'queueOps.served')}</span>
              </div>
              <div>
                <b className="num">{ops?.noShowCount ?? 0}</b>
                <span>{t(locale, 'queueOps.noShow')}</span>
              </div>
              <div>
                <b className="num">{ops?.cancelledCount ?? 0}</b>
                <span>{t(locale, 'queueOps.cancelled')}</span>
              </div>
              <div>
                <b className="num">{ops?.enRouteCount ?? 0}</b>
                <span>{t(locale, 'queueOps.enRoute')}</span>
              </div>
            </div>

            <p className="hint l">{formatOfTicketsLabel(locale, opsTotal)}</p>

            <Section
              title={
                <>
                  {t(locale, 'queueOps.peakLabel')}{' '}
                  <span className="num">{peakMax > 0 ? formatHourRange(bestHour) : '—'}</span>
                </>
              }
              end={
                <span>
                  <b className="num">{peakHours[selectedHour] ?? 0}</b>{' '}
                  {t(locale, 'queueOps.ofTickets')} ·{' '}
                  <bdi className="num">{formatHourRange(selectedHour)}</bdi>
                </span>
              }
            />

            <PeakHoursScrubChart
              peakHours={peakHours}
              selectedHour={selectedHour}
              locale={locale}
              hapticsEnabled={hapticsEnabled}
              growOnMount={growOnMount}
              onSelectHour={onSelectHour}
            />

            <Section
              title={t(locale, 'queueOps.subQueues')}
              end={
                <>
                  {ops?.subQueueDistribution.length ?? 0} {t(locale, 'queueOps.lanes')}
                </>
              }
            />
            {(ops?.subQueueDistribution ?? []).length === 0 ? (
              <p className="nob">{t(locale, 'queueOps.noSubQueues')}</p>
            ) : (
              (ops?.subQueueDistribution ?? []).map((sq, idx) => (
                <HorizontalBar
                  key={sq.subQueueId ?? sq.name}
                  label={sq.name}
                  value={sq.servedCount}
                  max={Math.max(1, ...(ops?.subQueueDistribution ?? []).map((x) => x.servedCount))}
                  end={<b className="num">{sq.servedCount}</b>}
                  isOps
                  growOnMount={growOnMount}
                  index={idx}
                />
              ))
            )}

            <Section
              title={t(locale, 'queueOps.callers')}
              end={
                <>
                  {ops?.callerIdentityStats.length ?? 0} {t(locale, 'queueOps.callersUnit')}
                </>
              }
            />
            {(ops?.callerIdentityStats ?? []).length === 0 ? (
              <p className="nob">{t(locale, 'queueOps.noCallers')}</p>
            ) : (
              (ops?.callerIdentityStats ?? []).map((caller, idx) => (
                <HorizontalBar
                  key={caller.callerIdentity}
                  label={caller.callerIdentity}
                  value={caller.servedCount}
                  max={Math.max(1, ...(ops?.callerIdentityStats ?? []).map((x) => x.servedCount))}
                  end={<b className="num">{caller.servedCount}</b>}
                  isOps
                  growOnMount={growOnMount}
                  index={idx}
                />
              ))
            )}
          </>
        )}
      </Page>
    </div>
  );
}
