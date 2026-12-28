// Peças do cenário: cada função desenha no construtor, com a base em y = 0 e a frente em +Z.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Builder, extrude, mat, starShape, tube, type Paint } from './toy';

export const RED = '#dd2e2c';
export const YELLOW = '#ffbf1f';
export const BLUE = '#2673d6';
export const GREEN = '#3fa845';
export const PURPLE = '#9259cf';
export const CREAM = '#fdeccd';
export const WOOD = '#c98a4b';

const sphere = (w = 14, h = 10) => new THREE.SphereGeometry(1, w, h);
export const box = (w: number, h: number, d: number, r = 0.12) => new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w / 2.01, h / 2.01, d / 2.01));

const LEAF = new THREE.Color('#5fae2a');
const LEAF_DARK = new THREE.Color('#2c7420');
/** Folhagem: topo claro, base escura, como oclusão gravada nos vértices. */
const leaf = (bottom: number, top: number): Paint => (_p, n, out) => out.copy(LEAF_DARK).lerp(LEAF, THREE.MathUtils.clamp(n.y * 0.55 + 0.5, bottom, top));

export function tree(b: Builder, detail: 'near' | 'far'): void {
  const g = detail === 'near' ? sphere(11, 7) : sphere(8, 5);
  const trunk: Paint = (p, _n, out) => out.set('#8a5427').multiplyScalar(0.75 + 0.2 * Math.min(1, Math.max(0, p.y)));
  b.add(tube([[0, 0, 0], [0.06, 1, 0], [-0.02, 2.1, 0.05]], 0.27, 4, detail === 'near' ? 9 : 5), trunk, 0.85);
  if (detail === 'near') {
    for (let i = 0; i < 4; i++) {
      const a = i * 1.6 + 0.4;
      b.add(sphere(8, 6), trunk, 0.85, mat(Math.cos(a) * 0.26, 0.08, Math.sin(a) * 0.26, 0, 0, 0, 0.22, 0.2, 0.22));
    }
    b.add(tube([[0, 1.6, 0], [0.5, 2.2, 0.1], [0.8, 2.7, 0.1]], 0.12, 3, 6), trunk, 0.85);
    b.add(tube([[0, 1.5, 0], [-0.5, 2.1, 0], [-0.8, 2.6, -0.1]], 0.12, 3, 6), trunk, 0.85);
  }
  const balls: number[][] = detail === 'near'
    ? [[0, 3.7, 0, 1.35], [1.05, 3.0, 0.2, 0.98], [-1.05, 2.95, 0.1, 1.0], [0.25, 2.95, 1.0, 0.95], [-0.2, 3.0, -1.0, 1.0], [0.75, 3.9, -0.5, 0.85], [-0.75, 3.95, 0.45, 0.88]]
    : [[0, 3.6, 0, 1.45], [0.95, 2.95, 0.3, 1.05], [-0.95, 2.95, -0.2, 1.1]];
  for (const [x, y, z, r] of balls) b.add(g, leaf(0.05, 1), 0.95, mat(x, y, z, 0, 0, 0, r, r * 0.92, r));
}

export function bush(b: Builder): void {
  for (const [x, y, z, r] of [[0, 0.42, 0, 0.62], [0.55, 0.3, 0.1, 0.45], [-0.55, 0.32, 0.05, 0.48], [0.1, 0.28, 0.42, 0.42]]) {
    b.add(sphere(9, 6), leaf(0.05, 1), 0.95, mat(x, y, z, 0, 0, 0, r, r * 0.9, r));
  }
}

export function flower(b: Builder, petal: string): void {
  b.add(new THREE.CylinderGeometry(0.025, 0.03, 0.4, 5, 1, true), '#3f8f2e', 0.8, mat(0, 0.2, 0));
  b.at(mat(0, 0.42, 0, 0.75, 0, 0), () => {
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5;
      b.add(sphere(6, 4), petal, 0.6, mat(Math.cos(a) * 0.13, 0, Math.sin(a) * 0.13, 0, 0, 0, 0.105, 0.045, 0.105));
    }
    b.add(sphere(7, 5), petal === '#ffc928' ? '#f08a1c' : '#ffc928', 0.6, mat(0, 0.025, 0, 0, 0, 0, 0.075, 0.055, 0.075));
  });
  for (const s of [-1, 1]) b.add(sphere(5, 3), '#4a9c34', 0.8, mat(s * 0.12, 0.1, 0, 0, 0, s * 0.5, 0.13, 0.025, 0.06));
}

