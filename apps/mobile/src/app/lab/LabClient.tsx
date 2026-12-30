'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Drawer,
  DrawerEdgeTrigger,
  HoldButton,
  PageStack,
  Sheet,
  Stage,
  SwipeRow,
  ThumbStrip,
  useFlip,
  useStageController,
  type StackPageEntry,
  type SurfaceKey,
} from '@/v3/motion';
import {
  Button,
  Chips,
  CountUp,
  Cut,
  Digits,
  Empty,
  Field,
  Header,
  Icon,
  IconButton,
  Page,
  Pill,
  PlusMenu,
  PullRefresh,
  Row,
  Section,
  Segmented,
  Skeleton,
  Stepper,
  TabBar,
  ToastHost,
  Toggle,
  type PlusMenuAction,
  type ToastItem,
} from '@/v3/ui';

type LabTab = 'stage' | 'list' | 'kit';
type LabTheme = 'clay' | 'forest' | 'ocean' | 'lavender' | 'rose' | 'graphite';

interface GuestItem {
  n: number;
  arName: string;
  enName: string;
  arOrder: string;
  enOrder: string;
  colorKey: SurfaceKey;
  ago: number;
  total: number;
  status: 'called' | 'wait' | 'way';
  textureUrl: string;
  picSrc: string;
}

