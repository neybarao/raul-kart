// Cenário da Vila dos Brinquedos. Os três marcos (praça, casas e estação de blocos) ficam
// nas posições do layout; o resto preenche o entorno sem nunca invadir a faixa livre.
import * as THREE from 'three';
import type { Track } from '../game/track';
import * as P from './props';
import { Builder, extrude, mat, rng, softEdges, starShape, toyMaterial, tube } from './toy';
import { addCurbs, addFences, createRoad, noiseCanvas, surfaceTexture } from './trackMesh';

export interface World {
  group: THREE.Group;
  /** `t` em segundos */
  update(t: number): void;
}

const CHUNK = 42;

/** Separa o cenário em blocos do mapa, para a câmera e a sombra só desenharem o que está por perto. */
class Chunks {
  private readonly map = new Map<string, Builder>();
  readonly put = (x: number, z: number, fn: (b: Builder) => void): void => {
    const key = `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
    let b = this.map.get(key);
    if (!b) this.map.set(key, (b = new Builder()));
    fn(b);
  };
  /** Peça com origem em (x, z), girada em Y. */
  prop(x: number, z: number, ry: number, scale: number, fn: (b: Builder) => void, y = 0): void {
    this.put(x, z, (b) => b.at(mat(x, y, z, 0, ry, 0, scale), () => fn(b)));
  }
  addTo(group: THREE.Group): void {
    for (const b of this.map.values()) if (!b.empty) group.add(b.mesh());
  }
}

export function createVila(track: Track, quality: 'high' | 'low'): World {
  const group = new THREE.Group();
  const r = rng(77);
  const chunks = new Chunks();
  const moving: ((t: number) => void)[] = [];

  // ---------- terreno ----------
  const smooth = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const inside = (x: number, z: number) => track.project(x, z).lat > 0;
  const height = (x: number, z: number): number => {
    const d = track.distance(x, z);
    if (d < 20 || (d < 60 && inside(x, z))) return 0;
    const bumps = 0.6 + 0.4 * Math.sin(x * 0.034 + 1.3) * Math.cos(z * 0.041) + 0.25 * Math.sin(x * 0.071 - z * 0.05);
    return smooth(20, 105, d) * 19 * bumps;
  };
  const X0 = -130;
  const Z0 = -130;
  const SIZE = 480;
  const N = 96;
  const ground = new THREE.PlaneGeometry(SIZE, SIZE, N, N).rotateX(-Math.PI / 2).translate(X0 + SIZE / 2, 0, Z0 + SIZE / 2);
  const gp = ground.getAttribute('position');
  for (let i = 0; i < gp.count; i++) gp.setY(i, height(gp.getX(i), gp.getZ(i)));
  ground.computeVertexNormals();
  const grassTex = surfaceTexture(256, noiseCanvas(256, [96, 48, 24, 8], 3), 1.3);
  const grass = new THREE.MeshStandardMaterial({ color: '#6fb52f', roughness: 0.95 });
  grass.onBeforeCompile = (s) => {
    s.uniforms.surf = { value: grassTex };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vXZ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvXZ = position.xz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vXZ;\nuniform sampler2D surf;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 fine = texture2D(surf, vXZ * 0.23).rgb;
        float mid = texture2D(surf, vXZ * 0.031).b;
        float wide = texture2D(surf, vXZ * 0.0063 + 0.37).b;
        diffuseColor.rgb = mix(diffuseColor.rgb * vec3(0.72, 0.86, 0.7), diffuseColor.rgb * vec3(1.25, 1.1, 0.9), smoothstep(0.35, 0.65, wide * 0.6 + mid * 0.4));
        diffuseColor.rgb *= 0.74 + 0.5 * fine.b;`,
      )
      .replace('#include <normal_fragment_maps>', 'vec2 bump = (fine.rg - 0.5) * 0.9;\nnormal = normalize(normal + (viewMatrix * vec4(bump.x, 0.0, bump.y, 0.0)).xyz);');
    softEdges(s, 0.16);
  };
  const groundMesh = new THREE.Mesh(ground, grass);
  groundMesh.receiveShadow = true;
  group.add(groundMesh);

  // ---------- pista ----------
  const road = createRoad(track);
  group.add(road.mesh);
  moving.push((t) => (road.time.value = t));
  addCurbs(chunks.put, track, [P.RED, '#fff0d8']);
  addFences(chunks.put, track);

  // tudo que já ocupa lugar, para árvores e flores não nascerem em cima
  const busy: [number, number, number][] = [];
  const free = (x: number, z: number, rad: number) => busy.every(([a, b, q]) => (a - x) ** 2 + (b - z) ** 2 > (q + rad) ** 2);
  const place = (x: number, z: number, ry: number, scale: number, radius: number, fn: (b: Builder) => void) => {
    busy.push([x, z, radius]);
    chunks.prop(x, z, ry, scale, fn, height(x, z));
  };
  /** Posição pela pista: s e deslocamento lateral, virada para quem passa. */
  const beside = (s: number, lat: number, scale: number, radius: number, fn: (b: Builder) => void, turn = 0) => {
    const p = track.at(s, lat);
    place(p.x, p.z, Math.atan2(p.tz * lat, -p.tx * lat) + turn, scale, radius, fn);
  };

  // ---------- A: praça dos brinquedos ----------
  const [plaza, homes, station] = track.data.landmarks;
  {
    const { x, z } = plaza;
    const R = 17;
    group.add(createPlaza(x, z, R));
    place(x, z, 0.3, 1, 4, P.clockTower);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + 0.5;
      place(x + Math.cos(a) * 9.5, z + Math.sin(a) * 9.5, 0, 1, 2.2, (b) => P.flowerBed(b, 2));
      const c = a + Math.PI / 6;
      place(x + Math.cos(c) * 13, z + Math.sin(c) * 13, Math.PI / 2 - c, 1.1, 1.3, P.bench);
      place(x + Math.cos(a) * 15.4, z + Math.sin(a) * 15.4, 0, 1.15, 0.6, P.lamp);
    }
    busy.push([x, z, R]);
  }

  // ---------- B: casas coloridas ----------
  {
    const { x, z } = homes;
    const set: [string, string, string, boolean][] = [
      ['#ffe9c7', P.RED, '#2f78cf', false],
      ['#ffd257', '#f2a21d', '#2f78cf', true],
      ['#d9ecff', P.BLUE, '#e0453c', false],
      ['#fbe3ff', P.PURPLE, '#e0703c', false],
      ['#ffe1cf', '#e8663c', '#2b9c8a', true],
    ];
    set.forEach(([wall, roof, door, awning], i) => {
      const a = -Math.PI * 0.95 + (i / 4) * Math.PI * 1.9;
      const q = 13.5;
      place(x + Math.cos(a) * q, z + Math.sin(a) * q * 0.95, Math.PI / 2 - a, 1.25, 5, (b) => P.house(b, wall, roof, door, awning));
    });
    place(x, z, 0, 1.2, 3, (b) => P.flowerBed(b, 2.6));
    place(x + 4, z + 6, 0, 1.1, 0.6, P.lamp);
    place(x - 5, z - 5, 0, 1.1, 0.6, P.lamp);
  }

  // ---------- C: estação de blocos, com trenzinho andando em volta ----------
  {
    const { x, z } = station;
    place(x, z, 0.0, 0.95, 6, P.blockCastle);
    const R = 8.6;
    chunks.prop(x, z, 0, 1, (b) => {
      for (const q of [R - 0.55, R + 0.55]) b.add(new THREE.TorusGeometry(q, 0.09, 6, 60).rotateX(Math.PI / 2), '#a9763f', 0.6, mat(0, 0.14, 0));
      for (let i = 0; i < 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        b.add(P.box(1.7, 0.1, 0.34, 0.04), P.WOOD, 0.7, mat(Math.cos(a) * R, 0.07, Math.sin(a) * R, 0, -a, 0));
      }
    });
    busy.push([x, z, R + 1.6]);
    (['loco', 'red', 'blue'] as const).forEach((kind, i) => {
      const b = new Builder();
      P.trainCar(b, kind);
      const m = b.mesh();
      group.add(m);
      moving.push((t) => {
        const a = t * 0.38 - i * 0.29;
        m.position.set(x + Math.cos(a) * R, 0.12, z + Math.sin(a) * R);
        m.rotation.y = -a;
      });
    });
  }

  // ---------- portal da largada ----------
  {
    const p = track.at(4);
    const yaw = Math.atan2(-p.tx, -p.tz); // a frente do letreiro olha para quem chega
    chunks.prop(p.x, p.z, yaw, 1, (b) => addGate(b));
    const sign = createSign(track.data.name.toUpperCase());
    sign.position.set(p.x, 0, p.z);
    sign.rotation.y = yaw;
    group.add(sign);
    for (const lat of [-GATE_X, GATE_X]) {
      const q = track.at(4, lat);
      busy.push([q.x, q.z, 2]);
    }
  }
  // bandeirinhas
  for (const s of [track.length - 34, 40, 150, 262]) addBunting(chunks, track, s);

  // ---------- brinquedos gigantes em volta ----------
  const pinwheel = (s: number, lat: number, scale: number, speed: number) => {
    beside(s, lat, scale, 2.5, (b) => {
      b.add(new THREE.CylinderGeometry(0.16, 0.24, 6.4, 10), P.CREAM, 0.5, mat(0, 3.2, 0));
      b.add(P.box(1.5, 0.5, 1.5, 0.2), P.BLUE, 0.5, mat(0, 0.25, 0));
    });
    const p = track.at(s, lat);
    const b = new Builder();
    P.pinwheel(b);
    const m = b.mesh();
    m.scale.setScalar(scale);
    m.position.set(p.x, height(p.x, p.z) + 6.4 * scale, p.z);
    m.rotation.set(0, Math.atan2(p.tz * lat, -p.tx * lat), 0, 'YXZ');
    m.translateZ(0.25 * scale);
    group.add(m);
    moving.push((t) => (m.rotation.z = -t * speed));
  };
  const facing = 0.45; // vira um pouco para quem vem chegando
  beside(28, -17, 1.35, 4, P.teddy, facing);
  beside(48, -18, 1.35, 4, P.rings);
  beside(74, -17, 1.2, 4, P.rockingHorse, Math.PI / 2 + 0.3);
  beside(96, -20, 1.25, 6, (b) => P.house(b, '#ffe9c7', P.BLUE, '#e0453c'));
  beside(128, -20, 1.3, 7, P.blockCastle);
  pinwheel(150, -17, 1.25, 0.9);
  beside(168, -19, 1, 4, (b) => P.beachBall(b, 2.6, ['#fff4e0', P.RED, P.BLUE, '#fff4e0', P.YELLOW, P.GREEN]));
  beside(192, -21, 1.3, 6, (b) => P.house(b, '#ffd257', P.RED, '#2f78cf', true));
  beside(216, -18, 1.3, 4, P.teddy, facing);
  beside(240, -19, 1.45, 4, P.rings);
  beside(262, -20, 1.3, 6, (b) => P.house(b, '#d9ecff', P.PURPLE, '#e0703c'));
  pinwheel(284, -17, 1.35, -0.8);
  beside(306, -20, 1.35, 7, P.blockCastle);
  beside(334, -18, 1.25, 4, P.rockingHorse, Math.PI / 2);
  beside(356, -19, 1, 4, (b) => P.beachBall(b, 2.8, [P.YELLOW, '#fff4e0', P.RED]));
  beside(380, -21, 1.25, 6, (b) => P.house(b, '#ffe1cf', P.GREEN, '#2f78cf', true));
  beside(404, -18, 1.35, 4, P.teddy, facing);
  pinwheel(424, -17, 1.2, 1);
  beside(446, -19, 1.4, 4, P.rings);

  const colors = [P.RED, P.BLUE, P.YELLOW, P.GREEN, P.PURPLE, '#f47c1c'];
  const marks: P.Mark[] = ['star', 'circle', 'triangle', 'heart'];
  // pilhas de cubos junto da cerca, dos dois lados
  for (let s = 14, i = 0; s < track.length - 8; s += 19, i++) {
    const lat = (i % 3 === 1 ? 1 : -1) * (12.9 + r() * 0.8);
    const p = track.at(s, lat);
    if (!free(p.x, p.z, 1.6)) continue;
    beside(s, lat, 1, 1.9, (b) => {
      const c = Math.floor(r() * 6);
      P.cube(b, 1.5, colors[c], marks[i % 4], c === 2 ? P.RED : '#fff0d0');
      b.at(mat(1.5, 0, 0.2, 0, 0.35, 0), () => P.cube(b, 1.2, colors[(c + 2) % 6], marks[(i + 1) % 4], '#fff0d0'));
      if (i % 2) b.at(mat(0.45, 1.5, 0, 0, 0.5, 0), () => P.cube(b, 1.1, colors[(c + 4) % 6], marks[(i + 2) % 4], '#fff0d0'));
    }, 0.2);
  }
  // postes de luz no lado de fora
  for (let s = 20; s < track.length; s += 36) {
    const p = track.at(s, -11.8);
    if (free(p.x, p.z, 0.4)) beside(s, -11.8, 1.1, 0.7, P.lamp);
  }

  // ---------- grandes marcos no horizonte ----------
  for (const [x, z, k, fn] of [
    [40, -45, 4, P.blockCastle], [215, -25, 4.5, P.rings], [265, 95, 4, P.blockCastle], [-45, 60, 4.5, P.rings], [120, 205, 4, P.blockCastle], [20, 190, 4, P.teddy],
  ] as [number, number, number, (b: Builder) => void][]) {
    const ry = Math.atan2(112 - x, 76 - z);
    busy.push([x, z, 5 * k * 0.8]);
    chunks.prop(x, z, ry, k, fn, height(x, z) - 1);
  }

  // ---------- plantas ----------
  const nearTrees: THREE.Matrix4[] = [];
  const farTrees: THREE.Matrix4[] = [];
  const bushes: THREE.Matrix4[] = [];
  const spin = (x: number, z: number, k: number) => mat(x, height(x, z) - 0.05, z, 0, r() * 6.28, 0, k, k * (0.92 + r() * 0.2), k);
  for (let i = 0; i < 260 && nearTrees.length < 74; i++) {
    const s = r() * track.length;
    const lat = r() < 0.72 ? -(15 + r() * 20) : 14.5 + r() * 9;
    const p = track.at(s, lat);
    if (track.distance(p.x, p.z) < 13.5 || !free(p.x, p.z, 2.4)) continue;
    busy.push([p.x, p.z, 1.9]);
    nearTrees.push(spin(p.x, p.z, 1.05 + r() * 0.65));
  }
  for (let i = 0; i < 900 && farTrees.length < 210; i++) {
    const x = X0 + 30 + r() * (SIZE - 60);
    const z = Z0 + 30 + r() * (SIZE - 60);
    const d = track.distance(x, z);
    if (d < 42 || d > 150 || !free(x, z, 3)) continue;
    busy.push([x, z, 2]);
    farTrees.push(spin(x, z, 1.3 + r() * 1.3));
  }
  for (let i = 0; i < 500 && bushes.length < 130; i++) {
    const p = track.at(r() * track.length, (r() < 0.6 ? -1 : 1) * (11.9 + r() * 6));
    if (track.distance(p.x, p.z) < 11.6 || !free(p.x, p.z, 0.9)) continue;
    busy.push([p.x, p.z, 0.8]);
    bushes.push(spin(p.x, p.z, 0.9 + r() * 0.8));
  }
  scatter(group, (b) => P.tree(b, 'near'), nearTrees, true);
  scatter(group, (b) => P.tree(b, 'far'), farTrees, false);
  scatter(group, P.bush, bushes, true);

  const petals = ['#ff8fb4', '#fff6ea', '#ffc928', '#f4596a', '#b88af0'];
  for (let i = 0, n = 0; i < 700 && n < (quality === 'high' ? 62 : 30); i++) {
    const p = track.at(r() * track.length, (r() < 0.55 ? -1 : 1) * (11.3 + r() * 5));
    if (track.distance(p.x, p.z) < 11 || !free(p.x, p.z, 0.5)) continue;
    n++;
    const c = Math.floor(r() * 5);
    chunks.prop(p.x, p.z, r() * 6, 1.25, (b) => {
      for (let k = 0; k < 4; k++) b.at(mat((r() - 0.5) * 1.6, 0, (r() - 0.5) * 1.6, 0, r() * 6, 0, 0.8 + r() * 0.6), () => P.flower(b, petals[(c + (k % 2)) % 5]));
    });
  }

  group.add(createTufts(track, quality === 'high' ? 5200 : 1600, moving, plaza));

  // ---------- balões no céu ----------
  ([[30, 46, 20, P.RED, '#fff4e0'], [190, 58, -30, P.BLUE, P.YELLOW], [225, 44, 140, P.PURPLE, '#ffd7ec'], [60, 60, 180, P.GREEN, '#fff4e0']] as const).forEach(([x, y, z, a, c], i) => {
    const b = new Builder();
    P.balloon(b, a, c);
    const m = b.mesh(false);
    m.scale.setScalar(2.1);
    group.add(m);
    moving.push((t) => {
      m.position.set(x + Math.sin(t * 0.05 + i) * 9, y + Math.sin(t * 0.32 + i * 2) * 1.6, z + Math.cos(t * 0.04 + i) * 9);
      m.rotation.y = t * 0.08 + i;
    });
  });

  chunks.addTo(group);
  return { group, update: (t) => moving.forEach((fn) => fn(t)) };
}

