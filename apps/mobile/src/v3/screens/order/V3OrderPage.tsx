'use client';

import {
  t,
  type CatalogItem,
  type CurrencyCode,
  type LocaleCode,
  type Ticket,
  type TicketOrderItem,
} from '@qalart/shared';
import { useMemo, useState } from 'react';
import { Sheet } from '@/v3/motion';
import {
  formatStageDigits,
  resolveItemPicture,
  resolveTicketLook,
} from '@/v3/screens/operator/helpers';
import {
  buildV3FixedRootStyle,
  formatMoneyParts,
  priceScaleClass,
  useV3RootClass,
} from '@/v3/screens/store/v3Root';
import {
  Button,
  CountUp,
  Cut,
  Digits,
  Empty,
  IconButton,
  Row,
  TextToast,
} from '@/v3/ui';
import './order.css';

interface OrderDiffRow {
  key: string;
  item: TicketOrderItem;
  oldQty: number;
  newQty: number;
}

function lineKey(item: Pick<TicketOrderItem, 'itemId' | 'variantId'>): string {
  return `${item.itemId}|${item.variantId ?? ''}`;
}

const NO_ORDER_YET_LABEL: Record<LocaleCode, string> = {
  en: 'No order yet',
  ar: 'لا يوجد طلب بعد',
  fr: 'Aucune commande pour l’instant',
  es: 'Aún no hay pedido',
  de: 'Noch keine Bestellung',
  tr: 'Henüz sipariş yok',
};

export interface V3OrderPageProps {
  locale: LocaleCode;
  currency: CurrencyCode;
  specialty: string;
  ticket: Ticket;
  subQueueName?: string | null;
  catalogItems: CatalogItem[];
  busy?: boolean;
  readOnly?: boolean;
  printingKitchen?: boolean;
  toastText?: string | null;
  onToastDismiss?: () => void;
  onBack: () => void;
  onOpenTray: () => void;
  onApproveChange: (ticket: Ticket) => void;
  onDeclineChange: (ticket: Ticket) => void;
  onPrintKitchenTicket: (ticket: Ticket) => void;
  onPrintReceipt?: (ticket: Ticket) => void;
}

/**
 * Exact prototype `SC.order` page (`.vw.pg.orp.k-<colorKey>`).
 */
