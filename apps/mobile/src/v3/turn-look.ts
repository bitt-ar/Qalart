import { t, type GuestTicketStateResponse, type LocaleCode } from '@qalart/shared';
import type { TurnLookInput } from '@/lib/alerts';
import {
  lookForItem,
  lookForTicket,
  type LookTicketOrderLineInput,
  type ResolvedLook,
} from './look';

export interface TurnPicture {
  /** What the web view shows: a bundled picture or the shop's own upload. */
  src: string;
  /** Upload path (`/v1/images/...`) when the shop has its own picture. */
  imagePath: string | null;
  /** Bundled picture used when the upload cannot be shown. */
  libraryId: string;
}

export interface TurnLookSource {
  ticketId: string;
  ticketSeq?: number | null;
  orderItems?: readonly LookTicketOrderLineInput[] | null;
  specialty?: string | null;
  standard?: boolean;
}

export interface ResolvedTurnLook {
  look: ResolvedLook;
  pictures: TurnPicture[];
}

const MAX_PICTURES = 3;

/** One place decides colour, texture and pictures for the turn screen and the locked-phone alarm. */
export function resolveTurnLook(source: TurnLookSource): ResolvedTurnLook {
  const { specialty, standard = false, orderItems } = source;
  const look = lookForTicket(
    { id: source.ticketId, ticketSeq: source.ticketSeq ?? null, orderItems: orderItems ?? null },
    [],
    specialty,
    { standard },
  );
  if (standard) return { look, pictures: [] };

  const lines: LookTicketOrderLineInput[] = [];
  const seen = new Set<string>();
  for (const line of orderItems ?? []) {
    const key = line.itemId ?? line.name ?? '';
    if (!key || seen.has(key)) continue;
    seen.add(key);
    lines.push(line);
    if (lines.length === MAX_PICTURES) break;
  }
  if (lines.length === 0) {
    return {
      look,
      pictures: look.cutout ? [{ src: look.cutout, imagePath: null, libraryId: look.id }] : [],
    };
  }

  const pictures: TurnPicture[] = [];
  for (const line of lines) {
    const item = { id: line.itemId, name: line.name, foodArt: line.foodArt };
    const shown = lookForItem({ ...item, imagePath: line.imagePath }, specialty);
    if (!shown.cutout) continue;
    const uploaded = shown.kind === 'uploaded';
    pictures.push({
      src: shown.cutout,
      imagePath: uploaded ? (line.imagePath ?? null) : null,
      libraryId: uploaded ? lookForItem(item, specialty).id : shown.id,
    });
  }
  return { look, pictures };
}

/** Dark words mean a light surface, where the clock and battery must be dark too. */
export const isDarkSurface = (look: ResolvedLook) => look.colorKey === 'c' || look.colorKey === 'f';

const textureId = (texture: string) => /\/m_([a-z]+\d)\.webp$/.exec(texture)?.[1] ?? '';

/** Everything Android needs to draw the same screen over the lock screen, without the web view. */
export function turnLookForNative(
  state: GuestTicketStateResponse,
  locale: LocaleCode,
): TurnLookInput {
  const standard = state.store?.queueMode === 'standard';
  const { look, pictures } = resolveTurnLook({
    ticketId: state.ticket.id,
    ticketSeq: state.ticket.ticketSeq,
    orderItems: state.ticket.orderItems ?? null,
    specialty: state.store?.specialty ?? null,
    standard,
  });
  return {
    color: look.colors.bg,
    ink: look.colors.ink,
    texture: textureId(look.texture),
    standard,
    pictures: pictures.map(({ imagePath, libraryId }) => ({
      libraryId,
      ...(imagePath ? { imagePath } : {}),
    })),
    storeName: state.store?.displayName ?? '',
    locale,
    title: t(locale, 'turn.title'),
    showCode: t(locale, 'turn.showCode'),
    onMyWay: t(locale, 'turn.onMyWay'),
  };
}
