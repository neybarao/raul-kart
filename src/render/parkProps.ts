// Peças do Parque das Cachoeiras. Como em props.ts: base em y = 0 e frente em +Z.
import * as THREE from 'three';
import { blade } from './beachProps';
import { box, YELLOW } from './props';
import { Builder, mat, rng, surface, tube, type Paint } from './toy';

export const POST = '#a8622f';
const PLANK = '#dba262';
const CLOTH = '#fbf1dd';
const CUSHION = '#cf2b28';

export type Detail = 'near' | 'far';

const sphere = (w = 14, h = 10) => new THREE.SphereGeometry(1, w, h);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const V2 = (list: number[][]) => list.map(([x, y]) => new THREE.Vector2(x, y));

/** Folha com nervura clara no meio, do verde escuro embaixo ao claro em cima. */
const leafPaint = (dark: string, mid: string, light: string, width: number): Paint => {
  const [d, m, l] = [dark, mid, light].map((c) => new THREE.Color(c));
  return (p, n, out) => out.copy(d).lerp(m, clamp01(n.y * 0.7 + 0.5)).lerp(l, clamp01(n.y) * (0.85 - 0.65 * clamp01(Math.abs(p.x) / width)));
};

// ---------- plantas ----------

export const PALM_TOP = 5.1;

/** Palmeira cheia: tronco laranja em gomos e folhas largas e caídas. */
export function palm(b: Builder, detail: Detail): void {
  const near = detail === 'near';
  const H = PALM_TOP;
  const rings = near ? 8 : 4;
  const lean = 0.9;
  const trunk = surface(near ? 24 : 4, near ? 10 : 5, (u, v, out) => {
    const f = (u * rings) % 1;
    const bulge = near ? 0.93 + 0.14 * Math.sin(Math.PI * Math.min(1, f * 1.06)) ** 0.6 : 1.02;
    const r = (0.54 - 0.18 * u ** 0.7 + 0.16 * (1 - u) ** 8) * bulge;
    out.set(Math.cos(v * 6.283) * r, u * H - 0.15, lean * u ** 1.8 + Math.sin(v * 6.283) * r);
  });
  const dark = new THREE.Color('#94501d');
  const warm = new THREE.Color('#dd8a3a');
  b.add(trunk, (p, _n, out) => {
    const f = (((p.y + 0.15) / H) * rings) % 1;
    out.copy(dark).lerp(warm, near ? 0.2 + 0.8 * Math.sin(Math.PI * clamp01(f)) ** 0.5 : 0.65).multiplyScalar(0.76 + 0.24 * clamp01(p.y / 1.6));
  }, 0.75);
  const nut: Paint = (_p, n, out) => out.set('#8a4a1c').lerp(new THREE.Color('#d08038'), clamp01(n.y * 0.5 + 0.6));
  for (const [x, y, z, r] of near ? [[0.45, -0.3, lean + 0.2, 0.42], [-0.4, -0.35, lean + 0.3, 0.45], [0.05, -0.3, lean - 0.4, 0.42]] : [[0, -0.3, lean + 0.15, 0.55]])
    b.add(sphere(near ? 11 : 6, near ? 7 : 4), nut, 0.7, mat(x, H + y, z, 0, 0, 0, r));
  const layers = [
    { count: near ? 7 : 6, from: 0.55, to: -1.6, length: 4.3, width: 1.16 },
    { count: near ? 5 : 3, from: 1.05, to: -0.95, length: 3.4, width: 1.0 },
  ];
  layers.forEach(({ count, from, to, length, width }, k) => {
    const g = blade({ length, width, from, to, fold: 0.5, lobes: near ? 5 : 0, rows: 4, sides: near ? 8 : 4 });
    const paint = leafPaint('#35861f', '#70bb2e', '#c2e650', width);
    for (let i = 0; i < count; i++) b.add(g, paint, 0.5, mat(0, H - 0.02 + k * 0.14, lean, 0, (i / count) * 6.283 + k * 0.5 + 0.2, 0, 1 - (i % 2) * 0.09));
  });
}

