# 3x2 sheets -> cutouts + textures
import sys,os,numpy as np
from PIL import Image
G='../g/'; os.makedirs('a',exist_ok=True)
S=['restaurant','clinic','salon','office','retail']; rem=None
def cutout(im):
    global rem
    if rem is None:
        from rembg import new_session,remove
        s=new_session('birefnet-general'); rem=lambda i:remove(i,session=s)
    return rem(im)
def trim(c,p=6):
    a=np.array(c)[...,3]>24; ys,xs=np.where(a); return c.crop((max(0,xs.min()-p),max(0,ys.min()-p),min(c.width,xs.max()+p),min(c.height,ys.max()+p)))
for s in S:
    f=G+f'o_{s}.png'
    if os.path.exists(f) and not os.path.exists(f'a/c_{s}5.png'):
        im=Image.open(f).convert('RGB'); w,h=im.width/3,im.height/2
        for i in range(6):
            c=im.crop((int(i%3*w),int(i//3*h),int((i%3+1)*w),int((i//3+1)*h))); c=c.resize((c.width*2,c.height*2),Image.LANCZOS)
            trim(cutout(c)).save(f'a/c_{s}{i}.png')
        print('cut',s)
    f=G+f'x_{s}.png'
    if os.path.exists(f):
        im=Image.open(f).convert('RGB'); w,h=im.width/3,im.height/2; m=10
        for i in range(6): im.crop((int(i%3*w)+m,int(i//3*h)+m,int((i%3+1)*w)-m,int((i//3+1)*h)-m)).save(f'a/m_{s}{i}.png')
for k in('cake','shoe','shampoo'):
    f=G+f'p_{k}.png'
    if os.path.exists(f) and not os.path.exists(f'a/p_{k}_c.png'):
        im=Image.open(f).convert('RGB'); c=cutout(im); t=trim(c); t.save(f'a/p_{k}_c.png'); a=np.array(c); 
        A=(a[...,3]>200); n=int(min(im.size)*.26); best=None
        I=np.pad(A.astype(np.int64).cumsum(0).cumsum(1),((1,0),(1,0)))
        for y in range(0,im.height-n,12):
            for x in range(0,im.width-n,12):
                v=I[y+n,x+n]-I[y,x+n]-I[y+n,x]+I[y,x]
                if best is None or v>best[0]: best=(v,x,y)
        _,x,y=best; im.crop((x,y,x+n,y+n)).resize((420,420),Image.LANCZOS).save(f'a/p_{k}_t.png'); im.save(f'a/p_{k}.png'); print('photo',k,best[0]/n/n)
