// Web join page at /j/<CODE>: join, waiting pass, turn screen, ended states.
// All API text is inserted with textContent, never as HTML.
import { t, pickLocale, dirOf, aheadText, waitingText } from './strings.mjs';
import {
  parseJoinCodePath, makeDeviceId, classifyApiError, callKeyFor, shouldRing,
  pollDelayMs, displayTicketCode, nowServingDisplay, stepIndexFor, waitingNow,
  parseTicket, serializeTicket, serializeHashTicket, parseHashTicket, createSilenceWatcher,
  streamRefusedDelayMs, lookupBlockKind, joinSubQueueChoice,
  trayAdjust, trayQtyForItem, traySummary, trayOrderItems, pruneTray, trayLineKey,
  effectivePriceMinor, minPriceMinor, isItemOutOfStock, tabCategories,
  visibleMenuItems, isProductMenu, menuDockMode, moneyPartsMinor, formatMoneyMinor,
  passOrderSummary, libraryIdFromCutout,
} from './state.mjs';
import { createApi, ApiError } from './api.mjs';
import { createSound } from './sound.mjs';
import { urlBase64ToUint8Array, subscriptionToInput, pushDecision } from './push.mjs';
import { pickLook, COLORS } from './look.mjs';
import { ASSETS } from './assets.mjs';

const STREAM_BASE = 'https://qalart-22edwadwq134r.quantomatter.uk';
const PLAY_URL = 'https://play.google.com/store/apps/details?id=com.qalart';
const TICKET_KEY = 'qalart.web.ticket.v1';
const ADOPTED_KEY = 'qalart.web.adopted.v1';
const DEVICE_KEY = 'qalart.web.deviceId.v1';

const ICONS = {
  ticket: '<path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h15A1.5 1.5 0 0 1 21 7.5V10a2 2 0 0 0 0 4v2.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16.5V14a2 2 0 0 0 0-4z"/><path d="M14 9.5v5"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 21h4"/>',
  share: '<path d="M12 15V4M8 7.5 12 3.5l4 4"/><path d="M5 12v7.5h14V12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  qr: '<rect x="4" y="4" width="6" height="6" rx="1.2"/><rect x="14" y="4" width="6" height="6" rx="1.2"/><rect x="4" y="14" width="6" height="6" rx="1.2"/><path d="M14 14h2.5v2.5M20 14v6h-6v-1.5"/>',
  users: '<circle cx="8.5" cy="8" r="3.2"/><path d="M2.5 19c.4-3.4 2.7-5 6-5s5.6 1.6 6 5"/><path d="M15.5 5.2a3.2 3.2 0 0 1 0 5.6M17.5 14.3c2.2.5 3.7 2 4 4.7"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
  vol: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  warn: '<path d="M12 4 21 19.5H3z"/><path d="M12 10v4.5M12 17v.1"/>',
  back: '<path d="M14.5 4.5 8 12l6.5 7.5"/>',
  trash: '<path d="M4 7h16M9.5 7V4.5h5V7m-7.5 0 1 13h8l1-13M10 11v5M14 11v5"/>',
  minus: '<path d="M5 12h14"/>',
};

const locale = pickLocale(navigator.languages ?? [navigator.language]);
const api = createApi((input, init) => fetch(input, init));
const sound = createSound({ url: ASSETS.sound });
const root = document.getElementById('app');
const urlCode = parseJoinCodePath(location.pathname);

document.documentElement.lang = locale;
document.documentElement.dir = dirOf(locale);

let stored = readTicket();
let currentState = null; // last GuestTicketStateResponse
let prevTicket = null;
let sessionLook = null;
let wakeSentinel = null;
let live = null;
let pushState = { key: null, decision: 'hidden', subscribed: false, ticketId: null };

function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('class', 'i');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = ICONS[name] ?? '';
  return s;
}
function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}
function btn(cls, label, iconName, onClick) {
  const b = el('button', cls);
  b.type = 'button';
  if (iconName) b.append(icon(iconName));
  const s = el('span', null, label);
  b.append(s);
  if (onClick) b.addEventListener('click', onClick);
  return b;
}
function setColor(colorKey) {
  root.dataset.color = COLORS[colorKey] ? colorKey : 'a';
}
function seededRand(seedStr) {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) { h ^= seedStr.charCodeAt(i); h = Math.imul(h, 16777619); }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
function lookFor(specialty, seed) {
  return pickLook({ specialty: specialty ?? null, rand: seededRand(seed), abstract: !specialty });
}
function texClass(look) { return 'tex-' + look.textureId; }
function digitScaleClass(digits) {
  const len = String(digits).length;
  if (len >= 6) return 'xs';
  if (len === 5) return 'sm';
  if (len === 4) return 'md';
  return '';
}
function formatTime(ms) {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
function byeKeyFor(specialty) {
  if (specialty === 'clinic_pharmacy') return 'guest.byeClinic';
  if (specialty === 'barber_salon') return 'guest.byeSalon';
  if (specialty === 'bank_service' || specialty === 'retail_general') return 'guest.byeThanks';
  return 'guest.byeFood';
}
function errorText(kind) {
  switch (kind) {
    case 'banned': return t(locale, 'guest.errorBanned');
    case 'paused': return t(locale, 'guest.errorPaused');
    case 'closed': return t(locale, 'guest.errorClosed');
    case 'full': return t(locale, 'guest.errorFull');
    case 'sub-occupied': return t(locale, 'subq.errorOccupied');
    case 'sub-hidden': return t(locale, 'subq.errorHidden');
    case 'sub-full': return t(locale, 'subq.errorFull');
    case 'item-gone': return t(locale, 'order.itemGone');
    case 'notfound': return t(locale, 'guest.errorNotFound');
    case 'ratelimit': return t(locale, 'tooMany');
    case 'network': return t(locale, 'network');
    case 'unauthorized': return t(locale, 'genericError');
    default: return t(locale, 'genericError');
  }
}

/* ---------- product menu (lazily bundled look) ---------- */
const IMAGE_HOST = 'https://qalart-22edwadwq134r.quantomatter.uk';
let menuSession = null; // {lookup,name,subId,catalog,tray,activeCatId,busy,errorKind}
let menuOpen = false;
let menuRefs = null;
let detailItemId = null;
let detailRefs = null;
let popPurpose = null; // 'sheet' | 'menu' | null: why the next popstate fires
let menuHistoryPushed = false;
let sheetHistoryPushed = false;
let lookMod = null;
let lookModPromise = null;

function moneyEl(minor, currency) {
  const { num, cur } = moneyPartsMinor(minor, currency, locale);
  const wrap = el('bdi', 'mny');
  wrap.append(el('span', 'num', num), document.createTextNode(' '), el('small', null, cur));
  return wrap;
}

/** lookForItem + isValidImagePath, bundled from the app at build time; fetched only when a menu opens. */
function loadLookMod() {
  if (!lookModPromise) {
    lookModPromise = import('./menu-look.mjs')
      .then((m) => { lookMod = m; return m; })
      .catch(() => { lookMod = null; return null; });
  }
  return lookModPromise;
}

function pushViewHistory(kind) {
  try {
    history.pushState({ qalartView: kind }, '', location.pathname + location.search);
    return true;
  } catch { return false; }
}

/* ---------- storage ---------- */
function readTicket() {
  try { return parseTicket(localStorage.getItem(TICKET_KEY)); } catch { return null; }
}
function readAdoptedTicketId() {
  try { return localStorage.getItem(ADOPTED_KEY); } catch { return null; }
}
function writeTicket() {
  try { if (stored) localStorage.setItem(TICKET_KEY, serializeTicket(stored)); else localStorage.removeItem(TICKET_KEY); } catch {}
}
function deviceId() {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = makeDeviceId((n) => crypto.getRandomValues(new Uint8Array(n)));
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return makeDeviceId((n) => crypto.getRandomValues(new Uint8Array(n)));
  }
}
function isStandalone() {
  return navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
}
/** iPhone and iPad (an iPad says "Macintosh"), any browser: all of them can add to the Home Screen. */
function isIos() {
  const ua = navigator.userAgent;
  return /iP(hone|ad|od)/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
}
function isAndroidBrowser() {
  return /Android/.test(navigator.userAgent) && !isStandalone();
}

