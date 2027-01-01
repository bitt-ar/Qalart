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
  PublicCatalogResponse,
  PublicQueue,
  PublicQueueLookupResponse,
  QueueBansResponse,
  QueueRepository,
  QueueStateResponse,
  Store,
  StoreRepository,
  StoreUpdateInput,
  StreamTokenResponse,
  SubQueue,
  SwitchSubQueueInput,
  TeamDetailResponse,
  TeamInvitation,
  TeamMember,
  TeamRepository,
  TeamsListResponse,
  TicketMutationResponse,
  UnbanDeviceResponse,
  UpdateCatalogCategoryInput,
  UpdateCatalogItemInput,
  UpdateQueueInput,
  UploadedImageResponse,
  UpdateSubQueueInput,
  UpdateTeamInput,
  UpdateTeamMemberByOwnerInput,
  UpdateTeamMemberInput,
  UserStreamTokenResponse,
  WalkInTicketInput,
} from '@qalart/shared';
import { getApiBaseUrl } from './config';

export class D1AdapterError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'D1AdapterError';
    this.status = status;
    this.code = code;
  }
}

export interface D1AdapterOptions {
  baseUrl?: string;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
  fetchImpl?: typeof fetch;
}

/**
 * Persistence Seam adapter backed by the Cloudflare Worker `/api/*` + D1 SQLite control plane.
 * Strictly event-driven (zero background polling timers).
 */
