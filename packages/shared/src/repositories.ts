import type {
  BurdenPreset,
  CatalogBulkActionInput,
  CatalogCategory,
  CatalogCsvRow,
  CatalogDuplicatePolicy,
  CatalogImportResult,
  CatalogItem,
  CatalogSnapshot,
  ChangeRequest,
  CreateCatalogCategoryInput,
  CreateCatalogItemInput,
  CreateQueueInput,
  GuestJoinInput,
  GuestTicketStateResponse,
  ImageUploadTokenResponse,
  MainQueue,
  OperationalBurden,
  Order,
  PublicCatalogResponse,
  PublicQueue,
  PublicStore,
  QueueStateResponse,
  StockPurchase,
  Store,
  StoreUpdateInput,
  StreamTokenResponse,
  SubQueue,
  Team,
  TeamMember,
  Ticket,
  TicketMutationResponse,
  UpdateCatalogCategoryInput,
  UpdateCatalogItemInput,
  UpdateQueueInput,
  UploadedImageResponse,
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
  getCatalog(): Promise<CatalogSnapshot>;
  createCategory(input: CreateCatalogCategoryInput): Promise<CatalogCategory>;
  updateCategory(categoryId: string, patch: UpdateCatalogCategoryInput): Promise<CatalogCategory>;
  deleteCategory(categoryId: string): Promise<void>;
  createItem(input: CreateCatalogItemInput): Promise<CatalogItem>;
  updateItem(itemId: string, patch: UpdateCatalogItemInput): Promise<CatalogItem>;
  deleteItem(itemId: string): Promise<void>;
  bulkItems(input: CatalogBulkActionInput): Promise<{ affected: number }>;
  importCsvRows(
    rows: CatalogCsvRow[],
    duplicatePolicy: CatalogDuplicatePolicy,
  ): Promise<CatalogImportResult>;
  mintImageUploadToken(): Promise<ImageUploadTokenResponse>;
  uploadImage?(file: Blob | File): Promise<UploadedImageResponse>;
  deleteImage?(imagePath: string): Promise<void>;
  getPublicCatalog?(operatorId: string): Promise<PublicCatalogResponse | null>;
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

  // Guest zero-account actions
  lookupPublicQueue(code: string): Promise<PublicQueue | null>;
  joinQueueAsGuest(input: GuestJoinInput): Promise<GuestTicketStateResponse>;
  getGuestTicketState(
    ticketId: string,
    ticketToken: string,
  ): Promise<GuestTicketStateResponse>;
  cancelGuestTicket(
    ticketId: string,
    ticketToken: string,
  ): Promise<GuestTicketStateResponse>;

  // Future ticket seams (optional until implemented in later slices)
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
