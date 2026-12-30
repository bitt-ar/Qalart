import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type ArchiveRepository,
  type ArchivedQueue,
  type ArchivedTicket,
  type GuestArchivedPass,
  type PublicQueue,
  type PublicStore,
} from '@qalart/shared';
import { ArchiveView } from '@/components/ArchiveView';
import { DeepLinkConfirmModal } from '@/components/DeepLinkConfirmModal';
import { LifecyclePromptCard } from '@/components/LifecyclePromptCard';
import {
  DAY_MS,
  INITIAL_LIFECYCLE_STATE,
  dismissRatingPrompt,
  dismissSupportBanner,
  getEligibleLifecyclePrompt,
  isRatingPromptDue,
  isSupportBannerDue,
  markAppRated,
  recordAppLaunch,
  recordCompletedTicket,
} from '@/lib/lifecycle-prompts';
import type { QalartPrinterBridge } from '@/lib/printer';
import { loadGuestArchivedPasses, saveGuestArchivedPass } from '@/lib/storage';

const SAMPLE_QUEUE_1: ArchivedQueue = {
  id: 'q_arch_1',
  operatorId: 'uid_owner',
  teamId: null,
  name: 'Morning Brew Counter',
  code: 'MRN101',
  status: 'closed',
  capacity: 40,
  nextTicketSeq: 12,
  nowServingSeq: 10,
  servedCount: 10,
  cancelledCount: 2,
  issuedCount: 12,
  revenueTotalMinor: 4500,
  createdAtMs: 1_750_000_000_000,
  closedAtMs: 1_750_007_200_000,
};

const SAMPLE_QUEUE_2: ArchivedQueue = {
  id: 'q_arch_2',
  operatorId: 'uid_owner',
  teamId: null,
  name: 'Evening Pickup',
  code: 'EVE202',
  status: 'closed',
  capacity: null,
  nextTicketSeq: 5,
  nowServingSeq: 5,
  servedCount: 5,
  cancelledCount: 0,
  issuedCount: 5,
  revenueTotalMinor: 1800,
  createdAtMs: 1_750_010_000_000,
  closedAtMs: 1_750_020_000_000,
};

const SAMPLE_TICKET_1: ArchivedTicket = {
  id: 'tk_arch_1',
  queueId: 'q_arch_1',
  queueName: 'Morning Brew Counter',
  queueCode: 'MRN101',
  subQueueId: 'sq_1',
  subQueueName: 'Patio Table 3',
  ticketSeq: 1,
  code: 'Q-001',
  status: 'completed',
  guestName: 'Layla',
  calledByIdentity: 'Counter 2',
  orderItems: [
    {
      itemId: 'item_matcha',
      variantId: 'var_lg',
      variantLabel: 'Large',
      name: 'Iced Matcha',
      foodArt: 'matcha_cup',
      imagePath: null,
      qty: 2,
      unitPriceMinor: 500,
      lineTotalMinor: 1000,
    },
  ],
  orderTotalMinor: 1000,
  createdAtMs: 1_750_000_500_000,
  calledAtMs: 1_750_000_800_000,
  enRouteAtMs: 1_750_000_860_000,
  completedAtMs: 1_750_001_000_000,
  cancelledAtMs: null,
};

function makeArchiveRepo(overrides: Partial<ArchiveRepository> = {}): ArchiveRepository {
  return {
    listArchivedQueues: vi.fn(async () => ({ queues: [SAMPLE_QUEUE_1, SAMPLE_QUEUE_2] })),
    listArchivedTickets: vi.fn(async () => ({ tickets: [SAMPLE_TICKET_1] })),
    listArchivedQueueTickets: vi.fn(async () => ({
      queue: SAMPLE_QUEUE_1,
      tickets: [SAMPLE_TICKET_1],
    })),
    deleteArchivedQueues: vi.fn(async (ids) => ({
      deletedCount: ids.length,
      deletedIds: ids,
    })),
    deleteArchivedTickets: vi.fn(async (ids) => ({
      deletedCount: ids.length,
      deletedIds: ids,
    })),
    ...overrides,
  };
}

function makePrinterBridge(): QalartPrinterBridge {
  return {
    printReceipt: vi.fn(async () => ({ ok: true, mode: 'pdf' as const })),
    testPrint: vi.fn(async () => ({ ok: true, mode: 'pdf' as const })),
    printQrPoster: vi.fn(async () => ({ ok: true, mode: 'pdf' as const, size: 'a5' as const })),
  };
}