function archShape(w: number, h: number, inset = 0): THREE.Shape {
  const s = new THREE.Shape();
  const r = w / 2 - inset;
  s.moveTo(-r, 0);
  s.lineTo(-r, h - w / 2);
  s.absarc(0, h - w / 2, r, Math.PI, 0, true);
  s.lineTo(r, 0);
  s.closePath();
  return s;
}

function windowPane(b: Builder, frame: string, r: number): void {
  b.add(new THREE.TorusGeometry(r, r * 0.17, 8, 20), frame, 0.45);
  b.add(new THREE.CircleGeometry(r, 18), '#6db8e8', 0.15, mat(0, 0, 0.01));
  b.add(box(r * 2, r * 0.17, 0.08, 0.03), YELLOW, 0.45, mat(0, 0, 0.03));
  b.add(box(r * 0.17, r * 2, 0.08, 0.03), YELLOW, 0.45, mat(0, 0, 0.03));
}

function flowerBox(b: Builder, w: number): void {
  b.add(box(w, 0.26, 0.34, 0.1), RED, 0.5);
  const colors = ['#ff8fb4', '#ffc928', '#fff3e2'];
  for (let i = 0; i < 4; i++) b.add(sphere(8, 6), colors[i % 3], 0.6, mat((i - 1.5) * w * 0.23, 0.2, 0.05, 0, 0, 0, 0.13));
  for (let i = 0; i < 3; i++) b.add(sphere(7, 5), '#4a9c34', 0.8, mat((i - 1) * w * 0.26, 0.13, 0.08, 0, 0, 0, 0.13));
}

export function house(b: Builder, wall: string, roof: string, door: string, awning = false): void {
  const W = 5.4;
  const D = 4.2;
  const wallPaint: Paint = (p, _n, out) => out.set(wall).multiplyScalar(0.8 + 0.2 * Math.min(1, Math.max(0, p.y + 1.6)));
  b.add(box(W, 3.2, D, 0.3), wallPaint, 0.7, mat(0, 1.55, 0));
  // telhado arredondado, com beiral grosso
  const arc = (k: number) => {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 14; i++) {
      const t = (i / 14) * 2 - 1;
      pts.push([t * (W / 2 + 0.5) * k, 2.55 + 2.15 * Math.cos(t * 1.42) ** 0.8 * k + (Math.abs(t) > 0.85 ? (Math.abs(t) - 0.85) * 0.9 : 0)]);
    }
    return pts;
  };
  const outer = arc(1);
  const s = new THREE.Shape();
  outer.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  [...outer].reverse().forEach(([x, y]) => s.lineTo(x * 0.9, y - 0.5));
  s.closePath();
  b.add(extrude(s, D + 0.7, 0.12), roof, 0.5);
  const gable = new THREE.Shape();
  outer.forEach(([x, y], i) => (i ? gable.lineTo(x * 0.89, y - 0.45) : gable.moveTo(x * 0.89, y - 0.45)));
  gable.closePath();
  b.add(extrude(gable, D - 0.1, 0), wall, 0.7);
  // porta
  b.at(mat(0, 0, D / 2), () => {
    b.add(extrude(archShape(1.75, 2.45), 0.2, 0.05, 10), roof, 0.5);
    b.add(extrude(archShape(1.3, 2.15), 0.3, 0.03, 10), door, 0.5);
    b.add(sphere(10, 8), YELLOW, 0.3, mat(0.42, 1.05, 0.24, 0, 0, 0, 0.1));
    b.add(box(1.9, 0.18, 0.8, 0.08), '#d9c4a4', 0.8, mat(0, 0.08, 0.35));
  });
  b.at(mat(0, 3.55, D / 2 + 0.08), () => windowPane(b, door, 0.52));
  for (const x of [-1.75, 1.75]) {
    b.at(mat(x, 1.75, D / 2 + 0.06), () => windowPane(b, roof, 0.46));
    b.at(mat(x, 1.05, D / 2 + 0.2), () => flowerBox(b, 1.2));
  }
  if (awning) {
    for (let i = 0; i < 9; i++) b.add(box(0.5, 0.12, 1.2, 0.05), i % 2 ? '#fff6e6' : RED, 0.6, mat((i - 4) * 0.5, 2.55, D / 2 + 0.55, 0.5, 0, 0));
  }
  b.add(box(0.7, 1.4, 0.7, 0.12), wall, 0.7, mat(-1.5, 4.5, -0.6));
  b.add(box(0.95, 0.3, 0.95, 0.12), roof, 0.5, mat(-1.5, 5.2, -0.6));
}