/** Moita de folhas largas e brilhantes. */
export function bush(b: Builder, detail: Detail, bright = false): void {
  const near = detail === 'near';
  const paint = bright ? leafPaint('#2f7d1f', '#62ad2a', '#b2da48', 0.45) : leafPaint('#1e6a28', '#37962f', '#86c840', 0.45);
  const low = blade({ length: 1.45, width: 0.44, from: 0.95, to: -0.55, fold: 0.3, lobes: 0, rows: near ? 6 : 3, sides: near ? 8 : 4 });
  const n = near ? 8 : 6;
  for (let i = 0; i < n; i++) b.add(low, paint, 0.45, mat(0, 0, 0, 0, (i / n) * 6.283, 0, 0.9 + (i % 3) * 0.12));
  if (!near) return;
  const high = blade({ length: 1.35, width: 0.38, from: 1.35, to: 0.25, fold: 0.3, lobes: 0, rows: 5, sides: 8 });
  for (let i = 0; i < 5; i++) b.add(high, paint, 0.45, mat(0, 0, 0, 0, i * 1.257 + 0.4, 0));
}

/** Hibisco: cinco pétalas redondas que se encostam e o miolo amarelo comprido. */
export function hibiscus(b: Builder, detail: Detail = 'near'): void {
  const near = detail === 'near';
  const g = surface(near ? 3 : 2, near ? 6 : 4, (u, v, out) => {
    const a = v * 6.283;
    const w = 0.25 * Math.sin(Math.PI * (0.07 + 0.74 * u)) ** 0.75;
    out.set(Math.cos(a) * w, 0.17 * u ** 1.6 + Math.sin(a) * 0.02 + 0.02 * Math.sin(u * 9) * Math.cos(a), 0.44 * u);
  });
  const flat = g.getAttribute('normal');
  for (let i = 0; i < flat.count; i++) flat.setXYZ(i, 0, 1, 0);
  const deep = new THREE.Color('#8d0f18');
  const red = new THREE.Color('#ee3a30');
  for (let i = 0; i < 5; i++) b.add(g, (p, _n, out) => out.copy(deep).lerp(red, clamp01(p.z * 4.2 + 0.05)), 0.6, mat(0, 0, 0, 0, i * 1.257, 0));
  if (!near) return;
  b.add(tube([[0, 0, 0], [0, 0.2, 0.03], [0, 0.36, 0.12]], 0.035, 2, 5), '#ffd23f', 0.5);
  for (const [x, y, z] of [[0, 0.38, 0.13], [0.05, 0.33, 0.1], [-0.05, 0.32, 0.12]]) b.add(sphere(5, 4), '#ffd23f', 0.5, mat(x, y, z, 0, 0, 0, 0.055));
}

const BLOOMS: [number, number, number, number, number][] = [[0.1, 0.98, 0.62, 0, 0.86], [-0.66, 0.8, 0.22, -0.9, 0.7], [0.72, 0.74, 0.1, 1.1, 0.74]];

export function hibiscusBush(b: Builder, detail: Detail): void {
  bush(b, detail);
  for (const [x, y, z, yaw, k] of BLOOMS) b.at(mat(x, detail === 'near' ? y : y * 0.72, z, 0, yaw, 0, k), () => b.at(mat(0, 0, 0, 0.8, 0, 0), () => hibiscus(b, detail)));
}

/** Copa redonda dos morros. */
export function shrub(b: Builder): void {
  const paint: Paint = (_p, n, out) => out.set('#23682a').lerp(new THREE.Color('#66ad35'), clamp01(n.y * 0.55 + 0.5));
  for (const [x, y, z, r] of [[0, 0.42, 0, 0.62], [0.52, 0.28, 0.12, 0.45], [-0.5, 0.3, -0.05, 0.48]]) b.add(sphere(9, 6), paint, 0.95, mat(x, y, z, 0, 0, 0, r, r * 0.9, r));
}

