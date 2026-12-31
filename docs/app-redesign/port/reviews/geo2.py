# geo2.py W H SA state[:std] ...   prototype (own pixels) vs app (divided by its width scale)
import sys
from playwright.sync_api import sync_playwright
W,H,SA=map(int,sys.argv[1:4]); ST=sys.argv[4:]
SEL={'menu':'.hd .ib','title':'.hd .tt b','chip':'.qcs button','digits':'.gh','pic1':'.pr img','pic2':'.pr img:nth-child(2)','pic3':'.pr img:nth-child(3)','label':'.lbt','tx':'.tx','name':'.tx h2','items':'.tx p','pill':'.tx .pi','main':'.tx .hold, .tx .bt','round':'.tx .rg','strip':'.dots button:nth-child(2)','stripnum':'.dots button:nth-child(2) .num','tabbar':'.nb .pl','tab':'.nb .t','plus':'.nb .add'}
J='''([sel])=>{const ph=document.querySelector('.fh .ph')||document.body;const p=ph.getBoundingClientRect(),k=390/p.width;const o={};for(const n in sel){const e=[...ph.querySelectorAll(sel[n])].find(x=>{const r=x.getBoundingClientRect();return r.width>1&&r.left>=p.left-60&&r.right<=p.right+60});if(!e){o[n]=null;continue}const r=e.getBoundingClientRect(),s=getComputedStyle(e);o[n]=[(r.left-p.left)*k,(r.top-p.top)*k,r.width*k,r.height*k,parseFloat(s.fontSize)*(sel._app?k:1)].map(x=>Math.round(x))}return o}'''
with sync_playwright() as p:
    b=p.chromium.launch(channel='msedge'); a=b.new_page(viewport={'width':1500,'height':1000}); a.goto('file:///E:/code/Qalart/docs/app-redesign/qalart-full.html'); a.wait_for_timeout(900); worst=0
    for st in ST:
        i,_,std=st.partition(':'); std=int(std or 0)
        a.evaluate(f"STD={std};fresh('cafe');G.loc='ar';STD={std};run({i})"); a.wait_for_timeout(600); P=a.evaluate(J,[SEL])
        c=b.new_page(viewport={'width':W,'height':H}); c.goto(f'http://127.0.0.1:3179/demo/?role=operator&spec=cafe&locale=ar&standard={std}&state={i}'); c.wait_for_timeout(1800); c.add_style_tag(content=f':root,.v3{{--sa-top:{SA}px!important}}'); c.wait_for_timeout(500); A=c.evaluate(J,[SEL]); c.screenshot(path=f'g2_{i}_{std}_{W}x{H}.png'); c.close()
        print(f'== state {st} {W}x{H} sa{SA}')
        for n in SEL:
            q,r=P[n],A[n]
            if not q and not r: continue
            if not q or not r: print(f'{n:9} proto {q} app {r}'); continue
            d=[r[k]-q[k] for k in range(4)]; print(f'{n:9} {str(q[:4]):24} f{q[4]:<4} {str(r[:4]):24} d {d}')
    b.close()