/* ---------- shared chrome ---------- */
function renderHeader(storeName, smallText) {
  const h = el('header', 'hd2');
  h.append(el('b', null, storeName || 'Qalart'));
  if (smallText) h.append(el('small', null, smallText));
  return h;
}
function playLink() {
  const a = el('a', 'playlink', t(locale, 'getApp'));
  a.href = PLAY_URL;
  a.target = '_blank';
  a.rel = 'noopener';
  return a;
}
function closeSheet() {
  document.querySelector('.ov')?.remove();
}
function stripHash() {
  if (!location.hash) return;
  try { history.replaceState(null, '', location.pathname + location.search); } catch {}
}
/** iPhone/iPad: the Home Screen copy has its own empty storage and gets the Ticket only from the address. */
function keepTicketInAddress() {
  if (!stored?.ticketId || !stored.ticketToken) return;
  try { history.replaceState(null, '', location.pathname + location.search + serializeHashTicket(stored)); } catch {}
}
function openSheet(build, onClose) {
  closeSheet();
  const ov = el('div', 'ov');
  const sheet = el('div', 'sheet');
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.append(el('div', 'grab'));
  build(sheet);
  ov.append(sheet);
  ov.addEventListener('click', (e) => {
    if (e.target === ov) {
      closeSheet();
      onClose?.();
    }
  });
  root.append(ov);
  return sheet;
}

/* ---------- join / lookup message ---------- */
function renderLookupTop(lookup) {
  const wrap = el('div', 'jn');
  const store = lookup?.store;
  const look = sessionLook ?? lookFor(store?.specialty, urlCode ?? 'web');
  sessionLook = look;
  setColor(look.colorKey);
  const img = el('img', 'cut');
  img.src = ASSETS.cut[look.cutId] ?? '';
  img.alt = '';
  wrap.append(img);
  wrap.append(el('strong', 'jt', lookup?.queue?.name ?? 'Qalart'));
  const waiting = waitingNow(lookup);
  if (waiting != null) {
    const pill = el('span', 'pi', waitingText(locale, waiting));
    wrap.append(pill);
  }
  return wrap;
}

function finishJoin(resp, name) {
  stored = {
    ticketId: resp.ticket.id,
    ticketToken: resp.ticketToken,
    queueCode: urlCode,
    deviceId: deviceId(),
    guestName: name,
    soundOn: true,
  };
  writeTicket();
  sound.unlock();
  applyState(resp);
  startLive();
}

function renderJoinView(lookup, errorKind, preserve) {
  stopLive();
  root.classList.remove('mn-wide');
  const store = lookup?.store;
  root.replaceChildren();
  root.append(renderHeader(store?.displayName, 'Qalart'));
  const top = renderLookupTop(lookup);
  const form = el('div', 'jf');
  if (errorKind) {
    const b = el('div', 'bnr er');
    b.setAttribute('role', 'alert');
    b.append(icon('warn'), el('span', null, errorText(errorKind)));
    form.append(b);
  }
  const field = el('label', 'fd');
  field.append(el('span', null, t(locale, 'guest.nameLabel')));
  const input = document.createElement('input');
  input.type = 'text';
  input.id = 'guest-name';
  input.name = 'guestName';
  input.autocomplete = 'name';
  input.maxLength = 60;
  input.placeholder = t(locale, 'guest.namePlaceholder');
  input.value = preserve?.name ?? stored?.guestName ?? '';
  field.append(input);
  form.append(field);

  const choice = joinSubQueueChoice(lookup, preserve?.subId ?? null);
  let selectedSubId = choice.selectedId;
  if (choice.chips.length > 0) {
    const chips = el('div', 'chs');
    chips.setAttribute('role', 'group');
    chips.setAttribute('aria-label', t(locale, 'chooseSub'));
    for (const sq of choice.chips) {
      const c = btn('', sq.name, null, choice.switchable ? () => {
        selectedSubId = sq.id;
        chips.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.subId === sq.id)));
      } : null);
      c.type = 'button';
      if (!choice.switchable) c.disabled = true;
      c.dataset.subId = sq.id;
      c.setAttribute('aria-pressed', String(sq.id === selectedSubId));
      chips.append(c);
    }
    form.append(chips);
  }

  async function afterJoinError(kind, kept) {
    if (['sub-occupied', 'sub-full', 'sub-hidden', 'paused', 'closed'].includes(kind)) {
      try {
        const fresh = await api.lookup(urlCode);
        sessionLook = lookFor(fresh.store?.specialty, urlCode);
        const blockKind = lookupBlockKind(fresh);
        if (blockKind) {
          renderMessageView({ title: errorText(blockKind), storeName: fresh.store?.displayName, queueName: fresh.queue.name, look: sessionLook });
          return;
        }
        renderJoinView(fresh, kind, kept);
        return;
      } catch {
        // fall through with the lookup we already have
      }
    }
    renderJoinView(lookup, kind, kept);
  }

  const menuMode = isProductMenu(lookup);
  const takeBtn = btn('bt p', menuMode ? t(locale, 'guest.joinBtn') : t(locale, 'take'), 'ticket', async () => {
    sound.unlock();
    const name = input.value.trim();
    if (menuMode) {
      takeBtn.disabled = true;
      takeBtn.querySelector('span').textContent = t(locale, 'guest.joining');
      await attemptOpenMenu(lookup, { name: input.value, subId: selectedSubId });
      return;
    }
    takeBtn.disabled = true;
    takeBtn.querySelector('span').textContent = t(locale, 'guest.joining');
    let resp;
    try {
      resp = await api.join({
        code: urlCode, deviceId: deviceId(), guestName: name, locale,
        subQueueId: selectedSubId ?? undefined,
      });
    } catch (e) {
      const kind = e instanceof ApiError ? classifyApiError(e.status, e.message) : 'network';
      await afterJoinError(kind, { name: input.value, subId: selectedSubId });
      return;
    }
    finishJoin(resp, name);
  });
  form.append(takeBtn);
  if (preserve?.retryMenu) {
    form.append(btn('bt s', t(locale, 'common.retry'), null, () => attemptOpenMenu(lookup, { name: input.value, subId: selectedSubId })));
  }
  if (isAndroidBrowser()) form.append(playLink());
  top.append(form);
  root.append(top);
}

function renderMessageView({ title, body, storeName, queueName, look, retry, kind }) {
  stopLive();
  root.classList.remove('mn-wide');
  root.replaceChildren();
  setColor(look?.colorKey ?? 'a');
  root.append(renderHeader(storeName, 'Qalart'));
  const wrap = el('div', 'jn');
  if (look) {
    const img = el('img', 'cut');
    img.src = ASSETS.cut[look.cutId] ?? '';
    img.alt = '';
    wrap.append(img);
  }
  if (queueName) wrap.append(el('strong', 'jt', queueName));
  const form = el('div', 'jf');
  const b = el('div', 'bnr er');
  b.setAttribute('role', 'alert');
  b.append(icon('warn'), el('span', null, title));
  form.append(b);
  if (body) form.append(el('p', 'sub', body));
  if (retry) {
    form.append(btn('bt p', t(locale, 'common.retry'), null, retry));
  }
  if (isAndroidBrowser()) form.append(playLink());
  wrap.append(form);
  root.append(wrap);
}

