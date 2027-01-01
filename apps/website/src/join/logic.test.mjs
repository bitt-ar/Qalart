import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseJoinCodePath,
  makeDeviceId,
  classifyApiError,
  callKeyFor,
  shouldRing,
  pollDelayMs,
  displayTicketCode,
  nowServingDisplay,
  stepIndexFor,
  waitingNow,
  serializeTicket,
  parseTicket,
  serializeHashTicket,
  parseHashTicket,
  streamRefusedDelayMs,
  lookupBlockKind,
  joinSubQueueChoice,
  trayAdjust,
  trayQtyForItem,
  traySummary,
  trayOrderItems,
  pruneTray,
  effectivePriceMinor,
  minPriceMinor,
  isItemOutOfStock,
  showCategoryTabs,
  tabCategories,
  visibleMenuItems,
  isProductMenu,
  menuDockMode,
  formatMoneyMinor,
  passOrderSummary,
  libraryIdFromCutout,
} from './state.mjs';
import { pickLocale, dirOf, aheadText, waitingText } from './strings.mjs';
import { createApi, ApiError } from './api.mjs';
import { createSound } from './sound.mjs';
import { urlBase64ToUint8Array, subscriptionToInput, pushDecision } from './push.mjs';
import { specialtyToBusiness, pickLook, textureReadsOn } from './look.mjs';

/* ---------- state.mjs ---------- */

test('parseJoinCodePath accepts 6-16 alnum, any case', () => {
  assert.equal(parseJoinCodePath('/j/RB7K42'), 'RB7K42');
  assert.equal(parseJoinCodePath('/j/rb7k42'), 'RB7K42');
  assert.equal(parseJoinCodePath('/j/' + 'A'.repeat(16)), 'A'.repeat(16));
  assert.equal(parseJoinCodePath('/j/' + 'A'.repeat(17)), null);
  assert.equal(parseJoinCodePath('/j/ABC12'), null);
  assert.equal(parseJoinCodePath('/j/ABC-123'), null);
  assert.equal(parseJoinCodePath('/j/'), null);
  assert.equal(parseJoinCodePath('/j/RB7K42/extra'), null);
  assert.equal(parseJoinCodePath('/join.html'), null);
  assert.equal(parseJoinCodePath('/assets/js/site.js'), null);
});

test('makeDeviceId passes DEVICE_ID_RE shape from injected random bytes', () => {
  const id = makeDeviceId((n) => new Uint8Array(n).fill(0xab));
  assert.match(id, /^[A-Za-z0-9._:-]{4,128}$/);
  assert.ok(!id.startsWith('walkin_'));
  assert.equal(id, 'web-' + 'ab'.repeat(16));
});

test('classifyApiError maps status and server message to kinds', () => {
  assert.equal(classifyApiError(403, 'This device is banned from this queue.'), 'banned');
  assert.equal(classifyApiError(403, 'anything'), 'banned');
  assert.equal(classifyApiError(409, 'Item "Full breakfast" is out of stock.'), 'item-gone');
  assert.equal(classifyApiError(400, 'Catalog item "x" was not found.'), 'item-gone');
  assert.equal(classifyApiError(409, 'This queue is currently paused.'), 'paused');
  assert.equal(classifyApiError(409, 'This queue is closed.'), 'closed');
  assert.equal(classifyApiError(409, 'This queue has reached capacity.'), 'full');
  assert.equal(classifyApiError(409, 'This sub-queue is currently occupied.'), 'sub-occupied');
  assert.equal(classifyApiError(409, 'This sub-queue has reached capacity.'), 'sub-full');
  assert.equal(classifyApiError(409, 'This sub-queue is not accepting new tickets.'), 'sub-hidden');
  assert.equal(classifyApiError(404, 'Queue not found.'), 'notfound');
  assert.equal(classifyApiError(429, 'Too many requests.'), 'ratelimit');
  assert.equal(classifyApiError(401, 'Invalid or expired ticket token.'), 'unauthorized');
  assert.equal(classifyApiError(403, 'Ticket token does not match this ticket.'), 'unauthorized');
  assert.equal(classifyApiError(500, 'boom'), 'generic');
  assert.equal(classifyApiError(0, ''), 'network');
});