export function clockTower(b: Builder): void {
  b.add(box(4.6, 0.5, 4.6, 0.2), '#e2cfb0', 0.8, mat(0, 0.2, 0));
  b.add(box(3.5, 4.2, 3.5, 0.3), '#fbe8c8', 0.7, mat(0, 2.3, 0));
  b.add(box(4.0, 0.55, 4.0, 0.22), RED, 0.5, mat(0, 4.5, 0));
  b.add(box(3.2, 3.6, 3.2, 0.3), '#fbe8c8', 0.7, mat(0, 6.4, 0));
  b.add(box(3.8, 0.4, 3.8, 0.18), RED, 0.5, mat(0, 8.2, 0));
  const roof = new THREE.LatheGeometry([[2.95, 0], [2.85, 0.25], [1.7, 1.5], [0.7, 2.9], [0.2, 3.3], [0, 3.35]].map(([r, y]) => new THREE.Vector2(r, y)), 4);
  b.add(roof.toNonIndexed(), RED, 0.5, mat(0, 8.3, 0, 0, Math.PI / 4, 0));
  b.add(new THREE.CylinderGeometry(0.1, 0.14, 0.7, 8), YELLOW, 0.4, mat(0, 11.8, 0));
  b.add(extrude(starShape(0.85), 0.24, 0.12), YELLOW, 0.35, mat(0, 12.7, 0));
  for (let i = 0; i < 4; i++) {
    b.at(mat(0, 0, 0, 0, (i * Math.PI) / 2, 0), () => {
      b.at(mat(0, 6.5, 1.62), () => {
        b.add(new THREE.CylinderGeometry(1.2, 1.2, 0.2, 28).rotateX(Math.PI / 2), '#8a4b22', 0.5);
        b.add(new THREE.CylinderGeometry(1.0, 1.0, 0.24, 28).rotateX(Math.PI / 2), '#fff7e6', 0.5);
        for (let k = 0; k < 12; k++) {
          const a = (k * Math.PI) / 6;
          b.add(box(0.07, k % 3 ? 0.14 : 0.24, 0.05, 0.02), '#3b2a20', 0.5, mat(Math.sin(a) * 0.8, Math.cos(a) * 0.8, 0.13, 0, 0, -a));
        }
        b.add(box(0.1, 0.6, 0.06, 0.03), '#3b2a20', 0.5, mat(-0.2, 0.18, 0.16, 0, 0, 0.9));
        b.add(box(0.08, 0.8, 0.06, 0.03), '#3b2a20', 0.5, mat(0.22, 0.28, 0.18, 0, 0, -0.7));
      });
      b.at(mat(0, 0.4, 1.76), () => {
        if (i % 2 === 0) {
          b.add(extrude(archShape(1.9, 2.8), 0.16, 0.06, 10), YELLOW, 0.5);
          b.add(extrude(archShape(1.4, 2.45), 0.26, 0.04, 10), '#cf2f2b', 0.5);
          b.add(sphere(8, 6), YELLOW, 0.3, mat(0.42, 1.2, 0.2, 0, 0, 0, 0.09));
        } else {
          b.at(mat(0, 2.2, 0.04), () => windowPane(b, YELLOW, 0.6));
        }
      });
    });
  }
}