/** Instâncias agrupadas por região, para o corte de câmera funcionar também nas plantas. */
function scatter(group: THREE.Group, make: (b: Builder) => void, list: THREE.Matrix4[], shadow: boolean): void {
  const b = new Builder();
  make(b);
  const geo = b.build();
  const cells = new Map<string, THREE.Matrix4[]>();
  const size = shadow ? 55 : 120;
  for (const m of list) {
    const k = `${Math.floor(m.elements[12] / size)},${Math.floor(m.elements[14] / size)}`;
    cells.set(k, [...(cells.get(k) ?? []), m]);
  }
  const tint = new THREE.Color();
  const r = rng(list.length);
  for (const ms of cells.values()) {
    const mesh = new THREE.InstancedMesh(geo, toyMaterial(), ms.length);
    ms.forEach((m, i) => {
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, tint.setRGB(0.88 + r() * 0.3, 0.9 + r() * 0.2, 0.82 + r() * 0.2));
    });
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
}

function createPlaza(x: number, z: number, radius: number): THREE.Mesh {
  const S = 1024;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d')!;
  const r = rng(4);
  g.fillStyle = '#c9ab90';
  g.fillRect(0, 0, S, S);
  // pedras em anéis, com tons que variam
  for (let ring = 0; ring < 11; ring++) {
    const r0 = ring * 47;
    const n = Math.max(1, ring * 6);
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2 + ring * 0.4;
      const a1 = a0 + (Math.PI * 2) / n;
      const pad = ring ? 3.5 / (r0 + 24) : 0;
      const l = 78 + r() * 9;
      g.fillStyle = `hsl(${22 + r() * 12} ${38 + r() * 14}% ${l}%)`;
      g.beginPath();
      g.arc(S / 2, S / 2, r0 + 43, a0 + pad, a1 - pad);
      g.arc(S / 2, S / 2, r0 + 4, a1 - pad, a0 + pad, true);
      g.closePath();
      g.fill();
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.CircleGeometry(radius, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: t, roughness: 0.85 }));
  m.position.set(x, 0.05, z);
  m.receiveShadow = true;
  return m;
}

