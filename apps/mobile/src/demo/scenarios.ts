import { NO_SHOW_LATE_MS } from '@/lib/motion';
import { DEMO_BUSINESS_SPECS, DEMO_GUEST_DEVICE_ID, DEMO_MAIN_QUEUE_ID, DEMO_SECOND_QUEUE_ID } from './seed';
import type { DemoWorld } from './world';

export type DemoRole = 'operator' | 'guest' | 'signed_out';
export type DemoScenarioMode = 'direct' | 'taps' | 'unmapped';

export interface DemoScenario {
  index: number;
  id: string;
  section: string;
  parityTitle: string;
  component: string;
  role: DemoRole;
  mode: DemoScenarioMode;
  onboardingDone: boolean;
  standard?: boolean;
  offline?: boolean;
  fail?: boolean;
  apply?: (world: DemoWorld) => void;
  taps?: readonly string[];
  unmappedReason?: string;
}

const APPLIERS: Record<string, (world: DemoWorld) => void> = {
  authFail: (w) => { w.authMode = 'failed'; },
  authExpired: (w) => { w.authMode = 'expired'; },
  authSlow: (w) => { w.latencyMs = 4000; },
  deepLink: () => undefined,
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
  },
  queueClosed: (w) => {
    const q = w.state.queues.find((x) => x.id === DEMO_MAIN_QUEUE_ID);
    if (q) q.status = 'closed';
  },
  queueFull: (w) => {
    const q = w.state.queues.find((x) => x.id === DEMO_MAIN_QUEUE_ID);
    if (q) q.capacity = 5;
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
    w.state.categories.push({ id: 'cat-empty', operatorId: w.state.store.ownerUid, name: w.state.locale === 'ar' ? 'جديد' : 'New', sortOrder: w.state.categories.length, createdAtMs: Date.now(), updatedAtMs: Date.now() });
  },
  soldOutItem: (w) => { if (w.state.items[3]) w.state.items[3].isAvailable = false; },
  noSubQueues: (w) => { w.state.subQueues = []; },
  subOccupied: (w) => { if (w.state.subQueues[0]) { w.state.subQueues[0].availability = 'occupied'; w.state.subQueues[0].effectiveAvailability = 'occupied'; } },
  outOfStockCatalog: (w) => {
    if (w.state.items[0]) { w.state.items[0].trackStock = true; w.state.items[0].stock = 0; }
    if (w.state.items[1]) { w.state.items[1].isAvailable = false; }
  },
  emptyCatalog: (w) => { w.state.categories = []; w.state.items = []; },
  hubError: (w) => { w.customHubError = true; },
  emptyHubSales: (w) => { w.emptyHubSales = true; },
  emptyHubBurdens: (w) => { w.emptyHubBurdens = true; },
  zeroCostFirstItem: (w) => { w.zeroCostFirstItem = true; },
  noQueuesAndTeams: (w) => { w.state.queues = []; w.state.teams = []; },
  emptyLedger: (w) => { w.state.burdens = []; },
  noGoal: (w) => { w.state.store.monthlyGoalMinor = null; },
  noInvites: (w) => { w.state.teamInvitations = []; },
  noTeams: (w) => { w.state.teams = []; },
  teamNoQueue: (w) => { if (w.state.teams[0]) w.state.teams[0].activeQueue = null; },
  teamAccessLost: (w) => { w.teamAccessLostId = 't1'; },
  emptyArchivedQueues: (w) => { w.state.archivedQueues = []; },
  emptyArchivedTickets: (w) => { w.state.archivedTickets = []; },
  emptyArchivedTicketItems: (w) => { if (w.state.archivedTickets[0]) { w.state.archivedTickets[0].orderItems = []; w.state.archivedTickets[0].orderTotalMinor = 0; } },
  diagIssues: (w) => { w.diagnostics = { hasIssue: true, issues: ['channel_turn_alert_blocked', 'dnd_active'], settingsTarget: 'channel_turn_alert', notificationsEnabled: true, turnChannelBlocked: true, alarmChannelBlocked: false, dndActive: true, canUseFullScreenIntent: false }; },
  guestEmpty: (w) => { w.state.activeGuestTicketId = null; },
  guestHasPass: (w) => { w.state.activeGuestTicketId = `${DEMO_MAIN_QUEUE_ID}-t44`; },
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
    const i0 = w.state.items[0];
    if (t && i0) { t.pendingChange = { items: [{ itemId: i0.id, variantId: null, variantLabel: null, name: i0.name, foodArt: i0.foodArt, imagePath: i0.imagePath, qty: 2, unitPriceMinor: i0.price, lineTotalMinor: i0.price * 2, unitCostMinor: i0.costPrice }], totalMinor: i0.price * 2, submittedAtMs: Date.now() - 30_000 }; }
    w.state.activeGuestTicketId = `${DEMO_MAIN_QUEUE_ID}-t44`;
  },
  guestBanned: (w) => {
    w.state.bans.unshift({ queueId: DEMO_MAIN_QUEUE_ID, guestDeviceId: DEMO_GUEST_DEVICE_ID, deviceTag: 'self', guestName: '', ticketCode: '044', reason: 'Demo ban', bannedByUid: w.state.store.ownerUid, bannedAtMs: Date.now() });
    const q2 = w.state.queues.find((x) => x.id === DEMO_SECOND_QUEUE_ID);
    if (q2) q2.version += 1;
  },
  guestMenuReady: (w) => { w.state.store.queueMode = 'product_menu'; w.state.store.allowGuestOrders = true; w.state.standard = false; },
};

