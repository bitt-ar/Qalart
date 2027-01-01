// Strings for the web join page. COPIED holds the app's own wording (packages/shared/src/i18n.ts);
// NEW holds the web-only texts in all six languages, with CLDR plural forms where a count is shown.
import { COPIED } from './strings-data.mjs';

export const LOCALES = ['en', 'ar', 'fr', 'es', 'de', 'tr'];
export const RTL = new Set(['ar']);

const NEW = {
  en: {
    take: 'Take a number',
    newNumber: 'Take a new number',
    soundAtTurn: 'Sound at my turn',
    keepOpen: 'Keep this page open so we can call you',
    notifyLocked: 'Notify me when locked',
    ios1: 'Tap the browser’s Share button',
    ios2: 'Choose “Add to Home Screen” (it may be under “More”)',
    ios3: 'Open Qalart from the Home Screen and allow notifications',
    pushOn: 'Notifications on — we’ll alert you even when locked',
    pushDenied: 'Notifications are blocked. Allow them in your browser settings to be alerted when locked.',
    tooMany: 'Too many requests. Please wait a moment and try again.',
    network: 'No connection. Check your internet and try again.',
    genericError: 'Something went wrong. Please try again.',
    getApp: 'Get the Qalart app on Google Play',
    chooseSub: 'Choose a sub-queue',
    gotIt: 'Got it',
    iosTitle: 'Notify me when locked',
  },
  ar: {
    take: 'خذ رقمًا',
    newNumber: 'خذ رقمًا جديدًا',
    soundAtTurn: 'صوت عند الدور',
    keepOpen: 'أبقِ هذه الصفحة مفتوحة ليصلك النداء',
    notifyLocked: 'نبّهني والهاتف مقفل',
    ios1: 'اضغط زر المشاركة في المتصفح',
    ios2: 'اختر «إضافة إلى الشاشة الرئيسية» (قد تجدها تحت «المزيد»)',
    ios3: 'افتح Qalart من الشاشة الرئيسية واسمح بالإشعارات',
    pushOn: 'الإشعارات مفعّلة — سننبّهك حتى والهاتف مقفل',
    pushDenied: 'الإشعارات محظورة. اسمح بها في إعدادات المتصفح ليصلك التنبيه والهاتف مقفل.',
    tooMany: 'طلبات كثيرة جدًا. انتظر قليلًا وحاول مرة أخرى.',
    network: 'لا يوجد اتصال. تحقق من الإنترنت وحاول مرة أخرى.',
    genericError: 'حدث خطأ. حاول مرة أخرى.',
    getApp: 'احصل على تطبيق Qalart على Google Play',
    chooseSub: 'اختر طابورًا فرعيًا',
    gotIt: 'فهمت',
    iosTitle: 'إشعار والهاتف مقفل',
  },
  fr: {
    take: 'Prendre un numéro',
    newNumber: 'Prendre un nouveau numéro',
    soundAtTurn: 'Sonner à mon tour',
    keepOpen: 'Gardez cette page ouverte pour que nous puissions vous appeler',
    notifyLocked: 'Me prévenir quand l’écran est verrouillé',
    ios1: 'Touchez le bouton Partager du navigateur',
    ios2: 'Choisissez « Ajouter à l’écran d’accueil » (parfois sous « Plus »)',
    ios3: 'Ouvrez Qalart depuis l’écran d’accueil et autorisez les notifications',
    pushOn: 'Notifications activées — nous vous alerterons même écran verrouillé',
    pushDenied: 'Les notifications sont bloquées. Autorisez-les dans les réglages de votre navigateur pour être alerté écran verrouillé.',
    tooMany: 'Trop de demandes. Veuillez patienter un instant puis réessayer.',
    network: 'Pas de connexion. Vérifiez votre connexion Internet et réessayez.',
    genericError: 'Une erreur s’est produite. Veuillez réessayer.',
    getApp: 'Télécharger l’application Qalart sur Google Play',
    chooseSub: 'Choisir une sous-file',
    gotIt: 'Compris',
    iosTitle: 'Me prévenir quand l’écran est verrouillé',
  },
  es: {
    take: 'Tomar un número',
    newNumber: 'Tomar un número nuevo',
    soundAtTurn: 'Sonar en mi turno',
    keepOpen: 'Mantén esta página abierta para que podamos llamarte',
    notifyLocked: 'Avísame con la pantalla bloqueada',
    ios1: 'Toca el botón Compartir del navegador',
    ios2: 'Elige «Añadir a la pantalla de inicio» (puede estar en «Más»)',
    ios3: 'Abre Qalart desde la pantalla de inicio y permite las notificaciones',
    pushOn: 'Notificaciones activadas: te avisaremos incluso con la pantalla bloqueada',
    pushDenied: 'Las notificaciones están bloqueadas. Permítelas en los ajustes de tu navegador para recibir el aviso con la pantalla bloqueada.',
    tooMany: 'Demasiadas solicitudes. Espera un momento y vuelve a intentarlo.',
    network: 'Sin conexión. Comprueba tu conexión a internet e inténtalo de nuevo.',
    genericError: 'Algo salió mal. Inténtalo de nuevo.',
    getApp: 'Obtén la app de Qalart en Google Play',
    chooseSub: 'Elige una subfila',
    gotIt: 'Entendido',
    iosTitle: 'Avísame con la pantalla bloqueada',
  },
  de: {
    take: 'Nummer ziehen',
    newNumber: 'Neue Nummer ziehen',
    soundAtTurn: 'Klingeln, wenn ich dran bin',
    keepOpen: 'Lass diese Seite offen, damit wir dich aufrufen können',
    notifyLocked: 'Benachrichtigen, wenn gesperrt',
    ios1: 'Tippe auf die Teilen-Schaltfläche des Browsers',
    ios2: 'Wähle „Zum Startbildschirm hinzufügen“ (eventuell unter „Mehr“)',
    ios3: 'Öffne Qalart vom Startbildschirm und erlaube Benachrichtigungen',
    pushOn: 'Benachrichtigungen aktiviert — wir melden uns auch bei gesperrtem Handy',
    pushDenied: 'Benachrichtigungen sind blockiert. Erlaube sie in den Browser-Einstellungen, damit wir dich auch bei gesperrtem Handy erreichen.',
    tooMany: 'Zu viele Anfragen. Warte einen Moment und versuche es erneut.',
    network: 'Keine Verbindung. Prüfe deine Internetverbindung und versuche es erneut.',
    genericError: 'Etwas ist schiefgelaufen. Versuche es erneut.',
    getApp: 'Hol dir die Qalart-App bei Google Play',
    chooseSub: 'Wähle eine Unterwarteschlange',
    gotIt: 'Verstanden',
    iosTitle: 'Benachrichtigen, wenn gesperrt',
  },
  tr: {
    take: 'Numara al',
    newNumber: 'Yeni numara al',
    soundAtTurn: 'Sıram gelince çal',
    keepOpen: 'Çağrılabilmeniz için bu sayfayı açık tutun',
    notifyLocked: 'Kilitliyken bildir',
    ios1: 'Tarayıcının Paylaş düğmesine dokunun',
    ios2: '“Ana ekrana ekle”yi seçin (“Daha Fazla” altında olabilir)',
    ios3: 'Qalart’ı ana ekrandan açın ve bildirimlere izin verin',
    pushOn: 'Bildirimler açık — kilitliyken bile sizi uyaracağız',
    pushDenied: 'Bildirimler engellendi. Kilitliyken uyarılmak için tarayıcı ayarlarından izin verin.',
    tooMany: 'Çok fazla istek. Lütfen biraz bekleyip tekrar deneyin.',
    network: 'Bağlantı yok. İnternet bağlantınızı kontrol edip tekrar deneyin.',
    genericError: 'Bir şeyler ters gitti. Lütfen tekrar deneyin.',
    getApp: 'Qalart uygulamasını Google Play’den edinin',
    chooseSub: 'Bir alt sıra seçin',
    gotIt: 'Anladım',
    iosTitle: 'Kilitliyken bildir',
  },
};

