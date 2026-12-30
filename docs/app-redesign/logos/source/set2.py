GR='#0E8A57';NV='#0F2E19'
# 11 QR: the corner square of a QR code, plus one module
ring=m(rr(92,92,290,290,84),rr(152,152,170,170,38)); tl=rr(346,346,84,84,24)
L['11-qr']=(BL,[(m(ring,grow(tl,18)),WH),(u(rr(193,193,88,88,24),tl),YE)])
# 12 rope between two posts
def post(cx): return u(circ(cx,128,42),rr(cx-23,150,46,250,20),rr(cx-54,372,108,42,21))
posts=u(post(110),post(402)); rope=st('M110 176C140 392 372 392 402 176',56)
L['12-rope']=(BU,[(m(rope,grow(posts,14)),OR),(posts,CR)])
# 13 spinner: waiting, until one arm steps out
arms=None
for k in range(8):
    if k==3: continue
    c=tf(rr(256-25,256-166,50,88,25),k*45); arms=c if arms is None else u(arms,c)
L['13-wait']=(IN,[(arms,CR),(tf(rr(256-25,256-226,50,148,25),135),OR)])
# 14 arches: a door inside a door
arch=lambda i:rr(88+i,92+i,336-2*i,328-i,[168-i,168-i,0,0])
L['14-door']=(CR,[(u(m(arch(0),arch(48)),m(arch(68),arch(112))),BU),(arch(132),OR)])
# 15 flip board: the letter changes like a departures sign
fq=u(m(rr(96,92,320,328,120),rr(204,186,104,140,52)),poly((318,322),(386,322),(440,420),(350,420)))
L['15-flip']=(PI,[(tf(x_(fq,rr(0,0,512,249,0)),dx=-26),BU),(tf(x_(fq,rr(0,263,512,249,0)),dx=26),OR)])
# 16 fan of tickets
card=m(rr(160,92,192,292,34),circ(160,290,20),circ(352,290,20))
f=[tf(card,a,256,420) for a in (-32,-8,16)]
L['16-fan']=(YE,[(m(f[0],grow(f[1],14),grow(f[2],14)),WH),(m(f[1],grow(f[2],14)),OR),(m(f[2],tf(circ(256,186,40),16,256,420)),IN)])
# 17 lowercase q from two transparent pieces
o=m(circ(222,220,134),circ(222,220,54)); s_=rr(284,86,80,346,40)
L['17-q']=(CR,[(m(o,s_),OR),(m(s_,o),BL),(x_(o,s_),IN)])
# 18 roll of tickets
dsk=circ(214,222,146); strip=m(rr(214,300,226,68,[0,14,14,0]),circ(334,300,15),circ(334,368,15))
roll=m(dsk,circ(214,222,46)); groove=m(circ(214,222,104),circ(214,222,91))
L['18-roll']=(GR,[(m(roll,groove,grow(rr(334,300,106,68,14),0)),CR),(m(strip,dsk),YE)])
# 19 penguin: nobody queues better
body=rr(138,78,236,340,[118,118,104,104]); face=u(circ(212,196,50),circ(300,196,50),rr(168,196,176,222,[0,0,82,82]))
feet=u(rr(158,392,84,42,21),rr(270,392,84,42,21)); beak=st('M240 226H272L256 244Z',18)
L['19-penguin']=(MI,[(feet,OR),(m(body,face,feet),IN),(m(x_(face,rr(0,0,512,392,0)),beak),WH),(u(circ(216,196,15),circ(296,196,15)),IN),(beak,OR)])
# 20 classic: high contrast letter with a long tail
cl=m(circ(250,232,152,158),tf(circ(250,232,84,140),-14,250,232))
sw=d('M190 386C250 330 306 366 344 396C376 420 410 420 440 396C432 440 398 468 354 460C300 450 268 384 190 386Z')
L['20-classic']=(WH,[(u(cl,sw),BU)])

MONO={'19-penguin':{WH}}
