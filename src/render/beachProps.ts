// Peças da Praia dos Coqueiros. Como em props.ts: base em y = 0 e frente em +Z.
import * as THREE from 'three';
import { box, RED, YELLOW } from './props';
import { Builder, extrude, mat, starShape, surface, tube, type Paint } from './toy';

export const SEA_BLUE = '#2f6fc0';
export const SUNNY = '#f9bd1c';
export const SHELL = '#f6ead2';
export const TIMBER = '#b06f38';
const TILE = '#d4583a';
const TEAL = '#1f97a5';
const ROPE = '#e0bd86';

const sphere = (w = 14, h = 10) => new THREE.SphereGeometry(1, w, h);
const V2 = (list: number[][]) => list.map(([x, y]) => new THREE.Vector2(x, y));
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

// ---------- folhas ----------

export interface Blade {
  length: number;
  width: number;
  /** ângulo da folha com o chão, no cabo e na ponta (radianos) */
  from: number;
  to: number;
  /** quanto as laterais caem */
  fold: number;
  /** recortes na borda; 0 = folha inteira */
  lobes: number;
  rows: number;
  sides: number;
}

/** Folha grossa e arqueada que sai da origem para +Z. */
export function blade({ length, width, from, to, fold, lobes, rows, sides }: Blade): THREE.BufferGeometry {
  // cada recorte tem uma subida suave e um corte seco, como na ilustração
  const us: number[] = [];
  if (lobes) for (let i = 0; i < lobes; i++) for (const f of [0, 0.5, 0.88]) us.push((i + f) / lobes);
  else for (let i = 0; i < rows; i++) us.push(i / rows);
  us.push(1);
  const nu = us.length - 1;
  const curve = us.map((u) => {
    let y = 0;
    let z = 0;
    for (let k = 0; k < 12; k++) {
      const a = from + (to - from) * u * ((k + 0.5) / 12);
      y += (Math.sin(a) * length * u) / 12;
      z += (Math.cos(a) * length * u) / 12;
    }
    return { y, z, a: from + (to - from) * u };
  });
  return surface(nu, sides, (ui, v, out) => {
    const i = Math.round(ui * nu);
    const u = us[i];
    const { y, z, a } = curve[i];
    const c = Math.cos(v * Math.PI * 2);
    const s = Math.sin(v * Math.PI * 2);
    const f = (u * lobes) % 1;
    const cut = lobes && u > 0.08 && u < 0.97 ? 0.62 + 0.38 * Math.min(1, f / 0.88) ** 0.8 : 1;
    const w = width * Math.max(0.03, Math.sin(Math.PI * Math.min(1, 0.06 + 0.94 * u) ** 0.72) ** 0.62) * cut;
    const across = c * w;
    const up = -fold * Math.abs(c) ** 1.6 * w + s * width * 0.13 * (s > 0 && Math.abs(c) < 0.1 ? 0.25 : 1);
    // as pontas dos recortes avançam para a ponta da folha
    const ahead = lobes ? Math.abs(c) * w * 0.35 * f : 0;
    out.set(across, y + Math.cos(a) * up + Math.sin(a) * ahead, z - Math.sin(a) * up + Math.cos(a) * ahead);
  });
}

const FROND_LIGHT = new THREE.Color('#a4d63a');
const FROND = new THREE.Color('#66b52a');
const FROND_DARK = new THREE.Color('#3a8a24');
const frondPaint = (width: number): Paint => (p, n, out) => {
  const rim = clamp01(Math.abs(p.x) / width);
  out.copy(FROND_DARK).lerp(FROND, clamp01(n.y * 0.7 + 0.55)).lerp(FROND_LIGHT, clamp01(n.y) * (0.75 - rim * 0.55));
};

// ---------- coqueiro ----------

export const PALM_HEIGHT = 7.4;

