import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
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
      <a href="${linkFor('guests')}"${cur('guests')}>${esc(c.nav.guests)}</a>
      <a href="${linkFor('businesses')}"${cur('businesses')}>${esc(c.nav.businesses)}</a>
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
    '<body>',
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

/* ---------- content pages (features / guests / businesses / faq) ---------- */
function headBand({ lang, surface, num, tex, shot, h1, lead, eager = true }) {
  return `<section class="head ${surface}">
  <div class="head-copy"><h1>${esc(h1)}</h1><p class="lead">${esc(lead)}</p></div>
  <div class="head-art"><b class="dg ${tex}" aria-hidden="true">${num}</b>${shotMedia(lang, shot, { eager, sizesPhone: '(max-width:1100px) 66vw, 360px' })}</div>
</section>`;
}
function endBand(lang, endLead) {
  const c = COPY[lang];
  return `<section class="end k-d" id="get">
  <h2>${esc(c.endT)}</h2>
  <p class="end-lead">${esc(endLead)}</p>
  <div class="cta"><a class="bt" href="${SITE.play}" rel="noopener">${esc(c.get)}</a></div>
  <p class="android">${esc(c.android)}</p>
</section>`;
}
function bandsHtml(lang, bands, { withLine = false, altKeyFallback = true } = {}) {
  return bands.map((b, idx) => {
    const rev = idx % 2 === 1 ? ' rev' : '';
    const media = shotMedia(lang, b.shot);
    const facts = b.facts && b.facts.length ? `<ul class="facts">${b.facts.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : '';
    const line = withLine && b.line ? `<p>${esc(b.line)}</p>` : '';
    return `<section class="rv${rev} ${b.surface}" id="${b.id}">
  <div class="rv-copy"><h2>${esc(b.title)}</h2><p>${esc(b.direct)}</p>${line}${facts}</div>
  <div class="rv-art"><b class="dg ${b.tex}" aria-hidden="true">${b.num}</b>${media}</div>
</section>`;
  }).join('\n');
}
function featuresPage(lang) {
  const d = FEATURES[lang];
  const main = `<main id="maincontent">
${headBand({ lang, surface: 'k-a', num: '042', tex: 'tex-cafe0', shot: 'stage', h1: d.h1, lead: d.lead })}
${bandsHtml(lang, d.bands)}
${endBand(lang, d.endLead)}
</main>`;
  return shell({ lang, key: 'features', slug: 'features', title: META.features[lang].title, desc: META.features[lang].desc, mainHtml: main });
}
function guestsPage(lang) {
  const d = GUESTS[lang];
  const main = `<main id="maincontent">
${headBand({ lang, surface: 'k-c', num: '044', tex: 'tex-cafe1', shot: 'pass', h1: d.h1, lead: d.lead })}
${bandsHtml(lang, d.bands)}
${endBand(lang, d.endLead)}
</main>`;
  return shell({ lang, key: 'guests', slug: 'guests', title: META.guests[lang].title, desc: META.guests[lang].desc, mainHtml: main });
}
function businessesPage(lang) {
  const d = BUSINESSES[lang];
  const main = `<main id="maincontent">
${headBand({ lang, surface: 'k-d', num: '045', tex: 'tex-restaurant1', shot: 'stage-restaurant', h1: d.h1, lead: d.lead })}
${bandsHtml(lang, d.sections, { withLine: true })}
${endBand(lang, d.endLead)}
</main>`;
  return shell({ lang, key: 'businesses', slug: 'businesses', title: META.businesses[lang].title, desc: META.businesses[lang].desc, mainHtml: main });
}
function faqPage(lang) {
  const d = FAQ[lang];
  const surfaces = ['k-a', 'k-f', 'k-c', 'k-d', 'k-e', 'k-g', 'k-b', 'k-n'];
  const texs = ['tex-cafe0', 'tex-cafe1', 'tex-cafe2', 'tex-cafe5', 'tex-restaurant1', 'tex-salon0', 'tex-clinic1', 'tex-retail0', 'tex-office0'];
  const rows = d.items.map((it, i) => {
    const num = String(42 + i).padStart(3, '0');
    const surface = surfaces[i % surfaces.length];
    const tex = texs[i % texs.length];
    return `<details class="faq-row ${surface}">
  <summary><span class="faq-q">${esc(it.q)}</span><b class="dg faq-num ${tex}" aria-hidden="true">${num}</b><span class="faq-mark" aria-hidden="true"></span></summary>
  <div class="faq-a"><p>${esc(it.a)}</p></div>
</details>`;
  }).join('\n');
  const main = `<main id="maincontent">
${headBand({ lang, surface: 'k-e', num: '046', tex: 'tex-cafe2', shot: 'list', h1: d.h1, lead: d.lead })}
<section class="faq-list" aria-label="${lang === 'ar' ? 'الأسئلة والأجوبة' : 'Questions and answers'}">
${rows}
</section>
${endBand(lang, COPY[lang].android)}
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
  guests: 'For guests: join a queue with the QR code or six-character code, follow a ticket and get a call alert.',
  businesses: 'Qalart for cafés and bakeries, restaurants, clinics and pharmacies, salons, service centres, and shops and repair counters.',
  faq: 'Questions and answers about Qalart: free Android app, no guest account, locked-phone alerts, TV, printers, payments, languages and deletion.',
  support: 'Qalart support and contact details by Quantomatter.',
  privacy: 'Privacy Policy for Qalart by Quantomatter.',
  terms: 'Terms of Service for Qalart by Quantomatter.',
  'delete-account': 'How to delete a Qalart account and data in the app or by email, with retention periods.'
};
let llms = `# Qalart\n\n> Qalart is a free queue management app for Android by Quantomatter. Guests scan a QR code or type a six-character code, get a number on their phone and are called with sound when it is their turn. The shop runs the queue from one Android phone. Qalart is free on Google Play: ${SITE.play}\n\n## Facts\n\n- Qalart is a queue management app for Android by Quantomatter; package com.qalart.\n- Free on Google Play: ${SITE.play}\n- App languages: English, Arabic, French, Spanish, German, Turkish.\n- The shop signs in with Google. Guests need the Qalart app on an Android phone but no account; there is no iPhone app and no web version for guests.\n- Joining: scan the QR code with the app, or type the six-character code.\n- Guests see their own number, people ahead and expected waiting time, and get an alert with sound when called, also on a locked phone if notifications are allowed. “I’m on my way” tells the shop.\n- Shop: one-tap call, press-and-hold handover, move a missing guest to the end, block a device that abuses the queue, pause or close the queue.\n- Sub-queues for tables, doctors or windows each have their own code, capacity and state.\n- Optional menu with pictures, sizes and stock; guests order while waiting; the shop reviews a later change before accepting; Qalart does not take card payments and guests pay at the counter.\n- Numbers only: without a store there are only numbers, calls and the screen.\n- TV: any television with a browser on the same Wi-Fi, with a voice calling the number.\n- Printing: QR sign PDF in A4, A5 or table card; orders on 80 mm ESC/POS network printers.\n- Reports: sales, costs, stock, profit, peak hours, best sellers; export to Excel; menu import from CSV.\n- Teams: invite staff by email; each calls under their own name or counter.\n- Suitable for cafés and bakeries, restaurants, clinics and pharmacies, salons, service centres, shops and repair counters.\n- Contact: ${SITE.email}, ${SITE.devUrl}\n\n## Pages\n\n`;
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
