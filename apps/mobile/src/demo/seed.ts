import {
  DEFAULT_TEAM_MEMBER_PERMISSIONS,
  type ArchivedQueue,
  type ArchivedTicket,
  type BurdenEntry,
  type BurdenPresetRecord,
  type CanonicalSpecialty,
  type CatalogCategory,
  type CatalogItem,
  type CustomBurdenCategory,
  type GuestTicketStateResponse,
  type LocaleCode,
  type MainQueue,
  type QueueBanRecord,
  type Store,
  type SubQueue,
  type Team,
  type TeamInvitation,
  type TeamMember,
  type Ticket,
  type TicketOrderItem,
} from '@qalart/shared';
import type { LibraryBusiness } from '@/v3/look';

export const DEMO_OPERATOR_UID = 'demo-operator-uid';
export const DEMO_STORE_ID = 'demo-store-1';
export const DEMO_GUEST_DEVICE_ID = 'demo-guest-device-self';
export const DEMO_MAIN_QUEUE_ID = 'demo-q0';
export const DEMO_SECOND_QUEUE_ID = 'demo-q1';

export type DemoSpec = LibraryBusiness;

export interface DemoItemSpec {
  ar: string;
  en: string;
  priceMinor: number;
  costMinor: number;
  catIndex: number;
  stock: number | null;
  lowStock: number | null;
  sold: number;
  variants: Array<{ id: string; ar: string; en: string; addMinor: number }>;
}

export interface DemoBusinessSpec {
  spec: DemoSpec;
  specialty: CanonicalSpecialty;
  name: readonly [string, string];
  queues: readonly [readonly [string, string], readonly [string, string]];
  subs: readonly [readonly [string, string], readonly [string, string], readonly [string, string]];
  caller: readonly [string, string];
  teamName: readonly [string, string];
  categories: ReadonlyArray<readonly [string, string]>;
  items: readonly DemoItemSpec[];
}

const PEOPLE: ReadonlyArray<readonly [string, string]> = [
  ['ليان أحمد', 'Layan Ahmed'],
  ['سامي خالد', 'Sami Khaled'],
  ['نورة سعد', 'Noura Saad'],
  ['يوسف علي', 'Yousef Ali'],
  ['ريم فهد', 'Reem Fahd'],
  ['عمر ناصر', 'Omar Nasser'],
  ['هند صالح', 'Hind Saleh'],
  ['فهد ماجد', 'Fahd Majed'],
  ['سارة عمر', 'Sara Omar'],
  ['هدى سالم', 'Huda Salem'],
  ['ماجد علي', 'Majed Ali'],
  ['لمى يوسف', 'Lama Yousef'],
];

function mkItem(
  ar: string,
  en: string,
  priceMajor: number,
  costMajor: number,
  catIndex: number,
  sold: number,
  options?: {
    stock?: number | null;
    lowStock?: number | null;
    variants?: Array<[string, string, number]>;
  },
): DemoItemSpec {
  return {
    ar,
    en,
    priceMinor: Math.round(priceMajor * 100),
    costMinor: Math.round(costMajor * 100),
    catIndex,
    stock: options?.stock ?? null,
    lowStock: options?.lowStock ?? 5,
    sold,
    variants: (options?.variants ?? []).map(([varAr, varEn, addMajor], idx) => ({
      id: `v${idx}`,
      ar: varAr,
      en: varEn,
      addMinor: Math.round(addMajor * 100),
    })),
  };
}

