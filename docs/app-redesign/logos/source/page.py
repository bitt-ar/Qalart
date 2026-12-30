import sys,json,io,base64,os; sys.path.insert(0,'lib')
from draw import *
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from PIL import Image
O={k:dict(bg=bg,p=[[svgd(p),c] for p,c in ps]) for k,(bg,ps) in L.items()}
f=instantiateVariableFont(TTFont('../t/f/fontsource-variable-cairo/package/files/cairo-latin-wght-normal.woff2'),{'wght':900}); gs=f.getGlyphSet();cm=f.getBestCmap()
W=Path();x=0
for ch in 'Qalart':
    g=gs[cm[ord(ch)]]; g.draw(TransformPen(W.getPen(),(.1,0,0,-.1,x,100))); x+=g.width*.1-1.2
W.simplify(); wd=svgd(W); bb=W.bounds
OUT='E:/code/Qalart/docs/app-redesign/logos/'; os.makedirs(OUT,exist_ok=True)
N=[('القاف','حرف ق، والنقطتان فوقه ضيفان ينتظران.'),('التذكرة','تذكرة تُسحب من الحلقة، فتصير ذيل حرف Q.'),('الأول','رقم 1 داخل Q: دورك هو الأول.'),('التالي','ذيل Q سهم يقول: تفضّل، التالي.'),('الصف','الواقف في الأمام يغطي من خلفه.'),('المسار','حبل الانتظار يلتف حتى يصل إلى الشباك.'),('الدور','عجلة من أربعة أرباع، وربع واحد خرج دوره.'),('الرقم','صفر الرقم 042 في تطبيقك صار حرف Q.'),('القائمة','صفوف الطابور، والأخير يخرج ليُخدم.'),('النداء','فقاعة كلام على شكل Q، ونقطة تنبيه.'),
('المسح','زاوية رمز QR التي يمسحها الضيف، ومعها مربع صغير يكمل Q.'),('الحبل','عمودان وحبل الانتظار الذي يعرفه الجميع.'),('الانتظار','دائرة تحميل تنتظر، وذراع واحد جاء دوره.'),('الباب','أقواس تدخل في بعضها حتى تصل إلى الباب.'),('اللوحة','حرف Q ينقلب مثل لوحة المواعيد في المطار.'),('التذاكر','ثلاث تذاكر في يدك، والأولى في الأمام.'),('الشفافية','حرف q صغير من قطعتين تتداخلان.'),('اللفة','لفة تذاكر من الجنب، والتذكرة التالية تخرج منها.'),('البطريق','أشهر من يقف في الصف بنظام.'),('الكلاسيكي','حرف Q بخط أنيق وذيل طويل.')]
for k,o in O.items():
    inner='\n  '.join(f'<path fill="{c}" fill-rule="evenodd" d="{a}"/>' for a,c in o['p'])
    n=N[int(k[:2])-1][0]
    open(OUT+k+'.svg','w',encoding='utf8').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="Qalart">\n  <rect width="512" height="512" fill="{o["bg"]}"/>\n  {inner}\n</svg>\n')
    open(OUT+k+'-mono.svg','w',encoding='utf8').write('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="currentColor" role="img" aria-label="Qalart">\n  '+'\n  '.join(f'<path fill-rule="evenodd" d="{a}"/>' for a,c in o['p'] if c not in MONO.get(k,()))+'\n</svg>\n')