export const DEMO_SCENARIOS: readonly DemoScenario[] = [
  { index: 0, id: "onboarding-1", section: "الدخول", parityTitle: "المقدمة 1: إدارة الطوابير", component: "OnboardingFlow", role: "signed_out", mode: "direct", onboardingDone: false },
  { index: 1, id: "onboarding-2", section: "الدخول", parityTitle: "المقدمة 2: الطلب بسهولة", component: "OnboardingFlow", role: "signed_out", mode: "taps", onboardingDone: false, taps: ["Swipe onboarding viewport left 1 time(s) to slide 2"] },
  { index: 2, id: "onboarding-3", section: "الدخول", parityTitle: "المقدمة 3: الاستلام السريع", component: "OnboardingFlow", role: "signed_out", mode: "taps", onboardingDone: false, taps: ["Swipe onboarding viewport left 2 time(s) to slide 3"] },
  { index: 3, id: "onboarding-4", section: "الدخول", parityTitle: "المقدمة 4: تنبيهات الدور", component: "OnboardingFlow", role: "signed_out", mode: "taps", onboardingDone: false, taps: ["Swipe onboarding viewport left 3 time(s) to slide 4"] },
  { index: 4, id: "p004", section: "الدخول", parityTitle: "المقدمة: الإشعارات غير مفعلة", component: "OnboardingFlow", role: "signed_out", mode: "taps", onboardingDone: false, taps: ["Swipe to slide 4 (notifications toggle off)"] },
  { index: 5, id: "p005", section: "الدخول", parityTitle: "مساعدة الجولة", component: "OnboardingFlow", role: "signed_out", mode: "taps", onboardingDone: false, taps: ["Swipe to slide 4", "Tap Help button"] },
  { index: 6, id: "signin", section: "الدخول", parityTitle: "تسجيل الدخول", component: "SignInScreen", role: "signed_out", mode: "direct", onboardingDone: true },
  { index: 7, id: "signin-error", section: "الدخول", parityTitle: "تعذر الدخول", component: "SignInScreen", role: "signed_out", mode: "taps", onboardingDone: true, apply: APPLIERS["authFail"], taps: ["Tap Continue with Google"] },
  { index: 8, id: "signin-expired", section: "الدخول", parityTitle: "انتهت الجلسة", component: "SignInScreen", role: "operator", mode: "direct", onboardingDone: true, apply: APPLIERS["authExpired"] },
  { index: 9, id: "p009", section: "الدخول", parityTitle: "جارٍ الدخول", component: "SignInScreen", role: "signed_out", mode: "taps", onboardingDone: true, apply: APPLIERS["authSlow"], taps: ["Tap Continue with Google"] },
  { index: 10, id: "p010", section: "الدخول", parityTitle: "تأكيد رابط طابور", component: "DeepLinkConfirmModal", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["deepLink"], taps: ["Wait for emitted qalart://join deep link modal"] },
  { index: 11, id: "p011", section: "الدخول", parityTitle: "رابط قيد التحقق", component: "DeepLinkConfirmModal", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["deepLink"], taps: ["Wait for emitted qalart://join deep link modal"] },
  { index: 12, id: "p012", section: "الدخول", parityTitle: "رابط غير صالح", component: "DeepLinkConfirmModal", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["deepLink"], taps: ["Wait for emitted qalart://join deep link modal"] },
  { index: 13, id: "p013", section: "الدخول", parityTitle: "جولة الزائر: خطوة 1", component: "SpotlightTour", role: "guest", mode: "taps", onboardingDone: true, taps: ["Open Guest Hub", "Open Settings", "Tap Interactive Tour", "Advance to step 1"] },
  { index: 14, id: "p014", section: "الدخول", parityTitle: "جولة الزائر: خطوة 2", component: "SpotlightTour", role: "guest", mode: "taps", onboardingDone: true, taps: ["Open Guest Hub", "Open Settings", "Tap Interactive Tour", "Advance to step 2"] },
  { index: 15, id: "p015", section: "الدخول", parityTitle: "جولة الزائر: خطوة 3", component: "SpotlightTour", role: "guest", mode: "taps", onboardingDone: true, taps: ["Open Guest Hub", "Open Settings", "Tap Interactive Tour", "Advance to step 3"] },
  { index: 16, id: "p016", section: "الدخول", parityTitle: "جولة الزائر: خطوة 4", component: "SpotlightTour", role: "guest", mode: "taps", onboardingDone: true, taps: ["Open Guest Hub", "Open Settings", "Tap Interactive Tour", "Advance to step 4"] },
  { index: 17, id: "p017", section: "الدخول", parityTitle: "جولة الزائر: خطوة 5", component: "SpotlightTour", role: "guest", mode: "taps", onboardingDone: true, taps: ["Open Guest Hub", "Open Settings", "Tap Interactive Tour", "Advance to step 5"] },
  { index: 18, id: "p018", section: "الدخول", parityTitle: "جولة المشغّل: خطوة 1", component: "SpotlightTour", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Open Settings", "Tap Interactive Tour", "Advance to step 1"] },
  { index: 19, id: "p019", section: "الدخول", parityTitle: "جولة المشغّل: خطوة 2", component: "SpotlightTour", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Open Settings", "Tap Interactive Tour", "Advance to step 2"] },
  { index: 20, id: "p020", section: "الدخول", parityTitle: "جولة المشغّل: خطوة 3", component: "SpotlightTour", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Open Settings", "Tap Interactive Tour", "Advance to step 3"] },
  { index: 21, id: "p021", section: "الدخول", parityTitle: "جولة المشغّل: خطوة 4", component: "SpotlightTour", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Open Settings", "Tap Interactive Tour", "Advance to step 4"] },
  { index: 22, id: "p022", section: "الدخول", parityTitle: "جولة المشغّل: خطوة 5", component: "SpotlightTour", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Open Settings", "Tap Interactive Tour", "Advance to step 5"] },
  { index: 23, id: "p023", section: "الدخول", parityTitle: "جولة المشغّل: خطوة 6", component: "SpotlightTour", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Open Settings", "Tap Interactive Tour", "Advance to step 6"] },
  { index: 24, id: "p024", section: "الدخول", parityTitle: "جولة المشغّل: خطوة 7", component: "SpotlightTour", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Open Settings", "Tap Interactive Tour", "Advance to step 7"] },
  { index: 25, id: "p025", section: "الدخول", parityTitle: "جولة المشغّل: خطوة 8", component: "SpotlightTour", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Open Settings", "Tap Interactive Tour", "Advance to step 8"] },
  { index: 26, id: "home-serving", section: "الطابور والنداء", parityTitle: "التذكرة قيد الخدمة: اضغط باستمرار للتسليم", component: "ActiveQueueLivePanel", role: "operator", mode: "direct", onboardingDone: true },
  { index: 27, id: "home-en-route", section: "الطابور والنداء", parityTitle: "الضيف في طريقه", component: "ActiveQueueLivePanel", role: "operator", mode: "direct", onboardingDone: true, apply: APPLIERS["servingEnRoute"] },
  { index: 28, id: "home-late", section: "الطابور والنداء", parityTitle: "لم يحضر: نقل للنهاية", component: "ActiveQueueLivePanel", role: "operator", mode: "direct", onboardingDone: true, apply: APPLIERS["servingLate"] },
  { index: 29, id: "home-no-serving", section: "الطابور والنداء", parityTitle: "لا أحد على الشباك: نادِ التالي", component: "ActiveQueueLivePanel", role: "operator", mode: "direct", onboardingDone: true, apply: APPLIERS["noServing"] },
  { index: 30, id: "home-next", section: "الطابور والنداء", parityTitle: "الضيف التالي على المسرح", component: "ActiveQueueLivePanel", role: "operator", mode: "direct", onboardingDone: true },
  { index: 31, id: "home-big-order", section: "الطابور والنداء", parityTitle: "طلب كبير على المسرح", component: "ActiveQueueLivePanel", role: "operator", mode: "direct", onboardingDone: true, apply: APPLIERS["bigOrderFirst"] },
  { index: 32, id: "home-list", section: "الطابور والنداء", parityTitle: "عرض القائمة: اسحب للنداء أو الإزالة", component: "SwipeQueueRow", role: "operator", mode: "direct", onboardingDone: true },
  { index: 33, id: "p033", section: "الطابور والنداء", parityTitle: "المسرح: طابور فرعي واحد", component: "ActiveQueueLivePanel", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Up Next filter dropdown", "Select first sub-queue"] },
  { index: 34, id: "home-no-name", section: "الطابور والنداء", parityTitle: "ضيف بلا اسم", component: "ActiveQueueLivePanel", role: "operator", mode: "direct", onboardingDone: true, apply: APPLIERS["servingNameless"] },
  { index: 35, id: "p035", section: "الطابور والنداء", parityTitle: "تصفية بالطابور الفرعي", component: "QDropdownMenu", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Up Next sub-queue filter dropdown"] },
  { index: 36, id: "p036", section: "الطابور والنداء", parityTitle: "فرعي بلا ضيوف", component: "ActiveQueueLivePanel", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["emptySub2"], taps: ["Open Up Next filter dropdown", "Select empty sub-queue"] },
  { index: 37, id: "home-empty", section: "الطابور والنداء", parityTitle: "لا منتظرين", component: "ActiveQueueLivePanel", role: "operator", mode: "direct", onboardingDone: true, apply: APPLIERS["emptyQueue"] },
  { index: 38, id: "home-no-queue", section: "الطابور والنداء", parityTitle: "لا يوجد طابور", component: "ActiveQueueLivePanel", role: "operator", mode: "direct", onboardingDone: true, apply: APPLIERS["noQueues"] },
  { index: 39, id: "home-paused", section: "الطابور والنداء", parityTitle: "الطابور متوقف", component: "ActiveQueueLivePanel", role: "operator", mode: "direct", onboardingDone: true, apply: APPLIERS["queuePaused"] },
  { index: 40, id: "p040", section: "الطابور والنداء", parityTitle: "بحث في التذاكر", component: "AppShell", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Search icon in header", "Type query in search input"] },
  { index: 41, id: "home-offline", section: "الطابور والنداء", parityTitle: "بلا اتصال وخطأ تحديث", component: "AppShell", role: "operator", mode: "direct", onboardingDone: true, offline: true, fail: true, apply: APPLIERS["offlineError"] },
  { index: 42, id: "p042", section: "الطابور والنداء", parityTitle: "طلب تقييم التطبيق", component: "LifecyclePromptCard", role: "operator", mode: "unmapped", onboardingDone: true, unmappedReason: "Lifecycle rating prompt requires persisted launch/completed-ticket thresholds." },
  { index: 43, id: "p043", section: "الطابور والنداء", parityTitle: "إجراءات التذكرة", component: "OperatorQueuesView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap ticket 043 options button"] },
  { index: 44, id: "p044", section: "الطابور والنداء", parityTitle: "حظر الجهاز", component: "ConfirmBanSheet", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap ticket 043 options button", "Tap Ban device"] },
  { index: 45, id: "p045", section: "الطابور والنداء", parityTitle: "حظر ضيف بلا اسم", component: "ConfirmBanSheet", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["nameless43"], taps: ["Tap ticket 043 options button", "Tap Ban device"] },
  { index: 46, id: "p046", section: "الطابور والنداء", parityTitle: "الأجهزة المحظورة", component: "BlockedDevicesScreen", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Queue Options", "Tap Blocked devices"] },
  { index: 47, id: "p047", section: "الطابور والنداء", parityTitle: "لا أجهزة محظورة", component: "BlockedDevicesScreen", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["noBans"], taps: ["Open Queue Options", "Tap Blocked devices"] },
  { index: 48, id: "home-closed", section: "الطابور والنداء", parityTitle: "الطابور مغلق", component: "ActiveQueueLivePanel", role: "operator", mode: "direct", onboardingDone: true, apply: APPLIERS["queueClosed"] },
  { index: 49, id: "p049", section: "الطابور والنداء", parityTitle: "إجراءات سريعة (+)", component: "AppShell", role: "operator", mode: "taps", onboardingDone: true, taps: ["Long-press or right-click + button"] },
  { index: 50, id: "p050", section: "الطابور والنداء", parityTitle: "القائمة الجانبية", component: "AppShell", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Menu button in header"] },
  { index: 51, id: "order-42", section: "الطلب والتعديل", parityTitle: "★ الطلب: قائمة المشتريات", component: "TicketOrderTray", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap ticket 042"] },
  { index: 52, id: "order-big", section: "الطلب والتعديل", parityTitle: "★ طلب كبير", component: "TicketOrderTray", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap ticket 047"] },
  { index: 53, id: "order-diff", section: "الطلب والتعديل", parityTitle: "★ طلب تعديل: ما تغيّر عن الأصل", component: "ChangeRequestDiffCard", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap ticket 045 (has pendingChange)"] },
  { index: 54, id: "queue-diff", section: "الطلب والتعديل", parityTitle: "طلب التعديل على شاشة الطابور", component: "ChangeRequestDiffCard", role: "operator", mode: "direct", onboardingDone: true, apply: APPLIERS["changeRequestFront"] },
  { index: 55, id: "p055", section: "الطلب والتعديل", parityTitle: "★ تذكرة المطبخ 80 مم", component: "lib/printer", role: "operator", mode: "unmapped", onboardingDone: true, unmappedReason: "PDF/thermal print output; no standalone in-app screen in current app." },
  { index: 56, id: "p056", section: "الطلب والتعديل", parityTitle: "تعديل الطلب (الصينية)", component: "TicketOrderTray", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap ticket 042"] },
  { index: 57, id: "p057", section: "الطلب والتعديل", parityTitle: "طلب فارغ", component: "TicketOrderTray", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap ticket 048"] },
  { index: 58, id: "p058", section: "الطلب والتعديل", parityTitle: "تفاصيل المنتج والخيارات", component: "TicketOrderTray", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap ticket 042", "Tap Edit order", "Tap catalog item"] },
  { index: 59, id: "p059", section: "الطلب والتعديل", parityTitle: "منتج غير مضاف بعد", component: "TicketOrderTray", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap ticket 042", "Tap Edit order", "Tap catalog item"] },
  { index: 60, id: "p060", section: "الطلب والتعديل", parityTitle: "قسم بلا أصناف في الصينية", component: "TicketOrderTray", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["emptyCategory"], taps: ["Tap ticket 042", "Tap Edit order", "Select empty category"] },
  { index: 61, id: "p061", section: "الطلب والتعديل", parityTitle: "صنف نفد في الصينية", component: "TicketOrderTray", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["soldOutItem"], taps: ["Tap ticket 042", "Tap Edit order"] },
  { index: 62, id: "p062", section: "الطلب والتعديل", parityTitle: "لم تُختر تذكرة", component: "TicketOrderTray", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Order tray with no selected ticket"] },
  { index: 63, id: "p063", section: "الطلب والتعديل", parityTitle: "شاشة لوحية بعرض مقسوم", component: "AppShell", role: "operator", mode: "taps", onboardingDone: true, taps: ["Resize viewport to >= 900px width", "Tap ticket 042"] },
  { index: 64, id: "p064", section: "الطلب والتعديل", parityTitle: "إيصال 80 مم", component: "lib/printer", role: "operator", mode: "unmapped", onboardingDone: true, unmappedReason: "PDF/thermal print output; no standalone in-app screen in current app." },
  { index: 65, id: "p065", section: "الطوابير والفروع", parityTitle: "جميع الطوابير", component: "QueuesDirectory", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Queues"] },
  { index: 66, id: "p066", section: "الطوابير والفروع", parityTitle: "بلا طوابير فرعية", component: "QueuesDirectory", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["noSubQueues"], taps: ["Open Drawer", "Tap Queues"] },
  { index: 67, id: "p067", section: "الطوابير والفروع", parityTitle: "لا طوابير بعد", component: "QueuesDirectory", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["noQueues"], taps: ["Open Drawer", "Tap Queues"] },
  { index: 68, id: "p068", section: "الطوابير والفروع", parityTitle: "طابور جديد", component: "CreateQueueSheet", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap + button"] },
  { index: 69, id: "p069", section: "الطوابير والفروع", parityTitle: "خيارات الطابور", component: "QueueOptionsSheet", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Queue selector button"] },
  { index: 70, id: "p070", section: "الطوابير والفروع", parityTitle: "رمز QR للطابور", component: "QueueQrSheet", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap QR button in header"] },
  { index: 71, id: "p071", section: "الطوابير والفروع", parityTitle: "شاشة العرض من الطابور", component: "QueueTvSheet", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Queue options", "Tap TV display"] },
  { index: 72, id: "p072", section: "الطوابير والفروع", parityTitle: "إعدادات الطابور", component: "QueueSettingsSheet", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Queue options", "Tap Queue settings"] },
  { index: 73, id: "p073", section: "الطوابير والفروع", parityTitle: "إغلاق الطابور", component: "ConfirmActionSheet", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Queue options", "Tap Close queue"] },
  { index: 74, id: "p074", section: "الطوابير والفروع", parityTitle: "طابور فرعي جديد", component: "CreateSubQueueSheet", role: "operator", mode: "taps", onboardingDone: true, taps: ["Long-press + button", "Tap Sub-Queue"] },
  { index: 75, id: "p075", section: "الطوابير والفروع", parityTitle: "سعة غير صحيحة", component: "CreateSubQueueSheet", role: "operator", mode: "taps", onboardingDone: true, taps: ["Long-press + button", "Tap Sub-Queue", "Enter capacity 0 and submit"] },
  { index: 76, id: "p076", section: "الطوابير والفروع", parityTitle: "خيارات الفرعي", component: "SubQueueOptionsSheet", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open All Queues", "Tap sub-queue options"] },
  { index: 77, id: "p077", section: "الطوابير والفروع", parityTitle: "خيارات فرعي مشغول", component: "SubQueueOptionsSheet", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["subOccupied"], taps: ["Open All Queues", "Tap sub-queue options"] },
  { index: 78, id: "p078", section: "الطوابير والفروع", parityTitle: "رمز QR للفرعي", component: "SubQueueQrSheet", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Sub-Queue options", "Tap QR code"] },
  { index: 79, id: "p079", section: "الطوابير والفروع", parityTitle: "إعادة تسمية الفرعي", component: "SubQueueRenameSheet", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Sub-Queue options", "Tap Rename"] },
  { index: 80, id: "p080", section: "الطوابير والفروع", parityTitle: "حالة الفرعي وسعته", component: "SubQueueSettingsSheet", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Sub-Queue options", "Tap Settings"] },
  { index: 81, id: "p081", section: "الطوابير والفروع", parityTitle: "لوحة QR للكاونتر", component: "CounterSignView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Counter QR sign"] },
  { index: 82, id: "p082", section: "الطوابير والفروع", parityTitle: "لا طابور للوحة", component: "CounterSignView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["noQueues"], taps: ["Open Drawer", "Tap Counter QR sign"] },
  { index: 83, id: "p083", section: "الطوابير والفروع", parityTitle: "ملصق A4", component: "lib/printer", role: "operator", mode: "unmapped", onboardingDone: true, unmappedReason: "PDF/thermal print output; no standalone in-app screen in current app." },
  { index: 84, id: "p084", section: "الطوابير والفروع", parityTitle: "حامل A5", component: "lib/printer", role: "operator", mode: "unmapped", onboardingDone: true, unmappedReason: "PDF/thermal print output; no standalone in-app screen in current app." },
  { index: 85, id: "p085", section: "الطوابير والفروع", parityTitle: "بطاقة طاولة", component: "lib/printer", role: "operator", mode: "unmapped", onboardingDone: true, unmappedReason: "PDF/thermal print output; no standalone in-app screen in current app." },
  { index: 86, id: "p086", section: "شاشة العرض", parityTitle: "التحكم بالبث", component: "TvBoardView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Fullscreen Display"] },
  { index: 87, id: "p087", section: "شاشة العرض", parityTitle: "البث متوقف", component: "TvBoardView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Fullscreen Display"] },
  { index: 88, id: "p088", section: "شاشة العرض", parityTitle: "إبقاء الشاشة تعمل", component: "TvBoardView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Fullscreen Display", "Tap Keep screen on toggle/sheet"] },
  { index: 89, id: "p089", section: "شاشة العرض", parityTitle: "نداء على الشاشة", component: "TvBoardView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Fullscreen Display"] },
  { index: 90, id: "p090", section: "شاشة العرض", parityTitle: "لا طابور للبث", component: "TvBoardView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["noQueues"], taps: ["Open Drawer", "Tap Fullscreen Display"] },
  { index: 91, id: "p091", section: "شاشة العرض", parityTitle: "شاشة التلفاز", component: "TvBoardAssets.kt", role: "operator", mode: "unmapped", onboardingDone: true, unmappedReason: "Rendered by native Android Kotlin TvBoardAssets.kt, not React DOM." },
  { index: 92, id: "p092", section: "شاشة العرض", parityTitle: "التلفاز بلا اتصال", component: "TvBoardAssets.kt", role: "operator", mode: "unmapped", onboardingDone: true, unmappedReason: "Rendered by native Android Kotlin TvBoardAssets.kt, not React DOM." },
  { index: 93, id: "p093", section: "شاشة العرض", parityTitle: "التلفاز ينتظر الضيف التالي", component: "TvBoardAssets.kt", role: "operator", mode: "unmapped", onboardingDone: true, unmappedReason: "Rendered by native Android Kotlin TvBoardAssets.kt, not React DOM." },
  { index: 94, id: "p094", section: "المتجر والصور", parityTitle: "المتجر", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Store tab"] },
  { index: 95, id: "p095", section: "المتجر والصور", parityTitle: "مخزون منخفض", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Store tab"] },
  { index: 96, id: "p096", section: "المتجر والصور", parityTitle: "نفد أو متوقف", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["outOfStockCatalog"], taps: ["Tap Store tab"] },
  { index: 97, id: "p097", section: "المتجر والصور", parityTitle: "بحث بلا نتيجة", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Store tab"] },
  { index: 98, id: "p098", section: "المتجر والصور", parityTitle: "متجر فارغ", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["emptyCatalog"], taps: ["Tap Store tab"] },
  { index: 99, id: "p099", section: "المتجر والصور", parityTitle: "تحديد عدة عناصر", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Store tab"] },
  { index: 100, id: "p100", section: "المتجر والصور", parityTitle: "نقل إلى قسم", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Store tab"] },
  { index: 101, id: "p101", section: "المتجر والصور", parityTitle: "حذف المحدد", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Store tab"] },
  { index: 102, id: "p102", section: "المتجر والصور", parityTitle: "إضافة (+) في المتجر", component: "AppShell", role: "operator", mode: "taps", onboardingDone: true, taps: ["Navigate inside AppShell"] },
  { index: 103, id: "p103", section: "المتجر والصور", parityTitle: "قسم جديد", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Store tab"] },
  { index: 104, id: "p104", section: "المتجر والصور", parityTitle: "تعديل عنصر", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Store tab"] },
  { index: 105, id: "p105", section: "المتجر والصور", parityTitle: "خيارات العنصر (أحجام)", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Store tab"] },
  { index: 106, id: "p106", section: "المتجر والصور", parityTitle: "جارٍ رفع الصورة", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Store tab"] },
  { index: 107, id: "p107", section: "المتجر والصور", parityTitle: "عنصر جديد", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Store tab"] },
  { index: 108, id: "p108", section: "المتجر والصور", parityTitle: "حذف العنصر", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Store tab"] },
  { index: 109, id: "p109", section: "المتجر والصور", parityTitle: "تعديلات غير محفوظة", component: "CatalogView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Store tab"] },
  { index: 110, id: "p110", section: "المتجر والصور", parityTitle: "★ صورة من المكتبة", component: "جديد", role: "operator", mode: "unmapped", onboardingDone: true, unmappedReason: "New v3 picture picker screen has not been ported yet." },
  { index: 111, id: "p111", section: "المتجر والصور", parityTitle: "★ صورة من هاتفك", component: "جديد", role: "operator", mode: "unmapped", onboardingDone: true, unmappedReason: "New v3 picture picker screen has not been ported yet." },
  { index: 112, id: "p112", section: "المتجر والصور", parityTitle: "استيراد CSV: اختيار", component: "CsvImportView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Store tab", "Tap Import CSV"] },
  { index: 113, id: "p113", section: "المتجر والصور", parityTitle: "استيراد CSV: معاينة", component: "CsvImportView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Store tab", "Tap Import CSV"] },
  { index: 114, id: "p114", section: "المتجر والصور", parityTitle: "استيراد CSV: جارٍ", component: "CsvImportView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Store tab", "Tap Import CSV"] },
  { index: 115, id: "p115", section: "المتجر والصور", parityTitle: "استيراد CSV: اكتمل", component: "CsvImportView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Store tab", "Tap Import CSV"] },
  { index: 116, id: "p116", section: "التقارير", parityTitle: "لوحة التقارير", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Reports tab"] },
  { index: 117, id: "p117", section: "التقارير", parityTitle: "فترة مخصصة", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Reports tab"] },
  { index: 118, id: "p118", section: "التقارير", parityTitle: "فترة أطول من سنة", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Reports tab"] },
  { index: 119, id: "p119", section: "التقارير", parityTitle: "تعذر التحميل", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, offline: true, apply: APPLIERS["hubError"], taps: ["Tap Reports tab"] },
  { index: 120, id: "p120", section: "التقارير", parityTitle: "اقتراح تحديث التكلفة", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Reports tab"] },
  { index: 121, id: "p121", section: "التقارير", parityTitle: "تحليل الأرباح", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Reports tab"] },
  { index: 122, id: "p122", section: "التقارير", parityTitle: "لا مبيعات في الفترة", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["emptyHubSales"], taps: ["Tap Reports tab"] },
  { index: 123, id: "p123", section: "التقارير", parityTitle: "مزامنة ملف المتجر", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Reports tab"] },
  { index: 124, id: "p124", section: "التقارير", parityTitle: "لا أعباء في الفترة", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["emptyHubBurdens"], taps: ["Tap Reports tab"] },
  { index: 125, id: "p125", section: "التقارير", parityTitle: "صنف بلا سعر تكلفة", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["zeroCostFirstItem"], taps: ["Tap Reports tab"] },
  { index: 126, id: "p126", section: "التقارير", parityTitle: "التكاليف", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Reports tab"] },
  { index: 127, id: "p127", section: "التقارير", parityTitle: "الأكثر مبيعًا", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Reports tab"] },
  { index: 128, id: "p128", section: "التقارير", parityTitle: "عمليات الطابور", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Reports tab"] },
  { index: 129, id: "p129", section: "التقارير", parityTitle: "لا نشاط للفروع والمنادين", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["noQueuesAndTeams"], taps: ["Tap Reports tab"] },
  { index: 130, id: "p130", section: "التقارير", parityTitle: "السجل", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Reports tab"] },
  { index: 131, id: "p131", section: "التقارير", parityTitle: "سجل فارغ", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["emptyLedger"], taps: ["Tap Reports tab"] },
  { index: 132, id: "p132", section: "التقارير", parityTitle: "تكلفة: مصروف", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Reports tab"] },
  { index: 133, id: "p133", section: "التقارير", parityTitle: "تكلفة: فئة مخصصة وتكرار شهري", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Reports tab"] },
  { index: 134, id: "p134", section: "التقارير", parityTitle: "تكلفة: مخزون", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Reports tab"] },
  { index: 135, id: "p135", section: "التقارير", parityTitle: "فئة مخصصة وحذفها", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Reports tab"] },
  { index: 136, id: "p136", section: "التقارير", parityTitle: "أخطاء التكلفة", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Reports tab"] },
  { index: 137, id: "p137", section: "التقارير", parityTitle: "حذف سجل", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Reports tab"] },
  { index: 138, id: "p138", section: "التقارير", parityTitle: "الهدف الشهري", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Reports tab"] },
  { index: 139, id: "p139", section: "التقارير", parityTitle: "بدون هدف", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["noGoal"], taps: ["Tap Reports tab"] },
  { index: 140, id: "p140", section: "التقارير", parityTitle: "تصدير Excel", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Reports tab"] },
  { index: 141, id: "p141", section: "التقارير", parityTitle: "جارٍ التصدير", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Reports tab"] },
  { index: 142, id: "p142", section: "التقارير", parityTitle: "اكتمل التصدير", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Reports tab"] },
  { index: 143, id: "p143", section: "الفرق", parityTitle: "فرقك", component: "TeamsView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Teams"] },
  { index: 144, id: "p144", section: "الفرق", parityTitle: "الدعوات", component: "TeamsView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Teams"] },
  { index: 145, id: "p145", section: "الفرق", parityTitle: "لا دعوات", component: "TeamsView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["noInvites"], taps: ["Open Drawer", "Tap Teams"] },
  { index: 146, id: "p146", section: "الفرق", parityTitle: "لا فرق بعد", component: "TeamsView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["noTeams"], taps: ["Open Drawer", "Tap Teams"] },
  { index: 147, id: "p147", section: "الفرق", parityTitle: "إنشاء فريق", component: "TeamsView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Teams"] },
  { index: 148, id: "p148", section: "الفرق", parityTitle: "تعديل فريق", component: "TeamsView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Teams"] },
  { index: 149, id: "p149", section: "الفرق", parityTitle: "فريق تملكه", component: "TeamDetailView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Teams", "Tap first team"] },
  { index: 150, id: "p150", section: "الفرق", parityTitle: "فريق أنت عضو فيه", component: "TeamDetailView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Teams", "Tap first team"] },
  { index: 151, id: "p151", section: "الفرق", parityTitle: "لا طابور للفريق", component: "TeamDetailView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["teamNoQueue"], taps: ["Open Drawer", "Tap Teams", "Tap first team"] },
  { index: 152, id: "p152", section: "الفرق", parityTitle: "بريد غير صحيح", component: "TeamDetailView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Teams", "Tap first team"] },
  { index: 153, id: "p153", section: "الفرق", parityTitle: "ملف العضو وهوية المنادي", component: "TeamDetailView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Teams", "Tap first team"] },
  { index: 154, id: "p154", section: "الفرق", parityTitle: "إزالة عضو", component: "TeamDetailView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Teams", "Tap first team"] },
  { index: 155, id: "p155", section: "الفرق", parityTitle: "مغادرة الفريق", component: "TeamDetailView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Teams", "Tap first team"] },
  { index: 156, id: "p156", section: "الفرق", parityTitle: "لم تعد عضوًا", component: "TeamDetailView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["teamAccessLost"], taps: ["Open Drawer", "Tap Teams", "Tap first team"] },
  { index: 157, id: "p157", section: "الأرشيف", parityTitle: "الطوابير المؤرشفة", component: "ArchiveView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Archive"] },
  { index: 158, id: "p158", section: "الأرشيف", parityTitle: "التذاكر المؤرشفة", component: "ArchiveView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Archive"] },
  { index: 159, id: "p159", section: "الأرشيف", parityTitle: "تحديد وحذف", component: "ArchiveView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Archive"] },
  { index: 160, id: "p160", section: "الأرشيف", parityTitle: "تحديد الكل", component: "ArchiveView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Archive"] },
  { index: 161, id: "p161", section: "الأرشيف", parityTitle: "تأكيد الحذف", component: "ArchiveView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Archive"] },
  { index: 162, id: "p162", section: "الأرشيف", parityTitle: "تأكيد حذف الطوابير", component: "ArchiveView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Archive"] },
  { index: 163, id: "p163", section: "الأرشيف", parityTitle: "بحث بلا نتيجة", component: "ArchiveView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Archive"] },
  { index: 164, id: "p164", section: "الأرشيف", parityTitle: "أرشيف فارغ", component: "ArchiveView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["emptyArchivedQueues"], taps: ["Open Drawer", "Tap Archive"] },
  { index: 165, id: "p165", section: "الأرشيف", parityTitle: "تذاكر فارغة", component: "ArchiveView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["emptyArchivedTickets"], taps: ["Open Drawer", "Tap Archive"] },
  { index: 166, id: "p166", section: "الأرشيف", parityTitle: "تفاصيل طابور", component: "ArchiveView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Archive"] },
  { index: 167, id: "p167", section: "الأرشيف", parityTitle: "تفاصيل تذكرة", component: "ArchiveView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Archive"] },
  { index: 168, id: "p168", section: "الأرشيف", parityTitle: "تذكرة بلا عناصر", component: "ArchiveView", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["emptyArchivedTicketItems"], taps: ["Open Drawer", "Tap Archive"] },
  { index: 169, id: "p169", section: "الأرشيف", parityTitle: "أرشيف الضيف", component: "ArchiveView", role: "guest", mode: "taps", onboardingDone: true, taps: ["Tap Hub tab", "Tap Archive"] },
  { index: 170, id: "p170", section: "الأرشيف", parityTitle: "أرشيف الضيف الفارغ", component: "ArchiveView", role: "guest", mode: "taps", onboardingDone: true, taps: ["Tap Hub tab", "Tap Archive"] },
  { index: 171, id: "p171", section: "الإعدادات", parityTitle: "الإعدادات", component: "SettingsView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Settings"] },
  { index: 172, id: "p172", section: "الإعدادات", parityTitle: "عرض الطابور كقائمة: المفتاح", component: "SettingsView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Settings"] },
  { index: 173, id: "p173", section: "الإعدادات", parityTitle: "اللغات الست", component: "SettingsView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Settings", "Tap Language"] },
  { index: 174, id: "p174", section: "الإعدادات", parityTitle: "المظهر والخلفية", component: "SettingsView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Settings", "Tap Theme"] },
  { index: 175, id: "p175", section: "الإعدادات", parityTitle: "حول التطبيق", component: "SettingsView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Settings", "Tap About"] },
  { index: 176, id: "p176", section: "الإعدادات", parityTitle: "حذف الحساب", component: "SettingsView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Settings", "Tap Delete Account"] },
  { index: 177, id: "p177", section: "الإعدادات", parityTitle: "جارٍ حذف الحساب", component: "SettingsView", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Settings", "Tap Delete Account"] },
  { index: 178, id: "p178", section: "الإعدادات", parityTitle: "الجولة التفاعلية", component: "SpotlightTour", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Open Settings", "Tap Interactive Tour"] },
  { index: 179, id: "p179", section: "الإعدادات", parityTitle: "الجولة التفاعلية للضيف", component: "SpotlightTour", role: "guest", mode: "taps", onboardingDone: true, taps: ["Open Guest Hub", "Open Settings", "Tap Interactive Tour"] },
  { index: 180, id: "p180", section: "الإعدادات", parityTitle: "هوية المتجر", component: "StoreIdentitySheet", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Settings", "Tap Store Identity"] },
  { index: 181, id: "p181", section: "الإعدادات", parityTitle: "خطأ ساعات العمل", component: "StoreIdentitySheet", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Settings", "Tap Store Identity"] },
  { index: 182, id: "p182", section: "الإعدادات", parityTitle: "ساعات ناقصة", component: "StoreIdentitySheet", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Settings", "Tap Store Identity"] },
  { index: 183, id: "p183", section: "الإعدادات", parityTitle: "نوع النشاط", component: "StoreIdentitySheet", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Settings", "Tap Store Identity"] },
  { index: 184, id: "p184", section: "الإعدادات", parityTitle: "العملات الـ32", component: "StoreIdentitySheet", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Settings", "Tap Store Identity"] },
  { index: 185, id: "std-home", section: "الإعدادات", parityTitle: "الإشعارات والنغمات", component: "NotificationSettingsSheet", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Settings", "Tap Notifications"] },
  { index: 186, id: "p186", section: "الإعدادات", parityTitle: "تجربة نغمة", component: "NotificationSettingsSheet", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap Settings", "Tap Notifications"] },
  { index: 187, id: "p187", section: "الإعدادات", parityTitle: "كل تنبيهات التشخيص", component: "NotificationSettingsSheet", role: "operator", mode: "taps", onboardingDone: true, apply: APPLIERS["diagIssues"], taps: ["Open Drawer", "Tap Settings", "Tap Notifications"] },
  { index: 188, id: "p188", section: "الإعدادات", parityTitle: "المساعدة", component: "LegalModal", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap المساعدة"] },
  { index: 189, id: "p189", section: "الإعدادات", parityTitle: "الأسئلة الشائعة", component: "LegalModal", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap الأسئلة الشائعة"] },
  { index: 190, id: "p190", section: "الإعدادات", parityTitle: "الشروط", component: "LegalModal", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap الشروط"] },
  { index: 191, id: "p191", section: "الإعدادات", parityTitle: "الخصوصية", component: "LegalModal", role: "operator", mode: "taps", onboardingDone: true, taps: ["Open Drawer", "Tap الخصوصية"] },
  { index: 192, id: "p192", section: "بدون متجر: أرقام فقط", parityTitle: "المفتاح في الإعدادات", component: "StoreIdentitySheet", role: "operator", mode: "taps", onboardingDone: true, standard: true, taps: ["Open Drawer", "Tap Settings", "Tap Store Identity"] },
  { index: 193, id: "p193", section: "بدون متجر: أرقام فقط", parityTitle: "شاشة الطابور", component: "ActiveQueueLivePanel", role: "operator", mode: "direct", onboardingDone: true, standard: true },
  { index: 194, id: "p194", section: "بدون متجر: أرقام فقط", parityTitle: "عرض القائمة", component: "SwipeQueueRow", role: "operator", mode: "direct", onboardingDone: true, standard: true },
  { index: 195, id: "p195", section: "بدون متجر: أرقام فقط", parityTitle: "لا أحد على الشباك", component: "ActiveQueueLivePanel", role: "operator", mode: "direct", onboardingDone: true, standard: true, apply: APPLIERS["noServing"] },
  { index: 196, id: "p196", section: "بدون متجر: أرقام فقط", parityTitle: "إجراءات التذكرة", component: "OperatorQueuesView", role: "operator", mode: "taps", onboardingDone: true, standard: true, taps: ["Tap ticket 043 options button"] },
  { index: 197, id: "p197", section: "بدون متجر: أرقام فقط", parityTitle: "التقارير", component: "HubView", role: "operator", mode: "taps", onboardingDone: true, standard: true, taps: ["Tap Reports tab"] },
  { index: 198, id: "p198", section: "بدون متجر: أرقام فقط", parityTitle: "شاشة التلفاز", component: "TvBoardAssets.kt", role: "operator", mode: "unmapped", onboardingDone: true, unmappedReason: "Rendered by native Android Kotlin TvBoardAssets.kt, not React DOM." },
  { index: 199, id: "p199", section: "بدون متجر: أرقام فقط", parityTitle: "الضيف: الانضمام بالرمز", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, standard: true, taps: ["Tap Join Queue"] },
  { index: 200, id: "p200", section: "بدون متجر: أرقام فقط", parityTitle: "الضيف: التذكرة", component: "GuestQueueView", role: "guest", mode: "direct", onboardingDone: true, standard: true, apply: APPLIERS["guestHasPass"] },
  { index: 201, id: "p201", section: "بدون متجر: أرقام فقط", parityTitle: "الضيف: حان دورك", component: "TurnAlertOverlay", role: "guest", mode: "direct", onboardingDone: true, standard: true, apply: APPLIERS["guestCalled"] },
  { index: 202, id: "p202", section: "بدون متجر: أرقام فقط", parityTitle: "الضيف: تذاكرك", component: "GuestQueueView", role: "guest", mode: "direct", onboardingDone: true, standard: true, apply: APPLIERS["guestHasPass"] },
  { index: 203, id: "p203", section: "الرسائل العابرة", parityTitle: "رسائل النجاح", component: "AppShell + views", role: "operator", mode: "unmapped", onboardingDone: true, unmappedReason: "Prototype-only toast reference gallery; toasts are transient in the real app." },
  { index: 204, id: "p204", section: "الرسائل العابرة", parityTitle: "رسائل الخطأ والحدود", component: "AppShell + views", role: "operator", mode: "unmapped", onboardingDone: true, unmappedReason: "Prototype-only toast reference gallery; toasts are transient in the real app." },
  { index: 205, id: "guest-tickets", section: "الضيف", parityTitle: "تذاكرك", component: "GuestQueueView", role: "guest", mode: "direct", onboardingDone: true, apply: APPLIERS["guestHasPass"] },
  { index: 206, id: "guest-empty", section: "الضيف", parityTitle: "لا تذاكر", component: "GuestQueueView", role: "guest", mode: "direct", onboardingDone: true, apply: APPLIERS["guestEmpty"] },
  { index: 207, id: "p207", section: "الضيف", parityTitle: "خيارات التذكرة", component: "GuestQueueView", role: "guest", mode: "direct", onboardingDone: true, apply: APPLIERS["guestHasPass"] },
  { index: 208, id: "p208", section: "الضيف", parityTitle: "طلب تقييم من الضيف", component: "LifecyclePromptCard", role: "guest", mode: "unmapped", onboardingDone: true, unmappedReason: "Lifecycle rating prompt requires persisted launch/completed-ticket thresholds." },
  { index: 209, id: "p209", section: "الضيف", parityTitle: "الانضمام بالرمز", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, taps: ["Tap Join Queue"] },
  { index: 210, id: "p210", section: "الضيف", parityTitle: "رمز غير صحيح", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestHasPass"], taps: ["Open guest ticket / action sheet"] },
  { index: 211, id: "p211", section: "الضيف", parityTitle: "لا طابور لهذا الرمز", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestHasPass"], taps: ["Open guest ticket / action sheet"] },
  { index: 212, id: "p212", section: "الضيف", parityTitle: "الطابور متوقف", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["queuePaused"], taps: ["Enter code RB7K42", "Tap Join"] },
  { index: 213, id: "p213", section: "الضيف", parityTitle: "الطابور مغلق", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["queueClosed"], taps: ["Enter code RB7K42", "Tap Join"] },
  { index: 214, id: "p214", section: "الضيف", parityTitle: "الطابور ممتلئ", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["queueFull"], taps: ["Enter code RB7K42", "Tap Join"] },
  { index: 215, id: "p215", section: "الضيف", parityTitle: "الجهاز محظور", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestBanned"], taps: ["Enter code RB7K42", "Tap Join"] },
  { index: 216, id: "p216", section: "الضيف", parityTitle: "جارٍ الانضمام", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestHasPass"], taps: ["Open guest ticket / action sheet"] },
  { index: 217, id: "p217", section: "الضيف", parityTitle: "ماسح QR", component: "qr-scanner", role: "guest", mode: "unmapped", onboardingDone: true, unmappedReason: "Native Kotlin camera scanner plugin (QalartQrScanner); unavailable in browser." },
  { index: 218, id: "p218", section: "الضيف", parityTitle: "رمز ليس لـQalart", component: "qr-scanner", role: "guest", mode: "unmapped", onboardingDone: true, unmappedReason: "Native Kotlin camera scanner plugin (QalartQrScanner); unavailable in browser." },
  { index: 219, id: "p219", section: "الضيف", parityTitle: "الكاميرا غير متاحة", component: "qr-scanner", role: "guest", mode: "unmapped", onboardingDone: true, unmappedReason: "Native Kotlin camera scanner plugin (QalartQrScanner); unavailable in browser." },
  { index: 220, id: "p220", section: "الضيف", parityTitle: "اختيار الطابور الفرعي", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestHasPass"], taps: ["Open guest ticket / action sheet"] },
  { index: 221, id: "p221", section: "الضيف", parityTitle: "القائمة والطلب المسبق", component: "GuestMenuView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestMenuReady"], taps: ["Tap Join / open queue code RB7K42", "Browse menu"] },
  { index: 222, id: "p222", section: "الضيف", parityTitle: "الانضمام بدون طلب", component: "GuestMenuView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestMenuReady"], taps: ["Tap Join / open queue code RB7K42", "Browse menu"] },
  { index: 223, id: "p223", section: "الضيف", parityTitle: "قسم بلا أصناف", component: "GuestMenuView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestMenuReady"], taps: ["Tap Join / open queue code RB7K42", "Browse menu"] },
  { index: 224, id: "p224", section: "الضيف", parityTitle: "تفاصيل المنتج للضيف", component: "GuestMenuView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestMenuReady"], taps: ["Tap Join / open queue code RB7K42", "Browse menu"] },
  { index: 225, id: "p225", section: "الضيف", parityTitle: "منتج غير مضاف للضيف", component: "GuestMenuView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestMenuReady"], taps: ["Tap Join / open queue code RB7K42", "Browse menu"] },
  { index: 226, id: "guest-waiting", section: "الضيف", parityTitle: "الانتظار", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestHasPass"], taps: ["Tap ticket 044 to open its pass"] },
  { index: 227, id: "guest-next", section: "الضيف", parityTitle: "أنت التالي", component: "GuestQueueView", role: "guest", mode: "direct", onboardingDone: true, apply: APPLIERS["guestNext"] },
  { index: 228, id: "guest-no-name", section: "الضيف", parityTitle: "تذكرة بلا اسم", component: "GuestQueueView", role: "guest", mode: "direct", onboardingDone: true, apply: APPLIERS["guestNameless"] },
  { index: 229, id: "p229", section: "الضيف", parityTitle: "أُعيد فتح التذكرة", component: "GuestQueueView", role: "guest", mode: "direct", onboardingDone: true, apply: APPLIERS["guestHasPass"] },
  { index: 230, id: "p230", section: "الضيف", parityTitle: "تعديل الطلب", component: "GuestMenuView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestMenuReady"], taps: ["Tap Join / open queue code RB7K42", "Browse menu"] },
  { index: 231, id: "p231", section: "الضيف", parityTitle: "التعديل بانتظار الموافقة", component: "GuestQueueView", role: "guest", mode: "direct", onboardingDone: true, apply: APPLIERS["guestPendingChange"] },
  { index: 232, id: "p232", section: "الضيف", parityTitle: "تبديل الطابور الفرعي", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestHasPass"], taps: ["Open guest ticket / action sheet"] },
  { index: 233, id: "p233", section: "الضيف", parityTitle: "التبديل برمز فقط", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestHasPass"], taps: ["Open guest ticket / action sheet"] },
  { index: 234, id: "p234", section: "الضيف", parityTitle: "تأكيد التبديل", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestHasPass"], taps: ["Open guest ticket / action sheet"] },
  { index: 235, id: "p235", section: "الضيف", parityTitle: "مغادرة الطابور", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestHasPass"], taps: ["Open guest ticket / action sheet"] },
  { index: 236, id: "guest-turn", section: "الضيف", parityTitle: "حان دورك", component: "TurnAlertOverlay", role: "guest", mode: "direct", onboardingDone: true, apply: APPLIERS["guestCalled"] },
  { index: 237, id: "guest-called", section: "الضيف", parityTitle: "تم النداء داخل التذكرة", component: "GuestQueueView", role: "guest", mode: "direct", onboardingDone: true, apply: APPLIERS["guestCalled"] },
  { index: 238, id: "guest-en-route", section: "الضيف", parityTitle: "في الطريق", component: "GuestQueueView", role: "guest", mode: "direct", onboardingDone: true, apply: APPLIERS["guestEnRoute"] },
  { index: 239, id: "guest-completed", section: "الضيف", parityTitle: "اكتملت", component: "GuestQueueView", role: "guest", mode: "direct", onboardingDone: true, apply: APPLIERS["guestCompleted"] },
  { index: 240, id: "guest-cancelled", section: "الضيف", parityTitle: "أُلغيت", component: "GuestQueueView", role: "guest", mode: "direct", onboardingDone: true, apply: APPLIERS["guestCancelled"] },
  { index: 241, id: "p241", section: "الضيف", parityTitle: "لا تذكرة نشطة", component: "GuestQueueView", role: "guest", mode: "direct", onboardingDone: true, apply: APPLIERS["guestEmpty"] },
  { index: 242, id: "p242", section: "الضيف", parityTitle: "إضافة أصناف لتذكرة فارغة", component: "GuestQueueView", role: "guest", mode: "direct", onboardingDone: true, apply: APPLIERS["guestEmptyOrder"] },
  { index: 243, id: "p243", section: "الضيف", parityTitle: "جارٍ الإرسال", component: "TurnAlertOverlay", role: "guest", mode: "direct", onboardingDone: true, apply: APPLIERS["guestCalled"] },
  { index: 244, id: "p244", section: "الضيف", parityTitle: "البحث في التذاكر", component: "GuestQueueView", role: "guest", mode: "taps", onboardingDone: true, apply: APPLIERS["guestHasPass"], taps: ["Open guest ticket / action sheet"] },
  { index: 245, id: "p245", section: "الضيف", parityTitle: "مركز الضيف", component: "AppShell", role: "guest", mode: "taps", onboardingDone: true, taps: ["Tap Hub tab"] },
  { index: 246, id: "p246", section: "الضيف", parityTitle: "قائمة الضيف", component: "AppShell", role: "guest", mode: "taps", onboardingDone: true, taps: ["Tap Menu button in header"] },
  { index: 247, id: "p247", section: "الضيف", parityTitle: "مشغّل يتصفح كضيف", component: "AppShell", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Join tab", "Tap Hub"] },
  { index: 248, id: "p248", section: "الضيف", parityTitle: "انضمام المشغّل لطابور آخر", component: "AppShell", role: "operator", mode: "taps", onboardingDone: true, taps: ["Tap Join tab"] },
];

export const UNMAPPED_SCENARIOS: readonly DemoScenario[] = DEMO_SCENARIOS.filter(
  (s) => s.mode === 'unmapped',
);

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
