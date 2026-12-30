import sys
from playwright.sync_api import sync_playwright
U='file:///'+sys.argv[1] if len(sys.argv)>1 else 'file:///E:/code/Qalart/docs/app-redesign/qalart-full.html'
Z="[OP.at,Math.round(OP.$('.dots').scrollLeft),Math.round(OP.$('.car').scrollLeft),OP.c.id,Q().t.length,now()?.n]"
with sync_playwright() as p:
    b=p.chromium.launch(channel='msedge'); c=b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True); x=c.new_page(); x.goto(U); x.wait_for_timeout(900); s=c.new_cdp_session(x)
    x.evaluate("window.LG=[];['pointerdown','pointercancel','pointerup','touchmove'].forEach(t=>addEventListener(t,e=>LG.push(t+(e.cancelable?'':'!')),{capture:true,passive:true}))")
    def sw(q,dx,dy=0,off=.5,xo=.5):
        k=x.locator(q).first.bounding_box(); X=max(8,min(382,k['x']+k['width']*xo)); Y=min(k['y']+k['height']*off,800)
        s.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':X,'y':Y}]})
        for i in range(1,13): s.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':X+dx*i/12,'y':Y+dy*i/12}]}); x.wait_for_timeout(14)
        s.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]}); x.wait_for_timeout(1000)
    print('start',x.evaluate(Z)); sw('.fh .dots',110); print('strip',x.evaluate(Z),x.evaluate('LG.splice(0).join(" ")')[:160]); sw('.fh .car',220,off=.4); print('stage',x.evaluate(Z)); sw('.fh .car',220,off=.4); print('stage',x.evaluate(Z)); sw('.fh .car',-220,off=.4); print('stage back',x.evaluate(Z))
    x.locator('.fh .vt').tap(); x.wait_for_timeout(500); 
    print('row swipe'); n=x.evaluate('Q().t.length'); sw('.fh .swi',200,xo=.3); print(n,x.evaluate('[Q().t.length,now().n]')); sw('.fh .swi',-200,xo=.8); print(x.evaluate('[Q().t.length,now().n]')); sw('.fh .sts',0,-250,off=.1); print('list scroll',x.evaluate("OP.$('.scroll').scrollTop"))
    print(x.evaluate("[...document.querySelectorAll('.fh .dots,.fh .car')].length")); b.close()
