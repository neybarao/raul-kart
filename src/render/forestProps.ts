// Peças do Bosque Encantado. Como em props.ts: base em y = 0 e frente em +Z.
import * as THREE from 'three';
import { box, RED, YELLOW } from './props';
import { Builder, extrude, mat, rng, sdfGeometry, smin, starShape, surface, tube, type Paint, type Sdf } from './toy';

export const CREAM = '#f7e7c8';
export const BARK = '#a8622f';
const LOG = '#b9743a';
const LOG_END = '#e0ab69';

const sphere = (w = 14, h = 10) => new THREE.SphereGeometry(1, w, h);
const V2 = (list: number[][]) => list.map(([x, y]) => new THREE.Vector2(x, y));
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const C = (hex: string) => new THREE.Color(hex);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const UP = new THREE.Vector3(0, 1, 0);

// ---------- copas feitas de folhas gordinhas ----------

const DEEP = C('#1f6a1c');
const MID = C('#4fa324');
const LIT = C('#b4dc38');

interface Ball { x: number; y: number; z: number; r: number }

/** Cobre as bolas com folhas arredondadas que se sobrepõem, claras em cima e escuras por baixo. */
function foliage(b: Builder, balls: Ball[], leaves: number, detail: [number, number], seed: number): void {
  const r = rng(seed);
  // só a metade de fora de cada folha existe: a outra ficaria escondida na copa
  const leaf = new THREE.SphereGeometry(1, detail[0], detail[1], 0, Math.PI * 2, 0, Math.PI * 0.62);
  const core = sphere(detail[0] + 2, detail[1] + 1);
  const low = Math.min(...balls.map((q) => q.y - q.r));
  const high = Math.max(...balls.map((q) => q.y + q.r));
  const q0 = new THREE.Quaternion();
  const dir = new THREE.Vector3();
  const nw = new THREE.Vector3();
  for (const o of balls) {
    const k0 = clamp01((o.y - low) / (high - low));
    b.add(core, (_p, n, out) => out.copy(DEEP).lerp(MID, clamp01(n.y * 0.4 + 0.2 + k0 * 0.25)), 0.75, mat(o.x, o.y, o.z, 0, 0, 0, o.r * 0.94));
    for (let i = 0; i < leaves; i++) {
      const y = 1 - (2 * (i + 0.5)) / leaves;
      const a = i * 2.39996 + seed + o.x;
      const w = Math.sqrt(1 - y * y);
      dir.set(Math.cos(a) * w, y, Math.sin(a) * w);
      const [x, py, z] = [o.x + dir.x * o.r, o.y + dir.y * o.r, o.z + dir.z * o.r];
      if (balls.some((q) => q !== o && Math.hypot(q.x - x, q.y - py, q.z - z) < q.r * 0.86)) continue;
      const size = o.r * (1.78 / Math.sqrt(leaves)) * (0.86 + r() * 0.3);
      const rot = q0.setFromUnitVectors(UP, dir).clone();
      const tone = (r() - 0.5) * 0.22;
      const sun = clamp01((py - low) / (high - low));
      b.add(leaf, (_p, n, out) => {
        nw.copy(n).applyQuaternion(rot);
        const l = clamp01(nw.y * 0.42 + 0.33 + sun * 0.36 + tone);
        if (l < 0.5) out.copy(DEEP).lerp(MID, l * 2);
        else out.copy(MID).lerp(LIT, l * 2 - 1);
      }, 0.7, new THREE.Matrix4().compose(dir.clone().multiplyScalar(o.r * 0.9).add(new THREE.Vector3(o.x, o.y, o.z)), rot, new THREE.Vector3(size, size * 0.8, size)));
    }
  }
}

// ---------- árvore grande ----------

const capsule = (x: number, y: number, z: number, a: number[], c: number[], r0: number, r1: number): number => {
  const [dx, dy, dz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const t = clamp01(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz));
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t) - (r0 + (r1 - r0) * t);
};

const ROOTS = [0.62, 1.75, 2.75, 3.75, 4.7, 5.6].map((a, i) => ({ a, reach: 3.3 + (i % 2) * 0.6, r: 0.72 - (i % 2) * 0.1 }));
const BRANCHES: [number[], number[], number[], number, number][] = [
  [[0.5, 5.4, 0.1], [2.9, 6.9, 0.7], [5.0, 8.1, 1.0], 0.72, 0.36],
  [[-0.5, 5.6, 0.1], [-2.8, 7.2, 0.6], [-4.8, 8.6, 0.9], 0.7, 0.36],
  [[0, 5.8, 0.4], [1.3, 7.5, 2.0], [2.6, 9.0, 3.6], 0.6, 0.32],
  [[0, 5.8, -0.3], [-0.4, 7.4, -2.2], [-0.6, 9.0, -3.4], 0.6, 0.32],
];

