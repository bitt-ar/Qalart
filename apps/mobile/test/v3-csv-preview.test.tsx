import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { parseCatalogCsv } from '@qalart/shared';
import { V3CsvImport } from '@/v3/screens/store/V3CsvImport';

const csv = [
  'Category,Name,Price,Track Stock,Stock,Low Stock Threshold,Cost Price,Variants,Available,Description',
  'Coffee,Flat White,16,no,,,,,yes,',
  'Cold,Iced Matcha,21,no,,,,,yes,',
  'Bakery,Butter Croissant,12,no,,,,,yes,',
  'Bakery,Avocado Toast,29,no,,,,,yes,',
  'Sweets,Pistachio Opera,24,no,,,,,yes,',
  'Bakery,Overpriced,1000000000,no,,,,,yes,',
  'Cold,,18,no,,,,,yes,',
].join('\n');

describe('V3CsvImport preview parity', () => {
  it('shows four valid rows with their real prices, the rest on request, and the error rows apart', () => {
    const parsed = parseCatalogCsv(csv);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    render(
      <V3CsvImport
        locale="en"
        currency="USD"
        picked
        validRows={parsed.validRows}
        errorRows={parsed.errorRows}
        fileError={null}
        showErrors={false}
        duplicatePolicy="update"
        importing={false}
        result={null}
        remainingCapacity={50}
        summaryText=""
        onBack={vi.fn()}
        onDownloadSample={vi.fn()}
        onFileChange={vi.fn()}
        onToggleErrors={vi.fn()}
        onDuplicatePolicyChange={vi.fn()}
        onCommit={vi.fn()}
      />,
    );

    expect(screen.getByTestId('csv-valid-list').children).toHaveLength(4);
    expect(screen.queryByText('Pistachio Opera')).not.toBeInTheDocument();
    expect(screen.getAllByText('Bakery').length).toBeGreaterThan(0);
    expect(screen.queryByText('Price exceeds the maximum supported value.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /See all/i }));
    expect(screen.getByText('Pistachio Opera')).toBeInTheDocument();
    expect(screen.getByTestId('csv-valid-list').children).toHaveLength(5);
    expect(screen.getByRole('button', { name: /Error rows: 2/i })).toBeInTheDocument();
  });
});
