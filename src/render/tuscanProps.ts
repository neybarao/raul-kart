// Peças das Colinas da Toscana. Como em props.ts: base em y = 0 e frente em +Z.
import * as THREE from 'three';
import { box as softBox } from './props';
import { Builder, extrude, mat, rng, surface, tube, type Paint } from './toy';

export type Detail = 'near' | 'far';

const WOOD = '#8f4c25';
const WOOD_LIGHT = '#b9703a';
const STONES = ['#dcb98d', '#e8cba0', '#cfa87c', '#e3c093'];
const TILES = ['#d9602e', '#e57238', '#c9512a', '#ea8147'];
const SHUTTER = '#2f7d4a';
const TERRACOTTA = '#cf6a36';

/** Ligado enquanto se monta a versão de longe de uma construção: mesmas medidas, bem menos triângulos. */
let coarse = false;
export function fromAfar(draw: () => void): void {
  coarse = true;
  draw();
  coarse = false;
}
const box = (w: number, h: number, d: number, r = 0.12): THREE.BufferGeometry => (coarse ? new THREE.BoxGeometry(w, h, d) : softBox(w, h, d, r));
const sphere = (w = 14, h = 10) => new THREE.SphereGeometry(1, coarse ? Math.max(4, w >> 1) : w, coarse ? Math.max(3, h >> 1) : h);
/** Peça miúda, que não precisa de canto arredondado. */
const slat = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const V2 = (list: number[][]) => list.map(([x, y]) => new THREE.Vector2(x, y));
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const C = (hex: string) => new THREE.Color(hex);
const Z = new THREE.Vector3(0, 0, 1);

// ---------- folhas de parreira e uvas ----------

const DEEP = C('#3f7a1c');
const MID = C('#8bbd2a');
const LIT = C('#d8e650');

