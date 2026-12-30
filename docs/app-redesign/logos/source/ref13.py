from draw import *
def arm(k,n,r0,r1,w): return tf(rr(256-w/2,256-r1,w,r1-r0,w/2),k*360/n+0)
def mk(n,r0,r1,w,t,tw=None,grow_=None,rot=0):
    o=None;tk={8:3,10:None,6:None}[n] if n==8 else None
    for k in range(n):
        a=k*360/n+rot
        if abs(a-135)<.1: continue
        R=r1 if not grow_ else grow_(((a-135)%360)/360)
        c=tf(rr(256-w/2,256-R,w,max(w,R-r0),w/2),a); o=c if o is None else u(o,c)
    tw=tw or w; return o,tf(rr(256-tw/2,256-t,tw,t-r0,tw/2),135)
V={'A':mk(8,78,166,50,226),'B':mk(8,86,172,58,238),'C':mk(8,92,172,54,240,grow_=lambda f:146+0*f if f<.0 else 150+30*f),
'D':mk(8,84,172,54,240,58,grow_=lambda f:84+54+44*f),'E':mk(6,70,168,72,238,rot=15),'F':mk(12,104,172,40,240,46,rot=15)}
if __name__=='__main__':
    from playwright.sync_api import sync_playwright
    h='<body style="margin:0;background:#ddd;display:grid;grid-template-columns:repeat(6,210px);gap:10px;padding:10px">'
    for k,(a,t) in V.items():
        s=lambda z,mo=0:f'<svg width={z} height={z} viewBox="0 0 512 512" style="border-radius:{z*.23}px;margin:3px"><rect width=512 height=512 fill="{"#fff" if mo else IN}"/><g transform="translate(-13 -13)"><path d="{svgd(a)}" fill="{"#111" if mo else CR}"/><path d="{svgd(t)}" fill="{"#111" if mo else OR}"/></g></svg>'
        h+=f'<div>{k}<br>{s(200)}<br>{s(48)}{s(28)}{s(18)}{s(48,1)}</div>'
    with sync_playwright() as p:
        b=p.chromium.launch(channel='msedge'); x=b.new_page(viewport={'width':1330,'height':310}); x.set_content(h); x.screenshot(path='r13.png'); b.close()
