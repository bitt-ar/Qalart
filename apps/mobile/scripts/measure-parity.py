#!/usr/bin/env python3
"""measure.py --repo WORKTREE --app-url URL --lines 0..50 --out DIR [--spec cafe --locale ar --dark 0 --standard 0 --size 390x844 --sa 36]
Every visible text and button of the prototype is looked up in the app by its words; position, size and font size are compared in px.
Result per line: found / close (<=4 px, same font within 1 px) / list of misses. Pictures side by side go to DIR."""
import argparse, importlib.util, io, json, sys
from pathlib import Path
from urllib.parse import urlencode
from PIL import Image
from playwright.sync_api import sync_playwright
a=argparse.ArgumentParser(); [a.add_argument('--'+n,default=d) for n,d in dict(repo='.',app_url='',lines='',out='m',spec='cafe',locale='ar',dark='0',standard='0',size='390x844',sa='36').items()]
A=a.parse_args(); W,H=map(int,A.size.split('x')); O=Path(A.out); O.mkdir(parents=True,exist_ok=True)
sp=importlib.util.spec_from_file_location('ps',Path(A.repo)/'apps/mobile/scripts/parity-shots.py'); ps=importlib.util.module_from_spec(sp); sp.loader.exec_module(ps)
J='''(sel)=>{const ph=(sel&&document.querySelector(sel))||document.documentElement;const p=sel?ph.getBoundingClientRect():{left:0,top:0,right:innerWidth,bottom:innerHeight,width:innerWidth},k=390/p.width;
const vis=e=>{for(let n=e;n&&n!==ph.parentElement;n=n.parentElement){const c=getComputedStyle(n);if(c.display=='none'||c.visibility=='hidden'||+c.opacity<.05)return false}return true};
const inn=r=>{const x=r.left+r.width/2,y=r.top+r.height/2;return r.width>2&&r.height>2&&x>p.left&&x<p.right&&y>p.top&&y<p.bottom};
const ovs=[...ph.querySelectorAll('.ov,[role=dialog]')].filter(e=>vis(e)&&inn(e.getBoundingClientRect()));let root=ph;if(ovs.length)root=ovs[ovs.length-1];
const norm=s=>s.replace(/[\\u200e\\u200f\\u2066-\\u2069]/g,'').replace(/\\d+:\\d\\d/g,'T').replace(/\\s+/g,' ').trim();const out=[];
const top=(e,r)=>{const h=document.elementsFromPoint(r.left+r.width/2,r.top+r.height/2);const s=h.find(x=>{const c=getComputedStyle(x);return x.contains(e)||e.contains(x)||(c.backgroundColor!='rgba(0, 0, 0, 0)'&&!c.backgroundColor.endsWith(', 0)'))});return !s||s.contains(e)||e.contains(s)};
root.normalize();const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);const seen=new Map();
while(w.nextNode()){const n=w.currentNode,t=norm(n.nodeValue);if(!t||t=='·')continue;const e=n.parentElement;if(e.closest('style,script,svg,.vh,.sr-only'))continue;const g=document.createRange();g.selectNodeContents(n);const r=g.getBoundingClientRect();if(!inn(r)||!vis(e)||!top(e,r))continue;
 const d=e.closest('.gh,.dg');if(d&&!d.matches('.rw')){if(seen.has(d))continue;seen.set(d,1);const q=document.createRange();q.selectNodeContents(d);const z=q.getBoundingClientRect();out.push(['num',norm(d.textContent),(z.left-p.left)*k,(z.top-p.top)*k,z.width*k,z.height*k,parseFloat(getComputedStyle(d.querySelector('span')||d).fontSize)]);continue}
 out.push(['text',t,(r.left-p.left)*k,(r.top-p.top)*k,r.width*k,r.height*k,parseFloat(getComputedStyle(e).fontSize)])}
root.querySelectorAll('button,input,[role=button]').forEach(e=>{const r=e.getBoundingClientRect();if(!inn(r)||!vis(e)||!top(e,r))return;const t=norm(e.getAttribute('aria-label')||e.innerText||e.textContent||e.placeholder||'');if(t)out.push(['btn',t,(r.left-p.left)*k,(r.top-p.top)*k,r.width*k,r.height*k,0])});
root.querySelectorAll('img').forEach(e=>{const r=e.getBoundingClientRect();if(inn(r)&&vis(e))out.push(['img','img',(r.left-p.left)*k,(r.top-p.top)*k,r.width*k,r.height*k,0])});
return out.map(x=>x.map(v=>typeof v=='number'?Math.round(v):v))}'''
rep=[]; T=[0,0,0]
with sync_playwright() as p:
    b=p.chromium.launch(channel='msedge'); P=b.new_page(viewport={'width':1360,'height':1000}); P.goto((Path(A.repo)/'docs/app-redesign/qalart-full.html').resolve().as_uri()); P.wait_for_timeout(900)
    cx=b.new_context(viewport={'width':W,'height':H},has_touch=True); q=cx.new_page(); cdp=cx.new_cdp_session(q); cdp.send('Emulation.setSafeAreaInsetsOverride',{'insets':{'top':int(A.sa),'topMax':int(A.sa)}}); er=[]; q.on('pageerror',lambda e:er.append(str(e)[:120]))
    for L in ps.expand_lines(A.lines):
        i=int(L); er.clear(); info=P.evaluate('i=>({t:FLAT[i].t,p:FLAT[i].p})',i)
        q.set_viewport_size({'width':W,'height':H}); q.goto(A.app_url+'?'+urlencode(dict(spec=A.spec,locale=A.locale,dark=A.dark,theme='clay',standard=A.standard,state=i)),wait_until='networkidle')
        try: q.wait_for_function('()=>!!window.__QALART_DEMO__',timeout=8000)
        except Exception: pass
        q.wait_for_timeout(500); m=q.evaluate("()=>{const d=window.__QALART_DEMO__;return d?{mode:d.scenario&&d.scenario.mode,steps:d.steps||[]}:null}")
        if not m or m['mode'] in(None,'unmapped'): rep.append(f'## {i} {info["t"]}: NOT IN DEMO'); print(rep[-1]); continue
        ok,why=ps.execute_steps(q,cdp,m['steps']); q.wait_for_timeout(900)
        P.evaluate(f"STD={A.standard};fresh({json.dumps(A.spec)});G.loc={json.dumps(A.locale)};G.dark={A.dark};G.theme='clay';STD={A.standard};run({i})"); P.wait_for_timeout(900)
        fr={'h':'.fh .ph','g':'.fg .ph'}.get(info['p'],'.wf'); 
        if not P.query_selector(fr): fr='.fh .ph'
        X=[x for x in P.evaluate(J,fr) if x[1] not in('T',) or x[3]>30]; X=[x for x in X if not(x[3]<34 and x[0]!='img')]; Y=q.evaluate(J,None); free=list(Y); miss=[]; bad=[]; good=0
        for x in X:
            c=[y for y in free if y[0]==x[0] and y[1]==x[1]]
            if not c and x[0]=='btn':  # same button, other accessible name
                c=[y for y in free if y[0]=='btn' and max(abs(y[j]-x[j]) for j in range(2,6))<=4]
            if not c: miss.append(x); continue
            y=min(c,key=lambda y:abs(y[2]-x[2])+abs(y[3]-x[3])); free.remove(y); d=[y[j]-x[j] for j in range(2,6)]; cxd=d[0]+d[2]/2; cyd=d[1]+d[3]/2
            if abs(cxd)<=4 and abs(cyd)<=4 and abs(y[6]-x[6])<=1 and (x[0]=='text' or max(abs(d[2]),abs(d[3]))<=4): good+=1
            else: bad.append((x,y))
        n=len(X); T[0]+=n; T[1]+=n-len(miss); T[2]+=good
        r=[f'## {i} {info["t"]}: {round(100*good/max(n,1))}% close, {n-len(miss)}/{n} found, extra {len([y for y in free if y[0]!="img"])}'+('' if ok else f' | STEP FAILED {why}')+(f' | PAGE ERROR {er[0]}' if er else '')]
        r+=[f'   missing {x[0]} «{x[1][:50]}» at {x[2:6]} f{x[6]}' for x in miss]+[f'   moved   {x[0]} «{x[1][:40]}» proto {x[2:6]} f{x[6]} app {y[2:6]} f{y[6]}' for x,y in bad]+[f'   extra   {y[0]} «{y[1][:50]}» at {y[2:6]}' for y in free if y[0]!='img']
        rep+=r; print(r[0])
        l=Image.open(io.BytesIO(P.locator(fr).first.screenshot())).convert('RGB'); s=Image.open(io.BytesIO(q.screenshot())).convert('RGB'); l=l.resize((int(l.width*700/l.height),700)); s=s.resize((int(s.width*700/s.height),700)); C=Image.new('RGB',(l.width+s.width+10,700),'#f0f'); C.paste(l,(0,0)); C.paste(s,(l.width+10,0)); C.save(O/f'{i:03d}.png')
    b.close()
rep.append(f'TOTAL {T[2]}/{T[0]} close = {round(100*T[2]/max(T[0],1))}%, {T[1]}/{T[0]} found'); print(rep[-1]); (O/'report.txt').write_text('\n'.join(rep),encoding='utf8')
