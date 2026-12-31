import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type {
  CatalogBulkActionInput,
  CatalogCategory,
  CatalogCsvRow,
  CatalogDuplicatePolicy,
  CatalogItem,
  CatalogRepository,
  CreateCatalogCategoryInput,
  CreateCatalogItemInput,
  UpdateCatalogItemInput,
} from '@qalart/shared';
import { CatalogView } from '../src/components/CatalogView';
import { dispatchBackHandler } from '../src/lib/motion';

function createMemoryCatalogRepo(
  initialCategories: CatalogCategory[],
  initialItems: CatalogItem[],
): CatalogRepository & {
  categories: CatalogCategory[];
  items: CatalogItem[];
  importedBatches: Array<{ rows: CatalogCsvRow[]; policy: CatalogDuplicatePolicy }>;
} {
  const categories = [...initialCategories];
  const items = [...initialItems];
  const importedBatches: Array<{ rows: CatalogCsvRow[]; policy: CatalogDuplicatePolicy }> = [];
  let seq = 10;

  return {
    categories,
    items,
    importedBatches,
    async getCatalog() {
      return { categories: [...categories], items: [...items] };
    },
    async createCategory(input: CreateCatalogCategoryInput) {
      const cat: CatalogCategory = {
        id: `cat_${++seq}`,
        operatorId: 'op_1',
        name: input.name,
        sortOrder: categories.length,
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
      };
      categories.push(cat);
      return cat;
    },
    async updateCategory(id, patch) {
      const idx = categories.findIndex((c) => c.id === id);
      if (idx < 0) throw new Error('missing');
      categories[idx] = { ...categories[idx]!, ...patch, updatedAtMs: Date.now() };
      return categories[idx]!;
    },
    async deleteCategory(id) {
      const idx = categories.findIndex((c) => c.id === id);
      if (idx >= 0) categories.splice(idx, 1);
    },
    async createItem(input: CreateCatalogItemInput) {
      const item: CatalogItem = {
        id: `item_${++seq}`,
        operatorId: 'op_1',
        categoryId: input.categoryId,
        name: input.name,
        description: input.description ?? '',
        price: input.price,
        costPrice: input.costPrice ?? null,
        trackStock: input.trackStock ?? false,
        stock: input.trackStock ? (input.stock ?? 0) : null,
        lowStockThreshold: input.trackStock ? (input.lowStockThreshold ?? null) : null,
        isAvailable: input.isAvailable ?? true,
        variants: (input.variants ?? []).map((v, i) => ({
          id: v.id ?? `v_${i + 1}`,
          label: v.label,
          price: v.price,
        })),
        imagePath: input.imagePath ?? null,
        foodArt: input.foodArt ?? 'coffee_cup',
        sortOrder: items.length,
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
      };
      items.push(item);
      return item;
    },
    async updateItem(id, patch: UpdateCatalogItemInput) {
      const idx = items.findIndex((i) => i.id === id);
      if (idx < 0) throw new Error('missing');
      const cur = items[idx]!;
      const nextStock =
        patch.stockDelta !== undefined && cur.trackStock
          ? Math.max(0, (cur.stock ?? 0) + patch.stockDelta)
          : patch.stock !== undefined
            ? patch.stock
            : cur.stock;
      const updated: CatalogItem = {
        ...cur,
        ...patch,
        variants: patch.variants
          ? patch.variants.map((v, i) => ({ id: v.id ?? `v_${i + 1}`, label: v.label, price: v.price }))
          : cur.variants,
        stock: nextStock,
        updatedAtMs: Date.now(),
      };
      items[idx] = updated;
      return updated;
    },
    async deleteItem(id) {
      const idx = items.findIndex((i) => i.id === id);
      if (idx >= 0) items.splice(idx, 1);
    },
    async bulkItems(input: CatalogBulkActionInput) {
      const idSet = new Set(input.itemIds);
      if (input.action === 'move_category') {
        for (const it of items) {
          if (idSet.has(it.id)) it.categoryId = input.categoryId;
        }
      } else if (input.action === 'set_available') {
        for (const it of items) {
          if (idSet.has(it.id)) it.isAvailable = input.isAvailable;
        }
      } else {
        for (let i = items.length - 1; i >= 0; i -= 1) {
          if (idSet.has(items[i]!.id)) items.splice(i, 1);
        }
      }
      return { affected: input.itemIds.length };
    },
    async importCsvRows(rows, duplicatePolicy) {
      importedBatches.push({ rows, policy: duplicatePolicy });
      return { createdCategories: 1, createdItems: rows.length, updatedItems: 0, skippedItems: 0 };
    },
    async mintImageUploadToken() {
      return { streamToken: 'tok_test', expiresAtMs: Date.now() + 60_000, operatorId: 'op_1' };
    },
  };
}