test('shouldRing rings once per call, again on a later call, never when answered or locked audio', () => {
  const t1 = { status: 'called', calledAtMs: 1000, eventSeq: 5 };
  const t2 = { status: 'called', calledAtMs: 2000, eventSeq: 9 };
  assert.equal(shouldRing({ prev: null, next: t1, soundOn: true, unlocked: true, answeredKey: null }), true);
  assert.equal(shouldRing({ prev: t1, next: t1, soundOn: true, unlocked: true, answeredKey: null }), false);
  assert.equal(shouldRing({ prev: t1, next: t2, soundOn: true, unlocked: true, answeredKey: null }), true);
  assert.equal(shouldRing({ prev: t1, next: t2, soundOn: true, unlocked: false, answeredKey: null }), false);
  assert.equal(shouldRing({ prev: t1, next: t2, soundOn: false, unlocked: true, answeredKey: null }), false);
  assert.equal(
    shouldRing({ prev: t1, next: t2, soundOn: true, unlocked: true, answeredKey: callKeyFor(t2) }),
    false,
  );
  assert.equal(
    shouldRing({ prev: t1, next: { ...t2, status: 'en_route' }, soundOn: true, unlocked: true, answeredKey: null }),
    false,
  );
  assert.equal(callKeyFor({ status: 'waiting', calledAtMs: null, eventSeq: 3 }), null);
});

test('pollDelayMs starts at 20s and grows with a cap', () => {
  assert.equal(pollDelayMs(0), 20000);
  assert.equal(pollDelayMs(1), 40000);
  assert.equal(pollDelayMs(2), 80000);
  assert.equal(pollDelayMs(3), 120000);
  assert.equal(pollDelayMs(9), 120000);
});

test('streamRefusedDelayMs honours Retry-After (max 60s) and grows, never back to 1s', () => {
  assert.deepEqual(streamRefusedDelayMs('5', 1000), { delayMs: 5000, nextBackoffMs: 5000 });
  assert.deepEqual(streamRefusedDelayMs('120', 1000), { delayMs: 60000, nextBackoffMs: 60000 });
  assert.deepEqual(streamRefusedDelayMs('2', 8000), { delayMs: 8000, nextBackoffMs: 16000 });
  assert.deepEqual(streamRefusedDelayMs(null, 1000), { delayMs: 1000, nextBackoffMs: 2000 });
  assert.deepEqual(streamRefusedDelayMs('junk', 30000), { delayMs: 30000, nextBackoffMs: 60000 });
  assert.deepEqual(streamRefusedDelayMs('0', 1000), { delayMs: 1000, nextBackoffMs: 2000 });
});

test('lookupBlockKind maps queue and matched sub-queue states to message kinds', () => {
  assert.equal(lookupBlockKind({ queue: { status: 'closed' } }), 'closed');
  assert.equal(lookupBlockKind({ queue: { status: 'paused' } }), 'paused');
  assert.equal(lookupBlockKind({ queue: { status: 'open' }, matchedSubQueue: { effectiveAvailability: 'occupied' } }), 'sub-occupied');
  assert.equal(lookupBlockKind({ queue: { status: 'open' }, matchedSubQueue: { effectiveAvailability: 'full' } }), 'sub-full');
  assert.equal(lookupBlockKind({ queue: { status: 'open' }, matchedSubQueue: { effectiveAvailability: 'hidden' } }), 'sub-hidden');
  assert.equal(lookupBlockKind({ queue: { status: 'open' }, matchedSubQueue: { effectiveAvailability: 'open' } }), null);
  assert.equal(lookupBlockKind({ queue: { status: 'open' }, matchedSubQueue: null }), null);
  assert.equal(lookupBlockKind(null), null);
});

