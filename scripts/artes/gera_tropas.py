import sys,os,glob;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from tropa import *
import os
# pasta das artes (padrão: a da branch artes/sprites-vila, rodando da raiz do repositório)
D=os.environ.get('PASTA_ARTES','assets/sprites-vila/muralhas')
# pasta com as 8 artes direcionais "d0X-...-m01-parado.png" já com fundo removido (tira_fundo.py) —
# aprovado pelo dono em 19/12/2026: usa a pose "m01-parado" de cada direção como visual de "andando",
# já que não há ciclo de passos desenhado. Por padrão é a mesma pasta D (quando já estiver tudo junto
# e já sem fundo); durante o teste local usamos uma cópia à parte para não mexer no arquivo original.
DDIR=os.environ.get('PASTA_DIRECIONAL',D)
CMD={1:('leao',None),2:('aguia',(210,.75,1.2)),3:('lobo',(210,.10,1.05)),4:('dragao',(128,.9,.95)),
     5:('urso',(24,.7,.8)),6:('coroa','branco'),7:('chama',(18,.35,.42)),8:('espadas-cruzadas',(282,.8,1.0)),
     9:('torre',(214,.42,1.05)),10:('serpente','areia')}
ARO={1:(22,.55,.48),2:(40,.04,1.08),3:None}
def tinge(rgb,m,alvo):
    H,S,V=hsv(np.dstack([rgb,np.full(rgb.shape[:2],255,np.uint8)]))
    if alvo=='branco': h,s,v=48,S*.10,1-(1-V)*.38
    elif alvo=='areia': h,s,v=40,S*.50,1-(1-V)*.55
    else: h=alvo[0]; s=np.clip(S*alvo[1],0,1); v=np.clip(V*alvo[2],0,1)
    hh=np.full(H.shape,h,np.float32) if np.isscalar(h) else h
    hsvn=np.dstack([hh/360*256%256,np.clip(s,0,1)*255,np.clip(v,0,1)*255]).astype(np.uint8)
    novo=cv2.cvtColor(hsvn,cv2.COLOR_HSV2RGB_FULL)
    out=rgb.copy();out[m]=novo[m];return out
def emblema(rgba,elipse,nome):
    (cx,cy),(w,h),ang=elipse
    while ang>45: ang-=90; w,h=h,w
    while ang<-45: ang+=90; w,h=h,w
    e=np.array(Image.open(f'{D}/emblema-{nome}.png').convert('RGBA')).astype(np.float32)
    S=e.shape[0];f=.60
    sx,sy=w/2*f/(S/2),h/2*f/(S/2);t=np.deg2rad(ang)
    R=np.array([[np.cos(t),-np.sin(t)],[np.sin(t),np.cos(t)]]);A=R@np.diag([sx,sy])
    M=np.hstack([A,(np.array([cx,cy])-A@np.array([S/2,S/2]))[:,None]])
    H,W=rgba.shape[:2]
    w2=cv2.warpAffine(e,M,(W,H),flags=cv2.INTER_AREA,borderValue=(0,0,0,0))
    a=w2[...,3:]/255*(rgba[...,3:]/255)
    out=rgba.astype(np.float32);out[...,:3]=out[...,:3]*(1-a)+w2[...,:3]*a
    return out.astype(np.uint8)
def recolorir(a,k,est):
    v,o,b=mascaras(a);el=b[1]
    lab,n=nd.label(v);s=nd.sum(v,lab,range(1,n+1));v=np.isin(lab,1+np.where(s>=1500)[0])
    (cx,cy),(w,h),ang=el;zona=np.zeros(v.shape,np.uint8);cv2.ellipse(zona,(int(cx),int(cy)),(int(w/2*1.1),int(h/2*1.1)),float(ang),0.,360.,1,-1);zona=zona>0
    rgb=a[...,:3].copy()
    nome,alvo=CMD[k]
    if alvo is not None: rgb=tinge(rgb,v,alvo)
    if ARO[est] is not None: rgb=tinge(rgb,o&zona,ARO[est])
    return emblema(np.dstack([rgb,a[...,3]]),el,nome)
def gera(k,est,pose,tam=512):
    a=np.array(Image.open(f'{D}/soldado-faccao-a-{pose}.png').convert('RGBA'))
    out=recolorir(a,k,est)
    im=Image.fromarray(out,'RGBA').resize((tam,tam),Image.LANCZOS)
    im.save(f'{D}/tropa-{k:02d}-est{est}-{pose}.png')
def gera_direcional(k,est,dd,tam=512):
    # dd: 1..8, lê d0X-...-m01-parado.png (já sem fundo) e salva tropa-KK-estE-dDD.png
    src=sorted(glob.glob(f'{DDIR}/d{dd:02d}-*-m01-parado.png'))
    if not src: raise FileNotFoundError(f'falta a arte direcional d{dd:02d}-*-m01-parado.png em {DDIR}')
    a=np.array(Image.open(src[0]).convert('RGBA'))
    out=recolorir(a,k,est)
    im=Image.fromarray(out,'RGBA').resize((tam,tam),Image.LANCZOS)
    im.save(f'{D}/tropa-{k:02d}-est{est}-d{dd:02d}.png')
# poses de combate por direção (pedido do dono, 2º pedido de 19/12/2026: "duelo de verdade, um de frente
# pro outro, não todos virados pro mesmo lado" — o conjunto de referência "d0X-...-m0Y-..." já tinha essas
# poses (atacando/defendendo/cambaleando/caindo) em cada uma das 8 direções, geradas em 18-19/12/2026 junto
# com o m01-parado já usado; só faltava o script puxar elas também. Mesmo padrão de gera_direcional acima,
# só muda a pose lida (mM) e o sufixo salvo.
POSE_DIRECIONAL={'m02':'atacando','m03':'defendendo','m07':'cambaleando','m08':'caindo'}
def gera_direcional_pose(k,est,dd,mm,tam=512):
    src=sorted(glob.glob(f'{DDIR}/d{dd:02d}-*-{mm}-*.png'))
    if not src: raise FileNotFoundError(f'falta a arte direcional d{dd:02d}-*-{mm}-*.png em {DDIR}')
    a=np.array(Image.open(src[0]).convert('RGBA'))
    out=recolorir(a,k,est)
    im=Image.fromarray(out,'RGBA').resize((tam,tam),Image.LANCZOS)
    im.save(f'{D}/tropa-{k:02d}-est{est}-d{dd:02d}-{POSE_DIRECIONAL[mm]}.png')
if __name__=='__main__':
    ks=[int(x) for x in sys.argv[1:]] or range(1,11)
    tem_direcional=bool(glob.glob(f'{DDIR}/d01-*-m01-parado.png'))
    tem_poses_direcionais=bool(glob.glob(f'{DDIR}/d01-*-m02-*.png'))
    for k in ks:
        for est in (1,2,3):
            for pose in ('idle','atacando','cambaleando','caindo'): gera(k,est,pose)
            if tem_direcional:
                for dd in range(1,9): gera_direcional(k,est,dd)
            if tem_poses_direcionais:
                for dd in range(1,9):
                    for mm in POSE_DIRECIONAL: gera_direcional_pose(k,est,dd,mm)
        print('comandante',k,'ok',flush=True)