const GATE_X = 11.4;

function addGate(b: Builder): void {
  for (const s of [-1, 1]) {
    b.at(mat(s * GATE_X, 0, 0), () => {
      b.add(P.box(2.3, 1.1, 2.3, 0.3), P.RED, 0.42, mat(0, 0.5, 0));
      b.add(new THREE.CylinderGeometry(0.75, 0.85, 5.6, 20), '#f3c98c', 0.55, mat(0, 3.6, 0));
      for (const [y, c] of [[1.55, P.YELLOW], [3.4, P.RED], [5.9, P.RED]] as const) b.add(new THREE.TorusGeometry(0.78, 0.28, 10, 24).rotateX(Math.PI / 2), c, 0.42, mat(0, y, 0));
      b.add(new THREE.SphereGeometry(0.95, 20, 14), P.YELLOW, 0.4, mat(0, 6.95, 0));
      // bandeira xadrez
      b.add(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 6), P.CREAM, 0.5, mat(0, 8.7, 0));
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) b.add(new THREE.BoxGeometry(0.42, 0.36, 0.06), (i + j) % 2 ? '#1d1a1d' : '#fffaf0', 0.7, mat(0.25 + i * 0.42, 8.95 + j * 0.36, Math.sin(i * 1.1) * 0.1));
    });
  }
  // arco de gomos vermelhos e creme
  const R = GATE_X;
  const n = 13;
  for (let i = 0; i < n; i++) {
    const pts: [number, number, number][] = [];
    for (let k = 0; k <= 3; k++) {
      const a = Math.PI * ((i + 0.03 + (k / 3) * 0.94) / n);
      pts.push([Math.cos(a) * R, 6.1 + Math.sin(a) * 4.4, 0]);
    }
    b.add(tube(pts, 0.62, 4, 12), i % 2 ? '#fff0d8' : P.RED, 0.42);
  }
  b.add(P.box(8.4, 2.9, 0.6, 0.28), '#f0bb74', 0.55, mat(0, 9.3, 0.62));
  b.add(P.box(8.9, 3.4, 0.4, 0.28), P.RED, 0.42, mat(0, 9.3, 0.42));
  for (const s of [-1, 1]) b.add(extrude(starShape(0.62), 0.16, 0.1), P.YELLOW, 0.35, mat(s * 4.35, 8.1, 1.0, 0, 0, s * 0.2));
  b.at(mat(0, 10.9, 0.4, 0, 0, 0, 1.15), () => P.windKey(b));
}

