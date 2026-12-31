import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  GuestConfirmSwitchSheet,
  GuestSubQueuePickerPage,
  GuestSwitchSubQueuePage,
  type SubQueueOptionItem,
} from '@/v3/screens/guest/GuestSubSheetsView';

const pickerItems: SubQueueOptionItem[] = [
  {
    id: 's0',
    name: 'Seating',
    code: 'JX4N7P',
    colorKey: 'a',
    cutout: '/assets/library/c_cafe0.webp',
    availability: 'open',
    availabilityLabel: 'Open',
    onSelect: vi.fn(),
  },
  {
    id: 's2',
    name: 'Terrace',
    code: 'TW6H3K',
    colorKey: 'e',
    cutout: '/assets/library/c_cafe4.webp',
    availability: 'full',
    availabilityLabel: 'Full',
    onSelect: vi.fn(),
  },
];

const switchItems: SubQueueOptionItem[] = [
  {
    id: 's0',
    name: 'Seating',
    code: 'JX4N7P',
    colorKey: 'a',
    cutout: '/assets/library/c_cafe0.webp',
    availability: 'open',
    availabilityLabel: 'Open',
    current: true,
    onSelect: vi.fn(),
  },
  {
    id: 's1',
    name: 'Drive-up',
    code: 'CR9T2M',
    colorKey: 'c',
    cutout: '/assets/library/c_cafe2.webp',
    availability: 'open',
    availabilityLabel: 'Open',
    onSelect: vi.fn(),
  },
  {
    id: 's2',
    name: 'Terrace',
    code: 'TW6H3K',
    colorKey: 'e',
    cutout: '/assets/library/c_cafe4.webp',
    availability: 'full',
    availabilityLabel: 'Full',
    onSelect: vi.fn(),
  },
];

