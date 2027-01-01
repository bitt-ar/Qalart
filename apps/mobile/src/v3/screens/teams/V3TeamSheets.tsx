'use client';

import {
  TEAM_LIMITS,
  TEAM_PERMISSIONS,
  t,
  type LocaleCode,
  type Team,
  type TeamInvitation,
  type TeamMember,
  type TeamMemberPermissions,
  type TeamPermission,
  type UpdateTeamInput,
  type UpdateTeamMemberByOwnerInput,
} from '@qalart/shared';
import { useState, type FormEvent } from 'react';
import { isPermissionDenied } from '@/lib/team-access';
import { Sheet } from '@/v3/motion';
import { V3SwitchRow } from '@/v3/screens/settings';
import { Button, Field, Icon, Section, type IconName } from '@/v3/ui';

export const V3_TEAM_ICONS: ReadonlyArray<{
  id: string;
  label: Parameters<typeof t>[1];
  icon: IconName;
}> = [
  { id: 'users', label: 'teams.icon.users', icon: 'users' },
  { id: 'store', label: 'teams.icon.store', icon: 'store' },
  { id: 'ticket', label: 'teams.icon.ticket', icon: 'ticket' },
  { id: 'bag', label: 'teams.icon.bag', icon: 'bag' },
  { id: 'bell', label: 'teams.icon.bell', icon: 'bell' },
  { id: 'star', label: 'teams.icon.star', icon: 'star' },
  { id: 'chart', label: 'teams.icon.chart', icon: 'chart' },
  { id: 'clock', label: 'teams.icon.clock', icon: 'clock' },
];

export function resolveV3TeamIcon(logoKey: string | null | undefined): IconName {
  const key = (logoKey ?? 'users').toLowerCase();
  if (key === 'sparkles') return 'star';
  return V3_TEAM_ICONS.find((opt) => opt.id === key)?.icon ?? 'users';
}

export interface V3TeamFormSheetProps {
  open: boolean;
  locale: LocaleCode;
  mode: 'create' | 'edit';
  initialTeam?: Team | null;
  busy?: boolean;
  onClose: () => void;
  onSubmit: (patch: UpdateTeamInput) => Promise<void>;
}

/**
 * Prototype `SH.team` (create / edit team bottom sheet, no X button).
 */
export function V3TeamFormSheet({
  open,
  locale,
  mode,
  initialTeam,
  busy = false,
  onClose,
  onSubmit,
}: V3TeamFormSheetProps) {
  const [name, setName] = useState(initialTeam?.name ?? '');
  const [description, setDescription] = useState(initialTeam?.description ?? '');
  const [logoKey, setLogoKey] = useState(() => {
    const raw = (initialTeam?.logoKey ?? 'users').toLowerCase();
    return raw === 'sparkles' ? 'star' : raw;
  });
  const [formErr, setFormErr] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setFormErr(t(locale, 'teams.errorGeneric'));
      return;
    }
    setFormErr(null);
    await onSubmit({
      name: trimmed,
      description: description.trim().slice(0, TEAM_LIMITS.maxDescription),
      logoKey,
    });
  };

  const title = mode === 'edit' ? t(locale, 'teams.editTitle') : t(locale, 'teams.createTitle');

  return (
    <Sheet open={open} onClose={onClose} ariaLabel={title} title={title}>
      <form onSubmit={(e) => void handleSubmit(e)}>
        <Field
          id="tmName"
          label={t(locale, 'teams.nameLabel')}
          maxLength={TEAM_LIMITS.maxName}
          required
          autoComplete="off"
          placeholder={t(locale, 'teams.namePlaceholder')}
          value={name}
          onValueChange={setName}
        />

        <div className="fd">
          <div className="v3-tm-lbl-row">
            <span>{t(locale, 'teams.descLabel')}</span>
            {description.length >= 100 && (
              <span className="v3-tm-counter num" data-testid="team-desc-counter">
                {description.length}/{TEAM_LIMITS.maxDescription}
              </span>
            )}
          </div>
          <textarea
            id="tmDesc"
            className="v3-tm-desc"
            maxLength={TEAM_LIMITS.maxDescription}
            rows={2}
            placeholder={t(locale, 'teams.descPlaceholder')}
            aria-label={t(locale, 'teams.descLabel')}
            value={description}
            onChange={(e) =>
              setDescription(e.target.value.slice(0, TEAM_LIMITS.maxDescription))
            }
          />
        </div>

        <div className="lbl">{t(locale, 'teams.iconLabel')}</div>
        <div className="ics" role="group" aria-label={t(locale, 'teams.iconLabel')}>
          {V3_TEAM_ICONS.map((opt) => {
            const on = logoKey === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={on}
                aria-label={t(locale, opt.label)}
                onClick={() => setLogoKey(opt.id)}
              >
                <Icon name={opt.icon} />
              </button>
            );
          })}
        </div>

        {formErr && (
          <p className="errt" role="alert">
            <Icon name="warn" />
            {formErr}
          </p>
        )}

        <Button type="submit" variant="p" disabled={busy}>
          {mode === 'edit' ? t(locale, 'teams.saveChanges') : t(locale, 'teams.createShort')}
        </Button>
      </form>
    </Sheet>
  );
}

