"""Gera o piloto 3D a partir da folha de personagem.

O volume vem das silhuetas de frente e de perfil; a cor é a própria arte da
folha, projetada de frente, de lado e de costas. Nada é redesenhado.

Uso: python3 tools/pilot_mesh.py raul <pasta com as folhas>
Precisa de numpy, scipy, scikit-image, pillow e fast-simplification.

Medidas em pixels da folha: x para a esquerda do personagem, y para baixo,
z para a frente. A saída já está em metros, sentada no KartBase.
"""
import json
import struct
import sys
from pathlib import Path

import fast_simplification
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as nd
from scipy.optimize import minimize
from scipy.spatial import cKDTree
from skimage import measure
from skimage.feature import match_template
from skimage.morphology import convex_hull_image
from skimage.registration import optical_flow_tvl1

ROOT = Path(__file__).resolve().parent.parent
BG = np.array([236, 224, 219])

PILOTS = {
    'raul': {
        'sheet': 'Raul-character-sheet-3D-v1.png',
        'front': 257, 'back': 1292, 'side': 965,      # eixo de cada vista (px)
        'crop': {'front': (90, 424), 'back': (1125, 1459), 'side': (836, 1096)},
        'rows': (8, 560), 'head_rows': (8, 285),
        # contorno do rosto sem orelhas: y, meia largura, frente do perfil (px)
        'face': [(88, 40, 885), (100, 58, 870), (125, 67, 861), (150, 71, 859), (180, 72, 859), (205, 71, 857),
                 (225, 67, 856), (240, 57, 860), (250, 44, 868), (258, 25, 884), (262, 6, 905)],
        'face_z': 948,
        'nose': (0, 204, 855, 13, 10, 13),
        'ear': (83, 213, 953, 20, 26, 18),
        # cachos marcados em cada vista: centro x, y, raio x, y (px da folha)
        'curls': {
            'back': [(1310, 66, 31, 27), (1250, 66, 22, 17), (1345, 78, 23, 17), (1242, 93, 25, 24), (1269, 104, 31, 30), (1335, 108, 27, 27),
                     (1305, 122, 26, 26), (1212, 125, 27, 25), (1236, 149, 29, 27), (1279, 162, 29, 28), (1330, 152, 27, 26), (1365, 136, 25, 24),
                     (1380, 107, 20, 17), (1385, 162, 20, 22), (1354, 183, 21, 22), (1313, 193, 27, 25), (1255, 202, 27, 25), (1212, 183, 22, 21),
                     (1190, 155, 17, 20), (1228, 222, 20, 19), (1266, 235, 20, 17), (1308, 226, 20, 17), (1338, 216, 18, 14), (1368, 208, 18, 20),
                     (1282, 228, 14, 14), (1320, 246, 16, 12), (1292, 248, 13, 11), (1240, 243, 16, 12), (1345, 238, 16, 14)],
            'side': [(992, 64, 27, 22), (948, 74, 24, 24), (922, 84, 22, 22), (882, 78, 20, 22), (896, 99, 17, 16), (990, 97, 24, 23), (1036, 94, 29, 26),
                     (1022, 126, 25, 26), (966, 115, 21, 23), (928, 124, 21, 20), (933, 156, 22, 23), (963, 162, 19, 22), (994, 152, 25, 26),
                     (1050, 155, 20, 25), (1020, 184, 23, 23), (1047, 193, 20, 20), (926, 189, 10, 13), (984, 192, 15, 19), (994, 213, 19, 17),
                     (1022, 218, 18, 18), (972, 235, 17, 14), (1003, 238, 18, 14), (1030, 234, 15, 14)],
            'front': [(258, 68, 24, 23), (225, 57, 19, 16), (290, 62, 16, 14), (216, 84, 27, 21), (212, 104, 17, 15), (247, 98, 19, 19), (270, 98, 11, 14),
                      (292, 79, 16, 17), (294, 102, 14, 13), (311, 98, 14, 19), (320, 90, 18, 16), (190, 78, 19, 17), (174, 113, 22, 21), (192, 104, 10, 14),
                      (335, 120, 17, 20), (340, 148, 17, 16), (166, 148, 20, 20), (152, 172, 16, 16), (337, 174, 11, 14), (172, 174, 10, 14)],
        },
        'curl_dark': (62, 24, 10),                    # sombra entre os cachos
        'hair_bottom': 251,
        # tronco: y, meia largura, frente e costas no perfil (px)
        # braço direito da imagem: x, y, raio para fora/dentro, raio de profundidade
        'arm': [(289, 277, 1, 1), (290, 278, 14, 14), (297, 286, 19, 19), (310, 301, 21, 21), (325, 321, 23, 23), (331, 329, 24, 24), (332, 330.5, 23, 23), (333, 331.5, 19, 19),
                (342, 343, 20, 20), (352, 356, 20, 19.5), (362, 369, 18, 17), (371, 381, 16, 14), (380, 392, 17, 12.5), (390, 405, 16, 11),
                (396, 415, 14, 9), (401, 425, 11.5, 7.5), (404, 434, 9, 6), (405.5, 439, 5, 4), (406, 441, 1, 1)],
        'palm': 11, 'shoulder_z': 22,
        'thumb': [(371, 394, 7, 7), (367, 403, 7.5, 7), (366.5, 411, 7, 6.5), (366, 417, 6, 5.5), (366, 421, 3.5, 3), (366, 422.5, 0.5, 0.5)],
        # perna: x, y, raio lateral, raio de profundidade
        'leg': [(289, 424, 1, 1), (290, 425, 26, 28), (292, 432, 32, 34), (297, 455, 35, 36), (300, 474, 37, 37), (301, 486, 37, 37), (301, 488, 35, 35), (301, 489, 27, 27),
                (301, 505, 27, 26), (302, 522, 25, 24), (303, 535, 22, 22), (303, 536, 1, 1)],
        'torso': [(236, 24, 915, 966), (258, 25, 913, 966), (266, 31, 912, 968), (270, 42, 911, 969), (275, 52, 908, 972), (281, 60, 905, 974),
                  (292, 66, 899, 977), (315, 64, 890, 981), (350, 62, 880, 985), (380, 65, 873, 989), (400, 68, 872, 991),
                  (412, 68, 876, 990), (440, 70, 880, 990), (470, 72, 884, 988), (476, 60, 895, 975)],
    },
}


def like_raul(sheet, front, back, side, chin, hem, cuff, hand, torso, ear, nose, sock, face=(1, 0), **extra):
    """Medidas de outro piloto: o corpo do Raul esticado até os pontos medidos na folha dele.

    chin, hem, cuff, sock: y do queixo, da barra da camiseta, da barra da calça e do alto da meia. hand: ponta da mão (x, y).
    torso: meia largura da barra, frente e costas no perfil. face: escala da largura e avanço do perfil.
    """
    p, dy = PILOTS['raul'], chin - 262
    ys = lambda y: float(np.interp(y, [262, 412, 489, 700], [chin, hem, cuff, cuff + 211]) + min(0, y - 262))     # o pescoço entra na cabeça
    ax, ay = (hand[0] - 6 - front - 32) / (406 - 289), (hand[1] - 277 - dy) / (441 - 277)
    arm = lambda rows: [(front + 32 + (x - 289) * ax, 277 + dy + (y - 277) * ay, a, b) for x, y, a, b in rows]
    zs = lambda z: float(np.interp(z, [872, 991], torso[1:]) + min(0, z - 872) + max(0, z - 991))
    q = {
        'sheet': sheet, 'front': front, 'back': back, 'side': side,
        'crop': {'front': (front - 167, front + 167), 'back': (back - 167, back + 167), 'side': (side - 133, side + 127)},
        'rows': p['rows'], 'head_rows': p['head_rows'],
        'face': [(y + dy, a * face[0], z + side - 965 + face[1]) for y, a, z in p['face']],
        'face_z': side - 17, 'nose': nose, 'ear': ear, 'arm': arm(p['arm']), 'thumb': arm(p['thumb']),
        'palm': p['palm'], 'shoulder_z': p['shoulder_z'],
        'leg': [(x - 257 + front, ys(y) if y < 489 else float(np.interp(y, [489, 536], [cuff, sock - 3])), a, b) for x, y, a, b in p['leg']],
        'torso': [(ys(y), a * torso[0] / 68, zs(f), zs(b)) for y, a, f, b in p['torso']],
        'seat': ys(432), 'chin': chin, 'ys': ys, 'hair_bottom': chin - 4,
    }
    return {**q, **extra}


PILOTS['luna'] = like_raul(
    'piloto-02-luna.png', 225, 1306, 952, chin=261, hem=397, cuff=468, hand=(372, 436), sock=522, torso=(62, 861, 971), collar=0.46,
    ear=(85, 211, 940, 20, 26, 20), nose=(0, 203, 841, 13, 9, 13),
    # os coques escondem o contorno da cabeça: y, esquerda, direita (a partir do eixo), frente e trás no perfil
    hull=[(66, -14, 14, 915, 965), (72, -42, 42, 888, 988), (82, -62, 62, 872, 1004), (97, -76, 76, 859, 1016), (120, -83, 83, 850, 1026),
          (150, -85, 85, 846, 1030), (180, -84, 84, 846, 1027), (205, -80, 80, 846, 1020), (225, -68, 68, 850, 1008), (242, -46, 46, 870, 988), (254, -18, 18, 900, 965)],
    puffs=[{'at': (s * 84, 98, -48), 'r': (70, 74, 78), 'front': (225 + s * 81, 98, 68, 74), 'side': (1000, 99, 79, 80), 'back': (1306 - s * 91, 98, 71, 76),
            'relief': 7} for s in (-1, 1)],
)
PILOTS['bento'] = like_raul(
    'piloto-03-bento.png', 247, 1282, 949, chin=256, hem=405, cuff=485, hand=(398, 438), sock=527, torso=(66, 858, 977),
    ear=(83, 206, 936, 20, 26, 20), nose=(0, 195, 834, 13, 9, 13), face=(1.02, -5),
    glasses={'at': [(205.5, 171), (287, 170)], 'r': 31.5, 'tube': 3.4, 'z': 836}, erase='teal', swatch=(34, 128, 128),
)
PILOTS['mei'] = like_raul(
    'piloto-04-mei.png', 256, 1288, 955, chin=257, hem=408, cuff=481, hand=(408, 440), sock=530, torso=(68, 865, 993),
    ear=(80, 211, 943, 19, 24, 18), nose=(0, 203, 853, 12, 8, 13), face=(1.02, 8), hair_bottom=266, sleeve=(-6, 0.6), erase='lilac', swatch=(176, 130, 218),
    clip={'side': (930, 117), 'long': 23, 'wide': 7.5, 'angle': -0.62, 'tube': 4.2},
)
PILOTS['nico'] = like_raul(
    'piloto-05-nico.png', 243, 1290, 960, chin=252, hem=403, cuff=488, hand=(392, 438), sock=524, torso=(65, 864, 988),
    ear=(80, 203, 948, 19, 26, 19), nose=(0, 196, 851, 13, 9, 13), face=(1.02, 1),
)
PILOTS['maya'] = like_raul(
    'piloto-06-maya.png', 243, 1286, 969, chin=242, hem=393, cuff=475, hand=(399, 432), sock=525, torso=(65, 858, 975),
    ear=(80, 195, 957, 19, 24, 19), nose=(0, 188, 851, 13, 9, 13), face=(1.0, -8), head_rows=(8, 345),
    # as tranças saem do contorno da cabeça: y, meia largura e costas no perfil, no máximo
    sleeve=(-9, 0.4),
    limit=[(180, 120, 1060), (195, 92, 1052), (212, 78, 1040), (228, 60, 1016), (238, 42, 990)],
    puffs=[q for s in (-1, 1) for q in (
        {'at': (s * 71, 240, -20), 'r': (23, 42, 23), 'tilt': -0.12 * s, 'front': (243 + s * 75, 238, 21, 34), 'side': (990, 242, 23, 40),
         'back': (1286 - s * 65, 239, 24, 40), 'relief': 7},
        {'at': (s * 80, 284, -24), 'r': (17, 9, 17), 'front': (243 + s * 84, 276, 12, 5), 'side': (989, 288, 14, 6), 'back': (1286 - s * 75, 285, 14, 6), 'step': 2},
        {'at': (s * 85, 308, -25), 'r': (23, 23, 23), 'front': (243 + s * 92, 301, 21, 19), 'side': (994, 317, 22, 21), 'back': (1286 - s * 81, 311, 21, 20), 'relief': 2, 'step': 2},
    )],
)
PILOTS['tom'] = like_raul(
    'piloto-07-tom.png', 247, 1284, 953, chin=254, hem=410, cuff=487, hand=(403, 440), sock=530, torso=(69, 857, 985),
    ear=(81, 206, 941, 20, 26, 20), nose=(0, 197, 839, 13, 9, 13), face=(1.02, -4), hair=[(180, 280, 40, 90), (905, 930, 110, 170)],
    quiff=(884, 100), brown=[(150, 286, 8, 84), (806, 888, 8, 88)],
    # topete separado da copa do boné: y, esquerda, direita na frente; frente e trás no perfil
    tuft=[(12, 200, 212, 836, 848), (22, 182, 226, 828, 890), (40, 162, 262, 818, 912), (60, 154, 282, 811, 914), (80, 156, 287, 815, 908), (95, 164, 280, 828, 900), (108, 182, 262, 840, 880)],
    limit=[(120, 130, 1050), (150, 130, 1040), (165, 120, 1032), (180, 118, 1023), (200, 110, 1016), (220, 100, 1008), (235, 80, 996), (250, 50, 965)],
    # a aba do boné virado; a vista de costas mostra a abertura no lugar dela, então o tecido cobre o buraco
    patch=[('back', (1226, 1334, 132, 197), -60)],
    brim={'base': (60, 156), 'corner': (90, 16, 138), 'tip': (108, 238), 'width': 92, 'thick': 4.5, 'art': (1252, 1278, 62, 125)},
)
PILOTS['nunu'] = like_raul(
    'piloto-08-nunu.png', 250, 1285, 953, chin=254, hem=398, cuff=478, hand=(400, 424), sock=527, torso=(68, 855, 983),
    ear=None, nose=(0, 187, 827, 17, 11, 14), muzzle=(0, 207, 862, 66, 34, 34), fur=True,
    hull=[(35, -2, 22, 893, 935), (42, -22, 38, 874, 955), (52, -42, 47, 858, 975), (64, -62, 52, 849, 995), (76, -86, 62, 845, 1010), (90, -96, 84, 845, 1026),
          (105, -95, 93, 849, 1036), (125, -93, 93, 854, 1044), (150, -91, 91, 852, 1051), (170, -89, 89, 850, 1054), (190, -90, 90, 848, 1048),
          (208, -91, 91, 846, 1040), (225, -84, 84, 850, 1030), (240, -66, 66, 864, 1012), (250, -44, 44, 882, 992), (257, -20, 20, 905, 970)],
    puffs=[*({'at': (s * 108, 172, 8), 'r': (33, 76, 48), 'tilt': -0.2 * s, 'front': (246 + s * 118, 182, 22, 58), 'side': (946, 167, 43, 71),
              'back': (1287 - s * 109, 182, 24, 56), 'relief': 3} for s in (-1, 1)),
           {'at': (0, 187, 124), 'r': (17.5, 12.5, 15), 'front': (251, 187, 14, 9), 'side': (826, 187, 8, 8), 'back': (251, 187, 14, 9), 'only': 'front', 'step': 2}],
)