async function loadLookupFlow() {
  if (!urlCode) {
    renderMessageView({ title: t(locale, 'guest.errorInvalidCode'), look: lookFor(null, 'web') });
    return;
  }
  let lookup;
  try {
    lookup = await api.lookup(urlCode);
  } catch (e) {
    const kind = e instanceof ApiError ? classifyApiError(e.status, e.message) : 'network';
    const retriable = kind === 'network' || kind === 'ratelimit' || kind === 'generic';
    renderMessageView({
      title: errorText(kind),
      retry: retriable ? () => loadLookupFlow() : null,
      look: lookFor(null, urlCode ?? 'web'),
      kind,
    });
    return;
  }
  sessionLook = lookFor(lookup.store?.specialty, urlCode);
  const q = lookup.queue;
  const blockKind = lookupBlockKind(lookup);
  if (blockKind) {
    renderMessageView({
      title: errorText(blockKind), storeName: lookup.store?.displayName,
      queueName: q.name, look: sessionLook,
    });
    return;
  }
  renderJoinView(lookup, null);
}

/* ---------- product menu page ---------- */
function menuCurrency() {
  return menuSession?.lookup?.store?.currency ?? 'USD';
}

/** Load the catalog, then open the menu. A catalog 404 opens the empty menu (the app's
 *  d1-adapter returns null there and GuestQueueView shows the empty catalog); any other
 *  failure stays on the join screen with a message and a retry — never a silent join. */
async function attemptOpenMenu(lookup, kept) {
  let catalog;
  try {
    catalog = await api.catalog(urlCode);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) {
      catalog = { operatorId: lookup?.queue?.code ?? urlCode, categories: [], items: [] };
    } else {
      const kind = e instanceof ApiError ? classifyApiError(e.status, e.message) : 'network';
      renderJoinView(lookup, kind, { ...kept, retryMenu: true });
      return;
    }
  }
  await loadLookMod();
  const items = Array.isArray(catalog?.items) ? catalog.items : [];
  const categories = Array.isArray(catalog?.categories) ? catalog.categories : [];
  menuSession = {
    lookup,
    name: kept?.name ?? '',
    subId: kept?.subId ?? null,
    catalog: { categories, items },
    tray: pruneTray(menuSession?.tray ?? {}, items),
    activeCatId: 'all',
    busy: false,
    errorKind: null,
  };
  menuOpen = true;
  menuHistoryPushed = pushViewHistory('menu');
  renderMenuView();
}

function pictureFor(item) {
  const specialty = menuSession?.lookup?.store?.specialty;
  let colorKey = 'a';
  let libUrl = null;
  let framed = false;
  if (lookMod) {
    const lib = lookMod.lookForItem({ ...item, imagePath: null }, specialty);
    colorKey = lib.colorKey ?? 'a';
    const id = libraryIdFromCutout(lib.cutout);
    libUrl = id ? (ASSETS.cut[id] ?? null) : null;
    framed = lookMod.lookForItem(item, specialty).framed === true;
  }
  const uploadedUrl = lookMod && lookMod.isValidImagePath(item.imagePath) ? IMAGE_HOST + item.imagePath : null;
  return { colorKey, libUrl, uploadedUrl, framed };
}

function makePicture(pic) {
  const box = el('span', 'mn-pic' + (pic.framed && pic.uploadedUrl ? ' framed' : ''));
  const src = pic.uploadedUrl ?? pic.libUrl;
  if (src) {
    const img = el('img', 'cut mn-img');
    img.src = src;
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener('error', () => {
      if (!img.dataset.fbk && pic.uploadedUrl && pic.libUrl) { img.dataset.fbk = '1'; img.src = pic.libUrl; }
      else img.remove();
    });
    box.append(img);
  }
  return box;
}

function adjustTray(item, variantId, delta) {
  if (!menuSession) return;
  menuSession.tray = trayAdjust(menuSession.tray, item, variantId, delta);
  refreshTrayUI();
  if (detailItemId === item.id) refreshDetailUI();
}

function refreshTrayUI() {
  const s = menuSession;
  if (!s || !menuRefs) return;
  const items = s.catalog.items ?? [];
  const sum = traySummary(s.tray, items);
  menuRefs.totalHolder.replaceChildren(moneyEl(sum.totalMinor, menuCurrency()));
  menuRefs.clearBtn.hidden = sum.count === 0;
  const mode = menuDockMode({ count: sum.count, allowJoinWithoutOrdering: s.lookup?.store?.allowJoinWithoutOrdering });
  menuRefs.dockMode = mode;
  menuRefs.dockBtn.className = mode === 'joinWithoutOrdering' ? 'bt s' : 'bt p';
  menuRefs.dockBtn.disabled = s.busy || mode === 'confirmDisabled';
  menuRefs.dockBtn.querySelector('span').textContent = mode === 'joinWithoutOrdering'
    ? t(locale, 'order.joinWithoutOrdering')
    : t(locale, 'order.confirmAndJoin');
  for (const refs of menuRefs.cards.values()) {
    const qty = trayQtyForItem(s.tray, refs.item.id);
    refs.count.hidden = qty === 0;
    if (qty > 0) {
      refs.count.textContent = String(qty);
      refs.count.classList.remove('pop');
      void refs.count.offsetWidth;
      refs.count.classList.add('pop');
    }
    refs.root.classList.toggle('has', qty > 0);
    refs.minus.hidden = qty === 0 || refs.item.variants.length > 0;
    refs.main.disabled = isItemOutOfStock(refs.item) || s.busy;
  }
}

function buildCard(item) {
  const out = isItemOutOfStock(item);
  const pic = pictureFor(item);
  const card = el('div', `mn-it k-${pic.colorKey}${out ? ' off' : ''}`);
  const main = el('button', 'mn-it-main');
  main.type = 'button';
  main.disabled = out;
  main.dataset.itemId = item.id;
  main.setAttribute('aria-label', `${t(locale, 'order.addOneAria')} ${item.name}`);
  const price = el('span', 'mn-price');
  price.append(moneyEl(minPriceMinor(item), menuCurrency()));
  main.append(makePicture(pic), el('strong', null, item.name), price);
  if (out) main.append(el('span', 'avb p', t(locale, 'order.outOfStock')));
  const count = el('b', 'num mn-count');
  count.hidden = true;
  main.append(count);
  main.addEventListener('click', () => {
    if (item.variants.length > 0) openDetail(item);
    else adjustTray(item, null, 1);
  });
  const minus = el('button', 'mn-minus');
  minus.type = 'button';
  minus.hidden = true;
  minus.setAttribute('aria-label', `${t(locale, 'order.removeOneAria')} ${item.name}`);
  minus.append(icon('minus'));
  minus.addEventListener('click', () => adjustTray(item, null, -1));
  card.append(main, minus);
  menuRefs.cards.set(item.id, { root: card, main, minus, count, item });
  return card;
}

function renderMenuGrid() {
  const s = menuSession;
  const items = s.catalog.items ?? [];
  const cats = s.catalog.categories ?? [];
  const tabs = tabCategories(cats, items, t(locale, 'order.allCategories'));
  const shown = visibleMenuItems(items, s.activeCatId ?? 'all', tabs.length > 1);
  menuRefs.grid.replaceChildren();
  menuRefs.cards.clear();
  if (shown.length === 0) {
    menuRefs.grid.append(el('p', 'mn-empty', t(locale, 'order.noItemsHere')));
    return;
  }
  for (const item of shown) menuRefs.grid.append(buildCard(item));
}

