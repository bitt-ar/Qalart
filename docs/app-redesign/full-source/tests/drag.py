from playwright.sync_api import sync_playwright
U='file:///E:/code/Qalart/docs/app-redesign/qalart-full.html'
Z="[OP.at,Math.round(OP.$('.dots').scrollLeft),Math.round(OP.$('.car').scrollLeft),OP.c.id,OP.sh.length]"
with sync_playwright() as p:
    b=p.chromium.launch(channel='msedge')
    for loc,D in(('ar',1),('en',-1)):
        x=b.new_page(viewport={'width':1366,'height':960}); er=[]; x.on('pageerror',lambda e:er.append(str(e))); x.goto(U); x.wait_for_timeout(900); x.evaluate(f"G.loc='{loc}';redraw()"); x.wait_for_timeout(300)
        def drag(q,dx,dy=0,n=10,off=.5):
            k=x.locator(q).first.bounding_box(); X=k['x']+k['width']/2;Y=k['y']+k['height']*off; x.mouse.move(X,Y); x.mouse.down()
            for i in range(1,n+1): x.mouse.move(X+dx*i/n,Y+dy*i/n); x.wait_for_timeout(12)
            x.mouse.up(); x.wait_for_timeout(1100)
        print(loc,'start',x.evaluate(Z)); drag('.fh .dots',90*D); print(' strip dragged',x.evaluate(Z)); drag('.fh .dots',-200*D); print(' strip back',x.evaluate(Z))
        drag('.fh .car',160*D,off=.4); print(' stage dragged = next',x.evaluate(Z)); drag('.fh .car',30*D,off=.4,n=30); print(' small pull stays',x.evaluate(Z)); drag('.fh .car',160*D,off=.4); print(' next again',x.evaluate(Z)); drag('.fh .car',-160*D,off=.4); print(' previous',x.evaluate(Z))
        x.locator('.fh .dots button').nth(4).click(); x.wait_for_timeout(900); print(' tap 5th',x.evaluate(Z)); x.locator('.fh .tap').nth(4).click(); x.wait_for_timeout(500); print(' tap ticket',x.evaluate('OP.c.id'))
        x.evaluate("run(FLAT.findIndex(f=>f.t==='عرض القائمة: اسحب للنداء أو الإزالة'))"); x.wait_for_timeout(300); drag('.fh .sts',0,-250,off=.1); print(' list by drag',x.evaluate("[OP.$('.scroll').scrollTop>150,Q().t.length,OP.c.id]"),er); x.close()
    # real touch
    c=b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True); x=c.new_page(); x.goto(U); x.wait_for_timeout(900); s=c.new_cdp_session(x)
    def sw(q,dx,off=.5):
        k=x.locator(q).first.bounding_box(); s.send('Input.synthesizeScrollGesture',{'x':k['x']+k['width']/2,'y':k['y']+k['height']*off,'xDistance':dx,'yDistance':0,'gestureSourceType':'touch','speed':900}); x.wait_for_timeout(900)
    print('touch start',x.evaluate(Z)); sw('.fh .dots',90); print(' strip',x.evaluate(Z)); sw('.fh .car',250,.4); print(' stage',x.evaluate(Z)); x.locator('.fh .dots button').nth(3).tap(); x.wait_for_timeout(900); print(' tap 4th',x.evaluate(Z)); b.close()