function makeTexture(a: string, b: string, c: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${a}"/><stop offset="55%" stop-color="${b}"/><stop offset="100%" stop-color="${c}"/></linearGradient></defs><rect width="320" height="320" fill="url(#g)"/><circle cx="90" cy="110" r="88" fill="${c}" opacity="0.55"/><circle cx="240" cy="210" r="102" fill="${a}" opacity="0.5"/><circle cx="195" cy="95" r="56" fill="#fff" opacity="0.18"/></svg>`;
  if (typeof btoa === 'function') {
    return `data:image/svg+xml;base64,${btoa(svg)}`;
  }
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const LAB_GUESTS: GuestItem[] = [
  {
    n: 42,
    arName: 'نورة القحطاني',
    enName: 'Nora Al-Qahtani',
    arOrder: '2× لاتيه مثلج، كرواسون لوز',
    enOrder: '2x Iced Latte, Almond Croissant',
    colorKey: 'a',
    ago: 4,
    total: 46,
    status: 'called',
    textureUrl: makeTexture('#6e3a16', '#c9823c', '#2a1608'),
    picSrc: '/assets/onboarding/onboarding_1.png',
  },
  {
    n: 43,
    arName: 'خالد السبيعي',
    enName: 'Khalid Al-Subaie',
    arOrder: 'فلات وايت، كوكيز شوكولاتة',
    enOrder: 'Flat White, Chocolate Cookie',
    colorKey: 'b',
    ago: 7,
    total: 29,
    status: 'way',
    textureUrl: makeTexture('#7e1637', '#d83c6c', '#3a0e1b'),
    picSrc: '/assets/onboarding/onboarding_2.png',
  },
  {
    n: 44,
    arName: 'سارة الدوسري',
    enName: 'Sara Al-Dosari',
    arOrder: 'ماتشا بارد، تشيزكيك توت',
    enOrder: 'Iced Matcha, Berry Cheesecake',
    colorKey: 'c',
    ago: 11,
    total: 52,
    status: 'wait',
    textureUrl: makeTexture('#f6b47e', '#ffe9cf', '#d16b47'),
    picSrc: '/assets/onboarding/onboarding_3.png',
  },
  {
    n: 45,
    arName: 'فيصل الحربي',
    enName: 'Faisal Al-Harbi',
    arOrder: 'سبانش لاتيه، قهوة اليوم',
    enOrder: 'Spanish Latte, Drip Coffee',
    colorKey: 'd',
    ago: 13,
    total: 34,
    status: 'wait',
    textureUrl: makeTexture('#3a1004', '#9e2e10', '#1c0802'),
    picSrc: '/assets/onboarding/onboarding_4.png',
  },
  {
    n: 46,
    arName: 'ضيف',
    enName: 'Guest',
    arOrder: '2× كابتشينو',
    enOrder: '2x Cappuccino',
    colorKey: 'e',
    ago: 15,
    total: 32,
    status: 'wait',
    textureUrl: makeTexture('#0f2e19', '#257042', '#091f10'),
    picSrc: '/assets/onboarding/onboarding_1.png',
  },
  {
    n: 47,
    arName: 'منى الشهري',
    enName: 'Mona Al-Shehri',
    arOrder: 'V60 إثيوبي، تارت فواكه',
    enOrder: 'Ethiopian V60, Fruit Tart',
    colorKey: 'f',
    ago: 18,
    total: 61,
    status: 'wait',
    textureUrl: makeTexture('#ffde82', '#ffffff', '#8fa8ff'),
    picSrc: '/assets/onboarding/onboarding_2.png',
  },
  {
    n: 48,
    arName: 'عمر الغامدي',
    enName: 'Omar Al-Ghamdi',
    arOrder: 'أمريكانو بارد، بان كيك',
    enOrder: 'Iced Americano, Pancakes',
    colorKey: 'g',
    ago: 21,
    total: 41,
    status: 'wait',
    textureUrl: makeTexture('#6e2508', '#a34700', '#2e0d02'),
    picSrc: '/assets/onboarding/onboarding_3.png',
  },
];

const pad = (n: number) => String(n).padStart(3, '0');

export default function LabClient() {
  const [lang, setLang] = useState<'ar' | 'en'>('ar');
  const [dark, setDark] = useState(false);
  const [theme, setTheme] = useState<LabTheme>('clay');
  const [tab, setTab] = useState<LabTab>('stage');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
  const [queueChip, setQueueChip] = useState('main');
  const [guests, setGuests] = useState<GuestItem[]>(LAB_GUESTS);
  const [removedStack, setRemovedStack] = useState<GuestItem[]>([]);
  const [toast, setToast] = useState<ToastItem | null>(null);
  const [stackDepth, setStackDepth] = useState(1);
  const [detailGuest, setDetailGuest] = useState<GuestItem>(LAB_GUESTS[0]!);
  const [toggleOn, setToggleOn] = useState(true);
  const [segVal, setSegVal] = useState<'a4' | 'a5' | 'tt'>('a4');
  const [fieldVal, setFieldVal] = useState('');
  const [stepVal, setStepVal] = useState(2);
  const [money, setMoney] = useState(1264);
  const [showSkel, setShowSkel] = useState(false);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);

  const stageSurfaceRef = useRef<HTMLDivElement | null>(null);
  const listWrapRef = useRef<HTMLDivElement | null>(null);

  // Sync optional query parameters for direct testing & screenshots
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    const l = sp.get('lang');
    if (l === 'ar' || l === 'en') setLang(l);
    const d = sp.get('dark');
    if (d === '1' || d === 'true') setDark(true);
    if (d === '0' || d === 'false') setDark(false);
    const v = sp.get('view');
    if (v === 'stage' || v === 'list' || v === 'kit') setTab(v);
    const th = sp.get('theme');
    if (th && ['clay', 'forest', 'ocean', 'lavender', 'rose', 'graphite'].includes(th)) {
      setTheme(th as LabTheme);
    }
    if (sp.get('sheet') === '1') setSheetOpen(true);
    if (sp.get('drawer') === '1') setDrawerOpen(true);
    if (sp.get('detail') === '1') setStackDepth(2);
  }, []);

  const isAr = lang === 'ar';
  const dir = isAr ? 'rtl' : 'ltr';
  const cur = isAr ? 'ر.س' : 'SAR';

  const stageController = useStageController({
    count: guests.length,
    initialIndex: 0,
    onIndexChange: setActiveSlideIdx,
  });

  useFlip(listWrapRef, guests.map((g) => g.n).join(','), 360);

  const pushToast = (item: Omit<ToastItem, 'id'>) => {
    setToast({ id: `${Date.now()}-${Math.random()}`, ...item });
  };

  const removeGuest = (n: number) => {
    const found = guests.find((g) => g.n === n);
    if (!found) return;
    setRemovedStack((prev) => [found, ...prev]);
    setGuests((prev) => prev.filter((g) => g.n !== n));
    pushToast({
      message: isAr ? `تم حذف ${pad(n)}` : `Removed ${pad(n)}`,
      undoLabel: isAr ? 'تراجع' : 'Undo',
      onUndo: () => {
        setGuests((prev) => {
          if (prev.some((g) => g.n === found.n)) return prev;
          return [...prev, found].sort((a, b) => a.n - b.n);
        });
        setRemovedStack((prev) => prev.filter((g) => g.n !== found.n));
      },
    });
  };

  const callGuest = (n: number) => {
    pushToast({
      message: isAr ? `تم النداء على ${pad(n)}` : `Called ${pad(n)}`,
    });
  };

  const slides = useMemo(
    () =>
      guests.map((g, idx) => ({
        key: g.n,
        colorKey: g.colorKey,
        render: () => (
          <>
            <Digits
              value={pad(g.n)}
              variant="gh"
              textureUrl={g.textureUrl}
              rolling={false}
              sharedId={`num-${g.n}`}
            />
            <button
              type="button"
              className="tap"
              aria-label={isAr ? `فتح طلب ${pad(g.n)}` : `Open order ${pad(g.n)}`}
              onClick={() => {
                setDetailGuest(g);
                setStackDepth(2);
              }}
            />
            <div className="pr n1">
              <Cut src={g.picSrc} sharedId={`pic-${g.n}`} />
            </div>
            <div className="lbt">
              {idx === 0
                ? isAr
                  ? 'قيد التقديم الآن'
                  : 'Serving now'
                : isAr
                  ? 'التالي في الدور'
                  : 'Up next'}
            </div>
            <div className="tx">
              <h2>{isAr ? g.arName : g.enName}</h2>
              <p>{isAr ? g.arOrder : g.enOrder}</p>
              <div className="mt">
                <Pill
                  variant={g.status === 'way' ? 'act' : 'default'}
                  icon={g.status === 'way' ? 'check' : 'clock'}
                >
                  {g.status === 'way'
                    ? isAr
                      ? 'في الطريق'
                      : 'On the way'
                    : isAr
                      ? `${g.ago} دقائق`
                      : `${g.ago} min`}
                </Pill>
              </div>
              <div className="cta">
                {idx === 0 ? (
                  <>
                    <HoldButton
                      label={isAr ? 'تسليم' : 'Deliver'}
                      hint={isAr ? 'اضغط مطولاً' : 'Press & hold'}
                      endSlot={<CountUp value={g.total} currency={cur} />}
                      onConfirm={() => {
                        setMoney((m) => m + g.total);
                        pushToast({
                          message: isAr ? `تم تسليم ${pad(g.n)}` : `Delivered ${pad(g.n)}`,
                        });
                      }}
                    />
                    <button
                      type="button"
                      className="rg"
                      aria-label={isAr ? 'إعادة النداء' : 'Ring again'}
                      onClick={() => callGuest(g.n)}
                    >
                      <Icon name="bell" />
                    </button>
                  </>
                ) : (
                  <>
                    <Button
                      variant="p"
                      icon="bell"
                      onClick={() => callGuest(g.n)}
                    >
                      {isAr ? `نداء ${pad(g.n)}` : `Call ${pad(g.n)}`}
                    </Button>
                    <button
                      type="button"
                      className="rg"
                      aria-label={isAr ? 'خيارات التذكرة' : 'Ticket options'}
                      onClick={() => {
                        setDetailGuest(g);
                        setSheetOpen(true);
                      }}
                    >
                      <Icon name="more" />
                    </button>
                  </>
                )}
              </div>
            </div>
          </>
        ),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [guests, isAr, cur],
  );

  const thumbItems = useMemo(
    () =>
      guests.map((g) => ({
        key: g.n,
        label: String(g.n),
        ariaLabel: `${pad(g.n)} ${isAr ? g.arName : g.enName}`,
        image: <Cut src={g.picSrc} />,
      })),
    [guests, isAr],
  );

  const plusActions: PlusMenuAction[] = [
    {
      id: 'lang',
      label: isAr ? 'English (LTR)' : 'العربية (RTL)',
      icon: 'globe',
      colorKey: 'f',
      onSelect: () => setLang((l) => (l === 'ar' ? 'en' : 'ar')),
    },
    {
      id: 'dark',
      label: dark ? (isAr ? 'وضع فاتح' : 'Light mode') : isAr ? 'وضع داكن' : 'Dark mode',
      icon: 'moon',
      colorKey: 'c',
      onSelect: () => setDark((d) => !d),
    },
    {
      id: 'sheet',
      label: isAr ? 'فتح اللوحة السفلية' : 'Open Sheet',
      icon: 'list',
      colorKey: 'b',
      onSelect: () => setSheetOpen(true),
    },
    {
      id: 'reset',
      label: isAr ? 'إعادة ضبط الضيوف' : 'Reset Guests',
      icon: 'ref',
      colorKey: 'e',
      onSelect: () => {
        setGuests(LAB_GUESTS);
        setRemovedStack([]);
        stageController.springTo(0);
      },
    },
  ];

  const tabBarNode = (
    <TabBar
      ariaLabel={isAr ? 'التنقل الرئيسي' : 'Primary navigation'}
      activeId={tab}
      onSelect={(id) => setTab(id as LabTab)}
      items={[
        { id: 'stage', label: isAr ? 'المسرح' : 'Stage', icon: 'home' },
        { id: 'list', label: isAr ? 'القائمة' : 'List', icon: 'list' },
        { id: 'kit', label: isAr ? 'الأدوات' : 'Kit', icon: 'store' },
      ]}
      actionButton={
        <PlusMenu
          open={plusOpen}
          onOpenChange={setPlusOpen}
          actions={plusActions}
          buttonAriaLabel={isAr ? 'إجراءات سريعة' : 'Quick actions'}
          menuAriaLabel={isAr ? 'إجراءات سريعة' : 'Quick actions'}
          closeAriaLabel={isAr ? 'إغلاق' : 'Close'}
        />
      }
    />
  );

  const rootView = () => {
    if (tab === 'stage') {
      const current = guests[activeSlideIdx] ?? guests[0];
      return (
        <div
          ref={stageSurfaceRef}
          className={`vw st0 v3-stage-surface k-${current?.colorKey ?? 'a'}`}
        >
          <div className="stg" />
          <Header
            left={
              <IconButton
                icon="menu"
                ariaLabel={isAr ? 'القائمة' : 'Menu'}
                onClick={() => setDrawerOpen(true)}
              />
            }
            title={isAr ? 'مقهى قَلَرت' : 'Qalart Cafe'}
            subtitle={isAr ? 'مفتوح · RB7K42' : 'Open · RB7K42'}
            right={
              <>
                <IconButton
                  icon={dark ? 'moon' : 'globe'}
                  ariaLabel={isAr ? 'تبديل اللغة' : 'Switch language'}
                  onClick={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
                />
                <IconButton
                  icon="qr"
                  ariaLabel={isAr ? 'رمز QR' : 'QR code'}
                  onClick={() => setSheetOpen(true)}
                />
              </>
            }
          />
          <div className="qch">
            <Chips
              activeId={queueChip}
              onChange={setQueueChip}
              ariaLabel={isAr ? 'الطوابير' : 'Queues'}
              items={[
                {
                  id: 'main',
                  label: isAr ? 'الطابور الرئيسي' : 'Main queue',
                  count: guests.length,
                },
                {
                  id: 'vip',
                  label: isAr ? 'الطلبات السريعة' : 'Express',
                  count: 3,
                },
              ]}
            />
          </div>
          {guests.length > 0 ? (
            <>
              <Stage
                slides={slides}
                controller={stageController}
                surfaceRef={stageSurfaceRef}
                ariaLabel={isAr ? 'الضيوف في الطابور' : 'Guests in queue'}
              />
              <ThumbStrip
                items={thumbItems}
                controller={stageController}
                ariaLabel={isAr ? 'شريط الأرقام' : 'Ticket strip'}
                onHold={(idx) => {
                  const g = guests[idx];
                  if (g) {
                    setDetailGuest(g);
                    setSheetOpen(true);
                  }
                }}
              />
            </>
          ) : (
            <Empty
              title={isAr ? 'لا يوجد ضيوف' : 'No guests waiting'}
              body={isAr ? 'اضغط لإعادة الضيوف التجريبيين.' : 'Tap to restore sample guests.'}
              action={
                <Button onClick={() => setGuests(LAB_GUESTS)}>
                  {isAr ? 'إعادة الضبط' : 'Reset'}
                </Button>
              }
            />
          )}
          <DrawerEdgeTrigger onOpen={() => setDrawerOpen(true)} />
          {tabBarNode}
        </div>
      );
    }

    if (tab === 'list') {
      return (
        <div className="vw lsv k-t">
          <Header
            left={
              <IconButton
                icon="menu"
                ariaLabel={isAr ? 'القائمة' : 'Menu'}
                onClick={() => setDrawerOpen(true)}
              />
            }
            title={isAr ? 'قائمة الانتظار' : 'Queue List'}
            subtitle={isAr ? `${guests.length} في الانتظار` : `${guests.length} waiting`}
            right={
              <IconButton
                icon="ref"
                ariaLabel={isAr ? 'تحديث' : 'Refresh'}
                onClick={() => setShowSkel((s) => !s)}
              />
            }
          />
          <div style={{ position: 'absolute', inset: 'calc(var(--sa-top) + 58px) 0 0' }}>
            <PullRefresh
              ariaLabel={isAr ? 'سحب للتحديث' : 'Pull to refresh'}
              onRefresh={async () => {
                await new Promise((r) => window.setTimeout(r, 700));
                pushToast({
                  message: isAr ? 'تم التحديث' : 'Refreshed',
                });
              }}
            >
              <div
                ref={listWrapRef}
                className="scroll"
                style={{ height: '100%', paddingBottom: '120px' }}
              >
                {showSkel ? (
                  <div style={{ padding: '16px' }}>
                    <Skeleton lines={5} />
                  </div>
                ) : guests.length === 0 ? (
                  <Empty
                    title={isAr ? 'القائمة فارغة' : 'List is empty'}
                    body={isAr ? `تم حذف ${removedStack.length}` : `Removed ${removedStack.length}`}
                    action={
                      <Button onClick={() => setGuests(LAB_GUESTS)}>
                        {isAr ? 'إعادة الكل' : 'Restore all'}
                      </Button>
                    }
                  />
                ) : (
                  guests.map((g) => (
                    <SwipeRow
                      key={g.n}
                      flipKey={`row-${g.n}`}
                      colorKey={g.colorKey}
                      callLabel={isAr ? 'نداء' : 'Call'}
                      removeLabel={isAr ? 'حذف' : 'Remove'}
                      callIcon={<Icon name="bell" />}
                      removeIcon={<Icon name="trash" />}
                      onCall={() => callGuest(g.n)}
                      onRemove={() => removeGuest(g.n)}
                      onTap={() => {
                        setDetailGuest(g);
                        setStackDepth(2);
                      }}
                    >
                      <div className="str">
                        <div className="sti">
                          <h3>{isAr ? g.arName : g.enName}</h3>
                          <p>{isAr ? g.arOrder : g.enOrder}</p>
                          <span className="stm">
                            <b>{isAr ? `${g.ago} د` : `${g.ago}m`}</b>
                            <i>{g.total} {cur}</i>
                          </span>
                        </div>
                        <Digits
                          value={pad(g.n)}
                          variant="dg"
                          textureUrl={g.textureUrl}
                          rolling={false}
                        />
                      </div>
                    </SwipeRow>
                  ))
                )}
              </div>
            </PullRefresh>
          </div>
          {tabBarNode}
        </div>
      );
    }

    return (
      <Page
        colorKey="t"
        title={isAr ? 'مكتبة الأدوات' : 'UI Kit Lab'}
        subtitle={isAr ? 'جرّب كل عنصر وحركة بيدك' : 'Try every primitive & gesture by hand'}
        right={
          <IconButton
            icon="menu"
            ariaLabel={isAr ? 'القائمة' : 'Menu'}
            onClick={() => setDrawerOpen(true)}
          />
        }
      >
        <div style={{ paddingBottom: '124px' }}>
          <Section title={isAr ? 'السمة واللغة' : 'Theme & Direction'} />
          <Segmented
            activeId={lang}
            onChange={setLang}
            ariaLabel="Language"
            items={[
              { id: 'ar', label: 'العربية (RTL)' },
              { id: 'en', label: 'English (LTR)' },
            ]}
          />
          <Chips
            activeId={theme}
            onChange={(t) => setTheme(t as LabTheme)}
            wrap
            ariaLabel="Theme palette"
            items={[
              { id: 'clay', label: 'Clay' },
              { id: 'forest', label: 'Forest' },
              { id: 'ocean', label: 'Ocean' },
              { id: 'lavender', label: 'Lavender' },
              { id: 'rose', label: 'Rose' },
              { id: 'graphite', label: 'Graphite' },
            ]}
          />
          <div className="rws">
            <Toggle
              icon="moon"
              label={isAr ? 'الوضع الداكن' : 'Dark mode'}
              checked={dark}
              onChange={setDark}
            />
            <Toggle
              icon="vib"
              label={isAr ? 'الاهتزاز والإشعارات' : 'Haptics & alerts'}
              subtitle={isAr ? 'اسحب الزر يميناً أو يساراً' : 'Drag thumb or tap to switch'}
              checked={toggleOn}
              onChange={setToggleOn}
            />
          </div>

          <Section title={isAr ? 'الأرقام والمبالغ' : 'Digits & Money'} />
          <div className="b2" style={{ alignItems: 'center', marginBottom: '12px' }}>
            <Digits
              value={pad(42 + stepVal)}
              variant="dg"
              textureUrl={LAB_GUESTS[stepVal % LAB_GUESTS.length]!.textureUrl}
              style={{ fontSize: '86px', lineHeight: '78px' }}
            />
            <div>
              <CountUp value={money + stepVal * 15} currency={cur} size="lg" />
              <div style={{ marginTop: '8px' }}>
                <Stepper
                  value={stepVal}
                  min={0}
                  max={99}
                  onChange={setStepVal}
                  decreaseLabel={isAr ? 'إنقاص' : 'Decrease'}
                  increaseLabel={isAr ? 'زيادة' : 'Increase'}
                />
              </div>
            </div>
          </div>

          <Section title={isAr ? 'المقسم والحقول' : 'Segmented & Arabic IME Field'} />
          <Segmented
            activeId={segVal}
            onChange={setSegVal}
            ariaLabel={isAr ? 'حجم الملصق' : 'Poster size'}
            items={[
              { id: 'a4', label: 'A4' },
              { id: 'a5', label: 'A5' },
              { id: 'tt', label: isAr ? 'حامل طاولة' : 'Tent' },
            ]}
          />
          <Field
            label={isAr ? 'اسم الضيف (اختياري)' : 'Guest name (optional)'}
            placeholder={isAr ? 'اكتب بالعربية لتجربة IME...' : 'Type Arabic or English...'}
            value={fieldVal}
            onValueChange={setFieldVal}
          />

          <Section title={isAr ? 'الأزرار والإشعارات' : 'Buttons, Rows & Overlays'} />
          <div className="b2" style={{ marginBottom: '10px' }}>
            <Button
              variant="p"
              icon="check"
              onClick={() =>
                pushToast({
                  message: isAr ? 'تم الحفظ بنجاح' : 'Saved cleanly',
                  undoLabel: isAr ? 'تراجع' : 'Undo',
                  onUndo: () => {},
                })
              }
            >
              {isAr ? 'تنبيه مع تراجع' : 'Toast + Undo'}
            </Button>
            <Button variant="s" onClick={() => setSheetOpen(true)}>
              {isAr ? 'لوحة سفلية' : 'Open Sheet'}
            </Button>
          </div>
          <div className="b2" style={{ marginBottom: '12px' }}>
            <Button variant="d" icon="trash" onClick={() => pushToast({ message: isAr ? 'خطأ تجريبي' : 'Sample error', error: true })}>
              {isAr ? 'خطأ' : 'Error'}
            </Button>
            <Button variant="s" onClick={() => setStackDepth(2)}>
              {isAr ? 'دفع صفحة' : 'Push Page'}
            </Button>
          </div>

          <div className="rws">
            <Row
              icon="users"
              title={isAr ? 'فريق الصباح' : 'Morning team'}
              subtitle={isAr ? '3 أعضاء' : '3 members'}
              end={<Pill variant="act">3</Pill>}
              onClick={() => setStackDepth(2)}
            />
            <Row
              icon="store"
              title={isAr ? 'عرض المسرح' : 'Stage view'}
              end={<Icon name="fw" />}
              onClick={() => setTab('stage')}
            />
          </div>

          <Section title={isAr ? 'هيكل التحميل' : 'Skeleton'} />
          <Skeleton variant="card" />
        </div>
        {tabBarNode}
      </Page>
    );
  };

  const stackPages: StackPageEntry[] = [
    { key: 'root', render: rootView },
  ];
  if (stackDepth >= 2) {
    stackPages.push({
      key: `detail-${detailGuest.n}`,
      render: () => (
        <Page
          colorKey={detailGuest.colorKey}
          title={isAr ? detailGuest.arName : detailGuest.enName}
          subtitle={isAr ? 'اسحب للرجوع من أول 45% من الصفحة' : 'Drag back from the start-side 45%'}
          backLabel={isAr ? 'رجوع' : 'Back'}
          onBack={() => setStackDepth(1)}
          headerExtra={
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '8px' }}>
              <Digits
                value={pad(detailGuest.n)}
                variant="dg"
                textureUrl={detailGuest.textureUrl}
                rolling={false}
                sharedId={`num-${detailGuest.n}`}
                style={{ fontSize: '96px', lineHeight: '86px' }}
              />
              <Cut
                src={detailGuest.picSrc}
                sharedId={`pic-${detailGuest.n}`}
                style={{ width: '96px', height: '90px' }}
              />
            </div>
          }
          footer={
            <Button variant="p" icon="check" onClick={() => setStackDepth(1)}>
              {isAr ? 'تم' : 'Done'}
            </Button>
          }
        >
          <Section title={isAr ? 'تفاصيل الطلب' : 'Order details'} />
          <p className="lead">{isAr ? detailGuest.arOrder : detailGuest.enOrder}</p>
          <Section title={isAr ? 'الإجمالي' : 'Total'} />
          <CountUp value={detailGuest.total} currency={cur} size="xl" />
        </Page>
      ),
    });
  }

  return (
    <div
      className={`v3 th-${theme}${dark ? ' dk' : ''}`}
      dir={dir}
      lang={lang}
      data-testid="v3-lab-root"
    >
      <PageStack
        pages={stackPages}
        onPop={() => setStackDepth((d) => Math.max(1, d - 1))}
      />

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        ariaLabel={isAr ? 'القائمة الجانبية' : 'Navigation drawer'}
      >
        <div className={`dwh k-${detailGuest.colorKey}`}>
          <small>{isAr ? 'مرحباً' : 'Hello'}</small>
          <strong>{isAr ? 'مقهى قَلَرت' : 'Qalart Cafe'}</strong>
          <em>{isAr ? 'اسحب للإغلاق' : 'Drag to close'}</em>
        </div>
        <div className="dwl">
          <button
            type="button"
            className="dwb k-a"
            onClick={() => {
              setTab('stage');
              setDrawerOpen(false);
            }}
          >
            <Icon name="home" />
            <b>{isAr ? 'المسرح' : 'Stage'}</b>
          </button>
          <button
            type="button"
            className="dwb k-b"
            onClick={() => {
              setTab('list');
              setDrawerOpen(false);
            }}
          >
            <Icon name="list" />
            <b>{isAr ? 'القائمة' : 'List'}</b>
          </button>
          <button
            type="button"
            className="dwb k-e"
            onClick={() => {
              setTab('kit');
              setDrawerOpen(false);
            }}
          >
            <Icon name="store" />
            <b>{isAr ? 'مكتبة الأدوات' : 'UI Kit'}</b>
          </button>
          <button
            type="button"
            className="dwb k-f"
            onClick={() => {
              setLang((l) => (l === 'ar' ? 'en' : 'ar'));
              setDrawerOpen(false);
            }}
          >
            <Icon name="globe" />
            <b>{isAr ? 'English (LTR)' : 'العربية (RTL)'}</b>
          </button>
          <button
            type="button"
            className="dwb k-c"
            onClick={() => {
              setDark((d) => !d);
              setDrawerOpen(false);
            }}
          >
            <Icon name="moon" />
            <b>{dark ? (isAr ? 'وضع فاتح' : 'Light') : isAr ? 'وضع داكن' : 'Dark'}</b>
          </button>
        </div>
      </Drawer>

      <Sheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        ariaLabel={isAr ? 'خيارات سريعة' : 'Quick sheet'}
        title={isAr ? 'اسحب للأسفل للإغلاق' : 'Drag down to close'}
      >
        <p className="lead">
          {isAr
            ? 'لا يوجد زر إغلاق X — اسحب من أي مكان أو اضغط في الخلفية أو زر الرجوع.'
            : 'No X button — drag from anywhere, tap outside, or press Escape / Back.'}
        </p>
        <div className="rws">
          {Array.from({ length: 8 }, (_, i) => (
            <Row
              key={i}
              icon={i % 2 === 0 ? 'bell' : 'ticket'}
              title={isAr ? `عنصر تجريبي ${i + 1}` : `Sample row ${i + 1}`}
              subtitle={isAr ? 'للاختبار عند التمرير داخل اللوحة' : 'Tests scroll-to-drag hand-over'}
              onClick={() => {
                setSheetOpen(false);
                pushToast({ message: isAr ? `تم اختيار ${i + 1}` : `Selected ${i + 1}` });
              }}
            />
          ))}
        </div>
      </Sheet>

      <ToastHost toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
