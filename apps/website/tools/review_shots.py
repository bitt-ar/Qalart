import os, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, 'dist')
OUT = os.path.join(ROOT, 'tools', 'shots')
os.makedirs(OUT, exist_ok=True)

class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

handler = functools.partial(H, directory=DIST)
srv = socketserver.TCPServer(('127.0.0.1', 0), handler)
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
base = f'http://127.0.0.1:{port}'

with sync_playwright() as p:
    b = p.chromium.launch(channel='msedge')
    def shot(name, url, w, h, action=None, scroll=0, full=False):
        pg = b.new_page(viewport={'width': w, 'height': h})
        pg.goto(base + url, wait_until='load')
        pg.evaluate('document.fonts.ready.then(()=>1)')
        pg.wait_for_timeout(250)
        if action:
            action(pg)
            pg.wait_for_timeout(500)
        if scroll:
            pg.evaluate(f'scrollTo(0,{scroll})')
            pg.wait_for_timeout(250)
        pg.screenshot(path=os.path.join(OUT, name + '.png'), full_page=full)
        pg.close()
        print(name)

    def open_menu(pg):
        pg.locator('#mobile-menu summary').click()
    shot('menu-390-en', '/', 390, 844, open_menu)
    shot('menu-390-ar', '/ar', 390, 844, open_menu)
    def sel_row(i):
        def f(pg): pg.locator(f'.row[data-i="{i}"]').click()
        return f
    shot('board-1440-sel3', '/', 1440, 900, sel_row(3))
    shot('board-390-sel1', '/', 390, 844, sel_row(1))
    shot('board-390-ar-sel2', '/ar', 390, 844, sel_row(2))
    def open_faq(pg):
        pg.locator('.faq-row summary').first.click()
    shot('faq-open-390-en', '/faq', 390, 844, open_faq, scroll=420)
    shot('faq-open-1440-ar', '/ar/faq', 1440, 900, open_faq, scroll=560)
    shot('delete-table-390-en', '/delete-account', 390, 844, None, scroll=1450)
    shot('delete-table-390-ar', '/ar/delete-account', 390, 844, None, scroll=1550)
    shot('404-1440', '/404.html', 1440, 900)
    shot('404-390', '/404.html', 390, 844)
    shot('businesses-band-1440', '/businesses', 1440, 900, None, scroll=780)
    shot('businesses-band-390', '/businesses', 390, 844, None, scroll=780)
    shot('features-band-1440', '/features', 1440, 900, None, scroll=820)
    shot('features-band-390-ar', '/ar/features', 390, 844, None, scroll=760)
    shot('privacy-body-390-en', '/privacy', 390, 844, None, scroll=700)
    shot('privacy-body-1440-ar', '/ar/privacy', 1440, 900, None, scroll=620)
    shot('support-390-en', '/support', 390, 844)
    shot('support-1440-ar', '/ar/support', 1440, 900)
    shot('terms-1440-en', '/terms', 1440, 900)
    shot('guests-820-en', '/guests', 820, 1180, None, scroll=600)
    shot('home-rv-1440', '/', 1440, 900, None, scroll=900)
    b.close()
srv.shutdown()
