import { act, fireEvent, render, screen } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HoldButton,
  PageStack,
  Stage,
  SwipeRow,
  usePointerDrag,
  type StackPageEntry,
  type StageSlideData,
} from '@/v3/motion';

function mockMatchMedia(reduced: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('prefers-reduced-motion') ? reduced : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe('v3 foundation review defects (A-G)', () => {
  beforeEach(() => {
    mockMatchMedia(false);
  });

  it('A: usePointerDrag notifies onEnd even when press lifts without dragging (tap/vertical abort)', () => {
    const onPress = vi.fn();
    const onEnd = vi.fn();

    function Probe() {
      const drag = usePointerDrag({ axis: 'x', slop: 8, onPress, onEnd });
      return (
        <div
          data-testid="probe"
          onPointerDown={drag.onPointerDown}
          onClickCapture={drag.onClickCapture}
        />
      );
    }

    render(<Probe />);
    const el = screen.getByTestId('probe');
    fireEvent.pointerDown(el, { pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 100 });
    // Lift without crossing slop
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 102, clientY: 101 });
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd.mock.calls[0]![0]).toMatchObject({ started: false });

    // Vertical abort on x-axis drag must also notify onEnd({ started: false })
    onPress.mockClear();
    onEnd.mockClear();
    fireEvent.pointerDown(el, { pointerId: 2, pointerType: 'touch', clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { pointerId: 2, clientX: 101, clientY: 130 });
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd.mock.calls[0]![0]).toMatchObject({ started: false });
  });

  it('B: PageStack keeps lower page mounted once, marks covered page inert, and preserves state/scroll', () => {
    const mountSpy = vi.fn();

    function RootPage() {
      const [text, setText] = useState('');
      useEffect(() => {
        mountSpy();
      }, []);
      return (
        <div>
          <div className="scroll" data-testid="root-scroll">
            <input
              aria-label="Draft"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
        </div>
      );
    }

    function Harness() {
      const [depth, setDepth] = useState(1);
      const pages: StackPageEntry[] = [{ key: 'root', render: () => <RootPage /> }];
      if (depth >= 2) {
        pages.push({ key: 'detail', render: () => <div>Detail Page</div> });
      }
      if (depth >= 3) {
        pages.push({ key: 'deep', render: () => <div>Deep Page</div> });
      }
      return (
        <div className="v3">
          <button type="button" onClick={() => setDepth(2)}>Push</button>
          <button type="button" onClick={() => setDepth(3)}>PushDeep</button>
          <button type="button" onClick={() => setDepth((d) => Math.max(1, d - 1))}>Pop</button>
          <PageStack pages={pages} onPop={() => setDepth((d) => Math.max(1, d - 1))} />
        </div>
      );
    }

    render(<Harness />);
    expect(mountSpy).toHaveBeenCalledTimes(1);

    const input = screen.getByLabelText('Draft') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'مرحبا' } });
    const scroller = screen.getByTestId('root-scroll');
    Object.defineProperty(scroller, 'scrollTop', { value: 600, writable: true, configurable: true });
    scroller.scrollTop = 600;

    // Push detail
    fireEvent.click(screen.getByRole('button', { name: 'Push' }));
    expect(mountSpy).toHaveBeenCalledTimes(1);
    const rootWrapper = input.closest('.v3-stack-page') as HTMLElement | null;
    expect(rootWrapper).not.toBeNull();
    expect(rootWrapper?.hasAttribute('inert')).toBe(true);

    // Push deep — root should be hidden with display:none, still mounted once
    fireEvent.click(screen.getByRole('button', { name: 'PushDeep' }));
    expect(mountSpy).toHaveBeenCalledTimes(1);
    expect(rootWrapper?.style.display).toBe('none');

    // Pop back twice — state and scroll survive
    fireEvent.click(screen.getByRole('button', { name: 'Pop' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pop' }));
    expect(mountSpy).toHaveBeenCalledTimes(1);
    expect((screen.getByLabelText('Draft') as HTMLInputElement).value).toBe('مرحبا');
    expect(screen.getByTestId('root-scroll').scrollTop).toBe(600);
  });

  it('D: PageStack keeps shared-element flying clones inside .v3 host, never document.body', () => {
    const animateMock = vi.fn(() => ({
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    const origAnimate = HTMLElement.prototype.animate;
    HTMLElement.prototype.animate = animateMock as unknown as typeof HTMLElement.prototype.animate;
    const origRect = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function () {
      if ((this as HTMLElement).dataset?.shared === 'hero-42') {
        return { left: 10, top: 20, width: 100, height: 80, right: 110, bottom: 100, x: 10, y: 20, toJSON: () => ({}) };
      }
      return { left: 0, top: 0, width: 390, height: 844, right: 390, bottom: 844, x: 0, y: 0, toJSON: () => ({}) };
    };

    try {
      function Harness() {
        const [pushed, setPushed] = useState(false);
        const pages: StackPageEntry[] = [
          {
            key: 'home',
            render: () => (
              <div className="k-a">
                <b className="dg" data-shared="hero-42">042</b>
                <button type="button" onClick={() => setPushed(true)}>Open</button>
              </div>
            ),
          },
        ];
        if (pushed) {
          pages.push({
            key: 'order',
            render: () => (
              <div className="k-a">
                <b className="dg" data-shared="hero-42">042</b>
              </div>
            ),
          });
        }
        return (
          <div className="v3" data-testid="v3-root">
            <PageStack pages={pages} onPop={() => setPushed(false)} />
          </div>
        );
      }

      render(<Harness />);
      fireEvent.click(screen.getByRole('button', { name: 'Open' }));

      // Nothing appended directly under document.body as a flying clone
      const bodyChildren = Array.from(document.body.children).filter(
        (el) => el.classList.contains('dg') || el.classList.contains('v3-shared-clone'),
      );
      expect(bodyChildren).toHaveLength(0);
    } finally {
      HTMLElement.prototype.animate = origAnimate;
      HTMLElement.prototype.getBoundingClientRect = origRect;
    }
  });

  it('E: Stage preserves centred guest by key when first guest is removed or moved to end', () => {
    mockMatchMedia(true);
    const makeSlides = (nums: number[]): StageSlideData[] =>
      nums.map((n) => ({
        key: n,
        colorKey: 'a',
        render: () => <span>Guest {n}</span>,
      }));

    const { rerender } = render(
      <div className="v3">
        <Stage slides={makeSlides([42, 43, 44, 45, 46, 47, 48])} initialIndex={2} ariaLabel="Guests" />
      </div>,
    );
    const stage = screen.getByRole('region', { name: 'Guests' });
    expect(stage).toHaveAttribute('data-active-index', '2'); // Guest 44

    // Remove guest 42 (index 0) -> Guest 44 is now at index 1!
    rerender(
      <div className="v3">
        <Stage slides={makeSlides([43, 44, 45, 46, 47, 48])} ariaLabel="Guests" />
      </div>,
    );
    expect(stage).toHaveAttribute('data-active-index', '1');

    // Move guest 43 (index 0) to end -> Guest 44 is now at index 0!
    rerender(
      <div className="v3">
        <Stage slides={makeSlides([44, 45, 46, 47, 48, 43])} ariaLabel="Guests" />
      </div>,
    );
    expect(stage).toHaveAttribute('data-active-index', '0');
  });

  it('F: HoldButton drains back on rejected promise and SwipeRow unfolds on rejected onRemove', async () => {
    mockMatchMedia(true);
    let rejectHold!: (err: Error) => void;
    const onConfirm = vi.fn(
      () => new Promise<void>((_, reject) => { rejectHold = reject; }),
    );
    render(
      <HoldButton label="Deliver" hint="Hold" onConfirm={onConfirm} />,
    );
    const btn = screen.getByRole('button', { name: /Deliver/i });
    fireEvent.keyDown(btn, { key: 'Enter' });
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(btn).toHaveAttribute('aria-busy', 'true');

    await act(async () => {
      rejectHold(new Error('network fail'));
      await Promise.resolve();
    });
    expect(btn).not.toHaveAttribute('aria-busy', 'true');
    expect(btn.classList.contains('is-failed')).toBe(true);

    // SwipeRow rejected removal unfolds
    let rejectRem!: (err: Error) => void;
    const onRemove = vi.fn(
      () => new Promise<void>((_, reject) => { rejectRem = reject; }),
    );
    const { container } = render(
      <div className="v3" dir="ltr">
        <SwipeRow colorKey="a" removeLabel="Remove" onRemove={onRemove}>
          <div>Row 42</div>
        </SwipeRow>
      </div>,
    );
    const body = container.querySelector('.swi') as HTMLElement;
    const row = container.querySelector('.swr') as HTMLElement;
    const downEv = new MouseEvent('pointerdown', { bubbles: true, clientX: 200, clientY: 20 });
    Object.defineProperty(downEv, 'pointerId', { value: 1 });
    Object.defineProperty(downEv, 'pointerType', { value: 'touch' });
    const moveEv = new MouseEvent('pointermove', { bubbles: true, clientX: 40, clientY: 20 });
    Object.defineProperty(moveEv, 'pointerId', { value: 1 });
    const upEv = new MouseEvent('pointerup', { bubbles: true, clientX: 40, clientY: 20 });
    Object.defineProperty(upEv, 'pointerId', { value: 1 });
    act(() => {
      body.dispatchEvent(downEv);
      window.dispatchEvent(moveEv);
      window.dispatchEvent(upEv);
    });
    expect(onRemove).toHaveBeenCalledTimes(1);

    await act(async () => {
      rejectRem(new Error('refused'));
      await Promise.resolve();
    });
    expect(row.classList.contains('is-collapsing')).toBe(false);
    expect(row.style.maxHeight).toBe('');
  });

  it('G: Stage spawns non-blocking exit ghost on done/moved/removed', () => {
    const animateMock = vi.fn(() => ({
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    const origAnimate = HTMLElement.prototype.animate;
    HTMLElement.prototype.animate = animateMock as unknown as typeof HTMLElement.prototype.animate;

    try {
      const make = (nums: number[]): StageSlideData[] =>
        nums.map((n) => ({
          key: n,
          colorKey: 'a',
          render: () => (
            <>
              <b className="gh">{n}</b>
              <div className="pr">pic-{n}</div>
            </>
          ),
        }));

      const { rerender, container } = render(
        <div className="v3">
          <Stage slides={make([42, 43, 44])} ariaLabel="Guests" />
        </div>,
      );

      rerender(
        <div className="v3">
          <Stage
            slides={make([43, 44])}
            exitHint={{ key: 42, reason: 'done' }}
            ariaLabel="Guests"
          />
        </div>,
      );
      const ghost = container.querySelector('.v3-stage-ghost') as HTMLElement | null;
      expect(ghost).not.toBeNull();
      expect(ghost?.style.pointerEvents).toBe('none');
      expect(animateMock).toHaveBeenCalled();
    } finally {
      HTMLElement.prototype.animate = origAnimate;
    }
  });

  it('H: moving a guest to the back plays once, not again on every clock tick', () => {
    const animateMock = vi.fn(() => ({ addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    const origAnimate = HTMLElement.prototype.animate;
    HTMLElement.prototype.animate = animateMock as unknown as typeof HTMLElement.prototype.animate;
    try {
      const make = (nums: number[]): StageSlideData[] =>
        nums.map((n) => ({ key: n, colorKey: 'a', render: () => <div className="pr">pic-{n}</div> }));
      const hint = { key: 42, reason: 'moved' as const };
      const view = (nums: number[]) => (
        <div className="v3">
          <Stage slides={make(nums)} exitHint={hint} ariaLabel="Guests" />
        </div>
      );
      const ghosts = (c: HTMLElement) => c.querySelectorAll('.v3-stage-ghost').length;

      const alone = render(view([42]));
      for (let i = 0; i < 5; i += 1) alone.rerender(view([42]));
      expect(ghosts(alone.container)).toBe(0);
      alone.unmount();

      const two = render(view([42, 43]));
      two.rerender(view([42, 43]));
      expect(ghosts(two.container)).toBe(0);
      two.rerender(view([43, 42]));
      expect(ghosts(two.container)).toBe(1);
      for (let i = 0; i < 5; i += 1) two.rerender(view([43, 42]));
      expect(ghosts(two.container)).toBe(1);
    } finally {
      HTMLElement.prototype.animate = origAnimate;
    }
  });
});
