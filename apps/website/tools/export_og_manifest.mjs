import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { META, PAGES } from '../src/content.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cols = {
  home: { surface: 'k-a', k: '#2A1608', tex: 'tex-cafe0', cut: 'cut-cafe0', num: '042' },
  features: { surface: 'k-a', k: '#2A1608', tex: 'tex-cafe0', cut: 'cut-cafe0', num: '042' },
  guests: { surface: 'k-c', k: '#FFE9CF', tex: 'tex-cafe1', cut: 'cut-cafe4', num: '044' },
  businesses: { surface: 'k-d', k: '#2A0C02', tex: 'tex-restaurant1', cut: 'cut-restaurant0', num: '045' },
  faq: { surface: 'k-e', k: '#0F2E19', tex: 'tex-cafe2', cut: 'cut-cafe2', num: '046' },
  support: { surface: 'k-g', k: '#40140A', tex: 'tex-cafe5', cut: 'cut-cafe5', num: '047' },
  privacy: { surface: 'k-b', k: '#3A0E1B', tex: 'tex-salon0', cut: 'cut-salon0', num: '048' },
  terms: { surface: 'k-f', k: '#FFFFFF', tex: 'tex-clinic1', cut: 'cut-clinic1', num: '049' },
  'delete-account': { surface: 'k-c', k: '#FFE9CF', tex: 'tex-retail0', cut: 'cut-retail0', num: '050' }
};
const bgs = { 'k-a': '#F6E4C8', 'k-b': '#F9C6D0', 'k-c': '#45132C', 'k-d': '#FF6A3A', 'k-e': '#BDE4C6', 'k-f': '#2340E8', 'k-g': '#FFC73A' };
const list = [];
for (const lang of ['en', 'ar']) {
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  for (const p of PAGES) {
    const c = cols[p.key];
    list.push({ file: `${p.key}-${lang}.png`, lang, dir, title: META[p.key][lang].title, surface: c.surface, bg: bgs[c.surface], k: c.k, tex: c.tex, cut: c.cut, num: c.num });
  }
  list.push({ file: `404-${lang}.png`, lang, dir, title: lang === 'ar' ? 'الصفحة غير موجودة | Qalart' : 'Page not found | Qalart', surface: 'k-d', bg: bgs['k-d'], k: '#2A0C02', tex: 'tex-cafe0', cut: 'cut-cafe0', num: '404' });
}
fs.writeFileSync(path.join(__dirname, 'og_manifest.json'), JSON.stringify(list, null, 2));
console.log('manifest', list.length);