/** Pedra de rio, lisa e arredondada. */
export function stone(b: Builder, seed: number): void {
  const g = surface(9, 16, (u, v, out) => {
    const f = Math.PI * (u - 0.5);
    const a = v * 6.283;
    const k = 1 + 0.07 * Math.sin(a * 2 + seed) + 0.05 * Math.sin(a * 3 + seed * 2 + u * 3);
    out.set(Math.cos(a) * Math.cos(f) * k, Math.sin(f) * 0.76, Math.sin(a) * Math.cos(f) * k * 0.9);
  });
  const low = new THREE.Color('#5d4a43');
  const high = new THREE.Color('#bda394');
  b.add(g, (_p, n, out) => out.copy(low).lerp(high, clamp01(n.y * 0.6 + 0.45)), 0.75);
}

// ---------- madeira e palha ----------

/** Telhado de palha em camadas de gomos. `R` é o raio do beiral e `H` a altura até a ponta. */
export function thatch(b: Builder, R: number, H: number, detail: Detail = 'near'): void {
  const near = detail === 'near';
  const layers = near ? 4 : 2;
  const rise = (r: number) => H * (1 - (r / R) ** 0.86);
  const low = new THREE.Color('#a8651f');
  const mid = new THREE.Color('#dca045');
  const high = new THREE.Color('#ffd98a');
  for (let k = 0; k < layers; k++) {
    const r1 = (R * (k + 1)) / layers;
    const r0 = Math.max(0.02, r1 - (R / layers) * 1.5);
    const n = near ? 7 + k * 4 : 8;
    const phase = k * 0.7;
    const g = surface(near ? 5 : 2, n * (near ? 4 : 1), (u, v, out) => {
      const a = v * 6.283;
      const tongue = near ? Math.abs(Math.cos((a * n) / 2 + phase)) ** 0.55 : 1;
      const w = Math.min(1, u / 0.8);
      const r = r0 + (r1 - r0) * w - (1 - tongue) * R * 0.05 * w;
      const under = u > 0.81 ? 1 : 0;
      out.set(Math.cos(a) * (r - under * R * 0.05), rise(r) + R * (0.05 * w + 0.028 * tongue * w - w ** 6 * 0.03 - under * 0.08), Math.sin(a) * (r - under * R * 0.05));
    });
    const paint: Paint = (p, nrm, out) => {
      const r = Math.hypot(p.x, p.z);
      const w = clamp01((r - r0) / (r1 - r0));
      const straw = 0.5 + 0.5 * Math.sin(Math.atan2(p.z, p.x) * n * 1.7 + k);
      out.copy(low).lerp(mid, clamp01((w - 0.3) * 2.6)).lerp(high, clamp01((w - 0.3) * 0.95 * Math.max(0, nrm.y) + straw * 0.14));
      if (nrm.y < -0.1) out.multiplyScalar(0.6);
    };
    b.add(g, paint, 0.88);
  }
  b.add(sphere(near ? 12 : 6, near ? 8 : 4), '#e8b65a', 0.85, mat(0, H + 0.08, 0, 0, 0, 0, R * 0.11, R * 0.09, R * 0.11));
  b.add(new THREE.ConeGeometry(R * 0.86, H * 0.34, near ? 20 : 8, 1, true).toNonIndexed(), near ? '#8a5a26' : '#d39a42', 0.95, mat(0, H * 0.1, 0));
}

/** Tablado redondo de tábuas com a base em y = 0. */
function deck(b: Builder, R: number, y: number, detail: Detail): void {
  if (detail === 'far') {
    b.add(new THREE.CylinderGeometry(R, R, 0.3, 12), PLANK, 0.7, mat(0, y - 0.15, 0));
    return;
  }
  const n = Math.round(R * 2.6);
  const w = (R * 2) / n;
  const tone = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const x = -R + (i + 0.5) * w;
    const long = 2 * Math.sqrt(R * R - Math.min(R - 0.1, Math.abs(x) + w * 0.4) ** 2);
    b.add(box(w - 0.045, 0.16, long - 0.1, 0.05), tone.set(PLANK).multiplyScalar(0.9 + 0.055 * ((i * 7) % 4)), 0.65, mat(x, y - 0.08, 0));
  }
  b.add(new THREE.CylinderGeometry(R, R - 0.12, 0.34, 32, 1, true), '#c1813f', 0.7, mat(0, y - 0.21, 0));
  b.add(new THREE.CircleGeometry(R - 0.05, 24).rotateX(-Math.PI / 2), '#8a5426', 0.9, mat(0, y - 0.12, 0));
}

