import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildCspPolicy as buildRuntimeCsp, STATIC_CSP } from '@/lib/config';
import {
  assertValidCspPolicy,
  buildCspPolicy,
  computeScriptHash,
  deriveApiOrigin,
  injectCspInDirectory,
  injectCspIntoHtml,
  parseEnvValue,
  resolveApiBaseUrl,
} from '../scripts/inject-csp.mjs';

function expectedHash(body: string): string {
  return `'sha256-${createHash('sha256').update(body, 'utf8').digest('base64')}'`;
}

describe('inject-csp.mjs & CSP hardening', () => {
  it('computes exact SHA-256 hashes for inline scripts, skips src scripts, and replaces CSP meta', () => {
    const inlineOne = 'self.__next_f.push([1,"hello"])';
    const inlineTwo = 'self.__next_f.push([1,"world"])';
    const html = [
      '<!DOCTYPE html><html><head>',
      '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\';"/>',
      '<script src="/_next/static/chunks/app.js" async=""></script>',
      `<script>${inlineOne}</script>`,
      `<script id="_R_">${inlineTwo}</script>`,
      `<script>${inlineOne}</script>`,
      '</head><body></body></html>',
    ].join('');

    const result = injectCspIntoHtml(html, {
      apiBaseUrl: 'https://api.example.test/v2/',
    });

    const hashOne = expectedHash(inlineOne);
    const hashTwo = expectedHash(inlineTwo);
    expect(result.scriptHashes).toEqual([hashOne, hashTwo]);
    expect(computeScriptHash(inlineOne)).toBe(hashOne);

    expect(result.csp).toContain(`script-src 'self' ${hashOne} ${hashTwo};`);
    expect(result.csp).toContain("font-src 'self' data:;");
    expect(result.csp).toContain("img-src 'self' data: blob: https://api.example.test;");
    expect(result.csp).toContain(
      "connect-src 'self' https://api.example.test http://10.0.2.2:* http://localhost:*;",
    );
    expect(result.csp).toContain("object-src 'none'; frame-src 'none'; base-uri 'none';");
    expect(result.csp).not.toMatch(/(?:^|\s)https:(?:\s|;|$)/i);
    expect(result.html).toContain(`content="${result.csp}"`);
    expect(result.html).not.toContain('script-src \'self\';"/>');
  });

  it('rejects bare https: wildcards and missing hardened directives', () => {
    expect(() =>
      assertValidCspPolicy(
        "default-src 'self'; connect-src 'self' https:; object-src 'none'; frame-src 'none'; base-uri 'none';",
      ),
    ).toThrow(/bare https:/i);

    expect(() =>
      assertValidCspPolicy(
        "default-src 'self'; img-src 'self' https:; object-src 'none'; frame-src 'none'; base-uri 'none';",
      ),
    ).toThrow(/bare https:/i);

    expect(() =>
      assertValidCspPolicy(
        "default-src 'self'; script-src 'self'; frame-src 'none'; base-uri 'none';",
      ),
    ).toThrow(/object-src 'none'/i);

    expect(() => deriveApiOrigin('https:')).toThrow();
    expect(() => deriveApiOrigin('javascript:alert(1)')).toThrow();
    expect(deriveApiOrigin('https://api.example.test/api')).toBe('https://api.example.test');
    expect(deriveApiOrigin('')).toBe('');

    const noApiCsp = buildCspPolicy({ apiBaseUrl: '', scriptHashes: [] });
    expect(noApiCsp).not.toMatch(/(?:^|\s)https:(?:\s|;|$)/i);
    expect(noApiCsp).toContain("object-src 'none'; frame-src 'none'; base-uri 'none';");

    expect(STATIC_CSP).not.toMatch(/(?:^|\s)https:(?:\s|;|$)/i);
    expect(STATIC_CSP).toContain("font-src 'self' data:;");
    expect(STATIC_CSP).toContain("object-src 'none'; frame-src 'none'; base-uri 'none';");

    const runtimeWithApi = buildRuntimeCsp({ apiBaseUrl: 'https://api.example.test/path' });
    expect(runtimeWithApi).toContain('https://api.example.test');
    expect(runtimeWithApi).not.toMatch(/(?:^|\s)https:(?:\s|;|$)/i);
  });

  it('fails loudly when inline scripts exist but zero hashes are generated', () => {
    const html = '<html><head></head><body><script>   \n  </script></body></html>';
    expect(() => injectCspIntoHtml(html, { apiBaseUrl: '' })).toThrow(
      /zero SHA-256 hashes/i,
    );
  });

  it('walks nested HTML files under outDir and injects per-file CSP', () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'qalart-csp-test-'));
    try {
      const nestedDir = join(tempDir, 'nested');
      mkdirSync(nestedDir, { recursive: true });
      const rootScript = 'self.__next_f.push([1,"root"])';
      const nestedScript = 'self.__next_f.push([1,"nested"])';
      writeFileSync(
        join(tempDir, 'index.html'),
        `<html><head></head><body><script>${rootScript}</script></body></html>`,
      );
      writeFileSync(
        join(nestedDir, 'index.html'),
        `<html><head></head><body><script>${nestedScript}</script></body></html>`,
      );

      const results = injectCspInDirectory(tempDir, {
        apiBaseUrl: 'https://api.example.test',
      });
      expect(results).toHaveLength(2);
      expect(readFileSync(join(tempDir, 'index.html'), 'utf8')).toContain(
        expectedHash(rootScript),
      );
      expect(readFileSync(join(nestedDir, 'index.html'), 'utf8')).toContain(
        expectedHash(nestedScript),
      );
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('falls back to .env.local NEXT_PUBLIC_API_BASE_URL when process env is unset', () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'qalart-csp-env-'));
    try {
      const envFile = join(tempDir, '.env.local');
      writeFileSync(
        envFile,
        [
          '# comment',
          'OTHER_VAR=ignored',
          'NEXT_PUBLIC_API_BASE_URL="https://envfile.example.test/api"',
        ].join('\n'),
      );

      expect(parseEnvValue(readFileSync(envFile, 'utf8'), 'NEXT_PUBLIC_API_BASE_URL')).toBe(
        'https://envfile.example.test/api',
      );
      expect(resolveApiBaseUrl({ env: {}, envFilePath: envFile })).toBe(
        'https://envfile.example.test/api',
      );
      expect(
        resolveApiBaseUrl({
          env: { NEXT_PUBLIC_API_BASE_URL: 'https://override.example.test' },
          envFilePath: envFile,
        }),
      ).toBe('https://override.example.test');
      expect(
        resolveApiBaseUrl({
          env: { NEXT_PUBLIC_API_BASE_URL: '' },
          envFilePath: envFile,
        }),
      ).toBe('');
      expect(resolveApiBaseUrl({ env: {}, envFilePath: join(tempDir, 'missing.env') })).toBe('');
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
