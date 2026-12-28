// KartBase: a mesma malha para os 8 karts. Só mudam cores, pintura do capô e emblema.
// Medidas em metros, tiradas uma única vez da folha do kart do Raul. Frente = +Z, chão = y 0.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Driver } from '../data/drivers';
import { Builder, extrude, mat, rbox, sdfGeometry, smin, softEdges, starShape, toyMaterial, tube, type Sdf } from './toy';

const TIRE = '#2b2829';
const DARK = '#393536';
const RIM = '#f3e2c4';

const WHEEL_R = 0.31;
const WHEELS: [number, number, number][] = [
  [0.64, WHEEL_R, 0.74], [-0.64, WHEEL_R, 0.74], [0.66, WHEEL_R, -0.8], [-0.66, WHEEL_R, -0.8],
];
export const STEERING = { y: 0.99, z: 0.33, tilt: 0.86, radius: 0.2 };

const box = (w: number, h: number, d: number, r: number, seg = 1) => new RoundedBoxGeometry(w, h, d, seg, r);

// geometrias compartilhadas entre os karts, criadas uma vez
const cache = new Map<string, THREE.BufferGeometry>();
function once(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = cache.get(key);
  if (!g) cache.set(key, (g = make()));
  return g;
}

// capô: bico baixo e largo que sobe até a coluna do volante
const hoodTop = (z: number) => 0.4 + 0.36 * Math.sin(Math.min(1, Math.max(0, (1.27 - z) / 0.75)) * Math.PI * 0.5);
const hoodSdf: Sdf = (x, y, z) => {
  const top = hoodTop(z) - x * x * 0.55;
  const half = 0.36 - (z - 0.55) * 0.02;
  const mid = (top + 0.2) / 2;
  return rbox(x, y - mid, z - 0.86, half, (top - 0.2) / 2, 0.42, 0.13);
};

function hoodGeometry(): THREE.BufferGeometry {
  return once('hood', () => {
    const g = sdfGeometry(hoodSdf, [-0.45, 0.1, 0.36], [0.45, 0.9, 1.36], 0.045);
    const p = g.getAttribute('position');
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      uv[i * 2] = 0.5 - p.getX(i) / 0.8;
      // desenrola a frente inclinada para o desenho não esticar no bico
      uv[i * 2 + 1] = (1.34 - p.getZ(i) + (0.8 - p.getY(i)) * -0.55 + 0.22) / 0.95;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return g;
  });
}

const fender = (key: string, z: number, w: number) =>
  once(key, () =>
    sdfGeometry(
      (x, y, zz) => {
        // arco grosso sobre a roda, com pontas arredondadas
        const r = Math.hypot(y - WHEEL_R, zz);
        const ang = Math.min(1.32, Math.max(-1.32, Math.atan2(zz, y - WHEEL_R)));
        const dy = y - WHEEL_R - Math.cos(ang) * 0.42;
        const dz = zz - Math.sin(ang) * 0.42;
        const radial = r > 0 && Math.abs(Math.atan2(zz, y - WHEEL_R)) < 1.32 ? Math.abs(r - 0.42) : Math.hypot(dy, dz);
        return Math.hypot(Math.max(radial - 0.005, 0), Math.max(Math.abs(x) - w + 0.02, 0)) - 0.05;
      },
      [-w - 0.08, 0.3, -0.5], [w + 0.08, 0.84, 0.5], 0.052,
    ).translate(0, 0, z),
  );

const bumperGeo = (key: string, w: number, h: number, bend: number) =>
  once(key, () =>
    sdfGeometry((x, y, z) => rbox(x, y, z + bend * x * x, w, h, 0.095, 0.085) * 0.85, [-w - 0.06, -h - 0.06, -0.55], [w + 0.06, h + 0.06, 0.16], 0.046),
  );

