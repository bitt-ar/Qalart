# crawl: python tk.py [spec] [loc] [dark] [std] [shots]
import sys,json
from playwright.sync_api import sync_playwright
from PIL import Image,ImageDraw
import io
U='file:///E:/code/Qalart/docs/app-redesign/qalart-full.html'
a=dict(x.split('=') for x in sys.argv[1:]); spec=a.get('spec','cafe'); loc=a.get('loc','ar'); dark=int(a.get('dark',0)); std=int(a.get('std',0)); pre=a.get('out')
OV='''(el)=>{const r=el.getBoundingClientRect(),k=r.width/el.offsetWidth,o=[];
el.querySelectorAll('*').forEach(e=>{const c=getComputedStyle(e);if(e.closest('svg,.nb')||c.display==='none'||c.visibility==='hidden')return;const b=e.getBoundingClientRect();if(!b.width)return;
 const nm=e.className&&e.className.slice?e.className.slice(0,18):e.tagName;
 const sc=e.closest('.qcs,.chs,.dots,.lki,.car,.gh,.pr,.scb,.toast,.svn,.mnu,.spt,.fan,.wall');
 const own=[...e.childNodes].some(n=>n.nodeType===3&&n.data.trim());
 if(own&&!sc&&!e.closest('.wall')&&(b.left<r.left-1||b.right>r.right+1))o.push('OUT '+nm+':'+e.textContent.trim().slice(0,22));
 if(own&&!e.matches('.vh')&&(c.overflowX==='hidden'||c.textOverflow==='ellipsis')&&e.scrollWidth>e.clientWidth+1&&!e.matches('.gh,.dg'))o.push('CLIP '+nm+':'+e.textContent.trim().slice(0,30));
 if(e.matches('button,[role=button],label.fd')&&!sc){for(const n of e.querySelectorAll('span,b,small,h2')){const q=n.getBoundingClientRect();if(q.width&&!n.closest('.dg,.hrd,.dots,.fan,.nb')&&!n.matches('.dg,.cut,.sw')&&(q.right>b.right+2||q.left<b.left-2)&&getComputedStyle(n).position!=='absolute'){o.push('SPILL '+nm+':'+n.textContent.trim().slice(0,30));break}}}
 if(e.matches('button,[role=button],input')&&!e.matches('.avb,.spt *,.dts *,.pi')&&(b.height/k<40||b.width/k<30)&&!e.closest('.nob'))o.push('SMALL '+nm+' '+Math.round(b.width/k)+'x'+Math.round(b.height/k));
});el.querySelectorAll('.sheet,.drw').forEach(e=>{if(e.scrollHeight>e.clientHeight+2)o.push('SHEETSCROLL '+e.scrollHeight+'>'+e.clientHeight)});return [...new Set(o)]}'''
with sync_playwright() as p:
    b=p.chromium.launch(channel='msedge'); x=b.new_page(viewport={'width':1360,'height':1000},reduced_motion='reduce'); errs=[]
    x.on('pageerror',lambda e:errs.append('ERR '+str(e)[:300])); x.on('console',lambda m:m.type=='error' and errs.append('CON '+m.text[:200])); x.on('request',lambda r:r.url.startswith('http') and errs.append('NET '+r.url))
    x.goto(U); x.wait_for_timeout(900); x.add_style_tag(content='*{animation-duration:0s!important;animation-delay:0s!important;transition:none!important}')
    print(errs[:5]); n=x.evaluate('FLAT.length'); print('entries',n,errs[:5]); errs.clear()
    x.evaluate(f"G.loc='{loc}';G.dark={dark};STD={std};fresh('{spec}');redraw()")
    im=[];rep=0
    for i in range(n):
        err=x.evaluate(f'(()=>{{try{{run({i})}}catch(e){{return e.stack.slice(0,400)}}}})()'); err and errs.append(err); x.wait_for_timeout(60 if not pre else 420)
        e=x.evaluate('({t:FLAT[%d].t,p:FLAT[%d].p})'%(i,i)); sel='.fh .ph' if e['p']=='h' else '.fg .ph' if e['p']=='g' else '.wf'
        o=x.evaluate('('+OV+')(document.querySelector("%s"))'%sel) if e['p']!='w' else []
        if errs or o: print(i,e['t'],errs[:3],o[:7]); rep+=1
        errs.clear()
        if pre:
            s=x.locator('.fh .dv' if e['p']=='h' else '.fg .dv' if e['p']=='g' else '.wf').screenshot(); g=Image.open(io.BytesIO(s)).convert('RGB'); g.thumbnail((336,727)); im.append((i,g))
    print('flagged',rep,'seen',x.evaluate('SEEN.size')); json.dump(x.evaluate('[...SEEN]'),open(f'seen_{spec}_{loc}_{dark}_{std}.json','w'))
    b.close()
if pre:
    R=12
    for s in range(0,len(im),R):
        W=Image.new('RGB',(344*6,750*2),'white'); d=ImageDraw.Draw(W)
        for k,(i,g) in enumerate(im[s:s+R]): W.paste(g,((k%6)*344,(k//6)*750+18)); d.text(((k%6)*344+4,(k//6)*750+3),str(i),fill='black')
        W.save(f'{pre}{s//R}.png')
