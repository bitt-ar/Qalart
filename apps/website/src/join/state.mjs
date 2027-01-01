// Pure state helpers for the web join page (no DOM, no fetch).

export function parseJoinCodePath(pathname) {
  const m = /^\/j\/([A-Za-z0-9]{6,16})$/.exec(pathname ?? '');
  return m ? m[1].toUpperCase() : null;
}

/** guestDeviceId from crypto.getRandomValues bytes; shape matches DEVICE_ID_RE (packages/shared). */
export function makeDeviceId(randomBytes) {
  const bytes = randomBytes(16);
  let hex = '';
  for (const b of bytes) hex += b.toString(16).padStart(2, '0');
  return 'web-' + hex;
}

/** Maps an API status + its English server message to a stable kind the page localizes. */
export function classifyApiError(status, message) {
  const msg = String(message ?? '').toLowerCase();
  if (status === 0) return 'network';
  if (msg.includes('token')) return 'unauthorized';
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'banned';
  if (msg.includes('paused')) return 'paused';
  if (msg.includes('sub-queue') && msg.includes('occupied')) return 'sub-occupied';
  if (msg.includes('sub-queue') && (msg.includes('capacity') || msg.includes('full'))) return 'sub-full';
  if (msg.includes('sub-queue')) return 'sub-hidden';
  if (msg.includes('closed')) return 'closed';
  if (status === 409 && (msg.includes('capacity') || msg.includes('full'))) return 'full';
  if (status === 404) return 'notfound';
  if (status === 429) return 'ratelimit';
  return 'generic';
}

export function callKeyFor(ticket) {
  if (!ticket || ticket.status !== 'called') return null;
  return `${ticket.calledAtMs ?? 0}:${ticket.eventSeq ?? 0}`;
}

export function shouldRing({ prev, next, soundOn, unlocked, answeredKey }) {
  if (!next || next.status !== 'called' || !soundOn || !unlocked) return false;
  const key = callKeyFor(next);
  if (!key || key === answeredKey) return false;
  const prevKey = typeof prev === 'string' ? prev : prev ? callKeyFor(prev) : null;
  return key !== prevKey;
}

/** The stream edge heartbeats every 25s; 60s of silence means the connection is dead. */
export const STREAM_SILENCE_MS = 60000;

/** Arms a one-shot timer; poke() on every received chunk, clear() when the stream ends. */
export function createSilenceWatcher({ timeoutMs = STREAM_SILENCE_MS, onSilence, setTimeoutImpl = setTimeout, clearTimeoutImpl = clearTimeout }) {
  let timer = null;
  const clear = () => {
    if (timer !== null) {
      clearTimeoutImpl(timer);
      timer = null;
    }
  };
  const poke = () => {
    clear();
    timer = setTimeoutImpl(() => {
      timer = null;
      onSilence();
    }, timeoutMs);
  };
  return { poke, clear };
}

/** Fallback polling: every 20s, doubling on errors up to 2 minutes. */
export function pollDelayMs(failures) {
  const step = Math.min(Math.max(0, failures | 0), 3);
  return Math.min(20000 * 2 ** step, 120000);
}

/**
 * Wait before reconnecting a refused stream (429/503): honour Retry-After in
 * seconds (at most 60s), never below the current backoff, and the next backoff
 * keeps growing instead of going back to 1s.
 */
export function streamRefusedDelayMs(retryAfterHeader, backoffMs) {
  const backoff = Number.isFinite(backoffMs) && backoffMs > 0 ? backoffMs : 1000;
  const secs = Number(retryAfterHeader);
  const retryMs = Number.isFinite(secs) && secs > 0 ? Math.min(secs * 1000, 60000) : 0;
  const delayMs = Math.max(backoff, retryMs);
  return { delayMs, nextBackoffMs: Math.min(Math.max(delayMs, backoff * 2), 60000) };
}

