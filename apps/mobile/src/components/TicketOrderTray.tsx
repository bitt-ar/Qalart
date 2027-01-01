'use client';

import {
  t,
  type CatalogCategory,
  type CatalogItem,
  type CurrencyCode,
  type LocaleCode,
  type OrderItemInput,
  type ThemePalette,
  type Ticket,
  type TicketOrderItem,
} from '@qalart/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  buildKitchenTicketOptionsFromTicket,
  capacitorPrinterBridge,
  pickPrinter,
  type QalartPrinterBridge,
} from '@/lib/printer';
import { loadPrinterConfig } from '@/lib/storage';
import { useBackHandler } from '@/lib/motion';
import { ScreenStage } from '@/v3/motion';
import { V3OrderPage } from '@/v3/screens/order/V3OrderPage';
import { V3OrderTray } from '@/v3/screens/order/V3OrderTray';

export { ChangeRequestDiffCard } from '@/v3/screens/order/V3ChangeRequestDiffCard';

function toMinorUnits(price: number): number {
  return Math.max(0, Math.round(price * 100));
}

function effectivePrice(item: CatalogItem, variant: CatalogItem['variants'][number] | null | undefined): number {
  if (variant && variant.price > 0) return variant.price;
  return item.price;
}

function lineKey(itemId: string, variantId: string | null): string {
  return `${itemId}::${variantId ?? ''}`;
}

export interface TicketOrderTrayProps {
  locale: LocaleCode;
  currency: CurrencyCode;
  ticket: Ticket | null;
  queueName: string;
  subQueueName?: string | null;
  categories: CatalogCategory[];
  catalogItems: CatalogItem[];
  busy?: boolean;
  readOnly?: boolean;
  embedded?: boolean;
  onSaveOrder: (ticketId: string, items: OrderItemInput[]) => Promise<void>;
  onApproveChange: (ticket: Ticket) => void;
  onDeclineChange: (ticket: Ticket) => void;
  onPrintReceipt?: (ticket: Ticket) => void;
  onBack?: () => void;
  /** Optional v3 props (AppShell can pass these directly once wired). */
  storeName?: string;
  specialty?: string;
  printerBridge?: QalartPrinterBridge;
  /** The store's shared printer, used when this phone has none of its own. */
  printerIp?: string | null;
  printerPort?: number | null;
  initialMode?: 'order' | 'tray';
  initialActiveCatId?: string;
  theme?: ThemePalette;
  isDark?: boolean;
  hapticsEnabled?: boolean;
}

/**
 * Operator Order & POS Tray container.
 * - Full-screen on phones: opens on the v3 Order page (`SC.order`), switches to the
 *   Order Tray (`SC.tray`) on "Edit" or adding items to an empty order, and prints
 *   real 80 mm kitchen tickets via `QalartPrinter.printKitchenTicket`.
 * - Embedded in the right split-pane at >= 1100px: opens straight into the tray.
 */
