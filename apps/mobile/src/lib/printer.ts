import { Capacitor, registerPlugin } from '@capacitor/core';
import type { CurrencyCode, LocaleCode, Ticket, TicketOrderItem } from '@qalart/shared';
import { formatMoneyText } from '@/v3/screens/operator/helpers';

export type PosterSize = 'a4' | 'a5' | 'table_tent';

export type KitchenItemChange = 'none' | 'added' | 'removed' | 'changed';

export interface ReceiptLineItemPayload {
  name: string;
  qty: number;
  unitPriceText: string;
  lineTotalText: string;
  variantLabel?: string;
}

export interface KitchenTicketLineItemPayload {
  name: string;
  qty: number;
  variantLabel?: string;
  previousQty?: number;
  change?: KitchenItemChange;
}

export interface PrintKitchenTicketOptions {
  storeName: string;
  queueName?: string;
  subQueueName?: string;
  ticketCode: string;
  guestName?: string;
  timestamp?: string;
  items: KitchenTicketLineItemPayload[];
  locale?: LocaleCode;
  printerIp?: string;
  printerPort?: number;
  forcePdf?: boolean;
}

export interface PrintReceiptOptions {
  storeName: string;
  storePhone?: string;
  storeAddress?: string;
  queueName?: string;
  subQueueName?: string;
  ticketCode: string;
  guestName?: string;
  timestamp?: string;
  items?: ReceiptLineItemPayload[];
  subtotalText?: string;
  totalText?: string;
  receiptFooter?: string;
  /** Queue code printed as a join QR at the end of the receipt. */
  joinCode?: string;
  locale?: LocaleCode;
  printerIp?: string;
  printerPort?: number;
  forcePdf?: boolean;
}

export interface TestPrintOptions {
  storeName?: string;
  locale?: LocaleCode;
  printerIp?: string;
  printerPort?: number;
  forcePdf?: boolean;
}

export interface PrintQrPosterOptions {
  storeName: string;
  queueName: string;
  code: string;
  inviteToken?: string;
  size: PosterSize;
  locale?: LocaleCode;
  /** Optional `#RGB` or `#RRGGBB` theme background colour. */
  colorHex?: string;
  /** Optional base64 or data-URI PNG/JPEG/WebP cutout picture (max 2 MB decoded). */
  imageBase64?: string;
  /** Optional MIME type hint when `imageBase64` is raw base64 without a data URI header. */
  imageMimeType?: 'image/png' | 'image/jpeg' | 'image/webp';
  /** Uploaded photo without a prepared background: print as the rounded square card. */
  framed?: boolean;
}

export interface PrintResult {
  ok: boolean;
  mode: 'thermal' | 'pdf';
  ip?: string;
  port?: number;
  fallbackReason?: string;
  error?: string;
}

export interface PrintQrPosterResult {
  ok: boolean;
  mode: 'pdf';
  size: PosterSize;
  joinPayload?: string;
  error?: string;
}

export interface SaveFileToDownloadsOptions {
  filename: string;
  mimeType: string;
  base64: string;
}

export interface SaveFileToDownloadsResult {
  ok: boolean;
  filename?: string;
  uri?: string;
  sizeBytes?: number;
  error?: string;
}

export interface OpenDownloadedFileOptions {
  uri?: string;
  mimeType?: string;
}

export interface OpenDownloadedFileResult {
  ok: boolean;
  mode?: 'viewer' | 'downloads';
  error?: string;
}

interface QalartPrinterNativePlugin {
  printReceipt(options: PrintReceiptOptions): Promise<PrintResult>;
  printKitchenTicket(options: PrintKitchenTicketOptions): Promise<PrintResult>;
  testPrint(options: TestPrintOptions): Promise<PrintResult>;
  printQrPoster(options: PrintQrPosterOptions): Promise<PrintQrPosterResult>;
  saveFileToDownloads(options: SaveFileToDownloadsOptions): Promise<SaveFileToDownloadsResult>;
  openDownloadedFile(options: OpenDownloadedFileOptions): Promise<OpenDownloadedFileResult>;
}

const NativePrinter = registerPlugin<QalartPrinterNativePlugin>('QalartPrinter');

export function saveNativeFileToDownloads(
  options: SaveFileToDownloadsOptions,
): Promise<SaveFileToDownloadsResult> {
  return NativePrinter.saveFileToDownloads(options);
}