function renderMenuView() {
  stopLive();
  const s = menuSession;
  const store = s.lookup?.store;
  root.classList.add('mn-wide');
  root.replaceChildren();
  const wrap = el('div', 'mn');

  const head = el('header', 'mn-hd');
  const backBtn = el('button', 'mn-back');
  backBtn.type = 'button';
  backBtn.setAttribute('aria-label', t(locale, 'common.back'));
  backBtn.append(icon('back'));
  backBtn.addEventListener('click', backFromMenu);
  const titles = el('div', 'mn-tt');
  titles.append(
    el('b', null, store?.displayName || s.lookup?.queue?.name || urlCode || 'Qalart'),
    el('small', null, s.lookup?.queue?.name ?? ''),
  );
  head.append(backBtn, titles, el('span', 'mn-back-sp'));

  const scroller = el('div', 'mn-scroll');
  const err = el('p', 'errt');
  err.setAttribute('role', 'alert');
  err.hidden = !s.errorKind;
  if (s.errorKind) err.textContent = errorText(s.errorKind);

  const chips = el('div', 'mn-chips');
  chips.setAttribute('role', 'group');
  for (const c of tabCategories(s.catalog.categories ?? [], s.catalog.items ?? [], t(locale, 'order.allCategories'))) {
    const chip = btn('mn-chip', c.label, null, () => {
      menuSession.activeCatId = c.id;
      chips.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.catId === c.id)));
      renderMenuGrid();
      refreshTrayUI();
      scroller.scrollTop = 0;
    });
    chip.dataset.catId = c.id;
    chip.setAttribute('aria-pressed', String(c.id === (s.activeCatId ?? 'all')));
    chips.append(chip);
  }

  const grid = el('div', 'mn-grid');
  scroller.append(err, chips, grid);

  const dock = el('div', 'mn-dock');
  const tft = el('div', 'tft');
  const totalHolder = el('span', 'mn-total');
  const clearBtn = el('button', 'mn-clear');
  clearBtn.type = 'button';
  clearBtn.setAttribute('aria-label', t(locale, 'order.clearTray'));
  clearBtn.append(icon('trash'));
  clearBtn.addEventListener('click', () => {
    if (!menuSession || menuSession.busy) return;
    menuSession.tray = {};
    refreshTrayUI();
    if (detailItemId) refreshDetailUI();
  });
  tft.append(el('span', null, t(locale, 'order.totalLabel')), totalHolder, clearBtn);
  const dockBtn = btn('bt p', '', null, confirmDock);
  dock.append(tft, dockBtn);

  menuRefs = { grid, chips, err, totalHolder, clearBtn, dockBtn, dockMode: 'confirmDisabled', cards: new Map() };
  wrap.append(head, scroller, dock);
  root.append(wrap);
  renderMenuGrid();
  refreshTrayUI();
}

function confirmDock() {
  const s = menuSession;
  if (!s || s.busy || !menuRefs || menuRefs.dockMode === 'confirmDisabled') return;
  void confirmMenuJoin(menuRefs.dockMode === 'confirm' ? trayOrderItems(s.tray) : []);
}

async function confirmMenuJoin(orderItems) {
  const s = menuSession;
  s.busy = true;
  const name = (s.name ?? '').trim();
  refreshTrayUI();
  let resp;
  try {
    resp = await api.join({
      code: urlCode, deviceId: deviceId(), guestName: name, locale,
      subQueueId: s.subId ?? undefined, orderItems,
    });
  } catch (e) {
    s.errorKind = e instanceof ApiError ? classifyApiError(e.status, e.message) : 'network';
    s.busy = false;
    // A product may have sold out meanwhile: reload the catalog and drop only what is no longer possible.
    try {
      const fresh = await api.catalog(urlCode);
      if (fresh && Array.isArray(fresh.items)) {
        s.catalog = { categories: Array.isArray(fresh.categories) ? fresh.categories : [], items: fresh.items };
        s.tray = pruneTray(s.tray, fresh.items);
      }
    } catch { /* keep the tray as it was */ }
    // The Sub-Queue choice on the join screen must be fresh when the guest goes back to it.
    if (['sub-occupied', 'sub-full', 'sub-hidden'].includes(s.errorKind)) {
      try { s.lookup = await api.lookup(urlCode); } catch { /* keep the old lookup */ }
    }
    if (menuSession !== s) return; // the guest left and opened the menu again
    if (menuOpen) renderMenuView();
    else renderJoinView(s.lookup, s.errorKind, { name: s.name, subId: s.subId });
    return;
  }
  menuSession = null;
  menuOpen = false;
  menuHistoryPushed = false;
  sheetHistoryPushed = false;
  popPurpose = null;
  detailItemId = null;
  detailRefs = null;
  menuRefs = null;
  root.classList.remove('mn-wide');
  try { history.replaceState({}, '', location.pathname + location.search); } catch {}
  finishJoin(resp, name);
}

function exitMenuToJoin() {
  menuOpen = false;
  detailItemId = null;
  detailRefs = null;
  closeSheet();
  const s = menuSession;
  root.classList.remove('mn-wide');
  if (s) renderJoinView(s.lookup, null, { name: s.name, subId: s.subId });
}

function backFromMenu() {
  if (menuHistoryPushed) {
    popPurpose = 'menu';
    menuHistoryPushed = false;
    try { history.back(); return; } catch { popPurpose = null; }
  }
  exitMenuToJoin();
}

function closeDetailViaUi() {
  if (!detailItemId) return;
  if (sheetHistoryPushed) {
    popPurpose = 'sheet';
    sheetHistoryPushed = false;
    try { history.back(); return; } catch { popPurpose = null; }
  }
  detailItemId = null;
  detailRefs = null;
  closeSheet();
}

window.addEventListener('popstate', () => {
  if (popPurpose === 'sheet') {
    popPurpose = null;
    sheetHistoryPushed = false;
    detailItemId = null;
    detailRefs = null;
    closeSheet();
    return;
  }
  if (popPurpose === 'menu') {
    popPurpose = null;
    exitMenuToJoin();
    return;
  }
  if (detailItemId) {
    detailItemId = null;
    detailRefs = null;
    sheetHistoryPushed = false;
    closeSheet();
    return;
  }
  if (menuOpen) exitMenuToJoin();
});

function openDetail(item) {
  detailItemId = item.id;
  sheetHistoryPushed = pushViewHistory('sheet');
  const pic = pictureFor(item);
  const currency = menuCurrency();
  openSheet((sheet) => {
    sheet.classList.add('mn-sheet');
    sheet.setAttribute('aria-label', item.name);
    const pdi = el('div', `mn-pdi k-${pic.colorKey}`);
    pdi.append(makePicture(pic));
    const pdh = el('div', 'mn-pdh');
    pdh.append(el('h2', null, item.name), moneyEl(minPriceMinor(item), currency));
    sheet.append(pdi, pdh);
    if (item.description?.trim()) sheet.append(el('p', 'lead', item.description.trim()));
    const rows = el('div', 'rws');
    detailRefs = { rows: new Map() };
    for (const v of item.variants) {
      const row = el('div', 'rw');
      const rt = el('span', 'rt');
      rt.append(el('b', null, v.label), el('small', null, formatMoneyMinor(effectivePriceMinor(item, v), currency, locale)));
      const re = el('span', 're');
      const stp = el('span', 'stp');
      const minusBtn = el('button', null);
      minusBtn.type = 'button';
      minusBtn.setAttribute('aria-label', `${t(locale, 'order.removeOneAria')} ${v.label}`);
      minusBtn.append(icon('minus'));
      minusBtn.addEventListener('click', () => adjustTray(item, v.id, -1));
      const qtyEl = el('b', 'num', '0');
      const plusBtn = el('button', null);
      plusBtn.type = 'button';
      plusBtn.setAttribute('aria-label', `${t(locale, 'order.addOneAria')} ${v.label}`);
      plusBtn.append(icon('plus'));
      plusBtn.addEventListener('click', () => adjustTray(item, v.id, 1));
      stp.append(minusBtn, qtyEl, plusBtn);
      re.append(stp);
      row.append(rt, re);
      rows.append(row);
      detailRefs.rows.set(v.id, { qtyEl, minusBtn, plusBtn });
    }
    sheet.append(rows);
    sheet.append(btn('bt p', t(locale, 'common.done'), null, () => closeDetailViaUi()));
  }, () => closeDetailViaUi());
  refreshDetailUI();
}

