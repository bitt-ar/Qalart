import { fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import { describe, expect, it } from 'vitest';
import { QDropdownMenu } from '@/lib/motion';
import { SpotlightTour, SpotlightTourLauncher, type TourPart } from '@/components/SpotlightTour';

function SubQueueDropdownHarness() {
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [picked, setPicked] = useState('all');

  return (
    <div>
      <button
        ref={btnRef}
        type="button"
        aria-expanded={Boolean(anchor)}
        onClick={() => setAnchor((prev) => (prev ? null : btnRef.current))}
      >
        {picked === 'all' ? 'All' : picked}
      </button>
      <QDropdownMenu
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        items={[
          { id: 'all', label: 'All', checked: picked === 'all', onPick: () => setPicked('all') },
          { id: 'sq_1', label: 'asdasd', checked: picked === 'sq_1', onPick: () => setPicked('asdasd') },
          { sep: true },
          { id: 'add-sub-queue', label: 'New sub-queue', onPick: () => undefined },
        ]}
      />
    </div>
  );
}

describe('QDropdownMenu reopen regression', () => {
  it('opens cleanly on second tap without stale .out class after picking a sub-queue', () => {
    render(<SubQueueDropdownHarness />);
    const trigger = screen.getByRole('button', { name: 'All' });

    // First open + pick sub-queue
    fireEvent.click(trigger);
    const menu1 = screen.getByRole('menu');
    expect(menu1).not.toHaveClass('out');
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'asdasd' }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    // Second open must show all items and never stay stuck with .out
    fireEvent.click(screen.getByRole('button', { name: 'asdasd' }));
    const menu2 = screen.getByRole('menu');
    expect(menu2).not.toHaveClass('out');
    expect(screen.getByRole('menuitemradio', { name: 'All' })).toBeInTheDocument();
    expect(screen.getByRole('menuitemradio', { name: 'asdasd' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'New sub-queue' })).toBeInTheDocument();
  });
});

describe('Two-part interactive UI SpotlightTour', () => {
  it('launches Part 1 (Guest), advances to Part 2 (Operator), and closes cleanly', () => {
    let activePart: TourPart | null = null;
    let closed = false;
    const { rerender } = render(
      <SpotlightTourLauncher
        locale="en"
        role="operator"
        onStartPart={(p) => {
          activePart = p;
        }}
        onClose={() => {
          closed = true;
        }}
      />,
    );

    expect(screen.getByTestId('spotlight-tour-launcher')).toBeInTheDocument();
    expect(screen.getByTestId('tour-start-guest')).toBeInTheDocument();
    expect(screen.getByTestId('tour-start-operator')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('tour-start-guest'));
    expect(activePart).toBe('guest');

    rerender(
      <SpotlightTour
        part="guest"
        locale="en"
        role="operator"
        onPrepareStep={() => undefined}
        onSwitchPart={(p) => {
          activePart = p;
        }}
        onClose={() => {
          closed = true;
        }}
      />,
    );

    expect(screen.getByTestId('spotlight-tour-overlay')).toHaveAttribute('data-tour-part', 'guest');
    expect(screen.getByText('Join Queue')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('tour-next-btn'));
    expect(screen.getByText('Live Ticket')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('tour-skip-btn'));
    expect(closed).toBe(true);
  });
});
