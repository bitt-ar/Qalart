import type {
  BurdenPreset,
  CatalogItem,
  ChangeRequest,
  MainQueue,
  OperationalBurden,
  Order,
  PublicStore,
  StockPurchase,
  Store,
  StoreUpdateInput,
  SubQueue,
  Team,
  TeamMember,
  Ticket,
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
  listMainQueues(storeId: string): Promise<MainQueue[]>;
  getMainQueueByCode(joinCode: string): Promise<MainQueue | null>;
  listSubQueues(mainQueueId: string): Promise<SubQueue[]>;
  listTickets(mainQueueId: string): Promise<Ticket[]>;
  getTicket(ticketId: string): Promise<Ticket | null>;
  acknowledgeEnRoute(ticketId: string): Promise<Ticket>;
  submitChangeRequest(orderId: string, items: Order['items']): Promise<ChangeRequest>;
  resolveChangeRequest(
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
