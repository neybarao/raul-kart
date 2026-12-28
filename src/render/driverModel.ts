// Pilotos: o mesmo corpo sentado para todos; mudam cabeça, cabelo, acessórios e cores.
import * as THREE from 'three';
import type { Driver } from '../data/drivers';
import { Builder, ellipsoid, mat, rng, sdfGeometry, smin, toyMaterial, tube, type Paint } from './toy';
import { STEERING } from './kartModel';
import { pilotAsset, pilotMaterial, type Face, type PilotAsset } from './pilotModel';

const HEAD_Y = 1.4;
const NECK_Z = -0.27;
const SHOULDER = { x: 0.2, y: 0.98, z: -0.27 };

const color = (hex: string) => new THREE.Color(hex);
const ball = (r: number, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);

export interface DriverModel {
  root: THREE.Group;
  head: THREE.Group;
  arms: { mesh: THREE.Mesh; side: number }[];
  setFace(face: Face): void;
  /** olhar (-1 a 1: esquerda/direita do piloto, baixo/cima) e pálpebra (0 aberta, 1 fechada) */
  setEyes(x: number, y: number, blink: number): void;
  /** o braço esquerdo é o direito espelhado */
  mirrored?: boolean;
}

function addHead(b: Builder, d: Driver): void {
  const dog = d.hair === 'dog';
  const skin = color(d.skin);
  const blush = color(d.skin).lerp(color('#f0584a'), dog ? 0.12 : 0.42);
  const inner = color(d.skin).lerp(color('#a8402c'), dog ? 0.1 : 0.28);
  const face = sdfGeometry(
    (x, y, z) => {
      const ax = Math.abs(x);
      let f = ellipsoid(x, y, z, 0.262, 0.262, 0.24);
      f = smin(f, ellipsoid(ax - 0.1, y + 0.085, z - 0.075, 0.13, 0.115, 0.13), 0.09); // bochechas
      f = smin(f, ellipsoid(x, y + 0.2, z - 0.09, 0.09, 0.06, 0.09), 0.09); // queixo
      f = smin(f, ellipsoid(x, y + 0.03, z - 0.245, dog ? 0.075 : 0.036, dog ? 0.055 : 0.03, 0.036), 0.03); // nariz
      if (!dog) {
        const ear = ellipsoid(ax - 0.285, y + 0.03, z + 0.01, 0.055, 0.082, 0.045);
        f = smin(f, ear, 0.025);
        f = Math.max(f, -ellipsoid(ax - 0.305, y + 0.03, z - 0.035, 0.03, 0.05, 0.03));
      }
      return f;
    },
    [-0.36, -0.31, -0.28], [0.36, 0.3, 0.32], 0.03,
  );
  const paintFace: Paint = (p, _n, out) => {
    const cheek = Math.exp(-(((Math.abs(p.x) - 0.155) / 0.06) ** 2 + ((p.y + 0.075) / 0.045) ** 2)) * (p.z > 0.05 ? 1 : 0);
    const nose = Math.exp(-((p.x / 0.035) ** 2 + ((p.y + 0.03) / 0.035) ** 2)) * (p.z > 0.2 ? 0.55 : 0);
    const ear = Math.abs(p.x) > 0.27 && p.z > -0.01 ? 0.55 : 0;
    out.copy(skin).lerp(blush, Math.min(1, Math.max(cheek, nose))).lerp(inner, ear);
    out.multiplyScalar(0.86 + 0.14 * Math.min(1, (p.y + 0.3) * 3));
  };
  b.add(face, paintFace, 0.55);

  for (const s of [-1, 1]) {
    b.at(mat(s * 0.097, 0.035, 0.212, -0.04, s * 0.24, 0), () => {
      b.add(ball(1, 18, 14), '#fffdf8', 0.18, mat(0, 0, 0, 0, 0, 0, 0.068, 0.078, 0.034));
      b.add(ball(1, 16, 12), '#5a2d14', 0.15, mat(-s * 0.01, -0.002, 0.018, 0, 0, 0, 0.044, 0.05, 0.022));
      b.add(ball(1, 14, 10), '#140a07', 0.12, mat(-s * 0.01, -0.002, 0.026, 0, 0, 0, 0.027, 0.031, 0.018));
      b.add(ball(0.011, 8, 6), '#ffffff', 0.1, mat(-s * 0.01 + 0.014, 0.018, 0.041));
      // pálpebra: um fio escuro em cima do olho
      b.add(tube([[-s * 0.05, 0.053, 0.022], [-s * 0.018, 0.076, 0.026], [s * 0.034, 0.068, 0.027], [s * 0.069, 0.026, 0.016]], 0.0075, 8, 5), dog ? '#6a5a4c' : '#2a1510', 0.6);
    });
    const brow = dog ? '#8c7a66' : color(d.hairColor).multiplyScalar(0.75);
    b.add(tube([[s * 0.045, 0.158, 0.226], [s * 0.095, 0.176, 0.21], [s * 0.152, 0.148, 0.178]], 0.0135, 8, 6), brow, 0.7);
  }
  if (dog) b.add(ball(1, 14, 10), '#1f1a1a', 0.2, mat(0, -0.012, 0.296, 0, 0, 0, 0.036, 0.026, 0.022));
  // marquinha vermelha na testa, só do Raul
  if (d.hair === 'curls') b.add(ball(1, 10, 10), '#cf2027', 0.45, mat(0, 0.135, 0.231, -0.32, 0, 0, 0.0095, 0.032, 0.008));
}

