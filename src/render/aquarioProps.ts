// Peças do Aquário Azul: corais, algas, pedras, móveis, colunas, arcos e as paredes de vidro que seguem um caminho.
import * as THREE from 'three';
import { box } from './props';
import { smooth } from './scenery';
import { Builder, extrude, mat, starShape, surface, tube, type Paint } from './toy';

export const NAVY = '#27457f';
export const NAVY_DARK = '#1b2f5c';
export const SAND = '#e9b484';
export const SAND_DARK = '#c79470';
export const COPPER = '#d07428';
export const STAR = '#ffc928';
/** Luzes: valores acima de 1 continuam brilhando depois do ajuste de tom. */
export const WARM: Paint = (_p, _n, o) => o.setRGB(1.9, 0.86, 0.17);
export const WARM_SOFT: Paint = (_p, _n, o) => o.setRGB(1.6, 0.56, 0.05);
export const AQUA: Paint = (_p, _n, o) => o.setRGB(0.14, 0.80, 0.94);

const C = (h: string) => new THREE.Color(h);
type Detail = 'near' | 'far';

// ---------- fundo do mar ----------

/** Esponja de tubos, com a boca funda. */
export function sponge(b: Builder, detail: Detail, hex: string): void {
  const near = detail === 'near';
  const [lo, hi, hole] = [C(hex).multiplyScalar(0.72), C(hex).multiplyScalar(1.3), C(hex).multiplyScalar(0.35)];
  const pipes = [[0, 0, 1.9, 0.34, 0, 0], [0.62, 0.15, 1.35, 0.3, 0.1, -0.28], [-0.6, 0.1, 1.5, 0.31, 0.05, 0.25], [0.25, 0.6, 1.0, 0.27, 0.35, -0.1], [-0.35, 0.62, 0.8, 0.25, 0.4, 0.2], [0.15, -0.55, 1.45, 0.28, -0.25, -0.08]];
  for (const [x, z, h, r, rx, rz] of near ? pipes : pipes.slice(0, 4)) {
    const prof = near
      ? [[r * 0.75, 0], [r * 0.85, h * 0.3], [r * 0.92, h * 0.7], [r * 1.12, h * 0.9], [r * 1.1, h], [r * 0.86, h * 1.03], [r * 0.6, h * 0.97], [0, h * 0.8]]
      : [[r * 0.8, 0], [r * 1.1, h * 0.88], [r * 1.05, h], [r * 0.75, h * 1.02], [0, h * 0.75]];
    b.add(new THREE.LatheGeometry(prof.map(([a, y]) => new THREE.Vector2(a, y)), near ? 11 : 8), (p, _n, o) => {
      if (Math.hypot(p.x, p.z) < r * 0.62 && p.y > h * 0.7) o.copy(hole);
      else o.copy(lo).lerp(hi, smooth(0, h, p.y));
    }, 0.62, mat(x, -0.1, z, rx, 0, rz));
  }
}

/** Coral em galhos roliços. */
export function branches(b: Builder, detail: Detail, hex: string): void {
  const near = detail === 'near';
  const [lo, hi] = [C(hex).multiplyScalar(0.7), C(hex).lerp(C('#ffffff'), 0.08).multiplyScalar(1.25)];
  const paint: Paint = (p, _n, o) => o.copy(lo).lerp(hi, smooth(0.1, 1.8, p.y));
  const arms: [number, number, number][][] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 6.283 + 0.4;
    const q = i ? 0.75 + (i % 3) * 0.14 : 0.12;
    const h = 1.35 + ((i * 7) % 5) * 0.13;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const mid: [number, number, number] = [c * q * 0.62, h * 0.5, s * q * 0.62];
    arms.push([[c * 0.08, 0, s * 0.08], [c * q * 0.35, h * 0.2, s * q * 0.35], mid, [c * q, h, s * q]]);
    if (near) {
      arms.push([mid, [c * q * 0.95 - s * 0.2, h * 0.62, s * q * 0.95 + c * 0.2], [c * q * 1.05 - s * 0.34, h * 0.86, s * q * 1.05 + c * 0.34]]);
      arms.push([mid, [c * q * 0.55 + s * 0.2, h * 0.7, s * q * 0.55 - c * 0.2], [c * q * 0.5 + s * 0.3, h * 0.98, s * q * 0.5 - c * 0.3]]);
    }
  }
  arms.forEach((pts, i) => {
    const r = near && i % 3 ? 0.1 : 0.135;
    b.add(tube(pts, r, near ? 4 : 2, near ? 6 : 4), paint, 0.6);
    const e = pts[pts.length - 1];
    b.at(new THREE.Matrix4(), () => b.add(new THREE.SphereGeometry(r * 1.3, near ? 7 : 4, near ? 5 : 3).translate(...e), paint, 0.6));
  });
}