/** Folha recortada de parreira, de frente para +Z e com a ponta para baixo; as duas faces existem. */
function leafShape(outline: number[][], dome: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const n = outline.length;
  for (const side of [1, -1]) {
    const base = pos.length / 3;
    pos.push(0, 0, dome * (side > 0 ? 1 : 0.8));
    nor.push(0, 0, side);
    for (const [x, y] of outline) {
      pos.push(x, y, 0);
      const l = Math.hypot(x * 0.8, y * 0.8, 1);
      nor.push((x * 0.8 * side) / l, (y * 0.8 * side) / l, side / l);
    }
    for (let i = 0; i < n; i++) {
      const [a, c] = [base + 1 + i, base + 1 + ((i + 1) % n)];
      if (side > 0) idx.push(base, a, c);
      else idx.push(base, c, a);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}
const VINE_LEAF = leafShape([[0, -1], [0.34, -0.62], [0.82, -0.52], [0.7, -0.05], [0.92, 0.4], [0.42, 0.52], [0.12, 0.72], [0, 0.45], [-0.12, 0.72], [-0.42, 0.52], [-0.92, 0.4], [-0.7, -0.05], [-0.82, -0.52], [-0.34, -0.62]], 0.24);
const SMALL_LEAF = leafShape([[0, -1], [0.46, -0.72], [0.78, -0.2], [0.72, 0.34], [0.32, 0.64], [-0.32, 0.64], [-0.72, 0.34], [-0.78, -0.2], [-0.46, -0.72]], 0.26);

/** Uma folha em (x, y, z) virada para `dir`. `sun` de 0 a 1 clareia. */
function leafAt(b: Builder, x: number, y: number, z: number, dir: THREE.Vector3, size: number, sun: number, roll: number, small = false): void {
  const q = new THREE.Quaternion().setFromUnitVectors(Z, dir.clone().normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(Z, roll));
  b.add(small ? SMALL_LEAF : VINE_LEAF, (p, n, out) => {
    // nervura do meio mais clara
    const l = clamp01(sun + p.z * 0.9 - 0.08);
    if (l < 0.5) out.copy(DEEP).lerp(MID, l * 2);
    else out.copy(MID).lerp(LIT, l * 2 - 1);
    if (n.z < 0) out.multiplyScalar(0.8);
  }, 0.62, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(size, size, size)));
}

export function grapes(b: Builder, detail: Detail, seed = 1): void {
  const near = detail === 'near' && !coarse;
  const g = near ? sphere(7, 5) : sphere(5, 4);
  const r = rng(seed);
  const paint: Paint = (_p, n, out) => out.set('#5b2a94').lerp(C('#a765dd'), clamp01(n.y * 0.55 + 0.45));
  const rows = near ? [4, 5, 4, 3, 1] : [2, 2, 1];
  rows.forEach((count, i) => {
    const R = count === 1 ? 0 : 0.115 + count * 0.022;
    for (let k = 0; k < count; k++) {
      const a = (k / count) * 6.283 + i * 0.7 + r() * 0.2;
      b.add(g, paint, 0.32, mat(Math.cos(a) * R, -0.14 - i * (near ? 0.15 : 0.24), Math.sin(a) * R, 0, 0, 0, near ? 0.115 : 0.18));
    }
  });
}

/** Comprimento de um gomo de parreira, ao longo de X. */
export const VINE = 2.7;
/** Parreira baixa: mourão, travessa, folhas e cachos dos dois lados. */
export function vine(b: Builder, detail: Detail): void {
  const near = detail === 'near';
  const r = rng(77);
  const bark: Paint = (p, _n, out) => out.set('#74391b').lerp(C(WOOD_LIGHT), clamp01(p.y * 0.4 + 0.45));
  b.add(new THREE.CylinderGeometry(0.14, 0.17, 1.75, near ? 9 : 5, 1, true), bark, 0.8, mat(-VINE / 2, 0.8, 0));
  b.add(near ? sphere(9, 4) : sphere(5, 3), WOOD_LIGHT, 0.8, mat(-VINE / 2, 1.67, 0, 0, 0, 0, 0.145, 0.06, 0.145));
  for (const y of near ? [0.62, 1.2] : [0.62]) b.add(new THREE.CylinderGeometry(0.065, 0.065, VINE, near ? 6 : 4, 1, true).rotateZ(Math.PI / 2), bark, 0.8, mat(0, y, 0));
  if (near) b.add(tube([[0.1, -0.1, 0], [0.02, 0.45, 0.06], [0.16, 0.85, -0.04], [0, 1.25, 0]], 0.075, 5, 5), '#6b3a1e', 0.85);
  // miolo escuro, para as folhas não deixarem buracos
  const core: Paint = (p, n, out) => {
    const l = clamp01(n.y * 0.45 + (near ? 0.12 : 0.42) + 0.12 * Math.sin(p.x * 9));
    if (l < 0.5) out.copy(DEEP).lerp(MID, l * 2);
    else out.copy(MID).lerp(LIT, l * 2 - 1);
  };
  for (let i = 0; i < 3; i++) b.add(near ? sphere(8, 5) : sphere(7, 4), core, near ? 0.8 : 0.95, mat((i - 1) * 0.9, 1.33, 0, 0, i, 0, 0.62, near ? 0.32 : 0.45, near ? 0.32 : 0.46));
  const dir = new THREE.Vector3();
  const count = near ? 34 : 6;
  for (let i = 0; i < count; i++) {
    const a = -0.35 + ((i * 0.382) % 1) * 3.85;
    const x = ((i + r() * 0.8) / count - 0.5) * VINE * 1.04;
    dir.set((r() - 0.5) * 1.1, Math.sin(a) * 0.9 + 0.1 + (r() - 0.5) * 0.4, Math.cos(a) + (r() - 0.5) * 0.4);
    const k = near ? 0.4 : 0.42;
    leafAt(b, x, 1.33 + Math.sin(a) * k * 1.02, Math.cos(a) * k * 1.12, dir, (near ? 0.29 : 0.46) * (0.8 + r() * 0.5), 0.26 + Math.max(0, Math.sin(a)) * 0.42 + (r() - 0.5) * 0.24, (r() - 0.5) * 1.1, !near);
  }
  for (const [x, z] of near ? [[-0.6, 0.38], [0.6, 0.4], [0.02, -0.38]] : [[-0.5, 0.34], [0.55, -0.34]]) b.at(mat(x, 1.06, z, 0, 0, 0, near ? 1 : 1.1), () => grapes(b, detail, 3 + x * 10));
}
/** Fileira vista de longe, nas colinas. */
export function vineDistant(b: Builder): void {
  const paint: Paint = (p, n, out) => out.set('#3d7420').lerp(C('#a9bf3a'), clamp01(n.y * 0.6 + 0.3 + 0.18 * Math.sin(p.x * 7)));
  for (const x of [-1.1, 1.1]) b.add(sphere(6, 4), paint, 0.95, mat(x, 0.75, 0, 0, 0.12, 0, 1.75, 0.85, 0.7));
}

// ---------- árvores ----------

export function cypress(b: Builder, detail: Detail): void {
  const near = detail === 'near';
  const H = 8.4;
  const [nu, nv] = near ? [30, 18] : [9, 7];
  const tuft = (a: number, y: number) => Math.sin(a * 6 + Math.floor(y * 1.6) * 1.9) * Math.sin(y * 10.05) * 0.5 + 0.5;
  b.add(new THREE.CylinderGeometry(0.17, 0.24, 0.8, near ? 8 : 5, 1, true), '#7a4524', 0.85, mat(0, 0.3, 0));
  b.add(surface(nu, nv, (u, v, out) => {
    const a = v * 6.283;
    const y = u * H;
    const R = 1.16 * Math.sin(Math.PI * Math.min(1, 0.09 + 0.91 * u ** 0.72)) ** 0.8 * (near ? 0.88 + 0.2 * tuft(a, y) : 1);
    out.set(Math.cos(a) * R, 0.5 + y, Math.sin(a) * R);
  }), (p, n, out) => {
    const k = near ? tuft(Math.atan2(p.z, p.x), p.y - 0.5) : 0.6;
    out.set('#1d4d20').lerp(C('#5f9a38'), clamp01(0.12 + 0.5 * k + n.y * 0.3 + 0.1 * (p.y / H)));
  }, 0.96);
}

export function olive(b: Builder, detail: Detail): void {
  const near = detail === 'near';
  const sides = near ? 9 : 5;
  const bark: Paint = (p, n, out) => out.set('#6e4022').lerp(C('#b27c4c'), clamp01(0.45 + n.y * 0.3 + 0.25 * Math.sin(p.x * 17 + p.z * 13 + p.y * 3)));
  b.add(surface(near ? 9 : 4, near ? 12 : 6, (u, v, out) => {
    const a = v * 6.283 + u * 1.1;
    const R = (0.42 + 0.5 * Math.exp(-u * 6)) * (1 + 0.13 * Math.sin(v * 6.283 * 4));
    out.set(Math.cos(a) * R + 0.2 * Math.sin(u * 2.6), u * 2.1 - 0.1, Math.sin(a) * R);
  }), bark, 0.88);
  for (const [x, y, z] of [[1.5, 3.5, 0.4], [-1.2, 3.6, 0.3], [0.3, 3.7, -1.2]]) b.add(tube([[0.12, 1.6, 0], [x * 0.5, 2.5, z * 0.5], [x, y, z]], 0.25, near ? 5 : 2, sides), bark, 0.88);
  const r = rng(31);
  const paint: Paint = (_p, n, out) => out.set('#4c6428').lerp(C('#b3bd6c'), clamp01(n.y * 0.5 + 0.42));
  const g = near ? sphere(10, 7) : sphere(7, 5);
  const n = near ? 24 : 12;
  b.add(g, '#50682c', 0.96, mat(0, 4.1, 0, 0, 0, 0, 2.2, 1.35, 1.9));
  for (let i = 0; i < n; i++) {
    const y = 1 - (1.5 * (i + 0.5)) / n;
    const a = i * 2.39996;
    const w = Math.sqrt(1 - y * y);
    const k = (near ? 0.82 : 1.02) * (0.85 + r() * 0.35);
    b.add(g, paint, 0.96, mat(Math.cos(a) * w * 2.35, 4.2 + y * 1.45, Math.sin(a) * w * 2.05, 0, 0, 0, k, k * 0.88, k));
  }
}

/** Árvore de folhas grandes que faz sombra na beira da pista. */
export function shadeTree(b: Builder, detail: Detail): void {
  const near = detail === 'near';
  const bark: Paint = (p, n, out) => out.set('#7a3f1f').lerp(C('#b36c3a'), clamp01(0.5 + n.y * 0.3 + 0.22 * Math.sin(p.y * 5 + p.x * 9)));
  const s = near ? 9 : 5;
  b.add(surface(near ? 8 : 4, s + 2, (u, v, out) => {
    const R = 0.42 + 0.45 * Math.exp(-u * 7);
    out.set(Math.cos(v * 6.283) * R + 0.25 * Math.sin(u * 3), u * 4 - 0.1, Math.sin(v * 6.283) * R);
  }), bark, 0.86);
  for (const [x, y, z] of [[2.4, 5.9, 0.7], [-2.2, 5.7, 0.5], [0.4, 6.4, -1.9], [0.5, 6.1, 2.2]]) b.add(tube([[0.1, 3.3, 0], [x * 0.5, 4.7, z * 0.4], [x, y, z]], 0.24, near ? 5 : 2, s - 2), bark, 0.86);
  const r = rng(9);
  const balls = [[0, 7.4, 0, 2.3], [2.5, 6.3, 0.6, 1.8], [-2.4, 6.2, 0.4, 1.8], [0.4, 6.2, 2.2, 1.75], [0.2, 6.4, -2.2, 1.8]];
  const dir = new THREE.Vector3();
  for (const [x, y, z, R] of balls) {
    b.add(near ? sphere(9, 6) : sphere(7, 5), (_p, n, out) => out.copy(DEEP).lerp(MID, clamp01(n.y * 0.5 + (near ? 0.15 : 0.5))), 0.9, mat(x, y, z, 0, 0, 0, R * 0.86));
    const n = near ? 44 : 15;
    for (let i = 0; i < n; i++) {
      const h = 1 - (2 * (i + 0.5)) / n;
      const a = i * 2.39996 + x;
      const w = Math.sqrt(1 - h * h);
      dir.set(Math.cos(a) * w, h, Math.sin(a) * w);
      const [px, py, pz] = [x + dir.x * R * 0.95, y + dir.y * R * 0.95, z + dir.z * R * 0.95];
      if (balls.some((q) => q[0] !== x && Math.hypot(q[0] - px, q[1] - py, q[2] - pz) < q[3] * 0.85)) continue;
      dir.y += 0.35;
      leafAt(b, px, py, pz, dir, (near ? 0.56 : 0.95) * (0.85 + r() * 0.35), 0.36 + h * 0.3 + (r() - 0.5) * 0.24, (r() - 0.5) * 1.2, true);
    }
  }
}

/** Moita de folhas claras. */
export function bush(b: Builder, detail: Detail): void {
  const near = detail === 'near';
  const r = rng(19);
  const balls = [[0, 0.5, 0, 0.72], [0.78, 0.34, 0.15, 0.52], [-0.76, 0.38, 0.05, 0.55], [0.1, 0.3, 0.6, 0.48]];
  const dir = new THREE.Vector3();
  for (const [x, y, z, R] of balls) {
    b.add(near ? sphere(8, 5) : sphere(7, 4), (_p, n, out) => out.set('#4d7a22').lerp(C('#a9bd3e'), clamp01(n.y * 0.55 + (near ? 0.2 : 0.42))), 0.95, mat(x, y, z, 0, 0, 0, R * (near ? 0.9 : 1.05)));
    for (let i = 0; near && i < 16; i++) {
      const h = 1 - (1.35 * (i + 0.5)) / 16;
      const a = i * 2.39996 + x;
      const w = Math.sqrt(1 - h * h);
      dir.set(Math.cos(a) * w, h + 0.25, Math.sin(a) * w);
      leafAt(b, x + Math.cos(a) * w * R, y + h * R, z + Math.sin(a) * w * R, dir, R * (0.3 + r() * 0.12), 0.36 + h * 0.34 + (r() - 0.5) * 0.2, (r() - 0.5) * 2, true);
    }
  }
}

// ---------- flores ----------

function poppyHead(b: Builder, near: boolean): void {
  if (!near) {
    b.add(new THREE.SphereGeometry(1, 7, 3, 0, 6.283, 0, 1.7), '#f4472b', 0.6, mat(0, 0, 0, 0, 0, 0, 0.27, 0.13, 0.27));
    b.add(sphere(4, 3), '#e9b52c', 0.6, mat(0, 0.12, 0, 0, 0, 0, 0.08, 0.05, 0.08));
    return;
  }
  // copo de pétalas largas: sobe por fora até a borda ondulada e volta por dentro
  const lobes = (a: number) => Math.abs(Math.sin(a * 2.5)) ** 0.6;
  b.add(surface(6, 20, (u, v, out) => {
    const a = v * 6.283;
    const q = u < 0.5 ? u * 2 : 2 - u * 2;
    const R = 0.37 * q * (0.84 + 0.16 * lobes(a) * q);
    out.set(Math.cos(a) * R, 0.2 * q ** 2.2 + (u < 0.5 ? -0.02 : 0.015) + 0.05 * q * lobes(a), Math.sin(a) * R);
  }), (p, _n, out) => {
    const q = Math.hypot(p.x, p.z) / 0.37;
    out.set('#a81c10').lerp(C('#ff5832'), clamp01(q * 1.05 - 0.02) * (0.62 + 0.38 * lobes(Math.atan2(p.z, p.x))));
  }, 0.55);
  b.add(sphere(9, 5), '#d9b13a', 0.6, mat(0, 0.06, 0, 0, 0, 0, 0.075, 0.06, 0.075));
  for (let i = 0; i < 8; i++) b.add(sphere(4, 3), '#4a2412', 0.6, mat(Math.cos(i * 0.785) * 0.1, 0.075, Math.sin(i * 0.785) * 0.1, 0, 0, 0, 0.022));
}

/** Tufo de papoulas com folhas compridas. */
export function poppies(b: Builder, detail: Detail): void {
  const near = detail === 'near';
  const blade = surface(near ? 3 : 1, near ? 4 : 3, (u, v, out) => {
    const w = 0.075 * Math.sin(Math.PI * (0.2 + 0.78 * u));
    out.set(Math.cos(v * 6.283) * w, u * 0.62, u * u * 0.28 + Math.sin(v * 6.283) * 0.014);
  });
  const green: Paint = (p, _n, out) => out.set('#3f7a20').lerp(C('#9cc23c'), clamp01(p.y * 1.6));
  for (let i = 0; i < (near ? 11 : 5); i++) b.add(blade, green, 0.7, mat(Math.cos(i * 2.4) * 0.3, 0, Math.sin(i * 2.4) * 0.22, 0, i * 2.4, 0, 1, 0.8 + (i % 3) * 0.2, 1));
  const heads = [[0, 0.82, 0.05, 1.15], [0.42, 0.62, 0.2, 0.95], [-0.42, 0.66, 0.12, 1], [0.16, 0.5, 0.42, 0.8], [-0.2, 0.74, -0.32, 0.85]];
  for (const [x, h, z, k] of near ? heads : heads.slice(0, 4)) {
    b.add(new THREE.CylinderGeometry(0.018, 0.024, h, 3, 1, true), '#4f8a2a', 0.8, mat(x, h / 2, z));
    b.at(mat(x, h, z, 0.55, x * 1.2, 0, k), () => poppyHead(b, near));
  }
}

/** Gerânios: folhas verdes com bolinhas vermelhas por cima, na largura `w`. */
function geraniums(b: Builder, w: number): void {
  const n = Math.max(coarse ? 2 : 3, Math.round(w / (coarse ? 0.5 : 0.26)));
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * w;
    b.add(sphere(7, 5), (_p, q, out) => out.set('#2f6a1f').lerp(C('#7fb233'), clamp01(q.y * 0.5 + 0.4)), 0.95, mat(x, 0.08, 0, 0, 0, 0, 0.2, 0.17, 0.2));
    for (let k = 0; k < 3; k++) b.add(sphere(7, 5), (_p, q, out) => out.set('#b81f16').lerp(C('#f2492f'), clamp01(q.y * 0.5 + 0.55)), 0.75, mat(x + Math.cos(k * 2.1 + i) * 0.11, 0.24 + (k % 2) * 0.05, Math.sin(k * 2.1 + i) * 0.11, 0, 0, 0, 0.105));
  }
}

