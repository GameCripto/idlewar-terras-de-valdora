"""Prepara os ícones 2.5D de navegação (branch artes/sprites-vila) para o jogo.
Tira o preto dos cantos, fora da moldura, e grava WebP com nome novo em assets/idlewar/.
Uso: python3 scripts/artes/icones_navegacao.py PASTA_COM_OS_PNG"""
import json, os, sys
from PIL import Image, ImageDraw, ImageFilter
RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DEST = os.path.join(RAIZ, 'assets', 'idlewar')
for nome in ['loja', 'mercado', 'mapas', 'fragmentos']:
    im = Image.open(os.path.join(sys.argv[1], nome + '-icone.png')).convert('RGB')
    w, h = im.size
    marca = im.resize((w * 4, h * 4), Image.BICUBIC)
    W, H = marca.size
    for canto in [(0, 0), (W - 1, 0), (0, H - 1), (W - 1, H - 1)]:
        ImageDraw.floodfill(marca, canto, (255, 0, 255), thresh=60)
    alfa = Image.new('L', (W, H), 255)
    alfa.putdata([0 if p == (255, 0, 255) else 255 for p in marca.getdata()])
    alfa = alfa.filter(ImageFilter.MinFilter(3)).resize((w, h), Image.LANCZOS)
    im.putalpha(alfa)
    im.save(os.path.join(DEST, 'icone-' + nome + '-v1.webp'), quality=92, method=6)
json.dump(sorted(f[:-5] for f in os.listdir(DEST) if f.endswith('.webp')), open(os.path.join(DEST, 'arquivos-v4.json'), 'w'), separators=(',', ':'))
