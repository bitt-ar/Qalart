import os, sys, json
from playwright.sync_api import sync_playwright

BASE = sys.argv[1]
PATHS = json.loads(os.environ['CHECK_PATHS'])
ERRORS = []

JS = r'''() => {
  const out = [];
  const W = innerWidth;
  const isHidden = (e) => {
    let x = e;
    while (x && x.nodeType === 1) {
      const s = getComputedStyle(x);
      if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.05 || x.hidden) return true;
      x = x.parentElement;
    }
    return false;
  };
  if (document.documentElement.scrollWidth > W + 1) out.push('sideways scroll ' + document.documentElement.scrollWidth + '>' + W);
  // rows waiting below the fold and filters in a sideways strip are allowed outside the screen
  const parked = (e) => e.closest('.wait,.chips');
  // scene pages stack their parts: only what a visitor can really see counts
  const pts = (e) => { const r = e.getBoundingClientRect(); return [0.08, 0.5, 0.92].map((f) => [r.left + r.width * f, r.top + r.height / 2]); };
  const hit = (e, [x, y]) => { const t = document.elementFromPoint(x, y); return !!t && (e.contains(t) || t.contains(e)); };
  const covered = (e) => e.closest('.pin') && !pts(e).some((q) => hit(e, q));
  const deco = (e) => e.closest('[aria-hidden="true"],.dg,.menu-panel') || covered(e);
  const closedFaqChild = (e) => e.closest('details:not([open]) > :not(summary)');
  const textSel = 'h1,h2,h3,p,a,li,summary,button';
  document.querySelectorAll(textSel).forEach((e) => {
    if (deco(e) || closedFaqChild(e) || isHidden(e)) return;
    const r = e.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return;
    const t = (e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 48);
    if (t && !parked(e) && (r.left < -1 || r.right > W + 1)) out.push('text outside screen: ' + t);
    if (t && e.matches('h1,h2,h3,p,summary,button') && e.scrollWidth > e.clientWidth + 2) {
      const ox = getComputedStyle(e).overflowX;
      if (ox === 'hidden' || ox === 'clip') out.push('text cut: ' + t);
    }
  });
  const ovSel = 'h1,h2,h3,p,.bt,summary,button,.top .brand,.top .mainnav a,.top .lang,.foot p,.foot a,.toc a,li,.faq-q';
  const els = [...document.querySelectorAll(ovSel)].filter((e) => !deco(e) && !e.closest('.wait') && !closedFaqChild(e) && !isHidden(e));
  for (let i = 0; i < els.length; i++) {
    const a = els[i].getBoundingClientRect();
    if (a.width < 1 || a.height < 1) continue;
    for (let j = i + 1; j < els.length; j++) {
      const ea = els[i], eb = els[j];
      if (ea.contains(eb) || eb.contains(ea)) continue;
      const b = eb.getBoundingClientRect();
      if (b.width < 1 || b.height < 1) continue;
      const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (x > 6 && y > 6) {
        out.push('text overlaps: "' + (ea.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28) + '" and "' + (eb.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28) + '"');
      }
    }
  }
  document.querySelectorAll('a.bt,button,summary,.top .brand,.top .mainnav a,.top .lang,.toc a,.foot a,.row,.mlink').forEach((e) => {
    if (deco(e) || isHidden(e)) return;
    const r = e.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return;
    if (r.height < 43 || r.width < 43) {
      out.push('tap target ' + Math.round(r.width) + 'x' + Math.round(r.height) + ': ' + (e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30));
    }
  });
  document.querySelectorAll('img').forEach((im) => {
    if (im.complete && im.getAttribute('src') && !im.naturalWidth) out.push('broken image ' + im.getAttribute('src'));
    if (im.complete && im.naturalWidth && im.clientWidth && getComputedStyle(im).objectFit === 'fill') {
      const stretch = (im.naturalWidth / im.naturalHeight) / (im.clientWidth / im.clientHeight);
      if (Math.abs(stretch - 1) > 0.03) out.push('stretched image ' + im.getAttribute('src'));
    }
  });
  const h1 = document.querySelectorAll('h1').length;
  if (h1 !== 1) out.push('h1 count ' + h1);
  return [...new Set(out)];
}'''

