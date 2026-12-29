import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  BurdensListResponse,
  CreateBurdenResponse,
  HubExportResponse,
  HubSummaryResponse,
  LedgerRepository,
} from '@qalart/shared';
import { HubView } from '../src/components/HubView';

const FROM_MS = Date.UTC(2026, 11, 1, 0, 0, 0);
const TO_MS = Date.UTC(2026, 11, 31, 23, 59, 59);

function makeSummary(): HubSummaryResponse {
  return {
    fromMs: FROM_MS,
    toMs: TO_MS,
    currency: 'USD',
    storeName: 'Forest Cafe',
    finance: {
      totalSalesMinor: 20000,
      operationalBurdensMinor: 5000,
      stockPurchasesMinor: 3000,
      totalCostsMinor: 8000,
      netCashProfitMinor: 12000,
      productGrossMarginMinor: 14000,
      costedSalesMinor: 20000,
      marginCoverageRatio: 1,
      monthlyFixedBurdensMinor: 3100,
      daysInReferenceMonth: 31,
      dailyFixedOverheadMinor: 100,
      monthlyGoalMinor: 24000,
      completedTicketCount: 6,
      orderedTicketCount: 4,
      emptyTicketCount: 2,
      trueAovMinor: 5000,
      burdensByCategory: [
        { categoryKey: 'rent', label: 'rent', amountMinor: 5000, count: 1, sharePercent: 100 },
      ],
      topCatalogItems: [
        {
          itemId: 'i1',
          name: 'Matcha Latte',
          foodArt: 'matcha_cup',
          unitsSold: 8,
          revenueMinor: 12000,
          grossMarginMinor: 8000,
          hasCostPrice: true,
        },
      ],
      dailyTrend: [
        {
          date: '2026-12-10',
          salesMinor: 20000,
          burdensMinor: 5000,
          stockPurchasesMinor: 3000,
          netCashProfitMinor: 12000,
          servedCount: 6,
        },
      ],
    },
    queueOps: {
      queueName: 'Espresso Line',
      servedCount: 12,
      noShowCount: 1,
      cancelledCount: 2,
      enRouteCount: 1,
      avgWaitSeconds: 180,
      avgServiceSeconds: 90,
      peakHours: Array.from({ length: 24 }, (_, h) => (h === 9 ? 7 : 0)),
      subQueueDistribution: [
        { subQueueId: 'sq1', name: 'Window A', ticketCount: 8, servedCount: 7, avgWaitSeconds: 150 },
      ],
      callerIdentityStats: [
        { callerIdentity: 'Sara', calledCount: 9, servedCount: 8, avgServiceSeconds: 85 },
      ],
    },
  };
}

function makeBurdensList(): BurdensListResponse {
  return {
    burdens: [],
    customCategories: [],
    presets: [
      {
        id: 'pre_rent',
        operatorId: 'op1',
        kind: 'operational',
        categoryKey: 'rent',
        title: 'Shop Rent',
        amountMinor: 10000,
        quantity: null,
        unitPriceMinor: null,
        catalogItemId: null,
        isFixedMonthly: true,
        dueDay: 1,
        lastConfirmedMonth: null,
        lastDismissedMonth: null,
        note: '',
        createdAtMs: FROM_MS,
        updatedAtMs: FROM_MS,
      },
    ],
    pendingReminders: [
      {
        id: 'pre_rent',
        operatorId: 'op1',
        kind: 'operational',
        categoryKey: 'rent',
        title: 'Shop Rent',
        amountMinor: 10000,
        quantity: null,
        unitPriceMinor: null,
        catalogItemId: null,
        isFixedMonthly: true,
        dueDay: 1,
        lastConfirmedMonth: null,
        lastDismissedMonth: null,
        note: '',
        createdAtMs: FROM_MS,
        updatedAtMs: FROM_MS,
      },
    ],
    currentMonth: '2026-12',
  };
}

