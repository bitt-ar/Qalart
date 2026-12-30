import os, threading, functools, http.server, socketserver
from PIL import Image, ImageDraw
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

pages = ['/', '/features', '/guests', '/businesses', '/faq', '/support', '/privacy', '/terms', '/delete-account', '/404.html']
urls = [p for p in pages if p != '/404.html'] + ['/ar' + p for p in pages[:-1]] + ['/404.html']

with sync_playwright() as p:
    b = p.chromium.launch(channel='msedge')
    for w, h, cols, tw in [(360, 800, 5, 240), (390, 844, 5, 240), (1440, 900, 4, 360), (820, 1180, 5, 240)]:
        shots = []
        for u in urls:
            pg = b.new_page(viewport={'width': w, 'height': h})
            pg.goto(base + u, wait_until='load')
            pg.evaluate('document.fonts.ready.then(()=>1)')
            pg.wait_for_timeout(150)
            img = Image.open(os.path.join(OUT, f'_tmp.png')) if False else None
            pth = os.path.join(OUT, '_tmp.png')
            pg.screenshot(path=pth)
            im = Image.open(pth).convert('RGB')
            pg.close()
            th = round(im.height * tw / im.width)
            im = im.resize((tw, th), Image.LANCZOS)
            shots.append((u, im))
        th = max(im.height for _, im in shots)
        rows = (len(shots) + cols - 1) // cols
        sheet = Image.new('RGB', (cols * (tw + 8) + 8, rows * (th + 28) + 8), '#dddddd')
        d = ImageDraw.Draw(sheet)
        for i, (u, im) in enumerate(shots):
            x = 8 + (i % cols) * (tw + 8)
            y = 8 + (i // cols) * (th + 28)
            sheet.paste(im, (x, y + 18))
            d.text((x, y + 2), u, fill='#000000')
        out = os.path.join(OUT, f'sheet-{w}.png')
        sheet.save(out)
        print(out, sheet.size)
    b.close()
srv.shutdown()
