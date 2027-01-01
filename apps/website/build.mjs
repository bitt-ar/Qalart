import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import { SITE, PAGES, META, COPY, BOARD, FEATURES, GUESTS, BUSINESSES, FAQ, LEGAL_AR } from './src/content.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.join(__dirname, 'src');
const distDir = path.join(__dirname, 'dist');
const assetsDir = path.join(srcDir, 'assets');
const base = SITE.base;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const decodeEnt = (s) => String(s)
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&middot;/g, '·').replace(/&rarr;/g, '→')
  .replace(/&ldquo;/g, '“').replace(/&rdquo;/g, '”').replace(/&lsquo;/g, '‘').replace(/&rsquo;/g, '’')
  .replace(/&copy;/g, '©').replace(/&hellip;/g, '…').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
const stripTags = (s) => decodeEnt(String(s).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const hash8 = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 8);

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(distDir, { recursive: true });

/* ---------- hashed assets ---------- */
const assets = {};
function walk(dir, rel = '') {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? rel + '/' + ent.name : ent.name;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(full, r);
    else if (r !== 'dims.json') {
      const buf = fs.readFileSync(full);
      const ext = path.extname(r);
      const outRel = `${r.slice(0, -ext.length)}.${hash8(buf)}${ext}`;
      const outFull = path.join(distDir, 'assets', outRel);
      fs.mkdirSync(path.dirname(outFull), { recursive: true });
      fs.writeFileSync(outFull, buf);
      assets[r] = { url: '/assets/' + outRel, outRel };
    }
  }
}
walk(assetsDir);
const dims = JSON.parse(fs.readFileSync(path.join(assetsDir, 'dims.json'), 'utf8'));

function assetUrl(key) {
  if (!assets[key]) throw new Error('Missing asset: ' + key);
  return assets[key].url;
}
function dimsOf(key) {
  if (!dims[key]) throw new Error('Missing dims for: ' + key);
  return dims[key];
}
const srcsetOf = (pairs) => pairs.map(([k, w]) => `${assetUrl(k)} ${w}w`).join(', ');

function imgTag(key, opts = {}) {
  const [w, h] = dimsOf(key);
  const at = [];
  if (opts.cls) at.push(`class="${esc(opts.cls)}"`);
  at.push(`src="${assetUrl(key)}"`);
  if (opts.srcset) at.push(`srcset="${esc(opts.srcset)}"`);
  if (opts.sizes) at.push(`sizes="${esc(opts.sizes)}"`);
  at.push(`width="${opts.width || w}"`, `height="${opts.height || h}"`);
  at.push(`alt="${esc(opts.alt ?? '')}"`);
  if (opts.loading) at.push(`loading="${opts.loading}"`);
  if (opts.decoding) at.push(`decoding="${opts.decoding}"`);
  if (opts.fetchpriority) at.push(`fetchpriority="${opts.fetchpriority}"`);
  if (opts.id) at.push(`id="${opts.id}"`);
  if (opts.hidden) at.push('hidden');
  if (opts.attrs) at.push(opts.attrs);
  return `<img ${at.join(' ')}>`;
}

function replaceAssetRefs(text) {
  return text.replace(/\/assets\/([A-Za-z0-9_\-./]+)/g, (m, key) => assetUrl(key));
}

const cssFinal = replaceAssetRefs(fs.readFileSync(path.join(srcDir, 'styles.css'), 'utf8'));
const cssOut = `css/site.${hash8(cssFinal)}.css`;
fs.mkdirSync(path.join(distDir, 'assets', 'css'), { recursive: true });
fs.writeFileSync(path.join(distDir, 'assets', cssOut), cssFinal);
const cssUrl = assetUrlFromOut(cssOut);

const jsFinal = fs.readFileSync(path.join(srcDir, 'site.js'), 'utf8');
const jsOut = `js/site.${hash8(jsFinal)}.js`;
fs.mkdirSync(path.join(distDir, 'assets', 'js'), { recursive: true });
fs.writeFileSync(path.join(distDir, 'assets', jsOut), jsFinal);
const jsUrl = assetUrlFromOut(jsOut);

function assetUrlFromOut(outRel) { return '/assets/' + outRel; }

/* root icons */
fs.writeFileSync(path.join(distDir, 'favicon.ico'), fs.readFileSync(path.join(assetsDir, 'icons', 'favicon.ico')));
fs.writeFileSync(path.join(distDir, 'apple-touch-icon.png'), fs.readFileSync(path.join(assetsDir, 'icons', 'apple-touch-icon.png')));
fs.writeFileSync(path.join(distDir, 'site.webmanifest'), JSON.stringify({
  name: 'Qalart', short_name: 'Qalart', description: COPY.en.lead.replace('Qalart is ', 'Qalart is '),
  start_url: '/', display: 'standalone', background_color: '#FFF9EF', theme_color: '#FFF9EF',
  icons: [
    { src: assetUrl('icons/icon-192.png'), sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: assetUrl('icons/icon-512.png'), sizes: '512x512', type: 'image/png', purpose: 'any' }
  ]
}, null, 2));

/* ---------- paths ---------- */
const pageByKey = Object.fromEntries(PAGES.map((p) => [p.key, p]));
function pagePath(lang, slug) {
  if (lang === 'en') return slug ? `/${slug}` : '/';
  return slug ? `/ar/${slug}` : '/ar';
}
function pageUrl(lang, slug) { return base + pagePath(lang, slug); }
function outFile(lang, slug) {
  if (lang === 'en') return slug ? `${slug}/index.html` : 'index.html';
  return slug ? `ar/${slug}/index.html` : 'ar/index.html';
}
function writePage(rel, html) {
  const full = path.join(distDir, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, html);
}

/* ---------- legal English extraction from worker ---------- */
const workerPath = path.resolve(__dirname, '..', 'worker', 'src', 'public-pages.ts');
const workerSrc = fs.readFileSync(workerPath, 'utf8');
function extractBody(fn) {
  const start = workerSrc.indexOf(`function ${fn}()`);
  if (start < 0) throw new Error('Missing worker function ' + fn);
  const b = workerSrc.indexOf('body: `', start);
  const s = b + 7;
  const e = workerSrc.indexOf('`', s);
  if (b < 0 || e < 0) throw new Error('Cannot extract body ' + fn);
  return workerSrc.slice(s, e);
}
function addTableLabels(html) {
  return html.replace(/<table>[\s\S]*?<\/table>/g, (table) => {
    const labels = [...table.matchAll(/<th>([\s\S]*?)<\/th>/g)].map((m) => stripTags(m[1]));
    return table.replace(/<tr>([\s\S]*?)<\/tr>/g, (tr, inner) => {
      if (!inner.includes('<td')) return tr;
      let i = 0;
      const next = inner.replace(/<td>/g, () => `<td data-label="${esc(labels[i++] || '')}">`);
      return `<tr>${next}</tr>`;
    });
  });
}
function extractEnglishLegal(key) {
  const fns = { privacy: 'privacyPolicyPage', terms: 'termsPage', 'delete-account': 'deleteAccountPage', support: 'supportPage' };
  const body = extractBody(fns[key]);
  const heroM = body.match(/<section class="hero">([\s\S]*?)<\/section>/);
  if (!heroM) throw new Error('No hero in ' + key);
  const hero = heroM[1];
  const h1Html = (hero.match(/<h1>([\s\S]*?)<\/h1>/) || [])[1].trim();
  const leadHtml = (hero.match(/<p class="lead">([\s\S]*?)<\/p>/) || [])[1].trim();
  const ctaM = hero.match(/<a class="btn"[^>]*>[\s\S]*?<\/a>/);
  const ctaHtml = ctaM ? ctaM[0].replace('class="btn"', 'class="bt"') : '';
  let html = body.replace(heroM[0], '').trim();
  html = html.replace(/class="card"/g, 'class="legal-card"');
  html = html.replace(/class="btn"/g, 'class="bt"');
  let idx = 0;
  html = html.replace(/<section class="legal-card">/g, () => `<section class="legal-card" id="sec-${++idx}">`);
  if (key === 'delete-account') {
    const before = 'Tap the <strong>Menu</strong> button (top-left) and select <strong>Settings</strong>.';
    const after = 'Tap the <strong>Menu</strong> button and select <strong>Settings</strong>.';
    if (!html.includes(before)) throw new Error('delete-account change 2 not found');
    html = html.replace(before, after);
  }
  if (key === 'privacy') {
    const before = 'Data is processed only by core infrastructure providers required to operate Qalart (such as Google Firebase for authentication/push notifications and Cloudflare for API/database hosting), strictly under encrypted HTTPS connections.';
    const after = 'Data is processed only by core infrastructure providers required to operate Qalart (such as Google Firebase for authentication/push notifications, Cloudflare for API/database hosting, and Oracle Cloud for image storage and live updates), strictly under encrypted HTTPS connections.';
    if (!html.includes(before)) throw new Error('privacy change 1 not found');
    html = html.replace(before, after);
  }
  html = addTableLabels(html);
  return { h1Html, leadHtml, ctaHtml, bodyHtml: html };
}

