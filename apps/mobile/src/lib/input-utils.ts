'use client';

import type { CurrencyCode, LocaleCode } from '@qalart/shared';
import {
  createElement,
  forwardRef,
  useCallback,
  useEffect,
  useRef,
  type ChangeEvent,
  type CompositionEvent,
  type FocusEvent,
  type ForwardedRef,
  type InputHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';

const ARABIC_INDIC_DIGIT_MAP: Record<string, string> = {
  '\u0660': '0',
  '\u0661': '1',
  '\u0662': '2',
  '\u0663': '3',
  '\u0664': '4',
  '\u0665': '5',
  '\u0666': '6',
  '\u0667': '7',
  '\u0668': '8',
  '\u0669': '9',
  '\u06F0': '0',
  '\u06F1': '1',
  '\u06F2': '2',
  '\u06F3': '3',
  '\u06F4': '4',
  '\u06F5': '5',
  '\u06F6': '6',
  '\u06F7': '7',
  '\u06F8': '8',
  '\u06F9': '9',
};

/**
 * Currencies conventionally displayed without fractional digits so compact
 * mobile cards don't waste horizontal space on `.00`.
 */
export const ZERO_DECIMAL_CURRENCIES: ReadonlySet<CurrencyCode> = new Set<CurrencyCode>([
  'JPY',
  'KRW',
  'VND',
  'IDR',
  'IQD',
  'LBP',
  'SYP',
]);

/**
 * Normalizes Arabic-Indic (`٠-٩`), Eastern Arabic/Persian (`۰-۹`) digits and
 * localized decimal/thousands separators into a clean ASCII numeric string.
 */
export function normalizeLocalizedNumber(
  raw: string,
  opts?: { allowDecimal?: boolean },
): string {
  const allowDecimal = opts?.allowDecimal !== false;
  let mapped = '';
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]!;
    if (ARABIC_INDIC_DIGIT_MAP[ch] !== undefined) {
      mapped += ARABIC_INDIC_DIGIT_MAP[ch];
    } else if (ch === '\u066B') {
      // Arabic decimal separator ٫
      if (allowDecimal) mapped += '.';
    } else if (ch === '\u066C' || ch === ' ' || ch === '\u00A0' || ch === '\u2009' || ch === '\u202F') {
      // Thousands separators and whitespace
      continue;
    } else {
      mapped += ch;
    }
  }

  if (!allowDecimal) {
    return mapped.replace(/[^\d]/g, '');
  }

  // If both comma and dot appear, treat commas as thousands separators.
  // Otherwise treat comma as a decimal separator (common in FR/DE/ES/TR/AR).
  if (mapped.includes(',') && mapped.includes('.')) {
    mapped = mapped.replace(/,/g, '');
  } else if (mapped.includes(',')) {
    mapped = mapped.replace(/,/g, '.');
  }

  // Keep only digits and at most one decimal point.
  let out = '';
  let seenDot = false;
  for (let i = 0; i < mapped.length; i += 1) {
    const ch = mapped[i]!;
    if (ch >= '0' && ch <= '9') {
      out += ch;
    } else if (ch === '.' && !seenDot) {
      seenDot = true;
      out += '.';
    }
  }
  return out;
}

export function parseLocalizedNumber(raw: string): number {
  const normalized = normalizeLocalizedNumber(raw, { allowDecimal: true });
  if (!normalized || normalized === '.') return Number.NaN;
  return Number(normalized);
}

export function parseLocalizedInt(raw: string): number {
  const normalized = normalizeLocalizedNumber(raw, { allowDecimal: false });
  if (!normalized) return Number.NaN;
  return Number.parseInt(normalized, 10);
}

/**
 * Formats a major-unit monetary value using Latin digits and compact decimals
 * for zero-decimal currencies (`JPY`, `KRW`, `VND`, `IDR`, `IQD`, `LBP`, `SYP`).
 */
