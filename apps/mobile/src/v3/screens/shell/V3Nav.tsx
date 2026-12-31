'use client';

import { t, type LocaleCode } from '@qalart/shared';
import { Icon, PlusMenu, TabBar, type PlusMenuAction, type TabBarItem } from '@/v3/ui';
import { OPERATOR_LABELS } from '../operator/helpers';

export type OperatorTabId = 'home' | 'join' | 'store' | 'account';
export type GuestNavId = 'ghome' | 'gpass' | 'gmenu' | 'arch' | 'ghub';

export interface V3OperatorNavProps {
  locale: LocaleCode;
  activeTab: OperatorTabId;
  /** The open page has nothing on it yet: the round button beckons, because it is the only way to add. */
  empty?: boolean;
  arcOpen: boolean;
  onArcOpenChange: (open: boolean) => void;
  onSelectTab: (tab: OperatorTabId) => void;
  onActiveTabTap?: (tab: OperatorTabId) => void;
  onPrimaryAdd: () => void;
  arcActions: PlusMenuAction[];
  hapticsEnabled?: boolean;
}

export function V3OperatorNav({
  locale,
  activeTab,
  empty = false,
  arcOpen,
  onArcOpenChange,
  onSelectTab,
  onActiveTabTap,
  onPrimaryAdd,
  arcActions,
  hapticsEnabled = true,
}: V3OperatorNavProps) {
  const items: TabBarItem[] = [
    { id: 'home', label: t(locale, 'nav.home'), icon: 'home' },
    { id: 'join', label: OPERATOR_LABELS.footerJoin[locale], ariaLabel: t(locale, 'nav.joinQueue'), icon: 'scan' },
    { id: 'store', label: t(locale, 'nav.store'), icon: 'store' },
    { id: 'account', label: t(locale, 'nav.reports'), icon: 'chart' },
  ];

  const addAriaLabel =
    activeTab === 'join'
      ? t(locale, 'guest.joinCodeBtn')
      : activeTab === 'store'
        ? t(locale, 'catalog.addItem')
        : activeTab === 'account'
          ? t(locale, 'hub.logCost')
          : t(locale, 'nav.quickActions');

  const supportsArc = activeTab === 'home' || activeTab === 'store';

  return (
    <TabBar
      items={items}
      activeId={activeTab}
      onSelect={(id) => onSelectTab(id as OperatorTabId)}
      onActiveTap={(id) => onActiveTabTap?.(id as OperatorTabId)}
      ariaLabel={OPERATOR_LABELS.primaryNav[locale]}
      actionButton={
        supportsArc ? (
          <PlusMenu
            open={arcOpen}
            onOpenChange={onArcOpenChange}
            actions={arcActions}
            buttonAriaLabel={addAriaLabel}
            menuAriaLabel={t(locale, 'nav.quickActions')}
            closeAriaLabel={t(locale, 'common.close')}
            dataTour={activeTab === 'home' ? 'fab-add' : undefined}
            hapticsEnabled={hapticsEnabled}
            nudge={empty}
          />
        ) : (
          <button
            type="button"
            className={`add v3-add${empty ? ' v3-nudge' : ''}`}
            aria-label={addAriaLabel}
            onClick={onPrimaryAdd}
          >
            <Icon name="plus" />
          </button>
        )
      }
    />
  );
}

export interface V3GuestNavProps {
  locale: LocaleCode;
  activeId: GuestNavId;
  hasActivePass: boolean;
  canOrderMenu: boolean;
  empty?: boolean;
  onSelect: (id: GuestNavId) => void;
  onActiveTap?: (id: GuestNavId) => void;
  onJoinTap: () => void;
}

export function V3GuestNav({
  locale,
  activeId,
  hasActivePass,
  canOrderMenu,
  empty = false,
  onSelect,
  onActiveTap,
  onJoinTap,
}: V3GuestNavProps) {
  const items: TabBarItem[] = [
    { id: 'ghome', label: t(locale, 'nav.home'), icon: 'home' },
    ...(hasActivePass
      ? [{ id: 'gpass', label: t(locale, 'nav.pass'), icon: 'ticket' as const }]
      : []),
    ...(hasActivePass && canOrderMenu
      ? [{ id: 'gmenu', label: t(locale, 'nav.order'), icon: 'bag' as const }]
      : [{ id: 'arch', label: t(locale, 'drawer.archive'), icon: 'box' as const }]),
    { id: 'ghub', label: t(locale, 'nav.hub'), icon: 'users' },
  ];

  return (
    <TabBar
      className="gn"
      items={items}
      activeId={activeId}
      onSelect={(id) => onSelect(id as GuestNavId)}
      onActiveTap={(id) => onActiveTap?.(id as GuestNavId)}
      ariaLabel={OPERATOR_LABELS.primaryNav[locale]}
      actionButton={
        <button
          type="button"
          className={`add v3-add${empty ? ' v3-nudge' : ''}`}
          aria-label={t(locale, 'nav.joinQueue')}
          onClick={onJoinTap}
        >
          <Icon name="scan" />
        </button>
      }
    />
  );
}