export function lamp(b: Builder): void {
  b.add(new THREE.CylinderGeometry(0.2, 0.32, 0.4, 10), '#3b6fb8', 0.45, mat(0, 0.2, 0));
  b.add(new THREE.CylinderGeometry(0.08, 0.1, 3.1, 8), '#3b6fb8', 0.45, mat(0, 1.8, 0));
  b.add(new THREE.CylinderGeometry(0.24, 0.14, 0.2, 10), '#3b6fb8', 0.45, mat(0, 3.4, 0));
  b.add(sphere(14, 10), '#fff6d8', 0.25, mat(0, 3.8, 0, 0, 0, 0, 0.4));
}

export function bench(b: Builder): void {
  for (const y of [0.55, 0.85, 1.12]) b.add(box(2.2, 0.18, y < 0.6 ? 0.7 : 0.13, 0.06), '#d5622f', 0.6, mat(0, y, y < 0.6 ? 0.05 : -0.32, y < 0.6 ? 0 : -0.15, 0, 0));
  for (const s of [-1, 1]) {
    b.add(box(0.16, 0.55, 0.65, 0.06), '#8a4b22', 0.7, mat(s * 0.85, 0.27, 0));
    b.add(box(0.14, 0.8, 0.14, 0.05), '#8a4b22', 0.7, mat(s * 0.85, 0.85, -0.38, -0.15, 0, 0));
  }
}

export type Mark = 'star' | 'circle' | 'triangle' | 'heart' | null;

export function cube(b: Builder, size: number, color: string, mark: Mark = null, markColor = CREAM): void {
  b.add(box(size, size, size, size * 0.09), color, 0.5, mat(0, size / 2, 0));
  if (!mark) return;
  const r = size * 0.27;
  let shape: THREE.Shape;
  if (mark === 'star') shape = starShape(r * 1.15);
  else if (mark === 'triangle') shape = new THREE.Shape([[-r, -r * 0.8], [r, -r * 0.8], [0, r]].map(([x, y]) => new THREE.Vector2(x, y)));
  else if (mark === 'heart') {
    shape = new THREE.Shape();
    shape.moveTo(0, -r);
    shape.bezierCurveTo(-r * 1.7, 0, -r, r * 1.4, 0, r * 0.5);
    shape.bezierCurveTo(r, r * 1.4, r * 1.7, 0, 0, -r);
  } else {
    shape = new THREE.Shape();
    shape.absarc(0, 0, r, 0, Math.PI * 2, false);
  }
  const g = extrude(shape, size * 0.02, size * 0.025, mark === 'circle' ? 14 : 3, 1);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    b.add(g, markColor, 0.45, mat(Math.sin(a) * size * 0.5, size / 2, Math.cos(a) * size * 0.5, 0, a, 0));
  }
}

/** Bloco em forma de ponte. */
export function archBlock(b: Builder, w: number, h: number, d: number, color: string): void {
  const s = new THREE.Shape();
  const r = w * 0.27;
  s.moveTo(-w / 2, 0);
  s.lineTo(-r, 0);
  s.lineTo(-r, h * 0.35);
  s.absarc(0, h * 0.35, r, Math.PI, 0, true);
  s.lineTo(r, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, h);
  s.lineTo(-w / 2, h);
  s.closePath();
  b.add(extrude(s, d - 0.2, 0.1, 10), color, 0.5);
}

export function roofBlock(b: Builder, w: number, h: number, d: number, color: string): void {
  const s = new THREE.Shape([[-w / 2, 0], [w / 2, 0], [0, h]].map(([x, y]) => new THREE.Vector2(x, y)));
  b.add(extrude(s, d - 0.2, 0.1), color, 0.5);
}

export function cylinderBlock(b: Builder, r: number, h: number, color: string): void {
  b.add(new THREE.LatheGeometry([[0, 0], [r - 0.08, 0], [r, 0.08], [r, h - 0.08], [r - 0.08, h], [0, h]].map(([x, y]) => new THREE.Vector2(x, y)), 18).toNonIndexed(), color, 0.5);
}