/** Coral-cérebro: bola com sulcos sinuosos. */
export function brain(b: Builder, detail: Detail, hex: string): void {
  const near = detail === 'near';
  const groove = (x: number, y: number, z: number) => Math.sin(x * 7 + Math.sin(z * 5) * 1.6 + Math.sin(y * 6) * 1.4) * Math.sin(z * 6 + Math.sin(x * 4.5) * 1.8);
  const [lo, hi] = [C(hex).multiplyScalar(0.5), C(hex).lerp(C('#ffffff'), 0.08).multiplyScalar(1.25)];
  b.add(surface(near ? 20 : 6, near ? 38 : 9, (u, v, o) => {
    const [a, k] = [v * 6.2832, Math.sin(u * 1.72)];
    o.set(Math.cos(a) * k, Math.cos(u * 1.72), Math.sin(a) * k);
    const d = 1 + (near ? 0.05 * groove(o.x, o.y, o.z) : 0);
    o.set(o.x * 1.25 * d, o.y * 0.98 * d, o.z * 1.15 * d);
  }), (p, _n, o) => o.copy(lo).lerp(hi, 0.35 * smooth(0, 0.9, p.y) + 0.65 * smooth(-0.35, 0.3, groove(p.x / 1.25, p.y, p.z / 1.15))), 0.7);
}

/** Alga gordinha, com gomos. */
export function kelp(b: Builder, detail: Detail, hex = '#4fae2c'): void {
  const near = detail === 'near';
  const [lo, hi] = [C(hex).multiplyScalar(0.42), C(hex).lerp(C('#c8ef5a'), 0.45)];
  const n = near ? 6 : 4;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4;
    const h = 2.7 - (i % 3) * 0.6 - i * 0.12;
    const lean = i ? 0.55 : 0.1;
    b.add(surface(near ? 14 : 5, near ? 8 : 5, (u, v, o) => {
      const t = v * 6.2832;
      const r = (0.15 + 0.045 * Math.sin(u * 17 + i)) * Math.sin(Math.min(1, u * 1.04 + 0.09) * Math.PI) ** 0.35 + 0.01;
      const w = Math.sin(u * 4 + i) * 0.13;
      const q = 0.14 + lean * u * u;
      o.set(Math.cos(a) * q - Math.sin(a) * w + Math.cos(t) * r * 1.25, u * h, Math.sin(a) * q + Math.cos(a) * w + Math.sin(t) * r);
    }), (p, _n, o) => o.copy(lo).lerp(hi, smooth(0, h, p.y)), 0.55);
  }
}

/** Pedra lisa azul-arroxeada. */
export function reefRock(b: Builder, detail: Detail): void {
  const near = detail === 'near';
  b.add(surface(near ? 12 : 5, near ? 18 : 8, (u, v, o) => {
    const [a, k] = [v * 6.2832, Math.sin(u * Math.PI * 0.62)];
    const d = 1 + 0.07 * Math.sin(a * 2 + 1) + 0.05 * Math.sin(a * 3 + u * 4);
    o.set(Math.cos(a) * k * 1.35 * d, Math.cos(u * Math.PI * 0.62) * 0.95, Math.sin(a) * k * 1.1 * d);
  }), (p, _n, o) => o.set('#39457a').lerp(C('#7e84b8'), smooth(-0.2, 0.95, p.y)), 0.75);
}

// ---------- salão ----------

/** Sofá creme e vermelho. */
export function sofa(b: Builder): void {
  b.add(box(3.6, 0.55, 1.35, 0.2), SAND, 0.55, mat(0, 0.42, 0));
  b.add(box(3.0, 0.32, 1.1, 0.15), '#c9302c', 0.55, mat(0, 0.8, 0.12));
  b.add(box(3.5, 1.15, 0.42, 0.2), SAND, 0.55, mat(0, 1.15, -0.55, -0.12, 0, 0));
  for (const x of [-1, 0, 1]) b.add(box(0.98, 0.78, 0.26, 0.12), '#c9302c', 0.55, mat(x, 1.22, -0.33, -0.12, 0, 0));
  for (const s of [-1, 1]) {
    b.add(box(0.5, 0.85, 1.4, 0.22), SAND, 0.55, mat(s * 1.72, 0.7, 0.02));
    b.add(box(0.6, 0.26, 1.2, 0.1), SAND_DARK, 0.6, mat(s * 1.55, 0.13, 0));
  }
}

