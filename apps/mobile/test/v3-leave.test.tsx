import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dispatchBackHandler } from '@/lib/motion';
import { ScreenStage, useLeave } from '@/v3/motion';
import { useV3SlidePage } from '@/v3/screens/store/useV3SlidePage';

/** jsdom has no layout and no animations: give it just enough of both. */
describe('leaving pages', () => {
  const proto = Element.prototype as unknown as { animate?: unknown };
  const rect = { x: 0, y: 0, left: 0, top: 0, right: 390, bottom: 844, width: 390, height: 844 };
  beforeEach(() => {
    vi.useFakeTimers();
    proto.animate = () => ({ finished: new Promise(() => undefined), cancel: () => undefined });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ ...rect, toJSON: () => rect } as DOMRect);
    vi.stubGlobal('DOMMatrix', class {
      e = 0;
      f = 0;
      translate() { return this; }
      scale() { return this; }
      toString() { return 'none'; }
    });
  });
  afterEach(() => {
    delete proto.animate;
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('leaves a lifeless copy that is always removed', () => {
    const Box = () => <div ref={useLeave<HTMLDivElement>('fade')} id="box" style={{ position: 'fixed' }}>bye</div>;
    const view = render(<div><Box /></div>);
    view.rerender(<div />);
    const copy = document.querySelector('.v3-copy');
    expect(copy).toHaveTextContent('bye');
    expect(copy).toHaveAttribute('inert');
    expect(copy).not.toHaveAttribute('id');
    act(() => vi.advanceTimersByTime(1000));
    expect(document.querySelector('.v3-copy')).toBeNull();
  });

  it('keeps the lower screen under a pushed one and drops it on the way back', () => {
    const at = (key: string, direction: 'forward' | 'back' | 'tab', back = true) => (
      <ScreenStage stageKey={key} direction={direction} onSwipeBack={back ? () => undefined : undefined}>
        <p>{key}</p>
      </ScreenStage>
    );
    const layers = () => Array.from(document.querySelectorAll('.q-stage-layer'), (el) => el.textContent);
    const view = render(at('home', 'tab', false));
    view.rerender(at('order', 'forward'));
    view.rerender(at('tray', 'forward'));
    expect(layers()).toEqual(['home', 'order']);
    view.rerender(at('order', 'back'));
    act(() => vi.advanceTimersByTime(1000));
    expect(layers()).toEqual(['home']);
    // A page that was never below: what lies there stays.
    view.rerender(at('ticket', 'back'));
    act(() => vi.advanceTimersByTime(1000));
    expect(layers()).toEqual(['home']);
    view.rerender(at('store', 'tab', false));
    expect(layers()).toEqual([]);
  });

  it('brings a page back when its owner refuses to close it', () => {
    vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => setTimeout(() => fn(performance.now()), 16));
    vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
    const onClose = vi.fn();
    const Page = () => {
      const [n, setN] = useState(0);
      const slide = useV3SlidePage({ onClose, systemBack: true });
      return <div ref={slide.ref} data-testid="page"><button type="button" onClick={() => setN(n + 1)}>{n}</button></div>;
    };
    render(<Page />);
    act(() => { expect(dispatchBackHandler()).toBe(true); });
    act(() => vi.advanceTimersByTime(4000));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('page').style.transform).toBe('');
    act(() => { dispatchBackHandler(); });
    act(() => vi.advanceTimersByTime(4000));
    expect(onClose).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button'));
  });
});