describe('ArchiveView & Guest Local Archive (Ticket #27)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('renders Operator Archive with search, queue QR sheet (zero × buttons), drill-down, and receipt reprint', async () => {
    const user = userEvent.setup();
    const repo = makeArchiveRepo();
    const printer = makePrinterBridge();
    const onBack = vi.fn();

    render(
      <ArchiveView
        role="operator"
        locale="en"
        currency="USD"
        storeName="Forest Cafe"
        storePhone="+201001234567"
        receiptFooter="Thank you!"
        archiveRepository={repo}
        printerBridge={printer}
        onBack={onBack}
      />,
    );

    expect(await screen.findByTestId('archive-queue-row-q_arch_1')).toBeInTheDocument();
    expect(screen.getByTestId('archive-queue-row-q_arch_2')).toBeInTheDocument();
    expect(document.getElementById('archiveCount')?.textContent).toBe('2 queues');

    // Filter by code and clear
    const searchInput = screen.getByTestId('archive-search-input');
    await user.type(searchInput, 'EVE202');
    expect(screen.queryByTestId('archive-queue-row-q_arch_1')).not.toBeInTheDocument();
    expect(screen.getByTestId('archive-queue-row-q_arch_2')).toBeInTheDocument();
    await user.click(screen.getByTestId('archive-search-clear'));
    expect(screen.getByTestId('archive-queue-row-q_arch_1')).toBeInTheDocument();

    // Open Queue Inspector sheet -> verify NO × close button
    await user.click(screen.getByTestId('archive-queue-row-q_arch_1'));
    const qSheet = screen.getByTestId('archive-queue-sheet');
    expect(qSheet.querySelector('.sheet-close')).toBeNull();

    // Open Archived QR View -> verify offline QR SVG & Escape dismiss
    await user.click(screen.getByTestId('archive-open-qr-btn'));
    const qrSheet = screen.getByTestId('archive-qr-sheet');
    expect(qrSheet.querySelector('svg')).not.toBeNull();
    expect(qrSheet.querySelector('.sheet-close')).toBeNull();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByTestId('archive-qr-sheet')).not.toBeInTheDocument();
    });

    // Drill down into queue's historical tickets & reprint 80mm receipt
    await user.click(screen.getByTestId('archive-queue-row-q_arch_1'));
    await user.click(screen.getByTestId('archive-view-tickets-btn'));
    expect(await screen.findByTestId('archive-ticket-row-tk_arch_1')).toBeInTheDocument();
    await user.click(screen.getByTestId('archive-ticket-row-tk_arch_1'));
    const tkSheet = screen.getByTestId('archive-ticket-sheet');
    expect(tkSheet).toHaveTextContent('Iced Matcha');
    expect(tkSheet).toHaveTextContent('Counter 2');
    expect(tkSheet).toHaveTextContent('Patio Table 3');
    expect(tkSheet.querySelector('.sheet-close')).toBeNull();

    await user.click(screen.getByTestId('archive-print-receipt-btn'));
    await waitFor(() => {
      expect(printer.printReceipt).toHaveBeenCalledTimes(1);
    });
    expect(printer.printReceipt).toHaveBeenCalledWith(
      expect.objectContaining({
        storeName: 'Forest Cafe',
        queueName: 'Morning Brew Counter',
        subQueueName: 'Patio Table 3',
        ticketCode: 'Q-001',
        guestName: 'Layla',
        receiptFooter: 'Thank you!',
      }),
    );
  });

  it('supports multi-select permanent delete with Select All / Clear All and confirmation sheet', async () => {
    const user = userEvent.setup();
    const repo = makeArchiveRepo();

    render(
      <ArchiveView
        role="operator"
        locale="en"
        currency="USD"
        storeName="Forest Cafe"
        archiveRepository={repo}
        onBack={() => undefined}
      />,
    );

    expect(await screen.findByTestId('archive-queue-row-q_arch_1')).toBeInTheDocument();
    await user.click(screen.getByTestId('archive-enter-select'));
    await user.click(screen.getByTestId('archive-select-all-btn'));
    expect(screen.getByTestId('archive-delete-selected-btn')).toHaveTextContent('(2)');
    // Clear All
    await user.click(screen.getByTestId('archive-select-all-btn'));
    expect(screen.getByTestId('archive-delete-selected-btn')).toBeDisabled();
    // Select just one & confirm delete
    await user.click(screen.getByTestId('archive-queue-row-q_arch_1'));
    await user.click(screen.getByTestId('archive-delete-selected-btn'));
    const confirmSheet = screen.getByTestId('archive-delete-confirm-sheet');
    expect(confirmSheet.querySelector('.sheet-close')).toBeNull();
    await user.click(screen.getByTestId('archive-confirm-delete-btn'));

    await waitFor(() => {
      expect(repo.deleteArchivedQueues).toHaveBeenCalledWith(['q_arch_1']);
    });
    expect(screen.queryByTestId('archive-queue-row-q_arch_1')).not.toBeInTheDocument();
    expect(screen.getByTestId('archive-queue-row-q_arch_2')).toBeInTheDocument();
  });

  it('loads and deletes Guest local archived passes from preferences storage', async () => {
    const user = userEvent.setup();
    const pass: GuestArchivedPass = {
      id: 'gp_1',
      ticketCode: 'Q-042',
      queueCode: 'CAF123',
      queueName: 'Main Counter',
      storeName: 'Forest Cafe',
      subQueueName: 'Terrace',
      guestName: 'Nadia',
      status: 'completed',
      calledByIdentity: 'Counter 1',
      orderItems: [],
      orderTotalMinor: 0,
      currency: 'USD',
      createdAtMs: 1_750_000_000_000,
      endedAtMs: 1_750_001_000_000,
    };
    await saveGuestArchivedPass(pass);

    render(
      <ArchiveView
        role="guest"
        locale="en"
        currency="USD"
        storeName="Qalart"
        onBack={() => undefined}
      />,
    );

    expect(await screen.findByTestId('archive-pass-row-gp_1')).toBeInTheDocument();
    expect(document.getElementById('archiveCount')?.textContent).toBe('1 ticket');
    await user.click(screen.getByTestId('archive-enter-select'));
    await user.click(screen.getByTestId('archive-pass-row-gp_1'));
    await user.click(screen.getByTestId('archive-delete-selected-btn'));
    await user.click(screen.getByTestId('archive-confirm-delete-btn'));

    await waitFor(async () => {
      expect(await loadGuestArchivedPasses()).toHaveLength(0);
    });
  });

  it('forwards debounced search q (including Arabic text) to ArchiveRepository endpoints', async () => {
    const user = userEvent.setup();
    const arabicQueue: ArchivedQueue = {
      ...SAMPLE_QUEUE_1,
      id: 'q_arch_ar',
      name: 'طابور الصباح',
      code: 'ARB101',
    };
    const arabicTicket: ArchivedTicket = {
      ...SAMPLE_TICKET_1,
      id: 'tk_arch_ar',
      queueId: 'q_arch_ar',
      queueName: 'طابور الصباح',
      queueCode: 'ARB101',
      guestName: 'ليلى',
    };
    const repo = makeArchiveRepo({
      listArchivedQueues: vi.fn(async () => ({ queues: [arabicQueue, SAMPLE_QUEUE_2] })),
      listArchivedTickets: vi.fn(async () => ({ tickets: [arabicTicket, SAMPLE_TICKET_1] })),
    });

    render(
      <ArchiveView
        role="operator"
        locale="ar"
        currency="USD"
        storeName="Forest Cafe"
        archiveRepository={repo}
        onBack={() => undefined}
      />,
    );

    expect(await screen.findByTestId('archive-queue-row-q_arch_ar')).toBeInTheDocument();

    const searchInput = screen.getByTestId('archive-search-input');
    await user.type(searchInput, 'الصباح');

    await waitFor(() => {
      expect(repo.listArchivedQueues).toHaveBeenCalledWith(
        expect.objectContaining({ q: 'الصباح' }),
      );
    });
    expect(screen.getByTestId('archive-queue-row-q_arch_ar')).toBeInTheDocument();
    expect(screen.queryByTestId('archive-queue-row-q_arch_2')).not.toBeInTheDocument();

    await user.click(screen.getByTestId('archive-tab-tickets'));
    expect(await screen.findByTestId('archive-ticket-row-tk_arch_ar')).toBeInTheDocument();

    await user.type(screen.getByTestId('archive-search-input'), 'ليلى');
    await waitFor(() => {
      expect(repo.listArchivedTickets).toHaveBeenCalledWith(
        expect.objectContaining({ q: 'ليلى' }),
      );
    });
    expect(screen.getByTestId('archive-ticket-row-tk_arch_ar')).toBeInTheDocument();
  });
});

