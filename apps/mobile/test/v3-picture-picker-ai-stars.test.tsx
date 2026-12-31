import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PhotoPickState } from '@/lib/product-photo';
import { V3PicturePicker } from '@/v3/screens/store/V3PicturePicker';

vi.mock('@/lib/subject-cutout', () => ({
  segmentSubjectCutout: vi.fn(),
  subscribeCutoutModuleState: async () => () => {},
}));

const SRC = 'data:image/jpeg;base64,AI-STARS-SOURCE';
const prepared = (suffix: string) => `data:image/webp;base64,PREPARED-${suffix}`;

function pick(overrides: Partial<PhotoPickState> = {}): PhotoPickState {
  return {
    phase: 'preparing',
    sourceUrl: SRC,
    preparedUrl: null,
    choice: 'prepared',
    tooSmall: false,
    moduleDownloading: false,
    ...overrides,
  };
}

function renderPicker(props: Partial<Parameters<typeof V3PicturePicker>[0]> = {}) {
  return render(
    <V3PicturePicker
      locale="en"
      specialty="cafe_bakery"
      itemName="Butter croissant"
      colorKey="b"
      selectedLibId={null}
      uploadedPhotoUrl={null}
      photoPick={pick()}
      canUpload
      onSelectLibrary={() => undefined}
      onSelectColor={() => undefined}
      onPhotoChoiceChange={() => undefined}
      onClose={() => undefined}
      {...props}
    />,
  );
}