function refreshDetailUI() {
  const s = menuSession;
  if (!s || !detailItemId || !detailRefs) return;
  const item = (s.catalog.items ?? []).find((it) => it.id === detailItemId);
  if (!item) {
    detailItemId = null;
    detailRefs = null;
    closeSheet();
    return;
  }
  const total = trayQtyForItem(s.tray, item.id);
  const stock = item.trackStock ? Math.max(0, Math.floor(item.stock ?? 0)) : undefined;
  for (const v of item.variants) {
    const refs = detailRefs.rows.get(v.id);
    if (!refs) continue;
    const qty = s.tray[trayLineKey(item.id, v.id)]?.qty ?? 0;
    refs.qtyEl.textContent = String(qty);
    refs.minusBtn.disabled = qty <= 0 || s.busy;
    const maxQty = stock !== undefined ? Math.max(0, stock - (total - qty)) : 99;
    refs.plusBtn.disabled = s.busy || qty >= maxQty || qty >= 99;
  }
}

/* ---------- waiting pass ---------- */
let refs = null;

function renderWaitingView(state) {
  const ticket = state.ticket;
  const queue = state.queue;
  const store = state.store;
  const look = sessionLook ?? lookFor(store?.specialty, stored?.queueCode ?? urlCode ?? 'web');
  sessionLook = look;
  setColor(look.colorKey);
  root.replaceChildren();
  root.append(renderHeader(store?.displayName ?? queue.name, `${t(locale, 'guest.livePass')} · ${queue.name}`));
  const pst = el('div', 'pst');

  const errBanner = el('div', 'bnr er');
  errBanner.hidden = true;
  errBanner.setAttribute('role', 'alert');
  errBanner.append(icon('warn'), el('span', null, ''));

  const hro = el('section', 'hro');
  const displayCode = displayTicketCode(ticket.code);
  const digits = el('b', `num hrd ${digitScaleClass(displayCode)} ${texClass(look)}`, displayCode);
  const hri = el('div', 'hri');
  const hrn = el('div', 'hrn');
  const strong = el('strong', null, '');
  const em = el('em', null, '');
  hrn.append(strong, em);
  const pill = el('span', 'pi', '');
  hri.append(hrn, pill);
  const cta = el('div', 'cta');
  hro.append(digits, hri, cta);

  const keepBanner = el('div', 'bnr');
  keepBanner.append(icon('bell'), el('span', null, t(locale, 'keepOpen')));
  const pushOnBanner = el('div', 'bnr');
  pushOnBanner.hidden = true;
  pushOnBanner.append(icon('check'), el('span', null, t(locale, 'pushOn')));

  const stpb = el('div', 'stpb');
  stpb.setAttribute('aria-label', t(locale, 'guest.stepWaiting'));
  for (const lbl of [t(locale, 'guest.stepJoined'), t(locale, 'guest.stepWaiting'), t(locale, 'guest.stepReady')]) {
    stpb.append(el('span', null, lbl));
  }

  const svn = el('div', 'svn');
  svn.setAttribute('role', 'img');
  const svnLabel = el('small', null, t(locale, 'guest.nowServingLabel'));
  const svnNow = el('b', 'num');
  const svnGap = el('span', 'gap');
  svnGap.setAttribute('aria-hidden', 'true');
  const svnYou = el('b', 'num you', displayCode);
  svn.append(svnLabel, svnNow, svnGap, svnYou);

  const g2 = el('section', 'g2');
  const rws = el('div', 'rws');
  const row = (iconName, label, value, valueIsNum) => {
    const r = el('div', 'rw');
    const ri = el('span', 'ri');
    ri.append(icon(iconName));
    const rt = el('span', 'rt');
    rt.append(el('b', null, label));
    const re = el('span', valueIsNum ? 're num' : 're', value);
    r.append(ri, rt, re);
    return r;
  };
  const codeRow = row('qr', t(locale, 'guest.codeShort'), queue.code, true);
  const nameRow = row('users', t(locale, 'guest.nameLabel').replace(/\s*\(.*/, ''), ticket.guestName?.trim() || t(locale, 'drawer.guest'), false);
  const joinedRow = row('clock', t(locale, 'guest.joinedLabel'), formatTime(ticket.createdAtMs), true);

  const soundRow = el('button', 'swrow');
  soundRow.type = 'button';
  soundRow.setAttribute('role', 'switch');
  {
    const ri = el('span', 'ri');
    ri.append(icon('vol'));
    soundRow.append(ri, el('span', 'rt', t(locale, 'soundAtTurn')), el('span', 'sw'));
  }
  soundRow.addEventListener('click', () => {
    const next = !(stored?.soundOn ?? true);
    if (stored) stored.soundOn = next;
    if (next) sound.unlock();
    else sound.stop();
    writeTicket();
    updateWaitingText(currentState ?? state);
  });

  const leaveBtn = btn('bt d', t(locale, 'guest.leaveQueue'), null, () => openLeaveConfirm());
  rws.append(codeRow, nameRow, joinedRow, soundRow);
  g2.append(rws, leaveBtn);
  if (isAndroidBrowser()) {
    const note = el('div', 'gh2-note');
    note.append(playLink());
    g2.append(note);
  }

  const ord = passOrderSummary(ticket);
  let ordBox = null;
  if (ord.lines.length > 0) {
    ordBox = el('section', 'ordr');
    ordBox.append(el('small', 'ordr-t', t(locale, 'order.yourOrder')));
    for (const line of ord.lines) {
      const nm = line.variantLabel ? `${line.name} (${line.variantLabel})` : line.name;
      const r = el('div', 'ordr-line');
      r.append(el('span', 'num', `${line.qty}×`), document.createTextNode(` ${nm}`));
      ordBox.append(r);
    }
    const tot = el('div', 'ordr-total');
    tot.append(el('span', null, t(locale, 'order.totalLabel')), moneyEl(ord.totalMinor, store?.currency ?? 'USD'));
    ordBox.append(tot);
  }

  pst.append(errBanner, hro, ...(ordBox ? [ordBox] : []), keepBanner, pushOnBanner, stpb, svn, g2);
  root.append(pst);

  refs = { strong, em, pill, stpb, svn, svnNow, svnGap, errBanner, keepBanner, pushOnBanner, cta, soundRow, codeRow, nameRow, joinedRow, digits };
  updateWaitingText(state);
  initPushUI(state);
}

function updateWaitingText(state) {
  if (!refs) return;
  const ticket = state.ticket;
  const queue = state.queue;
  const enRoute = ticket.status === 'en_route';
  refs.strong.textContent = enRoute
    ? t(locale, 'turn.onTheWayBanner')
    : state.aheadCount === 0 ? t(locale, 'v3.youNext') : aheadText(locale, state.aheadCount);
  refs.em.textContent = enRoute
    ? (ticket.calledByIdentity ? `${t(locale, 'guest.calledByLabel')} ${ticket.calledByIdentity}` : '')
    : (state.subQueue?.name ?? '');
  refs.pill.textContent = enRoute ? t(locale, 'guest.statusEnRoute') : t(locale, 'guest.stepWaiting');
  refs.pill.classList.toggle('act', enRoute);
  if (refs.enRoute !== enRoute) {
    refs.enRoute = enRoute;
    applyPushUI(ticket);
  }
  const idx = stepIndexFor(ticket.status);
  refs.stpb.querySelectorAll('span').forEach((s, i) => s.classList.toggle('on', i <= idx));
  const nowServing = nowServingDisplay(queue, displayTicketCode(ticket.code));
  refs.svn.hidden = !nowServing || ticket.status !== 'waiting';
  if (nowServing) {
    refs.svnNow.textContent = nowServing;
    refs.svnGap.replaceChildren();
    const dots = Math.min(state.aheadCount ?? 0, 6);
    for (let i = 0; i < dots; i++) refs.svnGap.append(document.createElement('i'));
    if ((state.aheadCount ?? 0) > 6) refs.svnGap.append(el('u', 'num', `+${state.aheadCount - 6}`));
  }
  refs.soundRow.setAttribute('aria-checked', String(stored?.soundOn ?? true));
}

function showWaitingError(kind) {
  if (!refs?.errBanner) return;
  refs.errBanner.querySelector('span').textContent = errorText(kind);
  refs.errBanner.hidden = false;
}
function clearWaitingError() {
  if (refs?.errBanner) refs.errBanner.hidden = true;
}

/* ---------- push ---------- */
async function initPushUI(state) {
  const ticketId = state?.ticket?.id ?? null;
  if (pushState.ticketId === ticketId) { applyPushUI(); return; }
  pushState.ticketId = ticketId;
  pushState.subscribed = false;
  pushState.decision = 'hidden';
  if (!pushState.key) {
    try {
      const keyRes = await api.webPushKey();
      pushState.key = keyRes?.publicKey ?? null;
    } catch {
      pushState.key = null;
    }
  }
  const supported = 'PushManager' in window && 'Notification' in window && 'serviceWorker' in navigator;
  let existing = null;
  if (supported && pushState.key) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      existing = (await reg?.pushManager.getSubscription()) ?? null;
    } catch { existing = null; }
  }
  // A subscription left from an earlier Ticket does nothing for this one until it is sent:
  // "on" is shown only after the server accepted it for the current Ticket.
  const toSend = existing ? subscriptionToInput(existing) : null;
  if (toSend && typeof Notification !== 'undefined' && Notification.permission === 'granted' && stored?.ticketId === ticketId) {
    try {
      await api.putWebPush(stored.ticketId, stored.ticketToken, toSend);
      pushState.subscribed = true;
    } catch {
      pushState.subscribed = false;
    }
  }
  pushState.decision = pushDecision({
    hasKey: Boolean(pushState.key),
    permission: typeof Notification !== 'undefined' ? Notification.permission : 'default',
    isIos: isIos(),
    standalone: isStandalone(),
    supported: supported || (isIos() && Boolean(pushState.key)),
  });
  if (pushState.subscribed) pushState.decision = 'direct';
  applyPushUI();
}