const trunkSdf = (x: number, y: number, z: number, detail: boolean): number => {
  const core = Math.hypot(x, z) * 0.96 - (1.62 + 0.95 * Math.exp(-Math.max(0, y) * 0.85) + 0.10 * Math.max(0, y - 4.6));
  let d = Math.max(core, y - 7.4);
  for (const q of ROOTS) {
    const [c, s] = [Math.cos(q.a), Math.sin(q.a)];
    d = smin(d, capsule(x, y, z, [c * 1.1, 1.5, s * 1.1], [c * q.reach, -0.12, s * q.reach], q.r, 0.34), 0.7);
  }
  for (const [a, m, e, r0, r1] of BRANCHES) {
    d = smin(d, Math.min(capsule(x, y, z, a, m, r0 + 0.12, r0 - 0.06), capsule(x, y, z, m, e, r0 - 0.06, r1)), 0.75);
  }
  // sulcos da casca, que torcem um pouco com a altura; o rosto fica liso
  if (!detail) return d;
  const face = z > 0 ? Math.exp(-((x / 1.3) ** 4) - ((y - 4) / 1.6) ** 4) : 0;
  return d + 0.075 * (1 - face) * Math.sin(Math.atan2(x, z) * 9 + y * 0.55 + Math.sin(y * 0.9) * 0.8);
};

/** Profundidade do tronco na altura do rosto. */
const barkZ = (x: number, y: number): number => {
  let z = 4;
  for (let i = 0; i < 60; i++) {
    const d = trunkSdf(x, y, z, true);
    if (d < 0.004) break;
    z -= d * 0.8;
  }
  return z;
};

const barkPaint: Paint = (p, n, out) => {
  const g = Math.sin(Math.atan2(p.x, p.z) * 9 + p.y * 0.55 + Math.sin(p.y * 0.9) * 0.8);
  const face = p.z > 0 ? Math.exp(-((p.x / 1.3) ** 4) - ((p.y - 4) / 1.6) ** 4) : 0;
  const fine = Math.sin(Math.atan2(p.x, p.z) * 23 + p.y * 1.7) * 0.5;
  const k = mix(0.52 + 0.5 * (0.5 - (g * 0.75 + fine * 0.25) * 0.5), 0.9, face);
  out.set('#7c421c').lerp(C('#cd8444'), clamp01(k * 0.95 - 0.1 + n.y * 0.12)).multiplyScalar(0.74 + 0.26 * clamp01(p.y / 1.6));
  // sombra da copa no alto do tronco
  out.multiplyScalar(1 - 0.28 * clamp01((p.y - 6.2) / 2.4));
};

export type Face = 'happy' | 'laugh' | 'none';

/** Mancha que acompanha a curva do tronco. `f` dá o ponto (x, y) no rosto. */
function decal(b: Builder, f: (u: number, a: number) => [number, number], lift: number, paint: Paint, near: boolean): void {
  b.add(surface(near ? 5 : 2, near ? 22 : 9, (u, v, out) => {
    const [x, y] = f(u, v * Math.PI * 2);
    out.set(x, y, barkZ(x, y) + lift * (near ? 1 : 2.4));
  }), paint, 0.55);
}

function treeFace(b: Builder, face: Face, near: boolean): void {
  const open = face === 'happy';
  const K = 1.24;
  const Y = (y: number) => 4.05 + (y - 3.95) * K;
  for (const s of [-1, 1]) {
    const x = s * 0.52 * K;
    const at = (dx: number, y: number, lift: number): [number, number, number] => [x + dx * K, Y(y), barkZ(x + dx * K, Y(y)) + lift];
    if (open) {
      const [ex, ey, ez] = at(0, 4.35, -0.02);
      b.at(mat(ex, ey, ez, 0, s * 0.33, 0, K), () => {
        b.add(near ? sphere(18, 14) : sphere(8, 6), '#2a1610', 0.12, mat(0, 0, 0, 0, 0, 0, 0.235, 0.33, 0.1));
        b.add(near ? sphere(10, 8) : sphere(5, 4), '#ffffff', 0.2, mat(-0.07, 0.13, 0.08, 0, 0, 0, 0.085, 0.1, 0.04));
        if (!near) return;
        b.add(sphere(12, 8), '#6d3518', 0.2, mat(0, -0.12, 0.05, 0, 0, 0, 0.15, 0.13, 0.065));
        b.add(sphere(7, 5), '#ffffff', 0.2, mat(0.08, -0.13, 0.085, 0, 0, 0, 0.04, 0.045, 0.03));
      });
    } else {
      b.add(tube([-0.24, -0.13, 0, 0.13, 0.24].map((dx) => at(dx, 4.25 + 0.24 * Math.cos(dx * 6), 0.02)), 0.068, near ? 12 : 5, near ? 7 : 4), '#3a1c10', 0.4);
    }
    b.add(tube([-0.26, 0, 0.26].map((dx) => at(dx, 4.93 + (open ? 0.12 : 0.18) - Math.abs(dx - s * -0.04) * 0.34, 0.02)), 0.092, near ? 8 : 3, near ? 7 : 4), '#54270f', 0.6);
    const cx = s * 0.95;
    decal(b, (u, a) => [(cx + Math.cos(a) * 0.27 * u) * K, Y(3.86 + Math.sin(a) * 0.24 * u)], 0.035, '#f58a72', near);
  }
  // boca aberta: reta em cima, redonda embaixo, com a língua
  const mouth = (k: number) => (u: number, a: number): [number, number] => {
    const x = Math.cos(a) * 0.5 * k * u;
    const y = Math.sin(a) * u * k;
    return [x * K, Y(3.62 + (y > 0 ? y * 0.05 : y * 0.55) + 0.22 * (x / 0.5) ** 2 * u)];
  };
  decal(b, mouth(1.12), 0.03, '#54270f', near);
  decal(b, mouth(1), 0.05, '#7d1c1a', near);
  decal(b, (u, a) => [Math.cos(a) * 0.27 * u * K, Y(3.24 + Math.sin(a) * 0.13 * u)], 0.068, '#ee6a62', near);
}

