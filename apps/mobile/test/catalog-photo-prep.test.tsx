import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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
import {
  ITEM_LOOK_STORAGE_KEY,
  LIBRARY_ENTRIES,
  buildItemLookKey,
} from '@/v3/look';

const mocks = vi.hoisted(() => ({
  preparePhotoSource: vi.fn(),
  normalizeSubjectCutout: vi.fn(),
  segmentSubjectCutout: vi.fn(),
  subscribeCutoutModuleState: vi.fn(),
}));

vi.mock('@/lib/product-photo', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/product-photo')>();
  return {
    ...actual,
    preparePhotoSource: (...args: unknown[]) => mocks.preparePhotoSource(...args),
    normalizeSubjectCutout: (...args: unknown[]) => mocks.normalizeSubjectCutout(...args),
  };
});

vi.mock('@/lib/subject-cutout', () => ({
  segmentSubjectCutout: (...args: unknown[]) => mocks.segmentSubjectCutout(...args),
  subscribeCutoutModuleState: (...args: unknown[]) => mocks.subscribeCutoutModuleState(...args),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const PREPARED_BLOB = new Blob(['prepared'], { type: 'image/webp' });
const SOURCE_DATA_URL = 'data:image/jpeg;base64,SOURCE';
const PREPARED_DATA_URL = 'data:image/webp;base64,PREPARED';
const FILE_A = new File(['raw-a'], 'a.jpg', { type: 'image/jpeg' });
const FILE_B = new File(['raw-b'], 'b.jpg', { type: 'image/jpeg' });

function sourceResult() {
  return {
    dataUrl: SOURCE_DATA_URL,
    workingWidth: 1024,
    workingHeight: 1024,
    sourceWidth: 1024,
    sourceHeight: 1024,
    sourceLongest: 1024,
  };
}

function normalizedResult(overrides: Record<string, unknown> = {}) {
  return {
    dataUrl: PREPARED_DATA_URL,
    blob: PREPARED_BLOB,
    mime: 'image/webp',
    frame: { canvasWidth: 1024, canvasHeight: 1024, width: 1004, height: 1004 },
    subjectBounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 },
    subjectSourceLongestPx: 800,
    tooSmall: false,
    ...overrides,
  };
}

function createMemoryCatalogRepo(
  initialCategories: CatalogCategory[],
  initialItems: CatalogItem[],
) {
  const categories = [...initialCategories];
  const items = [...initialItems];
  const uploads: Array<Blob | File> = [];
  const deletes: string[] = [];
  let seq = 10;
  let uploadSeq = 0;

  const repo: CatalogRepository = {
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
    async importCsvRows(rows: CatalogCsvRow[], duplicatePolicy: CatalogDuplicatePolicy) {
      void rows;
      void duplicatePolicy;
      return { createdCategories: 0, createdItems: 0, updatedItems: 0, skippedItems: 0 };
    },
    async mintImageUploadToken() {
      return { streamToken: 'tok_test', expiresAtMs: Date.now() + 60_000, operatorId: 'op_1' };
    },
    async uploadImage(this: unknown, file: Blob | File) {
      // The real adapter is a class: a detached call loses its address and token.
      if (this !== repo) throw new Error('uploadImage called without its repository');
      uploads.push(file);
      const id = `u${++uploadSeq}`;
      return { id, path: `/v1/images/op_1/${id}` };
    },
    async deleteImage(imagePath: string) {
      deletes.push(imagePath);
    },
  };

  return { repo, categories, items, uploads, deletes };
}

const seedCats: CatalogCategory[] = [
  { id: 'cat_1', operatorId: 'op_1', name: 'Coffee', sortOrder: 0, createdAtMs: 1, updatedAtMs: 1 },
];

function seedItem(overrides: Partial<CatalogItem> = {}): CatalogItem {
  return {
    id: 'item_1',
    operatorId: 'op_1',
    categoryId: 'cat_1',
    name: 'Espresso',
    description: 'Double shot',
    price: 3.5,
    costPrice: 1.0,
    trackStock: false,
    stock: null,
    lowStockThreshold: null,
    isAvailable: true,
    variants: [],
    imagePath: null,
    foodArt: 'coffee_cup',
    sortOrder: 0,
    createdAtMs: 1,
    updatedAtMs: 1,
    ...overrides,
  };
}

function renderCatalog(
  repo: CatalogRepository,
  options: { items?: CatalogItem[]; addItemRequestSeq?: number } = {},
) {
  return render(
    <CatalogView
      locale="en"
      currency="USD"
      searchQuery=""
      specialty="cafe_bakery"
      catalogRepository={repo}
      initialCatalog={{ categories: seedCats, items: options.items ?? [] }}
      addItemRequestSeq={options.addItemRequestSeq ?? 0}
    />,
  );
}

async function openNewItemEditor(user: ReturnType<typeof userEvent.setup>, repo: CatalogRepository) {
  renderCatalog(repo, { items: [], addItemRequestSeq: 1 });
  await screen.findByTestId('catalog-item-editor');
  await user.type(screen.getByLabelText('Item name'), 'Croissant');
  await user.type(screen.getByLabelText('Price'), '4.50');
}

async function openPickerAndPick(
  user: ReturnType<typeof userEvent.setup>,
  file: File = FILE_A,
) {
  await user.click(screen.getByTestId('editor-photo-picker-btn'));
  await user.click(await screen.findByRole('button', { name: 'Take a photo' }));
  const input = await screen.findByTestId('v3-picker-file-input');
  fireEvent.change(input, { target: { files: [file] } });
}

beforeEach(() => {
  window.localStorage.clear();
  mocks.preparePhotoSource.mockReset();
  mocks.normalizeSubjectCutout.mockReset();
  mocks.segmentSubjectCutout.mockReset();
  mocks.subscribeCutoutModuleState.mockReset();
  mocks.preparePhotoSource.mockResolvedValue(sourceResult());
  mocks.segmentSubjectCutout.mockResolvedValue({
    ok: true,
    cutoutDataUrl: 'data:image/png;base64,CUT',
    colorKey: 'c',
    avgRgb: [80, 120, 90],
  });
  mocks.normalizeSubjectCutout.mockResolvedValue(normalizedResult());
  mocks.subscribeCutoutModuleState.mockResolvedValue(() => {});
});

describe('CatalogView on-device photo preparation', () => {
  it('uploads the prepared blob and saves the prepared look key', async () => {
    const user = userEvent.setup();
    const { repo, items, uploads } = createMemoryCatalogRepo(seedCats, []);
    await openNewItemEditor(user, repo);
    await openPickerAndPick(user);

    await waitFor(() => expect(uploads).toHaveLength(1));
    expect(uploads[0]).toBe(PREPARED_BLOB);
    expect(mocks.normalizeSubjectCutout).toHaveBeenCalledWith('data:image/png;base64,CUT', {
      sourceLongest: 1024,
      preparedLongest: 1024,
    });

    await waitFor(() => expect(screen.getByTestId('v3-cutout-compare')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Without background' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.click(screen.getByRole('button', { name: 'Use this' }));
    await user.click(screen.getByRole('button', { name: 'Add item' }));
    await waitFor(() => expect(items).toHaveLength(1));

    const saved = items[0]!;
    expect(saved.imagePath).toBe('/v1/images/op_1/u1');
    expect(saved.foodArt).toBe(buildItemLookKey({ colorKey: 'c', prepared: true, libId: null }));

    const card = screen.getByTestId(`catalog-card-${saved.id}`);
    const cardImg = card.querySelector('img')!;
    expect(cardImg).toHaveClass('cut');
    expect(cardImg).not.toHaveClass('v3-own-crop');
    expect(card).toHaveClass('k-c');
  });

  it('uploads the original photo when the cutout fails and keeps it framed', async () => {
    const user = userEvent.setup();
    mocks.segmentSubjectCutout.mockResolvedValue({ ok: false, reason: 'no_play_services' });
    const { repo, items, uploads } = createMemoryCatalogRepo(seedCats, []);
    await openNewItemEditor(user, repo);
    await openPickerAndPick(user);

    await waitFor(() => expect(uploads).toHaveLength(1));
    expect(uploads[0]).toBe(FILE_A);
    expect(mocks.normalizeSubjectCutout).not.toHaveBeenCalled();
    expect(
      screen.getByText('Your photo is shown in a clean rounded frame on the selected card colour.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Without background' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Use this' }));
    await user.click(screen.getByRole('button', { name: 'Add item' }));
    await waitFor(() => expect(items).toHaveLength(1));

    const saved = items[0]!;
    expect(saved.imagePath).toBe('/v1/images/op_1/u1');
    expect(saved.foodArt).toBe(buildItemLookKey({ colorKey: null, prepared: false, libId: null }));
    expect(saved.foodArt).toContain('_n_');

    const cardImg = screen.getByTestId(`catalog-card-${saved.id}`).querySelector('img')!;
    expect(cardImg).toHaveClass('cut');
    expect(cardImg).toHaveClass('v3-own-crop');
  });

  it('uploads the chosen variant on switch and deletes earlier unsaved uploads', async () => {
    const user = userEvent.setup();
    const { repo, items, uploads, deletes } = createMemoryCatalogRepo(seedCats, []);
    await openNewItemEditor(user, repo);
    await openPickerAndPick(user);

    await waitFor(() => expect(uploads).toHaveLength(1));
    expect(uploads[0]).toBe(PREPARED_BLOB);
    await waitFor(() => expect(screen.getByTestId('v3-cutout-compare')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Original photo' }));
    await waitFor(() => expect(uploads).toHaveLength(2));
    expect(uploads[1]).toBe(FILE_A);
    await waitFor(() => expect(deletes).toContain('/v1/images/op_1/u1'));
    await waitFor(() =>
      expect(screen.queryByTestId('v3-cutout-compare')).not.toBeInTheDocument(),
    );
    expect(screen.getByAltText('Croissant')).toHaveClass('v3-own-crop');

    await user.click(screen.getByRole('button', { name: 'Without background' }));
    await waitFor(() => expect(uploads).toHaveLength(3));
    expect(uploads[2]).toBe(PREPARED_BLOB);
    await waitFor(() => expect(deletes).toContain('/v1/images/op_1/u2'));
    await waitFor(() => expect(screen.getByTestId('v3-cutout-compare')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Use this' }));
    await user.click(screen.getByRole('button', { name: 'Add item' }));
    await waitFor(() => expect(items).toHaveLength(1));
    expect(items[0]!.imagePath).toBe('/v1/images/op_1/u3');
    expect(items[0]!.foodArt).toBe(buildItemLookKey({ colorKey: 'c', prepared: true, libId: null }));
    expect(deletes).toEqual(['/v1/images/op_1/u1', '/v1/images/op_1/u2']);
  });

  it('ignores a late normalize from an older pick', async () => {
    const user = userEvent.setup();
    const firstNormalize = deferred<ReturnType<typeof normalizedResult>>();
    mocks.normalizeSubjectCutout
      .mockReturnValueOnce(firstNormalize.promise)
      .mockResolvedValue(normalizedResult({ dataUrl: 'data:image/webp;base64,SECOND' }));
    const { repo, items, uploads } = createMemoryCatalogRepo(seedCats, []);
    await openNewItemEditor(user, repo);
    await openPickerAndPick(user, FILE_A);

    await waitFor(() => expect(mocks.normalizeSubjectCutout).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByTestId('v3-picker-file-input'), {
      target: { files: [FILE_B] },
    });
    await waitFor(() => expect(uploads).toHaveLength(1));
    expect(uploads[0]).toBe(PREPARED_BLOB);

    await act(async () => {
      firstNormalize.resolve(normalizedResult({ dataUrl: 'data:image/webp;base64,FIRST' }));
    });
    await waitFor(() => expect(screen.getByTestId('v3-cutout-compare')).toBeInTheDocument());
    expect(screen.getByAltText('After')).toHaveAttribute('src', 'data:image/webp;base64,SECOND');
    expect(uploads).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Use this' }));
    await user.click(screen.getByRole('button', { name: 'Add item' }));
    await waitFor(() => expect(items).toHaveLength(1));
    expect(items[0]!.imagePath).toBe('/v1/images/op_1/u1');
    expect(items[0]!.foodArt).toBe(buildItemLookKey({ colorKey: 'c', prepared: true, libId: null }));
  });

  it('deletes a stale upload that resolves after a newer pick', async () => {
    const user = userEvent.setup();
    const { repo, items, uploads, deletes } = createMemoryCatalogRepo(seedCats, []);
    const firstUpload = deferred<{ id: string; path: string }>();
    let call = 0;
    repo.uploadImage = async (payload) => {
      uploads.push(payload);
      call += 1;
      if (call === 1) return firstUpload.promise;
      return { id: 'u_new', path: '/v1/images/op_1/u_new' };
    };
    await openNewItemEditor(user, repo);
    await openPickerAndPick(user, FILE_A);
    await waitFor(() => expect(screen.getByTestId('v3-cutout-compare')).toBeInTheDocument());
    await waitFor(() => expect(uploads).toHaveLength(1));

    fireEvent.change(screen.getByTestId('v3-picker-file-input'), {
      target: { files: [FILE_B] },
    });
    await waitFor(() => expect(uploads).toHaveLength(2));
    await waitFor(() => expect(screen.getByTestId('v3-cutout-compare')).toBeInTheDocument());

    await act(async () => {
      firstUpload.resolve({ id: 'u_old', path: '/v1/images/op_1/u_old' });
    });
    await waitFor(() => expect(deletes).toContain('/v1/images/op_1/u_old'));

    await user.click(screen.getByRole('button', { name: 'Use this' }));
    await user.click(screen.getByRole('button', { name: 'Add item' }));
    await waitFor(() => expect(items).toHaveLength(1));
    expect(items[0]!.imagePath).toBe('/v1/images/op_1/u_new');
  });

  it('blocks saving while preparing or uploading and shows the downloading wait', async () => {
    const user = userEvent.setup();
    const segment = deferred<{
      ok: true;
      cutoutDataUrl: string;
      colorKey: 'c';
      avgRgb: number[];
    }>();
    const upload = deferred<{ id: string; path: string }>();
    mocks.segmentSubjectCutout.mockReturnValue(segment.promise);
    let resolveSubscriber: ((state: 'downloading' | 'ready' | 'failed') => void) | null = null;
    mocks.subscribeCutoutModuleState.mockImplementation(async (cb: (state: string) => void) => {
      resolveSubscriber = cb as typeof resolveSubscriber;
      return () => {};
    });
    const { repo, items } = createMemoryCatalogRepo(seedCats, []);
    repo.uploadImage = async () => upload.promise;
    await openNewItemEditor(user, repo);
    await openPickerAndPick(user);

    await waitFor(() => expect(mocks.subscribeCutoutModuleState).toHaveBeenCalledTimes(1));
    const addButton = screen.getByRole('button', { name: 'Add item' });
    expect(addButton).toBeDisabled();
    expect(screen.getByText('Cutting out background on this device…')).toBeInTheDocument();

    act(() => {
      resolveSubscriber?.('downloading');
    });
    expect(
      screen.getByText('Downloading on-device cutout tool — kept in a rounded crop for now.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Cutting out background on this device…')).toBeInTheDocument();
    expect(addButton).toBeDisabled();

    await act(async () => {
      segment.resolve({
        ok: true,
        cutoutDataUrl: 'data:image/png;base64,CUT',
        colorKey: 'c',
        avgRgb: [1, 2, 3],
      });
    });
    await waitFor(() => expect(screen.getByTestId('v3-cutout-compare')).toBeInTheDocument());
    expect(
      screen.queryByText('Downloading on-device cutout tool — kept in a rounded crop for now.'),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add item' })).toBeDisabled();

    await act(async () => {
      upload.resolve({ id: 'u1', path: '/v1/images/op_1/u1' });
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add item' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Add item' }));
    await waitFor(() => expect(items).toHaveLength(1));
  });

  it('drops the picked photo when its upload fails, so nothing unsaved looks chosen', async () => {
    const user = userEvent.setup();
    const { repo } = createMemoryCatalogRepo(seedCats, []);
    repo.uploadImage = async () => {
      throw new Error('offline');
    };
    await openNewItemEditor(user, repo);
    await openPickerAndPick(user);
    await waitFor(() => expect(screen.getByText('offline')).toBeInTheDocument());
    expect(screen.queryByTestId('v3-cutout-compare')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add item' })).toBeEnabled();
  });

  it('goes on with the original photo when the cut-out tool never answers', async () => {
    const user = userEvent.setup();
    const { repo, uploads } = createMemoryCatalogRepo(seedCats, []);
    mocks.segmentSubjectCutout.mockReturnValue(new Promise(() => {}));
    await openNewItemEditor(user, repo);
    const realSetTimeout = globalThis.setTimeout;
    const spy = vi
      .spyOn(globalThis, 'setTimeout')
      .mockImplementation(((fn: () => void, ms?: number) =>
        realSetTimeout(fn, ms === 45_000 ? 0 : ms)) as typeof setTimeout);
    await openPickerAndPick(user);
    await waitFor(() => expect(uploads).toEqual([FILE_A]));
    spy.mockRestore();
  });

  it('warns about a small product without blocking the save', async () => {
    const user = userEvent.setup();
    mocks.normalizeSubjectCutout.mockResolvedValue(normalizedResult({ tooSmall: true }));
    const { repo, items, uploads } = createMemoryCatalogRepo(seedCats, []);
    await openNewItemEditor(user, repo);
    await openPickerAndPick(user);

    await waitFor(() => expect(uploads).toHaveLength(1));
    await waitFor(() =>
      expect(
        screen.getByText('This photo is small — it may look blurry.'),
      ).toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: 'Another photo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Choose from library' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Use this' }));
    await user.click(screen.getByRole('button', { name: 'Add item' }));
    await waitFor(() => expect(items).toHaveLength(1));
    expect(items[0]!.foodArt).toBe(buildItemLookKey({ colorKey: 'c', prepared: true, libId: null }));
  });

  it('resets the prepared mark when the photo is removed', async () => {
    const user = userEvent.setup();
    const { repo, items, uploads, deletes } = createMemoryCatalogRepo(seedCats, []);
    await openNewItemEditor(user, repo);
    await openPickerAndPick(user);
    await waitFor(() => expect(uploads).toHaveLength(1));
    await waitFor(() => expect(screen.getByTestId('v3-cutout-compare')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Remove photo' }));
    await waitFor(() => expect(deletes).toContain('/v1/images/op_1/u1'));
    expect(screen.queryByTestId('v3-cutout-compare')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Use this' }));
    await user.click(screen.getByRole('button', { name: 'Add item' }));
    await waitFor(() => expect(items).toHaveLength(1));
    expect(items[0]!.imagePath).toBeNull();
    expect(items[0]!.foodArt).toBe(buildItemLookKey({ colorKey: 'c', prepared: false, libId: null }));
  });

  it('deletes an unsaved upload when the editor is closed and discarded', async () => {
    const user = userEvent.setup();
    const { repo, uploads, deletes } = createMemoryCatalogRepo(seedCats, []);
    await openNewItemEditor(user, repo);
    await openPickerAndPick(user);
    await waitFor(() => expect(uploads).toHaveLength(1));
    await waitFor(() => expect(screen.getByTestId('v3-cutout-compare')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Use this' }));
    await user.click(screen.getByRole('button', { name: 'Back' }));
    const discardButtons = await screen.findAllByRole('button', { name: 'Discard' });
    await user.click(discardButtons[discardButtons.length - 1]!);
    await waitFor(() => expect(deletes).toContain('/v1/images/op_1/u1'));
    expect(screen.queryByTestId('catalog-item-editor')).not.toBeInTheDocument();
  });

  it('reads the saved key back on reopen without re-cutting out', async () => {
    const user = userEvent.setup();
    const { repo, items, uploads } = createMemoryCatalogRepo(seedCats, []);
    await openNewItemEditor(user, repo);
    await openPickerAndPick(user);
    await waitFor(() => expect(uploads).toHaveLength(1));
    await waitFor(() => expect(screen.getByTestId('v3-cutout-compare')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Use this' }));
    await user.click(screen.getByRole('button', { name: 'Add item' }));
    await waitFor(() => expect(items).toHaveLength(1));
    const saved = items[0]!;

    mocks.segmentSubjectCutout.mockClear();
    mocks.normalizeSubjectCutout.mockClear();
    mocks.preparePhotoSource.mockClear();
    cleanup();

    const fresh = createMemoryCatalogRepo(seedCats, [saved]);
    const view = renderCatalog(fresh.repo, { items: [saved] });
    await waitFor(() => expect(screen.getByTestId(`catalog-card-${saved.id}`)).toBeInTheDocument());
    const card = screen.getByTestId(`catalog-card-${saved.id}`);
    expect(card).toHaveClass('k-c');
    expect(card.querySelector('img')).not.toHaveClass('v3-own-crop');

    await user.click(card);
    await screen.findByTestId('catalog-item-editor');
    expect(screen.getByTestId('catalog-item-editor').querySelector('.edv')).toHaveClass('k-c');
    await user.click(screen.getByTestId('editor-photo-picker-btn'));
    await screen.findByTestId('v3-picture-picker');
    await user.click(screen.getByRole('button', { name: 'Take a photo' }));
    const pickerImg = screen.getByAltText('Croissant');
    expect(pickerImg).not.toHaveClass('v3-own-crop');
    expect(mocks.segmentSubjectCutout).not.toHaveBeenCalled();
    expect(mocks.normalizeSubjectCutout).not.toHaveBeenCalled();
    expect(mocks.preparePhotoSource).not.toHaveBeenCalled();
    view.unmount();
  });

  it('keeps an old item look from the device override when its price is edited', async () => {
    const user = userEvent.setup();
    const lib = LIBRARY_ENTRIES.find((entry) => entry.business === 'cafe')!;
    window.localStorage.setItem(
      ITEM_LOOK_STORAGE_KEY,
      JSON.stringify({ item_1: { libId: lib.id, colorKey: 'f' } }),
    );
    const item = seedItem();
    const { repo, items } = createMemoryCatalogRepo(seedCats, [item]);
    renderCatalog(repo, { items: [item] });
    const card = await screen.findByTestId('catalog-card-item_1');
    expect(card).toHaveClass('k-f');
    expect(card.querySelector('img')).toHaveAttribute('src', lib.cutout);

    await user.click(card);
    await screen.findByTestId('catalog-item-editor');
    const price = screen.getByLabelText('Price');
    await user.clear(price);
    await user.type(price, '4.00');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(items[0]!.price).toBe(4));
    expect(items[0]!.foodArt).toBe(
      buildItemLookKey({ colorKey: 'f', prepared: false, libId: lib.id }),
    );
    const savedCard = screen.getByTestId('catalog-card-item_1');
    expect(savedCard).toHaveClass('k-f');
    expect(savedCard.querySelector('img')).toHaveAttribute('src', lib.cutout);
  });

  it('keeps an old item without a key on its same picture when the price is edited', async () => {
    const user = userEvent.setup();
    const item = seedItem();
    const { repo, items } = createMemoryCatalogRepo(seedCats, [item]);
    renderCatalog(repo, { items: [item] });
    const card = await screen.findByTestId('catalog-card-item_1');
    const beforeSrc = card.querySelector('img')!.getAttribute('src');

    await user.click(card);
    await screen.findByTestId('catalog-item-editor');
    const price = screen.getByLabelText('Price');
    await user.clear(price);
    await user.type(price, '4.25');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(items[0]!.price).toBe(4.25));
    expect(items[0]!.foodArt).toBe('v3_x_n_x');
    const savedCard = screen.getByTestId('catalog-card-item_1');
    expect(savedCard.querySelector('img')).toHaveAttribute('src', beforeSrc);
  });

  it('lets the saved key win over a contradicting per-device override', async () => {
    const lib = LIBRARY_ENTRIES.find((entry) => entry.business === 'cafe')!;
    const item = seedItem({
      imagePath: '/v1/images/op_1/abc',
      foodArt: buildItemLookKey({ colorKey: 'c', prepared: true, libId: null }),
    });
    window.localStorage.setItem(
      ITEM_LOOK_STORAGE_KEY,
      JSON.stringify({ item_1: { libId: lib.id, colorKey: 'f' } }),
    );
    const { repo } = createMemoryCatalogRepo(seedCats, [item]);
    renderCatalog(repo, { items: [item] });
    const card = await screen.findByTestId('catalog-card-item_1');
    expect(card).toHaveClass('k-c');
    expect(card.querySelector('img')).toHaveClass('cut');
    expect(card.querySelector('img')).not.toHaveClass('v3-own-crop');
  });

  it('replaces the prepared photo with a library picture and clears prepared on save', async () => {
    const user = userEvent.setup();
    const { repo, items, uploads, deletes } = createMemoryCatalogRepo(seedCats, []);
    await openNewItemEditor(user, repo);
    await openPickerAndPick(user);
    await waitFor(() => expect(uploads).toHaveLength(1));
    await waitFor(() => expect(screen.getByTestId('v3-cutout-compare')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'From the Qalart library' }));
    const firstLibButton = screen
      .getByRole('group', { name: 'From the Qalart library' })
      .querySelector('button')!;
    await user.click(firstLibButton);
    await waitFor(() => expect(deletes).toContain('/v1/images/op_1/u1'));

    await user.click(screen.getByRole('button', { name: 'Use this' }));
    await user.click(screen.getByRole('button', { name: 'Add item' }));
    await waitFor(() => expect(items).toHaveLength(1));
    expect(items[0]!.imagePath).toBeNull();
    expect(items[0]!.foodArt).toMatch(/^v3_[a-gx]_n_/);
  });
});
