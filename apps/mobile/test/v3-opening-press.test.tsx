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
});