function applyPushUI(ticket = currentState?.ticket) {
  if (!refs) return;
  refs.cta.replaceChildren();
  const known = pushState.ticketId === (ticket?.id ?? null);
  const on = known && pushState.subscribed;
  const enRoute = ticket?.status === 'en_route';
  refs.cta.hidden = enRoute;
  refs.keepBanner.hidden = enRoute || on;
  refs.pushOnBanner.hidden = enRoute || !on;
  if (!known || on || enRoute || pushState.decision === 'hidden') return;
  const label = t(locale, 'notifyLocked');
  const b = btn('bt p', label, 'bell', async () => {
    if (pushState.decision === 'ios-sheet') {
      keepTicketInAddress();
      openIosSheet();
      return;
    }
    if (pushState.decision === 'denied') {
      showWaitingError('generic');
      if (refs.errBanner) refs.errBanner.querySelector('span').textContent = t(locale, 'pushDenied');
      return;
    }
    await subscribePush(b);
  });
  refs.cta.append(b);
}

async function subscribePush(btnEl) {
  const original = btnEl?.querySelector('span');
  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      pushState.decision = 'denied';
      applyPushUI();
      if (refs.errBanner) {
        refs.errBanner.querySelector('span').textContent = t(locale, 'pushDenied');
        refs.errBanner.hidden = false;
      }
      return;
    }
    await navigator.serviceWorker.register('/join-sw.js');
    // subscribe() is refused until the worker is active, which register() does not wait for.
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(pushState.key),
    });
    const input = subscriptionToInput(sub);
    if (!input || !stored) throw new Error('bad subscription');
    await api.putWebPush(stored.ticketId, stored.ticketToken, input);
    pushState.subscribed = true;
    clearWaitingError();
    applyPushUI();
  } catch {
    if (refs.errBanner) {
      refs.errBanner.querySelector('span').textContent = t(locale, 'genericError');
      refs.errBanner.hidden = false;
    }
    if (original) original.textContent = t(locale, 'notifyLocked');
  }
}

function openIosSheet() {
  openSheet((sheet) => {
    const h = el('h2', null, t(locale, 'iosTitle'));
    h.id = 'ios-title';
    sheet.setAttribute('aria-labelledby', 'ios-title');
    const rows = el('div', 'rws2');
    const mkRow = (iconName, text) => {
      const r = el('div', 'rw');
      const ri = el('span', 'ri');
      ri.append(icon(iconName));
      r.append(ri, el('span', 'rt', text));
      return r;
    };
    rows.append(mkRow('share', t(locale, 'ios1')), mkRow('plus', t(locale, 'ios2')), mkRow('bell', t(locale, 'ios3')));
    // The ticket stays in the address after this sheet closes: the guest taps "Add to Home Screen"
    // afterwards, and the icon opens the address as it is at that moment.
    sheet.append(h, rows, btn('bt p', t(locale, 'gotIt'), null, () => closeSheet()));
  });
}

function openLeaveConfirm() {
  if (!currentState) return;
  const look = sessionLook;
  const displayCode = displayTicketCode(currentState.ticket.code);
  openSheet((sheet) => {
    const tkh = el('div', 'tkh');
    const dg = el('b', `num dg ${texClass(look)}`, displayCode);
    const title = el('h2', null, t(locale, 'guest.cancelConfirmTitle'));
    title.id = 'leave-title';
    sheet.setAttribute('aria-labelledby', 'leave-title');
    tkh.append(dg, title);
    sheet.append(tkh, el('p', 'lead', t(locale, 'guest.cancelConfirmBody')));
    const keep = btn('bt p', t(locale, 'guest.keepTicketBtn'), null, () => closeSheet());
    const leave = btn('bt d', t(locale, 'guest.leaveQueue'), null, async () => {
      leave.disabled = true;
      keep.disabled = true;
      try {
        const resp = await api.cancel(stored.ticketId, stored.ticketToken);
        if (stored) { stored.answeredCallKey = callKeyFor(currentState.ticket) ?? stored.answeredCallKey; writeTicket(); }
        closeSheet();
        applyState(resp);
      } catch (e) {
        leave.disabled = false;
        keep.disabled = false;
        const kind = e instanceof ApiError ? classifyApiError(e.status, e.message) : 'network';
        showWaitingError(kind);
        closeSheet();
      }
    });
    sheet.append(keep, leave);
  });
}

/* ---------- turn ---------- */
let turnRefs = null;

function updateTurnText(state) {
  if (!turnRefs) return;
  const ticket = state.ticket;
  const caller = ticket.calledByIdentity?.trim() ?? '';
  turnRefs.caller.textContent = caller;
  turnRefs.caller.hidden = !caller;
  turnRefs.subtitle.textContent = `${state.queue.name} · ${state.store?.displayName ?? ''}`.replace(/ ·\s*$/, '');
}