/** Coqueiro gordinho, inclinado para +Z. */
export function palm(b: Builder, detail: 'near' | 'far'): void {
  const near = detail === 'near';
  const H = PALM_HEIGHT;
  const rings = near ? 11 : 5;
  const steps = near ? 3 : 1;
  const top = new THREE.Vector3(0, H, 1.75);
  const bend = (u: number) => 1.75 * u ** 1.9;
  const trunk = surface(rings * steps, near ? 9 : 5, (u, v, out) => {
    const f = (u * rings) % 1;
    const bulge = near ? 1 + 0.13 * Math.sin(Math.PI * Math.min(1, f * 1.05 + 0.02)) ** 0.7 - 0.03 : 1.05;
    const r = (0.56 - 0.27 * u ** 0.8 + 0.18 * (1 - u) ** 8) * bulge;
    const a = v * Math.PI * 2;
    out.set(Math.cos(a) * r, u * H - 0.15, bend(u) + Math.sin(a) * r);
  });
  const dark = new THREE.Color('#7d4420');
  const warm = new THREE.Color('#c07a42');
  b.add(trunk, (p, _n, out) => {
    const f = (((p.y + 0.15) / H) * rings) % 1;
    out.copy(dark).lerp(warm, near ? 0.25 + 0.75 * Math.sin(Math.PI * clamp01(f)) ** 0.5 : 0.62).multiplyScalar(0.78 + 0.22 * clamp01(p.y / 2));
  }, 0.86);
  // cocos
  const nut: Paint = (_p, n, out) => out.set('#7a4320').lerp(new THREE.Color('#b8733c'), clamp01(n.y * 0.5 + 0.6));
  for (const [x, y, z, r] of near ? [[0.42, -0.35, 0.3, 0.42], [-0.42, -0.3, 0.32, 0.44], [0.02, -0.62, 0.5, 0.4], [0.05, -0.35, -0.45, 0.38]] : [[0, -0.4, 0.3, 0.55]])
    b.add(sphere(near ? 11 : 6, near ? 7 : 4), nut, 0.8, mat(x, top.y + y, top.z + z, 0, 0, 0, r));
  // folhas em duas camadas
  const layers: [number, number, number, number, number][] = near
    ? [[7, 0.42, -1.45, 4.1, 1.12], [4, 1.0, -0.85, 3.3, 0.95]]
    : [[6, 0.42, -1.45, 4.1, 1.1], [3, 1.0, -0.85, 3.3, 0.95]];
  layers.forEach(([count, from, to, length, width], k) => {
    const g = blade({ length, width, from, to, fold: 0.42, lobes: near ? 5 : 0, rows: 4, sides: near ? 8 : 4 });
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + k * 0.5 + 0.2;
      b.add(g, frondPaint(width), 0.62, mat(top.x, top.y - 0.05 + k * 0.12, top.z, 0, a, 0, 1 - (i % 2) * 0.08));
    }
  });
}

// ---------- plantas baixas ----------

/** Moita de folhas largas. */
export function leafy(b: Builder): void {
  const wide = blade({ length: 1.35, width: 0.33, from: 1.0, to: -0.5, fold: 0.35, lobes: 0, rows: 6, sides: 8 });
  const tall = blade({ length: 1.25, width: 0.28, from: 1.4, to: 0.45, fold: 0.35, lobes: 0, rows: 5, sides: 8 });
  for (let i = 0; i < 7; i++) b.add(wide, frondPaint(0.33), 0.6, mat(0, 0, 0, 0, (i / 7) * 6.283, 0, 0.9 + (i % 3) * 0.12));
  for (let i = 0; i < 4; i++) b.add(tall, frondPaint(0.28), 0.6, mat(0, 0, 0, 0, i * 1.57 + 0.4, 0));
}

