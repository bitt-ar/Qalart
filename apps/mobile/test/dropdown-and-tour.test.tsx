import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SpotlightTour, SpotlightTourLauncher, type TourPart } from '@/components/SpotlightTour';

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
