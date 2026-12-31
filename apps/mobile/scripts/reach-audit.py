#!/usr/bin/env python3
"""reach-audit.py --app-url URL --lines 0..248 [--size 390x844 --locale ar --sa 36 --out reach.txt]
Opens every demo state and reports words and buttons nobody can reach: cut off by a parent that
does not scroll, outside the screen, or stuck under the tab bar at the end of the scroll.
Also lists vertical lists that would steal a sideways drag (touch-action allows both directions)."""
import argparse, importlib.util
from pathlib import Path
from urllib.parse import urlencode
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
for n, d in {"app-url": "", "lines": "0..248", "size": "390x844", "locale": "ar", "sa": "36", "out": "reach.txt"}.items():
    ap.add_argument("--" + n, default=d)
A = ap.parse_args()
W, H = map(int, A.size.split("x"))
spec = importlib.util.spec_from_file_location("ps", Path(__file__).with_name("parity-shots.py"))
ps = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ps)

JS = r"""()=>{
const shown=e=>{for(let n=e;n&&n.nodeType===1;n=n.parentElement){const c=getComputedStyle(n);if(c.display==='none'||c.visibility==='hidden'||+c.opacity<.05||n.getAttribute('aria-hidden')==='true')return false}return true};
const ovs=[...document.querySelectorAll('.ov,[role=dialog]')].filter(e=>shown(e)&&e.getBoundingClientRect().height>0);
const root=ovs.length?ovs[ovs.length-1]:document.body;
const nav=!ovs.length&&[...document.querySelectorAll('.nb')].find(e=>shown(e)&&e.getBoundingClientRect().height>0);
const navTop=nav?nav.getBoundingClientRect().top:innerHeight;
const label=e=>(e.innerText||e.getAttribute('aria-label')||e.placeholder||'').replace(/\s+/g,' ').trim().slice(0,40);
const bad=[],seen=new Set();
for(const e of root.querySelectorAll('button,input,textarea,select,a,h1,h2,h3,p,b,small,span,label')){
  if(e.closest('.sl[aria-hidden=true],.onb-track,.nb,svg')||!shown(e))continue;
  const t=label(e);const r0=e.getBoundingClientRect();if(!t||r0.width<3||r0.height<3)continue;
  let x=r0.left+r0.width/2,y=r0.top+r0.height/2,why='',fixed=getComputedStyle(e).position==='fixed',scrolled=false;
  for(let n=e.parentElement;n&&n!==document.documentElement&&!fixed;n=n.parentElement){
    const c=getComputedStyle(n),r=n.getBoundingClientRect();
    if(c.position==='fixed')fixed=true;
    if(r.width===0||r.height===0||c.overflow==='visible')continue;
    const move=(v,lo,hi,back,fwd,name)=>{if(v<lo-1&&back>1){v=Math.min(v+back,(lo+hi)/2);scrolled=true}else if(v>hi+1&&fwd>1){v=Math.max(v-fwd,(lo+hi)/2);scrolled=true}if(v<lo-1||v>hi+1)why=why||name+' cut by .'+String(n.className).trim().split(/\s+/).join('.').slice(0,50);return v};
    const ys=/auto|scroll/.test(c.overflowY),xs=/auto|scroll/.test(c.overflowX);
    const xr=n.scrollWidth-n.clientWidth,sl=Math.abs(n.scrollLeft),rtl=c.direction==='rtl';
    if(c.overflowY!=='visible')y=move(y,r.top,ys?Math.min(r.bottom,innerHeight)-2:r.bottom,ys?n.scrollTop:0,ys?n.scrollHeight-n.clientHeight-n.scrollTop:0,'y');
    if(c.overflowX!=='visible')x=move(x,xs?Math.max(r.left,0)+2:r.left,xs?Math.min(r.right,innerWidth)-2:r.right,xs?(rtl?xr-sl:sl):0,xs?(rtl?sl:xr-sl):0,'x');
    /* under the tab bar: can the list still move it up? */
    if(ys&&nav&&y>navTop&&!why){const left=n.scrollHeight-n.clientHeight-n.scrollTop-(r0.top+r0.height/2-y);if(y-left>navTop)why='stuck under tab bar'}
  }
  if(!why&&(x<0||x>innerWidth||y<0||y>innerHeight))why='off screen';
  if(why){const k=t+why;if(!seen.has(k)){seen.add(k);bad.push(e.tagName.toLowerCase()+' «'+t+'» '+why+' @'+Math.round(r0.left)+','+Math.round(r0.top))}}
}
const steal=[...document.querySelectorAll('.v3 *')].filter(e=>{const c=getComputedStyle(e);return /auto|scroll/.test(c.overflowY)&&c.overflowX!=='auto'&&c.touchAction==='auto'&&e.clientHeight>0}).map(e=>'.'+String(e.className).trim().split(/\s+/).join('.'));
return {bad,steal:[...new Set(steal)]}}"""

rep, total = [], 0
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge")
    cx = b.new_context(viewport={"width": W, "height": H}, has_touch=True)
    q = cx.new_page()
    cdp = cx.new_cdp_session(q)
    cdp.send("Emulation.setSafeAreaInsetsOverride", {"insets": {"top": int(A.sa), "topMax": int(A.sa)}})
    errs = []
    q.on("pageerror", lambda e: errs.append(str(e)[:120]))
    for line in ps.expand_lines(A.lines):
        errs.clear()
        q.set_viewport_size({"width": W, "height": H})
        q.goto(A.app_url + "?" + urlencode({"spec": "cafe", "locale": A.locale, "theme": "clay", "state": line}), wait_until="networkidle")
        try:
            q.wait_for_function("()=>!!window.__QALART_DEMO__", timeout=15000)
        except Exception:
            pass
        q.wait_for_timeout(400)
        m = q.evaluate("()=>{const d=window.__QALART_DEMO__;return d&&d.scenario?{t:d.scenario.parityTitle,mode:d.scenario.mode,steps:d.steps||[]}:null}")
        if not m or m["mode"] == "unmapped":
            rep.append(f"## {line} NOT IN DEMO")
            continue
        ok, why = ps.execute_steps(q, cdp, m["steps"])
        q.wait_for_timeout(900)
        r = q.evaluate(JS)
        total += len(r["bad"])
        if r["bad"] or r["steal"] or errs or not ok:
            rep.append(f"## {line} {m['t']}" + ("" if ok else f" | STEP FAILED {why}") + (f" | PAGE ERROR {errs[0]}" if errs else ""))
            rep += ["   " + x for x in r["bad"]] + ["   steals sideways drags: " + x for x in r["steal"]]
    b.close()
rep.append(f"TOTAL unreachable {total}")
Path(A.out).write_text("\n".join(rep), encoding="utf-8")
print(rep[-1])
