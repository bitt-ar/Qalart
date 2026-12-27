'use client';

import { t, type AlertDiagnosticsResult, type LocaleCode } from '@qalart/shared';
import { useEffect, useState } from 'react';
import { capacitorAlertsBridge, type QalartAlertsBridge } from '@/lib/alerts';
import { QIcon } from './QalartArt';

export interface NotificationSettingsSheetProps {
  locale: LocaleCode;
  notificationsEnabled: boolean;
  notifSound: boolean;
  notifVib: boolean;
  alarmMode: boolean;
  alertsBridge?: QalartAlertsBridge;
  onToggleNotifications: (enabled: boolean) => void;
  onToggleSound: (enabled: boolean) => void;
  onToggleVib: (enabled: boolean) => void;
  onToggleAlarmMode: (enabled: boolean) => void;
  onClose: () => void;
}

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
  alertsBridge = capacitorAlertsBridge,
  onToggleNotifications,
  onToggleSound,
  onToggleVib,
  onToggleAlarmMode,
  onClose,
}: NotificationSettingsSheetProps) {
  const [diagnostics, setDiagnostics] = useState<AlertDiagnosticsResult | null>(null);
  const [chimeNotice, setChimeNotice] = useState(false);

  useEffect(() => {
    let active = true;
    void alertsBridge.getDiagnostics(alarmMode).then((result) => {
      if (active) setDiagnostics(result);
    });
    return () => {
      active = false;
    };
  }, [alarmMode, alertsBridge]);

  const handleTestChime = () => {
    alertsBridge.playChimePreview({ sound: notifSound, vibration: notifVib });
    setChimeNotice(true);
    setTimeout(() => setChimeNotice(false), 1800);
  };

  return (
    <div
      className="q-scrim open"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'notif.title')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet open">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h2 className="sheet-title">{t(locale, 'notif.title')}</h2>
          <button
            type="button"
            className="icon-btn flat"
            aria-label={t(locale, 'common.close')}
            onClick={onClose}
          >
            <QIcon name="close" size={18} />
          </button>
        </div>

        <p className="qj-sub" style={{ marginBottom: 12 }}>
          {t(locale, 'notif.subtitle')}
        </p>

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
              <span className="row-sub">{t(locale, 'notif.enabledSub')}</span>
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
              <span className="row-sub">{t(locale, 'notif.vibrationSub')}</span>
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
              <span className="row-sub">{t(locale, 'notif.soundSub')}</span>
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
              <span className="row-sub row-sub-wrap">{t(locale, 'notif.loudAlarmSub')}</span>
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
        </div>

        <div className="card-group" style={{ marginTop: 14 }}>
          <button
            type="button"
            className="set-row"
            data-testid="test-chime-btn"
            onClick={handleTestChime}
          >
            <span className="row-sq bg-butter">
              <QIcon name="bell" size={19} />
            </span>
            <span className="row-txt">
              <span className="row-title">{t(locale, 'notif.testChime')}</span>
              <span className="row-sub">
                {chimeNotice ? t(locale, 'notif.testChimeSent') : t(locale, 'notif.testChimeSub')}
              </span>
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
              <span className="row-sub">{t(locale, 'notif.systemSettingsSub')}</span>
            </span>
            <span className="chev">
              <QIcon name="external" size={16} />
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
