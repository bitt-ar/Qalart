import base64,io,os,json,re,subprocess,sys
from PIL import Image
b64=lambda b,m:f'data:{m};base64,'+base64.b64encode(b).decode()
A={};miss=[]
SP=['cafe','restaurant','clinic','salon','office','retail']; CF=['cof','mat','cro','toa','cak','jui']
def add(n,f,s,q):
    if not os.path.exists(f): miss.append(n); return False
    im=Image.open(f); im=im.convert('RGBA' if im.mode=='RGBA' else 'RGB'); im.thumbnail((s,s),Image.LANCZOS)
    b=io.BytesIO(); im.save(b,'WEBP',quality=q,method=6); A[n]=b64(b.getvalue(),'image/webp'); return True
for s in SP:
    for i in range(6):
        for k,z,q in(('c',440,84),('m',360,74)):
            f=f'deps/q/a/{k}_{CF[i]}.png' if s=='cafe' else f'a/{k}_{s}{i}.png'
            if not add(f'{k}_{s}{i}',f,z,q): A[f'{k}_{s}{i}']=A[f'{k}_cafe{i}']
for k in('cake','shoe','shampoo'):
    add(f'p_{k}',f'a/p_{k}.png',420,74); add(f'p_{k}_c',f'a/p_{k}_c.png',420,84); add(f'p_{k}_t',f'a/p_{k}_t.png',360,74)
D='E:/code/Qalart/apps/mobile/public/assets/sounds/'
for i,f in enumerate(sorted(x for x in os.listdir(D) if x.startswith('qalart_sound_'))): A[f's{i}']=b64(open(D+f,'rb').read(),'audio/mpeg')
U={'arabic':'U+0600-06FF,U+0750-077F,U+08A0-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FEFC','latin':'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-200B,U+2012-206F,U+20AC,U+2122,U+2212','latin-ext':'U+0100-02BA,U+1E00-1E9F,U+20A0-20AB,U+20AD-20C0'}
ff=''
def font(fam,d,slug,ws,subs):
    global ff
    for w in ws:
        for s in subs:
            f=f'{d}/package/files/{slug}-{s}-{w}-normal.woff2'
            ff+="@font-face{font-family:'%s';font-weight:%s;font-display:block;src:url(%s) format('woff2');unicode-range:%s}"%(fam,'100 900' if w=='wght' else w,b64(open(f,'rb').read(),'font/woff2'),U[s])
F='deps/t/f/fontsource-'; font('Cairo',F+'variable-cairo','cairo',['wght'],['arabic','latin','latin-ext']); font('Barlow Condensed',F+'barlow-condensed','barlow-condensed',[700,900],['latin'])
ph=open('deps/p/build.py',encoding='utf8').read()
qr=subprocess.run(['node','-e',re.search(r"\['node','-e',\"(.*?)\"\],capture",ph,re.S).group(1)],capture_output=True,text=True).stdout.strip(); assert qr
r=lambda f:open(f,encoding='utf8').read()
J=json.loads(r('i18n2.json')); js='\n'.join(r(f+'.js') for f in('data','core','op','op2','op3','gu','map','shell'))
dm=lambda o:json.dumps(o,ensure_ascii=False,separators=(',',':')).replace('</','<\\/')
html=f'''<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Qalart: كل الشاشات</title><style>{ff}{r('full.css')}</style></head><body data-s="h">
<nav class="mb"><button data-b="h">المحل</button><button data-b="g">الزبون</button><button data-b="w">العرض</button><button data-b="m">الشاشات</button></nav>
<div class="app"><aside class="side"><header><h1>كل شاشات Qalart</h1><p>اضغط أي سطر ليفتح في الهاتف. ضع علامة عليه بعد نقله إلى التطبيق. <b id="cnt"></b></p><input id="fq" type="search" placeholder="ابحث عن شاشة" aria-label="ابحث عن شاشة"></header><div class="tree"></div></aside>
<main class="main"><div class="bar"><div class="bz"></div><select id="lng" aria-label="اللغة"></select><label><input type="checkbox" id="drk">داكن</label><label><input type="checkbox" id="std">بدون متجر</label><button class="rst">ابدأ من جديد</button></div>
<div class="two"><figure class="fh"><figcaption>هاتف المحل</figcaption><div class="dv"><div></div></div></figure><figure class="fg"><figcaption>هاتف الزبون</figcaption><div class="dv"><div></div></div></figure></div>
<section class="wide"><nav><h2>العرض والطباعة</h2></nav><div class="wf"></div></section></main></div>
<script>const MS={dm(J['M'])},XD={dm(J['X'])},A={dm(A)},QR={dm(qr)};
{js}
</script></body></html>'''
O='E:/code/Qalart/docs/app-redesign/qalart-full.html'
open(O,'w',encoding='utf8').write(html); print(round(len(html)/1e6,2),'MB missing',miss)