export function cone(b: Builder, r: number, h: number, color: string): void {
  b.add(new THREE.LatheGeometry([[0, 0], [r, 0], [r + 0.05, 0.12], [0.1, h - 0.05], [0, h]].map(([x, y]) => new THREE.Vector2(x, y)), 20), color, 0.5);
}

/** Castelo de blocos de montar. */
export function blockCastle(b: Builder): void {
  b.at(mat(-3.6, 0, 0), () => {
    cube(b, 2.3, BLUE, 'star', YELLOW);
    b.at(mat(0, 2.3, 0), () => cube(b, 2.1, YELLOW, 'heart', RED));
    b.at(mat(0, 4.4, 0), () => roofBlock(b, 2.5, 1.7, 2.2, RED));
  });
  b.at(mat(3.6, 0, 0), () => {
    cube(b, 2.3, GREEN, 'circle', CREAM);
    b.at(mat(0, 2.3, 0), () => cylinderBlock(b, 1.0, 2.4, RED));
    b.at(mat(0, 4.7, 0), () => cone(b, 1.35, 1.9, BLUE));
  });
  archBlock(b, 5.0, 3.0, 2.1, RED);
  b.at(mat(0, 3.0, 0), () => b.add(box(4.6, 0.7, 2.0, 0.12), CREAM, 0.5, mat(0, 0.35, 0)));
  b.at(mat(0, 3.7, 0), () => archBlock(b, 2.8, 1.8, 1.8, YELLOW));
  b.at(mat(0, 5.5, 0), () => roofBlock(b, 3.0, 1.6, 1.8, PURPLE));
}

export function rings(b: Builder): void {
  b.add(new THREE.CylinderGeometry(1.75, 1.85, 0.35, 28), CREAM, 0.5, mat(0, 0.17, 0));
  [[1.55, BLUE], [1.32, GREEN], [1.1, YELLOW], [0.88, '#f47c1c'], [0.68, RED]].reduce((y, [r, c], i) => {
    const t = 0.42 - i * 0.02;
    b.add(new THREE.TorusGeometry((r as number) - 0.35, t, 12, 26).rotateX(Math.PI / 2), c as string, 0.38, mat(0, y + t, 0, 0, 0, 0, 1.15, 0.95, 1.15));
    return y + t * 1.72;
  }, 0.3);
  b.add(sphere(18, 14), WOOD, 0.45, mat(0, 4.15, 0, 0, 0, 0, 0.55));
}

export function beachBall(b: Builder, r: number, colors: string[]): void {
  b.add(
    new THREE.SphereGeometry(r, 36, 18),
    (p, _n, out) => {
      const k = Math.floor(((Math.atan2(p.z, p.x) + Math.PI) / (Math.PI * 2)) * 6 + 0.001) % 6;
      out.set(Math.abs(p.y) > r * 0.955 ? colors[0] : colors[k % colors.length]);
    },
    0.35, mat(0, r, 0, 0.5, 0.3, 0.4),
  );
}

export function teddy(b: Builder): void {
  const fur: Paint = (_p, n, out) => out.set('#8a5426').lerp(new THREE.Color('#c98644'), THREE.MathUtils.clamp(n.y * 0.5 + 0.55, 0, 1));
  const pale = '#edc68e';
  const e = (x: number, y: number, z: number, a: number, c: number, d: number, paint: Paint, rough = 0.92, rz = 0) =>
    b.add(sphere(18, 13), paint, rough, mat(x, y, z, 0, 0, rz, a, c, d));
  e(0, 1.75, 0, 1.45, 1.6, 1.2, fur);
  e(0, 1.6, 0.42, 1.0, 1.1, 0.9, pale);
  e(0, 4.0, 0.1, 1.3, 1.15, 1.1, fur);
  e(0, 3.72, 0.95, 0.58, 0.45, 0.45, pale);
  e(0, 3.95, 1.36, 0.2, 0.14, 0.13, '#2a1a12', 0.25);
  for (const s of [-1, 1]) {
    e(s * 0.95, 4.95, 0, 0.46, 0.46, 0.3, fur);
    e(s * 0.95, 4.93, 0.18, 0.28, 0.28, 0.18, pale);
    e(s * 0.46, 4.22, 1.05, 0.13, 0.17, 0.1, '#1b100b', 0.15);
    e(s * 0.43, 4.28, 1.14, 0.045, 0.045, 0.03, '#ffffff', 0.2);
    e(s * 1.45, 2.1, 0.35, 0.5, 0.95, 0.5, fur, 0.92, s * 0.6);
    e(s * 0.95, 0.55, 1.1, 0.58, 0.56, 0.95, fur);
    e(s * 0.95, 0.58, 1.98, 0.4, 0.4, 0.12, pale);
    b.add(new THREE.ConeGeometry(0.42, 0.75, 14), RED, 0.5, mat(s * 0.38, 2.92, 1.05, 0, 0, s * (Math.PI / 2)));
  }
  e(0, 2.92, 1.08, 0.2, 0.2, 0.18, '#b91f22', 0.5);
  b.add(tube([[-0.26, 3.52, 1.36], [-0.1, 3.43, 1.42], [0, 3.55, 1.42], [0.1, 3.43, 1.42], [0.26, 3.52, 1.36]], 0.035, 12, 5), '#2a1a12', 0.5);
}

