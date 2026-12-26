import type { Store, StoreRepository, StoreUpdateInput } from '@qalart/shared';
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
export class D1Adapter implements StoreRepository {
  private readonly baseUrl: string;
  private readonly getIdToken: () => Promise<string | null>;
  private readonly fetchImpl: typeof fetch;

  constructor(options: D1AdapterOptions) {
    this.baseUrl = (options.baseUrl ?? getApiBaseUrl()).trim().replace(/\/+$/, '');
    this.getIdToken = options.getIdToken;
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    if (!this.baseUrl) {
      throw new D1AdapterError(0, 'NEXT_PUBLIC_API_BASE_URL is not configured.');
    }

    const idToken = await this.getIdToken();
    const headers = new Headers(init.headers);
    headers.set('Accept', 'application/json');
    if (idToken) {
      headers.set('Authorization', `Bearer ${idToken}`);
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

  async getMyStore(): Promise<Store> {
    return this.request<Store>('/api/store/me', { method: 'GET' });
  }

  async updateMyStore(patch: StoreUpdateInput): Promise<Store> {
    return this.request<Store>('/api/store/me', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  }
}
