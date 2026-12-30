import os, threading, functools, http.server, socketserver, json
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, 'dist')

sizes = {}
lock = threading.Lock()
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def copyfile(self, source, outputfile):
        data = source.read()
        with lock:
            sizes[self.path] = len(data)
        outputfile.write(data)
        self.wfile.write(data) if False else None

# simpler: count bytes sent in do_GET wrap
class H2(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        path = self.translate_path(self.path)
        if os.path.isdir(path): path = os.path.join(path, 'index.html')
        if not os.path.isfile(path):
            self.send_error(404); return
        data = open(path, 'rb').read()
        with lock:
            sizes[self.path.split('?')[0]] = len(data)
        self.send_response(200)
        import mimetypes
        self.send_header('Content-Type', mimetypes.guess_type(path)[0] or 'application/octet-stream')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

handler = functools.partial(H2, directory=DIST)
srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), handler)
srv.daemon_threads = True
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
base = f'http://127.0.0.1:{port}'
paths = ['/', '/features', '/guests', '/businesses', '/faq', '/support', '/privacy', '/terms', '/delete-account', '/404.html',
         '/ar', '/ar/features', '/ar/guests', '/ar/businesses', '/ar/faq', '/ar/support', '/ar/privacy', '/ar/terms', '/ar/delete-account']

with sync_playwright() as p:
    b = p.chromium.launch(channel='msedge')
    for w, h in [(390, 844), (1440, 900)]:
        print(f'--- {w}x{h} first view (bytes) ---')
        for url in paths:
            ctx = b.new_context(viewport={'width': w, 'height': h})
            pg = ctx.new_page()
            with lock:
                sizes.clear()
            pg.goto(base + url, wait_until='load')
            pg.evaluate('document.fonts.ready.then(()=>1)')
            pg.wait_for_timeout(250)
            with lock:
                total = sum(sizes.values())
                files = sorted(sizes.items(), key=lambda x: -x[1])
            print(f'{url}\t{total}\t{total/1024:.1f} KB\t{len(files)} files')
            if url in ('/', '/ar', '/features'):
                print('   top:', ', '.join(f'{k.split("/")[-1]}={v//1024}K' for k, v in files[:8]))
            ctx.close()
    b.close()
srv.shutdown()