export function pot(b: Builder): void {
  b.add(new THREE.LatheGeometry(V2([[0, 0], [0.3, 0], [0.42, 0.42], [0.45, 0.55], [0.53, 0.56], [0.53, 0.7], [0.42, 0.7], [0.4, 0.6], [0, 0.6]]), 18), (p, _n, out) => out.set('#a94d24').lerp(C('#e07c42'), clamp01(p.y * 1.3 + 0.2)), 0.75);
  b.at(mat(0, 0.68, 0), () => geraniums(b, 0.7));
  b.at(mat(0, 0.66, 0, 0, 1.57, 0), () => geraniums(b, 0.7));
}

export function barrel(b: Builder): void {
  const R = (y: number) => 0.5 + 0.13 * Math.cos((y - 0.65) * 2.2);
  const pts = Array.from({ length: 9 }, (_, i) => [R((i / 8) * 1.3), (i / 8) * 1.3]);
  b.add(new THREE.LatheGeometry(V2([...pts, [0.46, 1.3], [0.46, 1.22], [0, 1.22]]), 24), (p, _n, out) => out.set('#8a4a24').lerp(C('#c07c44'), 0.35 + 0.35 * Math.sin(Math.atan2(p.z, p.x) * 12)), 0.7);
  for (const y of [0.16, 0.42, 0.9, 1.14]) b.add(new THREE.CylinderGeometry(R(y) + 0.025, R(y) + 0.025, 0.09, 24, 1, true), '#5d5148', 0.45, mat(0, y, 0));
}

// ---------- pedra, cerca e feno ----------

/** Comprimento de um gomo do muro, ao longo de X. */
export const WALL = 2.3;
export function wall(b: Builder, detail: Detail, seed = 5): void {
  const near = detail === 'near';
  const r = rng(seed);
  const stone = (x: number, y: number, w: number, h: number, d: number) => {
    const c = C(STONES[Math.floor(r() * 4)]).multiplyScalar(0.82 + 0.16 * y + r() * 0.08);
    if (near) b.add(box(w, h, d, 0.13), (_p, n, out) => out.copy(c).multiplyScalar(0.86 + 0.18 * n.y), 0.93, mat(x, y, 0, 0, (r() - 0.5) * 0.07, (r() - 0.5) * 0.05));
    else b.add(new THREE.BoxGeometry(w, h, d), c, 0.93, mat(x, y, 0));
  };
  b.add(new THREE.BoxGeometry(WALL + 0.1, 0.8, 0.42), '#8f6d4b', 0.95, mat(0, 0.4, 0));
  const course = (cuts: number[], y: number, h: number, d: number) => {
    for (let i = 0; i < cuts.length - 1; i++) stone(((cuts[i] + cuts[i + 1]) / 2 - 0.5) * WALL, y, (cuts[i + 1] - cuts[i]) * WALL - (near ? 0.03 : 0.05), h, d);
  };
  course([0, 0.4, 0.68, 1], 0.2, 0.44, 0.62);
  course([0, 0.24, 0.6, 1], 0.58, 0.38, 0.58);
  course([0, 0.35, 0.69, 1], 0.92, 0.36, 0.74);
}

