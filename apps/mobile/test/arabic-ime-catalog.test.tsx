import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  t,
  type CatalogBulkActionInput,
  type CatalogCategory,
  type CatalogItem,
  type CatalogRepository,
  type CreateCatalogCategoryInput,
  type CreateCatalogItemInput,
  type UpdateCatalogItemInput,
} from '@qalart/shared';
import { CatalogView } from '../src/components/CatalogView';
import { ImeInput, ImeTextarea } from '../src/lib/input-utils';

function createMemoryCatalogRepo(
  initialCategories: CatalogCategory[],
  initialItems: CatalogItem[],
): CatalogRepository & {
  categories: CatalogCategory[];
  items: CatalogItem[];
} {
  const categories = [...initialCategories];
  const items = [...initialItems];
  let seq = 100;

  return {
    categories,
    items,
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
      const updated: CatalogItem = {
        ...cur,
        ...patch,
        variants: patch.variants
          ? patch.variants.map((v, i) => ({ id: v.id ?? `v_${i + 1}`, label: v.label, price: v.price }))
          : cur.variants,
        stock: patch.stock !== undefined ? patch.stock : cur.stock,
        updatedAtMs: Date.now(),
      };
      items.push(updated);
      items.splice(idx, 1);
      return updated;
    },
    async deleteItem(id) {
      const idx = items.findIndex((i) => i.id === id);
      if (idx >= 0) items.splice(idx, 1);
    },
    async bulkItems(_input: CatalogBulkActionInput) {
      return { affected: 0 };
    },
    async importCsvRows() {
      return { createdCategories: 0, createdItems: 0, updatedItems: 0, skippedItems: 0 };
    },
    async mintImageUploadToken() {
      return { streamToken: 'tok_test', expiresAtMs: Date.now() + 60_000, operatorId: 'op_1' };
    },
  };
}

function fireComposingChange(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const ev = new Event('input', { bubbles: true });
  Object.defineProperty(ev, 'isComposing', { value: true });
  fireEvent.change(el, { target: { value } });
  // Ensure React receives nativeEvent.isComposing = true if a listener inspects it.
  el.dispatchEvent(ev);
}