test('joinSubQueueChoice shows only the matched sub-queue, unswitchable', () => {
  const matched = { id: 'sq1', name: 'Table 1' };
  const other = { id: 'sq2', name: 'Table 2' };
  const withMatch = joinSubQueueChoice(
    { matchedSubQueue: matched, availableSubQueues: [matched, other], subQueuePickerEnabled: true },
  );
  assert.deepEqual(withMatch, { chips: [matched], selectedId: 'sq1', switchable: false });
  const matchNoPicker = joinSubQueueChoice(
    { matchedSubQueue: matched, availableSubQueues: [matched, other], subQueuePickerEnabled: false },
  );
  assert.deepEqual(matchNoPicker, { chips: [matched], selectedId: 'sq1', switchable: false });

  const picker = joinSubQueueChoice(
    { matchedSubQueue: null, availableSubQueues: [matched, other], subQueuePickerEnabled: true },
    'sq2',
  );
  assert.deepEqual(picker, { chips: [matched, other], selectedId: 'sq2', switchable: true });

  const noPicker = joinSubQueueChoice(
    { matchedSubQueue: null, availableSubQueues: [matched, other], subQueuePickerEnabled: false },
  );
  assert.deepEqual(noPicker, { chips: [], selectedId: null, switchable: false });

  const empty = joinSubQueueChoice({ matchedSubQueue: null, availableSubQueues: [], subQueuePickerEnabled: true });
  assert.deepEqual(empty, { chips: [], selectedId: null, switchable: false });
});

test('display helpers format western digits', () => {
  assert.equal(displayTicketCode('#045'), '045');
  assert.equal(displayTicketCode('45'), '045');
  assert.equal(displayTicketCode('#1000'), '1000');
  assert.equal(nowServingDisplay({ nowServingSeq: 42 }, '045'), '042');
  assert.equal(nowServingDisplay({ nowServingSeq: 0 }, '045'), null);
  assert.equal(nowServingDisplay({ nowServingSeq: 45 }, '045'), null);
  assert.equal(stepIndexFor('waiting'), 1);
  assert.equal(stepIndexFor('called'), 2);
  assert.equal(stepIndexFor('en_route'), 2);
});

test('waitingNow prefers an explicit count, then the matched sub-queue, else null', () => {
  assert.equal(waitingNow({ queue: { waitingCount: 3 }, matchedSubQueue: null }), 3);
  assert.equal(waitingNow({ queue: {}, matchedSubQueue: { activeCount: 2 } }), 2);
  assert.equal(waitingNow({ queue: {}, matchedSubQueue: null }), null);
  assert.equal(waitingNow({}), null);
});

test('ticket storage round-trips and rejects junk', () => {
  const rec = { ticketId: 'tk_1', ticketToken: 'tok', queueCode: 'RB7K42', deviceId: 'web-x', guestName: 'Sara' };
  assert.deepEqual(parseTicket(serializeTicket(rec)), rec);
  assert.equal(parseTicket('not json'), null);
  assert.equal(parseTicket(JSON.stringify({ ticketId: 'tk_1' })), null);
  assert.equal(parseTicket(null), null);
});

test('hash ticket handoff round-trips and rejects junk', () => {
  const h = serializeHashTicket({ ticketId: 'tk_1', ticketToken: 'a+b/c=' });
  assert.equal(h.startsWith('#'), true);
  assert.deepEqual(parseHashTicket(h), { ticketId: 'tk_1', ticketToken: 'a+b/c=' });
  assert.deepEqual(parseHashTicket('#other=1'), null);
  assert.deepEqual(parseHashTicket(''), null);
});

/* ---------- strings.mjs ---------- */

test('pickLocale follows the phone language, Arabic is rtl', () => {
  assert.equal(pickLocale(['ar-EG', 'en']), 'ar');
  assert.equal(pickLocale(['fr-CA', 'en']), 'fr');
  assert.equal(pickLocale(['xx-YY']), 'en');
  assert.equal(pickLocale([]), 'en');
  assert.equal(pickLocale(['EN-us']), 'en');
  assert.equal(dirOf('ar'), 'rtl');
  assert.equal(dirOf('de'), 'ltr');
});