const spiral = (() => {
  let g: THREE.BufferGeometry | null = null;
  return () => {
    if (g) return g;
    class Curl extends THREE.Curve<THREE.Vector3> {
      override getPoint(t: number, out = new THREE.Vector3()): THREE.Vector3 {
        const a = t * Math.PI * 2 * 1.6;
        const r = 0.082 * (1 - 0.8 * t);
        return out.set(Math.cos(a) * r, Math.sin(a) * r, 0.045 * t);
      }
    }
    g = new THREE.TubeGeometry(new Curl(), 14, 0.03, 5, false);
    // fecha as pontas: afina o primeiro e o último anel
    const p = g.getAttribute('position');
    const c = new THREE.Vector3();
    for (const [ring, keep] of [[0, 0], [1, 0.75], [13, 0.75], [14, 0]]) {
      c.set(0, 0, 0);
      for (let i = 0; i < 5; i++) c.add(new THREE.Vector3().fromBufferAttribute(p, ring * 6 + i));
      c.divideScalar(5);
      for (let i = 0; i < 6; i++) {
        const q = new THREE.Vector3().fromBufferAttribute(p, ring * 6 + i).lerp(c, 1 - keep);
        p.setXYZ(ring * 6 + i, q.x, q.y, q.z);
      }
    }
    return g;
  };
})();

/** Pontos espalhados por igual em uma casca, só onde `keep` aceita a direção. */
function shell(count: number, keep: (d: THREE.Vector3) => boolean, fn: (d: THREE.Vector3, i: number) => void): void {
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count;
    const r = Math.sqrt(1 - y * y);
    const a = i * 2.39996;
    const dir = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    if (keep(dir)) fn(dir, i);
  }
}

const outward = (dir: THREE.Vector3, p: THREE.Vector3, roll: number, s: THREE.Vector3) =>
  new THREE.Matrix4().compose(
    p,
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), roll)),
    s,
  );

// o rosto fica livre: cabelo só acima da testa, dos lados e atrás
const hairline = (d: THREE.Vector3) => d.y > 0.66 || (d.y > 0.42 && d.z < 0.55) || (d.z < 0.22 && d.y > -0.5) || (d.z < -0.25 && d.y > -0.78);

