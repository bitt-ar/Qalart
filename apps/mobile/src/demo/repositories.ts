import { WALK_IN_DEVICE_PREFIX } from '@qalart/shared';
import { capacitorAlertsBridge } from '@/lib/alerts';
import { buildJoinQrPayload } from '@/lib/qr-encode';
import type {
  ArchiveDeleteResponse,
  ArchiveQueuesResponse,
  ArchiveRepository,
  ArchiveTicketsResponse,
  BurdenEntry,
  BurdenPresetRecord,
  BurdensListResponse,
  CatalogBulkActionInput,
  CatalogCategory,
  CatalogCsvRow,
  CatalogDuplicatePolicy,
  CatalogImportResult,
  CatalogItem,
  CatalogRepository,
  CatalogSnapshot,
  CreateBurdenInput,
  CreateBurdenPresetInput,
  CreateBurdenResponse,
  CreateCatalogCategoryInput,
  CreateCatalogItemInput,
  CreateQueueInput,
  CreateSubQueueInput,
  CreateTeamInput,
  CreateTeamInvitationInput,
  CustomBurdenCategory,
  DeleteSubQueueResponse,
  GuestAlertPrefsInput,
  GuestJoinInput,
  GuestTicketStateResponse,
  HubExportResponse,
  HubSummaryResponse,
  ImageUploadTokenResponse,
  LedgerRepository,
  MainQueue,
  OperatorDevice,
  OperatorDeviceRegistrationInput,
  OrderItemInput,
  ParsedJoinPayload,
  PublicCatalogResponse,
  PublicQueue,
  PublicQueueLookupResponse,
  QueueBansResponse,
  QueueRepository,
  QueueStateResponse,
  Store,
  StoreRepository,
  StoreUpdateInput,
  SubQueue,
  SwitchSubQueueInput,
  Team,
  TeamDetailResponse,
  TeamInvitation,
  TeamMember,
  TeamRepository,
  TeamsListResponse,
  Ticket,
  TicketMutationResponse,
  UnbanDeviceResponse,
  UpdateCatalogCategoryInput,
  UpdateCatalogItemInput,
  UpdateQueueInput,
  UpdateSubQueueInput,
  UpdateTeamInput,
  UpdateTeamMemberInput,
  UserStreamTokenResponse,
  WalkInTicketInput,
} from '@qalart/shared';
import type { QalartAlertsBridge, TicketStreamEvent } from '@/lib/alerts';
import type { AuthBridge, NativeGoogleSignInResult } from '@/lib/auth';
import { D1AdapterError } from '@/lib/d1-adapter';
import type { QrScanResult, QrScannerBridge } from '@/lib/qr-scanner';
import { DEMO_OPERATOR_UID } from './seed';
import type { DemoWorld } from './world';

export interface DemoHarness {
  world: DemoWorld;
  storeRepository: StoreRepository;
  queueRepository: QueueRepository;
  catalogRepository: CatalogRepository;
  teamRepository: TeamRepository;
  ledgerRepository: LedgerRepository;
  archiveRepository: ArchiveRepository;
  authBridge: AuthBridge;
  qrScannerBridge: QrScannerBridge & {
    emitDeepLink(payload: ParsedJoinPayload): void;
  };
  alertsBridge: QalartAlertsBridge;
  buildHubSummarySnapshot(fromMs: number, toMs: number, tzOffsetMinutes?: number): HubSummaryResponse;
}

function monthKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function guestPublicQueue(world: DemoWorld, queue: MainQueue): PublicQueue {
  const serving = world
    .getActiveTickets(queue.id)
    .find((t) => t.status === 'called' || t.status === 'en_route');
  return { ...world.toPublicQueue(queue), nowServingSeq: serving?.ticketSeq ?? 0 };
}

function guestStateFor(
  world: DemoWorld,
  ticket: Ticket,
  queue: MainQueue,
  ticketToken: string,
  aheadCount?: number,
): GuestTicketStateResponse {
  const sub = ticket.subQueueId
    ? world.state.subQueues.find((s) => s.id === ticket.subQueueId && s.deletedAtMs === null) ?? null
    : null;
  return {
    ticket: world.toPublicTicket(ticket),
    queue: guestPublicQueue(world, queue),
    store: world.toPublicStore(),
    subQueue: sub ? world.toPublicSubQueue(sub) : null,
    availableSubQueues: world.state.subQueues
      .filter((s) => s.queueId === queue.id && s.deletedAtMs === null && s.availability !== 'hidden')
      .map((s) => world.toPublicSubQueue(s)),
    subQueuePickerEnabled: world.state.store.subQueuePickerEnabled,
    aheadCount: aheadCount ?? world.aheadCountFor(ticket),
    ticketToken,
    reopened: world.reopenedGuestTicketId === ticket.id,
  };
}