/** A mesma moita vista de longe. */
export function leafyFar(b: Builder): void {
  const g = blade({ length: 1.3, width: 0.4, from: 1.1, to: -0.4, fold: 0.35, lobes: 0, rows: 3, sides: 4 });
  for (let i = 0; i < 6; i++) b.add(g, frondPaint(0.4), 0.6, mat(0, 0, 0, 0, i * 1.047, 0, 0.9 + (i % 2) * 0.2));
}

/** Moita redonda dos morros. */
export function shrub(b: Builder): void {
  const paint: Paint = (_p, n, out) => out.set('#2f7d22').lerp(new THREE.Color('#6cb52e'), clamp01(n.y * 0.55 + 0.5));
  for (const [x, y, z, r] of [[0, 0.42, 0, 0.62], [0.52, 0.28, 0.12, 0.45], [-0.5, 0.3, -0.05, 0.48]]) b.add(sphere(9, 6), paint, 0.95, mat(x, y, z, 0, 0, 0, r, r * 0.9, r));
}

/** Folha recortada grande, tipo costela-de-adão, para os cantos. */
export function monstera(b: Builder): void {
  const g = blade({ length: 1.9, width: 0.85, from: 1.15, to: -0.35, fold: 0.22, lobes: 5, rows: 0, sides: 8 });
  for (let i = 0; i < 6; i++) b.add(g, frondPaint(0.85), 0.55, mat(0, 0, 0, 0, i * 1.047 + 0.3, 0, 0.8 + (i % 2) * 0.25));
}

/** Hibisco grande com o miolo comprido. */
export function hibiscus(b: Builder, petal: string): void {
  b.add(new THREE.CylinderGeometry(0.03, 0.04, 0.55, 5, 1, true), '#3f8f2e', 0.8, mat(0, 0.27, 0));
  const light = new THREE.Color(petal);
  const deep = new THREE.Color(petal).multiplyScalar(0.45);
  const g = surface(3, 6, (u, v, out) => {
    const a = v * Math.PI * 2;
    const w = 0.17 * Math.sin(Math.PI * (0.12 + 0.8 * u)) ** 0.8;
    out.set(Math.cos(a) * w, 0.1 * u ** 2 + Math.sin(a) * 0.022 + 0.03 * Math.cos(a) ** 2, 0.36 * u);
  });
  // pétala fina: a luz é a do lado de cima inteiro, senão a borda fica desbotada
  const flat = g.getAttribute('normal');
  for (let i = 0; i < flat.count; i++) flat.setXYZ(i, 0, 1, 0);
  b.at(mat(0, 0.58, 0, 0.7, 0, 0), () => {
    for (let i = 0; i < 5; i++) b.add(g, (p, _n, out) => out.copy(deep).lerp(light, clamp01(p.z * 5)), 0.75, mat(0, 0, 0, 0, (i / 5) * 6.283, 0));
    b.add(tube([[0, 0, 0], [0, 0.16, 0.02], [0, 0.3, 0.07]], 0.028, 2, 4), '#ffd23f', 0.5);
    b.add(sphere(5, 4), '#ffd23f', 0.5, mat(0, 0.31, 0.07, 0, 0, 0, 0.06));
  });
  for (const s of [-1, 1]) b.add(sphere(5, 3), '#4a9c34', 0.7, mat(s * 0.16, 0.16, 0, 0, 0, s * 0.6, 0.2, 0.03, 0.09));
}

// ---------- pedras ----------

export function boulder(b: Builder, seed: number): void {
  const g = sphere(14, 9);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const k = 1 + 0.09 * Math.sin(x * 2.6 + seed) * Math.cos(z * 2.3 + seed * 2) + 0.06 * Math.sin(y * 3.7 + seed * 3);
    p.setXYZ(i, x * k, y * k * 0.78, z * k);
  }
  g.computeVertexNormals();
  // a emenda da esfera fica com a mesma normal dos dois lados
  const q = g.getAttribute('normal');
  const w = 15;
  for (let i = 0; i < p.count; i += w) {
    const n = new THREE.Vector3().fromBufferAttribute(q, i).add(new THREE.Vector3().fromBufferAttribute(q, i + w - 1)).normalize();
    q.setXYZ(i, n.x, n.y, n.z);
    q.setXYZ(i + w - 1, n.x, n.y, n.z);
  }
  const low = new THREE.Color('#6f625f');
  const high = new THREE.Color('#b3a7a2');
  b.add(g, (_p, n, out) => out.copy(low).lerp(high, clamp01(n.y * 0.6 + 0.5)), 0.93);
}

