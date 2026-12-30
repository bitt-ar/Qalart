import type {
  AlertDiagnosticsResult,
  GuestTicketStateResponse,
  LocaleCode,
  MainQueue,
  PublicQueue,
  PublicStore,
  PublicSubQueue,
  PublicTicket,
  QueueDeltaEvent,
  SubQueue,
  SubQueueAvailability,
  Ticket,
} from '@qalart/shared';
import { D1AdapterError } from '@/lib/d1-adapter';
import { NO_SHOW_LATE_MS } from '@/lib/motion';
import { createDemoSeed, createExtraGuestPassStates, type DemoSpec, type DemoWorldSnapshot } from './seed';

const CHANNEL_NAME = 'qalart-demo-world-v1';

export interface DemoWorldOptions {
  spec?: DemoSpec;
  locale?: LocaleCode;
  standard?: boolean;
  latencyMs?: number;
  fail?: boolean;
  offline?: boolean;
  useBroadcastChannel?: boolean;
  nowMs?: number;
}

export interface DemoBroadcastMessage {
  kind: 'sync';
  sourceId: string;
  event?: QueueDeltaEvent;
  snapshot: DemoWorldSnapshot;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function makeId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function makeCode(len = 6): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < len; i += 1) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

export function isTicketLate(ticket: Pick<Ticket, 'status' | 'calledAtMs'>, nowMs = Date.now()): boolean {
  if (ticket.status !== 'called' || ticket.calledAtMs === null) return false;
  return nowMs - ticket.calledAtMs >= NO_SHOW_LATE_MS;
}

/**
 * Shared in-memory demo world. Enforces server-equivalent queue/ticket/ban/capacity/stock/change-request
 * rules, never persists to disk or storage, and optionally syncs across tabs/frames via BroadcastChannel.
 */
export class DemoWorld {
  readonly sourceId = makeId('world');
  state: DemoWorldSnapshot;
  latencyMs: number;
  fail: boolean;
  offline: boolean;
  diagnostics: AlertDiagnosticsResult = {
    hasIssue: false,
    issues: [],
    settingsTarget: 'none',
    notificationsEnabled: true,
    turnChannelBlocked: false,
    alarmChannelBlocked: false,
    dndActive: false,
    canUseFullScreenIntent: true,
  };
  authMode: 'ok' | 'failed' | 'expired' | 'cancelled' = 'ok';
  scannerMode: 'valid' | 'invalid' | 'unavailable' = 'valid';
  showRatingPrompt = false;
  pendingUndoSubQueues = new Map<string, { subQueue: SubQueue; token: string }>();
  emptyHubSales = false;
  emptyHubBurdens = false;
  zeroCostFirstItem = false;
  customHubError = false;
  /** Extra wait for the reports only, to look at the syncing state. */
  hubLatencyMs = 0;
  teamAccessLostId: string | null = null;
  teamNotFoundId: string | null = null;
  emptyGuestArchive = false;
  deleteAccountMode: 'ok' | 'fail' | 'slow' = 'ok';
  reopenedGuestTicketId: string | null = null;
  forceGuestPassOpen = false;
  forceMobileOrderOpen = false;
  forceOrderCategoryId: string | null = null;
  holdEnRoute = false;
  extraGuestStates: GuestTicketStateResponse[] = [];
  guestSignedInOperator = false;

  private readonly listeners = new Set<(event: QueueDeltaEvent) => void>();
  private channel: BroadcastChannel | null = null;

  constructor(options: DemoWorldOptions = {}) {
    this.state = createDemoSeed(
      options.spec ?? 'cafe',
      options.locale ?? 'en',
      Boolean(options.standard),
      options.nowMs ?? Date.now(),
    );
    this.extraGuestStates = createExtraGuestPassStates(
      options.spec ?? 'cafe',
      options.locale ?? 'en',
      Boolean(options.standard),
      options.nowMs ?? Date.now(),
    );
    this.latencyMs = Math.max(0, options.latencyMs ?? 0);
    this.fail = Boolean(options.fail);
    this.offline = Boolean(options.offline);

    if (options.useBroadcastChannel && typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(CHANNEL_NAME);
      this.channel.onmessage = (msg: MessageEvent<DemoBroadcastMessage>) => {
        const data = msg.data;
        if (!data || data.kind !== 'sync' || data.sourceId === this.sourceId) return;
        this.state = clone(data.snapshot);
        if (data.event) {
          for (const listener of this.listeners) {
            listener(data.event);
          }
        }
      };
    }
  }