describe('V3PicturePicker AI cut-out stars', () => {
  const originalVisibility = Object.getOwnPropertyDescriptor(document, 'visibilityState');

  afterEach(() => {
    if (originalVisibility) {
      Object.defineProperty(document, 'visibilityState', originalVisibility);
    } else {
      delete (document as unknown as { visibilityState?: string }).visibilityState;
    }
  });

  it('shows fixed clipped stars and readable status under the photo only while preparing', () => {
    const { rerender } = renderPicker({ photoPick: pick() });

    const stars = screen.getByTestId('v3-ai-stars');
    expect(stars).toHaveAttribute('aria-hidden', 'true');
    expect(stars.querySelectorAll('.v3-ai-clip .v3-ai-star').length).toBeGreaterThanOrEqual(10);
    expect(stars.querySelectorAll('.v3-ai-float .v3-ai-star').length).toBeGreaterThan(0);
    expect(stars.querySelector('.v3-ai-sweep')).toBeInTheDocument();
    expect(stars.querySelectorAll('.v3-ai-s')[0]).toBeInTheDocument();
    expect(stars.querySelectorAll('.v3-ai-m')[0]).toBeInTheDocument();
    expect(stars.querySelectorAll('.v3-ai-l')[0]).toBeInTheDocument();

    const card = stars.closest('.v3-photo-preview-card') as HTMLElement;
    const status = within(card).getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveTextContent('Cutting out background on this device…');
    const statusStar = status.querySelector('.v3-photo-status-star');
    expect(statusStar).toHaveAttribute('aria-hidden', 'true');
    expect(status.firstElementChild).toBe(statusStar);
    expect(card.querySelector('.v3-store-upl-badge')).not.toBeInTheDocument();

    rerender(
      <V3PicturePicker
        locale="en"
        specialty="cafe_bakery"
        itemName="Butter croissant"
        colorKey="b"
        selectedLibId={null}
        uploadedPhotoUrl={null}
        photoPick={pick({ phase: 'ready', preparedUrl: prepared('only-preparing') })}
        canUpload
        onSelectLibrary={() => undefined}
        onSelectColor={() => undefined}
        onPhotoChoiceChange={() => undefined}
        onClose={() => undefined}
      />,
    );
    expect(screen.queryByTestId('v3-ai-stars')).not.toBeInTheDocument();
  });

  it('reveals the product the moment it is cut, before its upload ends, then shows the badge', () => {
    const preparedUrl = prepared('uploading-gate');
    const ready = pick({ phase: 'ready', preparedUrl });
    const { rerender } = renderPicker({ photoPick: pick(), uploading: true });
    expect(screen.queryByTestId('v3-ai-stars')).not.toBeInTheDocument();
    const badge = screen.getByText('Uploading...', { selector: '.v3-store-upl-badge' });
    expect(badge).toHaveAttribute('role', 'status');
    expect(badge).toHaveAttribute('aria-live', 'polite');

    rerender(
      <V3PicturePicker
        locale="en"
        specialty="cafe_bakery"
        itemName="Butter croissant"
        colorKey="b"
        selectedLibId={null}
        uploadedPhotoUrl={null}
        photoPick={ready}
        uploading
        canUpload
        onSelectLibrary={() => undefined}
        onSelectColor={() => undefined}
        onPhotoChoiceChange={() => undefined}
        onClose={() => undefined}
      />,
    );
    // The photo dissolves straight into the product: never product, photo again, product.
    const reveal = screen.getByTestId('v3-reveal');
    expect(screen.queryByText('Uploading...', { selector: '.v3-store-upl-badge' })).not.toBeInTheDocument();
    fireEvent.animationEnd(reveal);
    expect(screen.queryByTestId('v3-reveal')).not.toBeInTheDocument();
    expect(
      screen.getByText('Uploading...', { selector: '.v3-store-upl-badge' }),
    ).toBeInTheDocument();

    rerender(
      <V3PicturePicker
        locale="en"
        specialty="cafe_bakery"
        itemName="Butter croissant"
        colorKey="b"
        selectedLibId={null}
        uploadedPhotoUrl={null}
        photoPick={ready}
        uploading={false}
        canUpload
        onSelectLibrary={() => undefined}
        onSelectColor={() => undefined}
        onPhotoChoiceChange={() => undefined}
        onClose={() => undefined}
      />,
    );
    expect(screen.queryByTestId('v3-reveal')).not.toBeInTheDocument();
  });

  it('stops the preparing stars at once when the cut-out falls back', () => {
    const props = {
      locale: 'en' as const,
      specialty: 'cafe_bakery',
      itemName: 'Butter croissant',
      colorKey: 'b' as const,
      selectedLibId: null,
      uploadedPhotoUrl: null,
      canUpload: true,
      onSelectLibrary: () => undefined,
      onSelectColor: () => undefined,
      onClose: () => undefined,
    };
    const { rerender } = render(<V3PicturePicker {...props} photoPick={pick()} />);
    expect(screen.getByTestId('v3-ai-stars')).toBeInTheDocument();

    rerender(
      <V3PicturePicker
        {...props}
        photoPick={pick({
          phase: 'fallback',
          preparedUrl: null,
          choice: 'original',
          fallbackReason: 'no_subject',
        })}
      />,
    );
    expect(screen.queryByTestId('v3-ai-stars')).not.toBeInTheDocument();
    expect(screen.queryByTestId('v3-reveal')).not.toBeInTheDocument();
    expect(
      screen.getByText('No clear subject found — kept in a clean rounded crop.'),
    ).toBeInTheDocument();
    expect(screen.getByAltText('Butter croissant')).toHaveClass('v3-own-crop');
  });

  it('pauses the preparing animation when the page is hidden', () => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    });
    renderPicker({ photoPick: pick() });
    expect(screen.getByTestId('v3-ai-stars')).toHaveClass('is-motion-paused');

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(screen.getByTestId('v3-ai-stars')).not.toHaveClass('is-motion-paused');
  });

  it('plays the reveal burst once per result inside the after figure', () => {
    const preparedUrl = prepared('burst-once');
    const ready = pick({ phase: 'ready', preparedUrl, choice: 'prepared' });
    const { rerender, unmount } = renderPicker({ photoPick: ready });

    const figure = screen.getByAltText('After').closest('figure') as HTMLElement;
    const reveal = within(figure).getByTestId('v3-reveal');
    expect(reveal).toHaveAttribute('aria-hidden', 'true');
    expect(within(figure).getByTestId('v3-reveal-burst')).toBeInTheDocument();
    expect(within(figure).getByTestId('v3-reveal-burst').querySelectorAll('.v3-ai-star')).toHaveLength(8);

    fireEvent.animationEnd(reveal);
    expect(screen.queryByTestId('v3-reveal')).not.toBeInTheDocument();

    rerender(
      <V3PicturePicker
        locale="en"
        specialty="cafe_bakery"
        itemName="Butter croissant"
        colorKey="b"
        selectedLibId={null}
        uploadedPhotoUrl={null}
        photoPick={{ ...ready, choice: 'original' }}
        canUpload
        onSelectLibrary={() => undefined}
        onSelectColor={() => undefined}
        onPhotoChoiceChange={() => undefined}
        onClose={() => undefined}
      />,
    );
    rerender(
      <V3PicturePicker
        locale="en"
        specialty="cafe_bakery"
        itemName="Butter croissant"
        colorKey="b"
        selectedLibId={null}
        uploadedPhotoUrl={null}
        photoPick={ready}
        canUpload
        onSelectLibrary={() => undefined}
        onSelectColor={() => undefined}
        onPhotoChoiceChange={() => undefined}
        onClose={() => undefined}
      />,
    );
    expect(screen.queryByTestId('v3-reveal')).not.toBeInTheDocument();

    unmount();
    renderPicker({ photoPick: ready });
    expect(screen.queryByTestId('v3-reveal')).not.toBeInTheDocument();

    const next = renderPicker({
      photoPick: pick({ phase: 'ready', preparedUrl: prepared('new-result') }),
    });
    expect(screen.getByTestId('v3-reveal')).toBeInTheDocument();
    next.unmount();
  });
});
