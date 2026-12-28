// Peças da Neve no Chile. Como em props.ts: base em y = 0 e frente em +Z.
import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { box } from './props';
import { Builder, extrude, mat, rng, starShape, surface, tube, type Paint } from './toy';

export const SCARLET = '#d5302f';
export const CREAM = '#fbe9c9';
const LOG = '#c27a3a';
const LOG_DARK = '#8a4c22';
const STONE = '#a79a8e';
const C = (hex: string) => new THREE.Color(hex);
const V2 = (list: number[][]) => list.map(([x, y]) => new THREE.Vector2(x, y));
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const sphere = (w = 14, h = 10) => new THREE.SphereGeometry(1, w, h);

/** Neve: branca onde olha para cima, azulada embaixo. Fica abaixo de 1 para o sol não estourar o volume. */
const SNOW_LIT = C('#e9eef8');
const SNOW_SHADE = C('#b3cbf6');
export const snow: Paint = (_p, n, out) => out.copy(SNOW_SHADE).lerp(SNOW_LIT, clamp01(n.y * 0.75 + 0.45));
const SNOW_ROUGH = 0.82;

/** Vidro aceso: cor acima de 1 no vértice, então a janela brilha mesmo na sombra. */
const LIT: Paint = (p, _n, out) => out.setRGB(2.6, 1.35, 0.2).multiplyScalar(0.8 + 0.35 * clamp01(0.5 - p.y));

const wood: Paint = (p, n, out) => out.set(LOG_DARK).lerp(C(LOG), clamp01(0.55 + n.y * 0.35 + Math.sin(p.x * 9 + p.y * 7 + p.z * 8) * 0.12));

// ---------- pinheiro ----------

const PINE_DEEP = C('#14532a');
const PINE_MID = C('#28743a');
const PINE_LIT = C('#55993f');

/** Andar de galhos: saia de gomos gordinhos, com a barra virada para dentro. */
function skirt(y: number, h: number, R: number, lobes: number, phase: number, nu: number, nv: number, lift = 0): THREE.BufferGeometry {
  return surface(nu, nv, (u, v, out) => {
    const a = v * Math.PI * 2;
    const lobe = Math.abs(Math.sin((a * lobes) / 2 + phase)) ** 0.6;
    const t = Math.min(1, u / 0.78);
    const under = Math.max(0, (u - 0.78) / 0.22);
    const r = (0.04 + R * t ** 0.85 * (0.84 + 0.16 * lobe * t)) * (1 - under * 0.55) + lift * t;
    const py = y + h * (1 - t ** 1.25) - 0.16 * R * lobe * t * t + under * 0.1 * R + lift;
    out.set(Math.cos(a) * r, py, Math.sin(a) * r);
  });
}

/** Capa de neve do andar: grossa, com a borda ondulada escorrendo entre os gomos. */
function cape(y: number, h: number, R: number, lobes: number, phase: number, cover: number, nu: number, nv: number): THREE.BufferGeometry {
  return surface(nu, nv, (u, v, out) => {
    const a = v * Math.PI * 2;
    const edge = cover + 0.13 * Math.sin(a * Math.round(lobes * 0.6) + phase * 2.3) + 0.06 * Math.sin(a * 2 + phase);
    const k = Math.min(1, u / 0.8);
    const under = Math.max(0, (u - 0.8) / 0.2);
    const t = edge * k;
    const lobe = Math.abs(Math.sin((a * lobes) / 2 + phase)) ** 0.6;
    const thick = 0.13 * R * Math.sqrt(Math.max(0, 1 - under * 1.4)) * (1 - 0.35 * k ** 4);
    const r = 0.02 + R * t ** 0.85 * (0.84 + 0.16 * lobe * t) + thick * 0.8 * k - under * 0.04 * R;
    out.set(Math.cos(a) * r, y + h * (1 - t ** 1.25) - 0.16 * R * lobe * t * t + thick - under * 0.05 * R, Math.sin(a) * r);
  });
}