const CROWN: Ball[] = [
  { x: 0, y: 12.2, z: 0.2, r: 3.5 }, { x: 4.3, y: 10.6, z: 1.2, r: 2.9 }, { x: -4.2, y: 10.9, z: 1.0, r: 2.9 },
  { x: 1.2, y: 10.7, z: 4.0, r: 2.8 }, { x: -1.8, y: 11.5, z: 3.0, r: 2.6 }, { x: -0.6, y: 10.6, z: -3.9, r: 2.9 },
  { x: 2.9, y: 11.4, z: -2.3, r: 2.7 }, { x: -3.2, y: 10.9, z: -2.2, r: 2.6 }, { x: 0.8, y: 14.3, z: -0.3, r: 2.4 },
];

/** Pontos dos galhos onde as lanternas ficam penduradas, no espaço da árvore. */
export const HOOKS: [number, number, number][] = [[4.7, 7.75, 1.0], [-4.4, 8.15, 0.85], [2.45, 8.4, 3.3]];

export function bigTree(b: Builder, face: Face, detail: 'near' | 'far'): void {
  const near = detail === 'near';
  const sdf: Sdf = (x, y, z) => trunkSdf(x, y, z, near);
  b.add(sdfGeometry(sdf, [-5.6, -0.6, -4.6], [5.8, 10.2, 5], near ? 0.3 : 0.72), barkPaint, 0.82);
  if (face !== 'none') treeFace(b, face, near);
  if (near) {
    // almofadas de musgo com margaridas nas raízes da frente
    const moss: Paint = (_p, n, out) => out.set('#3f8420').lerp(C('#8fc436'), clamp01(n.y));
    for (const q of [ROOTS[0], ROOTS[2]]) {
      const [c, s] = [Math.cos(q.a), Math.sin(q.a)];
      let y = 3;
      while (y > 0 && trunkSdf(c * 2.95, y, s * 2.95, true) > 0.02) y -= 0.04;
      b.at(mat(c * 2.95, y - 0.12, s * 2.95, 0, -q.a, -0.45), () => {
        b.add(sphere(12, 8), moss, 0.95, mat(0, 0, 0, 0, 0, 0, 0.8, 0.36, 0.62));
        b.at(mat(0.1, 0.34, 0.08, 0, 0, 0.3, 0.95), () => daisyHead(b, '#fffaf0', 6));
      });
    }
  }
  foliage(b, CROWN, near ? 30 : 13, near ? [12, 3] : [8, 2], 3);
}

/** Árvore do fundo: a mesma silhueta em poucos triângulos. */
export function backTree(b: Builder, detail: 'near' | 'far'): void {
  const near = detail === 'near';
  b.add(new THREE.CylinderGeometry(0.75, 1.5, 6.5, near ? 14 : 6, 2, true), (p, _n, out) => out.set('#a5602e').multiplyScalar(0.78 + 0.05 * p.y + 0.1 * Math.sin(Math.atan2(p.x, p.z) * 7)), 0.85, mat(0, 3, 0));
  foliage(b, [
    { x: 0, y: 9.8, z: 0, r: 3.3 }, { x: 2.9, y: 7.8, z: 0.8, r: 2.6 }, { x: -2.8, y: 8.0, z: 0.5, r: 2.6 }, { x: 0.3, y: 7.7, z: 2.9, r: 2.5 }, { x: -0.3, y: 8, z: -2.8, r: 2.6 },
  ], near ? 20 : 8, near ? [11, 3] : [7, 2], 8);
}