export function pillar(b: Builder, detail: Detail): void {
  const near = detail === 'near';
  const B = (w: number, h: number, d: number, k: number) => (near ? box(w, h, d, k) : new THREE.BoxGeometry(w, h, d));
  for (let i = 0; i < 3; i++) b.add(B(0.92 - i * 0.03, 0.5, 0.92 - i * 0.03, 0.14), STONES[(i * 2 + 1) % 4], 0.93, mat(0, 0.24 + i * 0.47, 0, 0, (i - 1) * 0.05, 0));
  b.add(B(1.16, 0.42, 1.16, 0.18), '#eed2a8', 0.93, mat(0, 1.6, 0));
}

/** Cerca de toras, um gomo ao longo de X. */
export const FENCE = 2.6;
export function fence(b: Builder, detail: Detail): void {
  const n = detail === 'near' ? 10 : 5;
  const paint: Paint = (p, _n, out) => out.set('#7c3f1f').lerp(C(WOOD_LIGHT), clamp01(p.y + 0.55));
  b.add(new THREE.CylinderGeometry(0.2, 0.23, 1.35, n, 1, true), paint, 0.82, mat(-FENCE / 2, 0.6, 0));
  b.add(sphere(n, 4), '#c98750', 0.82, mat(-FENCE / 2, 1.27, 0, 0, 0, 0, 0.205, 0.08, 0.205));
  for (const [y, t] of [[0.42, 0.02], [0.9, -0.03]]) b.add(new THREE.CylinderGeometry(0.095, 0.105, FENCE, n - 2, 1, true).rotateZ(Math.PI / 2), WOOD, 0.82, mat(0, y, 0, 0, 0, t));
}

export function hayBale(b: Builder, detail: Detail): void {
  const near = detail === 'near';
  const [L, R] = [2.0, 1.15];
  const [dark, light] = [C('#c98a24'), C('#f6cf62')];
  const r = rng(4);
  const tone = Array.from({ length: 64 }, () => r());
  b.add(surface(near ? 22 : 5, near ? 34 : 12, (u, v, out) => {
    const e = Math.min(u, 1 - u);
    const q = R * (e < 0.08 ? 0.93 + 0.07 * (e / 0.08) : 1) * (1 + 0.012 * Math.sin(u * 60));
    out.set((u - 0.5) * L, R + Math.cos(v * 6.283) * q, Math.sin(v * 6.283) * q);
  }), (p, _n, out) => {
    const i = Math.floor((p.x / L + 0.5) * 21.9);
    out.copy(dark).lerp(light, 0.3 + 0.5 * tone[Math.abs(i * 7 + Math.floor(Math.atan2(p.z, p.y - R) * 3)) % 64] + 0.2 * (p.y / (2 * R)));
  }, 0.93);
  // pontas enroladas em espiral
  const [rings, seg] = near ? [16, 34] : [4, 12];
  for (const s of [-1, 1]) {
    b.add(new THREE.RingGeometry(0.001, R * 0.94, seg, rings), (p, _n, out) => {
      const q = Math.hypot(p.x, p.y) / (R * 0.94);
      out.copy(dark).lerp(light, near ? 0.15 + 0.75 * (0.5 + 0.5 * Math.sin(q * 26 + Math.atan2(p.y, p.x))) : 0.6);
    }, 0.93, mat((s * L) / 2, R, 0, 0, (s * Math.PI) / 2, 0));
  }
}

// ---------- telhados ----------

/** Uma água do telhado: beiral em z = 0, subindo para -Z até a cumeeira. */
function slope(b: Builder, eave: number, ridge: number, run: number, rise: number, want: Detail, seed: number): void {
  const detail = coarse ? 'far' : want;
  const L = Math.hypot(run, rise);
  const r = rng(seed);
  b.at(mat(0, 0, 0, -Math.atan2(run, rise), 0, 0), () => {
    const plate = new THREE.Shape(V2([[-eave, 0], [eave, 0], [ridge + 0.001, L], [-ridge - 0.001, L]]));
    b.add(new THREE.ShapeGeometry(plate), '#a8421f', 0.85);
    const wide = detail === 'near' ? 0.46 : coarse ? 0.6 : 0.95;
    const cols = Math.max(1, Math.round((eave * 2) / wide));
    const w = (eave * 2) / cols;
    const reach = (x: number) => (Math.abs(x) <= ridge ? L : (L * (eave - Math.abs(x))) / Math.max(0.01, eave - ridge));
    for (let i = 0; i < cols; i++) {
      const x = (i + 0.5) * w - eave;
      const top = reach(x);
      if (detail === 'far') {
        b.add(new THREE.CylinderGeometry(w * 0.42, w * 0.46, top, 3, 1, true, -Math.PI / 2, Math.PI), TILES[(i * 3) % 4], 0.8, mat(x, top / 2, 0, 0, 0, 0, 1, 1, 0.6));
        continue;
      }
      const rows = Math.max(1, Math.round(top / 0.72));
      const h = top / rows;
      for (let k = 0; k < rows; k++) {
        const c = C(TILES[Math.floor(r() * 4)]).multiplyScalar(0.92 + r() * 0.14);
        b.add(new THREE.CylinderGeometry(w * 0.4, w * 0.52, h * 1.12, 6, 1, true, -Math.PI / 2, Math.PI), (p, _n, out) => out.copy(c).multiplyScalar(0.72 + 0.32 * clamp01(p.z / (w * 0.4))), 0.72, mat(x, (k + 0.5) * h - 0.04, 0.02, 0.07));
        // boca da telha, só na beirada: as de cima ficam cobertas
        if (!k) b.add(new THREE.CircleGeometry(w * 0.52, 6, 0, Math.PI).rotateX(Math.PI / 2), '#7a2f16', 0.9, mat(x, (k + 0.5) * h - 0.04 - h * 0.55, 0.0, 0, 0, 0));
      }
    }
  });
}

/** Telhas de cumeeira entre dois pontos. */
function ridgeTiles(b: Builder, a: number[], c: number[], size: number, detail: Detail): void {
  const from = new THREE.Vector3(...(a as [number, number, number]));
  const d = new THREE.Vector3(...(c as [number, number, number])).sub(from);
  const L = d.length();
  if (L < 0.1) return;
  const n = detail === 'near' && !coarse ? Math.max(1, Math.round(L / 0.62)) : 1;
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
  for (let i = 0; i < n; i++) {
    const at = from.clone().addScaledVector(d, (i + 0.5) / n);
    b.add(new THREE.CylinderGeometry(size * 0.85, size, (L / n) * 1.1, detail === 'near' && !coarse ? 9 : 4), TILES[(i * 3 + 1) % 4], 0.72, new THREE.Matrix4().compose(at, q, new THREE.Vector3(1, 1, 1)));
  }
}

