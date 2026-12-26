import type {
  CreateQueueInput,
  CreateSubQueueInput,
  DeleteSubQueueResponse,
  GuestAlertPrefsInput,
  GuestJoinInput,
  GuestTicketStateResponse,
  MainQueue,
  OperatorDevice,
  OperatorDeviceRegistrationInput,
  PublicQueue,
  PublicQueueLookupResponse,
  QueueRepository,
  QueueStateResponse,
  Store,
  StoreRepository,
  StoreUpdateInput,
  StreamTokenResponse,
  SubQueue,
  SwitchSubQueueInput,
  TicketMutationResponse,
  UpdateQueueInput,
  UpdateSubQueueInput,
} from '@qalart/shared';
import { getApiBaseUrl } from './config';

export class D1AdapterError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'D1AdapterError';
    this.status = status;
  }
}

export interface D1AdapterOptions {
  baseUrl?: string;
  getIdToken: () => Promise<string | null>;
  fetchImpl?: typeof fetch;
}

/**
 * Persistence Seam adapter backed by the Cloudflare Worker `/api/*` + D1 SQLite control plane.
 * Strictly event-driven (zero background polling timers).
 */
export class D1Adapter implements StoreRepository, QueueRepository {
  private readonly baseUrl: string;
  private readonly getIdToken: () => Promise<string | null>;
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

    const headers = new Headers(init.headers);
    headers.set('Accept', 'application/json');
    if (auth.mode === 'operator') {
      const idToken = await this.getIdToken();
      if (idToken) {
        headers.set('Authorization', `Bearer ${idToken}`);
      }
    } else if (auth.mode === 'ticket' && auth.ticketToken) {
      headers.set('Authorization', `Bearer ${auth.ticketToken}`);
    }
    if (init.body !== undefined && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
      ...init,
      headers,
      cache: 'no-store',
    });

    if (!response.ok) {
      let message = `HTTP ${response.status}`;
      try {
        const body = (await response.json()) as { error?: string };
        if (body?.error) message = body.error;
      } catch {
        // Keep status-based message.
      }
      throw new D1AdapterError(response.status, message);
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
  ): Promise<GuestTicketStateResponse> {
    return this.request<GuestTicketStateResponse>(
      `/api/tickets/${encodeURIComponent(ticketId)}/state`,
      { method: 'GET' },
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
}
