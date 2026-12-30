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
      expect(document.querySelector('#hubProfit')).toHaveTextContent('+$120.00');
    });
    // Overview matches qalart-app.html renderAccountV2 (compact, no wall of analytical cards)
    expect(screen.queryByText(/Product Gross Margin/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/never deducted again/i)).not.toBeInTheDocument();

    // Profit sub-page contains the analytical Product Gross Margin; Costs keeps to costs only
    await user.click(screen.getByRole('button', { name: /Burdens/i }));
    expect(screen.queryByText(/Product Gross Margin/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Back$/i }));
    await user.click(screen.getByTestId('hub-open-profit-btn'));
    expect(screen.getByText(/Product Gross Margin/i)).toBeInTheDocument();
    expect(screen.getByText(/never deducted again/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Back$/i }));

    // Top items sub-page
    await user.click(screen.getByRole('button', { name: /Top Catalog Items/i }));
    const topPage = screen.getByTestId('rep-page-top');
    expect(topPage).toHaveTextContent('Matcha Latte');
    await user.click(topPage.querySelector('button[aria-label="Back"]')!);

    // Queue Ops sub-page
    await user.click(screen.getByRole('button', { name: /Queue Ops/i }));
    expect(screen.getByText('Window A')).toBeInTheDocument();
    expect(screen.getByText('Sara')).toBeInTheDocument();
    expect(screen.getByText('15 tickets')).toBeInTheDocument();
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
      expect(document.querySelector('#hubProfit')).toHaveTextContent('+$120.00');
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
    await user.click(screen.getByRole('button', { name: /Download Excel/i }));
    await waitFor(() => {
      expect(screen.getByTestId('export-progress-view')).toHaveTextContent(/Partial export/i);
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
    await user.click(screen.getByRole('button', { name: /^7d$/i }));

    // Fresh response resolves FIRST.
    resolveSecond(freshSummary);
    await waitFor(() => {
      expect(document.querySelector('#hubProfit')).toHaveTextContent('+$999.00');
    });

    // Stale first response resolves AFTER — must NOT overwrite fresh data!
    resolveFirst(baseSummary);
    await waitFor(() => {
      expect(document.querySelector('#hubProfit')).toHaveTextContent('+$999.00');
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
        expect(screen.getByText(/1\s+Tickets?/i)).toBeInTheDocument();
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
      expect(screen.getByTestId('rep-page-queue')).toHaveTextContent('1 ticket');
      expect(screen.getByTestId('rep-page-queue')).toBeInTheDocument();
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
    expect(profitPage.querySelector('.chs')).not.toBeNull();

    const summaryHead = screen.getByTestId('hub-profit-donut');
    expect(summaryHead).toHaveTextContent('+$90.00');
    expect(summaryHead).toHaveTextContent('45%');

    const waterfall = screen.getByTestId('hub-profit-waterfall');
    // Sales $200.00 - Product Cost $60.00 - Daily Costs $50.00 = Net Profit +$90.00
    expect(waterfall.querySelectorAll('.rw').length).toBe(5);
    expect(waterfall).toHaveTextContent('$200.00');
    expect(waterfall).toHaveTextContent('$60.00');
    expect(waterfall).toHaveTextContent('$50.00');
    expect(waterfall).toHaveTextContent('$90.00');
    expect(waterfall).toHaveTextContent('$140.00');
  });

  it('renders 90% profit and 10% cost in stacked bar and waterfall when daily costs are zero', async () => {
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
    const profitPage = await screen.findByTestId('hub-profit-page');
    const summaryHead = screen.getByTestId('hub-profit-donut');
    expect(summaryHead).toHaveTextContent('+$90.00');
    expect(summaryHead).toHaveTextContent('90%');

    const segs = profitPage.querySelectorAll('.stb .v3-stb-seg');
    expect(segs.length).toBe(4); // cg + n on top bar, n + e on ordered vs empty bar

    const waterfall = screen.getByTestId('hub-profit-waterfall');
    expect(waterfall).toHaveTextContent('$100.00');
    expect(waterfall).toHaveTextContent('$10.00');
    expect(waterfall).toHaveTextContent('$0.00');
    expect(waterfall).toHaveTextContent('$90.00');
  });

  it('renders period filter chips, sort chips, and non-duplicate cost/profit rows in Top Catalog Items', async () => {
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
    expect(topPage.querySelectorAll('.chs').length).toBeGreaterThanOrEqual(2);

    // Qty sort (default): trailing primary is solo "8" with aria-label "8 sold"; second line has unit cost & profit
    const row = topPage.querySelector('.tpr')!;
    expect(row.querySelector('.tpr-end b')).toHaveTextContent('8');
    expect(row.querySelector('.tpr-end')).toHaveAttribute('aria-label', '8 sold');
    expect(row.querySelector('.tpr-sub')).toHaveTextContent('$5.00');
    expect(row.querySelector('.tpr-sub')).toHaveTextContent('$80.00');
    expect(row.querySelector('.tpr-sub')).not.toHaveTextContent('8 sold');

    // Switch to Revenue sort: trailing primary is "$120.00", second line has unit cost & profit
    await user.click(screen.getByRole('button', { name: /Revenue/i }));
    expect(row.querySelector('.tpr-end')).toHaveTextContent('$120.00');
    expect(row.querySelector('.tpr-sub')).toHaveTextContent('$5.00');
    expect(row.querySelector('.tpr-sub')).toHaveTextContent('$80.00');

    // Switch to Margin sort: trailing primary is "67%"
    await user.click(screen.getByRole('button', { name: /Margin/i }));
    expect(row.querySelector('.tpr-end b')).toHaveTextContent('67%');
    expect(row.querySelector('.tpr-sub')).toHaveTextContent('$5.00');
    expect(row.querySelector('.tpr-sub')).toHaveTextContent('$80.00');
  });

  it('formats long loss net profit and RTL signed % & Arabic sold counts cleanly', async () => {
    const user = userEvent.setup();
    const summary = makeSummary();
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
    const summaryHead = await screen.findByTestId('hub-profit-donut');
    expect(summaryHead).toHaveTextContent('15,993.92');
    const netMarginBdi = summaryHead.querySelector('em bdi');
    expect(netMarginBdi?.getAttribute('dir')).toBe('ltr');
    expect(netMarginBdi).toHaveTextContent('-1391%');

    const waterfall = screen.getByTestId('hub-profit-waterfall');
    expect(waterfall.querySelectorAll('.rw').length).toBe(5);
    expect(waterfall).toHaveTextContent('17,133.92');
    expect(waterfall).toHaveTextContent('10');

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
    const rows = Array.from(topPage.querySelectorAll('.tpr'));
    const lossRow = rows.find((r) => r.textContent?.includes('Espresso'))!;
    expect(lossRow.querySelector('.tpr-end b')).toHaveTextContent('3');
    expect(lossRow.querySelector('.tpr-end')).toHaveAttribute('aria-label', '3 مبيعات');

    const oneRow = rows.find((r) => r.textContent?.includes('Tea'))!;
    expect(oneRow.querySelector('.tpr-end b')).toHaveTextContent('1');
    expect(oneRow.querySelector('.tpr-end')).toHaveAttribute('aria-label', '1 مبيعة');

    const manyRow = rows.find((r) => r.textContent?.includes('Croissant'))!;
    expect(manyRow.querySelector('.tpr-end b')).toHaveTextContent('11');
    expect(manyRow.querySelector('.tpr-end')).toHaveAttribute('aria-label', '11 مبيعة');

    await user.click(screen.getByRole('button', { name: /الهامش/i }));
    const lossPctSpan = lossRow.querySelector('.tpr-end b.v3-neg');
    expect(lossPctSpan).not.toBeNull();
    expect(lossPctSpan?.querySelector('bdi[dir="ltr"]')).toHaveTextContent('-1603%');
  });

  it('uses server-provided productCostMinor directly in Profit Breakdown waterfall', async () => {
    const user = userEvent.setup();
    const summary = makeSummary();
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
    const summaryHead = await screen.findByTestId('hub-profit-donut');
    // Sales $200.00 - Product Cost $42.00 - Daily Costs $38.00 = Net Profit +$120.00 (60% profit)
    expect(summaryHead).toHaveTextContent('+$120.00');
    expect(summaryHead).toHaveTextContent('60%');

    const waterfall = screen.getByTestId('hub-profit-waterfall');
    expect(waterfall).toHaveTextContent('$200.00');
    expect(waterfall).toHaveTextContent('$42.00');
    expect(waterfall).toHaveTextContent('$38.00');
    expect(waterfall).toHaveTextContent('$120.00');
  });
});
