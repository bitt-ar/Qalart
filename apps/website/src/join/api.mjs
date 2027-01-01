// Same-origin API calls for the web join page. The fetch implementation is injected for tests.

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function createApi(fetchImpl) {
  const doFetch = fetchImpl ?? ((input, init) => fetch(input, init));

  async function request(path, init = {}) {
    let res;
    try {
      res = await doFetch(path, { cache: 'no-store', ...init });
    } catch {
      throw new ApiError(0, 'network');
    }
    let body = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    if (!res.ok) {
      const message = body && typeof body.error === 'string' ? body.error : '';
      throw new ApiError(res.status, message);
    }
    return body;
  }

  const authHeaders = (token, extra = {}) => ({
    Accept: 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  });

  return {
    lookup(code) {
      const c = String(code).trim().toUpperCase();
      return request(`/api/public/queues/lookup?code=${encodeURIComponent(c)}`, {
        headers: authHeaders(null),
      });
    },

    catalog(code) {
      const c = String(code).trim().toUpperCase();
      return request(`/api/public/queues/${encodeURIComponent(c)}/catalog`, {
        headers: authHeaders(null),
      });
    },

    join({ code, deviceId, guestName, locale, subQueueId, orderItems }) {
      const name = typeof guestName === 'string' ? guestName.trim() : '';
      const lines = (Array.isArray(orderItems) ? orderItems : [])
        .filter((l) => l && l.qty > 0)
        .map((l) => ({ itemId: l.itemId, ...(l.variantId ? { variantId: l.variantId } : {}), qty: l.qty }));
      const body = {
        code: String(code).trim().toUpperCase(),
        guestDeviceId: deviceId,
        client: 'web',
        ...(locale ? { locale } : {}),
        ...(name ? { guestName: name } : {}),
        ...(subQueueId ? { subQueueId } : {}),
        ...(lines.length ? { orderItems: lines } : {}),
      };
      return request('/api/public/queues/join', {
        method: 'POST',
        headers: authHeaders(null, { 'Content-Type': 'application/json' }),
        body: JSON.stringify(body),
      });
    },

    getState(ticketId, ticketToken) {
      return request(`/api/tickets/${encodeURIComponent(ticketId)}/state`, {
        headers: authHeaders(ticketToken),
      });
    },

    enRoute(ticketId, ticketToken) {
      return request(`/api/tickets/${encodeURIComponent(ticketId)}/en-route`, {
        method: 'POST',
        headers: authHeaders(ticketToken),
      });
    },

    cancel(ticketId, ticketToken) {
      return request(`/api/tickets/${encodeURIComponent(ticketId)}/cancel`, {
        method: 'POST',
        headers: authHeaders(ticketToken),
      });
    },

    webPushKey() {
      return request('/api/public/web-push-key', { headers: authHeaders(null) });
    },

    putWebPush(ticketId, ticketToken, subscription) {
      return request(`/api/tickets/${encodeURIComponent(ticketId)}/web-push`, {
        method: 'PUT',
        headers: authHeaders(ticketToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify(subscription),
      });
    },
  };
}