export const DEMO_BUSINESS_SPECS: Record<DemoSpec, DemoBusinessSpec> = {
  cafe: {
    spec: 'cafe',
    specialty: 'cafe_bakery',
    name: ['قهوة الركن', 'Corner Coffee'],
    queues: [['طابور الصباح', 'Morning line'], ['ركن المخبوزات', 'Bakery corner']],
    subs: [['الجلسات', 'Seating'], ['السيارة', 'Drive-up'], ['التراس', 'Terrace']],
    caller: ['الكاونتر', 'Counter'],
    teamName: ['فريق الصباح', 'Morning crew'],
    categories: [['قهوة وشاي', 'Coffee & tea'], ['باردة', 'Cold'], ['مخبوزات', 'Bakery'], ['حلويات', 'Sweets']],
    items: [
      mkItem('فلات وايت', 'Flat white', 16, 5, 0, 17, { variants: [['وسط', 'Medium', 0], ['كبير', 'Large', 4]] }),
      mkItem('ماتشا مثلجة', 'Iced matcha', 21, 8, 1, 9),
      mkItem('كرواسون بالزبدة', 'Butter croissant', 12, 4, 2, 12, { stock: 4, lowStock: 5 }),
      mkItem('توست أفوكادو', 'Avocado toast', 29, 11, 2, 7),
      mkItem('أوبرا بالفستق', 'Pistachio opera', 24, 9, 3, 6, { stock: 12, lowStock: 5 }),
      mkItem('سموذي مانجو', 'Mango smoothie', 19, 7, 1, 5),
    ],
  },
  restaurant: {
    spec: 'restaurant',
    specialty: 'restaurant_dining',
    name: ['مطعم زعفران', 'Saffron House'],
    queues: [['الصالة', 'Dining room'], ['الاستلام', 'Pickup']],
    subs: [['طاولة 4', 'Table 4'], ['طاولة 7', 'Table 7'], ['التراس', 'Terrace']],
    caller: ['المضيف', 'Host desk'],
    teamName: ['فريق الصالة', 'Floor team'],
    categories: [['مشويات', 'Grill'], ['أطباق رئيسية', 'Mains'], ['سلطات', 'Salads'], ['مشروبات', 'Drinks']],
    items: [
      mkItem('برجر الدار', 'House burger', 42, 16, 0, 21, { variants: [['مفرد', 'Single', 0], ['مزدوج', 'Double', 14]] }),
      mkItem('بيتزا مارغريتا', 'Margherita pizza', 48, 14, 1, 14),
      mkItem('ستيك مشوي', 'Grilled steak', 95, 44, 0, 8, { stock: 3, lowStock: 5 }),
      mkItem('مندي دجاج', 'Chicken mandi', 38, 13, 1, 19),
      mkItem('فتوش', 'Fattoush', 22, 6, 2, 11),
      mkItem('ليمون بالنعناع', 'Mint lemonade', 16, 4, 3, 16),
    ],
  },
  clinic: {
    spec: 'clinic',
    specialty: 'clinic_pharmacy',
    name: ['عيادات الشفاء', 'Shifa Clinics'],
    queues: [['الاستقبال', 'Reception'], ['الصيدلية', 'Pharmacy']],
    subs: [['د. هالة', 'Dr. Hala'], ['د. مازن', 'Dr. Mazen'], ['المختبر', 'Laboratory']],
    caller: ['غرفة 2', 'Room 2'],
    teamName: ['فريق الاستقبال', 'Front desk'],
    categories: [['كشف', 'Checkups'], ['مختبر', 'Lab'], ['صيدلية', 'Pharmacy']],
    items: [
      mkItem('كشف عام', 'General checkup', 150, 40, 0, 13),
      mkItem('تنظيف أسنان', 'Dental cleaning', 220, 60, 0, 6, { variants: [['عادي', 'Standard', 0], ['مع تلميع', 'With polish', 80]] }),
      mkItem('تحليل دم', 'Blood test', 90, 30, 1, 9),
      mkItem('صرف وصفة', 'Prescription', 35, 18, 2, 18),
      mkItem('فحص نظر', 'Eye exam', 120, 25, 0, 7),
      mkItem('قياس الضغط', 'Blood pressure', 25, 5, 0, 10),
    ],
  },
  salon: {
    spec: 'salon',
    specialty: 'barber_salon',
    name: ['صالون ليلك', 'Lilac Salon'],
    queues: [['الكراسي', 'Chairs'], ['الأظافر', 'Nails']],
    subs: [['كرسي 1', 'Chair 1'], ['كرسي 2', 'Chair 2'], ['ركن العناية', 'Care corner']],
    caller: ['كرسي 1', 'Chair 1'],
    teamName: ['فريق المساء', 'Evening team'],
    categories: [['شعر', 'Hair'], ['لحية', 'Beard'], ['عناية', 'Care']],
    items: [
      mkItem('قص شعر', 'Haircut', 60, 8, 0, 16),
      mkItem('حلاقة ذقن', 'Shave', 35, 5, 1, 12),
      mkItem('تصفيف', 'Blow-dry', 80, 10, 0, 7),
      mkItem('العناية الكاملة', 'Full service', 180, 35, 2, 4, { variants: [['ساعة', '1 hour', 0], ['ساعتان', '2 hours', 120]] }),
      mkItem('ماسك للوجه', 'Face mask', 70, 18, 2, 5, { stock: 4, lowStock: 5 }),
      mkItem('طلاء أظافر', 'Nail polish', 50, 9, 2, 9),
    ],
  },
  office: {
    spec: 'office',
    specialty: 'bank_service',
    name: ['مركز إنجاز', 'Enjaz Services'],
    queues: [['المعاملات', 'Transactions'], ['الاستعلامات', 'Enquiries']],
    subs: [['شباك 1', 'Window 1'], ['شباك 2', 'Window 2'], ['المدير', 'Manager']],
    caller: ['شباك 2', 'Window 2'],
    teamName: ['فريق الشبابيك', 'Window team'],
    categories: [['وثائق', 'Documents'], ['بنكية', 'Banking'], ['عقود', 'Contracts']],
    items: [
      mkItem('تصديق وختم', 'Attestation', 30, 2, 0, 22),
      mkItem('تجديد جواز', 'Passport renewal', 90, 20, 0, 8, { variants: [['5 سنوات', '5 years', 0], ['10 سنوات', '10 years', 90]] }),
      mkItem('بطاقات بنكية', 'Bank cards', 0, 3, 1, 11, { stock: 5, lowStock: 5 }),
      mkItem('فتح ملف', 'New file', 45, 6, 0, 13),
      mkItem('توقيع عقد', 'Contract signing', 120, 15, 2, 6),
      mkItem('تسليم مفاتيح', 'Key handover', 60, 8, 2, 4),
    ],
  },
  retail: {
    spec: 'retail',
    specialty: 'retail_general',
    name: ['متجر نمط', 'Namat Store'],
    queues: [['الكاشير', 'Checkout'], ['الصيانة', 'Repairs']],
    subs: [['استلام الطلبات', 'Pickup'], ['غرف القياس', 'Fitting rooms'], ['الصيانة', 'Repair desk']],
    caller: ['كاشير 1', 'Checkout 1'],
    teamName: ['فريق المبيعات', 'Sales team'],
    categories: [['أحذية وحقائب', 'Shoes & bags'], ['إلكترونيات', 'Electronics'], ['إكسسوارات', 'Accessories']],
    items: [
      mkItem('حذاء رياضي', 'Running shoe', 289, 140, 0, 9, { stock: 9, lowStock: 5, variants: [['42', '42', 0], ['43', '43', 0], ['44', '44', 0]] }),
      mkItem('سماعات', 'Headphones', 349, 190, 1, 6, { stock: 3, lowStock: 5 }),
      mkItem('ساعة جلد', 'Leather watch', 420, 210, 2, 4, { stock: 7, lowStock: 5 }),
      mkItem('حقيبة ظهر', 'Backpack', 199, 85, 0, 7, { stock: 14, lowStock: 5 }),
      mkItem('عطر العنبر', 'Amber perfume', 260, 95, 2, 8, { stock: 11, lowStock: 5 }),
      mkItem('فحص هاتف', 'Phone check', 50, 5, 1, 12),
    ],
  },
};