/** Moita redonda, de folhas iguais às das copas. */
export function puffBush(b: Builder): void {
  foliage(b, [{ x: 0, y: 0.5, z: 0, r: 0.78 }, { x: 0.8, y: 0.32, z: 0.15, r: 0.55 }, { x: -0.78, y: 0.36, z: 0.05, r: 0.58 }, { x: 0.1, y: 0.28, z: 0.62, r: 0.5 }], 12, [10, 3], 5);
}
export function puffBushFar(b: Builder): void {
  foliage(b, [{ x: 0, y: 0.5, z: 0, r: 0.9 }, { x: 0.8, y: 0.32, z: 0.15, r: 0.64 }, { x: -0.78, y: 0.36, z: 0.05, r: 0.66 }], 8, [7, 2], 5);
}

// ---------- cogumelos ----------

export function mushroom(b: Builder, detail: 'near' | 'far' = 'near'): void {
  const near = detail === 'near';
  const seg = near ? 26 : 12;
  const stem: Paint = (p, _n, out) => out.set('#e6cda0').lerp(C('#fff2d6'), clamp01(p.y / 1.1));
  b.add(new THREE.LatheGeometry(V2([[0.5, -0.1], [0.46, 0.15], [0.36, 0.55], [0.34, 0.95], [0.42, 1.35]]), seg), stem, 0.75);
  const cap = V2([[0.36, 1.16], [0.8, 1.1], [1.18, 1.06], [1.3, 1.12], [1.33, 1.24], [1.24, 1.52], [1.0, 1.86], [0.66, 2.1], [0.32, 2.21], [0, 2.24]]);
  b.add(new THREE.LatheGeometry(cap, seg), (p, n, out) => {
    if (n.y < -0.3) {
      // lâminas por baixo do chapéu
      const g = 0.5 + 0.5 * Math.cos(Math.atan2(p.z, p.x) * 13);
      out.set('#cfa777').lerp(C('#f6dfb6'), 0.45 + 0.55 * g);
    } else out.set('#b51f1c').lerp(C('#ea3a2e'), clamp01(n.y * 0.6 + 0.4));
  }, 0.42);
  // pintas que seguem a curva do chapéu
  const curve = new THREE.SplineCurve(cap.slice(4).reverse());
  const spots: [number, number, number][] = [[0.05, 0.4, 0.34], [0.5, 0, 0.27], [0.52, 1.35, 0.3], [0.48, 2.6, 0.26], [0.53, 3.85, 0.3], [0.5, 5.1, 0.27], [0.82, 0.68, 0.2], [0.8, 2.0, 0.22], [0.82, 3.25, 0.19], [0.8, 4.5, 0.22], [0.83, 5.75, 0.19]];
  const p = new THREE.Vector2();
  const t = new THREE.Vector2();
  for (const [u, a, k] of spots) {
    curve.getPoint(u, p);
    curve.getTangent(u, t);
    const slope = Math.atan2(-t.y, t.x);
    b.at(mat(0, 0, 0, 0, -a, 0), () => b.add(sphere(near ? 14 : 7, near ? 6 : 4), '#fff3d6', 0.55, mat(p.x - 0.015, p.y - 0.02, 0, 0, 0, -slope, k, 0.06, k)));
  }
}

// ---------- flores e folhas ----------

function daisyHead(b: Builder, petal: string, petals: number, heart = '#ffc21f'): void {
  // pétala vista só por cima: meia bolinha basta
  const g = new THREE.SphereGeometry(1, 9, 2, 0, Math.PI * 2, 0, Math.PI * 0.6);
  const inner = C(petal).multiplyScalar(0.82);
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * Math.PI * 2;
    b.add(g, (p, _n, out) => out.copy(inner).lerp(C(petal), clamp01(p.x + 0.7)), 0.6, mat(Math.cos(a) * 0.23, 0.02, Math.sin(a) * 0.23, 0, -a, 0.12, 0.185, 0.055, 0.75 / petals));
  }
  b.add(sphere(7, 4), heart, 0.6, mat(0, 0.05, 0, 0, 0, 0, 0.115, 0.08, 0.115));
}

export const FLOWERS = { white: '#fffaf0', pink: '#ff7ea6', purple: '#a45be0', yellow: '#ffd02e' } as const;
export type FlowerKind = keyof typeof FLOWERS;

