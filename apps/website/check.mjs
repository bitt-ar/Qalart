import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(__dirname, 'dist');
const base = 'https://qalart.quantomatter.uk';
const errors = [];
const warnings = [];
const fail = (msg) => errors.push(msg);

if (!fs.existsSync(distDir)) {
  console.error('FAIL: dist/ is missing. Run node build.mjs first.');
  process.exit(1);
}

const decodeEnt = (s) => String(s)
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&middot;/g, '·').replace(/&rarr;/g, '→')
  .replace(/&ldquo;/g, '“').replace(/&rdquo;/g, '”').replace(/&lsquo;/g, '‘').replace(/&rsquo;/g, '’')
  .replace(/&copy;/g, '©').replace(/&hellip;/g, '…').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
const textOf = (html) => decodeEnt(String(html).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

/* ---------- discover built pages ---------- */
const pages = [];
function walkHtml(dir, rel = '') {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? rel + '/' + ent.name : ent.name;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) { if (r !== 'assets') walkHtml(full, r); }
    else if (ent.name.endsWith('.html')) {
      if (r === 'join.html') continue; // the /j/<CODE> page is checked separately below
      let url;
      if (r === 'index.html') url = '/';
      else if (r.endsWith('/index.html')) url = '/' + r.slice(0, -'/index.html'.length);
      else url = '/' + r;
      const lang = r.startsWith('ar/') ? 'ar' : 'en';
      const parts = url.split('/').filter(Boolean);
      let slug = lang === 'ar' ? parts.slice(1).join('/') : parts.join('/');
      if (url === '/404.html') slug = '404';
      pages.push({ file: full, rel: r, url, lang, slug, html: fs.readFileSync(full, 'utf8') });
    }
  }
}
walkHtml(distDir);
pages.sort((a, b) => a.url.localeCompare(b.url));
const pageByUrl = new Map(pages.map((p) => [p.url, p]));

const PAGES = [
  { key: 'home', slug: '' },
  { key: 'features', slug: 'features' },
  { key: 'guests', slug: 'guests' },
  { key: 'businesses', slug: 'businesses' },
  { key: 'faq', slug: 'faq' },
  { key: 'support', slug: 'support' },
  { key: 'privacy', slug: 'privacy' },
  { key: 'terms', slug: 'terms' },
  { key: 'delete-account', slug: 'delete-account' }
];
const pUrl = (lang, slug) => lang === 'en' ? (slug ? '/' + slug : '/') : (slug ? '/ar/' + slug : '/ar');
const pFile = (lang, slug) => lang === 'en' ? (slug ? slug + '/index.html' : 'index.html') : (slug ? 'ar/' + slug + '/index.html' : 'ar/index.html');

/* file resolver for internal links */
function resolveInternal(urlPath) {
  let p = urlPath.split('#')[0].split('?')[0];
  if (!p.startsWith('/')) p = '/' + p;
  const c = decodeURIComponent(p);
  if (c === '/') return path.join(distDir, 'index.html');
  const clean = c.replace(/^\/+|\/+$/g, '');
  const direct = path.join(distDir, clean);
  if (fs.existsSync(direct) && fs.statSync(direct).isFile()) return direct;
  const idx = path.join(distDir, clean, 'index.html');
  if (fs.existsSync(idx)) return idx;
  return null;
}
function targetHasId(urlPath, id) {
  const f = resolveInternal(urlPath === '' ? '/' : urlPath);
  if (!f || !f.endsWith('.html')) return false;
  const txt = f === pages.find((p) => p.file === f)?.file ? pages.find((p) => p.file === f).html : fs.readFileSync(f, 'utf8');
  return new RegExp(`id="${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`).test(txt);
}

/* ---------- static per-page checks ---------- */
const titles = new Map();
const descs = new Map();
const ogImages = new Map();
const requiredKeywords = {
  en: ['queue', 'Qalart'],
  ar: ['الطوابير', 'Qalart']
};

