'use client';

import { t, type AlertDiagnosticsResult, type LocaleCode, type ThemePalette } from '@qalart/shared';
import { ALERT_SOUNDS, type AlertSoundId } from '@/lib/alert-sounds';
import { Button, Icon, Page, Row, Section } from '@/v3/ui';
import { V3BackSwipeHost } from './V3BackSwipeStack';
import { V3SwitchRow } from './V3SwitchRow';

const SOUND_COLOR_CYCLE = ['g', 'b', 'e', 'a', 'd', 'f'] as const;

export interface V3NotificationSettingsPageProps {
  locale: LocaleCode;
  notificationsEnabled: boolean;
  notifSound: boolean;
  notifVib: boolean;
  alarmMode: boolean;
  selectedSoundId: AlertSoundId;
  playingSoundId: AlertSoundId | null;
  diagnostics: AlertDiagnosticsResult | null;
  showFullScreenAlarmRow: boolean;
  fullScreenAlarmTitle: string;
  fullScreenAlarmStatus: string;
  describeIssue: (issue: string) => string;
  theme?: ThemePalette;
  isDark?: boolean;
  onToggleNotifications: (enabled: boolean) => void;
  onToggleSound: (enabled: boolean) => void;
  onToggleVib: (enabled: boolean) => void;
  onToggleAlarmMode: (enabled: boolean) => void;
  onOpenFullScreenAlarm: () => void;
  onOpenSystemSettings: () => void;
  onTestChime: () => void;
  onFixDiagnostics: () => void;
  onPickSound: (soundId: AlertSoundId) => void;
  onClose: () => void;
}

/**
 * Exact prototype `SC.notif` full page with inline sound list, playing equalizer,
 * OEM diagnostics `.due.k-g` banner, and 1:1 edge drag-back.
 */
