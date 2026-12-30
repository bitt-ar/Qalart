import os, json, base64
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, 'src', 'assets')
OUT = os.path.join(ASSETS, 'og')
os.makedirs(OUT, exist_ok=True)
manifest = json.load(open(os.path.join(ROOT, 'tools', 'og_manifest.json'), encoding='utf8'))

def data_url(path, mime):
    b = open(path, 'rb').read()
    return f'data:{mime};base64,' + base64.b64encode(b).decode()

cairo_lat = data_url(os.path.join(ASSETS, 'fonts', 'cairo-latin-wght-normal.woff2'), 'font/woff2')
cairo_ar = data_url(os.path.join(ASSETS, 'fonts', 'cairo-arabic-wght-normal.woff2'), 'font/woff2')
barlow = data_url(os.path.join(ASSETS, 'fonts', 'barlow-condensed-latin-900-normal.woff2'), 'font/woff2')
logo = data_url(os.path.join(ASSETS, 'logo', 'icon-ink.svg'), 'image/svg+xml')

with sync_playwright() as p:
    b = p.chromium.launch(channel='msedge')
    pg = b.new_page(viewport={'width': 1200, 'height': 630}, device_scale_factor=1)
    for it in manifest:
        tex = data_url(os.path.join(ASSETS, 'pics', it['tex'] + '.webp'), 'image/webp')
        cut = data_url(os.path.join(ASSETS, 'pics', it['cut'] + '.webp'), 'image/webp')
        size = 64 if len(it['title']) < 42 else 54
        html = f'''<!doctype html><html lang="{it['lang']}" dir="{it['dir']}"><head><meta charset="utf-8"><style>
@font-face{{font-family:Cairo;font-weight:200 1000;src:url({cairo_lat}) format('woff2');unicode-range:U+0000-00FF,U+2000-206F}}
@font-face{{font-family:Cairo;font-weight:200 1000;src:url({cairo_ar}) format('woff2');unicode-range:U+0600-06FF,U+0750-077F,U+08A0-08FF,U+200C-200E,U+FB50-FDFF,U+FE70-FEFC}}
@font-face{{font-family:Barlow;font-weight:900;src:url({barlow}) format('woff2')}}
*{{box-sizing:border-box}}html,body{{margin:0;width:1200px;height:630px;overflow:hidden}}
.og{{position:relative;width:1200px;height:630px;background:{it['bg']};color:{it['k']};padding:52px 64px;overflow:hidden;font-family:Cairo,sans-serif}}
.copy{{position:relative;z-index:3;width:calc(100% - 510px);height:100%;display:flex;flex-direction:column;justify-content:space-between}}
.top{{display:flex;justify-content:space-between;align-items:center;width:100%}}
.brand{{display:flex;align-items:center;gap:14px;font-weight:900;font-size:34px;background:#FFF9EF;color:#1C130C;padding:8px 24px 8px 8px;border-radius:40px}}
.brand img{{width:52px;height:52px;border-radius:16px;display:block}}
.lang{{display:none}}
h1{{position:relative;font-weight:900;font-size:{size}px;line-height:1.2;margin:0;letter-spacing:-.015em;text-wrap:balance}}
[dir=rtl] h1{{letter-spacing:0;line-height:1.35}}
.art{{position:absolute;inset-inline-end:-10px;bottom:0;width:500px;height:590px;overflow:hidden;z-index:0}}
.num{{position:absolute;inset-inline-end:-8px;bottom:-26px;font:900 300px/.8 Barlow,Cairo,sans-serif;direction:ltr;letter-spacing:-.018em;background-image:url({tex});background-size:cover;background-position:center;-webkit-background-clip:text;background-clip:text;color:transparent;white-space:nowrap}}
.cut{{position:absolute;inset-inline-start:8px;bottom:4px;width:225px;z-index:1;filter:drop-shadow(0 22px 16px #0004);object-fit:contain}}
.foot{{font-weight:800;font-size:23px;letter-spacing:.01em}}
</style></head><body><div class="og">
<div class="copy">
<div class="top"><div class="brand"><img src="{logo}" alt="">Qalart</div></div>
<h1>{it['title'].replace('&','&amp;').replace('<','&lt;')}</h1>
<div class="foot">qalart.quantomatter.uk</div>
</div>
<div class="art" aria-hidden="true"><b class="num">{it['num']}</b><img class="cut" src="{cut}" alt=""></div>
</div></body></html>'''
        pg.set_content(html, wait_until='load')
        pg.evaluate('document.fonts.ready')
        pg.wait_for_timeout(150)
        pg.screenshot(path=os.path.join(OUT, it['file']))
    b.close()
print('og images', len(manifest))
