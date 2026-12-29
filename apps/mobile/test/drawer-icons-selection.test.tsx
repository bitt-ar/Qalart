import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SubQueue } from '@qalart/shared';
import { QToastArt, type QToastArtKind } from '@/components/QalartArt';
import { SubQueueOptionsSheet } from '@/components/SubQueueSheets';
import { useDrawerSwipeDismiss } from '@/lib/motion';

const SAMPLE_SUB_QUEUE: SubQueue = {
  id: 'sq_tbl1',
  queueId: 'q_1',
  operatorId: 'op_1',
  name: 'Table 1',
  code: 'TBL101',
  capacity: 4,
  manualRelease: false,
  availability: 'open',
  effectiveAvailability: 'open',
  activeCount: 1,
  waitingCount: 1,
  deletedAtMs: null,
  createdAtMs: 1_766_000_000_000,
  updatedAtMs: 1_766_000_000_000,
};

function DrawerSwipeHarness({
  isRtl = false,
  open,
  onClose,
}: {
  isRtl?: boolean;
  open: boolean;
  onClose: () => void;
}) {
  const swipe = useDrawerSwipeDismiss(isRtl, open, onClose);
  return (
    <aside
      data-testid="drawer"
      data-swiped-closed={swipe.swipedClosed ? 'true' : 'false'}
      style={swipe.style}
      {...swipe.handlers}
    >
      Drawer
    </aside>
  );
}

function firePointer(
  el: HTMLElement,
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
  coords: { clientX: number; clientY: number; pointerId?: number; pointerType?: string },
) {
  const ev = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: coords.clientX,
    clientY: coords.clientY,
    button: 0,
  });
  Object.defineProperty(ev, 'pointerId', { value: coords.pointerId ?? 1 });
  Object.defineProperty(ev, 'pointerType', { value: coords.pointerType ?? 'touch' });
  el.dispatchEvent(ev);
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('QToastArt minimal stroke icons & SubQueueOptionsSheet', () => {
  it('renders all 5 QToastArt kinds as clean single-color stroke SVGs with zero fills or multi-tone vars', () => {
    const kinds: QToastArtKind[] = ['ban', 'unban', 'delete', 'print', 'spark'];
    const { container } = render(
      <div>
        {kinds.map((kind) => (
          <QToastArt key={kind} kind={kind} size={20} />
        ))}
      </div>,
    );

    for (const kind of kinds) {
      const svg = container.querySelector(`svg[data-toast-art="${kind}"]`);
      expect(svg).not.toBeNull();
      expect(svg?.getAttribute('fill')).toBe('none');
      expect(svg?.getAttribute('stroke')).toBe('currentColor');
      expect(svg?.getAttribute('stroke-width')).toBe('1.8');
      expect(svg?.getAttribute('stroke-linecap')).toBe('round');
      expect(svg?.getAttribute('stroke-linejoin')).toBe('round');
      expect(svg?.getAttribute('aria-hidden')).toBe('true');

      const markup = svg?.outerHTML ?? '';
      expect(markup).not.toContain('--toast-paper');
      expect(markup).not.toContain('--toast-accent-soft');
      expect(markup).not.toContain('--toast-slash-halo');
      expect(markup).not.toContain('rotate(');

      for (const child of Array.from(svg?.querySelectorAll('*') ?? [])) {
        expect(child.getAttribute('fill')).toBeNull();
        expect(child.getAttribute('transform')).toBeNull();
      }
    }
  });

  it('uses .row-ico-plain (no .row-sq or .tone-coral) for Blocked Devices in SubQueueOptionsSheet', () => {
    render(
      <SubQueueOptionsSheet
        locale="en"
        subQueue={SAMPLE_SUB_QUEUE}
        busy={false}
        onClose={() => undefined}
        onQr={() => undefined}
        onRename={() => undefined}
        onToggleOccupied={() => undefined}
        onSettings={() => undefined}
        onBlockedDevices={() => undefined}
        onDelete={() => undefined}
      />,
    );

    const btn = screen.getByTestId('subq-opt-blocked-devices');
    expect(btn.querySelector('.row-ico-plain.danger')).not.toBeNull();
    expect(btn.querySelector('.row-sq')).toBeNull();
    expect(btn.querySelector('.tone-coral')).toBeNull();
  });
});