describe('Guest sub-queue pages and confirm sheet', () => {
  it('renders the picker as a full .v3 dialog page with coloured picture tiles and closed disabled tile', () => {
    const onClose = vi.fn();
    render(
      <GuestSubQueuePickerPage
        open
        locale="en"
        title="Choose a Sub-Queue"
        subtitle="Corner Coffee · Morning line"
        backLabel="Back"
        items={pickerItems}
        onClose={onClose}
      />,
    );

    const dlg = screen.getByRole('dialog', { name: 'Choose a Sub-Queue' });
    expect(dlg.parentElement).toBe(document.body);
    expect(dlg).toHaveClass('v3', 'v3-guest-fixed', 'v3-subq-overlay');
    expect(within(dlg).getByRole('heading', { name: 'Choose a Sub-Queue' })).toBeInTheDocument();
    expect(within(dlg).getByText('Corner Coffee · Morning line')).toBeInTheDocument();

    const list = within(dlg).getByTestId('subqueue-picker-list');
    expect(list).toHaveClass('sbs');
    const openTile = within(list).getByRole('button', { name: /Seating/ });
    expect(openTile).toHaveClass('k-a');
    expect(openTile).toHaveAttribute('aria-disabled', 'false');
    expect(openTile.querySelector('img.cut')).toHaveAttribute(
      'src',
      '/assets/library/c_cafe0.webp',
    );
    expect(within(openTile).getByText('Open')).toHaveClass('av', 'open');
    fireEvent.click(openTile);
    expect(pickerItems[0]!.onSelect).toHaveBeenCalledTimes(1);

    const fullTile = within(list).getByRole('button', { name: /Terrace/ });
    expect(fullTile).toHaveClass('k-e');
    expect(fullTile).toHaveAttribute('aria-disabled', 'true');
    expect(within(fullTile).getByText('Full')).toHaveClass('av', 'full');
    fireEvent.click(fullTile);
    expect(pickerItems[1]!.onSelect).not.toHaveBeenCalled();

    fireEvent.click(within(dlg).getByRole('button', { name: 'Back' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders the switch page with current check, disabled full tile, code field, error and submit', () => {
    const onSubmitCode = vi.fn();
    const onCodeChange = vi.fn();
    const onClose = vi.fn();
    const { rerender } = render(
      <GuestSwitchSubQueuePage
        open
        locale="en"
        title="Switch Sub-Queue"
        backLabel="Back"
        pickerEnabled
        items={switchItems}
        codeLabel="Or enter a Sub-Queue code"
        codePlaceholder="ABC123"
        code=""
        error={null}
        submitLabel="Change Sub-Queue"
        busy={false}
        onCodeChange={onCodeChange}
        onSubmitCode={onSubmitCode}
        onClose={onClose}
      />,
    );

    const dlg = screen.getByRole('dialog', { name: 'Switch Sub-Queue' });
    const list = within(dlg).getByTestId('switch-subqueue-list');
    const current = within(list).getByRole('button', { name: /Seating/ });
    expect(current).toHaveAttribute('aria-pressed', 'true');
    expect(current).toHaveAttribute('aria-disabled', 'false');
    expect(current.querySelector('em.av')).toBeNull();
    expect(current.querySelector('svg')).not.toBeNull();
    fireEvent.click(current);
    expect(switchItems[0]!.onSelect).not.toHaveBeenCalled();

    const other = within(list).getByRole('button', { name: /Drive-up/ });
    expect(other).toHaveClass('k-c');
    expect(other).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(other);
    expect(switchItems[1]!.onSelect).toHaveBeenCalledTimes(1);

    const full = within(list).getByRole('button', { name: /Terrace/ });
    expect(full).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(full);
    expect(switchItems[2]!.onSelect).not.toHaveBeenCalled();

    const input = within(dlg).getByLabelText('Or enter a Sub-Queue code');
    expect(input).toHaveAttribute('dir', 'ltr');
    expect(within(dlg).queryByText('Enter a 6-character queue code.')).toBeNull();
    const submit = within(dlg).getByRole('button', { name: 'Change Sub-Queue' });
    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSubmitCode).toHaveBeenCalledTimes(2);
    fireEvent.click(within(dlg).getByRole('button', { name: 'Back' }));
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender(
      <GuestSwitchSubQueuePage
        open
        locale="en"
        title="Switch Sub-Queue"
        backLabel="Back"
        pickerEnabled={false}
        items={switchItems}
        codeLabel="Or enter a Sub-Queue code"
        codePlaceholder="ABC123"
        code="ABC"
        error="Enter a 6-character queue code."
        submitLabel="Switch by Sub-Queue code"
        busy={false}
        onCodeChange={onCodeChange}
        onSubmitCode={onSubmitCode}
        onClose={onClose}
      />,
    );
    const codeOnly = screen.getByRole('dialog', { name: 'Switch Sub-Queue' });
    expect(within(codeOnly).queryByTestId('switch-subqueue-list')).toBeNull();
    expect(within(codeOnly).getByText('Enter a 6-character queue code.')).toHaveClass(
      'errt',
    );
    expect(
      within(codeOnly).getByRole('button', { name: 'Switch by Sub-Queue code' }),
    ).toBeEnabled();
  });

  it('draws a framed uploaded photo as a card with its library fallback', () => {
    const photo = '/v1/images/op_1/0123456789abcdef0123456789abcdef';
    render(
      <GuestSubQueuePickerPage
        open
        locale="en"
        title="Choose a Sub-Queue"
        subtitle="Corner Coffee · Morning line"
        backLabel="Back"
        items={[
          {
            ...pickerItems[0]!,
            cutout: photo,
            framed: true,
            fallbackSrc: '/assets/library/c_cafe0.webp',
          },
        ]}
        onClose={vi.fn()}
      />,
    );
    const img = document.querySelector('img.cut')!;
    expect(img).toHaveAttribute('src', photo);
    expect(img).toHaveClass('v3-own-crop');
    fireEvent.error(img);
    expect(document.querySelector('img.cut')).toHaveAttribute('src', '/assets/library/c_cafe0.webp');
  });

  it('renders the confirm sheet with the sub-queue name in bold and one em-dash body node', () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(
      <GuestConfirmSwitchSheet
        open
        locale="en"
        title="Move to back of queue?"
        highlight="Drive-up"
        body="Switching Sub-Queues moves your Ticket to the back."
        cancelLabel="Cancel"
        confirmLabel="Switch & Move to Back"
        busy={false}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    );

    const dlg = screen.getByRole('dialog', { name: 'Move to back of queue?' });
    const lead = dlg.querySelector('p.lead');
    expect(lead?.querySelector('b')).toHaveTextContent('Drive-up');
    expect(lead?.textContent).toBe(
      'Drive-up — Switching Sub-Queues moves your Ticket to the back.',
    );
    fireEvent.click(within(dlg).getByRole('button', { name: 'Cancel' }));
    fireEvent.click(within(dlg).getByRole('button', { name: 'Switch & Move to Back' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