/** Mechas: elipsoides alongados que seguem a direção `flow`. */
function locks(b: Builder, paint: Paint, count: number, radius: THREE.Vector3, size: [number, number, number], flow: (d: THREE.Vector3) => THREE.Vector3, keep = hairline, seed = 3): void {
  const r = rng(seed);
  shell(count, keep, (dir) => {
    const f = flow(dir).addScaledVector(dir, -flow(dir).dot(dir)).normalize();
    const side = new THREE.Vector3().crossVectors(f, dir).normalize();
    const p = dir.clone().multiply(radius);
    const k = 0.9 + r() * 0.3;
    const m = new THREE.Matrix4().makeBasis(side.multiplyScalar(size[0] * k), dir.clone().multiplyScalar(size[1] * k), f.multiplyScalar(size[2] * k)).setPosition(p);
    b.add(ball(1, 7, 6), paint, 0.5, m);
  });
}

function addHair(b: Builder, d: Driver): void {
  const base = color(d.hairColor);
  const light = base.clone().lerp(color('#ffb070'), 0.28);
  const deep = base.clone().multiplyScalar(0.5).multiply(color('#ffe9d8'));
  // brilho no topo de cada mecha e sombra entre elas
  const lock: Paint = (p, n, out) => {
    out.copy(deep).lerp(base, Math.min(1, 0.35 + Math.max(0, n.y * 0.5 + n.z * 0.2 + 0.5)));
    out.lerp(light, Math.max(0, p.y) * 0.25);
  };
  const cap = (sx: number, sy: number, sz: number, y = 0.05, z = -0.045, paint: Paint = deep) =>
    b.add(
      sdfGeometry(
        (x, yy, zz) => Math.max(ellipsoid(x, yy - y, zz - z, sx, sy, sz), Math.min(0.14 - yy + Math.max(0, zz) * 0.4, zz + 0.02 + Math.max(0, -yy - 0.12) * 0.5) * 0.8),
        [-sx - 0.05, -0.36, -sz - 0.1], [sx + 0.05, sy + 0.1, sz + 0.02], 0.04,
      ),
      paint, 0.6,
    );

  switch (d.hair) {
    case 'curls': {
      cap(0.315, 0.31, 0.31, 0.06, -0.05);
      const r = rng(11);
      shell(118, (q) => (hairline(q) && (q.z > -0.3 || q.y > -0.42)) || q.y > 0.5, (dir) => {
        const p = dir.clone().multiply(new THREE.Vector3(0.345, 0.335, 0.335)).add(new THREE.Vector3(0, 0.065, -0.045));
        p.addScaledVector(dir, r() * 0.06 - 0.01);
        if (dir.z > 0.3) p.y += 0.03;
        const tilt = dir.clone().add(new THREE.Vector3(r() - 0.5, r() - 0.3, r() - 0.5).multiplyScalar(0.35)).normalize();
        const s = 0.95 + r() * 0.4;
        const warm = r() * 0.25;
        b.add(
          spiral(),
          (q, n, out) => {
            // miolo escuro e fio claro por cima, como os cachos da folha
            const out2 = THREE.MathUtils.clamp(q.z * 5 + n.z * 0.9 - 0.1, 0, 1);
            out.copy(deep).lerp(base, 0.1 + 1.0 * out2).lerp(light, out2 ** 3 * 0.6 + warm * 0.25);
          },
          0.42,
          outward(tilt, p, r() * 6.28, new THREE.Vector3(r() > 0.5 ? s : -s, s, s * 1.15)),
        );
      });
      break;
    }
    case 'buns': {
      cap(0.29, 0.285, 0.275, 0.03, -0.035, lock);
      shell(70, (q) => hairline(q) && q.y > -0.3, (dir) => b.add(ball(0.05, 7, 5), lock, 0.6, mat(dir.x * 0.275, dir.y * 0.28 + 0.035, dir.z * 0.265 - 0.035)));
      for (const s of [-1, 1]) {
        b.add(ball(0.13), deep, 0.7, mat(s * 0.26, 0.27, -0.06));
        shell(34, () => true, (dir) => b.add(ball(0.05, 7, 5), lock, 0.6, mat(s * 0.26 + dir.x * 0.125, 0.27 + dir.y * 0.125, -0.06 + dir.z * 0.125)));
      }
      break;
    }
    case 'swept': {
      cap(0.305, 0.3, 0.29, 0.045, -0.035, lock);
      locks(b, lock, 74, new THREE.Vector3(0.29, 0.3, 0.285), [0.06, 0.04, 0.13], (q) => new THREE.Vector3(0.9, -0.45 - Math.max(0, -q.z), 0.1));
      for (let i = 0; i < 5; i++) b.add(ball(1, 12, 9), lock, 0.5, mat(0.1 - i * 0.062, 0.245 + Math.sin(i * 0.7) * 0.035, 0.2 - i * 0.012, 0.3, 0, 0.5 - i * 0.22, 0.13, 0.052, 0.07));
      break;
    }
    case 'bob': {
      const bob: Paint = (p, n, out) => {
        out.copy(deep).lerp(light, Math.max(0, n.y * 0.5 + 0.2) * 0.5);
        out.multiplyScalar(0.85 + 0.15 * Math.sin(Math.atan2(p.x, p.z) * 46));
      };
      b.add(
        sdfGeometry(
          (x, y, z) => {
            const out = smin(ellipsoid(x, y - 0.05, z + 0.03, 0.345, 0.3, 0.3), ellipsoid(x, y + 0.13, z + 0.06, 0.365, 0.2, 0.28), 0.12);
            const faceCut = Math.max(ellipsoid(x, y + 0.13, z - 0.3, 0.215, 0.26, 0.34), -(z + 0.02));
            return Math.max(out, -faceCut, -(y + 0.27));
          },
          [-0.44, -0.32, -0.38], [0.44, 0.4, 0.34], 0.028,
        ),
        bob, 0.35,
      );
      b.add(new THREE.CapsuleGeometry(0.018, 0.05, 4, 8), '#b684e0', 0.35, mat(0.185, 0.2, 0.18, 0, 0.7, 0.7));
      break;
    }
    case 'waves':
      cap(0.3, 0.3, 0.29, 0.045, -0.04, lock);
      locks(b, lock, 96, new THREE.Vector3(0.295, 0.31, 0.29), [0.055, 0.05, 0.095], (q) => new THREE.Vector3(Math.sin(q.y * 9 + q.x * 5), -0.5, Math.cos(q.x * 8)), hairline, 9);
      for (let i = 0; i < 4; i++) b.add(ball(1, 12, 9), lock, 0.5, mat(-0.13 + i * 0.085, 0.265 + (i % 2) * 0.02, 0.195, 0.4, 0, -0.5 + i * 0.3, 0.075, 0.055, 0.07));
      break;
    case 'braids': {
      cap(0.295, 0.29, 0.285, 0.04, -0.035, lock);
      locks(b, lock, 84, new THREE.Vector3(0.28, 0.285, 0.275), [0.032, 0.03, 0.12], (q) => new THREE.Vector3(q.x * 1.5, -1, -0.3));
      for (const s of [-1, 1]) {
        for (let i = 0; i < 6; i++) b.add(ball(1, 10, 8), lock, 0.55, mat(s * (0.285 + 0.012 * i), -0.13 - i * 0.062, -0.03 + 0.012 * i, 0, 0, (i % 2 ? 1 : -1) * 0.5, 0.062 - i * 0.004, 0.044, 0.056));
        b.add(new THREE.TorusGeometry(0.034, 0.018, 8, 14), '#f4696a', 0.4, mat(s * 0.35, -0.485, 0.03, Math.PI / 2));
        b.add(ball(1, 10, 8), lock, 0.55, mat(s * 0.355, -0.545, 0.035, 0, 0, 0, 0.045, 0.055, 0.045));
      }
      break;
    }
    case 'cap': {
      const navy = '#1c3a9c';
      locks(b, lock, 60, new THREE.Vector3(0.275, 0.26, 0.27), [0.05, 0.035, 0.09], () => new THREE.Vector3(0, -1, 0.2), (q) => q.z < 0.3 && q.y < 0.1 && q.y > -0.65);
      // boné virado para trás
      b.add(
        sdfGeometry((x, y, z) => Math.max(ellipsoid(x, y - 0.06, z + 0.045, 0.31, 0.3, 0.315), 0.04 - y + z * 0.28), [-0.36, -0.1, -0.42], [0.36, 0.42, 0.34], 0.034),
        (p, _n, out) => {
          out.set(navy);
          if (Math.abs((Math.atan2(p.x, p.z + 0.045) / (Math.PI / 3)) % 1) < 0.02) out.multiplyScalar(0.7);
        },
        0.7,
      );
      b.add(ball(1, 20, 10), navy, 0.7, mat(0, 0.0, -0.33, 0.28, 0, 0, 0.21, 0.02, 0.17));
      b.add(ball(0.024, 10, 8), navy, 0.6, mat(0, 0.36, -0.045));
      for (let i = 0; i < 6; i++) b.add(ball(1, 12, 9), lock, 0.5, mat(-0.12 + i * 0.045, 0.24 + Math.sin(i * 0.8) * 0.05, 0.235 - i * 0.006, 0.5, 0, 0.9 - i * 0.3, 0.05, 0.095, 0.05));
      break;
    }
    case 'dog': {
      const fur: Paint = (_p, n, out) => out.set('#d9cfc0').lerp(color('#fffaf0'), Math.min(1, 0.55 + n.y * 0.45));
      cap(0.29, 0.29, 0.28, 0.03, -0.03, fur);
      locks(b, fur, 90, new THREE.Vector3(0.275, 0.285, 0.27), [0.06, 0.045, 0.085], (q) => new THREE.Vector3(q.x, -1, 0.1), hairline, 5);
      for (let i = 0; i < 7; i++) b.add(ball(1, 10, 8), fur, 0.75, mat(-0.12 + i * 0.04, 0.28 + (i % 2) * 0.03, 0.12, 0.6, 0, (3 - i) * 0.25, 0.05, 0.085, 0.05));
      for (const s of [-1, 1]) {
        for (let i = 0; i < 9; i++) b.add(ball(1, 10, 8), fur, 0.75, mat(s * (0.3 + 0.03 * Math.sin(i * 0.9)), 0.08 - i * 0.045, -0.02 + ((i * 7) % 3) * 0.03 - 0.03, 0, 0, s * 0.25, 0.07, 0.085, 0.075));
      }
      break;
    }
  }
}

