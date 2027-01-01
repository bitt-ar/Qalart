// All site wording in one place. Facts only from docs/website-v3/SITE_BRIEF.md and kit/copy.js.
export const SITE = {
  base: 'https://qalart.quantomatter.uk',
  play: 'https://play.google.com/store/apps/details?id=com.qalart',
  email: 'support@quantomatter.uk',
  supportMail: 'mailto:support@quantomatter.uk?subject=Qalart%20Support',
  deleteMail: 'mailto:support@quantomatter.uk?subject=Qalart%20Account%20Deletion%20Request',
  dev: 'Quantomatter',
  devUrl: 'https://quantomatter.uk',
  lastmod: '2026-12-30',
  updated: { en: '1 January 2027', ar: '1 يناير 2027' }
};

export const PAGES = [
  { key: 'home', slug: '', num: '042', surface: 'k-a', tex: 'tex-cafe0', cut: 'cut-cafe0' },
  { key: 'features', slug: 'features', num: '043', surface: 'k-f', tex: 'tex-cafe0', cut: 'cut-cafe0' },
  { key: 'guests', slug: 'guests', num: '044', surface: 'k-c', tex: 'tex-cafe1', cut: 'cut-cafe4' },
  { key: 'businesses', slug: 'businesses', num: '045', surface: 'k-d', tex: 'tex-restaurant1', cut: 'cut-restaurant0' },
  { key: 'faq', slug: 'faq', num: '046', surface: 'k-e', tex: 'tex-cafe2', cut: 'cut-cafe2' },
  { key: 'support', slug: 'support', num: '047', surface: 'k-g', tex: 'tex-cafe5', cut: 'cut-cafe5' },
  { key: 'privacy', slug: 'privacy', num: '048', surface: 'k-b', tex: 'tex-salon0', cut: 'cut-salon0' },
  { key: 'terms', slug: 'terms', num: '049', surface: 'k-f', tex: 'tex-clinic1', cut: 'cut-clinic1' },
  { key: 'delete-account', slug: 'delete-account', num: '050', surface: 'k-c', tex: 'tex-retail0', cut: 'cut-retail0' }
];

const T = {
  en: {
    title: 'Qalart | Your turn comes to you',
    nav: { how: 'How it works', guests: 'For guests', businesses: 'For businesses', faq: 'Questions', get: 'Get the app' },
    langLabel: 'العربية',
    langShort: 'ع',
    menu: 'Menu',
    close: 'Close',
    home: 'Home',
    skip: 'Skip to content',
    get: 'Get it on Google Play',
    android: 'For Android, in six languages',
    fPrivacy: 'Privacy', fTerms: 'Terms', fSupport: 'Support', fDelete: 'Delete account',
    fBy: 'By', footerPages: 'Pages',
    h1: 'Your turn comes to you.',
    lead: 'Qalart is a free queue management app for Android. A guest scans the shop’s QR code with any phone camera, gets a number and is called when it is their turn.',
    serving: 'Now serving', next: 'Up next', join: 'Join the queue',
    shop: 'The whole shop from one phone', shopB: 'See who you are serving, what they ordered and who is next. Swipe to move between guests.',
    guest: 'It rings even when locked', guestB: 'A clear alert when the turn comes, and an “I’m on my way” button so you know they are coming.',
    order: 'Orders before they arrive', orderB: 'Guests choose from your menu in the app while they wait. You review any change before accepting it, and print the order on a thermal printer.',
    tv: 'A screen that calls with you', tvB: 'Show the line on any TV on the same network, with a voice that reads the number.',
    rep: 'Know what you made today', repB: 'Sales, costs and stock on one page, with export to Excel.',
    team: 'A counter for everyone', teamB: 'Invite your team. Guests see who called them and which counter to go to.',
    sub: 'A line for each section', subB: 'Split a queue into tables, doctors or windows, each with its own code and limit.',
    nostore: 'Not selling? Numbers only', nostoreB: 'Turn the store off and keep the queue: numbers, calls and the screen, with no prices.',
    endT: 'Open your first queue today', endB: 'Install the app, name the queue, print the code.',
    bizn: { cafe: 'Corner Coffee', restaurant: 'Saffron House', clinic: 'Shifa Clinics', salon: 'Lilac Salon', office: 'Enjaz Services', retail: 'Namat Store' },
    biz: {
      cafe: 'They order from the car and walk in when it is ready.',
      restaurant: 'They wait for the table outside, not at the door.',
      clinic: 'Patients know how long is left before the doctor.',
      salon: 'They take a walk and come back when the chair is free.',
      office: 'Every request in its own line, and the screen calls.',
      retail: 'Service, repairs and pickup without a crowd at the till.'
    },
    alt: {
      stage: 'Shop screen: current guest and order',
      'stage-next': 'Shop screen with the next guest',
      'stage-restaurant': 'Restaurant queue on the shop phone',
      'stage-clinic': 'Clinic queue on the shop phone',
      'stage-salon': 'Salon queue on the shop phone',
      'stage-office': 'Service centre queue on the shop phone',
      'stage-retail': 'Shop and repair queue on the shop phone',
      list: 'The queue as a list', order: 'Order page', store: 'Store', reports: 'Reports',
      sign: 'QR sign to print', teams: 'Teams', tickets: 'Guest tickets', pass: 'Guest ticket',
      'pass-clinic': 'Clinic guest ticket', 'pass-salon': 'Salon guest ticket',
      menu: 'Order menu', scan: 'Scanning a QR code', turn: 'Your turn alert',
      tv: 'TV screen showing the queue', poster: 'QR poster'
    },
    cutAlt: {
      'cut-cafe0': 'Flat white coffee', 'cut-cafe2': 'Butter croissant', 'cut-cafe4': 'Pistachio opera cake',
      'cut-cafe5': 'Mango smoothie', 'cut-restaurant0': 'House burger', 'cut-salon0': 'Haircut tools',
      'cut-clinic1': 'Dental cleaning', 'cut-retail0': 'Running shoe'
    }
  },
  ar: {
    title: 'Qalart | دورك يصلك وأنت مرتاح',
    nav: { how: 'كيف يعمل', guests: 'للزبون', businesses: 'للمحل', faq: 'الأسئلة', get: 'حمّل التطبيق' },
    langLabel: 'English',
    langShort: 'EN',
    menu: 'القائمة',
    close: 'إغلاق',
    home: 'الرئيسية',
    skip: 'تخطَّ إلى المحتوى',
    get: 'حمّله من Google Play',
    android: 'لأجهزة أندرويد، بست لغات',
    fPrivacy: 'الخصوصية', fTerms: 'الشروط', fSupport: 'الدعم', fDelete: 'حذف الحساب',
    fBy: 'من', footerPages: 'الصفحات',
    h1: 'دورك يصلك، لا تقف له.',
    lead: 'Qalart تطبيق مجاني لإدارة الطوابير على أندرويد. يمسح الزبون رمز QR للمحل بكاميرا أي هاتف، فيأخذ رقمه ويُنادَى عندما يحين دوره.',
    serving: 'قيد الخدمة الآن', next: 'التالي', join: 'انضم إلى الطابور',
    shop: 'المحل كله من هاتف واحد', shopB: 'ترى من تخدمه الآن وطلبه ومن بعده. اسحب بإصبعك لتنتقل بين الزبائن.',
    guest: 'يرن هاتفه حتى وهو مقفل', guestB: 'تنبيه واضح عندما يحين الدور، وزر «أنا في طريقي» لتعرف أنه قادم.',
    order: 'الطلب قبل الوصول', orderB: 'يختار الزبون من قائمتك في التطبيق وهو ينتظر. تراجع أي تعديل قبل أن تقبله، وتطبع الطلب على الطابعة الحرارية.',
    tv: 'شاشة تنادي معك', tvB: 'اعرض الطابور على أي تلفاز في الشبكة نفسها، مع صوت ينادي الرقم.',
    rep: 'تعرف ربحك آخر اليوم', repB: 'المبيعات والتكاليف والمخزون في صفحة واحدة، وتصدّرها إلى Excel.',
    team: 'لكل موظف شباكه', teamB: 'ادعُ فريقك، ويظهر للزبون من ناداه وإلى أي شباك يذهب.',
    sub: 'طابور لكل قسم', subB: 'قسّم الطابور إلى طاولات أو عيادات أو شبابيك، ولكل قسم رمز وسعة.',
    nostore: 'لا تبيع شيئًا؟ أرقام فقط', nostoreB: 'أطفئ المتجر ويبقى الطابور: أرقام ونداء وشاشة، بلا أسعار.',
    endT: 'افتح أول طابور اليوم', endB: 'نزّل التطبيق، سمِّ الطابور، واطبع الرمز.',
    bizn: { cafe: 'قهوة الركن', restaurant: 'مطعم زعفران', clinic: 'عيادات الشفاء', salon: 'صالون ليلك', office: 'مركز إنجاز', retail: 'متجر نمط' },
    biz: {
      cafe: 'يطلب قهوته وهو في السيارة، ويدخل حين تجهز.',
      restaurant: 'ينتظر طاولته خارج الباب، لا واقفًا عنده.',
      clinic: 'يعرف المريض كم بقي قبل أن يدخل الطبيب.',
      salon: 'يتمشى الزبون ويعود عندما يفرغ الكرسي.',
      office: 'كل معاملة في طابورها، والشاشة تنادي.',
      retail: 'خدمة وصيانة واستلام بلا زحمة عند الكاشير.'
    },
    alt: {
      stage: 'شاشة المحل: الزبون الحالي وطلبه',
      'stage-next': 'شاشة المحل مع الزبون التالي',
      'stage-restaurant': 'طابور مطعم على هاتف المحل',
      'stage-clinic': 'طابور عيادة على هاتف المحل',
      'stage-salon': 'طابور صالون على هاتف المحل',
      'stage-office': 'طابور مركز خدمات على هاتف المحل',
      'stage-retail': 'طابور متجر وصيانة على هاتف المحل',
      list: 'الطابور كقائمة', order: 'صفحة الطلب', store: 'المتجر', reports: 'التقارير',
      sign: 'رمز QR للطباعة', teams: 'الفرق', tickets: 'تذاكر الزبون', pass: 'تذكرة الزبون',
      'pass-clinic': 'تذكرة زبون عيادة', 'pass-salon': 'تذكرة زبون صالون',
      menu: 'قائمة الطلب', scan: 'مسح رمز QR', turn: 'تنبيه حان دورك',
      tv: 'شاشة التلفاز تعرض الطابور', poster: 'ملصق QR'
    },
    cutAlt: {
      'cut-cafe0': 'فنجان قهوة فلات وايت', 'cut-cafe2': 'كرواسون بالزبدة', 'cut-cafe4': 'كيكة بيستاشيو',
      'cut-cafe5': 'عصير مانجو', 'cut-restaurant0': 'برغر البيت', 'cut-salon0': 'أدوات حلاقة',
      'cut-clinic1': 'تنظيف أسنان', 'cut-retail0': 'حذاء رياضي'
    }
  }
};

