'use client';

import { t, type AlertDiagnosticsResult, type LocaleCode } from '@qalart/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { capacitorAlertsBridge, type QalartAlertsBridge } from '@/lib/alerts';
import {
  ALERT_SOUNDS,
  DEFAULT_ALERT_SOUND_ID,
  getAlertSoundById,
  type AlertSoundId,
} from '@/lib/alert-sounds';
import { closeFullSheet } from '@/lib/motion';
import { QIcon } from './QalartArt';

export interface NotificationSettingsSheetProps {
  locale: LocaleCode;
  notificationsEnabled: boolean;
  notifSound: boolean;
  notifVib: boolean;
  alarmMode: boolean;
  alertSound?: AlertSoundId;
  alertsBridge?: QalartAlertsBridge;
  onToggleNotifications: (enabled: boolean) => void;
  onToggleSound: (enabled: boolean) => void;
  onToggleVib: (enabled: boolean) => void;
  onToggleAlarmMode: (enabled: boolean) => void;
  onChangeAlertSound?: (soundId: AlertSoundId) => void;
  onClose: () => void;
}

const FULL_SCREEN_ALARM_LABELS: Record<
  LocaleCode,
  { title: string; enabled: string; tapToEnable: string }
> = {
  en: {
    title: 'Full-screen lock alarm',
    enabled: 'Enabled',
    tapToEnable: 'Tap to allow',
  },
  ar: {
    title: 'منبه ملء الشاشة',
    enabled: 'مفعّل',
    tapToEnable: 'اضغط للسماح',
  },
  fr: {
    title: 'Alarme plein écran',
    enabled: 'Activé',
    tapToEnable: 'Appuyer pour autoriser',
  },
  es: {
    title: 'Alarma en pantalla completa',
    enabled: 'Activada',
    tapToEnable: 'Toca para permitir',
  },
  de: {
    title: 'Vollbild-Weckalarm',
    enabled: 'Aktiv',
    tapToEnable: 'Tippen zum Erlauben',
  },
  tr: {
    title: 'Tam ekran alarmı',
    enabled: 'Etkin',
    tapToEnable: 'İzin vermek için dokunun',
  },
};

function describeIssue(locale: LocaleCode, issue: string): string {
  switch (issue) {
    case 'notifications_disabled':
      return t(locale, 'notif.diagIssueNotifOff');
    case 'turn_channel_blocked':
      return t(locale, 'notif.diagIssueChannelBlocked');
    case 'alarm_channel_blocked':
      return t(locale, 'notif.diagIssueAlarmBlocked');
    case 'dnd_active':
      return t(locale, 'notif.diagIssueDnd');
    case 'oem_background_limit':
      return t(locale, 'notif.diagIssueOemBg');
    default:
      return t(locale, 'notif.diagBannerBody');
  }
}

/**
 * 1:1 Forest Garden Cozy port of `buildNotifSettingsSheet` from `qalart-app.html`
 * extended with opt-in Loud Alarm Mode (`USAGE_ALARM`), Test Chime, and silent
 * non-blocking OEM health-check banner (shown ONLY when `hasIssue === true`).
 */
