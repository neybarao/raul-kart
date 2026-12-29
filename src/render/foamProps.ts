// Brinquedos de espuma do Reino das Bolinhas: tudo estofado, de canto redondo. Base em y = 0 e frente em +Z.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Builder, extrude, mat, squircle, starShape, surface, tube, type Paint } from './toy';

export const RED = '#d3211f';
export const YELLOW = '#ffac10';
export const BLUE = '#1f62cf';
export const GREEN = '#4f9a1c';
export const ORANGE = '#f47a12';
export const CREAM = '#ffe6c4';
const ROUGH = 0.62;

const tone = new THREE.Color();
/** Espuma: um pouco mais escura perto da base da peça, como sombra de contato. */
const foam = (color: string, h: number): Paint => {
  tone.set(color);
  const { r, g, b } = tone;
  return (p, _n, out) => out.setRGB(r, g, b).multiplyScalar(0.8 + 0.2 * Math.min(1, Math.max(0, p.y / h + 0.5) * 2.2));
};

/** Bloco estofado apoiado em (x, y, z). */
export function block(b: Builder, w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0, ry = 0, r = 0.17): void {
  const k = Math.min(w, h, d) * r;
  b.add(new RoundedBoxGeometry(w - 0.04, h - 0.04, d - 0.04, 2, Math.min(k, 0.9)), foam(color, h), ROUGH, mat(x, y + h / 2, z, 0, ry, 0));
}

/** Rolo em pé. */
export function drum(b: Builder, r: number, h: number, color: string, x = 0, y = 0, z = 0): void {
  const k = Math.min(0.5, r * 0.16);
  const pts = [[0.001, 0], [r - k, 0], [r - k * 0.3, k * 0.3], [r, k], [r, h - k], [r - k * 0.3, h - k * 0.3], [r - k, h], [0.001, h]];
  b.add(new THREE.LatheGeometry(pts.map(([a, c]) => new THREE.Vector2(a, c)), 24), (p, _n, out) => out.set(color).multiplyScalar(0.82 + 0.18 * Math.min(1, (p.y / h) * 2)), ROUGH, mat(x, y, z));
}

/** Telhado em pirâmide de quatro lados, gordinho e de ponta redonda. */
export function roof(b: Builder, w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0): void {
  const prof = [[0, 0], [0.9, 0], [0.985, 0.03], [1, 0.09], [0.97, 0.17], [0.88, 0.25], [0.6, 0.56], [0.32, 0.86], [0.2, 0.95], [0.1, 0.99], [0, 1]];
  const g = surface(prof.length - 1, 32, (u, v, o) => {
    const [r, t] = prof[Math.round(u * (prof.length - 1))];
    const a = v * Math.PI * 2;
    o.set(squircle(Math.cos(a), 5) * r * w * 0.5, t * h, squircle(Math.sin(a), 5) * r * d * 0.5);
  });
  b.add(g, (p, _n, out) => out.set(color).multiplyScalar(0.84 + 0.16 * Math.min(1, (p.y / h) * 4)), ROUGH, mat(x, y, z));
}

/** Meia bola deitada no chão. */
export function dome(b: Builder, r: number, color: string, x = 0, y = 0, z = 0, sy = 0.95): void {
  b.add(new THREE.SphereGeometry(r, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), (p, _n, out) => out.set(color).multiplyScalar(0.8 + 0.2 * Math.min(1, (p.y / r) * 2.5)), ROUGH, mat(x, y, z, 0, 0, 0, 1, sy, 1));
}

export function star(b: Builder, r: number, x: number, y: number, z: number, ry = 0): void {
  b.add(extrude(starShape(r, r * 0.56), r * 0.16, r * 0.15), YELLOW, 0.5, mat(x, y, z, 0, ry, 0));
}

/** Caminho de portal: pernas retas e topo redondo. */
function archPath(half: number, leg: number, top: number, n = 18): [number, number, number][] {
  const pts: [number, number, number][] = [[-half, 0, 0], [-half, leg * 0.5, 0]];
  for (let i = 0; i <= n; i++) {
    const a = Math.PI * (1 - i / n);
    pts.push([Math.cos(a) * half, leg + Math.sin(a) * (top - leg), 0]);
  }
  pts.push([half, leg * 0.5, 0], [half, 0, 0]);
  return pts;
}