export const META = {
  home: {
    en: {
      title: 'Qalart | Queue management app for Android',
      desc: 'Qalart is a free queue management app for Android. Guests scan a QR code with any phone, take a number and are called with sound at their turn.'
    },
    ar: {
      title: 'Qalart | تطبيق إدارة الطوابير لأندرويد',
      desc: 'Qalart تطبيق مجاني لإدارة الطوابير على أندرويد. يمسح الزبون رمز QR للمحل بكاميرا أي هاتف، فيأخذ رقمه ويُنادَى عندما يحين دوره.'
    }
  },
  features: {
    en: {
      title: 'Features | Queue app, TV display and printing | Qalart',
      desc: 'Qalart features: one-tap calling, press-and-hold handover, sub-queues, optional menu ordering, TV display, printing and reports.'
    },
    ar: {
      title: 'المزايا | نداء الطابور وشاشة التلفاز والطباعة | Qalart',
      desc: 'مزايا Qalart: النداء بلمسة، والتسليم بالضغط المستمر، والطوابير الفرعية، والقائمة الاختيارية، وشاشة التلفاز، والطباعة والتقارير.'
    }
  },
  guests: {
    en: {
      title: 'For guests | Join a queue with a QR code | Qalart',
      desc: 'Join a Qalart queue: scan the shop QR code with any phone camera or with the app on Android, take a number, follow it and hear a sound when called.'
    },
    ar: {
      title: 'للزبائن | انضم إلى الطابور برمز QR | Qalart',
      desc: 'انضم إلى طابور Qalart: امسح رمز QR للمحل بكاميرا أي هاتف أو بالتطبيق على أندرويد، خذ رقمك وتابع دورك واسمع صوت النداء عند دورك.'
    }
  },
  businesses: {
    en: {
      title: 'Businesses | Queue management for six places | Qalart',
      desc: 'See how Qalart fits cafés and bakeries, restaurants, clinics and pharmacies, salons, service centres, and shops and repair counters.'
    },
    ar: {
      title: 'الأعمال | إدارة الطوابير لستة أماكن | Qalart',
      desc: 'تعرّف كيف يناسب Qalart المقاهي والمخابز والمطاعم والعيادات والصيدليات والصالونات ومراكز الخدمات والمتاجر ومحلات الصيانة.'
    }
  },
  faq: {
    en: {
      title: 'Questions and answers about Qalart | FAQ',
      desc: 'Answers about Qalart: free Android queue app, joining with a QR code, locked-phone alerts, TV display, printers, payments and account deletion.'
    },
    ar: {
      title: 'الأسئلة والأجوبة حول Qalart | الأسئلة الشائعة',
      desc: 'أجوبة عن Qalart: تطبيق الطوابير المجاني لأندرويد، والانضمام برمز QR، والتنبيه على الهاتف المقفل، والتلفاز والطباعة والدفع وحذف الحساب.'
    }
  },
  support: {
    en: {
      title: 'Support and contact | Qalart by Quantomatter',
      desc: 'Get help with Qalart queues, Live TV Board, 80 mm thermal printing, team invitations or your account. Email support@quantomatter.uk.'
    },
    ar: {
      title: 'الدعم والتواصل | Qalart من Quantomatter',
      desc: 'احصل على المساعدة في طوابير Qalart وشاشة التلفاز والطباعة الحرارية 80 مم ودعوات الفريق أو حسابك. راسل support@quantomatter.uk.'
    }
  },
  privacy: {
    en: {
      title: 'Privacy Policy | Qalart by Quantomatter',
      desc: 'How Quantomatter collects, uses, stores and protects information when you use the Qalart app on Android or the guest web page in a browser.'
    },
    ar: {
      title: 'سياسة الخصوصية | Qalart من Quantomatter',
      desc: 'كيف تجمع Quantomatter المعلومات وتستخدمها وتحفظها وتحميها عند استخدامك تطبيق Qalart على أندرويد أو صفحة الويب في المتصفح.'
    }
  },
  terms: {
    en: {
      title: 'Terms of Service | Qalart by Quantomatter',
      desc: 'Terms governing the use of the Qalart mobile application and web services provided by Quantomatter: counters, orders, payments and acceptable use.'
    },
    ar: {
      title: 'شروط الخدمة | Qalart من Quantomatter',
      desc: 'الشروط المنظّمة لاستخدام تطبيق Qalart والخدمات التي تقدمها Quantomatter: الطوابير والطلبات والدفع والاستخدام المقبول. اقرأ الشروط كاملة.'
    }
  },
  'delete-account': {
    en: {
      title: 'Delete account and data | Qalart by Quantomatter',
      desc: 'Delete your Qalart account and data in the app under Settings → Account → Delete Account, or request deletion by email to support@quantomatter.uk.'
    },
    ar: {
      title: 'حذف الحساب والبيانات | Qalart من Quantomatter',
      desc: 'احذف حسابك وبياناتك في Qalart من التطبيق عبر الإعدادات ← الحساب ← حذف الحساب، أو اطلب الحذف بالبريد إلى support@quantomatter.uk.'
    }
  }
};

export const COPY = T;

// Home board items, exactly the eight sections of 06-board.
export const BOARD = [
  { num: '042', surface: 'k-a', tex: 'tex-cafe0', cut: 'cut-cafe0' },
  { num: '043', surface: 'k-f', tex: 'tex-cafe0', cut: 'cut-cafe0', shot: 'stage', key: 'shop', id: 'shop' },
  { num: '044', surface: 'k-c', tex: 'tex-cafe1', cut: 'cut-cafe4', shot: 'turn', key: 'guest', id: 'guest' },
  { num: '045', surface: 'k-d', tex: 'tex-restaurant1', cut: 'cut-restaurant0', shot: 'order', key: 'order', id: 'order' },
  { num: '046', surface: 'k-e', tex: 'tex-cafe2', cut: 'cut-cafe2', shot: 'tv', key: 'tv', id: 'tv' },
  { num: '047', surface: 'k-g', tex: 'tex-cafe5', cut: 'cut-cafe5', shot: 'reports', key: 'rep', id: 'reports' },
  { num: '048', surface: 'k-b', tex: 'tex-salon0', cut: 'cut-salon0', shot: 'teams', key: 'team', id: 'team' },
  { num: '049', surface: 'k-w', tex: 'tex-clinic1', cut: 'cut-clinic1', shot: 'tickets', key: 'sub', id: 'sub' },
  { num: '050', surface: 'k-n', tex: 'tex-retail0', cut: 'cut-retail0', shot: 'list', key: 'nostore', id: 'nostore' }
];