  dispose(): void {
    this.channel?.close();
    this.channel = null;
    this.listeners.clear();
  }

  reset(options?: { spec?: DemoSpec; locale?: LocaleCode; standard?: boolean; nowMs?: number }): void {
    this.state = createDemoSeed(
      options?.spec ?? this.state.spec,
      options?.locale ?? this.state.locale,
      options?.standard ?? this.state.standard,
      options?.nowMs ?? Date.now(),
    );
    this.pendingUndoSubQueues.clear();
    this.emptyHubSales = false;
    this.emptyHubBurdens = false;
    this.zeroCostFirstItem = false;
    this.customHubError = false;
    this.hubLatencyMs = 0;
    this.teamAccessLostId = null;
  }

  subscribe(listener: (event: QueueDeltaEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  emit(event: QueueDeltaEvent, broadcast = true): void {
    for (const listener of this.listeners) {
      listener(event);
    }
    if (broadcast && this.channel) {
      const msg: DemoBroadcastMessage = {
        kind: 'sync',
        sourceId: this.sourceId,
        event,
        snapshot: clone(this.state),
      };
      this.channel.postMessage(msg);
    }
  }

  async guard(): Promise<void> {
    if (this.latencyMs > 0) {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, this.latencyMs);
      });
    }
    if (this.offline) {
      throw new D1AdapterError(0, 'Offline in demo mode.', 'offline');
    }
    if (this.fail) {
      throw new D1AdapterError(503, 'Simulated demo server error.', 'demo_error');
    }
  }

  recomputeCounts(queueId: string): MainQueue | null {
    const queue = this.state.queues.find((q) => q.id === queueId);
    if (!queue) return null;
    const active = this.state.tickets.filter(
      (t) =>
        t.queueId === queueId &&
        (t.status === 'waiting' || t.status === 'called' || t.status === 'en_route'),
    );
    queue.waitingCount = active.filter((t) => t.status === 'waiting').length;
    queue.servingCount = active.filter((t) => t.status === 'called' || t.status === 'en_route').length;

    const called = active.find((t) => t.status === 'called' || t.status === 'en_route');
    if (called) {
      queue.nowServingSeq = called.ticketSeq;
    }

    for (const sub of this.state.subQueues) {
      if (sub.queueId !== queueId || sub.deletedAtMs !== null) continue;
      const subTickets = active.filter((t) => t.subQueueId === sub.id);
      sub.activeCount = subTickets.length;
      sub.waitingCount = subTickets.filter((t) => t.status === 'waiting').length;
      sub.effectiveAvailability = this.computeEffectiveAvailability(sub);
    }
    return queue;
  }

  computeEffectiveAvailability(sub: SubQueue): SubQueueAvailability {
    if (sub.availability === 'hidden' || sub.availability === 'occupied' || sub.availability === 'full') {
      return sub.availability;
    }
    if (sub.capacity !== null && sub.activeCount >= sub.capacity) {
      return 'full';
    }
    return 'open';
  }

  bumpQueueVersion(queueId: string): MainQueue {
    const queue = this.state.queues.find((q) => q.id === queueId);
    if (!queue) {
      throw new D1AdapterError(404, 'Queue not found.', 'not_found');
    }
    queue.version += 1;
    this.recomputeCounts(queueId);
    return queue;
  }

  /** Enforce single called/en_route ticket per queue, matching UI state rules. */
  enforceSingleCalled(queueId: string, keepTicketId: string): void {
    for (const tk of this.state.tickets) {
      if (
        tk.queueId === queueId &&
        tk.id !== keepTicketId &&
        (tk.status === 'called' || tk.status === 'en_route')
      ) {
        tk.status = 'waiting';
        tk.calledAtMs = null;
        tk.enRouteAtMs = null;
        tk.calledByIdentity = null;
        tk.eventSeq += 1;
      }
    }
  }

  toPublicStore(): PublicStore {
    const s = this.state.store;
    return {
      id: s.id,
      displayName: s.displayName,
      specialty: s.specialty,
      locale: s.locale,
      currency: s.currency,
      openingHours: s.openingHours,
      queueMode: s.queueMode,
      subQueuePickerEnabled: s.subQueuePickerEnabled,
      allowGuestOrders: s.allowGuestOrders,
      allowJoinWithoutOrdering: s.allowJoinWithoutOrdering,
    };
  }

  toPublicQueue(q: MainQueue): PublicQueue {
    return {
      id: q.id,
      name: q.name,
      code: q.code,
      status: q.status,
      capacity: q.capacity,
      version: q.version,
      nowServingSeq: q.nowServingSeq,
      createdAtMs: q.createdAtMs,
      subQueuePickerEnabled: this.state.store.subQueuePickerEnabled,
    };
  }

  toPublicSubQueue(sub: SubQueue): PublicSubQueue {
    return {
      id: sub.id,
      queueId: sub.queueId,
      name: sub.name,
      code: sub.code,
      capacity: sub.capacity,
      manualRelease: sub.manualRelease,
      availability: sub.availability,
      effectiveAvailability: this.computeEffectiveAvailability(sub),
      activeCount: sub.activeCount,
      createdAtMs: sub.createdAtMs,
    };
  }

  toPublicTicket(t: Ticket): PublicTicket {
    return {
      id: t.id,
      queueId: t.queueId,
      subQueueId: t.subQueueId,
      ticketSeq: t.ticketSeq,
      eventSeq: t.eventSeq,
      code: t.code,
      status: t.status,
      guestName: t.guestName,
      locale: t.locale,
      calledByIdentity: t.calledByIdentity,
      orderItems: t.orderItems ? clone(t.orderItems) : [],
      orderTotalMinor: t.orderTotalMinor,
      pendingChange: t.pendingChange ? clone(t.pendingChange) : null,
      sortOrder: t.sortOrder,
      createdAtMs: t.createdAtMs,
      calledAtMs: t.calledAtMs,
      enRouteAtMs: t.enRouteAtMs,
      completedAtMs: t.completedAtMs,
      cancelledAtMs: t.cancelledAtMs,
    };
  }

  getActiveTickets(queueId: string): Ticket[] {
    return this.state.tickets
      .filter(
        (t) =>
          t.queueId === queueId &&
          (t.status === 'waiting' || t.status === 'called' || t.status === 'en_route'),
      )
      .sort((a, b) => {
        const rank = (s: Ticket['status']) => (s === 'called' || s === 'en_route' ? 0 : 1);
        return rank(a.status) - rank(b.status) || a.sortOrder - b.sortOrder || a.ticketSeq - b.ticketSeq;
      });
  }

  aheadCountFor(ticket: Ticket): number {
    const active = this.getActiveTickets(ticket.queueId);
    const idx = active.findIndex((t) => t.id === ticket.id);
    return idx >= 0 ? idx : 0;
  }

  nextId(prefix: string): string {
    return makeId(prefix);
  }

  nextCode(len = 6): string {
    return makeCode(len);
  }

  decrementStockForTicket(ticket: Ticket): void {
    for (const line of ticket.orderItems ?? []) {
      const item = this.state.items.find((i) => i.id === line.itemId);
      if (item && item.trackStock && item.stock !== null) {
        item.stock = Math.max(0, item.stock - line.qty);
        item.updatedAtMs = Date.now();
      }
      this.state.soldCounts[line.itemId] = (this.state.soldCounts[line.itemId] ?? 0) + line.qty;
    }
  }

  priceOrderLines(inputs: Array<{ itemId: string; variantId?: string | null; qty: number }>) {
    const orderItems = inputs
      .filter((entry) => entry.qty > 0)
      .map((entry) => {
        const item = this.state.items.find((i) => i.id === entry.itemId);
        if (!item) {
          throw new D1AdapterError(400, `Catalog item ${entry.itemId} not found.`, 'invalid_item');
        }
        if (!item.isAvailable) {
          throw new D1AdapterError(409, `${item.name} is unavailable.`, 'item_unavailable');
        }
        const variant = entry.variantId
          ? item.variants.find((v) => v.id === entry.variantId) ?? null
          : null;
        const unitPriceMinor = Math.round((variant ? variant.price : item.price) * 100);
        return {
          itemId: item.id,
          variantId: variant?.id ?? null,
          variantLabel: variant?.label ?? null,
          name: item.name,
          foodArt: item.foodArt,
          imagePath: item.imagePath,
          qty: entry.qty,
          unitPriceMinor,
          lineTotalMinor: unitPriceMinor * entry.qty,
          unitCostMinor: item.costPrice != null ? Math.round(item.costPrice * 100) : null,
        };
      });
    const totalMinor = orderItems.reduce((sum, l) => sum + l.lineTotalMinor, 0);
    return { orderItems, totalMinor };
  }

  clone<T>(value: T): T {
    return clone(value);
  }
}
