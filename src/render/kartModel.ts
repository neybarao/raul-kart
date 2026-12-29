// KartBase: a mesma malha para os 8 karts. Só mudam cores, pintura do capô e emblema.
// Medidas em metros, tiradas da folha do kart do Raul (vistas de lado e de cima). A traseira e a altura do
// encosto seguem a tela de corrida (ui-03), que mostra a camisa do piloto. Frente = +Z, chão = y 0.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Driver } from '../data/drivers';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Builder, extrude, mat, rbox, sdfGeometry, smin, softEdges, squircle, starShape, surface, toyMaterial, tube } from './toy';

const TIRE = '#2b2829';
const DARK = '#393536';
const RIM = '#f3e2c4';
const CREAM = '#f6e6c8';
/** plástico fosco, com brilho largo e suave como na folha */
const SHINE = 0.5;

const WHEEL_R = 0.315;
/** centro da roda e largura do pneu: os de trás são mais largos */
const WHEELS: [number, number, number, number][] = [
  [0.69, WHEEL_R, 0.74, 0.33], [-0.69, WHEEL_R, 0.74, 0.33], [0.735, WHEEL_R, -0.8, 0.42], [-0.735, WHEEL_R, -0.8, 0.42],
];
export const STEERING = { y: 1.0, z: 0.33, tilt: 0.74, radius: 0.24 };

const box = (w: number, h: number, d: number, r: number, seg = 1) => new RoundedBoxGeometry(w, h, d, seg, r);

// geometrias compartilhadas entre os karts, criadas uma vez
const cache = new Map<string, THREE.BufferGeometry>();
function once(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = cache.get(key);
  if (!g) cache.set(key, (g = make()));
  return g;
}

/** Caixa macia, com `bend` para entortar os vértices antes de calcular as normais. */
const soft = (key: string, w: number, h: number, d: number, r: number, seg: number, bend?: (p: THREE.Vector3) => void) =>
  once(key, () => {
    const g = new RoundedBoxGeometry(w, h, d, seg, r);
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
    const m = mergeVertices(g, 1e-4);
    const p = m.getAttribute('position');
    const v = new THREE.Vector3();
    if (bend) for (let i = 0; i < p.count; i++) {
      bend(v.fromBufferAttribute(p, i));
      p.setXYZ(i, v.x, v.y, v.z);
    }
    m.computeVertexNormals();
    return m;
  });

const TAU = Math.PI * 2;

// Capô e tampa traseira: z, meia largura e altura do topo, da ponta para o meio do kart
type Station = [z: number, half: number, top: number];
const HOOD: Station[] = [
  [1.29, 0.37, 0.4], [1.24, 0.4, 0.51], [1.16, 0.41, 0.605], [1.06, 0.41, 0.685], [0.96, 0.4, 0.74], [0.86, 0.385, 0.78], [0.75, 0.36, 0.81], [0.65, 0.335, 0.825], [0.57, 0.32, 0.8],
];
const TRUNK: Station[] = [
  [-1.23, 0.42, 0.44], [-1.2, 0.44, 0.52], [-1.13, 0.45, 0.6], [-1.04, 0.45, 0.665], [-0.94, 0.45, 0.71], [-0.84, 0.44, 0.735], [-0.72, 0.42, 0.74],
];

const at = (rows: Station[], k: number, t: number): number => {
  const x = Math.min(0.9999, Math.max(0, t)) * (rows.length - 1);
  const i = Math.floor(x);
  const f = x - i;
  const p = (j: number) => rows[Math.min(rows.length - 1, Math.max(0, j))][k];
  return p(i) + 0.5 * f * (p(i + 1) - p(i - 1) + f * (2 * p(i - 1) - 5 * p(i) + 4 * p(i + 1) - p(i + 2) + f * (3 * (p(i) - p(i + 1)) + p(i + 2) - p(i - 1))));
};

