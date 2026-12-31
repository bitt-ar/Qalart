import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PhotoPickState } from '@/lib/product-photo';
import { V3PicturePicker } from '@/v3/screens/store/V3PicturePicker';

vi.mock('@/lib/subject-cutout', () => ({
  segmentSubjectCutout: vi.fn(),
  subscribeCutoutModuleState: async () => () => {},
}));

const SRC = 'data:image/jpeg;base64,SOURCE';
const PREPARED = 'data:image/webp;base64,PREPARED';

function basePick(overrides: Partial<PhotoPickState>): PhotoPickState {
  return {
    phase: 'ready',
    sourceUrl: SRC,
    preparedUrl: PREPARED,
    choice: 'prepared',
    tooSmall: false,
    moduleDownloading: false,
    ...overrides,
  };
}

function renderPicker(props: Partial<Parameters<typeof V3PicturePicker>[0]> = {}) {
  const onPhotoChoiceChange = vi.fn();
  const onUploadFile = vi.fn();
  const onRemovePhoto = vi.fn();
  const utils = render(
    <V3PicturePicker
      locale="en"
      specialty="cafe_bakery"
      itemName="Butter croissant"
      colorKey="b"
      selectedLibId={null}
      uploadedPhotoUrl={null}
      photoPick={basePick({})}
      canUpload
      onSelectLibrary={() => undefined}
      onSelectColor={() => undefined}
      onUploadFile={onUploadFile}
      onPhotoChoiceChange={onPhotoChoiceChange}
      onRemovePhoto={onRemovePhoto}
      onClose={() => undefined}
      {...props}
    />,
  );
  return { ...utils, onPhotoChoiceChange, onUploadFile, onRemovePhoto };
}

describe('V3PicturePicker prepared photo states', () => {
  it('shows the prepared before/after with the switch and chooses the original photo', () => {
    const { onPhotoChoiceChange } = renderPicker();
    expect(screen.getByTestId('v3-cutout-compare')).toBeInTheDocument();
    const after = screen.getByAltText('After');
    expect(after).toHaveAttribute('src', PREPARED);
    expect(after).toHaveClass('cut');
    expect(after).not.toHaveClass('v3-own-crop');
    expect(screen.getByAltText('Before')).toHaveAttribute('src', SRC);

    const preparedBtn = screen.getByRole('button', { name: 'Without background' });
    const originalBtn = screen.getByRole('button', { name: 'Original photo' });
    expect(preparedBtn).toHaveAttribute('aria-pressed', 'true');
    expect(originalBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(originalBtn);
    expect(onPhotoChoiceChange).toHaveBeenCalledWith('original');
  });

  it('shows the framed original when the original photo is chosen', () => {
    const { onPhotoChoiceChange } = renderPicker({
      photoPick: basePick({ choice: 'original', tooSmall: true }),
    });
    expect(screen.queryByTestId('v3-cutout-compare')).not.toBeInTheDocument();
    const img = screen.getByAltText('Butter croissant');
    expect(img).toHaveAttribute('src', SRC);
    expect(img).toHaveClass('v3-own-crop');

    const preparedBtn = screen.getByRole('button', { name: 'Without background' });
    expect(preparedBtn).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Original photo' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(preparedBtn);
    expect(onPhotoChoiceChange).toHaveBeenCalledWith('prepared');
  });

  it('warns when the product is too small and offers another photo or the library', () => {
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, 'click');
    renderPicker({ photoPick: basePick({ tooSmall: true }) });
    expect(screen.getByText('This photo is small — it may look blurry.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Another photo' }));
    expect(clickSpy).toHaveBeenCalledTimes(1);
    clickSpy.mockRestore();

    fireEvent.click(screen.getByRole('button', { name: 'Choose from library' }));
    expect(screen.getByRole('group', { name: 'From the Qalart library' })).toBeInTheDocument();
    expect(screen.queryByTestId('v3-picker-file-input')).not.toBeInTheDocument();
  });

  it('shows the on-device processing badge while preparing and the downloading note', () => {
    renderPicker({
      photoPick: basePick({
        phase: 'preparing',
        sourceUrl: null,
        preparedUrl: null,
        moduleDownloading: true,
      }),
    });
    expect(screen.getByText('Cutting out background on this device…')).toBeInTheDocument();
    expect(
      screen.getByText('Downloading on-device cutout tool — kept in a rounded crop for now.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Without background' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('v3-cutout-compare')).not.toBeInTheDocument();
  });

  it('shows the uploading badge while the chosen variant uploads', () => {
    renderPicker({
      photoPick: basePick({ choice: 'original' }),
      uploading: true,
    });
    expect(screen.getAllByText('Uploading...').length).toBeGreaterThan(0);
    expect(screen.getByTestId('v3-picker-file-input')).toBeDisabled();
  });

  it('shows the honest fallback note and keeps the ranked frame', () => {
    renderPicker({
      photoPick: basePick({
        phase: 'fallback',
        preparedUrl: null,
        choice: 'original',
        fallbackReason: 'no_subject',
      }),
    });
    expect(
      screen.getByText('No clear subject found — kept in a clean rounded crop.'),
    ).toBeInTheDocument();
    expect(screen.getByAltText('Butter croissant')).toHaveClass('v3-own-crop');
    expect(screen.queryByRole('button', { name: 'Without background' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('v3-cutout-compare')).not.toBeInTheDocument();
  });

  it('allows removing a picked photo before upload finishes', () => {
    const { onRemovePhoto } = renderPicker({
      photoPick: basePick({ phase: 'preparing', sourceUrl: null, preparedUrl: null }),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Remove photo' }));
    expect(onRemovePhoto).toHaveBeenCalledTimes(1);
  });

  it('drops the framed class on a legacy uploaded photo that was prepared', () => {
    renderPicker({
      photoPick: null,
      uploadedPhotoUrl: '/v1/images/op_1/abc',
      uploadedFramed: false,
    });
    expect(screen.getByAltText('Butter croissant')).not.toHaveClass('v3-own-crop');
  });
});
