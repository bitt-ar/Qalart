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