const post = (b: Builder, x: number, z: number, y0: number, y1: number, r = 0.16, sides = 9) =>
  b.add(new THREE.CylinderGeometry(r * 0.94, r, y1 - y0, sides), (p, _n, out) => out.set(POST).multiplyScalar(0.8 + 0.25 * clamp01(p.y / (y1 - y0) + 0.5)), 0.7, mat(x, (y0 + y1) / 2, z));

/** Cortina presa por uma faixa amarela; `side` é para onde ela abre. */
function curtain(b: Builder, height: number, side: number): void {
  const tie = 0.42;
  const g = surface(9, 18, (u, v, out) => {
    const a = v * 6.283;
    const w = u > tie ? 0.17 + 0.42 * ((u - tie) / (1 - tie)) ** 1.25 : 0.17 + 0.17 * ((tie - u) / tie) ** 0.8;
    const x = Math.cos(a) * w;
    out.set(side * w * 0.92 + x, u * height, Math.sin(a) * 0.1 + 0.055 * Math.sin((x / w) * 8));
  });
  const shade = new THREE.Color('#d9c3a0');
  b.add(g, (_p, n, out) => out.copy(shade).lerp(new THREE.Color(CLOTH), clamp01(0.55 + n.x * 0.35 + Math.abs(n.z) * 0.35)), 0.85);
  b.add(new THREE.TorusGeometry(0.17, 0.075, 7, 14).rotateX(Math.PI / 2), YELLOW, 0.45, mat(side * 0.16, tie * height, 0, 0, 0, 0, 1.1, 1.4, 0.95));
}

function sofa(b: Builder): void {
  b.add(box(2.5, 0.28, 1.15, 0.08), '#9a5a2a', 0.7, mat(0, 0.24, 0));
  b.add(box(2.4, 0.34, 1.1, 0.15), CLOTH, 0.8, mat(0, 0.52, 0.02));
  b.add(box(2.5, 0.85, 0.22, 0.08), '#9a5a2a', 0.7, mat(0, 0.75, -0.55));
  for (const s of [-1, 1]) b.add(box(1.1, 0.72, 0.32, 0.15), CUSHION, 0.75, mat(s * 0.58, 0.98, -0.3, -0.2, 0, s * 0.04));
}

export function flowerPot(b: Builder, detail: Detail = 'near'): void {
  b.add(new THREE.LatheGeometry(V2([[0, 0], [0.36, 0], [0.56, 0.3], [0.56, 0.6], [0.47, 0.72], [0.4, 0.68], [0, 0.64]]), detail === 'near' ? 18 : 8), '#f6ecd8', 0.55);
  b.at(mat(0, 0.55, 0, 0, 0, 0, 0.72), () => hibiscusBush(b, detail));
}