export const FEATURES = {
  en: {
    h1: 'What the Qalart queue app can do',
    lead: 'Qalart is a queue management app for Android that lets a shop call guests from one phone, let guests follow their ticket and show the line on a TV. It is free on Google Play.',
    bands: [
      { id: 'shop-phone', surface: 'k-f', num: '043', tex: 'tex-cafe0', shot: 'stage', title: 'The whole shop from one phone',
        direct: 'Qalart lets the shop run its queue from one Android phone: call with one tap, hand over with press and hold, and the line moves to the next guest by itself.',
        facts: ['Call the next guest with one tap', 'Press and hold to hand over', 'Move a missing guest to the end', 'Block a device that abuses the queue', 'Pause or close the queue'] },
      { id: 'guest-alerts', surface: 'k-c', num: '044', tex: 'tex-cafe1', shot: 'turn', title: 'It rings even when locked',
        direct: 'Qalart alerts the guest with sound when the shop calls their number. While the web page is open, the call also appears full screen. A locked phone is alerted by the app, and by browsers that support it, after the guest allows notifications.',
        facts: ['Guests scan with any phone camera or in the app, or type a code', 'No account is needed for guests', 'Guests see their number, people ahead and expected waiting time', '“I’m on my way” tells the shop'] },
      { id: 'orders', surface: 'k-d', num: '045', tex: 'tex-restaurant1', shot: 'order', title: 'Orders before they arrive',
        direct: 'Qalart lets guests order in the app while they wait if the shop turns on the optional menu, and the shop reviews any later change before accepting it.',
        facts: ['Menu with pictures, sizes and stock is optional', 'Guests order while waiting', 'Orders print on 80 mm ESC/POS network printers', 'Qalart does not take card payments; guests pay at the counter'] },
      { id: 'tv', surface: 'k-e', num: '046', tex: 'tex-cafe2', shot: 'tv', title: 'A screen that calls with you',
        direct: 'Qalart shows the queue on any television with a browser on the same Wi-Fi and a voice calls the number.',
        facts: ['Any television with a browser', 'On the same Wi-Fi network', 'A voice calls the number'] },
      { id: 'printing', surface: 'k-a', num: '047', tex: 'tex-cafe5', shot: 'sign', title: 'Print the QR sign and orders',
        direct: 'Qalart prints a QR sign as a PDF in A4, A5 or table card size, and prints orders on 80 mm ESC/POS network printers.',
        facts: ['QR sign PDF: A4, A5 or table card', 'Orders on 80 mm ESC/POS network printers', 'Every queue has a six-character code for guests who cannot scan'] },
      { id: 'subqueues', surface: 'k-b', num: '048', tex: 'tex-clinic1', shot: 'tickets', title: 'A line for each section',
        direct: 'Qalart can split a queue into sub-queues for tables, doctors or windows, each with its own code, capacity and state.',
        facts: ['Tables, doctors or windows', 'Own code for each sub-queue', 'Own capacity and state'] },
      { id: 'team', surface: 'k-w', num: '049', tex: 'tex-salon0', shot: 'teams', title: 'A counter for everyone',
        direct: 'Qalart lets a shop invite staff by email, and each staff member calls guests under their own name or counter.',
        facts: ['Invite staff by email', 'Each calls under their own name or counter'] },
      { id: 'reports', surface: 'k-g', num: '050', tex: 'tex-cafe1', shot: 'reports', title: 'Know what you made today',
        direct: 'Qalart reports show sales, costs, stock, profit, peak hours and best sellers, and you can export to Excel.',
        facts: ['Sales, costs, stock and profit', 'Peak hours and best sellers', 'Export to Excel', 'Menu import from CSV'] },
      { id: 'numbers-only', surface: 'k-n', num: '051', tex: 'tex-retail0', shot: 'list', title: 'Numbers only, no store needed',
        direct: 'Qalart works without a store: with the store turned off there are only numbers, calls and the screen.',
        facts: ['No menu or prices needed', 'Numbers, calls and the screen'] }
    ],
    endLead: 'Qalart is free on Google Play and works in English, Arabic, French, Spanish, German and Turkish.'
  },
  ar: {
    h1: 'ماذا يستطيع تطبيق Qalart لإدارة الطوابير أن يفعل؟',
    lead: 'Qalart تطبيق لإدارة الطوابير على أندرويد يتيح للمحل نداء الزبائن من هاتف واحد، وللزبائن متابعة تذكرتهم، وعرض الطابور على التلفاز. وهو مجاني على Google Play.',
    bands: [
      { id: 'shop-phone', surface: 'k-f', num: '043', tex: 'tex-cafe0', shot: 'stage', title: 'المحل كله من هاتف واحد',
        direct: 'يتيح Qalart للمحل إدارة طابوره من هاتف أندرويد واحد: ينادي بلمسة، ويسلّم بالضغط المستمر، وينتقل الطابور وحده إلى الزبون التالي.',
        facts: ['نادِ الزبون التالي بلمسة', 'اضغط باستمرار للتسليم', 'انقل الزبون الغائب إلى النهاية', 'احظر الجهاز الذي يسيء استخدام الطابور', 'أوقف الطابور أو أغلقه'] },
      { id: 'guest-alerts', surface: 'k-c', num: '044', tex: 'tex-cafe1', shot: 'turn', title: 'يرن هاتفه حتى وهو مقفل',
        direct: 'ينبّه Qalart الزبون بصوت عندما ينادي المحل رقمه. وعندما تكون صفحة الويب مفتوحة، يظهر النداء بملء الشاشة أيضًا. ويصل الإشعار والهاتف مقفل من التطبيق، ومن المتصفحات التي تدعم ذلك، بعد أن يسمح الزبون بالإشعارات.',
        facts: ['يمسح الزبون بكاميرا أي هاتف أو في التطبيق، أو يكتب رمزًا', 'لا يلزم الزبون حساب', 'يرى الزبون رقمه وعدد من أمامه والوقت المتوقع', 'زر «أنا في طريقي» يخبر المحل'] },
      { id: 'orders', surface: 'k-d', num: '045', tex: 'tex-restaurant1', shot: 'order', title: 'الطلب قبل الوصول',
        direct: 'يتيح Qalart للزبائن الطلب في التطبيق أثناء الانتظار إذا فعّل المحل القائمة الاختيارية، ويراجع المحل أي تعديل لاحق قبل قبوله.',
        facts: ['القائمة بالصور والأحجام والمخزون اختيارية', 'يطلب الزبائن أثناء الانتظار', 'تُطبع الطلبات على طابعات شبكة ESC/POS مقاس 80 مم', 'لا يستلم Qalart الدفع بالبطاقة؛ يدفع الزبائن عند الكاونتر'] },
      { id: 'tv', surface: 'k-e', num: '046', tex: 'tex-cafe2', shot: 'tv', title: 'شاشة تنادي معك',
        direct: 'يعرض Qalart الطابور على أي تلفاز فيه متصفح على شبكة Wi-Fi نفسها، وينادي صوت الرقم.',
        facts: ['أي تلفاز فيه متصفح', 'على شبكة Wi-Fi نفسها', 'صوت ينادي الرقم'] },
      { id: 'printing', surface: 'k-a', num: '047', tex: 'tex-cafe5', shot: 'sign', title: 'اطبع رمز QR والطلبات',
        direct: 'يطبع Qalart رمز QR بصيغة PDF بمقاس A4 أو A5 أو بطاقة طاولة، ويطبع الطلبات على طابعات شبكة ESC/POS مقاس 80 مم.',
        facts: ['رمز QR بصيغة PDF: A4 أو A5 أو بطاقة طاولة', 'الطلبات على طابعات شبكة ESC/POS مقاس 80 مم', 'لكل طابور رمز من ستة أحرف لمن لا يستطيع المسح'] },
      { id: 'subqueues', surface: 'k-b', num: '048', tex: 'tex-clinic1', shot: 'tickets', title: 'طابور لكل قسم',
        direct: 'يمكن لـ Qalart تقسيم الطابور إلى طوابير فرعية للطاولات أو الأطباء أو الشبابيك، ولكل منها رمزها وسعتها وحالتها.',
        facts: ['طاولات أو أطباء أو شبابيك', 'رمز خاص لكل طابور فرعي', 'سعة وحالة خاصة بكل طابور'] },
      { id: 'team', surface: 'k-w', num: '049', tex: 'tex-salon0', shot: 'teams', title: 'لكل موظف شباكه',
        direct: 'يتيح Qalart للمحل دعوة الموظفين بالبريد الإلكتروني، وينادي كل موظف الزبائن باسمه أو باسم شباكه.',
        facts: ['ادعُ الموظفين بالبريد الإلكتروني', 'كل موظف ينادي باسمه أو باسم شباكه'] },
      { id: 'reports', surface: 'k-g', num: '050', tex: 'tex-cafe1', shot: 'reports', title: 'تعرف ربحك آخر اليوم',
        direct: 'تعرض تقارير Qalart المبيعات والتكاليف والمخزون والربح وساعات الذروة والأصناف الأكثر بيعًا، ويمكنك تصديرها إلى Excel.',
        facts: ['المبيعات والتكاليف والمخزون والربح', 'ساعات الذروة والأصناف الأكثر بيعًا', 'تصدير إلى Excel', 'استيراد القائمة من CSV'] },
      { id: 'numbers-only', surface: 'k-n', num: '051', tex: 'tex-retail0', shot: 'list', title: 'أرقام فقط بلا متجر',
        direct: 'يعمل Qalart دون متجر: عند إطفاء المتجر لا يبقى إلا الأرقام والنداء والشاشة.',
        facts: ['لا حاجة إلى قائمة أو أسعار', 'أرقام ونداء وشاشة'] }
    ],
    endLead: 'Qalart مجاني على Google Play ويعمل بالإنجليزية والعربية والفرنسية والإسبانية والألمانية والتركية.'
  }
};