S = 0.0037            # metros por pixel
SEAT = (432, 0.60)    # a linha y da folha que fica na altura do assento
AXIS_Z = -0.27        # eixo do corpo no kart


def interp(rows, y):
    a = np.array(rows, float)
    return [np.interp(y, a[:, 0], a[:, i]) for i in range(1, a.shape[1])]


def smooth_rows(rows, y):
    return [nd.gaussian_filter1d(v, 2.0, mode='nearest') for v in interp(rows, y)]


def figure_mask(img, limit=22):
    m = np.abs(img.astype(int) - BG).max(2) > limit
    return nd.binary_fill_holes(nd.binary_opening(m, iterations=1))


def skin_mask(img, mask, like=None):
    c = img.astype(int)
    m = (c[..., 0] > 200) & (c[..., 1] > 104) & (c[..., 2] > 55) if like is None else like(img)
    m &= mask
    m = nd.binary_opening(m, iterations=3)
    m = nd.binary_fill_holes(nd.binary_closing(np.pad(m, 20), iterations=9))[20:-20, 20:-20] & mask
    lab, n = nd.label(m)
    return lab == 1 + np.argmax(nd.sum(m, lab, range(1, n + 1)))


LUMA = [0.3, 0.6, 0.1]
FINE = 3              # a arte fina tem esta vezes o tamanho da folha; as imagens grandes têm cerca de 2,4
DENSITY = 2.4         # pixels da textura por pixel da folha
SKIN, HAIR, CLOTH, GLOSS = 0, 1, 2, 3     # de que é feito cada ponto: muda o brilho e o relevo no jogo
EYES_AT = 58           # altura, no recorte do rosto, em que começa a máscara dos olhos
FACE = (186, 182)     # rosto recortado de cada expressão: largura e altura em px da folha, até o queixo
EXPRESSIONS = {'laugh': (330, 632), 'wow': (622, 916), 'brave': (917, 1206), 'sad': (1210, 1515)}
WORDS = {'laugh': 'risada', 'wow': 'susto', 'brave': 'determinacao', 'sad': 'tristeza'}      # nomes das imagens grandes
# olho do Nunu: o branco se confunde com o pelo, então vem medido a partir da íris (para fora, y, raios)
EYE_FUR = {'smile': (7, -4, 21.5, 20.5), 'wow': (7.5, -2, 22, 22), 'brave': (6.5, -2, 21.5, 20), 'sad': (6.5, 1.5, 22, 16.5)}


def read_eye(img, x0, y0, size, skin, side, fur=None):
    """Acha a íris (centro e raios) e a abertura do olho perto de (x0, y0)."""
    ox, oy = int(x0) - 60, int(y0) - 60
    c = img[oy:oy + 120, ox:ox + 120].astype(float)
    lum, sat = c @ LUMA, c.max(2) - c.min(2)
    white = (c.min(2) > 160) & (sat < 48)
    dark = lum < min(95, skin * 0.8)
    val = nd.gaussian_filter(np.where(dark, 1.0, np.where(white, -2.0, -0.7)), 0.6)
    yy, xx = np.mgrid[0:120, 0:120].astype(float)
    ring = lambda q: np.hypot((xx - q[0]) / q[2], (yy - q[1]) / q[3])

    def cost(q):
        w = np.clip((1 - ring(q)) * q[2] + 0.5, 0, 1)
        return -(w * val).sum() + 6000 * (q[3] / q[2] - 1.14) ** 2 + 30 * (q[2] - size) ** 2

    start = min(((60 + dx, 60 + dy, size, size * 1.14) for dx in range(-14, 15, 3) for dy in range(-14, 15, 3)), key=cost)
    q = minimize(cost, start, method='Nelder-Mead').x
    d = ring(q)
    if fur:
        out, up, a, b = fur
        m = np.hypot((xx - q[0] - side * out) / a, (yy - q[1] - up) / b) < 1
        brow = nd.binary_opening(dark & (d > 1.08), iterations=1) & (yy < q[1])
        m = nd.binary_opening((m | (d < 0.9)) & ~nd.binary_dilation(brow), iterations=2)
    else:
        w = white & (np.hypot(xx - q[0], yy - q[1]) < 48) & (d > 1) & (c[..., 0] - c[..., 2] > -3)
        w = nd.binary_opening(w, iterations=2)
        lab, _ = nd.label(w | (d <= 1.05))
        w = (lab == lab[int(q[1]), int(q[0])]) & w
        # a íris encosta na borda do lado do nariz: ali a abertura é a própria íris
        m = convex_hull_image(w | (d < 0.97) & (dark | (d < 0.8)))
        m &= (d < 1.0) | (side * (xx - q[0]) > 0) | nd.binary_dilation(w)
    full = np.zeros(img.shape[:2], bool)
    full[oy:oy + 120, ox:ox + 120] = m
    return np.array([q[0] + ox, q[1] + oy, q[2], q[3]]), full


def fill(img, hole, source):
    """Preenche `hole` com as cores de `source`, sem emenda."""
    y, x = np.where(hole)
    a, b, c, d = max(0, y.min() - 30), y.max() + 30, max(0, x.min() - 30), x.max() + 30
    out, h, s = img.copy(), hole[a:b, c:d], source[a:b, c:d]
    im = img[a:b, c:d].astype(float)
    i = nd.distance_transform_edt(~s, return_distances=False, return_indices=True)
    cur = im[i[0], i[1]]
    base = np.where((s | ~h)[..., None], im, cur)
    for r in (6, 4, 2.5, 1.5):
        w = nd.gaussian_filter((s | h).astype(float), r)[..., None] + 1e-6
        soft = np.stack([nd.gaussian_filter(np.where(s | h, base[..., k], 0), r) for k in range(3)], 2) / w
        base = np.where(h[..., None], soft, base)
    out[a:b, c:d] = np.where(h[..., None], base.round(), img[a:b, c:d]).astype('uint8')
    return out


def no_iris(img, q, m, k=1):
    """Troca a íris pintada pelo branco do olho; do lado do nariz, onde ela encosta na pele, refaz a borda.

    `k`: quantas vezes a imagem é maior que a folha, em que a íris `q` e a abertura `m` foram medidas.
    """
    y0, x0 = int(q[1]) - 45, int(q[0]) - 45
    cut = (slice(y0 * k, (y0 + 90) * k), slice(x0 * k, (x0 + 90) * k))
    im = img[cut]
    yy, xx = (np.mgrid[0:90 * k, 0:90 * k] + 0.5) / k - 0.5
    edge = nd.map_coordinates(nd.gaussian_filter(signed(m[y0:y0 + 90, x0:x0 + 90]), 0.9), [yy, xx], order=1, mode='nearest')
    v = (yy + y0 - q[1]) / q[3]
    d = np.hypot((xx + x0 - q[0]) / q[2], v)
    inside = fill(im, (edge < 2) & (d < 1.2), (edge < -1.2) & (d > 1.14))
    ring = (edge > -0.5) & (d < 1.2) & (v > -0.7)
    skin = fill(im, ring, (edge > 1.6) & (d > 1.24))
    a = np.clip(0.5 - edge * k, 0, 1)[..., None]
    out = inside * a + np.where(ring[..., None], skin, im) * (1 - a)
    line = np.exp(-(((edge - 0.5) / 0.7) ** 2)) * np.clip((v + 0.8) * 4, 0, 1) * np.clip((1.25 - d) * 6, 0, 1)
    out = out * (1 - 0.8 * line[..., None] * [0.75, 0.92, 0.97])
    res = img.copy()
    res[cut] = np.where(((d < 1.3) & ((d < 1.2) | (edge < 0)))[..., None], out, im).round().astype('uint8')
    return res