function addGlasses(b: Builder): void {
  for (const s of [-1, 1]) {
    b.add(new THREE.TorusGeometry(0.092, 0.0125, 8, 24), '#1b8e86', 0.3, mat(s * 0.105, 0.032, 0.262, 0, s * 0.22, 0));
    b.add(tube([[s * 0.19, 0.04, 0.235], [s * 0.25, 0.045, 0.13], [s * 0.28, 0.03, 0.0]], 0.009, 6, 6), '#1b8e86', 0.3);
  }
  b.add(tube([[-0.02, 0.04, 0.28], [0, 0.048, 0.284], [0.02, 0.04, 0.28]], 0.01, 4, 6), '#1b8e86', 0.3);
}

function addBody(b: Builder, d: Driver): void {
  const skin = d.skin;
  const shirt: Paint = (p, _n, out) => {
    out.set(d.shirt).multiplyScalar(0.82 + 0.18 * Math.min(1, Math.max(0, (p.y - 0.55) * 3)));
  };
  b.add(
    sdfGeometry(
      (x, y, z) => {
        const ax = Math.abs(x);
        let f = ellipsoid(x, y - 0.74, z + 0.26, 0.2, 0.24, 0.155);
        f = smin(f, ellipsoid(ax - 0.17, y - 0.95, z + 0.27, 0.105, 0.085, 0.1), 0.12);
        return f;
      },
      [-0.34, 0.46, -0.5], [0.34, 1.1, -0.02], 0.034,
    ),
    shirt, 0.85,
  );
  b.add(new THREE.CylinderGeometry(0.075, 0.09, 0.16, 12), skin, 0.6, mat(0, 1.06, NECK_Z));
  b.add(new THREE.TorusGeometry(0.095, 0.02, 8, 18), color(d.shirt).multiplyScalar(0.85), 0.85, mat(0, 1.02, NECK_Z, Math.PI / 2 - 0.05));
  for (const s of [-1, 1]) {
    b.add(tube([[s * 0.09, 0.63, -0.24], [s * 0.13, 0.69, -0.02], [s * 0.15, 0.68, 0.1]], 0.098, 6, 12), d.shorts, 0.85);
    b.add(new THREE.TorusGeometry(0.085, 0.026, 8, 16), color(d.shorts).multiplyScalar(0.9), 0.85, mat(s * 0.15, 0.68, 0.1));
    b.add(tube([[s * 0.15, 0.68, 0.08], [s * 0.16, 0.66, 0.22], [s * 0.16, 0.5, 0.36]], 0.068, 8, 10), skin, 0.6);
    b.add(tube([[s * 0.16, 0.52, 0.34], [s * 0.16, 0.44, 0.4]], 0.07, 2, 10), '#fbf6ee', 0.8);
    b.add(ball(1, 14, 10), d.shoes, 0.5, mat(s * 0.16, 0.42, 0.47, 0.5, 0, 0, 0.08, 0.075, 0.13));
    b.add(ball(1, 14, 10), '#fdf8f0', 0.5, mat(s * 0.16, 0.385, 0.48, 0.5, 0, 0, 0.084, 0.045, 0.138));
  }
  if (d.hair === 'dog') b.add(ball(0.09, 12, 10), '#fbf6ee', 0.8, mat(0, 0.62, -0.44));
}