/** Vaso redondo com corais e algas. */
export function planter(b: Builder, k: number): void {
  b.add(new THREE.LatheGeometry([[0, 0], [1.15, 0], [1.32, 0.2], [1.5, 0.85], [1.62, 0.95], [1.6, 1.12], [1.42, 1.12], [1.35, 0.98], [0, 1.02]].map(([r, y]) => new THREE.Vector2(r, y)), 20),
    (p, _n, o) => o.set(p.y > 0.95 && Math.hypot(p.x, p.z) < 1.38 ? '#5b4a6a' : SAND).multiplyScalar(0.78 + 0.22 * smooth(0, 0.8, p.y)), 0.6);
  b.at(mat(0, 0.95, -0.35, 0, k, 0, 1.15), () => kelp(b, 'near'));
  b.at(mat(-0.65, 0.95, 0.5, 0, k * 2, 0, 0.52), () => (k % 2 ? sponge(b, 'far', '#9a62dc') : brain(b, 'far', '#8d66d8')));
  b.at(mat(0.6, 0.95, 0.5, 0, 1, 0, 0.62), () => sponge(b, 'far', '#ff6f6a'));
}

/** Pedra com a estrela dourada, cercada de esponjas e algas: o enfeite do primeiro plano da ilustração. */
export function starRock(b: Builder, glow: Builder): void {
  b.at(mat(0, 0.1, 0, 0, 0, 0, 1.35, 1.75, 1.25), () => reefRock(b, 'near'));
  b.at(mat(1.7, 0, 0.75, 0, 1, 0, 0.75), () => reefRock(b, 'near'));
  b.at(mat(-1.75, 0, 0.5, 0, 2, 0, 0.62), () => reefRock(b, 'near'));
  b.at(mat(0, 1.02, 1.36, -0.32, 0, 0), () => {
    b.add(extrude(starShape(0.66), 0.14, 0.12), '#e8901c', 0.4);
    glow.at(mat(0, 1.02, 1.36, -0.32, 0, 0), () => glow.add(extrude(starShape(0.56), 0.36, 0.08), (_p, _n, o) => o.setRGB(1.5, 0.62, 0.04)));
  });
  b.at(mat(-1.35, 0.1, -0.95, 0, 0, 0, 1.45), () => sponge(b, 'near', '#ff6687'));
  b.at(mat(1.7, 0, -0.7, 0, 2, 0, 1.25), () => kelp(b, 'near'));
  b.at(mat(-2.35, 0, 0.9, 0, 1, 0, 0.6), () => kelp(b, 'near'));
}

export const LAMP_H = 1.5;
/** Poste baixo de cobre com cúpula acesa. */
export function bollard(b: Builder, glow: Builder, near = true): void {
  const n = near ? 16 : 10;
  b.add(new THREE.CylinderGeometry(0.46, 0.5, 0.86, n), (p, _q, o) => o.set(COPPER).multiplyScalar(0.62 + 0.38 * smooth(-0.4, 0.4, p.y)), 0.5, mat(0, 0.43, 0));
  for (const y of [0.88, 1.2]) b.add(new THREE.TorusGeometry(0.46, 0.075, 6, n).rotateX(Math.PI / 2), '#e0862f', 0.4, mat(0, y, 0));
  glow.add(new THREE.CylinderGeometry(0.45, 0.45, 0.3, n, 1, true), WARM_SOFT, 1, mat(0, 1.04, 0));
  glow.add(new THREE.SphereGeometry(0.41, n, 7, 0, 6.2832, 0, Math.PI / 2), (p, _q, o) => o.setRGB(2.0, 1.15, 0.36).lerp(new THREE.Color(1.6, 0.5, 0.04), smooth(0.3, 0.0, p.y)), 1, mat(0, 1.22, 0));
}