function renderTurnView(state) {
  const ticket = state.ticket;
  const queue = state.queue;
  const store = state.store;
  const look = sessionLook ?? lookFor(store?.specialty, stored?.queueCode ?? urlCode ?? 'web');
  sessionLook = look;
  setColor(look.colorKey);
  root.replaceChildren();
  const trn = el('div', 'trn');
  trn.setAttribute('role', 'alertdialog');
  trn.setAttribute('aria-modal', 'true');
  trn.setAttribute('aria-label', t(locale, 'turn.ariaLabel'));
  const wvs = el('div', 'wvs');
  wvs.setAttribute('aria-hidden', 'true');
  wvs.append(document.createElement('i'), document.createElement('i'), document.createElement('i'));
  const displayCode = displayTicketCode(ticket.code);
  const gh = el('b', `num gh ${digitScaleClass(displayCode)} ${texClass(look)}`, displayCode);
  const tx = el('div', 'tx');
  const callerEl = el('h2', null, ticket.calledByIdentity?.trim() ?? '');
  callerEl.hidden = !ticket.calledByIdentity?.trim();
  const subtitleEl = el('p', null, `${queue.name} · ${store?.displayName ?? ''}`.replace(/ ·\s*$/, ''));
  tx.append(callerEl, subtitleEl);
  turnRefs = { caller: callerEl, subtitle: subtitleEl };
  const shw = el('p', 'shw');
  shw.append(document.createTextNode(`${t(locale, 'turn.showCode')} `));
  shw.append(el('b', 'num', displayCode));
  tx.append(shw);
  const err = el('p', 'err');
  err.hidden = true;
  err.setAttribute('role', 'alert');
  const wayBtn = btn('bt p', t(locale, 'turn.onMyWay'), null, async () => {
    sound.unlock();
    sound.stop();
    wayBtn.disabled = true;
    wayBtn.querySelector('span').textContent = t(locale, 'turn.sending');
    try {
      const resp = await api.enRoute(stored.ticketId, stored.ticketToken);
      if (stored) {
        stored.answeredCallKey = callKeyFor(ticket);
        if (typeof resp.ticketToken === 'string' && resp.ticketToken) stored.ticketToken = resp.ticketToken;
        writeTicket();
      }
      applyState(resp);
    } catch (e) {
      wayBtn.disabled = false;
      wayBtn.querySelector('span').textContent = t(locale, 'turn.onMyWay');
      const kind = e instanceof ApiError ? classifyApiError(e.status, e.message) : 'network';
      err.textContent = kind === 'network' ? t(locale, 'network') : t(locale, 'genericError');
      err.hidden = false;
    }
  });
  tx.append(err, wayBtn);
  trn.append(wvs, el('div', 'dw', t(locale, 'turn.title')), gh, tx);
  root.append(trn);
}

/* ---------- ended ---------- */
function renderEndedView(state, reason) {
  stopLive();
  stripHash();
  sound.stop();
  const queue = state?.queue;
  const store = state?.store;
  const ticket = state?.ticket;
  const look = sessionLook ?? lookFor(store?.specialty, stored?.queueCode ?? urlCode ?? 'web');
  sessionLook = look;
  setColor(look.colorKey);
  root.replaceChildren();
  const small = ticket
    ? (ticket.status === 'completed' ? t(locale, 'guest.statusCompleted') : t(locale, 'guest.statusCancelled'))
    : 'Qalart';
  root.append(renderHeader(store?.displayName ?? 'Qalart', state ? small : 'Qalart'));
  const wrap = el('div', 'endwrap');
  const hro = el('section', 'hro');
  let headline;
  if (reason === 'banned') headline = t(locale, 'guest.errorBanned');
  else if (reason === 'notfound') headline = t(locale, 'guest.errorNotFound');
  else if (reason === 'closed') headline = t(locale, 'guest.errorClosed');
  else if (ticket?.status === 'completed') headline = t(locale, byeKeyFor(store?.specialty));
  else headline = t(locale, 'guest.statusCancelled');
  if (ticket) {
    const displayCode = displayTicketCode(ticket.code);
    hro.append(el('b', `num hrd ${digitScaleClass(displayCode)} ${texClass(look)}`, displayCode));
  }
  const hri = el('div', 'hri');
  const hrn = el('div', 'hrn');
  hrn.append(el('strong', null, headline));
  if (queue) hrn.append(el('em', null, queue.name));
  hri.append(hrn);
  if (ticket) {
    const statusLabel = reason === 'banned' || reason === 'notfound' ? '' :
      ticket.status === 'completed' ? t(locale, 'guest.statusCompleted') : t(locale, 'guest.statusCancelled');
    if (statusLabel) hri.append(el('span', 'pi act', statusLabel));
  }
  hro.append(hri);
  wrap.append(hro);
  const box = el('div', 'msgbox');
  const canRetry = reason !== 'banned' && (!state || state.queue?.status !== 'closed');
  if (canRetry) {
    box.append(btn('bt p', t(locale, 'newNumber'), 'ticket', () => {
      stored = null;
      writeTicket();
      stopLive();
      sessionLook = null;
      try { history.replaceState(null, '', location.pathname + location.search); } catch {}
      loadLookupFlow();
    }));
  }
  if (isAndroidBrowser()) box.append(playLink());
  wrap.append(box);
  root.append(wrap);
}

/* ---------- state application ---------- */
function applyState(state) {
  currentState = state;
  const ticket = state.ticket;
  if (stored && typeof state.ticketToken === 'string' && state.ticketToken) {
    stored.ticketToken = state.ticketToken;
    writeTicket();
  }
  if (ticket.status !== 'called') sound.stop();
  if (state.queue?.status === 'closed' && !['completed', 'cancelled'].includes(ticket.status)) {
    prevTicket = ticket;
    renderEndedView(state, 'closed');
    return;
  }
  if (ticket.status === 'completed' || ticket.status === 'cancelled') {
    prevTicket = ticket;
    renderEndedView(state, ticket.status === 'completed' ? 'completed' : 'cancelled');
    return;
  }
  if (ticket.status === 'called') {
    const key = callKeyFor(ticket);
    const ring = shouldRing({
      prev: prevTicket, next: ticket,
      soundOn: stored?.soundOn ?? true,
      unlocked: sound.isReady(),
      answeredKey: stored?.answeredCallKey ?? null,
    });
    const wasTurn = prevTicket?.status === 'called';
    prevTicket = ticket;
    if (ring) {
      sound.ring(key);
      if (stored && key) { stored.rungCallKey = key; writeTicket(); }
    }
    if (!wasTurn || !document.querySelector('.trn')) renderTurnView(state);
    else updateTurnText(state); // recall while the turn screen is open: new caller shows too
    acquireWakeLock();
    return;
  }
  const wasWaiting = Boolean(document.querySelector('.pst'));
  prevTicket = ticket;
  if (!wasWaiting) renderWaitingView(state);
  else updateWaitingText(state);
  acquireWakeLock();
}

/* ---------- wake lock ---------- */
async function acquireWakeLock() {
  if (!('wakeLock' in navigator) || wakeSentinel) return;
  try {
    wakeSentinel = await navigator.wakeLock.request('screen');
    wakeSentinel.addEventListener?.('release', () => { wakeSentinel = null; });
  } catch { /* unsupported or denied: the page still works */ }
}
async function releaseWakeLock() {
  try { await wakeSentinel?.release(); } catch {}
  wakeSentinel = null;
}

/* ---------- live updates: stream + 20s polling fallback ---------- */
function stopLive() {
  if (!live) return;
  live.stopped = true;
  live.abort?.abort();
  if (live.pollTimer) clearTimeout(live.pollTimer);
  if (live.reconnectTimer) clearTimeout(live.reconnectTimer);
  live = null;
  releaseWakeLock();
}

