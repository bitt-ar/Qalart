import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { V3PicturePicker } from '@/v3/screens/store/V3PicturePicker';

const mockSegment = vi.fn();

vi.mock('@/lib/subject-cutout', () => ({
  segmentSubjectCutout: (url: string) => mockSegment(url),
  subscribeCutoutModuleState: async () => () => {},
}));

describe('V3PicturePicker cutout persistence (C11)', () => {
  beforeEach(() => {
    mockSegment.mockReset();
  });

  it('caches a completed cutout and immediately renders .baf before/after on reopen', async () => {
    const src = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const cutout = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    mockSegment.mockResolvedValueOnce({
      ok: true,
      cutoutDataUrl: cutout,
      colorKey: 'b',
      avgRgb: [80, 120, 90],
    });

    const onSelectColor = vi.fn();
    const first = render(
      <V3PicturePicker
        locale="en"
        specialty="cafe_bakery"
        itemName="Butter croissant"
        colorKey="a"
        selectedLibId={null}
        uploadedPhotoUrl={src}
        canUpload
        onSelectLibrary={() => undefined}
        onSelectColor={onSelectColor}
        onClose={() => undefined}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('v3-cutout-compare')).toBeInTheDocument();
    });
    expect(mockSegment).toHaveBeenCalledTimes(1);
    expect(onSelectColor).toHaveBeenCalledWith('b');
    first.unmount();

    // Reopen with the exact same uploadedPhotoUrl -> .baf appears synchronously, no re-segmentation
    render(
      <V3PicturePicker
        locale="en"
        specialty="cafe_bakery"
        itemName="Butter croissant"
        colorKey="b"
        selectedLibId={null}
        uploadedPhotoUrl={src}
        canUpload
        onSelectLibrary={() => undefined}
        onSelectColor={vi.fn()}
        onClose={() => undefined}
      />,
    );
    expect(screen.getByTestId('v3-cutout-compare')).toBeInTheDocument();
    expect(mockSegment).toHaveBeenCalledTimes(1);
  });

  it('shows a sample before/after in the demo and clears it with the remove button', () => {
    vi.stubEnv('NEXT_PUBLIC_QALART_DEMO', '1');
    onTestFinished(() => {
      vi.unstubAllEnvs();
    });
    const onSelectColor = vi.fn();
    const onRemovePhoto = vi.fn();
    render(
      <V3PicturePicker
        locale="en"
        specialty="cafe_bakery"
        itemName="Butter croissant"
        colorKey="a"
        selectedLibId={null}
        uploadedPhotoUrl={null}
        canUpload
        onSelectLibrary={() => undefined}
        onSelectColor={onSelectColor}
        onRemovePhoto={onRemovePhoto}
        onClose={() => undefined}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Take a photo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cake sample photo' }));
    expect(screen.getByTestId('v3-cutout-compare')).toBeInTheDocument();
    expect(screen.getByAltText('Before')).toBeInTheDocument();
    expect(screen.getByAltText('After')).toBeInTheDocument();
    expect(onSelectColor).toHaveBeenCalledWith('e');

    fireEvent.click(screen.getByRole('button', { name: 'Remove photo' }));
    expect(screen.queryByTestId('v3-cutout-compare')).not.toBeInTheDocument();
    expect(onRemovePhoto).not.toHaveBeenCalled();
  });
});
