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
  /** Uploaded photo with its background: drawn as the framed square card. */
  framed: boolean;
  /** Library picture shown when `src` cannot load. */
  fallbackSrc: string | null;
}

export interface TurnLookSource {
  ticketId: string;
  ticketSeq?: number | null;
  queueId?: string | null;
  createdAtMs?: number | null;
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
    {
      id: source.ticketId,
      ticketSeq: source.ticketSeq ?? null,
      queueId: source.queueId,
      createdAtMs: source.createdAtMs,
      orderItems: orderItems ?? null,
    },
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
      pictures: look.cutout
        ? [
            {
              src: look.cutout,
              imagePath: null,
              libraryId: look.id,
              framed: look.framed === true,
              fallbackSrc: null,
            },
          ]
        : [],
    };
  }

  const pictures: TurnPicture[] = [];
  for (const line of lines) {
    const item = { id: line.itemId, name: line.name, foodArt: line.foodArt };
    const shown = lookForItem({ ...item, imagePath: line.imagePath }, specialty);
    if (!shown.cutout) continue;
    const uploaded = shown.kind === 'uploaded';
    const framed = shown.framed === true;
    const library = uploaded ? lookForItem(item, specialty) : null;
    pictures.push({
      src: shown.cutout,
      imagePath: uploaded ? (line.imagePath ?? null) : null,
      libraryId: uploaded && library ? library.id : shown.id,
      framed,
      fallbackSrc: library?.cutout ?? null,
    });
  }
  return { look, pictures };
}

const textureId = (texture: string) => /\/m_([a-z]+\d{1,2})\.webp$/.exec(texture)?.[1] ?? '';

/** Everything Android needs to draw the same screen over the lock screen, without the web view. */
export function turnLookForNative(
  state: GuestTicketStateResponse,
  locale: LocaleCode,
): TurnLookInput {
  const standard = state.store?.queueMode === 'standard';
  const { look, pictures } = resolveTurnLook({
    ticketId: state.ticket.id,
    ticketSeq: state.ticket.ticketSeq,
    queueId: state.ticket.queueId,
    createdAtMs: state.ticket.createdAtMs,
    orderItems: state.ticket.orderItems ?? null,
    specialty: state.store?.specialty ?? null,
    standard,
  });
  return {
    color: look.colors.bg,
    ink: look.colors.ink,
    texture: textureId(look.texture),
    standard,
    pictures: pictures.map(({ imagePath, libraryId, framed }) => ({
      libraryId,
      ...(imagePath ? { imagePath } : {}),
      ...(framed ? { framed } : {}),
    })),
    storeName: state.store?.displayName ?? '',
    locale,
    title: t(locale, 'turn.title'),
    showCode: t(locale, 'turn.showCode'),
    onMyWay: t(locale, 'turn.onMyWay'),
  };
}