export function formatCatalogMoney(
  amount: number,
  currency: CurrencyCode,
  locale: LocaleCode = 'en',
): string {
  const isZero = ZERO_DECIMAL_CURRENCIES.has(currency);
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const intlLocale = locale === 'ar' ? 'en-US' : `${locale}-u-nu-latn`;
  try {
    return new Intl.NumberFormat(intlLocale, {
      style: 'currency',
      currency,
      numberingSystem: 'latn',
      ...(isZero
        ? { minimumFractionDigits: 0, maximumFractionDigits: 0 }
        : { maximumFractionDigits: 2 }),
    }).format(safeAmount);
  } catch {
    return isZero
      ? `${currency} ${Math.round(safeAmount).toLocaleString('en-US')}`
      : `${currency} ${safeAmount.toFixed(2)}`;
  }
}

export function priceFontScaleClass(formatted: string): '' | 'is-long' | 'is-xlong' {
  const len = formatted.length;
  if (len >= 13) return 'is-xlong';
  if (len >= 10) return 'is-long';
  return '';
}

export function formatShortDeviceTag(
  deviceId: string | null | undefined,
  deviceTag?: string | null,
): string {
  const trimmedTag = deviceTag?.trim();
  if (trimmedTag) return trimmedTag;
  const cleanId = (deviceId ?? '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (!cleanId) return '••••';
  return `••••${cleanId.slice(-4)}`;
}

const MAX_PENDING_EMITS = 50;

function assignRef<T>(ref: ForwardedRef<T>, value: T | null): void {
  if (typeof ref === 'function') {
    ref(value);
  } else if (ref) {
    ref.current = value;
  }
}

export interface ImeInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value'> {
  value?: string;
  onValueChange?: (value: string) => void;
}

/**
 * IME-safe DOM-owned `<input>` for Arabic cursive, CJK, and multilingual keyboards
 * (especially Android WebView Gboard / Samsung Keyboard). Never writes React's `value`
 * prop back to the DOM during typing or active composition; emits updates immediately
 * while ignoring echoed `value` props and applying only genuine external updates.
 */
export const ImeInput = forwardRef<HTMLInputElement, ImeInputProps>(function ImeInput(
  {
    value,
    defaultValue,
    onValueChange,
    onChange,
    onCompositionStart,
    onCompositionUpdate,
    onCompositionEnd,
    onBlur,
    dir,
    ...rest
  },
  ref,
) {
  const elRef = useRef<HTMLInputElement | null>(null);
  const initialDefaultValueRef = useRef<
    string | number | readonly string[] | undefined
  >(value !== undefined ? value : (defaultValue ?? ''));
  const prevValuePropRef = useRef<string | undefined>(value);
  const pendingEmitsRef = useRef<string[]>([]);
  const lastEmittedRef = useRef<string>(
    value ?? (defaultValue !== undefined ? String(defaultValue) : ''),
  );
  const composingRef = useRef(false);

  const setMergedRef = useCallback(
    (node: HTMLInputElement | null) => {
      elRef.current = node;
      assignRef(ref, node);
    },
    [ref],
  );

  const emitIfChanged = (next: string) => {
    if (next === lastEmittedRef.current) return;
    lastEmittedRef.current = next;
    if (value !== undefined) {
      pendingEmitsRef.current.push(next);
      if (pendingEmitsRef.current.length > MAX_PENDING_EMITS) {
        pendingEmitsRef.current.splice(
          0,
          pendingEmitsRef.current.length - MAX_PENDING_EMITS,
        );
      }
    }
    onValueChange?.(next);
  };

  useEffect(() => {
    if (value === undefined || value === prevValuePropRef.current) {
      return;
    }
    prevValuePropRef.current = value;
    const idx = pendingEmitsRef.current.indexOf(value);
    if (idx !== -1) {
      pendingEmitsRef.current.splice(0, idx + 1);
      return;
    }
    pendingEmitsRef.current.length = 0;
    composingRef.current = false;
    lastEmittedRef.current = value;
    const el = elRef.current;
    if (el && el.value !== value) {
      el.value = value;
    }
  }, [value]);

  const handleCompositionStart = (e: CompositionEvent<HTMLInputElement>) => {
    composingRef.current = true;
    onCompositionStart?.(e);
  };

  const handleCompositionUpdate = (e: CompositionEvent<HTMLInputElement>) => {
    emitIfChanged(e.currentTarget.value);
    onCompositionUpdate?.(e);
  };

  const handleCompositionEnd = (e: CompositionEvent<HTMLInputElement>) => {
    composingRef.current = false;
    emitIfChanged(e.currentTarget.value);
    onCompositionEnd?.(e);
  };

  const handleBlur = (e: FocusEvent<HTMLInputElement>) => {
    composingRef.current = false;
    emitIfChanged(e.currentTarget.value);
    onBlur?.(e);
  };

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    emitIfChanged(e.currentTarget.value);
    onChange?.(e);
  };

  return createElement('input', {
    ...rest,
    ref: setMergedRef,
    dir: dir ?? 'auto',
    defaultValue: initialDefaultValueRef.current,
    onCompositionStart: handleCompositionStart,
    onCompositionUpdate: handleCompositionUpdate,
    onCompositionEnd: handleCompositionEnd,
    onBlur: handleBlur,
    onChange: handleChange,
  });
});