export const GUESTS = {
  en: {
    h1: 'For guests: join the queue with a QR code',
    lead: 'A guest can join a shop’s queue with any phone: scan the QR code with the camera and take a number on a web page, with no account and nothing to install. On Android, the Qalart app can open instead.',
    bands: [
      { id: 'what-you-need', surface: 'k-f', num: '043', tex: 'tex-cafe0', shot: 'scan', title: 'What you need',
        direct: 'A guest needs no account and installs nothing. Scan the shop’s QR code with any phone camera and a web page opens to take a number. On Android with the Qalart app, the app opens instead. There is no iPhone app; shops still use an Android phone.',
        facts: ['Any phone camera, or the Qalart app on Android', 'No account needed', 'Nothing to install', 'No iPhone app', 'No phone? The shop can add you and hand you a printed slip', 'Free on Google Play'] },
      { id: 'how-to-join', surface: 'k-c', num: '044', tex: 'tex-cafe1', shot: 'sign', title: 'How to join a queue',
        direct: 'A guest joins by scanning the shop’s QR code with a phone camera, which opens a web page, or by scanning or typing the six-character code in the Qalart app on Android.',
        facts: ['Scan the QR code with any phone camera', 'Or scan or type the code in the app on Android', 'Join without an account'] },
      { id: 'your-ticket', surface: 'k-d', num: '045', tex: 'tex-restaurant1', shot: 'pass', title: 'Follow your ticket',
        direct: 'The Qalart ticket shows the guest’s own number, how many people are ahead and the expected waiting time.',
        facts: ['Your number', 'People ahead', 'Expected waiting time'] },
      { id: 'called', surface: 'k-e', num: '046', tex: 'tex-cafe2', shot: 'turn', title: 'When your turn comes',
        direct: 'While the web page is open, Qalart calls the guest with sound and a full-screen view. The app also alerts on a locked phone. The web page can do that only in browsers that support it: on Android after one tap to allow it, and on iPhone with iOS 16.4 or newer only after the page was added to the Home Screen.',
        facts: ['Sound and full screen while the web page is open', 'Locked phone: alert from the app or from a browser that supports it', '“I’m on my way” tells the shop'] },
      { id: 'missed-turn', surface: 'k-b', num: '047', tex: 'tex-salon0', shot: 'stage-next', title: 'If you miss your turn',
        direct: 'If a guest does not come when called, the shop can move them to the end of the Qalart queue, and the shop can pause or close the queue.',
        facts: ['Shop moves a missing guest to the end', 'Shop can pause or close the queue', 'Shop can block a device that abuses the queue'] },
      { id: 'order-while-waiting', surface: 'k-g', num: '048', tex: 'tex-clinic1', shot: 'menu', title: 'Order while you wait',
        direct: 'If the shop turns on the optional menu, a guest can order in the Qalart app while waiting and pays at the counter; products cannot be ordered on the web page, and Qalart does not take card payments.',
        facts: ['Menu with pictures, sizes and stock is optional', 'Ordering is in the app, not on the web page', 'Shop reviews a later change before accepting', 'Pay at the counter', 'Qalart does not take card payments'] }
    ],
    endLead: 'Qalart works in English, Arabic, French, Spanish, German and Turkish.'
  },
  ar: {
    h1: 'للزبائن: انضم إلى الطابور برمز QR',
    lead: 'يمكن للزبون الانضمام إلى طابور المحل بأي هاتف: يمسح رمز QR بالكاميرا ويأخذ رقمًا في صفحة ويب، دون حساب ودون تثبيت أي شيء. وعلى أندرويد، قد يفتح تطبيق Qalart بدلًا من ذلك.',
    bands: [
      { id: 'what-you-need', surface: 'k-f', num: '043', tex: 'tex-cafe0', shot: 'scan', title: 'ماذا تحتاج',
        direct: 'لا يحتاج الزبون إلى حساب ولا يثبّت شيئًا. امسح رمز QR للمحل بكاميرا أي هاتف، فتفتح صفحة ويب ليأخذ رقمه. وعلى أندرويد مع تطبيق Qalart، يفتح التطبيق بدلًا من ذلك. لا يوجد تطبيق لآيفون، وما زال المحل يستخدم هاتف أندرويد.',
        facts: ['كاميرا أي هاتف، أو تطبيق Qalart على أندرويد', 'لا يلزم حساب', 'لا شيء يُثبَّت', 'لا يوجد تطبيق آيفون', 'بلا هاتف؟ يضيفك المحل ويعطيك وصلًا مطبوعًا', 'مجاني على Google Play'] },
      { id: 'how-to-join', surface: 'k-c', num: '044', tex: 'tex-cafe1', shot: 'sign', title: 'كيف تنضم إلى طابور',
        direct: 'ينضم الزبون بمسح رمز QR للمحل بكاميرا الهاتف، فتفتح صفحة ويب، أو بمسح الرمز المكوّن من ستة أحرف أو كتابته في تطبيق Qalart على أندرويد.',
        facts: ['امسح رمز QR بكاميرا أي هاتف', 'أو امسح الرمز أو اكتبه في التطبيق على أندرويد', 'انضم دون حساب'] },
      { id: 'your-ticket', surface: 'k-d', num: '045', tex: 'tex-restaurant1', shot: 'pass', title: 'تابع تذكرتك',
        direct: 'تعرض تذكرة Qalart رقم الزبون نفسه وعدد من أمامه والوقت المتوقع للانتظار.',
        facts: ['رقمك', 'عدد من أمامك', 'الوقت المتوقع للانتظار'] },
      { id: 'called', surface: 'k-e', num: '046', tex: 'tex-cafe2', shot: 'turn', title: 'عندما يحين دورك',
        direct: 'عندما تكون صفحة الويب مفتوحة، ينادي Qalart الزبون بصوت وعرض بملء الشاشة. ومع التطبيق يصل التنبيه والهاتف مقفل أيضًا. أما صفحة الويب فيصل إشعارها والهاتف مقفل في المتصفحات التي تدعم ذلك فقط: على أندرويد بعد لمسة واحدة للسماح به، وعلى آيفون بنظام iOS 16.4 أو أحدث فقط بعد إضافة الصفحة إلى الشاشة الرئيسية.',
        facts: ['صوت وملء الشاشة وصفحة الويب مفتوحة', 'إشعار والهاتف مقفل: من التطبيق، أو من متصفح يدعمه', 'زر «أنا في طريقي» يخبر المحل'] },
      { id: 'missed-turn', surface: 'k-b', num: '047', tex: 'tex-salon0', shot: 'stage-next', title: 'إذا فاتك دورك',
        direct: 'إذا لم يحضر الزبون عند ندائه، يمكن للمحل نقله إلى نهاية طابور Qalart، ويمكن للمحل أيضًا إيقاف الطابور أو إغلاقه.',
        facts: ['ينقل المحل الزبون الغائب إلى النهاية', 'يمكن للمحل إيقاف الطابور أو إغلاقه', 'يمكن للمحل حظر الجهاز الذي يسيء استخدام الطابور'] },
      { id: 'order-while-waiting', surface: 'k-g', num: '048', tex: 'tex-clinic1', shot: 'menu', title: 'اطلب أثناء الانتظار',
        direct: 'إذا فعّل المحل القائمة الاختيارية، يمكن للزبون الطلب في تطبيق Qalart أثناء الانتظار ويدفع عند الكاونتر؛ ولا يمكن طلب المنتجات من صفحة الويب، ولا يستلم Qalart الدفع بالبطاقة.',
        facts: ['القائمة بالصور والأحجام والمخزون اختيارية', 'الطلب في التطبيق، لا في صفحة الويب', 'يراجع المحل أي تعديل لاحق قبل قبوله', 'ادفع عند الكاونتر', 'لا يستلم Qalart الدفع بالبطاقة'] }
    ],
    endLead: 'يعمل Qalart بالإنجليزية والعربية والفرنسية والإسبانية والألمانية والتركية.'
  }
};

