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
from PIL import Image
from scipy import ndimage as nd
from scipy.optimize import minimize
from skimage import measure

ROOT = Path(__file__).resolve().parent.parent
BG = np.array([236, 224, 219])

PILOTS = {
    'raul': {
        'sheet': 'Raul-character-sheet-3D-v1.png',
        'front': 257, 'back': 1292, 'side': 965,      # eixo de cada vista (px)
        'crop': {'front': (90, 424), 'back': (1125, 1459), 'side': (836, 1096)},
        'rows': (8, 560), 'head_rows': (8, 285),
        'laugh': (330, 632, 664, 960),                 # recorte da cara rindo
        # contorno do rosto sem orelhas: y, meia largura, frente do perfil (px)
        'face': [(88, 40, 885), (100, 58, 870), (125, 67, 861), (150, 71, 859), (180, 72, 859), (205, 71, 857),
                 (225, 67, 856), (240, 57, 860), (250, 44, 868), (258, 25, 884), (262, 6, 905)],
        'face_z': 948,
        'nose': (0, 204, 855, 13, 10, 13),
        'ear': (83, 213, 953, 20, 26, 18),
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
        'torso': [(236, 24, 915, 966), (258, 25, 913, 966), (266, 31, 912, 968), (271, 47, 910, 970), (278, 60, 906, 973),
                  (292, 66, 899, 977), (315, 64, 890, 981), (350, 62, 880, 985), (380, 65, 873, 989), (400, 68, 872, 991),
                  (412, 68, 876, 990), (440, 70, 880, 990), (470, 72, 884, 988), (476, 60, 895, 975)],
    },
}
S = 0.0037            # metros por pixel
SEAT = (432, 0.60)    # a linha y da folha que fica na altura do assento
AXIS_Z = -0.27        # eixo do corpo no kart


def interp(rows, y):
    a = np.array(rows, float)
    return [np.interp(y, a[:, 0], a[:, i]) for i in range(1, a.shape[1])]


def smooth_rows(rows, y):
    return [nd.gaussian_filter1d(v, 2.0, mode='nearest') for v in interp(rows, y)]


def figure_mask(img):
    m = np.abs(img.astype(int) - BG).max(2) > 22
    return nd.binary_fill_holes(nd.binary_opening(m, iterations=1))


def skin_mask(img, mask):
    c = img.astype(int)
    m = (c[..., 0] > 200) & (c[..., 1] > 104) & (c[..., 2] > 55) & mask
    m = nd.binary_opening(m, iterations=3)
    m = nd.binary_fill_holes(nd.binary_closing(np.pad(m, 20), iterations=9))[20:-20, 20:-20] & mask
    lab, n = nd.label(m)
    return lab == 1 + np.argmax(nd.sum(m, lab, range(1, n + 1)))


def signed(m):
    return nd.distance_transform_edt(~m) - nd.distance_transform_edt(m)