// CLDR plural forms; counts are always shown in Western digits.
const AHEAD = {
  en: { one: '{count} person ahead of you', other: '{count} people ahead of you' },
  ar: {
    zero: 'لا أحد أمامك',
    one: 'شخص واحد أمامك',
    two: 'شخصان أمامك',
    few: '{count} أشخاص أمامك',
    many: '{count} شخصًا أمامك',
    other: '{count} شخص أمامك',
  },
  fr: { one: '{count} personne devant vous', other: '{count} personnes devant vous' },
  es: { one: '{count} persona delante de ti', other: '{count} personas delante de ti' },
  de: { one: '{count} Person vor dir', other: '{count} Personen vor dir' },
  tr: { other: '{count} kişi önünüzde' },
};

const WAITING = {
  en: { other: '{count} waiting now' },
  ar: {
    zero: 'لا ينتظر أحد الآن',
    one: 'شخص واحد ينتظر الآن',
    two: 'شخصان ينتظران الآن',
    few: '{count} ينتظرون الآن',
    many: '{count} شخصًا ينتظر الآن',
    other: '{count} شخص ينتظر الآن',
  },
  fr: { other: '{count} en attente' },
  es: { other: '{count} esperando ahora' },
  de: { other: '{count} warten jetzt' },
  tr: { other: '{count} kişi bekliyor' },
};

export function pickLocale(languages) {
  for (const lang of languages ?? []) {
    const primary = String(lang).toLowerCase().split('-')[0];
    if (LOCALES.includes(primary)) return primary;
  }
  return 'en';
}

export function dirOf(locale) {
  return RTL.has(locale) ? 'rtl' : 'ltr';
}

export function t(locale, key, params) {
  let s = NEW[locale]?.[key] ?? COPIED[locale]?.[key] ?? NEW.en?.[key] ?? COPIED.en?.[key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) s = s.split(`{${k}}`).join(String(v));
  }
  return s;
}

function pluralText(locale, forms, count) {
  const table = forms[locale] ?? forms.en;
  const category = new Intl.PluralRules(locale).select(count);
  const form = table[category] ?? table.other ?? table.one ?? table.zero ?? '';
  return form.split('{count}').join(String(count));
}

export function aheadText(locale, count) {
  return pluralText(locale, AHEAD, count);
}

export function waitingText(locale, count) {
  return pluralText(locale, WAITING, count);
}
