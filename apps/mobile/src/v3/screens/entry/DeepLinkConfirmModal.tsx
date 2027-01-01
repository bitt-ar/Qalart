'use client';

import {
  getLocaleDirection,
  t,
  type LocaleCode,
  type ParsedJoinPayload,
  type PublicQueue,
  type PublicStore,
  type ThemePalette,
} from '@qalart/shared';
import { useCallback, useEffect, useRef } from 'react';
import { registerBackHandler } from '@/lib/motion';
import { getSpecialtyMeta } from '@/lib/specialty';
import {
  SPRING_SHEET,
  VelocityTracker,
  animateSpring,
  nowMs,
  prefersReducedMotion,
  rubberBandDelta,
  shouldCommit,
  type SpringAnimationHandle,
  useLeave,
} from '@/v3/motion';
import { buildV3FixedRootStyle, useV3RootClass } from '@/v3/screens/store/v3Root';
import { Icon } from '@/v3/ui';

export interface DeepLinkConfirmModalProps {
  locale: LocaleCode;
  payload: ParsedJoinPayload;
  loading: boolean;
  joining: boolean;
  lookupError: string | null;
  queue: PublicQueue | null;
  store: PublicStore | null;
  onConfirm: () => void;
  onCancel: () => void;
  theme?: ThemePalette;
  isDark?: boolean;
}

/**
 * Confirmation bottom sheet shown whenever an external join deep link (`qalart://join` or the https App Link) arrives.
 * Never auto-joins from external apps: displays the verified store & queue name first.
 */
