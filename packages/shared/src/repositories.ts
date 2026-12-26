import type {
  BurdenPreset,
  CatalogItem,
  ChangeRequest,
  CreateQueueInput,
  CreateSubQueueInput,
  DeleteSubQueueResponse,
  GuestAlertPrefsInput,
  GuestJoinInput,
  GuestTicketStateResponse,
  MainQueue,
  OperationalBurden,
  OperatorDevice,
  OperatorDeviceRegistrationInput,
  Order,
  PublicQueue,
  PublicQueueLookupResponse,
  PublicStore,
  QueueStateResponse,
  StockPurchase,
  Store,
  StoreUpdateInput,
  StreamTokenResponse,
  SubQueue,
  SwitchSubQueueInput,
  Team,
  TeamMember,
  Ticket,
  TicketMutationResponse,
  UpdateQueueInput,
  UpdateSubQueueInput,
} from './domain.js';

/**
 * Portable Persistence Seam repository interfaces (ADR 0003 / ADR 0004).
 * All contracts exchange plain domain objects, string IDs, and UTC epoch-ms timestamps
 * so UI components never depend on Cloudflare D1 or HTTP wire details.
 */

export interface StoreRepository {
  getMyStore(): Promise<Store>;
  updateMyStore(patch: StoreUpdateInput): Promise<Store>;
  getPublicStore?(storeId: string): Promise<PublicStore | null>;
}

export interface CatalogRepository {
  listItems(storeId: string): Promise<CatalogItem[]>;
  upsertItem(item: Omit<CatalogItem, 'updatedAtMs'>): Promise<CatalogItem>;
  deleteItems(storeId: string, itemIds: string[]): Promise<void>;
  importCsvRows(
    storeId: string,
    rows: Array<Omit<CatalogItem, 'id' | 'storeId' | 'updatedAtMs'>>,
  ): Promise<{ imported: number; failed: number }>;
}

export interface QueueRepository {
  // Operator Main Queue lifecycle
  createQueue(input: CreateQueueInput): Promise<MainQueue>;
  listQueues(): Promise<MainQueue[]>;
  getQueueState(queueId: string): Promise<QueueStateResponse>;
  updateQueue(queueId: string, patch: UpdateQueueInput): Promise<MainQueue>;
  rotateInviteToken(queueId: string): Promise<MainQueue>;

  // Operator Ticket actions (all atomic with queues.version bump)
  callTicket(
    queueId: string,
    ticketId: string,
    options?: { callerIdentity?: string },
  ): Promise<TicketMutationResponse>;
  completeTicket(queueId: string, ticketId: string): Promise<TicketMutationResponse>;
  moveTicketToBack(queueId: string, ticketId: string): Promise<TicketMutationResponse>;
  banTicketDevice(
    queueId: string,
    ticketId: string,
    options?: { reason?: string },
  ): Promise<TicketMutationResponse>;

  // Operator Sub-Queue lifecycle (atomic with queues.version bump)
  createSubQueue(queueId: string, input: CreateSubQueueInput): Promise<SubQueue>;
  updateSubQueue(
    queueId: string,
    subQueueId: string,
    patch: UpdateSubQueueInput,
  ): Promise<SubQueue>;
  deleteSubQueue(queueId: string, subQueueId: string): Promise<DeleteSubQueueResponse>;
  restoreSubQueue(
    queueId: string,
    subQueueId: string,
    undoToken: string,
  ): Promise<SubQueue>;

  // Guest zero-account actions
  lookupPublicQueue(code: string): Promise<PublicQueue | null>;
  lookupPublicQueueDetails(code: string): Promise<PublicQueueLookupResponse | null>;
  joinQueueAsGuest(input: GuestJoinInput): Promise<GuestTicketStateResponse>;
  getGuestTicketState(
    ticketId: string,
    ticketToken: string,
  ): Promise<GuestTicketStateResponse>;
  cancelGuestTicket(
    ticketId: string,
    ticketToken: string,
  ): Promise<GuestTicketStateResponse>;
  switchTicketSubQueue(
    ticketId: string,
    ticketToken: string,
    input: SwitchSubQueueInput,
  ): Promise<GuestTicketStateResponse>;

  // Future ticket seams (optional until implemented in later slices)
  markTicketEnRoute?(
    ticketId: string,
    ticketToken: string,
  ): Promise<GuestTicketStateResponse>;
  updateGuestAlertPrefs?(
    ticketId: string,
    ticketToken: string,
    input: GuestAlertPrefsInput,
  ): Promise<GuestTicketStateResponse>;
  registerOperatorDevice?(
    input: OperatorDeviceRegistrationInput,
  ): Promise<OperatorDevice>;
  mintStreamToken?(queueId: string): Promise<StreamTokenResponse>;
  listSubQueues?(mainQueueId: string): Promise<SubQueue[]>;
  acknowledgeEnRoute?(ticketId: string): Promise<Ticket>;
  submitChangeRequest?(orderId: string, items: Order['items']): Promise<ChangeRequest>;
  resolveChangeRequest?(
    changeRequestId: string,
    decision: 'approved' | 'declined',
  ): Promise<ChangeRequest>;
}

export interface LedgerRepository {
  listOperationalBurdens(storeId: string, fromMs: number, toMs: number): Promise<OperationalBurden[]>;
  recordOperationalBurden(
    input: Omit<OperationalBurden, 'id'>,
  ): Promise<OperationalBurden>;
  listStockPurchases(storeId: string, fromMs: number, toMs: number): Promise<StockPurchase[]>;
  recordStockPurchase(input: Omit<StockPurchase, 'id'>): Promise<StockPurchase>;
  listBurdenPresets(storeId: string): Promise<BurdenPreset[]>;
}

export interface TeamRepository {
  listTeams(storeId: string): Promise<Team[]>;
  listMembers(teamId: string): Promise<TeamMember[]>;
  createTeam(input: {
    storeId: string;
    name: string;
    description: string;
  }): Promise<Team>;
  removeMember(teamId: string, memberId: string): Promise<void>;
  leaveTeam(teamId: string): Promise<void>;
}