/** Telhado de quatro águas sobre um retângulo W × D (já com o beiral); base em y = 0. */
function hipRoof(b: Builder, W: number, D: number, rise: number, detail: Detail): void {
  const h = D / 2;
  const k = Math.max(0, W / 2 - h);
  if (detail === 'near') b.add(box(W, 0.2, D, 0.08), '#b98a5a', 0.85, mat(0, -0.08, 0));
  for (const s of [0, 1]) {
    b.at(mat(0, 0, s ? -h : h, 0, s * Math.PI, 0), () => slope(b, W / 2, k, h, rise, detail, 3 + s));
    b.at(mat(s ? -W / 2 : W / 2, 0, 0, 0, s ? -Math.PI / 2 : Math.PI / 2, 0), () => slope(b, h, 0, h, rise, detail, 7 + s));
  }
  const size = detail === 'near' ? 0.2 : 0.24;
  ridgeTiles(b, [-k, rise, 0], [k, rise, 0], size, detail);
  for (const x of [-1, 1]) for (const z of [-1, 1]) ridgeTiles(b, [(x * W) / 2, 0.05, z * h], [x * k, rise, 0], size, detail);
}

// ---------- casas ----------

const PLASTER = '#ffd99c';
const plaster = (h: number): Paint => (p, _n, out) => out.set('#dda868').lerp(C(PLASTER), clamp01((p.y + h / 2) / (h * 0.5) + 0.1));

const arch = (w: number, h: number): THREE.Shape => {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(-w / 2, h - w / 2);
  s.absarc(0, h - w / 2, w / 2, Math.PI, 0, true);
  s.lineTo(w / 2, 0);
  s.closePath();
  return s;
};

/** Janela em arco com moldura de pedra; a parede fica em z = 0. */
function archWindow(b: Builder, w: number, h: number, extra: { shutters?: boolean; flowers?: boolean } = {}): void {
  b.add(extrude(arch(w + 0.36, h + 0.3), 0.14, 0.05, 8, 1), '#e2bf8f', 0.85, mat(0, -0.12, 0.02));
  b.add(extrude(arch(w, h), 0.2, 0.02, 8, 1), '#4b2c1e', 0.35, mat(0, 0, 0.03));
  b.add(slat(0.09, h - 0.05, 0.08), '#8a5630', 0.7, mat(0, h / 2, 0.16));
  for (const y of [0.36, 0.68]) b.add(slat(w - 0.04, 0.08, 0.08), '#8a5630', 0.7, mat(0, h * y, 0.16));
  if (extra.shutters) {
    for (const s of [-1, 1]) {
      const x = s * (w * 0.86 + 0.1);
      b.add(box(w * 0.55, h * 0.96, 0.12, 0.05), SHUTTER, 0.6, mat(x, h * 0.48, 0.14, 0, -s * 0.2, 0));
      for (let i = 0; i < 6; i++) b.add(slat(w * 0.4, 0.09, 0.06), '#4a9c62', 0.6, mat(x, h * (0.13 + i * 0.14), 0.22, 0.3, -s * 0.2, 0));
    }
  }
  if (extra.flowers) {
    b.add(box(w * 1.35, 0.32, 0.44, 0.08), TERRACOTTA, 0.75, mat(0, -0.36, 0.34));
    b.at(mat(0, -0.16, 0.36), () => geraniums(b, w * 1.3));
  }
}

function doorway(b: Builder, w: number, h: number): void {
  b.add(extrude(arch(w + 0.5, h + 0.28), 0.2, 0.05, 10, 1), '#dfbc8c', 0.88, mat(0, 0, 0.02));
  b.add(extrude(arch(w, h), 0.2, 0.02, 10, 1), '#8a4a25', 0.7, mat(0, 0, 0.1));
  for (let i = 1; i < 4; i++) b.add(slat(0.035, h * 0.8, 0.03), '#5f3018', 0.8, mat((i / 4 - 0.5) * w, h * 0.4, 0.22));
  b.add(sphere(7, 5), '#e8b340', 0.35, mat(w * 0.3, h * 0.45, 0.25, 0, 0, 0, 0.07));
}

/** Pedras aparentes nos cantos e soltas na parede da frente. */
function quoins(b: Builder, w: number, h: number, d: number, seed: number, loose: number): void {
  const r = rng(seed);
  for (const x of [-1, 1]) for (const z of [-1, 1])
    for (let y = 0.3, i = 0; y < h - 0.3; y += 0.62, i++) {
      if (r() < 0.25) continue;
      const long = i % 2 ? 0.95 : 0.6;
      b.add(box(long, 0.5, i % 2 ? 0.6 : 0.95, 0.1), STONES[Math.floor(r() * 4)], 0.93, mat(x * (w / 2 - long / 2 + 0.06), y, z * (d / 2 - (i % 2 ? 0.3 : 0.475) + 0.06)));
    }
  for (let i = 0; i < loose; i++) b.add(slat(0.5 + r() * 0.4, 0.28 + r() * 0.12, 0.12), STONES[Math.floor(r() * 4)], 0.93, mat((r() - 0.5) * (w - 1), 0.4 + r() * (h - 0.8), (r() < 0.6 ? 1 : -1) * (d / 2 + 0.01)));
}

/** Trepadeira na parede (plano z = 0): folhas em volta de um caminho de pontos (x, y, largura). */
function ivy(b: Builder, path: number[][], count: number, seed: number): void {
  const r = rng(seed);
  const dir = new THREE.Vector3();
  const big = coarse ? 1.45 : 1;
  if (coarse) count = Math.ceil(count / 2);
  for (let i = 0; i < count; i++) {
    const f = (i / count) * (path.length - 1);
    const k = Math.floor(f);
    const t = f - k;
    const [a, c] = [path[k], path[Math.min(path.length - 1, k + 1)]];
    const w = a[2] + (c[2] - a[2]) * t;
    const x = a[0] + (c[0] - a[0]) * t + (r() - 0.5) * 2 * w;
    const y = a[1] + (c[1] - a[1]) * t + (r() - 0.5) * 2 * w;
    dir.set((r() - 0.5) * 0.7, 0.25 + (r() - 0.5) * 0.5, 1);
    leafAt(b, x, y, 0.12 + r() * 0.22, dir, (0.27 + r() * 0.15) * big, 0.35 + r() * 0.45, (r() - 0.5) * 1.4, coarse);
  }
}

/** Copa de parreira sobre uma treliça de w × d, com cachos pendurados. */
function vineRoof(b: Builder, w: number, d: number, leaves: number, bunches: number, seed: number): void {
  const r = rng(seed);
  const dir = new THREE.Vector3();
  const nx = Math.ceil(w / 0.95);
  const nz = Math.ceil(d / 0.95);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++)
    b.add(sphere(7, 4), (_p, n, out) => out.copy(DEEP).lerp(MID, clamp01(n.y * 0.6 + 0.15)), 0.9, mat(((i + 0.5) / nx - 0.5) * w, 0.12, ((j + 0.5) / nz - 0.5) * d, 0, 0, 0, 0.62, 0.26, 0.62));
  if (coarse) leaves = Math.ceil(leaves / 2);
  for (let i = 0; i < leaves; i++) {
    const x = (r() - 0.5) * (w + 0.5);
    const z = (r() - 0.5) * (d + 0.5);
    const e = Math.max(Math.abs(x) / (w / 2), Math.abs(z) / (d / 2));
    const rim = e > 0.88;
    dir.set(rim ? x / w : (r() - 0.5) * 0.6, rim ? 0.25 : 1, rim ? z / d + 0.1 : 0.3 + (r() - 0.5) * 0.6);
    leafAt(b, x, rim ? 0.05 + (r() - 0.7) * 0.5 : 0.36 + r() * 0.12, z, dir, (0.3 + r() * 0.14) * (coarse ? 1.4 : 1), 0.4 + r() * 0.4, (r() - 0.5) * 1.6, coarse);
  }
  for (let i = 0; i < bunches; i++) {
    const front = i % 3 !== 2;
    b.at(mat(((i + 0.5) / bunches - 0.5) * w * 0.94, -0.12, front ? d / 2 - 0.1 : (r() - 0.5) * d * 0.7, 0, 0, 0, 1.25 + r() * 0.3), () => grapes(b, 'near', i + 2));
  }
}

