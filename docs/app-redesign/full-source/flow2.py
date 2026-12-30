from playwright.sync_api import sync_playwright
U='file:///E:/code/Qalart/docs/app-redesign/qalart-full.html'
with sync_playwright() as p:
    b=p.chromium.launch(channel='msedge'); x=b.new_page(viewport={'width':1366,'height':960}); x.on('pageerror',lambda e:print('ERR',str(e)[:300])); x.on('console',lambda m:m.type=='error' and print('CON',m.text[:200])); x.goto(U); x.wait_for_timeout(1000)
    H='.fh .ph ';Gx='.fg .ph ';E=x.evaluate
    C=lambda q,w=600:(x.locator(q).first.click(timeout=4000),x.wait_for_timeout(w))
    def drag(q,dx,dy,off=(.5,.5),hold=0):
        k=x.locator(q).first.bounding_box(); X=k['x']+k['width']*off[0];Y=k['y']+k['height']*off[1]; x.mouse.move(X,Y); x.mouse.down(); x.wait_for_timeout(hold); x.mouse.move(X+dx,Y+dy,steps=10); x.mouse.up(); x.wait_for_timeout(600)
    st=lambda:E('[now()?.n,me()?.s,GU.c.id,OP.c.id,OP.sh.map(s=>s.id).join(),S.served]')
    x.locator(H+'.hold').click(); print('short tap: nothing',st(),x.locator(H+'.hold.tip').count())
    drag(H+'.hold',0,0,hold=1000); x.wait_for_timeout(700); print('held: served',st())
    C(H+'.sl .cta .bt.p',900); print('call from stage',st()); C(H+'.dots button:nth-child(3)',900); print('third guest',E('OP.at')); C(H+'.dots button:nth-child(1)',900); C(H+'.qcs [aria-selected=true]'); C(H+'.sheet .chs button:nth-child(2)'); print('filtered',E('[OP.d.sf,OP.el.querySelectorAll(".sl").length]')); E('OP.d.sf=""'); C(H+'.hd .ib'); C(H+'[data-a="go|settings"]'); C(H+'[data-a="tgl|qlist"]'); C(H+'.ph2 .ib'); print('list',E('S.qlist'),'bells in rows',x.locator(H+'.str .ib').count()); n=E('Q().t.length'); drag(H+'.swi',-200,0,(.8,.5)); x.wait_for_timeout(600); print('swipe = call 044',n,E('Q().t.length'),st()); drag(H+'.swi',200,0,(.3,.5)); print('swipe back = remove',n,E('Q().t.length'),st()); E('S.qlist=0;OP.draw()'); print('stage again',x.locator(H+'.car').count()); print('scroll guest',E('GU.c.id')); C(Gx+'.bt.p',900); print('on my way',st())
    C(H+'.tap',600); print('tap ticket -> order',st()); C(H+'[data-a^=kprint]',500); print('print',E('W.k+W.n'),x.locator(H+'.toast').inner_text()); drag(H+'.edge',-220,0); print('edge swipe back',st())
    E("run(FLAT.findIndex(f=>f.t==='حظر الجهاز'))"); drag(H+'.sheet',0,40,(.5,.03)); print('small pull stays',st()); drag(H+'.sheet',0,260,(.5,.1)); print('pull closes',st())
    C(H+'.hd .ib'); print('drawer',st()); drag(H+'.drw',200,0,(.4,.6)); print('drawer swiped',st())
    C(H+'.hd .ib'); x.mouse.click(x.locator(H).first.bounding_box()['x']+20,400); x.wait_for_timeout(400); print('tap outside',st())
    # change request
    E("run(FLAT.findIndex(f=>f.t==='طلب التعديل على شاشة الطابور'))"); C(H+'.tap'); print('order 045',E("[tot(t0(45)),tot({l:t0(45).ch}),chn(t0(45))]")); C(H+'.foot .bt.p'); print('approved',E("[JSON.stringify(t0(45).l),t0(45).ch]"),st())
    # cost page
    E("run(FLAT.findIndex(f=>f.t==='لوحة التقارير'))"); C(H+'.nb .add'); print('cost page',st()); C(H+'.foot .bt.p'); print('err',x.locator(H+'.errt').inner_text()); x.fill(H+'.amt input','75'); C(H+'.foot .bt.p',900); print('saved',st(),E('S.led[0].v'))
    # variants from tray, product page and back
    E("run(FLAT.findIndex(f=>f.t==='تعديل الطلب (الصينية)'))"); C(H+'.mi'); print('variant page',st()); C(H+'[data-a^="tadd|0|1"]'); C(H+'.foot .bt.p'); print('back in tray',st(),E('JSON.stringify(OP.d.tl)'))
    # no store switch live
    E("run(FLAT.findIndex(f=>f.t==='هوية المتجر'))"); C(H+'[data-a="tgl|menu"]'); C(H+'.ph2 .ib'); print('no store',st(),E('S.menu'),x.locator(H+'.nb .t').count(),x.locator(H+'.hold').inner_text())
    C(Gx+'.nb .add'); x.fill(Gx+'[data-i="A.code"]','rb7k42'); C(Gx+'.sheet>.bt.p:last-of-type',1200); print('join',st()); C(Gx+'.sbs button',900); print('nameless pass',st(),E('[S.me,me().nm]'))
    # guest with store: join + order + change
    E("run(FLAT.findIndex(f=>f.t==='لا تذاكر'))"); C(Gx+'.nb .add'); x.fill(Gx+'[data-i="A.code"]','rb7k42'); x.fill(Gx+'[data-i="A.gn"]','سعاد'); C(Gx+'.sheet>.bt.p:last-of-type',1200); C(Gx+'.sbs button',900); C(Gx+'.it:nth-child(2) [data-a^=gadd]'); C(Gx+'.ordb .bt.p',900); print('ordered',st(),E('JSON.stringify(me().l)')); C(Gx+'.hro .bt.p',800); C(Gx+'.it:nth-child(3) [data-a^=gadd]'); C(Gx+'.ordb .bt.p',800); print('change sent',E('JSON.stringify(me().ch)'),x.locator(H+'.chb').count())
    # new item auto picture
    E("run(FLAT.findIndex(f=>f.t==='عنصر جديد'))"); x.fill(H+'[data-i="A.ed.nm"]','برجر دجاج'); x.wait_for_timeout(300); print('auto pic',E('OP.d.ed.x.lib')); C(H+'.edp'); print('photo page',st()); C(H+'.foot .bt'); print(st())
    E("run(FLAT.findIndex(f=>f.t==='★ صورة من هاتفك'))"); x.set_input_files(H+'.upl input','../g/p_shoe.png'); x.wait_for_timeout(2000); print('upload',E('!!OP.d.ed.x.up'))
    E("run(FLAT.findIndex(f=>f.t==='نوع النشاط'))"); C(H+'[data-a="biz|clinic"]',900); print('biz',st(),E('S.spec'))
    x.locator(H).first.focus() if 0 else x.keyboard.press('Escape'); x.wait_for_timeout(500); print('esc',st())
    m=b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True).new_page(); m.on('pageerror',lambda e:print('MERR',str(e)[:300])); m.goto(U); m.wait_for_timeout(900); m.screenshot(path='m1.png'); print('mobile',m.evaluate('[document.documentElement.scrollWidth,innerWidth]')); b.close()
