import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  Drawer,
  HoldButton,
  Sheet,
  Stage,
  type StageSlideData,
} from '@/v3/motion';
import {
  Chips,
  Field,
  PullRefreshMark,
  Segmented,
  Stepper,
  Toggle,
} from '@/v3/ui';

function mockMatchMedia(reduced: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('prefers-reduced-motion') ? reduced : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe('v3 ui kit accessibility & behaviour', () => {
  beforeEach(() => {
    mockMatchMedia(false);
  });

  it('activates HoldButton immediately via Enter and Space keys', () => {
    const onConfirm = vi.fn();
    render(
      <HoldButton label="Deliver" hint="Hold to confirm" onConfirm={onConfirm} />,
    );
    const btn = screen.getByRole('button', { name: /Deliver/i });
    fireEvent.keyDown(btn, { key: 'Enter' });
    fireEvent.keyDown(btn, { key: ' ' });
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });

  it('navigates Stage with arrow keys in LTR and mirrors in RTL', () => {
    const slides: StageSlideData[] = [
      { key: 1, colorKey: 'a', render: () => <span>Slide 1</span> },
      { key: 2, colorKey: 'b', render: () => <span>Slide 2</span> },
      { key: 3, colorKey: 'c', render: () => <span>Slide 3</span> },
    ];
    mockMatchMedia(true); // instant settle for deterministic assertion

    const onLtrChange = vi.fn();
    const { unmount } = render(
      <div className="v3" dir="ltr">
        <Stage slides={slides} ariaLabel="Guests" onIndexChange={onLtrChange} />
      </div>,
    );
    const ltrCarousel = screen.getByRole('region', { name: 'Guests' });
    expect(ltrCarousel).toHaveAttribute('aria-roledescription', 'carousel');
    fireEvent.keyDown(ltrCarousel, { key: 'ArrowRight' });
    expect(onLtrChange).toHaveBeenCalledWith(1);
    unmount();

    const onRtlChange = vi.fn();
    render(
      <div className="v3" dir="rtl">
        <Stage slides={slides} ariaLabel="الضيوف" onIndexChange={onRtlChange} />
      </div>,
    );
    const rtlCarousel = screen.getByRole('region', { name: 'الضيوف' });
    fireEvent.keyDown(rtlCarousel, { key: 'ArrowLeft' });
    expect(onRtlChange).toHaveBeenCalledWith(1);
  });

  it('traps focus inside Sheet, renders dialog role without X button, and closes on Escape', () => {
    mockMatchMedia(true);
    const onClose = vi.fn();
    render(
      <div className="v3">
        <button type="button">Outside</button>
        <Sheet open onClose={onClose} ariaLabel="Quick options" title="Options">
          <button type="button">First</button>
          <button type="button">Last</button>
        </Sheet>
      </div>,
    );

    const dialog = screen.getByRole('dialog', { name: 'Quick options' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.queryByRole('button', { name: /close|×/i })).toBeNull();

    const first = screen.getByRole('button', { name: 'First' });
    const last = screen.getByRole('button', { name: 'Last' });
    expect(document.activeElement).toBe(first);

    last.focus();
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(document.activeElement).toBe(first);

    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('exposes dialog role on Drawer and closes on Escape', () => {
    mockMatchMedia(true);
    const onClose = vi.fn();
    render(
      <div className="v3">
        <Drawer open onClose={onClose} ariaLabel="Main menu">
          <button type="button">Item 1</button>
        </Drawer>
      </div>,
    );
    expect(screen.getByRole('dialog', { name: 'Main menu' })).toHaveAttribute(
      'aria-modal',
      'true',
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders Toggle switch, Chips, Segmented, Stepper, Field IME, and 8-arm PullRefreshMark', () => {
    const onToggle = vi.fn();
    const onChip = vi.fn();
    const onSeg = vi.fn();
    const onStep = vi.fn();
    const onValue = vi.fn();

    const { container } = render(
      <div className="v3" dir="rtl">
        <Toggle label="Sound" checked={false} onChange={onToggle} />
        <Chips
          activeId="a"
          onChange={onChip}
          items={[
            { id: 'a', label: 'All', count: 5 },
            { id: 'b', label: 'VIP', count: 2 },
          ]}
        />
        <Segmented
          activeId="a4"
          onChange={onSeg}
          items={[
            { id: 'a4', label: 'A4' },
            { id: 'a5', label: 'A5' },
          ]}
        />
        <Stepper
          value={2}
          min={1}
          max={5}
          onChange={onStep}
          decreaseLabel="Minus"
          increaseLabel="Plus"
        />
        <Field label="Name" placeholder="Arabic" value="" onValueChange={onValue} />
        <PullRefreshMark progress={0.6} />
      </div>,
    );

    const sw = screen.getByRole('switch', { name: 'Sound' });
    expect(sw).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(sw);
    expect(onToggle).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByRole('button', { name: /VIP/ }));
    expect(onChip).toHaveBeenCalledWith('b');

    fireEvent.click(screen.getByRole('button', { name: 'A5' }));
    expect(onSeg).toHaveBeenCalledWith('a5');

    fireEvent.click(screen.getByRole('button', { name: 'Plus' }));
    expect(onStep).toHaveBeenCalledWith(3);

    const input = screen.getByLabelText('Name') as HTMLInputElement;
    fireEvent.compositionStart(input);
    input.value = 'نور';
    fireEvent.compositionUpdate(input);
    fireEvent.compositionEnd(input);
    expect(onValue).toHaveBeenCalledWith('نور');

    const arms = container.querySelectorAll('.v3-pr-arms path');
    expect(arms).toHaveLength(8);
  });

  it('scopes every top-level CSS rule in v3.css strictly under .v3', () => {
    const cssPath = resolve(import.meta.dirname, '../src/v3/v3.css');
    const css = readFileSync(cssPath, 'utf-8').replace(/\/\*[\s\S]*?\*\//g, '');
    const topLevelLines = css.split('\n');
    const leaked: string[] = [];

    let depth = 0;
    for (const rawLine of topLevelLines) {
      const line = rawLine.trim();
      if (!line) continue;
      if (depth === 0 && !line.startsWith('@')) {
        if (line.includes('{')) {
          const sel = line.slice(0, line.indexOf('{')).trim();
          const parts: string[] = [];
          let cur = '';
          let parenDepth = 0;
          for (const ch of sel) {
            if (ch === '(' || ch === '[') parenDepth += 1;
            else if (ch === ')' || ch === ']') parenDepth = Math.max(0, parenDepth - 1);
            else if (ch === ',' && parenDepth === 0) {
              parts.push(cur.trim());
              cur = '';
              continue;
            }
            cur += ch;
          }
          if (cur.trim()) parts.push(cur.trim());
          for (const part of parts) {
            if (part && !part.startsWith('.v3')) leaked.push(part);
          }
        }
      }
      for (const ch of line) {
        if (ch === '{') depth += 1;
        else if (ch === '}') depth = Math.max(0, depth - 1);
      }
    }
    expect(leaked).toEqual([]);
  });
});
