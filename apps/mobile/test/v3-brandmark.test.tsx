import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BrandMark } from '@/v3/ui/BrandMark';

describe('BrandMark', () => {
  it('renders all 8 arms with accessible label by default', () => {
    render(<BrandMark />);
    const svg = screen.getByRole('img', { name: 'Qalart' });
    expect(svg).toHaveAttribute('data-state', 'idle');
    expect(svg.querySelectorAll('path')).toHaveLength(8);
  });

  it('lights arms proportionally during progress and extends the tail near 1', () => {
    const { rerender } = render(<BrandMark state="progress" progress={0} />);
    const svg = screen.getByRole('img', { name: 'Qalart' });
    const pathsAtZero = svg.querySelectorAll('path');
    expect(pathsAtZero[0]).toHaveStyle({ opacity: '0.22' });
    expect(pathsAtZero[7]).toHaveStyle({ strokeDashoffset: '53' });

    rerender(<BrandMark state="progress" progress={0.5} />);
    const pathsAtHalf = svg.querySelectorAll('path');
    expect(pathsAtHalf[0]).toHaveStyle({ opacity: '1' });
    expect(pathsAtHalf[3]).toHaveStyle({ opacity: '1' });
    expect(pathsAtHalf[4]).toHaveStyle({ opacity: '0.22' });

    rerender(<BrandMark state="progress" progress={1} />);
    const pathsAtFull = svg.querySelectorAll('path');
    expect(pathsAtFull[7]).toHaveStyle({ opacity: '1', strokeDashoffset: '0' });
  });

  it('supports loading, success, and decorative states', () => {
    const { container, rerender } = render(<BrandMark state="loading" decorative size={32} />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('data-state', 'loading');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('width', '32');

    rerender(<BrandMark state="success" />);
    expect(screen.getByRole('img', { name: 'Qalart' })).toHaveAttribute('data-state', 'success');
  });
});
