import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SubQueue } from '@qalart/shared';
import { SubQueueOptionsSheet } from '@/components/SubQueueSheets';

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

describe('SubQueueOptionsSheet', () => {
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
  });});

describe('base.css', () => {
  const css = readFileSync(resolve(__dirname, '../src/v3/base.css'), 'utf-8');

  it('keeps text on buttons unselectable and typing fields selectable', () => {
    expect(css).toMatch(/html, body, \.q-root, button[^{]*\{[^}]*user-select: none/);
    expect(css).toMatch(/input, textarea[^{]*\{[^}]*user-select: text/);
  });
});