export function DeepLinkConfirmModal({
  locale,
  payload,
  loading,
  joining,
  lookupError,
  queue,
  store,
  onConfirm,
  onCancel,
  theme,
  isDark,
}: DeepLinkConfirmModalProps) {
  const rootClass = useV3RootClass({
    theme,
    isDark,
    surfaceKey: 't',
    extra: 'v3-dlk',
  });
  const specialty = getSpecialtyMeta(store?.specialty);
  const queueMatches =
    queue !== null && queue.code.toUpperCase() === payload.code.toUpperCase();

  const ovRef = useRef<HTMLDivElement | null>(null);
  const leaveRef = useLeave<HTMLDivElement>('sheet');
  const setOv = useCallback(
    (node: HTMLDivElement | null) => {
      ovRef.current = node;
      const leave = leaveRef(node);
      return () => {
        leave?.();
        ovRef.current = null;
      };
    },
    [leaveRef],
  );
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const animRef = useRef<SpringAnimationHandle | null>(null);
  const yRef = useRef(0);
  const joiningRef = useRef(joining);
  joiningRef.current = joining;
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  const setSheetY = useCallback((y: number) => {
    yRef.current = y;
    const sheet = sheetRef.current;
    const ov = ovRef.current;
    if (sheet) {
      sheet.style.transform = y === 0 ? '' : `translate3d(0, ${y.toFixed(2)}px, 0)`;
    }
    if (ov) {
      const h = sheet?.offsetHeight || 420;
      const ratio = Math.max(0, Math.min(1, 1 - Math.max(0, y) / Math.max(h, 240)));
      ov.style.backgroundColor = `rgba(0, 0, 0, ${(0.6 * ratio).toFixed(3)})`;
    }
  }, []);

  const dismissAnimated = useCallback(
    (velocityPxPerMs = 0) => {
      if (joiningRef.current) return;
      const sheet = sheetRef.current;
      if (!sheet || prefersReducedMotion()) {
        onCancelRef.current();
        return;
      }
      animRef.current?.stop();
      const target = Math.max(sheet.offsetHeight + 40, 500);
      animRef.current = animateSpring({
        from: yRef.current,
        to: target,
        velocityPerMs: Math.max(0, velocityPxPerMs),
        config: { ...SPRING_SHEET, precision: 2 },
        onUpdate: setSheetY,
        onComplete: () => {
          animRef.current = null;
          onCancelRef.current();
        },
      });
    },
    [setSheetY],
  );

  const requestCancel = useCallback(() => {
    if (joiningRef.current) return;
    onCancelRef.current();
  }, []);

  useEffect(() => {
    const unregBack = registerBackHandler(() => {
      if (joiningRef.current) return true;
      dismissAnimated();
      return true;
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || joiningRef.current) return;
      e.stopPropagation();
      dismissAnimated();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      unregBack();
      window.removeEventListener('keydown', onKeyDown);
      animRef.current?.stop();
      animRef.current = null;
    };
  }, [dismissAnimated]);

  useEffect(() => {
    const sheet = sheetRef.current;
    const ov = ovRef.current;
    if (!sheet || !ov) return;

    let pointerId: number | null = null;
    let startX = 0;
    let startY = 0;
    let startSheetY = 0;
    let dragging = false;
    let rafId: number | null = null;
    let pendingY = 0;
    const tracker = new VelocityTracker();

    const cancelRaf = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (joiningRef.current) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      animRef.current?.stop();
      pointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      startSheetY = yRef.current;
      dragging = false;
      tracker.reset(startSheetY, nowMs());
    };

    const onPointerMove = (e: PointerEvent) => {
      if (pointerId === null || e.pointerId !== pointerId) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!dragging) {
        if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return;
        if (Math.abs(dx) > Math.abs(dy) * 1.1) {
          pointerId = null;
          return;
        }
        if (dy > 0 && sheet.scrollTop <= 1) {
          dragging = true;
          sheet.style.transition = 'none';
          ov.style.transition = 'none';
          startSheetY = yRef.current;
          startY = e.clientY;
          tracker.reset(startSheetY, nowMs());
          try {
            sheet.setPointerCapture?.(e.pointerId);
          } catch {
            // Ignore synthetic pointers.
          }
        } else if (dy < 0) {
          dragging = true;
          sheet.style.transition = 'none';
          ov.style.transition = 'none';
          startSheetY = yRef.current;
          startY = e.clientY;
          tracker.reset(startSheetY, nowMs());
          try {
            sheet.setPointerCapture?.(e.pointerId);
          } catch {
            // Ignore synthetic pointers.
          }
        } else {
          return;
        }
      }
      if (e.cancelable) e.preventDefault();
      const raw = startSheetY + (e.clientY - startY);
      const nextY = raw < 0 ? rubberBandDelta(raw, 0.28) : raw;
      tracker.add(nextY, nowMs());
      pendingY = nextY;
      if (rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          setSheetY(pendingY);
        });
      }
    };

    const finish = (cancelled: boolean, e?: PointerEvent) => {
      if (pointerId === null) return;
      if (e && e.pointerId !== pointerId) return;
      cancelRaf();
      const wasDragging = dragging;
      const pid = pointerId;
      pointerId = null;
      dragging = false;
      if (!wasDragging) {
        if (Math.abs(yRef.current) > 0.5) {
          animRef.current?.stop();
          animRef.current = animateSpring({
            from: yRef.current,
            to: 0,
            velocityPerMs: 0,
            config: SPRING_SHEET,
            reducedMotion: prefersReducedMotion(),
            onUpdate: setSheetY,
            onComplete: () => {
              animRef.current = null;
              sheet.style.transition = '';
              ov.style.transition = '';
              setSheetY(0);
            },
          });
        }
        return;
      }
      try {
        sheet.releasePointerCapture?.(pid);
      } catch {
        // Ignore.
      }
      sheet.style.transition = 'none';
      ov.style.transition = 'none';

      const currentY = pendingY || yRef.current;
      const vy = cancelled ? 0 : tracker.getVelocity(nowMs());
      const h = sheet.offsetHeight || 360;
      const closeThreshold = Math.min(h, 420);

      if (
        !cancelled &&
        !joiningRef.current &&
        shouldCommit(currentY, closeThreshold, vy, 0.35, 0.5)
      ) {
        dismissAnimated(vy);
      } else if (joiningRef.current) {
        setSheetY(0);
        sheet.style.transition = '';
        ov.style.transition = '';
      } else {
        animRef.current?.stop();
        animRef.current = animateSpring({
          from: currentY,
          to: 0,
          velocityPerMs: vy,
          config: SPRING_SHEET,
          reducedMotion: prefersReducedMotion(),
          onUpdate: setSheetY,
          onComplete: () => {
            animRef.current = null;
            sheet.style.transition = '';
            ov.style.transition = '';
            setSheetY(0);
          },
        });
      }
    };

    const onUp = (e: PointerEvent) => finish(false, e);
    const onCancelDrag = (e: PointerEvent) => finish(true, e);

    sheet.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onUp, { passive: true });
    window.addEventListener('pointercancel', onCancelDrag, { passive: true });

    return () => {
      cancelRaf();
      animRef.current?.stop();
      sheet.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancelDrag);
    };
  }, [dismissAnimated, setSheetY]);

  const title = t(locale, 'deeplink.title');
  const invalidMessage = lookupError ?? t(locale, 'deeplink.invalid');
  const showInvalid = Boolean(lookupError) || !queue || !queueMatches;

  return (
    <div
      className={rootClass}
      dir={getLocaleDirection(locale)}
      style={buildV3FixedRootStyle(60)}
    >
      <div
        ref={setOv}
        className="ov in"
        data-testid="deeplink-confirm-modal"
        onClick={(e) => {
          if (e.target === e.currentTarget) requestCancel();
        }}
      >
        <div
          ref={sheetRef}
          className="sheet"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <i className="grab" aria-hidden="true" />
          <h2 className="sht">{title}</h2>

          {loading ? (
            <>
              <p className="lead" role="status">
                {t(locale, 'deeplink.loading')}
              </p>
              <div className="prg" aria-hidden="true">
                <i />
              </div>
            </>
          ) : showInvalid ? (
            <>
              <p className="lead" role="alert">
                {invalidMessage}
              </p>
              <button
                type="button"
                className="bt s"
                disabled={joining}
                onClick={onCancel}
              >
                {t(locale, 'common.close')}
              </button>
            </>
          ) : (
            <>
              <p className="lead">{t(locale, 'deeplink.body')}</p>
              <div className="rws" data-testid="deeplink-store-preview">
                <div className="rw">
                  <span
                    className="ri"
                    data-specialty-art={specialty.bizKey}
                    aria-hidden="true"
                  >
                    <Icon name="store" />
                  </span>
                  <span className="rt">
                    <b>{store?.displayName ?? queue.name}</b>
                    <small>{t(locale, 'deeplink.storeLabel')}</small>
                  </span>
                </div>
                <div className="rw">
                  <span className="ri" aria-hidden="true">
                    <Icon name="users" />
                  </span>
                  <span className="rt">
                    <b>{queue.name}</b>
                    <small>{t(locale, 'deeplink.queueLabel')}</small>
                  </span>
                </div>
                <div className="rw">
                  <span className="ri" aria-hidden="true">
                    <Icon name="qr" />
                  </span>
                  <span className="rt">
                    <b>
                      <bdi className="num">{payload.code}</bdi>
                    </b>
                    <small>{t(locale, 'deeplink.codeLabel')}</small>
                  </span>
                </div>
              </div>
              <div className="b2">
                <button
                  type="button"
                  className="bt s"
                  disabled={joining}
                  onClick={onCancel}
                >
                  {t(locale, 'deeplink.cancelBtn')}
                </button>
                <button
                  type="button"
                  className="bt p"
                  disabled={joining || !queueMatches || Boolean(lookupError)}
                  onClick={onConfirm}
                >
                  {joining
                    ? t(locale, 'guest.joining')
                    : t(locale, 'deeplink.confirmBtn')}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