export function rockingHorse(b: Builder): void {
  const w: Paint = (_p, n, out) => out.set('#b97a3f').lerp(new THREE.Color('#eab878'), n.y * 0.5 + 0.5);
  for (const s of [-1, 1]) {
    b.add(tube([[s * 0.55, 0.75, -1.9], [s * 0.6, 0.2, -1], [s * 0.6, 0.1, 0], [s * 0.6, 0.2, 1], [s * 0.55, 0.75, 1.9]], 0.13, 14, 8), RED, 0.5);
    for (const z of [-0.8, 0.8]) b.add(tube([[s * 0.35, 1.5, z * 0.8], [s * 0.58, 0.25, z]], 0.16, 2, 9), w, 0.6);
  }
  b.add(sphere(18, 12), w, 0.6, mat(0, 1.75, 0, 0, 0, 0, 0.6, 0.58, 1.15));
  b.add(tube([[0, 1.9, 0.75], [0, 2.6, 1.15], [0, 3.0, 1.25]], 0.36, 5, 10), w, 0.6);
  b.add(sphere(16, 12), w, 0.6, mat(0, 3.1, 1.55, 0.5, 0, 0, 0.34, 0.36, 0.68));
  for (let i = 0; i < 6; i++) b.add(sphere(9, 7), '#7a3a1c', 0.8, mat(0, 3.5 - i * 0.24, 1.05 - i * 0.12, 0, 0, 0, 0.17, 0.26, 0.26));
  for (let i = 0; i < 3; i++) b.add(sphere(9, 7), '#7a3a1c', 0.8, mat(0, 1.85 - i * 0.28, -1.2 - i * 0.12, 0, 0, 0, 0.17, 0.28, 0.2));
  b.add(sphere(16, 10), RED, 0.5, mat(0, 2.15, -0.05, 0, 0, 0, 0.55, 0.3, 0.6));
  for (const s of [-1, 1]) {
    b.add(sphere(8, 6), '#1b100b', 0.2, mat(s * 0.27, 3.25, 1.65, 0, 0, 0, 0.07));
    b.add(new THREE.ConeGeometry(0.1, 0.32, 8), w, 0.6, mat(s * 0.17, 3.52, 1.3));
  }
}

export function flowerBed(b: Builder, r: number): void {
  b.add(new THREE.TorusGeometry(r, 0.2, 8, 26).rotateX(Math.PI / 2), '#e6d3b3', 0.8, mat(0, 0.18, 0));
  b.add(sphere(20, 10), leaf(0.05, 1), 0.95, mat(0, 0.1, 0, 0, 0, 0, r * 0.95, 0.65, r * 0.95));
  const cs = ['#ff8fb4', '#fff3e2', '#ffc928', '#f4596a'];
  for (let i = 0; i < 13; i++) {
    const a = i * 2.4;
    const q = r * 0.85 * Math.sqrt((i + 0.4) / 13);
    b.at(mat(Math.cos(a) * q, 0.42 * (1 - (q / r) ** 2), Math.sin(a) * q, 0, a, 0, 1.05), () => flower(b, cs[i % 4]));
  }
}