export function createDemoHarness(world: DemoWorld): DemoHarness {
  const deepLinkListeners = new Set<(payload: ParsedJoinPayload) => void>();
  let pendingDeepLink: ParsedJoinPayload | null = null;

  const storeRepository: StoreRepository = {
    async getMyStore(): Promise<Store> {
      await world.guard();
      if (world.authMode === 'expired') {
        throw new D1AdapterError(401, 'Session expired.', 'unauthorized');
      }
      return world.clone(world.state.store);
    },
    async updateMyStore(patch: StoreUpdateInput): Promise<Store> {
      await world.guard();
      world.state.store = {
        ...world.state.store,
        ...patch,
        updatedAtMs: Date.now(),
      };
      if (patch.queueMode) {
        world.state.standard = patch.queueMode === 'standard';
      }
      if (patch.locale) {
        world.state.locale = patch.locale;
      }
      return world.clone(world.state.store);
    },
    async deleteAccount(): Promise<void> {
      if (world.deleteAccountMode === 'slow') {
        await new Promise<void>((resolve) => {
          setTimeout(resolve, 10_000);
        });
      }
      if (world.deleteAccountMode === 'fail') {
        throw new D1AdapterError(500, 'Simulated account deletion failure.', 'internal_error');
      }
      await world.guard();
      world.reset();
    },
    async getPublicStore(storeId: string) {
      await world.guard();
      if (storeId !== world.state.store.id) return null;
      return world.toPublicStore();
    },
  };

  const queueRepository: QueueRepository = {
    async createQueue(input: CreateQueueInput): Promise<MainQueue> {
      await world.guard();
      const now = Date.now();
      const queue: MainQueue = {
        id: world.nextId('q'),
        operatorId: DEMO_OPERATOR_UID,
        teamId: input.teamId ?? null,
        name: input.name.trim(),
        code: world.nextCode(6),
        inviteToken: world.nextId('inv'),
        status: 'open',
        capacity: input.capacity ?? null,
        version: 1,
        nextTicketSeq: 1,
        nowServingSeq: 0,
        createdAtMs: now,
        closedAtMs: null,
        waitingCount: 0,
        servingCount: 0,
      };
      world.state.queues.push(queue);
      world.emit({ type: 'queue_updated', queueId: queue.id, version: queue.version });
      return world.clone(queue);
    },
    async listQueues(): Promise<MainQueue[]> {
      await world.guard();
      for (const q of world.state.queues) {
        world.recomputeCounts(q.id);
      }
      return world.clone(world.state.queues);
    },
    async getQueueState(queueId: string): Promise<QueueStateResponse> {
      await world.guard();
      const queue = world.recomputeCounts(queueId);
      if (!queue) throw new D1AdapterError(404, 'Queue not found.', 'not_found');
      const tickets = world.getActiveTickets(queueId);
      const subQueues = world.state.subQueues.filter(
        (s) => s.queueId === queueId && s.deletedAtMs === null,
      );
      return {
        queue: world.clone(queue),
        tickets: world.clone(tickets),
        subQueues: world.clone(subQueues),
        waitingCount: tickets.filter((t) => t.status === 'waiting').length,
        servingCount: tickets.filter((t) => t.status === 'called' || t.status === 'en_route').length,
      };
    },
    async updateQueue(queueId: string, patch: UpdateQueueInput): Promise<MainQueue> {
      await world.guard();
      const queue = world.state.queues.find((q) => q.id === queueId);
      if (!queue) throw new D1AdapterError(404, 'Queue not found.', 'not_found');
      Object.assign(queue, patch);
      if (patch.status === 'closed') {
        queue.closedAtMs = Date.now();
        const servedCount = world.state.tickets.filter(
          (t) => t.queueId === queueId && t.status === 'completed',
        ).length;
        world.state.archivedQueues.unshift({
          id: `aq-${queue.code}`,
          operatorId: DEMO_OPERATOR_UID,
          teamId: queue.teamId,
          name: queue.name,
          code: queue.code,
          status: 'closed',
          capacity: queue.capacity,
          nextTicketSeq: queue.nextTicketSeq,
          nowServingSeq: queue.nowServingSeq,
          servedCount,
          cancelledCount: 0,
          issuedCount: Math.max(0, queue.nextTicketSeq - 1),
          revenueTotalMinor: 0,
          createdAtMs: queue.createdAtMs,
          closedAtMs: queue.closedAtMs,
        });
      }
      world.bumpQueueVersion(queueId);
      world.emit({
        type: patch.status === 'closed' ? 'queue_closed' : 'queue_updated',
        queueId,
        version: queue.version,
      });
      return world.clone(queue);
    },
    async rotateInviteToken(queueId: string): Promise<MainQueue> {
      await world.guard();
      const queue = world.state.queues.find((q) => q.id === queueId);
      if (!queue) throw new D1AdapterError(404, 'Queue not found.', 'not_found');
      queue.inviteToken = world.nextId('inv');
      world.bumpQueueVersion(queueId);
      world.emit({ type: 'queue_updated', queueId, version: queue.version });
      return world.clone(queue);
    },
    async callTicket(queueId: string, ticketId: string, options?: { callerIdentity?: string }): Promise<TicketMutationResponse> {
      await world.guard();
      const ticket = world.state.tickets.find((t) => t.queueId === queueId && t.id === ticketId);
      if (!ticket) throw new D1AdapterError(404, 'Ticket not found.', 'not_found');
      if (ticket.status === 'completed' || ticket.status === 'cancelled') {
        throw new D1AdapterError(409, 'Ticket is closed.', 'ticket_closed');
      }
      world.enforceSingleCalled(queueId, ticketId);
      ticket.status = 'called';
      ticket.calledAtMs = Date.now();
      ticket.enRouteAtMs = null;
      ticket.calledByIdentity = options?.callerIdentity ?? ticket.calledByIdentity;
      ticket.eventSeq += 1;
      const queue = world.bumpQueueVersion(queueId);
      queue.nowServingSeq = ticket.ticketSeq;
      world.emit({
        type: 'ticket_called',
        queueId,
        ticketId,
        version: queue.version,
        eventSeq: ticket.eventSeq,
      });
      return { ticket: world.clone(ticket), queue: world.clone(queue) };
    },
    async completeTicket(queueId: string, ticketId: string): Promise<TicketMutationResponse> {
      await world.guard();
      const ticket = world.state.tickets.find((t) => t.queueId === queueId && t.id === ticketId);
      if (!ticket) throw new D1AdapterError(404, 'Ticket not found.', 'not_found');
      ticket.status = 'completed';
      ticket.completedAtMs = Date.now();
      ticket.eventSeq += 1;
      world.decrementStockForTicket(ticket);
      const queue = world.bumpQueueVersion(queueId);
      world.state.archivedTickets.unshift({
        id: ticket.id,
        queueId: ticket.queueId,
        queueName: queue.name,
        queueCode: queue.code,
        subQueueId: ticket.subQueueId,
        subQueueName: world.state.subQueues.find((s) => s.id === ticket.subQueueId)?.name ?? null,
        ticketSeq: ticket.ticketSeq,
        code: ticket.code,
        status: 'completed',
        guestName: ticket.guestName,
        calledByIdentity: ticket.calledByIdentity,
        orderItems: world.clone(ticket.orderItems ?? []),
        orderTotalMinor: ticket.orderTotalMinor,
        createdAtMs: ticket.createdAtMs,
        calledAtMs: ticket.calledAtMs,
        enRouteAtMs: ticket.enRouteAtMs,
        completedAtMs: ticket.completedAtMs,
        cancelledAtMs: null,
      });
      world.emit({
        type: 'ticket_completed',
        queueId,
        ticketId,
        version: queue.version,
        eventSeq: ticket.eventSeq,
      });
      return { ticket: world.clone(ticket), queue: world.clone(queue) };
    },
    async moveTicketToBack(queueId: string, ticketId: string): Promise<TicketMutationResponse> {
      await world.guard();
      const ticket = world.state.tickets.find((t) => t.queueId === queueId && t.id === ticketId);
      if (!ticket) throw new D1AdapterError(404, 'Ticket not found.', 'not_found');
      const maxSort = world.state.tickets
        .filter((t) => t.queueId === queueId)
        .reduce((max, t) => Math.max(max, t.sortOrder), 0);
      ticket.status = 'waiting';
      ticket.calledAtMs = null;
      ticket.enRouteAtMs = null;
      ticket.sortOrder = maxSort + 10;
      ticket.eventSeq += 1;
      const queue = world.bumpQueueVersion(queueId);
      world.emit({
        type: 'ticket_moved_to_back',
        queueId,
        ticketId,
        version: queue.version,
        eventSeq: ticket.eventSeq,
      });
      return { ticket: world.clone(ticket), queue: world.clone(queue) };
    },
    async cancelTicket(queueId: string, ticketId: string): Promise<TicketMutationResponse> {
      await world.guard();
      const ticket = world.state.tickets.find((t) => t.queueId === queueId && t.id === ticketId);
      if (!ticket) throw new D1AdapterError(404, 'Ticket not found.', 'not_found');
      ticket.status = 'cancelled';
      ticket.cancelledAtMs = Date.now();
      ticket.eventSeq += 1;
      const queue = world.bumpQueueVersion(queueId);
      world.emit({
        type: 'ticket_cancelled',
        queueId,
        ticketId,
        version: queue.version,
        eventSeq: ticket.eventSeq,
      });
      return { ticket: world.clone(ticket), queue: world.clone(queue) };
    },
    async addWalkInTicket(
      queueId: string,
      input: WalkInTicketInput,
    ): Promise<TicketMutationResponse> {
      await world.guard();
      const queue = world.state.queues.find((q) => q.id === queueId);
      if (!queue) throw new D1AdapterError(404, 'Queue not found.', 'queue_not_found');
      const guestDeviceId = `${WALK_IN_DEVICE_PREFIX}${input.clientRequestId.replace(/-/g, '').toLowerCase()}`;
      const existing = world.state.tickets.find(
        (t) => t.queueId === queue.id && t.guestDeviceId === guestDeviceId,
      );
      if (existing) {
        return {
          ticket: world.clone(existing),
          queue: world.clone(world.recomputeCounts(queue.id) ?? queue),
        };
      }
      if (queue.status === 'paused') throw new D1AdapterError(409, 'Queue is paused.', 'queue_paused');
      if (queue.status === 'closed') throw new D1AdapterError(409, 'Queue is closed.', 'queue_closed');
      const active = world.getActiveTickets(queue.id);
      if (queue.capacity !== null && active.length >= queue.capacity) {
        throw new D1AdapterError(409, 'Queue is full.', 'queue_full');
      }
      const targetSub = input.subQueueId
        ? world.state.subQueues.find((s) => s.id === input.subQueueId && s.deletedAtMs === null) ?? null
        : null;
      if (input.subQueueId && !targetSub) {
        throw new D1AdapterError(404, 'Sub-Queue not found.', 'subqueue_not_found');
      }
      if (targetSub) {
        const eff = world.computeEffectiveAvailability(targetSub);
        if (eff === 'full' || eff === 'occupied' || eff === 'hidden') {
          throw new D1AdapterError(409, `Sub-queue is ${eff}.`, `subqueue_${eff}`);
        }
      }
      const priced = input.orderItems?.length
        ? world.priceOrderLines(input.orderItems)
        : { orderItems: [], totalMinor: 0 };
      const seq = queue.nextTicketSeq;
      queue.nextTicketSeq += 1;
      const now = Date.now();
      const ticket: Ticket = {
        id: world.nextId('t'),
        queueId: queue.id,
        subQueueId: targetSub?.id ?? null,
        ticketSeq: seq,
        eventSeq: 1,
        code: `#${String(seq).padStart(3, '0')}`,
        status: 'waiting',
        guestDeviceId,
        guestName: (input.guestName ?? '').trim(),
        locale: input.locale ?? world.state.locale,
        alarmMode: false,
        calledByIdentity: null,
        orderItems: priced.orderItems,
        orderTotalMinor: priced.totalMinor,
        pendingChange: null,
        sortOrder: seq * 10,
        createdAtMs: now,
        calledAtMs: null,
        enRouteAtMs: null,
        completedAtMs: null,
        cancelledAtMs: null,
        walkIn: true,
      };
      world.state.tickets.push(ticket);
      const updated = world.bumpQueueVersion(queue.id);
      world.emit({
        type: 'ticket_joined',
        queueId: queue.id,
        ticketId: ticket.id,
        version: updated.version,
        eventSeq: ticket.eventSeq,
      });
      return {
        ticket: world.clone(ticket),
        queue: world.clone(updated),
        ...(targetSub ? { subQueue: world.clone(targetSub) } : {}),
      };
    },
    async banTicketDevice(
      queueId: string,
      ticketId: string,
      options?: { reason?: string },
    ): Promise<TicketMutationResponse> {
      await world.guard();
      const ticket = world.state.tickets.find((t) => t.queueId === queueId && t.id === ticketId);
      if (!ticket) throw new D1AdapterError(404, 'Ticket not found.', 'not_found');
      ticket.status = 'cancelled';
      ticket.cancelledAtMs = Date.now();
      ticket.eventSeq += 1;
      const sub = world.state.subQueues.find((s) => s.id === ticket.subQueueId);
      const bannedDevice = {
        queueId,
        guestDeviceId: ticket.guestDeviceId,
        deviceTag: ticket.guestDeviceId.slice(-9),
        guestName: ticket.guestName,
        ticketCode: ticket.code,
        reason: options?.reason?.trim() ?? '',
        bannedByUid: DEMO_OPERATOR_UID,
        bannedAtMs: Date.now(),
        subQueueId: ticket.subQueueId,
        ...(sub ? { subQueueName: sub.name } : {}),
      };
      world.state.bans = [
        bannedDevice,
        ...world.state.bans.filter(
          (b) => !(b.queueId === queueId && b.guestDeviceId === ticket.guestDeviceId),
        ),
      ];
      const queue = world.bumpQueueVersion(queueId);
      world.emit({
        type: 'ticket_banned',
        queueId,
        ticketId,
        version: queue.version,
        eventSeq: ticket.eventSeq,
      });
      return {
        ticket: world.clone(ticket),
        queue: world.clone(queue),
        bannedDevice: world.clone(bannedDevice),
      };
    },
    async listQueueBans(queueId: string): Promise<QueueBansResponse> {
      await world.guard();
      return {
        bans: world.clone(world.state.bans.filter((b) => b.queueId === queueId)),
      };
    },
    async unbanQueueDevice(queueId: string, guestDeviceId: string): Promise<UnbanDeviceResponse> {
      await world.guard();
      const before = world.state.bans.length;
      world.state.bans = world.state.bans.filter(
        (b) => !(b.queueId === queueId && b.guestDeviceId === guestDeviceId),
      );
      const queue = world.bumpQueueVersion(queueId);
      world.emit({ type: 'queue_updated', queueId, version: queue.version });
      return {
        unbanned: world.state.bans.length < before,
        guestDeviceId,
        queue: world.clone(queue),
      };
    },
    async createSubQueue(queueId: string, input: CreateSubQueueInput): Promise<SubQueue> {
      await world.guard();
      const now = Date.now();
      const sub: SubQueue = {
        id: world.nextId('sq'),
        queueId,
        operatorId: DEMO_OPERATOR_UID,
        name: input.name.trim(),
        code: world.nextCode(6),
        capacity: input.capacity ?? null,
        manualRelease: Boolean(input.manualRelease),
        availability: input.availability ?? 'open',
        effectiveAvailability: input.availability ?? 'open',
        activeCount: 0,
        waitingCount: 0,
        deletedAtMs: null,
        createdAtMs: now,
        updatedAtMs: now,
      };
      world.state.subQueues.push(sub);
      const queue = world.bumpQueueVersion(queueId);
      world.emit({ type: 'queue_updated', queueId, version: queue.version });
      return world.clone(sub);
    },
    async updateSubQueue(
      queueId: string,
      subQueueId: string,
      patch: UpdateSubQueueInput,
    ): Promise<SubQueue> {
      await world.guard();
      const sub = world.state.subQueues.find((s) => s.queueId === queueId && s.id === subQueueId);
      if (!sub) throw new D1AdapterError(404, 'Sub-queue not found.', 'not_found');
      Object.assign(sub, patch, { updatedAtMs: Date.now() });
      sub.effectiveAvailability = world.computeEffectiveAvailability(sub);
      const queue = world.bumpQueueVersion(queueId);
      world.emit({ type: 'queue_updated', queueId, version: queue.version });
      return world.clone(sub);
    },
    async deleteSubQueue(queueId: string, subQueueId: string): Promise<DeleteSubQueueResponse> {
      await world.guard();
      const sub = world.state.subQueues.find((s) => s.queueId === queueId && s.id === subQueueId);
      if (!sub) throw new D1AdapterError(404, 'Sub-queue not found.', 'not_found');
      const deletedAtMs = Date.now();
      const undoToken = world.nextId('undo');
      world.pendingUndoSubQueues.set(undoToken, { subQueue: world.clone(sub), token: undoToken });
      sub.deletedAtMs = deletedAtMs;
      const queue = world.bumpQueueVersion(queueId);
      world.emit({ type: 'queue_updated', queueId, version: queue.version });
      return { subQueueId, undoToken, deletedAtMs, queueVersion: queue.version };
    },
    async restoreSubQueue(queueId: string, subQueueId: string, undoToken: string): Promise<SubQueue> {
      await world.guard();
      const saved = world.pendingUndoSubQueues.get(undoToken);
      const sub = world.state.subQueues.find((s) => s.queueId === queueId && s.id === subQueueId);
      if (!saved || !sub) throw new D1AdapterError(404, 'Undo token expired.', 'not_found');
      sub.deletedAtMs = null;
      world.pendingUndoSubQueues.delete(undoToken);
      const queue = world.bumpQueueVersion(queueId);
      world.emit({ type: 'queue_updated', queueId, version: queue.version });
      return world.clone(sub);
    },
    async lookupPublicQueue(code: string): Promise<PublicQueue | null> {
      await world.guard();
      const norm = code.trim().toUpperCase();
      const queue = world.state.queues.find((q) => q.code.toUpperCase() === norm);
      if (queue) return world.toPublicQueue(queue);
      const sub = world.state.subQueues.find((s) => s.deletedAtMs === null && s.code.toUpperCase() === norm);
      if (sub) {
        const parent = world.state.queues.find((q) => q.id === sub.queueId);
        return parent ? world.toPublicQueue(parent) : null;
      }
      return null;
    },
    async lookupPublicQueueDetails(code: string): Promise<PublicQueueLookupResponse | null> {
      await world.guard();
      const norm = code.trim().toUpperCase();
      const matchedSub =
        world.state.subQueues.find((s) => s.deletedAtMs === null && s.code.toUpperCase() === norm) ??
        null;
      const queue = matchedSub
        ? world.state.queues.find((q) => q.id === matchedSub.queueId)
        : world.state.queues.find((q) => q.code.toUpperCase() === norm);
      if (!queue) return null;
      world.recomputeCounts(queue.id);
      const subs = world.state.subQueues
        .filter((s) => s.queueId === queue.id && s.deletedAtMs === null && s.availability !== 'hidden')
        .map((s) => world.toPublicSubQueue(s));
      return {
        queue: world.toPublicQueue(queue),
        store: world.toPublicStore(),
        matchedSubQueue: matchedSub ? world.toPublicSubQueue(matchedSub) : null,
        subQueuePickerEnabled: world.state.store.subQueuePickerEnabled,
        availableSubQueues: subs,
      };
    },
    async joinQueueAsGuest(input: GuestJoinInput): Promise<GuestTicketStateResponse> {
      await world.guard();
      const norm = input.code.trim().toUpperCase();
      const matchedSub =
        world.state.subQueues.find((s) => s.deletedAtMs === null && s.code.toUpperCase() === norm) ??
        null;
      const queue = matchedSub
        ? world.state.queues.find((q) => q.id === matchedSub.queueId)
        : world.state.queues.find((q) => q.code.toUpperCase() === norm);
      if (!queue) throw new D1AdapterError(404, 'Queue not found.', 'queue_not_found');
      if (queue.status === 'paused') throw new D1AdapterError(409, 'Queue is paused.', 'queue_paused');
      if (queue.status === 'closed') throw new D1AdapterError(409, 'Queue is closed.', 'queue_closed');
      if (
        world.state.bans.some(
          (b) => b.queueId === queue.id && b.guestDeviceId === input.guestDeviceId,
        )
      ) {
        throw new D1AdapterError(403, 'Device is banned from this queue.', 'device_banned');
      }
      const active = world.getActiveTickets(queue.id);
      if (queue.capacity !== null && active.length >= queue.capacity) {
        throw new D1AdapterError(409, 'Queue is full.', 'queue_full');
      }
      const targetSubId = matchedSub?.id ?? input.subQueueId ?? null;
      const targetSub = targetSubId
        ? world.state.subQueues.find((s) => s.id === targetSubId && s.deletedAtMs === null) ?? null
        : null;
      if (targetSub) {
        const eff = world.computeEffectiveAvailability(targetSub);
        if (eff === 'full' || eff === 'occupied' || eff === 'hidden') {
          throw new D1AdapterError(409, `Sub-queue is ${eff}.`, `subqueue_${eff}`);
        }
      }
      const priced = input.orderItems?.length
        ? world.priceOrderLines(input.orderItems)
        : { orderItems: [], totalMinor: 0 };
      const seq = queue.nextTicketSeq;
      queue.nextTicketSeq += 1;
      const now = Date.now();
      const ticket: Ticket = {
        id: world.nextId('t'),
        queueId: queue.id,
        subQueueId: targetSub?.id ?? null,
        ticketSeq: seq,
        eventSeq: 1,
        code: `#${String(seq).padStart(3, '0')}`,
        status: 'waiting',
        guestDeviceId: input.guestDeviceId,
        guestName: (input.guestName ?? '').trim(),
        locale: input.locale ?? world.state.locale,
        alarmMode: true,
        calledByIdentity: null,
        orderItems: priced.orderItems,
        orderTotalMinor: priced.totalMinor,
        pendingChange: null,
        sortOrder: seq * 10,
        createdAtMs: now,
        calledAtMs: null,
        enRouteAtMs: null,
        completedAtMs: null,
        cancelledAtMs: null,
      };
      world.state.tickets.push(ticket);
      world.state.activeGuestTicketId = ticket.id;
      world.bumpQueueVersion(queue.id);
      world.emit({
        type: 'ticket_joined',
        queueId: queue.id,
        ticketId: ticket.id,
        version: queue.version,
        eventSeq: ticket.eventSeq,
      });
      return {
        ticket: world.toPublicTicket(ticket),
        queue: guestPublicQueue(world, queue),
        store: world.toPublicStore(),
        subQueue: targetSub ? world.toPublicSubQueue(targetSub) : null,
        availableSubQueues: world.state.subQueues
          .filter((s) => s.queueId === queue.id && s.deletedAtMs === null && s.availability !== 'hidden')
          .map((s) => world.toPublicSubQueue(s)),
        subQueuePickerEnabled: world.state.store.subQueuePickerEnabled,
        aheadCount: world.aheadCountFor(ticket),
        ticketToken: `demo-tok-${ticket.id}`,
      };
    },
    async getGuestTicketState(ticketId: string, ticketToken: string): Promise<GuestTicketStateResponse> {
      await world.guard();
      const extra = world.extraGuestStates.find((s) => s.ticket.id === ticketId);
      if (extra) return world.clone({ ...extra, ticketToken });
      const ticket = world.state.tickets.find((t) => t.id === ticketId);
      if (!ticket) throw new D1AdapterError(404, 'Ticket not found.', 'not_found');
      const queue = world.recomputeCounts(ticket.queueId);
      if (!queue) throw new D1AdapterError(404, 'Queue not found.', 'not_found');
      return guestStateFor(world, ticket, queue, ticketToken);
    },
    async cancelGuestTicket(ticketId: string, ticketToken: string): Promise<GuestTicketStateResponse> {
      await world.guard();
      const ticket = world.state.tickets.find((t) => t.id === ticketId);
      if (!ticket) throw new D1AdapterError(404, 'Ticket not found.', 'not_found');
      ticket.status = 'cancelled';
      ticket.cancelledAtMs = Date.now();
      ticket.eventSeq += 1;
      const queue = world.bumpQueueVersion(ticket.queueId);
      world.emit({
        type: 'ticket_cancelled',
        queueId: queue.id,
        ticketId: ticket.id,
        version: queue.version,
        eventSeq: ticket.eventSeq,
      });
      return guestStateFor(world, ticket, queue, ticketToken, 0);
    },
    async switchTicketSubQueue(
      ticketId: string,
      ticketToken: string,
      input: SwitchSubQueueInput,
    ): Promise<GuestTicketStateResponse> {
      await world.guard();
      const ticket = world.state.tickets.find((t) => t.id === ticketId);
      if (!ticket) throw new D1AdapterError(404, 'Ticket not found.', 'not_found');
      const target = world.state.subQueues.find(
        (s) =>
          s.queueId === ticket.queueId &&
          s.deletedAtMs === null &&
          ((input.targetSubQueueId && s.id === input.targetSubQueueId) ||
            (input.targetSubQueueCode &&
              s.code.toUpperCase() === input.targetSubQueueCode.trim().toUpperCase())),
      );
      if (!target) throw new D1AdapterError(404, 'Sub-queue not found.', 'wrong_queue');
      const eff = world.computeEffectiveAvailability(target);
      if (eff !== 'open') {
        throw new D1AdapterError(409, `Sub-queue is ${eff}.`, `subqueue_${eff}`);
      }
      ticket.subQueueId = target.id;
      ticket.eventSeq += 1;
      const queue = world.bumpQueueVersion(ticket.queueId);
      world.emit({
        type: 'ticket_updated',
        queueId: queue.id,
        ticketId: ticket.id,
        version: queue.version,
        eventSeq: ticket.eventSeq,
      });
      return guestStateFor(world, ticket, queue, ticketToken);
    },
    async markTicketEnRoute(ticketId: string, ticketToken: string): Promise<GuestTicketStateResponse> {
      await world.guard();
      if (world.holdEnRoute) await new Promise<never>(() => undefined);
      const ticket = world.state.tickets.find((t) => t.id === ticketId);
      if (!ticket) throw new D1AdapterError(404, 'Ticket not found.', 'not_found');
      ticket.status = 'en_route';
      ticket.enRouteAtMs = Date.now();
      ticket.eventSeq += 1;
      const queue = world.bumpQueueVersion(ticket.queueId);
      world.emit({
        type: 'ticket_en_route',
        queueId: queue.id,
        ticketId: ticket.id,
        version: queue.version,
        eventSeq: ticket.eventSeq,
      });
      return guestStateFor(world, ticket, queue, ticketToken, 0);
    },
    async updateGuestAlertPrefs(
      ticketId: string,
      ticketToken: string,
      input: GuestAlertPrefsInput,
    ): Promise<GuestTicketStateResponse> {
      await world.guard();
      const ticket = world.state.tickets.find((t) => t.id === ticketId);
      if (!ticket) throw new D1AdapterError(404, 'Ticket not found.', 'not_found');
      if (input.alarmMode !== undefined) ticket.alarmMode = input.alarmMode;
      if (input.locale) ticket.locale = input.locale;
      const queue = world.recomputeCounts(ticket.queueId)!;
      return guestStateFor(world, ticket, queue, ticketToken);
    },
    async registerOperatorDevice(input: OperatorDeviceRegistrationInput): Promise<OperatorDevice> {
      await world.guard();
      const now = Date.now();
      return {
        id: input.deviceId,
        storeId: world.state.store.id,
        operatorUid: DEMO_OPERATOR_UID,
        callerIdentity: input.callerIdentity ?? '',
        fcmToken: input.fcmToken ?? null,
        platform: 'android',
        locale: input.locale ?? world.state.locale,
        alarmMode: Boolean(input.alarmMode),
        createdAtMs: now,
        updatedAtMs: now,
      };
    },
    // Omit mintStreamToken in demo mode so AppShell does not attempt a live network SSE
    // connection that would immediately trip sseOffline and show a false offline banner.
    async getPublicCatalogByQueueCode(code: string): Promise<PublicCatalogResponse | null> {
      await world.guard();
      if (!code.trim()) return null;
      return {
        operatorId: DEMO_OPERATOR_UID,
        categories: world.state.categories.map(({ id, name, sortOrder }) => ({ id, name, sortOrder })),
        items: world.state.items.map(
          ({ id, categoryId, name, description, price, trackStock, stock, isAvailable, variants, imagePath, foodArt, sortOrder }) => ({
            id,
            categoryId,
            name,
            description,
            price,
            trackStock,
            stock,
            isAvailable,
            variants: world.clone(variants),
            imagePath,
            foodArt,
            sortOrder,
          }),
        ),
      };
    },
    async updateTicketOrder(
      queueId: string,
      ticketId: string,
      items: OrderItemInput[],
    ): Promise<TicketMutationResponse> {
      await world.guard();
      const ticket = world.state.tickets.find((t) => t.queueId === queueId && t.id === ticketId);
      if (!ticket) throw new D1AdapterError(404, 'Ticket not found.', 'not_found');
      const priced = world.priceOrderLines(items);
      ticket.orderItems = priced.orderItems;
      ticket.orderTotalMinor = priced.totalMinor;
      ticket.eventSeq += 1;
      const queue = world.bumpQueueVersion(queueId);
      world.emit({
        type: 'ticket_updated',
        queueId,
        ticketId,
        version: queue.version,
        eventSeq: ticket.eventSeq,
      });
      return { ticket: world.clone(ticket), queue: world.clone(queue) };
    },
    async submitTicketChangeRequest(
      ticketId: string,
      ticketToken: string,
      items: OrderItemInput[],
    ): Promise<GuestTicketStateResponse> {
      await world.guard();
      const ticket = world.state.tickets.find((t) => t.id === ticketId);
      if (!ticket) throw new D1AdapterError(404, 'Ticket not found.', 'not_found');
      const priced = world.priceOrderLines(items);
      ticket.pendingChange = {
        items: priced.orderItems,
        totalMinor: priced.totalMinor,
        submittedAtMs: Date.now(),
      };
      ticket.eventSeq += 1;
      const queue = world.bumpQueueVersion(ticket.queueId);
      world.emit({
        type: 'change_request_submitted',
        queueId: queue.id,
        ticketId: ticket.id,
        version: queue.version,
        eventSeq: ticket.eventSeq,
      });
      return guestStateFor(world, ticket, queue, ticketToken);
    },
    async cancelTicketChangeRequest(ticketId: string, ticketToken: string): Promise<GuestTicketStateResponse> {
      await world.guard();
      const ticket = world.state.tickets.find((t) => t.id === ticketId);
      if (!ticket) throw new D1AdapterError(404, 'Ticket not found.', 'not_found');
      ticket.pendingChange = null;
      ticket.eventSeq += 1;
      const queue = world.bumpQueueVersion(ticket.queueId);
      world.emit({
        type: 'change_request_resolved',
        queueId: queue.id,
        ticketId: ticket.id,
        version: queue.version,
        eventSeq: ticket.eventSeq,
      });
      return guestStateFor(world, ticket, queue, ticketToken);
    },
    async approveTicketChangeRequest(queueId: string, ticketId: string): Promise<TicketMutationResponse> {
      await world.guard();
      const ticket = world.state.tickets.find((t) => t.queueId === queueId && t.id === ticketId);
      if (!ticket || !ticket.pendingChange) {
        throw new D1AdapterError(404, 'Pending change not found.', 'not_found');
      }
      ticket.orderItems = world.clone(ticket.pendingChange.items);
      ticket.orderTotalMinor = ticket.pendingChange.totalMinor;
      ticket.pendingChange = null;
      ticket.eventSeq += 1;
      const queue = world.bumpQueueVersion(queueId);
      world.emit({
        type: 'change_request_resolved',
        queueId,
        ticketId,
        version: queue.version,
        eventSeq: ticket.eventSeq,
      });
      return { ticket: world.clone(ticket), queue: world.clone(queue) };
    },
    async declineTicketChangeRequest(queueId: string, ticketId: string): Promise<TicketMutationResponse> {
      await world.guard();
      const ticket = world.state.tickets.find((t) => t.queueId === queueId && t.id === ticketId);
      if (!ticket) throw new D1AdapterError(404, 'Ticket not found.', 'not_found');
      ticket.pendingChange = null;
      ticket.eventSeq += 1;
      const queue = world.bumpQueueVersion(queueId);
      world.emit({
        type: 'change_request_resolved',
        queueId,
        ticketId,
        version: queue.version,
        eventSeq: ticket.eventSeq,
      });
      return { ticket: world.clone(ticket), queue: world.clone(queue) };
    },
  };

  const catalogRepository: CatalogRepository = {
    async getCatalog(): Promise<CatalogSnapshot> {
      await world.guard();
      return {
        categories: world.clone(world.state.categories),
        items: world.clone(world.state.items),
      };
    },
    async createCategory(input: CreateCatalogCategoryInput): Promise<CatalogCategory> {
      await world.guard();
      const now = Date.now();
      const cat: CatalogCategory = {
        id: world.nextId('cat'),
        operatorId: DEMO_OPERATOR_UID,
        name: input.name.trim(),
        sortOrder: input.sortOrder ?? world.state.categories.length,
        createdAtMs: now,
        updatedAtMs: now,
      };
      world.state.categories.push(cat);
      return world.clone(cat);
    },
    async updateCategory(categoryId: string, patch: UpdateCatalogCategoryInput): Promise<CatalogCategory> {
      await world.guard();
      const cat = world.state.categories.find((c) => c.id === categoryId);
      if (!cat) throw new D1AdapterError(404, 'Category not found.', 'not_found');
      Object.assign(cat, patch, { updatedAtMs: Date.now() });
      return world.clone(cat);
    },
    async deleteCategory(categoryId: string): Promise<void> {
      await world.guard();
      world.state.categories = world.state.categories.filter((c) => c.id !== categoryId);
      world.state.items = world.state.items.filter((i) => i.categoryId !== categoryId);
    },
    async createItem(input: CreateCatalogItemInput): Promise<CatalogItem> {
      await world.guard();
      const now = Date.now();
      const item: CatalogItem = {
        id: world.nextId('item'),
        operatorId: DEMO_OPERATOR_UID,
        categoryId: input.categoryId,
        name: input.name.trim(),
        description: input.description ?? '',
        price: input.price,
        costPrice: input.costPrice ?? null,
        trackStock: Boolean(input.trackStock),
        stock: input.stock ?? null,
        lowStockThreshold: input.lowStockThreshold ?? null,
        isAvailable: input.isAvailable ?? true,
        variants: (input.variants ?? []).map((v, idx) => ({
          id: v.id ?? `v${idx}`,
          label: v.label,
          price: v.price,
        })),
        imagePath: input.imagePath ?? null,
        foodArt: input.foodArt ?? null,
        sortOrder: input.sortOrder ?? world.state.items.length,
        createdAtMs: now,
        updatedAtMs: now,
      };
      world.state.items.push(item);
      return world.clone(item);
    },
    async updateItem(itemId: string, patch: UpdateCatalogItemInput): Promise<CatalogItem> {
      await world.guard();
      const item = world.state.items.find((i) => i.id === itemId);
      if (!item) throw new D1AdapterError(404, 'Item not found.', 'not_found');
      const { stockDelta, variants, ...rest } = patch;
      Object.assign(item, rest, { updatedAtMs: Date.now() });
      if (variants !== undefined) {
        item.variants = variants.map((v, idx) => ({
          id: v.id ?? `v${idx}`,
          label: v.label,
          price: v.price,
        }));
      }
      if (typeof stockDelta === 'number') {
        item.stock = Math.max(0, (item.stock ?? 0) + stockDelta);
      }
      return world.clone(item);
    },
    async deleteItem(itemId: string): Promise<void> {
      await world.guard();
      world.state.items = world.state.items.filter((i) => i.id !== itemId);
    },
    async bulkItems(input: CatalogBulkActionInput): Promise<{ affected: number }> {
      await world.guard();
      const idSet = new Set(input.itemIds);
      if (input.action === 'delete') {
        const before = world.state.items.length;
        world.state.items = world.state.items.filter((i) => !idSet.has(i.id));
        return { affected: before - world.state.items.length };
      }
      let affected = 0;
      for (const item of world.state.items) {
        if (!idSet.has(item.id)) continue;
        if (input.action === 'move_category') {
          item.categoryId = input.categoryId;
        } else if (input.action === 'set_available') {
          item.isAvailable = input.isAvailable;
        }
        item.updatedAtMs = Date.now();
        affected += 1;
      }
      return { affected };
    },
    async importCsvRows(
      rows: CatalogCsvRow[],
      duplicatePolicy: CatalogDuplicatePolicy,
    ): Promise<CatalogImportResult> {
      await world.guard();
      let createdCategories = 0;
      let createdItems = 0;
      let updatedItems = 0;
      let skippedItems = 0;
      for (const row of rows) {
        let cat = world.state.categories.find((c) => c.name === row.category);
        if (!cat) {
          cat = {
            id: world.nextId('cat'),
            operatorId: DEMO_OPERATOR_UID,
            name: row.category,
            sortOrder: world.state.categories.length,
            createdAtMs: Date.now(),
            updatedAtMs: Date.now(),
          };
          world.state.categories.push(cat);
          createdCategories += 1;
        }
        const existing = world.state.items.find(
          (i) => i.categoryId === cat!.id && i.name === row.name,
        );
        if (existing) {
          if (duplicatePolicy === 'skip') {
            skippedItems += 1;
          } else {
            Object.assign(existing, {
              price: row.price,
              costPrice: row.costPrice,
              trackStock: row.trackStock,
              stock: row.stock,
              lowStockThreshold: row.lowStockThreshold,
              isAvailable: row.isAvailable,
              description: row.description,
              variants: world.clone(row.variants),
              updatedAtMs: Date.now(),
            });
            updatedItems += 1;
          }
        } else {
          world.state.items.push({
            id: world.nextId('item'),
            operatorId: DEMO_OPERATOR_UID,
            categoryId: cat.id,
            name: row.name,
            description: row.description,
            price: row.price,
            costPrice: row.costPrice,
            trackStock: row.trackStock,
            stock: row.stock,
            lowStockThreshold: row.lowStockThreshold,
            isAvailable: row.isAvailable,
            variants: world.clone(row.variants),
            imagePath: null,
            foodArt: null,
            sortOrder: world.state.items.length,
            createdAtMs: Date.now(),
            updatedAtMs: Date.now(),
          });
          createdItems += 1;
        }
      }
      return { createdCategories, createdItems, updatedItems, skippedItems };
    },
    async mintImageUploadToken(): Promise<ImageUploadTokenResponse> {
      await world.guard();
      return {
        streamToken: 'demo-upload-token',
        expiresAtMs: Date.now() + 300_000,
        operatorId: DEMO_OPERATOR_UID,
      };
    },
    async getPublicCatalog() {
      await world.guard();
      return {
        operatorId: DEMO_OPERATOR_UID,
        categories: world.state.categories.map(({ id, name, sortOrder }) => ({ id, name, sortOrder })),
        items: world.state.items.map(
          ({ id, categoryId, name, description, price, trackStock, stock, isAvailable, variants, imagePath, foodArt, sortOrder }) => ({
            id,
            categoryId,
            name,
            description,
            price,
            trackStock,
            stock,
            isAvailable,
            variants: world.clone(variants),
            imagePath,
            foodArt,
            sortOrder,
          }),
        ),
      };
    },
  };

  const teamRepository: TeamRepository = {
    async listTeams(): Promise<TeamsListResponse> {
      await world.guard();
      return {
        teams: world.clone(world.state.teams),
        invitations: world.clone(
          world.state.teamInvitations.filter(
            (inv) => inv.status === 'pending' && inv.inviterUid !== DEMO_OPERATOR_UID,
          ),
        ),
        ownedCount: world.state.teams.filter((t) => t.role === 'owner').length,
        maxOwned: 2,
      };
    },
    async createTeam(input: CreateTeamInput): Promise<TeamDetailResponse> {
      await world.guard();
      const now = Date.now();
      const team: Team = {
        id: world.nextId('team'),
        ownerUid: DEMO_OPERATOR_UID,
        name: input.name.trim(),
        description: input.description ?? '',
        logoKey: input.logoKey ?? 'users',
        role: 'owner',
        memberCount: 1,
        activeQueue: null,
        createdAtMs: now,
        updatedAtMs: now,
      };
      const member: TeamMember = {
        teamId: team.id,
        memberUid: DEMO_OPERATOR_UID,
        email: 'owner@store.co',
        displayName: world.state.store.displayName,
        callerIdentity: '',
        role: 'owner',
        joinedAtMs: now,
      };
      world.state.teams.push(team);
      world.state.teamMembers[team.id] = [member];
      return { team: world.clone(team), members: [world.clone(member)], invitations: [], activeQueue: null, subQueues: [] };
    },
    async getTeamDetail(teamId: string): Promise<TeamDetailResponse> {
      await world.guard();
      if (world.teamAccessLostId === teamId) {
        throw new D1AdapterError(403, 'You are no longer a member of this team.', 'forbidden');
      }
      if (world.teamNotFoundId === teamId) {
        throw new D1AdapterError(404, 'Team not found.', 'not_found');
      }
      const team = world.state.teams.find((t) => t.id === teamId);
      if (!team) throw new D1AdapterError(404, 'Team not found.', 'not_found');
      const members = world.state.teamMembers[teamId] ?? [];
      const invitations = world.state.teamInvitations.filter(
        (inv) => inv.teamId === teamId && inv.status === 'pending',
      );
      const activeQueue = team.activeQueue
        ? world.state.queues.find((q) => q.id === team.activeQueue?.id) ?? null
        : null;
      const subQueues = activeQueue
        ? world.state.subQueues.filter((s) => s.queueId === activeQueue.id && s.deletedAtMs === null)
        : [];
      return {
        team: world.clone({ ...team, memberCount: members.length }),
        members: world.clone(members),
        invitations: world.clone(invitations),
        activeQueue: activeQueue ? world.clone(activeQueue) : null,
        subQueues: world.clone(subQueues),
      };
    },
    async updateTeam(teamId: string, patch: UpdateTeamInput): Promise<TeamDetailResponse> {
      await world.guard();
      const team = world.state.teams.find((t) => t.id === teamId);
      if (!team) throw new D1AdapterError(404, 'Team not found.', 'not_found');
      Object.assign(team, patch, { updatedAtMs: Date.now() });
      return this.getTeamDetail(teamId);
    },
    async inviteMember(teamId: string, input: CreateTeamInvitationInput): Promise<TeamInvitation> {
      await world.guard();
      const email = input.email.trim().toLowerCase();
      if (!email.includes('@')) {
        throw new D1AdapterError(400, 'Invalid email address.', 'invalid_email');
      }
      const inv: TeamInvitation = {
        id: world.nextId('inv'),
        teamId,
        inviterUid: DEMO_OPERATOR_UID,
        inviteeEmail: email,
        role: 'member',
        status: 'pending',
        createdAtMs: Date.now(),
        respondedAtMs: null,
      };
      world.state.teamInvitations.push(inv);
      return world.clone(inv);
    },
    async cancelInvitation(_teamId: string, invitationId: string): Promise<void> {
      await world.guard();
      world.state.teamInvitations = world.state.teamInvitations.filter((i) => i.id !== invitationId);
    },
    async acceptInvitation(invitationId: string): Promise<TeamDetailResponse> {
      await world.guard();
      const inv = world.state.teamInvitations.find((i) => i.id === invitationId);
      if (!inv) throw new D1AdapterError(404, 'Invitation not found.', 'not_found');
      inv.status = 'accepted';
      inv.respondedAtMs = Date.now();
      const team: Team = {
        id: inv.teamId,
        ownerUid: inv.inviterUid,
        name: inv.teamName ?? 'Team',
        description: inv.teamDescription ?? '',
        logoKey: inv.teamLogoKey ?? 'users',
        role: 'member',
        memberCount: inv.memberCount ?? 2,
        activeQueue: null,
        createdAtMs: inv.createdAtMs,
        updatedAtMs: Date.now(),
      };
      world.state.teams.push(team);
      world.state.teamMembers[team.id] = [
        {
          teamId: team.id,
          memberUid: DEMO_OPERATOR_UID,
          email: 'owner@store.co',
          displayName: world.state.store.displayName,
          callerIdentity: '',
          role: 'member',
          joinedAtMs: Date.now(),
        },
      ];
      return this.getTeamDetail(team.id);
    },
    async rejectInvitation(invitationId: string): Promise<void> {
      await world.guard();
      world.state.teamInvitations = world.state.teamInvitations.filter((i) => i.id !== invitationId);
    },
    async updateMyMemberProfile(teamId: string, patch: UpdateTeamMemberInput): Promise<TeamMember> {
      return this.updateMemberProfile(teamId, DEMO_OPERATOR_UID, patch);
    },
    async updateMemberProfile(
      teamId: string,
      memberUid: string,
      patch: UpdateTeamMemberInput,
    ): Promise<TeamMember> {
      await world.guard();
      const member = world.state.teamMembers[teamId]?.find((m) => m.memberUid === memberUid);
      if (!member) throw new D1AdapterError(404, 'Member not found.', 'not_found');
      Object.assign(member, patch);
      return world.clone(member);
    },
    async removeMember(teamId: string, memberUid: string): Promise<void> {
      await world.guard();
      world.state.teamMembers[teamId] = (world.state.teamMembers[teamId] ?? []).filter(
        (m) => m.memberUid !== memberUid,
      );
    },
    async leaveTeam(teamId: string): Promise<void> {
      await world.guard();
      world.state.teams = world.state.teams.filter((t) => t.id !== teamId);
      delete world.state.teamMembers[teamId];
    },
    async deleteTeam(teamId: string): Promise<void> {
      await world.guard();
      world.state.teams = world.state.teams.filter((t) => t.id !== teamId);
      delete world.state.teamMembers[teamId];
      world.state.teamInvitations = world.state.teamInvitations.filter(
        (i) => i.teamId !== teamId,
      );
      for (const q of world.state.queues) {
        if (q.teamId === teamId && q.status === 'closed') q.teamId = null;
      }
    },
    async mintUserStreamToken(): Promise<UserStreamTokenResponse> {
      await world.guard();
      return { streamToken: 'demo-user-stream', expiresAtMs: Date.now() + 300_000 };
    },
  };

  function buildHubSummary(fromMs: number, toMs: number, tzOffsetMinutes = 0): HubSummaryResponse {
    const burdens = world.state.burdens.filter(
      (b) =>
        b.incurredAtMs >= fromMs &&
        b.incurredAtMs <= toMs &&
        !(world.emptyHubBurdens && b.kind === 'operational'),
    );
    const opBurdensMinor = burdens
      .filter((b) => b.kind === 'operational')
      .reduce((sum, b) => sum + b.amountMinor, 0);
    const stockMinor = burdens
      .filter((b) => b.kind === 'stock_purchase')
      .reduce((sum, b) => sum + b.amountMinor, 0);
    const totalCostsMinor = opBurdensMinor + stockMinor;

    const topCatalogItems = world.emptyHubSales
      ? []
      : world.state.items.map((item, idx) => {
          const units = world.state.soldCounts[item.id] ?? 0;
          const priceMinor = Math.round(item.price * 100);
          const costMinor = item.costPrice !== null ? Math.round(item.costPrice * 100) : null;
          const revenueMinor = units * priceMinor;
          const hasCost = !(world.zeroCostFirstItem && idx === 0) && costMinor !== null && costMinor > 0;
          return {
            itemId: item.id,
            name: item.name,
            foodArt: item.foodArt,
            unitsSold: units,
            revenueMinor,
            grossMarginMinor: hasCost && costMinor !== null ? (priceMinor - costMinor) * units : null,
            hasCostPrice: hasCost,
          };
        });

    const totalSalesMinor = world.emptyHubSales
      ? 0
      : world.state.spec === 'cafe'
        ? 126_400
        : topCatalogItems.reduce((sum, i) => sum + i.revenueMinor, 0) || 126_400;
    const productCostMinor = world.emptyHubSales
      ? 0
      : world.state.spec === 'cafe'
        ? 39_200
        : world.state.items.reduce(
            (sum, item) =>
              sum + (world.state.soldCounts[item.id] ?? 0) * Math.round((item.costPrice ?? 0) * 100),
            0,
          );
    const costedSalesMinor = world.emptyHubSales
      ? 0
      : world.state.spec === 'cafe'
        ? Math.round(totalSalesMinor * 0.94)
        : topCatalogItems.filter((i) => i.hasCostPrice).reduce((sum, i) => sum + i.revenueMinor, 0);
    const monthlyFixedBurdensMinor = world.state.presets
      .filter((p) => p.isFixedMonthly)
      .reduce((sum, p) => sum + p.amountMinor, 0);

    const byCatMap = new Map<string, { amountMinor: number; count: number }>();
    for (const b of burdens) {
      if (b.kind !== 'operational') continue;
      const prev = byCatMap.get(b.categoryKey) ?? { amountMinor: 0, count: 0 };
      byCatMap.set(b.categoryKey, { amountMinor: prev.amountMinor + b.amountMinor, count: prev.count + 1 });
    }
    const burdensByCategory = [...byCatMap.entries()]
      .map(([categoryKey, stat]) => {
        const custom = world.state.customCategories.find((c) => c.id === categoryKey);
        return {
          categoryKey,
          label: custom?.name ?? categoryKey,
          amountMinor: stat.amountMinor,
          count: stat.count,
          sharePercent: opBurdensMinor > 0 ? Math.round((stat.amountMinor / opBurdensMinor) * 100) : 0,
        };
      })
      .sort((a, b) => b.amountMinor - a.amountMinor);

    const protoHrs = [4, 9, 16, 24, 21, 17, 12, 18, 26, 31, 28, 14];
    const peakHours = Array.from({ length: 24 }, (_, h) =>
      h >= 8 && h <= 19 ? (protoHrs[h - 8] ?? 0) : 0,
    );

    const dailyTrend = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(toMs - (6 - i) * 86_400_000);
      const daySales = world.emptyHubSales ? 0 : Math.round((totalSalesMinor / 7) * (0.7 + (i % 3) * 0.25));
      const dayBurdens = world.emptyHubBurdens ? 0 : Math.round(opBurdensMinor / 7);
      const dayStock = world.emptyHubBurdens ? 0 : Math.round(stockMinor / 7);
      return {
        date: d.toISOString().slice(0, 10),
        salesMinor: daySales,
        burdensMinor: dayBurdens,
        stockPurchasesMinor: dayStock,
        netCashProfitMinor: daySales - dayBurdens - dayStock,
        servedCount: 4 + (i % 5),
      };
    });

    const mainQueue = world.state.queues[0];
    const subCounts = [19, 12, 7];
    const subStats = mainQueue
      ? world.state.subQueues
          .filter((s) => s.queueId === mainQueue.id && s.deletedAtMs === null)
          .map((s, idx) => ({
            subQueueId: s.id,
            name: s.name,
            ticketCount: subCounts[idx] ?? Math.max(4, 10 - idx * 3),
            servedCount: subCounts[idx] ?? Math.max(4, 10 - idx * 3),
            avgWaitSeconds: 240 + idx * 45,
          }))
      : [];

    const callerStats = world.state.teams.length
      ? (world.state.teamMembers[world.state.teams[0]!.id] ?? [])
          .filter((m) => m.callerIdentity)
          .map((m, idx) => ({
            callerIdentity: m.callerIdentity,
            calledCount: 22 - idx * 6,
            servedCount: 20 - idx * 5,
            avgServiceSeconds: 180 + idx * 30,
          }))
      : [];

    return {
      fromMs,
      toMs,
      currency: world.state.store.currency,
      storeName: world.state.store.displayName,
      finance: {
        totalSalesMinor,
        operationalBurdensMinor: opBurdensMinor,
        stockPurchasesMinor: stockMinor,
        totalCostsMinor,
        netCashProfitMinor: totalSalesMinor - totalCostsMinor,
        productGrossMarginMinor: totalSalesMinor - productCostMinor,
        productCostMinor,
        costedSalesMinor,
        marginCoverageRatio: totalSalesMinor > 0 ? costedSalesMinor / totalSalesMinor : 0,
        monthlyFixedBurdensMinor,
        daysInReferenceMonth: 30,
        dailyFixedOverheadMinor: Math.round(monthlyFixedBurdensMinor / 30),
        monthlyGoalMinor: world.state.store.monthlyGoalMinor ?? null,
        completedTicketCount: 38,
        orderedTicketCount: world.state.standard ? 0 : 34,
        emptyTicketCount: world.state.standard ? 38 : 4,
        trueAovMinor: world.emptyHubSales ? 0 : Math.round(totalSalesMinor / 34),
        burdensByCategory,
        topCatalogItems,
        dailyTrend,
      },
      queueOps: {
        queueName: mainQueue?.name ?? world.state.store.displayName,
        servedCount: 38,
        noShowCount: 2,
        cancelledCount: 3,
        enRouteCount: 21,
        avgWaitSeconds: 540,
        avgServiceSeconds: 240,
        peakHours,
        tzOffsetMinutes,
        subQueueDistribution: subStats,
        callerIdentityStats: callerStats,
      },
    };
  }

  const ledgerRepository: LedgerRepository = {
    async listBurdens(fromMs: number, toMs: number): Promise<BurdensListResponse> {
      await world.guard();
      const burdens = world.state.burdens.filter(
        (b) =>
          b.incurredAtMs >= fromMs &&
          b.incurredAtMs <= toMs &&
          !(world.emptyHubBurdens && b.kind === 'operational'),
      );
      const currentMonth = monthKey(Date.now());
      const pendingReminders = world.state.presets.filter(
        (p) =>
          p.isFixedMonthly &&
          p.lastConfirmedMonth !== currentMonth &&
          p.lastDismissedMonth !== currentMonth,
      );
      return {
        burdens: world.clone(burdens),
        customCategories: world.clone(world.state.customCategories),
        presets: world.clone(world.state.presets),
        pendingReminders: world.clone(pendingReminders),
        currentMonth,
      };
    },
    async createBurden(input: CreateBurdenInput): Promise<CreateBurdenResponse> {
      await world.guard();
      const now = Date.now();
      const amountMinor =
        input.amountMinor ??
        (input.quantity && input.unitPriceMinor ? input.quantity * input.unitPriceMinor : 0);
      if (amountMinor <= 0) {
        throw new D1AdapterError(400, 'Amount must be positive.', 'invalid_amount');
      }
      const entry: BurdenEntry = {
        id: world.nextId('b'),
        operatorId: DEMO_OPERATOR_UID,
        kind: input.kind,
        categoryKey: input.categoryKey ?? 'other',
        title: input.title ?? input.categoryKey ?? 'Burden',
        amountMinor,
        quantity: input.quantity ?? null,
        unitPriceMinor: input.unitPriceMinor ?? null,
        catalogItemId: input.catalogItemId ?? null,
        isFixedMonthly: Boolean(input.isFixedMonthly),
        incurredAtMs: input.incurredAtMs ?? now,
        note: input.note ?? '',
        presetId: null,
        createdAtMs: now,
      };
      world.state.burdens.unshift(entry);
      let replenishedStock: CreateBurdenResponse['replenishedStock'] = null;
      let updatedCostPrice: CreateBurdenResponse['updatedCostPrice'] = null;
      let suggestedCostUpdate: CreateBurdenResponse['suggestedCostUpdate'] = null;
      if (input.kind === 'stock_purchase' && input.catalogItemId) {
        const item = world.state.items.find((i) => i.id === input.catalogItemId);
        if (item) {
          if (input.replenishStock && input.quantity) {
            item.trackStock = true;
            item.stock = (item.stock ?? 0) + input.quantity;
            replenishedStock = { catalogItemId: item.id, newStock: item.stock };
          }
          if (input.unitPriceMinor != null) {
            if (input.updateCostPrice) {
              item.costPrice = input.unitPriceMinor / 100;
              updatedCostPrice = { catalogItemId: item.id, newCostPriceMinor: input.unitPriceMinor };
            } else if (Math.round((item.costPrice ?? 0) * 100) !== input.unitPriceMinor) {
              suggestedCostUpdate = {
                catalogItemId: item.id,
                itemName: item.name,
                currentCostPriceMinor: item.costPrice === null ? null : Math.round(item.costPrice * 100),
                suggestedCostPriceMinor: input.unitPriceMinor,
              };
            }
          }
        }
      }
      return {
        burden: world.clone(entry),
        replenishedStock,
        updatedCostPrice,
        suggestedCostUpdate,
      };
    },
    async deleteBurden(burdenId: string): Promise<void> {
      await world.guard();
      world.state.burdens = world.state.burdens.filter((b) => b.id !== burdenId);
    },
    async createCustomBurdenCategory(name: string): Promise<CustomBurdenCategory> {
      await world.guard();
      const cat: CustomBurdenCategory = {
        id: world.nextId('ccat'),
        operatorId: DEMO_OPERATOR_UID,
        name: name.trim(),
        createdAtMs: Date.now(),
      };
      world.state.customCategories.push(cat);
      return world.clone(cat);
    },
    async deleteCustomBurdenCategory(categoryId: string): Promise<void> {
      await world.guard();
      world.state.customCategories = world.state.customCategories.filter((c) => c.id !== categoryId);
    },
    async createBurdenPreset(input: CreateBurdenPresetInput): Promise<BurdenPresetRecord> {
      await world.guard();
      const now = Date.now();
      const preset: BurdenPresetRecord = {
        id: world.nextId('pre'),
        operatorId: DEMO_OPERATOR_UID,
        kind: input.kind,
        categoryKey: input.categoryKey ?? 'other',
        title: input.title,
        amountMinor: input.amountMinor ?? 0,
        quantity: input.quantity ?? null,
        unitPriceMinor: input.unitPriceMinor ?? null,
        catalogItemId: input.catalogItemId ?? null,
        isFixedMonthly: Boolean(input.isFixedMonthly),
        dueDay: input.dueDay ?? null,
        lastConfirmedMonth: null,
        lastDismissedMonth: null,
        note: input.note ?? '',
        createdAtMs: now,
        updatedAtMs: now,
      };
      world.state.presets.push(preset);
      return world.clone(preset);
    },
    async deleteBurdenPreset(presetId: string): Promise<void> {
      await world.guard();
      world.state.presets = world.state.presets.filter((p) => p.id !== presetId);
    },
    async confirmBurdenPreset(presetId: string) {
      await world.guard();
      const preset = world.state.presets.find((p) => p.id === presetId);
      if (!preset) throw new D1AdapterError(404, 'Preset not found.', 'not_found');
      const now = Date.now();
      preset.lastConfirmedMonth = monthKey(now);
      const burden: BurdenEntry = {
        id: world.nextId('b'),
        operatorId: DEMO_OPERATOR_UID,
        kind: preset.kind,
        categoryKey: preset.categoryKey,
        title: preset.title,
        amountMinor: preset.amountMinor,
        quantity: preset.quantity,
        unitPriceMinor: preset.unitPriceMinor,
        catalogItemId: preset.catalogItemId,
        isFixedMonthly: preset.isFixedMonthly,
        incurredAtMs: now,
        note: preset.note,
        presetId: preset.id,
        createdAtMs: now,
      };
      world.state.burdens.unshift(burden);
      return { burden: world.clone(burden), preset: world.clone(preset) };
    },
    async dismissBurdenPreset(presetId: string): Promise<BurdenPresetRecord> {
      await world.guard();
      const preset = world.state.presets.find((p) => p.id === presetId);
      if (!preset) throw new D1AdapterError(404, 'Preset not found.', 'not_found');
      preset.lastDismissedMonth = monthKey(Date.now());
      return world.clone(preset);
    },
    async updateMonthlyGoal(monthlyGoalMinor: number | null) {
      await world.guard();
      world.state.store.monthlyGoalMinor = monthlyGoalMinor;
      return { monthlyGoalMinor };
    },
    async getHubSummary(fromMs: number, toMs: number, tzOffsetMinutes = 0): Promise<HubSummaryResponse> {
      await world.guard();
      if (world.hubLatencyMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, world.hubLatencyMs));
      }
      if (world.customHubError) {
        throw new D1AdapterError(503, 'Could not load reports.', 'hub_error');
      }
      return buildHubSummary(fromMs, toMs, tzOffsetMinutes);
    },
    async getHubExport(fromMs: number, toMs: number, tzOffsetMinutes = 0): Promise<HubExportResponse> {
      await world.guard();
      return {
        fromMs,
        toMs,
        currency: world.state.store.currency,
        storeName: world.state.store.displayName,
        summary: buildHubSummary(fromMs, toMs, tzOffsetMinutes),
        salesLedger: world.state.archivedTickets
          .filter((t) => t.status === 'completed')
          .map((t) => ({
            ticketId: t.id,
            ticketCode: t.code,
            queueName: t.queueName,
            subQueueName: t.subQueueName ?? '',
            guestName: t.guestName,
            callerIdentity: t.calledByIdentity ?? '',
            completedAtMs: t.completedAtMs ?? t.createdAtMs,
            orderTotalMinor: t.orderTotalMinor,
            itemsSummary: t.orderItems.map((l) => `${l.qty}× ${l.name}`).join(', '),
          })),
        burdensLedger: world.clone(world.state.burdens),
        customCategories: world.clone(world.state.customCategories),
        truncated: false,
      };
    },
  };

  const archiveRepository: ArchiveRepository = {
    async listArchivedQueues(options?: { q?: string; limit?: number }): Promise<ArchiveQueuesResponse> {
      await world.guard();
      const q = (options?.q ?? '').trim().toLowerCase();
      const list = world.state.archivedQueues.filter(
        (item) => !q || item.name.toLowerCase().includes(q) || item.code.toLowerCase().includes(q),
      );
      return { queues: world.clone(list.slice(0, options?.limit ?? 50)) };
    },
    async listArchivedTickets(options?: { q?: string; limit?: number }): Promise<ArchiveTicketsResponse> {
      await world.guard();
      const q = (options?.q ?? '').trim().toLowerCase();
      const list = world.state.archivedTickets.filter(
        (item) =>
          !q ||
          item.code.toLowerCase().includes(q) ||
          item.guestName.toLowerCase().includes(q) ||
          item.queueName.toLowerCase().includes(q),
      );
      return { tickets: world.clone(list.slice(0, options?.limit ?? 100)) };
    },
    async listArchivedQueueTickets(
      queueId: string,
      options?: { q?: string; limit?: number },
    ): Promise<ArchiveTicketsResponse> {
      await world.guard();
      const queue = world.state.archivedQueues.find((q) => q.id === queueId);
      const q = (options?.q ?? '').trim().toLowerCase();
      const list = world.state.archivedTickets.filter(
        (item) =>
          item.queueId === queueId &&
          (!q || item.code.toLowerCase().includes(q) || item.guestName.toLowerCase().includes(q)),
      );
      return {
        tickets: world.clone(list.slice(0, options?.limit ?? 100)),
        ...(queue ? { queue: world.clone(queue) } : {}),
      };
    },
    async deleteArchivedQueues(ids: string[]): Promise<ArchiveDeleteResponse> {
      await world.guard();
      const idSet = new Set(ids);
      const deletedIds = world.state.archivedQueues.filter((q) => idSet.has(q.id)).map((q) => q.id);
      world.state.archivedQueues = world.state.archivedQueues.filter((q) => !idSet.has(q.id));
      return { deletedCount: deletedIds.length, deletedIds };
    },
    async deleteArchivedTickets(ids: string[]): Promise<ArchiveDeleteResponse> {
      await world.guard();
      const idSet = new Set(ids);
      const deletedIds = world.state.archivedTickets.filter((t) => idSet.has(t.id)).map((t) => t.id);
      world.state.archivedTickets = world.state.archivedTickets.filter((t) => !idSet.has(t.id));
      return { deletedCount: deletedIds.length, deletedIds };
    },
  };

  const authBridge: AuthBridge = {
    async signInWithGoogle(): Promise<NativeGoogleSignInResult> {
      if (world.latencyMs > 0) {
        await new Promise<void>((resolve) => {
          setTimeout(resolve, world.latencyMs);
        });
      }
      if (world.authMode === 'cancelled') {
        return { ok: false, code: 'cancelled', message: 'Cancelled by user' };
      }
      if (world.authMode === 'failed' || world.fail || world.offline) {
        return { ok: false, code: 'failed', message: 'Simulated sign-in failure' };
      }
      return {
        ok: true,
        session: {
          idToken: 'demo-id-token',
          uid: DEMO_OPERATOR_UID,
          email: 'owner@store.co',
          displayName: world.state.store.displayName,
        },
      };
    },
    async getIdToken(): Promise<string | null> {
      if (world.authMode === 'expired') return null;
      return 'demo-id-token';
    },
    async deleteUser(): Promise<void> {
      world.reset();
    },
    async signOut(): Promise<void> {
      // No-op in demo.
    },
  };

  const qrScannerBridge: DemoHarness['qrScannerBridge'] = {
    async scanJoinCode(): Promise<QrScanResult> {
      if (world.scannerMode === 'unavailable') {
        return { cancelled: false, fallbackToManual: true, unavailable: true };
      }
      if (world.scannerMode === 'invalid') {
        return { cancelled: true, fallbackToManual: false, invalid: true };
      }
      return { cancelled: false, fallbackToManual: false, pending: true };
    },
    captureFrame(): QrScanResult | null {
      if (world.scannerMode !== 'valid') return null;
      const code = world.state.queues[0]?.code ?? 'RB7K42';
      return {
        cancelled: false,
        fallbackToManual: false,
        code,
        rawPayload: buildJoinQrPayload(code),
      };
    },
    async getPendingDeepLink(): Promise<ParsedJoinPayload | null> {
      const next = pendingDeepLink;
      pendingDeepLink = null;
      return next;
    },
    onPendingExternalJoin(listener: (payload: ParsedJoinPayload) => void): () => void {
      deepLinkListeners.add(listener);
      return () => {
        deepLinkListeners.delete(listener);
      };
    },
    emitDeepLink(payload: ParsedJoinPayload): void {
      for (const listener of deepLinkListeners) {
        listener(payload);
      }
    },
  };

  const alertsBridge: QalartAlertsBridge = {
    // Returning true lets GuestQueueView consume DemoWorld/BroadcastChannel events via
    // alertsBridge.onTicketStreamEvent instead of trying to open a live network SSE stream.
    isNativeAndroid: () => true,
    initChannels: async () => ['turn_alert', 'turn_alarm'],
    getFcmToken: async () => 'demo-fcm-token',
    requestNotificationPermission: async () => true,
    startTicketTracking: async () => true,
    syncTrackedTickets: async () => true,
    stopTicketTracking: async () => true,
    markEnRoute: async () => true,
    getDiagnostics: async () => world.clone(world.diagnostics),
    openNotificationSettings: async () => true,
    // Real on a phone, so the clock and battery stay readable in the demo build too.
    setStatusBarStyle: (dark, navDark, statusBarColor, navigationBarColor) =>
      capacitorAlertsBridge.setStatusBarStyle(dark, navDark, statusBarColor, navigationBarColor),
    setAlertSound: async () => true,
    onEnRouteFromNotification: () => () => undefined,
    onFcmTokenRefreshed: () => () => undefined,
    onTicketStreamEvent(listener: (event: TicketStreamEvent) => void): () => void {
      return world.subscribe((ev) => {
        listener({
          type: ev.type,
          queueId: ev.queueId,
          ticketId: ev.ticketId,
          version: ev.version,
          eventSeq: ev.eventSeq,
        });
      });
    },
    playChimePreview: () => undefined,
    stopAlertFeedback: () => undefined,
  };

  return {
    world,
    storeRepository,
    queueRepository,
    catalogRepository,
    teamRepository,
    ledgerRepository,
    archiveRepository,
    authBridge,
    qrScannerBridge,
    alertsBridge,
    buildHubSummarySnapshot: (fromMs, toMs, tzOffsetMinutes = 0) =>
      buildHubSummary(fromMs, toMs, tzOffsetMinutes),
  };
}
