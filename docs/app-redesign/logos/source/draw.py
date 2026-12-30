import sys,math,os; sys.path.insert(0,'lib')
import pathops as P
from pathops import Path,op,PathOp,LineCap,LineJoin
from fontTools.svgLib.path import parse_path
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
P.Path.__doc__
U,D,X=PathOp.UNION,PathOp.DIFFERENCE,PathOp.INTERSECTION
def d(s):
    p=Path(); parse_path(s,p.getPen()); return p
K=.5522847
def circ(x,y,r,ry=None):
    ry=ry or r;a,b=r*K,ry*K
    return d(f'M{x+r} {y}C{x+r} {y+b} {x+a} {y+ry} {x} {y+ry}C{x-a} {y+ry} {x-r} {y+b} {x-r} {y}C{x-r} {y-b} {x-a} {y-ry} {x} {y-ry}C{x+a} {y-ry} {x+r} {y-b} {x+r} {y}Z')
def rr(x,y,w,h,r):
    r=[r]*4 if not isinstance(r,(list,tuple)) else r; a,b,c,e=r; k=1-K
    return d(f'M{x+a} {y}H{x+w-b}C{x+w-b*k} {y} {x+w} {y+b*k} {x+w} {y+b}V{y+h-c}C{x+w} {y+h-c*k} {x+w-c*k} {y+h} {x+w-c} {y+h}H{x+e}C{x+e*k} {y+h} {x} {y+h-e*k} {x} {y+h-e}V{y+a}C{x} {y+a*k} {x+a*k} {y} {x+a} {y}Z')
def poly(*p): return d('M'+'L'.join(f'{a} {b}' for a,b in p)+'Z')
def tf(p,rot=0,cx=256,cy=256,dx=0,dy=0,s=1):
    a=math.radians(rot);c,n=math.cos(a)*s,math.sin(a)*s;q=Path();p.draw(TransformPen(q.getPen(),(c,n,-n,c,cx-cx*c+cy*n+dx,cy-cx*n-cy*c+dy)));return q
def u(*ps):
    r=ps[0]
    for p in ps[1:]: r=op(r,p,U)
    return r
def m(a,*bs):
    for b in bs: a=op(a,b,D)
    return a
def x_(a,b): return op(a,b,X)
def st(s,w,cap=LineCap.ROUND_CAP,join=LineJoin.ROUND_JOIN):
    p=d(s) if isinstance(s,str) else Path(s); p.stroke(w,cap,join,4); p.convertConicsToQuads(.05); p.simplify(); p.convertConicsToQuads(.05); return p
def grow(p,w): return u(p,st(p,w*2))
def svgd(p):
    p=Path(p); p.convertConicsToQuads(.05); s=SVGPathPen(None,lambda v:f'{v:.1f}'.rstrip('0').rstrip('.')); p.draw(s); return s.getCommands()
