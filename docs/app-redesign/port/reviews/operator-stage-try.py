import os,random
from playwright.sync_api import sync_playwright
from PIL import Image
S=os.path.dirname(os.path.abspath(__file__)); U='http://127.0.0.1:3179/demo/?role=operator&spec=cafe&locale=%s'
def run(lang,ims,fz):
    with sync_playwright() as p:
        b=p.chromium.launch(channel='msedge'); c=b.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True); pg=c.new_page(); er=[]
        pg.on('pageerror',lambda e:er.append(str(e)[:140])); pg.on('console',lambda m:m.type=='error' and er.append(m.text[:140]))
        pg.goto(U%lang); pg.wait_for_timeout(2500); cd=c.new_cdp_session(pg)
        T=lambda t,x=0,y=0:cd.send('Input.dispatchTouchEvent',{'type':t,'touchPoints':[] if t in('touchEnd','touchCancel') else [{'x':x,'y':y}]})
        def shot(n): f=f'{S}/st_{lang}_{n}.png'; pg.screenshot(path=f); ims.append(f)
        def drag(x,y,dx,dy,n=12,d=12,end=True):
            T('touchStart',x,y)
            for i in range(1,n+1): T('touchMove',max(2,min(388,x+dx*i/n)),y+dy*i/n); pg.wait_for_timeout(d)
            if end: T('touchEnd')
        sg=1 if lang=='ar' else -1
        shot('0'); drag(195,300,sg*140,0,end=False); shot('1mid'); T('touchEnd'); pg.wait_for_timeout(1500); shot('2next')
        th=pg.locator('text=/^4[5]$/').last; bb=th.bounding_box(); pg.touchscreen.tap(bb['x']+10,bb['y']-10); pg.wait_for_timeout(150); shot('3tap150'); pg.wait_for_timeout(1800); shot('4tapEnd')
        random.seed(fz)
        for g in range(50):
            y=random.choice([250,330,330,740,740]); drag(random.randint(40,350),y,random.randint(-260,260),random.randint(-6,6),random.randint(1,9),random.choice([6,12]),False); T(random.choice(['touchEnd']*4+['touchCancel'])); pg.wait_for_timeout(random.choice([20,80,300]))
        pg.wait_for_timeout(1800); shot('5fuzz'); print(lang,'errors',er[:4], 'dialogs', pg.locator('[role=dialog]').count()); b.close()
ims=[]; run('ar',ims,1); run('de',ims,2)
C=Image.new('RGB',(6*330,2*710),'#555')
for i,f in enumerate(ims): C.paste(Image.open(f).convert('RGB').resize((324,701)),((i%6)*330,(i//6)*710))
C.save(S+'/stage_try.png')
