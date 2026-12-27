import { act, fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useGlobalSheetInteractions } from '@/lib/motion';

function SheetHarness({
  onClose,
  full = false,
  dialog = false,
}: {
  onClose: () => void;
  full?: boolean;
  dialog?: boolean;
}) {
  useGlobalSheetInteractions();
  return (
    <div className="q-root">
      <div
        className={`q-scrim open${full ? ' full' : ''}${dialog ? ' q-center' : ''}`}
        data-testid="scrim"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className={dialog ? 'q-dialog open' : `q-sheet open${full ? ' full' : ''}`}
          data-testid="panel"
        >
          {!dialog && !full && <div className="sheet-grip" data-testid="grip" />}
          <div className="sheet-head" data-testid="head">
            <h3 className="sheet-title">Sheet</h3>
          </div>
          <input data-testid="input" defaultValue="" />
          <button type="button" data-testid="btn" onClick={() => undefined}>
            Action
          </button>
        </div>
      </div>
    </div>
  );
}

describe('useGlobalSheetInteractions', () => {
  it('dismisses a bottom sheet when dragged down past the threshold', () => {
    const onClose = vi.fn();
    const { getByTestId } = render(<SheetHarness onClose={onClose} />);
    const panel = getByTestId('panel');

    fireEvent.mouseDown(panel, { button: 0, clientX: 100, clientY: 200 });
    fireEvent.mouseMove(document, { buttons: 1, clientX: 100, clientY: 240 });
    expect(panel.classList.contains('dragging')).toBe(true);
    expect(panel.style.transform).toBe('translate3d(0, 40px, 0)');

    fireEvent.mouseMove(document, { buttons: 1, clientX: 100, clientY: 340 });
    fireEvent.mouseUp(document);

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('springs back and does not dismiss on a short downward drag', () => {
    const onClose = vi.fn();
    const { getByTestId } = render(<SheetHarness onClose={onClose} />);
    const panel = getByTestId('panel');

    fireEvent.mouseDown(panel, { button: 0, clientX: 100, clientY: 200 });
    fireEvent.mouseMove(document, { buttons: 1, clientX: 100, clientY: 230 });
    fireEvent.mouseUp(document);

    expect(onClose).not.toHaveBeenCalled();
    expect(panel.classList.contains('dragging')).toBe(false);
    expect(panel.style.transform).toBe('translate3d(0, 0, 0)');
  });

  it('ignores body drags when sheet is scrolled down, but always drags from .sheet-grip', () => {
    const onClose = vi.fn();
    const { getByTestId } = render(<SheetHarness onClose={onClose} />);
    const panel = getByTestId('panel');
    const grip = getByTestId('grip');
    Object.defineProperty(panel, 'scrollTop', { value: 120, configurable: true });

    // Body drag must yield to scroll when scrollTop > 0.
    fireEvent.mouseDown(panel, { button: 0, clientX: 100, clientY: 200 });
    fireEvent.mouseMove(document, { buttons: 1, clientX: 100, clientY: 340 });
    fireEvent.mouseUp(document);
    expect(onClose).not.toHaveBeenCalled();

    // Grip drag must still dismiss even when scrolled down.
    fireEvent.mouseDown(grip, { button: 0, clientX: 100, clientY: 200 });
    fireEvent.mouseMove(document, { buttons: 1, clientX: 100, clientY: 340 });
    fireEvent.mouseUp(document);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('dismisses bottom dialogs (.q-dialog) on downward drag', () => {
    const onClose = vi.fn();
    const { getByTestId } = render(<SheetHarness onClose={onClose} dialog />);
    const panel = getByTestId('panel');

    fireEvent.mouseDown(panel, { button: 0, clientX: 100, clientY: 200 });
    fireEvent.mouseMove(document, { buttons: 1, clientX: 100, clientY: 350 });
    fireEvent.mouseUp(document);

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not drag full-page sheets (.q-sheet.full)', () => {
    const onClose = vi.fn();
    const { getByTestId } = render(<SheetHarness onClose={onClose} full />);
    const panel = getByTestId('panel');

    fireEvent.mouseDown(panel, { button: 0, clientX: 100, clientY: 200 });
    fireEvent.mouseMove(document, { buttons: 1, clientX: 100, clientY: 360 });
    fireEvent.mouseUp(document);

    expect(onClose).not.toHaveBeenCalled();
    expect(panel.style.transform).toBe('');
  });

  it('does not start a sheet drag on form inputs', () => {
    const onClose = vi.fn();
    const { getByTestId } = render(<SheetHarness onClose={onClose} />);
    const input = getByTestId('input');

    fireEvent.mouseDown(input, { button: 0, clientX: 100, clientY: 200 });
    fireEvent.mouseMove(document, { buttons: 1, clientX: 100, clientY: 350 });
    fireEvent.mouseUp(document);

    expect(onClose).not.toHaveBeenCalled();
  });

  it('ref-counts duplicate hook mounts so a single drag fires onClose once', () => {
    const onClose = vi.fn();
    const { getAllByTestId } = render(
      <>
        <SheetHarness onClose={onClose} />
        <SheetHarness onClose={() => undefined} />
      </>,
    );
    const panel = getAllByTestId('panel')[0];
    if (!panel) throw new Error('expected panel');

    act(() => {
      fireEvent.mouseDown(panel, { button: 0, clientX: 100, clientY: 200 });
      fireEvent.mouseMove(document, { buttons: 1, clientX: 100, clientY: 350 });
      fireEvent.mouseUp(document);
    });

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