/** Braço esticado ao longo de +Z, do ombro (origem) até a mão, com comprimento 1. */
function armGeometry(d: Driver): THREE.BufferGeometry {
  const b = new Builder();
  const len = 0.62; // comprimento de repouso; a malha é normalizada para 1 e escalada no eixo Z
  const z = (v: number) => v / len;
    b.add(tube([[0, 0, 0], [0, -0.035, z(0.12)], [0, -0.05, z(0.2)]], 0.082, 4, 10), (_p, _n, o) => o.set(d.shirt), 0.85);
    b.add(ball(1, 12, 10), (_p, _n, o) => o.set(d.shirt), 0.85, mat(0, 0, 0, 0, 0, 0, 0.084, 0.084, z(0.084)));
    b.add(tube([[0, -0.04, z(0.14)], [0, -0.07, z(0.33)], [0, -0.03, z(0.5)], [0, 0, z(0.6)]], 0.054, 8, 10), d.skin, 0.6);
    b.add(ball(1, 12, 10), d.skin, 0.6, mat(0, 0.0, z(0.61), 0, 0, 0, 0.068, 0.066, z(0.072)));
    for (let i = 0; i < 3; i++) b.add(ball(1, 8, 6), d.skin, 0.6, mat((i - 1) * 0.036, 0.045, z(0.66), 0, 0, 0, 0.024, 0.036, z(0.032)));
  return b.build();
}