function createMockLedgerRepo(): LedgerRepository {
  const summary = makeSummary();
  const exportPayload: HubExportResponse = {
    fromMs: FROM_MS,
    toMs: TO_MS,
    currency: 'USD',
    storeName: 'Forest Cafe',
    summary,
    salesLedger: [],
    burdensLedger: [],
    customCategories: [],
    truncated: false,
  };
  return {
    listBurdens: vi.fn().mockResolvedValue(makeBurdensList()),
    createBurden: vi.fn().mockResolvedValue({
      burden: {
        id: 'b_new',
        operatorId: 'op1',
        kind: 'operational',
        categoryKey: 'rent',
        title: 'December Rent',
        amountMinor: 2500,
        quantity: null,
        unitPriceMinor: null,
        catalogItemId: null,
        isFixedMonthly: false,
        incurredAtMs: FROM_MS,
        note: '',
        presetId: null,
        createdAtMs: FROM_MS,
      },
    } satisfies CreateBurdenResponse),
    deleteBurden: vi.fn().mockResolvedValue(undefined),
    createCustomBurdenCategory: vi.fn(),
    deleteCustomBurdenCategory: vi.fn(),
    createBurdenPreset: vi.fn(),
    deleteBurdenPreset: vi.fn(),
    confirmBurdenPreset: vi.fn().mockResolvedValue({
      burden: {
        id: 'b_conf',
        operatorId: 'op1',
        kind: 'operational',
        categoryKey: 'rent',
        title: 'Shop Rent',
        amountMinor: 10000,
        quantity: null,
        unitPriceMinor: null,
        catalogItemId: null,
        isFixedMonthly: true,
        incurredAtMs: FROM_MS,
        note: '',
        presetId: 'pre_rent',
        createdAtMs: FROM_MS,
      },
      preset: makeBurdensList().presets[0]!,
    }),
    dismissBurdenPreset: vi.fn().mockResolvedValue(makeBurdensList().presets[0]!),
    updateMonthlyGoal: vi.fn().mockResolvedValue({ monthlyGoalMinor: 35000 }),
    getHubSummary: vi.fn().mockResolvedValue(summary),
    getHubExport: vi.fn().mockResolvedValue(exportPayload),
  };
}