/** Coluna de pedra com capitel azul e anéis acesos. */
export function column(b: Builder, glow: Builder, h: number): void {
  const lathe = (pts: number[][]) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 16);
  // luz dos anéis que escorre pela pedra
  const stone: Paint = (p, _n, o) => {
    o.set(SAND).multiplyScalar(0.72);
    const k = Math.max(Math.exp(-((p.y - 5.3) ** 2) * 0.45), Math.exp(-((p.y - 8.7) ** 2) * 0.45));
    o.r += 0.55 * k; o.g += 0.17 * k; o.b -= 0.05 * k;
  };
  b.add(lathe([[1.55, 0], [1.55, 0.7], [1.35, 0.95], [1.2, 1.0]]), NAVY, 0.45);
  b.add(lathe([[1.12, 0.9], [1.08, 2], [1.05, 3], [1.05, 4], [1.1, 4.7], [1.16, 5.2]]), stone, 0.7);
  b.add(lathe([[1.3, 5.75], [1.42, 5.9], [1.42, 6.4], [1.5, 7.6], [1.78, 8.2], [1.78, 8.4], [1.4, 8.45]]), NAVY, 0.45);
  b.add(lathe(h > 12 ? [[1.35, 8.9], [1.3, 9.6], [1.3, 11], [1.3, h * 0.8], [1.5, h]] : [[1.35, 8.9], [1.35, h - 0.4], [1.2, h], [0, h]]), stone, 0.7);
  for (const [y, r] of [[5.2, 1.28], [8.42, 1.72]]) {
    glow.add(new THREE.CylinderGeometry(r, r, 0.42, 16, 1, true), WARM_SOFT, 1, mat(0, y + 0.3, 0));
    for (const d of [0.05, 0.55]) b.add(new THREE.TorusGeometry(r, 0.12, 6, 16).rotateX(Math.PI / 2), COPPER, 0.4, mat(0, y + d, 0));
  }
  // luminária oval virada para a pista
  for (const z of [-1, 1]) {
    b.add(new THREE.CapsuleGeometry(0.42, 1.0, 5, 12), COPPER, 0.45, mat(0, 3.2, z * 1.0, 0, 0, 0, 1, 1, 0.42));
    glow.add(new THREE.CapsuleGeometry(0.29, 0.95, 5, 12), WARM, 1, mat(0, 3.2, z * 1.12, 0, 0, 0, 1, 1, 0.42));
  }
}

/** Meia elipse grossa em pé, com vão `rx` por `ry`. */
export function hoop(rx: number, ry: number, thick: number, depth: number, seg: number, bevel = 0.1): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const at = (i: number, k: number): [number, number] => [-Math.cos((i / seg) * Math.PI) * (rx + k), Math.sin((i / seg) * Math.PI) * (ry + k)];
  for (let i = 0; i <= seg; i++) i ? s.lineTo(...at(i, bevel)) : s.moveTo(...at(i, bevel));
  for (let i = seg; i >= 0; i--) s.lineTo(...at(i, thick - bevel));
  s.closePath();
  return extrude(s, depth - bevel * 2, bevel, 1, 1);
}

/** Arco de pedra por cima da pista, com a faixa de luz por baixo. */
export function vault(b: Builder, glow: Builder, half: number, base: number, rise: number): void {
  b.at(mat(0, base, 0), () => {
    b.add(hoop(half, rise, 1.25, 1.7, 22, 0.16), (_p, n, o) => o.set(SAND).multiplyScalar(n.y < -0.2 ? 0.95 : 0.78), 0.7);
    for (const z of [-1, 1]) b.add(hoop(half + 0.35, rise + 0.35, 0.5, 0.2, 22, 0.06), NAVY, 0.45, mat(0, 0, z * 0.92));
  });
  // três trechos acesos por baixo
  for (const [a0, a1] of [[0.16, 0.36], [0.42, 0.58], [0.64, 0.84]]) {
    const pts = Array.from({ length: 6 }, (_, i): [number, number, number] => {
      const a = (a0 + ((a1 - a0) * i) / 5) * Math.PI;
      return [-Math.cos(a) * (half - 0.02), base + Math.sin(a) * (rise - 0.02), 0];
    });
    glow.add(tube(pts, 0.3, 8, 6), WARM);
  }
}