/** Piloto feito da folha de personagem: a arte original em volta do volume. */
function createSheetDriver(a: PilotAsset): DriverModel {
  const root = new THREE.Group();
  const add = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    to.add(mesh);
    return mesh;
  };
  const skin = pilotMaterial(a);
  const face = pilotMaterial(a);
  add(a.parts.body, skin, root);
  const head = new THREE.Group();
  head.position.copy(a.neck);
  add(a.parts.head, face, head);
  root.add(head);
  const arms = [-1, 1].map((side) => {
    const mesh = add(a.parts.arm, skin, root);
    mesh.position.set(side * a.shoulder.x, a.shoulder.y, a.shoulder.z);
    return { mesh, side };
  });
  const model: DriverModel = {
    root, head, arms, mirrored: true,
    setFace: (f) => face.setFace(f),
    setEyes: (x, y, blink) => face.setEyes(x, y, blink),
  };
  poseArms(model, 0);
  return model;
}

export function createDriver(d: Driver): DriverModel {
  const asset = d.sheet && pilotAsset(d.sheet);
  if (asset) return createSheetDriver(asset);
  const root = new THREE.Group();
  const bodyB = new Builder();
  addBody(bodyB, d);
  root.add(bodyB.mesh());

  const head = new THREE.Group();
  head.position.set(0, HEAD_Y, NECK_Z + 0.03);
  head.scale.setScalar(1.16);
  const headB = new Builder();
  addHead(headB, d);
  addHair(headB, d);
  if (d.id === '03') addGlasses(headB);
  head.add(headB.mesh());

  const smileB = new Builder();
  const my = d.hair === 'dog' ? -0.09 : -0.105;
  const lip = color(d.hair === 'dog' ? '#5a4a40' : d.skin).multiplyScalar(d.hair === 'dog' ? 1 : 0.36);
  smileB.add(tube([[-0.066, my + 0.02, 0.222], [-0.035, my - 0.006, 0.238], [0, my - 0.014, 0.243], [0.035, my - 0.006, 0.238], [0.066, my + 0.02, 0.222]], 0.0075, 12, 6), lip, 0.6);
  const smile = smileB.mesh(false);

  // boca aberta de alegria, para o nitro e a comemoração
  const laughB = new Builder();
  // meia-lua: reta em cima e redonda embaixo, para ler como risada e não como susto
  const half = new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  laughB.at(mat(0, my + 0.03, 0.212, -0.1, 0, 0), () => {
    laughB.add(half, '#6d1518', 0.6, mat(0, 0, 0, 0, 0, 0, 0.088, 0.078, 0.036));
    laughB.add(half, '#fffaf2', 0.3, mat(0, 0.001, 0.003, 0, 0, 0, 0.08, 0.02, 0.0365));
    laughB.add(ball(1, 12, 8), '#ea5a5a', 0.5, mat(0, -0.052, 0.008, 0, 0, 0, 0.042, 0.02, 0.022));
    laughB.add(tube([[-0.092, 0.012, 0.006], [-0.05, 0.002, 0.03], [0, -0.002, 0.038], [0.05, 0.002, 0.03], [0.092, 0.012, 0.006]], 0.0065, 12, 5), lip, 0.6);
  });
  const laugh = laughB.mesh(false);
  laugh.visible = false;
  head.add(smile, laugh);
  root.add(head);

  const arm = armGeometry(d);
  const arms = [-1, 1].map((side) => {
    const mesh = new THREE.Mesh(arm, toyMaterial());
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.set(side * SHOULDER.x, SHOULDER.y, SHOULDER.z);
    root.add(mesh);
    return { mesh, side };
  });
  const model: DriverModel = {
    root, head, arms,
    setFace: (f) => {
      laugh.visible = f === 'laugh' || f === 'wow';
      smile.visible = !laugh.visible;
    },
    setEyes: () => {},
  };
  poseArms(model, 0);
  return model;
}

