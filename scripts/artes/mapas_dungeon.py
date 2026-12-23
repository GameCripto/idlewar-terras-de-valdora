"""Prepara os mapas (branch artes/sprites-vila) para o jogo: só o mapa mundial e os liberados, em WebP com nome novo.
Uso: python3 scripts/artes/mapas_dungeon.py PASTA_DOS_PNG 1 10   (do mapa 1 ao 10)"""
import os, sys
from PIL import Image
DEST = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), 'assets', 'idlewar')
pasta, de, ate = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
nomes = [('mapa-mundi-valdora', 'mapa-mundi-v1')] + [(f'mapa-dungeon-{n:02d}', f'mapa-dungeon-{n:02d}-v1') for n in range(de, ate + 1)]
for origem, nome in nomes:
    alvo = os.path.join(DEST, nome + '.webp')
    if os.path.exists(alvo): continue  # arte publicada não é regravada (regra 15)
    im = Image.open(os.path.join(pasta, origem + '.png')).convert('RGB')
    assert im.size == (1672, 941), (origem, im.size)
    im.save(alvo, quality=84, method=6); print(nome, os.path.getsize(alvo) // 1024, 'KB')