export function pine(b: Builder, detail: 'near' | 'far'): void {
  const near = detail === 'near';
  b.add(new THREE.CylinderGeometry(0.34, 0.5, 1.7, near ? 10 : 5, 1, true), wood, 0.85, mat(0, 0.75, 0));
  const tiers: [number, number, number][] = near
    ? [[1.35, 2.5, 2.35], [2.85, 2.2, 1.95], [4.2, 2.0, 1.5], [5.4, 1.9, 1.02]]
    : [[1.35, 3.0, 2.35], [3.3, 2.5, 1.75], [5.1, 2.2, 1.08]];
  tiers.forEach(([y, h, R], i) => {
    const lobes = 9 - i;
    const phase = i * 1.3;
    const green: Paint = (p, n, out) => {
      const crease = Math.abs(Math.sin((Math.atan2(p.z, p.x) * lobes) / 2 + phase)) ** 0.7;
      const l = clamp01(0.12 + 0.55 * crease + n.y * 0.4);
      if (l < 0.5) out.copy(PINE_DEEP).lerp(PINE_MID, l * 2);
      else out.copy(PINE_MID).lerp(PINE_LIT, l * 2 - 1);
    };
    b.add(skirt(y, h, R, lobes, phase, near ? 7 : 3, near ? lobes * 5 : 9), green, 0.75);
    b.add(cape(y, h, R, lobes, phase, i === tiers.length - 1 ? 0.7 : 0.6, near ? 7 : 3, near ? 26 : 8), snow, SNOW_ROUGH);
  });
}

/** Montinho de neve com folhas gordinhas saindo. */
export function sprout(b: Builder, detail: 'near' | 'far'): void {
  const near = detail === 'near';
  const n = near ? 9 : 5;
  const leaf = near ? sphere(8, 6) : sphere(5, 4);
  for (let i = 0; i < n; i++) {
    const a = i * 2.4;
    const lean = 0.25 + (i / n) * 0.75;
    b.at(mat(Math.cos(a) * 0.12, 0.05, Math.sin(a) * 0.12, 0, -a, 0), () =>
      b.add(leaf, (p, _n, out) => out.set('#2f7a2c').lerp(C('#79bd45'), clamp01(p.y * 0.5 + 0.5)), 0.6, mat(Math.sin(lean) * 0.42, Math.cos(lean) * 0.42, 0, 0, 0, -lean, 0.15, 0.48, 0.2)));
  }
}

/** Monte de neve fofa. */
export function drift(b: Builder, detail: 'near' | 'far'): void {
  const g = detail === 'near' ? new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.55) : new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.55);
  b.add(g, snow, SNOW_ROUGH, mat(0, 0, 0, 0, 0, 0, 1.5, 0.85, 1.25));
  b.add(g, snow, SNOW_ROUGH, mat(1.15, -0.05, 0.25, 0, 0.6, 0, 1.05, 0.55, 0.95));
  if (detail === 'near') b.add(g, snow, SNOW_ROUGH, mat(-1.0, -0.05, 0.4, 0, 0.2, 0, 0.9, 0.45, 0.8));
}

// ---------- boneco de neve ----------

const CARROT = '#f5861f';
const COAL = '#2b2427';

