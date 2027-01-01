import type {
  ArchiveDeleteResponse,
  ArchiveQueuesResponse,
  ArchiveTicketsResponse,
  BurdenEntry,
  BurdenPreset,
  BurdenPresetRecord,
  BurdensListResponse,
  CatalogBulkActionInput,
  CatalogCategory,
  CatalogCsvRow,
  CatalogDuplicatePolicy,
  CatalogImportResult,
  CatalogItem,
  CatalogSnapshot,
  ChangeRequest,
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
  MainQueue,
  OperationalBurden,
  OperatorDevice,
  OperatorDeviceRegistrationInput,
  Order,
  OrderItemInput,
  PublicCatalogResponse,
  PublicQueue,
  PublicQueueLookupResponse,
  PublicStore,
  QueueBansResponse,
  QueueStateResponse,
  StockPurchase,
  Store,
  StoreUpdateInput,
  StreamTokenResponse,
  SubQueue,
  SwitchSubQueueInput,
  Team,
  TeamDetailResponse,
  TeamInvitation,
  TeamMember,
  TeamsListResponse,
  Ticket,
  TicketMutationResponse,
  WalkInTicketInput,
  UnbanDeviceResponse,
  UpdateCatalogCategoryInput,
  UpdateCatalogItemInput,
  UpdateQueueInput,
  UploadedImageResponse,
  UpdateSubQueueInput,
  UpdateTeamInput,
  UpdateTeamMemberByOwnerInput,
  UpdateTeamMemberInput,
} from './domain.js';

/**
 * Portable Persistence Seam repository interfaces (ADR 0003 / ADR 0004).
 * All contracts exchange plain domain objects, string IDs, and UTC epoch-ms timestamps
 * so UI components never depend on Cloudflare D1 or HTTP wire details.
 */

export interface StoreRepository {
  getMyStore(): Promise<Store>;
  updateMyStore(patch: StoreUpdateInput): Promise<Store>;
  deleteAccount(): Promise<void>;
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
  cancelTicket?(queueId: string, ticketId: string): Promise<TicketMutationResponse>;
  banTicketDevice(
    queueId: string,
    ticketId: string,
    options?: { reason?: string },
  ): Promise<TicketMutationResponse>;
  addWalkInTicket?(
    queueId: string,
    input: WalkInTicketInput,
  ): Promise<TicketMutationResponse>;
  listQueueBans?(queueId: string): Promise<QueueBansResponse>;
  unbanQueueDevice?(queueId: string, guestDeviceId: string): Promise<UnbanDeviceResponse>;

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
    options?: { fcmToken?: string | null; alarmMode?: boolean; locale?: GuestJoinInput['locale'] },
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
  getPublicCatalogByQueueCode?(code: string): Promise<PublicCatalogResponse | null>;
  updateTicketOrder?(
    queueId: string,
    ticketId: string,
    items: OrderItemInput[],
  ): Promise<TicketMutationResponse>;
  submitTicketChangeRequest?(
    ticketId: string,
    ticketToken: string,
    items: OrderItemInput[],
  ): Promise<GuestTicketStateResponse>;
  cancelTicketChangeRequest?(
    ticketId: string,
    ticketToken: string,
  ): Promise<GuestTicketStateResponse>;
  approveTicketChangeRequest?(
    queueId: string,
    ticketId: string,
  ): Promise<TicketMutationResponse>;
  declineTicketChangeRequest?(
    queueId: string,
    ticketId: string,
  ): Promise<TicketMutationResponse>;
  submitChangeRequest?(orderId: string, items: Order['items']): Promise<ChangeRequest>;
  resolveChangeRequest?(
    changeRequestId: string,
    decision: 'approved' | 'declined',
  ): Promise<ChangeRequest>;
}

export interface LedgerRepository {
  listOperationalBurdens?(storeId: string, fromMs: number, toMs: number): Promise<OperationalBurden[]>;
  recordOperationalBurden?(
    input: Omit<OperationalBurden, 'id'>,
  ): Promise<OperationalBurden>;
  listStockPurchases?(storeId: string, fromMs: number, toMs: number): Promise<StockPurchase[]>;
  recordStockPurchase?(input: Omit<StockPurchase, 'id'>): Promise<StockPurchase>;
  listBurdenPresets?(storeId: string): Promise<BurdenPreset[]>;

  // Ticket #25: Worker-backed Ledger & Hub contracts
  listBurdens(fromMs: number, toMs: number): Promise<BurdensListResponse>;
  createBurden(input: CreateBurdenInput): Promise<CreateBurdenResponse>;
  deleteBurden(burdenId: string): Promise<void>;
  createCustomBurdenCategory(name: string): Promise<CustomBurdenCategory>;
  deleteCustomBurdenCategory(categoryId: string): Promise<void>;
  createBurdenPreset(input: CreateBurdenPresetInput): Promise<BurdenPresetRecord>;
  deleteBurdenPreset(presetId: string): Promise<void>;
  confirmBurdenPreset(presetId: string): Promise<{ burden: BurdenEntry; preset: BurdenPresetRecord }>;
  dismissBurdenPreset(presetId: string): Promise<BurdenPresetRecord>;
  updateMonthlyGoal(monthlyGoalMinor: number | null): Promise<{ monthlyGoalMinor: number | null }>;
  getHubSummary(fromMs: number, toMs: number, tzOffsetMinutes?: number): Promise<HubSummaryResponse>;
  getHubExport(fromMs: number, toMs: number, tzOffsetMinutes?: number): Promise<HubExportResponse>;
}

export interface TeamRepository {
  listTeams(): Promise<TeamsListResponse>;
  createTeam(input: CreateTeamInput): Promise<TeamDetailResponse>;
  getTeamDetail(teamId: string): Promise<TeamDetailResponse>;
  updateTeam(teamId: string, patch: UpdateTeamInput): Promise<TeamDetailResponse>;
  inviteMember(teamId: string, input: CreateTeamInvitationInput): Promise<TeamInvitation>;
  cancelInvitation(teamId: string, invitationId: string): Promise<void>;
  acceptInvitation(invitationId: string): Promise<TeamDetailResponse>;
  rejectInvitation(invitationId: string): Promise<void>;
  updateMyMemberProfile(teamId: string, patch: UpdateTeamMemberInput): Promise<TeamMember>;
  updateMemberProfile(
    teamId: string,
    memberUid: string,
    patch: UpdateTeamMemberByOwnerInput,
  ): Promise<TeamMember>;
  removeMember(teamId: string, memberUid: string): Promise<void>;
  leaveTeam(teamId: string): Promise<void>;
  deleteTeam(teamId: string): Promise<void>;
  mintUserStreamToken?(): Promise<import('./domain.js').UserStreamTokenResponse>;
}

export interface ArchiveRepository {
  listArchivedQueues(options?: { q?: string; limit?: number }): Promise<ArchiveQueuesResponse>;
  listArchivedTickets(options?: { q?: string; limit?: number }): Promise<ArchiveTicketsResponse>;
  listArchivedQueueTickets(
    queueId: string,
    options?: { q?: string; limit?: number },
  ): Promise<ArchiveTicketsResponse>;
  deleteArchivedQueues(ids: string[]): Promise<ArchiveDeleteResponse>;
  deleteArchivedTickets(ids: string[]): Promise<ArchiveDeleteResponse>;
}