/** Message kind blocking the join view for this lookup, or null when joining may proceed. */
export function lookupBlockKind(lookup) {
  const queue = lookup?.queue;
  if (!queue) return null;
  if (queue.status === 'closed') return 'closed';
  if (queue.status === 'paused') return 'paused';
  const matched = lookup.matchedSubQueue;
  if (matched && matched.effectiveAvailability && matched.effectiveAvailability !== 'open') {
    return matched.effectiveAvailability === 'occupied'
      ? 'sub-occupied'
      : matched.effectiveAvailability === 'full'
        ? 'sub-full'
        : 'sub-hidden';
  }
  return null;
}

/**
 * Sub-Queue chips for the join form. A scanned Sub-Queue code matches one
 * Sub-Queue: show only it, selected and not switchable. Chips with a choice
 * only when there is no match and the picker is on; without the picker the
 * first available Sub-Queue stays the silent default, as before.
 */
export function joinSubQueueChoice(lookup, preserveSubId = null) {
  const matched = lookup?.matchedSubQueue ?? null;
  const available = Array.isArray(lookup?.availableSubQueues) ? lookup.availableSubQueues : [];
  if (matched) return { chips: [matched], selectedId: matched.id, switchable: false };
  const pickerOn = Boolean(lookup?.subQueuePickerEnabled);
  const chips = pickerOn ? available : [];
  const selectedId =
    preserveSubId && available.some((s) => s.id === preserveSubId)
      ? preserveSubId
      : (available[0]?.id ?? null);
  return { chips, selectedId, switchable: pickerOn && chips.length > 0 };
}

export function displayTicketCode(code) {
  return String(code ?? '').replace(/^#/, '').padStart(3, '0');
}

export function nowServingDisplay(queue, ownCode) {
  const seq = queue?.nowServingSeq;
  if (!seq || seq <= 0) return null;
  const shown = String(seq).padStart(3, '0');
  return shown === ownCode ? null : shown;
}

export function stepIndexFor(status) {
  return status === 'waiting' ? 1 : 2;
}

/** The lookup payload carries no queue-wide waiting count; use what it does carry, else null. */
export function waitingNow(lookup) {
  if (!lookup) return null;
  const q = lookup.queue?.waitingCount;
  if (typeof q === 'number' && Number.isFinite(q)) return q;
  const sub = lookup.matchedSubQueue;
  if (sub && typeof sub.waitingCount === 'number') return sub.waitingCount;
  if (sub && typeof sub.activeCount === 'number') return sub.activeCount;
  return null;
}

const TICKET_FIELDS = ['deviceId', 'guestName', 'soundOn', 'rungCallKey', 'answeredCallKey'];

export function serializeTicket(rec) {
  return JSON.stringify(rec);
}

export function parseTicket(raw) {
  if (!raw) return null;
  try {
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== 'object') return null;
    if (typeof obj.ticketId !== 'string' || !obj.ticketId) return null;
    if (typeof obj.ticketToken !== 'string' || !obj.ticketToken) return null;
    if (typeof obj.queueCode !== 'string' || !obj.queueCode) return null;
    const out = { ticketId: obj.ticketId, ticketToken: obj.ticketToken, queueCode: obj.queueCode };
    for (const f of TICKET_FIELDS) if (f in obj) out[f] = obj[f];
    return out;
  } catch {
    return null;
  }
}

/** The Ticket handed over in the address after `#` when the iPhone steps sheet opens. */
export function serializeHashTicket({ ticketId, ticketToken }) {
  const p = new URLSearchParams({ ticket: ticketId, token: ticketToken });
  return '#' + p.toString();
}

export function parseHashTicket(hash) {
  if (!hash || hash === '#') return null;
  try {
    const p = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
    const ticketId = p.get('ticket');
    const ticketToken = p.get('token');
    if (!ticketId || !ticketToken) return null;
    return { ticketId, ticketToken };
  } catch {
    return null;
  }
}