// ---------- barracas ----------

function roof(b: Builder, W: number, D: number, eave: number, rise: number): void {
  const half = W / 2 + 0.55;
  const slope = Math.atan2(rise, half);
  const long = Math.hypot(rise, half);
  const deep = D + 0.9;
  const cols = Math.round(deep / 0.62);
  const rows = 4;
  const tile = new THREE.CapsuleGeometry(0.33, long / rows - 0.2, 2, 8).rotateZ(Math.PI / 2);
  const shade = (k: number): Paint => (_p, n, out) => out.set('#a83c28').lerp(new THREE.Color(k % 3 ? TILE : '#e06b47'), clamp01(n.y * 0.7 + 0.45));
  for (const s of [-1, 1]) {
    b.at(mat(0, eave + rise, 0, 0, s < 0 ? Math.PI : 0, 0), () => {
      b.at(mat(0, 0, 0, 0, 0, -slope), () => {
        b.add(box(long, 0.2, deep - 0.1, 0.06), '#8f3523', 0.7, mat(long / 2, -0.12, 0));
        for (let r = 0; r < rows; r++)
          for (let c = 0; c < cols; c++)
            b.add(tile, shade(r * 5 + c * 3), 0.6, mat(((r + 0.55) / rows) * long, 0.05 + (rows - r) * 0.035, ((c + 0.5) / cols - 0.5) * deep, 0, 0, -0.07, 1, 0.62, 1));
      });
    });
  }
  const ridge = new THREE.CapsuleGeometry(0.3, deep / 5 - 0.1, 2, 9).rotateX(Math.PI / 2);
  for (let i = 0; i < 5; i++) b.add(ridge, shade(i), 0.6, mat(0, eave + rise + 0.18, ((i + 0.5) / 5 - 0.5) * deep, 0, 0, 0, 1, 0.8, 1));
}

export function lifeRing(b: Builder, r: number): void {
  for (let i = 0; i < 8; i++) b.add(new THREE.TorusGeometry(r, r * 0.3, 9, 5, Math.PI / 4), i % 2 ? '#fff6ea' : RED, 0.45, mat(0, 0, 0, 0, 0, (i * Math.PI) / 4 + 0.2));
}

const WHITE = '#fbf3e4';