export function NotificationSettingsSheet({
  locale,
  notificationsEnabled,
  notifSound,
  notifVib,
  alarmMode,
  alertSound,
  alertsBridge = capacitorAlertsBridge,
  onToggleNotifications,
  onToggleSound,
  onToggleVib,
  onToggleAlarmMode,
  onChangeAlertSound,
  onClose,
}: NotificationSettingsSheetProps) {
  const [diagnostics, setDiagnostics] = useState<AlertDiagnosticsResult | null>(null);
  const [localSoundId, setLocalSoundId] = useState<AlertSoundId>(alertSound ?? DEFAULT_ALERT_SOUND_ID);
  const [soundPickerOpen, setSoundPickerOpen] = useState(false);
  const [playingSoundId, setPlayingSoundId] = useState<AlertSoundId | null>(null);
  const playTimerRef = useRef<number | null>(null);
  const scrimRef = useRef<HTMLDivElement | null>(null);
  const soundScrimRef = useRef<HTMLDivElement | null>(null);

  const selectedSoundId = alertSound ?? localSoundId;
  const selectedSound = getAlertSoundById(selectedSoundId);

  const stopPreview = useCallback(() => {
    if (playTimerRef.current !== null) {
      window.clearTimeout(playTimerRef.current);
      playTimerRef.current = null;
    }
    setPlayingSoundId(null);
    alertsBridge.stopAlertFeedback();
  }, [alertsBridge]);

  useEffect(() => () => {
    if (playTimerRef.current !== null) {
      window.clearTimeout(playTimerRef.current);
      playTimerRef.current = null;
    }
  }, []);

  const handleCloseSoundPicker = useCallback(() => {
    stopPreview();
    closeFullSheet(soundScrimRef.current, () => setSoundPickerOpen(false));
  }, [stopPreview]);

  const handleClose = useCallback(() => {
    stopPreview();
    closeFullSheet(scrimRef.current, onClose);
  }, [onClose, stopPreview]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (soundPickerOpen) handleCloseSoundPicker();
        else handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleClose, handleCloseSoundPicker, soundPickerOpen]);

  useEffect(() => {
    if (!soundPickerOpen) return;
    const win = window as Window & { __QALART_HANDLE_BACK__?: () => boolean };
    const marker = `qalart-sound-picker-${Date.now()}-${Math.random().toString(36).slice(2)}`;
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

    const onPopState = () => {
      closedByPop = true;
      handleCloseSoundPicker();
    };

    const prevBack = win.__QALART_HANDLE_BACK__;
    const nestedBack = () => {
      handleCloseSoundPicker();
      return true;
    };
    win.__QALART_HANDLE_BACK__ = nestedBack;
    window.addEventListener('popstate', onPopState);

    return () => {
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
  }, [handleCloseSoundPicker, soundPickerOpen]);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      void alertsBridge.getDiagnostics(alarmMode).then((result) => {
        if (active) setDiagnostics(result);
      });
    };
    refresh();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [alarmMode, alertsBridge]);

  const handlePickSound = (soundId: AlertSoundId) => {
    setLocalSoundId(soundId);
    onChangeAlertSound?.(soundId);
    if (playTimerRef.current !== null) {
      window.clearTimeout(playTimerRef.current);
      playTimerRef.current = null;
    }
    setPlayingSoundId(soundId);
    alertsBridge.playChimePreview({ sound: true, vibration: notifVib, soundId });
    playTimerRef.current = window.setTimeout(() => {
      playTimerRef.current = null;
      setPlayingSoundId((curr) => (curr === soundId ? null : curr));
    }, 2600);
  };

  return (
    <div
      ref={scrimRef}
      className="q-scrim full open"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'notif.title')}
    >
      <div className="q-sheet full open notif-settings-sheet">
        <div className="sub-top full-top" data-page="notif">
          <button
            type="button"
            className="icon-btn flat"
            aria-label={t(locale, 'common.back')}
            onClick={handleClose}
          >
            <QIcon name="back" size={18} className="q-flip-rtl" />
          </button>
          <h3 className="sub-title">{t(locale, 'notif.title')}</h3>
          <span className="sub-spacer" />
        </div>

        {/* Non-blocking OEM Health Check Fix Banner (rendered ONLY when a real issue exists) */}
        {diagnostics?.hasIssue && (
          <div
            className="guest-danger-card"
            role="status"
            data-testid="oem-diagnostics-banner"
            style={{ marginBottom: 14 }}
          >
            <span className="row-sq guest-danger-sq">
              <QIcon name="warning" size={20} />
            </span>
            <div className="grow" style={{ textAlign: 'start' }}>
              <div className="row-title">{t(locale, 'notif.diagBannerTitle')}</div>
              <div className="row-sub">
                {diagnostics.issues.length > 0
                  ? describeIssue(locale, diagnostics.issues[0]!)
                  : t(locale, 'notif.diagBannerBody')}
              </div>
            </div>
            <button
              type="button"
              className="btn danger sm aui-ripple"
              data-testid="oem-diagnostics-fix-btn"
              onClick={() =>
                void alertsBridge.openNotificationSettings(diagnostics.settingsTarget)
              }
            >
              {t(locale, 'notif.diagFixBtn')}
            </button>
          </div>
        )}

        <div className="card-group">
          <div className="set-row">
            <span className="row-sq bg-mint">
              <QIcon name="bell" size={19} />
            </span>
            <span className="row-txt">
              <span className="row-title">{t(locale, 'notif.enabled')}</span>
            </span>
            <label className="q-sw">
              <input
                type="checkbox"
                checked={notificationsEnabled}
                aria-label={t(locale, 'notif.enabled')}
                onChange={(e) => onToggleNotifications(e.target.checked)}
              />
              <span />
            </label>
          </div>

          <div className="set-row" style={{ opacity: notificationsEnabled ? 1 : 0.55 }}>
            <span className="row-sq bg-lav">
              <QIcon name="vibrate" size={19} />
            </span>
            <span className="row-txt">
              <span className="row-title">{t(locale, 'notif.vibration')}</span>
            </span>
            <label className="q-sw">
              <input
                type="checkbox"
                checked={notifVib}
                disabled={!notificationsEnabled}
                aria-label={t(locale, 'notif.vibration')}
                onChange={(e) => onToggleVib(e.target.checked)}
              />
              <span />
            </label>
          </div>

          <div className="set-row" style={{ opacity: notificationsEnabled ? 1 : 0.55 }}>
            <span className="row-sq bg-butter">
              <QIcon name="volume" size={19} />
            </span>
            <span className="row-txt">
              <span className="row-title">{t(locale, 'notif.sound')}</span>
            </span>
            <label className="q-sw">
              <input
                type="checkbox"
                checked={notifSound}
                disabled={!notificationsEnabled}
                aria-label={t(locale, 'notif.sound')}
                onChange={(e) => onToggleSound(e.target.checked)}
              />
              <span />
            </label>
          </div>

          <div className="set-row" style={{ opacity: notificationsEnabled ? 1 : 0.55 }}>
            <span className="row-sq bg-peach">
              <QIcon name="bell" size={19} />
            </span>
              <span className="row-txt">
                <span className="row-title">{t(locale, 'notif.loudAlarm')}</span>
              </span>
              <label className="q-sw">
                <input
                  type="checkbox"
                  checked={alarmMode}
                  disabled={!notificationsEnabled}
                  data-testid="loud-alarm-toggle"
                  aria-label={t(locale, 'notif.loudAlarm')}
                  onChange={(e) => onToggleAlarmMode(e.target.checked)}
                />
                <span />
              </label>
            </div>

          {notificationsEnabled &&
            alarmMode &&
            (alertsBridge.isNativeAndroid() ||
              typeof diagnostics?.canUseFullScreenIntent === 'boolean') && (
              <button
                type="button"
                className="set-row"
                data-testid="full-screen-alarm-btn"
                onClick={() => void alertsBridge.openNotificationSettings('full_screen_intent')}
              >
                <span
                  className={`row-sq ${diagnostics?.canUseFullScreenIntent ? 'bg-mint' : 'bg-butter'}`}
                >
                  <QIcon name={diagnostics?.canUseFullScreenIntent ? 'check' : 'bell'} size={18} />
                </span>
                <span className="row-txt">
                  <span className="row-title">{FULL_SCREEN_ALARM_LABELS[locale].title}</span>
                  <span className="row-sub row-sub-wrap">
                    {diagnostics?.canUseFullScreenIntent
                      ? FULL_SCREEN_ALARM_LABELS[locale].enabled
                      : FULL_SCREEN_ALARM_LABELS[locale].tapToEnable}
                  </span>
                </span>
                <span className="chev">
                  <QIcon name="external" size={16} />
                </span>
              </button>
            )}
        </div>

        <div className="card-group" style={{ marginTop: 14 }}>
          <button
            type="button"
            className="set-row"
            data-testid="alert-sound-picker-row"
            onClick={() => setSoundPickerOpen(true)}
          >
            <span className="row-sq bg-butter">
              <QIcon name="volume" size={19} />
            </span>
            <span className="row-txt">
              <span className="row-title">{t(locale, 'notif.alertSound')}</span>
              <span className="row-sub">{selectedSound.name[locale]}</span>
            </span>
            <span className="chev">
              <QIcon name="chevron_right" size={16} className="q-flip-rtl" />
            </span>
          </button>

          <button
            type="button"
            className="set-row"
            data-testid="system-notif-settings-btn"
            onClick={() => void alertsBridge.openNotificationSettings('app_notifications')}
          >
            <span className="row-sq bg-sky">
              <QIcon name="settings" size={19} />
            </span>
            <span className="row-txt">
              <span className="row-title">{t(locale, 'notif.systemSettings')}</span>
            </span>
            <span className="chev">
              <QIcon name="external" size={16} />
            </span>
          </button>
        </div>
      </div>

      {soundPickerOpen && (
        <div
          ref={soundScrimRef}
          className="q-scrim full open"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'notif.alertSound')}
          data-testid="alert-sound-sheet"
        >
          <div className="q-sheet full open">
            <div className="sub-top full-top" data-page="alert-sound">
              <button
                type="button"
                className="icon-btn flat aui-ripple"
                aria-label={t(locale, 'common.back')}
                data-testid="alert-sound-back-btn"
                onClick={handleCloseSoundPicker}
              >
                <QIcon name="back" size={18} className="q-flip-rtl" />
              </button>
              <h3 className="sub-title">{t(locale, 'notif.alertSound')}</h3>
              <span className="sub-spacer" />
            </div>

            <div className="card-group sound-list aui-stagger">
              {ALERT_SOUNDS.map((sound) => {
                const selected = sound.id === selectedSoundId;
                const playing = playingSoundId === sound.id;
                return (
                  <button
                    key={sound.id}
                    type="button"
                    className={`lang-row sound-row${selected ? ' on' : ''}${playing ? ' is-playing' : ''}`}
                    data-testid={`alert-sound-option-${sound.id}`}
                    aria-pressed={selected}
                    onClick={() => handlePickSound(sound.id)}
                  >
                    <span
                      className={`sound-play-badge${selected || playing ? ' on' : ''}`}
                      aria-hidden="true"
                    >
                      {playing ? (
                        <span className="sound-eq">
                          <i />
                          <i />
                          <i />
                        </span>
                      ) : (
                        <QIcon name="play" size={15} />
                      )}
                    </span>
                    <span className="row-txt">
                      <span className="row-title">{sound.name[locale]}</span>
                      {playing && (
                        <span className="row-sub">{t(locale, 'notif.soundPlaying')}</span>
                      )}
                    </span>
                    <span className={`aui-chk${selected ? ' on' : ''}`} aria-hidden="true">
                      <svg viewBox="0 0 24 24">
                        <path d="M5 12.5 9.5 17 19 7.5" />
                      </svg>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