for (const p of pages) {
  const h = p.html;
  const is404 = p.url === '/404.html';
  const expectedLang = is404 ? 'en' : p.lang;
  const expectedDir = expectedLang === 'ar' ? 'rtl' : 'ltr';

  // lang/dir
  const htmlTag = (h.match(/<html\b[^>]*>/) || [''])[0];
  if (!new RegExp(`lang="${expectedLang}"`).test(htmlTag)) fail(`${p.url}: html lang is not ${expectedLang}`);
  if (!new RegExp(`dir="${expectedDir}"`).test(htmlTag)) fail(`${p.url}: html dir is not ${expectedDir}`);

  // title
  const titleM = [...h.matchAll(/<title>([\s\S]*?)<\/title>/g)];
  if (titleM.length !== 1) fail(`${p.url}: expected one title, found ${titleM.length}`);
  const title = titleM[0] ? decodeEnt(titleM[0][1]).trim() : '';
  if (!title) fail(`${p.url}: missing title`);
  if ([...title].length > 60) fail(`${p.url}: title too long (${[...title].length} > 60): ${title}`);
  if (titles.has(title)) fail(`${p.url}: duplicate title with ${titles.get(title)}: ${title}`);
  titles.set(title, p.url);

  // description
  const descM = [...h.matchAll(/<meta\s+name="description"\s+content="([^"]*)"/g)];
  if (descM.length !== 1) fail(`${p.url}: expected one meta description, found ${descM.length}`);
  const desc = descM[0] ? decodeEnt(descM[0][1]) : '';
  const dl = [...desc].length;
  if (dl < 120 || dl > 155) fail(`${p.url}: description length ${dl} outside 120-155: ${desc}`);
  if (descs.has(desc)) fail(`${p.url}: duplicate description with ${descs.get(desc)}`);
  descs.set(desc, p.url);

  // required keywords: Qalart on every page, the main search phrase on home
  const visibleAll = textOf(h.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' '));
  if (!is404 && !(title + ' ' + desc + ' ' + visibleAll).includes('Qalart')) fail(`${p.url}: missing Qalart`);
  if (p.url === '/' && !/(queue management app)/i.test(title + ' ' + desc + ' ' + visibleAll)) fail('/: missing main English search phrase');
  if (p.url === '/ar' && !(title + ' ' + desc + ' ' + visibleAll).includes('الطوابير')) fail('/ar: missing Arabic search phrase الطوابير');

  // canonical + hreflang
  const canonicalM = [...h.matchAll(/<link\s+rel="canonical"\s+href="([^"]*)"/g)];
  if (!is404) {
    const expectedCanonical = base + pUrl(p.lang, p.slug);
    if (canonicalM.length !== 1) fail(`${p.url}: expected one canonical`);
    else if (canonicalM[0][1] !== expectedCanonical) fail(`${p.url}: canonical ${canonicalM[0][1]} != ${expectedCanonical}`);
    const enUrl = base + pUrl('en', p.slug);
    const arUrl = base + pUrl('ar', p.slug);
    const alt = [...h.matchAll(/<link\s+rel="alternate"\s+hreflang="([^"]+)"\s+href="([^"]+)"/g)];
    const map = Object.fromEntries(alt.map((m) => [m[1], m[2]]));
    if (alt.length !== 3) fail(`${p.url}: expected 3 hreflang links, found ${alt.length}`);
    if (map.en !== enUrl) fail(`${p.url}: hreflang en ${map.en} != ${enUrl}`);
    if (map.ar !== arUrl) fail(`${p.url}: hreflang ar ${map.ar} != ${arUrl}`);
    if (map['x-default'] !== enUrl) fail(`${p.url}: x-default ${map['x-default']} != ${enUrl}`);
    // both directions
    const otherLang = p.lang === 'en' ? 'ar' : 'en';
    const otherUrl = pUrl(otherLang, p.slug);
    const other = pageByUrl.get(otherUrl);
    if (!other) fail(`${p.url}: opposite language page missing: ${otherUrl}`);
    else {
      const back = [...other.html.matchAll(/<link\s+rel="alternate"\s+hreflang="([^"]+)"\s+href="([^"]+)"/g)];
      const bmap = Object.fromEntries(back.map((m) => [m[1], m[2]]));
      if (bmap[p.lang] !== base + pUrl(p.lang, p.slug)) fail(`${otherUrl}: hreflang back link to ${p.lang} wrong`);
    }
    // language button link
    const langM = h.match(/<a class="lang" href="([^"]+)"/);
    if (!langM) fail(`${p.url}: missing language link`);
    else if (langM[1] !== pUrl(otherLang, p.slug)) fail(`${p.url}: language link ${langM[1]} != ${pUrl(otherLang, p.slug)}`);
  } else {
    if (!/<meta name="robots" content="noindex/.test(h)) fail('404.html: missing noindex');
    if (!/lang="ar"/.test(h) || !/dir="rtl"/.test(h)) fail('404.html: Arabic block missing lang/dir');
  }

  // Open Graph / Twitter / picture
  const og = {};
  for (const m of h.matchAll(/<meta\s+property="(og:[^"]+)"\s+content="([^"]*)"/g)) og[m[1]] = decodeEnt(m[2]);
  for (const req of ['og:title', 'og:description', 'og:image', 'og:image:width', 'og:image:height', 'og:image:alt', 'og:locale']) {
    if (!og[req]) fail(`${p.url}: missing ${req}`);
  }
  if (og['og:image:width'] !== '1200' || og['og:image:height'] !== '630') fail(`${p.url}: OG image size is not 1200x630`);
  if (og['og:image']) {
    if (!og['og:image'].startsWith(base + '/assets/og/')) fail(`${p.url}: OG image is not absolute under site /assets/og/`);
    const relOg = og['og:image'].slice(base.length).split('/').filter(Boolean).join('/');
    const ogPath = path.join(distDir, relOg);
    if (!fs.existsSync(ogPath)) fail(`${p.url}: OG image file missing: ${relOg}`);
    if (ogImages.has(og['og:image'])) fail(`${p.url}: shares OG image with ${ogImages.get(og['og:image'])}`);
    ogImages.set(og['og:image'], p.url);
  }
  const tw = {};
  for (const m of h.matchAll(/<meta\s+name="(twitter:[^"]+)"\s+content="([^"]*)"/g)) tw[m[1]] = decodeEnt(m[2]);
  for (const req of ['twitter:card', 'twitter:title', 'twitter:description', 'twitter:image']) {
    if (!tw[req]) fail(`${p.url}: missing ${req}`);
  }
  if (tw['twitter:image'] && tw['twitter:image'] !== og['og:image']) fail(`${p.url}: twitter image differs from og image`);

  // h1 / headings order
  const headings = [...h.matchAll(/<(h[1-6])\b[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => ({ lvl: Number(m[1][1]), text: textOf(m[2]) }));
  const h1s = headings.filter((x) => x.lvl === 1);
  if (h1s.length !== 1) fail(`${p.url}: expected exactly one h1, found ${h1s.length}`);
  if (headings.length && headings[0].lvl !== 1) fail(`${p.url}: first heading is h${headings[0].lvl}, not h1`);
  for (let i = 1; i < headings.length; i++) {
    if (headings[i].lvl > headings[i - 1].lvl + 1) fail(`${p.url}: heading order skips from h${headings[i - 1].lvl} to h${headings[i].lvl}`);
  }

  // scripts: no inline scripts except JSON-LD, no inline handlers, no style attributes
  const scripts = [...h.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
  let ldCount = 0;
  for (const m of scripts) {
    const attrs = m[1];
    if (/src="([^"]+)"/.test(attrs)) {
      const src = attrs.match(/src="([^"]+)"/)[1];
      if (/^https?:/i.test(src) || src.startsWith('//')) fail(`${p.url}: external script ${src}`);
      if (!resolveInternal(src)) fail(`${p.url}: missing script ${src}`);
    } else if (/type="application\/ld\+json"/.test(attrs)) {
      ldCount++;
      try {
        const obj = JSON.parse(m[2]);
        if (obj['@context'] !== 'https://schema.org' || !Array.isArray(obj['@graph'])) fail(`${p.url}: bad JSON-LD shape`);
        const types = obj['@graph'].map((g) => g['@type']);
        for (const need of ['Organization', 'WebSite', 'WebPage']) if (!types.includes(need)) fail(`${p.url}: JSON-LD missing ${need}`);
        if (p.slug === 'features' || p.slug === '') {
          const app = obj['@graph'].find((g) => g['@type'] === 'MobileApplication');
          if (!app) fail(`${p.url}: JSON-LD missing MobileApplication`);
          else {
            if (app.operatingSystem !== 'Android') fail(`${p.url}: MobileApplication operatingSystem is not Android`);
            if (app.applicationCategory !== 'BusinessApplication') fail(`${p.url}: MobileApplication category wrong`);
            if (!app.offers || String(app.offers.price) !== '0') fail(`${p.url}: MobileApplication offer price is not 0`);
            if (app.installUrl !== 'https://play.google.com/store/apps/details?id=com.qalart') fail(`${p.url}: MobileApplication installUrl wrong`);
            if (app.aggregateRating && !is404) fail(`${p.url}: MobileApplication must not have rating`);
          }
        }
        if (p.slug === 'faq') {
          const fq = obj['@graph'].find((g) => g['@type'] === 'FAQPage');
          if (!fq || !Array.isArray(fq.mainEntity) || fq.mainEntity.length < 14 || fq.mainEntity.length > 18) fail(`${p.url}: FAQPage missing or wrong count`);
          else {
            // verify every FAQ visible in details
            for (const item of fq.mainEntity) {
              if (!h.includes(item.name.replace(/&/g, '&amp;')) && !decodeEnt(h).includes(item.name)) fail(`${p.url}: FAQ question not in page: ${item.name}`);
              if (!decodeEnt(h).includes(item.acceptedAnswer.text)) fail(`${p.url}: FAQ answer not in page: ${item.name}`);
            }
          }
        }
        if (!is404 && p.slug !== '') {
          const bc = obj['@graph'].find((g) => g['@type'] === 'BreadcrumbList');
          if (!bc) fail(`${p.url}: JSON-LD missing BreadcrumbList`);
        }
        const ids = obj['@graph'].map((g) => g['@id']).filter(Boolean);
        if (ids.some((id) => !id.startsWith(base))) fail(`${p.url}: JSON-LD @id not absolute under site: ${ids.join(', ')}`);
        if (new Set(ids).size !== ids.length) fail(`${p.url}: duplicate JSON-LD @id`);
        const ldStr = JSON.stringify(obj);
        if (/\b(rating|ratings|review|reviews|award|awards|customer|customers|aggregateRating|ratingValue|reviewCount)\b/i.test(ldStr)) {
          fail(`${p.url}: JSON-LD contains a banned word from the Never list`);
        }
      } catch (e) {
        fail(`${p.url}: invalid JSON-LD (${e.message})`);
      }
    } else {
      fail(`${p.url}: inline script found`);
    }
  }
  if (ldCount !== 1) fail(`${p.url}: expected one JSON-LD block, found ${ldCount}`);
  if (/\sstyle\s*=/.test(h)) fail(`${p.url}: inline style attribute found`);
  if (/<style\b/i.test(h)) fail(`${p.url}: inline style block found`);
  if (/\son[a-z]+\s*=/i.test(h)) fail(`${p.url}: inline event handler found`);
  if (/data-t="/.test(h)) fail(`${p.url}: data-t text hook left in HTML (texts must be in HTML)`);
  if (/lorem|TODO|FIXME|\[object Object\]/.test(h)) fail(`${p.url}: placeholder text found`);
  if (/href="#"/.test(h)) fail(`${p.url}: href="#" found`);
  if (/[\u{1F300}-\u{1FAFF}]/u.test(h)) fail(`${p.url}: emoji found`);
  if (h.includes('\u2014')) warnings.push(`${p.url}: contains a long dash`);

  // images: alt + width + height + internal srcset
  const imgs = [...h.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
  for (const tag of imgs) {
    if (!/\salt="/.test(tag)) fail(`${p.url}: img without alt: ${tag.slice(0, 80)}`);
    if (!/\swidth="\d+"/.test(tag) || !/\sheight="\d+"/.test(tag)) fail(`${p.url}: img without width/height: ${tag.slice(0, 90)}`);
    const src = (tag.match(/\ssrc="([^"]+)"/) || [])[1];
    if (src) {
      if (/^https?:|^\/\//i.test(src)) fail(`${p.url}: external img src ${src}`);
      else if (!resolveInternal(src)) fail(`${p.url}: missing img ${src}`);
    }
    const srcset = (tag.match(/\ssrcset="([^"]+)"/) || [])[1];
    if (srcset) {
      for (const part of srcset.split(',')) {
        const u = part.trim().split(/\s+/)[0];
        if (/^https?:|^\/\//i.test(u)) fail(`${p.url}: external srcset ${u}`);
        else if (!resolveInternal(u)) fail(`${p.url}: missing srcset image ${u}`);
      }
    }
  }

  // anchors and resources
  const links = [...h.matchAll(/<a\b[^>]*\shref="([^"]*)"/g)].map((m) => m[1]);
  if (links.length < 8) fail(`${p.url}: too few links (${links.length})`);
  for (const raw of links) {
    const href = decodeEnt(raw);
    if (href === '#') { fail(`${p.url}: href="#"`); continue; }
    if (href.startsWith('#')) {
      const id = href.slice(1);
      if (!targetHasId(p.url, id)) fail(`${p.url}: missing anchor target ${href}`);
    } else if (/^https?:/i.test(href)) {
      const ok = href.startsWith('https://play.google.com/store/apps/details?id=com.qalart') || href === 'https://quantomatter.uk' || href === 'https://quantomatter.uk/';
      if (!ok) fail(`${p.url}: unexpected external link ${href}`);
    } else if (href.startsWith('mailto:')) {
      if (!href.startsWith('mailto:support@quantomatter.uk')) fail(`${p.url}: unexpected mailto ${href}`);
    } else if (href.startsWith('/')) {
      const [pathPart, hash] = href.split('#');
      if (!resolveInternal(pathPart)) fail(`${p.url}: broken internal link ${href}`);
      else if (hash && !targetHasId(pathPart, hash)) fail(`${p.url}: broken anchor ${href}`);
    } else fail(`${p.url}: non-absolute internal link ${href}`);
  }
  // resources from link/script/img
  for (const m of h.matchAll(/<link\b[^>]*>/g)) {
    const tag = m[0];
    const rel = (tag.match(/\srel="([^"]+)"/) || [])[1] || '';
    const href = (tag.match(/\shref="([^"]+)"/) || [])[1] || '';
    if (!href) continue;
    if (/stylesheet|preload|icon|apple-touch|manifest/.test(rel)) {
      if (/^https?:|^\/\//i.test(href)) fail(`${p.url}: external resource link ${href}`);
      else if (!resolveInternal(href)) fail(`${p.url}: missing linked resource ${href}`);
      if (rel === 'preload') {
        const hash = href.match(/\.[0-9a-f]{8}\./);
        if (!hash) fail(`${p.url}: preload URL is not hashed: ${href}`);
      }
    }
    if (rel === 'canonical' || rel === 'alternate') {
      if (!href.startsWith(base)) fail(`${p.url}: canonical/alternate not absolute site URL: ${href}`);
    }
  }
  // CSS url check
  // hashed asset URL check for /assets/ references
  for (const m of h.matchAll(/\/assets\/[A-Za-z0-9_\-./]+/g)) {
    const u = m[0];
    if (!/\.[0-9a-f]{8}\.[a-z0-9]+$/i.test(u)) fail(`${p.url}: asset URL without content hash: ${u}`);
  }

  // all pages must have preloaded fonts + stylesheet + manifest + icons
  const preloads = [...h.matchAll(/<link rel="preload" href="([^"]+)" as="font"/g)];
  if (preloads.length !== 2) fail(`${p.url}: expected 2 preloaded fonts, found ${preloads.length}`);
  if (!/<link rel="stylesheet" href="\/assets\/css\//.test(h)) fail(`${p.url}: missing stylesheet`);
  if (!/<link rel="manifest" href="\/site.webmanifest">/.test(h)) fail(`${p.url}: missing manifest link`);
  if (!/<link rel="icon" href="\/favicon.ico"/.test(h)) fail(`${p.url}: missing favicon link`);
  if (!/<link rel="apple-touch-icon" href="\/apple-touch-icon.png">/.test(h)) fail(`${p.url}: missing apple touch icon`);

  // header checks
  for (const need of ['How it works', 'For guests', 'For businesses', 'Questions', 'Get the app']) {
    if (p.lang === 'en' && !is404 && !h.includes(`>${need}<`)) fail(`${p.url}: header missing "${need}"`);
  }
  for (const need of ['كيف يعمل', 'للزبون', 'للمحل', 'الأسئلة', 'حمّل التطبيق']) {
    if (p.lang === 'ar' && !h.includes(`>${need}<`)) fail(`${p.url}: header missing "${need}"`);
  }
  if (!/id="mobile-menu"/.test(h) || !/aria-expanded="false"/.test(h) || !/aria-controls="menu-panel"/.test(h)) fail(`${p.url}: mobile menu structure missing`);
}

/* ---------- CSS / JS sanity ---------- */
const cssFiles = fs.readdirSync(path.join(distDir, 'assets', 'css')).map((f) => path.join(distDir, 'assets', 'css', f));
if (!cssFiles.length) fail('No CSS output');
for (const f of cssFiles) {
  const css = fs.readFileSync(f, 'utf8');
  if (/https?:\/\//.test(css)) fail(`CSS contains external URL: ${path.basename(f)}`);
  for (const m of css.matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
    const u = m[1];
    if (u.startsWith('data:')) continue;
    if (!u.startsWith('/assets/')) fail(`CSS url not internal: ${u}`);
    else if (!resolveInternal(u)) fail(`CSS missing resource: ${u}`);
    else if (!/\.[0-9a-f]{8}\.[a-z0-9]+$/i.test(u)) fail(`CSS asset not hashed: ${u}`);
  }
  if (/@import/.test(css)) fail('CSS contains @import');
}
const jsFiles = [];
(function walkJs(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkJs(full);
    else jsFiles.push(full);
  }
})(path.join(distDir, 'assets', 'js'));
if (!jsFiles.length) fail('No JS output');
for (const f of jsFiles) {
  const js = fs.readFileSync(f, 'utf8');
  const isJoin = f.includes(`${path.sep}join${path.sep}`);
  // The join page legitimately names the stream host (connect-src) and Google Play (a link href).
  // The bundled app look module also carries the app config's localhost CSP source strings; never fetched.
  const stripped = isJoin
    ? js.split('https://qalart-22edwadwq134r.quantomatter.uk').join('')
        .split('https://play.google.com/store/apps/details?id=com.qalart').join('')
        .split('http://www.w3.org/2000/svg').join('')
        .split('http://10.0.2.2:*').join('')
        .split('http://localhost:*').join('')
    : js;
  if (/https?:\/\//.test(stripped)) fail('JS contains external URL');
  if (!/\.[0-9a-f]{8}\.(js|mjs)$/.test(path.basename(f))) fail('JS filename is not hashed');
}

/* ---------- legal English exactness ---------- */
const worker = fs.readFileSync(path.resolve(__dirname, '..', 'worker', 'src', 'public-pages.ts'), 'utf8');
function workerBody(fn) {
  const start = worker.indexOf(`function ${fn}()`);
  const b = worker.indexOf('body: `', start);
  const s = b + 7;
  const e = worker.indexOf('`', s);
  return worker.slice(s, e);
}
const legalFn = { privacy: 'privacyPolicyPage', terms: 'termsPage', 'delete-account': 'deleteAccountPage', support: 'supportPage' };
const change1Old = 'Data is processed only by core infrastructure providers required to operate Qalart (such as Google Firebase for authentication/push notifications and Cloudflare for API/database hosting), strictly under encrypted HTTPS connections.';
const change1New = 'Data is processed only by core infrastructure providers required to operate Qalart (such as Google Firebase for authentication/push notifications, Cloudflare for API/database hosting, and Oracle Cloud for image storage and live updates), strictly under encrypted HTTPS connections.';
const change2Old = 'Tap the <strong>Menu</strong> button (top-left) and select <strong>Settings</strong>.';
const change2New = 'Tap the <strong>Menu</strong> button and select <strong>Settings</strong>.';
for (const key of Object.keys(legalFn)) {
  const p = pageByUrl.get('/' + key);
  if (!p) { fail(`Missing legal page /${key}`); continue; }
  const h = p.html;
  const headCopyM = h.match(/<div class="legal-head-copy">([\s\S]*?)<div class="lh-art"/);
  if (!headCopyM) { fail(`${p.url}: legal head copy not found`); continue; }
  const headCopy = headCopyM[1]
    .replace(/<p class="legal-note">[\s\S]*?<\/p>/, '')
    .replace(/<p class="legal-meta">[\s\S]*?<\/p>/, '')
    .replace(/<div class="quick-links">[\s\S]*?<\/div>/, '');
  const bodyM = h.match(/<article class="legal-body">([\s\S]*?)<\/article>/);
  if (!bodyM) { fail(`${p.url}: legal body not found`); continue; }
  const actual = textOf(headCopy + ' ' + bodyM[1]);

  let src = workerBody(legalFn[key]);
  const heroM = src.match(/<section class="hero">([\s\S]*?)<\/section>/);
  const hero = heroM[1];
  const h1 = (hero.match(/<h1>([\s\S]*?)<\/h1>/) || [])[1] || '';
  const lead = (hero.match(/<p class="lead">([\s\S]*?)<\/p>/) || [])[1] || '';
  const cta = (hero.match(/<a class="btn"[^>]*>[\s\S]*?<\/a>/) || [''])[0];
  let rest = src.replace(heroM[0], '');
  let exp = (h1 + ' ' + lead + ' ' + cta + ' ' + rest);
  if (key === 'privacy') {
    if (!exp.includes(change1Old)) fail('privacy: source text 4 not found');
    exp = exp.replace(change1Old, change1New);
  }
  if (key === 'delete-account') {
    if (!exp.includes(change2Old)) fail('delete-account: source step text not found');
    exp = exp.replace(change2Old, change2New);
  }
  const expected = textOf(exp);
  if (actual !== expected) {
    let i = 0;
    while (i < actual.length && i < expected.length && actual[i] === expected[i]) i++;
    fail(`${p.url}: English legal text differs from source at ${i}: actual="${actual.slice(Math.max(0, i - 60), i + 80)}" expected="${expected.slice(Math.max(0, i - 60), i + 80)}"`);
  }
  // dates
  if (key === 'privacy' || key === 'terms') {
    if (!h.includes('Effective Date: April 2026')) fail(`${p.url}: missing Effective Date: April 2026`);
  }
  if (!h.includes('Last updated: 1 January 2027')) fail(`${p.url}: missing Last updated: 1 January 2027`);
  if (/\(top-left\)/.test(h)) fail(`${p.url}: still contains (top-left)`);
  if (key === 'privacy' && !h.includes('Oracle Cloud for image storage and live updates')) fail(`${p.url}: missing privacy change 1`);

  // Arabic mirror structure + notice
  const par = pageByUrl.get('/ar/' + key);
  if (!par) fail(`Missing Arabic legal page /ar/${key}`);
  else {
    if (!par.html.includes('النص الإنجليزي هو المعتمد')) fail(`/ar/${key}: missing English prevails notice`);
    const engCards = (h.match(/class="legal-card"/g) || []).length;
    const arCards = (par.html.match(/class="legal-card"/g) || []).length;
    if (engCards !== arCards) fail(`/ar/${key}: legal section count ${arCards} != English ${engCards}`);
    if (!par.html.includes('آخر تحديث: 1 يناير 2027')) fail(`/ar/${key}: missing Arabic last updated`);
    if (key === 'privacy' || key === 'terms') {
      if (!par.html.includes('تاريخ السريان: أبريل 2026')) fail(`/ar/${key}: missing Arabic effective date`);
    }
  }
}

// Delete page first screen facts + mobile table data labels
const delHtml = pageByUrl.get('/delete-account')?.html || '';
for (const need of ['Qalart', 'Quantomatter', 'in the Qalart app', 'without opening the app', 'support@quantomatter.uk', 'Data deleted and retention period', '0 days (deleted immediately)']) {
  if (!delHtml.includes(need)) fail(`/delete-account: missing required delete info "${need}"`);
}
if (!/data-label="Data category"/.test(delHtml)) fail('/delete-account: table cells missing data-label for phone rows');
if (!/data-label="فئة البيانات"/.test(pageByUrl.get('/ar/delete-account')?.html || '')) fail('/ar/delete-account: table cells missing Arabic data-label');

/* ---------- other root files ---------- */
// _redirects
const redirects = fs.existsSync(path.join(distDir, '_redirects')) ? fs.readFileSync(path.join(distDir, '_redirects'), 'utf8') : '';
for (const line of ['/home / 301', '/privacy-policy /privacy 301', '/terms-of-service /terms 301', '/account-deletion /delete-account 301', '/contact /support 301']) {
  if (!redirects.includes(line)) fail(`_redirects missing: ${line}`);
}
// _headers
const headersTxt = fs.existsSync(path.join(distDir, '_headers')) ? fs.readFileSync(path.join(distDir, '_headers'), 'utf8') : '';
for (const need of [
  "Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options: nosniff', 'Referrer-Policy: strict-origin-when-cross-origin',
  'Permissions-Policy: camera=(), microphone=(), geolocation=()', 'max-age=31536000', 'Cache-Control: public, max-age=300'
]) if (!headersTxt.includes(need)) fail(`_headers missing: ${need}`);
if (headersTxt.includes('unsafe-inline')) fail('_headers contains unsafe-inline');

// robots.txt
const robots = fs.existsSync(path.join(distDir, 'robots.txt')) ? fs.readFileSync(path.join(distDir, 'robots.txt'), 'utf8') : '';
for (const bot of ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'PerplexityBot', 'Google-Extended', 'Bingbot', 'Applebot']) {
  if (!robots.includes(`User-agent: ${bot}`)) fail(`robots.txt missing bot ${bot}`);
}
if (!robots.includes('Disallow: /api/')) fail('robots.txt missing Disallow: /api/');
if (!robots.includes(`Sitemap: ${base}/sitemap.xml`)) fail('robots.txt missing sitemap line');

// sitemap.xml
const sitemapPath = path.join(distDir, 'sitemap.xml');
if (!fs.existsSync(sitemapPath)) fail('sitemap.xml missing');
else {
  const sm = fs.readFileSync(sitemapPath, 'utf8');
  const locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const expectedLocs = [];
  for (const pg of PAGES) for (const l of ['en', 'ar']) expectedLocs.push(base + pUrl(l, pg.slug));
  for (const loc of expectedLocs) if (!locs.includes(loc)) fail(`sitemap missing ${loc}`);
  for (const loc of locs) if (!expectedLocs.includes(loc)) fail(`sitemap has extra ${loc}`);
  if (new Set(locs).size !== locs.length) fail('sitemap has duplicate URLs');
  if (!/<lastmod>2026-12-30<\/lastmod>/.test(sm)) fail('sitemap missing real lastmod');
  for (const loc of locs) {
    const url = loc.slice(base.length);
    if (!resolveInternal(url)) fail(`sitemap URL has no built page: ${loc}`);
  }
  const altCount = (sm.match(/<xhtml:link\b/g) || []).length;
  if (altCount !== locs.length * 3) fail(`sitemap alternates count ${altCount} != ${locs.length * 3}`);
  if (locs.some((l) => l.includes('404'))) fail('sitemap must not contain 404');
}

// llms
const llmsPath = path.join(distDir, 'llms.txt');
const llmsFullPath = path.join(distDir, 'llms-full.txt');
if (!fs.existsSync(llmsPath)) fail('llms.txt missing');
else {
  const t = fs.readFileSync(llmsPath, 'utf8');
  if (!t.includes('Qalart') || !t.includes('queue management app')) fail('llms.txt content weak');
  for (const pg of PAGES) for (const l of ['en', 'ar']) if (!t.includes(base + pUrl(l, pg.slug))) fail(`llms.txt missing page ${pUrl(l, pg.slug)}`);
}
if (!fs.existsSync(llmsFullPath)) fail('llms-full.txt missing');
else {
  const t = fs.readFileSync(llmsFullPath, 'utf8');
  for (const pg of PAGES) if (!t.includes(base + pUrl('en', pg.slug))) fail(`llms-full.txt missing English page ${pg.slug || '/'}`);
  if (!t.includes('Privacy Policy') || !t.includes('Data is processed only')) fail('llms-full.txt missing legal text');
  if (t.length < 5000) fail('llms-full.txt unexpectedly short');
}

// guests have a web page: the old "no web version" wording must not come back
const forbiddenGuestWeb = ['no web version', 'نسخة ويب للزبائن'];
for (const p of pages) {
  const h = p.html.toLowerCase();
  for (const f of forbiddenGuestWeb) if (h.includes(f)) fail(`${p.url}: forbidden guest web text "${f}"`);
}
for (const [label, fpath] of [['llms.txt', llmsPath], ['llms-full.txt', llmsFullPath]]) {
  if (!fs.existsSync(fpath)) continue;
  const t = fs.readFileSync(fpath, 'utf8').toLowerCase();
  for (const f of forbiddenGuestWeb) if (t.includes(f)) fail(`${label}: forbidden guest web text "${f}"`);
}

// icons / manifest
for (const f of ['favicon.ico', 'apple-touch-icon.png', 'site.webmanifest']) {
  if (!fs.existsSync(path.join(distDir, f))) fail(`Missing root file ${f}`);
}
if (fs.existsSync(path.join(distDir, 'site.webmanifest'))) {
  try {
    const m = JSON.parse(fs.readFileSync(path.join(distDir, 'site.webmanifest'), 'utf8'));
    if (!Array.isArray(m.icons) || m.icons.length < 2) fail('site.webmanifest missing icons');
    for (const ic of m.icons || []) if (!resolveInternal(ic.src)) fail(`site.webmanifest icon missing: ${ic.src}`);
  } catch (e) { fail('site.webmanifest invalid JSON: ' + e.message); }
}

/* ---------- web join page (/j/<CODE>) ---------- */
{
  const joinHtmlPath = path.join(distDir, 'join.html');
  if (!fs.existsSync(joinHtmlPath)) fail('dist/join.html missing');
  else {
    const h = fs.readFileSync(joinHtmlPath, 'utf8');
    for (const need of [
      'width=device-width, initial-scale=1, viewport-fit=cover',
      '<meta name="robots" content="noindex">',
      '<meta name="mobile-web-app-capable" content="yes">',
      '<meta name="apple-mobile-web-app-capable" content="yes">',
      '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
      '<link rel="manifest" href="/join.webmanifest">',
    ]) if (!h.includes(need)) fail(`join.html missing: ${need}`);
    const scripts = [...h.matchAll(/<script\b[^>]*>/g)].map((m) => m[0]);
    if (scripts.length !== 1 || !/type="module"/.test(scripts[0]) || !/src="\/assets\/js\/join\/page\.[0-9a-f]{8}\.mjs"/.test(scripts[0])) {
      fail(`join.html: expected one hashed module script, found ${scripts.join(' | ')}`);
    }
    if (!/<link rel="stylesheet" href="\/assets\/css\/join\.[0-9a-f]{8}\.css">/.test(h)) fail('join.html: missing hashed join stylesheet');
    if (/<script\b[^>]*>(?![\s\S]*?<\/script>)/.test(h.replace(/<script[^>]*><\/script>/g, ''))) fail('join.html: inline script content found');
    if (/\sstyle\s*=/.test(h)) fail('join.html: inline style attribute found');
    if (/<style\b/i.test(h)) fail('join.html: inline style block found');
    if (/\son[a-z]+\s*=/i.test(h)) fail('join.html: inline event handler found');
    if (h.includes('unsafe-inline')) fail('join.html: unsafe-inline found');
    for (const m of h.matchAll(/\/assets\/[A-Za-z0-9_\-./]+/g)) {
      if (!/\.[0-9a-f]{8}\.[a-z0-9]+$/i.test(m[0])) fail(`join.html: asset URL without content hash: ${m[0]}`);
      else if (!resolveInternal(m[0])) fail(`join.html: missing asset ${m[0]}`);
    }
  }
  // manifest: fixed path, icons resolve, and no start_url (the added-from /j/<CODE> address is the start)
  const joinManifestPath = path.join(distDir, 'join.webmanifest');
  if (!fs.existsSync(joinManifestPath)) fail('dist/join.webmanifest missing');
  else {
    try {
      const m = JSON.parse(fs.readFileSync(joinManifestPath, 'utf8'));
      if ('start_url' in m) fail('join.webmanifest must not have start_url');
      if (!Array.isArray(m.icons) || m.icons.length < 2) fail('join.webmanifest missing icons');
      for (const ic of m.icons || []) if (!resolveInternal(ic.src)) fail(`join.webmanifest icon missing: ${ic.src}`);
    } catch (e) { fail('join.webmanifest invalid JSON: ' + e.message); }
  }
  // service worker at a fixed path, with hashed icon URLs baked in
  const swPath = path.join(distDir, 'join-sw.js');
  if (!fs.existsSync(swPath)) fail('dist/join-sw.js missing');
  else {
    const sw = fs.readFileSync(swPath, 'utf8');
    if (!sw.includes("addEventListener('push'")) fail('join-sw.js: no push listener');
    if (sw.includes('__ICON')) fail('join-sw.js: unreplaced icon token');
    for (const m of sw.matchAll(/\/assets\/[A-Za-z0-9_\-./]+/g)) {
      if (!resolveInternal(m[0])) fail(`join-sw.js: missing asset ${m[0]}`);
    }
  }
  // Android App Links: exact package + Play signing fingerprint, no redirect (a plain file)
  const assetlinksPath = path.join(distDir, '.well-known', 'assetlinks.json');
  if (!fs.existsSync(assetlinksPath)) fail('dist/.well-known/assetlinks.json missing');
  else {
    try {
      const links = JSON.parse(fs.readFileSync(assetlinksPath, 'utf8'));
      const fp = '9B:05:80:08:6F:9B:E8:45:BA:BF:A5:C7:68:E8:7D:B8:B2:21:43:02:45:C5:87:30:3A:11:E2:20:56:20:E3:88';
      const hit = links.find((l) => l.target && l.target.package_name === 'com.qalart');
      if (!hit) fail('assetlinks.json: no com.qalart target');
      else if (!(hit.target.sha256_cert_fingerprints || []).includes(fp)) fail('assetlinks.json: wrong certificate fingerprint');
    } catch (e) { fail('assetlinks.json invalid JSON: ' + e.message); }
  }
  // join JS modules: hashed names, imports resolve to hashed siblings, chime + pictures copied
  const joinJsDir = path.join(distDir, 'assets', 'js', 'join');
  if (!fs.existsSync(joinJsDir)) fail('dist/assets/js/join missing');
  else {
    const names = fs.readdirSync(joinJsDir);
    const hashes = new Set(names.map((n) => (n.match(/\.([0-9a-f]{8})\.mjs$/) || [])[1]));
    if (hashes.size !== 1 || [...hashes][0] === undefined) fail(`join JS modules must share ONE hash, found ${[...hashes].join(', ')}`);
    for (const need of ['page', 'api', 'state', 'strings', 'push', 'sound', 'look', 'assets', 'menu-look']) {
      if (!names.some((n) => n.startsWith(need + '.'))) fail(`join JS missing module ${need}`);
    }
    for (const n of names) {
      const text = fs.readFileSync(path.join(joinJsDir, n), 'utf8');
      for (const m of text.matchAll(/from\s+'\.\/([^']+)'/g)) {
        if (!names.includes(m[1])) fail(`join JS ${n}: import target missing ${m[1]}`);
      }
      for (const m of text.matchAll(/import\(\s*'\.\/([^']+)'\s*\)/g)) {
        if (!names.includes(m[1])) fail(`join JS ${n}: dynamic import target missing ${m[1]}`);
      }
    }
    const menuLookMod = names.find((n) => n.startsWith('menu-look.'));
    if (menuLookMod) {
      const bundle = fs.readFileSync(path.join(joinJsDir, menuLookMod), 'utf8');
      if (bundle.length > 256 * 1024) fail(`join menu-look bundle too large: ${bundle.length}`);
      if (!bundle.includes('/assets/library')) fail('join menu-look bundle: lookForItem library paths missing');
      const pageMod = names.find((n) => n.startsWith('page.'));
      const pageText = pageMod ? fs.readFileSync(path.join(joinJsDir, pageMod), 'utf8') : '';
      if (!pageText.includes(`import('./${menuLookMod}')`)) fail('join page: menu-look must be lazily imported by its hashed name');
    }
    const assetsMod = names.find((n) => n.startsWith('assets.'));
    if (assetsMod) {
      const text = fs.readFileSync(path.join(joinJsDir, assetsMod), 'utf8');
      for (const m of text.matchAll(/\/assets\/[A-Za-z0-9_\-./]+/g)) {
        if (!resolveInternal(m[0])) fail(`join assets module: missing file ${m[0]}`);
      }
      if (!text.includes('qalart_sound_01_brass_bell')) fail('join assets module: app chime not copied');
    }
  }
  // texture classes: one per library m_ picture
  const joinCssFile = fs.readdirSync(path.join(distDir, 'assets', 'css')).find((n) => n.startsWith('join.'));
  if (!joinCssFile) fail('join stylesheet missing');
  else {
    const css = fs.readFileSync(path.join(distDir, 'assets', 'css', joinCssFile), 'utf8');
    const texCount = (css.match(/\.tex-[a-z]+\d+\{/g) || []).length;
    if (texCount !== 72) fail(`join stylesheet: expected 72 texture classes, found ${texCount}`);
  }
  // worker routing + CSP: code pattern, exactly one CSP set in worker.mjs, x-real-ip from Cloudflare only
  const workerSrc = fs.readFileSync(path.join(__dirname, 'worker.mjs'), 'utf8');
  if (!workerSrc.includes('/^\\/j\\/([A-Za-z0-9]{6,16})$/')) fail('worker.mjs: /j/<CODE> pattern missing');
  const cspSets = workerSrc.match(/headers\.set\("content-security-policy"/g) || [];
  if (cspSets.length !== 1) fail(`worker.mjs: expected exactly one CSP set, found ${cspSets.length}`);
  for (const need of [
    "img-src 'self' data: https://qalart-22edwadwq134r.quantomatter.uk",
    "connect-src 'self' https://qalart-22edwadwq134r.quantomatter.uk",
    "worker-src 'self'", "manifest-src 'self'", "media-src 'self' data:", 'new URL("/join", url.origin)',
    'headers.delete("x-real-ip")', 'headers.set("x-real-ip", cfIp)',
    'cf-connecting-ip',
  ]) if (!workerSrc.includes(need)) fail(`worker.mjs missing: ${need}`);
  if (workerSrc.includes('unsafe-inline')) fail('worker.mjs: CSP contains unsafe-inline');
  if (headersTxt.includes('connect-src')) fail('_headers must not carry a second CSP for /j/* (worker.mjs owns it)');

  // Copied-data drift: the join page's look data and COPIED texts are copies of the app's;
  // fail when they differ from apps/mobile/src/v3/look and packages/shared/src/i18n.ts.
  {
    const { LIBRARY, TEXTURE_COLOURS, ABSTRACT } = await import('./src/join/look-data.mjs');
    const { COLORS } = await import('./src/join/look.mjs');
    const { COPIED } = await import('./src/join/strings-data.mjs');
    const repoRoot = path.resolve(__dirname, '..', '..');
    const lookTs = fs.readFileSync(path.join(repoRoot, 'apps/mobile/src/v3/look/index.ts'), 'utf8').replace(/\r\n/g, '\n');
    const appLibrary = [...lookTs.matchAll(/makeEntry\('([^']+)',\s*'([^']+)',\s*'([^']+)'/g)].map((m) => [m[1], m[2], m[3]]);
    if (JSON.stringify(appLibrary) !== JSON.stringify(LIBRARY)) fail('join look-data: LIBRARY differs from apps/mobile/src/v3/look');
    const appAbstract = [...lookTs.matchAll(/\{ index: \d+, colorKey: '([^']+)', id: '([^']+)'/g)].map((m) => [m[2], m[1]]);
    if (JSON.stringify(appAbstract) !== JSON.stringify(ABSTRACT)) fail('join look-data: ABSTRACT differs from apps/mobile/src/v3/look');
    const texTs = fs.readFileSync(path.join(repoRoot, 'apps/mobile/src/v3/look/texture-colours.ts'), 'utf8');
    const appTextures = {};
    for (const m of texTs.matchAll(/(\w+): '([^']*)'/g)) appTextures[m[1]] = m[2];
    if (JSON.stringify(appTextures) !== JSON.stringify(TEXTURE_COLOURS)) fail('join look-data: TEXTURE_COLOURS differs from apps/mobile/src/v3/look/texture-colours.ts');
    const colorBlock = (lookTs.match(/LIBRARY_COLORS[^=]*=\s*\{([\s\S]*?)\n\};/) || [])[1] || '';
    const appColors = {};
    for (const m of colorBlock.matchAll(/(\w): \{ bg: '([^']+)', ink: '([^']+)' \}/g)) appColors[m[1]] = { bg: m[2], ink: m[3] };
    if (JSON.stringify(appColors) !== JSON.stringify(COLORS)) fail('join look COLORS differs from apps/mobile/src/v3/look LIBRARY_COLORS');

    // Copied texts that are different on purpose, as `${locale}:${key}`. None today:
    // every COPIED text matches i18n.ts exactly. Add an entry only with a deliberate reason.
    const INTENTIONAL_COPY_DIFFERENCES = new Set([]);
    const i18nTs = fs.readFileSync(path.join(repoRoot, 'packages/shared/src/i18n.ts'), 'utf8').replace(/\r\n/g, '\n');
    const bundleDefs = [
      ['en', 'EN_MESSAGES'], ['ar', 'AR_MESSAGES'], ['fr', 'FR_MESSAGES'],
      ['es', 'ES_MESSAGES'], ['de', 'DE_MESSAGES'], ['tr', 'TR_MESSAGES'],
    ].map(([loc, name]) => ({ loc, start: i18nTs.indexOf(name) }));
    const unesc = (s) => s.replace(/\\'/g, "'").replace(/\\\\/g, '\\');
    bundleDefs.forEach(({ loc, start }, i) => {
      const end = i + 1 < bundleDefs.length ? bundleDefs[i + 1].start : i18nTs.length;
      const src = {};
      for (const m of i18nTs.slice(start, end).matchAll(/'((?:[^'\\]|\\.)*)'\s*:\s*'((?:[^'\\]|\\.)*)'/g)) src[unesc(m[1])] = unesc(m[2]);
      for (const [key, value] of Object.entries(COPIED[loc] || {})) {
        if (INTENTIONAL_COPY_DIFFERENCES.has(`${loc}:${key}`)) continue;
        if (src[key] !== value) fail(`join strings-data: ${loc}.${key} differs from packages/shared/src/i18n.ts`);
      }
    });
  }
}

/* ---------- output static result so far ---------- */
if (errors.length) {
  console.log(`STATIC FAIL (${errors.length})`);
  for (const e of errors.slice(0, 80)) console.log('  - ' + e);
  if (errors.length > 80) console.log(`  ... ${errors.length - 80} more`);
  process.exit(1);
}
console.log('STATIC PASS');

/* ---------- browser checks (Playwright for Python) ---------- */
function contentType(f) {
  const ext = path.extname(f).toLowerCase();
  return { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8' }[ext] || 'application/octet-stream';
}
const headerLines = {};
{
  let block = null;
  for (const line of headersTxt.split(/\r?\n/)) {
    if (!line.trim()) { block = null; continue; }
    if (line.startsWith('  ') && block) {
      const t = line.trim();
      if (t.startsWith('!')) { headerLines[block][t] = null; continue; }
      const i = t.indexOf(':');
      headerLines[block][t.slice(0, i).trim()] = t.slice(i + 1).trim();
    }
    else { block = line.trim(); headerLines[block] = {}; }
  }
}
const globalHeaders = headerLines['/*'] || {};
const assetHeaders = headerLines['/assets/*'] || {};
let baseUrl = '';
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = resolveInternal(u);
  if (!f) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end('Not found');
    return;
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', contentType(f));
  for (const [k, v] of Object.entries(globalHeaders)) res.setHeader(k, v);
  if (u.startsWith('/assets/')) for (const [k, v] of Object.entries(assetHeaders)) {
    if (k.startsWith('!')) res.removeHeader(k.slice(1).trim());
    else res.setHeader(k, v);
  }
  fs.createReadStream(f).pipe(res);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
baseUrl = `http://127.0.0.1:${server.address().port}`;

const checkPaths = pages.map((p) => ({ url: p.url, lang: p.lang, key: p.slug }));
const env = { ...process.env, CHECK_PATHS: JSON.stringify(checkPaths), PYTHONIOENCODING: 'utf8' };
const child = spawn('python', [path.join(__dirname, 'tools', 'check_browser.py'), baseUrl], { env });
let childOut = '';
let childErr = '';
child.stdout.on('data', (d) => { childOut += d.toString(); });
child.stderr.on('data', (d) => { childErr += d.toString(); });
const code = await new Promise((resolve) => {
  child.on('error', (e) => { fail('Could not run Playwright Python script: ' + e.message); resolve(-1); });
  child.on('close', (c) => resolve(c));
});
server.close();
if (childOut) process.stdout.write(childOut);
if (childErr) process.stderr.write(childErr);
if (code !== 0 && code !== -1) fail(`Browser checks failed with exit code ${code}`);

/* ---------- web join page browser check (own fake API + screenshots) ---------- */
{
  const os = await import('node:os');
  const joinOut = process.env.JOIN_CHECK_OUT || fs.mkdtempSync(path.join(os.tmpdir(), 'qalart-join-check-'));
  const joinEnv = { ...process.env, PYTHONIOENCODING: 'utf8', JOIN_CHECK_OUT: joinOut };
  const joinChild = spawn('python', [path.join(__dirname, 'tools', 'check_join.py')], { env: joinEnv });
  let joinOutText = '';
  let joinErrText = '';
  joinChild.stdout.on('data', (d) => { joinOutText += d.toString(); });
  joinChild.stderr.on('data', (d) => { joinErrText += d.toString(); });
  const joinCode = await new Promise((resolve) => {
    joinChild.on('error', (e) => { fail('Could not run join browser script: ' + e.message); resolve(-1); });
    joinChild.on('close', (c) => resolve(c));
  });
  if (joinOutText) process.stdout.write(joinOutText);
  if (joinErrText) process.stderr.write(joinErrText);
  if (joinCode !== 0 && joinCode !== -1) fail(`Join browser checks failed with exit code ${joinCode} (screenshots: ${joinOut})`);
}

if (errors.length) {
  console.log(`FAIL (${errors.length})`);
  for (const e of errors.slice(0, 60)) console.log('  - ' + e);
  process.exit(1);
}
if (warnings.length) {
  console.log(`WARN (${warnings.length})`);
  for (const w of [...new Set(warnings)].slice(0, 10)) console.log('  - ' + w);
}
console.log('PASS');