function createSign(text: string): THREE.Mesh {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 340;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#fff3d9';
  g.beginPath();
  g.roundRect(0, 0, 1024, 340, 50);
  g.fill();
  const words = text.split(' ');
  const lines = words.length > 2 ? [words.slice(0, -1).join(' '), words[words.length - 1]] : [text];
  g.fillStyle = '#152b57';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  lines.forEach((l, i) => {
    let size = 160;
    do g.font = `${(size -= 4)}px "Lilita One", sans-serif`;
    while (g.measureText(l).width > 930);
    g.fillText(l, 512, lines.length === 1 ? 175 : 95 + i * 155);
  });
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(7.8, 2.55).translate(0, 9.3, 0.94), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.6 }));
  return m;
}

function addBunting(chunks: Chunks, track: Track, s: number): void {
  const a = track.at(s, -11.2);
  const c = track.at(s, 11.2);
  const cs = [P.RED, P.YELLOW, P.BLUE, P.GREEN, P.PURPLE];
  const yaw = Math.atan2(-(c.z - a.z), c.x - a.x);
  chunks.put((a.x + c.x) / 2, (a.z + c.z) / 2, (b) => {
    for (const p of [a, c]) {
      b.add(new THREE.CylinderGeometry(0.13, 0.2, 7.4, 10), P.CREAM, 0.5, mat(p.x, 3.7, p.z));
      b.add(new THREE.SphereGeometry(0.34, 12, 9), P.RED, 0.4, mat(p.x, 7.5, p.z));
    }
    const at = (t: number): [number, number, number] => [a.x + (c.x - a.x) * t, 7.2 - 1.5 * Math.sin(t * Math.PI), a.z + (c.z - a.z) * t];
    b.add(tube([0, 0.25, 0.5, 0.75, 1].map(at), 0.04, 14, 4), '#fff4e0', 0.6);
    const tri = extrude(new THREE.Shape([[-0.48, 0], [0.48, 0], [0, -1.05]].map(([x, y]) => new THREE.Vector2(x, y))), 0.03, 0.02);
    for (let i = 0; i < 16; i++) {
      const [x, y, z] = at((i + 0.8) / 16.6);
      b.add(tri, cs[i % 5], 0.6, mat(x, y, z, 0.12, yaw, 0));
    }
  });
}