big=Image.open('big.png'); pick=[0,1,2,7,4,9,20,21,26,29,5]; A=[]
for i in pick:
    g=big.crop(((i%9)*184+7,(i//9)*200+5,(i%9)*184+177,(i//9)*200+175)).resize((120,120)); b=io.BytesIO(); g.save(b,'WEBP',quality=82); A.append('data:image/webp;base64,'+base64.b64encode(b.getvalue()).decode())
D=json.dumps([dict(k=k,x=list(MONO.get(k,())),n=N[i][0],t=N[i][1],**o) for i,(k,o) in enumerate(O.items())],ensure_ascii=False)
F=base64.b64encode(open('../t/f/fontsource-variable-cairo/package/files/cairo-arabic-wght-normal.woff2','rb').read()).decode();F2=base64.b64encode(open('../t/f/fontsource-variable-cairo/package/files/cairo-latin-wght-normal.woff2','rb').read()).decode()
html='''<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Qalart: عشرون شعارًا</title><style>
@font-face{font-family:Cairo;font-weight:200 1000;src:url(data:font/woff2;base64,%s) format('woff2');unicode-range:U+0600-06FF,U+200C-200E}@font-face{font-family:Cairo;font-weight:200 1000;src:url(data:font/woff2;base64,%s) format('woff2');unicode-range:U+0000-00FF,U+2000-206F}
*{box-sizing:border-box;margin:0}body{font-family:Cairo,sans-serif;color:var(--foreground,#1A120C);line-height:1.6}main{max-width:1080px;margin:0 auto;padding:20px 12px 28px}button{font:inherit;color:inherit;background:none;border:0;cursor:pointer}svg,img{display:block}
.ic{border-radius:23%%;overflow:hidden}.ic svg{width:100%%;height:100%%}
.top{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px 40px;align-items:center;margin-bottom:28px}
.lead{display:flex;align-items:center;gap:22px}.lead .ic{width:168px;flex:none}.lead h1{font-size:30px;font-weight:900;line-height:1.3}.lead p{font-size:16.5px;max-width:26ch}
.use{display:flex;align-items:center;gap:16px;flex-wrap:wrap;margin-top:20px}.lock{display:flex;align-items:center;gap:12px;direction:ltr;background:#fff;color:#1A120C;border-radius:16px;padding:10px 18px 10px 10px}.lock .ic{width:48px}.lock svg.wm{height:26px;width:auto}
.s{display:flex;align-items:center;gap:10px}.s .a{width:48px}.s .b{width:32px}.s .c{width:20px}.th{background:#D7E3F8;color:#24406F}
.home{background:#1B2A3A;border-radius:30px;padding:22px 18px 16px;display:grid;grid-template-columns:repeat(4,1fr);gap:16px 10px}.home figure{display:grid;justify-items:center;gap:5px;color:#fff;font-size:12px;font-weight:600;direction:ltr}.home .ic{width:min(64px,100%%);aspect-ratio:1}.home img{width:100%%}.home .me{font-weight:900}
.g{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:22px 16px}.g h2{grid-column:1/-1;font-size:21px;font-weight:900}.g h2+button~h2{margin-top:14px}.g button{text-align:start;display:flex;flex-direction:column;border-radius:22px;padding:0}.g .ic{width:100%%;aspect-ratio:1;margin-bottom:8px;transition:transform .2s}.g button:hover .ic{transform:translateY(-3px)}.g [aria-pressed=true] .ic{outline:4px solid var(--foreground,#1A120C);outline-offset:4px}.g b{font-weight:900;font-size:17px;display:block}.g b i{font-style:normal;opacity:.6;margin-inline-end:7px}.g span{font-size:13.5px;line-height:1.55;display:block}
button:focus-visible{outline:3px solid #2340E8;outline-offset:4px}
@media(max-width:620px){.top{grid-template-columns:1fr}.g{grid-template-columns:1fr 1fr}.lead .ic{width:118px}.lead h1{font-size:25px}}@media(prefers-reduced-motion:reduce){*{transition:none!important}}
</style></head><body><main><section class="top"><div><div class="lead" id="ld" aria-live="polite"></div><div class="use" id="us"></div></div><div class="home" id="hm"></div></section><section class="g" id="g"></section></main><script>
const D=%s,H=%s,HN=['Spotify','WhatsApp','Instagram','Snapchat','Airbnb','Duolingo','talabat','Careem','Twitch','Linear','Uber'];
const WM='<svg class="wm" viewBox="%s" fill="currentColor" aria-label="Qalart"><path d="%s"/></svg>';
const sv=(o,m)=>`<svg viewBox="0 0 512 512" aria-hidden="true">${m?'':`<rect width="512" height="512" fill="${o.bg}"/>`}${o.p.filter(q=>!m||!o.x.includes(q[1])).map(([d,c])=>`<path fill-rule="evenodd" d="${d}" fill="${m?'currentColor':c}"/>`).join('')}</svg>`,ic=(o,c='',m)=>`<div class="ic ${c}" ${o.bg==='#FFFFFF'&&!m?'style="box-shadow:0 0 0 1px #0002"':''}>${sv(o,m)}</div>`;
const $=i=>document.getElementById(i);let c=0;
const cd=(o,i)=>`<button data-i="${i}">${ic(o)}<b><i>${i+1}</i>${o.n}</b><span>${o.t}</span></button>`;$('g').innerHTML='<h2>العشرة الجديدة</h2>'+D.slice(10).map((o,i)=>cd(o,i+10)).join('')+'<h2>العشرة الأولى</h2>'+D.slice(0,10).map(cd).join('');
const go=i=>{c=i;const o=D[i];$('ld').innerHTML=ic(o)+`<div><h1>${i+1}. ${o.n}</h1><p>${o.t}</p></div>`;$('us').innerHTML=`<div class="lock">${ic(o)}${WM}</div><div class="s">${ic(o,'a')}${ic(o,'b')}${ic(o,'c')}${ic(o,'a th',1)}</div>`;const l=H.map((s,j)=>`<figure><div class="ic"><img src="${s}" alt=""></div>${HN[j]}</figure>`);l.splice(5,0,`<figure class="me">${ic(o)}Qalart</figure>`);$('hm').innerHTML=l.join('');document.querySelectorAll('.g button').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.i===i))};
$('g').onclick=e=>{const b=e.target.closest('button');if(b)go(+b.dataset.i)};go(17);
</script></body></html>'''%(F,F2,D,json.dumps(A),' '.join(f'{v:.1f}' for v in (bb[0],bb[1],bb[2]-bb[0],bb[3]-bb[1])),wd)
open(OUT+'index.html','w',encoding='utf8').write(html); print(len(html)//1024,'KB',len(os.listdir(OUT)))
