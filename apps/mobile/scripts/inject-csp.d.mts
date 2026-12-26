export function deriveApiOrigin(apiBaseUrl?: string): string;
export function extractInlineScripts(html: string): string[];
export function computeScriptHash(scriptBody: string): string;
export function assertValidCspPolicy(csp: string): void;
export function buildCspPolicy(options?: {
  apiBaseUrl?: string;
  scriptHashes?: string[];
}): string;
export function injectCspIntoHtml(
  html: string,
  options?: { apiBaseUrl?: string },
): { html: string; csp: string; scriptHashes: string[] };
export function injectCspInDirectory(
  outDir: string,
  options?: { apiBaseUrl?: string },
): Array<{ filePath: string; hashCount: number; csp: string }>;