const post: Paint = (p, _n, out) => out.set('#74391b').lerp(C(WOOD_LIGHT), clamp01(p.y * 0.25 + 0.5));

/** A casa de pedra da ilustração, com torre, varanda em arcos, caramanchão e terraço. */
export function farmhouse(b: Builder): void {
  // terraço de pedra
  b.add(box(23, 0.9, 7.6, 0.12), '#d6b088', 0.92, mat(1.6, 0.27, 6.4));
  b.add(box(23, 0.5, 9, 0.1), '#cfa87c', 0.92, mat(1.6, 0.42, -0.5));
  const r = rng(15);
  for (let i = 0; i < 12; i++) for (let j = 0; j < 4; j++)
    b.add(slat(1.75, 0.08, 1.65), STONES[Math.floor(r() * 4)], 0.92, mat(-8.9 + i * 1.9 + (j % 2) * 0.3, 0.73, 3.6 + j * 1.8, 0, (r() - 0.5) * 0.12, 0));
  for (let i = 0; i < 9; i++) b.at(mat(-8.3 + i * WALL * 1.07, 0, 10.1, 0, 0, 0, 1.07), () => wall(b, 'near', 5 + i));
  for (const x of [-9.6, 12.6]) b.at(mat(x, 0, 10.1), () => pillar(b, 'near'));
  b.at(mat(0, 0.7, 0), () => {
    // corpo principal
    b.at(mat(-2.2, 0, 0), () => {
      const [W, H, D] = [11, 5.6, 7];
      b.add(box(W, H, D, 0.16), plaster(H), 0.88, mat(0, H / 2, 0));
      quoins(b, W, H, D, 21, 16);
      b.at(mat(0, H, 0), () => hipRoof(b, W + 1.5, D + 1.5, 2.1, 'near'));
      b.at(mat(0, 0, D / 2 + 0.02), () => {
        b.at(mat(-3.9, 1.55, 0), () => archWindow(b, 1.25, 1.75, { flowers: true }));
        b.at(mat(-0.2, 2.95, 0), () => archWindow(b, 1.15, 1.75, { shutters: true, flowers: true }));
        for (const x of [2.55, 3.55]) b.at(mat(x, 3.95, 0), () => archWindow(b, 0.55, 1.0));
        b.at(mat(0.35, 0, 0), () => doorway(b, 1.25, 2.1));
        ivy(b, [[-5.6, 5.0, 0.55], [-4.2, 5.15, 0.5], [-2.7, 4.7, 0.6], [-2.2, 3.5, 0.5], [-2.0, 2.2, 0.42], [-1.6, 0.6, 0.36]], 150, 33);
        // lampião
        b.add(box(0.1, 0.1, 0.4, 0.03), '#3b2a22', 0.5, mat(1.65, 2.75, 0.2));
        b.add(new THREE.CylinderGeometry(0.17, 0.12, 0.42, 6), '#ffd571', 0.4, mat(1.65, 2.42, 0.38));
        b.add(new THREE.ConeGeometry(0.26, 0.2, 6), '#3b2a22', 0.5, mat(1.65, 2.72, 0.38));
      });
      for (const s of [-1, 1]) for (const z of [-1.5, 1.4]) b.at(mat((s * W) / 2, 2.9, z, 0, (s * Math.PI) / 2, 0), () => archWindow(b, 1, 1.6, { shutters: true }));
      for (const x of [-3.3, 0, 3.3]) b.at(mat(x, 2.7, -D / 2, 0, Math.PI, 0), () => archWindow(b, 1.1, 1.6, { shutters: true, flowers: x === 0 }));
      // torre
      b.at(mat(-1.3, H + 0.9, 0), () => {
        b.add(box(3.6, 3, 3.6, 0.14), plaster(3), 0.88, mat(0, 1.5, 0));
        for (let i = 0; i < 4; i++) b.at(mat(0, 0, 0, 0, (i * Math.PI) / 2, 0), () => {
          for (const x of [-0.65, 0.65]) b.at(mat(x, 1.35, 1.81), () => archWindow(b, 0.55, 0.95));
        });
        b.at(mat(0, 3, 0), () => hipRoof(b, 4.7, 4.7, 1.25, 'near'));
      });
    });
    // varanda com arcos
    b.at(mat(4.6, 0, 3.0), () => {
      const [W, D, H] = [6.2, 5.2, 3.35];
      const front = new THREE.Shape(V2([[-W / 2, 0], [W / 2, 0], [W / 2, H], [-W / 2, H]]));
      for (const x of [-1.45, 1.45]) front.holes.push(new THREE.Path(arch(2.05, 2.7).getPoints(10).map((p) => new THREE.Vector2(p.x + x, p.y + 0.001))));
      b.add(extrude(front, 0.6, 0.06, 8, 1), plaster(-H), 0.88, mat(0, 0, D / 2 - 0.3));
      const side = new THREE.Shape(V2([[-D / 2, 0], [D / 2, 0], [D / 2, H], [-D / 2, H]]));
      side.holes.push(new THREE.Path(arch(2.6, 2.8).getPoints(10).map((p) => new THREE.Vector2(p.x, p.y + 0.001))));
      b.add(extrude(side, 0.6, 0.06, 8, 1), plaster(-H), 0.88, mat(W / 2 - 0.3, 0, 0, 0, Math.PI / 2, 0));
      for (const x of [-1.45, 1.45]) for (let i = 0; i <= 8; i++) {
        const a = Math.PI * (i / 8);
        b.add(box(0.42, 0.42, 0.7, 0.08), STONES[(i * 3) % 4], 0.92, mat(x + Math.cos(a) * 1.18, 1.68 + Math.sin(a) * 1.18, D / 2 - 0.28, 0, 0, a));
      }
      for (const x of [-2.85, 0, 2.85]) b.add(box(0.95, 0.34, 0.95, 0.1), '#e4c498', 0.92, mat(x, 0.17, D / 2 - 0.28));
      b.add(new THREE.BoxGeometry(W - 0.4, H, 0.2), '#a77c50', 0.95, mat(0, H / 2, -1.9));
      b.at(mat(-1.45, 0, -1.78), () => doorway(b, 1.3, 2.2));
      b.at(mat(0, H + 0.02, D / 2 + 0.45), () => slope(b, W / 2 + 0.4, W / 2 + 0.4, D * 0.72, 1.45, 'near', 12));
      b.at(mat(0, H + 0.02, -D / 2 - 2.05, 0, Math.PI, 0), () => slope(b, W / 2 + 0.4, W / 2 + 0.4, D * 0.72, 1.45, 'near', 13));
      ridgeTiles(b, [-W / 2 - 0.4, H + 1.45, -0.7], [W / 2 + 0.4, H + 1.45, -0.7], 0.21, 'near');
      b.add(new THREE.BoxGeometry(W - 0.2, H + 0.6, 2.6), plaster(H), 0.88, mat(0, H / 2, -3.2));
      b.at(mat(1.35, 0, 0.6), () => pot(b));
    });
    // caramanchão
    b.at(mat(10.2, 0, 2.6), () => {
      for (const x of [-2, 2]) for (const z of [-2.3, 0, 2.3]) b.add(new THREE.CylinderGeometry(0.17, 0.2, 3.1, 9), post, 0.8, mat(x, 1.55, z));
      for (const x of [-2, 2]) b.add(box(0.26, 0.26, 5.6, 0.08), WOOD, 0.8, mat(x, 3.15, 0));
      for (let i = 0; i < 6; i++) b.add(box(5.2, 0.18, 0.18, 0.05), WOOD_LIGHT, 0.8, mat(0, 3.34, (i - 2.5) * 0.98));
      b.at(mat(0, 3.45, 0), () => vineRoof(b, 4.8, 5.4, 170, 9, 41));
    });
    for (const [x, z, k] of [[0.6, 5.2, 1.15], [8.2, 6.2, 1.15], [-6.6, 5, 0.9], [3.1, 6.4, 0.8]]) b.at(mat(x, 0, z, 0, x, 0, k), () => pot(b));
    b.at(mat(-4.4, 0, 5.2, 0, 0, 0, 1.15), () => barrel(b));
    b.at(mat(-5.9, 0, 4.4, 0, 1, 0, 1.0), () => barrel(b));
  });
}

