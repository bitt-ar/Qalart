import os
from playwright.sync_api import sync_playwright
from PIL import Image
S=os.path.dirname(os.path.abspath(__file__)); ims=[]
with sync_playwright() as p:
    b=p.chromium.launch(channel='msedge')
    def open_():
        c=b.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True); pg=c.new_page(); pg.goto('http://127.0.0.1:3179/demo/?role=operator&spec=cafe&locale=ar'); pg.wait_for_timeout(2500); return c,pg,c.new_cdp_session(pg)
    J='''()=>{const H=innerHeight;return [...document.querySelectorAll('button')].filter(e=>{const r=e.getBoundingClientRect();return r.top>H*.78&&r.bottom<H*.92&&r.width}).map(e=>{const r=e.getBoundingClientRect();return [e.textContent.trim(),Math.round(r.left+r.width/2),Math.round(r.top+r.height/2),e.className,e.getAttribute('aria-label')]})}'''
    C0=lambda pg:pg.evaluate('''()=>{const e=document.elementFromPoint(195,430);const t=[...document.querySelectorAll('.v3 *')].filter(x=>!x.children.length&&/^\\s*[\\u0600-\\u06ff ]+$/.test(x.textContent)).map(x=>[x.textContent,x.getBoundingClientRect()]).filter(([t,r])=>r.top>440&&r.top<520&&r.left>=0&&r.right<=390).map(x=>x[0]);return t.join('|')}''')
    c,pg,cd=open_(); th=pg.evaluate(J); print(th)
    for i in range(1,6):
        th=pg.evaluate(J); w=[t for t in th if t[0].endswith(str(42+i)) or t[0]==str(42+i)]
        if not w: print('no',42+i,[t[0] for t in th]); continue
        t=w[0]; pg.touchscreen.tap(t[1],t[2]); pg.wait_for_timeout(1500); print('tap',42+i,'at',t[1],'->',C0(pg)); f=f'{S}/sp{i}.png'; pg.screenshot(path=f,clip={'x':0,'y':680,'width':390,'height':100}); ims.append(f)
    c.close(); c,pg,cd=open_(); t=[t for t in pg.evaluate(J) if '43' in t[0]][0]
    cd.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':t[1],'y':t[2]}]}); pg.wait_for_timeout(700); cd.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
    for w in (300,1500): pg.wait_for_timeout(w); f=f'{S}/hold{w}.png'; pg.screenshot(path=f); print('hold',w,pg.locator('[role=dialog]').count(),C0(pg))
    c.close(); c,pg,cd=open_()
    # hold to deliver: early release, then full
    bt=pg.get_by_text('سلّم الطلب').first.bounding_box(); x,y=bt['x']+20,bt['y']+10
    for ms in(350,1000):
        cd.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y}]}); pg.wait_for_timeout(ms); cd.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]}); pg.wait_for_timeout(1700); print('deliver hold',ms,'->',C0(pg))
    pg.screenshot(path=f'{S}/deliv.png')
    # plus and drawer
    pg.touchscreen.tap(45,800); pg.wait_for_timeout(900); pg.screenshot(path=f'{S}/plus.png'); pg.keyboard.press('Escape'); pg.wait_for_timeout(600); pg.touchscreen.tap(352,33); pg.wait_for_timeout(900); pg.screenshot(path=f'{S}/drawer.png'); b.close()
C=Image.new('RGB',(5*330,1230),'#555')
for i,n in enumerate(['hold300','hold1500','deliv','plus','drawer']): C.paste(Image.open(f'{S}/{n}.png').convert('RGB').resize((324,701)),(i*330,0))
for i,f in enumerate(ims): C.paste(Image.open(f).convert('RGB'),((i%4)*400,715+(i//4)*110))
C.save(S+'/strip_try.png')