export function arch(b: Builder, half: number, leg: number, top: number, r: number, color: string, z = 0): void {
  b.add(tube(archPath(half, leg, top), r, 40, 12), color, 0.55, mat(0, 0, z));
}

/** Parede com a abertura do arco; `split` pinta cada metade de uma cor. */
function archWall(b: Builder, wide: number, high: number, depth: number, half: number, leg: number, top: number, left: string, right: string): void {
  for (const s of [-1, 1]) {
    const w = new THREE.Shape();
    w.moveTo(s * wide, 0);
    w.lineTo(s * wide, high);
    w.lineTo(0, high);
    w.lineTo(0, top);
    for (let i = 1; i <= 14; i++) {
      const a = Math.PI / 2 - (i / 14) * (Math.PI / 2);
      w.lineTo(s * Math.cos(a) * half, leg + Math.sin(a) * (top - leg));
    }
    w.lineTo(s * half, 0);
    w.closePath();
    b.add(extrude(w, depth - 0.8, 0.4, 4, 2), s < 0 ? left : right, ROUGH);
  }
}

/** Vão do túnel do castelo: cabe a pista inteira, com a cerca. */
export const TUNNEL = { half: 11.4, leg: 2.6, top: 11.2, depth: 13 };

/** Castelo de blocos de espuma, com a pista passando por baixo. */
export function castle(b: Builder): void {
  const { half, leg, top, depth } = TUNNEL;
  archWall(b, 14.6, 14, depth, half + 0.3, leg, top + 0.3, BLUE, RED);
  // forro do túnel, em gomos coloridos
  const cs = [BLUE, RED, BLUE, RED, BLUE];
  cs.forEach((c, i) => arch(b, half + 0.75, leg, top + 0.75, 1.35, c, (i - 2) * 2.5));
  for (const s of [-1, 1]) arch(b, half + 0.5, leg, top + 0.5, 1.45, YELLOW, s * (depth / 2 + 0.2));
  // esquerda de quem chega
  block(b, 7, 8, 9.5, BLUE, -18, 0, 0);
  block(b, 7.6, 7.6, 9, YELLOW, -25.2, 0, 0.6);
  block(b, 15.4, 5.6, 10.5, RED, -22, 8, 0.3);
  block(b, 8.4, 5.2, 8, YELLOW, -23.6, 13.6, 0);
  roof(b, 10, 5, 9.6, GREEN, -23.6, 18.8, 0);
  block(b, 7.6, 6, 9, BLUE, -11.4, 13.8, 0);
  // centro
  block(b, 14.4, 6.8, 11.4, BLUE, 0, 13.8, 0);
  for (const s of [-1, 1]) star(b, 2.3, 0, 17.3, s * 6.0, s < 0 ? Math.PI : 0);
  drum(b, 3.2, 6.6, YELLOW, -9.6, 19.6, 0);
  block(b, 8, 3.2, 7.6, BLUE, -1.6, 20.5, 0);
  roof(b, 19, 8.2, 13, RED, -5, 23.8, 0);
  // direita
  block(b, 9.4, 4, 8.6, YELLOW, 11.4, 14, 0);
  block(b, 5.4, 3.8, 6, BLUE, 9.6, 18, 0);
  block(b, 7.6, 10.4, 9.6, BLUE, 18.6, 0, 0.2);
  drum(b, 3.7, 7.4, RED, 19.2, 10.4, 0);
  roof(b, 9.4, 4.8, 9, YELLOW, 19.2, 17.8, 0);
  // ao pé, dos dois lados
  dome(b, 3.2, YELLOW, 24.6, 0, 2.6);
  dome(b, 2.5, GREEN, 27, 0, 4.4);
}

/** Fita de espuma que segue um caminho; `prof` é a seção (lado, altura), em volta. */
function sweep(path: [number, number, number][], prof: [number, number][], steps: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p)));
  const up = new THREE.Vector3(0, 1, 0);
  return surface(steps + 2, prof.length, (u, v, o) => {
    const k = Math.round(u * (steps + 2));
    const t = Math.min(1, Math.max(0, (k - 1) / steps));
    const c = curve.getPoint(t);
    const side = curve.getTangent(t).cross(up).normalize();
    const cap = k === 0 || k === steps + 2 ? 0 : 1;
    const [x, y] = prof[Math.round(v * prof.length) % prof.length];
    o.copy(c).addScaledVector(side, x * cap);
    o.y += cap ? y : -0.3;
  });
}