export function hut(b: Builder, kind: 'kiosk' | 'yellow' | 'blue'): void {
  const W = 4.6;
  const D = 3.8;
  const H = 2.9;
  const trim = kind === 'yellow' ? SUNNY : SEA_BLUE;
  const board = kind === 'yellow' ? '#ffd257' : kind === 'blue' ? '#5b9be0' : WHITE;
  // paredes de tábuas
  const n = 6;
  const plank = box(W - 0.2, H / n - 0.02, D - 0.2, 0.07);
  for (let i = 0; i < n; i++) b.add(plank, new THREE.Color(kind === 'yellow' && i < 2 ? WHITE : board).multiplyScalar(0.86 + 0.028 * i), 0.7, mat(0, (i + 0.5) * (H / n), 0));
  b.add(box(W + 0.35, 0.3, D + 0.35, 0.1), '#cdb48d', 0.8, mat(0, 0.1, 0));
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.add(box(0.42, H, 0.42, 0.1), trim, 0.5, mat(x * (W / 2 - 0.1), H / 2, z * (D / 2 - 0.1)));
  // empena
  const rise = 1.55;
  b.add(extrude(new THREE.Shape(V2([[-W / 2, H - 0.1], [W / 2, H - 0.1], [0, H + rise - 0.25]])), D - 0.15, 0), trim, 0.6);
  for (const z of [-1, 1]) for (const s of [-1, 1]) b.add(box(2.95, 0.34, 0.2, 0.07), trim, 0.5, mat(s * 1.35, H + rise * 0.5 - 0.17, z * (D / 2 + 0.34), 0, 0, -s * Math.atan2(rise, W / 2 + 0.55)));
  roof(b, W, D, H - 0.12, rise);

  b.at(mat(0, 0, D / 2), () => {
    if (kind === 'kiosk') {
      b.add(box(2.9, 1.5, 0.2, 0.05), '#4a2c1b', 0.9, mat(0, 1.95, -0.05));
      for (const s of [-1, 1]) b.add(box(0.2, 1.7, 0.3, 0.06), trim, 0.5, mat(s * 1.5, 1.95, 0));
      b.add(box(3.4, 0.2, 0.95, 0.08), '#e0a75c', 0.6, mat(0, 1.15, 0.35));
      // água de coco com canudo e garrafas
      b.add(sphere(14, 10), '#5fae2a', 0.45, mat(-0.6, 1.53, 0.45, 0, 0, 0, 0.34, 0.31, 0.34));
      b.add(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 14), '#fff6e0', 0.6, mat(-0.6, 1.83, 0.45));
      b.add(tube([[-0.6, 1.8, 0.45], [-0.5, 2.15, 0.45], [-0.3, 2.22, 0.45]], 0.035, 5, 6), RED, 0.4);
      for (const [x, k] of [[0.35, 0.8], [0.72, 1.1]]) {
        b.add(new THREE.LatheGeometry(V2([[0, 0], [0.17, 0], [0.18, 0.3], [0.09, 0.42], [0.09, 0.52], [0, 0.52]]), 12), '#f5a623', 0.35, mat(x, 1.25, 0.4, 0, 0, 0, k));
        b.add(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 10), '#fff0cf', 0.5, mat(x, 1.25 + 0.55 * k, 0.4));
      }
      // toldo listrado com barra em ondas
      for (let i = 0; i < 7; i++) {
        const paint = i % 2 ? '#fff8ea' : SUNNY;
        b.at(mat((i - 3) * 0.52, 2.98, 0.05, 0.62, 0, 0), () => b.add(box(0.52, 0.12, 1.35, 0.05), paint, 0.55, mat(0, 0, 0.62)));
        b.add(new THREE.CylinderGeometry(0.26, 0.26, 0.1, 12, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2), paint, 0.55, mat((i - 3) * 0.52, 2.2, 1.18));
      }
    } else {
      b.at(mat(0, 1.75, 0), () => {
        b.add(box(1.5, 1.45, 0.16, 0.06), kind === 'yellow' ? WHITE : '#d9ecff', 0.55);
        b.add(box(1.15, 1.1, 0.2, 0.05), kind === 'yellow' ? TEAL : '#25405f', 0.5, mat(0, 0, 0.02));
        if (kind === 'yellow') for (const s of [-1, 1]) for (let i = 0; i < 6; i++) b.add(box(0.5, 0.11, 0.09, 0.03), '#35b3bd', 0.5, mat(s * 0.28, (i - 2.5) * 0.17, 0.13, 0.45, 0, 0));
        b.add(box(1.75, 0.16, 0.42, 0.06), WHITE, 0.6, mat(0, -0.8, 0.12));
        if (kind === 'blue') for (const x of [-0.5, 0, 0.5]) b.add(sphere(8, 6), x ? '#ff8f7a' : YELLOW, 0.6, mat(x, -0.6, 0.15, 0, 0, 0, 0.17));
      });
    }
  });
  // boia na parede de quem vem chegando
  if (kind !== 'yellow') b.at(mat(-W / 2 + 0.02, 1.75, 0.1, 0, -Math.PI / 2, 0), () => lifeRing(b, 0.62));
}

