'use client';

import {
  t,
  type LocaleCode,
  type MainQueue,
  type SubQueue,
} from '@qalart/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { closeSubScreen } from '@/lib/motion';
import {
  capacitorPrinterBridge,
  type PosterSize,
  type QalartPrinterBridge,
} from '@/lib/printer';
import { QIcon, QScene } from './QalartArt';
import { RealQrCode } from './RealQrCode';
import { buildJoinQrPayload } from '@/lib/qr-encode';

export interface CounterSignViewProps {
  locale: LocaleCode;
  storeName: string;
  queue: MainQueue | null;
  subQueues?: SubQueue[];
  initialSubQueueId?: string;
  printerBridge?: QalartPrinterBridge;
  onBack: () => void;
  onOpenCreateQueue?: () => void;
  onOpenQueueMenu?: (queue: MainQueue) => void;
}

/**
 * Exact 1:1 `renderCounterSign` sub-screen from `E:\code\Qalart\qalart-app.html` (L8425-8569).
 * Uses offline `QalartPrinter.printQrPoster` for A4 / A5 / Table Tent PDF posters.
 * Strictly NO `.top-bar`, NO `.bottom-nav`, and NO `×` close buttons on bottom sheets!
 */
export function CounterSignView({
  locale,
  storeName,
  queue,
  subQueues = [],
  initialSubQueueId = '',
  printerBridge = capacitorPrinterBridge,
  onBack,
  onOpenCreateQueue,
  onOpenQueueMenu,
}: CounterSignViewProps) {
  const [selectedSubId, setSelectedSubId] = useState(initialSubQueueId);
  const [posterDialogOpen, setPosterDialogOpen] = useState(false);
  const [posterSize, setPosterSize] = useState<PosterSize>('a5');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const screenRef = useRef<HTMLElement | null>(null);
  const handleBack = useCallback(() => {
    closeSubScreen(screenRef.current, onBack);
  }, [onBack]);

  useEffect(() => {
    if (!posterDialogOpen) return;
    const win = window as Window & { __QALART_HANDLE_BACK__?: () => boolean };
    const marker = `qalart-counter-sign-poster-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let closedByPop = false;
    let pushed = false;
    try {
      const baseState =
        window.history.state && typeof window.history.state === 'object'
          ? window.history.state
          : {};
      window.history.pushState({ ...baseState, __qalartOverlay: marker }, '');
      pushed = true;
    } catch {
      // History API may be restricted in some WebViews.
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setPosterDialogOpen(false);
      }
    };

    const onPopState = () => {
      closedByPop = true;
      setPosterDialogOpen(false);
    };

    const prevBack = win.__QALART_HANDLE_BACK__;
    const nestedBack = () => {
      setPosterDialogOpen(false);
      return true;
    };
    win.__QALART_HANDLE_BACK__ = nestedBack;

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('popstate', onPopState);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('popstate', onPopState);
      if (win.__QALART_HANDLE_BACK__ === nestedBack) {
        if (prevBack) win.__QALART_HANDLE_BACK__ = prevBack;
        else delete win.__QALART_HANDLE_BACK__;
      }
      if (pushed && !closedByPop) {
        try {
          if (window.history.state?.__qalartOverlay === marker) {
            window.history.back();
          }
        } catch {
          // Ignore restricted history back calls.
        }
      }
    };
  }, [posterDialogOpen]);

  const selectedSub = selectedSubId
    ? subQueues.find((sq) => sq.id === selectedSubId) ?? null
    : null;
  const displayName = selectedSub && queue ? `${queue.name} · ${selectedSub.name}` : (queue?.name ?? '');
  const displayCode = selectedSub ? selectedSub.code : (queue?.code ?? '');

  const handleCopyCode = async () => {
    if (!displayCode) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(displayCode);
      }
    } catch {
      // Clipboard may be blocked in restricted WebViews.
    }
    setStatusMsg({ kind: 'ok', text: `${t(locale, 'printer.codeCopied')} · ${displayCode}` });
  };

  const handlePrintPoster = async () => {
    if (!queue) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await printerBridge.printQrPoster({
        storeName: storeName || 'Qalart',
        queueName: displayName,
        code: displayCode,
        ...(selectedSub ? {} : { inviteToken: queue.inviteToken }),
        size: posterSize,
        locale,
      });
      setPosterDialogOpen(false);
      if (res.ok) {
        setStatusMsg({
          kind: 'ok',
          text: `${t(locale, 'printer.posterReady')} · ${displayCode}`,
        });
      } else {
        setStatusMsg({
          kind: 'err',
          text: res.error || t(locale, 'printer.printFailed'),
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const sizeOptions: ReadonlyArray<{ id: PosterSize; label: string }> = [
    { id: 'a4', label: t(locale, 'printer.sizeA4') },
    { id: 'a5', label: t(locale, 'printer.sizeA5') },
    { id: 'table_tent', label: t(locale, 'printer.sizeTableTent') },
  ];

  return (
    <section ref={screenRef} className="screen" id="screen-counter-sign" data-testid="counter-sign-screen">
      <div className="sub-top" style={{ gridTemplateColumns: '44px 1fr auto' }}>
        <button
          type="button"
          className="icon-btn flat"
          aria-label={t(locale, 'common.back')}
          onClick={handleBack}
        >
          <QIcon name="back" size={18} className="q-flip-rtl" />
        </button>
        <h2 className="sub-title">{t(locale, 'printer.counterSignTitle')}</h2>
        <div className="sub-act" />
      </div>

      {!queue ? (
        <div className="empty-state" style={{ marginTop: 12 }}>
          <div className="empty-art">
            <QScene name="empty_queues" />
          </div>
          <div className="empty-title">{t(locale, 'printer.noCounterTitle')}</div>
          <div className="empty-text">{t(locale, 'printer.noCounterBody')}</div>
          {onOpenCreateQueue && (
            <button
              type="button"
              className="btn forest aui-ripple"
              onClick={onOpenCreateQueue}
            >
              {t(locale, 'queue.createBtn')}
            </button>
          )}
        </div>
      ) : (
        <>
          {subQueues.length > 0 && (
            <div className="qs-chips" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={selectedSub === null}
                className={`qs-chip${selectedSub === null ? ' on' : ''}`}
                onClick={() => setSelectedSubId('')}
              >
                {t(locale, 'printer.allChip')}
              </button>
              {subQueues.map((sq) => {
                const on = selectedSub?.id === sq.id;
                return (
                  <button
                    key={sq.id}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    className={`qs-chip${on ? ' on' : ''}`}
                    data-testid={`counter-sign-subq-${sq.code}`}
                    onClick={() => setSelectedSubId(sq.id)}
                  >
                    {sq.name}
                  </button>
                );
              })}
            </div>
          )}

          {statusMsg && (
            <div
              className={`info-banner ${statusMsg.kind === 'ok' ? 'mint' : 'danger'}`}
              role="status"
              data-testid="counter-sign-status"
            >
              {statusMsg.text}
            </div>
          )}

          <div className="card" style={{ padding: 18 }}>
            <div
              style={{
                borderRadius: 22,
                background: 'linear-gradient(180deg,#C8925E 0%,#A86C3F 100%)',
                padding: '16px 16px 20px',
                border: 'none',
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.22)',
              }}
            >
              <div className="cs-paper-card">
                <div className="row-between" style={{ marginBottom: 4 }}>
                  <span className={`chip ${queue.status === 'paused' ? 'warn' : 'mint'}`}>
                    {queue.status === 'paused'
                      ? t(locale, 'printer.pausedChip')
                      : t(locale, 'printer.liveChip')}
                  </span>
                  {onOpenQueueMenu ? (
                    <button
                      type="button"
                      className="chip butter q-switch"
                      aria-haspopup="menu"
                      onClick={() => onOpenQueueMenu(queue)}
                    >
                      <span>{displayName}</span>
                      <QIcon name="chevron_down" size={13} />
                    </button>
                  ) : (
                    <span className="chip butter">{displayName}</span>
                  )}
                </div>
                <div style={{ display: 'flex', justifyContent: 'center', margin: '6px 0' }}>
                  <RealQrCode
                    payload={buildJoinQrPayload(displayCode, selectedSub ? null : queue.inviteToken)}
                    size={196}
                    label={displayName}
                  />
                </div>
                <button
                  type="button"
                  className="q-copycode num"
                  aria-label={t(locale, 'printer.copyCode')}
                  onClick={() => void handleCopyCode()}
                >
                  <span>{displayCode}</span>
                  <QIcon name="copy" size={16} />
                </button>
                <div className="row-sub" style={{ marginTop: 2 }}>
                  {storeName}
                </div>
              </div>
              <div
                style={{
                  height: 10,
                  margin: '10px 22px 0',
                  borderRadius: '0 0 12px 12px',
                  background: '#8C5730',
                }}
              />
            </div>

            <p className="q-hint">{t(locale, 'printer.standHint')}</p>
            <div className="btn-row" style={{ marginTop: 6 }}>
              <button
                type="button"
                className="btn forest lg aui-ripple"
                data-testid="open-poster-dialog-btn"
                onClick={() => setPosterDialogOpen(true)}
              >
                <QIcon name="printer" size={16} />
                <span>{t(locale, 'printer.printStand')}</span>
              </button>
            </div>
          </div>
        </>
      )}

      {/* Bottom sheet strictly matching sheetTop(title): NO × close button! */}
      {posterDialogOpen && queue && (
        <div
          className="q-scrim open"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'printer.printPosterTitle')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setPosterDialogOpen(false);
          }}
        >
          <div className="q-sheet open">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <h3 className="sheet-title">{t(locale, 'printer.printPosterTitle')}</h3>
            </div>
            <div className="card" style={{ padding: 12, marginBottom: 12, textAlign: 'center', border: '1px solid var(--line)' }}>
              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <RealQrCode
                  payload={buildJoinQrPayload(displayCode, selectedSub ? null : queue.inviteToken)}
                  size={138}
                  label={displayName}
                />
              </div>
              <div
                className="num"
                style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 18, marginTop: 4 }}
              >
                {displayCode}
              </div>
              <div className="row-sub" style={{ marginTop: 2 }}>
                {displayName}
              </div>
            </div>

            <div className="qs-chips" role="radiogroup" aria-label={t(locale, 'printer.printPosterTitle')}>
              {sizeOptions.map((opt) => {
                const on = posterSize === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    data-testid={`poster-size-${opt.id}`}
                    className={`qs-chip${on ? ' on' : ''}`}
                    onClick={() => setPosterSize(opt.id)}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="btn-row" style={{ marginTop: 10 }}>
              <button
                type="button"
                className="btn forest aui-ripple"
                data-testid="confirm-print-poster-btn"
                disabled={busy}
                onClick={() => void handlePrintPoster()}
              >
                <QIcon name="printer" size={16} />
                <span>{t(locale, 'printer.downloadPdf')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