export function openNativeDownloadedFile(
  options: OpenDownloadedFileOptions,
): Promise<OpenDownloadedFileResult> {
  return NativePrinter.openDownloadedFile(options);
}

export interface QalartPrinterBridge {
  printReceipt(options: PrintReceiptOptions): Promise<PrintResult>;
  printKitchenTicket?(options: PrintKitchenTicketOptions): Promise<PrintResult>;
  testPrint(options: TestPrintOptions): Promise<PrintResult>;
  printQrPoster(options: PrintQrPosterOptions): Promise<PrintQrPosterResult>;
}

/** This phone's own printer, or the one saved with the store when it has none. */
export function pickPrinter(
  own: { printerIp: string; printerPort: number },
  shared?: { printerIp?: string | null; printerPort?: number | null } | null,
): { printerIp?: string; printerPort: number } {
  if (own.printerIp) return { printerIp: own.printerIp, printerPort: own.printerPort };
  if (shared?.printerIp) {
    return { printerIp: shared.printerIp, printerPort: shared.printerPort || 9100 };
  }
  return { printerPort: own.printerPort || 9100 };
}

export function formatLocalReceiptTimestamp(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function buildReceiptOptionsFromTicket(input: {
  storeName: string;
  storePhone?: string;
  storeAddress?: string;
  receiptFooter?: string;
  queueName: string;
  subQueueName?: string | null;
  joinCode?: string;
  currency: CurrencyCode;
  locale: LocaleCode;
  ticket: Ticket;
  printerIp?: string;
  printerPort?: number;
  now?: Date;
}): PrintReceiptOptions {
  const { ticket, currency, locale } = input;
  const items: ReceiptLineItemPayload[] = (ticket.orderItems ?? []).map((line) => ({
    name: line.name,
    qty: line.qty,
    unitPriceText: formatMoneyText(line.unitPriceMinor, currency, locale),
    lineTotalText: formatMoneyText(line.lineTotalMinor, currency, locale),
    ...(line.variantLabel ? { variantLabel: line.variantLabel } : {}),
  }));
  const totalMinor = ticket.orderTotalMinor ?? 0;
  return {
    storeName: input.storeName,
    ...(input.storePhone ? { storePhone: input.storePhone } : {}),
    ...(input.storeAddress ? { storeAddress: input.storeAddress } : {}),
    ...(input.receiptFooter ? { receiptFooter: input.receiptFooter } : {}),
    ...(input.joinCode ? { joinCode: input.joinCode } : {}),
    queueName: input.queueName,
    ...(input.subQueueName ? { subQueueName: input.subQueueName } : {}),
    ticketCode: ticket.code,
    ...(ticket.guestName ? { guestName: ticket.guestName } : {}),
    timestamp: formatLocalReceiptTimestamp(input.now),
    items,
    ...(totalMinor > 0
      ? {
          subtotalText: formatMoneyText(totalMinor, currency, locale),
          totalText: formatMoneyText(totalMinor, currency, locale),
        }
      : {}),
    locale: input.locale,
    ...(input.printerIp ? { printerIp: input.printerIp } : {}),
    printerPort: input.printerPort ?? 9100,
  };
}

function lineKey(line: TicketOrderItem): string {
  return `${line.itemId}::${line.variantId ?? ''}`;
}

export function diffKitchenOrderItems(
  currentItems: readonly TicketOrderItem[],
  proposedItems?: readonly TicketOrderItem[] | null,
): KitchenTicketLineItemPayload[] {
  if (!proposedItems) {
    return currentItems.map((line) => ({
      name: line.name,
      qty: line.qty,
      ...(line.variantLabel ? { variantLabel: line.variantLabel } : {}),
      change: 'none',
    }));
  }

  const prevMap = new Map<string, TicketOrderItem>();
  for (const line of currentItems) {
    prevMap.set(lineKey(line), line);
  }
  const seen = new Set<string>();
  const result: KitchenTicketLineItemPayload[] = [];

  for (const next of proposedItems) {
    const key = lineKey(next);
    seen.add(key);
    const prev = prevMap.get(key);
    if (!prev) {
      result.push({
        name: next.name,
        qty: next.qty,
        ...(next.variantLabel ? { variantLabel: next.variantLabel } : {}),
        previousQty: 0,
        change: 'added',
      });
    } else if (prev.qty !== next.qty) {
      result.push({
        name: next.name,
        qty: next.qty,
        ...(next.variantLabel ? { variantLabel: next.variantLabel } : {}),
        previousQty: prev.qty,
        change: 'changed',
      });
    } else {
      result.push({
        name: next.name,
        qty: next.qty,
        ...(next.variantLabel ? { variantLabel: next.variantLabel } : {}),
        change: 'none',
      });
    }
  }

  for (const prev of currentItems) {
    if (!seen.has(lineKey(prev))) {
      result.push({
        name: prev.name,
        qty: 0,
        ...(prev.variantLabel ? { variantLabel: prev.variantLabel } : {}),
        previousQty: prev.qty,
        change: 'removed',
      });
    }
  }

  return result;
}

export function buildKitchenTicketOptionsFromTicket(input: {
  storeName: string;
  queueName: string;
  subQueueName?: string | null;
  locale: LocaleCode;
  ticket: Ticket;
  printerIp?: string;
  printerPort?: number;
  now?: Date;
  forcePdf?: boolean;
}): PrintKitchenTicketOptions {
  const { ticket } = input;
  const items = diffKitchenOrderItems(
    ticket.orderItems ?? [],
    ticket.pendingChange?.items ?? null,
  );
  return {
    storeName: input.storeName,
    queueName: input.queueName,
    ...(input.subQueueName ? { subQueueName: input.subQueueName } : {}),
    ticketCode: ticket.code,
    ...(ticket.guestName ? { guestName: ticket.guestName } : {}),
    timestamp: formatLocalReceiptTimestamp(input.now),
    items,
    locale: input.locale,
    ...(input.printerIp ? { printerIp: input.printerIp } : {}),
    printerPort: input.printerPort ?? 9100,
    ...(input.forcePdf ? { forcePdf: true } : {}),
  };
}

export function printKitchenTicket(
  options: PrintKitchenTicketOptions,
): Promise<PrintResult> {
  return capacitorPrinterBridge.printKitchenTicket!(options);
}

export const capacitorPrinterBridge: QalartPrinterBridge = {
  async printReceipt(options: PrintReceiptOptions): Promise<PrintResult> {
    if (!Capacitor.isNativePlatform()) {
      return { ok: true, mode: 'pdf', fallbackReason: 'web_preview' };
    }
    try {
      return await NativePrinter.printReceipt(options);
    } catch (err) {
      return {
        ok: false,
        mode: 'pdf',
        error: err instanceof Error ? err.message : 'Print failed',
      };
    }
  },

  async printKitchenTicket(options: PrintKitchenTicketOptions): Promise<PrintResult> {
    if (!Capacitor.isNativePlatform()) {
      return { ok: true, mode: 'pdf', fallbackReason: 'web_preview' };
    }
    try {
      return await NativePrinter.printKitchenTicket(options);
    } catch (err) {
      return {
        ok: false,
        mode: 'pdf',
        error: err instanceof Error ? err.message : 'Kitchen ticket print failed',
      };
    }
  },

  async testPrint(options: TestPrintOptions): Promise<PrintResult> {
    if (!Capacitor.isNativePlatform()) {
      return { ok: true, mode: 'pdf', fallbackReason: 'web_preview' };
    }
    try {
      return await NativePrinter.testPrint(options);
    } catch (err) {
      return {
        ok: false,
        mode: 'pdf',
        error: err instanceof Error ? err.message : 'Test print failed',
      };
    }
  },

  async printQrPoster(options: PrintQrPosterOptions): Promise<PrintQrPosterResult> {
    if (!Capacitor.isNativePlatform()) {
      const joinPayload = options.inviteToken
        ? `qalart://join?code=${options.code.toUpperCase()}&t=${options.inviteToken}`
        : `qalart://join?code=${options.code.toUpperCase()}`;
      return { ok: true, mode: 'pdf', size: options.size, joinPayload };
    }
    try {
      return await NativePrinter.printQrPoster(options);
    } catch (err) {
      return {
        ok: false,
        mode: 'pdf',
        size: options.size,
        error: err instanceof Error ? err.message : 'Poster print failed',
      };
    }
  },
};