/** Bangalô de palha com cortinas e sofá, em cima do tablado. */
export function cabana(b: Builder, detail: Detail): void {
  const near = detail === 'near';
  const y = 0.55;
  const H = 3.05;
  const q = 1.75;
  deck(b, 3.35, y, detail);
  if (near) for (let i = 0; i < 6; i++) b.at(mat(Math.cos(i * 1.047 + 0.3) * 2.95, 0.05, Math.sin(i * 1.047 + 0.3) * 2.95, 0, i, 0, 0.42), () => stone(b, i));
  for (const x of [-1, 1]) for (const z of [-1, 1]) post(b, x * q, z * q, y - 0.1, y + H, 0.17, near ? 9 : 5);
  for (const s of [-1, 1]) {
    b.add(box(q * 2 + 0.7, 0.2, 0.2, 0.05), POST, 0.7, mat(0, y + H - 0.12, s * q));
    b.add(box(0.2, 0.2, q * 2 + 0.7, 0.05), POST, 0.7, mat(s * q, y + H - 0.12, 0));
  }
  b.at(mat(0, y + H - 0.32, 0), () => thatch(b, 3.35, 2.25, detail));
  if (near) {
    for (const x of [-1, 1]) for (const z of [-1, 1]) b.at(mat(x * (q - 0.1), y, z * q), () => curtain(b, H - 0.15, -x));
    for (const s of [-1, 1]) b.at(mat(s * q, y, s * 0.2, 0, Math.PI / 2, 0), () => curtain(b, H - 0.15, 1));
    b.at(mat(0, y, -0.75), () => sofa(b));
    // guarda-corpo nas laterais
    for (const s of [-1, 1]) {
      const at = (a: number): [number, number, number] => [Math.sin(a) * 3.1 * s, y + 0.72, Math.cos(a) * 3.1];
      b.add(tube([1.1, 1.5, 1.9, 2.3].map(at), 0.085, 8, 6), '#c1813f', 0.7);
      for (const a of [1.1, 1.7, 2.3]) post(b, at(a)[0], at(a)[2], y, y + 0.95, 0.12, 7);
    }
    b.at(mat(2.25, y, 1.55, 0, 0.6, 0, 0.9), () => flowerPot(b));
  } else {
    for (const x of [-1, 1]) b.add(box(0.6, H, 0.16, 0.05), CLOTH, 0.85, mat(x * (q - 0.45), y + H / 2, q));
    b.add(box(2.4, 0.9, 0.9, 0.1), CUSHION, 0.75, mat(0, y + 0.5, -0.8));
  }
}

/** Quiosque sobre a água: tablado grande em estacas, corda em volta e sofá no meio. */
export function gazebo(b: Builder): void {
  const y = 1.25;
  const R = 5.4;
  const H = 3.5;
  deck(b, R, y, 'near');
  b.add(new THREE.CylinderGeometry(R + 0.02, R - 0.1, 0.5, 40, 1, true), '#c98745', 0.7, mat(0, y - 0.3, 0));
  for (let i = 0; i < 8; i++) post(b, Math.cos(i * 0.785 + 0.4) * 4.6, Math.sin(i * 0.785 + 0.4) * 4.6, -2.4, y - 0.1, 0.36, 12);
  // parapeito de mourões e corda
  const n = 14;
  const at = (i: number): [number, number] => [Math.sin((i / n) * 6.283) * (R - 0.3), Math.cos((i / n) * 6.283) * (R - 0.3)];
  for (let i = 0; i < n; i++) {
    const [x, z] = at(i);
    b.add(new THREE.CapsuleGeometry(0.2, 0.95, 3, 9), '#cf8a45', 0.7, mat(x, y + 0.5, z));
    const [x1, z1] = at(i + 1);
    b.add(tube([0, 0.33, 0.66, 1].map((t): [number, number, number] => [x + (x1 - x) * t, y + 0.82 - Math.sin(Math.PI * t) * 0.22, z + (z1 - z) * t]), 0.075, 6, 6), '#ecd3a2', 0.8);
  }
  const q = 2.15;
  for (let i = 0; i < 6; i++) {
    const a = i * 1.047 + 0.52;
    const [x, z] = [Math.cos(a) * q * 1.2, Math.sin(a) * q * 1.2];
    post(b, x, z, y, y + H, 0.2, 10);
    b.at(mat(x * 0.97, y, z * 0.97, 0, Math.PI / 2 - a, 0), () => curtain(b, H - 0.1, i % 2 ? 1 : -1));
  }
  b.add(new THREE.TorusGeometry(q * 1.2, 0.13, 7, 24).rotateX(Math.PI / 2), POST, 0.7, mat(0, y + H - 0.1, 0));
  b.at(mat(0, y + H - 0.4, 0), () => thatch(b, 4.35, 2.9));
  for (const [yaw, d] of [[0, -1.0], [Math.PI, -1.0]]) b.at(mat(0, y, 0, 0, yaw, 0), () => b.at(mat(0, 0, d + 0.45), () => sofa(b)));
  for (const s of [-1, 1]) b.at(mat(s * 3.7, y, 1.2, 0, s, 0, 0.95), () => flowerPot(b));
}