const seatShell = () =>
  once('seat', () =>
    sdfGeometry(
      (x, y, z) => {
        // encosto inclinado + base, com o miolo escavado
        const lean = (y - 0.5) * 0.24;
        const back = rbox(x, y - 0.86, z + 0.52 + lean, 0.36 - Math.max(0, y - 0.8) * 0.12, 0.42, 0.085, 0.085);
        const base = rbox(x, y - 0.46, z + 0.24, 0.4, 0.13, 0.36, 0.1);
        const wings = rbox(Math.abs(x) - 0.35, y - 0.62 - Math.max(0, -z - 0.2) * 0.5, z + 0.32, 0.065, 0.14, 0.26, 0.06);
        const carve = rbox(x, y - 0.95, z + 0.36 + lean, 0.27, 0.46, 0.11, 0.06);
        return Math.max(smin(smin(back, base, 0.1), wings, 0.1), -carve);
      },
      [-0.5, 0.28, -0.86], [0.5, 1.34, 0.18], 0.056,
    ),
  );

function wheelGeometry(): THREE.BufferGeometry {
  return once('wheel', () => {
    const b = new Builder();
    const profile = [
      [0.17, -0.135], [0.25, -0.15], [0.29, -0.135], [0.31, -0.085], [0.315, 0], [0.31, 0.085], [0.29, 0.135], [0.25, 0.15], [0.17, 0.135],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const side = mat(0, 0, 0, 0, 0, Math.PI / 2);
    b.at(side, () => {
      b.add(new THREE.LatheGeometry(profile, 20), TIRE, 0.82);
      // gomos do pneu
      for (let i = 0; i < 13; i++) {
        const a = (i / 13) * Math.PI * 2;
        for (const y of [-0.066, 0.066]) {
          b.add(new THREE.BoxGeometry(0.03, 0.112, 0.118), '#353132', 0.78, mat(Math.cos(a) * 0.312, y, Math.sin(a) * 0.312, 0, -a, 0));
        }
      }
      for (const s of [1, -1]) {
        b.at(mat(0, s * 0.105, 0, s < 0 ? Math.PI : 0), () => {
          const rim = [[0, 0.03], [0.07, 0.035], [0.1, 0.0], [0.13, 0.0], [0.15, 0.045], [0.18, 0.05], [0.195, 0.02]].map(
            ([r, y]) => new THREE.Vector2(r, y),
          );
          b.add(new THREE.LatheGeometry(rim.reverse(), 16), RIM, 0.45);
          b.add(new THREE.SphereGeometry(0.06, 10, 5), RIM, 0.4, mat(0, 0.035, 0, 0, 0, 0, 1, 0.7, 1));
        });
      }
    });
    return b.build();
  });
}

function hoodTexture(d: Driver): THREE.CanvasTexture {
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d')!;
  const k = d.kart;
  const half = (y: number) => 118 + y * 0.09; // meia-largura do painel central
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

  // chassi e eixos
  b.add(box(0.86, 0.12, 1.9, 0.05), DARK, 0.7, mat(0, 0.24, -0.03));
  for (const z of [0.74, -0.8]) b.add(new THREE.CylinderGeometry(0.045, 0.045, 1.2, 8), DARK, 0.6, mat(0, WHEEL_R, z, 0, 0, Math.PI / 2));

  // para-choques
  b.add(bumperGeo('bf', 0.56, 0.115, 0.42), k.bumper, 0.36, mat(0, 0.28, 1.3));
  b.add(bumperGeo('br', 0.55, 0.13, 0.3), k.bumper, 0.36, mat(0, 0.33, -1.27, 0, Math.PI, 0));

  // para-lamas
  for (const s of [-1, 1]) {
    b.add(fender('ff', 0.74, 0.13), k.main, 0.36, mat(s * 0.6, 0, 0));
    b.add(fender('fr', -0.8, 0.14), k.main, 0.36, mat(s * 0.62, 0, 0));
  }

  // laterais: topo colorido, painel claro e faixa
  for (const s of [-1, 1]) {
    b.at(mat(s * 0.6, 0, -0.02), () => {
      b.add(box(0.3, 0.2, 0.84, 0.09, 2), k.main, 0.36, mat(-s * 0.03, 0.52, 0));
      b.add(box(0.26, 0.3, 0.78, 0.07, 2), k.side, 0.4, mat(s * 0.03, 0.39, 0));
      b.add(box(0.27, 0.055, 0.79, 0.025), k.stripe, 0.4, mat(s * 0.032, 0.335, 0));
    });
  }

  // banco e almofadas
  b.add(seatShell(), '#f8e8cc', 0.42);
  b.at(mat(0, 0.95, -0.555, -0.235, 0, 0), () => {
    for (let i = 0; i < 4; i++) b.add(box(0.5, 0.17, 0.09, 0.04, 1), k.seat, 0.5, mat(0, -0.27 + i * 0.168, 0));
  });
  for (const x of [-0.16, 0, 0.16]) b.add(box(0.17, 0.09, 0.5, 0.04, 1), k.seat, 0.5, mat(x, 0.59, -0.2));

  // motor decorativo
  b.add(box(0.56, 0.36, 0.42, 0.08, 2), DARK, 0.62, mat(0, 0.8, -0.93));
  b.add(box(0.66, 0.16, 0.5, 0.06), '#322e2f', 0.65, mat(0, 0.58, -0.95));
  for (let i = 0; i < 3; i++) b.add(new THREE.CapsuleGeometry(0.02, 0.27, 4, 8), k.accent, 0.4, mat(0, 0.73 + i * 0.075, -1.142, 0, 0, Math.PI / 2));
  for (const s of [-1, 1]) {
    b.add(new THREE.SphereGeometry(0.03, 10, 8), '#cfc3ae', 0.35, mat(s * 0.24, 0.57, -1.2));
    // escapamentos de brinquedo, de onde sai o rastro do nitro
    b.add(new THREE.CylinderGeometry(0.055, 0.065, 0.16, 12, 1, true), '#8d8580', 0.4, mat(s * 0.36, 0.55, -1.22, Math.PI / 2, 0, 0));
    b.add(new THREE.CircleGeometry(0.052, 12), '#191617', 0.9, mat(s * 0.36, 0.55, -1.27, 0, Math.PI, 0));
  }

  // coluna do volante e emblema sobre o capô
  b.add(tube([[0, 0.68, 0.62], [0, 0.98, 0.36]], 0.048, 2, 8), DARK, 0.6);
  const ez = 0.93;
  const slope = Math.atan2(hoodTop(ez - 0.05) - hoodTop(ez + 0.05), 0.1);
  b.at(mat(0, hoodTop(ez) + 0.004, ez, -Math.PI / 2 + slope, 0, 0), () => b.at(mat(0, 0, 0, 0, 0, Math.PI), () => addEmblem(b, d)));

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  body.add(b.mesh());

  const hoodMat = new THREE.MeshStandardMaterial({ map: hoodTexture(d), roughness: 0.36 });
  hoodMat.onBeforeCompile = (s) => softEdges(s);
  hoodMat.customProgramCacheKey = () => 'hood';
  const hood = new THREE.Mesh(hoodGeometry(), hoodMat);
  hood.castShadow = hood.receiveShadow = true;
  body.add(hood);

  const sw = new Builder();
  sw.add(new THREE.TorusGeometry(STEERING.radius, 0.036, 8, 22), '#2f2b2c', 0.55);
  sw.add(new THREE.CylinderGeometry(0.075, 0.085, 0.06, 16), k.accent, 0.4, mat(0, 0, 0, Math.PI / 2));
  for (const a of [0, Math.PI, -Math.PI / 2]) sw.add(box(0.15, 0.045, 0.03, 0.013, 1), '#2f2b2c', 0.55, mat(Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0, 0, 0, a));
  const steering = new THREE.Group();
  steering.position.set(0, STEERING.y, STEERING.z);
  steering.rotation.order = 'XYZ';
  steering.rotation.x = STEERING.tilt;
  steering.add(sw.mesh());
  body.add(steering);

  const wheels = WHEELS.map(([x, y, z]) => {
    const w = new THREE.Mesh(wheelGeometry(), toyMaterial());
    w.position.set(x, y, z);
    w.rotation.order = 'YXZ';
    w.castShadow = true;
    w.receiveShadow = true;
    root.add(w);
    return w;
  });
  return { root, body, wheels, steering };
}