function legalData(key, lang) {
  if (lang === 'en') {
    const e = extractEnglishLegal(key);
    const date = (key === 'privacy' || key === 'terms') ? 'Effective Date: April 2026' : '';
    return {
      ...e,
      notice: '',
      metaLine: [date, `Last updated: ${SITE.updated.en}`].filter(Boolean).join(' · ')
    };
  }
  const a = LEGAL_AR[key];
  return {
    h1Html: a.h1,
    leadHtml: a.lead,
    ctaHtml: a.cta ? `<a class="bt" href="${a.cta.href}">${esc(a.cta.label)}</a>` : '',
    bodyHtml: a.body.trim(),
    notice: a.notice,
    metaLine: [a.date, `آخر تحديث: ${SITE.updated.ar}`].filter(Boolean).join(' · ')
  };
}
function tocOf(bodyHtml) {
  return [...bodyHtml.matchAll(/<section class="legal-card" id="([^"]+)">\s*<h2>([\s\S]*?)<\/h2>/g)].map((m) => ({ id: m[1], title: m[2].trim() }));
}

/* ---------- shared header / footer ---------- */
const NAV_KEYS = ['features', 'guests', 'businesses', 'faq'];
function headerHtml(lang, key, { is404 = false } = {}) {
  const c = COPY[lang];
  const other = lang === 'ar' ? 'en' : 'ar';
  const currentSlug = is404 ? '' : pageByKey[key].slug;
  const home = pagePath(lang, '');
  const link = (slug) => pagePath(lang, slug);
  const linkFor = (k) => {
    if (is404) return pagePath(lang, pageByKey[k].slug);
    return link(pageByKey[k].slug);
  };
  const cur = (k) => (!is404 && key === k) ? ' aria-current="page"' : '';
  const langSwitch = is404 ? '/ar' : pagePath(other, currentSlug);
  return `<a class="skip" href="#maincontent">${esc(c.skip)}</a>
<header class="top">
  <a class="brand" href="${home}"><img src="${assetUrl('logo/icon-ink.svg')}" width="46" height="46" alt="">Qalart</a>
  <div class="top-right">
    <nav class="mainnav" aria-label="Qalart">
      <a href="${linkFor('features')}"${cur('features')}>${esc(c.nav.how)}</a>
      <a href="${linkFor('businesses')}"${cur('businesses')}>${esc(c.nav.businesses)}</a>
      <a href="${linkFor('guests')}"${cur('guests')}>${esc(c.nav.guests)}</a>
      <a href="${linkFor('faq')}"${cur('faq')}>${esc(c.nav.faq)}</a>
      <a href="${home}#get">${esc(c.nav.get)}</a>
    </nav>
    <details class="menu" id="mobile-menu">
      <summary class="menu-btn" aria-controls="menu-panel" aria-expanded="false"><span class="open-label">${esc(c.menu)}</span><span class="close-label">${esc(c.close)}</span></summary>
      <div class="menu-panel" id="menu-panel">
        <nav class="mlinks" aria-label="Qalart">
          <a class="mlink k-a" href="${linkFor('features')}">${esc(c.nav.how)}</a>
          <a class="mlink k-f" href="${linkFor('guests')}">${esc(c.nav.guests)}</a>
          <a class="mlink k-c" href="${linkFor('businesses')}">${esc(c.nav.businesses)}</a>
          <a class="mlink k-d" href="${linkFor('faq')}">${esc(c.nav.faq)}</a>
          <a class="mlink k-e" href="${home}#get">${esc(c.nav.get)}</a>
        </nav>
        <div class="m-foot">
          <a href="${link('privacy')}">${esc(c.fPrivacy)}</a>
          <a href="${link('terms')}">${esc(c.fTerms)}</a>
          <a href="${link('support')}">${esc(c.fSupport)}</a>
          <a href="${link('delete-account')}">${esc(c.fDelete)}</a>
        </div>
      </div>
    </details>
    <a class="lang" href="${langSwitch}" aria-label="${esc(c.langLabel)}" hreflang="${other}" lang="${other}">${esc(c.langShort)}</a>
  </div>
</header>`;
}
function footerHtml(lang) {
  const c = COPY[lang];
  const link = (slug) => pagePath(lang, slug);
  return `<footer class="foot k-n">
  <p><strong>Qalart</strong> ${esc(c.fBy)} <a href="${SITE.devUrl}" rel="noopener noreferrer">${SITE.dev}</a></p>
  <nav class="fnav" aria-label="Qalart">
    <a href="${link('privacy')}">${esc(c.fPrivacy)}</a>
    <a href="${link('terms')}">${esc(c.fTerms)}</a>
    <a href="${link('support')}">${esc(c.fSupport)}</a>
    <a href="${link('delete-account')}">${esc(c.fDelete)}</a>
  </nav>
</footer>`;
}

/* ---------- JSON-LD ---------- */
function pageHeading(key, lang) {
  if (key === 'home') return COPY[lang].h1;
  if (key === 'features') return FEATURES[lang].h1;
  if (key === 'guests') return GUESTS[lang].h1;
  if (key === 'businesses') return BUSINESSES[lang].h1;
  if (key === 'faq') return FAQ[lang].h1;
  if (['privacy', 'terms', 'delete-account', 'support'].includes(key)) return stripTags(legalData(key, lang).h1Html);
  return 'Qalart';
}
function jsonLdFor(key, lang, title, desc, is404 = false) {
  const pageFull = is404 ? base + '/404.html' : pageUrl(lang, pageByKey[key].slug);
  const homeUrl = is404 ? base + '/' : pageUrl(lang, '');
  const orgId = base + '/#organization';
  const siteId = base + '/#website';
  const graph = [
    {
      '@type': 'Organization', '@id': orgId, name: 'Quantomatter', url: SITE.devUrl,
      logo: { '@type': 'ImageObject', url: base + assetUrl('logo/icon-ink.svg') }
    },
    {
      '@type': 'WebSite', '@id': siteId, name: 'Qalart', url: base + '/',
      inLanguage: ['en', 'ar'], publisher: { '@id': orgId }
    },
    {
      '@type': 'WebPage', '@id': pageFull + '#webpage', url: pageFull, name: title, description: desc,
      inLanguage: lang, isPartOf: { '@id': siteId }, about: { '@id': orgId }
    }
  ];
  if (!is404 && key !== 'home') {
    graph.push({
      '@type': 'BreadcrumbList', '@id': pageFull + '#breadcrumb',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Qalart', item: homeUrl },
        { '@type': 'ListItem', position: 2, name: stripTags(pageHeading(key, lang)), item: pageFull }
      ]
    });
  }
  if (!is404 && (key === 'home' || key === 'features')) {
    const appDesc = key === 'home' ? COPY[lang].lead : FEATURES[lang].lead;
    graph.push({
      '@type': 'MobileApplication', '@id': base + '/#mobileapp', name: 'Qalart',
      operatingSystem: 'Android', applicationCategory: 'BusinessApplication',
      installUrl: SITE.play, offers: { '@type': 'Offer', price: '0' },
      description: appDesc, publisher: { '@id': orgId }, inLanguage: ['en', 'ar']
    });
  }
  if (!is404 && key === 'faq') {
    graph.push({
      '@type': 'FAQPage', '@id': pageFull + '#faq',
      mainEntity: FAQ[lang].items.map((it) => ({
        '@type': 'Question', name: it.q,
        acceptedAnswer: { '@type': 'Answer', text: it.a }
      }))
    });
  }
  return { '@context': 'https://schema.org', '@graph': graph };
}
const ldTag = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;

