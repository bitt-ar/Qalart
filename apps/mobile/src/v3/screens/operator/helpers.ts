import type {
  CatalogItem,
  CurrencyCode,
  LocaleCode,
  MainQueue,
  Ticket,
  TicketOrderItem,
} from '@qalart/shared';
import { formatCatalogMoney } from '@/lib/input-utils';
import { NO_SHOW_LATE_MS } from '@/lib/motion';
import {
  getAbstractLook,
  lookForItem,
  lookForTicket,
  type LookItemInput,
  type ResolvedLook,
} from '@/v3/look';

/** One product picture everywhere: its look, whether it is the framed card, and its library fallback. */
export function resolveItemPicture(
  item: LookItemInput | null | undefined,
  specialty: string | null | undefined,
): { look: ResolvedLook; framed: boolean; fallbackSrc?: string } {
  const look = lookForItem(item, specialty);
  const framed = look.framed === true;
  if (look.kind !== 'uploaded') return { look, framed };
  return {
    look,
    framed,
    fallbackSrc: lookForItem({ ...item, imagePath: null }, specialty).cutout ?? undefined,
  };
}

export const OPERATOR_LABELS = {
  footerJoin: {
    en: 'Join',
    ar: 'انضمام',
    fr: 'Rejoindre',
    es: 'Unirse',
    de: 'Beitreten',
    tr: 'Katıl',
  },
  backToStore: {
    en: 'Back to My Store',
    ar: 'العودة إلى متجري',
    fr: 'Retour à ma boutique',
    es: 'Volver a mi tienda',
    de: 'Zurück zu meinem Geschäft',
    tr: 'Mağazama dön',
  },
  primaryNav: {
    en: 'Primary navigation',
    ar: 'التنقل الرئيسي',
    fr: 'Navigation principale',
    es: 'Navegación principal',
    de: 'Hauptnavigation',
    tr: 'Ana gezinme',
  },
  notHereYet: {
    en: 'Not here yet?',
    ar: 'لم يحضر بعد؟',
    fr: 'Pas encore là ?',
    es: '¿Aún no llega?',
    de: 'Noch nicht da?',
    tr: 'Henüz gelmedi mi?',
  },
  moveToEnd: {
    en: 'Move to end',
    ar: 'نقل للنهاية',
    fr: 'Mettre à la fin',
    es: 'Mover al final',
    de: 'Ans Ende setzen',
    tr: 'Sona al',
  },
  upNext: {
    en: 'Up next',
    ar: 'التالي في الدور',
    fr: 'Suivants',
    es: 'Siguientes',
    de: 'Als Nächstes',
    tr: 'Sıradakiler',
  },
  today: {
    en: 'Today',
    ar: 'اليوم',
    fr: "Aujourd'hui",
    es: 'Hoy',
    de: 'Heute',
    tr: 'Bugün',
  },
  served: {
    en: 'Served',
    ar: 'تمت خدمته',
    fr: 'Servis',
    es: 'Atendidos',
    de: 'Bedient',
    tr: 'Hizmet',
  },
  sales: {
    en: 'Sales',
    ar: 'المبيعات',
    fr: 'Ventes',
    es: 'Ventas',
    de: 'Umsatz',
    tr: 'Satış',
  },
  noGuestAtCounter: {
    en: 'No guest at the counter',
    ar: 'لا يوجد ضيف على الشباك',
    fr: 'Aucun client au comptoir',
    es: 'Sin cliente en el mostrador',
    de: 'Kein Gast am Schalter',
    tr: 'Gişede misafir yok',
  },
  next: {
    en: 'Next',
    ar: 'التالي',
    fr: 'Suivant',
    es: 'Siguiente',
    de: 'Nächster',
    tr: 'Sıradaki',
  },
  noOneWaiting: {
    en: 'No one is waiting yet. Share your QR code.',
    ar: 'لا يوجد أحد في الانتظار بعد. شارك رمز QR الخاص بك.',
    fr: 'Personne n’attend encore. Partagez votre code QR.',
    es: 'Nadie espera todavía. Comparte tu código QR.',
    de: 'Niemand wartet bisher. Teile deinen QR-Code.',
    tr: 'Henüz bekleyen yok. QR kodunu paylaş.',
  },
  noOneElse: {
    en: 'No one else is waiting.',
    ar: 'لا أحد غيره في الانتظار.',
    fr: 'Personne d’autre n’attend.',
    es: 'No hay nadie más esperando.',
    de: 'Sonst wartet niemand.',
    tr: 'Bekleyen başka kimse yok.',
  },
  newSubQueue: {
    en: 'New sub-queue',
    ar: 'طابور فرعي جديد',
    fr: 'Nouvelle sous-file',
    es: 'Nueva sub-cola',
    de: 'Neue Unterwarteschlange',
    tr: 'Yeni alt sıra',
  },
  lowStock: {
    en: 'Low stock',
    ar: 'مخزون منخفض',
    fr: 'Stock bas',
    es: 'Stock bajo',
    de: 'Wenig Bestand',
    tr: 'Düşük stok',
  },
  all: {
    en: 'All',
    ar: 'الكل',
    fr: 'Tous',
    es: 'Todos',
    de: 'Alle',
    tr: 'Tümü',
  },
  noOrderYet: {
    en: 'No order yet',
    ar: 'بلا طلب بعد',
    fr: 'Sans commande',
    es: 'Sin pedido',
    de: 'Keine Bestellung',
    tr: 'Sipariş yok',
  },
  noOrderTap: {
    en: 'No order yet · tap to add items',
    ar: 'بلا طلب بعد · اضغط لإضافة أصناف',
    fr: 'Sans commande · toucher pour ajouter',
    es: 'Sin pedido · toca para añadir',
    de: 'Keine Bestellung · tippen zum Hinzufügen',
    tr: 'Sipariş yok · ürün eklemek için dokun',
  },
} as const satisfies Record<string, Record<LocaleCode, string>>;

