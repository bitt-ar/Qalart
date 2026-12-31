import type { MessageKey } from '@qalart/shared';
import { NO_SHOW_LATE_MS } from '@/lib/motion';
import { DEMO_BUSINESS_SPECS, DEMO_GUEST_DEVICE_ID, DEMO_MAIN_QUEUE_ID, DEMO_SECOND_QUEUE_ID } from './seed';
import type { DemoWorld } from './world';

export type DemoRole = 'operator' | 'guest' | 'signed_out';
export type DemoScenarioMode = 'direct' | 'taps' | 'unmapped';
export type DemoStepRole = 'button' | 'tab' | 'menuitem' | 'checkbox' | 'switch' | 'radio' | 'textbox' | 'link' | 'heading' | 'dialog' | 'region';

export type DemoStep =
  | { do: 'tap'; name: MessageKey | string; role?: DemoStepRole; nth?: number; exact?: boolean; literal?: boolean }
  | { do: 'hold'; name: MessageKey | string; role?: DemoStepRole; ms?: number; nth?: number; literal?: boolean }
  | { do: 'swipe'; from: MessageKey | string; dir: 'left' | 'right' | 'up' | 'down'; px?: number; role?: DemoStepRole; literal?: boolean }
  | { do: 'type'; name: MessageKey | string; text: string; role?: DemoStepRole; literal?: boolean; clear?: boolean }
  | { do: 'wait'; name: MessageKey | string; role?: DemoStepRole; timeoutMs?: number; literal?: boolean }
  | { do: 'back' }
  | { do: 'scroll'; to: MessageKey | string; literal?: boolean }
  | { do: 'resize'; width: number; height: number };

export type ResolvedDemoStep =
  | { do: 'tap'; name: string; role?: DemoStepRole; nth?: number; exact?: boolean }
  | { do: 'hold'; name: string; role?: DemoStepRole; ms: number; nth?: number }
  | { do: 'swipe'; from: string; dir: 'left' | 'right' | 'up' | 'down'; px: number; role?: DemoStepRole }
  | { do: 'type'; name: string; text: string; role?: DemoStepRole; clear?: boolean }
  | { do: 'wait'; name: string; role?: DemoStepRole; timeoutMs: number }
  | { do: 'back' }
  | { do: 'scroll'; to: string }
  | { do: 'resize'; width: number; height: number };

export interface DemoScenario {
  index: number;
  id: string;
  section: string;
  parityTitle: string;
  component: string;
  role: DemoRole;
  mode: DemoScenarioMode;
  onboardingDone: boolean;
  notificationsEnabled?: boolean;
  standard?: boolean;
  listView?: boolean;
  stageIndex?: number;
  offline?: boolean;
  fail?: boolean;
  apply?: (world: DemoWorld) => void;
  steps?: readonly DemoStep[];
  unmappedReason?: string;
}

const APPLIERS: Record<string, (world: DemoWorld) => void> = {
  authFail: (w) => { w.authMode = 'failed'; },
  authExpired: (w) => { w.authMode = 'expired'; },
  authSlow: (w) => { w.latencyMs = 4000; },
  scannerValid: (w) => { w.scannerMode = 'valid'; },
  scannerInvalid: (w) => { w.scannerMode = 'invalid'; },
  scannerUnavailable: (w) => { w.scannerMode = 'unavailable'; },
  ratingPrompt: (w) => { w.showRatingPrompt = true; },
  deepLink: () => undefined,
  deepLinkSlow: (w) => { w.latencyMs = 4000; },
  deepLinkInvalid: (w) => { w.state.queues = []; },
  noQueues: (w) => { w.state.queues = []; w.state.subQueues = []; w.state.tickets = []; },
  emptyQueue: (w) => { w.state.tickets = w.state.tickets.filter((t) => t.queueId !== DEMO_MAIN_QUEUE_ID); },
  noServing: (w) => {
    w.state.tickets = w.state.tickets.filter((t) => !(t.queueId === DEMO_MAIN_QUEUE_ID && t.ticketSeq === 42));
    w.recomputeCounts(DEMO_MAIN_QUEUE_ID);
  },
  servingEnRoute: (w) => {
    const t = w.state.tickets.find((x) => x.queueId === DEMO_MAIN_QUEUE_ID && x.ticketSeq === 42);
    if (t) { t.status = 'en_route'; t.enRouteAtMs = Date.now() - 15_000; }
  },
  servingLate: (w) => {
    const t = w.state.tickets.find((x) => x.queueId === DEMO_MAIN_QUEUE_ID && x.ticketSeq === 42);
    if (t) { t.calledAtMs = Date.now() - (NO_SHOW_LATE_MS + 75_000); }
  },
  servingNameless: (w) => {
    const t = w.state.tickets.find((x) => x.queueId === DEMO_MAIN_QUEUE_ID && x.ticketSeq === 42);
    if (t) { t.guestName = ''; }
  },
  nameless43: (w) => {
    const t = w.state.tickets.find((x) => x.queueId === DEMO_MAIN_QUEUE_ID && x.ticketSeq === 43);
    if (t) { t.guestName = ''; }
  },
  queuePaused: (w) => {
    const q = w.state.queues.find((x) => x.id === DEMO_MAIN_QUEUE_ID);
    if (q) q.status = 'paused';
    w.state.store.subQueuePickerEnabled = false;
  },
  guestQueuePaused: (w) => {
    const q = w.state.queues.find((x) => x.id === DEMO_MAIN_QUEUE_ID);
    if (q) q.status = 'paused';
    w.state.store.subQueuePickerEnabled = false;
    w.state.activeGuestTicketId = null;
  },
  queueClosed: (w) => {
    const q = w.state.queues.find((x) => x.id === DEMO_MAIN_QUEUE_ID);
    if (q) q.status = 'closed';
  },
  queueFull: (w) => {
    const q = w.state.queues.find((x) => x.id === DEMO_MAIN_QUEUE_ID);
    if (q) q.capacity = 5;
    w.state.store.queueMode = 'standard';
    w.state.store.subQueuePickerEnabled = false;
  },
  emptySub2: (w) => {
    const t = w.state.tickets.find((x) => x.queueId === DEMO_MAIN_QUEUE_ID && x.ticketSeq === 47);
    if (t) t.subQueueId = null;
    w.recomputeCounts(DEMO_MAIN_QUEUE_ID);
  },
  bigOrderFirst: (w) => {
    const t = w.state.tickets.find((x) => x.queueId === DEMO_MAIN_QUEUE_ID && x.ticketSeq === 47);
    if (t) { w.enforceSingleCalled(DEMO_MAIN_QUEUE_ID, t.id); t.status = 'called'; t.calledAtMs = Date.now() - 25_000; }
    w.recomputeCounts(DEMO_MAIN_QUEUE_ID);
  },
  offlineError: (w) => { w.offline = true; w.fail = true; },
  noBans: (w) => { w.state.bans = []; },
  changeRequestFront: (w) => {
    w.state.tickets = w.state.tickets.filter((t) => t.queueId !== DEMO_MAIN_QUEUE_ID || t.ticketSeq >= 45);
    w.recomputeCounts(DEMO_MAIN_QUEUE_ID);
  },
  emptyCategory: (w) => {
    const sortOrder = w.state.categories.reduce((m, c) => Math.max(m, c.sortOrder), -1) + 1;
    const newCat = { id: 'cat-empty', operatorId: w.state.store.ownerUid, name: w.state.locale === 'ar' ? 'جديد' : 'New', sortOrder, createdAtMs: Date.now(), updatedAtMs: Date.now() };
    w.state.categories.push(newCat);
    w.forceOrderCategoryId = newCat.id;
  },
  emptyQueueTray: (w) => {
    w.state.tickets = w.state.tickets.filter((t) => t.queueId !== DEMO_MAIN_QUEUE_ID);
    w.recomputeCounts(DEMO_MAIN_QUEUE_ID);
    w.forceMobileOrderOpen = true;
  },
  soldOutItem: (w) => { if (w.state.items[3]) w.state.items[3].isAvailable = false; },
  noSubQueues: (w) => { w.state.subQueues = []; },
  subOccupied: (w) => { if (w.state.subQueues[0]) { w.state.subQueues[0].availability = 'occupied'; w.state.subQueues[0].effectiveAvailability = 'occupied'; } },
  outOfStockCatalog: (w) => {
    if (w.state.items[0]) { w.state.items[0].trackStock = true; w.state.items[0].stock = 0; }
    if (w.state.items[1]) { w.state.items[1].isAvailable = false; }
  },
  emptyCatalog: (w) => { w.state.items = []; },
  hubError: (w) => { w.customHubError = true; },
  emptyHubSales: (w) => { w.emptyHubSales = true; },
  emptyHubBurdens: (w) => { w.emptyHubBurdens = true; },
  zeroCostFirstItem: (w) => { w.zeroCostFirstItem = true; },
  noQueuesAndTeams: (w) => { w.state.queues = []; w.state.teams = []; },
  emptyLedger: (w) => { w.state.burdens = []; w.emptyHubSales = true; },
  noDueReminder: (w) => {
    const month = new Date().toISOString().slice(0, 7);
    w.state.presets.forEach((p) => { p.lastConfirmedMonth = month; });
  },
  slowHub: (w) => { w.hubLatencyMs = 60_000; },
  roundGoal: (w) => { w.state.store.monthlyGoalMinor = 3_000_000; },
  noGoal: (w) => { w.state.store.monthlyGoalMinor = null; },
  noInvites: (w) => { w.state.teamInvitations = []; },
  noTeams: (w) => { w.state.teams = []; w.state.teamInvitations = []; },
  teamNoQueue: (w) => { if (w.state.teams[0]) w.state.teams[0].activeQueue = null; },
  teamAccessLost: (w) => { w.teamAccessLostId = 't1'; },
  teamNotFound: (w) => { w.teamNotFoundId = 't1'; },
  emptyArchivedQueues: (w) => { w.state.archivedQueues = []; },
  emptyArchivedTickets: (w) => { w.state.archivedTickets = []; },
  emptyArchivedTicketItems: (w) => { if (w.state.archivedTickets[0]) { w.state.archivedTickets[0].orderItems = []; w.state.archivedTickets[0].orderTotalMinor = 0; } },
  emptyGuestArchive: (w) => { w.emptyGuestArchive = true; },
  diagIssues: (w) => { w.diagnostics = { hasIssue: true, issues: ['dnd_active', 'oem_background_limit'], settingsTarget: 'channel_turn_alert', notificationsEnabled: true, turnChannelBlocked: true, alarmChannelBlocked: false, dndActive: true, canUseFullScreenIntent: false }; },
  deleteFail: (w) => { w.deleteAccountMode = 'fail'; },
  deleteSlow: (w) => { w.deleteAccountMode = 'slow'; },
  guestEmpty: (w) => { w.state.activeGuestTicketId = null; w.extraGuestStates = []; },
  guestSignedInHub: (w) => { w.guestSignedInOperator = true; w.extraGuestStates = []; },
  guestHasPass: (w) => { w.state.activeGuestTicketId = `${DEMO_MAIN_QUEUE_ID}-t44`; },
  guestPickerDisabled: (w) => { w.state.activeGuestTicketId = `${DEMO_MAIN_QUEUE_ID}-t44`; w.state.store.subQueuePickerEnabled = false; },
  guestNext: (w) => {
    w.state.tickets = w.state.tickets.filter((t) => t.queueId !== DEMO_MAIN_QUEUE_ID || t.ticketSeq >= 44);
    w.state.activeGuestTicketId = `${DEMO_MAIN_QUEUE_ID}-t44`;
    w.recomputeCounts(DEMO_MAIN_QUEUE_ID);
  },
  guestNameless: (w) => {
    const t = w.state.tickets.find((x) => x.queueId === DEMO_MAIN_QUEUE_ID && x.ticketSeq === 44);
    if (t) t.guestName = '';
    w.state.activeGuestTicketId = `${DEMO_MAIN_QUEUE_ID}-t44`;
  },
  guestCalled: (w) => {
    const t = w.state.tickets.find((x) => x.queueId === DEMO_MAIN_QUEUE_ID && x.ticketSeq === 44);
    if (t) {
      w.enforceSingleCalled(DEMO_MAIN_QUEUE_ID, t.id);
      t.status = 'called';
      t.calledAtMs = Date.now() - 8_000;
      const caller = DEMO_BUSINESS_SPECS[w.state.spec].caller;
      t.calledByIdentity = w.state.locale === 'ar' ? caller[0] : caller[1];
    }
    w.state.activeGuestTicketId = `${DEMO_MAIN_QUEUE_ID}-t44`;
    w.recomputeCounts(DEMO_MAIN_QUEUE_ID);
  },
  guestSending: (w) => {
    const t = w.state.tickets.find((x) => x.queueId === DEMO_MAIN_QUEUE_ID && x.ticketSeq === 44);
    if (t) {
      w.enforceSingleCalled(DEMO_MAIN_QUEUE_ID, t.id);
      t.status = 'called';
      t.calledAtMs = Date.now() - 8_000;
      const caller = DEMO_BUSINESS_SPECS[w.state.spec].caller;
      t.calledByIdentity = w.state.locale === 'ar' ? caller[0] : caller[1];
    }
    w.state.activeGuestTicketId = `${DEMO_MAIN_QUEUE_ID}-t44`;
    w.holdEnRoute = true;
    w.recomputeCounts(DEMO_MAIN_QUEUE_ID);
  },
  guestEnRoute: (w) => {
    const t = w.state.tickets.find((x) => x.queueId === DEMO_MAIN_QUEUE_ID && x.ticketSeq === 44);
    if (t) {
      w.enforceSingleCalled(DEMO_MAIN_QUEUE_ID, t.id);
      t.status = 'en_route';
      t.calledAtMs = Date.now() - 20_000;
      t.enRouteAtMs = Date.now() - 5_000;
      const caller = DEMO_BUSINESS_SPECS[w.state.spec].caller;
      t.calledByIdentity = w.state.locale === 'ar' ? caller[0] : caller[1];
    }
    w.state.activeGuestTicketId = `${DEMO_MAIN_QUEUE_ID}-t44`;
    w.recomputeCounts(DEMO_MAIN_QUEUE_ID);
  },
  guestCompleted: (w) => {
    const t = w.state.tickets.find((x) => x.queueId === DEMO_MAIN_QUEUE_ID && x.ticketSeq === 44);
    if (t) { t.status = 'completed'; t.completedAtMs = Date.now() - 5_000; }
    w.state.activeGuestTicketId = `${DEMO_MAIN_QUEUE_ID}-t44`;
    w.recomputeCounts(DEMO_MAIN_QUEUE_ID);
  },
  guestCancelled: (w) => {
    const t = w.state.tickets.find((x) => x.queueId === DEMO_MAIN_QUEUE_ID && x.ticketSeq === 44);
    if (t) { t.status = 'cancelled'; t.cancelledAtMs = Date.now() - 5_000; }
    w.state.activeGuestTicketId = `${DEMO_MAIN_QUEUE_ID}-t44`;
    w.recomputeCounts(DEMO_MAIN_QUEUE_ID);
  },
  guestEmptyOrder: (w) => {
    const t = w.state.tickets.find((x) => x.queueId === DEMO_MAIN_QUEUE_ID && x.ticketSeq === 44);
    if (t) { t.orderItems = []; t.orderTotalMinor = 0; }
    w.state.activeGuestTicketId = `${DEMO_MAIN_QUEUE_ID}-t44`;
  },
  guestPendingChange: (w) => {
    const t = w.state.tickets.find((x) => x.queueId === DEMO_MAIN_QUEUE_ID && x.ticketSeq === 44);
    if (t) {
      const items = (t.orderItems ?? []).map((line, idx) =>
        idx === 2
          ? { ...line, qty: 2, lineTotalMinor: line.unitPriceMinor * 2 }
          : { ...line },
      );
      t.pendingChange = {
        items,
        totalMinor: items.reduce((sum, line) => sum + line.lineTotalMinor, 0),
        submittedAtMs: Date.now() - 30_000,
      };
    }
    w.state.activeGuestTicketId = `${DEMO_MAIN_QUEUE_ID}-t44`;
  },
  guestReopened: (w) => {
    w.state.activeGuestTicketId = `${DEMO_MAIN_QUEUE_ID}-t44`;
    w.reopenedGuestTicketId = `${DEMO_MAIN_QUEUE_ID}-t44`;
  },
  guestPassEmpty: (w) => {
    w.state.activeGuestTicketId = null;
    w.extraGuestStates = [];
    w.reopenedGuestTicketId = null;
    w.forceGuestPassOpen = true;
  },
  guestBanned: (w) => {
    w.state.bans.unshift({ queueId: DEMO_MAIN_QUEUE_ID, guestDeviceId: DEMO_GUEST_DEVICE_ID, deviceTag: 'self', guestName: '', ticketCode: '044', reason: 'Demo ban', bannedByUid: w.state.store.ownerUid, bannedAtMs: Date.now() });
    const q2 = w.state.queues.find((x) => x.id === DEMO_SECOND_QUEUE_ID);
    if (q2) q2.version += 1;
    w.state.store.queueMode = 'standard';
    w.state.store.subQueuePickerEnabled = false;
  },
  guestMenuReady: (w) => { w.state.store.queueMode = 'product_menu'; w.state.store.allowGuestOrders = true; w.state.standard = false; w.state.store.subQueuePickerEnabled = false; },
  guestMenuPickerReady: (w) => { w.state.store.queueMode = 'product_menu'; w.state.store.allowGuestOrders = true; w.state.standard = false; w.state.store.subQueuePickerEnabled = true; w.state.activeGuestTicketId = null; },
  guestMenuEmptyCategory: (w) => {
    w.state.store.queueMode = 'product_menu';
    w.state.store.allowGuestOrders = true;
    w.state.standard = false;
    w.state.store.subQueuePickerEnabled = false;
    const newCat = { id: 'cat-empty', operatorId: w.state.store.ownerUid, name: w.state.locale === 'ar' ? 'جديد' : 'New', sortOrder: w.state.categories.length, createdAtMs: Date.now(), updatedAtMs: Date.now() };
    w.state.categories.push(newCat);
  },
};

