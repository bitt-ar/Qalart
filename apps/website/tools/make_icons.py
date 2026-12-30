import os
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, 'src', 'assets')
ICON = os.path.join(A, 'logo', 'icon-ink.svg')
OUT = os.path.join(A, 'icons')
os.makedirs(OUT, exist_ok=True)

svg = open(ICON, encoding='utf8').read()
html = f'<!doctype html><html><head><style>html,body{{margin:0;padding:0;background:transparent}}svg{{display:block;width:100vw;height:100vh}}</style></head><body>{svg}</body></html>'

sizes = {'apple-touch-icon.png': 180, 'icon-192.png': 192, 'icon-512.png': 512, 'favicon-32.png': 32, 'favicon-16.png': 16}
with sync_playwright() as p:
    b = p.chromium.launch(channel='msedge')
    for name, size in sizes.items():
        pg = b.new_page(viewport={'width': size, 'height': size}, device_scale_factor=1)
        pg.set_content(html)
        pg.wait_for_timeout(120)
        pg.screenshot(path=os.path.join(OUT, name), omit_background=True)
        pg.close()
    b.close()

im = Image.open(os.path.join(OUT, 'icon-512.png')).convert('RGBA')
im.save(os.path.join(OUT, 'favicon.ico'), sizes=[(16,16),(32,32),(48,48)])
print('icons done')