export function gate(b: Builder, glow: Builder, half: number): void {
  for (const s of [-1, 1]) {
    b.at(mat(s * half, 0, 0), () => glow.at(mat(s * half, 0, 0), () => {
      b.add(box(2.0, 1.1, 2.0, 0.2), NAVY, 0.45, mat(0, 0.55, 0));
      b.add(box(1.5, 6.2, 1.5, 0.25), SAND, 0.65, mat(0, 3.9, 0));
      glow.add(box(1.62, 0.3, 1.62, 0.1), WARM_SOFT, 1, mat(0, 5.4, 0));
      b.add(box(1.95, 1.5, 1.95, 0.25), NAVY, 0.45, mat(0, 6.6, 0));
      b.add(new THREE.CapsuleGeometry(0.34, 0.8, 5, 12), COPPER, 0.45, mat(0, 3.2, 0.72, 0, 0, 0, 1, 1, 0.5));
      glow.add(new THREE.CapsuleGeometry(0.23, 0.78, 5, 12), WARM, 1, mat(0, 3.2, 0.82, 0, 0, 0, 1, 1, 0.5));
    }));
  }
  b.add(hoop(half - 0.8, 3.6, 1.3, 1.3, 20, 0.18), NAVY, 0.45, mat(0, 7.0, 0));
  b.add(box(8.9, 3.5, 0.4, 0.28), COPPER, 0.5, mat(0, 9.3, 0.5));
  b.add(box(8.4, 3.0, 0.6, 0.28), SAND, 0.55, mat(0, 9.3, 0.58));
  for (const s of [-1, 1]) {
    b.add(extrude(starShape(0.95), 0.2, 0.14), '#e8901c', 0.4, mat(s * 5.3, 9.7, 0.75, 0, 0, s * -0.15));
    glow.add(extrude(starShape(0.8), 0.46, 0.08), (_p, _n, o) => o.setRGB(1.5, 0.62, 0.04), 1, mat(s * 5.3, 9.7, 0.75, 0, 0, s * -0.15));
  }
}

// ---------- paredes que seguem um caminho ----------

/** Um caminho no chão: a própria pista ou uma roda em volta de um ponto. */
export interface Path { at(s: number, lat?: number): { x: number; z: number; tx: number; tz: number } }

/** Volta em torno de (x, z); `lat` positivo aponta para fora. */
export const ring = (x: number, z: number, r: number): Path => ({
  at: (s, lat = 0) => {
    const a = s / r;
    return { x: x + Math.cos(a) * (r + lat), z: z - Math.sin(a) * (r + lat), tx: -Math.sin(a), tz: -Math.cos(a) };
  },
});

/**
 * Estica um perfil ao longo do caminho, de `s0` a `s1`. `prof(t)` lista pares (afastamento, altura) de cima para baixo;
 * `dir` diz para que lado da pista a face olha.
 */
export function sweep(path: Path, s0: number, s1: number, lat: number, dir: 1 | -1, prof: (t: number) => number[][], n: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n;
    const c = path.at(s);
    const pts = prof(i / n);
    for (let j = 0; j < pts.length - 1; j++) {
      const [a, b] = [pts[j], pts[j + 1]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const [nl, ny] = [(-(b[1] - a[1]) / l) * dir, (b[0] - a[0]) / l];
      for (const [o, y] of [a, b]) {
        const p = path.at(s, lat + dir * o);
        pos.push(p.x, y, p.z);
        nor.push(-c.tz * nl, ny, c.tx * nl);
        uv.push(s, y);
      }
    }
    if (i === n) break;
    const w = (pts.length - 1) * 2;
    for (let j = 0; j < w; j += 2) {
      const a = i * w + j;
      if (dir > 0) idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
      else idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Junta geometrias simples (posição, normal e uv) numa só. */
export function joined(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const out: Record<'position' | 'normal' | 'uv', number[]> = { position: [], normal: [], uv: [] };
  const idx: number[] = [];
  for (const g of list) {
    const base = out.position.length / 3;
    for (const k of ['position', 'normal', 'uv'] as const) for (const v of g.getAttribute(k).array) out[k].push(v);
    for (const i of g.index!.array) idx.push(base + i);
    g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(out.normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2));
  g.setIndex(idx);
  return g;
}

/** Perfil fechado de moldura entre as alturas `lo` e `hi`. */
export const trim = (lo: number, hi: number, out: number, c = 0.18) => () =>
  [[-out, hi], [out - c, hi], [out, hi - c], [out, lo + c], [out - c, lo], [-out, lo], [-out, hi]];
export const FOOT = [[-0.3, 1.7], [0.3, 1.7], [0.48, 1.55], [0.48, 1.32], [0.28, 1.2], [0.28, 0.34], [0.55, 0.22], [0.55, -0.05]];
export const flat = (o: number, hi: number, lo: number) => () => [[o, hi], [o, lo]];
