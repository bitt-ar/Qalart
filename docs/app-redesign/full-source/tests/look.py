# python look.py out "name1" "name2" ... [@loc @dark @std @theme]
import sys,io
from playwright.sync_api import sync_playwright
from PIL import Image
U='file:///E:/code/Qalart/docs/app-redesign/qalart-full.html'
o=dict(x[1:].split('=') for x in sys.argv[2:] if x[0]=='@'); N=[x for x in sys.argv[2:] if x[0]!='@']; I=[]
with sync_playwright() as p:
    b=p.chromium.launch(channel='msedge'); x=b.new_page(viewport={'width':1360,'height':1000}); x.on('pageerror',lambda e:print('ERR',str(e)[:300])); x.on('console',lambda m:m.type=='error' and print('CON',m.text[:200])); x.goto(U); x.wait_for_timeout(800)
    x.evaluate(f"G.loc='{o.get('loc','ar')}';G.dark={o.get('dark',0)};G.theme='{o.get('theme','clay')}';STD={o.get('std',0)};fresh('{o.get('spec','cafe')}');redraw()")
    for n in N:
        n,_,js=n.partition('>>'); i=x.evaluate("n=>/^\\d+$/.test(n)?+n:FLAT.findIndex(f=>f.t===n)",n)
        if i<0: print('??',n); continue
        x.evaluate(f'run({i})'); 
        if js: x.evaluate(js)
        x.wait_for_timeout(700); q=x.evaluate(f'FLAT[{i}].p')
        g=Image.open(io.BytesIO(x.locator('.fh .dv' if q=='h' else '.fg .dv' if q=='g' else '.wf').screenshot())).convert('RGB'); g.thumbnail((370,800)); I.append(g)
    b.close()
c=5; r=-(-len(I)//c); W=Image.new('RGB',(376*min(c,len(I)),806*r),'white')
for k,g in enumerate(I): W.paste(g,((k%c)*376,(k//c)*806))
W.save(sys.argv[1]+'.png')