function schedulePoll(me = live) {
  // A timer that already runs stays: reconnect attempts must not push the next question back.
  if (!me || me.stopped || me.streamOpen || me.pollTimer) return;
  me.pollTimer = setTimeout(async () => {
    me.pollTimer = null;
    if (me.stopped) return;
    await refreshState();
    schedulePoll(me);
  }, pollDelayMs(me.failures));
}

function queueRefresh(me = live) {
  if (!me || me.stopped) return;
  if (me.refreshing) { me.refreshPending = true; return; }
  me.refreshing = refreshState().finally(() => {
    if (me.stopped) return;
    me.refreshing = null;
    if (me.refreshPending) { me.refreshPending = false; queueRefresh(me); }
  });
}

async function refreshState() {
  const askedId = stored?.ticketId;
  if (!askedId) return;
  try {
    const resp = await api.getState(askedId, stored.ticketToken);
    if (live) live.failures = 0;
    // An answer that was overtaken: another Ticket by now, or an older state than the one shown.
    if (stored?.ticketId !== askedId) return;
    if (currentState?.ticket?.id === askedId && resp.ticket.eventSeq < currentState.ticket.eventSeq) return;
    clearWaitingError();
    applyState(resp);
  } catch (e) {
    if (stored?.ticketId !== askedId) return;
    const kind = e instanceof ApiError ? classifyApiError(e.status, e.message) : 'network';
    if (live) live.failures += 1;
    if (kind === 'unauthorized') {
      forgetTicketToJoin();
      return;
    }
    if (kind === 'banned') { renderEndedView(currentState, 'banned'); return; }
    if (kind === 'notfound') { renderEndedView(currentState, 'notfound'); return; }
    if (document.querySelector('.pst')) showWaitingError(kind === 'ratelimit' ? 'ratelimit' : kind === 'network' ? 'network' : 'generic');
  }
}

/** 401: the stored Ticket is gone (or finished). Forget it, keep the typed name, and show
 *  the join screen; joining there with the same device id returns the same active Ticket. */
function forgetTicketToJoin() {
  stripHash();
  const keep = stored ? { guestName: stored.guestName, soundOn: stored.soundOn } : {};
  stored = keep.guestName || keep.soundOn !== undefined ? keep : null;
  try { localStorage.removeItem(TICKET_KEY); } catch {}
  currentState = null;
  prevTicket = null;
  turnRefs = null;
  stopLive();
  loadLookupFlow();
}

async function streamLoop() {
  const me = live; // this loop's own run; a restarted loop must not resurrect it
  let backoff = 1000;
  while (me && !me.stopped) {
    const controller = new AbortController();
    me.abort = controller;
    let opened = false;
    try {
      const res = await fetch(`${STREAM_BASE}/v2/stream/tickets/${encodeURIComponent(stored.ticketId)}`, {
        headers: { Accept: 'text/event-stream', Authorization: `Bearer ${stored.ticketToken}` },
        cache: 'no-store',
        signal: controller.signal,
      });
      if (res.status === 401) {
        await refreshState();
        await sleep(backoff);
        backoff = Math.min(backoff * 2, 30000);
        continue;
      }
      if (res.status === 429 || res.status === 503) {
        const refused = streamRefusedDelayMs(res.headers?.get('Retry-After'), backoff);
        backoff = refused.nextBackoffMs;
        me.streamOpen = false;
        schedulePoll(me);
        await sleep(refused.delayMs);
        continue;
      }
      if (!res.ok || !res.body) throw new Error('stream unavailable');
      opened = true;
      backoff = 1000;
      me.streamOpen = true;
      if (me.pollTimer) { clearTimeout(me.pollTimer); me.pollTimer = null; }
      if (me.everOpened) queueRefresh(me);
      me.everOpened = true;
      await readStream(res.body, me);
    } catch {
      // aborted or lost: fall through to reconnect + polling
    }
    if (me.stopped) return;
    me.streamOpen = false;
    schedulePoll(me);
    if (opened) queueRefresh(me);
    await sleep(backoff);
    backoff = Math.min(backoff * 2, 30000);
  }
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function readStream(body, me) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  // The edge heartbeats every 25s; 60s without bytes means a dead connection (network
  // changed, NAT dropped it): abort, and the loop reconnects and refreshes.
  const watcher = createSilenceWatcher({ onSilence: () => me.abort?.abort() });
  watcher.poke();
  let buffer = '';
  try {
    while (!me.stopped) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value && value.length) watcher.poke();
      buffer += decoder.decode(value, { stream: true });
      if (buffer.length > 256 * 1024) buffer = '';
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() ?? '';
      for (const frame of frames) {
        const dataLines = frame.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart());
        if (!dataLines.length) continue;
        try {
          const ev = JSON.parse(dataLines.join('\n'));
          if (ev && typeof ev.type === 'string') queueRefresh(me);
        } catch { /* ignore malformed frames; state is always re-read */ }
      }
    }
  } finally {
    watcher.clear();
    try { await reader.cancel(); } catch {}
  }
}

function startLive() {
  stopLive();
  if (!stored?.ticketId) return;
  live = { stopped: false, streamOpen: false, everOpened: false, failures: 0, pollTimer: null, reconnectTimer: null, abort: null, refreshing: null, refreshPending: false };
  streamLoop();
  schedulePoll();
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  acquireWakeLock();
  if (live && !live.stopped) {
    queueRefresh();
    if (!live.streamOpen) schedulePoll();
  }
});

/* ---------- boot ---------- */
function boot() {
  const hashTicket = parseHashTicket(location.hash);
  // The Home Screen icon opens the same address every time: its Ticket is taken over once only,
  // or an old number would come back over a newer one.
  if (hashTicket && readAdoptedTicketId() === hashTicket.ticketId) {
    stripHash();
  } else if (hashTicket) {
    stored = {
      ticketId: hashTicket.ticketId,
      ticketToken: hashTicket.ticketToken,
      queueCode: urlCode ?? stored?.queueCode ?? '',
      deviceId: stored?.deviceId,
      guestName: stored?.guestName ?? '',
      soundOn: stored?.soundOn ?? true,
      answeredCallKey: stored?.answeredCallKey ?? null,
    };
    if (!stored.queueCode && urlCode) stored.queueCode = urlCode;
    writeTicket();
    try { localStorage.setItem(ADOPTED_KEY, hashTicket.ticketId); } catch {}
    stripHash();
  }
  root.replaceChildren(el('div', 'loading', 'Qalart'));
  if (stored?.ticketId && urlCode && stored.queueCode === urlCode) {
    sessionLook = lookFor(null, stored.queueCode);
    // specialty arrives with the first state answer; re-pick then if needed
    (async () => {
      try {
        const resp = await api.getState(stored.ticketId, stored.ticketToken);
        sessionLook = lookFor(resp.store?.specialty, stored.queueCode);
        applyState(resp);
        startLive();
      } catch (e) {
        const kind = e instanceof ApiError ? classifyApiError(e.status, e.message) : 'network';
        if (kind === 'unauthorized') {
          forgetTicketToJoin();
          return;
        }
        if (kind === 'banned') { renderEndedView(currentState, 'banned'); return; }
        if (kind === 'notfound') { renderEndedView(currentState, 'notfound'); return; }
        renderMessageView({
          title: errorText(kind),
          retry: () => boot(),
          kind,
        });
      }
    })();
    return;
  }
  loadLookupFlow();
}

// After a reload there was no "Take a number" tap: the first touch anywhere unlocks the
// one audio element, so a later call can ring even then.
// A touch that only scrolls is refused by the browser, so it is tried until it worked.
const unlockOnce = () => {
  if (!sound.isReady()) sound.unlock();
};
document.addEventListener('touchend', unlockOnce, { passive: true });
document.addEventListener('click', unlockOnce);

boot();
