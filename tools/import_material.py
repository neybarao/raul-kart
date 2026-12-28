"""Converte o material de referência em arquivos do jogo.

Uso: python3 tools/import_material.py <pasta do material> <pasta com kart-XX e mundo-XX>
Gera: src/data/tracks/*.json, public/thumbs/*.webp e public/icons/*.png
"""
import json
import sys
from pathlib import Path

from PIL import Image

root = Path(__file__).resolve().parent.parent
src, extra = Path(sys.argv[1]), Path(sys.argv[2])

layouts = json.loads((src / 'raul-kart-track-layouts.json').read_text())
for t in layouts['tracks']:
    line = [round(v, 3) for p in t['centerline'] for v in (p['x'], p['z'])]
    out = {
        'id': t['id'], 'slug': t['slug'], 'name': t['name'],
        'roadWidth': t['roadWidth'], 'length': t['length'],
        'checkpoints': [c['s'] for c in t['checkpoints']],
        'stars': [{'s': g['s'], 'offsets': g['lateralOffsets']} for g in t['collectibleGroups']],
        'boosts': [{'s': b['sCenter'], 'length': b['length'], 'width': b['width']} for b in t['boostZones']],
        'landmarks': [{'name': m['name'], 'x': m['x'], 'z': m['z'], 'r': m.get('maxSuggestedRadius')} for m in t['landmarks']],
        'centerline': line,
    }
    (root / f"src/data/tracks/{t['id']}-{t['slug']}.json").write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')))

# rosto de cada piloto: primeira expressão da folha (fileira de baixo)
for f in sorted([src / 'Raul-character-sheet-3D-v1.png', *src.glob('piloto-0*.png')]):
    n = '01' if f.name.startswith('Raul') else f.name.split('-')[1]
    im = Image.open(f).convert('RGB')
    im.crop((30, 668, 336, 994)).resize((288, 307), Image.LANCZOS).save(root / f'public/thumbs/piloto-{n}.webp', quality=86)

for f in sorted(extra.glob('*mundo-0*.png')):
    n = f.name.split('mundo-')[1][:2]
    Image.open(f).convert('RGB').resize((480, 270), Image.LANCZOS).save(root / f'public/thumbs/mundo-{n}.webp', quality=82)

# ícone do app: o rosto do Raul bem de perto, da arte da tela de nitro, preenchendo o quadro
# inteiro e sem transparência (o iPhone corta os cantos sozinho). O maskable é um pouco mais
# aberto porque o Android pode recortar em círculo.
art = Image.open(src / 'ui-04-nitro-ativo.png').convert('RGB')
close, wide = art.crop((565, 190, 995, 620)), art.crop((530, 160, 1030, 660))
for name, size, crop in (('icon-192', 192, close), ('icon-512', 512, close), ('icon-maskable-512', 512, wide),
                         ('apple-touch-icon', 180, close), ('apple-touch-icon-512', 512, close)):
    crop.resize((size, size), Image.LANCZOS).save(root / f'public/icons/{name}.png')