OR,BL,MI,PI,BU,YE,CR,IN,WH='#FF5A26','#2340E8','#BDE4C6','#F9C6D0','#45132C','#FFC73A','#FFF3DF','#1A120C','#FFFFFF'
L={}
# 1 qaf: the Arabic letter, two dots waiting above
ring=st('M318 187A55 55 0 1 1 317.9 187Z',60)
bowl=st('M373 242V268A111 111 0 0 1 151 268V256',60)
L['01-qaf']=(BL,[(u(ring,bowl),WH),(u(circ(281,104,31),circ(355,104,31)),YE)])
# 2 ticket: a ticket pulled out of the ring is the tail
tk=m(rr(256-62,256-128,124,256,24),circ(194,236,27),circ(318,236,27))
tk=tf(tk,-45,256,256,58,58)
L['02-ticket']=('#0E8A57',[(m(circ(226,226,156),grow(tk,18)),CR),(tk,YE)])
# 3 first: number one is the hole in the Q
one=u(rr(230,140,64,218,8),poly((236,140),(294,140),(294,214),(182,214),(182,190)))
L['03-first']=(YE,[(m(u(circ(246,248,166),rr(250,348,184,66,[0,33,33,0])),one),IN)])
# 4 next: the tail leaves as an arrow
q=m(circ(238,238,154),circ(238,238,62))
arrow=u(st('M262 262L392 392',54,LineCap.ROUND_CAP),st('M404 292V404H292',54))
L['04-next']=(MI,[(m(q,grow(arrow,20)),'#0F2E19'),(arrow,OR)])
# 5 the line: the one in front hides the ones behind
a,b,c=circ(312,256,120),circ(238,256,120),circ(166,256,120)
L['05-line']=(PI,[(m(a,circ(312,256,46)),BU),(m(b,grow(a,16)),OR),(m(c,grow(b,16)),YE)])
# 6 path: rope line that ends at the counter
path=st('M424 396H190A74 74 0 0 1 116 322V190A74 74 0 0 1 190 116H322A74 74 0 0 1 396 190V250A66 66 0 0 1 330 316H262A64 64 0 0 1 198 252',48)
L['06-path']=(IN,[(path,CR),(circ(296,222,40),OR)])
# 7 turn: a wheel, one quarter steps out
w=m(circ(244,244,164),circ(244,244,80)); cr=u(rr(235,0,18,512,0),rr(0,235,512,18,0)); w=m(w,cr)
qd=lambda x,y:x_(w,rr(x,y,244,244,0))
L['07-turn']=(CR,[(u(qd(0,0),qd(244,0),qd(0,244)),IN),(tf(qd(244,244),dx=30,dy=30),OR)])
# 8 zero: the ticket digit becomes a Q
z=m(rr(136,82,240,348,112),rr(220,160,72,192,36)); sl=poly((262,300),(338,300),(436,442),(360,442))
L['08-zero']=(OR,[(m(z,grow(sl,13)),IN),(sl,CR)])
# 9 rows: the list itself, the last row runs out
D0=circ(248,248,168); R=None
for k in range(4):
    b=x_(D0,rr(0,80+k*70,512,56,0)); R=b if R is None else u(R,b)
last=u(x_(D0,rr(0,360,512,56,0)),rr(250,360,184,56,[0,28,28,0]))
L['09-rows']=(BU,[(R,CR),(last,OR)])
# 10 call: a speech bubble is already a Q; the badge says it is your turn
bub=u(circ(236,258,150),st('M300 364L404 406L346 300',28)); bub=m(u(bub,poly((300,364),(404,406),(346,300),(236,258))),circ(236,258,66)); dot=circ(372,122,46)
L['10-call']=(WH,[(m(bub,grow(dot,20)),BL),(dot,OR)])
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'set2.py'),encoding='utf8').read())
# keep every mark inside Android's round safe zone (66/72 of the visible icon)
def pts(p): return [q for v,a in Path(p).segments for q in a]
for k,(bg,ps) in L.items():
    A=[q for p,_ in ps for q in pts(p)]; cx=cy=256.
    for i in range(4000):
        f=max(A,key=lambda q:(q[0]-cx)**2+(q[1]-cy)**2); cx+=(f[0]-cx)/(i+2); cy+=(f[1]-cy)/(i+2)
    r=max(math.hypot(x-cx,y-cy) for x,y in A); z=min(1,214/r); w=.6
    dx,dy=(256-cx)*w,(256-cy)*w; L[k]=(bg,[(tf(p,0,256,256,dx,dy,z),c) for p,c in ps])
    if __name__=='__main__': print(k,round(r),round(z,2),round(dx),round(dy),round(max(math.hypot((x-256)*z+dx,(y-256)*z+dy) for x,y in A)))
if __name__=='__main__':
    import json
    O={}
    for k,(bg,ps) in L.items(): O[k]=dict(bg=bg,p=[[svgd(p),c] for p,c in ps])
    json.dump(O,open('L.json','w'))
    from playwright.sync_api import sync_playwright
    h='<body style="margin:0;background:#ddd;display:grid;grid-template-columns:repeat(5,250px);gap:14px;padding:14px">'
    for k,o in O.items():
        s=lambda z,mono=0:f'<svg width={z} height={z} viewBox="0 0 512 512" style="border-radius:{z*.23}px;margin:3px"><rect width=512 height=512 fill="{"#fff" if mono else o["bg"]}"/>'+''.join(f'<path fill-rule="evenodd" d="{a}" fill="{"#111" if mono else c}"/>' for a,c in o['p'] if not(mono and c in MONO.get(k,())))+'</svg>'
        h+=f'<div>{s(240)}<br>{s(56)}{s(32)}{s(20)}{s(56,1)}{s(24,1)}</div>'
    with sync_playwright() as p:
        b=p.chromium.launch(channel='msedge'); x=b.new_page(viewport={'width':1340,'height':1360}); x.set_content(h); x.screenshot(path='v.png'); b.close()