describe('Arabic IME typing in ImeInput / ImeTextarea and CatalogView', () => {
  const seedCats: CatalogCategory[] = [
    {
      id: 'cat_1',
      operatorId: 'op_1',
      name: 'قهوة',
      sortOrder: 0,
      createdAtMs: 1,
      updatedAtMs: 1,
    },
  ];
  const seedItems: CatalogItem[] = [
    {
      id: 'item_1',
      operatorId: 'op_1',
      categoryId: 'cat_1',
      name: 'قهوة عربية',
      description: 'محمصة طازجة مع الهيل',
      price: 15,
      costPrice: null,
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
    },
  ];

  it('saves an Arabic product typed during active IME composition without compositionEnd and without spamming onEditorOpenChange', async () => {
    const repo = createMemoryCatalogRepo(seedCats, seedItems);
    const onEditorOpenChange = vi.fn();

    const { rerender } = render(
      <CatalogView
        locale="ar"
        currency="SAR"
        searchQuery=""
        catalogRepository={repo}
        onEditorOpenChange={onEditorOpenChange}
      />,
    );

    await screen.findByText('قهوة عربية');

    rerender(
      <CatalogView
        locale="ar"
        currency="SAR"
        searchQuery=""
        catalogRepository={repo}
        onEditorOpenChange={onEditorOpenChange}
        addItemRequestSeq={1}
      />,
    );

    await screen.findByTestId('catalog-item-editor');
    const callsAfterOpen = onEditorOpenChange.mock.calls.length;
    expect(onEditorOpenChange).toHaveBeenLastCalledWith(true);

    const nameInput = screen.getByLabelText(t('ar', 'catalog.namePlaceholder')) as HTMLInputElement;
    const descInput = screen.getByLabelText(t('ar', 'catalog.descPlaceholder')) as HTMLInputElement;
    const priceInput = screen.getByLabelText(t('ar', 'catalog.priceLabel')) as HTMLInputElement;

    // Simulate Android WebView Arabic IME: stays composing without compositionEnd.
    fireEvent.compositionStart(nameInput);
    fireEvent.compositionUpdate(nameInput, { target: { value: 'ش' } });
    fireEvent.compositionUpdate(nameInput, { target: { value: 'شا' } });
    fireEvent.compositionUpdate(nameInput, { target: { value: 'شاي' } });
    fireComposingChange(nameInput, 'شاي بالنعناع');

    fireEvent.compositionStart(descInput);
    fireEvent.compositionUpdate(descInput, { target: { value: 'طازج يومياً' } });

    fireEvent.change(priceInput, { target: { value: '١٢٫٥٠' } });

    // No false/true churn on every keystroke while the editor remains open.
    expect(onEditorOpenChange.mock.calls.length).toBe(callsAfterOpen);
    expect(nameInput.value).toBe('شاي بالنعناع');
    expect(descInput.value).toBe('طازج يومياً');

    // Immediately tap Add item while composition is still active (no compositionEnd).
    fireEvent.click(screen.getByRole('button', { name: t('ar', 'catalog.addItem') }));

    await waitFor(() => {
      expect(repo.items.some((i) => i.name === 'شاي بالنعناع')).toBe(true);
    });
    expect(screen.queryByText('Enter an item name.')).not.toBeInTheDocument();

    const saved = repo.items.find((i) => i.name === 'شاي بالنعناع')!;
    expect(saved.description).toBe('طازج يومياً');
    expect(saved.price).toBe(12.5);
  });

  it('submits live DOM input value even if the DOM changed without React state committing first', async () => {
    const repo = createMemoryCatalogRepo(seedCats, seedItems);
    const { rerender } = render(
      <CatalogView locale="en" currency="USD" searchQuery="" catalogRepository={repo} />,
    );
    await screen.findByText('قهوة عربية');

    rerender(
      <CatalogView
        locale="en"
        currency="USD"
        searchQuery=""
        catalogRepository={repo}
        addItemRequestSeq={1}
      />,
    );

    const nameInput = (await screen.findByLabelText('Item name')) as HTMLInputElement;
    const descInput = screen.getByLabelText(t('en', 'catalog.descPlaceholder')) as HTMLInputElement;
    const priceInput = screen.getByLabelText('Price') as HTMLInputElement;

    // Directly mutate DOM values (worst-case Android IME commit racing click).
    nameInput.value = 'كنافة نابلسية';
    descInput.value = 'بالجبنة الساخنة';
    fireEvent.change(priceInput, { target: { value: '8.00' } });

    fireEvent.click(screen.getByRole('button', { name: 'Add item' }));

    await waitFor(() => {
      expect(repo.items.some((i) => i.name === 'كنافة نابلسية')).toBe(true);
    });
    expect(screen.queryByText('Enter an item name.')).not.toBeInTheDocument();
    expect(repo.items.find((i) => i.name === 'كنافة نابلسية')?.description).toBe('بالجبنة الساخنة');
  });

  it('preserves typed Arabic text across lagged parent re-renders in ImeInput and ImeTextarea and forwards refs', () => {
    const inputRef = createRef<HTMLInputElement>();
    const textareaRef = createRef<HTMLTextAreaElement>();
    const onInputChange = vi.fn();
    const onTextareaChange = vi.fn();

    const { rerender } = render(
      <>
        <ImeInput
          ref={inputRef}
          aria-label="arabic-name"
          value=""
          onValueChange={onInputChange}
        />
        <ImeTextarea
          ref={textareaRef}
          aria-label="arabic-desc"
          value=""
          onValueChange={onTextareaChange}
        />
      </>,
    );

    const input = inputRef.current!;
    const textarea = textareaRef.current!;
    expect(input).toBe(screen.getByLabelText('arabic-name'));
    expect(textarea).toBe(screen.getByLabelText('arabic-desc'));
    expect(input.getAttribute('dir')).toBe('auto');
    expect(textarea.getAttribute('dir')).toBe('auto');

    // Type Arabic sequence quickly while parent has not yet caught up.
    fireEvent.compositionStart(input);
    fireEvent.compositionUpdate(input, { target: { value: 'ق' } });
    fireEvent.compositionUpdate(input, { target: { value: 'قه' } });
    fireEvent.compositionUpdate(input, { target: { value: 'قهو' } });
    fireEvent.compositionUpdate(input, { target: { value: 'قهوة' } });

    fireEvent.compositionStart(textarea);
    fireEvent.compositionUpdate(textarea, { target: { value: 'و' } });
    fireEvent.compositionUpdate(textarea, { target: { value: 'وصف' } });
    fireEvent.compositionUpdate(textarea, { target: { value: 'وصف طويل' } });

    // Parent echoes lagged frame 1 ('ق' / 'و')
    rerender(
      <>
        <ImeInput
          ref={inputRef}
          aria-label="arabic-name"
          value="ق"
          onValueChange={onInputChange}
        />
        <ImeTextarea
          ref={textareaRef}
          aria-label="arabic-desc"
          value="و"
          onValueChange={onTextareaChange}
        />
      </>,
    );
    expect(input.value).toBe('قهوة');
    expect(textarea.value).toBe('وصف طويل');

    // Parent skips intermediate value and echoes 'قهو' / 'وصف'
    rerender(
      <>
        <ImeInput
          ref={inputRef}
          aria-label="arabic-name"
          value="قهو"
          onValueChange={onInputChange}
        />
        <ImeTextarea
          ref={textareaRef}
          aria-label="arabic-desc"
          value="وصف"
          onValueChange={onTextareaChange}
        />
      </>,
    );
    expect(input.value).toBe('قهوة');
    expect(textarea.value).toBe('وصف طويل');

    // Parent catches up cleanly
    rerender(
      <>
        <ImeInput
          ref={inputRef}
          aria-label="arabic-name"
          value="قهوة"
          onValueChange={onInputChange}
        />
        <ImeTextarea
          ref={textareaRef}
          aria-label="arabic-desc"
          value="وصف طويل"
          onValueChange={onTextareaChange}
        />
      </>,
    );
    expect(input.value).toBe('قهوة');
    expect(textarea.value).toBe('وصف طويل');

    // Blur flushes any late uncommitted text while ending composition
    input.value = 'قهوة مختصة';
    fireEvent.blur(input);
    expect(onInputChange).toHaveBeenLastCalledWith('قهوة مختصة');
    textarea.value = 'وصف محدث';
    fireEvent.blur(textarea);
    expect(onTextareaChange).toHaveBeenLastCalledWith('وصف محدث');

    // Genuine external update overwrites the DOM cleanly
    rerender(
      <>
        <ImeInput
          ref={inputRef}
          aria-label="arabic-name"
          value="قيمة خارجية"
          onValueChange={onInputChange}
        />
        <ImeTextarea
          ref={textareaRef}
          aria-label="arabic-desc"
          value=""
          onValueChange={onTextareaChange}
        />
      </>,
    );
    expect(input.value).toBe('قيمة خارجية');
    expect(textarea.value).toBe('');
  });

  it('clears DOM inputs on Save & Add Another and restores original Arabic text on Discard', async () => {
    const user = userEvent.setup();
    const repo = createMemoryCatalogRepo(seedCats, seedItems);
    const { rerender } = render(
      <CatalogView locale="en" currency="USD" searchQuery="" catalogRepository={repo} />,
    );

    await screen.findByText('قهوة عربية');

    // Open New Item sheet and use Save & Add Another with active Arabic composition.
    rerender(
      <CatalogView
        locale="en"
        currency="USD"
        searchQuery=""
        catalogRepository={repo}
        addItemRequestSeq={1}
      />,
    );

    const nameInput = (await screen.findByLabelText('Item name')) as HTMLInputElement;
    const descInput = screen.getByLabelText(t('en', 'catalog.descPlaceholder')) as HTMLInputElement;
    const priceInput = screen.getByLabelText('Price') as HTMLInputElement;

    fireEvent.compositionStart(nameInput);
    fireEvent.compositionUpdate(nameInput, { target: { value: 'شاي كرك' } });
    fireEvent.compositionStart(descInput);
    fireEvent.compositionUpdate(descInput, { target: { value: 'بالحليب والهيل' } });
    fireEvent.change(priceInput, { target: { value: '4.50' } });

    await user.click(screen.getByRole('button', { name: 'Save & add another' }));

    await waitFor(() => {
      expect(repo.items.some((i) => i.name === 'شاي كرك')).toBe(true);
    });
    await waitFor(() => {
      expect(nameInput.value).toBe('');
      expect(descInput.value).toBe('');
    });

    // Save a second Arabic item after clearing.
    fireEvent.compositionStart(nameInput);
    fireEvent.compositionUpdate(nameInput, { target: { value: 'قهوة تركي' } });
    fireEvent.change(priceInput, { target: { value: '3.25' } });
    await user.click(screen.getByRole('button', { name: 'Add item' }));

    await waitFor(() => {
      expect(repo.items.some((i) => i.name === 'قهوة تركي')).toBe(true);
    });
    await waitFor(() => {
      expect(screen.queryByTestId('catalog-item-editor')).not.toBeInTheDocument();
    });

    // Edit existing Arabic item, type replacement text during active composition, and Discard.
    await user.click(screen.getByTestId('catalog-card-item_1'));
    const editName = (await screen.findByLabelText('Item name')) as HTMLInputElement;
    const editDesc = screen.getByLabelText(t('en', 'catalog.descPlaceholder')) as HTMLInputElement;
    expect(editName.value).toBe('قهوة عربية');
    expect(editDesc.value).toBe('محمصة طازجة مع الهيل');

    fireEvent.compositionStart(editName);
    fireEvent.compositionUpdate(editName, { target: { value: 'إسبريسو' } });
    fireEvent.compositionStart(editDesc);
    fireEvent.compositionUpdate(editDesc, { target: { value: 'دبل شوت' } });
    expect(editName.value).toBe('إسبريسو');
    expect(editDesc.value).toBe('دبل شوت');

    await user.click(screen.getByRole('button', { name: t('en', 'common.discard') }));
    await waitFor(() => {
      expect(editName.value).toBe('قهوة عربية');
      expect(editDesc.value).toBe('محمصة طازجة مع الهيل');
    });
  });

  it('supports Arabic category creation (dialog & inline) and Arabic variant labels during active IME composition', async () => {
    const user = userEvent.setup();
    const repo = createMemoryCatalogRepo(seedCats, seedItems);
    const { rerender } = render(
      <CatalogView locale="en" currency="USD" searchQuery="" catalogRepository={repo} />,
    );

    await screen.findByText('قهوة عربية');

    // 1. Standalone New Category dialog with active Arabic IME composition.
    rerender(
      <CatalogView
        locale="en"
        currency="USD"
        searchQuery=""
        catalogRepository={repo}
        addCategoryRequestSeq={1}
      />,
    );
    const dialogCatInput = (await screen.findByPlaceholderText(
      t('en', 'catalog.categoryLabel'),
    )) as HTMLInputElement;
    fireEvent.compositionStart(dialogCatInput);
    fireEvent.compositionUpdate(dialogCatInput, { target: { value: 'حلويات شرقية' } });
    await user.click(screen.getByRole('button', { name: t('en', 'catalog.addCategory') }));

    await waitFor(() => {
      expect(repo.categories.some((c) => c.name === 'حلويات شرقية')).toBe(true);
    });

    // 2. Inline category creation + Arabic item + Arabic variant label while composing.
    rerender(
      <CatalogView
        locale="en"
        currency="USD"
        searchQuery=""
        catalogRepository={repo}
        addItemRequestSeq={1}
      />,
    );
    await screen.findByTestId('catalog-item-editor');
    await user.click(screen.getByRole('button', { name: `+ ${t('en', 'catalog.newCategoryShort')}` }));

    const inlineCatInput = screen.getByLabelText(
      t('en', 'catalog.newCategoryTitle'),
    ) as HTMLInputElement;
    fireEvent.compositionStart(inlineCatInput);
    fireEvent.compositionUpdate(inlineCatInput, { target: { value: 'مشروبات ساخنة' } });
    const addButtons = screen.getAllByRole('button', { name: t('en', 'catalog.addItem') });
    await user.click(addButtons[0]!);

    await waitFor(() => {
      expect(repo.categories.some((c) => c.name === 'مشروبات ساخنة')).toBe(true);
    });

    const nameInput = screen.getByLabelText('Item name') as HTMLInputElement;
    const priceInput = screen.getByLabelText('Price') as HTMLInputElement;
    fireEvent.compositionStart(nameInput);
    fireEvent.compositionUpdate(nameInput, { target: { value: 'سحلب بالمكسرات' } });
    fireEvent.change(priceInput, { target: { value: '١٨' } });

    // Variants section is directly visible in v3 SC.edit (no accordion toggle).
    await user.click(screen.getByRole('button', { name: /Add variant/i }));

    const variantLabelInput = screen.getByPlaceholderText(
      t('en', 'catalog.variantNamePlaceholder'),
    ) as HTMLInputElement;
    const variantPriceInput = screen.getByPlaceholderText(
      t('en', 'catalog.variantPriceDefault'),
    ) as HTMLInputElement;
    fireEvent.compositionStart(variantLabelInput);
    fireEvent.compositionUpdate(variantLabelInput, { target: { value: 'حجم كبير' } });
    fireEvent.change(variantPriceInput, { target: { value: '٢٤' } });

    const submitButtons = screen.getAllByRole('button', { name: t('en', 'catalog.addItem') });
    await user.click(submitButtons[submitButtons.length - 1]!);

    await waitFor(() => {
      expect(repo.items.some((i) => i.name === 'سحلب بالمكسرات')).toBe(true);
    });
    const created = repo.items.find((i) => i.name === 'سحلب بالمكسرات')!;
    const hotDrinks = repo.categories.find((c) => c.name === 'مشروبات ساخنة')!;
    expect(created.categoryId).toBe(hotDrinks.id);
    expect(created.price).toBe(18);
    expect(created.variants).toHaveLength(1);
    expect(created.variants[0]?.label).toBe('حجم كبير');
    expect(created.variants[0]?.price).toBe(24);
  });
});