export interface V3MemberProfileSheetProps {
  open: boolean;
  locale: LocaleCode;
  teamName: string;
  member: TeamMember;
  canKick: boolean;
  busy?: boolean;
  onClose: () => void;
  onSave: (patch: UpdateTeamMemberByOwnerInput) => Promise<void>;
  onRequestKick: () => void;
}

const PERMISSION_ROWS: Array<{
  key: TeamPermission;
  icon: IconName;
  label: Parameters<typeof t>[1];
}> = [
  { key: 'editOrders', icon: 'bag', label: 'teams.perm.editOrders' },
  { key: 'removeGuests', icon: 'ban', label: 'teams.perm.removeGuests' },
  { key: 'manageQueue', icon: 'pause', label: 'teams.perm.manageQueue' },
  { key: 'manageSubQueues', icon: 'door', label: 'teams.perm.manageSubQueues' },
  { key: 'addGuests', icon: 'users', label: 'teams.perm.addGuests' },
];

/**
 * Prototype `SH.mem` (edit member display name & caller identity, optional kick).
 */
export function V3MemberProfileSheet({
  open,
  locale,
  member,
  canKick,
  busy = false,
  onClose,
  onSave,
  onRequestKick,
}: V3MemberProfileSheetProps) {
  // Initialised once from the member as opened: a live update arriving while the
  // owner is typing must not overwrite the values in the fields.
  const [displayName, setDisplayName] = useState(member.displayName);
  const [callerIdentity, setCallerIdentity] = useState(member.callerIdentity);
  const [permissions, setPermissions] = useState<TeamMemberPermissions | undefined>(
    member.permissions,
  );
  const [saveErr, setSaveErr] = useState<string | null>(null);

  const memberTitle = member.displayName || member.email || t(locale, 'teams.roleMember');
  // Only an owner editing a non-owner member may offer permissions, and only when the
  // server actually sent them (an older server would refuse the field).
  const showPermissions =
    canKick && member.role !== 'owner' && member.permissions !== undefined;

  const handleSubmit = async (e: { preventDefault: () => void }) => {
    e.preventDefault();
    const patch: UpdateTeamMemberByOwnerInput = {
      displayName: displayName.trim().slice(0, TEAM_LIMITS.maxDisplayName),
      callerIdentity: callerIdentity.trim().slice(0, TEAM_LIMITS.maxCallerIdentity),
    };
    if (showPermissions && permissions && member.permissions) {
      const changed: Partial<TeamMemberPermissions> = {};
      for (const key of TEAM_PERMISSIONS) {
        if (permissions[key] !== member.permissions[key]) changed[key] = permissions[key];
      }
      if (Object.keys(changed).length > 0) patch.permissions = changed;
    }
    setSaveErr(null);
    try {
      await onSave(patch);
    } catch (err) {
      setSaveErr(
        isPermissionDenied(err)
          ? t(locale, 'teams.noPermission')
          : t(locale, 'teams.errorGeneric'),
      );
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      ariaLabel={t(locale, 'teams.editMemberTitle')}
      title={memberTitle}
      className="v3-member-sheet"
      footer={
        <div className="v3-tm-member-foot">
          <Button
            type="button"
            variant="p"
            disabled={busy}
            onClick={(e) => void handleSubmit(e)}
          >
            {t(locale, 'common.save')}
          </Button>
          {canKick && (
            <Button
              type="button"
              variant="d"
              data-testid={`kick-btn-${member.memberUid}`}
              disabled={busy}
              onClick={onRequestKick}
            >
              {t(locale, 'teams.kickMember')}
            </Button>
          )}
        </div>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)}>
        <Field
          id="memDisplayNameInput"
          label={t(locale, 'teams.displayNameLabel')}
          maxLength={TEAM_LIMITS.maxDisplayName}
          placeholder={t(locale, 'teams.displayNamePlaceholder')}
          value={displayName}
          onValueChange={setDisplayName}
        />
        <Field
          id="memCallerIdentityInput"
          label={t(locale, 'teams.callerIdentityLabel')}
          maxLength={TEAM_LIMITS.maxCallerIdentity}
          placeholder={t(locale, 'teams.callerIdentityPlaceholder')}
          value={callerIdentity}
          onValueChange={setCallerIdentity}
        />
        {showPermissions && permissions && (
          <>
            <Section title={t(locale, 'teams.permissionsTitle')} />
            <div className="rws">
              {PERMISSION_ROWS.map((row) => (
                <V3SwitchRow
                  key={row.key}
                  testId={`perm-${row.key}`}
                  icon={row.icon}
                  label={t(locale, row.label)}
                  ariaLabel={t(locale, row.label)}
                  checked={permissions[row.key]}
                  onChange={(checked) =>
                    setPermissions((prev) => (prev ? { ...prev, [row.key]: checked } : prev))
                  }
                />
              ))}
            </div>
          </>
        )}
        {saveErr && (
          <p className="errt" role="alert">
            <Icon name="warn" />
            {saveErr}
          </p>
        )}
      </form>
    </Sheet>
  );
}
