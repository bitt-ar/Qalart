import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT_TAG_RE = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
const SRC_ATTR_RE = /(?:^|\s)src\s*=/i;
const CSP_META_RE = /<meta\b[^>]*http-equiv\s*=\s*["']Content-Security-Policy["'][^>]*\/?>/i;
const HEAD_OPEN_RE = /<head\b[^>]*>/i;
const BARE_HTTPS_WILDCARD_RE = /(?:^|\s)https:(?:\s|;|$)/i;
const SHA256_TOKEN_RE = /^'sha256-[A-Za-z0-9+/]+={0,2}'$/;

export function deriveApiOrigin(apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? '') {
  const trimmed = apiBaseUrl.trim();
  if (!trimmed) return '';

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid NEXT_PUBLIC_API_BASE_URL: "${trimmed}"`);
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(
      `Unsupported protocol in NEXT_PUBLIC_API_BASE_URL: "${parsed.protocol}"`,
    );
  }
  if (!parsed.hostname) {
    throw new Error(`Missing hostname in NEXT_PUBLIC_API_BASE_URL: "${trimmed}"`);
  }
  return parsed.origin;
}

export function extractInlineScripts(html) {
  const scripts = [];
  SCRIPT_TAG_RE.lastIndex = 0;
  let match;
  while ((match = SCRIPT_TAG_RE.exec(html)) !== null) {
    const attrs = match[1] ?? '';
    const body = match[2] ?? '';
    if (SRC_ATTR_RE.test(attrs)) continue;
    scripts.push(body);
  }
  return scripts;
}

export function computeScriptHash(scriptBody) {
  const digest = createHash('sha256').update(scriptBody, 'utf8').digest('base64');
  return `'sha256-${digest}'`;
}

export function assertValidCspPolicy(csp) {
  if (BARE_HTTPS_WILDCARD_RE.test(csp)) {
    throw new Error(`Refusing CSP with bare https: wildcard: ${csp}`);
  }
  for (const required of ["object-src 'none'", "frame-src 'none'", "base-uri 'none'"]) {
    if (!csp.includes(required)) {
      throw new Error(`CSP is missing required directive "${required}": ${csp}`);
    }
  }
}

export function buildCspPolicy({ apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? '', scriptHashes = [] } = {}) {
  const apiOrigin = deriveApiOrigin(apiBaseUrl);
  for (const hash of scriptHashes) {
    if (!SHA256_TOKEN_RE.test(hash)) {
      throw new Error(`Invalid CSP script hash token: "${hash}"`);
    }
  }

  const scriptSources = ["'self'", ...scriptHashes].join(' ');
  const imgSources = ["'self'", 'data:', 'blob:', ...(apiOrigin ? [apiOrigin] : [])].join(' ');
  const connectSources = [
    "'self'",
    ...(apiOrigin ? [apiOrigin] : []),
    'http://10.0.2.2:*',
    'http://localhost:*',
  ].join(' ');

  const csp =
    [
      "default-src 'self'",
      `script-src ${scriptSources}`,
      "style-src 'self' 'unsafe-inline'",
      "font-src 'self' data:",
      `img-src ${imgSources}`,
      `connect-src ${connectSources}`,
      "object-src 'none'",
      "frame-src 'none'",
      "base-uri 'none'",
    ].join('; ') + ';';

  assertValidCspPolicy(csp);
  return csp;
}

export function injectCspIntoHtml(html, options = {}) {
  const inlineScripts = extractInlineScripts(html);
  const hashSet = new Set();
  for (const body of inlineScripts) {
    if (body.trim().length > 0) {
      hashSet.add(computeScriptHash(body));
    }
  }
  const scriptHashes = [...hashSet];

  if (inlineScripts.length > 0 && scriptHashes.length === 0) {
    throw new Error(
      `Found ${inlineScripts.length} inline <script> tag(s) but generated zero SHA-256 hashes.`,
    );
  }

  const csp = buildCspPolicy({
    apiBaseUrl: options.apiBaseUrl,
    scriptHashes,
  });
  const metaTag = `<meta http-equiv="Content-Security-Policy" content="${csp}"/>`;

  if (CSP_META_RE.test(html)) {
    return {
      html: html.replace(CSP_META_RE, () => metaTag),
      csp,
      scriptHashes,
    };
  }

  if (!HEAD_OPEN_RE.test(html)) {
    throw new Error('Cannot inject CSP meta tag: missing <head> element.');
  }

  return {
    html: html.replace(HEAD_OPEN_RE, (headOpen) => `${headOpen}${metaTag}`),
    csp,
    scriptHashes,
  };
}

function collectHtmlFiles(dir) {
  const files = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      files.push(...collectHtmlFiles(full));
    } else if (entry.toLowerCase().endsWith('.html')) {
      files.push(full);
    }
  }
  return files;
}

export function injectCspInDirectory(outDir, options = {}) {
  const htmlFiles = collectHtmlFiles(outDir);
  if (htmlFiles.length === 0) {
    throw new Error(`No .html files found under "${outDir}".`);
  }

  const results = [];
  for (const filePath of htmlFiles) {
    const source = readFileSync(filePath, 'utf8');
    const result = injectCspIntoHtml(source, options);
    writeFileSync(filePath, result.html, 'utf8');
    results.push({ filePath, hashCount: result.scriptHashes.length, csp: result.csp });
  }
  return results;
}

export function parseEnvValue(contents, key) {
  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const normalized = line.startsWith('export ') ? line.slice(7).trim() : line;
    const eqIdx = normalized.indexOf('=');
    if (eqIdx === -1) continue;
    if (normalized.slice(0, eqIdx).trim() !== key) continue;
    let value = normalized.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    return value.trim();
  }
  return '';
}

export function resolveApiBaseUrl({
  env = process.env,
  envFilePath = resolve(process.cwd(), '.env.local'),
  fallbackEnvFilePath = null,
} = {}) {
  const fromEnv = (env.NEXT_PUBLIC_API_BASE_URL ?? '').trim();
  if (fromEnv) return fromEnv;
  for (const candidate of [envFilePath, fallbackEnvFilePath]) {
    if (candidate && existsSync(candidate)) {
      const value = parseEnvValue(readFileSync(candidate, 'utf8'), 'NEXT_PUBLIC_API_BASE_URL');
      if (value) return value;
    }
  }
  return '';
}

function runCli() {
  const outDir = resolve(process.cwd(), process.argv[2] ?? 'out');
  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const results = injectCspInDirectory(outDir, {
    apiBaseUrl: resolveApiBaseUrl({
      envFilePath: resolve(process.cwd(), '.env.local'),
      fallbackEnvFilePath: resolve(scriptDir, '..', '.env.local'),
    }),
  });
  const totalHashes = results.reduce((sum, item) => sum + item.hashCount, 0);
  console.log(
    `[inject-csp] Updated ${results.length} HTML file(s) under ${outDir} (${totalHashes} inline script hash(es)).`,
  );
}

const isMain =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMain) {
  runCli();
}