def closed(img, raw, m, skin):
    """Apaga olho e cílios da imagem fina."""
    m = nd.zoom(m, FINE, order=0)
    y, x = np.where(m)
    zone = np.zeros_like(m)
    zone[y.min() - 12 * FINE:y.max() + 8 * FINE, x.min() - 12 * FINE:x.max() + 12 * FINE] = True
    dark = np.zeros_like(m)
    dark[zone] = raw[zone].astype(float) @ LUMA < skin * 0.75
    lab, _ = nd.label(dark | nd.binary_dilation(m, iterations=2 * FINE))
    hole = nd.binary_dilation(lab == lab[y[len(y) // 2], x[len(x) // 2]], iterations=3 * FINE)
    return fill(img, hole, ~hole)


def box(m):
    y, x = np.where(m)
    return np.array([(x.min() + x.max()) / 2, (y.min() + y.max()) / 2, (x.max() - x.min()) / 2 + 1, (y.max() - y.min()) / 2 + 1])


def iris_tint(img, eyes):
    """Cores da íris: em cima, embaixo e a pupila, medidas na folha."""
    low, top, pupil = [], [], []
    for q, m in eyes:
        yy, xx = np.mgrid[0:img.shape[0], 0:img.shape[1]]
        u, v = (xx - q[0]) / q[2], (yy - q[1]) / q[3]
        d = np.hypot(u, v)
        low.append(img[(d > 0.6) & (d < 0.82) & (v > 0.45)])
        top.append(img[(d > 0.55) & (d < 0.8) & (v < 0.1) & (v > -0.4) & (img.max(2) < 150)])
        pupil.append(img[(d < 0.25)])
    return [[int(c) for c in np.percentile(np.concatenate(a), k, axis=0)] for a, k in ((low, 70), (top, 60), (pupil, 30))]


def signed(m):
    return nd.distance_transform_edt(~m) - nd.distance_transform_edt(m)


def crisp(im):
    """Mais definição: realça os fios e a trama, e um pouco o volume das mechas."""
    return im.filter(ImageFilter.UnsharpMask(9, 14, 0)).filter(ImageFilter.UnsharpMask(1.3, 58, 2))


def bleed(img, mask, erode):
    """Estica as cores da figura para fora do contorno, sem o halo claro da borda."""
    core = nd.binary_erosion(mask, iterations=erode)
    i = nd.distance_transform_edt(~core, return_distances=False, return_indices=True)
    out = img[i[0], i[1]].astype(float)
    soft = np.stack([nd.gaussian_filter(out[..., k], 0.75 * FINE) for k in range(3)], 2)
    return np.where(core[..., None], img, soft).round().astype('uint8')


def mesh(field, origin, step, faces):
    v, f, _, _ = measure.marching_cubes(field, 0, spacing=(step,) * 3)
    v = v + origin
    for _ in range(3):
        v = relax(v, f)
    if len(f) > faces:
        v, f = simplify(v, f, faces)
    return v, f, normals(v, f)


def simplify(v, f, faces):
    for agg in (3, 5, 7, 9):
        if len(f) <= faces * 1.05:
            break
        v, f = fast_simplification.simplify(v.astype('f4'), f.astype('i4'), 1 - faces / len(f), agg=agg)
    return v.astype(float), f


def relax(v, f):
    s = np.zeros_like(v)
    c = np.zeros(len(v))
    for a, b in ((0, 1), (1, 2), (2, 0)):
        np.add.at(s, f[:, a], v[f[:, b]])
        np.add.at(c, f[:, a], 1)
    return v * 0.5 + 0.5 * s / np.maximum(c, 1)[:, None]


def normals(v, f):
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    n = np.zeros_like(v)
    for k in range(3):
        np.add.at(n, f[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1), 1e-9)[:, None]


class Pilot:
    def __init__(self, name, folder):
        self.name, self.folder = name, Path(folder)
        p = self.p = PILOTS[name]
        self.sheet = self.raw = np.asarray(Image.open(Path(folder) / p['sheet']).convert('RGB'))
        self.fine = np.asarray(Image.fromarray(self.sheet).resize((self.sheet.shape[1] * FINE, self.sheet.shape[0] * FINE), Image.LANCZOS)).copy()
        for k, word in (('front', 'frente'), ('side', 'perfil'), ('back', 'costas')):
            big = Path(folder) / f'{name}-{word}.png'
            if big.exists():
                self.sharpen(k, np.asarray(Image.open(big).convert('RGB')))
        self.view, self.mask = {}, {}
        for k, (a, b) in p['crop'].items():
            y0, y1 = p['rows'] if k != 'side' else p['head_rows']
            if k == 'front' and ('erase' in p or 'patch' in p):
                self.sheet = self.retouch(self.sheet)
                grow = lambda im: np.asarray(Image.fromarray(im).resize((im.shape[1] * FINE, im.shape[0] * FINE), Image.BICUBIC))
                new = nd.gaussian_filter(np.any(self.sheet != self.raw, axis=2).astype('f4'), 0.6)
                new = np.clip(grow(new) * 2, 0, 1)[..., None]
                self.fine = (self.fine * (1 - new) + grow(self.sheet) * new).round().astype('uint8')
                for view, (x0, x1, t0, t1), dy in p.get('patch', []):
                    cut = lambda d: (slice((t0 + d) * FINE, (t1 + d) * FINE), slice(x0 * FINE, x1 * FINE))
                    hole = np.zeros(self.fine.shape[:2], bool)
                    hole[cut(0)] = True
                    cloth = self.fine[cut(dy)].astype(float)
                    grain = cloth - np.stack([nd.gaussian_filter(cloth[..., i], 9) for i in range(3)], 2)
                    self.fine = fill(self.fine, hole, nd.binary_dilation(hole, iterations=40) & ~nd.binary_dilation(hole, iterations=3) & (self.fine[..., 2] > self.fine[..., 0] + 25.0))
                    self.fine[cut(0)] = np.clip(self.fine[cut(0)] + np.clip(grain, -9, 9), 0, 255).round().astype('uint8')
            self.view[k] = self.sheet[y0:y1, a:b]
            self.mask[k] = self.fur_mask(k) if 'fur' in p else figure_mask(self.view[k])
            if 'chin' in p:
                self.mask[k] = self.no_gaps(self.view[k], self.mask[k])
        self.y0 = p['rows'][0]
        self.seat = p.get('seat', SEAT[0])
        self.ys = p.get('ys', float)
        self.like = None if 'curls' in p or 'fur' in p else self.classifier()
        self.build_atlas()

    def sharpen(self, view, big):
        """Encaixa a imagem grande sobre a vista da folha: as medidas continuam as da folha, a nitidez vem da grande."""
        a, b = self.p['crop'][view]
        y0, y1 = self.p['rows']
        y0, y1 = 0, y1 + 8
        ref = self.sheet[y0:y1, a:b].astype(float)
        tone = np.median(big[:12].reshape(-1, 3), axis=0)
        mb = nd.binary_fill_holes(nd.binary_opening(np.abs(big - tone).max(2) > 14, iterations=2))
        mr = nd.binary_fill_holes(nd.binary_opening(np.abs(ref - np.median(ref[:6].reshape(-1, 3), axis=0)).max(2) > 14))
        head = slice(0, 200)
        top = lambda m, n: np.where(m.sum(1) > n)[0][0]
        mid = lambda m: np.where(m.any(0))[0][[0, -1]].mean()
        soft = np.stack([nd.gaussian_filter(big[..., i].astype(float), 0.95) for i in range(3)], 2)
        yy, xx = np.mgrid[0:ref.shape[0], 0:ref.shape[1]].astype(float)
        take = lambda im, x, y, order=1: np.stack([nd.map_coordinates(im[..., i].astype(float), [y, x], order=order, mode='nearest') for i in range(3)], 2)
        tr, tb, cr = top(mr, 6), top(mb, 14), mid(mr[head])
        coarse = lambda im: nd.gaussian_filter(im @ LUMA, 3)[::4, ::4]
        goal = coarse(ref)

        def at(k, dx=0, dy=0, x=xx, y=yy):
            cb = mid(mb[: int(200 * k)])
            return (x - cr) * k + cb + dx, (y - tr) * k + tb + dy

        blurred = nd.gaussian_filter(soft @ LUMA, 6)
        rough = lambda q: ((nd.map_coordinates(blurred, [c[::4, ::4] for c in at(*q)[::-1]], order=1, mode='nearest') - goal) ** 2).mean()
        best = min(((k, dx, 0) for k in np.arange(2.1, 2.75, 0.05) for dx in range(-60, 61, 20)), key=rough)
        best = minimize(rough, best, method='Nelder-Mead', options={'initial_simplex': [best, (best[0] + 0.05, *best[1:]), (best[0], best[1] + 15, 0), (best[0], best[1], 15)]}).x
        x, y = at(*best)
        flat = lambda im: im @ LUMA / 255
        small = take(np.stack([nd.gaussian_filter(big[..., i].astype(float), 1.0) for i in range(3)], 2), x, y)
        v, u = optical_flow_tvl1(flat(ref), flat(small), attachment=12, num_warp=8, num_iter=12)
        v, u = nd.gaussian_filter(v, 2.5), nd.gaussian_filter(u, 2.5)
        fy, fx = (np.mgrid[0:ref.shape[0] * FINE, 0:ref.shape[1] * FINE] + 0.5) / FINE - 0.5
        up = lambda f: nd.map_coordinates(f, [fy, fx], order=1, mode='nearest')
        out = take(big, *at(*best, fx + up(u), fy + up(v)), order=3)
        # mesmo tom da folha: corrige só as diferenças largas de cor
        low = np.stack([nd.gaussian_filter(out[..., i], 1.5)[1::FINE, 1::FINE] for i in range(3)], 2)
        gap = np.stack([up(nd.gaussian_filter(ref[..., i] - low[..., i], 14)) for i in range(3)], 2)
        out = np.clip(out + np.clip(gap, -24, 24), 0, 255)
        print(view, 'imagem grande: escala', round(best[0], 2), 'diferença', round(np.abs(low - ref).mean(), 1), 'ajuste', round(float(np.hypot(u, v).max()), 1), 'px')
        self.fine[y0 * FINE:y1 * FINE, a * FINE:b * FINE] = out.round().astype('uint8')
        if view == 'front':
            where, gap = at(*best, fx + up(u), fy + up(v)), np.clip(gap, -24, 24)

            def other(face):
                """Outra expressão no mesmo enquadramento da frente: a arte fina e a do tamanho da folha."""
                art = np.clip(take(face, *where, order=3) + gap, 0, 255)
                fine, sheet = self.fine.copy(), self.raw.copy()
                fine[y0 * FINE:y1 * FINE, a * FINE:b * FINE] = art.round().astype('uint8')
                sheet[y0:y1, a:b] = np.stack([nd.gaussian_filter(art[..., i], 1.2)[1::FINE, 1::FINE] for i in range(3)], 2).round().astype('uint8')
                return fine, sheet

            self.expression = other

    def retouch(self, sheet):
        """Tira da arte o que vira peça 3D de verdade, preenchendo com a cor vizinha."""
        p, c = self.p, sheet.astype(int)
        out = sheet.copy()
        for view, (x0, x1, y0, y1), dy in p.get('patch', []):
            yy, xx = np.mgrid[y0:y1, x0:x1]
            edge = np.minimum(np.minimum(xx - x0, x1 - 1 - xx), np.minimum(yy - y0, y1 - 1 - yy))
            a = np.clip(edge / 6, 0, 1)[..., None]
            out[y0:y1, x0:x1] = (sheet[y0 + dy:y1 + dy, x0:x1] * a + sheet[y0:y1, x0:x1] * (1 - a)).astype('uint8')
        for x0, x1, y0, y1 in p.get('brown', []):      # vãos do topete: só cabelo
            box = sheet[y0:y1, x0:x1].astype(int)
            bad = ~((box[..., 0] > box[..., 2] + 28) & (box.max(2) < 215))
            i = nd.distance_transform_edt(nd.binary_dilation(bad, iterations=2), return_distances=False, return_indices=True)
            mask = np.abs(box - BG).max(2) > 22
            out[y0:y1, x0:x1] = np.where((bad & mask)[..., None], box[i[0], i[1]], box)
        if 'erase' in p:
            R, G, B = c[..., 0], c[..., 1], c[..., 2]
            m = {'teal': (B > R + 14) & (G > R + 14), 'lilac': (B > G + 14) & (B > R + 4)}[p['erase']]
            yy = np.arange(len(c))[:, None]
            m &= (yy < p['chin'] - 6) | ((yy > 660) & (yy < 905))
            m = nd.binary_dilation(nd.binary_closing(nd.binary_opening(m), iterations=4), iterations=3 if p['erase'] == 'teal' else 6)
            i = nd.distance_transform_edt(m, return_distances=False, return_indices=True)
            fill = out[i[0], i[1]].astype(float)
            soft = np.stack([nd.gaussian_filter(fill[..., k], 2) for k in range(3)], 2)
            out = np.where(m[..., None], soft.astype('uint8'), out)
        return out

    def skin(self, img, mask):
        m = skin_mask(img, mask, self.like)
        if self.like is None:
            return m
        # a testa pode ficar separada do resto pela sobrancelha ou pela mecha: junta todo pedaço grande
        lab, n = nd.label(nd.binary_opening(self.like(img) & mask, iterations=2))
        size = nd.sum(np.ones_like(lab), lab, range(n + 1))
        size[0] = 0
        big = nd.binary_dilation(size[lab] > 220, iterations=1) & mask
        return nd.binary_fill_holes(m | nd.binary_closing(np.pad(m | big, 9), iterations=3)[9:-9, 9:-9] & mask)

    def classifier(self):
        """Pele ou cabelo? A cor mais parecida entre amostras das duas, tiradas da própria folha."""
        p = self.p
        cx, ny, (ex, ey, ez, *_) = p['front'], p['nose'][1], p['ear']
        grab = lambda x0, x1, y0, y1: self.sheet[int(y0):int(y1), int(x0):int(x1)].reshape(-1, 3)[::3].astype(float)
        top = np.where(self.mask['front'][:, int(cx - p['crop']['front'][0])])[0][0] + self.y0
        skin = [grab(cx - 30, cx + 30, p['chin'] - 14, p['chin'] - 6), grab(cx - 10, cx + 10, ny - 62, ny - 46),
                grab(cx - 62, cx - 46, ny, ny + 16), grab(cx + 46, cx + 62, ny, ny + 16), grab(ez - 8, ez + 8, ey - 12, ey + 12)]
        hair = [grab(ez + 12, ez + 85, ny - 110, ny - 20), grab(cx - 50, cx + 50, top + 8, top + 30)] + [grab(*b) for b in p.get('hair', [])]
        a, b = cKDTree(np.concatenate(skin)), cKDTree(np.concatenate(hair))
        return lambda img: (a.query(img.reshape(-1, 3))[0] < b.query(img.reshape(-1, 3))[0]).reshape(img.shape[:2])

    def no_gaps(self, img, mask):
        """Tira da máscara o fundo que aparece entre o braço e o corpo ou nos cantos das medidas."""
        flat = nd.binary_opening(np.abs(img.astype(int) - BG).max(2) < 9, iterations=2) & mask
        lab, n = nd.label(flat | ~mask)
        size = nd.sum(np.ones_like(lab), lab, range(n + 1))
        y = np.arange(mask.shape[0])[:, None] + self.p['rows'][0]
        gap = (lab > 0) & ((lab == lab[0, 0]) | ((size[lab] > 40) & (y > self.p['chin'] + 16)))
        return mask & ~nd.binary_dilation(gap & flat, iterations=1)

    def fur_mask(self, k):
        """Pelo quase da cor do fundo: a cabeça vem das medidas, o resto da diferença de cor."""
        p, v = self.p, self.view[k]
        yy, xx = np.mgrid[0:v.shape[0], 0:v.shape[1]].astype(float)
        yy, xx = yy + self.p['rows'][0], xx + p['crop'][k][0]
        h = interp(p['hull'], yy[:, 0])
        a, b = {'front': (p['front'] + h[0], p['front'] + h[1]), 'back': (p['back'] - h[1], p['back'] - h[0]), 'side': (h[2], h[3])}[k]
        m = (xx > a[:, None]) & (xx < b[:, None]) & (yy > p['hull'][0][0]) & (yy < p['hull'][-1][0])
        for q in p['puffs']:
            cx, cy, rx, ry = q[k]
            if q.get('only'):
                continue
            m |= ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2 < 1
        if k == 'side':
            for cx, cy, rx, ry in ((p['nose'][2], p['nose'][1], *p['nose'][5:3:-1]), (p['muzzle'][2], p['muzzle'][1], *p['muzzle'][5:3:-1])):
                m |= ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2 < 1
        return m | (figure_mask(v, 14) & (yy > p['chin'] - 4))

    # ---------- textura ----------
    def solid(self, k):
        """Sem o fundo que aparece por dentro dos cachos do contorno."""
        c, m = self.view[k].astype(int), self.mask[k]
        if 'curls' not in self.p:
            return m
        head = np.arange(m.shape[0])[:, None] + self.y0 < 250
        skin = np.zeros_like(m) if k == 'back' else nd.binary_dilation(self.skin(self.view[k], m), iterations=4)
        gap = head & ~skin & (c[..., 2] > 125) & (c[..., 1] > 150)
        if k == 'back':                                # orelhas vistas por trás
            gap |= (np.arange(m.shape[0])[:, None] + self.y0 > 210) & (np.arange(m.shape[0])[:, None] + self.y0 < 262) & (c[..., 0] > 195)
            return m & ~nd.binary_dilation(gap, iterations=3)
        return m & ~nd.binary_dilation(gap, iterations=1)

    def locks(self, tiles):
        """Frente e perfil só com cabelo: onde a arte tem pele, continua a mecha vizinha. Evita pele pintada na franja."""
        p = self.p
        if 'curls' in p or 'fur' in p:
            return {}
        out = {}
        for k in ('front', 'side'):
            img = self.view[k]
            h = min(img.shape[0], p['chin'] + 14 - self.y0)
            m = self.mask[k][:h] & ~nd.binary_opening(self.like(img)[:h], iterations=1)
            m = nd.binary_opening(m, iterations=1)
            lab, n = nd.label(m)                       # sobrancelha, olho e boca não encostam no cabelo
            m = lab == 1 + np.argmax(nd.sum(m, lab, range(1, n + 1)))
            if k == 'front':
                yy, xx = np.mgrid[self.y0:self.y0 + h, 0:img.shape[1]]
                m &= ~((np.abs(xx + p['crop']['front'][0] - p['front']) < 56) & (yy > p['nose'][1] - 70))
            m = nd.zoom(nd.binary_erosion(m, iterations=1), FINE, order=0)
            t = tiles[k][:h * FINE]
            i = nd.distance_transform_edt(~m, return_distances=False, return_indices=True)
            # espelha para dentro da mecha em vez de esticar a última fileira
            yy, xx = np.mgrid[0:m.shape[0], 0:m.shape[1]]
            ry, rx = np.clip(2 * i[0] - yy, 0, m.shape[0] - 1), np.clip(2 * i[1] - xx, 0, m.shape[1] - 1)
            good = m[ry, rx]
            f = t[np.where(good, ry, i[0]), np.where(good, rx, i[1])].astype(float)
            soft = np.stack([nd.gaussian_filter(f[..., c], 2.5) for c in range(3)], 2)
            a = nd.gaussian_filter(m.astype(float), 1)[..., None]
            out[k + '_hair'] = (t * a + (soft * (~good)[..., None] + f * good[..., None]) * (1 - a)).round().astype('uint8')
        return out

    def hair_uv(self, v):
        """Perto do contorno, lê a arte um pouco mais para dentro: o topo não estica a última fileira de cachos."""
        if 'curls' not in self.p:
            e = v * [0.97, 1, 0.97]
            e[:, 1] = np.minimum(e[:, 1], self.p['hair_bottom'] - 9)
            return self.uvs(e, '_hair' if 'front_hair' in self.tile else '')
        front, _, back = self.uvs(self.shrink(v, 0))
        _, side, _ = self.uvs(self.shrink(v, 2))
        return front, side, back

    @staticmethod
    def shrink(v, axis, cy=138, R=122):
        dy = v[:, 1] - cy
        t = np.clip((np.hypot(v[:, axis], dy) / R - 0.6) / 0.45, 0, 1)
        k = 1 - 0.17 * t * t * np.clip(-dy / R * 1.6, 0, 1)
        e = v.copy()
        e[:, 1] = cy + dy * k
        e[:, axis] *= k
        return e

    def build_atlas(self):
        p, z = self.p, DENSITY
        big = lambda m: nd.zoom(m, FINE, order=0)
        crop = lambda k: self.fine[FINE * p['rows'][0]:FINE * (p['rows'][0] + self.view[k].shape[0]), FINE * p['crop'][k][0]:FINE * p['crop'][k][1]]
        tiles = {k: bleed(crop(k), big(self.solid(k)), 10) for k in self.view}
        self.read_faces(tiles, z)
        # vistas em cima; embaixo uma fileira com o rosto de cada expressão; as máscaras dos olhos cabem sob o perfil
        fw, fh = round(FACE[0] * z), round(FACE[1] * z)
        row = -(-round(554 * z) // 4) * 4
        locks = self.locks(tiles)
        low = row + fh + 4                             # última fileira: frente e perfil só com cabelo
        W, H = round(960 * z), -(-(low + max([0, *(round(t.shape[0] * z / FINE) for t in locks.values())])) // 16) * 16
        atlas = Image.new('RGB', (W, H), (150, 90, 60))
        self.tile = {}
        pos = {'front': (0, 0), 'back': (round(336 * z), 0), 'side': (round(672 * z), 0)}
        pos.update({'front_hair': (0, low), 'side_hair': (round(336 * z), low)})
        for k, t in [*tiles.items(), *locks.items()]:
            im = Image.fromarray(t)
            size = (round(im.width * z / FINE), round(im.height * z / FINE))
            atlas.paste(crisp(im.resize(size, Image.LANCZOS)), pos[k])
            self.tile[k] = (pos[k][0], pos[k][1], z, W, H)
        shift, masks = {'smile': [0, 0]}, {}
        for i, (k, t) in enumerate(self.faces.items()):
            x = i * (fw + 4)
            im = Image.fromarray(t)
            atlas.paste(crisp(im) if k in self.sharp else im.filter(ImageFilter.UnsharpMask(1.1 * z, 60, 2)), (x, row))
            shift[k] = [(x - self.face_at[0] * z) / W, (row - self.face_at[1] * z) / H]
        q = z / 2                                      # máscaras com metade da resolução
        for i, (k, m) in enumerate(self.masks.items()):
            x, y = round(676 * z) + (i % 2) * round((FACE[0] / 2 + 4) * z), round((max(290, p['head_rows'][1] - self.y0 + 4) + (i // 2) * 54) * z)
            im = Image.fromarray(np.round(np.clip(0.5 - m / 16, 0, 1) * 255).astype('uint8'))
            atlas.paste(im.resize((round(im.width * q), round(im.height * q)), Image.LANCZOS).convert('RGB'), (x, y))
            masks[k] = [(x - self.face_at[0] * q) / W, (y - (self.face_at[1] + EYES_AT) * q) / H]
        self.meta = {'px': [W / z, H / z], 'shift': shift, 'mask': masks, 'iris': self.iris, 'lid': self.lid, 'tint': self.tint}
        if 'curls' in p:
            self.strands(atlas, z)
        if 'curl_dark' in p:
            atlas.paste(p['curl_dark'], (W - 24, H - 24, W, H))
        if 'swatch' in p:
            atlas.paste(p['swatch'], (W - 24, H - 24, W, H))
        self.dark = np.array([[(W - 12) / W, (H - 12) / H]])
        self.atlas = atlas

    # ---------- rosto ----------
    def read_faces(self, tiles, z):
        """Recorta as outras expressões no lugar do rosto de frente e separa a íris da arte, para o olho se mexer no jogo."""
        p = self.p
        fur, cx, ny = 'fur' in p, p['front'], p['nose'][1]
        x0 = self.sheet.shape[1]
        skin = np.median(self.sheet[ny - 58:ny - 50, cx - 12:cx + 12].reshape(-1, 3) @ LUMA)
        grey = self.sheet.astype(float) @ LUMA
        nose = grey[ny - 14:ny + 14, cx - 24:cx + 24]
        self.face_at = (cx - FACE[0] // 2 - p['crop']['front'][0], p.get('chin', 262) - FACE[1] - self.y0)
        self.faces, self.masks, self.iris, self.lid, self.sharp = {}, {}, {}, {}, {'bare'}
        off = np.array([p['crop']['front'][0], self.y0])
        front = tiles['front']
        found = [read_eye(self.raw, cx + s * 28, ny - 22, 14.3, skin, s, EYE_FUR['smile'] if fur else None) for s in (-1, 1)]
        self.tint = iris_tint(self.raw, found)
        full = self.fine
        for q, m in found:
            full = no_iris(full, q, m, FINE)
        a, b = FINE * p['crop']['front'][0], FINE * p['crop']['front'][1]
        cut = slice(FINE * self.y0, FINE * self.y0 + front.shape[0])
        keep = np.any(full[cut, a:b] != self.fine[cut, a:b], axis=2)
        tiles['front'] = np.where(keep[..., None], full[cut, a:b], front)
        yy, xx = np.mgrid[0:round(FACE[1] * z), 0:round(FACE[0] * z)] / z
        fx, fy = xx + self.face_at[0] + off[0], yy + self.face_at[1] + off[1]     # ponto da folha, vista de frente

        def lift(img, sx, sy, order=3):
            img = img.astype(float)[..., None] if img.ndim == 2 else img.astype(float)
            return np.stack([nd.map_coordinates(img[..., i], [sy, sx], order=order, mode='nearest') for i in range(img.shape[2])], 2)

        def store(key, eyes, to):
            m = nd.gaussian_filter(np.minimum(*(signed(m) for _, m in eyes)), 0.9)
            yy, xx = np.mgrid[0:FACE[1] // 2, 0:FACE[0]].astype(float)
            px, py = to(xx + self.face_at[0] + off[0], yy + self.face_at[1] + EYES_AT + off[1])
            self.masks[key] = lift(m, px, py, 1)[..., 0]

        store('smile', found, lambda x, y: (x, y))
        self.iris['smile'] = [[round(float(v), 2) for v in (*(q[:2] - off + 0.5), *(q[2:] * 1.07))] for q, _ in found]
        self.lid = [[round(float(v), 2) for v in (*(lid[:2] - off + 0.5), *lid[2:])] for lid in (box(m) for _, m in found)]
        # rosto sem olhos, para a pálpebra descer por cima
        bare = full.copy()
        for q, m in found:
            bare = closed(bare, self.fine, m, skin)
        self.faces['bare'] = np.clip(lift(bare, fx * FINE + (FINE - 1) / 2, fy * FINE + (FINE - 1) / 2), 0, 255).round().astype('uint8')

        k = 1.085                                      # as cabeças das expressões são um pouco maiores
        for key, (a, b) in EXPRESSIONS.items():
            big = self.folder / f'{self.name}-{WORDS[key]}.png'
            if big.exists():                           # imagem grande: mesmo enquadramento da frente
                art, small = self.expression(np.asarray(Image.open(big).convert('RGB')))
                if key != 'laugh':
                    eyes = [read_eye(small, cx + s * 28, ny - 22, 14.3, skin, s, EYE_FUR[key] if fur else None) for s in (-1, 1)]
                    print(key, 'imagem grande, íris', [q.round(1).tolist() for q, _ in eyes])
                    for q, m in eyes:
                        art = no_iris(art, q, m, FINE)
                    store(key, eyes, lambda x, y: (x, y))
                    self.iris[key] = [[round(float(v), 2) for v in (*(q[:2] - off + 0.5), *(q[2:] * 1.07))] for q, _ in eyes]
                self.faces[key] = np.clip(lift(art, fx * FINE + (FINE - 1) / 2, fy * FINE + (FINE - 1) / 2), 0, 255).round().astype('uint8')
                self.sharp.add(key)
                continue
            part = figure_mask(self.raw[664:960, a:b], 9 if fur else 22)
            lab, n = nd.label(part)
            part = lab == 1 + np.argmax(nd.sum(part, lab, range(1, n + 1)))
            ex = a + np.where(part[-6])[0].mean()      # o meio dos ombros
            size = (round(nose.shape[1] * k), round(nose.shape[0] * k))
            t = np.asarray(Image.fromarray(nose.astype('f4')).resize(size, Image.BICUBIC))
            top = 800
            zone = grey[top:top + 110, int(ex) - 60:int(ex) + 60]
            r = match_template(zone, t)
            iy, ix = np.unravel_index(r.argmax(), r.shape)
            # o nariz da folha de frente cai aqui; a risada inclina a cabeça
            nx, nny = int(ex) - 60 + ix + size[0] / 2, top + iy + size[1] / 2
            tilt = -0.07 if key == 'laugh' else 0
            c, s = np.cos(tilt) * k, np.sin(tilt) * k
            to = lambda x, y, c=c, s=s, nx=nx, nny=nny: ((x - cx) * c - (y - ny) * s + nx, (x - cx) * s + (y - ny) * c + nny)
            art = self.sheet
            print(key, 'nariz em', round(nx), round(nny), 'semelhança', round(float(r.max()), 2))
            if key != 'laugh':
                eyes = [read_eye(self.raw, nx + s * 30, nny - 24, 15.6, skin, s, EYE_FUR[key] if fur else None) for s in (-1, 1)]
                for q, m in eyes:
                    art = no_iris(art, q, m)
                store(key, eyes, to)
                self.iris[key] = [[round(float(v), 2) for v in ((q[0] - nx) / k + cx - off[0] + 0.5, (q[1] - nny) / k + ny - off[1] + 0.5, q[2] * 1.07 / k, q[3] * 1.07 / k)] for q, _ in eyes]
            tile = np.clip(lift(art, *to(fx, fy)), 0, 255)
            if key == 'laugh':                         # a cabeça inclinada traria cabelo para a têmpora
                w = np.clip((np.abs(fx - cx) - 54) / 8, 0, 1)[..., None]
                tile = tile * (1 - w) + self.faces['bare'] * w
            self.faces[key] = tile.round().astype('uint8')

    def strands(self, atlas, z):
        """Trecho de cabelo liso para enrolar nos cachos, com as cores medidas nas costas da folha."""
        rng = np.random.default_rng(7)
        w, h = round(270 * z), round(84 * z)
        x, y = round(676 * z), round(412 * z)     # só o Raul: abaixo das máscaras
        c = self.sheet[60:235, self.p['back'] - 80:self.p['back'] + 80].reshape(-1, 3).astype(float)
        c = c[np.argsort(c @ LUMA)]
        ramp = np.array([c[int(q * len(c)) - 60:int(q * len(c)) + 60].mean(0) for q in (0.06, 0.25, 0.5, 0.75, 0.93, 0.985)])
        v, u = np.mgrid[0:h, 0:w] / np.array([h, w])[:, None, None]
        lines = np.zeros((h, w))
        for size, k in ((1.0, 0.45), (2.6, 0.8), (7.0, 0.9)):     # fios finos, mechas e faixas largas
            r = nd.gaussian_filter(rng.standard_normal((h, w)), (size * z / 2, 46 * z))
            lines += k * r / r.std()
        body = np.interp(v, [0, 0.12, 0.34, 0.6, 0.85, 1], [0.18, 0.5, 0.86, 0.6, 0.3, 0.08])
        glow = 0.16 * np.sin(u * 2 * np.pi * 2.0 + 0.8)
        t = np.clip(body + glow * (body > 0.3) + lines * 0.085, 0, 1)
        art = np.stack([np.interp(t, np.linspace(0, 1, 6), ramp[:, i]) for i in range(3)], 2)
        atlas.paste(Image.fromarray(art.round().astype('uint8')), (x, y))
        W, H = atlas.size
        self.strand = lambda a, b: np.stack([(x + 3 + a * (w - 6)) / W, (y + 3 + b * (h - 6)) / H], 1)

    def uv(self, view, h, y):
        x, yy, z, W, H = self.tile[view]
        y = y - self.y0
        return np.stack([(x + (h + 0.5) * z) / W, (yy + (y + 0.5) * z) / H], 1)

    def uvs(self, v, kind=''):
        p, c = self.p, self.p['crop']
        front = self.uv('front' + kind, v[:, 0] + p['front'] - c['front'][0], v[:, 1])
        back = self.uv('back', p['back'] - v[:, 0] - c['back'][0], v[:, 1])
        side = self.uv('side' + kind, p['side'] - v[:, 2] - c['side'][0], np.minimum(v[:, 1], p['head_rows'][1] - 3 if not kind else p['chin'] + 10))
        return front, side, back

    def colour(self, uv):
        a = np.asarray(self.atlas).astype(float)
        return a[np.clip((uv[:, 1] * a.shape[0]).astype(int), 0, a.shape[0] - 1), np.clip((uv[:, 0] * a.shape[1]).astype(int), 0, a.shape[1] - 1)]

    def fabric(self, h, y):
        """Pano liso do peito da camiseta, repetido em espelho: cobre onde a folha só mostra a dobra da manga."""
        fold = lambda t, a, b: a + np.abs((t - a) % (2 * (b - a)) - (b - a)) * -1 + (b - a)
        x = fold(np.asarray(h, float), -34, 34)
        return self.uv('front', x + self.p['front'] - self.p['crop']['front'][0], fold(np.asarray(y, float), self.ys(302), self.ys(392)))

    def luma(self, view, blur=(3.5, 14)):
        g = self.view[view].astype(float) @ [0.3, 0.6, 0.1]
        i = nd.distance_transform_edt(~nd.binary_erosion(self.mask[view], iterations=3), return_distances=False, return_indices=True)
        g = g[i[0], i[1]]
        d = nd.gaussian_filter(g, blur[0]) - nd.gaussian_filter(g, blur[1])
        return d / (np.abs(d).std() * 2 + 1e-6)

    # ---------- cabeça ----------
    def head(self, faces):
        p, st = self.p, 2.5
        lo = np.array([-150.0, 0.0, -150.0])
        n = (121, 116, 125)
        X, Y, Z = np.meshgrid(*[lo[i] + st * np.arange(n[i]) for i in range(3)], indexing='ij')
        ys = lo[1] + st * np.arange(n[1])

        # rosto
        a, zf = smooth_rows(p['face'], ys)
        zc = p['side'] - p['face_z']
        b = (p['side'] - zf) - zc
        A, B = np.maximum(a, 3)[None, :, None], np.maximum(b, 3)[None, :, None]
        zz = Z - zc
        q = (np.abs(X / A) ** 2.3 + np.abs(zz / np.where(zz > 0, B, 62)) ** 2.3) ** (1 / 2.3)
        face = (q - 1) * np.minimum(A, B) * 0.8
        face = np.maximum(face, np.maximum(p['face'][0][0] - Y, Y - p['face'][-1][0]))
        face = nd.gaussian_filter(face, 1.2)

        def egg(cx, cy, cz, rx, ry, rz):
            return (np.sqrt(((X - cx) / rx) ** 2 + ((Y - cy) / ry) ** 2 + ((Z - cz) / rz) ** 2) - 1) * min(rx, ry, rz)

        def smin(f, g, k):
            h = np.clip(0.5 + 0.5 * (g - f) / k, 0, 1)
            return g * (1 - h) + f * h - k * h * (1 - h)

        nx, ny, nz, *nr = p['nose']
        if 'chin' in p:                                # a nuca fecha junto com o queixo
            nape = np.interp(ys, [p['nose'][1], p['chin']], [-46, 10])[None, :, None]
            face = nd.gaussian_filter(np.maximum(face, (nape - Z) * 0.8), 1.0)
        if 'fur' in p:
            return self.furry(X, Y, Z, ys, lo, st, faces, egg, smin)
        face = smin(face, egg(nx, ny, p['side'] - nz, *nr), 6)
        for cx, cy, a, b in self.lid:                  # o globo do olho salta um pouco do rosto
            cx += p['crop']['front'][0] - p['front'] - 0.5
            e = np.clip(1.12 - ((X - cx) / a) ** 2 - ((Y - cy - self.y0) / b) ** 2, 0, 1)
            face = face - 3.2 * np.sqrt(e) * (Z > 0)
        ex, ey, ez, *er = p['ear']

        # cabelo: casco das duas silhuetas, menos a abertura do rosto
        def rows(mask, centre, y0, sign):
            m = nd.gaussian_filter(np.pad(mask, 30).astype(float), 7 if 'curls' in p else 3) > 0.5
            l, r = np.full(n[1], np.nan), np.full(n[1], np.nan)
            for j, y in enumerate(ys):
                i = int(round(y - y0)) + 30
                if 0 <= i < m.shape[0] and m[i].any():
                    w = np.where(m[i])[0] - 30 - centre
                    l[j], r[j] = (w[0], w[-1]) if sign > 0 else (-w[-1], -w[0])
            return l, r

        hy = p['hair_bottom'] if 'hair_bottom' in p else 259
        cut = lambda k: self.mask[k][: hy - self.y0]
        fl, fr = rows(cut('front'), p['front'] - p['crop']['front'][0], self.y0, 1)
        sl, sr = rows(cut('side'), p['side'] - p['crop']['side'][0], self.y0, -1)
        if 'chin' in p:                                # da orelha para baixo, a largura do cabelo é a das costas
            hair_b = self.mask['back'] & ~nd.binary_dilation(nd.binary_opening(self.like(self.view['back']), iterations=2), iterations=2)
            hair_b = nd.binary_opening(hair_b, iterations=2)[: hy - self.y0]
            bl, br = rows(hair_b, p['back'] - p['crop']['back'][0], self.y0, -1)
            t = np.clip((ys - (ey - er[1] - 14)) / 12, 0, 1)
            fl, fr = fl * (1 - t) + bl * t, fr * (1 - t) + br * t
        if 'hull' in p:
            fl, fr, sl, sr = interp(p['hull'], ys)
            sl, sr = p['side'] - sr, p['side'] - sl
            out = (ys < p['hull'][0][0]) | (ys > p['hull'][-1][0])
            fl[out] = np.nan
        if 'limit' in p:
            a, z = interp(p['limit'], ys)
            low = ys >= p['limit'][0][0]
            fl[low], fr[low], sl[low] = np.maximum(fl, -a)[low], np.minimum(fr, a)[low], np.maximum(sl, p['side'] - z)[low]
        if 'tuft' in p:
            sr = np.where(ys < 98, np.minimum(sr, p['side'] - p['quiff'][0] + 6), sr)
        ok = ~np.isnan(fl) & ~np.isnan(sl)
        field = np.full(n, 60.0)
        inset = 15 if 'curls' in p else 1.5
        for j in np.where(ok)[0]:
            cx, ax = (fl[j] + fr[j]) / 2, max(2, (fr[j] - fl[j]) / 2 - inset)
            cz, az = (sl[j] + sr[j]) / 2, max(2, (sr[j] - sl[j]) / 2 - inset)
            field[:, j, :] = (np.hypot((X[:, j] - cx) / ax, (Z[:, j] - cz) / az) - 1) * min(ax, az)
        j = np.where(ok)[0]
        for i in range(n[1]):
            if not ok[i]:
                field[:, i, :] = np.maximum(field[:, j[0] if i < j[0] else j[-1], :], 0) + 1 + np.abs(i - (j[0] if i < j[0] else j[-1])) * st
        if 'tuft' in p:
            l, r, a, b = interp(p['tuft'], ys)
            cx, ax, cz, az = ((l + r) / 2 - p['front'], (r - l) / 2, p['side'] - (a + b) / 2, (b - a) / 2)
            cx, ax, cz, az = (q[None, :, None] for q in (cx, ax, cz, az))
            tuft = (np.hypot((X - cx) / ax, (Z - cz) / az) - 1) * np.minimum(ax, az)
            field = np.minimum(field, np.maximum(tuft, np.maximum(p['tuft'][0][0] - Y, Y - p['tuft'][-1][0])))
        field = nd.gaussian_filter(field, 1.6)

        skin_f = self.skin(self.view['front'][: hy - self.y0], cut('front'))
        skin_s = self.skin(self.view['side'][: hy - self.y0], cut('side'))
        # completa a pele sombreada (queixo e orelhas) com as medidas do rosto
        yy, xx = np.mgrid[self.y0:hy, 0:skin_f.shape[1]]
        fx = np.abs(xx - (p['front'] - p['crop']['front'][0]))
        fa = np.interp(yy[:, 0], [r[0] for r in p['face']], [r[1] for r in p['face']])[:, None]
        chin = p['face'][-1][0]
        skin_f |= (fx < fa - 1) & (yy > (120 if 'curls' in p else ey - 75)) & (yy <= chin)
        skin_f |= ((fx - ex) / er[0]) ** 2 + ((yy - ey) / er[1]) ** 2 < 0.9
        yy, xx = np.mgrid[self.y0:hy, 0:skin_s.shape[1]]
        sx = xx + p['crop']['side'][0]
        skin_s |= ((sx - ez) / er[2]) ** 2 + ((yy - ey) / er[1]) ** 2 < 0.9
        skin_s |= (yy > ey + 8) & (sx < ez + 4)
        # de perfil, tudo à frente da pele também fica livre
        first = np.where(skin_s.any(1), skin_s.argmax(1), 0)[:, None]
        skin_s |= np.arange(skin_s.shape[1])[None] < first
        df = signed(np.pad(skin_f, ((0, 60), (0, 0)), mode='edge'))
        ds = signed(np.pad(skin_s, ((0, 60), (0, 0)), mode='edge'))
        samp = lambda d, h: nd.map_coordinates(d, [Y - self.y0, h], order=1, mode='nearest')
        carve = np.minimum(np.maximum(samp(df, X + p['front'] - p['crop']['front'][0]), p['side'] - ez + 4 - Z),
                           samp(ds, p['side'] - Z - p['crop']['side'][0]))
        hair = np.maximum(field, -(carve + 1.0))
        if 'curls' not in p:
            # franja e costeletas desenhadas sobre a pele viram uma camada de verdade, mais grossa longe da ponta
            fh = samp(df, X + p['front'] - p['crop']['front'][0])
            sh = samp(ds, p['side'] - Z - p['crop']['side'][0])
            fringe = np.maximum(face - np.clip(fh * 0.8, 0, 6), np.maximum(1 - fh, p['side'] - ez + 22 - Z))
            burn = np.maximum(face - np.clip(sh * 0.7, 0, 4), np.maximum(1 - sh, np.maximum(40 - np.abs(X), Y - ey)))
            hair = np.minimum(hair, np.minimum(fringe, burn))
            # sem lascas: tira o que é fino demais para ser mecha, menos o que encosta no rosto
            solid = nd.binary_opening(hair < 0, nd.generate_binary_structure(3, 1), iterations=2) | (hair < 0) & (face < 7) & (Y < ey - 20)
            lab, k = nd.label(solid)
            solid = lab == 1 + np.argmax(nd.sum(solid, lab, range(1, k + 1)))
            hair = np.where((hair < 0) & ~solid, 1.0, hair)
        hair = nd.gaussian_filter(hair, 0.7)
        both = np.minimum(hair, face)
        self.solid_at = lambda q: nd.map_coordinates(both, ((q - lo) / st).T, order=1, mode='nearest')

        if 'curls' in p:
            hair_part = self.curls(hair, field, carve, lo, st)
            nh = len(hair_part['f'])
        else:
            hair_part, nh = self.relief(hair, field, face, df, ds, lo, st, faces)

        # descarta o que o cabelo esconde
        fv, ff, fn = mesh(face, lo, st, faces - nh if faces - nh > 2500 else 2500)
        hid = nd.map_coordinates(hair, ((fv - lo) / st).T, order=1, mode='nearest') < -7
        ff = ff[~hid[ff].all(1)]
        fw = self.weights(fn, 0.3)
        # olhos e franja só da frente; o perfil entra perto da orelha
        e = np.interp(fv[:, 1], [r[0] for r in p['face']], [r[1] for r in p['face']])
        fw[:, 1] *= np.where(fv[:, 2] > 0, np.clip((np.abs(fv[:, 0]) / np.maximum(e, 1) - 0.8) / 0.18, 0, 1), 1)
        fw[:, 0] += 1e-4
        fw /= fw.sum(1)[:, None]
        face_part = self.part(fv, ff, fw)
        # a risada só troca o miolo do rosto; orelhas e cabelo ficam
        x, y = np.abs(face_part['v'][:, 0]), -face_part['v'][:, 1]
        edge = np.interp(y, [r[0] for r in p['face']], [r[1] for r in p['face']])
        brow = np.clip((y - p['nose'][1] + 100) / 10, 0, 1)      # acima das sobrancelhas fica sempre a arte de frente
        face_part['laugh'] = brow * np.clip((edge - x) / 6, 0, 1) * np.clip((p['face'][-1][0] - y) / 6, 0, 1) * (face_part['v'][:, 2] > 0)
        return self.join([hair_part, face_part, *self.ears(), *self.puffs(), *self.glasses(), *self.clip(), *self.brim()])

    def ears(self):
        """Orelhas à parte, lendo só o miolo da orelha na arte."""
        p = self.p
        (ex, ey, ez, rx, ry, rz), out = p['ear'], []
        k, m = 13, 16
        th, ph = np.meshgrid(np.linspace(0, np.pi, k), np.arange(m) / m * 2 * np.pi, indexing='ij')
        d = np.stack([np.sin(th) * np.cos(ph), -np.cos(th), np.sin(th) * np.sin(ph)], 2)
        for s in (-1, 1):
            v, f = lathe(list(np.array([s * ex, ey, p['side'] - ez]) + d * [rx, ry, rz]))
            n = d.reshape(-1, 3)
            # concha: afunda o miolo do lado de fora
            hole = np.exp(-((n[:, 1] / 0.5) ** 2 + (n[:, 2] / 0.55) ** 2)) * (n[:, 0] * s > 0)
            v[:, 0] -= s * hole * rx * 0.45
            v[:, 0] -= s * (v[:, 1] - ey) * 0.2          # a orelha abre em cima e fecha no lóbulo
            e = np.array([s * ex, ey, p['side'] - ez]) + n * [rx * 0.66, ry * 0.72, rz * 0.68]
            w = np.stack([np.clip(n[:, 2], 0, 1) ** 2 * 1.3, np.abs(n[:, 0]) + 0.15, 0 * n[:, 0]], 1) ** 2
            out.append(self.part(v, f, w / w.sum(1)[:, None], self.uvs(e)))
        return out

    def furry(self, X, Y, Z, ys, lo, st, faces, egg, smin):
        """Cabeça de bicho: pelo e rosto são uma peça só."""
        p = self.p
        l, r, a, b = interp(p['hull'], ys)
        cx, ax = ((l + r) / 2)[None, :, None], ((r - l) / 2)[None, :, None]
        cz, az = (p['side'] - (a + b) / 2)[None, :, None], ((b - a) / 2)[None, :, None]
        f = ((np.abs((X - cx) / ax) ** 2.3 + np.abs((Z - cz) / az) ** 2.3) ** (1 / 2.3) - 1) * np.minimum(ax, az) * 0.8
        f = np.maximum(f, np.maximum(p['hull'][0][0] - Y, Y - p['hull'][-1][0]))
        f = nd.gaussian_filter(f, 1.6)
        mx, my, mz, *mr = p['muzzle']
        f = smin(f, egg(mx, my, p['side'] - mz, *mr), 14)
        for cx, cy, ea, eb in self.lid:                # o globo do olho salta um pouco
            cx += p['crop']['front'][0] - p['front'] - 0.5
            f = f - 3.2 * np.sqrt(np.clip(1.12 - ((X - cx) / ea) ** 2 - ((Y - cy - self.y0) / eb) ** 2, 0, 1)) * (Z > 0)
        self.solid_at = lambda q: nd.map_coordinates(f, ((q - lo) / st).T, order=1, mode='nearest')
        v, t, n = mesh(f, lo, st, 10 ** 9)
        w = self.weights(n, 0.15)
        uv = self.uvs(v)
        at = [('front', v[:, 0] + p['front']), ('side', p['side'] - v[:, 2]), ('back', p['back'] - v[:, 0])]
        d = sum(w[:, i] * nd.map_coordinates(self.luma(k), [v[:, 1] - self.y0, h - p['crop'][k][0]], order=1, mode='nearest') for i, (k, h) in enumerate(at))
        calm = np.clip((n[:, 2] - 0.1) * 3, 0, 1) * np.clip((v[:, 1] - 90) / 25, 0, 1)
        v = relax(v + n * (np.clip(d, -1.6, 1.0) * 4 * (1 - calm))[:, None], t)
        v, t = simplify(v, t, faces)
        n = normals(v, t)
        w = self.weights(n, 0.3)
        w[:, 1] *= np.where(v[:, 2] > 20, np.clip((np.abs(v[:, 0]) - 72) / 14, 0, 1), 1)
        w[:, 0] += 1e-4
        q = self.part(v, t, w / w.sum(1)[:, None], self.uvs(v * [0.98, 1, 1]), kind=HAIR)
        x, y = np.abs(q['v'][:, 0]), -q['v'][:, 1]
        q['laugh'] = np.clip((84 - x) / 8, 0, 1) * np.clip((y - 84) / 14, 0, 1) * np.clip((p['chin'] - y) / 6, 0, 1) * (q['v'][:, 2] > 20)
        return self.join([q, *self.puffs()])

    def tube(self, path, radius, axis=(0, 0, 1.0), m=8):
        path = np.array(path, float)
        d = np.gradient(path, axis=0)
        if np.allclose(path[0], path[-1]):
            d[0] = d[-1] = path[1] - path[-2]
        d /= np.linalg.norm(d, axis=1)[:, None]
        o = np.cross(d, axis) + 1e-6
        o /= np.linalg.norm(o, axis=1)[:, None]
        u = np.cross(d, o)
        t = np.arange(m) / m * 2 * np.pi
        v, f = lathe([c + radius * (np.outer(np.cos(t), a) + np.outer(np.sin(t), b)) for c, a, b in zip(path, o, u)])
        return self.part(v, f, np.tile([1.0, 0, 0], (len(v), 1)), [np.repeat(self.dark, len(v), 0)] * 3, kind=GLOSS)

    def clip(self):
        """Presilha dos dois lados: a folha a mostra ora em um, ora no outro."""
        c, out = self.p.get('clip'), []
        if not c:
            return out
        a = np.linspace(0, 2 * np.pi, 33)
        e = lambda t: np.sign(t) * np.abs(t) ** 0.75
        u, w = e(np.cos(a)) * c['long'], e(np.sin(a)) * c['wide']
        k, q = np.cos(c['angle']), np.sin(c['angle'])
        y, z = c['side'][1] + u * q + w * k, self.p['side'] - (c['side'][0] + u * k - w * q)
        for s in (-1, 1):
            xs = np.arange(150, 20, -1.0)
            hit = []
            for yy, zz in zip(y, z):
                inside = self.solid_at(np.stack([s * xs, np.full_like(xs, yy), np.full_like(xs, zz)], 1)) < 0
                hit.append(xs[np.argmax(inside)])
            x = nd.gaussian_filter1d(np.array(hit[:-1]), 3, mode='wrap')
            x = np.append(x, x[0]) + 2.5
            out.append(self.tube(np.stack([s * x, y, z], 1), c['tube'], (1.0, 0, 0)))
        return out

    def brim(self):
        """Aba do boné virado para trás."""
        b = self.p.get('brim')
        if not b:
            return []
        u, t = np.linspace(-1, 1, 25), np.arange(16) / 16 * 2 * np.pi
        (z0, y0), (cx, cz, cy), (z1, y1) = b['base'], b['corner'], b['tip']
        rings, art = [], []
        for k in u:
            q = k * k
            start = np.array([cx * np.sin(k * 1.35) / np.sin(1.35), y0 + (cy - y0) * q, -(z0 + (cz - z0) * q)])
            tip = np.array([b['width'] * np.sin(k * 1.35) / np.sin(1.35), y1 - 8 * q, -(z1 - 40 * q)])
            tip = start + (tip - start) * (1 - 0.72 * k ** 6)
            mid, half = (start + tip) / 2, (tip - start) / 2
            up = np.cross(half, [1.0, 0, 0])
            up /= np.linalg.norm(up)
            c, s = np.cos(t)[:, None], np.sin(t)[:, None]
            bow = -6 * (1 - c ** 2) * np.sign(up[2]) * up
            rings.append(mid + half * c + up * s * b['thick'] - bow)
            x0, x1, a0, a1 = b['art']
            art.append(np.stack([np.full(16, x0 + (x1 - x0) * abs((k * 2.5) % 2 - 1)), a0 + (a1 - a0) * (np.cos(t) + 1) / 2], 1))
        v, f = lathe(rings)
        a = np.concatenate(art)
        uv = self.uv('back', a[:, 0] - self.p['crop']['back'][0], a[:, 1])
        return [self.part(v, f, np.tile([0, 0, 1.0], (len(v), 1)), [uv] * 3, kind=CLOTH)]

    def puffs(self):
        """Coques, tranças e orelhas soltas: bolas com o trecho da arte de cada vista e relevo tirado da luz dela."""
        out, k, m = [], 30, 44
        th, ph = np.meshgrid(np.linspace(0, np.pi, k), np.arange(m) / m * 2 * np.pi, indexing='ij')
        d = np.stack([np.sin(th) * np.cos(ph), -np.cos(th), np.sin(th) * np.sin(ph)], 2).reshape(-1, 3)
        _, f = lathe(list(d.reshape(k, m, 3)))
        for q in self.p.get('puffs', []):
            step = q.get('step', 1)                    # bolas pequenas não precisam de tantas faces
            dd, ff = d, f
            if step > 1:
                g = d.reshape(k, m, 3)[np.r_[0:k - 1:step, k - 1]][:, ::step]
                dd, ff = lathe(list(g))
            a = q.get('tilt', 0)                       # giro em torno de z
            turn = lambda v: np.stack([v[:, 0] * np.cos(a) - v[:, 1] * np.sin(a), v[:, 0] * np.sin(a) + v[:, 1] * np.cos(a), v[:, 2]], 1)
            r = np.array(q['r'], float)
            e = turn(dd * r) / r                       # onde cada ponto cai na arte
            w = self.weights(dd, 0.12, 4)
            if q.get('only') == 'front':
                w = np.tile([1.0, 0, 0], (len(dd), 1))
            uv, push = [], 0
            for i, view in enumerate(('front', 'side', 'back')):
                cx, cy, rx, ry = q[view]
                h = cx + {'front': e[:, 0], 'side': -e[:, 2], 'back': -e[:, 0]}[view] * rx * 0.94
                y = cy + e[:, 1] * ry * 0.94
                uv.append(self.uv(view, h - self.p['crop'][view][0], y))
                if q.get('relief'):
                    push = push + w[:, i] * nd.map_coordinates(self.luma(view), [y - self.y0, h - self.p['crop'][view][0]], order=1, mode='nearest')
            v = dd * r
            if q.get('relief'):
                v = v + dd * (np.clip(push + 0.2, -1.6, 0.9) * q['relief'])[:, None]
            v = turn(v)
            kind = q.get('kind', GLOSS if q.get('only') else HAIR)
            out.append(self.part(v + q['at'], ff, w, uv, kind=kind))
        return out

    def glasses(self):
        """Aros de verdade por cima dos pintados, com a cor do próprio aro."""
        g, out = self.p.get('glasses'), []
        if not g:
            return out
        z, cx = self.p['side'] - g['z'], self.p['front']
        tube = lambda path, axis=(0, 0, 1.0): out.append(self.tube(path, g['tube'], axis))
        for x, y in g['at']:
            a = np.linspace(0, 2 * np.pi, 37)
            ex, ey = np.cos(a), np.sin(a)
            px, py = x + ex * g['r'], y + ey * g['r']
            bend = 0.0022 * (px - cx) ** 2             # a armação acompanha o rosto
            tube(np.stack([px - cx, py, z - bend], 1))
        (x0, y0), (x1, _) = g['at']
        a = np.linspace(x0 + g['r'], x1 - g['r'], 7)
        k = np.sin(np.linspace(0, np.pi, 7))
        tube(np.stack([a - cx, y0 - 1 - 3 * k, z + 1.5 * k], 1))
        for s, x in ((-1, x0 - g['r']), (1, x1 + g['r'])):  # hastes até a orelha
            ear = np.array([s * (self.p['ear'][0] + 2), self.p['ear'][1] - 22, self.p['side'] - self.p['ear'][2] + 6])
            hinge = np.array([x - cx, y0 - 5, z - 0.0022 * (x - cx) ** 2])
            mid = np.array([s * (self.p['ear'][0] + 1), y0 - 5, hinge[2] - 22])
            q = np.linspace(0, 1, 9)[:, None]
            path = hinge * (1 - q) ** 2 + 2 * mid * q * (1 - q) + ear * q ** 2
            tube(path, (0, 1.0, 0))
        return out

    def curls(self, hair, field, carve, lo, st):
        """Cada cacho é uma concha arredondada com o recorte do próprio cacho da folha."""
        p, rng = self.p, np.random.default_rng(4)
        at = lambda f, q: nd.map_coordinates(f, ((q - lo) / st).T, order=1, mode='nearest')
        g = np.stack(np.gradient(nd.gaussian_filter(field, 3)), 3)

        def normal(q):
            n = np.stack([at(g[..., i], q) for i in range(3)], 1)
            return n / np.maximum(np.linalg.norm(n, axis=1), 1e-6)[:, None]

        ways = {'front': np.array([0, 0, 1.0]), 'back': np.array([0, 0, -1.0]), 'side': np.array([1.0, 0, 0])}
        found = []
        for view, rows in p['curls'].items():
            d = ways[view]
            for cx, cy, rx, ry in rows:
                h = {'front': cx - p['front'], 'back': p['back'] - cx, 'side': p['side'] - cx}[view]
                o = np.array([0, cy, h]) if view == 'side' else np.array([h, cy, 0])
                t = np.arange(149, -60, -1.0)
                ray = o + t[:, None] * d
                hit = np.where(at(hair, ray) < 0)[0]
                if not len(hit):
                    continue
                q = ray[hit[0]]
                n = normal(q[None])[0]
                found.append((n @ d, q, n, (view, cx, cy, rx, ry), 1))
                if view == 'side':
                    f = np.array([-1, 1, 1])
                    found.append((n @ d, q * f, n * f, (view, cx, cy, rx, ry), -1))
        found.sort(key=lambda c: -c[0])
        domes = []
        skin = {k: nd.binary_dilation(skin_mask(self.view[k], self.mask[k]), iterations=2) for k in ('front', 'side')}

        def clean(patch):
            """Encolhe o recorte até não pegar pele."""
            view, cx, cy, rx, ry = patch[:5]
            if view == 'back':
                return 1.0
            a = np.linspace(0, 2 * np.pi, 24)
            for k in np.arange(1, 0.5, -0.06):
                ix, iy = (cx - p['crop'][view][0] + rx * k * np.cos(a)).astype(int), (cy - self.y0 + ry * k * np.sin(a)).astype(int)
                if not skin[view][np.clip(iy, 0, len(skin[view]) - 1), ix].any():
                    break
            return k


        def far(q, r, k):
            return all(np.linalg.norm(q - e[0]) > k * (r + (e[2][3] + e[2][4]) / 2) / 2 for e in domes)

        for facing, q, n, patch, side in found:
            if facing > (0.42 if patch[0] == 'front' else 0.66) and far(q, (patch[3] + patch[4]) / 2, 0.8 if facing > 0.8 else 1.25):
                domes.append((q, n, patch, side))
        marked = len(domes)
        # o que as três vistas não alcançam é coberto repetindo cachos bem de frente
        donors = [c[3] for c in found if c[0] > 0.8 and 20 <= (c[3][3] + c[3][4]) / 2 <= 31 and c[3][0] != 'front']
        v, _, _ = mesh(hair, lo, st, 10 ** 9)
        v = v[at(field, v) > -4]
        rng.shuffle(v)
        for q in v:
            r = 19 if q[1] > 190 or (q[2] > -25 and q[1] > 90) else 26
            if at(carve, q[None])[0] < 9 or q[1] > 252 or not far(q, r, 1.17):
                continue
            # a mesma altura da folha, para a luz combinar com os vizinhos
            near = sorted(donors, key=lambda c: abs(c[2] - q[1]))[:9]
            c = near[rng.integers(len(near))]
            k = r / ((c[3] + c[4]) / 2)
            domes.append((q, normal(q[None])[0], (*c, k), 1 if rng.random() < 0.5 else -1))
        print('cachos:', marked, 'da folha +', len(domes) - marked)

        m, rho = 16, np.array([0, 0.28, 0.52, 0.73, 0.89, 1.0, 1.04])
        parts = []
        t = np.arange(m) / m * 2 * np.pi
        dark = self.dark
        light = {k: self.luma(k, (1.6, 9)) for k in ('front', 'side', 'back')}
        for q, n, patch, side in domes:
            view, cx, cy, rx, ry = patch[:5]
            k = patch[5] if len(patch) > 5 else 1.0
            down = np.array([0, 1.0, 0]) if abs(n[1]) < 0.9 else np.array([0, 0, -1.0]) * np.sign(n[1])
            b = down - n * (down @ n)
            b /= np.linalg.norm(b)
            a = np.cross(b, n)
            flip = side                                # o lado direito é o perfil espelhado
            R = (rx + ry) / 2 * k
            fit = clean(patch)
            rings, tx, ty, shade = [], [], [], []
            for i, r in enumerate(rho):
                u, w = np.cos(t) * r, np.sin(t) * r
                hx, hy = cx + u * rx * fit * flip, cy + w * ry * fit
                # bola quase inteira, com os sulcos que a luz da arte mostra
                groove = nd.map_coordinates(light[view], [hy - self.y0, hx - p['crop'][view][0]], order=1, mode='nearest')
                lift = R * (1.02 * np.sqrt(max(0, 1 - min(1, r) ** 2)) + 0.17 * np.clip(groove, -1.5, 1) * (1 - r ** 4 if r < 1 else 0) - (0.12 if len(patch) == 5 else 0.18) - (0.6 if i == 6 else 0))
                rings.append(q + np.outer(lift, n) + np.outer(u * rx * k * 1.06, a) + np.outer(w * ry * k * 1.06, b))
                tx.append(hx)
                ty.append(hy)
                shade.append(np.full(m, [0, 0, 0, 0.04, 0.16, 0.5, 0.95][i]))
            v, f = lathe(rings)
            sh = np.concatenate(shade)
            uv = self.uv(view, np.concatenate(tx) - p['crop'][view][0], np.concatenate(ty))
            z = np.repeat(dark, len(v), 0)
            parts.append(self.part(v, f, np.stack([1 - sh, 0 * sh, sh], 1), (uv, z, z), centre=q - n * R, kind=HAIR))
        # anéis soltos que quebram o contorno, como os da folha
        loose = [d for d in domes if d[0][1] < 215 and abs(d[1][2]) < 0.6 and d[0][2] < 40]
        rng.shuffle(loose)
        for q, n, c, _ in loose[:30]:
            parts.append(self.ringlet(q, n, rng))
        # miolo escuro por baixo
        cv, cf, _ = mesh(hair, lo, st, 1400)
        z = np.repeat(dark, len(cv), 0)
        parts.append(self.part(cv, cf, np.repeat([[0, 0, 1.0]], len(cv), 0), (z, z, z), kind=HAIR))
        return self.join(parts)

    def ringlet(self, q, n, rng):
        """Anel de cabelo em pé, preso entre dois cachos."""
        any_ = rng.standard_normal(3)
        a = np.cross(n, any_)
        a /= np.linalg.norm(a)
        b = np.cross(n, a)
        R, turn = rng.uniform(11, 15), rng.choice([-1, 1])
        k = np.linspace(0, 1, 16)
        ang = turn * (k * 1.25 - 0.62) * 2 * np.pi
        r = R * (1 - 0.35 * k)
        side = np.cross(a, b)
        c = q + b * rng.uniform(-8, 8) + n * (12 + rng.uniform(0, 5)) + np.outer(np.cos(ang) * r, n) + np.outer(np.sin(ang) * r, a) + np.outer((k - 0.5) * 9, b)
        w = np.interp(k, [0, 0.25, 0.7, 1], [2.6, 5.6, 4.8, 1.2])
        radial = np.outer(np.cos(ang), n) + np.outer(np.sin(ang), a)
        m = 6
        t = np.arange(m) / m * 2 * np.pi
        x0 = rng.uniform(0, 0.4)
        rings = [c[i] + np.outer(np.cos(t) * w[i], radial[i]) + np.outer(np.sin(t) * w[i], b) for i in range(len(k))]
        uv = np.concatenate([self.strand(np.full(m, x0 + 0.5 * e), 0.12 + 0.6 * (1 - np.cos(t)) / 2) for e in k])
        out = np.concatenate([(g - q) @ n for g in rings])
        v, f = lathe(rings)
        return self.part(v, f, np.tile([1.0, 0, 0], (len(v), 1)), (uv, uv, uv), centre=None, shade=np.clip(0.4 + out / 55, 0.3, 0.9), kind=HAIR)

    def relief(self, hair, field, face, df, ds, lo, st, faces):
        p = self.p
        hv, hf, hn = mesh(hair, lo, st, 10 ** 9)
        # relevo dos cachos: a própria luz da arte empurra a superfície
        w = self.weights(hn, 0.0)
        fx, sz = self.shrink(hv, 0), self.shrink(hv, 2)
        uv = [('front', fx[:, 0] + p['front'] - p['crop']['front'][0], fx[:, 1]), ('side', p['side'] - sz[:, 2] - p['crop']['side'][0], sz[:, 1]),
              ('back', p['back'] - fx[:, 0] - p['crop']['back'][0], fx[:, 1])]
        d = sum(w[:, i] * nd.map_coordinates(self.luma(k), [y - self.y0, h], order=1, mode='nearest') for i, (k, h, y) in enumerate(uv))
        base_n = hn
        inside = nd.map_coordinates(face, ((hv - lo) / st).T, order=1, mode='nearest')
        amp = np.clip(inside / 8, 0, 1)
        hv = hv + base_n * (np.clip(d + 0.3, -1.8, 0.9) * 8 * amp)[:, None]
        hv = relax(hv, hf)
        nh = int(faces * 0.68)
        hv, hf = simplify(hv, hf, nh)
        # peso da projeção pela forma lisa, não pelo relevo
        g = np.stack(np.gradient(nd.gaussian_filter(field, 2)), 3)
        gn = np.stack([nd.map_coordinates(g[..., i], ((hv - lo) / st).T, order=1, mode='nearest') for i in range(3)], 1)
        gn /= np.maximum(np.linalg.norm(gn, axis=1), 1e-6)[:, None]
        w = self.weights(gn, 0.0)
        # mecha que cairia em cima da pele em uma das vistas usa a outra
        hf_ = nd.map_coordinates(df, [hv[:, 1] - self.y0, hv[:, 0] + p['front'] - p['crop']['front'][0]], order=1, mode='nearest')
        hs_ = nd.map_coordinates(ds, [hv[:, 1] - self.y0, p['side'] - hv[:, 2] - p['crop']['side'][0]], order=1, mode='nearest')
        free = np.clip((hf_ - 1.2) / 1.5, 0, 1), np.clip((hs_ - 3) / 3, 0, 1)
        w[:, 0] *= np.maximum(free[0], 1e-5)
        w[:, 1] *= np.maximum(free[1], 1e-5)
        # nem frente nem perfil têm cabelo ali: usa a frente se der, senão as costas
        w[:, 0] += 0.4 * free[0] * (1 - free[1]) * (gn[:, 2] > -0.5)
        w[:, 2] += 0.4 * (1 - free[0]) * (1 - free[1]) * ('quiff' not in p) + 1e-6
        if 'quiff' in p:                               # topete na frente do boné: cada um só com a própria arte
            z0, y0 = p['quiff']
            tuft = np.clip((hv[:, 2] - (p['side'] - z0)) / 6 + 0.5, 0, 1)
            high = np.clip((y0 - hv[:, 1]) / 8 + 0.5, 0, 1)
            w[:, 2] *= 1 - tuft * high
            behind = (hv[:, 0] > -88) & (hv[:, 0] < 44)     # a frente mostra o topete por cima da copa
            w[:, 0] = w[:, 0] * (1 - (1 - tuft) * high * behind) + 0.02 * tuft * high
            w[:, 1] = w[:, 1] * (1 - 0.8 * tuft * high * np.clip(gn[:, 2] * 2, 0, 1)) + 0.02 * (1 - tuft) * high
        w /= w.sum(1)[:, None]
        uv = self.hair_uv(hv)
        kind = np.full(len(hv), HAIR)
        if 'brim' in p:                                # o boné sai junto com o cabelo: separa pela cor
            c = sum(w[:, [i]] * self.colour(uv[i]) for i in range(3))
            kind[c[:, 2] > c[:, 0] + 12] = CLOTH
        hair_part = self.part(hv, hf, w, uv, kind=kind)

        return hair_part, nh

    @staticmethod
    def weights(n, bias, sharp=5):
        """Frente, lado e costas; `bias` favorece a frente (olhos e boca só vêm dela)."""
        w = np.stack([np.clip(n[:, 2] + bias, 0, None), np.abs(n[:, 0]) * 0.92, np.clip(-n[:, 2], 0, None)], 1) ** sharp
        return w / np.maximum(w.sum(1), 1e-9)[:, None]

    def part(self, v, f, w, uv=None, centre=None, shade=None, kind=SKIN):
        used = np.unique(f)
        re = np.zeros(len(v), int)
        re[used] = np.arange(len(used))
        v, f, w = v[used], re[f], w[used]
        n = normals(v, f)
        c = v.mean(0) if centre is None else centre
        a, b, d = (v[f[:, k]] - c for k in range(3))
        if (a * np.cross(b, d)).sum() < 0:             # volume negativo: faces viradas para dentro
            f, n = f[:, ::-1], -n
        uv = self.uvs(v) if uv is None else [u[used] for u in uv]
        # y da folha cresce para baixo: vira o eixo e o sentido das faces
        flip = np.array([1, -1, 1])
        return {'v': v * flip, 'n': n * flip, 'f': f[:, ::-1], 'w': w, 'uv': uv, 'shade': np.ones(len(v)) if shade is None else shade[used],
                'kind': np.full(len(v), kind) if np.isscalar(kind) else kind[used]}

    @staticmethod
    def join(parts):
        for q in parts:
            q.setdefault('laugh', np.zeros(len(q['v'])))
        o, f = 0, []
        for q in parts:
            f.append(q['f'] + o)
            o += len(q['v'])
        out = {k: np.concatenate([q[k] for q in parts]) for k in ('v', 'n', 'w', 'laugh', 'shade', 'kind')}
        out['f'] = np.concatenate(f)
        out['uv'] = [np.concatenate([q['uv'][i] for q in parts]) for i in range(3)]
        return out

    # ---------- sombra ----------
    def torso_field(self, q):
        a, zf, zb = interp(self.p['torso'], q[:, 1])
        zc, bz = self.p['side'] - (zf + zb) / 2, (zb - zf) / 2
        d = (np.hypot(q[:, 0] / a, (q[:, 2] - zc) / bz) - 1) * np.minimum(a, bz)
        return np.maximum(d, self.p['torso'][0][0] - q[:, 1])

    def soft_shadow(self, part, strength):
        """Oclusão: quanto da vizinhança, seguindo a normal, está tapada por cabelo, rosto ou roupa."""
        flip = np.array([1, -1, 1])
        v, n = part['v'] * flip, part['n'] * flip
        hid = 0
        for d, w in ((7, 0.3), (15, 0.35), (30, 0.35)):
            q = v + n * d
            free = np.minimum(self.solid_at(q), self.torso_field(q))
            hid = hid + w * np.clip((d - free) / d, 0, 1)
        part['shade'] = part['shade'] * (1 - strength * np.clip(hid * 1.25 - 0.12, 0, 1))
        return part

    # ---------- tronco ----------
    def torso(self):
        p = self.p
        y = np.concatenate([np.linspace(p['torso'][0][0], self.ys(285), 14), np.linspace(self.ys(290), p['torso'][-1][0], 18)])
        a, zf, zb = interp(p['torso'], y)
        m = 36
        t = np.arange(m) / m * 2 * np.pi
        rings, uvw = [], []
        for i in range(len(y)):
            zc, bz = p['side'] - (zf[i] + zb[i]) / 2, (zb[i] - zf[i]) / 2
            e = 2 / 2.4
            c, s = np.cos(t), np.sin(t)
            rings.append(np.stack([a[i] * np.sign(c) * np.abs(c) ** e, np.full(m, y[i]), zc + bz * np.sign(s) * np.abs(s) ** e], 1))
            uvw.append(np.stack([np.clip(s * 4 + 0.5, 0, 1), 0 * s, 1 - np.clip(s * 4 + 0.5, 0, 1)], 1))
        v, f = lathe(rings)
        # ombros: caem para os lados e arredondam na profundidade, em vez de terminar em quina
        high = np.clip((self.ys(318) - v[:, 1]) / (self.ys(318) - self.ys(275)), 0, 1)
        wide = np.clip((np.abs(v[:, 0]) - 26) / 40, 0, 1) ** 2
        zc = np.repeat([r[:, 2].mean() for r in rings], m)
        v[:, 2] = zc + (v[:, 2] - zc) * (1 - 0.42 * high * wide)
        v[:, 1] += 11 * high * wide
        # nas laterais a arte é lida um pouco para dentro do contorno
        q = v.copy()
        slope = 0 if 'curls' in p else 9 * np.clip((np.abs(q[:, 0]) - 19) / 4, 0, 1) + (26 if 'sleeve' in self.p else 15) * (np.clip(np.abs(q[:, 0]) - 24, 0, 28) / 28) ** 2      # o ombro cai para os lados
        q[:, 1] = np.maximum(q[:, 1], self.ys(265) + slope)             # acima disso a arte já é queixo ou cabelo
        q[:, 0] *= np.interp(v[:, 1], [self.ys(264), self.ys(274)], [0.75, 1])
        waist = (0.2, 318, 30) if 'curls' in p else (0.26, 330, 46)      # aqui a cintura é mais fina que a barra
        q[:, 0] *= 0.94 - waist[0] * np.exp(-(((q[:, 1] - self.ys(waist[1])) / waist[2]) ** 2))
        # na altura da axila a arte já é a dobra da manga: o lado da camiseta lê só o pano liso
        lim = np.interp(q[:, 1], [self.ys(y) for y in (270, 288, 300, 330, 365)], [70, 44, 36, 40, 75])
        q[:, 0] = np.clip(q[:, 0], -lim, lim)
        front, _, back = self.uvs(q)
        w = np.concatenate(uvw)
        t = np.clip((np.abs(v[:, 0]) / np.repeat(a, m) - p.get('collar', 0.52)) / 0.2, 0, 1) * np.clip((v[:, 1] - self.ys(269)) / 6, 0, 1) * np.clip((self.ys(398) - v[:, 1]) / 8, 0, 1)
        t = t[:, None] * t[:, None] * (3 - 2 * t[:, None])
        w = w * (1 - t) + np.array([0, 1.0, 0]) * t
        kind = np.where(v[:, 1] > self.ys(268), CLOTH, SKIN)
        return self.part(v, f, w, (front, self.fabric(v[:, 2] * 1.1, v[:, 1]), back), kind=kind)


    # ---------- braços e pernas ----------
    def limb(self, rows, path, m=16, dense=True):
        """Tubo que segue `path` (centro, para fora, para a frente da arte) com a cor lida em `rows`."""
        hem = self.p.get('sleeve') and not dense and rows[6][1]
        rows = np.array(rows, float)
        fine = [rows[0]]
        for a, b in zip(rows[:-1], rows[1:]):
            k = max(1, int(np.hypot(*(b - a)[:2]) // 5))
            fine += [a + (b - a) * (i + 1) / k for i in range(k)]
        rows = np.array(fine)
        d = np.gradient(nd.gaussian_filter1d(rows[:, :2], 2, axis=0, mode='nearest'), axis=0)
        d /= np.maximum(np.linalg.norm(d, axis=1), 1e-6)[:, None]
        out2 = np.stack([d[:, 1], -d[:, 0]], 1)
        along = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(rows[:, :2], axis=0).T))])
        t = np.arange(m) / m * 2 * np.pi
        c, s = np.cos(t), np.sin(t)
        rings, art, w = [], [], []
        near = rows[np.argmax(rows[:, 1] >= 303 + self.p['arm'][0][1] - 277)][:2]
        for i, r in enumerate(rows):
            centre, ox, oy = path(along[i])
            rings.append(centre + np.outer(c * r[2], ox) + np.outer(s * r[3], oy))
            here, half = r[:2], r[2]
            if not dense and r[1] < 303 + self.p['arm'][0][1] - 277:
                here, half = near, 19.0
            e = here + np.outer(c * half * 0.86, out2[i])
            sleeve = hem and r[1] < hem + 16
            if sleeve:                                 # cabelo por cima da manga na folha: lê só a faixa livre
                move, wide = self.p['sleeve']
                e = here + np.outer(c * half * wide + move, out2[i])
                e[:, 1] = np.maximum(e[:, 1], self.ys(281))
            art.append(np.stack([e[:, 0] - self.p['front'], e[:, 1], 0 * s], 1))
            f = np.clip(s * 1.6 + 0.62, 0, 1) if not sleeve else np.ones(m)
            w.append(np.stack([f, 0 * s, 1 - f], 1))
        v, f = lathe(rings)
        uv, w = self.uvs(np.concatenate(art)), np.concatenate(w)
        ring = np.repeat(np.arange(len(rows)), m)
        kind = np.where(np.concatenate(art)[:, 1] < self.p['leg'][7][1] + 2, CLOTH, SKIN) if dense else CLOTH
        if not dense:                                  # a manga é do mesmo pano do peito; só a barra vem da arte da manga
            flat = self.fabric(np.tile(t, len(rows)) * 21, self.ys(306) + along[ring])
            k = np.clip((along[ring] - along[-1] + 13) / 4, 0, 1)[:, None] if not hem else 0 * w[:, :1]
            uv = (uv[0], flat, uv[2])
            w = w * k + np.array([0, 1.0, 0]) * (1 - k)
        return self.part(v, f, w, uv, kind=kind)

    def arm(self):
        """Braço esticado em +Z (y para baixo, em px), com a mão fechada no aro do volante em z = 1."""
        rows = self.p['arm']
        a = np.array(rows, float)
        al = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(a[:, :2], axis=0).T))])
        palm = al[self.p['palm'] + 2]
        X, up = np.array([1.0, 0, 0]), np.array([0, -1.0, 0])
        rim, wrist = 11.4, palm - 25

        def centre(s):
            k = np.clip(np.asarray(s, float) / wrist, 0, 1)
            t = np.clip((k - 0.35) / 0.65, 0, 1)
            return np.stack([5 * np.sin(np.pi * k) + 17 * t * t * (3 - 2 * t), 9 * np.sin(np.pi * k) ** 1.5 + 3 * t, np.asarray(s, float)], -1)

        # manga: termina em barra dobrada, com o avesso escuro
        hem = al[6]
        sleeve = [*rows[:7], (*a[6][:2], a[6][2] - 2, a[6][3] - 2), (*a[6][:2], 17, 17)]
        cloth = self.limb(sleeve, lambda s: (centre(s), X, up), 18, dense=False)
        z, r = cloth['v'][:, 2], np.hypot(cloth['v'][:, 0] - centre(cloth['v'][:, 2])[:, 0], cloth['v'][:, 1] + centre(cloth['v'][:, 2])[:, 1])
        cloth['shade'] = np.where((z > hem - 1) & (r < 21), 0.25, np.clip(0.8 + z / 60, 0, 1))
        cloth['v'][:, 0] -= 9 * np.clip(1 - z / 14, 0, 1)

        # pele: antebraço, palma, quatro dedos em volta do aro e polegar, tudo uma superfície só
        st, lo = 1.6, np.array([-34.0, -44.0, hem - 12])
        n = np.ceil((np.array([52.0, 44.0, palm + 34]) - lo) / st).astype(int)
        P = np.stack(np.meshgrid(*[lo[i] + st * np.arange(n[i]) for i in range(3)], indexing='ij'), 3)

        def rod(path, radius):
            out = np.full(P.shape[:3], 1e3)
            for (p, q), (a0, a1) in zip(zip(path[:-1], path[1:]), zip(radius[:-1], radius[1:])):
                d = q - p
                t = np.clip(((P - p) @ d) / max(1e-6, d @ d), 0, 1)
                out = np.minimum(out, np.linalg.norm(P - p - t[..., None] * d, axis=3) - (a0 + (a1 - a0) * t))
            return out

        def blend(f, g, k):
            h = np.clip(0.5 + 0.5 * (g - f) / k, 0, 1)
            return g * (1 - h) + f * h - k * h * (1 - h)

        s = np.linspace(hem - 8, wrist, 9)
        width = np.interp(s, al, (a[:, 2] + a[:, 3]) / 2)
        width[-1] = 12.5
        f = rod(list(centre(s)), np.minimum(width, 19.5))
        grip = np.array([0, 0, palm])
        along = np.array([-0.10, -0.72, 0.69])         # direção do aro na altura da mão
        along /= np.linalg.norm(along)
        out = X - along * (X @ along)
        out /= np.linalg.norm(out)
        ahead = np.cross(out, along)
        ahead *= np.sign(ahead[2])
        at = lambda ang, rad, t: grip + (out * np.cos(ang) + ahead * np.sin(ang)) * rad + along * t
        palm_f = rod([at(-0.35, rim + 8, -8), at(-0.35, rim + 8, 8)], [10.5, 10.5])
        f = blend(f, blend(palm_f, rod([centre(wrist), at(-0.2, rim + 8, -3)], [12.5, 10.5]), 6), 5)
        hand = f
        fingers = None
        for i, t in enumerate((-12.6, -4.2, 4.2, 12.2)):
            r = (4.9, 5.3, 5.3, 4.8)[i]
            last = (2.75, 2.95, 2.95, 2.7)[i]
            path = [at(g, rim + r * 0.8, t * (1.04 if g > 0.6 else 0.86)) for g in np.linspace(0.05, last, 9)]
            one = rod(path, [r + 1.2, *[r] * 7, r * 0.92])
            fingers = one if fingers is None else blend(fingers, one, 0.9)
        hand = blend(hand, fingers, 3.2)
        thumb = rod([at(-0.7, rim + 7, 7), at(-1.35, rim + 6, 15), at(-1.75, rim + 5, 24)], [6.6, 5.9, 5.2])
        f = blend(hand, thumb, 3.0)
        v, t, _ = mesh(f, lo, st, 2300)
        sample = lambda q: nd.map_coordinates(f, ((q - lo) / st).T, order=1, mode='nearest')
        nv = normals(v, t)
        if (sample(v + nv) < sample(v - nv)).mean() > 0.5:
            nv = -nv
        hid = sum(np.clip((d - sample(v + nv * d)) / d, 0, 1) for d in (3, 6, 10)) / 3
        shade = 1 - 0.8 * np.clip(hid * 1.6 - 0.12, 0, 1)
        shade *= np.clip((v[:, 2] - hem + 5) / 13, 0.35, 1)       # sombra da manga no braço
        # cor da pele da folha, sem os dedos pintados: a mão repete o trecho do pulso
        z = np.clip(v[:, 2], wrist - 32 if 'sleeve' in self.p else hem + 5, wrist - 20)
        d = np.gradient(a[:, :2], axis=0)
        d /= np.linalg.norm(d, axis=1)[:, None]
        px = lambda col: np.interp(z, al, col)
        side = np.clip((v[:, 0] - centre(v[:, 2])[:, 0]) / 20, -0.8, 0.8) * np.where(v[:, 2] > wrist - 6, 0.45, 1) * px(a[:, 2])
        e = np.stack([px(a[:, 0]) + px(d[:, 1]) * side - self.p['front'], px(a[:, 1]) - px(d[:, 0]) * side, 0 * z], 1)
        skin = self.part(v, t, np.tile([1.0, 0, 0], (len(v), 1)), self.uvs(e), shade=shade)
        q = self.join([cloth, skin])
        q['v'] = q['v'] * S
        q['v'][:, 2] /= palm * S
        print('braço', round(palm * S, 3), 'm')
        return q

    def shoulder(self):
        x, y = self.p['arm'][0][:2]
        return [round((x - self.p['front']) * S, 4), round(SEAT[1] + (self.seat - y - 9) * S, 4), AXIS_Z + self.p['shoulder_z'] * S]

    def leg(self, side):
        hip, knee, foot = np.array([side * 34, self.seat + 4, 22.0]), np.array([side * 45, self.seat - 6, 128.0]), np.array([side * 45, self.seat + 46, 150.0])
        n1 = np.linalg.norm(knee - hip)

        def path(s):
            s = s * (n1 + 10) / 66                     # a bermuda cobre a coxa até o joelho
            k = np.clip((s - n1 + 14) / 28, 0, 1)
            a, b = (knee - hip) / n1, (foot - knee) / np.linalg.norm(foot - knee)
            d = a * (1 - k) + b * k
            d /= np.linalg.norm(d)
            c = hip + a * min(s, n1) + b * max(0, s - n1)
            X = np.array([1.0, 0, 0])
            o = np.cross(d, X)
            return c, X * side, o if o[1] < 0 else -o

        return self.limb(self.p['leg'], path, 18)


def lathe(rings):
    m, f = len(rings[0]), []
    for i in range(len(rings) - 1):
        for j in range(m):
            a, b, c, d = i * m + j, i * m + (j + 1) % m, (i + 1) * m + j, (i + 1) * m + (j + 1) % m
            f += [(a, b, c), (b, d, c)]
    return np.concatenate(rings), np.array(f)


def place(part, seat=SEAT[0], scale=S):
    """Pixels da folha → metros no kart, com o quadril no assento."""
    v = part['v'] * scale
    v[:, 1] += SEAT[1] + seat * scale
    v[:, 2] += AXIS_Z
    part['v'] = v
    return part


def write(path, parts, meta):
    head, blob = {**meta, 'parts': {}}, b''
    for name, q in parts.items():
        lo, hi = q['v'].min(0), q['v'].max(0)
        pos = np.round((q['v'] - lo) / (hi - lo) * 65535).astype('<u2')
        nor = np.round(np.clip(q['n'], -1, 1) * 127).astype('i1')
        uv = np.round(np.clip(np.concatenate(q['uv'], 1), 0, 1) * 65535).astype('<u2')
        w = np.round(np.concatenate([q['w'], q['laugh'][:, None]], 1) * 255).astype('u1')
        n = len(pos)
        assert n < 65536
        head['parts'][name] = {'n': n, 'i': int(q['f'].size), 'at': len(blob), 'min': lo.round(5).tolist(), 'size': (hi - lo).round(5).tolist()}
        nor = np.concatenate([nor, np.round(np.clip(q['shade'], 0, 1) * 127).astype('i1')[:, None]], 1)
        chunk = np.concatenate([pos, q['kind'][:, None].astype('<u2')], 1).tobytes() + uv.tobytes() + nor.tobytes() + w.tobytes() + q['f'].astype('<u2').tobytes()
        blob += chunk + b'\0' * (-len(chunk) % 4)
    j = json.dumps(head, separators=(',', ':')).encode()
    j += b' ' * (-len(j) % 4)
    path.write_bytes(struct.pack('<I', len(j)) + j + blob)
    print(path.name, path.stat().st_size // 1024, 'KB', {k: (v['n'], v['i'] // 3) for k, v in head['parts'].items()})


def main():
    name, folder = sys.argv[1], sys.argv[2]
    pilot = Pilot(name, folder)
    out = ROOT / 'public' / 'pilots'
    out.mkdir(parents=True, exist_ok=True)
    head = pilot.head(13000)
    body = pilot.join([pilot.torso(), pilot.leg(1), pilot.leg(-1)])
    head, body = place(pilot.soft_shadow(head, 0.85), pilot.seat), place(pilot.soft_shadow(body, 0.85), pilot.seat)
    neck = [0, SEAT[1] + (pilot.seat - pilot.ys(262) + 10) * S, AXIS_Z]
    head['v'] -= neck
    parts = {'head': head, 'body': body, 'arm': pilot.join([pilot.arm()])}
    write(out / f'{name}.bin', parts, {'neck': neck, 'shoulder': pilot.shoulder(), 'face': pilot.meta})
    # a inteira só é usada no piloto escolhido; os rivais ficam com a menor
    w, h = pilot.atlas.size
    pilot.atlas.save(out / f'{name}-hd.webp', quality=86, method=6)
    pilot.atlas.resize((round(w * 0.6), round(h * 0.6)), Image.LANCZOS).save(out / f'{name}.webp', quality=86, method=6)
    print('texturas', *((out / f'{name}{k}.webp').stat().st_size // 1024 for k in ('-hd', '')), 'KB')


if __name__ == '__main__':
    main()