export function V3NotificationSettingsPage({
  locale,
  notificationsEnabled,
  notifSound,
  notifVib,
  alarmMode,
  selectedSoundId,
  playingSoundId,
  diagnostics,
  showFullScreenAlarmRow,
  fullScreenAlarmTitle,
  fullScreenAlarmStatus,
  describeIssue,
  theme,
  isDark,
  onToggleNotifications,
  onToggleSound,
  onToggleVib,
  onToggleAlarmMode,
  onOpenFullScreenAlarm,
  onOpenSystemSettings,
  onTestChime,
  onFixDiagnostics,
  onPickSound,
  onClose,
}: V3NotificationSettingsPageProps) {
  const issuesList =
    diagnostics?.issues && diagnostics.issues.length > 0
      ? diagnostics.issues.map(describeIssue)
      : [t(locale, 'notif.diagBannerBody')];

  return (
    <V3BackSwipeHost
      locale={locale}
      theme={theme}
      isDark={isDark}
      zIndex={46}
      onPop={onClose}
      role="dialog"
      ariaModal
      ariaLabel={t(locale, 'notif.title')}
      pages={[
        {
          key: 'notif-main',
          render: () => (
            <Page
              title={t(locale, 'notif.title')}
              subtitle={t(locale, 'notif.subtitle')}
              colorKey="t"
              backLabel={t(locale, 'common.back')}
              onBack={onClose}
            >
              {diagnostics?.hasIssue && (
                <div
                  className="due k-g"
                  role="status"
                  data-testid="oem-diagnostics-banner"
                >
                  <div>
                    <b>{t(locale, 'notif.diagBannerTitle')}</b>
                    <small>{t(locale, 'notif.diagBannerBody')}</small>
                  </div>
                  <ul>
                    {issuesList.map((txt, idx) => (
                      <li key={idx}>{txt}</li>
                    ))}
                  </ul>
                  <Button
                    variant="p"
                    data-testid="oem-diagnostics-fix-btn"
                    onClick={onFixDiagnostics}
                  >
                    {t(locale, 'notif.diagFixBtn')}
                  </Button>
                </div>
              )}

              <div className="rws" data-no-back="">
                <V3SwitchRow
                  ariaLabel={t(locale, 'notif.enabled')}
                  label={t(locale, 'notif.enabled')}
                  subtitle={t(locale, 'notif.enabledSub')}
                  checked={notificationsEnabled}
                  hapticsEnabled={notifVib}
                  onChange={onToggleNotifications}
                />
                <V3SwitchRow
                  ariaLabel={t(locale, 'notif.vibration')}
                  label={t(locale, 'notif.vibration')}
                  subtitle={t(locale, 'notif.vibrationSub')}
                  checked={notifVib}
                  disabled={!notificationsEnabled}
                  hapticsEnabled={notifVib}
                  onChange={onToggleVib}
                />
                <V3SwitchRow
                  ariaLabel={t(locale, 'notif.sound')}
                  label={t(locale, 'notif.sound')}
                  subtitle={t(locale, 'notif.soundSub')}
                  checked={notifSound}
                  disabled={!notificationsEnabled}
                  hapticsEnabled={notifVib}
                  onChange={onToggleSound}
                />
                <V3SwitchRow
                  testId="loud-alarm-toggle"
                  ariaLabel={t(locale, 'notif.loudAlarm')}
                  label={t(locale, 'notif.loudAlarm')}
                  subtitle={t(locale, 'notif.loudAlarmSub')}
                  checked={alarmMode}
                  disabled={!notificationsEnabled}
                  hapticsEnabled={notifVib}
                  onChange={onToggleAlarmMode}
                />
                {showFullScreenAlarmRow && (
                  <V3SwitchRow
                    testId="full-screen-alarm-btn"
                    ariaLabel={fullScreenAlarmTitle}
                    label={fullScreenAlarmTitle}
                    subtitle={fullScreenAlarmStatus}
                    checked={Boolean(diagnostics?.canUseFullScreenIntent)}
                    hapticsEnabled={notifVib}
                    onChange={onOpenFullScreenAlarm}
                  />
                )}
                <button
                  type="button"
                  className="rw"
                  data-testid="system-notif-settings-btn"
                  onClick={onOpenSystemSettings}
                >
                  <span className="ri">
                    <Icon name="gear" />
                  </span>
                  <span className="rt">
                    <b>{t(locale, 'notif.systemSettings')}</b>
                    <small>{t(locale, 'notif.systemSettingsSub')}</small>
                  </span>
                  <Icon name="fw" />
                </button>
                <Row
                  icon="bell"
                  title={t(locale, 'notif.testChime')}
                  subtitle={t(locale, 'notif.testChimeSub')}
                  showChevron={false}
                  onClick={onTestChime}
                />
              </div>

              <Section title={t(locale, 'notif.alertSound')} />
              <p className="hint l">{t(locale, 'notif.alertSoundHint')}</p>
              <div
                className="snds"
                role="radiogroup"
                aria-label={t(locale, 'notif.alertSound')}
              >
                {ALERT_SOUNDS.map((sound, idx) => {
                  const selected = sound.id === selectedSoundId;
                  const playing = playingSoundId === sound.id;
                  const colorKey = SOUND_COLOR_CYCLE[idx % SOUND_COLOR_CYCLE.length];
                  return (
                    <button
                      key={sound.id}
                      type="button"
                      className={`k-${colorKey}`}
                      role="radio"
                      aria-checked={selected}
                      data-testid={`alert-sound-option-${sound.id}`}
                      onClick={() => onPickSound(sound.id)}
                    >
                      <b className="num">{idx + 1}</b>
                      <span>{sound.name[locale]}</span>
                      <small>
                        {playing ? (
                          t(locale, 'notif.soundPlaying')
                        ) : selected ? (
                          <Icon name="check" />
                        ) : (
                          <Icon name="play" />
                        )}
                      </small>
                      {playing ? (
                        <i className="eq" aria-hidden="true">
                          <u />
                          <u />
                          <u />
                          <u />
                        </i>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </Page>
          ),
        },
      ]}
    />
  );
}
