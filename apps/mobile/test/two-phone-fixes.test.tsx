import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GuestJoinSheetView } from '../src/v3/screens/guest/GuestJoinSheetView';
import { OnboardingFlow } from '../src/components/OnboardingFlow';
import { playTurnChime, type QalartAlertsBridge } from '../src/lib/alerts';
import { dispatchBackHandler } from '../src/lib/motion';
import { useSystemBarContrast } from '../src/lib/status-bar';
import { lastSevenDaysSales } from '../src/v3/screens/reports/V3ReportsView';

function bridge(patch: Partial<QalartAlertsBridge> = {}): QalartAlertsBridge {
  return {
    isNativeAndroid: () => true,
    playChimePreview: vi.fn(),
    setStatusBarStyle: vi.fn(async () => true),
    getDiagnostics: vi.fn(async () => ({ hasIssue: false, issues: [], settingsTarget: 'none' as const })),
    ...patch,
  } as unknown as QalartAlertsBridge;
}

describe('findings of the two-phone test', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(document, 'elementsFromPoint');
  });

  it('rings inside the app only when the phone shows no "your turn" notification', async () => {
    const ringing = bridge({
      getDiagnostics: vi.fn(async () => ({
        hasIssue: false,
        issues: [],
        settingsTarget: 'none' as const,
        turnAlertShown: true,
      })),
    });
    playTurnChime(ringing, false, { sound: true });
    await vi.advanceTimersByTimeAsync(1000);
    expect(ringing.playChimePreview).not.toHaveBeenCalled();

    const silent = bridge();
    playTurnChime(silent, false, { sound: true });
    await vi.advanceTimersByTimeAsync(1000);
    expect(silent.playChimePreview).toHaveBeenCalledTimes(1);

    const web = bridge({ isNativeAndroid: () => false });
    playTurnChime(web, false, { sound: true });
    expect(web.playChimePreview).toHaveBeenCalledTimes(1);
  });

  it('takes the clock colour from what is really behind it, not from the theme', async () => {
    const page = document.createElement('div');
    page.style.backgroundColor = 'rgb(255, 249, 239)';
    const stage = document.createElement('div');
    stage.className = 'stg';
    stage.style.setProperty('--b', '#45132C');
    const dim = document.createElement('div');
    dim.style.backgroundColor = 'rgba(0, 0, 0, 0.8)';
    document.body.append(page, stage, dim);
    let layers: Element[] = [stage, page];
    document.elementsFromPoint = () => layers;
    const b = bridge();
    function Host() {
      useSystemBarContrast(b, false, false);
      return null;
    }
    render(<Host />);
    expect(b.setStatusBarStyle).toHaveBeenLastCalledWith(true, true, '#45132c', '#45132c');

    layers = [page];
    await act(async () => {
      page.className = 'x';
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(b.setStatusBarStyle).toHaveBeenLastCalledWith(false, false, '#fff9ef', '#fff9ef');

    layers = [dim, page];
    await act(async () => {
      page.className = 'y';
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(b.setStatusBarStyle).toHaveBeenLastCalledWith(true, true, '#333230', '#333230');
    page.remove();
    stage.remove();
    dim.remove();
  });

  it('reads the ::after floor colour at the bottom of a surface and --b at the top', async () => {
    const stage = document.createElement('div');
    stage.className = 'stg';
    stage.style.setProperty('--b', '#45132C');
    document.body.append(stage);
    document.elementsFromPoint = () => [stage];

    let afterContent = '""';
    const realGetComputedStyle = window.getComputedStyle.bind(window);
    const spy = vi
      .spyOn(window, 'getComputedStyle')
      .mockImplementation(((el: Element, pseudo?: string | null) => {
        if (pseudo === '::after') {
          return {
            content: afterContent,
            backgroundColor: 'rgb(10, 20, 30)',
            top: '100px',
          } as CSSStyleDeclaration;
        }
        return realGetComputedStyle(el);
      }) as typeof window.getComputedStyle);
    const b = bridge();
    function Host() {
      useSystemBarContrast(b, false, false);
      return null;
    }
    const { unmount } = render(<Host />);
    try {
      // Top sample (y = 12) is above the floor plus its 48px drip edge; the bottom sample is below it.
      expect(b.setStatusBarStyle).toHaveBeenLastCalledWith(true, true, '#45132c', '#0a141e');

      afterContent = 'none';
      await act(async () => {
        stage.className = 'stg x';
        await vi.advanceTimersByTimeAsync(500);
      });
      expect(b.setStatusBarStyle).toHaveBeenLastCalledWith(true, true, '#45132c', '#45132c');
    } finally {
      spy.mockRestore();
      unmount();
      stage.remove();
    }
  });

  it('paints sampled bar colours and calls the bridge only when colour or dark changes', async () => {
    const page = document.createElement('div');
    page.style.backgroundColor = 'rgb(255, 249, 239)';
    document.body.append(page);
    const layers: Element[] = [page];
    document.elementsFromPoint = () => layers;
    const b = bridge();
    function Host() {
      useSystemBarContrast(b, false, false);
      return null;
    }
    const { unmount } = render(<Host />);
    expect(b.setStatusBarStyle).toHaveBeenLastCalledWith(false, false, '#fff9ef', '#fff9ef');

    await act(async () => {
      page.className = 'same';
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(b.setStatusBarStyle).toHaveBeenCalledTimes(1);

    page.style.backgroundColor = 'rgb(255, 240, 220)';
    await act(async () => {
      page.className = 'different';
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(b.setStatusBarStyle).toHaveBeenLastCalledWith(false, false, '#fff0dc', '#fff0dc');
    expect(b.setStatusBarStyle).toHaveBeenCalledTimes(2);
    unmount();
    page.remove();
  });

  it('keeps the last known bar colours when the screen has no readable sample', async () => {
    const page = document.createElement('div');
    page.style.backgroundColor = 'rgb(255, 249, 239)';
    document.body.append(page);
    let layers: Element[] = [page];
    document.elementsFromPoint = () => layers;
    const b = bridge();
    function Host() {
      useSystemBarContrast(b, false, false);
      return null;
    }
    const { unmount } = render(<Host />);
    expect(b.setStatusBarStyle).toHaveBeenLastCalledWith(false, false, '#fff9ef', '#fff9ef');

    layers = [];
    await act(async () => {
      page.className = 'gone';
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(b.setStatusBarStyle).toHaveBeenCalledTimes(1);
    expect(b.setStatusBarStyle).toHaveBeenLastCalledWith(false, false, '#fff9ef', '#fff9ef');
    unmount();
    page.remove();
  });

  it('looks at most every 200ms while the page changes', async () => {
    const page = document.createElement('div');
    page.style.backgroundColor = 'rgb(255, 249, 239)';
    const stage = document.createElement('div');
    stage.className = 'stg';
    stage.style.setProperty('--b', '#45132C');
    document.body.append(page, stage);
    let layers: Element[] = [page];
    document.elementsFromPoint = () => layers;
    const b = bridge();
    function Host() {
      useSystemBarContrast(b, false, false);
      return null;
    }
    const { unmount } = render(<Host />);
    expect(b.setStatusBarStyle).toHaveBeenCalledTimes(1);

    layers = [stage];
    await act(async () => {
      fireEvent.scroll(document);
      fireEvent.scroll(document);
      await vi.advanceTimersByTimeAsync(199);
    });
    expect(b.setStatusBarStyle).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(b.setStatusBarStyle).toHaveBeenLastCalledWith(true, true, '#45132c', '#45132c');
    expect(b.setStatusBarStyle).toHaveBeenCalledTimes(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(b.setStatusBarStyle).toHaveBeenCalledTimes(2);
    unmount();
    page.remove();
    stage.remove();
  });

  it('darkens the bars while the tour dims the page and restores them after', async () => {
    const page = document.createElement('div');
    page.style.backgroundColor = 'rgb(255, 249, 239)';
    document.body.append(page);
    const layers: Element[] = [page];
    document.elementsFromPoint = () => layers;
    const b = bridge();
    function Host() {
      useSystemBarContrast(b, false, false);
      return null;
    }
    const { unmount } = render(<Host />);
    expect(b.setStatusBarStyle).toHaveBeenLastCalledWith(false, false, '#fff9ef', '#fff9ef');

    const tour = document.createElement('div');
    tour.setAttribute('data-dims-page', '');
    await act(async () => {
      document.body.append(tour);
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(b.setStatusBarStyle).toHaveBeenLastCalledWith(true, true, '#444240', '#444240');
    await act(async () => {
      tour.remove();
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(b.setStatusBarStyle).toHaveBeenLastCalledWith(false, false, '#fff9ef', '#fff9ef');
    unmount();
    page.remove();
  });

  it('keeps typing at the end of the join code wherever the boxes were tapped', () => {
    render(
      <GuestJoinSheetView
        open
        locale="en"
        title="Join"
        scanQrLabel="Scan QR"
        scanNotice="The camera is blocked"
        scanNoticeAction={{ label: 'Settings', onPress: vi.fn() }}
        codeLabel="Code"
        codePlaceholder=""
        nameLabel="Name"
        namePlaceholder=""
        joinLabel="Join"
        joiningLabel="Joining"
        code="ABC"
        guestName=""
        error={null}
        busy={false}
        codeInputRef={{ current: null }}
        onScanQr={vi.fn()}
        onCodeChange={vi.fn()}
        onNameChange={vi.fn()}
        onSubmit={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    const input = screen.getByLabelText('Code') as HTMLInputElement;
    input.focus();
    input.setSelectionRange(0, 0);
    fireEvent.select(input);
    expect(input.selectionStart).toBe(3);
    expect(screen.getByRole('button', { name: 'Settings' })).toBeInTheDocument();
  });

  it('goes one intro page back with the back button and leaves only from the first', async () => {
    render(
      <OnboardingFlow
        locale="en"
        notificationsEnabled={false}
        onToggleNotifications={vi.fn()}
        onComplete={vi.fn()}
      />,
    );
    expect(dispatchBackHandler()).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    let used = false;
    act(() => {
      used = dispatchBackHandler();
    });
    expect(used).toBe(true);
    expect(dispatchBackHandler()).toBe(false);
  });

  it('draws only real sales in the reports bars', () => {
    const now = new Date(2026, 11, 31, 15).getTime();
    const month = new Date(2026, 11, 1).getTime();
    expect(lastSevenDaysSales([], month, undefined, now)).toEqual([0, 0, 0, 0, 0, 0, 0]);
    const trend = [
      { date: '2026-12-29', salesMinor: 500 },
      { date: '2026-12-31', salesMinor: 6900 },
    ];
    expect(lastSevenDaysSales(trend, month, undefined, now)).toEqual([0, 0, 0, 0, 500, 0, 6900]);
    const today = new Date(2026, 11, 31).getTime();
    expect(lastSevenDaysSales(trend.slice(1), today, undefined, now)).toEqual([
      null, null, null, null, null, null, 6900,
    ]);
  });
});
