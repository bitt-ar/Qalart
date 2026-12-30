import io,base64,json,os,shutil
from draw import *
from page import wd,bb,A as ICONS,F,F2
OUT='E:/code/Qalart/docs/app-redesign/logos/13-final/'; os.makedirs(OUT,exist_ok=True)
CX=CY=244; W=58; R0=88
def pt(a,r): t=math.radians(a); return CX+r*math.sin(t),CY-r*math.cos(t)
# arms clockwise from 180 to 90 degrees grow; 135 is the turn
ORD=[180,225,270,315,0,45,90]; LEN=[2+i*7.6 for i in range(7)]   # centre-line length
seg=[(pt(a,R0+W/2),pt(a,R0+W/2+l)) for a,l in zip(ORD,LEN)]; TS,TE=pt(135,R0+W/2),pt(135,222)
ln=lambda s:f'M{s[0][0]:.1f} {s[0][1]:.1f}L{s[1][0]:.1f} {s[1][1]:.1f}'
arms=None
for s in seg:
    c=st(ln(s),W); arms=c if arms is None else u(arms,c)
tail=st(ln((TS,TE)),W)
allp=u(arms,tail); q=[p for v,a in allp.segments for p in a]; print('radius from centre',round(max(math.hypot(x-256,y-256) for x,y in q)),'box',[round(v) for v in allp.bounds])
AD,TD=svgd(arms),svgd(tail)
COL=[('ink','الأسود','#1A120C','#FFF3DF','#FF5A26'),('orange','البرتقالي','#FF5A26','#1A120C','#FFF3DF'),('cobalt','الأزرق','#2340E8','#FFFFFF','#FFC73A'),('burgundy','العنابي','#45132C','#F9C6D0','#FF5A26'),('cream','الكريمي','#FFF3DF','#1A120C','#FF5A26'),('mint','النعناعي','#BDE4C6','#0F2E19','#FF5A26')]
sq=lambda bg,a,t,extra='':f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="Qalart">{f"""<rect width="512" height="512" fill="{bg}"/>""" if bg else ""}<path fill="{a}" d="{AD}"/><path fill="{t}" d="{TD}"/></svg>\n'
wr=lambda n,s:open(OUT+n,'w',encoding='utf8').write(s)
for k,_,bg,a,t in COL: wr(f'icon-{k}.svg',sq(bg,a,t))
wr('mark-dark.svg',sq('','#1A120C','#FF5A26')); wr('mark-light.svg',sq('','#FFF3DF','#FF5A26')); wr('mark-mono.svg',sq('','currentColor','currentColor'))
# lockup
w0,h0=bb[2]-bb[0],bb[3]-bb[1]; z=2.6
for n,c in(('dark','#1A120C'),('light','#FFF3DF')): wr(f'lockup-{n}.svg',f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="60 60 {400+w0*z+40:.0f} 392" role="img" aria-label="Qalart"><path fill="{c}" d="{AD}"/><path fill="#FF5A26" d="{TD}"/><path fill="{c}" transform="translate({470-bb[0]*z:.1f} {244+36*z-100*z:.1f}) scale({z})" d="{wd}"/></svg>\n')
# motion: the line lights up arm by arm, twice, then the turn arrives
T=4.4; TL=math.hypot(TE[0]-TS[0],TE[1]-TS[1]); SH=TL-52
def kf(i):
    k=[(0,.22)]
    for c in(0,1.0):
        t=c+i*.125; k+=[(max(t-.06,.001),.22),(t+.06,1),(t+.5,.22)]
    k=sorted({round(t/T*100,2):v for t,v in k if t<2.0}.items()); k+=[(round((2.0+i*.03)/T*100,2),.22),(round((2.25+i*.03)/T*100,2),1),(95,1),(100,.22)]
    return f'@keyframes q{i}{{'+''.join(f'{t}%{{opacity:{v}}}' for t,v in k)+'}'
def motion(a,t,loop='infinite'):
    p=lambda s:f'{s/T*100:.1f}%'
    css=''.join(kf(i) for i in range(8))+f'@keyframes qt{{0%,{p(2.35)}{{stroke-dashoffset:{SH:.1f};stroke:{a}}}{p(2.42)}{{stroke:{t}}}{p(2.8)},95%{{stroke-dashoffset:0;stroke:{t}}}100%{{stroke-dashoffset:{SH:.1f};stroke:{a}}}}}'
    css+='.qm path{fill:none;stroke-width:58;stroke-linecap:round;animation-duration:4.4s;animation-iteration-count:'+loop+';animation-fill-mode:both}'+''.join(f'.qm path:nth-child({i+1}){{animation-name:q{i}}}' for i in range(7))+f'.qm path:nth-child(8){{stroke-dasharray:{TL:.1f} 999;animation-name:q7,qt;animation-timing-function:ease,cubic-bezier(.2,.9,.2,1)}}@media(prefers-reduced-motion:reduce){{.qm path{{animation:none!important}}}}'
    return css,'<g class="qm">'+''.join(f'<path stroke="{a}" d="{ln(s)}"/>' for s in seg)+f'<path stroke="{t}" d="{ln((TS,TE))}"/></g>'
c,g=motion('#FFF3DF','#FF5A26'); wr('motion.svg',f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="Qalart"><style>{c}</style><rect width="512" height="512" fill="#1A120C"/>{g}</svg>\n')
# Android vectors: 108dp canvas, the visible 72dp = our 512 square
vec=lambda size,vp,scale,tx,ps:f'<vector xmlns:android="http://schemas.android.com/apk/res/android"\n    android:width="{size}dp" android:height="{size}dp" android:viewportWidth="{vp}" android:viewportHeight="{vp}">\n    <group android:scaleX="{scale}" android:scaleY="{scale}" android:translateX="{tx}" android:translateY="{tx}">\n'+''.join(f'        <path android:fillColor="{c}" android:pathData="{d_}" />\n' for d_,c in ps)+'    </group>\n</vector>\n'
os.makedirs(OUT+'android',exist_ok=True); H='<?xml version="1.0" encoding="utf-8"?>\n'
wr('android/ic_launcher_foreground.xml',H+vec(108,108,round(72/512,6),18,[(AD,'#FFF3DF'),(TD,'#FF5A26')])); wr('android/ic_launcher_monochrome.xml',H+vec(108,108,round(72/512,6),18,[(AD,'#FFFFFF'),(TD,'#FFFFFF')]))
wr('android/ic_stat_qalart.xml',H+vec(24,24,round(24/400,6),round(-56*24/400,3),[(AD,'#FFFFFF'),(TD,'#FFFFFF')]))
wr('android/ic_launcher.xml',H+'<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@color/ic_launcher_background" />\n    <foreground android:drawable="@drawable/ic_launcher_foreground" />\n    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />\n</adaptive-icon>\n')
css,_=motion('var(--a)','var(--t)')
M=motion('var(--a)','var(--t)')[1]
html='''<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>شعار Qalart</title><style>
@font-face{font-family:Cairo;font-weight:200 1000;src:url(data:font/woff2;base64,@F1@) format('woff2');unicode-range:U+0600-06FF,U+200C-200E}@font-face{font-family:Cairo;font-weight:200 1000;src:url(data:font/woff2;base64,@F2@) format('woff2');unicode-range:U+0000-00FF,U+2000-206F}
*{box-sizing:border-box;margin:0}body{font-family:Cairo,sans-serif;color:var(--foreground,#1A120C);line-height:1.6}main{max-width:1000px;margin:0 auto;padding:16px 10px 24px;--bg:#1A120C;--a:#FFF3DF;--t:#FF5A26}button{font:inherit;color:inherit;background:none;border:0;cursor:pointer}svg,img{display:block;width:100%}
@CSS@
.k{background:var(--bg);transition:background .3s}.ar{fill:var(--a)}.ta{fill:var(--t)}
.r1{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:28px;align-items:center}.hero{border-radius:23%;overflow:hidden;width:100%;max-width:400px;justify-self:center}h1{font-size:32px;font-weight:900;line-height:1.3}p{font-size:16px;max-width:40ch}h2{font-size:18px;font-weight:900;margin:22px 0 10px}
.sw{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px;max-width:420px}.sw button{border-radius:23%;overflow:hidden}.sw [aria-pressed=true]{outline:3px solid currentColor;outline-offset:3px}button:focus-visible{outline:3px solid #5B78FF;outline-offset:3px}
.r2{display:grid;grid-template-columns:200px minmax(0,1fr);gap:28px;margin-top:34px;align-items:start}figcaption{font-size:14px;font-weight:700;margin-top:8px}
.ph{border-radius:34px;aspect-ratio:9/19;display:grid;place-items:center;align-content:center;gap:4px;border:7px solid #000;color:var(--a)}.ph svg{width:128px}.ph .wm{width:104px;margin-top:4px}
.c2{display:grid;gap:20px}.home{background:#1B2A3A;border-radius:28px;padding:18px 14px 14px;display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:14px 8px}.home figure{display:grid;justify-items:center;gap:4px;color:#fff;font-size:11.5px;font-weight:600;direction:ltr}.ic{border-radius:23%;overflow:hidden;width:100%;max-width:58px;aspect-ratio:1}.home .me{font-weight:900}
.row{display:flex;flex-wrap:wrap;gap:18px 26px;align-items:end}.row figure{display:grid;justify-items:start}.circ{border-radius:50%}.lk{border-radius:18px;padding:12px 20px 12px 14px;display:flex;align-items:center;gap:8px;direction:ltr;color:var(--a);height:76px}.lk svg:first-child{width:60px}.lk .wm{width:112px}
.nt{background:#fff;color:#1A120C;border-radius:20px;padding:12px 14px;display:flex;gap:12px;align-items:center;font-size:14px;line-height:1.45;width:min(330px,100%)}.nt b{display:block;font-weight:900}.nt i{flex:none;width:34px;height:34px;border-radius:50%;padding:5px}.sz{display:flex;gap:10px;align-items:end}
@media(max-width:640px){.r1{grid-template-columns:1fr}.hero{max-width:280px}.r2{grid-template-columns:1fr}.ph{width:200px;justify-self:center}.home{grid-template-columns:repeat(4,minmax(0,1fr))}}
</style></head><body><main id="m"><section class="r1"><div class="hero k"><svg viewBox="0 0 512 512" role="img" aria-label="شعار Qalart متحرك">@M@</svg></div><div><h1>شعار Qalart</h1><p>سبعة أذرع تكبر كلما اقترب الدور، والثامن يخرج: جاء دورك. ومعًا ترسم حرف Q.</p><h2>اللون</h2><div class="sw" id="sw"></div></div></section>
<section class="r2"><figure><div class="ph k"><svg viewBox="0 0 512 512" aria-hidden="true">@M@</svg>@WM@</div><figcaption>عند فتح التطبيق</figcaption></figure><div class="c2"><figure><div class="home" id="hm"></div><figcaption>بين التطبيقات</figcaption></figure><div class="row"><figure><div class="lk k">@S@@WM@</div><figcaption>مع الاسم</figcaption></figure><figure><div class="sz"><div class="ic k circ">@S@</div><div class="ic k circ" style="--bg:#D7E3F8;--a:#24406F;--t:#24406F">@S@</div><div class="ic k" style="width:32px">@S@</div><div class="ic k" style="width:20px">@S@</div></div><figcaption>أندرويد: دائري، وحسب الخلفية، وصغير</figcaption></figure><figure><div class="nt"><i class="k">@S@</i><span><b>حان دورك</b>قهوة الركن، تذكرة 044</span></div><figcaption>الإشعار</figcaption></figure></div></div></section></main><script>
const C=@C@,H=@H@,N=['Spotify','WhatsApp','Instagram','Snapchat','Airbnb','Duolingo','talabat','Careem','Twitch','Linear','Uber'],S=`@S@`,$=i=>document.getElementById(i);
$('sw').innerHTML=C.map((c,i)=>`<button class="k" data-i="${i}" aria-label="${c[1]}" title="${c[1]}" style="--bg:${c[2]};--a:${c[3]};--t:${c[4]}">${S}</button>`).join('');
const h=H.map((s,j)=>`<figure><div class="ic"><img src="${s}" alt=""></div>${N[j]}</figure>`);h.splice(7,0,`<figure class="me"><div class="ic k">${S}</div>Qalart</figure>`);$('hm').innerHTML=h.join('');
const go=i=>{const c=C[i],s=$('m').style;s.setProperty('--bg',c[2]);s.setProperty('--a',c[3]);s.setProperty('--t',c[4]);document.querySelectorAll('.sw button').forEach((b,j)=>b.setAttribute('aria-pressed',j===i))};$('sw').onclick=e=>{const b=e.target.closest('button');if(b)go(+b.dataset.i)};go(0);
</script></body></html>'''
SV=f'<svg viewBox="0 0 512 512" aria-hidden="true"><path class="ar" d="{AD}"/><path class="ta" d="{TD}"/></svg>'
WM=f'<svg class="wm" viewBox="{bb[0]:.1f} {bb[1]:.1f} {w0:.1f} {h0:.1f}" fill="currentColor" aria-label="Qalart"><path d="{wd}"/></svg>'
for a,b in(('@F1@',F),('@F2@',F2),('@CSS@',css),('@M@',M),('@WM@',WM),('@S@',SV),('@C@',json.dumps(COL,ensure_ascii=False)),('@H@',json.dumps(ICONS))): html=html.replace(a,b)
wr('index.html',html)
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(channel='msedge'); x=b.new_page(viewport={'width':512,'height':512})
    x.set_content('<body style="margin:0">'+sq(*COL[0][2:]).replace('<svg','<svg style="display:block"',1)); x.screenshot(path=OUT+'play-store-512.png')
    x=b.new_page(viewport={'width':1000,'height':900}); er=[]; x.on('pageerror',lambda e:er.append(str(e))); x.on('console',lambda m:m.type=='error' and er.append(m.text)); x.goto('file:///'+OUT+'index.html'); x.wait_for_timeout(200)
    x.evaluate("document.getAnimations().forEach(a=>{a.pause();a.currentTime=3500})"); x.wait_for_timeout(100); x.screenshot(path='f1.png',full_page=True)
    fr=[]
    for t in(300,700,1100,1800,2300,2480,2600,3200): x.evaluate(f"document.getAnimations().forEach(a=>a.currentTime={t})"); fr.append(x.locator('.hero').screenshot())
    x.click('[data-i="2"]'); x.evaluate("document.getAnimations().forEach(a=>a.currentTime=3500)"); x.wait_for_timeout(400); x.screenshot(path='f2.png',full_page=True); print(er,sorted(os.listdir(OUT))); b.close()
from PIL import Image
G=Image.new('RGB',(8*160,160),'white')
for i,s in enumerate(fr): G.paste(Image.open(io.BytesIO(s)).convert('RGB').resize((156,156)),(i*160,2))
G.save('frames.png')