const SLIDE: [number, number, number][] = [[4.6, 8.0, 0], [2.6, 7.8, 0], [0, 5.9, 0], [-3, 3.3, 0], [-6, 1.2, 0], [-8.6, 0.55, 0], [-10.4, 0.5, 0]];

/** Escorregador grande: escada azul atrás, rampa amarela de bordas vermelhas e argola no alto. */
export function slide(b: Builder): void {
  const at = (x: number) => mat(0, 0, x);
  b.add(sweep(SLIDE, [[-1.7, 0.05], [-1.7, -0.55], [1.7, -0.55], [1.7, 0.05]], 22), YELLOW, 0.5, at(0));
  for (const s of [-1, 1]) {
    const edge = SLIDE.map(([x, y, z]) => [x, y + 0.25, z + s * 1.95] as [number, number, number]);
    b.add(tube(edge, 0.55, 26, 10), RED, 0.55);
    const [x, y, z] = edge[edge.length - 1];
    b.add(new THREE.SphereGeometry(0.55, 10, 8), RED, 0.55, mat(x, y, z));
    // saia vermelha embaixo da rampa
    const skirt = new THREE.Shape();
    skirt.moveTo(6.4, 0);
    new THREE.CatmullRomCurve3(SLIDE.map((p) => new THREE.Vector3(...p))).getPoints(20).forEach((p) => skirt.lineTo(p.x, Math.max(0.1, p.y - 0.1)));
    skirt.closePath();
    b.add(extrude(skirt, 0.5, 0.12, 4, 1), RED, ROUGH, mat(0, 0, s * 1.75));
  }
  // casinha da argola
  block(b, 5.6, 7.6, 5.4, BLUE, 7.2, 0, 0);
  b.at(mat(6.2, 10.3, 0, 0, Math.PI / 2, 0), () => {
    b.add(new THREE.TorusGeometry(2.5, 0.72, 12, 28), YELLOW, 0.55, mat(0, 0, -1.4));
    b.add(new THREE.TorusGeometry(2.5, 0.72, 12, 28), YELLOW, 0.55, mat(0, 0, 1.9));
    b.add(new THREE.CylinderGeometry(2.75, 2.75, 3.4, 24, 1, true).rotateX(Math.PI / 2), RED, ROUGH, mat(0, 0, 0.2));
    b.add(new THREE.CircleGeometry(2.5, 24), '#7d1513', 0.9, mat(0, 0, -1.3));
  });
  // degraus, atrás da rampa
  for (let i = 0; i < 5; i++) block(b, 3.1, 1.7 * (i + 1), 3.4, i % 3 === 2 ? GREEN : BLUE, -5.6 + i * 2.7, 0, -4.4);
  dome(b, 2.3, RED, 12.2, 0, 1);
  block(b, 4, 2.6, 3.6, BLUE, 12, 0, -3.4);
}

/** Casinha com entrada redonda e cúpula em cima. */
export function cubby(b: Builder, wall = YELLOW, top = RED, ring = YELLOW): void {
  block(b, 7.4, 5.2, 5.6, wall, 0, 0, 0);
  dome(b, 2.9, top, 0, 5.1, 0, 0.8);
  b.add(new THREE.TorusGeometry(1.85, 0.62, 12, 28, Math.PI), ring === wall ? ORANGE : ring, 0.55, mat(0, 1.3, 2.85));
  for (const s of [-1, 1]) b.add(new THREE.CapsuleGeometry(0.62, 0.9, 4, 12), ring === wall ? ORANGE : ring, 0.55, mat(s * 1.85, 0.75, 2.85));
  const hole = new THREE.Shape();
  hole.moveTo(-1.5, 0);
  hole.lineTo(-1.5, 1.3);
  hole.absarc(0, 1.3, 1.5, Math.PI, 0, true);
  hole.lineTo(1.5, 0);
  b.add(new THREE.ShapeGeometry(hole, 12), '#4a1210', 0.9, mat(0, 0.02, 2.84));
  dome(b, 2.5, BLUE, 6.0, 0, 0.3);
  block(b, 3.4, 1.7, 3, RED, -5.6, 0, 0.8);
}

