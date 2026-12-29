import { Capacitor, registerPlugin } from '@capacitor/core';
import type { CurrencyCode, LocaleCode, Ticket } from '@qalart/shared';

export type PosterSize = 'a4' | 'a5' | 'table_tent';

export interface ReceiptLineItemPayload {
  name: string;
  qty: number;
  unitPriceText: string;
  lineTotalText: string;
  variantLabel?: string;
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
  testPrint(options: TestPrintOptions): Promise<PrintResult>;
  printQrPoster(options: PrintQrPosterOptions): Promise<PrintQrPosterResult>;
}

export function formatMoneyText(minorUnits: number, currency: CurrencyCode): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
    }).format(minorUnits / 100);
  } catch {
    return `${(minorUnits / 100).toFixed(2)} ${currency}`;
  }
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
  currency: CurrencyCode;
  locale: LocaleCode;
  ticket: Ticket;
  printerIp?: string;
  printerPort?: number;
  now?: Date;
}): PrintReceiptOptions {
  const { ticket, currency } = input;
  const items: ReceiptLineItemPayload[] = (ticket.orderItems ?? []).map((line) => ({
    name: line.name,
    qty: line.qty,
    unitPriceText: formatMoneyText(line.unitPriceMinor, currency),
    lineTotalText: formatMoneyText(line.lineTotalMinor, currency),
    ...(line.variantLabel ? { variantLabel: line.variantLabel } : {}),
  }));
  const totalMinor = ticket.orderTotalMinor ?? 0;
  return {
    storeName: input.storeName,
    ...(input.storePhone ? { storePhone: input.storePhone } : {}),
    ...(input.storeAddress ? { storeAddress: input.storeAddress } : {}),
    ...(input.receiptFooter ? { receiptFooter: input.receiptFooter } : {}),
    queueName: input.queueName,
    ...(input.subQueueName ? { subQueueName: input.subQueueName } : {}),
    ticketCode: ticket.code,
    ...(ticket.guestName ? { guestName: ticket.guestName } : {}),
    timestamp: formatLocalReceiptTimestamp(input.now),
    items,
    ...(totalMinor > 0
      ? {
          subtotalText: formatMoneyText(totalMinor, currency),
          totalText: formatMoneyText(totalMinor, currency),
        }
      : {}),
    locale: input.locale,
    ...(input.printerIp ? { printerIp: input.printerIp } : {}),
    printerPort: input.printerPort ?? 9100,
  };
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
