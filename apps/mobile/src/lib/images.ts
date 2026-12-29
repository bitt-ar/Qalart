import { isValidImagePath } from '@qalart/shared';
import { getApiBaseUrl } from './config';

/**
 * Only ever returns `${apiBase}/v1/images/:operatorId/:imageId` (or the relative
 * path when apiBase is empty). Rejects external URLs, protocol-relative URLs,
 * path traversal, query strings, fragments, and non-matching paths.
 */
export function resolveSafeImageUrl(imagePath: string | null | undefined): string | null {
  if (!imagePath || !isValidImagePath(imagePath)) return null;
  const base = getApiBaseUrl();
  return base ? `${base}${imagePath}` : imagePath;
}