/** Espreguiçadeira de madeira com colchão claro. */
export function sunbed(b: Builder): void {
  const frame = '#b87338';
  const slab = (length: number) => {
    b.add(box(1.16, 0.12, length, 0.04), frame, 0.7, mat(0, 0, length / 2));
    b.add(box(1.02, 0.24, length - 0.06, 0.1), CLOTH, 0.8, mat(0, 0.16, length / 2));
  };
  b.at(mat(0, 0.45, -0.3), () => slab(1.6));
  b.at(mat(0, 0.48, -0.25, 0, Math.PI, 0), () => b.at(mat(0, 0, 0, -0.85, 0, 0), () => slab(1.15)));
  for (const s of [-1, 1]) for (const z of [-0.25, 1.05]) b.add(box(0.13, 0.45, 0.13, 0.04), frame, 0.7, mat(s * 0.5, 0.22, z));
}

/** Bandeirinha com o mastro na origem, voando para +X. */
export function pennant(b: Builder): void {
  const g = surface(6, 8, (u, v, out) => {
    const a = v * 6.283;
    const w = 0.42 * (1 - u) ** 0.8 + 0.02;
    out.set(u * 1.6, Math.sin(a) * w + 0.06 * Math.sin(u * 5), Math.cos(a) * 0.05 + 0.14 * Math.sin(u * 5));
  });
  b.add(g, YELLOW, 0.5);
}

// ---------- torre com tobogãs ----------

/** Malha vista por dentro: faces e normais invertidas. */
function inner(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const idx = Array.from(g.index!.array);
  for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
  const out = g.clone();
  out.setIndex(idx);
  const n = out.getAttribute('normal');
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  return out;
}

/** Tobogã fechado, com anéis nas emendas e a boca aberta no fim. */
function pipe(b: Builder, points: [number, number, number][], r: number, color: string, rings: number): void {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(curve, 56, r, 16);
  b.add(g, color, 0.28);
  b.add(inner(new THREE.TubeGeometry(curve, 56, r * 0.88, 14)), new THREE.Color(color).multiplyScalar(0.55), 0.4);
  const ring = new THREE.TorusGeometry(r * 1.01, r * 0.075, 6, 18);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), curve.getTangentAt(t));
    b.add(i === rings ? new THREE.TorusGeometry(r * 0.97, r * 0.15, 9, 22) : ring, color, 0.28, m.compose(curve.getPointAt(t), q, one));
  }
}

/** Escorregador aberto, em calha. */
function chute(b: Builder, points: [number, number, number][], half: number, color: string): void {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  // seção: borda esquerda, fundo, borda direita e a volta por baixo
  const shape = [[-1, 0.62], [-0.84, 0.6], [-0.72, 0.14], [-0.35, 0.02], [0.35, 0.02], [0.72, 0.14], [0.84, 0.6], [1, 0.62], [1.02, 0.5], [0.86, -0.02], [0.4, -0.14], [-0.4, -0.14], [-0.86, -0.02], [-1.02, 0.5]];
  const g = surface(26, shape.length, (u, v, out) => {
    const p = curve.getPointAt(u);
    const t = curve.getTangentAt(u);
    const flat = Math.hypot(t.x, t.z) || 1;
    const [sx, sy] = shape[Math.round(v * shape.length) % shape.length];
    const k = sx * half;
    const up = sy * half;
    // `side` é horizontal; `up` fica perpendicular à descida
    out.set(p.x - (t.z / flat) * k - (t.x * t.y * up) / flat, p.y + flat * up, p.z + (t.x / flat) * k - (t.z * t.y * up) / flat);
  });
  b.add(g, color, 0.3);
}

export const TOWER_FLAGS: [number, number, number][] = [[0, 14.3, 0], [-4.4, 9.9, -1.4]];
/** Onde a água sai dos tobogãs, na posição local da torre: x, y, z, largura e giro. */
export const SPOUTS: [number, number, number, number, number][] = [[-6.6, 0.55, 8.6, 1.5, 0], [-0.2, 0.5, 8.3, 1.7, 0], [6.4, 0.55, 8.4, 1.5, 0]];

