import QRCode from 'qrcode';

const SAFE_CODE_RE = /^[A-Z0-9]{6,16}$/;
const SAFE_TOKEN_RE = /^[A-Za-z0-9_-]{8,64}$/;

/**
 * Builds the canonical scannable `qalart://join` URI matching both
 * `JoinPayloadParser.kt` and `QrCodeMatrix.kt` byte-for-byte.
 */
export function buildJoinQrPayload(
  rawCode: string,
  rawInviteToken?: string | null,
): string {
  const code = rawCode.trim().toUpperCase();
  if (!SAFE_CODE_RE.test(code)) {
    return '';
  }
  const token = rawInviteToken?.trim() ?? '';
  if (token && SAFE_TOKEN_RE.test(token)) {
    return `qalart://join?code=${code}&t=${token}`;
  }
  return `qalart://join?code=${code}`;
}

export interface EncodedQrSvgPath {
  dim: number;
  pathData: string;
}

/**
 * Synchronously encodes any string into an offline run-length SVG path
 * using Error Correction Level M and a clean white quiet zone.
 */
export interface EncodedQrRoundedData {
  dim: number;
  count: number;
  margin: number;
  dots: Array<{ cx: number; cy: number }>;
  finders: Array<{ x: number; y: number }>;
}

function isInsideFinder(x: number, y: number, count: number): boolean {
  const inTop = y < 7;
  const inBottom = y >= count - 7;
  const inLeft = x < 7;
  const inRight = x >= count - 7;
  return (inTop && inLeft) || (inTop && inRight) || (inBottom && inLeft);
}

/**
 * Encodes a QR payload into rounded dots + rounded finder square coordinates
 * matching the approved v3 prototype style, with Error Correction Level M and
 * a strict minimum quiet zone (default 4 modules).
 */
export function encodeQrRoundedData(payload: string, margin = 4): EncodedQrRoundedData | null {
  const trimmed = payload.trim();
  if (!trimmed) return null;
  const safeMargin = Math.max(4, Math.min(8, Math.floor(margin)));
  const qr = QRCode.create(trimmed, { errorCorrectionLevel: 'M' });
  const modules = qr.modules;
  const count = modules.size;
  const dim = count + safeMargin * 2;
  const dots: Array<{ cx: number; cy: number }> = [];

  for (let y = 0; y < count; y += 1) {
    for (let x = 0; x < count; x += 1) {
      if (isInsideFinder(x, y, count)) continue;
      if (modules.get(y, x)) {
        dots.push({ cx: x + safeMargin + 0.5, cy: y + safeMargin + 0.5 });
      }
    }
  }

  return {
    dim,
    count,
    margin: safeMargin,
    dots,
    finders: [
      { x: safeMargin, y: safeMargin },
      { x: safeMargin + count - 7, y: safeMargin },
      { x: safeMargin, y: safeMargin + count - 7 },
    ],
  };
}

export function encodeQrPath(payload: string, margin = 2): EncodedQrSvgPath | null {
  const trimmed = payload.trim();
  if (!trimmed) return null;
  const safeMargin = Math.max(0, Math.min(8, Math.floor(margin)));
  const qr = QRCode.create(trimmed, { errorCorrectionLevel: 'M' });
  const modules = qr.modules;
  const count = modules.size;
  const dim = count + safeMargin * 2;
  const parts: string[] = [];

  for (let y = 0; y < count; y += 1) {
    let x = 0;
    while (x < count) {
      if (modules.get(y, x)) {
        const startX = x;
        while (x < count && modules.get(y, x)) {
          x += 1;
        }
        const runWidth = x - startX;
        parts.push(`M${startX + safeMargin} ${y + safeMargin}h${runWidth}v1h-${runWidth}z`);
      } else {
        x += 1;
      }
    }
  }

  return {
    dim,
    pathData: parts.join(''),
  };
}
