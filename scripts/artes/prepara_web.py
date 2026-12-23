"""Gera as versões leves (WebP) das artes do jogo novo para o site, em assets/idlewar/.

As artes originais ficam na branch artes/sprites-vila, pasta assets/sprites-vila/muralhas/
(PNG grandes, 1 a 2 MB cada). O site usa só cópias reduzidas, para carregar rápido.

uso (da raiz do repositório):
  python3 scripts/artes/prepara_web.py CAMINHO_DA_PASTA_DAS_ARTES

Também gera assets/idlewar/mapa-terra.json: grade dizendo onde no mapa é terra firme
(onde dá para pôr base), medida pelas cores do próprio mapa-valdora.png.
"""
import sys, os, json, glob, re
import numpy as np, cv2
from PIL import Image
from scipy import ndimage as nd

ORIG = sys.argv[1]
DEST = 'assets/idlewar'
os.makedirs(DEST, exist_ok=True)

def salvar(nome_orig, nome_dest, lado_max, q=82, cortar=False):
    im = Image.open(os.path.join(ORIG, nome_orig))
    im = im.convert('RGBA') if im.mode in ('RGBA', 'LA', 'P') else im.convert('RGB')
    if cortar and im.mode == 'RGBA':   # tira a margem transparente, para o desenho encostar no chão da tela
        im = im.crop(im.split()[3].point(lambda a: 255 if a > 20 else 0).getbbox())
    im.thumbnail((lado_max, lado_max), Image.LANCZOS)
    im.save(os.path.join(DEST, nome_dest), 'WEBP', quality=q, method=4)

# apresentação e mapa: largura cheia
for f in sorted(glob.glob(os.path.join(ORIG, 'intro-*.png'))):
    salvar(os.path.basename(f), os.path.basename(f)[:-4] + '.webp', 1672, 80)
if os.path.exists(os.path.join(ORIG, 'mapa-valdora.png')):
    salvar('mapa-valdora.png', 'mapa-valdora.webp', 1672, 85)
# mapa exclusivo da Caçada (pedido do dono, 19/12/2026): terreno amplo e aberto, não a arena fechada
if os.path.exists(os.path.join(ORIG, 'regiao-selvagem-caca.png')):
    salvar('regiao-selvagem-caca.png', 'mapa-cacada.webp', 1672, 85)
if os.path.exists(os.path.join(ORIG, 'fundo-campo-batalha.png')):
    salvar('fundo-campo-batalha.png', 'fundo-campo-batalha.webp', 1672, 80)
# base (castelo) por nível
for n in range(1, 11):
    if os.path.exists(os.path.join(ORIG, f'nivel-{n}.png')):
        salvar(f'nivel-{n}.png', f'base-{n}.webp', 512, cortar=True)
# comandantes (estágio 1 = faixa comum a raro; 2 e 3 ficam para quando entrarem as outras raridades)
# "ataque" fica de fora daqui (tem bloco próprio logo abaixo) para não ser confundido com o retrato
for f in sorted(glob.glob(os.path.join(ORIG, 'comandante-??-*.png'))):
    b = os.path.basename(f)
    if '-ataque-' in b: continue
    nn = b[11:13]
    if 'estagio' in b:
        salvar(b, f'comandante-{nn}-est{b[-5]}.webp', 512)
    else:
        salvar(b, f'comandante-{nn}-est1.webp', 512)
# pose de ataque direcional dos comandantes, 8 direções (pedido do dono, 18/12/2026; aprovada em
# 19/12/2026) — guardada pronta em webp; ainda não tem tela de batalha visual que a use.
for f in sorted(glob.glob(os.path.join(ORIG, 'comandante-??-ataque-d??.png'))):
    salvar(os.path.basename(f), os.path.basename(f)[:-4] + '.webp', 512)
# tropa de cada comandante, estágio 1, 4 poses
for f in sorted(glob.glob(os.path.join(ORIG, 'tropa-??-est1-*.png'))):
    salvar(os.path.basename(f), os.path.basename(f)[:-4] + '.webp', 256)
# monstros da Caçada: 8 direções de andar + 1 pose de ataque, por tipo (pedido do dono, 19/12/2026)
for f in sorted(glob.glob(os.path.join(ORIG, 'monstro-??-*.png'))):
    salvar(os.path.basename(f), os.path.basename(f)[:-4] + '.webp', 256)
# Chefe do mapa (dono, 22/12/2026): Dragão Soberano, 8 direções x 3 poses (parado/atacando/fogo).
# Nome de origem usa a direção por extenso (dragao-soberano-01-frente-parado.png); o jogo só usa o
# número da direção, já na mesma convenção d01-d08 dos monstros — mantém só o número ao converter.
for f in sorted(glob.glob(os.path.join(ORIG, 'dragao-soberano-??-*.png'))):
    b = os.path.basename(f)
    nn, pose = b[16:18], b[:-4].rsplit('-', 1)[1]
    salvar(b, f'chefe-soberano-d{nn}-{pose}.webp', 256)