/** Torre de madeira com telhado de palha; os tobogãs descem para a piscina em +Z. */
export function slideTower(b: Builder): void {
  const y = 6.4;
  const q = 2.2;
  // estacas, travessas e escada de trás
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    post(b, x * q, z * q, -0.3, y + 3.9, 0.27, 11);
    b.add(new THREE.CylinderGeometry(0.42, 0.5, 0.5, 11), '#8a5a3a', 0.8, mat(x * q, 0.15, z * q));
  }
  for (const h of [2.2, 4.4]) for (const s of [-1, 1]) {
    b.add(box(q * 2, 0.24, 0.24, 0.06), POST, 0.7, mat(0, h, s * q));
    b.add(box(0.24, 0.24, q * 2, 0.06), POST, 0.7, mat(s * q, h, 0));
  }
  for (const s of [-1, 1]) b.add(tube([[s * q, 2.3, -q], [0, 3.3, -q], [-s * q, 4.3, -q]], 0.11, 2, 6), '#c1813f', 0.7);
  for (let i = 0; i < 11; i++) b.add(box(1.7, 0.16, 0.5, 0.05), PLANK, 0.7, mat(0, 0.4 + i * 0.58, -2.9 - (10 - i) * 0.42));
  for (const s of [-1, 1]) b.add(tube([[s * 0.95, 0.1, -7.4], [s * 0.95, 3.2, -5.1], [s * 0.95, 6.3, -2.8]], 0.14, 2, 7), POST, 0.7);
  // plataforma larga, com um ombro à esquerda para o tobogã amarelo
  const floor = (x: number, w: number, d: number) => {
    const n = Math.round(w / 0.55);
    for (let i = 0; i < n; i++) b.add(box(w / n - 0.04, 0.22, d, 0.05), new THREE.Color(PLANK).multiplyScalar(0.88 + (i % 3) * 0.06), 0.7, mat(x + ((i + 0.5) / n - 0.5) * w, y, 0));
    b.add(box(w + 0.1, 0.3, d - 0.15, 0.06), '#b0713a', 0.7, mat(x, y - 0.2, 0));
  };
  floor(0, 5.8, 5.6);
  floor(-4, 2.4, 3.6);
  for (const z of [-1.4, 1.4]) post(b, -4.7, z, -0.3, y + (z < 0 ? 2.6 : 1.1), 0.2, 9);
  const rail = (x0: number, z0: number, x1: number, z1: number) => {
    const n = Math.max(2, Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.55));
    b.add(tube([[x0, y + 1.1, z0], [(x0 + x1) / 2, y + 1.1, (z0 + z1) / 2], [x1, y + 1.1, z1]], 0.12, 2, 7), '#c98745', 0.7);
    for (let i = 0; i <= n; i++) b.add(new THREE.CylinderGeometry(0.075, 0.075, 1, 6), PLANK, 0.7, mat(x0 + ((x1 - x0) * i) / n, y + 0.55, z0 + ((z1 - z0) * i) / n));
  };
  rail(-2.8, 2.75, -1.1, 2.75);
  rail(1.1, 2.75, 2.8, 2.75);
  rail(2.8, -2.75, 2.8, -0.6);
  rail(-2.8, -2.75, -1, -2.75);
  rail(1, -2.75, 2.8, -2.75);
  rail(-5.1, -1.7, -2.8, -1.7);
  rail(-5.1, 1.7, -2.8, 1.7);
  b.at(mat(0, y + 3.65, 0), () => thatch(b, 4.3, 3.2));
  // mastros
  b.add(new THREE.CylinderGeometry(0.07, 0.1, 1.7, 7), POST, 0.6, mat(0, 13.9, 0));
  b.add(sphere(8, 6), YELLOW, 0.4, mat(0, 14.8, 0, 0, 0, 0, 0.17));

  pipe(b, [[-4.6, y + 1.0, 0], [-6.6, y + 0.7, 0.3], [-9.2, 5.6, 1.6], [-9.4, 4.7, 3.6], [-6.7, 3.9, 4.6], [-4.4, 3.2, 5.0], [-4.1, 2.5, 6.0], [-5.7, 1.75, 6.7], [-6.6, 1.3, 7.6], [-6.6, 1.15, 8.7]], 1.0, '#ffbd14', 13);
  pipe(b, [[2.6, y + 1.0, 0.6], [4.4, y + 0.8, 0.5], [7.0, 5.9, 1.2], [8.0, 5.1, 3.2], [6.4, 4.3, 4.9], [4.4, 3.6, 4.7], [3.6, 2.9, 5.0], [4.3, 2.1, 6.4], [5.9, 1.4, 7.2], [6.4, 1.15, 8.6]], 0.95, '#1e86e0', 13);
  chute(b, [[-0.2, y + 0.2, 2.4], [-0.2, y - 0.2, 3.3], [-0.2, 4.4, 4.7], [-0.2, 2.2, 6.2], [-0.2, 0.9, 7.4], [-0.2, 0.6, 8.6]], 0.95, '#ea3a35');
  // estacas que seguram os tobogãs
  for (const [x, z, h] of [[-9.3, 2.7, 4.2], [-4.3, 5.4, 2.0], [7.8, 2.6, 4.3], [4.0, 5.0, 2.0]]) post(b, x, z, -0.3, h, 0.17, 8);
}