/** Flor gordinha de cabo curto, virada para a frente. As roxas nascem em cacho. */
export function flower(b: Builder, kind: FlowerKind): void {
  const c = FLOWERS[kind];
  const stem = (x: number, h: number, z = 0) => b.add(new THREE.CylinderGeometry(0.028, 0.035, h, 3, 1, true), '#3f8f2e', 0.8, mat(x, h / 2, z));
  if (kind === 'purple') {
    for (const [x, h, z] of [[0, 0.95, 0], [0.26, 0.7, 0.1], [-0.25, 0.74, 0.06]]) {
      stem(x, h, z);
      for (let i = 0; i < 6; i++) b.add(sphere(6, 3), (_p, n, out) => out.set('#7a37bd').lerp(C('#bd82f2'), clamp01(n.y * 0.6 + 0.5)), 0.6, mat(x + Math.sin(i * 2.4) * 0.1, h - 0.36 + i * 0.09, z + Math.cos(i * 2.4) * 0.1, 0, 0, 0, 0.125 - i * 0.009));
    }
  } else if (kind === 'yellow') {
    for (const [x, h, z] of [[0, 0.62, 0], [0.32, 0.46, 0.12], [-0.3, 0.5, 0.08]]) {
      stem(x, h, z);
      b.at(mat(x, h, z, 0.8, 0, 0, 0.72), () => daisyHead(b, c, 5, '#f59a1c'));
    }
  } else {
    stem(0, 0.7);
    b.at(mat(0, 0.7, 0, 0.85, 0, 0, 1.15), () => daisyHead(b, c, kind === 'white' ? 7 : 5));
  }
  for (const s of [-1, 1]) b.add(sphere(5, 2), '#4a9c34', 0.7, mat(s * 0.2, 0.14, 0.02, 0, 0, s * 0.55, 0.22, 0.035, 0.1));
}

const plantPaint: Paint = (p, n, out) => out.set('#2f8a24').lerp(C('#8ed13a'), clamp01(n.y * 0.5 + 0.2 + p.z * 0.3));
/** Pé de folhas largas e lisas. */
export function broadLeaf(b: Builder, detail: 'near' | 'far'): void {
  const near = detail === 'near';
  const make = (len: number, w: number, from: number, to: number) => surface(near ? 6 : 3, near ? 7 : 4, (u, v, out) => {
    let [y, z] = [0, 0];
    for (let k = 0; k < 8; k++) {
      const a = from + (to - from) * u * ((k + 0.5) / 8);
      y += (Math.sin(a) * len * u) / 8;
      z += (Math.cos(a) * len * u) / 8;
    }
    const c = Math.cos(v * Math.PI * 2);
    const s = Math.sin(v * Math.PI * 2);
    const hw = w * Math.max(0.04, Math.sin(Math.PI * (0.05 + 0.93 * u ** 0.85))) ** 0.75;
    const up = Math.abs(c) ** 1.5 * hw * 0.35 + s * 0.045;
    const a = from + (to - from) * u;
    out.set(c * hw, y + Math.cos(a) * up, z - Math.sin(a) * up);
  });
  const wide = make(1.25, 0.3, 1.15, -0.25);
  const tall = make(1.15, 0.26, 1.45, 0.7);
  for (let i = 0; i < 6; i++) b.add(wide, plantPaint, 0.5, mat(0, 0, 0, 0, i * 1.047, 0, 0.9 + (i % 2) * 0.16));
  for (let i = 0; i < 3; i++) b.add(tall, plantPaint, 0.5, mat(0, 0, 0, 0, i * 2.094 + 0.5, 0));
}

// ---------- pedras, cerca e lanterna ----------

export function stone(b: Builder, seed: number): void {
  const g = new THREE.IcosahedronGeometry(1, 3);
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const f = (x: number, y: number, z: number) => 1 + 0.08 * Math.sin(x * 2.4 + seed) * Math.cos(z * 2.2 + seed * 2) + 0.05 * Math.sin(y * 3.5 + seed * 3);
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const k = f(x, y, z);
    p.setXYZ(i, x * k, y * k * 0.76, z * k);
    n.setXYZ(i, x, y / 0.76, z);
  }
  b.add(g, (_p, q, out) => out.set('#5c6070').lerp(C('#a9adba'), clamp01(q.y * 0.55 + 0.45)), 0.93);
}

/** Mourão e travessa de tronco até o próximo, em coordenadas do mundo. */
export function logFence(b: Builder, x0: number, z0: number, x1: number, z1: number): void {
  const yaw = Math.atan2(x1 - x0, z1 - z0);
  const len = Math.hypot(x1 - x0, z1 - z0);
  b.add(new THREE.CylinderGeometry(0.25, 0.28, 1.25, 10, 1, true), (p, _n, out) => out.set('#96572a').lerp(C(LOG), clamp01(p.y + 0.6)), 0.8, mat(x0, 0.55, z0));
  b.add(new THREE.CylinderGeometry(0.2, 0.25, 0.08, 10), LOG_END, 0.8, mat(x0, 1.2, z0));
  b.add(new THREE.CylinderGeometry(0.13, 0.13, 1, 7, 1, true).rotateX(Math.PI / 2), LOG, 0.8, mat((x0 + x1) / 2, 0.78, (z0 + z1) / 2, 0, yaw, 0, 1, 1, len));
}

