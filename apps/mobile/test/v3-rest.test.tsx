import { fireEvent, render, screen, within } from '@testing-library/react';
import { t } from '@qalart/shared';
import { describe, expect, it, vi } from 'vitest';
import { GuestPassBandsView, type GuestBandItem } from '@/v3/screens/guest/GuestPassBandsView';
import { V3GuestHubView } from '@/v3/screens/guest/V3GuestHubView';
import { V3ToastHost } from '@/v3/screens/shell/V3ToastHost';

function makeBand(overrides: Partial<GuestBandItem> = {}): GuestBandItem {
  return {
    id: 't44',
    code: '044',
    colorKey: 'b',
    textureUrl: '/assets/library/m_cafe0.webp',
    statusLine: t('ar', 'guest.statusWaiting'),
    title: 'قهوة الركن',
    subtitle: (
      <>
        {t('ar', 'guest.aheadLabel')} <b className="num">2</b>
      </>
    ),
    subQueueName: 'الجلسات',
    onTap: vi.fn(),
    onHold: vi.fn(),
    ...overrides,
  };
}

describe('v3 guest ticket list, hub, operator join & toasts', () => {
  it('renders active and completed guest bands with combined status+subqueue line and search toggle', () => {
    const onOpenMenu = vi.fn();
    const onOpenSearch = vi.fn();
    const onOpenScan = vi.fn();
    const active1 = makeBand();
    const active2 = makeBand({
      id: 't12',
      code: '012',
      colorKey: 'e',
      title: 'عيادات الشفاء',
      subQueueName: null,
    });
    const done1 = makeBand({
      id: 't73',
      code: '073',
      colorKey: 'c',
      statusLine: t('ar', 'guest.statusCompleted'),
      title: 'صالون ليلك',
      subtitle: undefined,
      subQueueName: null,
      done: true,
    });

    render(
      <GuestPassBandsView
        locale="ar"
        headerTitle="Qalart"
        headerSubtitle={t('ar', 'drawer.guest')}
        menuLabel={t('ar', 'nav.menu')}
        searchBtnLabel={t('ar', 'common.search')}
        closeSearchLabel={t('ar', 'nav.closeSearch')}
        searchPlaceholder={t('ar', 'nav.searchPasses')}
        scanBtnLabel={t('ar', 'guest.scanQrBtn')}
        showSearchBtn
        activeHeading={t('ar', 'guest.activePasses')}
        completedHeading={t('ar', 'guest.statusCompleted')}
        emptyTitle={t('ar', 'guest.noActivePasses')}
        emptyBody={t('ar', 'guest.noTicketBody')}
        joinBtnLabel={t('ar', 'guest.joinBtn')}
        activeBands={[active1, active2]}
        completedBands={[done1]}
        onOpenMenu={onOpenMenu}
        onOpenSearch={onOpenSearch}
        onOpenScan={onOpenScan}
        onOpenJoin={vi.fn()}
      />,
    );

    const subBadge = screen.getByTestId('guest-subqueue-badge');
    expect(subBadge.textContent).toBe(`${t('ar', 'guest.statusWaiting')} · الجلسات`);
    expect(screen.getByTestId('guest-pass-done-stamp').textContent).toBe(
      t('ar', 'guest.statusCompleted'),
    );
    expect(screen.getByText('044')).toBeInTheDocument();
    expect(screen.getByText('012')).toBeInTheDocument();
    expect(screen.getByText('073')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: t('ar', 'nav.menu') }));
    fireEvent.click(screen.getByRole('button', { name: t('ar', 'common.search') }));
    fireEvent.click(screen.getByRole('button', { name: t('ar', 'guest.scanQrBtn') }));
    expect(onOpenMenu).toHaveBeenCalledTimes(1);
    expect(onOpenSearch).toHaveBeenCalledTimes(1);
    expect(onOpenScan).toHaveBeenCalledTimes(1);
  });

  it('switches header into search mode and invokes close/change callbacks', () => {
    const onSearchQueryChange = vi.fn();
    const onCloseSearch = vi.fn();

    render(
      <GuestPassBandsView
        locale="en"
        headerTitle="Qalart"
        headerSubtitle={t('en', 'drawer.guest')}
        menuLabel={t('en', 'nav.menu')}
        searchBtnLabel={t('en', 'common.search')}
        closeSearchLabel={t('en', 'nav.closeSearch')}
        searchPlaceholder={t('en', 'nav.searchPasses')}
        scanBtnLabel={t('en', 'guest.scanQrBtn')}
        showSearchBtn
        searchOpen
        searchQuery="044"
        activeHeading={t('en', 'guest.activePasses')}
        completedHeading={t('en', 'guest.statusCompleted')}
        emptyTitle={t('en', 'guest.noActivePasses')}
        emptyBody={t('en', 'guest.noTicketBody')}
        joinBtnLabel={t('en', 'guest.joinBtn')}
        activeBands={[makeBand({ title: 'Corner Roastery', subQueueName: 'Seating' })]}
        completedBands={[]}
        onSearchQueryChange={onSearchQueryChange}
        onCloseSearch={onCloseSearch}
        onOpenJoin={vi.fn()}
      />,
    );

    const input = screen.getByRole('textbox', { name: t('en', 'nav.searchPasses') });
    fireEvent.change(input, { target: { value: '012' } });
    expect(onSearchQueryChange).toHaveBeenCalledWith('012');

    fireEvent.click(screen.getByRole('button', { name: t('en', 'nav.closeSearch') }));
    expect(onCloseSearch).toHaveBeenCalledTimes(1);
  });

  it('renders empty state with body text in guest mode and dual scan/code buttons in operator join mode', () => {
    const onOpenScan = vi.fn();
    const onOpenJoin = vi.fn();
    const { rerender } = render(
      <GuestPassBandsView
        locale="ar"
        headerTitle="Qalart"
        headerSubtitle={t('ar', 'drawer.guest')}
        menuLabel={t('ar', 'nav.menu')}
        searchBtnLabel={t('ar', 'common.search')}
        closeSearchLabel={t('ar', 'nav.closeSearch')}
        searchPlaceholder={t('ar', 'nav.searchPasses')}
        scanBtnLabel={t('ar', 'guest.scanQrBtn')}
        activeHeading={t('ar', 'guest.activePasses')}
        completedHeading={t('ar', 'guest.statusCompleted')}
        emptyTitle={t('ar', 'guest.noActivePasses')}
        emptyBody={t('ar', 'guest.noTicketBody')}
        joinBtnLabel={t('ar', 'guest.joinBtn')}
        activeBands={[]}
        completedBands={[]}
        onOpenScan={onOpenScan}
        onOpenJoin={onOpenJoin}
      />,
    );

    expect(screen.getByText(t('ar', 'guest.noTicketBody'))).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: t('ar', 'guest.joinBtn') }));
    expect(onOpenJoin).toHaveBeenCalledTimes(1);

    rerender(
      <GuestPassBandsView
        locale="ar"
        headerTitle="انضمام"
        headerSubtitle={t('ar', 'drawer.guestMode')}
        menuLabel={t('ar', 'nav.menu')}
        searchBtnLabel={t('ar', 'common.search')}
        closeSearchLabel={t('ar', 'nav.closeSearch')}
        searchPlaceholder={t('ar', 'nav.searchPasses')}
        scanBtnLabel={t('ar', 'guest.scanQrBtn')}
        operatorJoinMode
        joinCodeBtnLabel={t('ar', 'guest.joinCodeBtn')}
        activeHeading={t('ar', 'guest.activePasses')}
        completedHeading={t('ar', 'guest.statusCompleted')}
        emptyTitle={t('ar', 'guest.noActivePasses')}
        emptyBody={t('ar', 'guest.noTicketBody')}
        joinBtnLabel={t('ar', 'guest.joinBtn')}
        activeBands={[]}
        completedBands={[]}
        onOpenScan={onOpenScan}
        onOpenJoin={onOpenJoin}
      />,
    );

    const empButtons = within(document.querySelector('.emp') as HTMLElement).getAllByRole('button');
    expect(empButtons).toHaveLength(2);
    fireEvent.click(empButtons[0]!);
    fireEvent.click(empButtons[1]!);
    expect(onOpenScan).toHaveBeenCalledTimes(1);
    expect(onOpenJoin).toHaveBeenCalledTimes(2);
  });

  it('renders V3GuestHubView for signed-out guests and signed-in operators browsing as guest', () => {
    const onBackToStore = vi.fn();
    const onLogOut = vi.fn();
    const onLogIn = vi.fn();
    const { rerender } = render(
      <V3GuestHubView
        locale="ar"
        hasStore={false}
        backToStoreLabel="العودة إلى متجري"
        onBack={vi.fn()}
        onBackToStore={onBackToStore}
        onOpenArchive={vi.fn()}
        onOpenSettings={vi.fn()}
        onLogOut={onLogOut}
        onLogIn={onLogIn}
      />,
    );

    expect(screen.getByTestId('guest-hub-screen')).toBeInTheDocument();
    expect(screen.getByText(t('ar', 'drawer.guestMode'))).toBeInTheDocument();
    expect(screen.queryByTestId('guest-back-to-store-btn')).not.toBeInTheDocument();
    const loginBtn = screen.getByRole('button', { name: t('ar', 'drawer.logIn') });
    expect(loginBtn.querySelector('svg.i.ch') || loginBtn.querySelector('svg:last-child')).not.toBeNull();
    fireEvent.click(loginBtn);
    expect(onLogIn).toHaveBeenCalledTimes(1);

    rerender(
      <V3GuestHubView
        locale="ar"
        storeName="قهوة الركن"
        hasStore
        backToStoreLabel="العودة إلى متجري"
        onBack={vi.fn()}
        onBackToStore={onBackToStore}
        onOpenArchive={vi.fn()}
        onOpenSettings={vi.fn()}
        onLogOut={onLogOut}
        onLogIn={onLogIn}
      />,
    );

    expect(screen.getByText('قهوة الركن')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('guest-back-to-store-btn'));
    expect(onBackToStore).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: t('ar', 'drawer.logOut') }));
    expect(onLogOut).toHaveBeenCalledTimes(1);
  });

  it('uses localized dismissLabel and draining undo bar in V3ToastHost', () => {
    const onUndo = vi.fn();
    const onDismiss = vi.fn();

    render(
      <V3ToastHost
        toast={{
          id: 't1',
          testId: 'ban-undo-toast',
          message: t('ar', 'queue.bannedToast'),
          error: true,
          undoLabel: t('ar', 'queue.banUndo'),
          undoTestId: 'ban-undo-btn',
          dismissTestId: 'ban-toast-dismiss',
          dismissLabel: t('ar', 'common.close'),
          durationMs: 5000,
          onUndo,
          onDismiss,
        }}
      />,
    );

    const toastEl = screen.getByTestId('ban-undo-toast');
    expect(toastEl).toHaveClass('er');
    expect(toastEl.querySelector('.v3-toast-bar')).not.toBeNull();
    expect(screen.getByTestId('ban-toast-dismiss')).toHaveAttribute(
      'aria-label',
      t('ar', 'common.close'),
    );

    fireEvent.click(screen.getByTestId('ban-undo-btn'));
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