# scroll a scene page to the point where part k is fully open
STEP = r'''(k) => {
  const r = document.querySelector('[data-scene=fx],[data-scene=jr],[data-scene=st]');
  if (!r) return 0;
  const n = r.querySelectorAll('.fp,.jp,.sp').length - 1, h = r.querySelector('.pin').clientHeight;
  scrollTo({ top: r.offsetTop + Math.max(0, k - 0.02) / n * (r.offsetHeight - h), behavior: 'instant' });
  return n;
}'''
# every line of the open part must be on screen and not covered by a picture
OPEN = r'''(k) => {
  const p = document.querySelectorAll('.fp,.jp,.sp')[k], out = [];
  p.querySelectorAll('h1,h2,p,.facts li').forEach((e) => {
    const r = e.getBoundingClientRect(), t = (e.textContent || '').trim().slice(0, 40);
    if (r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) return out.push('part ' + k + ' text off screen: ' + t);
    for (let y = r.top + 8; y < r.bottom - 4; y += 14) for (const f of [0.1, 0.5, 0.9]) {
      const h = document.elementFromPoint(r.left + r.width * f, y);
      if (h && !h.closest('.fp-copy,.jp-copy,.sp-copy') && !h.contains(e)) return out.push('part ' + k + ' text covered: ' + t + ' by ' + (h.className || h.tagName));
    }
  });
  return out;
}'''

def attach(page, store):
    page.on('pageerror', lambda e: store.append('js error ' + str(e)[:160]))
    page.on('console', lambda m: store.append('console ' + m.text[:160]) if m.type == 'error' else None)
    page.on('request', lambda r: store.append('external request ' + r.url[:160]) if not r.url.startswith(BASE) and not r.url.startswith('data:') else None)
    page.on('response', lambda r: store.append('http ' + str(r.status) + ' ' + r.url[:120]) if r.status >= 400 else None)

def load(page, store, url):
    store.clear()
    page.goto(BASE + url, wait_until='load', timeout=20000)
    page.evaluate('document.fonts.ready.then(() => 1)')
    page.wait_for_timeout(40)
    return list(store)