/** Casa menor do povoado de pedra. */
export function cottage(b: Builder, w: number, h: number, d: number, seed: number): void {
  b.add(box(w, h, d, 0.16), plaster(h), 0.88, mat(0, h / 2, 0));
  quoins(b, w, h, d, seed, 9);
  b.at(mat(0, h, 0), () => hipRoof(b, w + 1.1, d + 1.1, d * 0.29, 'near'));
  for (const s of [0, 1]) b.at(mat(0, 0, s ? -d / 2 : d / 2, 0, s * Math.PI, 0), () => {
    b.at(mat(0, 0, 0), () => doorway(b, 1.3, 2.2));
    for (const x of [-1, 1]) b.at(mat(x * w * 0.31, 1.3, 0), () => archWindow(b, 0.95, 1.45, { shutters: true, flowers: true }));
    if (h > 5) for (const x of [-1, 0, 1]) b.at(mat(x * w * 0.29, 3.7, 0), () => archWindow(b, 0.8, 1.2));
    ivy(b, [[-w / 2 + 0.4, 0.4, 0.3], [-w / 2 + 0.5, h * 0.55, 0.42], [-w / 2 + 1.1, h - 0.6, 0.5]], 34, seed + s);
  });
  for (const s of [-1, 1]) b.at(mat((s * w) / 2, 1.5, 0, 0, (s * Math.PI) / 2, 0), () => archWindow(b, 0.95, 1.45, { shutters: true }));
}

/** Poço de pedra com telhadinho, no meio do povoado. */
export function well(b: Builder): void {
  for (let j = 0; j < 3; j++) for (let i = 0; i < 9; i++) {
    const a = ((i + (j % 2) / 2) / 9) * 6.283;
    b.add(box(0.82, 0.38, 0.4, 0.1), STONES[(i * 2 + j) % 4], 0.93, mat(Math.sin(a) * 1.1, 0.2 + j * 0.37, Math.cos(a) * 1.1, 0, a, 0));
  }
  b.add(new THREE.CylinderGeometry(0.95, 0.95, 0.1, 16), '#3f7f9a', 0.2, mat(0, 0.7, 0));
  for (const x of [-1.1, 1.1]) b.add(new THREE.CylinderGeometry(0.1, 0.12, 2.8, 8), WOOD, 0.8, mat(x, 1.5, 0));
  b.at(mat(0, 2.75, 0), () => hipRoof(b, 3.2, 2.2, 0.8, 'near'));
}

/** Prédio simples da vila distante. */
function block(b: Builder, x: number, z: number, w: number, d: number, h: number, y = 0): void {
  b.at(mat(x, y, z), () => {
    b.add(new THREE.BoxGeometry(w, h + 3, d), plaster(h), 0.9, mat(0, h / 2 - 1.5, 0));
    b.at(mat(0, h, 0), () => hipRoof(b, Math.max(w, d) + 1, Math.min(w, d) + 1, Math.min(w, d) * 0.26, 'far'));
    for (let s = 0; s < 4; s++) {
      const len = s % 2 ? d : w;
      b.at(mat(0, 0, 0, 0, (s * Math.PI) / 2, 0), () => {
        const n = Math.max(1, Math.round(len / 2.6));
        for (let i = 0; i < n; i++) for (let f = 0; f < Math.max(1, Math.floor(h / 3)); f++)
          b.add(new THREE.PlaneGeometry(0.85, 1.25), '#6b4630', 0.6, mat(((i + 0.5) / n - 0.5) * len, h - 1.6 - f * 2.7, (s % 2 ? w : d) / 2 + 0.05));
      });
    }
  });
}

/** Vila no alto da colina, com o campanário. Todas as casas têm o lado maior em X. */
export function village(b: Builder): void {
  for (const [x, z, w, d, h, y] of [
    [-17, 5, 11, 7, 6, -2.5], [-10, -3, 9, 7, 6, 0], [-2, -5, 12, 8, 8.5, 0.5], [-3, 6, 8, 6, 5.5, -1], [6, 5, 9, 7, 6.5, -0.5],
    [12, -3, 10, 7, 7.5, 0], [21, 3, 8, 6, 4.5, -2.5], [30, 0, 9, 6, 5.5, -4.5], [17, 10, 8, 6, 4, -3.5], [-26, 0, 8, 6, 4.5, -4.5],
  ]) block(b, x, z, w, d, h, y);
  b.at(mat(5, 0, -2), () => {
    b.add(new THREE.BoxGeometry(4.6, 18, 4.6), plaster(18), 0.9, mat(0, 8, 0));
    b.add(new THREE.BoxGeometry(5.2, 0.6, 5.2), '#e6c494', 0.9, mat(0, 13.2, 0));
    for (let i = 0; i < 4; i++) b.at(mat(0, 13.7, 0, 0, (i * Math.PI) / 2, 0), () => b.add(new THREE.ShapeGeometry(arch(1.7, 2.7), 6), '#59382a', 0.7, mat(0, 0, 2.36)));
    b.at(mat(0, 17, 0), () => hipRoof(b, 5.8, 5.8, 2.6, 'far'));
  });
}
export function lonelyHouse(b: Builder): void {
  block(b, 0, 0, 9, 6, 4.4);
  block(b, 5.4, 1.4, 5, 4.6, 3);
}

// ---------- moinho ----------

/** Centro do eixo das pás, no espaço do moinho. */
export const HUB = { y: 9.6, z: 3.55 };