export const BUSINESSES = {
  en: {
    h1: 'Six kinds of business, one queue app',
    lead: 'Qalart is a queue management app for six kinds of business: cafés and bakeries, restaurants, clinics and pharmacies, salons, service centres, and shops and repair counters.',
    sections: [
      { id: 'cafes', surface: 'k-f', num: '043', tex: 'tex-cafe0', shot: 'stage', title: 'Cafés and bakeries',
        direct: 'Qalart is a queue management app for cafés and bakeries: guests take a number by QR code, wait where they like, and are called when their order is ready.',
        line: 'They order from the car and walk in when it is ready.',
        facts: ['Optional menu with pictures, sizes and stock', 'Orders print on 80 mm ESC/POS network printers', 'Guests pay at the counter'] },
      { id: 'restaurants', surface: 'k-d', num: '044', tex: 'tex-restaurant1', shot: 'stage-restaurant', title: 'Restaurants',
        direct: 'Qalart is a queue management app for restaurants: guests join the waiting list for a table by QR code and are called when the table is free.',
        line: 'They wait for the table outside, not at the door.',
        facts: ['Sub-queues for tables, each with its own code, capacity and state', 'Optional menu ordering while waiting', 'Guests pay at the counter'] },
      { id: 'clinics', surface: 'k-e', num: '045', tex: 'tex-clinic1', shot: 'stage-clinic', title: 'Clinics and pharmacies',
        direct: 'Qalart is a queue management app for clinics and pharmacies: patients take a number, see people ahead and expected waiting time, and are called by sound.',
        line: 'Patients know how long is left before the doctor.',
        facts: ['Sub-queues for doctors or windows', 'Each sub-queue has its own code, capacity and state', 'TV display with a voice calling the number'] },
      { id: 'salons', surface: 'k-b', num: '046', tex: 'tex-salon0', shot: 'stage-salon', title: 'Salons',
        direct: 'Qalart is a queue management app for salons: guests take a number on their phone, see who is ahead and get a sound alert when their turn comes.',
        line: 'They take a walk and come back when the chair is free.',
        facts: ['Sound alert, on a locked phone from the app or a browser that supports it', '“I’m on my way” tells the shop', 'Staff call under their own name or counter'] },
      { id: 'service-centres', surface: 'k-g', num: '047', tex: 'tex-office0', shot: 'stage-office', title: 'Service centres',
        direct: 'Qalart is a queue management app for service centres: every request gets its own line and the screen calls the next number.',
        line: 'Every request in its own line, and the screen calls.',
        facts: ['Sub-queues for windows', 'TV display on any television with a browser on the same Wi-Fi', 'QR sign PDF in A4, A5 or table card'] },
      { id: 'shops', surface: 'k-c', num: '048', tex: 'tex-retail0', shot: 'stage-retail', title: 'Shops and repair counters',
        direct: 'Qalart is a queue management app for shops and repair counters: guests take a number for service, repairs or pickup and are called when it is their turn.',
        line: 'Service, repairs and pickup without a crowd at the till.',
        facts: ['Numbers only if the shop does not sell anything', 'Optional menu with pictures, sizes and stock', 'Qalart does not take card payments'] }
    ],
    endLead: 'Qalart is free on Google Play for cafés and bakeries, restaurants, clinics and pharmacies, salons, service centres, shops and repair counters.'
  },
  ar: {
    h1: 'ستة أنواع من الأعمال، وتطبيق طوابير واحد',
    lead: 'Qalart تطبيق لإدارة الطوابير لستة أنواع من الأعمال: المقاهي والمخابز، والمطاعم، والعيادات والصيدليات، والصالونات، ومراكز الخدمات، والمتاجر ومحلات الصيانة.',
    sections: [
      { id: 'cafes', surface: 'k-f', num: '043', tex: 'tex-cafe0', shot: 'stage', title: 'المقاهي والمخابز',
        direct: 'Qalart تطبيق لإدارة الطوابير للمقاهي والمخابز: يأخذ الزبائن رقمًا برمز QR، وينتظرون حيث يشاؤون، ويُنادَون عندما يجهز طلبهم.',
        line: 'يطلب قهوته وهو في السيارة، ويدخل حين تجهز.',
        facts: ['قائمة اختيارية بالصور والأحجام والمخزون', 'تُطبع الطلبات على طابعات شبكة ESC/POS مقاس 80 مم', 'يدفع الزبائن عند الكاونتر'] },
      { id: 'restaurants', surface: 'k-d', num: '044', tex: 'tex-restaurant1', shot: 'stage-restaurant', title: 'المطاعم',
        direct: 'Qalart تطبيق لإدارة الطوابير للمطاعم: ينضم الزبائن إلى قائمة انتظار الطاولة برمز QR ويُنادَون عندما تفرغ الطاولة.',
        line: 'ينتظر طاولته خارج الباب، لا واقفًا عنده.',
        facts: ['طوابير فرعية للطاولات، لكل منها رمزها وسعتها وحالتها', 'طلب اختياري من القائمة أثناء الانتظار', 'يدفع الزبائن عند الكاونتر'] },
      { id: 'clinics', surface: 'k-e', num: '045', tex: 'tex-clinic1', shot: 'stage-clinic', title: 'العيادات والصيدليات',
        direct: 'Qalart تطبيق لإدارة الطوابير للعيادات والصيدليات: يأخذ المرضى رقمًا، ويرون من أمامهم والوقت المتوقع، ويُنادَون بصوت.',
        line: 'يعرف المريض كم بقي قبل أن يدخل الطبيب.',
        facts: ['طوابير فرعية للأطباء أو الشبابيك', 'لكل طابور فرعي رمزه وسعته وحالته', 'شاشة تلفاز بصوت ينادي الرقم'] },
      { id: 'salons', surface: 'k-b', num: '046', tex: 'tex-salon0', shot: 'stage-salon', title: 'الصالونات',
        direct: 'Qalart تطبيق لإدارة الطوابير للصالونات: يأخذ الزبائن رقمًا على هواتفهم، ويرون من أمامهم، ويتلقون تنبيهًا صوتيًا عند مجيء دورهم.',
        line: 'يتمشى الزبون ويعود عندما يفرغ الكرسي.',
        facts: ['تنبيه صوتي، وإشعار والهاتف مقفل من التطبيق أو من متصفح يدعمه', 'زر «أنا في طريقي» يخبر المحل', 'الموظفون ينادون باسمهم أو باسم شباكهم'] },
      { id: 'service-centres', surface: 'k-g', num: '047', tex: 'tex-office0', shot: 'stage-office', title: 'مراكز الخدمات',
        direct: 'Qalart تطبيق لإدارة الطوابير لمراكز الخدمات: كل معاملة في طابورها، والشاشة تنادي الرقم التالي.',
        line: 'كل معاملة في طابورها، والشاشة تنادي.',
        facts: ['طوابير فرعية للشبابيك', 'شاشة تلفاز على أي جهاز فيه متصفح على شبكة Wi-Fi نفسها', 'رمز QR بصيغة PDF بمقاس A4 أو A5 أو بطاقة طاولة'] },
      { id: 'shops', surface: 'k-c', num: '048', tex: 'tex-retail0', shot: 'stage-retail', title: 'المتاجر ومحلات الصيانة',
        direct: 'Qalart تطبيق لإدارة الطوابير للمتاجر ومحلات الصيانة: يأخذ الزبائن رقمًا للخدمة أو الإصلاح أو الاستلام ويُنادَون عندما يحين دورهم.',
        line: 'خدمة وصيانة واستلام بلا زحمة عند الكاشير.',
        facts: ['أرقام فقط إذا كان المحل لا يبيع شيئًا', 'قائمة اختيارية بالصور والأحجام والمخزون', 'لا يستلم Qalart الدفع بالبطاقة'] }
    ],
    endLead: 'Qalart مجاني على Google Play للمقاهي والمخابز والمطاعم والعيادات والصيدليات والصالونات ومراكز الخدمات والمتاجر ومحلات الصيانة.'
  }
};