/** Prancha em pé, encostada para trás. */
export function surfboard(b: Builder, a: string, c: string): void {
  b.add(sphere(40, 16), (p, _n, out) => {
    const k = Math.abs(p.x) / Math.sqrt(Math.max(0.02, 1 - p.y * p.y));
    out.set(k < 0.2 ? '#fff6e4' : k < 0.62 ? a : c);
  }, 0.3, mat(0, 1.55, 0, -0.16, 0, 0, 0.5, 1.65, 0.1));
}

export function pottedPlant(b: Builder): void {
  b.add(new THREE.LatheGeometry(V2([[0, 0], [0.38, 0], [0.62, 0.35], [0.6, 0.68], [0.5, 0.74], [0.42, 0.7], [0, 0.66]]), 18), '#f3e8d3', 0.6);
  b.at(mat(0, 0.6, 0, 0, 0, 0, 0.95), () => leafy(b));
}

// ---------- coisas de praia ----------

export function umbrella(b: Builder, a: string, c: string): void {
  b.at(mat(0, 0, 0, 0.09, 0, 0.05), () => {
    b.add(new THREE.CylinderGeometry(0.11, 0.13, 3.1, 10), TIMBER, 0.6, mat(0, 1.5, 0));
    const T = 1.2;
    const R = 2.25 / Math.sin(T);
    const k = 0.62;
    const y0 = 2.75 - R * Math.cos(T) * k;
    for (let i = 0; i < 8; i++) {
      const paint = i % 2 ? c : a;
      b.add(new THREE.SphereGeometry(R, 4, 6, (i * Math.PI) / 4, Math.PI / 4, 0, T), paint, 0.5, mat(0, y0, 0, 0, 0, 0, 1, k, 1));
      // barra gordinha de cada gomo
      b.add(new THREE.TorusGeometry(2.24, 0.1, 7, 4, Math.PI / 4).rotateX(Math.PI / 2), paint, 0.5, mat(0, 2.75, 0, 0, ((i + 1) * Math.PI) / 4 - Math.PI, 0));
      const q = (i * Math.PI) / 4;
      b.add(sphere(7, 5), paint, 0.5, mat(-Math.cos(q) * 2.26, 2.74, Math.sin(q) * 2.26, 0, 0, 0, 0.12));
    }
    b.add(new THREE.CircleGeometry(2.22, 24).rotateX(Math.PI / 2), '#c8a86a', 0.9, mat(0, 2.78, 0));
    b.add(sphere(10, 8), a, 0.4, mat(0, 2.75 + R * (1 - Math.cos(T)) * k + 0.05, 0, 0, 0, 0, 0.16));
  });
}

export function lounger(b: Builder, stripe: string): void {
  const slab = (length: number) => {
    for (let i = 0; i < 5; i++) b.add(box(0.215, 0.13, length, 0.05), i % 2 ? '#fff8ea' : stripe, 0.6, mat((i - 2) * 0.205, 0.05, length / 2));
    for (const s of [-1, 1]) b.add(box(0.11, 0.14, length + 0.08, 0.04), '#d89a55', 0.6, mat(s * 0.58, 0, length / 2));
  };
  b.at(mat(0, 0.5, -0.35), () => slab(1.55));
  b.at(mat(0, 0.52, -0.35, 0.95, Math.PI, 0), () => b.at(mat(0, 0, 0, -1.9, 0, 0), () => slab(1.2)));
  for (const z of [-0.2, 0.95]) {
    for (const s of [-1, 1]) b.add(box(0.12, 0.5, 0.12, 0.04), '#c98745', 0.6, mat(s * 0.56, 0.25, z));
    b.add(box(1.2, 0.1, 0.1, 0.04), '#c98745', 0.6, mat(0, 0.2, z));
  }
}

const SAND = '#e6bb78';