test('ahead and waiting texts use correct plurals per language', () => {
  assert.equal(aheadText('en', 1), '1 person ahead of you');
  assert.equal(aheadText('en', 3), '3 people ahead of you');
  assert.equal(aheadText('ar', 2), 'شخصان أمامك');
  assert.equal(aheadText('ar', 3), '3 أشخاص أمامك');
  assert.match(aheadText('ar', 11), /شخصًا أمامك/);
  assert.equal(aheadText('ar', 0), 'لا أحد أمامك');
  assert.equal(aheadText('tr', 1), '1 kişi önünüzde');
  assert.equal(waitingText('en', 3), '3 waiting now');
  assert.equal(waitingText('ar', 3), '3 ينتظرون الآن'); // the approved picture's plain form
  assert.equal(waitingText('ar', 1), 'شخص واحد ينتظر الآن');
  assert.equal(waitingText('ar', 2), 'شخصان ينتظران الآن');
  assert.equal(waitingText('ar', 11), '11 شخصًا ينتظر الآن');
  assert.equal(waitingText('fr', 2), '2 en attente');
});

/* ---------- api.mjs ---------- */

function fakeFetch(handler) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    return handler(url, init);
  };
  return { fn, calls };
}
const jsonRes = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

test('api lookup/join/state/en-route/cancel/web-push use same-origin paths and the ticket token', async () => {
  const { fn, calls } = fakeFetch(async () => jsonRes(200, { ok: true }));
  const api = createApi(fn);
  await api.lookup('rb7k42');
  assert.equal(calls[0].url, '/api/public/queues/lookup?code=RB7K42');
  await api.join({ code: 'rb7k42', deviceId: 'web-1', guestName: ' Sara ', locale: 'en' });
  assert.equal(calls[1].url, '/api/public/queues/join');
  assert.equal(calls[1].init.method, 'POST');
  const body1 = JSON.parse(calls[1].init.body);
  assert.equal(body1.client, 'web');
  assert.equal(body1.code, 'RB7K42');
  assert.equal(body1.guestName, 'Sara');
  await api.getState('tk_1', 'tokA');
  assert.equal(calls[2].url, '/api/tickets/tk_1/state');
  assert.equal(calls[2].init.headers.Authorization, 'Bearer tokA');
  await api.enRoute('tk_1', 'tokA');
  assert.equal(calls[3].url, '/api/tickets/tk_1/en-route');
  assert.equal(calls[3].init.method, 'POST');
  await api.cancel('tk_1', 'tokA');
  assert.equal(calls[4].url, '/api/tickets/tk_1/cancel');
  await api.webPushKey();
  assert.equal(calls[5].url, '/api/public/web-push-key');
  await api.putWebPush('tk_1', 'tokA', { endpoint: 'https://push.example/x', keys: { p256dh: 'p', auth: 'a' } });
  assert.equal(calls[6].url, '/api/tickets/tk_1/web-push');
  assert.equal(calls[6].init.method, 'PUT');
  assert.equal(api.deleteWebPush, undefined);
});