export function snowman(b: Builder, wool: string, detail: 'near' | 'far'): void {
  const near = detail === 'near';
  const ball = near ? sphere(26, 18) : sphere(12, 8);
  const dark = C(wool).multiplyScalar(0.62);
  const knit = (freq: number): Paint => (p, _n, out) => out.copy(dark).lerp(C(wool), 0.35 + 0.65 * Math.abs(Math.sin(Math.atan2(p.x, p.z) * freq)) ** 0.6);
  b.add(ball, snow, SNOW_ROUGH, mat(0, 0.98, 0, 0, 0, 0, 1.28, 1.12, 1.2));
  b.add(ball, snow, SNOW_ROUGH, mat(0, 2.62, 0, 0, 0, 0, 0.9, 0.8, 0.86));
  // gorro inclinado, com barra dobrada e pompom
  b.at(mat(0, 3.02, -0.05, -0.12, 0, 0.1), () => {
    b.add(new THREE.LatheGeometry(V2([[0.84, 0], [0.86, 0.2], [0.76, 0.55], [0.52, 0.86], [0.2, 1.0], [0, 1.02]]), near ? 30 : 10), knit(11), 0.88);
    b.add(new THREE.TorusGeometry(0.8, 0.17, near ? 9 : 5, near ? 44 : 12).rotateX(Math.PI / 2), knit(16), 0.88, mat(0, 0.08, 0, 0, 0, 0, 1, 1.25, 1));
    const pom = near ? sphere(10, 8) : sphere(6, 5);
    b.add(pom, CREAM, 0.88, mat(0, 1.18, 0, 0, 0, 0, 0.32));
    if (near) for (let i = 0; i < 16; i++) {
      const y = 1 - (2 * (i + 0.5)) / 16;
      const w = Math.sqrt(1 - y * y);
      b.add(sphere(6, 5), CREAM, 0.88, mat(Math.cos(i * 2.4) * w * 0.25, 1.18 + y * 0.25, Math.sin(i * 2.4) * w * 0.25, 0, 0, 0, 0.13));
    }
  });
  // cachecol com a ponta solta na frente
  b.add(new THREE.TorusGeometry(0.76, 0.24, near ? 9 : 5, near ? 40 : 12).rotateX(Math.PI / 2), knit(14), 0.88, mat(0, 1.98, 0.02, 0.06, 0, 0));
  b.add(box(0.5, 1.15, 0.2, 0.09), (p, _n, out) => out.copy(dark).lerp(C(wool), 0.4 + 0.6 * Math.abs(Math.sin(p.x * 16)) ** 0.6), 0.88, mat(-0.42, 1.45, 1.08, 0.08, -0.25, -0.05));
  // rosto
  b.add(new THREE.ConeGeometry(0.13, 0.62, near ? 12 : 6).rotateX(Math.PI / 2), CARROT, 0.55, mat(0, 2.62, 1.12));
  for (const s of [-1, 1]) {
    const eye = [-1, -0.5, 0, 0.5, 1].map((k): [number, number, number] => [s * 0.36 + k * 0.13, 2.79 + 0.12 * (1 - k * k), 0.8 - Math.abs(s * 0.36 + k * 0.13) * 0.16]);
    b.add(tube(eye, 0.04, near ? 10 : 4, near ? 6 : 3), COAL, 0.4);
    // braço de graveto com mãozinha
    const w = (k: number[]): [number, number, number] => [s * k[0], k[1], k[2]];
    b.add(tube([w([1.0, 1.45, 0.1]), w([1.5, 1.8, 0.18]), w([1.95, 2.2, 0.2])], 0.11, 5, near ? 7 : 4), wood, 0.85);
    b.add(sphere(8, 6), wood, 0.85, mat(s * 1.97, 2.23, 0.2, 0, 0, 0, 0.17));
    for (const e of [[1.9, 2.62], [2.2, 2.6], [2.4, 2.32]]) b.add(tube([w([1.97, 2.23, 0.2]), w([e[0], e[1], 0.22])], 0.075, 1, near ? 6 : 3), wood, 0.85);
  }
  b.add(tube([-0.34, -0.18, 0, 0.18, 0.34].map((x): [number, number, number] => [x, 2.3 + x * x * 1.15, 0.79 - x * x * 0.35]), 0.036, near ? 12 : 5, near ? 6 : 3), COAL, 0.4);
  for (const [y, z] of [[1.5, 1.1], [0.95, 1.2], [0.45, 1.06]]) b.add(near ? sphere(12, 8) : sphere(6, 4), COAL, 0.4, mat(0.18, y, z, 0, 0, 0, 0.13, 0.13, 0.08));
}

// ---------- cerca, bandeiras e guarda-sóis ----------