/** Tufos de grama junto da pista, balançando com o vento no próprio shader. */
function createTufts(track: Track, count: number, moving: ((t: number) => void)[], plaza: { x: number; z: number }): THREE.Group {
  const pos: number[] = [];
  const nor: number[] = [];
  const tip: number[] = [];
  for (let k = 0; k < 4; k++) {
    const a = k * 1.7;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const lean = 0.13;
    const h = 0.34 + (k % 3) * 0.08;
    pos.push(-dx * 0.05 + dz * 0.05, 0, -dz * 0.05 + dx * 0.05, dx * 0.05 + dz * 0.05, 0, dz * 0.05 + dx * 0.05, dz * lean, h, -dx * lean);
    nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    tip.push(0, 0, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('tip', new THREE.Float32BufferAttribute(tip, 1));
  const time = { value: 0 };
  moving.push((t) => (time.value = t));
  const m = new THREE.MeshStandardMaterial({ color: '#7cc436', roughness: 0.9, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.time = time;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float tip;\nuniform float time;\nvarying float vTip;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTip = tip;
        vec2 where = instanceMatrix[3].xz;
        transformed.x += tip * 0.09 * sin(time * 1.9 + where.x * 0.35 + where.y * 0.22);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vTip;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.55 + 0.65 * vTip;')
      // lâmina vista por trás recebe a mesma luz do chão, sem virar uma mancha escura
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);');
  };
  const r = rng(909);
  const sectors = 16;
  const lists: THREE.Matrix4[][] = Array.from({ length: sectors }, () => []);
  for (let i = 0; i < count; i++) {
    const s = r() * track.length;
    const lat = (r() < 0.5 ? -1 : 1) * (7.1 + r() ** 1.6 * 11);
    const p = track.at(s, lat);
    if (Math.abs(lat) > 9 && Math.hypot(p.x - plaza.x, p.z - plaza.z) < 18) continue;
    const k = 0.8 + r() * 0.9;
    lists[Math.floor((s / track.length) * sectors) % sectors].push(mat(p.x, 0, p.z, 0, r() * 6.28, 0, k));
  }
  const group = new THREE.Group();
  for (const l of lists) {
    const mesh = new THREE.InstancedMesh(g, m, l.length);
    l.forEach((x, i) => mesh.setMatrixAt(i, x));
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  return group;
}