describe('Respectful non-stacking lifecycle prompts state machine', () => {
  const idleCtx = {
    isIdleHome: true,
    isScanning: false,
    isJoining: false,
    hasActiveSubQueuePicker: false,
    hasTurnAlert: false,
    hasDeepLinkModal: false,
    hasOpenOverlay: false,
    promptShownThisSession: false,
  };

  it('never schedules the retired external Support banner across any session or cooldown window', () => {
    const t0 = 1_750_000_000_000;
    let s = recordAppLaunch(INITIAL_LIFECYCLE_STATE, t0);
    expect(s.sessionCount).toBe(1);
    expect(isSupportBannerDue(s, t0)).toBe(false);
    expect(getEligibleLifecyclePrompt(s, t0, idleCtx)).toBeNull();

    // Session 2, 6, and +6 days -> Support banner is always disabled.
    s = recordAppLaunch(s, t0 + 1000);
    expect(isSupportBannerDue(s, t0 + 1000)).toBe(false);
    expect(getEligibleLifecyclePrompt(s, t0 + 1000, idleCtx)).toBeNull();

    s = dismissSupportBanner(s, t0 + 1000);
    for (let i = 0; i < 4; i += 1) {
      s = recordAppLaunch(s, t0 + 10_000 * (i + 1));
      expect(isSupportBannerDue(s, t0 + 10_000 * (i + 1))).toBe(false);
      expect(getEligibleLifecyclePrompt(s, t0 + 10_000 * (i + 1), idleCtx)).toBeNull();
    }
    expect(s.sessionCount).toBe(6);

    s = recordAppLaunch(s, t0 + 50_000 + 6 * DAY_MS);
    expect(isSupportBannerDue(s, t0 + 50_000 + 6 * DAY_MS)).toBe(false);
    expect(getEligibleLifecyclePrompt(s, t0 + 50_000 + 6 * DAY_MS, idleCtx)).toBeNull();
  });

  it('gates Rating prompt to session 4+ post-completed Ticket, recurs after 12 days, and stops once rated', () => {
    const t0 = 1_750_000_000_000;
    let s = INITIAL_LIFECYCLE_STATE;
    s = recordAppLaunch(s, t0);
    s = dismissSupportBanner(s, t0); // suppress support so we isolate rating
    s = recordCompletedTicket(s, 1);
    s = recordAppLaunch(s, t0 + 1000);
    s = recordAppLaunch(s, t0 + 2000);
    // Session 3 -> not yet eligible
    expect(getEligibleLifecyclePrompt(s, t0 + 2000, idleCtx)).toBeNull();

    // Session 4 with completed Ticket -> Rating due!
    s = recordAppLaunch(s, t0 + 3000);
    expect(getEligibleLifecyclePrompt(s, t0 + 3000, idleCtx)).toBe('rating');

    // Maybe later -> Rating not due at 11 days, due at 12 days
    s = dismissRatingPrompt(s, t0 + 3000);
    expect(isRatingPromptDue(s, t0 + 3000 + 11 * DAY_MS)).toBe(false);
    expect(isRatingPromptDue(s, t0 + 3000 + 12 * DAY_MS)).toBe(true);
    expect(getEligibleLifecyclePrompt(s, t0 + 3000 + 12 * DAY_MS, idleCtx)).toBe('rating');

    // Once rated -> permanently stopped
    s = markAppRated(s, t0 + 3000 + 12 * DAY_MS);
    expect(isRatingPromptDue(s, t0 + 3000 + 90 * DAY_MS)).toBe(false);
    s = dismissSupportBanner(s, t0 + 3000 + 90 * DAY_MS);
    expect(getEligibleLifecyclePrompt(s, t0 + 3000 + 90 * DAY_MS, idleCtx)).toBeNull();
  });

  it('never stacks prompts in the same session and never interrupts active user flows', () => {
    const t0 = 1_750_000_000_000;
    let s = INITIAL_LIFECYCLE_STATE;
    for (let i = 0; i < 4; i += 1) s = recordAppLaunch(s, t0 + i * 1000);
    s = recordCompletedTicket(s, 1);

    // Both Rating and Support would be due, Rating wins & max 1 per session
    expect(getEligibleLifecyclePrompt(s, t0 + 4000, idleCtx)).toBe('rating');
    expect(getEligibleLifecyclePrompt(s, t0 + 4000, { ...idleCtx, promptShownThisSession: true })).toBeNull();

    // Never interrupts scanning, joining, sub-queue picker, turn alert, deep link, overlays, or non-home
    expect(getEligibleLifecyclePrompt(s, t0 + 4000, { ...idleCtx, isIdleHome: false })).toBeNull();
    expect(getEligibleLifecyclePrompt(s, t0 + 4000, { ...idleCtx, isScanning: true })).toBeNull();
    expect(getEligibleLifecyclePrompt(s, t0 + 4000, { ...idleCtx, isJoining: true })).toBeNull();
    expect(getEligibleLifecyclePrompt(s, t0 + 4000, { ...idleCtx, hasActiveSubQueuePicker: true })).toBeNull();
    expect(getEligibleLifecyclePrompt(s, t0 + 4000, { ...idleCtx, hasTurnAlert: true })).toBeNull();
    expect(getEligibleLifecyclePrompt(s, t0 + 4000, { ...idleCtx, hasDeepLinkModal: true })).toBeNull();
    expect(getEligibleLifecyclePrompt(s, t0 + 4000, { ...idleCtx, hasOpenOverlay: true })).toBeNull();
  });

  it('renders null for support prompt, opens Play Store for rating, and applies full-width solid forest class on DeepLinkConfirmModal', async () => {
    const user = userEvent.setup();
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    try {
      const { container: supportContainer } = render(
        <LifecyclePromptCard
          kind="support"
          locale="en"
          onAccept={vi.fn()}
          onDismiss={vi.fn()}
        />,
      );
      expect(supportContainer.innerHTML).toBe('');
      expect(screen.queryByTestId('lifecycle-support-card')).not.toBeInTheDocument();

      const onRatingAccept = vi.fn();
      const onRatingDismiss = vi.fn();
      render(
        <LifecyclePromptCard
          kind="rating"
          locale="en"
          onAccept={onRatingAccept}
          onDismiss={onRatingDismiss}
        />,
      );
      const ratingDialog = screen.getByRole('dialog', { name: 'Enjoying Qalart?' });
      expect(ratingDialog).toBeInTheDocument();
      await user.click(screen.getByTestId('lifecycle-accept-btn'));
      expect(openSpy).toHaveBeenCalledWith(
        'https://play.google.com/store/apps/details?id=com.qalart',
        '_blank',
        'noopener,noreferrer',
      );
      expect(onRatingAccept).toHaveBeenCalledTimes(1);

      fireEvent.keyDown(window, { key: 'Escape' });
      expect(onRatingDismiss).toHaveBeenCalledTimes(1);
      fireEvent.click(ratingDialog);
      expect(onRatingDismiss).toHaveBeenCalledTimes(2);
    } finally {
      openSpy.mockRestore();
    }

    const queue: PublicQueue = {
      id: 'q1',
      name: 'Main Counter',
      code: 'ABC123',
      status: 'open',
      capacity: 50,
      version: 1,
      nowServingSeq: 0,
      createdAtMs: 1_750_000_000_000,
    };
    const store: PublicStore = {
      id: 's1',
      displayName: 'Forest Cafe',
      specialty: 'cafe_bakery',
      locale: 'en',
      currency: 'USD',
      openingHours: '08:00 - 22:00',
      queueMode: 'standard',
      subQueuePickerEnabled: false,
      allowGuestOrders: false,
      allowJoinWithoutOrdering: true,
    };
    render(
      <DeepLinkConfirmModal
        locale="en"
        payload={{ code: 'ABC123', inviteToken: 'tok12345678', rawPayload: 'qalart://join?code=ABC123&t=tok12345678' }}
        loading={false}
        joining={false}
        lookupError={null}
        queue={queue}
        store={store}
        onConfirm={() => undefined}
        onCancel={() => undefined}
      />,
    );
    const confirmBtn = screen.getByRole('button', { name: 'Confirm & Join' });
    expect(confirmBtn.className).toBe('btn forest sheet-full aui-ripple');
  });
});