export interface DemoWorldSnapshot {
  spec: DemoSpec;
  locale: LocaleCode;
  standard: boolean;
  store: Store;
  queues: MainQueue[];
  subQueues: SubQueue[];
  tickets: Ticket[];
  bans: QueueBanRecord[];
  categories: CatalogCategory[];
  items: CatalogItem[];
  soldCounts: Record<string, number>;
  teams: Team[];
  teamMembers: Record<string, TeamMember[]>;
  teamInvitations: TeamInvitation[];
  burdens: BurdenEntry[];
  customCategories: CustomBurdenCategory[];
  presets: BurdenPresetRecord[];
  archivedQueues: ArchivedQueue[];
  archivedTickets: ArchivedTicket[];
  activeGuestTicketId: string | null;
  lastGuestTicketId: string | null;
  nowBaseMs: number;
}

function pickLabel(pair: readonly [string, string], locale: LocaleCode): string {
  return locale === 'ar' ? pair[0] : pair[1];
}

export function buildOrderLine(
  item: CatalogItem,
  qty: number,
  variantIndex?: number,
): TicketOrderItem {
  const variant = variantIndex !== undefined ? item.variants[variantIndex] ?? null : null;
  const unitPriceMinor = Math.round((variant ? variant.price : item.price) * 100);
  return {
    itemId: item.id,
    variantId: variant?.id ?? null,
    variantLabel: variant?.label ?? null,
    name: item.name,
    foodArt: item.foodArt,
    imagePath: item.imagePath,
    qty,
    unitPriceMinor,
    lineTotalMinor: unitPriceMinor * qty,
    unitCostMinor: item.costPrice != null ? Math.round(item.costPrice * 100) : null,
  };
}