# Chefes dos 50 mapas (dono, 22/12/2026, ver CHEFES_MAPA em regras.js): cada um 8 direções x 3 poses
# (parado/atacando/poder - "poder" ainda sem uso no jogo, fica pronto pra quando entrar a mecânica).
# Nome de origem: dragao-NN-cor-pose-dd-direcaoPorExtenso.png; alguns lotes usam "ataque" em vez de
# "atacando" pra pose de ataque - os dois viram "atacando" no nome final, que é o que o jogo lê
# (artAtacar em jogo.js). NN do nome de origem é o número do mapa: dragao-01 -> chefe-01 (mapa 1).
POSES_CHEFE = {'parado': 'parado', 'atacando': 'atacando', 'ataque': 'atacando', 'poder': 'poder'}
# a direção por extenso vem com 1 ou 2 palavras (frente / frente-direita / lado-direito / tras-direita /
# costas / tras-esquerda / lado-esquerdo / frente-esquerda) - não dá pra contar posições a partir do fim.
for f in sorted(glob.glob(os.path.join(ORIG, 'dragao-[0-9][0-9]-*.png'))):
    b = os.path.basename(f)
    m = re.match(r'dragao-(\d{2})-.+-(parado|atacando|ataque|poder)-(\d{2})-[a-z-]+$', b[:-4])
    if not m: continue
    nn, pose, dd = m.group(1), POSES_CHEFE[m.group(2)], m.group(3)
    salvar(b, f'chefe-{nn}-d{dd}-{pose}.webp', 256)
# tela principal: fundo da faixa do quartel e ilustração dos cartões (se já foram gerados)
if os.path.exists(os.path.join(ORIG, 'painel-fundo.png')):
    salvar('painel-fundo.png', 'painel-fundo.webp', 1920, 80)
for f in sorted(glob.glob(os.path.join(ORIG, 'card-*.png'))):
    salvar(os.path.basename(f), os.path.basename(f)[:-4] + '.webp', 640, 80)
# Loja (fundo da sala de invocação, costas da carta): retrato, lado maior até 1536 (sem reduzir resolução)
for f in sorted(glob.glob(os.path.join(ORIG, 'loja-*.png'))):
    salvar(os.path.basename(f), os.path.basename(f)[:-4] + '.webp', 1536, 82)
# ícones
for pref in ('recurso-', 'emblema-', 'item-'):
    for f in sorted(glob.glob(os.path.join(ORIG, pref + '*.png'))):
        salvar(os.path.basename(f), os.path.basename(f)[:-4] + '.webp', 160)

# grade de terra firme do mapa
if os.path.exists(os.path.join(ORIG, 'mapa-valdora.png')):
    GW, GH = 100, 56
    im = np.array(Image.open(os.path.join(ORIG, 'mapa-valdora.png')).convert('RGB'))
    hsv = cv2.cvtColor(im, cv2.COLOR_RGB2HSV_FULL).astype(np.float32)
    H, S, V = hsv[..., 0] * 360 / 256, hsv[..., 1] / 255, hsv[..., 2] / 255
    grama = (H > 40) & (H < 115) & (S > .30) & (V > .50)
    h, w = grama.shape
    cel = np.zeros((GH, GW), bool)
    for y in range(GH):
        for x in range(GW):
            bloco = grama[y * h // GH:(y + 1) * h // GH, x * w // GW:(x + 1) * w // GW]
            cel[y, x] = bloco.mean() > .55
    cel = nd.binary_erosion(cel, iterations=1)
    # tira pedacinhos soltos (ilhotas, cantos de penhasco): só fica terra em área contínua grande
    lab, n = nd.label(cel)
    tam = nd.sum(cel, lab, range(1, n + 1))
    cel = np.isin(lab, 1 + np.where(tam >= 40)[0])
    json.dump({'w': GW, 'h': GH, 'terra': ''.join('1' if v else '0' for v in cel.ravel())},
              open(os.path.join(DEST, 'mapa-terra.json'), 'w'))
    print('terra firme: %.0f%% das células' % (cel.mean() * 100))
# lista do que existe, para o jogo não pedir arte que ainda não foi gerada (usa a provisória direto)
# (regra 15 da Bíblia: nunca regravar arquivo de arte já publicado com o mesmo nome — por isso o nome
# sobe de versão a cada troca de conteúdo; v2 -> v3 feito em 22/12/2026, pros ícones do chefe do mapa)
json.dump(sorted(f[:-5] for f in os.listdir(DEST) if f.endswith('.webp')), open(os.path.join(DEST, 'arquivos-v4.json'), 'w'))
tot = sum(os.path.getsize(os.path.join(DEST, f)) for f in os.listdir(DEST))
print(len(os.listdir(DEST)), 'arquivos, %.1f MB' % (tot / 1e6))