/** Túnel de argolas coloridas, encostadas. */
export function rainbow(b: Builder): void {
  const cs = [YELLOW, RED, YELLOW, GREEN, BLUE];
  cs.forEach((c, i) => b.add(new THREE.TorusGeometry(2.6, 0.95, 10, 22, Math.PI), c, 0.55, mat(0, 0, (i - 2) * 1.65)));
}

export function stairs(b: Builder, a = BLUE, c = GREEN): void {
  for (let i = 0; i < 4; i++) block(b, 3, 1.3 * (i + 1), 3.6, i % 2 ? c : a, (i - 1.5) * 2.7, 0, 0);
}

/** Pilha de blocos grandes, como na beirada da ilustração. */
export function pile(b: Builder, kind: number): void {
  const sets: [number, number, number, string, number, number, number, number][][] = [
    [[4.6, 3, 3.8, BLUE, 0, 0, 0, 0.1], [3.4, 3, 3.2, RED, -0.5, 3, 0.2, -0.08], [3, 2.7, 3, GREEN, 3.8, 0, 0.6, -0.2]],
    [[3.6, 2.6, 3.4, YELLOW, -1.8, 0, 0, 0.12], [3.4, 2.4, 3.2, BLUE, 1.9, 0, 0, -0.1], [4.6, 2.2, 3, RED, 0, 2.6, 0, 0.05]],
    [[4, 2.6, 3.6, RED, 0, 0, 0, -0.1], [3, 2.4, 3, YELLOW, 0.3, 2.6, 0, 0.2], [2.8, 2.2, 2.8, BLUE, -3.5, 0, 0.5, 0.15]],
    [[3.2, 3.2, 3.2, GREEN, -1.6, 0, 0, 0.15], [3.4, 3.4, 3.4, RED, 1.9, 0, 0.2, -0.12]],
  ];
  const set = sets[kind % sets.length];
  for (const [w, h, d, c, x, y, z, ry] of set) block(b, w, h, d, c, x, y, z, ry);
  const [w, h, d, , x, y, z, ry] = set.find((s) => s[3] === RED)!;
  b.at(mat(x, y + h / 2, z, 0, ry, 0), () => {
    star(b, Math.min(w, h) * 0.34, 0, 0, d / 2);
    b.at(mat(0, 0, 0, 0, Math.PI, 0), () => star(b, Math.min(w, h) * 0.34, 0, 0, d / 2));
  });
}

/** Torres de espuma: marco do meio do salão. */
export function towers(b: Builder): void {
  block(b, 5, 4.6, 5, BLUE, 0, 0, 0, 0.1);
  drum(b, 2.2, 4.6, RED, 0, 4.6, 0);
  roof(b, 6.4, 3.4, 6.4, YELLOW, 0, 9.2, 0);
  star(b, 1.3, 0, 13.4, 0, Math.PI);
  block(b, 4.2, 3.6, 4.2, YELLOW, -5, 0, 0.6, -0.1);
  block(b, 3.4, 3, 3.4, RED, -5, 3.6, 0.6, 0.15);
  roof(b, 4.6, 2.6, 4.6, GREEN, -5, 6.6, 0.6);
  block(b, 4.2, 5.2, 4.2, RED, 5, 0, 0.4, 0.12);
  drum(b, 1.7, 2.4, YELLOW, 5, 5.2, 0.4);
  roof(b, 4.8, 2.6, 4.8, BLUE, 5, 7.6, 0.4);
  dome(b, 1.9, GREEN, -1.8, 0, 4.6);
  dome(b, 1.6, YELLOW, 1.8, 0, -4.6);
}

