import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RealQrCode } from '../src/components/RealQrCode';
import { encodeQrRoundedData } from '../src/lib/qr-encode';
import { OperatorQueuesHome } from '../src/v3/screens/operator';
import { getLibraryEntriesByBusiness } from '../src/v3/look';
import type { MainQueue } from '@qalart/shared';

function makeQueue(overrides: Partial<MainQueue> = {}): MainQueue {
  return {
    id: 'q-1',
    operatorId: 'op-1',
    teamId: null,
    name: 'Reception',
    code: 'RB7K42',
    status: 'open',
    inviteToken: 'tok_12345678',
    capacity: null,
    waitingCount: 3,
    nowServingSeq: 42,
    nextTicketSeq: 46,
    version: 1,
    createdAtMs: 1000,
    closedAtMs: null,
    ...overrides,
  };
}

describe('Part C verification', () => {
  it('encodes QR as rounded dots + 3 rounded finder squares with >=4 module quiet zone', () => {
    const encoded = encodeQrRoundedData('qalart://join?code=RB7K42', 2);
    expect(encoded).not.toBeNull();
    expect(encoded!.margin).toBe(4);
    expect(encoded!.finders).toHaveLength(3);
    expect(encoded!.dots.length).toBeGreaterThan(50);

    const { container } = render(<RealQrCode payload="qalart://join?code=RB7K42" size={196} />);
    expect(container.querySelectorAll('circle').length).toBe(encoded!.dots.length);
    expect(container.querySelectorAll('rect[fill="none"]').length).toBe(3);
  });

  it('uses clinic and salon specialty artwork on the page of all queues (never coffee)', () => {
    const clinicHero = getLibraryEntriesByBusiness('clinic_pharmacy')[0]!.cutout;
    const salonHero = getLibraryEntriesByBusiness('barber_salon')[0]!.cutout;
    const cafeHero = getLibraryEntriesByBusiness('cafe_bakery')[0]!.cutout;

    const { container: c1 } = render(
      <OperatorQueuesHome
        locale="en"
        storeName="Shop"
        queues={[makeQueue({ waitingCount: 3, servingCount: 1 })]}
        catalogItems={[]}
        specialty="clinic_pharmacy"
        standardMode={false}
        offline={false}
        errorMessage={null}
        onOpenDrawer={vi.fn()}
        onOpenQueue={vi.fn()}
        onOpenOptions={vi.fn()}
        onRefresh={vi.fn()}
      />,
    );
    const clinicImgs = [...c1.querySelectorAll('.qbn img')].map((el) => el.getAttribute('src'));
    expect(clinicImgs[0]).toBe(clinicHero);
    expect(clinicImgs).not.toContain(cafeHero);

    const { container: c2 } = render(
      <OperatorQueuesHome
        locale="en"
        storeName="Shop"
        queues={[makeQueue({ waitingCount: 3, servingCount: 1 })]}
        catalogItems={[]}
        specialty="barber_salon"
        standardMode={false}
        offline={false}
        errorMessage={null}
        onOpenDrawer={vi.fn()}
        onOpenQueue={vi.fn()}
        onOpenOptions={vi.fn()}
        onRefresh={vi.fn()}
      />,
    );
    const salonImgs = [...c2.querySelectorAll('.qbn img')].map((el) => el.getAttribute('src'));
    expect(salonImgs[0]).toBe(salonHero);
    expect(salonImgs).not.toContain(cafeHero);

    expect(screen.getAllByText('Reception').length).toBeGreaterThan(0);
    // Three waiting and one at the counter are four guests in the queue.
    expect(c1.querySelector('.qbn .dg')).toHaveTextContent('4');
  });
});
