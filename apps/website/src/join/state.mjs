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
  // Names of products are inside these messages ("Full breakfast"), so they are matched first.
  if (/^(item|catalog item|variant) "/.test(msg)) return 'item-gone';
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
 * Guest joins the Main Queue, like in the app.
 */
export function joinSubQueueChoice(lookup, preserveSubId = null) {
  const matched = lookup?.matchedSubQueue ?? null;
  const available = Array.isArray(lookup?.availableSubQueues) ? lookup.availableSubQueues : [];
  if (matched) return { chips: [matched], selectedId: matched.id, switchable: false };
  const chips = lookup?.subQueuePickerEnabled ? available : [];
  const selectedId = chips.some((s) => s.id === preserveSubId) ? preserveSubId : (chips[0]?.id ?? null);
  return { chips, selectedId, switchable: chips.length > 0 };
}

/* ---------- product menu tray (mirrors apps/mobile/src/lib/menu-cart.ts) ---------- */

export function trayLineKey(itemId, variantId) {
  return `${itemId}::${variantId ?? ''}`;
}

export function toMinorUnits(price) {
  return Math.max(0, Math.round(price * 100));
}

export function effectivePriceMinor(item, variant) {
  return toMinorUnits(variant && variant.price > 0 ? variant.price : item.price);
}

export function minPriceMinor(item) {
  return item.variants.length > 0
    ? Math.min(...item.variants.map((v) => effectivePriceMinor(item, v)))
    : toMinorUnits(item.price);
}

export function isItemOutOfStock(item) {
  return item.trackStock && Math.max(0, Math.floor(item.stock ?? 0)) <= 0;
}

/** One adjust step, exactly like useMenuCart: tracked stock is shared across choices, a line caps at 99. */
export function trayAdjust(cart, item, variantId, delta) {
  const next = { ...cart };
  const key = trayLineKey(item.id, variantId);
  const current = next[key]?.qty ?? 0;
  const otherQty = Object.values(cart)
    .filter((line) => line.itemId === item.id && line.variantId !== (variantId ?? null))
    .reduce((sum, line) => sum + line.qty, 0);
  let nextQty = current + delta;
  if (item.trackStock) {
    const stockCap = Math.max(0, Math.floor(item.stock ?? 0));
    nextQty = Math.min(nextQty, Math.max(0, stockCap - otherQty));
  }
  if (nextQty <= 0) delete next[key];
  else next[key] = { itemId: item.id, variantId: variantId ?? null, qty: Math.min(99, nextQty) };
  return next;
}

export function trayQtyForItem(cart, itemId) {
  let total = 0;
  for (const line of Object.values(cart)) if (line.itemId === itemId) total += line.qty;
  return total;
}

export function traySummary(cart, items) {
  const byId = new Map(items.map((it) => [it.id, it]));
  let count = 0;
  let totalMinor = 0;
  for (const line of Object.values(cart)) {
    const item = byId.get(line.itemId);
    if (!item) continue;
    const variant = line.variantId ? item.variants.find((v) => v.id === line.variantId) : null;
    count += line.qty;
    totalMinor += effectivePriceMinor(item, variant) * line.qty;
  }
  return { count, totalMinor };
}

export function trayOrderItems(cart) {
  return Object.values(cart)
    .filter((line) => line.qty > 0)
    .map((line) => ({ itemId: line.itemId, variantId: line.variantId ?? null, qty: line.qty }));
}

/** After a fresh catalog: drop lines that are no longer possible, clamp the rest to remaining stock. */
export function pruneTray(cart, items) {
  const byId = new Map(items.map((it) => [it.id, it]));
  const next = {};
  const remaining = new Map();
  for (const line of Object.values(cart)) {
    const item = byId.get(line.itemId);
    if (!item) continue;
    if (line.variantId && !item.variants.some((v) => v.id === line.variantId)) continue;
    let qty = Math.min(99, line.qty);
    if (item.trackStock) {
      if (!remaining.has(item.id)) remaining.set(item.id, Math.max(0, Math.floor(item.stock ?? 0)));
      qty = Math.min(qty, remaining.get(item.id));
      if (qty <= 0) continue;
      remaining.set(item.id, remaining.get(item.id) - qty);
    }
    if (qty <= 0) continue;
    next[trayLineKey(line.itemId, line.variantId)] = { itemId: line.itemId, variantId: line.variantId ?? null, qty };
  }
  return next;
}

export function showCategoryTabs(categories, items) {
  return categories.length > 1 || items.length > 6;
}

export function tabCategories(categories, items, allLabel) {
  const all = { id: 'all', label: allLabel };
  return showCategoryTabs(categories, items)
    ? [all, ...categories.map((c) => ({ id: c.id, label: c.name }))]
    : [all];
}

export function visibleMenuItems(items, activeCatId, tabsShown) {
  return activeCatId === 'all' || !tabsShown ? items : items.filter((it) => it.categoryId === activeCatId);
}

export function isProductMenu(lookup) {
  return lookup?.store?.queueMode === 'product_menu';
}

/** Dock button for the tray: confirm with items, else join-without-ordering unless the shop forbids it (app: !== false). */
export function menuDockMode({ count, allowJoinWithoutOrdering }) {
  if (count > 0) return 'confirm';
  return allowJoinWithoutOrdering !== false ? 'joinWithoutOrdering' : 'confirmDisabled';
}

function currencyLabel(currency, locale) {
  if (locale !== 'ar') return currency;
  const part = new Intl.NumberFormat('ar-u-nu-latn', { style: 'currency', currency })
    .formatToParts(0)
    .find((x) => x.type === 'currency')?.value;
  const clean = part?.replace(/[\u200e\u200f]/g, '').replace(/\.$/, '').trim();
  return clean || currency;
}

export function moneyPartsMinor(minor, currency, locale) {
  const major = minor / 100;
  const whole = Math.abs(major - Math.round(major)) < 0.001;
  const num = major.toLocaleString(locale === 'ar' ? 'en' : locale, {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return { num, cur: currencyLabel(currency, locale) };
}

/** Money as the app counter shows it: whole majors without decimals, currency code (local short form in Arabic). */
export function formatMoneyMinor(minor, currency, locale) {
  const { num, cur } = moneyPartsMinor(minor, currency, locale);
  return `${num} ${cur}`;
}

/** The guest's order for the waiting pass, from the Ticket state the server already sends. */
export function passOrderSummary(ticket) {
  const lines = (ticket?.orderItems ?? [])
    .filter((line) => line && line.qty > 0)
    .map((line) => ({
      qty: line.qty,
      name: line.name ?? '',
      variantLabel: line.variantLabel ?? null,
      lineTotalMinor: line.lineTotalMinor ?? 0,
    }));
  const totalMinor = Number.isFinite(ticket?.orderTotalMinor)
    ? ticket.orderTotalMinor
    : lines.reduce((sum, line) => sum + line.lineTotalMinor, 0);
  return { lines, totalMinor };
}

/** Bundled lookForItem returns `/assets/library/c_<id>.webp`; the site copies that picture hashed. */
export function libraryIdFromCutout(cutout) {
  const m = /^\/assets\/library\/c_(.+)\.webp$/.exec(cutout ?? '');
  return m ? m[1] : null;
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
