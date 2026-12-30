import os, sys, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, 'dist')
OUT = os.path.join(ROOT, 'tools', 'shots')
os.makedirs(OUT, exist_ok=True)

class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

def serve():
    handler = functools.partial(H, directory=DIST)
    srv = socketserver.TCPServer(('127.0.0.1', 0), handler)
    port = srv.server_address[1]
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    return srv, port

srv, port = serve()
base = f'http://127.0.0.1:{port}'
args = sys.argv[1:]
# usage: shot.py path lang width height name [scrollY] [full]
path, lang, w, h, name = args[:5]
scroll_y = int(args[5]) if len(args) > 5 else 0
full = len(args) > 6 and args[6] == 'full'
url = base + path
with sync_playwright() as p:
    b = p.chromium.launch(channel='msedge')
    pg = b.new_page(viewport={'width': int(w), 'height': int(h)})
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append('console ' + m.text) if m.type == 'error' else None)
    pg.goto(url, wait_until='networkidle')
    pg.wait_for_timeout(500)
    if scroll_y:
        pg.evaluate(f'scrollTo(0,{scroll_y})')
        pg.wait_for_timeout(300)
    out = os.path.join(OUT, name + '.png')
    pg.screenshot(path=out, full_page=full)
    print(out, 'errors:', errs)
    b.close()
srv.shutdown()