/** Casca abaulada; o desenho do capô acompanha a largura e o comprimento da peça. */
function shellGeometry(key: string, rows: Station[], bottom: number): THREE.BufferGeometry {
  return once(key, () => {
    const NU = 22;
    const NV = 32;
    const cap = 0.06;
    const inner = (u: number) => Math.min(1, Math.max(0, (u - cap) / (1 - 2 * cap)));
    const g = surface(NU, NV, (u, v, o) => {
      const t = inner(u);
      const shut = u <= 0 || u >= 1 ? 0 : 1;
      const half = at(rows, 1, t);
      const top = at(rows, 2, t);
      const mid = bottom + (top - bottom) * 0.3;
      const c = squircle(Math.cos(v * TAU), 3);
      const s = squircle(Math.sin(v * TAU), 3);
      o.set(half * c * shut, mid + (s > 0 ? top - mid : mid - bottom) * s * shut, at(rows, 0, t));
    });
    const p = g.getAttribute('position');
    const uv = new Float32Array(p.count * 2);
    const way = Math.sign(rows[0][0]);
    for (let i = 0; i < p.count; i++) {
      const t = inner(Math.floor(i / NV) / NU);
      uv[i * 2] = 0.5 - way * (p.getX(i) / at(rows, 1, t)) * 0.46;
      uv[i * 2 + 1] = 0.02 + t * 0.96;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return g;
  });
}

/** Ponto e inclinação do topo da peça em `t`, para pousar o emblema. */
function perch(rows: Station[], t: number): { y: number; z: number; slope: number } {
  const e = 0.04;
  const dz = at(rows, 0, t + e) - at(rows, 0, t - e);
  const dy = at(rows, 2, t + e) - at(rows, 2, t - e);
  return { y: at(rows, 2, t), z: at(rows, 0, t), slope: Math.atan2(dy, Math.abs(dz)) };
}

/** Ponta arredondada de uma peça varrida: 0 na ponta, 1 no corpo. */
const tip = (u: number, k: number) => {
  const d = Math.min(1, Math.min(u, 1 - u) / k);
  return Math.sqrt(Math.max(0, 1 - (1 - d) * (1 - d)));
};
// mais anéis nas pontas, onde a curva fecha
const dense = (u: number) => u - Math.sin(u * TAU) / TAU * 0.75;

/** Para-lama: arco grosso em volta da roda, de `from` a `to` (0 = topo, positivo = frente). */
const fender = (key: string, half: number, from: number, to: number) =>
  once(key, () =>
    surface(26, 18, (u0, v, o) => {
      const u = dense(u0);
      const a = from + (to - from) * u;
      const s = tip(u, 0.09);
      const r = 0.4 + 0.055 * s * squircle(Math.sin(v * TAU), 2.6);
      o.set(half * s ** 0.7 * squircle(Math.cos(v * TAU), 3), Math.cos(a) * r, Math.sin(a) * r);
    }),
  );

const bumperGeo = (key: string, half: number, h: number, d: number, bend: number) =>
  once(key, () =>
    surface(26, 18, (u0, v, o) => {
      const u = dense(u0);
      const x = (u * 2 - 1) * half;
      const s = tip(u, 0.1);
      const c = squircle(Math.cos(v * TAU), 3) * d * s ** 0.8;
      o.set(x, squircle(Math.sin(v * TAU), 3) * h * s ** 0.6, c - bend * x * x);
    }),
  );

const lean = (y: number) => (y - 0.6) * 0.24;
const seatShell = () =>
  once('seat', () =>
    sdfGeometry(
      (x, y, z) => {
        // encosto inclinado e base, com o miolo escavado
        const back = rbox(x, y - 0.74, z + 0.53 + lean(y), 0.39 - Math.max(0, y - 0.72) * 0.2, 0.35, 0.07, 0.065);
        const base = rbox(x, y - 0.5, z + 0.24, 0.41, 0.11, 0.35, 0.09);
        const carve = rbox(x, y - 0.8, z + 0.36 + lean(y), 0.315, 0.22, 0.13, 0.06);
        return Math.max(smin(back, base, 0.08), -carve);
      },
      [-0.48, 0.34, -0.86], [0.48, 1.16, 0.2], 0.05,
    ),
  );

// borda do banco: sai da frente do assento, sobe pelas laterais e contorna o encosto
const RIM_HALF: [number, number, number][] = [
  [0.385, 0.6, 0.1], [0.405, 0.655, 0.0], [0.415, 0.69, -0.15], [0.415, 0.76, -0.32], [0.41, 0.87, -0.47], [0.39, 0.98, -0.575], [0.335, 1.07, -0.625], [0.22, 1.11, -0.645], [0, 1.12, -0.65],
];
const seatRim = () =>
  once('seatRim', () => {
    const all = [...RIM_HALF, ...RIM_HALF.slice(0, -1).reverse().map(([x, y, z]) => [-x, y, z] as [number, number, number])];
    const curve = new THREE.CatmullRomCurve3(all.map((p) => new THREE.Vector3(...p)));
    const t = new THREE.Vector3();
    const side = new THREE.Vector3();
    const up = new THREE.Vector3();
    const out = new THREE.Vector3();
    return surface(44, 12, (u0, v, o) => {
      const u = Math.min(0.99999, Math.max(0, u0));
      const k = tip(u0, 0.035);
      curve.getPointAt(u, o);
      curve.getTangentAt(u, t);
      out.set(0, 0.85, 0).sub(o).setZ(0).normalize().negate();
      side.crossVectors(t, out).normalize();
      up.crossVectors(side, t);
      o.addScaledVector(side, Math.cos(v * TAU) * 0.062 * k).addScaledVector(up, Math.sin(v * TAU) * 0.055 * k);
    });
  });

/** Lateral do banco: fecha o vão entre a borda e o assento. */
const seatWing = () =>
  once('seatWing', () => {
    const top = (z: number) => {
      let y = RIM_HALF[0][1];
      for (let i = 1; i < 6; i++) {
        const [, y1, z1] = RIM_HALF[i - 1];
        const [, y2, z2] = RIM_HALF[i];
        if (z <= z1) y = y1 + ((y2 - y1) * Math.min(1, (z1 - z) / (z1 - z2)));
      }
      return y;
    };
    return surface(18, 14, (u, v, o) => {
      const z = 0.1 - u * 0.68;
      const k = tip(u, 0.06);
      const mid = (0.45 + top(z)) / 2;
      o.set(squircle(Math.cos(v * TAU), 4) * 0.045 * k, mid + squircle(Math.sin(v * TAU), 5) * (top(z) - mid) * (0.3 + 0.7 * k), z);
    });
  });

function wheelGeometry(): THREE.BufferGeometry {
  return once('wheel', () => {
    const b = new Builder();
    // pneu de largura 1 (a roda é escalada em X), com sulcos rasos em volta e na largura
    const BLOCKS = 13;
    const cuts = [-0.17, 0.17];
    const groove = (x: number, a: number) => {
      const ring = Math.min(...cuts.map((c) => Math.abs(x - c))) * 0.4;
      const k = (a / TAU) * BLOCKS;
      const across = (Math.abs(k - Math.round(k)) / BLOCKS) * TAU * WHEEL_R;
      return Math.max(0, 1 - Math.min(ring, across) / 0.014) * (Math.abs(x) < 0.44 ? 1 : 0);
    };
    const outline = [
      [-0.3, 0.17], [-0.45, 0.195], [-0.5, 0.245], [-0.475, 0.285], [-0.4, 0.305], [-0.19, 0.315], [-0.17, 0.315], [-0.15, 0.315],
      [0.15, 0.315], [0.17, 0.315], [0.19, 0.315], [0.4, 0.305], [0.475, 0.285], [0.5, 0.245], [0.45, 0.195], [0.3, 0.17],
    ];
    const NA = BLOCKS * 4;
    const tire = surface(outline.length - 1, NA, (u, v, o) => {
      const [x, r0] = outline[Math.round(u * (outline.length - 1))];
      // os anéis ficam juntos dos sulcos, para o corte sair fino
      const q = v * BLOCKS;
      const f = q - Math.floor(q + 1e-6);
      const a = ((Math.floor(q + 1e-6) + [0, 0.1, 0.5, 0.9][Math.round(f * 4) % 4]) / BLOCKS) * TAU;
      const r = r0 - 0.007 * groove(x, a) * (r0 > 0.29 ? 1 : 0);
      o.set(x, Math.cos(a) * r, Math.sin(a) * r);
    });
    const base = new THREE.Color(TIRE);
    const deep = new THREE.Color('#171516');
    b.add(tire, (p, _n, out) => out.copy(base).lerp(deep, groove(p.x, Math.atan2(p.z, p.y) + TAU) * 0.75), 0.78);
    const rim = [[0.0, 0.0], [0.045, -0.002], [0.075, -0.02], [0.1, -0.075], [0.13, -0.085], [0.14, -0.02], [0.152, 0.02], [0.175, 0.026], [0.192, 0.0], [0.195, -0.06]].map(
      ([r, y]) => new THREE.Vector2(r, y),
    );
    for (const s of [1, -1]) b.add(new THREE.LatheGeometry([...rim].reverse(), 18), (p, _n, out) => out.set(p.y < -0.05 && Math.hypot(p.x, p.z) < 0.16 ? '#cdb591' : RIM), 0.5, mat(s * 0.47, 0, 0, 0, 0, -s * Math.PI / 2, 1, 2.4, 1));
    return b.build();
  });
}

function hoodTexture(d: Driver): THREE.CanvasTexture {
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d')!;
  const k = d.kart;
  const half = (y: number) => 170 - y * 0.01; // meia-largura do painel central
  const band = (extra: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(S / 2 - half(0) - extra, 0);
    g.lineTo(S / 2 + half(0) + extra, 0);
    g.lineTo(S / 2 + half(S) + extra, S);
    g.lineTo(S / 2 - half(S) - extra, S);
    g.fill();
  };
  g.fillStyle = k.main;
  g.fillRect(0, 0, S, S);
  if (d.emblem === 'star' || d.emblem === 'leaf' || d.emblem === 'paw') {
    band(26, k.stripe);
    band(0, k.hood);
  } else if (d.emblem === 'sun') {
    g.save();
    g.translate(S / 2, 250);
    for (let i = 0; i < 16; i++) {
      g.rotate(Math.PI / 8);
      g.fillStyle = '#fff1c4';
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(-38, -420);
      g.lineTo(38, -420);
      g.fill();
    }
    g.restore();
  } else if (d.emblem === 'glasses') {
    g.fillStyle = k.stripe;
    g.fillRect(0, 0, 110, S);
    g.fillRect(S - 110, 0, 110, S);
    g.fillStyle = '#fdf0d8';
    for (const x of [170, 236, 302]) g.fillRect(x - 16, 0, 40, S);
  } else if (d.emblem === 'flower') {
    g.fillStyle = k.hood;
    g.beginPath();
    g.ellipse(S / 2, 250, 160, 235, 0, 0, 7);
    g.fill();
  } else if (d.emblem === 'heart') {
    const wave = (off: number, color: string) => {
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(0, S);
      g.lineTo(0, 330 + off);
      g.bezierCurveTo(150, 250 + off, 240, 470 + off, S, 300 + off);
      g.lineTo(S, S);
      g.fill();
    };
    g.save();
    g.translate(0, S);
    g.scale(1, -1);
    wave(0, '#fbe3cf');
    wave(48, k.stripe);
    g.restore();
  } else if (d.emblem === 'bolt') {
    g.strokeStyle = '#fdf6e6';
    g.lineWidth = 30;
    for (const x of [330, 392]) {
      g.beginPath();
      g.moveTo(x + 60, -10);
      g.lineTo(x - 130, S + 10);
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false;
  t.anisotropy = 4;
  return t;
}

/** Emblema em relevo, no plano XY, com cerca de 0.2 m. */
function addEmblem(b: Builder, d: Driver): void {
  const a = d.kart.accent === '#fbe9cb' ? d.kart.main : d.kart.accent;
  const dot = (x: number, y: number, r: number, color: string, z = 0) =>
    b.add(new THREE.SphereGeometry(r, 14, 8), color, 0.4, mat(x, y, z, 0, 0, 0, 1, 1, 0.35));
  switch (d.emblem) {
    case 'star':
      b.add(extrude(starShape(0.115), 0.02, 0.014), '#f9a01f', 0.4);
      break;
    case 'sun':
      dot(0, 0, 0.075, '#f79a1c');
      for (let i = 0; i < 8; i++) {
        const t = (i * Math.PI) / 4;
        b.add(new THREE.CapsuleGeometry(0.014, 0.04, 3, 6), '#f79a1c', 0.4, mat(Math.cos(t) * 0.12, Math.sin(t) * 0.12, 0, 0, 0, t - Math.PI / 2));
      }
      break;
    case 'glasses':
      for (const s of [-1, 1]) {
        b.add(new THREE.TorusGeometry(0.06, 0.016, 8, 20), '#1d3a63', 0.4, mat(s * 0.08, 0, 0));
        dot(s * 0.08, 0, 0.055, '#fdf3dd', -0.01);
      }
      break;
    case 'flower':
      for (let i = 0; i < 5; i++) dot(Math.cos((i * 2 * Math.PI) / 5 + 0.3) * 0.066, Math.sin((i * 2 * Math.PI) / 5 + 0.3) * 0.066, 0.048, a);
      dot(0, 0, 0.032, '#fdf3dd', 0.014);
      break;
    case 'leaf': {
      const s = new THREE.Shape();
      s.moveTo(0, -0.12);
      s.quadraticCurveTo(0.12, -0.02, 0, 0.13);
      s.quadraticCurveTo(-0.12, -0.02, 0, -0.12);
      b.add(extrude(s, 0.016, 0.012, 10), '#3d9a42', 0.45, mat(0, 0, 0, 0, 0, -0.35));
      break;
    }
    case 'heart': {
      const s = new THREE.Shape();
      s.moveTo(0, -0.1);
      s.bezierCurveTo(-0.16, 0.01, -0.09, 0.14, 0, 0.06);
      s.bezierCurveTo(0.09, 0.14, 0.16, 0.01, 0, -0.1);
      b.add(extrude(s, 0.018, 0.014, 10), '#a3264f', 0.4);
      break;
    }
    case 'bolt': {
      const s = new THREE.Shape([[0.03, 0.13], [-0.075, -0.02], [-0.01, -0.02], [-0.03, -0.13], [0.075, 0.03], [0.012, 0.03]].map(([x, y]) => new THREE.Vector2(x, y)));
      b.add(extrude(s, 0.016, 0.012), '#ffb01f', 0.4);
      break;
    }
    case 'paw':
      b.add(new THREE.SphereGeometry(0.06, 14, 8), '#f47c1c', 0.4, mat(0, -0.035, 0, 0, 0, 0, 1.15, 0.9, 0.35));
      for (const [x, y] of [[-0.075, 0.03], [-0.028, 0.07], [0.028, 0.07], [0.075, 0.03]]) dot(x, y, 0.028, '#f47c1c');
      break;
  }
}

export interface KartModel {
  root: THREE.Group;
  /** tudo que balança com a suspensão (carroceria, piloto) */
  body: THREE.Group;
  wheels: THREE.Mesh[];
  steering: THREE.Group;
}

export function createKart(d: Driver): KartModel {
  const k = d.kart;
  const b = new Builder();

  // assoalho, longarinas e eixos
  b.add(box(0.84, 0.08, 1.75, 0.03), DARK, 0.7, mat(0, 0.2, -0.03));
  for (const s of [-1, 1]) b.add(tube([[s * 0.28, 0.25, 0.7], [s * 0.46, 0.25, 0.42], [s * 0.47, 0.25, -0.5], [s * 0.3, 0.27, -0.8]], 0.05, 14, 8), DARK, 0.6);
  for (const z of [0.74, -0.8]) b.add(new THREE.CylinderGeometry(0.06, 0.06, 1.2, 12), DARK, 0.6, mat(0, WHEEL_R, z, 0, 0, Math.PI / 2));

  b.add(soft('dash', 0.6, 0.5, 0.05, 0.024, 2), k.main, SHINE, mat(0, 0.52, 0.56));

  // para-choques
  b.add(bumperGeo('bf', 0.56, 0.125, 0.095, 0.5), k.bumper, SHINE, mat(0, 0.27, 1.27));
  b.add(bumperGeo('br', 0.55, 0.14, 0.095, 0.3), k.bumper, SHINE, mat(0, 0.33, -1.24, 0, Math.PI, 0));

  // para-lamas: capas curtas sobre a metade de dentro dos pneus
  for (const s of [-1, 1]) {
    b.add(fender('ff', 0.125, -1.45, 1.1), k.main, SHINE, mat(s * 0.585, WHEEL_R - 0.02, 0.74));
    b.add(fender('fr', 0.15, -1.15, 1.4), k.main, SHINE, mat(s * 0.605, WHEEL_R - 0.02, -0.8));
  }

  // laterais: topo colorido e painel claro com faixa, mais baixos na frente
  const nose = (p: THREE.Vector3) => {
    const f = Math.max(0, p.z - 0.08);
    if (p.y > 0) p.y -= f * f * 1.1;
  };
  for (const s of [-1, 1]) {
    b.at(mat(s, 0, -0.045), () => {
      b.add(soft('podTop', 0.25, 0.3, 0.82, 0.09, 3, nose), k.main, SHINE, mat(-s * 0.4, 0.47, 0));
      b.add(soft('podSide', 0.24, 0.32, 0.78, 0.08, 3, nose), k.side, 0.5, mat(-s * 0.34, 0.35, 0));
      b.add(soft('podLine', 0.246, 0.055, 0.786, 0.02, 3), k.stripe, 0.5, mat(-s * 0.34, 0.285, 0));
    });
  }

  // banco: casca clara, miolo colorido na frente e atrás
  b.add(seatShell(), CREAM, 0.5);
  b.add(seatRim(), CREAM, 0.5);
  for (const x of [-0.395, 0.395]) b.add(seatWing(), CREAM, 0.5, mat(x, 0, 0));
  b.at(mat(0, 0.8, -0.505 - lean(0.8), -0.235, 0, 0), () => {
    for (let i = 0; i < 3; i++) b.add(soft('padBack', 0.6, 0.15, 0.11, 0.045, 3), k.seat, 0.55, mat(0, -0.145 + i * 0.146, 0.02));
    const rear = (p: THREE.Vector3) => (p.x *= 1 - Math.max(0, p.y) * 0.45);
    b.add(soft('seatRear', 0.66, 0.5, 0.06, 0.028, 3, rear), k.seat, 0.5, mat(0, -0.03, -0.088));
  });
  for (const x of [-0.195, 0, 0.195]) b.add(soft('padSeat', 0.2, 0.1, 0.5, 0.045, 3), k.seat, 0.55, mat(x, 0.6, -0.19));

  // motor de brinquedo entre o banco e a tampa traseira
  const taper = (p: THREE.Vector3) => (p.x *= 1 - (p.y + 0.2) * 0.32);
  b.add(soft('motor', 0.6, 0.42, 0.3, 0.09, 3, taper), DARK, 0.6, mat(0, 0.8, -0.8));
  for (let i = 0; i < 3; i++) b.add(new THREE.CapsuleGeometry(0.021, 0.27, 4, 10), k.accent, 0.45, mat(0, 0.79 + i * 0.066, -0.948, 0, 0, Math.PI / 2));
  for (const s of [-1, 1]) for (const y of [0.82, 0.89]) b.add(new THREE.CapsuleGeometry(0.018, 0.14, 4, 8), k.accent, 0.45, mat(s * (0.282 - (y - 0.8) * 0.1), y, -0.8, Math.PI / 2, 0, 0));

  // coluna do volante e emblemas sobre o capô e a tampa
  b.add(tube([[0, 0.7, 0.62], [0, STEERING.y - 0.02, STEERING.z + 0.02]], 0.058, 2, 12), DARK, 0.6);
  const front = perch(HOOD, 0.36);
  const rear = perch(TRUNK, 0.36);
  b.at(mat(0, front.y + 0.008, front.z, 0, 0, 0), () => b.at(mat(0, 0, 0, -Math.PI / 2 + front.slope, 0, 0), () => b.at(mat(0, 0, 0, 0, 0, Math.PI), () => addEmblem(b, d))));
  b.at(mat(0, rear.y + 0.008, rear.z, 0, Math.PI, 0), () => b.at(mat(0, 0, 0, -Math.PI / 2 + rear.slope, 0, 0, 1.1), () => addEmblem(b, d)));

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  body.add(b.mesh());

  const hoodMat = new THREE.MeshStandardMaterial({ map: hoodTexture(d), roughness: SHINE * 0.7, envMapIntensity: 1.3 });
  hoodMat.onBeforeCompile = (s) => softEdges(s);
  hoodMat.customProgramCacheKey = () => 'hood';
  for (const g of [shellGeometry('hood', HOOD, 0.22), shellGeometry('trunk', TRUNK, 0.24)]) {
    const m = new THREE.Mesh(g, hoodMat);
    m.castShadow = m.receiveShadow = true;
    body.add(m);
  }

  const sw = new Builder();
  sw.add(new THREE.TorusGeometry(STEERING.radius, 0.042, 12, 32), '#2f2b2c', 0.55);
  sw.add(new THREE.CylinderGeometry(0.075, 0.09, 0.085, 20), k.accent, 0.4, mat(0, 0, 0, Math.PI / 2));
  for (const a of [0, Math.PI, -Math.PI / 2]) sw.add(box(0.19, 0.055, 0.04, 0.018, 1), '#2f2b2c', 0.55, mat(Math.cos(a) * 0.145, Math.sin(a) * 0.145, 0, 0, 0, a));
  const steering = new THREE.Group();
  steering.position.set(0, STEERING.y, STEERING.z);
  steering.rotation.order = 'XYZ';
  steering.rotation.x = STEERING.tilt;
  steering.add(sw.mesh());
  body.add(steering);

  const wheels = WHEELS.map(([x, y, z, width]) => {
    const w = new THREE.Mesh(wheelGeometry(), toyMaterial());
    w.position.set(x, y, z);
    w.scale.x = width;
    w.rotation.order = 'YXZ';
    w.castShadow = true;
    w.receiveShadow = true;
    root.add(w);
    return w;
  });
  return { root, body, wheels, steering };
}