/** Cerca de troncos com capuz de neve em cada poste e neve acumulada no corrimão. */
export function snowFence(b: Builder, x0: number, z0: number, x1: number, z1: number): void {
  const yaw = Math.atan2(x1 - x0, z1 - z0);
  const len = Math.hypot(x1 - x0, z1 - z0);
  const [mx, mz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  b.add(new THREE.CylinderGeometry(0.34, 0.37, 1.5, 11, 1, true), (p, _n, out) => out.set('#8d4c21').lerp(C(LOG), clamp01(p.y + 0.55)), 0.8, mat(x0, 0.65, z0));
  const cap = new THREE.LatheGeometry(V2([[0.3, -0.12], [0.47, -0.06], [0.52, 0.08], [0.42, 0.28], [0.22, 0.38], [0, 0.41]]), 12);
  b.add(cap, snow, SNOW_ROUGH, mat(x0, 1.38, z0, 0, x0 * 3, 0));
  const rail = new THREE.CylinderGeometry(0.17, 0.17, 1, 8, 1, true).rotateX(Math.PI / 2);
  b.add(rail, LOG, 0.8, mat(mx, 0.98, mz, 0, yaw, 0, 1, 1, len));
  b.add(rail, LOG, 0.8, mat(mx, 0.46, mz, 0, yaw, 0, 0.8, 0.8, len));
}

/** Poste com bola dourada; o pano, que balança, é `bannerCloth`. */
export function bannerPole(b: Builder): void {
  b.add(new THREE.CylinderGeometry(0.1, 0.13, 5.2, 9, 1, true), LOG_DARK, 0.7, mat(0, 2.6, 0));
  b.add(sphere(14, 10), '#ffbf1f', 0.35, mat(0, 5.4, 0, 0, 0, 0, 0.32));
  b.add(new THREE.CylinderGeometry(0.07, 0.07, 1.55, 7).rotateZ(Math.PI / 2), LOG_DARK, 0.7, mat(0.75, 4.85, 0));
  b.add(new THREE.SphereGeometry(1, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2), snow, SNOW_ROUGH, mat(0, 0, 0, 0, 0, 0, 0.6, 0.32, 0.6));
}

/** Estandarte com a montanha branca, preso em cima. */
export function bannerCloth(b: Builder, color: string): void {
  const s = new THREE.Shape(V2([[0.14, 4.85], [1.5, 4.85], [1.5, 1.7], [0.82, 2.25], [0.14, 1.7]]));
  b.add(extrude(s, 0.04, 0.03), color, 0.75);
  const peak = new THREE.Shape(V2([[0.16, 2.95], [0.16, 3.3], [0.55, 3.85], [0.72, 3.65], [0.95, 3.95], [1.48, 3.25], [1.48, 2.9], [0.97, 3.5], [0.74, 3.22], [0.55, 3.45]]));
  b.add(extrude(peak, 0.1, 0.01), CREAM, 0.75);
}

/** Guarda-sol listrado com mesa de piquenique embaixo. */
export function picnic(b: Builder): void {
  b.add(new THREE.CylinderGeometry(0.08, 0.08, 3.3, 8), LOG_DARK, 0.7, mat(0, 1.65, 0));
  const n = 8;
  b.add(surface(6, 48, (u, v, out) => {
    const a = v * Math.PI * 2;
    const scallop = Math.abs(Math.sin((a * n) / 2));
    const r = 2.0 * Math.min(1, u / 0.8);
    out.set(Math.cos(a) * r, 3.65 - 0.9 * Math.min(1, u / 0.8) ** 1.5 - Math.max(0, u - 0.8) * (1.3 + scallop * 0.9), Math.sin(a) * r);
  }), (p, _n, out) => out.set(Math.floor(((Math.atan2(p.z, p.x) + Math.PI) / (Math.PI * 2)) * n + 0.001) % 2 ? SCARLET : CREAM), 0.65);
  b.add(surface(4, 20, (u, v, out) => {
    const a = v * Math.PI * 2;
    const r = (0.85 + 0.16 * Math.sin(a * 5)) * Math.min(1, u * 1.3);
    out.set(Math.cos(a) * r, 3.82 - r * r * 0.36 - Math.max(0, u - 0.76) * 0.7, Math.sin(a) * r);
  }), snow, SNOW_ROUGH);
  b.add(box(2.3, 0.16, 1.3, 0.07), wood, 0.75, mat(0, 0.95, 0));
  for (const s of [-1, 1]) {
    b.add(box(2.3, 0.14, 0.45, 0.06), wood, 0.75, mat(0, 0.52, s * 1.12));
    b.add(box(0.16, 0.9, 0.9, 0.05), LOG_DARK, 0.75, mat(s * 0.8, 0.48, 0));
    b.add(box(0.14, 0.12, 2.3, 0.05), LOG_DARK, 0.75, mat(s * 0.8, 0.42, 0));
  }
}

// ---------- casas ----------

/** Janela acesa com moldura de madeira, cruzeta e neve no peitoril; `arch` arredonda em cima. */
function window(b: Builder, w: number, h: number, arch = false): void {
  const shape = (k: number) => {
    const s = new THREE.Shape();
    const [hw, hh] = [w / 2 + k, h / 2 + k];
    s.moveTo(-hw, -hh);
    s.lineTo(hw, -hh);
    if (arch) {
      s.lineTo(hw, hh - hw);
      s.absarc(0, hh - hw, hw, 0, Math.PI, false);
    } else {
      s.lineTo(hw, hh);
      s.lineTo(-hw, hh);
    }
    s.closePath();
    return s;
  };
  b.add(extrude(shape(0.16), 0.14, 0.05, 8), LOG, 0.7);
  b.add(extrude(shape(0), 0.3, 0, 8), LIT, 0.4);
  for (const g of [box(0.1, h, 0.1, 0.03), box(w, 0.1, 0.1, 0.03)]) b.add(g, LOG_DARK, 0.7, mat(0, 0, 0.17));
  b.add(box(w + 0.6, 0.18, 0.4, 0.08), LOG, 0.7, mat(0, -h / 2 - 0.2, 0.14));
  b.add(sphere(12, 6), snow, SNOW_ROUGH, mat(0, -h / 2 - 0.08, 0.2, 0, 0, 0, w / 2 + 0.26, 0.13, 0.2));
}

/** Pedras arredondadas encaixadas ao longo de um trecho reto de parede. */
function stones(b: Builder, w: number, h: number, seed: number): void {
  const r = rng(seed);
  const rows = Math.max(1, Math.round(h / 0.55));
  for (let j = 0; j < rows; j++) {
    let x = -w / 2 - (j % 2) * 0.2;
    while (x < w / 2 - 0.1) {
      const l = Math.min(0.55 + r() * 0.45, w / 2 - x + 0.1);
      b.add(box(l - 0.05, h / rows - 0.05, 0.34, 0.13), C(STONE).multiplyScalar(0.78 + r() * 0.42), 0.85, mat(x + l / 2, (j + 0.5) * (h / rows), 0));
      x += l;
    }
  }
}

/** Corpo de casa com telhado de duas águas virado para a frente e neve grossa em cima. */
function gabled(b: Builder, W: number, H: number, D: number, rise: number, wall: string, near = true): void {
  const paint: Paint = (p, _n, out) => out.set(wall).multiplyScalar(0.8 + 0.2 * clamp01(p.y / H + 0.5) - 0.1 * (Math.abs(Math.sin(p.y * 5.2)) < 0.14 ? 1 : 0));
  b.add(new THREE.BoxGeometry(W, H, D, 1, Math.ceil(H * 6), 1), paint, 0.72, mat(0, H / 2, 0));
  b.add(extrude(new THREE.Shape(V2([[-W / 2, 0], [W / 2, 0], [0, rise]])), D - 0.02, 0), wall, 0.72, mat(0, H, 0));
  // cantos de tronco
  for (const s of [-1, 1]) for (const z of [-1, 1]) b.add(new THREE.CylinderGeometry(0.17, 0.19, H, 8, 1, true), LOG, 0.75, mat((s * W) / 2, H / 2, (z * D) / 2));
  const over = 0.75;
  const slope = rise / (W / 2);
  /** contorno em V: `lo` e `hi` são as alturas acima da linha do telhado */
  const vee = (lo: number, hi: number, out: number, round: number) => {
    const half = W / 2 + out;
    const top: [number, number][] = [];
    for (let i = 0; i <= 16; i++) {
      const x = (i / 16) * 2 - 1;
      // a cumeeira é arredondada e a ponta do beiral fica gorda e caída
      const ridge = Math.sqrt((x * half) ** 2 + round * round) - round;
      const fat = hi * (1 - Math.max(0, Math.abs(x) - 0.86) * 3.2);
      top.push([x * half, H + rise - ridge * slope + fat]);
    }
    const s = new THREE.Shape(V2(top));
    s.lineTo(half, H + rise - half * slope + lo);
    s.lineTo(0, H + rise + lo - round * 0.2);
    s.lineTo(-half, H + rise - half * slope + lo);
    s.closePath();
    return s;
  };
  b.add(extrude(vee(-0.06, 0.24, over, 0.05), D + 1.3, 0.05), wood, 0.7);
  b.add(toCreasedNormals(extrude(vee(0.26, 0.85, over + 0.1, 0.9), D + 1.15, 0.24, 4, near ? 4 : 1), 0.9), snow, SNOW_ROUGH);
}

function chimney(b: Builder, h: number, near = true): void {
  if (near) for (let i = 0; i < 4; i++) b.at(mat(0, 0, 0, 0, (i * Math.PI) / 2, 0), () => b.at(mat(0, 0, 0.42), () => stones(b, 1.15, h, 40 + i)));
  b.add(box(1.1, h, 1.1, 0.1), STONE, 0.85, mat(0, h / 2, 0));
  b.add(box(1.55, 0.3, 1.55, 0.1), C(STONE).multiplyScalar(0.85), 0.85, mat(0, h, 0));
  b.add(sphere(14, 8), snow, SNOW_ROUGH, mat(0, h + 0.18, 0, 0, 0, 0, 0.85, 0.32, 0.85));
}

/** Ponta da chaminé do chalé, de onde sai a fumaça. */
export const CHALET_SMOKE = new THREE.Vector3(-2.6, 10.1, -1.2);

/** Chalé da montanha: casa vermelha com toldo listrado, varanda e ala lateral. */
export function chalet(b: Builder): void {
  // varanda de madeira
  b.add(box(16.5, 0.5, 12, 0.12), wood, 0.8, mat(-1.2, 0.2, 2.2));
  b.at(mat(0, 0.4, 0), () => {
    gabled(b, 8, 4.2, 6.4, 3.6, '#a92c2a');
    for (const s of [-1, 1]) b.at(mat(s * 4.05, 0, 0.2, 0, s * (Math.PI / 2), 0), () => stones(b, 6.4, 1.5, 7 + s));
    b.at(mat(-2.9, 0, 3.3), () => stones(b, 2.4, 4.0, 3));
    b.at(mat(1.2, 0, 3.3), () => stones(b, 5.6, 0.95, 5));
    b.at(mat(0, 5.55, 3.2), () => window(b, 1.5, 1.6, true));
    // vitrine e portas acesas sob o toldo
    for (const x of [0, 1.35, 2.9]) b.at(mat(x, 1.95, 3.3), () => window(b, x > 2 ? 1.25 : 1.05, x > 2 ? 1.5 : 1.9, true));
    for (let i = 0; i < 9; i++) {
      const s = new THREE.Shape(V2([[0, 0], [0.95, -0.55], [1.75, -1.35], [1.75, -1.75], [1.6, -1.8], [1.6, -1.42], [0.85, -0.75], [0, -0.2]]));
      b.add(extrude(s, 0.52, 0.03), i % 2 ? CREAM : SCARLET, 0.6, mat(-0.95 + i * 0.58, 4.25, 3.2, 0, -Math.PI / 2, 0));
    }
    for (const x of [-1.1, 3.85]) b.add(new THREE.CylinderGeometry(0.11, 0.11, 2.6, 8), LOG, 0.75, mat(x, 1.3, 4.75));
    b.at(mat(-2.6, 6.3, -1.2), () => chimney(b, 3.3));
    // ala lateral, menor
    b.at(mat(-6.4, 0, -0.8), () => {
      gabled(b, 5.2, 2.8, 5, 2.5, '#b5492c');
      b.at(mat(0, 0, 2.55), () => stones(b, 5.2, 0.95, 9));
      b.at(mat(-1.1, 1.85, 2.5), () => window(b, 1.0, 1.1));
      b.at(mat(1.1, 1.85, 2.5), () => window(b, 1.0, 1.1));
      b.at(mat(0, 3.95, 2.5), () => window(b, 0.75, 0.85, true));
    });
  });
  // guarda-corpo da varanda, aberto na frente das portas
  const rail = (x0: number, z0: number, x1: number, z1: number) => {
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 2));
    for (let i = 0; i < n; i++) b.at(mat(0, 0.35, 0), () => snowFence(b, mix(x0, x1, i / n), mix(z0, z1, i / n), mix(x0, x1, (i + 1) / n), mix(z0, z1, (i + 1) / n)));
  };
  rail(-9.2, 2.6, -9.2, 7.9);
  rail(-9.2, 7.9, -1.0, 7.9);
  rail(3.2, 7.9, 6.8, 7.9);
  rail(6.8, 7.9, 6.8, 0);
  b.at(mat(-5.4, 0.45, 5.0, 0, 0.3, 0, 0.95), () => picnic(b));
  b.at(mat(5.4, 0.45, 6.0, 0, -0.3, 0, 0.72), () => picnic(b));
}