/** Lanterna pendurada: a origem é o ponto onde a corda prende. */
export function lantern(b: Builder, detail: 'near' | 'far'): void {
  const near = detail === 'near';
  const wood = '#7a4322';
  const n = near ? 14 : 7;
  b.add(new THREE.CylinderGeometry(0.045, 0.045, 1.25, near ? 5 : 3, 1, true), '#c99a5c', 0.85, mat(0, -0.6, 0));
  if (near) b.add(new THREE.TorusGeometry(0.15, 0.04, 5, 10), wood, 0.6, mat(0, -1.3, 0));
  b.add(new THREE.LatheGeometry(V2(near ? [[0.66, -1.86], [0.68, -1.78], [0.5, -1.62], [0.24, -1.5], [0.16, -1.42], [0, -1.4]] : [[0.67, -1.84], [0.4, -1.57], [0, -1.4]]), n), wood, 0.55);
  b.add(new THREE.CylinderGeometry(0.5, 0.5, 0.1, n, 1, !near), '#5f3218', 0.6, mat(0, -1.88, 0));
  for (let i = 0; i < 6; i += near ? 1 : 2) b.add(new THREE.CylinderGeometry(0.035, 0.035, 0.92, near ? 4 : 3, 1, true), wood, 0.6, mat(Math.cos(i * 1.047) * 0.47, -2.32, Math.sin(i * 1.047) * 0.47));
  b.add(new THREE.LatheGeometry(V2(near ? [[0, -3.02], [0.34, -3.0], [0.54, -2.88], [0.54, -2.76], [0, -2.74]] : [[0, -3.02], [0.54, -2.88], [0.54, -2.76]]), n), wood, 0.55);
}
export const LANTERN_GLASS = { y: -2.32, r: 0.42, h: 0.9 };

// ---------- castelo das fadas ----------

const STONE_LIGHT = '#fbecd0';
const wallPaint = (h: number): Paint => (p, _n, out) => out.set('#d9bd94').lerp(C(STONE_LIGHT), clamp01((p.y + h / 2) / (h * 0.45)));

const arch = (w: number, h: number): THREE.Shape => {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(-w / 2, h - w / 2);
  s.absarc(0, h - w / 2, w / 2, Math.PI, 0, true);
  s.lineTo(w / 2, 0);
  s.closePath();
  return s;
};