export const FAQ = {
  en: {
    h1: 'Questions and answers about Qalart',
    lead: 'Qalart is a free queue management app for Android by Quantomatter. These answers cover joining a queue, alerts, TV display, printing, payments, sub-queues, languages and account deletion.',
    items: [
      { q: 'What is Qalart?', a: 'Qalart is a free queue management app for Android by Quantomatter. It lets a shop call guests from one phone and lets guests follow a ticket and get a sound alert on their phone.' },
      { q: 'Is Qalart free?', a: 'Yes. Qalart is free on Google Play for Android.' },
      { q: 'Does a guest need the app or an account?', a: 'No to both. A guest scans the shop’s QR code with any phone camera and takes a number on a web page, with no account and nothing to install. On Android with the Qalart app installed, the app opens instead.' },
      { q: 'Is there an iPhone app?', a: 'No. There is no iPhone app. An iPhone guest scans the shop’s QR code with the camera and takes a number in the browser. Shops still use an Android phone with the Qalart app.' },
      { q: 'How does a guest join a queue?', a: 'A guest scans the shop’s QR code with any phone camera and takes a number on the web page. In the Qalart app on Android, a guest can also scan the QR code or type the six-character queue code. No account is needed.' },
      { q: 'Does it ring on a locked phone?', a: 'While the web page is open, the call comes with sound and a full-screen view. A notification on a locked phone works only in browsers that support it, after the guest allows notifications: on Android with one tap, and on iPhone with iOS 16.4 or newer only after the page was added to the Home Screen. In the app, alerts work on a locked phone if notifications are allowed.' },
      { q: 'What does the guest see on the ticket?', a: 'The Qalart ticket shows the guest’s own number, the people ahead and the expected waiting time. The guest can also press “I’m on my way” to tell the shop.' },
      { q: 'How does the shop call guests?', a: 'The shop calls with one tap and hands over with press and hold in Qalart. The shop can also move a missing guest to the end, block a device that abuses the queue, and pause or close the queue.' },
      { q: 'Does Qalart work on a TV?', a: 'Yes. Qalart shows the queue on any television with a browser on the same Wi-Fi, with a voice that calls the number.' },
      { q: 'Which printer does Qalart use?', a: 'Qalart prints the QR sign as a PDF in A4, A5 or table card size and prints orders on 80 mm ESC/POS network printers.' },
      { q: 'Can a shop use Qalart without a menu or a store?', a: 'Yes. The menu is optional, and Qalart also works without a store: with the store off there are only numbers, calls and the screen.' },
      { q: 'Does Qalart take card payments?', a: 'No. Qalart does not take card payments; guests pay at the counter. Order-ahead menu ordering is optional.' },
      { q: 'Can a shop have several counters or sub-queues?', a: 'Yes. Qalart sub-queues for tables, doctors or windows each have their own code, capacity and state, and a team can invite staff by email so each calls under their own name or counter.' },
      { q: 'What do Qalart reports show?', a: 'Qalart reports show sales, costs, stock, profit, peak hours and best sellers, and you can export them to Excel. The menu can be imported from CSV.' },
      { q: 'Which languages does Qalart work in?', a: 'Qalart works in six languages: English, Arabic, French, Spanish, German and Turkish.' },
      { q: 'Which businesses can use Qalart?', a: 'Qalart is suitable for cafés and bakeries, restaurants, clinics and pharmacies, salons, service centres, and shops and repair counters.' },
      { q: 'How do I delete my Qalart account and data?', a: 'Delete your Qalart account in the app under Settings → Account → Delete Account, or email support@quantomatter.uk to request deletion. Account data is deleted immediately and permanently upon confirmation, and email requests are completed within 7 days.' },
      { q: 'How do I contact Qalart support?', a: 'Email support@quantomatter.uk for Qalart support and privacy questions, or visit quantomatter.uk.' }
    ]
  },
  ar: {
    h1: 'أسئلة وأجوبة حول Qalart',
    lead: 'Qalart تطبيق مجاني لإدارة الطوابير على أندرويد من Quantomatter. تجيب هذه الأسئلة عن الانضمام إلى الطابور، والتنبيهات، وشاشة التلفاز، والطباعة، والدفع، والطوابير الفرعية، واللغات، وحذف الحساب.',
    items: [
      { q: 'ما هو Qalart؟', a: 'Qalart تطبيق مجاني لإدارة الطوابير على أندرويد من Quantomatter. يتيح للمحل نداء الزبائن من هاتف واحد، وللزبائن متابعة التذكرة والحصول على تنبيه صوتي على هواتفهم.' },
      { q: 'هل Qalart مجاني؟', a: 'نعم. Qalart مجاني على Google Play لأندرويد.' },
      { q: 'هل يحتاج الزبون إلى التطبيق أو إلى حساب؟', a: 'لا يحتاج إلى أي منهما. يمسح الزبون رمز QR للمحل بكاميرا أي هاتف ويأخذ رقمًا في صفحة ويب، دون حساب ودون تثبيت أي شيء. وعلى أندرويد مع تطبيق Qalart المثبّت، يفتح التطبيق بدلًا من ذلك.' },
      { q: 'هل يوجد تطبيق لآيفون؟', a: 'لا، لا يوجد تطبيق لآيفون. يمسح الزبون على آيفون رمز QR للمحل بالكاميرا ويأخذ رقمًا في المتصفح. وما زال المحل يستخدم هاتف أندرويد مع تطبيق Qalart.' },
      { q: 'كيف ينضم الزبون إلى الطابور؟', a: 'يمسح الزبون رمز QR للمحل بكاميرا أي هاتف ويأخذ رقمًا في صفحة الويب. وفي تطبيق Qalart على أندرويد، يمكنه أيضًا مسح رمز QR أو كتابة رمز الطابور المكوّن من ستة أحرف. ولا يلزم حساب.' },
      { q: 'هل يرن الهاتف وهو مقفل؟', a: 'عندما تكون صفحة الويب مفتوحة، يأتي النداء بصوت وعرض بملء الشاشة. ويعمل الإشعار على الهاتف المقفل فقط في المتصفحات التي تدعمه، بعد أن يسمح الزبون بالإشعارات: على أندرويد بلمسة واحدة، وعلى آيفون بنظام iOS 16.4 أو أحدث فقط بعد إضافة الصفحة إلى الشاشة الرئيسية. وفي التطبيق، تعمل التنبيهات على الهاتف المقفل إذا كانت الإشعارات مسموحة.' },
      { q: 'ماذا يرى الزبون على التذكرة؟', a: 'تعرض تذكرة Qalart رقم الزبون نفسه وعدد من أمامه والوقت المتوقع للانتظار. ويمكن للزبون أيضًا الضغط على «أنا في طريقي» لإخبار المحل.' },
      { q: 'كيف ينادي المحل الزبائن؟', a: 'ينادي المحل بلمسة واحدة ويسلّم بالضغط المستمر في Qalart. ويمكن للمحل أيضًا نقل الزبون الغائب إلى النهاية، وحظر الجهاز الذي يسيء استخدام الطابور، وإيقاف الطابور أو إغلاقه.' },
      { q: 'هل يعمل Qalart على التلفاز؟', a: 'نعم. يعرض Qalart الطابور على أي تلفاز فيه متصفح على شبكة Wi-Fi نفسها، مع صوت ينادي الرقم.' },
      { q: 'أي طابعة يستخدم Qalart؟', a: 'يطبع Qalart رمز QR بصيغة PDF بمقاس A4 أو A5 أو بطاقة طاولة، ويطبع الطلبات على طابعات شبكة ESC/POS مقاس 80 مم.' },
      { q: 'هل يمكن للمحل استخدام Qalart دون قائمة أو متجر؟', a: 'نعم. القائمة اختيارية، ويعمل Qalart أيضًا دون متجر: عند إطفاء المتجر لا يبقى إلا الأرقام والنداء والشاشة.' },
      { q: 'هل يستلم Qalart الدفع بالبطاقة؟', a: 'لا. لا يستلم Qalart الدفع بالبطاقة؛ يدفع الزبائن عند الكاونتر. والطلب المسبق من القائمة اختياري.' },
      { q: 'هل يمكن للمحل أن يملك عدة شبابيك أو طوابير فرعية؟', a: 'نعم. طوابير Qalart الفرعية للطاولات أو الأطباء أو الشبابيك لكل منها رمزها وسعتها وحالتها، ويمكن للفريق دعوة الموظفين بالبريد الإلكتروني لينادي كل منهم باسمه أو باسم شباكه.' },
      { q: 'ماذا تعرض تقارير Qalart؟', a: 'تعرض تقارير Qalart المبيعات والتكاليف والمخزون والربح وساعات الذروة والأصناف الأكثر بيعًا، ويمكنك تصديرها إلى Excel. ويمكن استيراد القائمة من CSV.' },
      { q: 'ما اللغات التي يعمل بها Qalart؟', a: 'يعمل Qalart بست لغات: الإنجليزية والعربية والفرنسية والإسبانية والألمانية والتركية.' },
      { q: 'أي الأعمال يمكنها استخدام Qalart؟', a: 'يناسب Qalart المقاهي والمخابز، والمطاعم، والعيادات والصيدليات، والصالونات، ومراكز الخدمات، والمتاجر ومحلات الصيانة.' },
      { q: 'كيف أحذف حسابي وبياناتي في Qalart؟', a: 'احذف حسابك في Qalart من التطبيق عبر الإعدادات → الحساب → حذف الحساب، أو راسل support@quantomatter.uk لطلب الحذف. تُحذف بيانات الحساب فورًا ونهائيًا عند التأكيد، وتُنجز طلبات البريد خلال 7 أيام.' },
      { q: 'كيف أتواصل مع دعم Qalart؟', a: 'راسل support@quantomatter.uk لأسئلة دعم Qalart والخصوصية، أو زر quantomatter.uk.' }
    ]
  }
};