export interface ImeTextareaProps
  extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value'> {
  value?: string;
  onValueChange?: (value: string) => void;
}

/**
 * IME-safe DOM-owned `<textarea>` matching `ImeInput` semantics.
 */
export const ImeTextarea = forwardRef<HTMLTextAreaElement, ImeTextareaProps>(
  function ImeTextarea(
    {
      value,
      defaultValue,
      onValueChange,
      onChange,
      onCompositionStart,
      onCompositionUpdate,
      onCompositionEnd,
      onBlur,
      dir,
      ...rest
    },
    ref,
  ) {
    const elRef = useRef<HTMLTextAreaElement | null>(null);
    const initialDefaultValueRef = useRef<
      string | number | readonly string[] | undefined
    >(value !== undefined ? value : (defaultValue ?? ''));
    const prevValuePropRef = useRef<string | undefined>(value);
    const pendingEmitsRef = useRef<string[]>([]);
    const lastEmittedRef = useRef<string>(
      value ?? (defaultValue !== undefined ? String(defaultValue) : ''),
    );
    const composingRef = useRef(false);

    const setMergedRef = useCallback(
      (node: HTMLTextAreaElement | null) => {
        elRef.current = node;
        assignRef(ref, node);
      },
      [ref],
    );

    const emitIfChanged = (next: string) => {
      if (next === lastEmittedRef.current) return;
      lastEmittedRef.current = next;
      if (value !== undefined) {
        pendingEmitsRef.current.push(next);
        if (pendingEmitsRef.current.length > MAX_PENDING_EMITS) {
          pendingEmitsRef.current.splice(
            0,
            pendingEmitsRef.current.length - MAX_PENDING_EMITS,
          );
        }
      }
      onValueChange?.(next);
    };

    useEffect(() => {
      if (value === undefined || value === prevValuePropRef.current) {
        return;
      }
      prevValuePropRef.current = value;
      const idx = pendingEmitsRef.current.indexOf(value);
      if (idx !== -1) {
        pendingEmitsRef.current.splice(0, idx + 1);
        return;
      }
      pendingEmitsRef.current.length = 0;
      composingRef.current = false;
      lastEmittedRef.current = value;
      const el = elRef.current;
      if (el && el.value !== value) {
        el.value = value;
      }
    }, [value]);

    const handleCompositionStart = (e: CompositionEvent<HTMLTextAreaElement>) => {
      composingRef.current = true;
      onCompositionStart?.(e);
    };

    const handleCompositionUpdate = (e: CompositionEvent<HTMLTextAreaElement>) => {
      emitIfChanged(e.currentTarget.value);
      onCompositionUpdate?.(e);
    };

    const handleCompositionEnd = (e: CompositionEvent<HTMLTextAreaElement>) => {
      composingRef.current = false;
      emitIfChanged(e.currentTarget.value);
      onCompositionEnd?.(e);
    };

    const handleBlur = (e: FocusEvent<HTMLTextAreaElement>) => {
      composingRef.current = false;
      emitIfChanged(e.currentTarget.value);
      onBlur?.(e);
    };

    const handleChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
      emitIfChanged(e.currentTarget.value);
      onChange?.(e);
    };

    return createElement('textarea', {
      ...rest,
      ref: setMergedRef,
      dir: dir ?? 'auto',
      defaultValue: initialDefaultValueRef.current,
      onCompositionStart: handleCompositionStart,
      onCompositionUpdate: handleCompositionUpdate,
      onCompositionEnd: handleCompositionEnd,
      onBlur: handleBlur,
      onChange: handleChange,
    });
  },
);