export function castle(b: Builder): { x: number; y: number; z: number }[] {
  const flags: { x: number; y: number; z: number }[] = [];
  const r = rng(12);
  const seg = 24;
  const pane = (y: number, z: number, k = 1) => {
    b.add(extrude(arch(0.95 * k, 1.5 * k), 0.14, 0.05, 8), YELLOW, 0.5, mat(0, y, z));
    b.add(extrude(arch(0.62 * k, 1.15 * k), 0.2, 0.03, 8), '#7a4a2a', 0.5, mat(0, y + 0.14 * k, z + 0.04));
  };
  /** Pedras salientes espalhadas pela parede redonda. */
  const bricks = (R: number, y0: number, y1: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2;
      b.add(box(0.75 + r() * 0.4, 0.38, 0.2, 0.08), r() < 0.5 ? '#ead3ab' : '#fff6e2', 0.8, mat(Math.sin(a) * R, y0 + r() * (y1 - y0), Math.cos(a) * R, 0, a, 0));
    }
  };
  const battlement = (R: number, y: number, n: number) => {
    b.add(new THREE.CylinderGeometry(R + 0.28, R + 0.1, 0.55, seg), '#f1dcb4', 0.75, mat(0, y, 0));
    for (let i = 0; i < n; i++) b.add(box(0.62, 0.7, 0.42, 0.1), STONE_LIGHT, 0.75, mat(Math.sin((i / n) * 6.283) * (R + 0.1), y + 0.55, Math.cos((i / n) * 6.283) * (R + 0.1), 0, (i / n) * 6.283, 0));
  };
  const tower = (x: number, z: number, R: number, h: number, roof: string, tall: number, flag: boolean, windows: number[]) => {
    b.at(mat(x, 0, z), () => {
      b.add(new THREE.CylinderGeometry(R * 0.94, R * 1.06, h, seg, 3, true), wallPaint(h), 0.8, mat(0, h / 2, 0));
      bricks(R * 1.0, 0.8, h - 0.8, Math.round(R * h * 0.75));
      b.add(new THREE.CylinderGeometry(R * 1.14, R * 0.96, 0.6, seg), '#f1dcb4', 0.75, mat(0, h, 0));
      // telhado com a barra virada para fora
      const dark = C(roof).multiplyScalar(0.72);
      b.add(new THREE.LatheGeometry(V2([[0, 0], [R * 1.42, -0.1], [R * 1.5, 0.08], [R * 1.3, 0.42], [R * 0.86, tall * 0.4], [R * 0.4, tall * 0.76], [R * 0.1, tall], [0, tall + 0.05]]), seg), (_p, n, out) => out.copy(dark).lerp(C(roof), clamp01(n.y * 0.8 + 0.55)), 0.45, mat(0, h + 0.3, 0));
      const top = h + 0.3 + tall;
      b.add(sphere(12, 9), YELLOW, 0.3, mat(0, top + 0.12, 0, 0, 0, 0, 0.26));
      if (flag) {
        b.add(new THREE.CylinderGeometry(0.06, 0.06, 1.9, 6), YELLOW, 0.4, mat(0, top + 1.1, 0));
        flags.push({ x, y: top + 1.65, z });
      }
      for (const y of windows) pane(y, R * 0.98);
    });
  };
  // muralha
  b.add(new THREE.CylinderGeometry(7.4, 7.8, 3.2, 40, 1, true), wallPaint(3.2), 0.8, mat(0, 1.6, -1.2, 0, 0, 0, 1, 1, 0.72));
  b.add(new THREE.CylinderGeometry(7.5, 7.5, 0.3, 40), '#e8d2a8', 0.8, mat(0, 3.15, -1.2, 0, 0, 0, 1, 1, 0.72));
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * 6.283;
    b.add(box(0.95, 0.85, 0.5, 0.12), STONE_LIGHT, 0.75, mat(Math.sin(a) * 7.35, 3.6, -1.2 + Math.cos(a) * 5.3, 0, a, 0));
  }
  // torres: vermelha no meio, azul à esquerda, roxa à direita
  tower(0, -2.6, 2.5, 11.2, '#e23b35', 4.9, true, [8.1]);
  tower(-5.2, -0.6, 1.75, 8.4, '#2e6fdb', 3.6, true, [5.6]);
  tower(5.2, -0.8, 1.65, 7.4, '#8d56c9', 3.3, true, [4.8]);
  tower(2.9, -4.3, 1.1, 9.4, '#f0b429', 1.5, false, []);
  // corpo da frente com a cúpula dourada
  b.at(mat(0, 0, 2.4), () => {
    b.add(new THREE.CylinderGeometry(2.75, 2.95, 4.5, seg, 2, true), wallPaint(4.5), 0.8, mat(0, 2.25, 0));
    b.add(new THREE.CylinderGeometry(3.15, 2.8, 0.55, seg), '#f1dcb4', 0.75, mat(0, 4.5, 0));
    b.add(new THREE.LatheGeometry(V2([[0, 0], [3.3, 0], [3.42, 0.16], [3.1, 0.6], [2.2, 1.6], [1.0, 2.5], [0.3, 3.0], [0, 3.05]]), seg), (_p, n, out) => out.set('#d98a12').lerp(C('#ffc933'), clamp01(n.y * 0.8 + 0.5)), 0.4, mat(0, 4.75, 0));
    b.add(sphere(12, 9), YELLOW, 0.3, mat(0, 7.95, 0, 0, 0, 0, 0.3));
  });
  for (const [x, z, R, h] of [[-3.4, 2.6, 1.25, 4.4], [3.4, 2.6, 1.25, 4.0], [-7.4, 0.6, 1.2, 3.8], [7.4, 0.6, 1.2, 3.6]]) {
    b.at(mat(x, 0, z), () => {
      b.add(new THREE.CylinderGeometry(R, R * 1.06, h, 18, 1, true), wallPaint(h), 0.8, mat(0, h / 2, 0));
      battlement(R, h, 8);
      b.add(sphere(16, 8), '#2f86c9', 0.45, mat(0, h + 0.55, 0, 0, 0, 0, R * 0.92, R * 0.62, R * 0.92));
      if (Math.abs(x) < 5) pane(1.7, R * 0.96, 0.85);
    });
  }
  // portão com aduelas e a estrela
  b.at(mat(0, 0, 5.1), () => {
    b.add(extrude(arch(4.1, 4.3), 0.9, 0.08, 12), '#e6cfa3', 0.8);
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * (i / 10);
      b.add(box(0.72, 0.62, 0.5, 0.12), i % 2 ? STONE_LIGHT : '#f0dbb2', 0.75, mat(Math.cos(a) * 1.75, 2.25 + Math.sin(a) * 1.75, 0.45, 0, 0, a + Math.PI / 2));
    }
    for (const s of [-1, 1]) for (const y of [0.4, 1.1, 1.75]) b.add(box(0.75, 0.6, 0.5, 0.12), y === 1.1 ? '#f0dbb2' : STONE_LIGHT, 0.75, mat(s * 1.75, y, 0.45));
    b.add(extrude(arch(2.75, 3.5), 0.3, 0.03, 12), '#a8231f', 0.6, mat(0, 0, 0.42));
    for (let i = 0; i < 5; i++) b.add(box(0.46, 2.3 + 0.95 * Math.cos((i - 2) * 0.6), 0.12, 0.04), i % 2 ? '#c5302a' : '#d63a32', 0.6, mat((i - 2) * 0.5, (2.3 + 0.95 * Math.cos((i - 2) * 0.6)) / 2, 0.62));
    b.add(extrude(starShape(0.85, 0.44), 0.12, 0.09), YELLOW, 0.35, mat(0, 1.95, 0.78));
  });
  for (let i = 0; i < 4; i++) b.add(box(3.6 + i * 0.4, 0.22, 0.8, 0.08), '#ddc59b', 0.85, mat(0, 0.12 - i * 0.24, 6.1 + i * 0.6));
  return flags;
}