export function createDemoSeed(
  spec: DemoSpec,
  locale: LocaleCode,
  standard = false,
  nowMs = Date.now(),
): DemoWorldSnapshot {
  const def = DEMO_BUSINESS_SPECS[spec];
  const min = 60_000;
  const day = 86_400_000;

  const store: Store = {
    id: DEMO_STORE_ID,
    ownerUid: DEMO_OPERATOR_UID,
    displayName: pickLabel(def.name, locale),
    specialty: def.specialty,
    phone: '+966 50 123 4567',
    address: '',
    openingHours: '08:00 - 23:00',
    locale,
    currency: 'SAR',
    queueMode: standard ? 'standard' : 'product_menu',
    themeMode: 'light',
    subQueuePickerEnabled: true,
    allowGuestOrders: !standard,
    allowJoinWithoutOrdering: true,
    printerIp: '192.168.1.50',
    printerPort: 9100,
    receiptFooter: '',
    monthlyGoalMinor: 215_200,
    createdAtMs: nowMs - 90 * day,
    updatedAtMs: nowMs - 10 * min,
  };

  const categories: CatalogCategory[] = def.categories.map((pair, idx) => ({
    id: `cat-${idx}`,
    operatorId: DEMO_OPERATOR_UID,
    name: pickLabel(pair, locale),
    sortOrder: idx,
    createdAtMs: nowMs - 60 * day,
    updatedAtMs: nowMs - 60 * day,
  }));

  const soldCounts: Record<string, number> = {};
  const items: CatalogItem[] = def.items.map((specItem, idx) => {
    const id = `item-${idx}`;
    soldCounts[id] = specItem.sold;
    return {
      id,
      operatorId: DEMO_OPERATOR_UID,
      categoryId: `cat-${specItem.catIndex}`,
      name: locale === 'ar' ? specItem.ar : specItem.en,
      description: '',
      price: specItem.priceMinor / 100,
      costPrice: specItem.costMinor / 100,
      trackStock: specItem.stock !== null,
      stock: specItem.stock,
      lowStockThreshold: specItem.lowStock,
      isAvailable: true,
      variants: specItem.variants.map((v) => ({
        id: v.id,
        label: locale === 'ar' ? v.ar : v.en,
        price: (specItem.priceMinor + v.addMinor) / 100,
      })),
      imagePath: null,
      foodArt: null,
      sortOrder: idx,
      createdAtMs: nowMs - 60 * day,
      updatedAtMs: nowMs - day,
    };
  });

  const subQueues: SubQueue[] = def.subs.map((pair, idx) => ({
    id: `s${idx}`,
    queueId: DEMO_MAIN_QUEUE_ID,
    operatorId: DEMO_OPERATOR_UID,
    name: pickLabel(pair, locale),
    code: ['JX4N7P', 'CR9T2M', 'TW6H3K'][idx] ?? `SQ${idx}X9`,
    capacity: idx === 2 ? 4 : null,
    manualRelease: idx === 0,
    availability: idx === 2 ? 'full' : 'open',
    effectiveAvailability: idx === 2 ? 'full' : 'open',
    activeCount: idx === 0 ? 2 : idx === 1 ? 2 : 1,
    waitingCount: idx === 0 ? 1 : idx === 1 ? 2 : 1,
    deletedAtMs: null,
    createdAtMs: nowMs - 30 * day,
    updatedAtMs: nowMs - 10 * min,
  }));

  const queues: MainQueue[] = [
    {
      id: DEMO_MAIN_QUEUE_ID,
      operatorId: DEMO_OPERATOR_UID,
      teamId: 't1',
      name: pickLabel(def.queues[0], locale),
      code: 'RB7K42',
      inviteToken: 'demo-inv-q0',
      status: 'open',
      capacity: null,
      version: 12,
      nextTicketSeq: 49,
      nowServingSeq: 42,
      createdAtMs: nowMs - 3 * 3600_000,
      closedAtMs: null,
      waitingCount: 6,
      servingCount: 1,
    },
    {
      id: DEMO_SECOND_QUEUE_ID,
      operatorId: DEMO_OPERATOR_UID,
      teamId: null,
      name: pickLabel(def.queues[1], locale),
      code: 'PB3M9X',
      inviteToken: 'demo-inv-q1',
      status: 'open',
      capacity: null,
      version: 5,
      nextTicketSeq: 9,
      nowServingSeq: 6,
      createdAtMs: nowMs - 2 * 3600_000,
      closedAtMs: null,
      waitingCount: 2,
      servingCount: 1,
    },
  ];

  const makeTicket = (
    queueId: string,
    seq: number,
    personIdx: number,
    status: Ticket['status'],
    agoMin: number,
    lines: Array<[number, number, number?]>,
    subQueueId: string | null,
    extra?: Partial<Ticket>,
  ): Ticket => {
    const orderItems = standard
      ? []
      : lines
          .map(([itemIdx, qty, varIdx]) => {
            const item = items[itemIdx];
            return item ? buildOrderLine(item, qty, varIdx) : null;
          })
          .filter((x): x is TicketOrderItem => x !== null);
    const totalMinor = orderItems.reduce((sum, l) => sum + l.lineTotalMinor, 0);
    return {
      id: `${queueId}-t${seq}`,
      queueId,
      subQueueId,
      ticketSeq: seq,
      eventSeq: 1,
      code: `#${String(seq).padStart(3, '0')}`,
      status,
      guestDeviceId: seq === 44 ? DEMO_GUEST_DEVICE_ID : `demo-guest-dev-${seq}`,
      guestName: personIdx >= 0 ? pickLabel(PEOPLE[personIdx]!, locale) : '',
      locale,
      alarmMode: true,
      calledByIdentity: status === 'called' || status === 'en_route' ? pickLabel(def.caller, locale) : null,
      orderItems,
      orderTotalMinor: totalMinor,
      pendingChange: null,
      sortOrder: seq * 10,
      createdAtMs: nowMs - agoMin * min,
      calledAtMs: status === 'called' || status === 'en_route' ? nowMs - 42_000 : null,
      enRouteAtMs: status === 'en_route' ? nowMs - 15_000 : null,
      completedAtMs: null,
      cancelledAtMs: null,
      ...extra,
    };
  };

  // Big order mirroring s0big(sp) in core.js
  const varIdx = Math.max(0, items.findIndex((x) => x.variants.length > 0));
  const qtys = [3, 6, 2, 4, 1];
  const bigLines: Array<[number, number, number?]> = [
    [varIdx, 2, 0],
    [varIdx, 1, 1],
    ...[0, 1, 2, 3, 4, 5]
      .filter((i) => i !== varIdx)
      .map((i, j): [number, number] => [i, qtys[j] ?? 1]),
  ];

  // Pending change request on ticket 045
  const changeLines: TicketOrderItem[] = standard
    ? []
    : (
        [
          [0, 2],
          [2, 1],
          [1, 1],
          [3, 2],
          [5, 1],
        ] as Array<[number, number]>
      )
        .map(([idx, qty]) => {
          const item = items[idx];
          return item ? buildOrderLine(item, qty) : null;
        })
        .filter((x): x is TicketOrderItem => x !== null);

  const tickets: Ticket[] = [
    makeTicket(DEMO_MAIN_QUEUE_ID, 42, 0, 'called', 20, [[0, 2], [2, 1]], 's0'),
    makeTicket(DEMO_MAIN_QUEUE_ID, 43, 1, 'waiting', 16, [[1, 1], [2, 1]], 's1'),
    makeTicket(DEMO_MAIN_QUEUE_ID, 44, 2, 'waiting', 12, [[3, 1], [4, 1], [5, 1]], 's0'),
    makeTicket(
      DEMO_MAIN_QUEUE_ID,
      45,
      3,
      'waiting',
      8,
      [[0, 1], [2, 1], [4, 1]],
      's1',
      standard
        ? {}
        : {
            pendingChange: {
              items: changeLines,
              totalMinor: changeLines.reduce((sum, l) => sum + l.lineTotalMinor, 0),
              submittedAtMs: nowMs - 2 * min,
            },
          },
    ),
    makeTicket(DEMO_MAIN_QUEUE_ID, 46, -1, 'waiting', 5, [[5, 2]], null),
    makeTicket(DEMO_MAIN_QUEUE_ID, 47, 4, 'waiting', 3, bigLines, 's2'),
    makeTicket(DEMO_MAIN_QUEUE_ID, 48, 11, 'waiting', 1, [], null),
    // Secondary queue
    makeTicket(DEMO_SECOND_QUEUE_ID, 6, 6, 'called', 8, [[2, 3]], null),
    makeTicket(DEMO_SECOND_QUEUE_ID, 7, 7, 'waiting', 5, [[3, 1], [0, 1]], null),
    makeTicket(DEMO_SECOND_QUEUE_ID, 8, 8, 'waiting', 2, [[4, 1]], null),
  ];

  const bans: QueueBanRecord[] = [
    {
      queueId: DEMO_MAIN_QUEUE_ID,
      guestDeviceId: 'a91f-77c2',
      deviceTag: 'a91f-77c2',
      guestName: '',
      ticketCode: '031',
      reason: locale === 'ar' ? 'طلبات وهمية متكررة' : 'Repeated fake orders',
      bannedByUid: DEMO_OPERATOR_UID,
      bannedAtMs: new Date(new Date(nowMs).getFullYear(), 11, 28, 19, 40).getTime(),
      subQueueId: null,
    },
    {
      queueId: DEMO_MAIN_QUEUE_ID,
      guestDeviceId: 'c03e-11b8',
      deviceTag: 'c03e-11b8',
      guestName: pickLabel(PEOPLE[10]!, locale),
      ticketCode: '017',
      reason: '',
      bannedByUid: DEMO_OPERATOR_UID,
      bannedAtMs: new Date(new Date(nowMs).getFullYear(), 11, 24, 13, 5).getTime(),
      subQueueId: 's0',
      subQueueName: pickLabel(def.subs[0], locale),
    },
  ];

  const archivedQueues: ArchivedQueue[] = [
    {
      id: 'aq-QM2X8D',
      operatorId: DEMO_OPERATOR_UID,
      teamId: 't1',
      name: pickLabel(def.queues[0], locale),
      code: 'QM2X8D',
      status: 'closed',
      capacity: null,
      nextTicketSeq: 67,
      nowServingSeq: 66,
      servedCount: 61,
      cancelledCount: 5,
      issuedCount: 66,
      revenueTotalMinor: 126_400,
      createdAtMs: nowMs - day - 15 * 3600_000,
      closedAtMs: nowMs - day,
    },
    {
      id: 'aq-LK5T9R',
      operatorId: DEMO_OPERATOR_UID,
      teamId: null,
      name: pickLabel(def.queues[1], locale),
      code: 'LK5T9R',
      status: 'closed',
      capacity: 40,
      nextTicketSeq: 26,
      nowServingSeq: 25,
      servedCount: 23,
      cancelledCount: 2,
      issuedCount: 25,
      revenueTotalMinor: 54_800,
      createdAtMs: nowMs - day - 12 * 3600_000,
      closedAtMs: nowMs - day - 2 * 3600_000,
    },
    {
      id: 'aq-WD8N3F',
      operatorId: DEMO_OPERATOR_UID,
      teamId: 't1',
      name: pickLabel(def.queues[0], locale),
      code: 'WD8N3F',
      status: 'closed',
      capacity: null,
      nextTicketSeq: 60,
      nowServingSeq: 59,
      servedCount: 54,
      cancelledCount: 5,
      issuedCount: 59,
      revenueTotalMinor: 98_200,
      createdAtMs: nowMs - 2 * day - 15 * 3600_000,
      closedAtMs: nowMs - 2 * day,
    },
  ];

  const makeArchTicket = (
    seq: number,
    personIdx: number,
    status: 'completed' | 'cancelled',
    offsetMin: number,
    lines: Array<[number, number]>,
  ): ArchivedTicket => {
    const orderItems = standard
      ? []
      : lines
          .map(([itemIdx, qty]) => {
            const item = items[itemIdx];
            return item ? buildOrderLine(item, qty) : null;
          })
          .filter((x): x is TicketOrderItem => x !== null);
    return {
      id: `arch-t${seq}`,
      queueId: 'aq-QM2X8D',
      queueName: pickLabel(def.queues[0], locale),
      queueCode: 'QM2X8D',
      subQueueId: 's0',
      subQueueName: pickLabel(def.subs[0], locale),
      ticketSeq: seq,
      code: `#${String(seq).padStart(3, '0')}`,
      status,
      guestName: pickLabel(PEOPLE[personIdx]!, locale),
      calledByIdentity: pickLabel(def.caller, locale),
      orderItems,
      orderTotalMinor: orderItems.reduce((sum, l) => sum + l.lineTotalMinor, 0),
      createdAtMs: nowMs - (offsetMin + 15) * min,
      calledAtMs: nowMs - (offsetMin + 5) * min,
      enRouteAtMs: status === 'completed' ? nowMs - (offsetMin + 2) * min : null,
      completedAtMs: status === 'completed' ? nowMs - offsetMin * min : null,
      cancelledAtMs: status === 'cancelled' ? nowMs - offsetMin * min : null,
    };
  };

  const archivedTickets: ArchivedTicket[] = [
    makeArchTicket(41, 9, 'completed', 25, [[0, 1]]),
    makeArchTicket(40, 10, 'completed', 30, [[1, 2]]),
    makeArchTicket(39, 11, 'completed', 38, [[2, 1], [0, 1]]),
    makeArchTicket(38, 7, 'cancelled', 46, [[4, 1]]),
    makeArchTicket(37, 8, 'completed', 54, [[3, 2], [5, 1]]),
  ];

  const teams: Team[] = [
    {
      id: 't1',
      ownerUid: DEMO_OPERATOR_UID,
      name: pickLabel(def.teamName, locale),
      description: pickLabel(
        ['يدير الطابور من الافتتاح حتى الظهر', 'Runs the line from opening to noon'],
        locale,
      ),
      logoKey: 'store',
      role: 'owner',
      ownerName: pickLabel(PEOPLE[3]!, locale),
      memberCount: 3,
      activeQueue: queues[0]!,
      createdAtMs: nowMs - 270 * day,
      updatedAtMs: nowMs - day,
    },
    {
      id: 't2',
      ownerUid: 'demo-other-owner',
      name: pickLabel(['فريق نهاية الأسبوع', 'Weekend team'], locale),
      description: pickLabel(['الجمعة والسبت', 'Friday and Saturday'], locale),
      logoKey: 'clock',
      role: 'member',
      ownerName: pickLabel(PEOPLE[8]!, locale),
      memberCount: 2,
      activeQueue: null,
      createdAtMs: nowMs - 360 * day,
      updatedAtMs: nowMs - 2 * day,
    },
  ];

  const monthsAgoMs = (baseMs: number, months: number): number => {
    const d = new Date(baseMs);
    d.setDate(15);
    d.setMonth(d.getMonth() - months);
    return d.getTime();
  };

  const teamMembers: Record<string, TeamMember[]> = {
    t1: [
      {
        teamId: 't1',
        memberUid: DEMO_OPERATOR_UID,
        email: 'owner@store.co',
        displayName: pickLabel(PEOPLE[3]!, locale),
        callerIdentity: pickLabel(def.caller, locale),
        role: 'owner',
        joinedAtMs: monthsAgoMs(nowMs, 9),
      },
      {
        teamId: 't1',
        memberUid: 'member-1',
        email: 'reem@store.co',
        displayName: pickLabel(PEOPLE[4]!, locale),
        callerIdentity: pickLabel(def.subs[1], locale),
        role: 'member',
        permissions: { ...DEFAULT_TEAM_MEMBER_PERMISSIONS },
        joinedAtMs: monthsAgoMs(nowMs, 7),
      },
      {
        teamId: 't1',
        memberUid: 'member-2',
        email: 'sami@store.co',
        displayName: pickLabel(PEOPLE[1]!, locale),
        callerIdentity: '',
        role: 'member',
        permissions: { ...DEFAULT_TEAM_MEMBER_PERMISSIONS },
        joinedAtMs: monthsAgoMs(nowMs, 1),
      },
    ],
    t2: [
      {
        teamId: 't2',
        memberUid: 'demo-other-owner',
        email: 'sara@store.co',
        displayName: pickLabel(PEOPLE[8]!, locale),
        callerIdentity: '',
        role: 'owner',
        joinedAtMs: monthsAgoMs(nowMs, 12),
      },
      {
        teamId: 't2',
        memberUid: DEMO_OPERATOR_UID,
        email: 'owner@store.co',
        displayName: pickLabel(PEOPLE[3]!, locale),
        callerIdentity: '',
        role: 'member',
        joinedAtMs: monthsAgoMs(nowMs, 4),
      },
    ],
  };

  const teamInvitations: TeamInvitation[] = [
    {
      id: 'inv-out-1',
      teamId: 't1',
      teamName: teams[0]!.name,
      inviterUid: DEMO_OPERATOR_UID,
      inviteeEmail: 'name@store.co',
      role: 'member',
      status: 'pending',
      createdAtMs: nowMs - day,
      respondedAtMs: null,
    },
    {
      id: 'inv-in-1',
      teamId: 'team-waterfront',
      teamName: pickLabel(['فرع الواجهة', 'Waterfront branch'], locale),
      teamDescription: '',
      teamLogoKey: 'users',
      ownerName: pickLabel(PEOPLE[9]!, locale),
      memberCount: 6,
      activeQueueCode: 'WF2K8N',
      inviterUid: 'uid-huda',
      inviteeEmail: 'owner@store.co',
      role: 'member',
      status: 'pending',
      createdAtMs: nowMs - 2 * day,
      respondedAtMs: null,
    },
  ];

  const customCategories: CustomBurdenCategory[] = [
    {
      id: 'ccat-0',
      operatorId: DEMO_OPERATOR_UID,
      name: pickLabel(['التغليف', 'Packaging'], locale),
      createdAtMs: nowMs - 15 * day,
    },
  ];

  // Shortly after midnight "three hours ago" is yesterday: keep the demo ledger inside today.
  const dayStartMs = new Date(nowMs).setHours(0, 0, 0, 0);
  const earlierToday = (hours: number) =>
    Math.max(dayStartMs + (24 - hours) * 1000, nowMs - hours * 3600_000);

  const burdens: BurdenEntry[] = [
    {
      id: 'b-rent',
      operatorId: DEMO_OPERATOR_UID,
      kind: 'operational',
      categoryKey: 'rent',
      title: pickLabel(['إيجار ديسمبر', 'December rent'], locale),
      amountMinor: 7_500,
      quantity: null,
      unitPriceMinor: null,
      catalogItemId: null,
      isFixedMonthly: true,
      incurredAtMs: earlierToday(2),
      note: '',
      presetId: 'pre-rent',
      createdAtMs: earlierToday(2),
    },
    {
      id: 'b-stock',
      operatorId: DEMO_OPERATOR_UID,
      kind: 'stock_purchase',
      categoryKey: 'supplies',
      title: items[0]?.name ?? 'Stock',
      amountMinor: 9_600,
      quantity: 12,
      unitPriceMinor: 800,
      catalogItemId: items[0]?.id ?? null,
      isFixedMonthly: false,
      incurredAtMs: earlierToday(3),
      note: '',
      presetId: null,
      createdAtMs: earlierToday(3),
    },
    {
      id: 'b-staff',
      operatorId: DEMO_OPERATOR_UID,
      kind: 'operational',
      categoryKey: 'staff',
      title: pickLabel(['رواتب اليوم', 'Daily wages'], locale),
      amountMinor: 5_900,
      quantity: null,
      unitPriceMinor: null,
      catalogItemId: null,
      isFixedMonthly: false,
      incurredAtMs: earlierToday(4),
      note: '',
      presetId: null,
      createdAtMs: earlierToday(4),
    },
    {
      id: 'b-util',
      operatorId: DEMO_OPERATOR_UID,
      kind: 'operational',
      categoryKey: 'utilities',
      title: pickLabel(['الكهرباء', 'Electricity'], locale),
      amountMinor: 2_700,
      quantity: null,
      unitPriceMinor: null,
      catalogItemId: null,
      isFixedMonthly: false,
      incurredAtMs: earlierToday(5),
      note: '',
      presetId: null,
      createdAtMs: earlierToday(5),
    },
    {
      id: 'b-sup',
      operatorId: DEMO_OPERATOR_UID,
      kind: 'operational',
      categoryKey: 'supplies',
      title: pickLabel(['أكياس وعلب', 'Bags and boxes'], locale),
      amountMinor: 1_700,
      quantity: null,
      unitPriceMinor: null,
      catalogItemId: null,
      isFixedMonthly: false,
      incurredAtMs: earlierToday(6),
      note: '',
      presetId: 'pre-sup',
      createdAtMs: earlierToday(6),
    },
  ];

  const presets: BurdenPresetRecord[] = [
    {
      id: 'pre-rent',
      operatorId: DEMO_OPERATOR_UID,
      kind: 'operational',
      categoryKey: 'rent',
      title: pickLabel(['إيجار', 'Rent'], locale),
      amountMinor: 450_000,
      quantity: null,
      unitPriceMinor: null,
      catalogItemId: null,
      isFixedMonthly: true,
      dueDay: 1,
      lastConfirmedMonth: null,
      lastDismissedMonth: null,
      note: '',
      createdAtMs: nowMs - 60 * day,
      updatedAtMs: nowMs - 60 * day,
    },
    {
      id: 'pre-sup',
      operatorId: DEMO_OPERATOR_UID,
      kind: 'operational',
      categoryKey: 'supplies',
      title: pickLabel(['أكياس وعلب', 'Bags and boxes'], locale),
      amountMinor: 24_000,
      quantity: null,
      unitPriceMinor: null,
      catalogItemId: null,
      isFixedMonthly: false,
      dueDay: null,
      lastConfirmedMonth: null,
      lastDismissedMonth: null,
      note: '',
      createdAtMs: nowMs - 30 * day,
      updatedAtMs: nowMs - 30 * day,
    },
    {
      id: 'pre-del',
      operatorId: DEMO_OPERATOR_UID,
      kind: 'operational',
      categoryKey: 'transport',
      title: pickLabel(['توصيل', 'Delivery'], locale),
      amountMinor: 9_000,
      quantity: null,
      unitPriceMinor: null,
      catalogItemId: null,
      isFixedMonthly: false,
      dueDay: null,
      lastConfirmedMonth: null,
      lastDismissedMonth: null,
      note: '',
      createdAtMs: nowMs - 30 * day,
      updatedAtMs: nowMs - 30 * day,
    },
  ];

  return {
    spec,
    locale,
    standard,
    store,
    queues,
    subQueues,
    tickets,
    bans,
    categories,
    items,
    soldCounts,
    teams,
    teamMembers,
    teamInvitations,
    burdens,
    customCategories,
    presets,
    archivedQueues,
    archivedTickets,
    activeGuestTicketId: `${DEMO_MAIN_QUEUE_ID}-t44`,
    lastGuestTicketId: null,
    nowBaseMs: nowMs,
  };
}