/** Casinha com anexo; as cores mudam de uma para outra. */
export function cottage(b: Builder, wall: string, annex: string, near = true): void {
  gabled(b, 5.2, 2.7, 4.4, 2.3, wall, near);
  b.at(mat(0, 0, 2.2), () => (near ? stones(b, 5.3, 0.75, 21) : b.add(box(5.3, 0.75, 0.3, 0.08), STONE, 0.85, mat(0, 0.37, 0))));
  b.at(mat(-0.3, 1.95, 2.2), () => window(b, 1.5, 1.25));
  b.at(mat(0, 3.65, 2.2), () => window(b, 0.6, 0.6));
  for (const s of [-1, 1]) b.at(mat(s * 2.62, 1.8, 0, 0, s * (Math.PI / 2), 0), () => window(b, 1.1, 1.1));
  b.at(mat(1.35, 4.6, -0.8, 0, 0, 0, 0.72), () => chimney(b, 2.1, near));
  b.at(mat(3.7, 0, 0.5), () => {
    gabled(b, 2.9, 1.8, 3.2, 1.35, annex, near);
    b.at(mat(0, 1.2, 1.6), () => window(b, 0.9, 1.4, true));
  });
}

// ---------- teleférico ----------

export const LIFT_ARM = 1.75;

/** Torre do teleférico; `h` é a altura do cabo. O cabo corre em Z. */
export function pylon(b: Builder, h: number): void {
  b.add(new THREE.CylinderGeometry(0.42, 0.72, h + 1.5, 10), '#8b8f99', 0.6, mat(0, (h - 1.5) / 2, 0));
  b.add(box(LIFT_ARM * 2 + 1.6, 0.42, 0.6, 0.1), '#74787f', 0.55, mat(0, h + 0.15, 0));
  for (const s of [-1, 1]) {
    b.add(box(0.34, 0.4, 2.0, 0.12), '#5d6169', 0.5, mat(s * LIFT_ARM, h - 0.12, 0));
    for (const z of [-0.65, 0, 0.65]) b.add(new THREE.CylinderGeometry(0.2, 0.2, 0.42, 10).rotateZ(Math.PI / 2), '#3f4249', 0.5, mat(s * LIFT_ARM, h - 0.2, z));
  }
  b.add(sphere(12, 6), snow, SNOW_ROUGH, mat(0, h + 0.36, 0, 0, 0, 0, LIFT_ARM + 0.7, 0.22, 0.4));
  b.add(new THREE.SphereGeometry(1, 14, 5, 0, Math.PI * 2, 0, Math.PI / 2), snow, SNOW_ROUGH, mat(0, 0, 0, 0, 0, 0, 1.7, 0.7, 1.7));
}