/** Beirada estofada da piscina, em gomos. */
export function poolRim(b: Builder, rx: number, rz: number, h: number, colors: string[]): void {
  const n = Math.max(3, Math.round((Math.PI * (rx + rz)) / 4.2 / colors.length)) * colors.length;
  const t = 1.15;
  const prof: [number, number][] = [[t * 0.5, 0], [t * 0.5, h * 0.78], [t * 0.32, h * 0.96], [0, h], [-t * 0.32, h * 0.96], [-t * 0.5, h * 0.78], [-t * 0.5, 0]];
  for (let i = 0; i < n; i++) {
    const g = surface(6, prof.length, (u, v, o) => {
      const k = Math.round(u * 6);
      const [q, y] = prof[Math.round(v * prof.length) % prof.length];
      const cap = k === 0 || k === 6;
      const squeeze = k === 1 || k === 5 ? 0.93 : 1;
      const a = ((i + [0.0, 0.0, 0.06, 0.5, 0.94, 1.0, 1.0][k]) / n) * Math.PI * 2;
      const off = cap ? 0 : q * squeeze;
      o.set(Math.cos(a) * (rx + off), cap ? h * 0.5 : y * squeeze, Math.sin(a) * (rz + off));
    });
    b.add(g, colors[i % colors.length], ROUGH);
  }
}

/** Tubo de rede suspenso: argolas, trilhos e pés no construtor; a rede vem à parte, porque é transparente. */
export function netTube(b: Builder, path: THREE.CatmullRomCurve3, radius: number): THREE.Group {
  const len = path.getLength();
  const n = Math.round(len / 5);
  const nets = new THREE.Group();
  const blueNet = netMaterial('#2a62d8', '#ff8a2a');
  const redNet = netMaterial('#e2471d', '#ffb514');
  const q = new THREE.Quaternion();
  const z = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i <= n; i++) {
    const p = path.getPointAt(i / n);
    const d = path.getTangentAt(i / n);
    const m = new THREE.Matrix4().compose(p, q.setFromUnitVectors(z, d), new THREE.Vector3(1, 1, 1));
    b.add(new THREE.TorusGeometry(radius, 0.42, 9, 22), i % 3 === 1 ? ORANGE : i % 3 ? BLUE : YELLOW, 0.55, m);
    if (p.y > radius + 1.5 && i % 2 === 0) {
      const h = p.y - radius;
      b.add(new THREE.CylinderGeometry(0.42, 0.5, h, 12), i % 4 ? RED : YELLOW, 0.55, mat(p.x, h / 2, p.z));
      b.add(new RoundedBoxGeometry(2.6, 1.6, 2.6, 2, 0.4), i % 4 ? BLUE : YELLOW, ROUGH, mat(p.x, 0.8, p.z));
    }
    if (i === n) break;
    const part = new THREE.CatmullRomCurve3([0, 0.5, 1].map((k) => path.getPointAt((i + k) / n)));
    const g = new THREE.TubeGeometry(part, 3, radius * 0.97, 18, false);
    nets.add(new THREE.Mesh(g, i % 2 ? redNet : blueNet));
  }
  // trilhos embaixo e dos lados
  for (const [a, c] of [[-0.62, RED], [0.62, RED]] as const) {
    const pts: [number, number, number][] = [];
    for (let i = 0; i <= n * 2; i++) {
      const p = path.getPointAt(i / n / 2);
      const d = path.getTangentAt(i / n / 2);
      const l = Math.hypot(d.x, d.z);
      pts.push([p.x + (-d.z / l) * radius * a, p.y - radius * 0.86, p.z + (d.x / l) * radius * a]);
    }
    b.add(tube(pts, 0.34, n * 3, 8), c, 0.55);
  }
  return nets;
}

function netMaterial(color: string, knot: string): THREE.Material {
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d')!;
  g.fillStyle = color;
  g.globalAlpha = 0.34;
  g.fillRect(0, 0, S, S);
  g.globalAlpha = 1;
  g.lineWidth = 9;
  g.strokeStyle = color;
  for (let i = 0; i < 4; i++) {
    const a = (i + 0.5) * (S / 4);
    g.strokeStyle = color;
    g.beginPath();
    g.moveTo(a, 0);
    g.lineTo(a, S);
    g.stroke();
    g.strokeStyle = knot;
    g.beginPath();
    g.moveTo(0, a);
    g.lineTo(S, a);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 5);
  t.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.8 });
}