export function V3OrderPage({
  locale,
  currency,
  specialty,
  ticket,
  subQueueName,
  catalogItems,
  busy = false,
  readOnly = false,
  printingKitchen = false,
  toastText = null,
  onToastDismiss,
  onBack,
  onOpenTray,
  onApproveChange,
  onDeclineChange,
  onPrintKitchenTicket,
  onPrintReceipt,
}: V3OrderPageProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const dir = locale === 'ar' ? 'rtl' : 'ltr';

  const look = useMemo(
    () => resolveTicketLook(ticket, catalogItems, specialty, false, ticket.ticketSeq),
    [catalogItems, specialty, ticket],
  );
  const rootClass = useV3RootClass({ surfaceKey: look.colorKey });
  const padCode = formatStageDigits(ticket.code);
  const curItems = ticket.orderItems ?? [];
  const pending = ticket.pendingChange;

  const diffRows = useMemo<OrderDiffRow[]>(() => {
    if (!pending) return [];
    const map = new Map<string, OrderDiffRow>();
    for (const item of curItems) {
      const k = lineKey(item);
      map.set(k, { key: k, item, oldQty: item.qty, newQty: 0 });
    }
    for (const item of pending.items) {
      const k = lineKey(item);
      const existing = map.get(k);
      if (existing) existing.newQty = item.qty;
      else map.set(k, { key: k, item, oldQty: 0, newQty: item.qty });
    }
    const all = [...map.values()];
    return [
      ...all.filter((r) => r.oldQty !== r.newQty),
      ...all.filter((r) => r.oldQty === r.newQty),
    ];
  }, [curItems, pending]);

  const diffCount = diffRows.filter((r) => r.oldQty !== r.newQty).length;
  const totalQty = curItems.reduce((sum, l) => sum + l.qty, 0);
  const oldTotalParts = formatMoneyParts(ticket.orderTotalMinor, currency, locale);
  const curLabel = oldTotalParts.cur;

  const statusLabel =
    ticket.status === 'en_route'
      ? t(locale, 'guest.statusEnRoute')
      : ticket.status === 'called'
        ? t(locale, 'guest.statusCalled')
        : t(locale, 'guest.statusWaiting');

  const resolveLineCut = (item: TicketOrderItem) => {
    const meta = catalogItems.find((c) => c.id === item.itemId);
    const { look: resolved, framed, fallbackSrc } = resolveItemPicture(
      {
        id: item.itemId,
        name: item.name,
        imagePath: item.imagePath ?? meta?.imagePath ?? null,
        foodArt: item.foodArt ?? meta?.foodArt ?? null,
      },
      specialty,
    );
    return { src: resolved.cutout, framed, fallbackSrc };
  };

  return (
    <div
      className={rootClass}
      dir={dir}
      lang={locale}
      style={buildV3FixedRootStyle(45)}
      id="screen-ticket-order"
      data-testid="ticket-order-page"
    >
      <div className={`vw pg orp k-${look.colorKey}`}>
        <header className="ph2 im">
          <div className="ph2r">
            <IconButton icon="bk" ariaLabel={t(locale, 'common.back')} onClick={onBack} />
            <span />
            {pending && (
              <IconButton
                icon="print"
                ariaLabel={t(locale, 'v3.kprint')}
                disabled={printingKitchen || busy}
                onClick={() => onPrintKitchenTicket(ticket)}
              />
            )}
            <IconButton
              icon="more"
              ariaLabel={t(locale, 'queue.menuTitle')}
              onClick={() => setMoreOpen(true)}
            />
          </div>
          <div className="orh">
            <div>
              <h1>{ticket.guestName || t(locale, 'drawer.guest')}</h1>
              <small>{`${statusLabel}${subQueueName ? ` · ${subQueueName}` : ''}`}</small>
            </div>
            <Digits
              variant="dg"
              value={padCode}
              textureUrl={look.texture}
              rolling={false}
              sharedId={`ticket-num-${ticket.id}`}
            />
          </div>
        </header>

        <div className="scroll pb">
          {pending ? (
            <>
              <div className="ost">
                <h2>{t(locale, 'order.changeRequestLabel')}</h2>
                <span className="chb">
                  <b className="num">{diffCount}</b>
                </span>
              </div>
              {diffRows.map((row, idx) => {
                const { src, framed, fallbackSrc } = resolveLineCut(row.item);
                const isSame = row.oldQty === row.newQty;
                const isAdded = row.oldQty === 0;
                const isRemoved = row.newQty === 0;
                const cls = isSame ? 'same' : isAdded ? 'add' : isRemoved ? 'del' : 'upd';
                const qtyShown = isRemoved ? row.oldQty : row.newQty;
                return (
                  <div
                    key={row.key}
                    className={`oln ${cls} v3-oln-stagger`}
                    style={{ animationDelay: `${Math.min(idx, 10) * 25}ms` }}
                  >
                    <b className="num oq">{`${qtyShown}×`}</b>
                    {src ? (
                      <Cut src={src} alt="" framed={framed} fallbackSrc={fallbackSrc} />
                    ) : null}
                    <span className="on">
                      <b>{row.item.name}</b>
                      {row.item.variantLabel ? <small>{row.item.variantLabel}</small> : null}
                      {isAdded ? (
                        <em>{t(locale, 'v3.added')}</em>
                      ) : isRemoved ? (
                        <em>{t(locale, 'v3.removed')}</em>
                      ) : !isSame ? (
                        <em>
                          {t(locale, 'v3.was')} <bdi className="num">{`${row.oldQty}×`}</bdi>
                        </em>
                      ) : null}
                    </span>
                  </div>
                );
              })}
            </>
          ) : curItems.length > 0 ? (
            <>
              <div className="ost">
                <h2>{t(locale, 'order.openOrderBtn')}</h2>
                <span>
                  <b className="num">{totalQty}</b> {t(locale, 'v3.pieces')}
                </span>
              </div>
              {curItems.map((item, idx) => {
                const { src, framed, fallbackSrc } = resolveLineCut(item);
                const parts = formatMoneyParts(item.lineTotalMinor, currency, locale);
                return (
                  <div
                    key={lineKey(item)}
                    className="oln v3-oln-stagger"
                    style={{ animationDelay: `${Math.min(idx, 10) * 25}ms` }}
                  >
                    <b className="num oq">{`${item.qty}×`}</b>
                    {src ? (
                      <Cut src={src} alt="" framed={framed} fallbackSrc={fallbackSrc} />
                    ) : null}
                    <span className="on">
                      <b>{item.name}</b>
                      {item.variantLabel ? <small>{item.variantLabel}</small> : null}
                    </span>
                    <bdi className="mny">
                      <span className={`num${priceScaleClass(parts.num)}`}>{parts.num}</span>{' '}
                      <small>{parts.cur}</small>
                    </bdi>
                  </div>
                );
              })}
            </>
          ) : (
            <Empty
              title={NO_ORDER_YET_LABEL[locale]}
              imageSrc={look.cutout ?? undefined}
              imageFramed={look.framed === true}
              action={
                readOnly ? undefined : (
                  <Button variant="p" icon="plus" onClick={onOpenTray}>
                    {t(locale, 'order.menuSectionTitle')}
                  </Button>
                )
              }
            />
          )}
        </div>

        {(pending || curItems.length > 0) && (
          <div className="foot">
            {pending ? (
              <>
                <div className="tft">
                  <span>{t(locale, 'order.newTotalLabel')}</span>
                  <del>
                    <bdi className="mny">
                      <span className="num">{oldTotalParts.num}</span> <small>{curLabel}</small>
                    </bdi>
                  </del>
                  <CountUp value={pending.totalMinor / 100} currency={curLabel} />
                </div>
                {!readOnly && (
                  <>
                    <Button
                      variant="s"
                      icon="x"
                      aria-label={t(locale, 'order.declineChange')}
                      data-testid={`decline-change-${ticket.code}`}
                      disabled={busy}
                      onClick={() => onDeclineChange(ticket)}
                    >
                      {t(locale, 'teams.reject')}
                    </Button>
                    <Button
                      variant="p"
                      icon="check"
                      aria-label={t(locale, 'order.approveChange')}
                      data-testid={`approve-change-${ticket.code}`}
                      disabled={busy}
                      onClick={() => onApproveChange(ticket)}
                    >
                      {t(locale, 'teams.accept')}
                    </Button>
                  </>
                )}
              </>
            ) : (
              <>
                <div className="tft">
                  <span>{t(locale, 'order.totalLabel')}</span>
                  <CountUp value={ticket.orderTotalMinor / 100} currency={curLabel} />
                </div>
                {!readOnly && (
                  <Button variant="s" icon="edit" onClick={onOpenTray}>
                    {t(locale, 'v3.editOrd')}
                  </Button>
                )}
                <Button
                  variant="p"
                  icon="print"
                  data-testid="order-print-kitchen-btn"
                  disabled={printingKitchen || busy}
                  onClick={() => onPrintKitchenTicket(ticket)}
                >
                  {t(locale, 'v3.kprint')}
                </Button>
              </>
            )}
          </div>
        )}
      </div>

      <TextToast text={toastText} onDismiss={() => onToastDismiss?.()} />

      <Sheet
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        ariaLabel={t(locale, 'queue.menuTitle')}
        title={t(locale, 'queue.menuTitle')}
      >
        <div className="rws">
          {!readOnly && (
            <Row
              icon="edit"
              title={t(locale, 'v3.editOrd')}
              onClick={() => {
                setMoreOpen(false);
                onOpenTray();
              }}
            />
          )}
          <Row
            icon="print"
            title={t(locale, 'v3.kprint')}
            onClick={() => {
              setMoreOpen(false);
              onPrintKitchenTicket(ticket);
            }}
          />
          {onPrintReceipt && (
            <Row
              icon="box"
              title={t(locale, 'printer.printReceipt')}
              onClick={() => {
                setMoreOpen(false);
                onPrintReceipt(ticket);
              }}
            />
          )}
        </div>
      </Sheet>
    </div>
  );
}