/** Cadeirinha vermelha; a origem é o ponto do cabo, e o banco olha para +Z. */
export function chair(b: Builder): void {
  b.add(box(0.3, 0.3, 0.5, 0.08), '#4b4f57', 0.5);
  b.add(tube([[0, 0, 0], [0, -0.7, -0.1], [0, -1.1, 0]], 0.07, 5, 6), '#4b4f57', 0.5);
  b.add(tube([[-1.0, -2.75, 0], [-0.98, -1.35, 0], [-0.75, -1.1, 0], [0.75, -1.1, 0], [0.98, -1.35, 0], [1.0, -2.75, 0]], 0.08, 16, 6), '#4b4f57', 0.5);
  b.add(box(2.1, 0.28, 0.95, 0.12), '#d8452c', 0.45, mat(0, -2.75, 0.15));
  b.add(box(2.1, 0.75, 0.2, 0.09), '#d8452c', 0.45, mat(0, -2.35, -0.35, -0.12, 0, 0));
  b.add(tube([[-1.0, -2.2, 0.2], [-1.0, -2.2, 0.85], [1.0, -2.2, 0.85], [1.0, -2.2, 0.2]], 0.055, 10, 5), '#ffbf1f', 0.4);
}

/** Estação aberta, de madeira com telhado vermelho; o cabo entra em +Z na altura `h`. */
export function station(b: Builder, h: number): void {
  b.add(box(7.4, 1.4, 7.2, 0.2), '#9c6a45', 0.8, mat(0, -0.2, 0));
  for (const x of [-3, 3]) for (const z of [-2.9, 0, 2.9]) b.add(new THREE.CylinderGeometry(0.2, 0.24, h + 0.8, 9), LOG, 0.75, mat(x, (h + 0.8) / 2, z));
  b.add(box(6.2, 1.5, 0.3, 0.1), '#b0402c', 0.7, mat(0, 1.3, -2.9));
  for (const s of [-1, 1]) b.add(box(0.25, 0.25, 5.8, 0.08), LOG, 0.75, mat(s * 3, 1.7, 0));
  const slab = (r0: number, y: number) => new THREE.Shape(V2([[-r0, y - 0.35], [-r0 * 0.96, y], [-r0 * 0.6, y + 0.75], [0, y + 1.0], [r0 * 0.6, y + 0.75], [r0 * 0.96, y], [r0, y - 0.35]]));
  b.add(extrude(slab(4.3, h + 1.0), 8.2, 0.15), '#c93a28', 0.55);
  b.add(extrude(slab(3.9, h + 1.55), 7.8, 0.24), snow, SNOW_ROUGH);
  b.add(new THREE.CylinderGeometry(LIFT_ARM, LIFT_ARM, 0.25, 28), '#5d6169', 0.5, mat(0, h, 0));
  b.add(new THREE.CylinderGeometry(0.25, 0.25, h, 10), '#74787f', 0.55, mat(0, h / 2, 0));
}

