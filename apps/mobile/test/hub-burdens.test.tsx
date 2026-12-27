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
    expect(screen.getByText(/Product Gross Margin/i)).toBeInTheDocument();
    expect(screen.getAllByText(/never deducted again/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Matcha Latte')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Queue Ops/i }));
    expect(screen.getByText('Window A')).toBeInTheDocument();
    expect(screen.getByText('Sara')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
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

    // Open dual-mode cost sheet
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

    render(
      <HubView
        locale="en"
        currency="USD"
        storeName="Forest Cafe"
        ledgerRepository={repo}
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

    await user.click(screen.getByRole('button', { name: /Export \.xlsx/i }));
    await user.click(screen.getByRole('button', { name: /Download Excel/i }));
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

    render(
      <HubView
        locale="en"
        currency="USD"
        storeName="Forest Cafe"
        ledgerRepository={repo}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Export \.xlsx/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Export \.xlsx/i }));
    await user.click(screen.getByRole('button', { name: /Download Excel/i }));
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
});
