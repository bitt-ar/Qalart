import os
from playwright.sync_api import sync_playwright
from PIL import Image
S=os.path.dirname(os.path.abspath(__file__))
JP='''()=>{const ph=document.querySelector('.fh .ph')||document.body;const p=ph.getBoundingClientRect(),k=390/p.width;return ['.drw','.dwh','.dwh small','.dwh strong','.dwh em','.dwh .cut','.dwl','.dwl .dwb','.dwl .dwb .i','.dwl .dwb:nth-child(2)','.dwo','.dwf'].map(s=>{const e=ph.querySelector(s);if(!e)return [s,null];const r=e.getBoundingClientRect();return [s,...[r.left-p.left,r.top-p.top,r.width,r.height].map(x=>Math.round(x*k)),getComputedStyle(e).fontSize]})}'''
with sync_playwright() as p:
    b=p.chromium.launch(channel='msedge'); a=b.new_page(viewport={'width':1500,'height':1000}); a.goto('file:///E:/code/Qalart/docs/app-redesign/qalart-full.html'); a.wait_for_timeout(900)
    a.evaluate("STD=0;fresh('cafe');G.loc='ar';run(50)"); a.wait_for_timeout(900); P=a.evaluate(JP); a.locator('.fh .ph').first.screenshot(path=S+'/dp.png')
    c=b.new_page(viewport={'width':390,'height':844}); c.goto('http://127.0.0.1:3179/demo/?role=operator&spec=cafe&locale=ar'); c.wait_for_timeout(1800); c.add_style_tag(content=':root,.v3{--sa-top:36px!important}'); c.locator('.hd .ib').first.click(); c.wait_for_timeout(1000); A=c.evaluate(JP); c.screenshot(path=S+'/da.png')
    for x,y in zip(P,A): print(x,y[1:])
    b.close()
x=Image.open(S+'/dp.png').convert('RGB'); y=Image.open(S+'/da.png').convert('RGB'); x=x.resize((int(x.width*844/x.height),844)); C=Image.new('RGB',(x.width+410,844),'#555'); C.paste(x,(0,0)); C.paste(y,(x.width+20,0)); C.save(S+'/drw.png')
