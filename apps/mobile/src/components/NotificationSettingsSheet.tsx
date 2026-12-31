'use client';

import { t, type AlertDiagnosticsResult, type LocaleCode, type ThemePalette } from '@qalart/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { capacitorAlertsBridge, type QalartAlertsBridge } from '@/lib/alerts';
import {
  DEFAULT_ALERT_SOUND_ID,
  type AlertSoundId,
} from '@/lib/alert-sounds';
import { V3NotificationSettingsPage } from '@/v3/screens/settings';

export interface NotificationSettingsSheetProps {
  locale: LocaleCode;
  notificationsEnabled: boolean;
  notifSound: boolean;
  notifVib: boolean;
  alarmMode: boolean;
  alertSound?: AlertSoundId;
  alertsBridge?: QalartAlertsBridge;
  theme?: ThemePalette;
  isDark?: boolean;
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
 * Thin container owning diagnostics polling, sound preview playback, and callbacks;
 * markup lives in `V3NotificationSettingsPage`.
 */
export function NotificationSettingsSheet({
  locale,
  notificationsEnabled,
  notifSound,
  notifVib,
  alarmMode,
  alertSound,
  alertsBridge = capacitorAlertsBridge,
  theme,
  isDark,
  onToggleNotifications,
  onToggleSound,
  onToggleVib,
  onToggleAlarmMode,
  onChangeAlertSound,
  onClose,
}: NotificationSettingsSheetProps) {
  const [diagnostics, setDiagnostics] = useState<AlertDiagnosticsResult | null>(null);
  const [localSoundId, setLocalSoundId] = useState<AlertSoundId>(alertSound ?? DEFAULT_ALERT_SOUND_ID);
  const [playingSoundId, setPlayingSoundId] = useState<AlertSoundId | null>(null);
  const playTimerRef = useRef<number | null>(null);

  const selectedSoundId = alertSound ?? localSoundId;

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

  const handleClose = useCallback(() => {
    stopPreview();
    onClose();
  }, [onClose, stopPreview]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleClose]);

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

  const handleTestChime = () => {
    alertsBridge.playChimePreview({
      sound: notifSound,
      vibration: notifVib,
      soundId: selectedSoundId,
    });
  };

  const showFullScreenAlarmRow =
    notificationsEnabled &&
    alarmMode &&
    (alertsBridge.isNativeAndroid() ||
      typeof diagnostics?.canUseFullScreenIntent === 'boolean');

  return (
    <V3NotificationSettingsPage
      locale={locale}
      notificationsEnabled={notificationsEnabled}
      notifSound={notifSound}
      notifVib={notifVib}
      alarmMode={alarmMode}
      selectedSoundId={selectedSoundId}
      playingSoundId={playingSoundId}
      diagnostics={diagnostics}
      showFullScreenAlarmRow={showFullScreenAlarmRow}
      fullScreenAlarmTitle={FULL_SCREEN_ALARM_LABELS[locale].title}
      fullScreenAlarmStatus={
        diagnostics?.canUseFullScreenIntent
          ? FULL_SCREEN_ALARM_LABELS[locale].enabled
          : FULL_SCREEN_ALARM_LABELS[locale].tapToEnable
      }
      describeIssue={(issue) => describeIssue(locale, issue)}
      theme={theme}
      isDark={isDark}
      onToggleNotifications={onToggleNotifications}
      onToggleSound={onToggleSound}
      onToggleVib={onToggleVib}
      onToggleAlarmMode={onToggleAlarmMode}
      onOpenFullScreenAlarm={() =>
        void alertsBridge.openNotificationSettings('full_screen_intent')
      }
      onOpenSystemSettings={() =>
        void alertsBridge.openNotificationSettings('app_notifications')
      }
      onTestChime={handleTestChime}
      onFixDiagnostics={() => {
        if (diagnostics) {
          void alertsBridge.openNotificationSettings(diagnostics.settingsTarget);
        }
      }}
      onPickSound={handlePickSound}
      onClose={handleClose}
    />
  );
}