// Arabic legal pages. English legal bodies are extracted verbatim at build time from
// apps/worker/src/public-pages.ts with only the three changes in SITE_BRIEF.md.
export const LEGAL_AR = {
  privacy: {
    notice: 'إذا اختلفت هذه النسخة العربية عن النص الإنجليزي، فالنص الإنجليزي هو المعتمد.',
    date: 'تاريخ السريان: أبريل 2026',
    h1: 'سياسة الخصوصية',
    lead: 'توضح سياسة الخصوصية هذه كيف تجمع <strong>Quantomatter</strong> المعلومات وتستخدمها وتحفظها وتحميها عند استخدامك تطبيق <strong>Qalart</strong> للهاتف المحمول وصفحة الويب والخدمات المرتبطة به.',
    body: `
<section class="legal-card" id="sec-1"><h2>1. من نحن</h2>
<p><strong>Qalart</strong> من تطوير <strong>Quantomatter</strong> وتشغيلها (<a href="https://quantomatter.uk" rel="noopener noreferrer">quantomatter.uk</a>). لأي سؤال عن الخصوصية أو أي طلب يتعلق بالبيانات، تواصل معنا عبر <a href="mailto:support@quantomatter.uk">support@quantomatter.uk</a>.</p></section>
<section class="legal-card" id="sec-2"><h2>2. المعلومات التي نجمعها</h2>
<ul>
<li><strong>معلومات حساب المشغّل (تسجيل الدخول عبر Google):</strong> عند تسجيل دخولك كمشغّل متجر باستخدام Google، نتلقى معرّف مستخدم Firebase واسم العرض والبريد الإلكتروني لغرض مصادقة مساحة عملك وإدارة وصول الفريق فقط.</li>
<li><strong>استخدام الزبائن (لا يلزم حساب):</strong> يمكن للزبائن الانضمام إلى الطوابير عبر رمز QR أو رمز طابور من ستة أحرف دون إنشاء حساب. يقدّم الزبائن اسمًا اختياريًا للعرض في تذكرتهم ومعرّفًا مجهولًا للجهاز يُستخدم لإشعارات الدور ومنع إساءة الاستخدام.</li>
<li><strong>صفحة الويب للزبون:</strong> من يمسح رمز QR للمحل بمتصفح الهاتف، دون حساب ودون تثبيت أي شيء، يأخذ رقمًا في صفحة ويب. تحتفظ صفحة الويب في هذا المتصفح برقم عشوائي لهذا المتصفح، وبالاسم الذي كتبه الزبون، وبالتذكرة الحالية مع مفتاحها. لا حساب ولا ملفات تعريف ارتباط ولا إعلانات. ومسح بيانات هذا الموقع في المتصفح يزيل هذه العناصر.</li>
<li><strong>إشعارات صفحة الويب:</strong> إذا فعّل الزبون الإشعارات، يُحفظ العنوان الذي يعطيه المتصفح مع التذكرة ويُحذف عندما تنتهي التذكرة. وتُسلَّم الإشعارات عبر خدمة الإشعارات الفورية الخاصة بصانع المتصفح (مثل Google أو Apple أو Mozilla).</li>
<li><strong>زبائن يضيفهم المحل:</strong> عندما يضيف المحل زبونًا لا هاتف له، يُحفظ الاسم الذي كتبه المحل على التذكرة، مثل اسم التذاكر الأخرى.</li>
<li><strong>بيانات المتجر والتشغيل:</strong> ملف المتجر، والطوابير والطوابير الفرعية، وعناصر القائمة/الكتالوج وصور المنتجات المرفوعة، وطلبات الزبائن، والمصروفات التشغيلية المسجلة، ودعوات أعضاء الفريق بالبريد الإلكتروني، والسجلات المؤرشفة التي تختار الاحتفاظ بها.</li>
<li><strong>الإشعارات الفورية والتفضيلات:</strong> رموز أجهزة Firebase Cloud Messaging (FCM) (عند تفعيل الإشعارات) وتفضيلات التطبيق مثل اللغة والعملة والمظهر والصوت والاهتزاز.</li>
<li><strong>أذونات الكاميرا والشبكة المحلية:</strong> يُستخدم الوصول إلى الكاميرا فقط عند مسح رموز QR للطوابير أو تصوير عناصر القائمة. ويُستخدم الوصول إلى الشبكة المحلية فقط عند توصيل طابعة حرارية ESC/POS بمقاس 80 مم أو استضافة شاشة التلفاز المحلية عبر Wi-Fi.</li>
</ul></section>
<section class="legal-card" id="sec-3"><h2>3. كيف نستخدم المعلومات</h2>
<ul>
<li>تشغيل الطوابير الفورية وتنبيهات الدور وصواني الطلب المسبق ومزامنة شبابيك الفريق.</li>
<li>حساب المبيعات والمصروفات وملخصات الربح داخل مساحة عمل المشغّل الخاصة بك.</li>
<li>إرسال إشعارات الدور ودعوات الفريق وفقًا لإعدادات الإشعارات لديك.</li>
<li>منع إزعاج الطوابير وتنفيذ الحظر على الأجهزة التي يضبطها مشغلو المتجر.</li>
</ul></section>
<section class="legal-card" id="sec-4"><h2>4. مشاركة البيانات والإعلانات</h2>
<p><strong>لا تبيع Quantomatter بياناتك الشخصية ولا تشارك بيانات المستخدمين مع معلنين خارجيين.</strong> لا تتم معالجة البيانات إلا عبر مزوّدي البنية التحتية الأساسيين اللازمين لتشغيل Qalart (مثل Google Firebase للمصادقة/الإشعارات الفورية، وCloudflare لاستضافة الواجهة البرمجية/قاعدة البيانات، وOracle Cloud لتخزين الصور والتحديثات المباشرة)، وذلك حصرًا عبر اتصالات HTTPS مشفّرة.</p></section>
<section class="legal-card" id="sec-5"><h2>5. التخزين المحلي على الجهاز</h2>
<p>تُخزَّن حالة الطابور الحديثة وبيانات المتجر والتفضيلات محليًا على جهازك ليبقى Qalart سريعًا ومتجاوبًا. يؤدي تسجيل الخروج أو مسح بيانات التطبيق إلى إزالة هذا التخزين المؤقت من الجهاز.</p></section>
<section class="legal-card" id="sec-6"><h2>6. الاحتفاظ بالبيانات وحذف الحساب</h2>
<p>يمكنك حذف حساب مشغّل Qalart وكل بيانات المتجر المرتبطة به نهائيًا في أي وقت من داخل التطبيق (<strong>الإعدادات → الحساب → حذف الحساب</strong>) أو بمراسلة <a href="mailto:support@quantomatter.uk">support@quantomatter.uk</a> عبر البريد الإلكتروني. تتوفر التعليمات التفصيلية خطوة بخطوة وتفاصيل حذف البيانات على <a href="/ar/delete-account">صفحة حذف الحساب والبيانات</a>.</p></section>
<section class="legal-card" id="sec-7"><h2>7. خصوصية الأطفال</h2>
<p>Qalart أداة لإدارة الأعمال والشبابيك وليست موجّهة إلى الأطفال دون 13 عامًا، ولا نجمع عن قصد معلومات شخصية من الأطفال.</p></section>
<section class="legal-card" id="sec-8"><h2>8. تواصل معنا</h2>
<p>إذا كانت لديك أي أسئلة حول سياسة الخصوصية هذه أو أردت ممارسة حقوقك المتعلقة بالخصوصية، راسلنا عبر <a href="mailto:support@quantomatter.uk">support@quantomatter.uk</a>.</p></section>`
  },
  terms: {
    notice: 'إذا اختلفت هذه النسخة العربية عن النص الإنجليزي، فالنص الإنجليزي هو المعتمد.',
    date: 'تاريخ السريان: أبريل 2026',
    h1: 'شروط الخدمة',
    lead: 'تنظّم هذه الشروط استخدامك تطبيق <strong>Qalart</strong> للهاتف المحمول والخدمات الإلكترونية التي تقدّمها <strong>Quantomatter</strong>.',
    body: `
<section class="legal-card" id="sec-1"><h2>1. استخدام Qalart</h2>
<p>يقدّم Qalart إدارة الطوابير وتذاكر الزبائن وأدوات الطلب المسبق وتتبّع المحفظة/المصروفات وعرض شاشة التلفاز المحلية والتعاون ضمن الفريق للمقاهي والمطاعم وشبابيك الخدمة. باستخدامك Qalart فإنك توافق على إدارة الشبابيك بعدل والحفاظ على دقة بيانات متجرك.</p></section>
<section class="legal-card" id="sec-2"><h2>2. الشبابيك ووصول الفريق</h2>
<p>تخضع الشبابيك الفردية للحدود المعروضة داخل التطبيق. تتطلب الشبابيك المشتركة ضمن الفريق عضوية فريق نشطة. رموز الطوابير وتذاكر الزبائن مخصّصة لمتجرك وزبائنه فقط.</p></section>
<section class="legal-card" id="sec-3"><h2>3. الطلبات والدفع</h2>
<p>عناصر الطلب المسبق وإجماليات المبيعات والمصروفات المسجلة هي سجلات تديرها داخل Qalart. لا يعالج Qalart مدفوعات بطاقات الائتمان/الخصم ولا يحتفظ بأموال الزبائن؛ سوِّ جميع مدفوعات الزبائن مباشرة عند شباكك.</p></section>
<section class="legal-card" id="sec-4"><h2>4. الاستخدام المقبول</h2>
<p>لا تحاول تعطيل الطوابير أو إرسال تذاكر زبائن مزعجة أو انتحال هوية أعمال أخرى أو إساءة استخدام دعوات الفريق. يجوز لـ Quantomatter تقييد الحسابات التي تسيء استخدام الخدمة أو تعليقها.</p></section>
<section class="legal-card" id="sec-5"><h2>5. التوفر والتحديثات</h2>
<p>قد تتطور الميزات بمرور الوقت. وبينما نحرص على أن يبقى Qalart موثوقًا وسريعًا، تُقدَّم الخدمة «كما هي» دون ضمان توفر متواصل دون انقطاع.</p></section>
<section class="legal-card" id="sec-6"><h2>6. التواصل</h2>
<p>يمكن توجيه الأسئلة المتعلقة بهذه الشروط إلى <a href="mailto:support@quantomatter.uk">support@quantomatter.uk</a>.</p></section>`
  },
  'delete-account': {
    notice: 'إذا اختلفت هذه النسخة العربية عن النص الإنجليزي، فالنص الإنجليزي هو المعتمد.',
    date: '',
    h1: 'احذف حسابك وبياناتك في Qalart',
    lead: 'توضح هذه الصفحة كيف يمكن لمستخدمي تطبيق <strong>Qalart</strong> (من تطوير <strong>Quantomatter</strong>) حذف حساب المشغّل وكل البيانات المرتبطة به نهائيًا، إما فورًا داخل التطبيق أو بطلب عبر البريد الإلكتروني.',
    body: `
<section class="legal-card" id="sec-1"><h2>الخيار 1: احذف حسابك فورًا في تطبيق Qalart</h2>
<ol>
<li>افتح تطبيق <strong>Qalart</strong> على جهاز أندرويد وأنت مسجّل الدخول بحساب Google.</li>
<li>ثم اضغط زر <strong>القائمة</strong> واختر <strong>الإعدادات</strong>.</li>
<li>انتقل إلى قسم <strong>الحساب</strong> واضغط <strong>حذف الحساب</strong>.</li>
<li>راجع الملخص وأكّد الحذف النهائي.</li>
</ol>
<div class="callout">يُحذف حساب مشغّل Qalart وكل بيانات الخادم المرتبطة به <strong>فورًا ونهائيًا</strong> عند التأكيد.</div></section>
<section class="legal-card" id="sec-2"><h2>الخيار 2: اطلب حذف الحساب دون فتح التطبيق</h2>
<p>إذا لم يعد تطبيق Qalart مثبتًا لديك أو لم تستطع الوصول إلى جهازك، يمكنك طلب حذف الحساب بمراسلة فريق دعم <strong>Quantomatter</strong> مباشرة عبر البريد الإلكتروني:</p>
<ol>
<li>أرسل بريدًا إلكترونيًا إلى <a href="mailto:support@quantomatter.uk?subject=Qalart%20Account%20Deletion%20Request"><strong>support@quantomatter.uk</strong></a> من عنوان Google المرتبط بحساب Qalart.</li>
<li>ضع في سطر الموضوع: <strong>Qalart Account Deletion Request</strong>.</li>
<li>اذكر اسم متجرك (اختياري) لمساعدتنا على التحقق من الملكية بسرعة.</li>
</ol>
<p>نتحقق من ملكية الحساب ونكمل الحذف النهائي خلال <strong>7 أيام</strong>، ثم نرسل لك بريد تأكيد.</p>
<a class="bt" href="mailto:support@quantomatter.uk?subject=Qalart%20Account%20Deletion%20Request">اطلب الحذف عبر البريد الإلكتروني</a></section>
<section class="legal-card" id="sec-3"><h2>البيانات المحذوفة ومدة الاحتفاظ بها</h2>
<p>عند حذف حساب Qalart (داخل التطبيق أو بطلب عبر البريد الإلكتروني)، تزيل <strong>Quantomatter</strong> نهائيًا كل البيانات المرتبطة بحسابك:</p>
<table>
<thead><tr><th>فئة البيانات</th><th>الإجراء عند حذف الحساب</th><th>مدة الاحتفاظ</th></tr></thead>
<tbody>
<tr><td data-label="فئة البيانات"><strong>سجل الحساب والمصادقة</strong> (معرّف Google UID والبريد الإلكتروني والملف الشخصي)</td><td data-label="الإجراء عند حذف الحساب">يُحذف نهائيًا من خوادم Qalart</td><td data-label="مدة الاحتفاظ">0 يوم (يُحذف فورًا)</td></tr>
<tr><td data-label="فئة البيانات"><strong>ملف المتجر وإعداداته</strong> (اسم المتجر والعملة والتخصص والمظهر)</td><td data-label="الإجراء عند حذف الحساب">يُحذف نهائيًا</td><td data-label="مدة الاحتفاظ">0 يوم (يُحذف فورًا)</td></tr>
<tr><td data-label="فئة البيانات"><strong>الطوابير والطوابير الفرعية والأرشيفات</strong> (الطوابير النشطة والمغلقة وسجل التذاكر وحظر الأجهزة)</td><td data-label="الإجراء عند حذف الحساب">يُحذف نهائيًا</td><td data-label="مدة الاحتفاظ">0 يوم (يُحذف فورًا)</td></tr>
<tr><td data-label="فئة البيانات"><strong>كتالوج المنتجات والصور</strong> (الفئات وعناصر القائمة والمتغيرات وصور العناصر المرفوعة)</td><td data-label="الإجراء عند حذف الحساب">يُحذف نهائيًا من قاعدة البيانات ومساحة تخزين الكائنات</td><td data-label="مدة الاحتفاظ">0 يوم (يُحذف فورًا)</td></tr>
<tr><td data-label="فئة البيانات"><strong>المحفظة والطلبات والمصروفات</strong> (إجماليات الطلبات والأعباء التشغيلية المسجلة والإعدادات المسبقة والأهداف)</td><td data-label="الإجراء عند حذف الحساب">يُحذف نهائيًا</td><td data-label="مدة الاحتفاظ">0 يوم (يُحذف فورًا)</td></tr>
<tr><td data-label="فئة البيانات"><strong>عضويات الفريق والدعوات</strong></td><td data-label="الإجراء عند حذف الحساب">تُزال من الفرق المملوكة/المنضم إليها وتُلغى الدعوات المعلّقة</td><td data-label="مدة الاحتفاظ">0 يوم (يُحذف فورًا)</td></tr>
<tr><td data-label="فئة البيانات"><strong>تذاكر الزبائن (دون حساب)</strong></td><td data-label="الإجراء عند حذف الحساب">لا ينشئ الزبائن حسابات؛ يُمسح التخزين المؤقت المحلي على الجهاز عند تسجيل الخروج أو إلغاء تثبيت Qalart</td><td data-label="مدة الاحتفاظ">تنتهي تذاكر الزبائن المغلقة تلقائيًا وتُحذف وفق جدول دوري</td></tr>
</tbody></table>
<div class="callout warn">حذف الحساب نهائي ولا يمكن التراجع عنه. لا تُحفظ أي نسخ احتياطية من بيانات المتجر أو الحساب الشخصي المحذوفة بعد اكتمال الحذف.</div></section>
<section class="legal-card" id="sec-4"><h2>تواصل مع Quantomatter</h2>
<p>التطبيق: <strong>Qalart</strong> · المطوّر: <strong>Quantomatter</strong><br>الدعم واستفسارات الخصوصية: <a href="mailto:support@quantomatter.uk">support@quantomatter.uk</a></p></section>`
  },
  support: {
    notice: 'إذا اختلفت هذه النسخة العربية عن النص الإنجليزي، فالنص الإنجليزي هو المعتمد.',
    date: '',
    h1: 'كيف يمكننا مساعدتك؟',
    lead: 'هل تحتاج إلى مساعدة في طوابير Qalart أو شاشة التلفاز المباشرة أو طباعة الإيصالات الحرارية 80 مم أو دعوات الفريق أو حسابك؟',
    cta: { href: 'mailto:support@quantomatter.uk?subject=Qalart%20Support', label: 'راسل support@quantomatter.uk' },
    body: `
<section class="legal-card" id="sec-1"><h2>مساعدة سريعة</h2>
<ul>
<li><strong>الانضمام إلى طابور:</strong> يمسح الزبائن رمز QR عند الشباك أو يدخلون رمز الطابور المكوّن من 6 أحرف دون إنشاء حساب.</li>
<li><strong>إعداد الطابعة الحرارية:</strong> وصّل طابعة ESC/POS بمقاس 80 مم عبر Wi-Fi المحلي باستخدام عنوان IPv4 الخاص بها (عادةً المنفذ 9100) وشغّل اختبار الطباعة من إعدادات المتجر.</li>
<li><strong>حذف الحساب:</strong> احذف حسابك في أي وقت من التطبيق عبر <strong>الإعدادات → الحساب → حذف الحساب</strong>، أو اتبع التعليمات في <a href="/ar/delete-account">صفحة حذف الحساب</a>.</li>
</ul></section>
<section class="legal-card" id="sec-2"><h2>تواصل مباشر</h2>
<p>المطوّر: <strong>Quantomatter</strong><br>بريد الدعم: <a href="mailto:support@quantomatter.uk">support@quantomatter.uk</a><br>الموقع: <a href="https://quantomatter.uk" rel="noopener noreferrer">quantomatter.uk</a></p></section>`
  }
};

export const LEGAL_META = {
  privacy: { en: { date: 'Effective Date: April 2026' }, ar: {} },
  terms: { en: { date: 'Effective Date: April 2026' }, ar: {} },
  'delete-account': { en: { date: '' }, ar: {} },
  support: { en: { date: '' }, ar: {} }
};