/* ---------- shell ---------- */
function shell({ lang, key = null, slug = '', title, desc, mainHtml, is404 = false, ogKey = null }) {
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const c = COPY[lang];
  const canonical = is404 ? null : pageUrl(lang, slug);
  const enUrl = pageUrl('en', slug);
  const arUrl = pageUrl('ar', slug);
  const fonts = lang === 'ar'
    ? ['fonts/cairo-arabic-wght-normal.woff2', 'fonts/barlow-condensed-latin-900-normal.woff2']
    : ['fonts/cairo-latin-wght-normal.woff2', 'fonts/barlow-condensed-latin-900-normal.woff2'];
  const ogFile = ogKey || `${key}-${lang}.png`;
  const ogUrl = base + assetUrl('og/' + ogFile);
  const jsonLd = key ? jsonLdFor(key, lang, title, desc, is404) : jsonLdFor404(title, desc);
  const head = [
    '<!DOCTYPE html>',
    `<html lang="${lang}" dir="${dir}">`,
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(desc)}">`,
    is404 ? '<meta name="robots" content="noindex, follow">' : '',
    canonical ? `<link rel="canonical" href="${canonical}">` : '',
    !is404 ? `<link rel="alternate" hreflang="en" href="${enUrl}">` : '',
    !is404 ? `<link rel="alternate" hreflang="ar" href="${arUrl}">` : '',
    !is404 ? `<link rel="alternate" hreflang="x-default" href="${enUrl}">` : '',
    '<meta name="theme-color" content="#FFF9EF">',
    '<link rel="icon" href="/favicon.ico" sizes="any">',
    `<link rel="icon" type="image/svg+xml" href="${assetUrl('logo/icon-ink.svg')}">`,
    '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
    '<link rel="manifest" href="/site.webmanifest">',
    `<link rel="preload" href="${assetUrl(fonts[0])}" as="font" type="font/woff2" crossorigin>`,
    `<link rel="preload" href="${assetUrl(fonts[1])}" as="font" type="font/woff2" crossorigin>`,
    `<link rel="stylesheet" href="${cssUrl}">`,
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="Qalart">',
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    canonical ? `<meta property="og:url" content="${canonical}">` : '',
    `<meta property="og:image" content="${ogUrl}">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    `<meta property="og:image:alt" content="${esc(title)}">`,
    `<meta property="og:locale" content="${lang === 'ar' ? 'ar_AR' : 'en_US'}">`,
    `<meta property="og:locale:alternate" content="${lang === 'ar' ? 'en_US' : 'ar_AR'}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(desc)}">`,
    `<meta name="twitter:image" content="${ogUrl}">`,
    `<meta name="twitter:image:alt" content="${esc(title)}">`,
    ldTag(jsonLd),
    '</head>',
    `<body class="p-${key || 'none'}">`,
    headerHtml(lang, key, { is404 }),
    mainHtml,
    footerHtml(lang),
    `<script src="${jsUrl}" defer></script>`,
    '</body>',
    '</html>'
  ].filter(Boolean).join('\n');
  return head;
}
function jsonLdFor404(title, desc) {
  const orgId = base + '/#organization';
  const siteId = base + '/#website';
  return {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Organization', '@id': orgId, name: 'Quantomatter', url: SITE.devUrl, logo: { '@type': 'ImageObject', url: base + assetUrl('logo/icon-ink.svg') } },
      { '@type': 'WebSite', '@id': siteId, name: 'Qalart', url: base + '/', inLanguage: ['en', 'ar'], publisher: { '@id': orgId } },
      { '@type': 'WebPage', '@id': base + '/404.html#webpage', url: base + '/404.html', name: title, description: desc, inLanguage: 'en', isPartOf: { '@id': siteId } }
    ]
  };
}

/* ---------- media helpers ---------- */
function shotMedia(lang, shot, { sizesPhone = '(max-width:700px) 66vw, 380px', eager = false } = {}) {
  const c = COPY[lang];
  const alt = c.alt[shot] || c.alt[shot.split('-')[0]] || '';
  if (shot === 'tv') {
    const k = `shots/tv-${lang}.webp`;
    return `<img class="tvset" ${imgTagAttrs(k, {
      srcset: srcsetOf([[`shots/tv-${lang}-640.webp`, 640], [k, 1280]]),
      sizes: '(max-width:1100px) 100vw, 560px', alt,
      loading: eager ? 'eager' : 'lazy', decoding: 'async',
      fetchpriority: eager ? 'high' : undefined
    })}>`;
  }
  const k = `shots/${shot}-${lang}.webp`;
  return `<figure class="phone">${imgTag(k, {
    srcset: srcsetOf([[`shots/${shot}-${lang}-390.webp`, 390], [k, 640]]),
    sizes: sizesPhone, alt, loading: eager ? 'eager' : 'lazy', decoding: 'async',
    fetchpriority: eager ? 'high' : undefined
  })}</figure>`;
}
function imgTagAttrs(key, opts) {
  // returns attributes only (without <img >)
  const [w, h] = dimsOf(key);
  const at = [];
  at.push(`src="${assetUrl(key)}"`);
  if (opts.srcset) at.push(`srcset="${esc(opts.srcset)}"`);
  if (opts.sizes) at.push(`sizes="${esc(opts.sizes)}"`);
  at.push(`width="${w}"`, `height="${h}"`);
  at.push(`alt="${esc(opts.alt ?? '')}"`);
  if (opts.loading) at.push(`loading="${opts.loading}"`);
  if (opts.decoding) at.push(`decoding="${opts.decoding}"`);
  if (opts.fetchpriority) at.push(`fetchpriority="${opts.fetchpriority}"`);
  return at.join(' ');
}

/* ---------- HOME ---------- */
function homePage(lang) {
  const c = COPY[lang];
  const p = pageByKey.home;
  const cutKey = `pics/${p.cut}.webp`;
  const bigCutSrcset = srcsetOf([[`pics/${p.cut}-180.webp`, 180], [cutKey, 440]]);
  const rows = BOARD.slice(1).map((it, idx) => {
    const i = idx + 1;
    const title = c[it.key];
    const body = c[it.key + 'B'];
    const cutAlt = c.cutAlt[it.cut] || '';
    const shotAlt = c.alt[it.shot] || c.alt[it.shot.split('-')[0]] || '';
    const isTv = it.shot === 'tv';
    const cutSmall = `pics/${it.cut}-180.webp`;
    const cutOrig = `pics/${it.cut}.webp`;
    const data = [
      `data-i="${i}"`, `data-num="${it.num}"`, `data-surf="${it.surface}"`, `data-tex="${it.tex}"`,
      `data-cut="${assetUrl(cutOrig)}"`,
      `data-cut-srcset="${esc(srcsetOf([[cutSmall, 180], [cutOrig, 440]]))}"`,
      `data-cut-alt="${esc(cutAlt)}"`,
      `data-shot="${it.shot}"`,
      `data-alt="${esc(shotAlt)}"`,
      `data-title="${esc(title)}"`, `data-body="${esc(body)}"`
    ];
    if (isTv) {
      const tvKey = `shots/tv-${lang}.webp`;
      data.push(`data-tv="${assetUrl(tvKey)}"`, `data-tv-srcset="${esc(srcsetOf([[`shots/tv-${lang}-640.webp`, 640], [tvKey, 1280]]))}"`);
    } else {
      const shKey = `shots/${it.shot}-${lang}.webp`;
      data.push(`data-phone="${assetUrl(shKey)}"`, `data-phone-srcset="${esc(srcsetOf([[`shots/${it.shot}-${lang}-390.webp`, 390], [shKey, 640]]))}"`);
    }
    return `<a class="row ${it.surface}" href="#${it.id}" ${data.join(' ')}><img class="cut" src="${assetUrl(cutSmall)}" srcset="${esc(srcsetOf([[cutSmall, 180], [cutOrig, 440]]))}" sizes="52px" width="${dimsOf(cutSmall)[0]}" height="${dimsOf(cutSmall)[1]}" alt="${esc(cutAlt)}" loading="lazy" decoding="async"><span class="rtitle">${esc(title)}</span><b class="dg rn ${it.tex}" aria-hidden="true">${it.num}</b></a>`;
  }).join('\n      ');
  const revSections = BOARD.slice(1).map((it, idx) => {
    const i = idx + 1;
    const rev = i % 2 === 0 ? ' rev' : '';
    const h2 = c[it.key];
    const body = c[it.key + 'B'];
    const media = shotMedia(lang, it.shot);
    return `<section class="rv${rev} ${it.surface}" id="${it.id}">
  <div class="rv-copy"><h2>${esc(h2)}</h2><p>${esc(body)}</p></div>
  <div class="rv-art"><b class="dg ${it.tex}" aria-hidden="true">${it.num}</b>${media}</div>
</section>`;
  }).join('\n');
  const main = `<main id="maincontent">
<section class="board" id="top" aria-label="Qalart" data-num="${p.num}" data-surf="${p.surface}" data-tex="${p.tex}">
  <div class="main ${p.surface}" id="main">
    <div class="m-inner">
      <div class="m-top">
        <div class="m-brand"><span class="m-shop">${esc(c.bizn.cafe)}</span><span class="m-state">${esc(c.serving)}</span></div>
      </div>
      <div class="stage" id="stage">
        <div class="big" id="big" aria-hidden="true"><b class="rd ${p.tex}">0</b><b class="rd ${p.tex}">4</b><b class="rd ${p.tex}">2</b></div>
        <img class="cut bigcut" id="bigCut" src="${assetUrl(cutKey)}" srcset="${esc(bigCutSrcset)}" sizes="(max-width:1100px) 200px, 310px" width="${dimsOf(cutKey)[0]}" height="${dimsOf(cutKey)[1]}" alt="${esc(c.cutAlt[p.cut] || '')}" fetchpriority="high" decoding="async">
        <figure class="phone bigphone" id="bigPhone" hidden><img id="bigPhoneImg" alt="" width="640" height="1387"></figure>
        <img class="tvset bigtv" id="bigTv" alt="" width="1280" height="721" hidden>
        <div class="m-text" id="mText" hidden><p class="m-title" id="mTitle">${esc(c.shop)}</p><p id="mBody">${esc(c.shopB)}</p></div>
      </div>
    </div>
  </div>
  <aside class="side">
    <div class="side-head">${esc(c.next)}</div>
    <div class="rows" id="rows">
      ${rows}
    </div>
    <div class="side-foot"><span>${esc(c.join)}</span><strong>RB7K42</strong></div>
  </aside>
</section>
<section class="rv-intro k-w">
  <h1>${esc(c.h1)}</h1>
  <p class="lead">${esc(c.lead)}</p>
</section>
${revSections}
<section class="end k-d" id="get">
  <h2>${esc(c.endT)}</h2>
  <p>${esc(c.endB)}</p>
  <div class="cta"><a class="bt" href="${SITE.play}" rel="noopener">${esc(c.get)}</a></div>
  <p class="android">${esc(c.android)}</p>
</section>
</main>`;
  return shell({ lang, key: 'home', slug: '', title: META.home[lang].title, desc: META.home[lang].desc, mainHtml: main });
}

/* ---------- content pages: scroll scenes (features / guests / businesses) and FAQ ---------- */
const SC = {
  en: { hint: 'Scroll and the next row opens', walk: 'Scroll to walk along the street', trip: 'Scroll to follow ticket 044',
    subs: ['Tables', 'Doctors', 'Windows'], names: ['Layan', 'Sami', 'Reem'], counter: 'Counter', you: 'You',
    search: 'Search the questions', none: 'No question matches. Write to us and we will answer.',
    cats: { all: 'All', guest: 'Guests', shop: 'Shops', gear: 'TV and printing', acc: 'Account and languages' }, list: 'Questions and answers', filter: 'Filter questions' },
  ar: { hint: 'انزل ليفتح الصف التالي', walk: 'انزل لتمشي في الشارع', trip: 'انزل لتتبع التذكرة 044',
    subs: ['طاولات', 'أطباء', 'شبابيك'], names: ['ليان', 'سامي', 'ريم'], counter: 'شباك', you: 'أنت',
    search: 'ابحث في الأسئلة', none: 'لا يوجد سؤال مطابق. راسلنا وسنجيبك.',
    cats: { all: 'الكل', guest: 'للزبون', shop: 'للمحل', gear: 'التلفاز والطباعة', acc: 'الحساب واللغات' }, list: 'الأسئلة والأجوبة', filter: 'تصفية الأسئلة' }
};
const cutPic = (name, cls = '', eager = false) => imgTag(`pics/cut-${name}.webp`, {
  cls: `cut ${cls}`.trim(), srcset: srcsetOf([[`pics/cut-${name}-180.webp`, 180], [`pics/cut-${name}.webp`, 440]]),
  sizes: '(max-width:760px) 130px, 300px', alt: '', loading: eager ? 'eager' : 'lazy', decoding: 'async'
});
const shotPic = (lang, shot, cls = '', eager = false) => imgTag(`shots/${shot}-${lang}.webp`, {
  cls, srcset: srcsetOf([[`shots/${shot}-${lang}-390.webp`, 390], [`shots/${shot}-${lang}.webp`, 640]]),
  sizes: '(max-width:760px) 60vw, 360px', alt: COPY[lang].alt[shot] || '', loading: eager ? 'eager' : 'lazy', decoding: 'async',
  fetchpriority: eager ? 'high' : undefined
});
const phoneOf = (inner, cls = '') => `<figure class="ph ${cls}">${inner}</figure>`;
const digitsOf = (num, tex, cls = '') => `<b class="dg ${tex} ${cls}" aria-hidden="true">${num}</b>`;
const factsOf = (f) => `<ul class="facts">${f.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;

function endBand(lang, endLead) {
  const c = COPY[lang];
  return `<section class="end k-d" id="get">
  <h2>${esc(c.endT)}</h2>
  <p class="end-lead">${esc(endLead)}</p>
  <div class="cta"><a class="bt" href="${SITE.play}" rel="noopener">${esc(c.get)}</a></div>
  <p class="android">${esc(c.android)}</p>
</section>`;
}

/* one small scene per feature; everything moves through --q (opening) and --h (while open) */
function featureScene(lang, id) {
  const x = SC[lang], c = COPY[lang];
  switch (id) {
    case 'shop-phone': return phoneOf(shotPic(lang, 'stage') + shotPic(lang, 'stage-next', 'nx'), 'swipe');
    case 'guest-alerts': return `<i class="ring"></i><i class="ring"></i><i class="ring"></i>${phoneOf(shotPic(lang, 'turn') + '<span class="lock" aria-hidden="true"><b class="num">9:41</b></span>', 'buzz')}`;
    case 'orders': return `${phoneOf(shotPic(lang, 'menu') + shotPic(lang, 'order', 'up'), 'lift')}<div class="drops" aria-hidden="true">${['cafe0', 'cafe4', 'cafe5', 'cafe2'].map((n) => cutPic(n)).join('')}</div>`;
    case 'tv': return `${shotMedia(lang, 'tv')}<span class="voice" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><b class="num">042</b></span>`;
    case 'printing': return `<span class="slot" aria-hidden="true"></span><div class="paper">${imgTag(`shots/poster-${lang}.webp`, { srcset: srcsetOf([[`shots/poster-${lang}-390.webp`, 390], [`shots/poster-${lang}-640.webp`, 640]]), sizes: '(max-width:760px) 60vw, 380px', alt: c.alt.poster, loading: 'lazy', decoding: 'async' })}</div>`;
    case 'subqueues': return `<div class="fan" aria-hidden="true">${[['k-d', 'tex-cafe1', '044', 'TB4K7Q'], ['k-c', 'tex-clinic1', '012', 'DR8M2X'], ['k-f', 'tex-cafe0', '073', 'WN5H9C']].map((t, i) => `<div class="tick ${t[0]}"><span>${esc(x.subs[i])}</span>${digitsOf(t[2], t[1])}<em class="num">${t[3]}</em></div>`).join('')}</div>`;
    case 'team': return `<div class="desk" aria-hidden="true">${[['k-e', 'tex-cafe2', '042'], ['k-f', 'tex-cafe0', '043'], ['k-d', 'tex-cafe1', '044']].map((t, i) => `<div class="cnt ${t[0]}"><u>${esc([...x.names[i]][0])}</u><span><strong>${esc(x.names[i])}</strong>${esc(x.counter)} <b class="num">${i + 1}</b></span>${digitsOf(t[2], t[1])}</div>`).join('')}</div>`;
    case 'reports': return `<div class="bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>${phoneOf(shotPic(lang, 'reports'))}`;
    default: return `${phoneOf(shotPic(lang, 'list'), 'late')}<div class="leave" aria-hidden="true">${['retail0', 'retail1', 'retail3', 'retail4', 'cafe0', 'restaurant0'].map((n) => cutPic(n)).join('')}</div>`;
  }
}
function featuresPage(lang) {
  const d = FEATURES[lang], x = SC[lang];
  const panels = d.bands.map((b) => `<section class="fp ${b.surface} s-${b.id}" id="${b.id}">
  <a class="fp-bar" href="#${b.id}" tabindex="-1" aria-hidden="true"><span>${esc(b.title)}</span></a>
  <div class="fp-copy"><h2>${esc(b.title)}</h2><p>${esc(b.direct)}</p>${factsOf(b.facts)}</div>
  <div class="fp-art">${digitsOf(b.num, b.tex, 'trav')}${featureScene(lang, b.id)}</div>
</section>`).join('\n');
  const main = `<main id="maincontent">
<div class="fx" data-scene="fx"><div class="pin">
<section class="fp fp0 k-a">
  <div class="fp-copy"><h1>${esc(d.h1)}</h1><p class="lead">${esc(d.lead)}</p><p class="hint" aria-hidden="true">${esc(x.hint)}</p></div>
  <div class="fp-art">${digitsOf('042', 'tex-cafe0')}${cutPic('cafe0', 'cup', true)}</div>
</section>
${panels}
</div></div>
${endBand(lang, d.endLead)}
</main>`;
  return shell({ lang, key: 'features', slug: 'features', title: META.features[lang].title, desc: META.features[lang].desc, mainHtml: main });
}

function guestsPage(lang) {
  const d = GUESTS[lang], x = SC[lang], c = COPY[lang];
  const shots = d.bands.map((b) => shotPic(lang, b.shot));
  const steps = d.bands.map((b, i) => `<section class="jp ${b.surface}" id="${b.id}">${b.id === 'called' ? '<i class="ring"></i><i class="ring"></i><i class="ring"></i>' : ''}
  <div class="jp-copy"><h2>${esc(b.title)}</h2><p>${esc(b.direct)}</p>${factsOf(b.facts)}</div>
  ${digitsOf(String(i + 1), b.tex, 'jp-n')}
  <div class="jp-still">${phoneOf(shots[i])}</div>
</section>`).join('\n');
  const line = ['041', '042', '043', '044', '045', '046', '047'].map((n, i) => `<li class="tk${n === '044' ? ' me' : ''}">${digitsOf(n, ['tex-cafe0', 'tex-cafe2', 'tex-cafe5', 'tex-cafe1', 'tex-restaurant1', 'tex-salon0', 'tex-clinic1'][i])}${n === '044' ? `<span>${esc(x.you)}</span>` : ''}</li>`).join('');
  const main = `<main id="maincontent">
<div class="jr" data-scene="jr"><div class="pin">
<section class="jp jp0 k-c">
  <div class="jp-copy"><h1>${esc(d.h1)}</h1><p class="lead">${esc(d.lead)}</p><p class="hint" aria-hidden="true">${esc(x.trip)}</p></div>
  ${digitsOf('044', 'tex-cafe1', 'jp-n')}
  <div class="jp-still">${phoneOf(shotPic(lang, 'pass', '', true))}</div>
</section>
${steps}
<div class="jr-phone" aria-hidden="true">${phoneOf([shotPic(lang, 'pass', '', true), ...shots].join(''))}<div class="pops">${['cafe0', 'cafe5', 'cafe2', 'cafe3'].map((n) => cutPic(n)).join('')}</div></div>
<div class="jr-line k-n" aria-hidden="true"><span class="now">${esc(c.serving)}</span><ul>${line}</ul></div>
</div></div>
${endBand(lang, d.endLead)}
</main>`.replace(/(<div class="jr-phone"[\s\S]*?<div class="jr-line)/, (m) => m.replace(/ alt="[^"]*"/g, ' alt=""'));
  return shell({ lang, key: 'guests', slug: 'guests', title: META.guests[lang].title, desc: META.guests[lang].desc, mainHtml: main });
}

const STREET = {
  cafes: ['cafe', ['cafe0', 'cafe2', 'cafe1', 'cafe4']], restaurants: ['restaurant', ['restaurant0', 'restaurant1', 'restaurant5', 'restaurant4']],
  clinics: ['clinic', ['clinic0', 'clinic1', 'clinic3', 'clinic2']], salons: ['salon', ['salon0', 'salon3', 'salon5', 'salon4']],
  'service-centres': ['office', ['office0', 'office5', 'office1', 'office3']], shops: ['retail', ['retail0', 'retail1', 'retail3', 'retail2']]
};
function businessesPage(lang) {
  const d = BUSINESSES[lang], x = SC[lang], c = COPY[lang];
  const shops = d.sections.map((b) => {
    const [, cuts] = STREET[b.id];
    return `<section class="sp ${b.surface}" id="${b.id}">
  <div class="sp-copy"><h2>${esc(b.title)}</h2><p class="say">${esc(b.line)}</p><p>${esc(b.direct)}</p>${factsOf(b.facts)}</div>
  <div class="sp-art">${digitsOf(b.num, b.tex)}${phoneOf(shotPic(lang, b.shot))}<div class="goods" aria-hidden="true">${cuts.map((n) => cutPic(n)).join('')}</div></div>
</section>`;
  }).join('\n');
  const map = d.sections.map((b) => `<a class="${b.surface}" href="#${b.id}">${imgTag(`pics/cut-${STREET[b.id][1][0]}-180.webp`, { cls: 'cut', alt: '', loading: 'lazy', decoding: 'async' })}<span>${esc(b.title)}</span></a>`).join('');
  const main = `<main id="maincontent">
<div class="st" data-scene="st"><div class="pin"><div class="track">
<section class="sp sp0 k-d">
  <div class="sp-copy"><h1>${esc(d.h1)}</h1><p class="lead">${esc(d.lead)}</p><p class="hint" aria-hidden="true">${esc(x.walk)}</p></div>
  <div class="sp-art">${digitsOf('6', 'tex-restaurant1')}<div class="goods" aria-hidden="true">${['restaurant0', 'cafe0', 'clinic0', 'salon0', 'office0', 'retail0'].map((n) => cutPic(n, '', true)).join('')}</div></div>
</section>
${shops}
</div>
<nav class="map k-n" aria-label="${esc(c.nav.businesses)}">${map}</nav>
</div></div>
${endBand(lang, d.endLead)}
</main>`;
  return shell({ lang, key: 'businesses', slug: 'businesses', title: META.businesses[lang].title, desc: META.businesses[lang].desc, mainHtml: main });
}

const FAQ_CAT = ['acc', 'acc', 'guest', 'guest', 'guest', 'guest', 'guest', 'shop', 'gear', 'gear', 'shop', 'shop', 'shop', 'shop', 'acc', 'shop', 'acc', 'acc'];
const FAQ_CUT = ['cafe0', 'cafe5', 'retail5', 'retail1', 'office2', 'retail2', 'cafe3', 'office0', 'cafe2', 'office4', 'retail0', 'office5', 'salon3', 'cafe4', 'office1', 'restaurant0', 'office3', 'clinic5'];
function faqPage(lang) {
  const d = FAQ[lang], x = SC[lang];
  const surfaces = ['k-a', 'k-f', 'k-c', 'k-d', 'k-e', 'k-g', 'k-b', 'k-n'];
  const texs = ['tex-cafe0', 'tex-cafe1', 'tex-cafe2', 'tex-cafe5', 'tex-restaurant1', 'tex-salon0', 'tex-clinic1', 'tex-retail0', 'tex-office0'];
  const rows = d.items.map((it, i) => `<details class="faq-row ${surfaces[i % surfaces.length]}" data-cat="${FAQ_CAT[i]}">
  <summary><b class="dg faq-num ${texs[i % texs.length]}" aria-hidden="true">${String(42 + i).padStart(3, '0')}</b><span class="faq-q">${esc(it.q)}</span><span class="faq-mark" aria-hidden="true"></span></summary>
  <div class="faq-a"><p>${esc(it.a)}</p>${cutPic(FAQ_CUT[i])}</div>
</details>`).join('\n');
  const chips = Object.entries(x.cats).map(([k, v]) => `<button type="button" data-cat="${k}" aria-pressed="${k === 'all'}">${esc(v)}</button>`).join('');
  const main = `<main id="maincontent">
<section class="faq-head k-e">
  <div class="faq-top"><h1>${esc(d.h1)}</h1><p class="lead">${esc(d.lead)}</p></div>
  <b class="dg tex-cafe2 qm" aria-hidden="true">?</b>
  <form class="faq-tools" role="search" data-scene="faq"><input type="search" aria-label="${esc(x.search)}" placeholder="${esc(x.search)}" autocomplete="off"><div class="chips" role="group" aria-label="${esc(x.filter)}">${chips}</div></form>
</section>
<section class="faq-list" aria-label="${esc(x.list)}">
${rows}
<p class="faq-none" role="status" hidden>${esc(x.none)} <a href="${pagePath(lang, 'support')}">${esc(COPY[lang].fSupport)}</a></p>
</section>
${endBand(lang, COPY[lang].endB)}
</main>`;
  return shell({ lang, key: 'faq', slug: 'faq', title: META.faq[lang].title, desc: META.faq[lang].desc, mainHtml: main });
}

/* ---------- legal pages ---------- */
const LEGAL_KEYS = ['privacy', 'terms', 'delete-account', 'support'];
function legalPage(key, lang) {
  const p = pageByKey[key];
  const d = legalData(key, lang);
  const toc = tocOf(d.bodyHtml);
  const c = COPY[lang];
  const tocTitle = lang === 'ar' ? 'المحتويات' : 'Contents';
  const quick = key === 'delete-account'
    ? `<div class="quick-links">
      <a href="#sec-1">${lang === 'ar' ? 'الحذف في التطبيق' : 'Delete in the app'}</a>
      <a href="#sec-2">${lang === 'ar' ? 'الطلب بالبريد الإلكتروني' : 'Request by email'}</a>
      <a href="#sec-3">${lang === 'ar' ? 'البيانات المحذوفة ومدة الاحتفاظ' : 'Data deleted and retention period'}</a>
    </div>`
    : '';
  const cutKey = `pics/${p.cut}.webp`;
  const cutAlt = c.cutAlt[p.cut] || '';
  const cutImg = imgTag(cutKey, {
    cls: 'cut', srcset: srcsetOf([[`pics/${p.cut}-180.webp`, 180], [cutKey, 440]]),
    sizes: '(max-width:1100px) 26vw, 250px', alt: cutAlt, loading: 'lazy', decoding: 'async'
  });
  const main = `<main id="maincontent">
<section class="legal-head ${p.surface}">
  <div class="legal-head-copy">
    <h1>${d.h1Html}</h1>
    ${d.notice ? `<p class="legal-note">${esc(d.notice)}</p>` : ''}
    <p class="lead">${d.leadHtml}</p>
    ${d.ctaHtml ? `<div class="cta">${d.ctaHtml}</div>` : ''}
    <p class="legal-meta">${esc(d.metaLine)}</p>
    ${quick}
  </div>
  <div class="lh-art" aria-hidden="true"><b class="dg ${p.tex}">${p.num}</b>${cutImg}</div>
</section>
<section class="legal-wrap">
  <aside class="toc">
    <h2>${esc(tocTitle)}</h2>
    <ul>${toc.map((t) => `<li><a href="#${t.id}">${t.title}</a></li>`).join('')}</ul>
  </aside>
  <article class="legal-body">
${d.bodyHtml}
  </article>
</section>
</main>`;
  return shell({ lang, key, slug: p.slug, title: META[key][lang].title, desc: META[key][lang].desc, mainHtml: main });
}

/* ---------- 404 ---------- */
function notFoundPage() {
  const title = 'Page not found · الصفحة غير موجودة | Qalart';
  const desc = 'Page not found on the Qalart website. الصفحة التي طلبتها غير موجودة في موقع Qalart. Return to the Qalart home page or Arabic home page.';
  const main = `<main id="maincontent">
<section class="nf k-d">
  <b class="dg nf-num tex-cafe0" aria-hidden="true">404</b>
  <h1>Page not found · الصفحة غير موجودة</h1>
  <div class="nf-block" lang="en" dir="ltr">
    <p>The page you asked for is not on the Qalart website.</p>
    <a class="bt" href="/">Qalart home page</a>
  </div>
  <div class="nf-block" lang="ar" dir="rtl">
    <p>الصفحة التي طلبتها غير موجودة في موقع Qalart.</p>
    <a class="bt" href="/ar">الصفحة الرئيسية Qalart</a>
  </div>
</section>
</main>`;
  return shell({ lang: 'en', key: null, slug: '', title, desc, mainHtml: main, is404: true, ogKey: '404-en.png' });
}

/* ---------- write pages ---------- */
for (const lang of ['en', 'ar']) {
  for (const p of PAGES) {
    let html;
    if (p.key === 'home') html = homePage(lang);
    else if (p.key === 'features') html = featuresPage(lang);
    else if (p.key === 'guests') html = guestsPage(lang);
    else if (p.key === 'businesses') html = businessesPage(lang);
    else if (p.key === 'faq') html = faqPage(lang);
    else html = legalPage(p.key, lang);
    writePage(outFile(lang, p.slug), html);
  }
}
writePage('404.html', notFoundPage());

/* ---------- web join page (/j/<CODE>, served by worker.mjs) ---------- */
{
  const joinSrc = path.join(srcDir, 'join');
  const mobilePublic = path.resolve(__dirname, '..', 'mobile', 'public');

  // Library pictures + the app's default chime (qalart_sound_01), copied at build time.
  const copyHashed = (srcFile, outRel) => {
    const buf = fs.readFileSync(srcFile);
    const ext = path.extname(outRel);
    const hashedRel = `${outRel.slice(0, -ext.length)}.${hash8(buf)}${ext}`;
    const full = path.join(distDir, hashedRel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, buf);
    return '/' + hashedRel;
  };
  const cutUrls = {};
  const texClasses = [];
  const libDir = path.join(mobilePublic, 'assets', 'library');
  for (const name of fs.readdirSync(libDir).sort()) {
    if (!name.endsWith('.webp')) continue;
    const url = copyHashed(path.join(libDir, name), 'assets/library/' + name);
    const id = name.slice(2, -5);
    if (name.startsWith('c_')) cutUrls[id] = url;
    else if (name.startsWith('m_')) texClasses.push(`.tex-${id}{background-image:url("${url}")}`);
  }
  const soundUrl = copyHashed(
    path.join(mobilePublic, 'assets', 'sounds', 'qalart_sound_01_brass_bell.mp3'),
    'assets/sounds/qalart_sound_01_brass_bell.mp3',
  );

  // Product pictures: bundle the app's own lookForItem (+ the shared image-path guard) with
  // esbuild — ESM, minified, tree-shaken — as one generated join module, lazily imported by
  // the page only when a menu opens. `@/lib/images` and `@qalart/shared` resolve to the app.
  const mobileSrc = path.join(mobilePublic, '..', 'src');
  const sharedEntry = path.resolve(__dirname, '..', '..', 'packages', 'shared', 'src', 'index.ts');
  const lookEntry = path.join(mobileSrc, 'v3', 'look', 'index.ts');
  const resolveFile = (base) => {
    for (const cand of [base, base + '.ts', base + '.tsx', base + '.js', base + '.mjs', path.join(base, 'index.ts')]) {
      if (fs.existsSync(cand) && fs.statSync(cand).isFile()) return cand;
    }
    return base;
  };
  const lookBundle = await esbuild.build({
    stdin: {
      contents: `export { lookForItem } from ${JSON.stringify(path.resolve(lookEntry).replace(/\\/g, '/'))};\nexport { isValidImagePath } from ${JSON.stringify(sharedEntry.replace(/\\/g, '/'))};\n`,
      resolveDir: mobileSrc,
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    minify: true,
    target: 'es2020',
    platform: 'browser',
    write: false,
    define: { 'process.env.NEXT_PUBLIC_API_BASE_URL': '""', 'process.env.NODE_ENV': '"production"' },
    plugins: [{
      name: 'qalart-join-alias',
      setup(b) {
        b.onResolve({ filter: /^@\// }, (a) => ({ path: resolveFile(path.join(mobileSrc, a.path.slice(2))) }));
        b.onResolve({ filter: /^@qalart\/shared$/ }, () => ({ path: sharedEntry }));
      },
    }],
    logLevel: 'warning',
  });
  const menuLookSource = lookBundle.outputFiles[0].text;

  // ES modules: hash each file, then point the relative imports at the hashed names.
  const moduleNames = fs.readdirSync(joinSrc)
    .filter((n) => n.endsWith('.mjs') && !n.includes('.test.'))
    .sort();
  const generated = {
    'assets.mjs': `export const ASSETS = ${JSON.stringify({ sound: soundUrl, cut: cutUrls })};\n`,
    'menu-look.mjs': menuLookSource.endsWith('\n') ? menuLookSource : menuLookSource + '\n',
  };
  const sources = {};
  for (const name of moduleNames) sources[name] = fs.readFileSync(path.join(joinSrc, name), 'utf8');
  Object.assign(sources, generated);
  // ONE hash for all join modules (hash of all sources in sorted order): a module's content
  // holds the hashed names of its imports, so per-file hashes would go stale in cached browsers.
  const joinedSources = Object.keys(sources).sort().map((n) => sources[n]).join('');
  const joinHash = hash8(joinedSources);
  const hashedNames = {};
  for (const name of Object.keys(sources)) {
    hashedNames[name] = `${name.replace(/\.mjs$/, '')}.${joinHash}.mjs`;
  }
  const joinJsDir = path.join(distDir, 'assets', 'js', 'join');
  fs.mkdirSync(joinJsDir, { recursive: true });
  for (const [name, text] of Object.entries(sources)) {
    const rewritten = text
      .replace(/from\s+'\.\/([A-Za-z0-9_-]+\.mjs)'/g, (m, dep) => {
        if (!hashedNames[dep]) throw new Error('Join module imports unknown module: ' + dep);
        return `from './${hashedNames[dep]}'`;
      })
      .replace(/import\(\s*'\.\/([A-Za-z0-9_-]+\.mjs)'\s*\)/g, (m, dep) => {
        if (!hashedNames[dep]) throw new Error('Join module imports unknown module: ' + dep);
        return `import('./${hashedNames[dep]}')`;
      });
    fs.writeFileSync(path.join(joinJsDir, hashedNames[name]), rewritten);
  }
  const joinJsUrl = '/assets/js/join/' + hashedNames['page.mjs'];

  // Stylesheet: hashed fonts (via replaceAssetRefs) + one texture class per library picture.
  let joinCss = replaceAssetRefs(fs.readFileSync(path.join(joinSrc, 'join.css'), 'utf8'));
  joinCss += '\n' + texClasses.join('\n') + '\n';
  const joinCssOut = `css/join.${hash8(joinCss)}.css`;
  fs.writeFileSync(path.join(distDir, 'assets', joinCssOut), joinCss);
  const joinCssUrl = '/assets/' + joinCssOut;

  const joinHtml = fs.readFileSync(path.join(joinSrc, 'index.html'), 'utf8')
    .replace('__JOIN_CSS__', joinCssUrl)
    .replace('__JOIN_JS__', joinJsUrl);
  fs.writeFileSync(path.join(distDir, 'join.html'), joinHtml);

  // Service worker at a fixed path (scope /), with the hashed icon URLs baked in.
  const swText = fs.readFileSync(path.join(joinSrc, 'sw.js'), 'utf8')
    .replace('__ICON192__', assetUrl('icons/icon-192.png'))
    .replace('__ICON32__', assetUrl('icons/favicon-32.png'));
  fs.writeFileSync(path.join(distDir, 'join-sw.js'), swText);

  // Manifest at a fixed path. No start_url: the Home Screen copy opens the /j/<CODE> address it was added from.
  fs.writeFileSync(path.join(distDir, 'join.webmanifest'), JSON.stringify({
    name: 'Qalart', short_name: 'Qalart', display: 'standalone',
    background_color: '#FFF9EF', theme_color: '#FFF9EF',
    icons: [
      { src: assetUrl('icons/icon-192.png'), sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: assetUrl('icons/icon-512.png'), sizes: '512x512', type: 'image/png', purpose: 'any' },
    ],
  }, null, 2));

  // Android App Links verification for com.qalart (Google Play signing certificate).
  fs.mkdirSync(path.join(distDir, '.well-known'), { recursive: true });
  fs.writeFileSync(path.join(distDir, '.well-known', 'assetlinks.json'), JSON.stringify([{
    relation: ['delegate_permission/common.handle_all_urls'],
    target: {
      namespace: 'android_app',
      package_name: 'com.qalart',
      sha256_cert_fingerprints: ['9B:05:80:08:6F:9B:E8:45:BA:BF:A5:C7:68:E8:7D:B8:B2:21:43:02:45:C5:87:30:3A:11:E2:20:56:20:E3:88'],
    },
  }], null, 2));
}

/* ---------- _redirects ---------- */
fs.writeFileSync(path.join(distDir, '_redirects'), [
  '/home / 301',
  '/privacy-policy /privacy 301',
  '/terms-of-service /terms 301',
  '/account-deletion /delete-account 301',
  '/contact /support 301'
].join('\n') + '\n');

/* ---------- _headers ---------- */
fs.writeFileSync(path.join(distDir, '_headers'), `/*
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Cache-Control: public, max-age=300

/assets/*
  ! Cache-Control
  Cache-Control: public, max-age=31536000, immutable

/llms.txt
  ! Content-Type
  Content-Type: text/plain; charset=utf-8

/llms-full.txt
  ! Content-Type
  Content-Type: text/plain; charset=utf-8

/join.webmanifest
  Content-Type: application/manifest+json

/join-sw.js
  Content-Type: text/javascript; charset=utf-8
  Cache-Control: no-cache

/.well-known/assetlinks.json
  Content-Type: application/json
`);

/* ---------- robots.txt ---------- */
const bots = ['*', 'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'PerplexityBot', 'Google-Extended', 'Bingbot', 'Applebot'];
const robotGroups = bots.map((b) => `User-agent: ${b}\nAllow: /\nDisallow: /api/`).join('\n\n');
fs.writeFileSync(path.join(distDir, 'robots.txt'), `${robotGroups}\n\nSitemap: ${base}/sitemap.xml\n`);

/* ---------- sitemap.xml ---------- */
const urlEntries = [];
for (const p of PAGES) {
  const enUrl = pageUrl('en', p.slug);
  const arUrl = pageUrl('ar', p.slug);
  for (const loc of [enUrl, arUrl]) {
    urlEntries.push(`  <url>
    <loc>${loc}</loc>
    <lastmod>${SITE.lastmod}</lastmod>
    <xhtml:link rel="alternate" hreflang="en" href="${enUrl}"/>
    <xhtml:link rel="alternate" hreflang="ar" href="${arUrl}"/>
    <xhtml:link rel="alternate" hreflang="x-default" href="${enUrl}"/>
  </url>`);
  }
}
fs.writeFileSync(path.join(distDir, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urlEntries.join('\n')}
</urlset>
`);

/* ---------- llms.txt / llms-full.txt ---------- */
const pageOneLiners = {
  home: 'Qalart queue management app for Android: live board, guest tickets and download.',
  features: 'What Qalart can do: calling, handover, alerts, optional menu orders, TV display, printing, sub-queues, teams and reports.',
  guests: 'For guests: join a queue by scanning the QR code with any phone, follow a ticket and get a call alert.',
  businesses: 'Qalart for cafés and bakeries, restaurants, clinics and pharmacies, salons, service centres, and shops and repair counters.',
  faq: 'Questions and answers about Qalart: free Android app, no guest account, locked-phone alerts, TV, printers, payments, languages and deletion.',
  support: 'Qalart support and contact details by Quantomatter.',
  privacy: 'Privacy Policy for Qalart by Quantomatter.',
  terms: 'Terms of Service for Qalart by Quantomatter.',
  'delete-account': 'How to delete a Qalart account and data in the app or by email, with retention periods.'
};
let llms = `# Qalart\n\n> Qalart is a free queue management app for Android by Quantomatter. Guests scan the shop QR code with any phone camera, get a number on a web page (or in the app on Android) and are called with sound when it is their turn. The shop runs the queue from one Android phone. Qalart is free on Google Play: ${SITE.play}\n\n## Facts\n\n- Qalart is a queue management app for Android by Quantomatter; package com.qalart.\n- Free on Google Play: ${SITE.play}\n- App languages: English, Arabic, French, Spanish, German, Turkish.\n- The shop signs in with Google and uses an Android phone. Guests need no account and install nothing: they scan the QR code with any phone camera and take a number on a web page; on Android with the Qalart app, the app opens instead. There is no iPhone app. Products cannot be ordered on the web page; ordering is in the app. A shop can add a guest who has no phone and hand over a printed slip.\n- Joining: scan the QR code with any phone camera, or scan or type the six-character code in the app on Android.\n- Guests see their own number and people ahead, and are called with sound and a full-screen view while the web page is open. A notification on a locked phone works only where the browser supports it: on Android after one tap to allow it, and on iPhone with iOS 16.4 or newer only after adding the page to the Home Screen. “I’m on my way” tells the shop.\n- Shop: one-tap call, press-and-hold handover, move a missing guest to the end, block a device that abuses the queue, pause or close the queue.\n- Sub-queues for tables, doctors or windows each have their own code, capacity and state.\n- Optional menu with pictures, sizes and stock; guests order in the app while waiting, and the web page has no ordering; the shop reviews a later change before accepting; Qalart does not take card payments and guests pay at the counter.\n- Numbers only: without a store there are only numbers, calls and the screen.\n- TV: any television with a browser on the same Wi-Fi, with a voice calling the number.\n- Printing: QR sign PDF in A4, A5 or table card; orders on 80 mm ESC/POS network printers.\n- Reports: sales, costs, stock, profit, peak hours, best sellers; export to Excel; menu import from CSV.\n- Teams: invite staff by email; each calls under their own name or counter.\n- Suitable for cafés and bakeries, restaurants, clinics and pharmacies, salons, service centres, shops and repair counters.\n- Contact: ${SITE.email}, ${SITE.devUrl}\n\n## Pages\n\n`;
for (const p of PAGES) llms += `- [${p.key === 'home' ? 'Home' : stripTags(pageHeading(p.key, 'en'))}](${pageUrl('en', p.slug)}): ${pageOneLiners[p.key]}\n`;
llms += `\n## Arabic pages\n\n`;
for (const p of PAGES) llms += `- [${p.key === 'home' ? 'الرئيسية' : stripTags(pageHeading(p.key, 'ar'))}](${pageUrl('ar', p.slug)}): ${META[p.key].ar.desc}\n`;
llms += `\n## Files\n\n- sitemap.xml: ${base}/sitemap.xml\n- robots.txt: ${base}/robots.txt\n`;
fs.writeFileSync(path.join(distDir, 'llms.txt'), llms);

function plainText(html) {
  return decodeEnt(String(html)
    .replace(/<\/(p|li|h1|h2|h3|tr|div|section)>/g, '\n')
    .replace(/<br\s*\/?>/g, '\n')
    .replace(/<[^>]*>/g, ''))
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
let full = 'QALART WEBSITE — PLAIN TEXT (ENGLISH)\n\n';
for (const p of PAGES) {
  full += `=== ${stripTags(pageHeading(p.key, 'en'))} ===\nURL: ${pageUrl('en', p.slug)}\n\n`;
  if (p.key === 'home') {
    full += `${COPY.en.h1}\n\n${COPY.en.lead}\n\n`;
    for (const it of BOARD.slice(1)) full += `${COPY.en[it.key]}\n${COPY.en[it.key + 'B']}\n\n`;
    full += `${COPY.en.endT}\n${COPY.en.endB}\n${COPY.en.get}\n\n`;
  } else if (p.key === 'features' || p.key === 'guests' || p.key === 'businesses') {
    const d = p.key === 'features' ? FEATURES.en : p.key === 'guests' ? GUESTS.en : BUSINESSES.en;
    full += `${d.h1}\n\n${d.lead}\n\n`;
    const bands = d.bands || d.sections;
    for (const b of bands) {
      full += `${b.title}\n${b.direct}\n`;
      if (b.line) full += `${b.line}\n`;
      if (b.facts && b.facts.length) full += b.facts.map((f) => `- ${f}`).join('\n') + '\n';
      full += '\n';
    }
    full += `${d.endLead}\n\n`;
  } else if (p.key === 'faq') {
    full += `${FAQ.en.h1}\n\n${FAQ.en.lead}\n\n`;
    for (const it of FAQ.en.items) full += `${it.q}\n${it.a}\n\n`;
  } else {
    const d = legalData(p.key, 'en');
    full += `${plainText(d.h1Html)}\n\n${plainText(d.leadHtml)}\n\n`;
    if (d.metaLine) full += `${d.metaLine}\n\n`;
    full += `${plainText(d.ctaHtml)}\n\n`.replace(/^\s*\n/, '');
    full += `${plainText(d.bodyHtml)}\n\n`;
  }
}
fs.writeFileSync(path.join(distDir, 'llms-full.txt'), full.trim() + '\n');

console.log(`built ${PAGES.length * 2 + 1} pages into apps/website/dist`);