export const NO_GUESTS_IN_SUB: Record<LocaleCode, (name: string) => string> = {
  en: (name) => `No guests in ${name} yet. Share its QR code.`,
  ar: (name) => `لا يوجد ضيوف في ${name} بعد. شارك رمز QR الخاص به.`,
  fr: (name) => `Aucun client dans ${name} encore. Partagez son code QR.`,
  es: (name) => `Aún no hay clientes en ${name}. Comparte su código QR.`,
  de: (name) => `Noch keine Gäste in ${name}. Teile seinen QR-Code.`,
  tr: (name) => `${name} içinde henüz misafir yok. QR kodunu paylaş.`,
};

export function formatStageDigits(codeOrSeq: string | number): string {
  const raw = String(codeOrSeq).trim().replace(/^#/, '');
  if (/^\d+$/.test(raw)) {
    return raw.length >= 3 ? raw : raw.padStart(3, '0');
  }
  return raw;
}

export function formatShortDigits(codeOrSeq: string | number): string {
  const raw = String(codeOrSeq).trim().replace(/^#/, '');
  if (/^\d+$/.test(raw)) {
    return String(Number.parseInt(raw, 10));
  }
  return raw;
}

export function stageDigitScaleClass(digits: string): string {
  const len = digits.length;
  if (len >= 6) return 'v3-gh-xs';
  if (len === 5) return 'v3-gh-sm';
  if (len === 4) return 'v3-gh-md';
  return '';
}

export function waitMinutesLabel(createdAtMs: number, locale: LocaleCode): string | null {
  if (!Number.isFinite(createdAtMs) || createdAtMs <= 0) return null;
  const mins = Math.max(0, Math.floor((Date.now() - createdAtMs) / 60_000));
  return new Intl.NumberFormat(locale === 'ar' ? 'ar-u-nu-latn' : locale, {
    style: 'unit',
    unit: 'minute',
    unitDisplay: 'long',
  }).format(mins);
}

export function isServingTicketLate(ticket: Ticket, nowMs = Date.now()): boolean {
  return (
    ticket.status === 'called' &&
    typeof ticket.calledAtMs === 'number' &&
    ticket.calledAtMs > 0 &&
    nowMs - ticket.calledAtMs >= NO_SHOW_LATE_MS
  );
}

export function resolveTicketLook(
  ticket: Ticket | null | undefined,
  catalogItems: readonly Pick<CatalogItem, 'id' | 'name' | 'imagePath' | 'foodArt'>[],
  specialty: string | null | undefined,
  standard: boolean,
  fallbackSeq = 0,
): ResolvedLook {
  if (standard) {
    return getAbstractLook(ticket?.ticketSeq ?? fallbackSeq);
  }
  return lookForTicket(ticket ?? { ticketSeq: fallbackSeq }, catalogItems, specialty, {
    standard,
  });
}

export interface StageCutout {
  src: string;
  framed: boolean;
  fallbackSrc?: string;
}

export function resolveTicketCutouts(
  ticket: Ticket,
  catalogItems: readonly CatalogItem[],
  specialty: string | null | undefined,
  standard: boolean,
): StageCutout[] {
  if (standard) return [];
  const lines = ticket.orderItems ?? [];
  if (lines.length === 0) {
    const fallback = lookForTicket(ticket, catalogItems, specialty, { standard: false });
    return fallback.cutout ? [{ src: fallback.cutout, framed: fallback.framed === true }] : [];
  }
  const seen = new Set<string>();
  const out: StageCutout[] = [];
  for (const line of lines) {
    const itemMeta = catalogItems.find((c) => c.id === line.itemId);
    const item = {
      id: line.itemId,
      name: line.name,
      imagePath: line.imagePath ?? itemMeta?.imagePath ?? null,
      foodArt: line.foodArt ?? itemMeta?.foodArt ?? null,
    };
    const look = lookForItem(item, specialty);
    if (look.cutout && !seen.has(look.cutout)) {
      seen.add(look.cutout);
      const library = lookForItem({ ...item, imagePath: null }, specialty);
      out.push({
        src: look.cutout,
        framed: look.framed === true,
        fallbackSrc: look.kind === 'uploaded' ? (library.cutout ?? undefined) : undefined,
      });
      if (out.length >= 3) break;
    }
  }
  if (out.length === 0) {
    const fallback = lookForTicket(ticket, catalogItems, specialty, { standard: false });
    if (fallback.cutout) out.push({ src: fallback.cutout, framed: fallback.framed === true });
  }
  return out;
}

export function summarizeOrderItems(
  items: readonly TicketOrderItem[] | undefined,
  maxLines = 2,
  locale: LocaleCode = 'en',
): string {
  if (!items || items.length === 0) return '';
  const shown = items
    .slice(0, maxLines)
    // Each product is isolated, or a name in the other direction takes its neighbour's number.
    .map((line) => `\u2068${line.qty > 1 ? `${line.qty}×\u00a0${line.name}` : line.name}\u2069`)
    .join(locale === 'ar' ? '، ' : ', ');
  const rest = items.length - Math.min(items.length, maxLines);
  // Isolated left-to-right, otherwise Arabic shows "1+" instead of "+1".
  return rest > 0 ? `${shown} \u2066+${rest}\u2069` : shown;
}

export function computePendingChangeDiffCount(ticket: Ticket): number {
  const pending = ticket.pendingChange;
  if (!pending) return 0;
  const orig = ticket.orderItems ?? [];
  const keyOf = (itemId: string, variantId: string | null | undefined) =>
    `${itemId}|${variantId ?? ''}`;
  const map = new Map<string, { oldQty: number; newQty: number }>();
  for (const line of orig) {
    const k = keyOf(line.itemId, line.variantId);
    map.set(k, { oldQty: line.qty, newQty: 0 });
  }
  for (const line of pending.items) {
    const k = keyOf(line.itemId, line.variantId);
    const existing = map.get(k);
    if (existing) existing.newQty = line.qty;
    else map.set(k, { oldQty: 0, newQty: line.qty });
  }
  let diffs = 0;
  map.forEach((v) => {
    if (v.oldQty !== v.newQty) diffs += 1;
  });
  return diffs;
}

export function formatMoneyText(
  minor: number,
  currency: CurrencyCode,
  locale: LocaleCode,
): string {
  if (locale === 'ar') {
    const { num, cur } = formatMoneyParts(minor, currency, locale);
    return `${num} ${cur}`;
  }
  return formatCatalogMoney(minor / 100, currency, locale);
}

/** Arabic shows the local short form (ر.س); the other languages keep the code, as in the design. */
export function currencyLabel(currency: CurrencyCode, locale: LocaleCode): string {
  if (locale !== 'ar') return currency;
  const part = new Intl.NumberFormat('ar-u-nu-latn', { style: 'currency', currency })
    .formatToParts(0)
    .find((x) => x.type === 'currency')?.value;
  const clean = part?.replace(/[\u200e\u200f]/g, '').replace(/\.$/, '').trim();
  return clean || currency;
}

export function formatMoneyParts(
  minor: number,
  currency: CurrencyCode,
  locale: LocaleCode,
): { num: string; cur: string } {
  const major = minor / 100;
  const isWhole = Math.abs(major - Math.round(major)) < 0.001;
  const num = major.toLocaleString(locale === 'ar' ? 'en' : locale, {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: isWhole ? 0 : 2,
  });
  return { num, cur: currencyLabel(currency, locale) };
}

export function formatQueueStatusLabel(
  queue: MainQueue,
  translate: (key: 'queue.statusOpen' | 'queue.statusPaused' | 'queue.statusClosed') => string,
): string {
  if (queue.status === 'closed') return translate('queue.statusClosed');
  if (queue.status === 'paused') return translate('queue.statusPaused');
  return translate('queue.statusOpen');
}
