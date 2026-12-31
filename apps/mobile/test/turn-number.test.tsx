import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TurnAlertOverlay } from '@/components/TurnAlertOverlay';

const bigNumber = (ticketCode: string) => {
  render(
    <TurnAlertOverlay
      locale="ar"
      ticketCode={ticketCode}
      callerIdentity={null}
      queueName="Bakery"
      onOnMyWay={vi.fn()}
      onDismiss={vi.fn()}
    />,
  );
  return screen.getByTestId('turn-alert-overlay').querySelector('.gh')!;
};

describe('number on the turn screen', () => {
  it('drops the # the server puts before the number, so it fits the screen', () => {
    const el = bigNumber('#003');
    expect(el).toHaveTextContent(/^003$/);
    expect(el.className).toBe('gh num');
  });

  it('makes numbers from 1000 up smaller', () => {
    const el = bigNumber('#1000');
    expect(el).toHaveTextContent(/^1000$/);
    expect(el).toHaveClass('v3-gh-md');
  });
});
