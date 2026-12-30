import os, glob, shutil, json
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO = os.path.dirname(os.path.dirname(ROOT))
KIT = os.path.join(REPO, 'docs', 'website-v3', 'kit')
LOGOS = os.path.join(REPO, 'docs', 'app-redesign', 'logos', '13-final')
A = os.path.join(ROOT, 'src', 'assets')

def mk(*p):
    os.makedirs(os.path.join(*p), exist_ok=True)

for d in ['fonts', 'pics', 'shots', 'logo', 'icons', 'og']:
    mk(A, d)

# fonts
for f in glob.glob(os.path.join(KIT, 'fonts', '*.woff2')):
    name = os.path.basename(f)
    if 'barlow-condensed-latin-700' in name or 'barlow-condensed-latin-ext' in name:
        continue
    shutil.copy2(f, os.path.join(A, 'fonts', name))

# logo
shutil.copy2(os.path.join(LOGOS, 'icon-ink.svg'), os.path.join(A, 'logo', 'icon-ink.svg'))

# shots with 390 and 640 widths
for p in glob.glob(os.path.join(KIT, 'shots', '*.webp')):
    name = os.path.basename(p)
    base, ext = os.path.splitext(name)
    dest = os.path.join(A, 'shots', name)
    shutil.copy2(p, dest)
    if base.endswith('-en') or base.endswith('-ar'):
        im = Image.open(p)
        w, h = im.size
        if w > 390:
            im2 = im.resize((390, round(h * 390 / w)), Image.LANCZOS)
            im2.save(os.path.join(A, 'shots', f'{base}-390.webp'), 'WEBP', quality=82, method=6)
        if w > 640:
            im2 = im.resize((640, round(h * 640 / w)), Image.LANCZOS)
            im2.save(os.path.join(A, 'shots', f'{base}-640.webp'), 'WEBP', quality=82, method=6)

# cuts: small 180w variant plus original 440w
for p in glob.glob(os.path.join(KIT, 'pics', 'cut-*.webp')):
    name = os.path.basename(p)
    base, ext = os.path.splitext(name)
    shutil.copy2(p, os.path.join(A, 'pics', name))
    im = Image.open(p)
    w, h = im.size
    if w > 180:
        im2 = im.resize((180, round(h * 180 / w)), Image.LANCZOS)
        im2.save(os.path.join(A, 'pics', f'{base}-180.webp'), 'WEBP', quality=84, method=6)

# textures
for p in glob.glob(os.path.join(KIT, 'pics', 'tex-*.webp')):
    shutil.copy2(p, os.path.join(A, 'pics', os.path.basename(p)))

# intrinsic dimensions for width/height attributes
dims = {}
for d in ['pics', 'shots', 'og', 'icons']:
    for p in glob.glob(os.path.join(A, d, '*.webp')) + glob.glob(os.path.join(A, d, '*.png')):
        rel = d + '/' + os.path.basename(p)
        dims[rel] = list(Image.open(p).size)
with open(os.path.join(A, 'dims.json'), 'w', encoding='utf8') as f:
    json.dump(dims, f, indent=0)
print('assets prepared', len(dims), 'images')