describe('HubView (Finance | Queue Ops, Dual-Mode Cost Sheet & Export)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders Finance metrics, switches to Queue Ops, and displays Sub-Queues & Caller Identity', async () => {
    const user = userEvent.setup();
    const repo = createMockLedgerRepo();

    render(
      <HubView
        locale="en"
        currency="USD"
        storeName="Forest Cafe"
        ledgerRepository={repo}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/\+\$120\.00/)).toBeInTheDocument();
    });
    // Overview matches qalart-app.html renderAccountV2 (compact, no wall of analytical cards)
    expect(screen.queryByText(/Product Gross Margin/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/never deducted again/i)).not.toBeInTheDocument();

    // Costs sub-page contains breakdown & analytical Product Gross Margin
    await user.click(screen.getByRole('button', { name: /Burdens/i }));
    expect(screen.getByText(/Product Gross Margin/i)).toBeInTheDocument();
    expect(screen.getByText(/never deducted again/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Back$/i }));

    // Top items sub-page
    await user.click(screen.getByRole('button', { name: /Top Catalog Items/i }));
    expect(screen.getByText('Matcha Latte')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Back$/i }));

    // Queue Ops sub-page
    await user.click(screen.getByRole('button', { name: /Queue Ops/i }));
    expect(screen.getByText('Window A')).toBeInTheDocument();
    expect(screen.getByText('Sara')).toBeInTheDocument();
    expect(screen.getByText('of 15 tickets')).toBeInTheDocument();
  });

  it('confirms monthly reminder without auto-logging and opens dual-mode cost sheet with zero X close button', async () => {
    const user = userEvent.setup();
    const repo = createMockLedgerRepo();

    render(
      <HubView
        locale="en"
        currency="USD"
        storeName="Forest Cafe"
        ledgerRepository={repo}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('Monthly fixed burdens are due')).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /Confirm & Log/i }));
    expect(repo.confirmBurdenPreset).toHaveBeenCalledWith('pre_rent');

    // Open Costs sub-page -> dual-mode cost sheet
    await user.click(screen.getByRole('button', { name: /Burdens/i }));
    await user.click(screen.getAllByRole('button', { name: /Log Cost/i })[0]!);
    const dialog = screen.getByRole('dialog');
    // Strict 1:1 qalart-app.html invariant: ZERO website × close buttons on bottom sheets!
    expect(dialog.querySelector('.sheet-close')).toBeNull();

    // Fill operational burden and save
    await user.type(screen.getByLabelText(/Amount/i), '25');
    await user.click(screen.getByRole('button', { name: /^Save$/i }));
    await waitFor(() => {
      expect(repo.createBurden).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'operational',
          amountMinor: 2500,
        }),
      );
    });
  });

  it('updates Goal Target and triggers 6-sheet .xlsx export', async () => {
    const user = userEvent.setup();
    const repo = createMockLedgerRepo();

    const { rerender } = render(
      <HubView
        locale="en"
        currency="USD"
        storeName="Forest Cafe"
        ledgerRepository={repo}
        exportRequestSeq={0}
      />,
    );

    await waitFor(() => {
      expect(screen.getByLabelText('Edit goal')).toBeInTheDocument();
    });

    await user.click(screen.getByLabelText('Edit goal'));
    const goalInput = screen.getByLabelText(/Monthly goal target/i);
    await user.clear(goalInput);
    await user.type(goalInput, '350');
    await user.click(screen.getByRole('button', { name: /Save Goal/i }));
    await waitFor(() => {
      expect(repo.updateMonthlyGoal).toHaveBeenCalledWith(35000);
    });

    // Trigger export via top-bar Download icon request sequence
    rerender(
      <HubView
        locale="en"
        currency="USD"
        storeName="Forest Cafe"
        ledgerRepository={repo}
        exportRequestSeq={1}
      />,
    );
    await user.click(await screen.findByRole('button', { name: /Download Excel/i }));
    await waitFor(() => {
      expect(repo.getHubExport).toHaveBeenCalled();
    });
  });

  it('shows truncated notice on export toast when dataset.truncated is true', async () => {
    const user = userEvent.setup();
    const repo = createMockLedgerRepo();
    const summary = makeSummary();
    repo.getHubExport = vi.fn().mockResolvedValue({
      fromMs: FROM_MS,
      toMs: TO_MS,
      currency: 'USD',
      storeName: 'Forest Cafe',
      summary,
      salesLedger: [],
      burdensLedger: [],
      customCategories: [],
      truncated: true,
    } satisfies HubExportResponse);

    const { rerender } = render(
      <HubView
        locale="en"
        currency="USD"
        storeName="Forest Cafe"
        ledgerRepository={repo}
        exportRequestSeq={0}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/\+\$120\.00/)).toBeInTheDocument();
    });

    rerender(
      <HubView
        locale="en"
        currency="USD"
        storeName="Forest Cafe"
        ledgerRepository={repo}
        exportRequestSeq={1}
      />,
    );
    await user.click(await screen.findByRole('button', { name: /Download Excel/i }));
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/Partial export/i);
    });
  });

  it('ignores stale out-of-order period responses via monotonic request sequence', async () => {
    const user = userEvent.setup();
    const repo = createMockLedgerRepo();
    const baseSummary = makeSummary();
    const freshSummary: HubSummaryResponse = {
      ...baseSummary,
      finance: { ...baseSummary.finance, netCashProfitMinor: 99900 },
    };

    let resolveFirst!: (val: HubSummaryResponse) => void;
    let resolveSecond!: (val: HubSummaryResponse) => void;
    repo.getHubSummary = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<HubSummaryResponse>((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<HubSummaryResponse>((resolve) => {
            resolveSecond = resolve;
          }),
      );

    render(
      <HubView
        locale="en"
        currency="USD"
        storeName="Forest Cafe"
        ledgerRepository={repo}
      />,
    );

    // Trigger a newer period request before the initial one finishes.
    await user.click(screen.getByRole('button', { name: /^7D$/i }));

    // Fresh response resolves FIRST.
    resolveSecond(freshSummary);
    await waitFor(() => {
      expect(screen.getByText(/\+\$999\.00/)).toBeInTheDocument();
    });

    // Stale first response resolves AFTER — must NOT overwrite fresh data!
    resolveFirst(baseSummary);
    await waitFor(() => {
      expect(screen.getByText(/\+\$999\.00/)).toBeInTheDocument();
    });
    expect(screen.queryByText(/\+\$120\.00/)).not.toBeInTheDocument();
  });

  it('formats singular ticket counts cleanly and closes Edit Goal sheet on Hardware Back without escaping Hub', async () => {
    const user = userEvent.setup();
    const repo = createMockLedgerRepo();
    const singleSummary = makeSummary();
    singleSummary.finance.completedTicketCount = 1;
    singleSummary.queueOps.servedCount = 1;
    singleSummary.queueOps.noShowCount = 0;
    singleSummary.queueOps.cancelledCount = 0;
    singleSummary.queueOps.subQueueDistribution = [
      {
        subQueueId: 'sq_1',
        name: 'Solo Lane',
        ticketCount: 1,
        servedCount: 1,
        avgWaitSeconds: 60,
      },
    ];
    repo.getHubSummary = vi.fn().mockResolvedValue(singleSummary);

    const win = window as Window & { __QALART_HANDLE_BACK__?: () => boolean };
    const parentBack = vi.fn(() => true);
    win.__QALART_HANDLE_BACK__ = parentBack;

    try {
      render(
        <HubView
          locale="en"
          currency="USD"
          storeName="Forest Cafe"
          ledgerRepository={repo}
        />,
      );

      await waitFor(() => {
        expect(screen.getByText('1 Ticket')).toBeInTheDocument();
      });

      await user.click(screen.getByLabelText('Edit goal'));
      expect(await screen.findByLabelText(/Monthly goal target/i)).toBeInTheDocument();

      const handled = win.__QALART_HANDLE_BACK__?.() ?? false;
      expect(handled).toBe(true);
      expect(parentBack).not.toHaveBeenCalled();
      await waitFor(() => {
        expect(screen.queryByLabelText(/Monthly goal target/i)).not.toBeInTheDocument();
      });
      expect(screen.getByLabelText('Edit goal')).toBeInTheDocument();
      expect(win.__QALART_HANDLE_BACK__).toBe(parentBack);

      await user.click(screen.getByRole('button', { name: /Queue Ops/i }));
      expect(screen.getByText('of 1 ticket')).toBeInTheDocument();
      expect(screen.getByText('1 Ticket')).toBeInTheDocument();
    } finally {
      delete win.__QALART_HANDLE_BACK__;
    }
  });

  it('opens Profit Breakdown with 2-color SVG donut, 2-column legend, and 4-row breakdown card', async () => {
    const user = userEvent.setup();
    const repo = createMockLedgerRepo();

    render(
      <HubView
        locale="en"
        currency="USD"
        storeName="Forest Cafe"
        ledgerRepository={repo}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('hub-open-profit-btn')).toBeInTheDocument();
    });

    await user.click(screen.getByTestId('hub-open-profit-btn'));
    const profitPage = await screen.findByTestId('hub-profit-page');
    expect(profitPage.querySelector('#walletTabs')).not.toBeNull();

    const donut = screen.getByTestId('hub-profit-donut');
    expect(donut.querySelector('svg.bm-donut-svg')).not.toBeNull();
    const segs = donut.querySelectorAll('circle.bm-donut-seg');
    expect(segs.length).toBe(2);
    expect(segs[0]?.getAttribute('stroke')).toBe('#2A7A4E');
    expect(segs[1]?.getAttribute('stroke')).toBe('#D64545');
    expect(donut).toHaveTextContent('+$90.00');

    const legendItems = donut.querySelectorAll('.bm-donut-legend .bm-dl-item');
    expect(legendItems.length).toBe(2);
    expect(legendItems[0]).toHaveTextContent('Profit');
    expect(legendItems[0]).toHaveTextContent('$90.00');
    expect(legendItems[0]).toHaveTextContent('45%');
    expect(legendItems[1]).toHaveTextContent('Cost');
    expect(legendItems[1]).toHaveTextContent('$110.00');
    expect(legendItems[1]).toHaveTextContent('55%');

    const waterfall = screen.getByTestId('hub-profit-waterfall');
    // Sales $200.00 - Product Cost $60.00 - Daily Costs $50.00 = Net Profit +$90.00
    expect(waterfall.querySelectorAll('.bm-pl-row').length).toBe(4);
    expect(waterfall.querySelector('.bm-pl-row.is-sub')).toBeNull();
    expect(waterfall).toHaveTextContent('$200.00');
    expect(waterfall).toHaveTextContent('−$60.00');
    expect(waterfall).toHaveTextContent('−$50.00');
    expect(waterfall).toHaveTextContent('+$90.00');
  });

  it('renders 90% green and 10% red donut when daily costs are zero', async () => {
    const user = userEvent.setup();
    const summary = makeSummary();
    summary.finance.totalSalesMinor = 10000;
    summary.finance.costedSalesMinor = 10000;
    summary.finance.productGrossMarginMinor = 9000;
    summary.finance.operationalBurdensMinor = 0;
    const repo = createMockLedgerRepo();
    repo.getHubSummary = vi.fn().mockResolvedValue(summary);

    render(
      <HubView
        locale="en"
        currency="USD"
        storeName="Forest Cafe"
        ledgerRepository={repo}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('hub-open-profit-btn')).toBeInTheDocument();
    });

    await user.click(screen.getByTestId('hub-open-profit-btn'));
    const donut = await screen.findByTestId('hub-profit-donut');
    const segs = donut.querySelectorAll('circle.bm-donut-seg');
    expect(segs.length).toBe(2);
    expect(segs[0]?.getAttribute('stroke')).toBe('#2A7A4E');
    expect(segs[1]?.getAttribute('stroke')).toBe('#D64545');

    const legendItems = donut.querySelectorAll('.bm-donut-legend .bm-dl-item');
    expect(legendItems.length).toBe(2);
    expect(legendItems[0]).toHaveTextContent('$90.00');
    expect(legendItems[0]).toHaveTextContent('90%');
    expect(legendItems[1]).toHaveTextContent('$10.00');
    expect(legendItems[1]).toHaveTextContent('10%');

    const waterfall = screen.getByTestId('hub-profit-waterfall');
    expect(waterfall.querySelectorAll('.bm-pl-row').length).toBe(4);
    expect(waterfall).toHaveTextContent('$100.00');
    expect(waterfall).toHaveTextContent('−$10.00');
    expect(waterfall).toHaveTextContent('−$0.00');
    expect(waterfall).toHaveTextContent('+$90.00');
  });

  it('renders period filter tabs, sort tabs, and non-duplicate cost/profit rows in Top Catalog Items', async () => {
    const user = userEvent.setup();
    const repo = createMockLedgerRepo();

    render(
      <HubView
        locale="en"
        currency="USD"
        storeName="Forest Cafe"
        ledgerRepository={repo}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Top Catalog Items/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Top Catalog Items/i }));
    const topPage = screen.getByTestId('rep-page-top');
    expect(topPage.querySelector('#walletTabs')).not.toBeNull();
    expect(topPage.querySelector('#bmTopSort')).not.toBeNull();

    // Qty sort (default): trailing primary is "8 sold", subtitle has revenue & profit (no duplicate "8")
    const row = topPage.querySelector('.hs-top-row')!;
    expect(row.querySelector('.hs-top-end')).toHaveTextContent('8 sold');
    expect(row.querySelector('.hs-top-end')).toHaveTextContent('67%');
    expect(row.querySelector('.hs-top-sub')).toHaveTextContent('$120.00');
    expect(row.querySelector('.hs-top-sub')).toHaveTextContent('$80.00');
    expect(row.querySelector('.hs-top-sub')).not.toHaveTextContent('8 sold');

    // Switch to Revenue sort: trailing primary is "$120.00", subtitle has sold count & cost ($40.00)
    await user.click(screen.getByRole('button', { name: /Revenue/i }));
    expect(row.querySelector('.hs-top-end')).toHaveTextContent('$120.00');
    expect(row.querySelector('.hs-top-sub')).toHaveTextContent('8 sold');
    expect(row.querySelector('.hs-top-sub')).toHaveTextContent('$40.00');
    expect(row.querySelector('.hs-top-sub')).not.toHaveTextContent('$120.00');

    // Switch to Margin sort: trailing primary is "$80.00" with .is-profit, subtitle has sold count & cost ($40.00)
    await user.click(screen.getByRole('button', { name: /Margin/i }));
    expect(row.querySelector('.hs-top-end b.is-profit')).toHaveTextContent('$80.00');
    expect(row.querySelector('.hs-top-sub')).toHaveTextContent('8 sold');
    expect(row.querySelector('.hs-top-sub')).toHaveTextContent('$40.00');
  });

  it('scales long loss donut text, suppresses sliver gap notches, and formats RTL signed % & Arabic sold counts', async () => {
    const user = userEvent.setup();
    const summary = makeSummary();
    // Sales $1,150.00, Product Cost $17,133.92, Daily Costs $10.00 -> Net Profit -$15,993.92 (~-1391%)
    // Product Cost vs Daily Costs: $10 out of $17,143.92 is < 0.06% (~0.33px arc < 3px) -> single seamless ring!
    summary.finance.totalSalesMinor = 115000;
    summary.finance.costedSalesMinor = 115000;
    summary.finance.productGrossMarginMinor = 115000 - 1713392;
    summary.finance.operationalBurdensMinor = 1000;
    summary.finance.topCatalogItems = [
      {
        itemId: 'i_loss',
        name: 'Espresso',
        foodArt: 'coffee_cup',
        unitsSold: 3,
        revenueMinor: 10000,
        grossMarginMinor: -160300,
        hasCostPrice: true,
      },
      {
        itemId: 'i_one',
        name: 'Tea',
        foodArt: 'coffee_cup',
        unitsSold: 1,
        revenueMinor: 5000,
        grossMarginMinor: 3000,
        hasCostPrice: true,
      },
      {
        itemId: 'i_many',
        name: 'Croissant',
        foodArt: 'coffee_cup',
        unitsSold: 11,
        revenueMinor: 8000,
        grossMarginMinor: 4000,
        hasCostPrice: true,
      },
    ];
    const repo = createMockLedgerRepo();
    repo.getHubSummary = vi.fn().mockResolvedValue(summary);

    const { unmount } = render(
      <HubView
        locale="ar"
        currency="USD"
        storeName="Forest Cafe"
        ledgerRepository={repo}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('hub-open-profit-btn')).toBeInTheDocument();
    });

    await user.click(screen.getByTestId('hub-open-profit-btn'));
    const donut = await screen.findByTestId('hub-profit-donut');
    const svg = donut.querySelector('svg.bm-donut-svg')!;
    expect(svg.getAttribute('viewBox')).toBe('0 0 224 224');

    const segs = donut.querySelectorAll('circle.bm-donut-seg');
    expect(segs.length).toBe(1);
    const fullC = (2 * Math.PI * 90).toFixed(2);
    expect(segs[0]?.getAttribute('cx')).toBe('112');
    expect(segs[0]?.getAttribute('cy')).toBe('112');
    expect(segs[0]?.getAttribute('r')).toBe('90');
    expect(segs[0]?.getAttribute('stroke-width')).toBe('18');
    expect(segs[0]?.getAttribute('stroke-dasharray')).toBe(`${fullC} ${fullC}`);

    const valEl = donut.querySelector('.bm-donut-val') as HTMLElement;
    expect(valEl).toHaveTextContent('-$15,993.92');
    expect(valEl.style.fontSize).toBe('14.5px');

    const netMarginBdi = donut.querySelector('.bm-donut-margin bdi');
    expect(netMarginBdi?.getAttribute('dir')).toBe('ltr');
    expect(netMarginBdi).toHaveTextContent('-1391%');

    const waterfall = screen.getByTestId('hub-profit-waterfall');
    expect(waterfall.querySelectorAll('.bm-pl-row').length).toBe(4);
    expect(waterfall.querySelector('.bm-pl-row.is-sub')).toBeNull();
    expect(donut.querySelector('.bm-donut-legend')).toHaveTextContent('$17,143.92');
    expect(donut.querySelector('.bm-donut-legend')).toHaveTextContent('100%');
    expect(donut.querySelector('.bm-donut-legend')).toHaveTextContent('$0.00');
    expect(donut.querySelector('.bm-donut-legend')).toHaveTextContent('0%');

    // Re-render Hub and inspect Top Catalog Items in Arabic
    unmount();
    render(
      <HubView
        locale="ar"
        currency="USD"
        storeName="Forest Cafe"
        ledgerRepository={repo}
      />,
    );
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /الأكثر مبيعاً/i })).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /الأكثر مبيعاً/i }));
    const topPage = await screen.findByTestId('rep-page-top');
    const rows = Array.from(topPage.querySelectorAll('.hs-top-row'));
    const lossRow = rows.find((r) => r.textContent?.includes('Espresso'))!;
    expect(lossRow.querySelector('.hs-top-end b')).toHaveTextContent('3 مبيعات');
    const lossPctSpan = lossRow.querySelector('.hs-top-end span.is-loss');
    expect(lossPctSpan).not.toBeNull();
    expect(lossPctSpan?.querySelector('bdi[dir="ltr"]')).toHaveTextContent('-1603%');

    const oneRow = rows.find((r) => r.textContent?.includes('Tea'))!;
    expect(oneRow.querySelector('.hs-top-end b')).toHaveTextContent('1 مبيعة');

    const manyRow = rows.find((r) => r.textContent?.includes('Croissant'))!;
    expect(manyRow.querySelector('.hs-top-end b')).toHaveTextContent('11 مبيعة');
  });

  it('uses server-provided productCostMinor directly in Profit Breakdown donut and waterfall', async () => {
    const user = userEvent.setup();
    const summary = makeSummary();
    // Deliberately make server productCostMinor (4200) differ from (costedSalesMinor - productGrossMarginMinor = 6000)
    // to prove HubView trusts fin.productCostMinor when present.
    summary.finance.totalSalesMinor = 20000;
    summary.finance.costedSalesMinor = 20000;
    summary.finance.productGrossMarginMinor = 14000;
    summary.finance.productCostMinor = 4200;
    summary.finance.operationalBurdensMinor = 3800;
    const repo = createMockLedgerRepo();
    repo.getHubSummary = vi.fn().mockResolvedValue(summary);

    render(
      <HubView
        locale="en"
        currency="USD"
        storeName="Forest Cafe"
        ledgerRepository={repo}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('hub-open-profit-btn')).toBeInTheDocument();
    });

    await user.click(screen.getByTestId('hub-open-profit-btn'));
    const donut = await screen.findByTestId('hub-profit-donut');
    // Sales $200.00 - Product Cost $42.00 - Daily Costs $38.00 = Net Profit +$120.00 (60% profit, 40% cost)
    expect(donut).toHaveTextContent('+$120.00');
    const legendItems = donut.querySelectorAll('.bm-donut-legend .bm-dl-item');
    expect(legendItems[0]).toHaveTextContent('$120.00');
    expect(legendItems[0]).toHaveTextContent('60%');
    expect(legendItems[1]).toHaveTextContent('$80.00');
    expect(legendItems[1]).toHaveTextContent('40%');

    const waterfall = screen.getByTestId('hub-profit-waterfall');
    expect(waterfall).toHaveTextContent('$200.00');
    expect(waterfall).toHaveTextContent('−$42.00');
    expect(waterfall).toHaveTextContent('−$38.00');
    expect(waterfall).toHaveTextContent('+$120.00');
  });
});
