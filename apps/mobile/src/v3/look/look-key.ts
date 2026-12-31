import type { LibraryColorKey } from './index';

/**
 * The look the owner chose for a product, written into the item's `foodArt` field so it travels
 * with the item and its orders to every phone (the server accepts any `[a-z0-9_]{1,40}` key, and
 * older app versions show their default drawing for a key they do not know).
 *
 * `v3_<colour a-g | x>_<p | n>_<library picture id | x>`; `p`: the uploaded photo went through the
 * preparation step (background removed, product at the base size), so it needs no frame.
 */
export interface ItemLookKey {
  colorKey: LibraryColorKey | null;
  prepared: boolean;
  libId: string | null;
}

const LOOK_KEY_RE = /^v3_([a-gx])_([pn])_([a-z0-9]{1,24})$/;

export function parseItemLookKey(value: string | null | undefined): ItemLookKey | null {
  const match = value ? LOOK_KEY_RE.exec(value) : null;
  if (!match) return null;
  return {
    colorKey: match[1] === 'x' ? null : (match[1] as LibraryColorKey),
    prepared: match[2] === 'p',
    libId: match[3] === 'x' ? null : match[3]!,
  };
}

export function buildItemLookKey(look: ItemLookKey): string {
  return `v3_${look.colorKey ?? 'x'}_${look.prepared ? 'p' : 'n'}_${look.libId ?? 'x'}`;
}