describe('qalart-design.css drawer, icon background, and user-select rules', () => {
  const css = readFileSync(
    resolve(__dirname, '../src/styles/qalart-design.css'),
    'utf-8',
  );

  it('disables text selection on UI chrome/buttons and keeps inputs selectable', () => {
    expect(css).toMatch(/html,body,\.q-root\{[^}]*user-select:none/);
    expect(css).toMatch(/button,a,label,\[role="button"\][^{]*\{[^}]*user-select:none/);
    expect(css).toMatch(
      /input,textarea,\[contenteditable="true"\],\.selectable,\[data-selectable="true"\]\{[^}]*user-select:text/,
    );
  });

  it('defines transparent .row-ico-plain and strips backgrounds on .toast-badge and .ban-row-sq', () => {
    expect(css).toMatch(/\.row-ico-plain\{[^}]*background:transparent;[^}]*border:none;[^}]*box-shadow:none;/);
    expect(css).toMatch(/\.row-ico-plain\.danger\{color:var\(--danger\);?\}/);
    expect(css).toMatch(/\.toast-badge\{[^}]*background:transparent;/);
    expect(css).toMatch(/\.toast-badge\.tone-coral\{background:transparent;/);
    expect(css).toMatch(/\.toast-badge\.tone-mint\{background:transparent;/);
    expect(css).toMatch(/\.toast-badge\.tone-sky\{background:transparent;/);
    expect(css).toMatch(/\.toast-badge\.tone-butter\{background:transparent;/);
    expect(css).toMatch(/\.cozy-toast\.warn \.toast-badge\{background:transparent;/);
    expect(css).toMatch(/\.cozy-toast\.err \.toast-badge\{background:transparent;/);
    expect(css).toMatch(/\.q-root\.q-dark \.toast-badge\.tone-coral\{background:transparent;/);
    expect(css).toMatch(/\.ban-row-sq\s*\{[^}]*background:\s*transparent;/);
    expect(css).toMatch(/\.q-root\.q-dark \.ban-row-sq\s*\{[^}]*background:\s*transparent;/);
    expect(css).not.toContain('--toast-paper');
    expect(css).not.toContain('--toast-accent-soft');
    expect(css).not.toContain('--toast-slash-halo');
  });

  it('removes keyframe replay rules on .q-drawer and deduplicates RTL drawer rules', () => {
    expect(css).not.toContain('.q-drawer-scrim.open .q-drawer:not(.dragging)');
    expect(css).not.toContain('qDrawerSlideIn');
    expect(css).not.toContain('qDrawerSlideInRtl');
    expect(css).toMatch(/\.q-drawer\{[^}]*touch-action:pan-y;[^}]*transition:transform 320ms cubic-bezier\(0\.32,0\.72,0,1\);/);
    expect(css).toMatch(/\.q-drawer-list\{[^}]*touch-action:pan-y;/);
    const rtlDrawerBlocks = css.match(/\.q-root\[dir="rtl"\] \.q-drawer\s*\{/g) ?? [];
    expect(rtlDrawerBlocks).toHaveLength(1);
  });

  it('keeps dark-mode noshow strip/button transparent, fixes dlg-pop icon grid row, and aligns RTL inputs/placeholders right', () => {
    expect(css).toMatch(/\.q-root\.q-dark \.noshow\{background:transparent;border:none;box-shadow:none;\}/);
    expect(css).toMatch(/\.q-root\.q-dark \.noshow button\{background:transparent;border:none;/);
    expect(css).toMatch(/\.q-root \.noshow,\.q-root\.q-dark \.noshow\{[^}]*background:transparent;border:none;/);
    expect(css).toMatch(/\.dlg-pop:has\(> \.dlg-ico\)::before\{grid-column:1\/-1;grid-row:1;\}/);
    expect(css).toMatch(/\.dlg-pop > \.dlg-ico\{grid-column:1;grid-row:2 \/ span 2;/);
    expect(css).toMatch(/\.q-root\[dir="rtl"\] input:placeholder-shown:not\(\[dir="ltr"\]\):not\(\[type="time"\]\)[\s\S]*?direction: rtl;[\s\S]*?text-align: right;/);
    expect(css).toMatch(/\.q-root\[dir="rtl"\] input::placeholder[\s\S]*?direction: rtl;[\s\S]*?text-align: right;/);
    expect(css).not.toMatch(/\.q-root\[dir="rtl"\] \.bm-csv-hint\s*\{\s*text-align:\s*left/);
  });
});

describe('useDrawerSwipeDismiss responsiveness and reset', () => {
  it('dismisses on a quick flick where the final movement arrives on pointerup', () => {
    let now = 100;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const onClose = vi.fn();
    render(<DrawerSwipeHarness open onClose={onClose} />);
    const drawer = screen.getByTestId('drawer');

    act(() => {
      firePointer(drawer, 'pointerdown', { pointerId: 1, clientX: 200, clientY: 100 });
      now = 116;
      firePointer(drawer, 'pointerup', { pointerId: 1, clientX: 170, clientY: 101 });
    });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(drawer.dataset.swipedClosed).toBe('true');
    expect(drawer.style.transform).toBe('translate3d(-100%, 0, 0)');
  });

  it('dismisses when pointerup crosses the distance threshold after a short pointermove', () => {
    const onClose = vi.fn();
    render(<DrawerSwipeHarness open onClose={onClose} />);
    const drawer = screen.getByTestId('drawer');

    act(() => {
      firePointer(drawer, 'pointerdown', { pointerId: 2, clientX: 220, clientY: 100 });
      firePointer(drawer, 'pointermove', { pointerId: 2, clientX: 200, clientY: 100 });
      firePointer(drawer, 'pointerup', { pointerId: 2, clientX: 160, clientY: 100 });
    });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(drawer.dataset.swipedClosed).toBe('true');
  });

  it('springs back on a short drag without setting swipedClosed', () => {
    vi.useFakeTimers();
    let now = 200;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const onClose = vi.fn();
    render(<DrawerSwipeHarness open onClose={onClose} />);
    const drawer = screen.getByTestId('drawer');

    act(() => {
      firePointer(drawer, 'pointerdown', { pointerId: 3, clientX: 220, clientY: 100 });
      now = 320;
      firePointer(drawer, 'pointermove', { pointerId: 3, clientX: 195, clientY: 100 });
      now = 420;
      firePointer(drawer, 'pointerup', { pointerId: 3, clientX: 195, clientY: 100 });
    });

    expect(onClose).not.toHaveBeenCalled();
    expect(drawer.dataset.swipedClosed).toBe('false');
    expect(drawer.style.transform).toBe('translate3d(0, 0, 0)');

    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(drawer.style.transform).toBe('');
  });

  it('dismisses in RTL and resets immediately before paint on reopen', () => {
    const onClose = vi.fn();
    const { rerender } = render(<DrawerSwipeHarness isRtl open onClose={onClose} />);
    const drawer = screen.getByTestId('drawer');

    act(() => {
      firePointer(drawer, 'pointerdown', { pointerId: 4, clientX: 100, clientY: 100 });
      firePointer(drawer, 'pointermove', { pointerId: 4, clientX: 160, clientY: 102 });
      firePointer(drawer, 'pointerup', { pointerId: 4, clientX: 160, clientY: 102 });
    });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(drawer.dataset.swipedClosed).toBe('true');
    expect(drawer.style.transform).toBe('translate3d(100%, 0, 0)');

    rerender(<DrawerSwipeHarness isRtl open={false} onClose={onClose} />);
    rerender(<DrawerSwipeHarness isRtl open onClose={onClose} />);
    expect(drawer.dataset.swipedClosed).toBe('false');
    expect(drawer.style.transform).toBe('');
  });
});