// ---------- portal da largada ----------

/** Arco inflável listrado com a estrela dourada e a placa de madeira pendurada. */
export function snowGate(b: Builder, gate: number): void {
  const R = 1.5;
  const TOP = 11.2;
  const n = 11;
  for (let i = 0; i < n; i++) {
    const pts: [number, number, number][] = [];
    for (let k = 0; k <= 5; k++) {
      const a = Math.PI * ((i + 0.012 + (k / 5) * 0.976) / n);
      pts.push([Math.cos(a) * (gate + 0.5), Math.sin(a) ** 0.92 * TOP, 0]);
    }
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const mid = new THREE.Vector3();
    const dir = new THREE.Vector3();
    // gomo estufado: mais fino nas emendas
    const g = surface(10, 24, (u, v, out) => {
      curve.getPointAt(u, mid);
      curve.getTangentAt(u, dir);
      const k = R * (1 - 0.13 * Math.abs(2 * u - 1) ** 5);
      const c = Math.cos(v * Math.PI * 2) * k;
      out.set(mid.x + dir.y * c, mid.y - dir.x * c, Math.sin(v * Math.PI * 2) * k);
    });
    b.add(g, i % 2 ? CREAM : SCARLET, 0.42);
  }
  for (const s of [-1, 1]) b.add(new THREE.SphereGeometry(1, 18, 6, 0, Math.PI * 2, 0, Math.PI / 2), snow, SNOW_ROUGH, mat(s * (gate + 0.5), 0, 0, 0, 0, 0, 2.5, 0.75, 2.3));
  b.add(extrude(starShape(1.75, 0.98), 0.5, 0.34), new THREE.Color(1.7, 0.72, 0.03), 0.35, mat(0, TOP + 0.35, 1.45));
  for (const s of [-1, 1]) b.add(new THREE.CylinderGeometry(0.07, 0.07, 1.6, 7), '#c99a5c', 0.8, mat(s * 3.2, 9.1, 0.35));
  b.add(box(8.5, 2.9, 0.4, 0.25), LOG, 0.7, mat(0, 7.45, 0.35));
  for (let i = 0; i < 7; i++) b.add(sphere(12, 7), snow, SNOW_ROUGH, mat(-3.75 + i * 1.25, 8.95, 0.35, 0, 0, 0, 0.85, 0.24 + (i % 3) * 0.06, 0.36));
}
export const SIGN_Y = 7.45;
