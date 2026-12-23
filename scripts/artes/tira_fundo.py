import sys, numpy as np, cv2
from PIL import Image
from scipy import ndimage as nd

RIGIDO = False
def proc(src, dst):
    im = np.array(Image.open(src).convert('RGB')).astype(np.int16)
    H, W, _ = im.shape
    mx, mn = im.max(2), im.min(2)
    borda = np.concatenate([im[0], im[-1], im[:,0], im[:,-1]])
    bsat = (borda.max(1)-borda.min(1))
    xadrez = (np.median(bsat) < 8) and (np.median(borda.mean(1)) > 200)
    if xadrez:
        bgl = ((mx - mn) < (6 if RIGIDO else 14)) & (mn > (247 if RIGIDO else 196))
        T = None
    else:
        ref = np.median(borda, 0)
        # fundo com degradê: compara com o fundo "local" (borro grande do próprio fundo)
        d = np.sqrt(((im - ref)**2).sum(2))
        bgl = d < 46
        T = 46
    lab, n = nd.label(bgl)
    ids = np.unique(np.concatenate([lab[0], lab[-1], lab[:,0], lab[:,-1]]))
    bg = np.isin(lab, ids[ids > 0])
    # buracos fechados (entre braço e corpo, corda do arco...)
    for k in range(1, n+1):
        if k in ids: continue
        r = lab == k; a = r.sum()
        if a < 250: continue
        px = im[r]
        if xadrez:
            claro = (px.mean(1) > 246).mean(); esc = (px.mean(1) < 238).mean()
            if claro > .2 and esc > .2: bg |= r
        else:
            if np.sqrt(((px - ref)**2).sum(1)).mean() < 14: bg |= r
    fg = ~bg
    # tira ilhas soltas de ruído
    lab2, n2 = nd.label(fg); 
    if n2:
        s = nd.sum(fg, lab2, range(1, n2+1)); keep = np.isin(lab2, 1+np.where(s >= 60)[0]); fg &= keep
    alpha = fg.astype(np.float32)
    # borda suave: 2 px de transição
    dist_in = cv2.distanceTransform(fg.astype(np.uint8), cv2.DIST_L2, 3)
    alpha = np.clip(dist_in / 1.6, 0, 1) * fg
    alpha = cv2.GaussianBlur(alpha, (3,3), 0.6) * fg
    rgba = np.dstack([im.astype(np.uint8), (alpha*255).astype(np.uint8)])
    Image.fromarray(rgba, 'RGBA').save(dst)
    return xadrez, fg.mean()

# uso: python3 tira_fundo.py arquivo.png ... (sobrescreve cada arquivo)
# RIGIDO=1 no ambiente: critério mais rígido para fundo xadrez (peças com brilho claro, ex. malha)
import os
RIGIDO = os.environ.get('RIGIDO') == '1'
for f in sys.argv[1:]:
    x, cob = proc(f, f)
    print(f.split('/')[-1], 'xadrez' if x else 'liso', f'objeto={cob:.2f}')