/** Pétalas do cata-vento, girando em torno de Z. */
export function pinwheel(b: Builder): void {
  const cs = [RED, YELLOW, BLUE, '#f47c1c'];
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.quadraticCurveTo(0.3, 1.9, 1.7, 2.3);
    s.quadraticCurveTo(2.1, 1.1, 0, 0);
    b.add(extrude(s, 0.06, 0.09, 10), cs[i], 0.42, mat(0, 0, 0.1, 0, 0.18, (i * Math.PI) / 2));
  }
  b.add(sphere(12, 9), YELLOW, 0.35, mat(0, 0, 0.28, 0, 0, 0, 0.36));
}

export function windKey(b: Builder): void {
  for (const s of [-1, 1]) b.add(new THREE.TorusGeometry(0.62, 0.21, 10, 22), YELLOW, 0.32, mat(s * 0.78, 1.45, 0));
  b.add(new THREE.CylinderGeometry(0.2, 0.2, 1.3, 12), YELLOW, 0.32, mat(0, 0.6, 0));
  b.add(sphere(12, 9), YELLOW, 0.32, mat(0, 1.4, 0, 0, 0, 0, 0.32));
}

export function balloon(b: Builder, a: string, c: string): void {
  b.add(
    new THREE.LatheGeometry([[0.55, -3.4], [0.9, -2.9], [2.1, -1.3], [2.7, 0.3], [2.35, 1.8], [1.3, 2.7], [0, 3]].map(([r, y]) => new THREE.Vector2(r, y)), 24),
    (p, _n, out) => out.set(Math.floor(((Math.atan2(p.z, p.x) + Math.PI) / (Math.PI * 2)) * 12 + 0.01) % 2 ? a : c),
    0.5,
  );
  b.add(box(1.0, 0.8, 1.0, 0.15), WOOD, 0.8, mat(0, -5, 0));
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.add(tube([[x * 0.4, -4.6, z * 0.4], [x * 0.45, -3.3, z * 0.45]], 0.035, 1, 4), '#8a5a2c', 0.8);
}

export function trainCar(b: Builder, kind: 'loco' | 'red' | 'blue'): void {
  b.add(box(1.3, 0.3, 2.2, 0.1), kind === 'loco' ? BLUE : kind === 'red' ? RED : GREEN, 0.45, mat(0, 0.6, 0));
  for (const x of [-0.62, 0.62]) for (const z of [-0.65, 0.65]) b.add(new THREE.CylinderGeometry(0.36, 0.36, 0.2, 16).rotateZ(Math.PI / 2), YELLOW, 0.45, mat(x, 0.36, z));
  if (kind === 'loco') {
    b.add(new THREE.CapsuleGeometry(0.5, 0.9, 5, 16).rotateX(Math.PI / 2), RED, 0.4, mat(0, 1.15, 0.45));
    b.add(box(1.25, 1.5, 0.9, 0.14), BLUE, 0.45, mat(0, 1.45, -0.62));
    b.add(box(1.5, 0.22, 1.15, 0.1), YELLOW, 0.45, mat(0, 2.25, -0.62));
    b.add(new THREE.CylinderGeometry(0.26, 0.16, 0.6, 12), '#393536', 0.5, mat(0, 1.85, 0.75));
    b.add(sphere(10, 8), YELLOW, 0.3, mat(0, 1.2, 1.42, 0, 0, 0, 0.2));
  } else {
    b.add(box(1.25, 0.7, 2.0, 0.12), kind === 'red' ? YELLOW : RED, 0.45, mat(0, 1.05, 0));
    const cs = [RED, BLUE, YELLOW, GREEN, PURPLE];
    for (let i = 0; i < 7; i++) b.add(sphere(11, 8), cs[(i + (kind === 'red' ? 0 : 2)) % 5], 0.35, mat(((i % 2) - 0.5) * 0.5, 1.5 + (i % 3) * 0.1, (i - 3) * 0.26, 0, 0, 0, 0.32));
  }
}
