import numpy as np, cv2
from PIL import Image
from scipy import ndimage as nd
def hsv(a):
    h=cv2.cvtColor(a[...,:3],cv2.COLOR_RGB2HSV_FULL).astype(np.float32);return h[...,0]*360/256,h[...,1]/255,h[...,2]/255
def mascaras(a):
    al=a[...,3]>40; H,S,V=hsv(a)
    vermelho=al&((H<14)|(H>338))&(S>.42)&(V>.12)
    ouro=al&(H>28)&(H<58)&(S>.45)&(V>.45)
    # escudo: componente vermelho grande e "redondo" + seu aro dourado
    lab,n=nd.label(vermelho|ouro)
    esc=np.zeros_like(al)
    best=None
    for k in range(1,n+1):
        r=lab==k
        if r.sum()<3000: continue
        cs=cv2.findContours(r.astype(np.uint8),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)[0]
        c=max(cs,key=cv2.contourArea)
        if len(c)<5: continue
        (cx,cy),(w,h),ang=cv2.fitEllipse(c)
        el=np.zeros(al.shape,np.uint8);cv2.ellipse(el,((cx,cy),(w,h),ang),1,-1)
        fit=(r&(el>0)).sum()/max(1,(el>0).sum())
        if (best is None or fit>best[0]) and min(w,h)>120: best=(fit,((cx,cy),(w,h),ang))
    return vermelho,ouro,best
if __name__=='__main__':
    import sys
    for f in sys.argv[1:]:
        a=np.array(Image.open(f).convert('RGBA'))
        v,o,b=mascaras(a);print(f.split('/')[-1],'vermelho',v.mean().round(3),'ouro',o.mean().round(3),'escudo',None if b is None else (round(b[0],2),[round(x) for x in b[1][0]],[round(x) for x in b[1][1]],round(b[1][2])))