/** Boia que flutua na piscina. */
export function swimRing(b: Builder, a: string, c: string): void {
  for (let i = 0; i < 8; i++) b.add(new THREE.TorusGeometry(0.72, 0.27, 9, 5, Math.PI / 4).rotateX(Math.PI / 2), i % 2 ? c : a, 0.35, mat(0, 0.08, 0, 0, (i * Math.PI) / 4, 0));
}

// ---------- portal ----------

/** Portal de troncos com telhadinhos de palha e a placa no meio. */
export function parkGate(b: Builder, half: number): void {
  for (const s of [-1, 1]) {
    b.at(mat(s * half, 0, 0), () => {
      for (let i = 0; i < 5; i++) b.at(mat(Math.cos(i * 1.257) * 1.0, 0.25, Math.sin(i * 1.257) * 1.0, 0, i * 2, 0, 0.75), () => stone(b, i + 2));
      for (const [x, z] of [[-0.62, 0.5], [0.62, 0.5], [0, -0.62]]) post(b, x, z, 0, 9.4, 0.42, 12);
      for (const y of [2.4, 6.3]) for (let k = 0; k < 3; k++) b.add(new THREE.TorusGeometry(1.05, 0.11, 6, 22).rotateX(Math.PI / 2), '#ecd3a2', 0.8, mat(0, y + k * 0.21, 0));
      b.at(mat(0, 9.0, 0), () => thatch(b, 2.5, 2.1));
      b.at(mat(-s * 0.2, 3.5, 1.0, 0.9, 0, 0, 0.8), () => hibiscusBush(b, 'near'));
      b.at(mat(-s * 1.6, 0, 1.2, 0, 0, 0, 0.9), () => flowerPot(b));
    });
  }
  // travessas de tronco e placa
  for (const y of [7.7, 10.7]) b.add(new THREE.CapsuleGeometry(0.34, half * 2 - 1.6, 4, 12).rotateZ(Math.PI / 2), '#b8702f', 0.75, mat(0, y, 0));
  b.add(box(9.3, 3.5, 0.4, 0.28), '#8a4f22', 0.7, mat(0, 9.3, 0.42));
  b.add(box(8.6, 3.0, 0.6, 0.28), '#e0a75c', 0.65, mat(0, 9.3, 0.62));
  for (const s of [-1, 1]) b.at(mat(s * 4.4, 7.95, 0.95, 0.5, 0, s * 0.2, 0.95), () => hibiscusBush(b, 'near'));
  const r = rng(4);
  for (let i = 0; i < 7; i++) b.at(mat((i - 3) * 1.25, 11.0, 0.35, 0.35, r() * 6, 0, 0.75), () => bush(b, 'near', i % 2 === 0));
}