const target = new THREE.Vector3();
const ORIGIN = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0);
const look = new THREE.Matrix4();

const raised = new THREE.Vector3();
const spin = new THREE.Quaternion();
const axis = new THREE.Vector3(0, 0, 1);

/**
 * Mãos no volante: cada braço aponta e estica até a pegada. `turn` é o giro do volante.
 * `cheer` de 0 a 1 solta as mãos e levanta os braços; `wave` balança os punhos no ar.
 */
export function poseArms(m: DriverModel, turn: number, cheer = 0, wave = 0): void {
  for (const { mesh, side } of m.arms) {
    const a = turn + (side > 0 ? 0.15 : Math.PI - 0.15);
    const r = STEERING.radius;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    // plano do volante inclinado em X
    target.set(px, STEERING.y + py * Math.cos(STEERING.tilt), STEERING.z + py * Math.sin(STEERING.tilt)).sub(mesh.position);
    let reach = target.length();
    if (cheer > 0) {
      raised.set(side * (0.62 + wave * 0.1), 0.74 + side * wave * 0.12, 0.34).normalize();
      target.divideScalar(reach).lerp(raised, cheer).normalize();
      reach += (0.52 - reach) * cheer;
      target.multiplyScalar(reach);
    }
    look.lookAt(target, ORIGIN, up);
    // a mão acompanha o giro do aro
    mesh.quaternion.setFromRotationMatrix(look).multiply(spin.setFromAxisAngle(axis, turn * 0.8 * (1 - cheer)));
    mesh.scale.set(m.mirrored ? side : 1, 1, reach);
  }
}