export function windmill(b: Builder): void {
  const R = (y: number) => 3.35 - 0.125 * y;
  b.add(new THREE.LatheGeometry(V2([[R(0) + 0.12, -0.6], [R(0), 0.2], [R(4), 4], [R(8.6), 8.6]]), 32), (p, _n, out) => out.set('#dda868').lerp(C(PLASTER), clamp01(p.y / 3 + 0.15)), 0.88);
  const r = rng(8);
  for (let i = 0; i < 46; i++) {
    const a = r() * 6.283;
    const y = r() < 0.45 ? 0.3 + r() * 1.2 : 1 + r() * 7;
    if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.35 && y < 3.6) continue;
    b.add(box(0.75 + r() * 0.45, 0.42, 0.22, 0.09), STONES[Math.floor(r() * 4)], 0.93, mat(Math.sin(a) * (R(y) - 0.02), y, Math.cos(a) * (R(y) - 0.02), 0, a, 0));
  }
  b.at(mat(0, 0, R(1) - 0.02, -0.12), () => doorway(b, 1.5, 2.5));
  b.at(mat(0, 4.4, R(5) + 0.02, -0.12), () => archWindow(b, 0.85, 1.3, { flowers: true }));
  for (const a of [2.1, 4.2]) b.at(mat(Math.sin(a) * R(4.6), 4, Math.cos(a) * R(4.6), 0, a, 0), () => archWindow(b, 0.85, 1.3));
  for (let i = 0; i < 3; i++) b.add(new THREE.CylinderGeometry(1.5 + i * 0.4, 1.5 + i * 0.4, 0.2, 18, 1, false, -Math.PI / 2, Math.PI), '#d8b78c', 0.92, mat(0, 0.2 - i * 0.18, R(0) - 0.1));
  // telhado cônico em fileiras de telhas
  const cone = (k: number): [number, number] => [3.15 * (1 - k) + 0.25 * k, 8.4 + 3.1 * k];
  b.add(new THREE.LatheGeometry(V2([[2.2, 8.5], cone(0), cone(1), [0, 11.7]]), 28), '#a8421f', 0.85);
  const rows = 5;
  for (let k = 0; k < rows; k++) {
    const [r0, y0] = cone(k / rows);
    const [r1, y1] = cone((k + 1) / rows);
    const n = Math.max(7, Math.round((r0 * 6.283) / 0.62));
    const L = Math.hypot(r0 - r1, y1 - y0);
    for (let i = 0; i < n; i++) {
      const a = ((i + (k % 2) / 2) / n) * 6.283;
      const w = (r0 * 6.283) / n;
      const c = C(TILES[Math.floor(r() * 4)]);
      b.at(mat(Math.sin(a) * ((r0 + r1) / 2), (y0 + y1) / 2, Math.cos(a) * ((r0 + r1) / 2), 0, a, 0), () =>
        b.add(new THREE.CylinderGeometry((w * 0.5 * r1) / r0, w * 0.54, L * 1.15, 6, 1, true, -Math.PI / 2, Math.PI), (p, _n, out) => out.copy(c).multiplyScalar(0.72 + 0.32 * clamp01(p.z / (w * 0.45))), 0.72, mat(0, 0, 0.02, -Math.atan2(r0 - r1, y1 - y0) + 0.06)));
    }
  }
  b.add(sphere(12, 8), TILES[1], 0.6, mat(0, 11.65, 0, 0, 0, 0, 0.4));
  b.add(new THREE.CylinderGeometry(0.3, 0.36, 2.6, 10).rotateX(Math.PI / 2), WOOD, 0.75, mat(0, HUB.y, HUB.z - 1.5));
  b.at(mat(-3.9, 0, 1.6), () => barrel(b));
  b.at(mat(-4.9, 0, 0.7, 0, 1, 0, 0.85), () => barrel(b));
  b.at(mat(3.2, 0, 2.5, 0, 0, 0, 1.2), () => pot(b));
}

/** As quatro pás, com o eixo na origem. */
export function sails(b: Builder): void {
  b.add(sphere(16, 12), '#e88a2a', 0.45, mat(0, 0, 0.12, 0, 0, 0, 0.62, 0.62, 0.5));
  for (let i = 0; i < 4; i++) b.at(mat(0, 0, 0, 0, 0, (i * Math.PI) / 2 + 0.32), () => {
    const bar = (x0: number, y0: number, x1: number, y1: number, w: number) => {
      const L = Math.hypot(x1 - x0, y1 - y0);
      b.add(box(w, L + w * 0.6, 0.2, 0.06), '#94512a', 0.75, mat((x0 + x1) / 2, (y0 + y1) / 2, 0, 0, 0, -Math.atan2(x1 - x0, y1 - y0)));
    };
    const [y0, y1, w0, w1] = [1.5, 6.9, 0.55, 1.15];
    b.add(extrude(new THREE.Shape(V2([[-w0, y0], [w0, y0], [w1, y1], [-w1, y1]])), 0.06, 0.02, 2, 1), (_p, n, out) => out.set(n.z > 0 ? '#fff0cf' : '#f0dab0'), 0.85, mat(0, 0, -0.03));
    bar(0, 0.2, 0, y0, 0.26);
    bar(-w0, y0, -w1, y1, 0.2);
    bar(w0, y0, w1, y1, 0.2);
    bar(-w0, y0, w0, y0, 0.2);
    bar(-w1, y1, w1, y1, 0.22);
    for (const t of [0.27, 0.52, 0.76]) {
      const w = w0 + (w1 - w0) * t;
      b.add(slat(w * 2, 0.07, 0.12), '#c79a63', 0.8, mat(0, y0 + (y1 - y0) * t, 0));
    }
    b.add(slat(0.07, y1 - y0, 0.12), '#c79a63', 0.8, mat(0, (y0 + y1) / 2, 0));
  });
}

// ---------- portal da largada ----------

/** Dois pilares de pedra e uma parreira por cima; o letreiro vai na frente. */
export function vineGate(b: Builder, half: number): void {
  const r = rng(52);
  for (const s of [-1, 1]) b.at(mat(s * half, 0, 0), () => {
    b.add(new THREE.BoxGeometry(1.2, 6.9, 1.2), '#8f6d4b', 0.95, mat(0, 3.4, 0));
    for (let i = 0; i < 11; i++) for (let k = 0; k < 4; k++) {
      const long = (i + k) % 2 ? 1.0 : 0.66;
      b.at(mat(0, 0.3 + i * 0.62, 0, 0, (k * Math.PI) / 2, 0), () => b.add(box(long, 0.58, 0.3, 0.12), STONES[Math.floor(r() * 4)], 0.93, mat(((i % 2 ? 1 : -1) * (1.55 - long)) / 2, 0, 0.66)));
    }
    b.add(box(2.1, 0.5, 2.1, 0.18), '#eed2a8', 0.9, mat(0, 7.1, 0));
    b.at(mat(0, 0, 1.5, 0, 0, 0, 1.3), () => pot(b));
    b.at(mat(s * 1.5, 0, 0.6, 0, 0, 0, 1.15), () => barrel(b));
    b.at(mat(0, 0, 0.85), () => ivy(b, [[-0.5 * s, 0.5, 0.2], [0.1, 2.5, 0.34], [-0.2, 4.8, 0.4], [0, 6.7, 0.6]], 56, 60 + s));
  });
  for (const z of [-0.55, 0.55]) b.add(new THREE.CylinderGeometry(0.22, 0.22, half * 2 + 3, 10).rotateZ(Math.PI / 2), WOOD, 0.8, mat(0, 7.55, z));
  for (let i = 0; i < 13; i++) b.add(new THREE.CylinderGeometry(0.11, 0.11, 2.6, 7).rotateX(Math.PI / 2), WOOD_LIGHT, 0.8, mat((i / 12 - 0.5) * (half * 2 + 2), 7.82, 0));
  b.at(mat(0, 7.95, 0, 0, 0, 0, 1.25), () => vineRoof(b, (half * 2 + 2) / 1.25, 1.9, 210, 0, 71));
  for (let i = 0; i < 12; i++) {
    const x = (i / 11 - 0.5) * (half * 2 - 1.6);
    if (Math.abs(x) < 4.6) continue;
    b.at(mat(x, 7.4, 0.95, 0, 0, 0, 1.9), () => grapes(b, 'near', i));
  }
  b.add(box(8.9, 3.2, 0.4, 0.28), '#8a4a25', 0.7, mat(0, 9.3, 1.32));
  b.add(box(8.4, 2.75, 0.6, 0.28), '#d99a55', 0.6, mat(0, 9.3, 1.5));
  for (const s of [-1, 1]) {
    b.at(mat(s * 4.35, 8.6, 1.95, 0, 0, 0, 1.7), () => grapes(b, 'near', 90 + s));
    b.at(mat(s * 4.35, 8.75, 1.85), () => ivy(b, [[0, 0, 0.45], [0, 0.35, 0.5]], 12, 80 + s));
  }
}