export function sandCastle(b: Builder): void {
  const tower = (x: number, z: number, r: number, h: number) => {
    b.at(mat(x, 0, z), () => {
      b.add(new THREE.LatheGeometry(V2([[0, 0], [r * 1.18, 0], [r * 1.05, 0.12], [r * 0.86, h], [0, h]]), 18), SAND, 0.94);
      for (let i = 0; i < 6; i++) b.add(box(r * 0.42, r * 0.36, r * 0.34, 0.03), '#eec688', 0.94, mat(Math.cos(i * 1.047) * r * 0.68, h + r * 0.13, Math.sin(i * 1.047) * r * 0.68, 0, -i * 1.047 + 1.57, 0));
      for (const a of [-0.45, 0.45]) b.add(sphere(8, 6), '#8f6434', 0.95, mat(Math.sin(a) * r * 0.95, h * 0.55, Math.cos(a) * r * 0.95, 0, a, 0, 0.09, 0.14, 0.04));
    });
  };
  tower(0, 0, 0.85, 1.25);
  tower(-0.95, 0.35, 0.42, 0.65);
  tower(0.95, 0.4, 0.42, 0.6);
  b.add(sphere(16, 6), SAND, 0.94, mat(0, 0, 0.1, 0, 0, 0, 1.6, 0.16, 1.25));
  b.add(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6), '#fff0d8', 0.5, mat(0, 1.65, 0));
  b.add(extrude(new THREE.Shape(V2([[0, 0], [0.55, 0.2], [0, 0.4]])), 0.04, 0.02), RED, 0.5, mat(0.02, 1.7, 0));
}

export function bucket(b: Builder): void {
  b.add(new THREE.LatheGeometry(V2([[0, 0], [0.26, 0], [0.36, 0.58], [0.42, 0.6], [0.41, 0.67], [0.33, 0.66], [0.3, 0.5], [0, 0.48]]), 18), RED, 0.4);
  b.add(new THREE.TorusGeometry(0.38, 0.025, 5, 14, Math.PI), '#fff0d8', 0.4, mat(0, 0.62, 0, 0.6, 0, 0));
  b.at(mat(0.75, 0.0, 0.1, 0, 0, -0.35), () => {
    b.add(new THREE.CylinderGeometry(0.045, 0.045, 0.75, 7), SUNNY, 0.4, mat(0, 0.62, 0));
    b.add(sphere(10, 7), SUNNY, 0.4, mat(0, 0.14, 0, 0, 0, 0, 0.18, 0.24, 0.06));
    b.add(new THREE.TorusGeometry(0.13, 0.04, 6, 12), SUNNY, 0.4, mat(0, 1.08, 0));
  });
}

export function starfish(b: Builder): void {
  b.add(extrude(starShape(0.55, 0.2), 0.06, 0.09), (_p, n, out) => out.set('#d9602a').lerp(new THREE.Color('#ff9a52'), clamp01(n.z)), 0.75, mat(0, 0.1, 0, -Math.PI / 2, 0, 0.3));
}

// ---------- farol ----------

