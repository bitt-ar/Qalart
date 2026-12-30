from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(channel='msedge')
    for loc,dx in(('ar',-220),('en',220)):
        x=b.new_page(viewport={'width':1366,'height':960}); x.goto('file:///E:/code/Qalart/docs/app-redesign/qalart-full.html'); x.wait_for_timeout(900); x.evaluate(f"G.loc='{loc}';run(FLAT.findIndex(f=>f.t==='★ طلب كبير'));S.qlist=1"); x.wait_for_timeout(500)
        k=x.locator('.fh .edge').bounding_box(); X=k['x']+5;Y=k['y']+200; x.mouse.move(X,Y); x.mouse.down(); x.mouse.move(X+dx,Y,steps=8); x.mouse.up(); x.wait_for_timeout(700); print(loc,x.evaluate('OP.c.id'))
        x.locator('.fh .sts .swi').first.scroll_into_view_if_needed(); k=x.locator('.fh .sts .swi').first.bounding_box(); X=k['x']+60 if dx>0 else k['x']+k['width']-60; Y=k['y']+30; n=x.evaluate('Q().t.length'); x.mouse.move(X,Y); x.mouse.down(); x.mouse.move(X-dx*.7,Y,steps=8); x.mouse.up(); x.wait_for_timeout(700); print('row swipe',n,x.evaluate('[Q().t.length,now().n,OP.c.id]'))