def bleed(img, mask, erode):
    """Estica as cores da figura para fora do contorno, sem o halo claro da borda."""
    core = nd.binary_erosion(mask, iterations=erode)
    i = nd.distance_transform_edt(~core, return_distances=False, return_indices=True)
    out = img[i[0], i[1]].astype(float)
    soft = np.stack([nd.gaussian_filter(out[..., k], 1.5) for k in range(3)], 2)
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
        self.name = name
        p = self.p = PILOTS[name]
        self.sheet = np.asarray(Image.open(Path(folder) / p['sheet']).convert('RGB'))
        self.view, self.mask = {}, {}
        for k, (a, b) in p['crop'].items():
            y0, y1 = p['rows'] if k != 'side' else p['head_rows']
            self.view[k] = self.sheet[y0:y1, a:b]
            self.mask[k] = figure_mask(self.view[k])
        self.y0 = p['rows'][0]
        self.build_atlas()

    # ---------- textura ----------
    def solid(self, k):
        """Sem o fundo que aparece por dentro dos cachos do contorno."""
        c, m = self.view[k].astype(int), self.mask[k]
        head = np.arange(m.shape[0])[:, None] + self.y0 < 250
        skin = np.zeros_like(m) if k == 'back' else nd.binary_dilation(skin_mask(self.view[k], m), iterations=4)
        gap = head & ~skin & (c[..., 2] > 125) & (c[..., 1] > 150)
        return m & ~nd.binary_dilation(gap, iterations=1)

    def hair_uv(self, v):
        """Perto do contorno, lê a arte um pouco mais para dentro: o topo não estica a última fileira de cachos."""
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
        p, z = self.p, 1.6
        tiles = {k: bleed(self.view[k], self.solid(k), 4) for k in self.view}
        a, b, c, d = p['laugh']
        laugh = self.sheet[c:d, a:b]
        lm = figure_mask(laugh)
        # alinha a cara rindo com a da frente: escala e posição que melhor casam cabelo e testa
        hy = p['head_rows'][1] - self.y0
        w = self.view['front'].shape[1]
        grey = lambda im, m: nd.gaussian_filter(np.where(m, im.astype(float) @ [0.3, 0.6, 0.1], 225), 2.5)
        gf, gl = grey(self.view['front'], self.mask['front']), grey(laugh, lm)
        yy, xx = np.mgrid[0:hy:4, 0:w:4].astype(float)
        keep = yy + self.y0 < 150
        ref = gf[0:hy:4, 0:w:4][keep]
        cx, cy = p['front'] - p['crop']['front'][0], 130 - self.y0

        def cost(q):
            k, dx, dy = q
            v = nd.map_coordinates(gl, [(yy[keep] - cy) * k + dy, (xx[keep] - cx) * k + dx], order=1, mode='nearest')
            return ((v - ref) ** 2).mean()

        lx = np.where(lm[: hy // 2].any(0))[0].mean()
        ly = np.where(lm.any(1))[0][0]
        grid = [(k, lx + dx, ly + (130 - 19) * k + dy) for k in np.arange(0.9, 1.26, 0.03) for dx in range(-12, 13, 4) for dy in range(-12, 13, 4)]
        best = minimize(cost, min(grid, key=cost), method='Nelder-Mead').x
        print('risada: escala, x, y', best.round(3), 'erro', round(cost(best) ** 0.5, 1))
        yy, xx = np.mgrid[0:hy, 0:w].astype(float)
        sx, sy = (xx - cx) * best[0] + best[1], (yy - cy) * best[0] + best[2]
        lb = bleed(laugh, lm, 4)
        tiles['laugh'] = np.stack([nd.map_coordinates(lb[..., i].astype(float), [sy, sx], order=1, mode='nearest') for i in range(3)], 2).round().astype('uint8')
        W, H = 1600, 896
        atlas = Image.new('RGB', (W, H), (150, 90, 60))
        self.tile = {}
        pos = {'front': (0, 0), 'back': (536, 0), 'side': (1074, 0), 'laugh': (1074, 446)}
        for k, t in tiles.items():
            im = Image.fromarray(t)
            size = (round(im.width * z), round(im.height * z))
            atlas.paste(im.resize(size, Image.LANCZOS), pos[k])
            self.tile[k] = (pos[k][0], pos[k][1], z, W, H)
        self.atlas = atlas
        t, f = self.tile['laugh'], self.tile['front']
        self.laugh_shift = ((t[0] - f[0]) / W, (t[1] - f[1]) / H)

    def uv(self, view, h, y):
        x, yy, z, W, H = self.tile[view]
        y = y - self.y0
        return np.stack([(x + (h + 0.5) * z) / W, (yy + (y + 0.5) * z) / H], 1)

    def uvs(self, v):
        p, c = self.p, self.p['crop']
        front = self.uv('front', v[:, 0] + p['front'] - c['front'][0], v[:, 1])
        back = self.uv('back', p['back'] - v[:, 0] - c['back'][0], v[:, 1])
        side = self.uv('side', p['side'] - v[:, 2] - c['side'][0], np.minimum(v[:, 1], p['head_rows'][1] - 3))
        return front, side, back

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
        face = smin(face, egg(nx, ny, p['side'] - nz, *nr), 6)
        ex, ey, ez, *er = p['ear']
        for s in (-1, 1):
            face = smin(face, egg(s * ex, ey, p['side'] - ez, *er), 6)

        # cabelo: casco das duas silhuetas, menos a abertura do rosto
        def rows(mask, centre, y0, sign):
            m = nd.gaussian_filter(np.pad(mask, 30).astype(float), 7) > 0.5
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
        ok = ~np.isnan(fl) & ~np.isnan(sl)
        field = np.full(n, 60.0)
        inset = 5
        for j in np.where(ok)[0]:
            cx, ax = (fl[j] + fr[j]) / 2, max(2, (fr[j] - fl[j]) / 2 - inset)
            cz, az = (sl[j] + sr[j]) / 2, max(2, (sr[j] - sl[j]) / 2 - inset)
            field[:, j, :] = (np.hypot((X[:, j] - cx) / ax, (Z[:, j] - cz) / az) - 1) * min(ax, az)
        j = np.where(ok)[0]
        for i in range(n[1]):
            if not ok[i]:
                field[:, i, :] = np.maximum(field[:, j[0] if i < j[0] else j[-1], :], 0) + 1 + np.abs(i - (j[0] if i < j[0] else j[-1])) * st
        field = nd.gaussian_filter(field, 1.6)

        skin_f = skin_mask(self.view['front'][: hy - self.y0], cut('front'))
        skin_s = skin_mask(self.view['side'][: hy - self.y0], cut('side'))
        # completa a pele sombreada (queixo e orelhas) com as medidas do rosto
        yy, xx = np.mgrid[self.y0:hy, 0:skin_f.shape[1]]
        fx = np.abs(xx - (p['front'] - p['crop']['front'][0]))
        fa = np.interp(yy[:, 0], [r[0] for r in p['face']], [r[1] for r in p['face']])[:, None]
        chin = p['face'][-1][0]
        skin_f |= (fx < fa - 1) & (yy > 120) & (yy <= chin)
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
        hair = nd.gaussian_filter(hair, 0.7)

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
        w[:, 0] *= np.clip((hf_ - 1) / 6, 0.001, 1)
        w[:, 1] *= np.clip((hs_ - 3) / 8, 0.0001, 1)
        w /= w.sum(1)[:, None]
        hair_part = self.part(hv, hf, w, self.hair_uv(hv))

        fv, ff, fn = mesh(face, lo, st, faces - nh)
        # descarta o que o cabelo esconde
        hid = nd.map_coordinates(hair, ((fv - lo) / st).T, order=1, mode='nearest') < -7
        ff = ff[~hid[ff].all(1)]
        # nas orelhas, lê a arte um pouco para dentro, para não pegar o cabelo em volta
        e = fv.copy()
        at = np.stack([np.sign(fv[:, 0]) * ex, np.full(len(fv), ey), np.full(len(fv), p['side'] - ez)], 1)
        on = np.clip((np.abs(fv[:, 0]) - ex + 14) / 8, 0, 1)[:, None] * (np.abs(fv[:, 1:2] - ey) < er[1] + 4)
        e += (at - fv) * on * 0.16
        face_part = self.part(fv, ff, self.weights(fn, 0.3), self.uvs(e))
        # a risada só troca o miolo do rosto; orelhas e cabelo ficam
        x, y = np.abs(face_part['v'][:, 0]), -face_part['v'][:, 1]
        edge = np.interp(y, [r[0] for r in p['face']], [r[1] for r in p['face']])
        face_part['laugh'] = np.clip((edge - x) / 6, 0, 1) * np.clip((262 - y) / 6, 0, 1) * (face_part['v'][:, 2] > 0)
        return self.join([hair_part, face_part])

    @staticmethod
    def weights(n, bias, sharp=5):
        """Frente, lado e costas; `bias` favorece a frente (olhos e boca só vêm dela)."""
        w = np.stack([np.clip(n[:, 2] + bias, 0, None), np.abs(n[:, 0]) * 0.92, np.clip(-n[:, 2], 0, None)], 1) ** sharp
        return w / np.maximum(w.sum(1), 1e-9)[:, None]

    def part(self, v, f, w, uv=None):
        used = np.unique(f)
        re = np.zeros(len(v), int)
        re[used] = np.arange(len(used))
        v, f, w = v[used], re[f], w[used]
        n = normals(v, f)
        c = v.mean(0)
        a, b, d = (v[f[:, k]] - c for k in range(3))
        if (a * np.cross(b, d)).sum() < 0:             # volume negativo: faces viradas para dentro
            f, n = f[:, ::-1], -n
        uv = self.uvs(v) if uv is None else [u[used] for u in uv]
        # y da folha cresce para baixo: vira o eixo e o sentido das faces
        flip = np.array([1, -1, 1])
        return {'v': v * flip, 'n': n * flip, 'f': f[:, ::-1], 'w': w, 'uv': uv}

    @staticmethod
    def join(parts):
        for q in parts:
            q.setdefault('laugh', np.zeros(len(q['v'])))
        o, f = 0, []
        for q in parts:
            f.append(q['f'] + o)
            o += len(q['v'])
        out = {k: np.concatenate([q[k] for q in parts]) for k in ('v', 'n', 'w', 'laugh')}
        out['f'] = np.concatenate(f)
        out['uv'] = [np.concatenate([q['uv'][i] for q in parts]) for i in range(3)]
        return out

    # ---------- tronco ----------
    def torso(self):
        p = self.p
        y = np.concatenate([np.linspace(p['torso'][0][0], 285, 14), np.linspace(290, p['torso'][-1][0], 18)])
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
        # nas laterais a arte é lida um pouco para dentro do contorno
        q = v.copy()
        q[:, 0] *= 0.94 - 0.2 * np.exp(-(((q[:, 1] - 318) / 30) ** 2))
        return self.part(v, f, np.concatenate(uvw), self.uvs(q))


    # ---------- braços e pernas ----------
    def limb(self, rows, path, m=16):
        """Tubo que segue `path` (centro, para fora, para a frente da arte) com a cor lida em `rows`."""
        rows = np.array(rows, float)
        fine = [rows[0]]
        for a, b in zip(rows[:-1], rows[1:]):
            k = max(1, int(np.hypot(*(b - a)[:2]) // 5))
            fine += [a + (b - a) * (i + 1) / k for i in range(k)]
        rows = np.array(fine)
        d = np.gradient(nd.gaussian_filter1d(rows[:, :2], 2, axis=0, mode='nearest'), axis=0)
        d /= np.linalg.norm(d, axis=1)[:, None]
        out2 = np.stack([d[:, 1], -d[:, 0]], 1)
        along = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(rows[:, :2], axis=0).T))])
        t = np.arange(m) / m * 2 * np.pi
        c, s = np.cos(t), np.sin(t)
        rings, art, w = [], [], []
        for i, r in enumerate(rows):
            centre, ox, oy = path(along[i])
            rings.append(centre + np.outer(c * r[2], ox) + np.outer(s * r[3], oy))
            e = r[:2] + np.outer(c * r[2] * 0.86, out2[i])
            art.append(np.stack([e[:, 0] - self.p['front'], e[:, 1], 0 * s], 1))
            f = np.clip(s * 1.6 + 0.62, 0, 1)
            w.append(np.stack([f, 0 * s, 1 - f], 1))
        v, f = lathe(rings)
        q = self.part(v, f, np.concatenate(w), self.uvs(np.concatenate(art)))
        return q

    def arm(self):
        """Braço esticado em +Z (y para baixo, em px), com a mão fechada sobre o volante em z = 1."""
        a = np.array(self.p['arm'], float)
        al = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(a[:, :2], axis=0).T))])
        palm = al[self.p['palm'] + 2]
        X, up = np.array([1.0, 0, 0]), np.array([0, -1.0, 0])
        R = 13.0                                       # raio da curva dos dedos em volta do aro

        def path(s):
            if s <= palm:
                k = s / palm
                y = -R + 16 * np.sin(np.pi * k) ** 1.5
                return np.array([10 * np.sin(np.pi * k), y, s]), X, up
            th = min((s - palm) / R, 2.6)
            return np.array([0, -R * np.cos(th), palm + R * np.sin(th)]), X, np.array([0, -np.cos(th), np.sin(th)])

        def thumb(s):
            th = -s / 11
            return np.array([-13 - s * 0.1, -9 * np.cos(th), palm + 1 + 9 * np.sin(th)]), X, np.array([0, -np.cos(th), np.sin(th)])

        q = self.join([self.limb(a, path), self.limb(self.p['thumb'], thumb, 10)])
        q['v'] = q['v'] * S
        q['v'][:, 2] /= palm * S
        print('braço', round(palm * S, 3), 'm')
        return q

    def shoulder(self):
        x, y = self.p['arm'][0][:2]
        return [round((x - self.p['front']) * S, 4), round(SEAT[1] + (SEAT[0] - y - 9) * S, 4), AXIS_Z + self.p['shoulder_z'] * S]

    def leg(self, side):
        hip, knee, foot = np.array([side * 40, 440, 5.0]), np.array([side * 48, 424, 66.0]), np.array([side * 46, 480, 100.0])
        n1 = np.linalg.norm(knee - hip)

        def path(s):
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


def place(part, scale=S):
    """Pixels da folha → metros no kart, com o quadril no assento."""
    v = part['v'] * scale
    v[:, 1] += SEAT[1] + SEAT[0] * scale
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
        pad4 = lambda a: np.concatenate([a, np.zeros((n, 1), a.dtype)], 1)
        chunk = pad4(pos).tobytes() + uv.tobytes() + pad4(nor).tobytes() + w.tobytes() + q['f'].astype('<u2').tobytes()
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
    head = place(pilot.head(13000))
    neck = [0, SEAT[1] + (SEAT[0] - 252) * S, AXIS_Z]
    head['v'] -= neck
    parts = {'head': head, 'body': place(pilot.join([pilot.torso(), pilot.leg(1), pilot.leg(-1)])), 'arm': pilot.join([pilot.arm()])}
    write(out / f'{name}.bin', parts, {'neck': neck, 'laugh': pilot.laugh_shift, 'shoulder': pilot.shoulder()})
    pilot.atlas.save(out / f'{name}.webp', quality=90, method=6)
    print('textura', (out / f'{name}.webp').stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    main()