describe('Catalog v2 & CSV import UI seam (Ticket #22)', () => {
  const seedCats: CatalogCategory[] = [
    { id: 'cat_1', operatorId: 'op_1', name: 'Coffee', sortOrder: 0, createdAtMs: 1, updatedAtMs: 1 },
    { id: 'cat_2', operatorId: 'op_1', name: 'Bakery', sortOrder: 1, createdAtMs: 1, updatedAtMs: 1 },
  ];
  const seedItems: CatalogItem[] = [
    {
      id: 'item_1',
      operatorId: 'op_1',
      categoryId: 'cat_1',
      name: 'Espresso',
      description: 'Double shot',
      price: 3.5,
      costPrice: 1.0,
      trackStock: true,
      stock: 2,
      lowStockThreshold: 3,
      isAvailable: true,
      variants: [{ id: 'v1', label: 'Double', price: 4.5 }],
      imagePath: null,
      foodArt: 'coffee_cup',
      sortOrder: 0,
      createdAtMs: 1,
      updatedAtMs: 1,
    },
    {
      id: 'item_2',
      operatorId: 'op_1',
      categoryId: 'cat_2',
      name: 'Croissant',
      description: 'Warm butter',
      price: 2.75,
      costPrice: null,
      trackStock: false,
      stock: null,
      lowStockThreshold: null,
      isAvailable: true,
      variants: [],
      imagePath: null,
      foodArt: 'croissant',
      sortOrder: 1,
      createdAtMs: 1,
      updatedAtMs: 1,
    },
  ];

  it('closes search with the back button, names an empty category, and drops a corrected error', async () => {
    const user = userEvent.setup();
    const repo = createMemoryCatalogRepo(
      [...seedCats, { ...seedCats[0]!, id: 'cat_3', name: 'Snacks', sortOrder: 2 }],
      seedItems,
    );
    const { rerender } = render(
      <CatalogView locale="en" currency="USD" searchQuery="" catalogRepository={repo} />,
    );
    await screen.findByText('Espresso');

    await user.click(screen.getByRole('button', { name: 'Search' }));
    await user.type(screen.getByRole('textbox', { name: 'Search items' }), 'zzz');
    expect(await screen.findByText('No matching items')).toBeInTheDocument();
    act(() => {
      expect(dispatchBackHandler()).toBe(true);
    });
    expect(await screen.findByText('Espresso')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Search items' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Snacks' }));
    expect(await screen.findByText('No items yet')).toBeInTheDocument();

    rerender(
      <CatalogView
        locale="en"
        currency="USD"
        searchQuery=""
        catalogRepository={repo}
        addItemRequestSeq={1}
      />,
    );
    const name = await screen.findByLabelText(/Item name/i);
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await user.type(name, 'Tea');
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('supports quick stock stepper, Save & Add Another, inline category creation, and multi-select bulk actions', async () => {
    const user = userEvent.setup();
    const repo = createMemoryCatalogRepo(seedCats, seedItems);
    const intervalSpy = vi.spyOn(globalThis, 'setInterval');

    const { rerender } = render(
      <CatalogView locale="en" currency="USD" searchQuery="" catalogRepository={repo} />,
    );
    expect(intervalSpy).not.toHaveBeenCalled();
    intervalSpy.mockRestore();

    await screen.findByText('Espresso');

    // Inline "Add item" and "Select" buttons are removed from the Store header (now on + FAB & long-press).
    expect(screen.queryByRole('button', { name: 'Add item' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Select' })).not.toBeInTheDocument();

    // Quick stock stepper (+1)
    await user.click(screen.getByRole('button', { name: 'Increase stock Espresso' }));
    await waitFor(() => expect(repo.items[0]?.stock).toBe(3));

    // Trigger New item full-page sheet via FAB request sequence
    rerender(
      <CatalogView
        locale="en"
        currency="USD"
        searchQuery=""
        catalogRepository={repo}
        addItemRequestSeq={1}
      />,
    );
    const editorDialog = await screen.findByTestId('catalog-item-editor');
    expect(editorDialog).toHaveAttribute('role', 'dialog');
    expect(editorDialog.querySelector('.edv')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: '+ New' }));
    await user.type(screen.getByLabelText('New category'), 'Tea Bar');
    await user.click(screen.getByRole('button', { name: 'Add category' }));
    await waitFor(() => expect(repo.categories.some((c) => c.name === 'Tea Bar')).toBe(true));

    await user.type(screen.getByLabelText('Item name'), 'Matcha');
    await user.type(screen.getByLabelText('Price'), '4.80');

    // Add a variant and verify new variant price starts empty with localized "Default" placeholder
    await user.click(screen.getByRole('button', { name: /Add variant/i }));
    const variantPriceInput = screen.getByPlaceholderText('Default') as HTMLInputElement;
    expect(variantPriceInput.value).toBe('');
    await user.click(screen.getByRole('button', { name: 'Remove variant' }));

    await user.click(screen.getByRole('button', { name: 'Save & add another' }));
    await waitFor(() => expect(repo.items.some((i) => i.name === 'Matcha')).toBe(true));
    // Editor stays open with blank name; dismiss via Back button (full-page sheet).
    expect((screen.getByLabelText('Item name') as HTMLInputElement).value).toBe('');
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Back' }));

    // Enter multi-select mode via right-click (same handler as long-press) on any item card
    const espressoCard = screen.getByTestId('catalog-card-item_1');
    espressoCard.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    expect(await screen.findByTestId('catalog-bulk-bar')).toBeInTheDocument();
    // Dock has no Close (×) button and renders bare single-word icon actions
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
    // Clicking another card toggles it into selection; unchecking all exits selection mode cleanly
    await user.click(screen.getByTestId('catalog-card-item_2'));
    expect(screen.getByTestId('catalog-bulk-bar')).toHaveTextContent(/2 selected/i);
    await user.click(screen.getByRole('button', { name: 'Select all' }));
    await user.click(screen.getByRole('button', { name: 'Toggle Live' }));
    await waitFor(() => expect(repo.items.every((i) => i.isAvailable === false)).toBe(true));
  });

  it('announces accurate Live/Paused aria-label and aria-pressed on availability toggle', async () => {
    const user = userEvent.setup();
    const repo = createMemoryCatalogRepo(seedCats, seedItems);

    render(<CatalogView locale="en" currency="USD" searchQuery="" catalogRepository={repo} />);
    await screen.findByText('Espresso');

    const availBtn = screen.getByRole('button', { name: 'Live: Espresso' });
    expect(availBtn).toHaveAttribute('aria-pressed', 'true');
    expect(availBtn).toHaveTextContent('Live');

    await user.click(availBtn);
    const pausedBtn = await screen.findByRole('button', { name: 'Paused: Espresso' });
    expect(pausedBtn).toHaveAttribute('aria-pressed', 'false');
    expect(pausedBtn).toHaveTextContent('Paused');
  });

  it('previews valid vs error CSV rows and commits atomically', async () => {
    const user = userEvent.setup();
    const repo = createMemoryCatalogRepo(seedCats, seedItems);

    const { rerender } = render(
      <CatalogView locale="en" currency="USD" searchQuery="" catalogRepository={repo} />,
    );
    await screen.findByText('Espresso');

    rerender(
      <CatalogView
        locale="en"
        currency="USD"
        searchQuery=""
        catalogRepository={repo}
        importCsvRequestSeq={1}
      />,
    );
    const csvContent =
      '\ufeffCategory,Name,Price,Track Stock,Stock\nCold Bar,Mint Lemonade,3.80,yes,10\nCoffee,Broken,-2,no,\n';
    const file = new File([csvContent], 'menu.csv', { type: 'text/csv' });
    await user.upload(await screen.findByTestId('csv-file-input'), file);

    await screen.findByTestId('csv-valid-list');
    expect(screen.getByText('Mint Lemonade')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Error rows: 1/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Skip duplicates' }));
    await user.click(screen.getByTestId('csv-import-commit'));

    await waitFor(() => expect(repo.importedBatches).toHaveLength(1));
    expect(repo.importedBatches[0]?.policy).toBe('skip');
    expect(repo.importedBatches[0]?.rows[0]?.name).toBe('Mint Lemonade');
    expect(screen.getByText('Import complete')).toBeInTheDocument();
  });

  it('contains zero dangerouslySetInnerHTML, zero hardcoded hostnames, and zero setInterval polling', () => {
    for (const rel of ['../src/components/CatalogView.tsx', '../src/components/CsvImportView.tsx']) {
      const src = readFileSync(resolve(import.meta.dirname, rel), 'utf8');
      expect(src).not.toContain('dangerouslySetInnerHTML');
      expect(src).not.toContain('qalart-22edwadwq134r');
      expect(src).not.toContain('qalart.quantomatter.uk');
      expect(src).not.toContain('setInterval');
    }
  });
});
