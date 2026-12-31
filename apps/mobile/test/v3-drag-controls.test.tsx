import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { V3SwitchRow } from '@/v3/screens/settings';
import { Segmented, TextToast, Toggle } from '@/v3/ui';

function pointer(el: Element, type: string, clientX: number) {
  const evt = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY: 0 });
  Object.defineProperty(evt, 'pointerId', { value: 1 });
  Object.defineProperty(evt, 'pointerType', { value: 'touch' });
  fireEvent(el, evt);
}

function drag(el: Element, from: number, to: number) {
  pointer(el, 'pointerdown', from);
  pointer(el, 'pointermove', (from + to) / 2);
  pointer(el, 'pointermove', to);
  pointer(el, 'pointerup', to);
  // Browsers follow a mouse drag with a click; it must not count twice.
  fireEvent.click(el);
}

describe('v3 draggable controls', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('reports one change per Segmented drag, at release', () => {
    const onChange = vi.fn();
    render(
      <Segmented
        activeId="a"
        onChange={onChange}
        items={['a', 'b', 'c'].map((id) => ({ id, label: id }))}
      />,
    );
    screen.getAllByRole('button').forEach((button, i) => {
      Object.defineProperty(button, 'offsetLeft', { value: i * 100 });
      Object.defineProperty(button, 'offsetWidth', { value: 100 });
    });
    const group = screen.getByRole('group');
    pointer(group, 'pointerdown', 50);
    pointer(group, 'pointermove', 150);
    pointer(group, 'pointermove', 260);
    expect(onChange).not.toHaveBeenCalled();
    pointer(group, 'pointerup', 260);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('c');
  });

  it.each([
    ['Toggle', (onChange: () => void) => <Toggle label="Sound" checked={false} onChange={onChange} />],
    [
      'V3SwitchRow',
      (onChange: () => void) => (
        <V3SwitchRow ariaLabel="Sound" label="Sound" checked={false} onChange={onChange} />
      ),
    ],
  ])('reports one change per %s gesture', (_name, make) => {
    const onChange = vi.fn();
    render(make(onChange));
    const sw = screen.getByRole('switch');
    drag(sw, 0, 18);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(true);
    expect(sw).not.toHaveAttribute('data-drag');

    // A press that only jitters is a tap.
    onChange.mockClear();
    drag(sw, 0, 5);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('gives a repeated TextToast message its own full time', () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();
    const { rerender } = render(<TextToast text="Copied" onDismiss={onDismiss} />);
    act(() => vi.advanceTimersByTime(2000));
    rerender(<TextToast text={null} onDismiss={onDismiss} />);
    rerender(<TextToast text="Copied" onDismiss={onDismiss} />);
    act(() => vi.advanceTimersByTime(2000));
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(800));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