/**
 * Extra guest tickets (other shops) matching `S.gp` in `docs/app-redesign/full-source/core.js`.
 * Stored separately from `world.state.tickets` so operator queues and counts are unaffected.
 */
export function createExtraGuestPassStates(
  spec: DemoSpec,
  locale: LocaleCode,
  _standard: boolean,
  nowMs = Date.now(),
): GuestTicketStateResponse[] {
  const sp1: DemoSpec = spec === 'clinic' ? 'cafe' : 'clinic';
  const sp2: DemoSpec = spec === 'salon' ? 'retail' : 'salon';
  const meta1 = DEMO_BUSINESS_SPECS[sp1];
  const meta2 = DEMO_BUSINESS_SPECS[sp2];
  // Other shops in the guest's ticket list keep their own shop photo look (matching `S.gp` in core.js).
  const mode = 'product_menu' as const;

  const makeExtra = (
    idx: number,
    sp: DemoSpec,
    meta: (typeof DEMO_BUSINESS_SPECS)[DemoSpec],
    seq: number,
    status: 'waiting' | 'completed',
    aheadCount: number,
  ): GuestTicketStateResponse => {
    const code = `#${String(seq).padStart(3, '0')}`;
    const storeId = `demo-ext-store-${sp}`;
    const queueId = `demo-ext-q-${sp}`;
    const ticketId = `demo-ext-t-${sp}-${seq}`;
    return {
      ticket: {
        id: ticketId,
        queueId,
        subQueueId: null,
        ticketSeq: seq,
        code,
        guestName: '',
        locale,
        status,
        sortOrder: idx === 0 ? 1 : 2,
        createdAtMs: nowMs - (idx === 0 ? 14 : 95) * 60_000,
        calledAtMs: status === 'completed' ? nowMs - 80 * 60_000 : null,
        enRouteAtMs: null,
        completedAtMs: status === 'completed' ? nowMs - 70 * 60_000 : null,
        cancelledAtMs: null,
        calledByIdentity: null,
        orderItems: [],
        orderTotalMinor: 0,
        pendingChange: null,
        eventSeq: 1,
      },
      queue: {
        id: queueId,
        name: pickLabel(meta.queues[0], locale),
        code: idx === 0 ? 'CLN012' : 'SLN073',
        status: 'open',
        capacity: 50,
        nowServingSeq: Math.max(1, seq - aheadCount - 1),
        version: 1,
        createdAtMs: nowMs - 86_400_000,
        subQueuePickerEnabled: false,
      },
      store: {
        id: storeId,
        displayName: pickLabel(meta.name, locale),
        specialty: meta.specialty,
        currency: 'SAR',
        queueMode: mode,
        allowGuestOrders: mode === 'product_menu',
        allowJoinWithoutOrdering: true,
        subQueuePickerEnabled: false,
        locale,
        openingHours: '',
      },
      subQueue: null,
      availableSubQueues: [],
      subQueuePickerEnabled: false,
      aheadCount,
      ticketToken: `demo-tok-${ticketId}`,
      reopened: false,
    };
  };

  return [
    makeExtra(0, sp1, meta1, 12, 'waiting', 4),
    makeExtra(1, sp2, meta2, 73, 'completed', 0),
  ];
}