export function lighthouse(b: Builder): void {
  const r = (y: number) => 1.9 - y * 0.115;
  b.add(new THREE.CylinderGeometry(2.3, 2.5, 0.5, 28), '#cdbfae', 0.8, mat(0, 0.2, 0));
  const bands = ['#fff6ea', RED, '#fff6ea', RED, '#fff6ea'];
  bands.forEach((c, i) => {
    const y = 0.4 + i * 1.5;
    b.add(new THREE.CylinderGeometry(r(y + 1.5), r(y), 1.5, 28, 1, true), c, 0.55, mat(0, y + 0.75, 0));
  });
  b.add(extrude(new THREE.Shape(V2([[-0.42, 0], [0.42, 0], [0.42, 1.1], [0.25, 1.4], [-0.25, 1.4], [-0.42, 1.1]])), 0.2, 0.05), SEA_BLUE, 0.5, mat(0, 0.45, 1.85));
  for (const y of [3.6, 5.9]) b.add(sphere(12, 9), '#2b3f5c', 0.3, mat(0, y, r(y), 0, 0, 0, 0.26, 0.36, 0.1));
  // varanda, lanterna e cúpula
  b.add(new THREE.CylinderGeometry(1.75, 1.35, 0.4, 28), RED, 0.5, mat(0, 8.05, 0));
  for (const y of [8.65, 8.95]) b.add(new THREE.TorusGeometry(1.62, 0.05, 6, 28).rotateX(Math.PI / 2), '#fff6ea', 0.5, mat(0, y, 0));
  for (let i = 0; i < 12; i++) b.add(new THREE.CylinderGeometry(0.05, 0.05, 0.75, 5), '#fff6ea', 0.5, mat(Math.cos(i * 0.5236) * 1.62, 8.6, Math.sin(i * 0.5236) * 1.62));
  b.add(new THREE.CylinderGeometry(0.85, 0.85, 1.3, 20), '#ffe27a', 0.15, mat(0, 8.9, 0));
  for (let i = 0; i < 8; i++) b.add(box(0.1, 1.35, 0.1, 0.03), '#fff6ea', 0.5, mat(Math.cos(i * 0.785) * 0.87, 8.9, Math.sin(i * 0.785) * 0.87));
  b.add(new THREE.LatheGeometry(V2([[0, 1.15], [0.35, 1.05], [0.85, 0.6], [1.2, 0.08], [1.2, -0.05], [0, -0.05]]), 24), RED, 0.45, mat(0, 9.6, 0));
  b.add(sphere(10, 8), RED, 0.4, mat(0, 10.85, 0, 0, 0, 0, 0.22));
}

export function sailboat(b: Builder, sail: string): void {
  b.add(surface(10, 12, (u, v, out) => {
    const a = v * Math.PI * 2;
    const w = 0.95 * Math.sin(Math.PI * (0.06 + 0.88 * u)) ** 0.6;
    out.set(Math.cos(a) * w, Math.max(-0.4, Math.sin(a) * 0.75) + (u - 0.5) ** 2 * 1.2, (u - 0.5) * 5);
  }), (p, _n, out) => out.set(p.y > 0.38 ? '#fff6ea' : RED), 0.45, mat(0, 0.25, 0));
  b.add(new THREE.CylinderGeometry(0.07, 0.09, 5.6, 7), TIMBER, 0.6, mat(0, 3.4, 0.3));
  b.add(extrude(new THREE.Shape(V2([[0.15, 0], [2.4, 0], [0.15, 4.3]])), 0.05, 0.05), sail, 0.6, mat(0, 1.7, 0.2, 0, Math.PI / 2, 0));
  b.add(extrude(new THREE.Shape(V2([[-0.2, 0], [-1.9, 0], [-0.2, 3.4]])), 0.05, 0.05), '#fff8ea', 0.6, mat(0, 1.7, 0.2, 0, Math.PI / 2, 0));
}

/** Mourão de madeira com a corda até o próximo, em coordenadas do mundo. */
export function ropeFence(b: Builder, x0: number, z0: number, x1: number, z1: number, height: number): void {
  b.add(new THREE.CapsuleGeometry(0.19, height - 0.25, 2, 8), TIMBER, 0.75, mat(x0, height / 2 - 0.05, z0));
  b.add(new THREE.TorusGeometry(0.2, 0.05, 4, 8).rotateX(Math.PI / 2), ROPE, 0.8, mat(x0, height * 0.72, z0));
  const y = height * 0.72;
  const at = (t: number): [number, number, number] => [x0 + (x1 - x0) * t, y - Math.sin(Math.PI * t) * height * 0.28, z0 + (z1 - z0) * t];
  b.add(tube([0, 0.25, 0.5, 0.75, 1].map(at), 0.06, 7, 5), ROPE, 0.8);
}
