import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Sheet } from '@/v3/motion';
import { PlusMenu } from '@/v3/ui';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('a layer that opens under a finger that is still down', () => {
  it('does not run the sheet button that the long press is lifted on', async () => {
    const onDelete = vi.fn();
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button onPointerDown={() => setTimeout(() => setOpen(true), 20)}>thumb</button>
          <Sheet open={open} onClose={() => setOpen(false)} ariaLabel="options">
            <button onClick={onDelete}>delete</button>
          </Sheet>
        </>
      );
    }
    render(<Harness />);
    fireEvent.pointerDown(screen.getByText('thumb'), { pointerId: 1 });
    const del = await screen.findByText('delete');
    fireEvent.click(del, { detail: 1 });
    expect(onDelete).not.toHaveBeenCalled();

    await wait(5);
    fireEvent.pointerDown(del, { pointerId: 2 });
    fireEvent.click(del, { detail: 1 });
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('keeps the plus menu open after the tap that opened it', async () => {
    const onSelect = vi.fn();
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <PlusMenu
          open={open}
          onOpenChange={setOpen}
          actions={[{ id: 'a', label: 'new queue', icon: 'store', colorKey: 'a', onSelect }]}
          buttonAriaLabel="add"
          menuAriaLabel="menu"
          closeAriaLabel="close"
        />
      );
    }
    render(<Harness />);
    const plus = screen.getByLabelText('add');
    fireEvent.pointerDown(plus, { pointerId: 1 });
    fireEvent.pointerUp(plus, { pointerId: 1 });
    fireEvent.click(plus, { detail: 1 });
    const item = screen.getByText('new queue');

    await wait(5);
    fireEvent.pointerDown(item, { pointerId: 2 });
    fireEvent.click(item, { detail: 1 });
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  function renderPlusMenu() {
    const onSelect = vi.fn();
    const onOpenChange = vi.fn();
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <PlusMenu
          open={open}
          onOpenChange={(next) => {
            onOpenChange(next);
            setOpen(next);
          }}
          actions={[{ id: 'a', label: 'new queue', icon: 'store', colorKey: 'a', onSelect }]}
          buttonAriaLabel="add"
          menuAriaLabel="menu"
          closeAriaLabel="close"
        />
      );
    }
    render(<Harness />);
    return { onSelect, onOpenChange };
  }

  function pointer(target: Window | Element, type: string, x: number, y: number) {
    fireEvent(target, new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }));
  }

  function openPlusMenu() {
    const plus = screen.getByLabelText('add');
    plus.getBoundingClientRect = () =>
      ({ left: 300, top: 760, right: 360, bottom: 820, width: 60, height: 60, x: 300, y: 760, toJSON: () => ({}) }) as DOMRect;
    pointer(plus, 'pointerdown', 330, 790);
    const item = screen.getByText('new queue').closest('button')!;
    item.getBoundingClientRect = () =>
      ({ left: 20, top: 740, right: 360, bottom: 810, width: 340, height: 70, x: 20, y: 740, toJSON: () => ({}) }) as DOMRect;
    return { plus, item };
  }

  it('only opens the menu on a tap with 5px of finger jitter', () => {
    const { onSelect, onOpenChange } = renderPlusMenu();
    const { item } = openPlusMenu();
    pointer(window, 'pointermove', 335, 793);
    expect(item).not.toHaveClass('is-hot');
    pointer(window, 'pointerup', 335, 793);
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });

  it('selects nothing when the pointer is cancelled over an action', () => {
    const { onSelect, onOpenChange } = renderPlusMenu();
    const { item } = openPlusMenu();
    pointer(window, 'pointermove', 150, 770);
    expect(item).toHaveClass('is-hot');
    pointer(window, 'pointercancel', 150, 770);
    expect(onSelect).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(item).not.toHaveClass('is-hot');
  });

  it('selects the action under the finger when released after a slide', () => {
    const { onSelect, onOpenChange } = renderPlusMenu();
    const { item } = openPlusMenu();
    pointer(window, 'pointermove', 150, 770);
    expect(item).toHaveClass('is-hot');
    pointer(window, 'pointerup', 150, 770);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });
});