export class D1Adapter
  implements
    StoreRepository,
    QueueRepository,
    CatalogRepository,
    TeamRepository,
    LedgerRepository,
    ArchiveRepository
{
  private readonly baseUrl: string;
  private readonly getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
  private readonly fetchImpl: typeof fetch;

  constructor(options: D1AdapterOptions) {
    this.baseUrl = (options.baseUrl ?? getApiBaseUrl()).trim().replace(/\/+$/, '');
    this.getIdToken = options.getIdToken;
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
  }

  private async request<T>(
    path: string,
    init: RequestInit = {},
    auth: { mode: 'operator' | 'none' | 'ticket'; ticketToken?: string } = { mode: 'operator' },
  ): Promise<T> {
    if (!this.baseUrl) {
      throw new D1AdapterError(0, 'NEXT_PUBLIC_API_BASE_URL is not configured.');
    }

    const runFetch = async (forceRefresh: boolean): Promise<Response> => {
      const headers = new Headers(init.headers);
      headers.set('Accept', 'application/json');
      if (auth.mode === 'operator') {
        const idToken = await this.getIdToken(forceRefresh);
        if (idToken) {
          headers.set('Authorization', `Bearer ${idToken}`);
        }
      } else if (auth.mode === 'ticket' && auth.ticketToken) {
        headers.set('Authorization', `Bearer ${auth.ticketToken}`);
      }
      if (init.body !== undefined && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }

      return this.fetchImpl(`${this.baseUrl}${path}`, {
        ...init,
        headers,
        cache: 'no-store',
      });
    };

    let response = await runFetch(false);
    if (response.status === 401 && auth.mode === 'operator') {
      const refreshedToken = await this.getIdToken(true);
      if (refreshedToken) {
        const retryHeaders = new Headers(init.headers);
        retryHeaders.set('Accept', 'application/json');
        retryHeaders.set('Authorization', `Bearer ${refreshedToken}`);
        if (init.body !== undefined && !retryHeaders.has('Content-Type')) {
          retryHeaders.set('Content-Type', 'application/json');
        }
        response = await this.fetchImpl(`${this.baseUrl}${path}`, {
          ...init,
          headers: retryHeaders,
          cache: 'no-store',
        });
      }
    }

    if (!response.ok) {
      let message = `HTTP ${response.status}`;
      let code: string | undefined;
      try {
        const body = (await response.json()) as { error?: string; code?: string };
        if (body?.error) message = body.error;
        if (typeof body?.code === 'string' && body.code.length > 0) code = body.code;
      } catch {
        // Keep status-based message.
      }
      throw new D1AdapterError(response.status, message, code);
    }

    return (await response.json()) as T;
  }

  // ---- StoreRepository ----

  async getMyStore(): Promise<Store> {
    return this.request<Store>('/api/store/me', { method: 'GET' });
  }

  async updateMyStore(patch: StoreUpdateInput): Promise<Store> {
    return this.request<Store>('/api/store/me', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  }

  async deleteAccount(): Promise<void> {
    await this.request<{ deleted: boolean }>('/api/account', {
      method: 'DELETE',
      headers: {
        'X-Qalart-Confirm': 'DELETE',
      },
    });
  }

  // ---- QueueRepository (Operator) ----

  async createQueue(input: CreateQueueInput): Promise<MainQueue> {
    return this.request<MainQueue>('/api/queues', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  async listQueues(): Promise<MainQueue[]> {
    const res = await this.request<{ queues: MainQueue[] }>('/api/queues', {
      method: 'GET',
    });
    return res.queues ?? [];
  }

  async getQueueState(queueId: string): Promise<QueueStateResponse> {
    return this.request<QueueStateResponse>(
      `/api/queues/${encodeURIComponent(queueId)}/state`,
      { method: 'GET' },
    );
  }

  async updateQueue(queueId: string, patch: UpdateQueueInput): Promise<MainQueue> {
    return this.request<MainQueue>(
      `/api/queues/${encodeURIComponent(queueId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      },
    );
  }

  async rotateInviteToken(queueId: string): Promise<MainQueue> {
    return this.request<MainQueue>(
      `/api/queues/${encodeURIComponent(queueId)}/rotate-invite`,
      { method: 'POST' },
    );
  }

  async mintStreamToken(queueId: string): Promise<StreamTokenResponse> {
    return this.request<StreamTokenResponse>(
      `/api/queues/${encodeURIComponent(queueId)}/stream-token`,
      { method: 'POST' },
    );
  }

  async callTicket(
    queueId: string,
    ticketId: string,
    options?: { callerIdentity?: string },
  ): Promise<TicketMutationResponse> {
    return this.request<TicketMutationResponse>(
      `/api/queues/${encodeURIComponent(queueId)}/tickets/${encodeURIComponent(ticketId)}/call`,
      {
        method: 'POST',
        body: JSON.stringify(options ?? {}),
      },
    );
  }

  async completeTicket(queueId: string, ticketId: string): Promise<TicketMutationResponse> {
    return this.request<TicketMutationResponse>(
      `/api/queues/${encodeURIComponent(queueId)}/tickets/${encodeURIComponent(ticketId)}/complete`,
      { method: 'POST' },
    );
  }

  async moveTicketToBack(queueId: string, ticketId: string): Promise<TicketMutationResponse> {
    return this.request<TicketMutationResponse>(
      `/api/queues/${encodeURIComponent(queueId)}/tickets/${encodeURIComponent(ticketId)}/move-to-back`,
      { method: 'POST' },
    );
  }

  async cancelTicket(queueId: string, ticketId: string): Promise<TicketMutationResponse> {
    return this.request<TicketMutationResponse>(
      `/api/queues/${encodeURIComponent(queueId)}/tickets/${encodeURIComponent(ticketId)}/cancel`,
      { method: 'POST' },
    );
  }

  async banTicketDevice(
    queueId: string,
    ticketId: string,
    options?: { reason?: string },
  ): Promise<TicketMutationResponse> {
    return this.request<TicketMutationResponse>(
      `/api/queues/${encodeURIComponent(queueId)}/tickets/${encodeURIComponent(ticketId)}/ban`,
      {
        method: 'POST',
        body: JSON.stringify(options ?? {}),
      },
    );
  }

  async addWalkInTicket(
    queueId: string,
    input: WalkInTicketInput,
  ): Promise<TicketMutationResponse> {
    return this.request<TicketMutationResponse>(
      `/api/queues/${encodeURIComponent(queueId)}/walk-in`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
  }

  async listQueueBans(queueId: string): Promise<QueueBansResponse> {
    return this.request<QueueBansResponse>(
      `/api/queues/${encodeURIComponent(queueId)}/bans`,
      { method: 'GET' },
    );
  }

  async unbanQueueDevice(
    queueId: string,
    guestDeviceId: string,
  ): Promise<UnbanDeviceResponse> {
    return this.request<UnbanDeviceResponse>(
      `/api/queues/${encodeURIComponent(queueId)}/bans/${encodeURIComponent(guestDeviceId)}`,
      { method: 'DELETE' },
    );
  }

  // ---- QueueRepository (Operator Sub-Queues) ----

  async createSubQueue(queueId: string, input: CreateSubQueueInput): Promise<SubQueue> {
    return this.request<SubQueue>(
      `/api/queues/${encodeURIComponent(queueId)}/sub-queues`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
  }

  async updateSubQueue(
    queueId: string,
    subQueueId: string,
    patch: UpdateSubQueueInput,
  ): Promise<SubQueue> {
    return this.request<SubQueue>(
      `/api/queues/${encodeURIComponent(queueId)}/sub-queues/${encodeURIComponent(subQueueId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      },
    );
  }

  async deleteSubQueue(
    queueId: string,
    subQueueId: string,
  ): Promise<DeleteSubQueueResponse> {
    return this.request<DeleteSubQueueResponse>(
      `/api/queues/${encodeURIComponent(queueId)}/sub-queues/${encodeURIComponent(subQueueId)}`,
      { method: 'DELETE' },
    );
  }

  async restoreSubQueue(
    queueId: string,
    subQueueId: string,
    undoToken: string,
  ): Promise<SubQueue> {
    return this.request<SubQueue>(
      `/api/queues/${encodeURIComponent(queueId)}/sub-queues/${encodeURIComponent(subQueueId)}/restore`,
      {
        method: 'POST',
        body: JSON.stringify({ undoToken }),
      },
    );
  }

  // ---- QueueRepository (Guest zero-account) ----

  async lookupPublicQueue(code: string): Promise<PublicQueue | null> {
    const details = await this.lookupPublicQueueDetails(code);
    return details?.queue ?? null;
  }

  async lookupPublicQueueDetails(code: string): Promise<PublicQueueLookupResponse | null> {
    try {
      const res = await this.request<PublicQueueLookupResponse>(
        `/api/public/queues/lookup?code=${encodeURIComponent(code.trim().toUpperCase())}`,
        { method: 'GET' },
        { mode: 'none' },
      );
      return {
        queue: res.queue,
        store: res.store ?? null,
        matchedSubQueue: res.matchedSubQueue ?? null,
        subQueuePickerEnabled: res.subQueuePickerEnabled ?? res.queue.subQueuePickerEnabled ?? false,
        availableSubQueues: res.availableSubQueues ?? [],
      };
    } catch (err) {
      if (err instanceof D1AdapterError && err.status === 404) return null;
      throw err;
    }
  }

  async joinQueueAsGuest(input: GuestJoinInput): Promise<GuestTicketStateResponse> {
    return this.request<GuestTicketStateResponse>(
      '/api/public/queues/join',
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
      { mode: 'none' },
    );
  }

  async getGuestTicketState(
    ticketId: string,
    ticketToken: string,
    options?: { fcmToken?: string | null; alarmMode?: boolean; locale?: GuestJoinInput['locale'] },
  ): Promise<GuestTicketStateResponse> {
    const headers: Record<string, string> = {};
    if (options?.fcmToken) {
      headers['X-Qalart-Fcm-Token'] = options.fcmToken;
    }
    if (typeof options?.alarmMode === 'boolean') {
      headers['X-Qalart-Alarm-Mode'] = options.alarmMode ? '1' : '0';
    }
    if (options?.locale) {
      headers['X-Qalart-Locale'] = options.locale;
    }
    return this.request<GuestTicketStateResponse>(
      `/api/tickets/${encodeURIComponent(ticketId)}/state`,
      { method: 'GET', headers },
      { mode: 'ticket', ticketToken },
    );
  }

  async cancelGuestTicket(
    ticketId: string,
    ticketToken: string,
  ): Promise<GuestTicketStateResponse> {
    return this.request<GuestTicketStateResponse>(
      `/api/tickets/${encodeURIComponent(ticketId)}/cancel`,
      { method: 'POST' },
      { mode: 'ticket', ticketToken },
    );
  }

  async switchTicketSubQueue(
    ticketId: string,
    ticketToken: string,
    input: SwitchSubQueueInput,
  ): Promise<GuestTicketStateResponse> {
    return this.request<GuestTicketStateResponse>(
      `/api/tickets/${encodeURIComponent(ticketId)}/switch-sub-queue`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
      { mode: 'ticket', ticketToken },
    );
  }

  async markTicketEnRoute(
    ticketId: string,
    ticketToken: string,
  ): Promise<GuestTicketStateResponse> {
    return this.request<GuestTicketStateResponse>(
      `/api/tickets/${encodeURIComponent(ticketId)}/en-route`,
      { method: 'POST' },
      { mode: 'ticket', ticketToken },
    );
  }

  async updateGuestAlertPrefs(
    ticketId: string,
    ticketToken: string,
    input: GuestAlertPrefsInput,
  ): Promise<GuestTicketStateResponse> {
    return this.request<GuestTicketStateResponse>(
      `/api/tickets/${encodeURIComponent(ticketId)}/alert-prefs`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      },
      { mode: 'ticket', ticketToken },
    );
  }

  async registerOperatorDevice(
    input: OperatorDeviceRegistrationInput,
  ): Promise<OperatorDevice> {
    return this.request<OperatorDevice>('/api/operator/devices', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  // ---- CatalogRepository ----

  async getCatalog(): Promise<CatalogSnapshot> {
    return this.request<CatalogSnapshot>('/api/catalog', { method: 'GET' });
  }

  async createCategory(input: CreateCatalogCategoryInput): Promise<CatalogCategory> {
    return this.request<CatalogCategory>('/api/catalog/categories', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  async updateCategory(
    categoryId: string,
    patch: UpdateCatalogCategoryInput,
  ): Promise<CatalogCategory> {
    return this.request<CatalogCategory>(
      `/api/catalog/categories/${encodeURIComponent(categoryId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      },
    );
  }

  async deleteCategory(categoryId: string): Promise<void> {
    await this.request<{ deleted: boolean }>(
      `/api/catalog/categories/${encodeURIComponent(categoryId)}`,
      { method: 'DELETE' },
    );
  }

  async createItem(input: CreateCatalogItemInput): Promise<CatalogItem> {
    return this.request<CatalogItem>('/api/catalog/items', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  async updateItem(itemId: string, patch: UpdateCatalogItemInput): Promise<CatalogItem> {
    return this.request<CatalogItem>(
      `/api/catalog/items/${encodeURIComponent(itemId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      },
    );
  }

  async deleteItem(itemId: string): Promise<void> {
    await this.request<{ deleted: boolean }>(
      `/api/catalog/items/${encodeURIComponent(itemId)}`,
      { method: 'DELETE' },
    );
  }

  async bulkItems(input: CatalogBulkActionInput): Promise<{ affected: number }> {
    return this.request<{ affected: number }>('/api/catalog/items/bulk', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  async importCsvRows(
    rows: CatalogCsvRow[],
    duplicatePolicy: CatalogDuplicatePolicy,
  ): Promise<CatalogImportResult> {
    return this.request<CatalogImportResult>('/api/catalog/import', {
      method: 'POST',
      body: JSON.stringify({ rows, duplicatePolicy }),
    });
  }

  async mintImageUploadToken(): Promise<ImageUploadTokenResponse> {
    return this.request<ImageUploadTokenResponse>('/api/images/upload-token', {
      method: 'POST',
    });
  }

  async uploadImage(file: Blob | File): Promise<UploadedImageResponse> {
    if (!this.baseUrl) {
      throw new D1AdapterError(0, 'NEXT_PUBLIC_API_BASE_URL is not configured.');
    }
    const tokenRes = await this.mintImageUploadToken();
    const form = new FormData();
    form.append('file', file, file instanceof File ? file.name : 'upload.bin');

    const response = await this.fetchImpl(`${this.baseUrl}/v1/images`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenRes.streamToken}`,
      },
      body: form,
      cache: 'no-store',
    });

    if (!response.ok) {
      let message = `HTTP ${response.status}`;
      let code: string | undefined;
      try {
        const body = (await response.json()) as { error?: string; code?: string };
        if (body?.error) message = body.error;
        if (typeof body?.code === 'string' && body.code.length > 0) code = body.code;
      } catch {
        // Keep status-based message.
      }
      throw new D1AdapterError(response.status, message, code);
    }

    return (await response.json()) as UploadedImageResponse;
  }

  async deleteImage(imagePath: string): Promise<void> {
    if (!this.baseUrl) {
      throw new D1AdapterError(0, 'NEXT_PUBLIC_API_BASE_URL is not configured.');
    }
    const tokenRes = await this.mintImageUploadToken();
    const response = await this.fetchImpl(`${this.baseUrl}${imagePath}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${tokenRes.streamToken}`,
      },
      cache: 'no-store',
    });
    if (!response.ok && response.status !== 404) {
      throw new D1AdapterError(response.status, `HTTP ${response.status}`);
    }
  }

  async getPublicCatalog(operatorId: string): Promise<PublicCatalogResponse | null> {
    try {
      return await this.request<PublicCatalogResponse>(
        `/api/public/catalog/${encodeURIComponent(operatorId)}`,
        { method: 'GET' },
        { mode: 'none' },
      );
    } catch (err) {
      if (err instanceof D1AdapterError && err.status === 404) return null;
      throw err;
    }
  }

  // ---- Product Menu Mode, Counter POS Orders & Change Requests (Ticket #23) ----

  async getPublicCatalogByQueueCode(code: string): Promise<PublicCatalogResponse | null> {
    try {
      return await this.request<PublicCatalogResponse>(
        `/api/public/queues/${encodeURIComponent(code.trim().toUpperCase())}/catalog`,
        { method: 'GET' },
        { mode: 'none' },
      );
    } catch (err) {
      if (err instanceof D1AdapterError && err.status === 404) return null;
      throw err;
    }
  }

  async updateTicketOrder(
    queueId: string,
    ticketId: string,
    items: OrderItemInput[],
  ): Promise<TicketMutationResponse> {
    return this.request<TicketMutationResponse>(
      `/api/queues/${encodeURIComponent(queueId)}/tickets/${encodeURIComponent(ticketId)}/order`,
      {
        method: 'PUT',
        body: JSON.stringify({ items }),
      },
    );
  }

  async submitTicketChangeRequest(
    ticketId: string,
    ticketToken: string,
    items: OrderItemInput[],
  ): Promise<GuestTicketStateResponse> {
    return this.request<GuestTicketStateResponse>(
      `/api/tickets/${encodeURIComponent(ticketId)}/change-request`,
      {
        method: 'POST',
        body: JSON.stringify({ items }),
      },
      { mode: 'ticket', ticketToken },
    );
  }

  async cancelTicketChangeRequest(
    ticketId: string,
    ticketToken: string,
  ): Promise<GuestTicketStateResponse> {
    return this.request<GuestTicketStateResponse>(
      `/api/tickets/${encodeURIComponent(ticketId)}/change-request`,
      { method: 'DELETE' },
      { mode: 'ticket', ticketToken },
    );
  }

  async approveTicketChangeRequest(
    queueId: string,
    ticketId: string,
  ): Promise<TicketMutationResponse> {
    return this.request<TicketMutationResponse>(
      `/api/queues/${encodeURIComponent(queueId)}/tickets/${encodeURIComponent(ticketId)}/change-request/approve`,
      { method: 'POST' },
    );
  }

  async declineTicketChangeRequest(
    queueId: string,
    ticketId: string,
  ): Promise<TicketMutationResponse> {
    return this.request<TicketMutationResponse>(
      `/api/queues/${encodeURIComponent(queueId)}/tickets/${encodeURIComponent(ticketId)}/change-request/decline`,
      { method: 'POST' },
    );
  }

  // ---- TeamRepository ----

  async listTeams(): Promise<TeamsListResponse> {
    return this.request<TeamsListResponse>('/api/teams', { method: 'GET' });
  }

  async createTeam(input: CreateTeamInput): Promise<TeamDetailResponse> {
    return this.request<TeamDetailResponse>('/api/teams', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  async getTeamDetail(teamId: string): Promise<TeamDetailResponse> {
    return this.request<TeamDetailResponse>(
      `/api/teams/${encodeURIComponent(teamId)}`,
      { method: 'GET' },
    );
  }

  async updateTeam(
    teamId: string,
    patch: UpdateTeamInput,
  ): Promise<TeamDetailResponse> {
    return this.request<TeamDetailResponse>(
      `/api/teams/${encodeURIComponent(teamId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      },
    );
  }

  async inviteMember(
    teamId: string,
    input: CreateTeamInvitationInput,
  ): Promise<TeamInvitation> {
    return this.request<TeamInvitation>(
      `/api/teams/${encodeURIComponent(teamId)}/invitations`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
  }

  async cancelInvitation(teamId: string, invitationId: string): Promise<void> {
    await this.request<{ cancelled: boolean }>(
      `/api/teams/${encodeURIComponent(teamId)}/invitations/${encodeURIComponent(invitationId)}`,
      { method: 'DELETE' },
    );
  }

  async acceptInvitation(invitationId: string): Promise<TeamDetailResponse> {
    return this.request<TeamDetailResponse>(
      `/api/team-invitations/${encodeURIComponent(invitationId)}/accept`,
      { method: 'POST' },
    );
  }

  async rejectInvitation(invitationId: string): Promise<void> {
    await this.request<{ rejected: boolean }>(
      `/api/team-invitations/${encodeURIComponent(invitationId)}/reject`,
      { method: 'POST' },
    );
  }

  async updateMyMemberProfile(
    teamId: string,
    patch: UpdateTeamMemberInput,
  ): Promise<TeamMember> {
    return this.request<TeamMember>(
      `/api/teams/${encodeURIComponent(teamId)}/me`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      },
    );
  }

  async updateMemberProfile(
    teamId: string,
    memberUid: string,
    patch: UpdateTeamMemberByOwnerInput,
  ): Promise<TeamMember> {
    return this.request<TeamMember>(
      `/api/teams/${encodeURIComponent(teamId)}/members/${encodeURIComponent(memberUid)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      },
    );
  }

  async removeMember(teamId: string, memberUid: string): Promise<void> {
    await this.request<{ removed: boolean }>(
      `/api/teams/${encodeURIComponent(teamId)}/members/${encodeURIComponent(memberUid)}`,
      { method: 'DELETE' },
    );
  }

  async leaveTeam(teamId: string): Promise<void> {
    await this.request<{ left: boolean }>(
      `/api/teams/${encodeURIComponent(teamId)}/leave`,
      { method: 'POST' },
    );
  }

  async deleteTeam(teamId: string): Promise<void> {
    await this.request<{ deleted: boolean }>(
      `/api/teams/${encodeURIComponent(teamId)}`,
      { method: 'DELETE' },
    );
  }

  async mintUserStreamToken(): Promise<UserStreamTokenResponse> {
    return this.request<UserStreamTokenResponse>('/api/stream-token/user', {
      method: 'POST',
    });
  }

  // =========================================================================
  // Ledger & Hub Repository (Ticket #25)
  // =========================================================================

  async listBurdens(fromMs: number, toMs: number): Promise<BurdensListResponse> {
    const qs = new URLSearchParams({
      from: String(Math.floor(fromMs)),
      to: String(Math.floor(toMs)),
    });
    return this.request<BurdensListResponse>(`/api/ledger/burdens?${qs.toString()}`);
  }

  async createBurden(input: CreateBurdenInput): Promise<CreateBurdenResponse> {
    return this.request<CreateBurdenResponse>('/api/ledger/burdens', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  async deleteBurden(burdenId: string): Promise<void> {
    await this.request<{ deleted: boolean }>(
      `/api/ledger/burdens/${encodeURIComponent(burdenId)}`,
      { method: 'DELETE' },
    );
  }

  async createCustomBurdenCategory(name: string): Promise<CustomBurdenCategory> {
    return this.request<CustomBurdenCategory>('/api/ledger/custom-categories', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
  }

  async deleteCustomBurdenCategory(categoryId: string): Promise<void> {
    await this.request<{ deleted: boolean }>(
      `/api/ledger/custom-categories/${encodeURIComponent(categoryId)}`,
      { method: 'DELETE' },
    );
  }

  async createBurdenPreset(input: CreateBurdenPresetInput): Promise<BurdenPresetRecord> {
    return this.request<BurdenPresetRecord>('/api/ledger/presets', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  async deleteBurdenPreset(presetId: string): Promise<void> {
    await this.request<{ deleted: boolean }>(
      `/api/ledger/presets/${encodeURIComponent(presetId)}`,
      { method: 'DELETE' },
    );
  }

  async confirmBurdenPreset(
    presetId: string,
  ): Promise<{ burden: BurdenEntry; preset: BurdenPresetRecord }> {
    return this.request<{ burden: BurdenEntry; preset: BurdenPresetRecord }>(
      `/api/ledger/presets/${encodeURIComponent(presetId)}/confirm`,
      { method: 'POST' },
    );
  }

  async dismissBurdenPreset(presetId: string): Promise<BurdenPresetRecord> {
    return this.request<BurdenPresetRecord>(
      `/api/ledger/presets/${encodeURIComponent(presetId)}/dismiss`,
      { method: 'POST' },
    );
  }

  async updateMonthlyGoal(
    monthlyGoalMinor: number | null,
  ): Promise<{ monthlyGoalMinor: number | null }> {
    return this.request<{ monthlyGoalMinor: number | null }>('/api/hub/goal', {
      method: 'PATCH',
      body: JSON.stringify({ monthlyGoalMinor }),
    });
  }

  async getHubSummary(
    fromMs: number,
    toMs: number,
    tzOffsetMinutes?: number,
  ): Promise<HubSummaryResponse> {
    const qs = new URLSearchParams({
      from: String(Math.floor(fromMs)),
      to: String(Math.floor(toMs)),
    });
    if (typeof tzOffsetMinutes === 'number' && Number.isFinite(tzOffsetMinutes)) {
      qs.set('tzOffsetMinutes', String(Math.trunc(tzOffsetMinutes)));
    }
    return this.request<HubSummaryResponse>(`/api/hub/summary?${qs.toString()}`);
  }

  async getHubExport(
    fromMs: number,
    toMs: number,
    tzOffsetMinutes?: number,
  ): Promise<HubExportResponse> {
    const qs = new URLSearchParams({
      from: String(Math.floor(fromMs)),
      to: String(Math.floor(toMs)),
    });
    if (typeof tzOffsetMinutes === 'number' && Number.isFinite(tzOffsetMinutes)) {
      qs.set('tzOffsetMinutes', String(Math.trunc(tzOffsetMinutes)));
    }
    return this.request<HubExportResponse>(`/api/hub/export?${qs.toString()}`);
  }

  async listArchivedQueues(
    options: { q?: string; limit?: number } = {},
  ): Promise<ArchiveQueuesResponse> {
    const qs = new URLSearchParams();
    if (options.q?.trim()) qs.set('q', options.q.trim());
    if (typeof options.limit === 'number' && Number.isFinite(options.limit)) {
      qs.set('limit', String(Math.floor(options.limit)));
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return this.request<ArchiveQueuesResponse>(`/api/archive/queues${suffix}`);
  }

  async listArchivedTickets(
    options: { q?: string; limit?: number } = {},
  ): Promise<ArchiveTicketsResponse> {
    const qs = new URLSearchParams();
    if (options.q?.trim()) qs.set('q', options.q.trim());
    if (typeof options.limit === 'number' && Number.isFinite(options.limit)) {
      qs.set('limit', String(Math.floor(options.limit)));
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return this.request<ArchiveTicketsResponse>(`/api/archive/tickets${suffix}`);
  }

  async listArchivedQueueTickets(
    queueId: string,
    options: { q?: string; limit?: number } = {},
  ): Promise<ArchiveTicketsResponse> {
    const qs = new URLSearchParams();
    if (options.q?.trim()) qs.set('q', options.q.trim());
    if (typeof options.limit === 'number' && Number.isFinite(options.limit)) {
      qs.set('limit', String(Math.floor(options.limit)));
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return this.request<ArchiveTicketsResponse>(
      `/api/archive/queues/${encodeURIComponent(queueId)}/tickets${suffix}`,
    );
  }

  async deleteArchivedQueues(ids: string[]): Promise<ArchiveDeleteResponse> {
    return this.request<ArchiveDeleteResponse>('/api/archive/queues/delete', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    });
  }

  async deleteArchivedTickets(ids: string[]): Promise<ArchiveDeleteResponse> {
    return this.request<ArchiveDeleteResponse>('/api/archive/tickets/delete', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    });
  }
}