export const DEMO_SCENARIOS: readonly DemoScenario[] = [
  { index: 0, id: "onboarding-1", section: "الدخول", parityTitle: "المقدمة 1: إدارة الطوابير", component: "OnboardingFlow", role: "signed_out", mode: "direct", onboardingDone: false },
  { index: 1, id: "onboarding-2", section: "الدخول", parityTitle: "المقدمة 2: الطلب بسهولة", component: "OnboardingFlow", role: "signed_out", mode: "taps", onboardingDone: false, steps: [{"do": "tap", "name": "common.next", "role": "button"}] },
  { index: 2, id: "onboarding-3", section: "الدخول", parityTitle: "المقدمة 3: الاستلام السريع", component: "OnboardingFlow", role: "signed_out", mode: "taps", onboardingDone: false, steps: [{"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}] },
  { index: 3, id: "onboarding-4", section: "الدخول", parityTitle: "المقدمة 4: تنبيهات الدور", component: "OnboardingFlow", role: "signed_out", mode: "taps", onboardingDone: false, notificationsEnabled: true, steps: [{"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}] },
  { index: 4, id: "p004", section: "الدخول", parityTitle: "المقدمة: الإشعارات غير مفعلة", component: "OnboardingFlow", role: "signed_out", mode: "taps", onboardingDone: false, steps: [{"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}] },
  { index: 5, id: "p005", section: "الدخول", parityTitle: "مساعدة الجولة", component: "OnboardingFlow", role: "signed_out", mode: "taps", onboardingDone: false, steps: [{"do": "tap", "name": "common.help", "role": "button"}] },
  { index: 6, id: "signin", section: "الدخول", parityTitle: "تسجيل الدخول", component: "SignInScreen", role: "signed_out", mode: "direct", onboardingDone: true },
  { index: 7, id: "signin-error", section: "الدخول", parityTitle: "تعذر الدخول", component: "SignInScreen", role: "signed_out", mode: "taps", onboardingDone: true, apply: APPLIERS["authFail"], steps: [{"do": "tap", "name": "auth.googleBtn", "role": "button"}] },
  { index: 8, id: "signin-expired", section: "الدخول", parityTitle: "انتهت الجلسة", component: "SignInScreen", role: "operator", mode: "direct", onboardingDone: true, apply: APPLIERS["authExpired"] },
  { index: 9, id: "p009", section: "الدخول", parityTitle: "جارٍ الدخول", component: "SignInScreen", role: "signed_out", mode: "taps", onboardingDone: true, apply: APPLIERS["authSlow"], steps: [{"do": "tap", "name": "auth.googleBtn", "role": "button"}] },
  { index: 10, id: "p010", section: "الدخول", parityTitle: "تأكيد رابط طابور", component: "DeepLinkConfirmModal", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["deepLink"], steps: [{"do": "wait", "name": "deeplink.title", "timeoutMs": 3000}] },
  { index: 11, id: "p011", section: "الدخول", parityTitle: "رابط قيد التحقق", component: "DeepLinkConfirmModal", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["deepLinkSlow"], steps: [{"do": "wait", "name": "deeplink.title", "timeoutMs": 3000}] },
  { index: 12, id: "p012", section: "الدخول", parityTitle: "رابط غير صالح", component: "DeepLinkConfirmModal", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["deepLinkInvalid"], steps: [{"do": "wait", "name": "deeplink.invalid", "timeoutMs": 3000}] },
  { index: 13, id: "p013", section: "الدخول", parityTitle: "جولة الزائر: خطوة 1", component: "SpotlightTour", role: "guest", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.hub", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "settings.replayWalkthrough", "role": "button"}, {"do": "tap", "name": "tour.part1Title", "role": "button"}] },
  { index: 14, id: "p014", section: "الدخول", parityTitle: "جولة الزائر: خطوة 2", component: "SpotlightTour", role: "guest", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.hub", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "settings.replayWalkthrough", "role": "button"}, {"do": "tap", "name": "tour.part1Title", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}] },
  { index: 15, id: "p015", section: "الدخول", parityTitle: "جولة الزائر: خطوة 3", component: "SpotlightTour", role: "guest", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.hub", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "settings.replayWalkthrough", "role": "button"}, {"do": "tap", "name": "tour.part1Title", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}] },
  { index: 16, id: "p016", section: "الدخول", parityTitle: "جولة الزائر: خطوة 4", component: "SpotlightTour", role: "guest", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.hub", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "settings.replayWalkthrough", "role": "button"}, {"do": "tap", "name": "tour.part1Title", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}] },
  { index: 17, id: "p017", section: "الدخول", parityTitle: "جولة الزائر: خطوة 5", component: "SpotlightTour", role: "guest", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.hub", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "settings.replayWalkthrough", "role": "button"}, {"do": "tap", "name": "tour.part1Title", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}] },
  { index: 18, id: "p018", section: "الدخول", parityTitle: "جولة المشغّل: خطوة 1", component: "SpotlightTour", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "settings.replayWalkthrough", "role": "button"}, {"do": "tap", "name": "tour.part2Title", "role": "button"}] },
  { index: 19, id: "p019", section: "الدخول", parityTitle: "جولة المشغّل: خطوة 2", component: "SpotlightTour", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "settings.replayWalkthrough", "role": "button"}, {"do": "tap", "name": "tour.part2Title", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}] },
  { index: 20, id: "p020", section: "الدخول", parityTitle: "جولة المشغّل: خطوة 3", component: "SpotlightTour", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "settings.replayWalkthrough", "role": "button"}, {"do": "tap", "name": "tour.part2Title", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}] },
  { index: 21, id: "p021", section: "الدخول", parityTitle: "جولة المشغّل: خطوة 4", component: "SpotlightTour", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "settings.replayWalkthrough", "role": "button"}, {"do": "tap", "name": "tour.part2Title", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}] },
  { index: 22, id: "p022", section: "الدخول", parityTitle: "جولة المشغّل: خطوة 5", component: "SpotlightTour", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "settings.replayWalkthrough", "role": "button"}, {"do": "tap", "name": "tour.part2Title", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}] },
  { index: 23, id: "p023", section: "الدخول", parityTitle: "جولة المشغّل: خطوة 6", component: "SpotlightTour", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "settings.replayWalkthrough", "role": "button"}, {"do": "tap", "name": "tour.part2Title", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}] },
  { index: 24, id: "p024", section: "الدخول", parityTitle: "جولة المشغّل: خطوة 7", component: "SpotlightTour", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "settings.replayWalkthrough", "role": "button"}, {"do": "tap", "name": "tour.part2Title", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}] },
  { index: 25, id: "p025", section: "الدخول", parityTitle: "جولة المشغّل: خطوة 8", component: "SpotlightTour", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "settings.replayWalkthrough", "role": "button"}, {"do": "tap", "name": "tour.part2Title", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}, {"do": "tap", "name": "common.next", "role": "button"}] },
  { index: 26, id: "home-serving", section: "الطابور والنداء", parityTitle: "التذكرة قيد الخدمة: اضغط باستمرار للتسليم", component: "ActiveQueueLivePanel", role: "operator", mode: "direct", onboardingDone: true },
  { index: 27, id: "home-en-route", section: "الطابور والنداء", parityTitle: "الضيف في طريقه", component: "ActiveQueueLivePanel", role: "operator", mode: "direct", onboardingDone: true, apply: APPLIERS["servingEnRoute"] },
  { index: 28, id: "home-late", section: "الطابور والنداء", parityTitle: "لم يحضر: نقل للنهاية", component: "ActiveQueueLivePanel", role: "operator", mode: "direct", onboardingDone: true, apply: APPLIERS["servingLate"] },
  { index: 29, id: "home-no-serving", section: "الطابور والنداء", parityTitle: "لا أحد على الشباك: نادِ التالي", component: "ActiveQueueLivePanel", role: "operator", mode: "direct", onboardingDone: true, apply: APPLIERS["noServing"] },
  { index: 30, id: "home-next", section: "الطابور والنداء", parityTitle: "الضيف التالي على المسرح", component: "ActiveQueueLivePanel", role: "operator", mode: "direct", onboardingDone: true, stageIndex: 1 },
  { index: 31, id: "home-big-order", section: "الطابور والنداء", parityTitle: "طلب كبير على المسرح", component: "ActiveQueueLivePanel", role: "operator", mode: "direct", onboardingDone: true, stageIndex: 5 },
  { index: 32, id: "home-list", section: "الطابور والنداء", parityTitle: "عرض القائمة: اسحب للنداء أو الإزالة", component: "SwipeQueueRow", role: "operator", mode: "direct", onboardingDone: true, listView: true },
  { index: 33, id: "p033", section: "الطابور والنداء", parityTitle: "المسرح: طابور فرعي واحد", component: "ActiveQueueLivePanel", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "طابور الصباح", "role": "tab", "literal": true}, {"do": "tap", "name": "السيارة", "role": "button", "literal": true}] },
  { index: 34, id: "home-no-name", section: "الطابور والنداء", parityTitle: "ضيف بلا اسم", component: "ActiveQueueLivePanel", role: "operator", mode: "direct", onboardingDone: true, apply: APPLIERS["servingNameless"] },
  { index: 35, id: "p035", section: "الطابور والنداء", parityTitle: "تصفية بالطابور الفرعي", component: "QDropdownMenu", role: "operator", mode: "taps", onboardingDone: true, listView: true, steps: [{"do": "tap", "name": "الكل", "role": "button", "literal": true}] },
  { index: 36, id: "p036", section: "الطابور والنداء", parityTitle: "فرعي بلا ضيوف", component: "ActiveQueueLivePanel", role: "operator", mode: "taps", onboardingDone: true, listView: true, apply: APPLIERS["emptySub2"], steps: [{"do": "tap", "name": "الكل", "role": "button", "literal": true}, {"do": "tap", "name": "التراس", "role": "button", "literal": true}] },
  { index: 37, id: "home-empty", section: "الطابور والنداء", parityTitle: "لا منتظرين", component: "ActiveQueueLivePanel", role: "operator", mode: "direct", onboardingDone: true, apply: APPLIERS["emptyQueue"] },
  { index: 38, id: "home-no-queue", section: "الطابور والنداء", parityTitle: "لا يوجد طابور", component: "ActiveQueueLivePanel", role: "operator", mode: "direct", onboardingDone: true, apply: APPLIERS["noQueues"] },
  { index: 39, id: "home-paused", section: "الطابور والنداء", parityTitle: "الطابور متوقف", component: "ActiveQueueLivePanel", role: "operator", mode: "direct", onboardingDone: true, apply: APPLIERS["queuePaused"] },
  { index: 40, id: "p040", section: "الطابور والنداء", parityTitle: "بحث في التذاكر", component: "AppShell", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "common.search", "role": "button"}, {"do": "type", "name": "nav.searchTickets", "role": "textbox", "text": "يوسف"}] },
  { index: 41, id: "home-offline", section: "الطابور والنداء", parityTitle: "بلا اتصال وخطأ تحديث", component: "AppShell", role: "operator", mode: "direct", onboardingDone: true, offline: true, fail: true, apply: APPLIERS["offlineError"] },
  { index: 42, id: "home-rating", section: "الطابور والنداء", parityTitle: "طلب تقييم التطبيق", component: "LifecyclePromptCard", role: "operator", mode: "direct", onboardingDone: true, apply: APPLIERS["ratingPrompt"] },
  { index: 43, id: "p043", section: "الطابور والنداء", parityTitle: "إجراءات التذكرة", component: "OperatorQueuesView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "hold", "name": "043", "role": "button", "ms": 650, "literal": true, "nth": 3}] },
  { index: 44, id: "p044", section: "الطابور والنداء", parityTitle: "حظر الجهاز", component: "ConfirmBanSheet", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "hold", "name": "043", "role": "button", "ms": 650, "literal": true, "nth": 3}, {"do": "tap", "name": "queue.banBtn", "role": "button"}] },
  { index: 45, id: "p045", section: "الطابور والنداء", parityTitle: "حظر ضيف بلا اسم", component: "ConfirmBanSheet", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["nameless43"], steps: [{"do": "hold", "name": "043", "role": "button", "ms": 650, "literal": true, "nth": 3}, {"do": "tap", "name": "queue.banBtn", "role": "button"}] },
  { index: 46, id: "p046", section: "الطابور والنداء", parityTitle: "الأجهزة المحظورة", component: "BlockedDevicesScreen", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "hold", "name": "043", "role": "button", "ms": 650, "literal": true, "nth": 3}, {"do": "tap", "name": "queue.bannedDevices", "role": "button"}] },
  { index: 47, id: "p047", section: "الطابور والنداء", parityTitle: "لا أجهزة محظورة", component: "BlockedDevicesScreen", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["noBans"], steps: [{"do": "hold", "name": "043", "role": "button", "ms": 650, "literal": true, "nth": 3}, {"do": "tap", "name": "queue.bannedDevices", "role": "button"}] },
  { index: 48, id: "home-closed", section: "الطابور والنداء", parityTitle: "الطابور مغلق", component: "ActiveQueueLivePanel", role: "operator", mode: "direct", onboardingDone: true, apply: APPLIERS["queueClosed"] },
  { index: 49, id: "p049", section: "الطابور والنداء", parityTitle: "إجراءات سريعة (+)", component: "AppShell", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "hold", "name": "nav.quickActions", "role": "button", "ms": 650}] },
  { index: 50, id: "p050", section: "الطابور والنداء", parityTitle: "القائمة الجانبية", component: "AppShell", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}] },
  { index: 51, id: "order-42", section: "الطلب والتعديل", parityTitle: "★ الطلب: قائمة المشتريات", component: "TicketOrderTray", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "042", "role": "button", "literal": true}] },
  { index: 52, id: "order-big", section: "الطلب والتعديل", parityTitle: "★ طلب كبير", component: "TicketOrderTray", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "047", "role": "button", "literal": true}, {"do": "wait", "name": "الطلب 047", "role": "button", "literal": true, "timeoutMs": 3000}, {"do": "tap", "name": "الطلب 047", "role": "button", "literal": true}] },
  { index: 53, id: "order-diff", section: "الطلب والتعديل", parityTitle: "★ طلب تعديل: ما تغيّر عن الأصل", component: "ChangeRequestDiffCard", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "045", "role": "button", "literal": true}, {"do": "wait", "name": "الطلب 045", "role": "button", "literal": true, "timeoutMs": 3000}, {"do": "tap", "name": "الطلب 045", "role": "button", "literal": true}] },
  { index: 54, id: "queue-diff", section: "الطلب والتعديل", parityTitle: "طلب التعديل على شاشة الطابور", component: "ChangeRequestDiffCard", role: "operator", mode: "direct", onboardingDone: true, apply: APPLIERS["changeRequestFront"] },
  { index: 55, id: "p055", section: "الطلب والتعديل", parityTitle: "★ تذكرة المطبخ 80 مم", component: "lib/printer", role: "operator", mode: "unmapped", onboardingDone: true, unmappedReason: "Thermal/PDF print output; no standalone in-app screen." },
  { index: 56, id: "p056", section: "الطلب والتعديل", parityTitle: "تعديل الطلب (الصينية)", component: "TicketOrderTray", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "042", "role": "button", "literal": true}, {"do": "tap", "name": "v3.editOrd", "role": "button"}] },
  { index: 57, id: "p057", section: "الطلب والتعديل", parityTitle: "طلب فارغ", component: "TicketOrderTray", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "048", "role": "button", "literal": true}, {"do": "wait", "name": "الطلب 048", "role": "button", "literal": true, "timeoutMs": 3000}, {"do": "tap", "name": "الطلب 048", "role": "button", "literal": true}] },
  { index: 58, id: "p058", section: "الطلب والتعديل", parityTitle: "تفاصيل المنتج والخيارات", component: "TicketOrderTray", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "042", "role": "button", "literal": true}, {"do": "tap", "name": "v3.editOrd", "role": "button"}, {"do": "tap", "name": "فلات وايت", "role": "button", "literal": true}] },
  { index: 59, id: "p059", section: "الطلب والتعديل", parityTitle: "منتج غير مضاف بعد", component: "TicketOrderTray", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "042", "role": "button", "literal": true}, {"do": "tap", "name": "v3.editOrd", "role": "button"}, {"do": "hold", "name": "إضافة أوبرا بالفستق", "role": "button", "ms": 650, "literal": true}] },
  { index: 60, id: "p060", section: "الطلب والتعديل", parityTitle: "قسم بلا أصناف في الصينية", component: "TicketOrderTray", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["emptyCategory"], steps: [{"do": "tap", "name": "042", "role": "button", "literal": true}, {"do": "tap", "name": "v3.editOrd", "role": "button"}] },
  { index: 61, id: "p061", section: "الطلب والتعديل", parityTitle: "صنف نفد في الصينية", component: "TicketOrderTray", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["soldOutItem"], steps: [{"do": "tap", "name": "042", "role": "button", "literal": true}, {"do": "tap", "name": "v3.editOrd", "role": "button"}] },
  { index: 62, id: "p062", section: "الطلب والتعديل", parityTitle: "لم تُختر تذكرة", component: "TicketOrderTray", role: "operator", mode: "direct", onboardingDone: true, apply: APPLIERS["emptyQueueTray"] },
  { index: 63, id: "p063", section: "الطلب والتعديل", parityTitle: "شاشة لوحية بعرض مقسوم", component: "AppShell", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "resize", "width": 1100, "height": 900}] },
  { index: 64, id: "p064", section: "الطلب والتعديل", parityTitle: "إيصال 80 مم", component: "lib/printer", role: "operator", mode: "unmapped", onboardingDone: true, unmappedReason: "Thermal/PDF print output; no standalone in-app screen." },
  { index: 65, id: "p065", section: "الطوابير والفروع", parityTitle: "جميع الطوابير", component: "QueuesDirectory", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "queue.allQueues", "role": "button"}] },
  { index: 66, id: "p066", section: "الطوابير والفروع", parityTitle: "بلا طوابير فرعية", component: "QueuesDirectory", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["noSubQueues"], steps: [{"do": "tap", "name": "queue.allQueues", "role": "button"}] },
  { index: 67, id: "p067", section: "الطوابير والفروع", parityTitle: "لا طوابير بعد", component: "QueuesDirectory", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["noQueues"], steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "wait", "name": "nav.queues", "role": "button", "timeoutMs": 3000}, {"do": "tap", "name": "nav.queues", "role": "button", "exact": true}] },
  { index: 68, id: "p068", section: "الطوابير والفروع", parityTitle: "طابور جديد", component: "CreateQueueSheet", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.quickActions", "role": "button"}, {"do": "wait", "name": "arc.newQueue", "role": "menuitem", "timeoutMs": 3000}, {"do": "tap", "name": "arc.newQueue", "role": "menuitem"}] },
  { index: 69, id: "p069", section: "الطوابير والفروع", parityTitle: "خيارات الطابور", component: "QueueOptionsSheet", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "hold", "name": "طابور الصباح", "role": "button", "ms": 650, "literal": true}] },
  { index: 70, id: "p070", section: "الطوابير والفروع", parityTitle: "رمز QR للطابور", component: "QueueQrSheet", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "queue.qrCode", "role": "button"}] },
  { index: 71, id: "p071", section: "الطوابير والفروع", parityTitle: "شاشة العرض من الطابور", component: "QueueTvSheet", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "queue.allQueues", "role": "button"}, {"do": "hold", "name": "RB7K42", "role": "button", "ms": 650, "literal": true}, {"do": "tap", "name": "queue.tvDisplay", "role": "button"}] },
  { index: 72, id: "p072", section: "الطوابير والفروع", parityTitle: "إعدادات الطابور", component: "QueueSettingsSheet", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "queue.allQueues", "role": "button"}, {"do": "hold", "name": "RB7K42", "role": "button", "ms": 650, "literal": true}, {"do": "tap", "name": "common.settings", "role": "button"}] },
  { index: 73, id: "p073", section: "الطوابير والفروع", parityTitle: "إغلاق الطابور", component: "ConfirmActionSheet", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "queue.allQueues", "role": "button"}, {"do": "hold", "name": "RB7K42", "role": "button", "ms": 650, "literal": true}, {"do": "tap", "name": "queue.closeQueue", "role": "button"}] },
  { index: 74, id: "p074", section: "الطوابير والفروع", parityTitle: "طابور فرعي جديد", component: "CreateSubQueueSheet", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "hold", "name": "nav.quickActions", "role": "button", "ms": 650}, {"do": "tap", "name": "arc.newSubQueue", "role": "menuitem"}] },
  { index: 75, id: "p075", section: "الطوابير والفروع", parityTitle: "سعة غير صحيحة", component: "CreateSubQueueSheet", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "hold", "name": "nav.quickActions", "role": "button", "ms": 650}, {"do": "tap", "name": "arc.newSubQueue", "role": "menuitem"}, {"do": "type", "name": "subq.nameLabel", "role": "textbox", "text": "VIP"}, {"do": "type", "name": "subq.capacityLabel", "role": "textbox", "text": "0"}, {"do": "tap", "name": "subq.addBtn", "role": "button"}] },
  { index: 76, id: "p076", section: "الطوابير والفروع", parityTitle: "خيارات الفرعي", component: "SubQueueOptionsSheet", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "queue.allQueues", "role": "button"}, {"do": "hold", "name": "JX4N7P", "role": "button", "ms": 650, "literal": true}] },
  { index: 77, id: "p077", section: "الطوابير والفروع", parityTitle: "خيارات فرعي مشغول", component: "SubQueueOptionsSheet", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["subOccupied"], steps: [{"do": "tap", "name": "queue.allQueues", "role": "button"}, {"do": "hold", "name": "JX4N7P", "role": "button", "ms": 650, "literal": true}] },
  { index: 78, id: "p078", section: "الطوابير والفروع", parityTitle: "رمز QR للفرعي", component: "SubQueueQrSheet", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "queue.allQueues", "role": "button"}, {"do": "hold", "name": "JX4N7P", "role": "button", "ms": 650, "literal": true}, {"do": "wait", "name": "subq.rename", "role": "button", "timeoutMs": 3000}, {"do": "tap", "name": "subq.qrCode", "role": "button", "exact": true}] },
  { index: 79, id: "p079", section: "الطوابير والفروع", parityTitle: "إعادة تسمية الفرعي", component: "SubQueueRenameSheet", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "queue.allQueues", "role": "button"}, {"do": "hold", "name": "JX4N7P", "role": "button", "ms": 650, "literal": true}, {"do": "tap", "name": "subq.rename", "role": "button"}] },
  { index: 80, id: "p080", section: "الطوابير والفروع", parityTitle: "حالة الفرعي وسعته", component: "SubQueueSettingsSheet", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "queue.allQueues", "role": "button"}, {"do": "hold", "name": "JX4N7P", "role": "button", "ms": 650, "literal": true}, {"do": "tap", "name": "subq.settings", "role": "button"}] },
  { index: 81, id: "p081", section: "الطوابير والفروع", parityTitle: "لوحة QR للكاونتر", component: "CounterSignView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "queue.qrCode", "role": "button"}, {"do": "tap", "name": "printer.printStand", "role": "button"}] },
  { index: 82, id: "p082", section: "الطوابير والفروع", parityTitle: "لا طابور للوحة", component: "CounterSignView", role: "operator", mode: "direct", onboardingDone: true, apply: APPLIERS["noQueues"] },
  { index: 83, id: "p083", section: "الطوابير والفروع", parityTitle: "ملصق A4", component: "lib/printer", role: "operator", mode: "unmapped", onboardingDone: true, unmappedReason: "Thermal/PDF print output; no standalone in-app screen." },
  { index: 84, id: "p084", section: "الطوابير والفروع", parityTitle: "حامل A5", component: "lib/printer", role: "operator", mode: "unmapped", onboardingDone: true, unmappedReason: "Thermal/PDF print output; no standalone in-app screen." },
  { index: 85, id: "p085", section: "الطوابير والفروع", parityTitle: "بطاقة طاولة", component: "lib/printer", role: "operator", mode: "unmapped", onboardingDone: true, unmappedReason: "Thermal/PDF print output; no standalone in-app screen." },
  { index: 86, id: "p086", section: "شاشة العرض", parityTitle: "التحكم بالبث", component: "TvBoardView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.fullscreenDisplay", "role": "button"}] },
  { index: 87, id: "p087", section: "شاشة العرض", parityTitle: "البث متوقف", component: "TvBoardView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.fullscreenDisplay", "role": "button"}] },
  { index: 88, id: "p088", section: "شاشة العرض", parityTitle: "إبقاء الشاشة تعمل", component: "TvBoardView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.fullscreenDisplay", "role": "button"}, {"do": "tap", "name": "tv.keepOnLabel", "role": "button"}] },
  { index: 89, id: "p089", section: "شاشة العرض", parityTitle: "نداء على الشاشة", component: "TvBoardView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.fullscreenDisplay", "role": "button"}] },
  { index: 90, id: "p090", section: "شاشة العرض", parityTitle: "لا طابور للبث", component: "TvBoardView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["noQueues"], steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.fullscreenDisplay", "role": "button"}] },
  { index: 91, id: "p091", section: "شاشة العرض", parityTitle: "شاشة التلفاز", component: "TvBoardAssets.kt", role: "operator", mode: "unmapped", onboardingDone: true, unmappedReason: "Rendered by native Android Kotlin TvBoardAssets.kt, not React DOM." },
  { index: 92, id: "p092", section: "شاشة العرض", parityTitle: "التلفاز بلا اتصال", component: "TvBoardAssets.kt", role: "operator", mode: "unmapped", onboardingDone: true, unmappedReason: "Rendered by native Android Kotlin TvBoardAssets.kt, not React DOM." },
  { index: 93, id: "p093", section: "شاشة العرض", parityTitle: "التلفاز ينتظر الضيف التالي", component: "TvBoardAssets.kt", role: "operator", mode: "unmapped", onboardingDone: true, unmappedReason: "Rendered by native Android Kotlin TvBoardAssets.kt, not React DOM." },
  { index: 94, id: "p094", section: "المتجر والصور", parityTitle: "المتجر", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.store", "role": "button"}] },
  { index: 95, id: "p095", section: "المتجر والصور", parityTitle: "مخزون منخفض", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.store", "role": "button"}] },
  { index: 96, id: "p096", section: "المتجر والصور", parityTitle: "نفد أو متوقف", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["outOfStockCatalog"], steps: [{"do": "tap", "name": "nav.store", "role": "button"}] },
  { index: 97, id: "p097", section: "المتجر والصور", parityTitle: "بحث بلا نتيجة", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.store", "role": "button"}, {"do": "tap", "name": "common.search", "role": "button", "exact": true}, {"do": "type", "name": "nav.searchPantry", "role": "textbox", "text": "zzz"}] },
  { index: 98, id: "p098", section: "المتجر والصور", parityTitle: "متجر فارغ", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["emptyCatalog"], steps: [{"do": "tap", "name": "nav.store", "role": "button"}] },
  { index: 99, id: "p099", section: "المتجر والصور", parityTitle: "تحديد عدة عناصر", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.store", "role": "button"}, {"do": "hold", "name": "فلات وايت", "role": "button", "ms": 650, "literal": true}, {"do": "tap", "name": "ماتشا مثلجة", "role": "button", "literal": true}] },
  { index: 100, id: "p100", section: "المتجر والصور", parityTitle: "نقل إلى قسم", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.store", "role": "button"}, {"do": "hold", "name": "فلات وايت", "role": "button", "ms": 650, "literal": true}, {"do": "tap", "name": "catalog.moveCategory", "role": "button"}] },
  { index: 101, id: "p101", section: "المتجر والصور", parityTitle: "حذف المحدد", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.store", "role": "button"}, {"do": "hold", "name": "فلات وايت", "role": "button", "ms": 650, "literal": true}, {"do": "tap", "name": "catalog.deleteSelected", "role": "button"}] },
  { index: 102, id: "p102", section: "المتجر والصور", parityTitle: "إضافة (+) في المتجر", component: "AppShell", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.store", "role": "button"}, {"do": "hold", "name": "catalog.addItem", "role": "button", "ms": 650}] },
  { index: 103, id: "p103", section: "المتجر والصور", parityTitle: "قسم جديد", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.store", "role": "button"}, {"do": "hold", "name": "catalog.addItem", "role": "button", "ms": 650}, {"do": "tap", "name": "catalog.addCategory", "role": "menuitem"}] },
  { index: 104, id: "p104", section: "المتجر والصور", parityTitle: "تعديل عنصر", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.store", "role": "button"}, {"do": "tap", "name": "كرواسون بالزبدة", "role": "button", "literal": true}] },
  { index: 105, id: "p105", section: "المتجر والصور", parityTitle: "خيارات العنصر (أحجام)", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.store", "role": "button"}, {"do": "tap", "name": "فلات وايت", "role": "button", "literal": true}] },
  { index: 106, id: "p106", section: "المتجر والصور", parityTitle: "جارٍ رفع الصورة", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.store", "role": "button"}, {"do": "tap", "name": "كرواسون بالزبدة", "role": "button", "literal": true}] },
  { index: 107, id: "p107", section: "المتجر والصور", parityTitle: "عنصر جديد", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.store", "role": "button"}, {"do": "hold", "name": "catalog.addItem", "role": "button", "ms": 650}, {"do": "tap", "name": "catalog.addItem", "role": "menuitem"}] },
  { index: 108, id: "p108", section: "المتجر والصور", parityTitle: "حذف العنصر", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.store", "role": "button"}, {"do": "tap", "name": "كرواسون بالزبدة", "role": "button", "literal": true}, {"do": "tap", "name": "catalog.deleteItem", "role": "button"}] },
  { index: 109, id: "p109", section: "المتجر والصور", parityTitle: "تعديلات غير محفوظة", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.store", "role": "button"}, {"do": "tap", "name": "كرواسون بالزبدة", "role": "button", "literal": true}, {"do": "type", "name": "catalog.namePlaceholder", "role": "textbox", "text": "كرواسون"}, {"do": "tap", "name": "common.back", "role": "button"}] },
  { index: 110, id: "p110", section: "المتجر والصور", parityTitle: "★ صورة من المكتبة", component: "جديد", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.store", "role": "button"}, {"do": "tap", "name": "كرواسون بالزبدة", "role": "button", "literal": true}, {"do": "tap", "name": "v3.photo", "role": "button"}] },
  { index: 111, id: "p111", section: "المتجر والصور", parityTitle: "★ صورة من هاتفك", component: "جديد", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.store", "role": "button"}, {"do": "tap", "name": "كرواسون بالزبدة", "role": "button", "literal": true}, {"do": "tap", "name": "v3.photo", "role": "button"}, {"do": "tap", "name": "v3.mine", "role": "button"}, {"do": "tap", "name": "v3.sampleCake", "role": "button"}] },
  { index: 112, id: "p112", section: "المتجر والصور", parityTitle: "استيراد CSV: اختيار", component: "CsvImportView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.store", "role": "button"}, {"do": "hold", "name": "catalog.addItem", "role": "button", "ms": 650}, {"do": "tap", "name": "catalog.importCsv", "role": "menuitem"}] },
  { index: 113, id: "p113", section: "المتجر والصور", parityTitle: "استيراد CSV: معاينة", component: "CsvImportView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.store", "role": "button"}, {"do": "hold", "name": "catalog.addItem", "role": "button", "ms": 650}, {"do": "tap", "name": "catalog.importCsv", "role": "menuitem"}] },
  { index: 114, id: "p114", section: "المتجر والصور", parityTitle: "استيراد CSV: جارٍ", component: "CsvImportView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.store", "role": "button"}, {"do": "hold", "name": "catalog.addItem", "role": "button", "ms": 650}, {"do": "tap", "name": "catalog.importCsv", "role": "menuitem"}] },
  { index: 115, id: "p115", section: "المتجر والصور", parityTitle: "استيراد CSV: اكتمل", component: "CsvImportView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.store", "role": "button"}, {"do": "hold", "name": "catalog.addItem", "role": "button", "ms": 650}, {"do": "tap", "name": "catalog.importCsv", "role": "menuitem"}] },
  { index: 116, id: "p116", section: "التقارير", parityTitle: "لوحة التقارير", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.reports", "role": "button"}] },
  { index: 117, id: "p117", section: "التقارير", parityTitle: "فترة مخصصة", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.reports", "role": "button"}, {"do": "tap", "name": "hub.periodCustom", "role": "button"}] },
  { index: 118, id: "p118", section: "التقارير", parityTitle: "فترة أطول من سنة", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.reports", "role": "button"}, {"do": "tap", "name": "hub.periodCustom", "role": "button"}, {"do": "type", "name": "hub.fromDate", "role": "textbox", "text": "2025-01-01"}, {"do": "tap", "name": "hub.applyRange", "role": "button"}] },
  { index: 119, id: "p119", section: "التقارير", parityTitle: "تعذر التحميل", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, offline: true, apply: APPLIERS["hubError"], steps: [{"do": "tap", "name": "nav.reports", "role": "button"}] },
  { index: 120, id: "p120", section: "التقارير", parityTitle: "اقتراح تحديث التكلفة", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["noDueReminder"], steps: [{"do": "tap", "name": "nav.reports", "role": "button"}] },
  { index: 121, id: "p121", section: "التقارير", parityTitle: "تحليل الأرباح", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.reports", "role": "button"}, {"do": "tap", "name": "hub.profitBreakdown", "role": "button"}] },
  { index: 122, id: "p122", section: "التقارير", parityTitle: "لا مبيعات في الفترة", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["emptyHubSales"], steps: [{"do": "tap", "name": "nav.reports", "role": "button"}, {"do": "tap", "name": "hub.profitBreakdown", "role": "button"}] },
  { index: 123, id: "p123", section: "التقارير", parityTitle: "مزامنة ملف المتجر", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["slowHub"], steps: [{"do": "tap", "name": "nav.reports", "role": "button"}] },
  { index: 124, id: "p124", section: "التقارير", parityTitle: "لا أعباء في الفترة", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["emptyHubBurdens"], steps: [{"do": "tap", "name": "nav.reports", "role": "button"}, {"do": "tap", "name": "hub.burdens", "role": "button"}] },
  { index: 125, id: "p125", section: "التقارير", parityTitle: "صنف بلا سعر تكلفة", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["zeroCostFirstItem"], steps: [{"do": "tap", "name": "nav.reports", "role": "button"}, {"do": "tap", "name": "hub.topCatalogItems", "role": "button"}] },
  { index: 126, id: "p126", section: "التقارير", parityTitle: "التكاليف", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.reports", "role": "button"}, {"do": "tap", "name": "hub.burdens", "role": "button"}] },
  { index: 127, id: "p127", section: "التقارير", parityTitle: "الأكثر مبيعًا", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.reports", "role": "button"}, {"do": "tap", "name": "hub.topCatalogItems", "role": "button"}] },
  { index: 128, id: "p128", section: "التقارير", parityTitle: "عمليات الطابور", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.reports", "role": "button"}, {"do": "tap", "name": "hub.tabQueueOps", "role": "button"}] },
  { index: 129, id: "p129", section: "التقارير", parityTitle: "لا نشاط للفروع والمنادين", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["noQueuesAndTeams"], steps: [{"do": "tap", "name": "nav.reports", "role": "button"}, {"do": "tap", "name": "hub.tabQueueOps", "role": "button"}] },
  { index: 130, id: "p130", section: "التقارير", parityTitle: "السجل", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.reports", "role": "button"}, {"do": "tap", "name": "hub.seeAll", "role": "button"}] },
  { index: 131, id: "p131", section: "التقارير", parityTitle: "سجل فارغ", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["emptyLedger"], steps: [{"do": "tap", "name": "nav.reports", "role": "button"}, {"do": "tap", "name": "hub.seeAll", "role": "button"}] },
  { index: 132, id: "p132", section: "التقارير", parityTitle: "تكلفة: مصروف", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.reports", "role": "button"}, {"do": "tap", "name": "hub.logCost", "role": "button"}] },
  { index: 133, id: "p133", section: "التقارير", parityTitle: "تكلفة: فئة مخصصة وتكرار شهري", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.reports", "role": "button"}, {"do": "tap", "name": "hub.logCost", "role": "button"}, {"do": "tap", "name": "burden.addCustomCat", "role": "button", "exact": true}, {"do": "tap", "name": "burden.fixedMonthlyTitle", "role": "switch"}, {"do": "scroll", "to": "burden.modeOperational"}] },
  { index: 134, id: "p134", section: "التقارير", parityTitle: "تكلفة: مخزون", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.reports", "role": "button"}, {"do": "tap", "name": "hub.logCost", "role": "button"}, {"do": "tap", "name": "burden.modeStock", "role": "button", "exact": true}, {"do": "tap", "name": "burden.updateCostTitle", "role": "switch"}, {"do": "scroll", "to": "burden.modeOperational"}] },
  { index: 135, id: "p135", section: "التقارير", parityTitle: "فئة مخصصة وحذفها", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.reports", "role": "button"}, {"do": "tap", "name": "hub.logCost", "role": "button"}, {"do": "tap", "name": "التغليف", "role": "button", "literal": true}, {"do": "scroll", "to": "burden.modeOperational"}] },
  { index: 136, id: "p136", section: "التقارير", parityTitle: "أخطاء التكلفة", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.reports", "role": "button"}, {"do": "tap", "name": "hub.logCost", "role": "button"}, {"do": "tap", "name": "burden.saveBtn", "role": "button", "exact": true}] },
  { index: 137, id: "p137", section: "التقارير", parityTitle: "حذف سجل", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.reports", "role": "button"}, {"do": "tap", "name": "hub.seeAll", "role": "button"}, {"do": "tap", "name": "إيجار ديسمبر", "role": "button", "literal": true}] },
  { index: 138, id: "p138", section: "التقارير", parityTitle: "الهدف الشهري", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["roundGoal"], steps: [{"do": "tap", "name": "nav.reports", "role": "button"}, {"do": "tap", "name": "goal.editAria", "role": "button"}] },
  { index: 139, id: "p139", section: "التقارير", parityTitle: "بدون هدف", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["noGoal"], steps: [{"do": "tap", "name": "nav.reports", "role": "button"}] },
  { index: 140, id: "p140", section: "التقارير", parityTitle: "تصدير Excel", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.reports", "role": "button"}, {"do": "tap", "name": "hub.exportXlsx", "role": "button"}] },
  { index: 141, id: "p141", section: "التقارير", parityTitle: "جارٍ التصدير", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.reports", "role": "button"}, {"do": "tap", "name": "hub.exportXlsx", "role": "button"}] },
  { index: 142, id: "p142", section: "التقارير", parityTitle: "اكتمل التصدير", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.reports", "role": "button"}, {"do": "tap", "name": "hub.exportXlsx", "role": "button"}] },
  { index: 143, id: "p143", section: "الفرق", parityTitle: "فرقك", component: "TeamsView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.teams", "role": "button"}] },
  { index: 144, id: "p144", section: "الفرق", parityTitle: "الدعوات", component: "TeamsView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.teams", "role": "button"}, {"do": "tap", "name": "teams.tabInvites", "role": "button"}] },
  { index: 145, id: "p145", section: "الفرق", parityTitle: "لا دعوات", component: "TeamsView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["noInvites"], steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.teams", "role": "button"}, {"do": "tap", "name": "teams.tabInvites", "role": "button"}] },
  { index: 146, id: "p146", section: "الفرق", parityTitle: "لا فرق بعد", component: "TeamsView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["noTeams"], steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.teams", "role": "button"}] },
  { index: 147, id: "p147", section: "الفرق", parityTitle: "إنشاء فريق", component: "TeamsView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.teams", "role": "button"}, {"do": "tap", "name": "teams.createBtn", "role": "button"}] },
  { index: 148, id: "p148", section: "الفرق", parityTitle: "تعديل فريق", component: "TeamsView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.teams", "role": "button"}, {"do": "tap", "name": "فريق الصباح", "role": "button", "literal": true}, {"do": "tap", "name": "teams.editTitle", "role": "button"}] },
  { index: 149, id: "p149", section: "الفرق", parityTitle: "فريق تملكه", component: "TeamDetailView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.teams", "role": "button"}, {"do": "tap", "name": "فريق الصباح", "role": "button", "literal": true}] },
  { index: 150, id: "p150", section: "الفرق", parityTitle: "فريق أنت عضو فيه", component: "TeamDetailView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.teams", "role": "button"}, {"do": "tap", "name": "فريق نهاية الأسبوع", "role": "button", "literal": true}] },
  { index: 151, id: "p151", section: "الفرق", parityTitle: "لا طابور للفريق", component: "TeamDetailView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["teamNoQueue"], steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.teams", "role": "button"}, {"do": "tap", "name": "فريق الصباح", "role": "button", "literal": true}] },
  { index: 152, id: "p152", section: "الفرق", parityTitle: "بريد غير صحيح", component: "TeamDetailView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.teams", "role": "button"}, {"do": "tap", "name": "فريق الصباح", "role": "button", "literal": true}, {"do": "type", "name": "teams.invitePlaceholder", "role": "textbox", "text": "sara"}, {"do": "tap", "name": "teams.inviteBtn", "role": "button", "exact": true}] },
  { index: 153, id: "p153", section: "الفرق", parityTitle: "ملف العضو وهوية المنادي", component: "TeamDetailView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.teams", "role": "button"}, {"do": "tap", "name": "فريق الصباح", "role": "button", "literal": true}, {"do": "tap", "name": "ريم فهد", "role": "button", "literal": true}] },
  { index: 154, id: "p154", section: "الفرق", parityTitle: "إزالة عضو", component: "TeamDetailView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.teams", "role": "button"}, {"do": "tap", "name": "فريق الصباح", "role": "button", "literal": true}, {"do": "tap", "name": "ريم فهد", "role": "button", "literal": true}, {"do": "tap", "name": "teams.kickMember", "role": "button"}] },
  { index: 155, id: "p155", section: "الفرق", parityTitle: "مغادرة الفريق", component: "TeamDetailView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.teams", "role": "button"}, {"do": "tap", "name": "فريق نهاية الأسبوع", "role": "button", "literal": true}, {"do": "tap", "name": "teams.leaveTeam", "role": "button"}] },
  { index: 156, id: "p156", section: "الفرق", parityTitle: "لم تعد عضوًا", component: "TeamDetailView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["teamNotFound"], steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.teams", "role": "button"}, {"do": "tap", "name": "فريق الصباح", "role": "button", "literal": true}] },
  { index: 157, id: "p157", section: "الأرشيف", parityTitle: "الطوابير المؤرشفة", component: "ArchiveView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.archive", "role": "button"}] },
  { index: 158, id: "p158", section: "الأرشيف", parityTitle: "التذاكر المؤرشفة", component: "ArchiveView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.archive", "role": "button"}, {"do": "tap", "name": "archive.tabTickets", "role": "button"}] },
  { index: 159, id: "p159", section: "الأرشيف", parityTitle: "تحديد وحذف", component: "ArchiveView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.archive", "role": "button"}, {"do": "tap", "name": "archive.tabTickets", "role": "button"}, {"do": "tap", "name": "archive.select", "role": "button"}, {"do": "tap", "name": "041", "role": "button", "literal": true}, {"do": "tap", "name": "040", "role": "button", "literal": true}] },
  { index: 160, id: "p160", section: "الأرشيف", parityTitle: "تحديد الكل", component: "ArchiveView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.archive", "role": "button"}, {"do": "tap", "name": "archive.tabTickets", "role": "button"}, {"do": "tap", "name": "archive.select", "role": "button"}, {"do": "tap", "name": "archive.selectAll", "role": "button"}] },
  { index: 161, id: "p161", section: "الأرشيف", parityTitle: "تأكيد الحذف", component: "ArchiveView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.archive", "role": "button"}, {"do": "tap", "name": "archive.tabTickets", "role": "button"}, {"do": "tap", "name": "archive.select", "role": "button"}, {"do": "tap", "name": "041", "role": "button", "literal": true}, {"do": "tap", "name": "archive.deleteSelected", "role": "button"}] },
  { index: 162, id: "p162", section: "الأرشيف", parityTitle: "تأكيد حذف الطوابير", component: "ArchiveView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.archive", "role": "button"}, {"do": "tap", "name": "archive.select", "role": "button"}, {"do": "tap", "name": "QM2X8D", "role": "button", "literal": true}, {"do": "tap", "name": "archive.deleteSelected", "role": "button"}] },
  { index: 163, id: "p163", section: "الأرشيف", parityTitle: "بحث بلا نتيجة", component: "ArchiveView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.archive", "role": "button"}, {"do": "type", "name": "archive.searchPlaceholder", "role": "textbox", "text": "zzz"}] },
  { index: 164, id: "p164", section: "الأرشيف", parityTitle: "أرشيف فارغ", component: "ArchiveView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["emptyArchivedQueues"], steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.archive", "role": "button"}] },
  { index: 165, id: "p165", section: "الأرشيف", parityTitle: "تذاكر فارغة", component: "ArchiveView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["emptyArchivedTickets"], steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.archive", "role": "button"}, {"do": "tap", "name": "archive.tabTickets", "role": "button"}] },
  { index: 166, id: "p166", section: "الأرشيف", parityTitle: "تفاصيل طابور", component: "ArchiveView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.archive", "role": "button"}, {"do": "tap", "name": "QM2X8D", "role": "button", "literal": true}] },
  { index: 167, id: "p167", section: "الأرشيف", parityTitle: "تفاصيل تذكرة", component: "ArchiveView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.archive", "role": "button"}, {"do": "tap", "name": "archive.tabTickets", "role": "button"}, {"do": "tap", "name": "041", "role": "button", "literal": true}] },
  { index: 168, id: "p168", section: "الأرشيف", parityTitle: "تذكرة بلا عناصر", component: "ArchiveView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["emptyArchivedTicketItems"], steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.archive", "role": "button"}, {"do": "tap", "name": "archive.tabTickets", "role": "button"}, {"do": "tap", "name": "041", "role": "button", "literal": true}] },
  { index: 169, id: "p169", section: "الأرشيف", parityTitle: "أرشيف الضيف", component: "ArchiveView", role: "guest", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.hub", "role": "button"}, {"do": "tap", "name": "drawer.archive", "role": "button"}] },
  { index: 170, id: "p170", section: "الأرشيف", parityTitle: "أرشيف الضيف الفارغ", component: "ArchiveView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["emptyGuestArchive"], steps: [{"do": "tap", "name": "nav.hub", "role": "button"}, {"do": "tap", "name": "drawer.archive", "role": "button"}] },
  { index: 171, id: "p171", section: "الإعدادات", parityTitle: "الإعدادات", component: "SettingsView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}] },
  { index: 172, id: "p172", section: "الإعدادات", parityTitle: "عرض الطابور كقائمة: المفتاح", component: "SettingsView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}] },
  { index: 173, id: "p173", section: "الإعدادات", parityTitle: "اللغات الست", component: "SettingsView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "settings.language", "role": "button"}] },
  { index: 174, id: "p174", section: "الإعدادات", parityTitle: "المظهر والخلفية", component: "SettingsView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "settings.theme", "role": "button"}] },
  { index: 175, id: "p175", section: "الإعدادات", parityTitle: "حول التطبيق", component: "SettingsView", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "settings.aboutApp", "role": "button"}] },
  { index: 176, id: "p176", section: "الإعدادات", parityTitle: "حذف الحساب", component: "SettingsView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["deleteFail"], steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "settings.deleteAccount", "role": "button"}, {"do": "tap", "name": "settings.deleteAccountConfirm", "role": "button"}] },
  { index: 177, id: "p177", section: "الإعدادات", parityTitle: "جارٍ حذف الحساب", component: "SettingsView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["deleteSlow"], steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "settings.deleteAccount", "role": "button"}, {"do": "tap", "name": "settings.deleteAccountConfirm", "role": "button"}] },
  { index: 178, id: "p178", section: "الإعدادات", parityTitle: "الجولة التفاعلية", component: "SpotlightTour", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "settings.replayWalkthrough", "role": "button"}] },
  { index: 179, id: "p179", section: "الإعدادات", parityTitle: "الجولة التفاعلية للضيف", component: "SpotlightTour", role: "guest", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.hub", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "settings.replayWalkthrough", "role": "button"}] },
  { index: 180, id: "p180", section: "الإعدادات", parityTitle: "هوية المتجر", component: "StoreIdentitySheet", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "settings.storeAndPrinter", "role": "button"}] },
  { index: 181, id: "p181", section: "الإعدادات", parityTitle: "خطأ ساعات العمل", component: "StoreIdentitySheet", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "settings.storeAndPrinter", "role": "button"}] },
  { index: 182, id: "p182", section: "الإعدادات", parityTitle: "ساعات ناقصة", component: "StoreIdentitySheet", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "settings.storeAndPrinter", "role": "button"}] },
  { index: 183, id: "p183", section: "الإعدادات", parityTitle: "نوع النشاط", component: "StoreIdentitySheet", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "settings.storeAndPrinter", "role": "button"}, {"do": "tap", "name": "storeIdentity.businessTypeTitle", "role": "button"}] },
  { index: 184, id: "p184", section: "الإعدادات", parityTitle: "العملات الـ32", component: "StoreIdentitySheet", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "settings.storeAndPrinter", "role": "button"}, {"do": "tap", "name": "storeIdentity.currencyLabel", "role": "button"}] },
  { index: 185, id: "std-home", section: "الإعدادات", parityTitle: "الإشعارات والنغمات", component: "NotificationSettingsSheet", role: "operator", mode: "taps", onboardingDone: true, notificationsEnabled: true, apply: APPLIERS["diagIssues"], steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "notif.title", "role": "button"}] },
  { index: 186, id: "p186", section: "الإعدادات", parityTitle: "تجربة نغمة", component: "NotificationSettingsSheet", role: "operator", mode: "taps", onboardingDone: true, notificationsEnabled: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "notif.title", "role": "button"}, {"do": "tap", "name": "نغمة الكريستال الزجاجي", "role": "radio", "literal": true}, {"do": "scroll", "to": "نغمة البيانو الدافئة", "literal": true}] },
  { index: 187, id: "p187", section: "الإعدادات", parityTitle: "كل تنبيهات التشخيص", component: "NotificationSettingsSheet", role: "operator", mode: "taps", onboardingDone: true, notificationsEnabled: true, apply: APPLIERS["diagIssues"], steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "notif.title", "role": "button"}, {"do": "scroll", "to": "بريق القيثارة الصوتية", "literal": true}] },
  { index: 188, id: "p188", section: "الإعدادات", parityTitle: "المساعدة", component: "LegalModal", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "common.help", "role": "button"}] },
  { index: 189, id: "p189", section: "الإعدادات", parityTitle: "الأسئلة الشائعة", component: "LegalModal", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "drawer.faq", "role": "button"}] },
  { index: 190, id: "p190", section: "الإعدادات", parityTitle: "الشروط", component: "LegalModal", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "auth.terms", "role": "button"}] },
  { index: 191, id: "p191", section: "الإعدادات", parityTitle: "الخصوصية", component: "LegalModal", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "auth.privacy", "role": "button"}] },
  { index: 192, id: "p192", section: "بدون متجر: أرقام فقط", parityTitle: "المفتاح في الإعدادات", component: "StoreIdentitySheet", role: "operator", mode: "taps", onboardingDone: true, standard: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}, {"do": "tap", "name": "settings.title", "role": "button"}, {"do": "tap", "name": "settings.storeAndPrinter", "role": "button"}, {"do": "scroll", "to": "storeIdentity.productMenuMode"}] },
  { index: 193, id: "p193", section: "بدون متجر: أرقام فقط", parityTitle: "شاشة الطابور", component: "ActiveQueueLivePanel", role: "operator", mode: "direct", onboardingDone: true, standard: true },
  { index: 194, id: "p194", section: "بدون متجر: أرقام فقط", parityTitle: "عرض القائمة", component: "SwipeQueueRow", role: "operator", mode: "direct", onboardingDone: true, standard: true, listView: true },
  { index: 195, id: "p195", section: "بدون متجر: أرقام فقط", parityTitle: "لا أحد على الشباك", component: "ActiveQueueLivePanel", role: "operator", mode: "direct", onboardingDone: true, standard: true, apply: APPLIERS["noServing"] },
  { index: 196, id: "p196", section: "بدون متجر: أرقام فقط", parityTitle: "إجراءات التذكرة", component: "OperatorQueuesView", role: "operator", mode: "taps", onboardingDone: true, standard: true, steps: [{"do": "hold", "name": "043", "role": "tab", "ms": 650, "literal": true}] },
  { index: 197, id: "p197", section: "بدون متجر: أرقام فقط", parityTitle: "التقارير", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, standard: true, steps: [{"do": "tap", "name": "nav.reports", "role": "button"}] },
  { index: 198, id: "p198", section: "بدون متجر: أرقام فقط", parityTitle: "شاشة التلفاز", component: "TvBoardAssets.kt", role: "operator", mode: "unmapped", onboardingDone: true, unmappedReason: "Rendered by native Android Kotlin TvBoardAssets.kt, not React DOM." },
  { index: 199, id: "p199", section: "بدون متجر: أرقام فقط", parityTitle: "الضيف: الانضمام بالرمز", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, standard: true, steps: [{"do": "tap", "name": "guest.joinBtn", "role": "button"}] },
  { index: 200, id: "p200", section: "بدون متجر: أرقام فقط", parityTitle: "الضيف: التذكرة", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, standard: true, apply: APPLIERS["guestHasPass"], steps: [{"do": "tap", "name": "044", "role": "button", "literal": true}] },
  { index: 201, id: "p201", section: "بدون متجر: أرقام فقط", parityTitle: "الضيف: حان دورك", component: "TurnAlertOverlay", role: "guest", mode: "direct", onboardingDone: true, standard: true, apply: APPLIERS["guestCalled"] },
  { index: 202, id: "p202", section: "بدون متجر: أرقام فقط", parityTitle: "الضيف: تذاكرك", component: "GuestQueueView", role: "guest", mode: "direct", onboardingDone: true, standard: true, apply: APPLIERS["guestHasPass"] },
  { index: 203, id: "p203", section: "الرسائل العابرة", parityTitle: "رسائل النجاح", component: "AppShell + views", role: "operator", mode: "unmapped", onboardingDone: true, unmappedReason: "Prototype-only toast reference gallery; toasts are transient in the real app." },
  { index: 204, id: "p204", section: "الرسائل العابرة", parityTitle: "رسائل الخطأ والحدود", component: "AppShell + views", role: "operator", mode: "unmapped", onboardingDone: true, unmappedReason: "Prototype-only toast reference gallery; toasts are transient in the real app." },
  { index: 205, id: "guest-tickets", section: "الضيف", parityTitle: "تذاكرك", component: "GuestQueueView", role: "guest", mode: "direct", onboardingDone: true, apply: APPLIERS["guestHasPass"] },
  { index: 206, id: "guest-empty", section: "الضيف", parityTitle: "لا تذاكر", component: "GuestQueueView", role: "guest", mode: "direct", onboardingDone: true, apply: APPLIERS["guestEmpty"] },
  { index: 207, id: "p207", section: "الضيف", parityTitle: "خيارات التذكرة", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestHasPass"], steps: [{"do": "hold", "name": "044", "role": "button", "ms": 650, "literal": true}] },
  { index: 208, id: "guest-rating", section: "الضيف", parityTitle: "طلب تقييم من الضيف", component: "LifecyclePromptCard", role: "guest", mode: "direct", onboardingDone: true, apply: APPLIERS["ratingPrompt"] },
  { index: 209, id: "p209", section: "الضيف", parityTitle: "الانضمام بالرمز", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "guest.joinBtn", "role": "button"}] },
  { index: 210, id: "p210", section: "الضيف", parityTitle: "رمز غير صحيح", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "guest.joinBtn", "role": "button"}, {"do": "type", "name": "guest.codePlaceholder", "role": "textbox", "text": "12"}, {"do": "tap", "name": "guest.joinBtn", "role": "button"}] },
  { index: 211, id: "p211", section: "الضيف", parityTitle: "لا طابور لهذا الرمز", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "guest.joinBtn", "role": "button"}, {"do": "type", "name": "guest.codePlaceholder", "role": "textbox", "text": "ZZZZZZ"}, {"do": "tap", "name": "guest.joinBtn", "role": "button"}] },
  { index: 212, id: "p212", section: "الضيف", parityTitle: "الطابور متوقف", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestQueuePaused"], steps: [{"do": "tap", "name": "guest.joinBtn", "role": "button"}, {"do": "type", "name": "guest.codePlaceholder", "role": "textbox", "text": "RB7K42"}, {"do": "tap", "name": "guest.joinBtn", "role": "button"}] },
  { index: 213, id: "p213", section: "الضيف", parityTitle: "الطابور مغلق", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["queueClosed"], steps: [{"do": "tap", "name": "guest.joinBtn", "role": "button"}, {"do": "type", "name": "guest.codePlaceholder", "role": "textbox", "text": "RB7K42"}, {"do": "tap", "name": "guest.joinBtn", "role": "button"}] },
  { index: 214, id: "p214", section: "الضيف", parityTitle: "الطابور ممتلئ", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["queueFull"], steps: [{"do": "tap", "name": "guest.joinBtn", "role": "button"}, {"do": "type", "name": "guest.codePlaceholder", "role": "textbox", "text": "RB7K42"}, {"do": "tap", "name": "guest.joinBtn", "role": "button"}] },
  { index: 215, id: "p215", section: "الضيف", parityTitle: "الجهاز محظور", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestBanned"], steps: [{"do": "tap", "name": "guest.joinBtn", "role": "button"}, {"do": "type", "name": "guest.codePlaceholder", "role": "textbox", "text": "RB7K42"}, {"do": "tap", "name": "guest.joinBtn", "role": "button"}] },
  { index: 216, id: "p216", section: "الضيف", parityTitle: "جارٍ الانضمام", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["authSlow"], steps: [{"do": "tap", "name": "guest.joinBtn", "role": "button"}, {"do": "type", "name": "guest.codePlaceholder", "role": "textbox", "text": "RB7K42"}, {"do": "tap", "name": "guest.joinBtn", "role": "button", "nth": 2}] },
  { index: 217, id: "guest-scan", section: "الضيف", parityTitle: "ماسح QR", component: "qr-scanner", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["scannerValid"], steps: [{"do": "tap", "name": "guest.scanQrBtn", "role": "button"}, {"do": "wait", "name": "scanner.prompt", "timeoutMs": 3000}] },
  { index: 218, id: "guest-scan-invalid", section: "الضيف", parityTitle: "رمز ليس لـQalart", component: "qr-scanner", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["scannerInvalid"], steps: [{"do": "tap", "name": "guest.scanQrBtn", "role": "button"}, {"do": "wait", "name": "scanner.invalidQr", "timeoutMs": 3000}] },
  { index: 219, id: "guest-scan-unavailable", section: "الضيف", parityTitle: "الكاميرا غير متاحة", component: "qr-scanner", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["scannerUnavailable"], steps: [{"do": "tap", "name": "guest.scanQrBtn", "role": "button"}, {"do": "wait", "name": "scanner.unavailable", "timeoutMs": 3000}] },
  { index: 220, id: "p220", section: "الضيف", parityTitle: "اختيار الطابور الفرعي", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestMenuPickerReady"], steps: [{"do": "tap", "name": "guest.joinBtn", "role": "button"}, {"do": "type", "name": "guest.codePlaceholder", "role": "textbox", "text": "RB7K42"}, {"do": "tap", "name": "guest.joinBtn", "role": "button", "nth": 1}, {"do": "wait", "name": "subq.pickerTitle", "role": "heading", "timeoutMs": 3000}] },
  { index: 221, id: "p221", section: "الضيف", parityTitle: "القائمة والطلب المسبق", component: "GuestMenuView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestMenuPickerReady"], steps: [{"do": "tap", "name": "guest.joinBtn", "role": "button"}, {"do": "type", "name": "guest.codePlaceholder", "role": "textbox", "text": "RB7K42"}, {"do": "tap", "name": "guest.joinBtn", "role": "button", "nth": 1}, {"do": "tap", "name": "subq.availabilityOpen", "role": "button", "nth": 0}, {"do": "tap", "name": "order.addOneAria", "role": "button", "nth": 0}, {"do": "tap", "name": "order.addOneAria", "role": "button", "nth": 6}, {"do": "tap", "name": "common.done", "role": "button"}, {"do": "tap", "name": "order.addOneAria", "role": "button", "nth": 4}, {"do": "tap", "name": "order.addOneAria", "role": "button", "nth": 4}, {"do": "scroll", "to": "order.menuHintJoin"}] },
  { index: 222, id: "p222", section: "الضيف", parityTitle: "الانضمام بدون طلب", component: "GuestMenuView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestMenuReady"], steps: [{"do": "tap", "name": "guest.joinBtn", "role": "button"}, {"do": "type", "name": "guest.codePlaceholder", "role": "textbox", "text": "RB7K42"}, {"do": "tap", "name": "guest.joinBtn", "role": "button"}] },
  { index: 223, id: "p223", section: "الضيف", parityTitle: "قسم بلا أصناف", component: "GuestMenuView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestMenuEmptyCategory"], steps: [{"do": "tap", "name": "guest.joinBtn", "role": "button"}, {"do": "type", "name": "guest.codePlaceholder", "role": "textbox", "text": "RB7K42"}, {"do": "tap", "name": "guest.joinBtn", "role": "button"}, {"do": "tap", "name": "جديد", "role": "button", "literal": true}, {"do": "wait", "name": "order.allCategories", "role": "button"}] },
  { index: 224, id: "p224", section: "الضيف", parityTitle: "تفاصيل المنتج للضيف", component: "GuestMenuView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestMenuReady"], steps: [{"do": "tap", "name": "guest.joinBtn", "role": "button"}, {"do": "type", "name": "guest.codePlaceholder", "role": "textbox", "text": "RB7K42"}, {"do": "tap", "name": "guest.joinBtn", "role": "button"}, {"do": "tap", "name": "12", "role": "button", "literal": true}, {"do": "tap", "name": "order.productAddToTray", "role": "button"}] },
  { index: 225, id: "p225", section: "الضيف", parityTitle: "منتج غير مضاف للضيف", component: "GuestMenuView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestMenuReady"], steps: [{"do": "tap", "name": "guest.joinBtn", "role": "button"}, {"do": "type", "name": "guest.codePlaceholder", "role": "textbox", "text": "RB7K42"}, {"do": "tap", "name": "guest.joinBtn", "role": "button"}, {"do": "tap", "name": "24", "role": "button", "literal": true}] },
  { index: 226, id: "guest-waiting", section: "الضيف", parityTitle: "الانتظار", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestHasPass"], steps: [{"do": "tap", "name": "044", "role": "button", "literal": true}] },
  { index: 227, id: "guest-next", section: "الضيف", parityTitle: "أنت التالي", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestNext"], steps: [{"do": "tap", "name": "044", "role": "button", "literal": true}] },
  { index: 228, id: "guest-no-name", section: "الضيف", parityTitle: "تذكرة بلا اسم", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestNameless"], steps: [{"do": "tap", "name": "044", "role": "button", "literal": true}, {"do": "scroll", "to": "guest.leaveQueue"}] },
  { index: 229, id: "p229", section: "الضيف", parityTitle: "أُعيد فتح التذكرة", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestReopened"], steps: [{"do": "tap", "name": "044", "role": "button", "literal": true}] },
  { index: 230, id: "p230", section: "الضيف", parityTitle: "تعديل الطلب", component: "GuestMenuView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestHasPass"], steps: [{"do": "tap", "name": "044", "role": "button", "literal": true}, {"do": "tap", "name": "order.requestChange", "role": "button"}] },
  { index: 231, id: "p231", section: "الضيف", parityTitle: "التعديل بانتظار الموافقة", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestPendingChange"], steps: [{"do": "tap", "name": "044", "role": "button", "literal": true}, {"do": "swipe", "from": "order.yourOrder", "dir": "up", "px": 34}] },
  { index: 232, id: "p232", section: "الضيف", parityTitle: "تبديل الطابور الفرعي", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestHasPass"], steps: [{"do": "tap", "name": "044", "role": "button", "literal": true}, {"do": "tap", "name": "subq.changeBtn", "role": "button"}, {"do": "wait", "name": "subq.switchTitle", "role": "heading", "timeoutMs": 3000}] },
  { index: 233, id: "p233", section: "الضيف", parityTitle: "التبديل برمز فقط", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestPickerDisabled"], steps: [{"do": "tap", "name": "044", "role": "button", "literal": true}, {"do": "tap", "name": "subq.switchByCodeBtn", "role": "button"}, {"do": "wait", "name": "subq.switchTitle", "role": "heading", "timeoutMs": 3000}] },
  { index: 234, id: "p234", section: "الضيف", parityTitle: "تأكيد التبديل", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestHasPass"], steps: [{"do": "tap", "name": "044", "role": "button", "literal": true}, {"do": "tap", "name": "subq.changeBtn", "role": "button"}, {"do": "tap", "name": "subq.availabilityOpen", "role": "button", "nth": 0}, {"do": "wait", "name": "subq.switchConfirmTitle", "role": "heading", "timeoutMs": 3000}] },
  { index: 235, id: "p235", section: "الضيف", parityTitle: "مغادرة الطابور", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestHasPass"], steps: [{"do": "tap", "name": "044", "role": "button", "literal": true}, {"do": "tap", "name": "guest.leaveQueue", "role": "button"}] },
  { index: 236, id: "guest-turn", section: "الضيف", parityTitle: "حان دورك", component: "TurnAlertOverlay", role: "guest", mode: "direct", onboardingDone: true, apply: APPLIERS["guestCalled"] },
  { index: 237, id: "guest-called", section: "الضيف", parityTitle: "تم النداء داخل التذكرة", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestCalled"], steps: [{"do": "back"}, {"do": "tap", "name": "044", "role": "button", "literal": true}] },
  { index: 238, id: "guest-en-route", section: "الضيف", parityTitle: "في الطريق", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestEnRoute"], steps: [{"do": "tap", "name": "044", "role": "button", "literal": true}] },
  { index: 239, id: "guest-completed", section: "الضيف", parityTitle: "اكتملت", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestCompleted"], steps: [{"do": "tap", "name": "044", "role": "button", "literal": true}] },
  { index: 240, id: "guest-cancelled", section: "الضيف", parityTitle: "أُلغيت", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestHasPass"], steps: [{"do": "tap", "name": "044", "role": "button", "literal": true}, {"do": "tap", "name": "guest.leaveQueue", "role": "button"}, {"do": "tap", "name": "guest.leaveQueue", "role": "button", "nth": 1}, {"do": "wait", "name": "guest.statusCancelled"}] },
  { index: 241, id: "p241", section: "الضيف", parityTitle: "لا تذكرة نشطة", component: "GuestQueueView", role: "guest", mode: "direct", onboardingDone: true, apply: APPLIERS["guestPassEmpty"] },
  { index: 242, id: "p242", section: "الضيف", parityTitle: "إضافة أصناف لتذكرة فارغة", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestEmptyOrder"], steps: [{"do": "tap", "name": "044", "role": "button", "literal": true}, {"do": "scroll", "to": "guest.leaveQueue"}] },
  { index: 243, id: "p243", section: "الضيف", parityTitle: "جارٍ الإرسال", component: "TurnAlertOverlay", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestSending"], steps: [{"do": "tap", "name": "turn.onMyWay", "role": "button"}] },
  { index: 244, id: "p244", section: "الضيف", parityTitle: "البحث في التذاكر", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestHasPass"], steps: [{"do": "tap", "name": "common.search", "role": "button"}] },
  { index: 245, id: "p245", section: "الضيف", parityTitle: "مركز الضيف", component: "AppShell", role: "guest", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.hub", "role": "button"}] },
  { index: 246, id: "p246", section: "الضيف", parityTitle: "قائمة الضيف", component: "AppShell", role: "guest", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.menu", "role": "button"}] },
  { index: 247, id: "p247", section: "الضيف", parityTitle: "مشغّل يتصفح كضيف", component: "AppShell", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestSignedInHub"], steps: [{"do": "tap", "name": "nav.hub", "role": "button"}] },
  { index: 248, id: "p248", section: "الضيف", parityTitle: "انضمام المشغّل لطابور آخر", component: "AppShell", role: "operator", mode: "taps", onboardingDone: true, steps: [{"do": "tap", "name": "nav.joinQueue", "role": "button"}] },
];

export const UNMAPPED_SCENARIOS: readonly DemoScenario[] = DEMO_SCENARIOS.filter(
  (s) => s.mode === 'unmapped',
);

export function resolveDemoSteps(
  scenario: DemoScenario,
  translate: (key: MessageKey) => string,
): ResolvedDemoStep[] {
  const raw = scenario.steps ?? [];
  return raw.map((step): ResolvedDemoStep => {
    const resolveLabel = (name: MessageKey | string, literal?: boolean) =>
      literal ? name : translate(name as MessageKey);
    switch (step.do) {
      case 'tap':
        return {
          do: 'tap',
          name: resolveLabel(step.name, step.literal),
          ...(step.role ? { role: step.role } : {}),
          ...(step.nth !== undefined ? { nth: step.nth } : {}),
          ...(step.exact !== undefined ? { exact: step.exact } : {}),
        };
      case 'hold':
        return {
          do: 'hold',
          name: resolveLabel(step.name, step.literal),
          ms: step.ms ?? 650,
          ...(step.role ? { role: step.role } : {}),
          ...(step.nth !== undefined ? { nth: step.nth } : {}),
        };
      case 'swipe':
        return {
          do: 'swipe',
          from: resolveLabel(step.from, step.literal),
          dir: step.dir,
          px: step.px ?? 160,
          ...(step.role ? { role: step.role } : {}),
        };
      case 'type':
        return {
          do: 'type',
          name: resolveLabel(step.name, step.literal),
          text: step.text,
          ...(step.clear ? { clear: true } : {}),
          ...(step.role ? { role: step.role } : {}),
        };
      case 'wait':
        return {
          do: 'wait',
          name: resolveLabel(step.name, step.literal),
          timeoutMs: step.timeoutMs ?? 3000,
          ...(step.role ? { role: step.role } : {}),
        };
      case 'back':
        return { do: 'back' };
      case 'scroll':
        return { do: 'scroll', to: resolveLabel(step.to, step.literal) };
      case 'resize':
        return { do: 'resize', width: step.width, height: step.height };
    }
  });
}

export function findDemoScenario(idOrIndex: string | null | undefined): DemoScenario | undefined {
  if (!idOrIndex) return undefined;
  const trimmed = idOrIndex.trim();
  if (!trimmed) return undefined;
  if (/^\d+$/.test(trimmed)) {
    const idx = Number.parseInt(trimmed, 10);
    return DEMO_SCENARIOS.find((s) => s.index === idx);
  }
  return DEMO_SCENARIOS.find((s) => s.id === trimmed);
}