export function pennant(b: Builder): void {
  b.add(extrude(new THREE.Shape(V2([[0, -0.42], [1.35, -0.2], [0.95, 0.05], [1.35, 0.38], [0, 0.45]])), 0.05, 0.03), RED, 0.55);
}

/** Ponte de pedra em arco; o riacho passa por baixo ao longo de Z. */
export function bridge(b: Builder): void {
  const W = 9.4;
  const top = (x: number) => 1.35 * Math.cos((x / W) * Math.PI) ** 0.9;
  const s = new THREE.Shape();
  s.moveTo(-W / 2, -1.6);
  for (let i = 0; i <= 16; i++) s.lineTo((i / 16 - 0.5) * W, 0.55 + top((i / 16 - 0.5) * W * 0.999));
  s.lineTo(W / 2, -1.6);
  s.lineTo(2.1, -1.6);
  s.absarc(0, -0.5, 2.1, 0, Math.PI, false);
  s.lineTo(-2.1, -1.6);
  s.closePath();
  b.add(extrude(s, 2.6, 0.06, 10), '#dcc49a', 0.85);
  for (const z of [-1.35, 1.35]) {
    // aduelas do arco e mureta arredondada
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI * (i / 8);
      b.add(box(0.72, 0.6, 0.34, 0.12), i % 2 ? '#f6e6c6' : '#e8d3aa', 0.8, mat(Math.cos(a) * 2.3, -0.5 + Math.sin(a) * 2.3, z, 0, 0, a + Math.PI / 2));
    }
    for (let i = 0; i < 11; i++) {
      const x = ((i + 0.5) / 11 - 0.5) * W;
      const e = 0.05;
      const tilt = Math.atan2(top(Math.min(W / 2 - 0.01, x + e)) - top(Math.max(-W / 2 + 0.01, x - e)), 2 * e);
      b.add(box(0.88, 0.72, 0.5, 0.18), i % 2 ? '#fbeccf' : '#efdcb6', 0.8, mat(x, 0.85 + top(x), z, 0, 0, tilt));
    }
  }
}

/** Colmeia de folhas e troncos do portal da largada. */
export function forestGate(b: Builder, half: number): void {
  for (const s of [-1, 1]) {
    b.at(mat(s * half, 0, 0), () => {
      b.add(surface(14, 14, (u, v, out) => {
        const a = v * Math.PI * 2;
        const y = u * 7.2;
        const R = (0.72 + 0.75 * Math.exp(-y * 1.1)) * (1 + 0.06 * Math.sin(a * 5 + y * 0.8));
        out.set(Math.cos(a) * R, y - 0.1, Math.sin(a) * R);
      }), (p, _n, out) => out.set('#7c421c').lerp(C('#c57c40'), clamp01(0.55 + 0.4 * Math.sin(Math.atan2(p.z, p.x) * 5 + p.y * 0.8))), 0.8);
      b.at(mat(s * 0.9, 0, 1.0, 0, 0, 0, 0.75), () => mushroom(b));
      b.at(mat(-s * 0.55, 0, 1.25, 0, 0.6, 0, 0.42), () => mushroom(b));
      b.add(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 6), CREAM, 0.5, mat(0, 8.9, 0));
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) b.add(new THREE.BoxGeometry(0.42, 0.36, 0.06), (i + j) % 2 ? '#1d1a1d' : '#fffaf0', 0.7, mat(0.25 + i * 0.42, 9.2 + j * 0.36, Math.sin(i * 1.1) * 0.1));
    });
  }
  const balls: Ball[] = [];
  for (let i = 0; i <= 12; i++) {
    const a = Math.PI * (i / 12);
    balls.push({ x: Math.cos(a) * half, y: 6.6 + Math.sin(a) * 4.1, z: 0, r: 1.25 + (i % 2) * 0.22 });
  }
  foliage(b, balls, 20, [10, 3], 9);
  b.add(box(8.9, 3.4, 0.4, 0.28), '#8a4f26', 0.7, mat(0, 9.3, 0.42 + 0.9));
  b.add(box(8.4, 2.9, 0.6, 0.28), '#e0a75c', 0.6, mat(0, 9.3, 0.62 + 0.9));
  for (const [x, y, k] of [[-4.2, 7.9, 1.6], [4.2, 7.9, 1.6], [-3.5, 7.6, 1.1], [3.5, 7.6, 1.1]]) b.at(mat(x, y, 1.85, Math.PI / 2, 0, 0, k), () => daisyHead(b, k > 1.2 ? FLOWERS.pink : FLOWERS.white, k > 1.2 ? 5 : 7));
}