export function TicketOrderTray({
  locale,
  currency,
  ticket,
  queueName,
  subQueueName,
  categories,
  catalogItems,
  busy = false,
  readOnly = false,
  embedded = false,
  onSaveOrder,
  onApproveChange,
  onDeclineChange,
  onPrintReceipt,
  onBack,
  storeName,
  specialty = 'cafe_bakery',
  printerBridge = capacitorPrinterBridge,
  printerIp,
  printerPort,
  initialMode,
  initialActiveCatId,
  hapticsEnabled = true,
}: TicketOrderTrayProps) {
  const isEmptyOrder = !ticket || ((ticket.orderItems?.length ?? 0) === 0 && !ticket.pendingChange);
  const [viewMode, setViewMode] = useState<'order' | 'tray'>(
    initialMode ?? (embedded || isEmptyOrder ? 'tray' : 'order'),
  );
  const [activeCatId, setActiveCatId] = useState<string>(initialActiveCatId ?? 'all');
  const [draft, setDraft] = useState<TicketOrderItem[]>(ticket?.orderItems ?? []);
  const [dirty, setDirty] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [printingKitchen, setPrintingKitchen] = useState(false);
  const [toastText, setToastText] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // A background refresh must not wipe an order that is being edited; another ticket always starts clean.
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;
  const draftTicketIdRef = useRef(ticket?.id);
  useEffect(() => {
    const sameTicket = draftTicketIdRef.current === ticket?.id;
    draftTicketIdRef.current = ticket?.id;
    if (sameTicket && dirtyRef.current) return;
    setDraft(ticket?.orderItems ?? []);
    setDirty(false);
    setSaveFailed(false);
  }, [ticket?.id, ticket?.eventSeq, ticket?.orderItems]);

  useEffect(() => {
    if (embedded) {
      setViewMode('tray');
      return;
    }
    if (initialMode) {
      setViewMode(initialMode);
    } else {
      const empty = !ticket || ((ticket.orderItems?.length ?? 0) === 0 && !ticket.pendingChange);
      setViewMode(empty ? 'tray' : 'order');
    }
  }, [embedded, initialMode, ticket?.id]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    // The same words twice are two messages: the second one starts its own time.
    flushSync(() => setToastText(null));
    setToastText(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastText(null), 2600);
  }, []);

  const itemById = useMemo(() => {
    const map = new Map<string, CatalogItem>();
    for (const item of catalogItems) map.set(item.id, item);
    return map;
  }, [catalogItems]);

  const adjustVariantDraft = useCallback(
    (
      item: CatalogItem,
      variant: CatalogItem['variants'][number] | null,
      delta: number,
    ) => {
      const variantId = variant ? variant.id : null;
      const unitPriceMinor = toMinorUnits(effectivePrice(item, variant));
      const targetKey = lineKey(item.id, variantId);

      setDraft((prev) => {
        const existingIdx = prev.findIndex((l) => lineKey(l.itemId, l.variantId) === targetKey);
        if (existingIdx >= 0) {
          const cur = prev[existingIdx]!;
          let nextQty = cur.qty + delta;
          if (delta > 0 && item.trackStock) {
            const cap = Math.max(0, Math.floor(item.stock ?? 0));
            const otherQty = prev
              .filter((l, i) => i !== existingIdx && l.itemId === item.id)
              .reduce((sum, l) => sum + l.qty, 0);
            nextQty = Math.min(nextQty, Math.max(0, cap - otherQty));
          }
          if (nextQty <= 0) return prev.filter((_, i) => i !== existingIdx);
          const clamped = Math.min(99, nextQty);
          const next = [...prev];
          next[existingIdx] = { ...cur, qty: clamped, lineTotalMinor: cur.unitPriceMinor * clamped };
          return next;
        }
        if (delta <= 0) return prev;
        if (item.trackStock) {
          const cap = Math.max(0, Math.floor(item.stock ?? 0));
          const otherQty = prev
            .filter((l) => l.itemId === item.id)
            .reduce((sum, l) => sum + l.qty, 0);
          if (otherQty >= cap) return prev;
        }
        return [
          ...prev,
          {
            itemId: item.id,
            variantId,
            variantLabel: variant ? variant.label : null,
            name: item.name,
            foodArt: item.foodArt,
            imagePath: item.imagePath,
            qty: 1,
            unitPriceMinor,
            lineTotalMinor: unitPriceMinor,
          },
        ];
      });
      setDirty(true);
    },
    [],
  );

  const stepLineQty = useCallback(
    (idx: number, delta: number) => {
      if (delta === 0) return;
      setDraft((prev) => {
        const target = prev[idx];
        if (!target) return prev;
        const catalogItem = itemById.get(target.itemId);
        let nextQty = target.qty + delta;
        if (delta > 0 && catalogItem?.trackStock) {
          const cap = Math.max(0, Math.floor(catalogItem.stock ?? 0));
          const otherQty = prev
            .filter((l, i) => i !== idx && l.itemId === target.itemId)
            .reduce((sum, l) => sum + l.qty, 0);
          nextQty = Math.min(nextQty, Math.max(0, cap - otherQty));
        }
        if (nextQty <= 0) return prev.filter((_, i) => i !== idx);
        const clamped = Math.min(99, nextQty);
        const next = [...prev];
        next[idx] = { ...target, qty: clamped, lineTotalMinor: target.unitPriceMinor * clamped };
        return next;
      });
      setDirty(true);
    },
    [itemById],
  );

  const removeLine = useCallback((idx: number) => {
    setDraft((prev) => prev.filter((_, i) => i !== idx));
    setDirty(true);
  }, []);

  const handleSave = useCallback(async () => {
    if (!ticket) return;
    const payload: OrderItemInput[] = draft.map((l) => ({
      itemId: l.itemId,
      variantId: l.variantId,
      qty: l.qty,
    }));
    setSaveFailed(false);
    try {
      await onSaveOrder(ticket.id, payload);
    } catch {
      setSaveFailed(true);
      return;
    }
    setDirty(false);
    if (!embedded) setViewMode('order');
  }, [draft, embedded, onSaveOrder, ticket]);

  const handlePrintKitchen = useCallback(
    async (targetTicket: Ticket) => {
      if (printingKitchen || !printerBridge.printKitchenTicket) return;
      setPrintingKitchen(true);
      try {
        const cfg = await loadPrinterConfig();
        const opts = buildKitchenTicketOptionsFromTicket({
          storeName: storeName?.trim() || queueName || 'Qalart',
          queueName,
          subQueueName,
          locale,
          ticket: targetTicket,
          ...pickPrinter(cfg, { printerIp, printerPort }),
        });
        const res = await printerBridge.printKitchenTicket(opts);
        if (res.ok) {
          // Android's print page speaks for itself; nothing went to a thermal printer.
          if (res.mode === 'thermal') showToast(t(locale, 'v3.kprinted'));
        } else {
          showToast(res.error || t(locale, 'printer.printFailed'));
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : t(locale, 'printer.printFailed'));
      } finally {
        setPrintingKitchen(false);
      }
    },
    [locale, printerBridge, printerIp, printerPort, printingKitchen, queueName, showToast, storeName, subQueueName],
  );

  // Read-only always shows the order page on mobile; the embedded pane keeps its static tray.
  const showsOrder = !embedded && Boolean(ticket) && (readOnly || viewMode === 'order');
  const backToOrder = !embedded && Boolean(ticket) && viewMode === 'tray' && initialMode !== 'tray';
  const leaveTray = () => {
    if (backToOrder) setViewMode('order');
    else onBack?.();
  };
  const requestLeaveTray = () => {
    if (dirty) setConfirmLeave(true);
    else leaveTray();
  };
  useBackHandler(backToOrder || (!embedded && !showsOrder && dirty), requestLeaveTray);

  if (showsOrder && ticket) {
    const orderPage = (
      <V3OrderPage
        locale={locale}
        currency={currency}
        specialty={specialty}
        ticket={ticket}
        subQueueName={subQueueName}
        catalogItems={catalogItems}
        busy={busy}
        readOnly={readOnly}
        printingKitchen={printingKitchen}
        toastText={toastText}
        onToastDismiss={() => setToastText(null)}
        onBack={onBack ?? (() => undefined)}
        onOpenTray={() => setViewMode('tray')}
        onApproveChange={onApproveChange}
        onDeclineChange={onDeclineChange}
        onPrintKitchenTicket={(tk) => void handlePrintKitchen(tk)}
        onPrintReceipt={onPrintReceipt}
      />
    );
    return (
      <ScreenStage stageKey="order" direction="back">
        {orderPage}
      </ScreenStage>
    );
  }

  const tray = (
    <V3OrderTray
      locale={locale}
      currency={currency}
      specialty={specialty}
      ticket={ticket}
      categories={categories}
      catalogItems={catalogItems}
      draft={draft}
      activeCatId={activeCatId}
      dirty={dirty}
      saveFailed={saveFailed}
      confirmLeave={confirmLeave}
      onCancelLeave={() => setConfirmLeave(false)}
      onConfirmLeave={() => {
        setConfirmLeave(false);
        setDraft(ticket?.orderItems ?? []);
        setDirty(false);
        setSaveFailed(false);
        leaveTray();
      }}
      busy={busy}
      readOnly={readOnly}
      embedded={embedded}
      hapticsEnabled={hapticsEnabled}
      onActiveCatChange={setActiveCatId}
      onAdjustVariant={adjustVariantDraft}
      onStepLine={stepLineQty}
      onRemoveLine={removeLine}
      onClearDraft={() => {
        setDraft([]);
        setDirty(true);
      }}
      onSave={() => void handleSave()}
      onApproveChange={(tk) => {
        // The guest's approved order replaces what is in the tray.
        setDirty(false);
        onApproveChange(tk);
      }}
      onDeclineChange={onDeclineChange}
      onPrintReceipt={onPrintReceipt}
      onBack={embedded ? onBack : requestLeaveTray}
    />
  );
  if (embedded) return tray;
  return (
    <ScreenStage
      stageKey="tray"
      direction="forward"
      onSwipeBack={backToOrder && !dirty ? () => setViewMode('order') : undefined}
    >
      {tray}
    </ScreenStage>
  );
}