test('api surfaces status and server message as ApiError, network failure as status 0', async () => {
  const api = createApi(async () => jsonRes(409, { error: 'This queue is currently paused.' }));
  await assert.rejects(api.lookup('RB7K42'), (e) => e instanceof ApiError && e.status === 409 && /paused/.test(e.message));
  const apiNet = createApi(async () => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(apiNet.lookup('RB7K42'), (e) => e instanceof ApiError && e.status === 0);
});

/* ---------- sound.mjs ---------- */

class FakeAudio {
  static instances = [];
  static failPlay = false;
  constructor() {
    this.src = '';
    this.handlers = {};
    this.plays = [];
    this.currentTime = 0;
    FakeAudio.instances.push(this);
  }
  play() {
    this.plays.push(this.src);
    return FakeAudio.failPlay ? Promise.reject(new Error('NotAllowed')) : Promise.resolve();
  }
  load() { this.loads = (this.loads ?? 0) + 1; }
  pause() { this.paused = true; }
  addEventListener(name, fn) { (this.handlers[name] ??= []).push(fn); }
  emitEnded() { for (const f of this.handlers.ended ?? []) f(); }
}

test('sound unlocks on tap and rings once per key on one element, three plays', async () => {
  FakeAudio.instances = [];
  FakeAudio.failPlay = false;
  const sound = createSound({ url: '/chime.mp3', AudioImpl: FakeAudio });
  assert.equal(sound.ring('k0'), false); // never unlocked: no tap yet
  const unlocking = sound.unlock(); // inside a tap: silent probe starts synchronously
  assert.equal(sound.ring('k1'), true); // queued while the unlock is pending
  await unlocking;
  assert.equal(sound.isUnlocked(), true);
  assert.equal(FakeAudio.instances.length, 1); // ONE element for the page life (iOS)
  const elx = FakeAudio.instances[0];
  assert.match(elx.plays[0], /^data:audio\/wav/); // silent probe first
  assert.equal(elx.plays.at(-1), '/chime.mp3'); // then the chime was loaded and rung for k1
  assert.equal(sound.ring('k1'), false); // same key does not ring again
  const before = elx.plays.length;
  elx.emitEnded();
  elx.emitEnded();
  assert.equal(elx.plays.length, before + 2); // three chime plays in a row
  elx.emitEnded();
  assert.equal(elx.plays.length, before + 2); // no fourth play
  sound.stop();
  elx.emitEnded();
  assert.equal(elx.plays.length, before + 2); // stop() ends the repetition
  assert.equal(sound.ring('k2'), true); // a later call rings again on the same element
  assert.equal(FakeAudio.instances.length, 1);
});

test('sound stays locked when the tap play is refused', async () => {
  FakeAudio.instances = [];
  FakeAudio.failPlay = true;
  const sound = createSound({ url: '/chime.mp3', AudioImpl: FakeAudio });
  assert.equal(await sound.unlock(), false);
  assert.equal(sound.isUnlocked(), false);
  assert.equal(sound.ring('k1'), false);
  FakeAudio.failPlay = false;
});

/* ---------- silence watcher (state.mjs) ---------- */

test('silence watcher fires once after 60s without bytes and poke resets it', async () => {
  const { createSilenceWatcher, STREAM_SILENCE_MS } = await import('./state.mjs');
  assert.equal(STREAM_SILENCE_MS, 60000);
  const timers = [];
  const fakeSet = (fn, ms) => { const t = { fn, ms, cleared: false }; timers.push(t); return t; };
  const fakeClear = (t) => { t.cleared = true; };
  let fired = 0;
  const w = createSilenceWatcher({ onSilence: () => { fired += 1; }, setTimeoutImpl: fakeSet, clearTimeoutImpl: fakeClear });
  w.poke();
  assert.equal(timers.at(-1).ms, 60000);
  w.poke(); // bytes arrived: previous timer cleared, new one armed
  assert.equal(timers[0].cleared, true);
  timers.at(-1).fn();
  assert.equal(fired, 1);
  w.poke();
  w.clear();
  assert.equal(timers.at(-1).cleared, true);
});

/* ---------- push.mjs ---------- */

test('push helpers convert the VAPID key and subscription shape', () => {
  const bytes = urlBase64ToUint8Array('__4');
  assert.deepEqual([...bytes], [0xff, 0xfe]);
  const sub = { endpoint: 'https://push.example/x', keys: { p256dh: 'P', auth: 'A' }, expirationTime: null, options: {} };
  assert.deepEqual(subscriptionToInput(sub), { endpoint: 'https://push.example/x', keys: { p256dh: 'P', auth: 'A' } });
  // The browser's own object: keys only through toJSON().
  const real = { endpoint: 'https://push.example/y', getKey() {}, toJSON: () => ({ endpoint: 'https://push.example/y', keys: { p256dh: 'P2', auth: 'A2' } }) };
  assert.deepEqual(subscriptionToInput(real), { endpoint: 'https://push.example/y', keys: { p256dh: 'P2', auth: 'A2' } });
  assert.equal(subscriptionToInput({ endpoint: 'x' }), null);
});

test('pushDecision picks direct, iOS sheet, or hidden', () => {
  const base = { hasKey: true, permission: 'default', isIos: false, standalone: false, supported: true };
  assert.equal(pushDecision(base), 'direct');
  assert.equal(pushDecision({ ...base, isIos: true }), 'ios-sheet');
  assert.equal(pushDecision({ ...base, isIos: true, standalone: true }), 'direct');
  assert.equal(pushDecision({ ...base, permission: 'denied' }), 'denied');
  assert.equal(pushDecision({ ...base, hasKey: false }), 'hidden');
  assert.equal(pushDecision({ ...base, supported: false }), 'hidden');
  assert.equal(pushDecision({ ...base, isIos: true, supported: true, standalone: false, permission: 'granted' }), 'direct');
});

/* ---------- look.mjs ---------- */

test('look picks a trade picture and a readable texture', () => {
  assert.equal(specialtyToBusiness('cafe_bakery'), 'cafe');
  assert.equal(specialtyToBusiness('bank_service'), 'office');
  assert.equal(specialtyToBusiness(null), 'cafe');
  const first = pickLook({ specialty: 'cafe_bakery', rand: () => 0 });
  assert.equal(first.id, 'cafe0');
  assert.equal(first.colorKey, 'a');
  const last = pickLook({ specialty: 'cafe_bakery', rand: () => 0.999 });
  assert.match(last.id, /^cafe/);
  for (const v of [0, 0.25, 0.5, 0.75, 0.999]) {
    const look = pickLook({ specialty: 'clinic_pharmacy', rand: () => v });
    assert.match(look.id, /^clinic/);
    assert.ok(textureReadsOn(look.textureId, look.colorKey) || look.textureId === look.id, look.textureId);
  }
  const abs = pickLook({ specialty: null, abstract: true, rand: () => 0 });
  assert.equal(typeof abs.colorKey, 'string');
});

/* ---------- menu tray + flow (state.mjs, mirrors menu-cart.ts) ---------- */

const MENU_ITEM = (over = {}) => ({
  id: 'it1', name: 'Latte', price: 4.35, trackStock: false, stock: null,
  variants: [
    { id: 'v_sm', label: 'Small', price: 4.35 },
    { id: 'v_lg', label: 'Large', price: 6.25 },
    { id: 'v_zero', label: 'Regular', price: 0 },
  ],
  ...over,
});

test('tray clamps tracked stock across choices and removes lines at zero', () => {
  const item = MENU_ITEM({ trackStock: true, stock: 3 });
  let cart = {};
  cart = trayAdjust(cart, item, 'v_sm', 2);
  cart = trayAdjust(cart, item, 'v_lg', 2); // only 1 left in stock across choices
  assert.equal(trayQtyForItem(cart, 'it1'), 3);
  assert.equal(cart['it1::v_sm'].qty, 2);
  assert.equal(cart['it1::v_lg'].qty, 1);
  cart = trayAdjust(cart, item, 'v_sm', -2);
  assert.equal(cart['it1::v_sm'], undefined);
  cart = trayAdjust(cart, item, 'v_lg', -5);
  assert.deepEqual(trayOrderItems(cart), []);
});

test('tray caps a line at 99 and prices in integer minor units (variant price 0 falls back to item price)', () => {
  const item = MENU_ITEM();
  assert.equal(effectivePriceMinor(item, item.variants[1]), 625);
  assert.equal(effectivePriceMinor(item, item.variants[2]), 435);
  assert.equal(effectivePriceMinor(item, null), 435);
  assert.equal(minPriceMinor(item), 435);
  let cart = trayAdjust({}, item, 'v_lg', 150);
  assert.equal(cart['it1::v_lg'].qty, 99);
  cart = trayAdjust(cart, item, 'v_zero', 2);
  const s = traySummary(cart, [item]);
  assert.equal(s.count, 101);
  assert.equal(s.totalMinor, 99 * 625 + 2 * 435);
  assert.deepEqual(trayOrderItems(cart), [
    { itemId: 'it1', variantId: 'v_lg', qty: 99 },
    { itemId: 'it1', variantId: 'v_zero', qty: 2 },
  ]);
});

test('pruneTray drops only what is no longer possible after a fresh catalog', () => {
  const gone = MENU_ITEM({ id: 'it_gone', trackStock: true, stock: 0 });
  const low = MENU_ITEM({ id: 'it_low', trackStock: true, stock: 2 });
  const fine = MENU_ITEM({ id: 'it_fine' });
  let cart = {};
  cart = trayAdjust(cart, { ...gone, stock: 5 }, 'v_sm', 2);
  cart = trayAdjust(cart, { ...low, stock: 9 }, 'v_sm', 2);
  cart = trayAdjust(cart, { ...low, stock: 9 }, 'v_lg', 2);
  cart = trayAdjust(cart, fine, 'v_bad', 1);
  cart = trayAdjust(cart, fine, null, 3);
  const pruned = pruneTray(cart, [gone, low, fine]);
  assert.equal(pruned['it_gone::v_sm'], undefined); // sold out meanwhile
  assert.equal(pruned['it_low::v_sm'].qty, 2);
  assert.equal(pruned['it_low::v_lg'], undefined); // stock spent by the first choice
  assert.equal(pruned['it_fine::v_bad'], undefined); // variant no longer exists
  assert.equal(pruned['it_fine::'].qty, 3); // untouched line kept
});

test('category tabs follow showCategoryTabs and All is first', () => {
  const items6 = Array.from({ length: 6 }, (_, i) => ({ id: `i${i}`, categoryId: 'c1' }));
  const items7 = [...items6, { id: 'i6', categoryId: 'c1' }];
  assert.equal(showCategoryTabs([{ id: 'c1' }], items6), false);
  assert.equal(showCategoryTabs([{ id: 'c1' }], items7), true);
  assert.equal(showCategoryTabs([{ id: 'c1' }, { id: 'c2' }], items6), true);
  assert.deepEqual(tabCategories([{ id: 'c1', name: 'Hot' }], items6, 'All'), [{ id: 'all', label: 'All' }]);
  assert.deepEqual(tabCategories([{ id: 'c1', name: 'Hot' }], items7, 'All'), [
    { id: 'all', label: 'All' },
    { id: 'c1', label: 'Hot' },
  ]);
  const mixed = [...items6, { id: 'i6', categoryId: 'c2' }];
  assert.deepEqual(visibleMenuItems(mixed, 'c2', true).map((i) => i.id), ['i6']);
  assert.equal(visibleMenuItems(mixed, 'c2', false).length, 7);
  assert.equal(isItemOutOfStock(MENU_ITEM({ trackStock: true, stock: 0 })), true);
  assert.equal(isItemOutOfStock(MENU_ITEM({ trackStock: true, stock: 2 })), false);
  assert.equal(isItemOutOfStock(MENU_ITEM({ trackStock: false, stock: 0 })), false);
});

test('flow choice: product menu mode opens the menu; required order gates the dock', () => {
  assert.equal(isProductMenu({ store: { queueMode: 'product_menu' } }), true);
  assert.equal(isProductMenu({ store: { queueMode: 'standard' } }), false);
  assert.equal(isProductMenu(null), false);
  assert.equal(menuDockMode({ count: 0, allowJoinWithoutOrdering: false }), 'confirmDisabled');
  assert.equal(menuDockMode({ count: 0, allowJoinWithoutOrdering: true }), 'joinWithoutOrdering');
  assert.equal(menuDockMode({ count: 0, allowJoinWithoutOrdering: undefined }), 'joinWithoutOrdering'); // app rule: !== false
  assert.equal(menuDockMode({ count: 2, allowJoinWithoutOrdering: false }), 'confirm');
});

test('money formats like the app counter; pass order lines come from the ticket state', () => {
  assert.equal(formatMoneyMinor(500, 'SAR', 'en'), '5 SAR');
  assert.equal(formatMoneyMinor(550, 'SAR', 'en'), '5.50 SAR');
  assert.equal(formatMoneyMinor(123456, 'USD', 'en'), '1,234.56 USD');
  assert.ok(formatMoneyMinor(500, 'SAR', 'ar').startsWith('5 '));
  const ticket = {
    orderTotalMinor: 1900,
    orderItems: [
      { itemId: 'a', variantId: 'v_lg', variantLabel: 'Large', name: 'Latte', qty: 2, unitPriceMinor: 625, lineTotalMinor: 1250 },
      { itemId: 'b', variantId: null, variantLabel: null, name: 'Croissant', qty: 1, unitPriceMinor: 650, lineTotalMinor: 650 },
    ],
  };
  assert.deepEqual(passOrderSummary(ticket), {
    lines: [
      { qty: 2, name: 'Latte', variantLabel: 'Large', lineTotalMinor: 1250 },
      { qty: 1, name: 'Croissant', variantLabel: null, lineTotalMinor: 650 },
    ],
    totalMinor: 1900,
  });
  assert.deepEqual(passOrderSummary({ orderItems: [] }), { lines: [], totalMinor: 0 });
  assert.deepEqual(passOrderSummary(null), { lines: [], totalMinor: 0 });
  assert.equal(passOrderSummary({ orderItems: ticket.orderItems }).totalMinor, 1900);
});

test('library cutout path maps to the copied picture id', () => {
  assert.equal(libraryIdFromCutout('/assets/library/c_cafe3.webp'), 'cafe3');
  assert.equal(libraryIdFromCutout('/v1/images/op1/img1'), null);
  assert.equal(libraryIdFromCutout(null), null);
});

test('api catalog and orderItems in the join body', async () => {
  const { fn, calls } = fakeFetch(async () => jsonRes(200, { ok: true }));
  const api = createApi(fn);
  await api.catalog('rb7k42');
  assert.equal(calls[0].url, '/api/public/queues/RB7K42/catalog');
  await api.join({
    code: 'RB7K42', deviceId: 'web-1', locale: 'en',
    orderItems: [
      { itemId: 'a', variantId: 'v1', qty: 2 },
      { itemId: 'b', variantId: null, qty: 1 },
      { itemId: 'c', variantId: null, qty: 0 },
    ],
  });
  const body = JSON.parse(calls[1].init.body);
  assert.deepEqual(body.orderItems, [
    { itemId: 'a', variantId: 'v1', qty: 2 },
    { itemId: 'b', qty: 1 },
  ]);
  await api.join({ code: 'RB7K42', deviceId: 'web-1', locale: 'en', orderItems: [] });
  assert.equal(JSON.parse(calls[2].init.body).orderItems, undefined);
});

test('stop() during the unlock does not cancel it, and a ring meanwhile plays afterwards', async () => {
  let release;
  const calls = [];
  class FakeAudio {
    addEventListener() {}
    load() {}
    pause() { calls.push('pause'); }
    play() {
      calls.push(`play ${String(this.src).startsWith('data:') ? 'silent' : 'chime'}`);
      return calls.length === 1 ? new Promise((r) => { release = r; }) : Promise.resolve();
    }
  }
  const sound = createSound({ url: '/chime.mp3', AudioImpl: FakeAudio });
  assert.equal(sound.isReady(), false);
  const done = sound.unlock();
  assert.equal(sound.isReady(), true);
  assert.equal(sound.isUnlocked(), false);
  sound.stop();
  assert.equal(sound.ring('1:1'), true);
  release();
  await done;
  assert.deepEqual(calls, ['play silent', 'play chime']);
});