def run():
    try:
        pw = sync_playwright().start()
        browser = pw.chromium.launch(channel='msedge')
    except Exception as e:
        print('BROWSER LAUNCH FAIL', e)
        return 1
    try:
        # 1) all pages, 4 widths, JS on
        for w, h in [(360, 640), (390, 844), (820, 1180), (1280, 680), (1440, 900)]:
            ctx = browser.new_context(viewport={'width': w, 'height': h}, locale='en-US')
            page = ctx.new_page()
            store = []
            attach(page, store)
            for item in PATHS:
                url = item['url']
                errs = load(page, store, url)
                local = page.evaluate(JS)
                parts = page.evaluate(STEP, 0)
                for k in range(parts + 1 if parts else 0):
                    page.evaluate(STEP, k)
                    page.wait_for_timeout(650)
                    local += page.evaluate(JS) + page.evaluate(OPEN, k)
                for e in dict.fromkeys(local):
                    ERRORS.append(f'{w} {url}: {e}')
                for e in errs:
                    # ignore favicon? no, local server has it
                    ERRORS.append(f'{w} {url}: {e}')
            ctx.close()
        if ERRORS:
            print(f'BROWSER PASS 1 FAIL ({len(ERRORS)})')
            for e in list(dict.fromkeys(ERRORS))[:40]:
                print('  - ' + e)
            return 1
        print('BROWSER LAYOUT PASS')

        # 2) keyboard: menu, FAQ, board
        kb = []
        ctx = browser.new_context(viewport={'width': 390, 'height': 844})
        page = ctx.new_page()
        store = []
        attach(page, store)
        for url in ['/', '/ar']:
            load(page, store, url)
            page.locator('#mobile-menu summary').focus()
            page.keyboard.press('Enter')
            page.wait_for_timeout(120)
            st = page.evaluate("() => { const d = document.getElementById('mobile-menu'); const s = d.querySelector('summary'); return { open: d.open, exp: s.getAttribute('aria-expanded'), focus: (document.activeElement.className || document.activeElement.tagName) } }")
            if not st['open'] or st['exp'] != 'true' or 'mlink' not in st['focus']:
                kb.append(f'{url}: menu did not open with keyboard/focus first link {st}')
            page.keyboard.press('Escape')
            page.wait_for_timeout(120)
            st2 = page.evaluate("() => { const d = document.getElementById('mobile-menu'); const s = d.querySelector('summary'); return { open: d.open, exp: s.getAttribute('aria-expanded'), focus: document.activeElement === s } }")
            if st2['open'] or st2['exp'] != 'false' or not st2['focus']:
                kb.append(f'{url}: menu did not close with Escape/return focus {st2}')
        ctx.close()

        ctx = browser.new_context(viewport={'width': 820, 'height': 1180})
        page = ctx.new_page(); attach(page, store)
        for url in ['/faq', '/ar/faq']:
            load(page, store, url)
            page.locator('.faq-row summary').first.focus()
            page.keyboard.press('Enter')
            page.wait_for_timeout(700)
            opened = page.evaluate("() => { const d = document.querySelector('.faq-row'); const p = d.querySelector('.faq-a p'); const r = p.getBoundingClientRect(); return { open: d.open, visible: r.height > 1 && getComputedStyle(p).visibility !== 'hidden' } }")
            if not opened['open'] or not opened['visible']:
                kb.append(f'{url}: FAQ did not open with keyboard {opened}')
            page.keyboard.press('Enter')
            page.wait_for_timeout(700)
            closed = page.evaluate("() => document.querySelector('.faq-row').open")
            if closed:
                kb.append(f'{url}: FAQ did not close with keyboard')
        ctx.close()

        ctx = browser.new_context(viewport={'width': 1440, 'height': 900})
        page = ctx.new_page(); attach(page, store)
        for url, nextkey, prevkey in [('/', 'ArrowRight', 'ArrowLeft'), ('/ar', 'ArrowLeft', 'ArrowRight')]:
            load(page, store, url)
            initial = page.evaluate("() => [...document.querySelectorAll('#big .rd')].map(x=>x.textContent).join('')")
            if initial != '042':
                kb.append(f'{url}: board initial number {initial}')
            page.keyboard.press('ArrowDown'); page.wait_for_timeout(120)
            d1 = page.evaluate("() => ({ n: [...document.querySelectorAll('#big .rd')].map(x=>x.textContent).join(''), cur: document.querySelector('.row[aria-current=true]')?.dataset.i, title: document.getElementById('mTitle').textContent, phoneHidden: document.getElementById('bigPhone').hidden })")
            if d1['n'] != '043' or d1['cur'] != '1' or not d1['title'].strip() or d1['phoneHidden']:
                kb.append(f'{url}: board ArrowDown failed {d1}')
            page.keyboard.press('ArrowDown'); page.wait_for_timeout(120)
            d2 = page.evaluate("() => [...document.querySelectorAll('#big .rd')].map(x=>x.textContent).join('')")
            if d2 != '044':
                kb.append(f'{url}: board second ArrowDown {d2}')
            page.keyboard.press(prevkey); page.wait_for_timeout(120)
            d3 = page.evaluate("() => [...document.querySelectorAll('#big .rd')].map(x=>x.textContent).join('')")
            if d3 != '043':
                kb.append(f'{url}: board {prevkey} did not return to 043 ({d3})')
            # row activation by keyboard
            page.locator('.row[data-i="3"]').focus()
            page.keyboard.press('Enter'); page.wait_for_timeout(120)
            d4 = page.evaluate("() => ({ n: [...document.querySelectorAll('#big .rd')].map(x=>x.textContent).join(''), hash: location.hash, cur: document.querySelector('.row[aria-current=true]')?.dataset.i })")
            if d4['n'] != '045' or d4['cur'] != '3' or d4['hash'] == '#order':
                kb.append(f'{url}: board row Enter failed {d4}')
        ctx.close()

        # reduced motion quick
        ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, reduced_motion='reduce')
        page = ctx.new_page(); attach(page, store)
        errs = load(page, store, '/')
        page.keyboard.press('ArrowDown'); page.wait_for_timeout(80)
        rn = page.evaluate("() => [...document.querySelectorAll('#big .rd')].map(x=>x.textContent).join('')")
        if rn != '043':
            kb.append('reduced motion board arrow failed ' + rn)
        if errs:
            kb.append('reduced motion console errors ' + str(errs[:2]))
        ctx.close()
        if kb:
            print(f'BROWSER KEYBOARD FAIL ({len(kb)})')
            for e in kb:
                print('  - ' + e)
            return 1
        print('BROWSER KEYBOARD PASS')

        # 3) JS off: all pages at 390
        nojs = []
        ctx = browser.new_context(viewport={'width': 390, 'height': 844}, java_script_enabled=False)
        page = ctx.new_page()
        for item in PATHS:
            url = item['url']
            page.goto(BASE + url, wait_until='load', timeout=20000)
            if True:
                local = page.evaluate(JS)
                for e in local:
                    nojs.append(f'nojs {url}: {e}')
                info = page.evaluate("() => { const m = document.querySelector('main'); return { len: (m?.textContent || '').replace(/\\s+/g,' ').trim().length, big: [...document.querySelectorAll('#big .rd')].map(x=>x.textContent).join(''), cutHidden: document.getElementById('bigCut')?.hidden, phoneHidden: document.getElementById('bigPhone')?.hidden, tvHidden: document.getElementById('bigTv')?.hidden, mtextHidden: document.getElementById('mText')?.hidden, rows: document.querySelectorAll('.row').length, faqA: document.querySelector('.faq-a p')?.textContent || '' } }")
                if info['len'] < 120:
                    nojs.append(f'nojs {url}: main text too short ({info["len"]})')
                if url == '/':
                    if info['big'] != '042' or info['cutHidden'] or not info['phoneHidden'] or not info['tvHidden'] or not info['mtextHidden'] or info['rows'] != 8:
                        nojs.append(f'nojs /: board first state wrong {info}')
                if url in ('/faq', '/ar/faq'):
                    if len(info['faqA']) < 30:
                        nojs.append(f'nojs {url}: FAQ answer not in HTML')
        # no-JS FAQ native details and menu navigation
        page.goto(BASE + '/faq', wait_until='load')
        page.locator('.faq-row summary').first.click()
        page.wait_for_timeout(80)
        if not page.evaluate("() => document.querySelector('.faq-row').open"):
            nojs.append('nojs /faq: details did not open natively')
        page.goto(BASE + '/', wait_until='load')
        page.locator('#mobile-menu summary').click()
        page.wait_for_timeout(80)
        if not page.evaluate("() => document.getElementById('mobile-menu').open"):
            nojs.append('nojs /: mobile menu did not open natively')
        page.locator('.menu-panel a[href="/features"]').click()
        page.wait_for_load_state('load')
        if '/features' not in page.url:
            nojs.append('nojs /: mobile menu link did not navigate')
        ctx.close()
        if nojs:
            print(f'BROWSER NOJS FAIL ({len(nojs)})')
            for e in list(dict.fromkeys(nojs))[:40]:
                print('  - ' + e)
            return 1
        print('BROWSER NOJS PASS')
        return 0
    finally:
        try: browser.close()
        except Exception: pass
        try: pw.stop()
        except Exception: pass

sys.exit(run())
