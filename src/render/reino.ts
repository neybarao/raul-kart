// Cenário do Reino das Bolinhas: um salão de brincar com paredes listradas e teto de vidro em arcos. A pista passa por
// baixo do castelo de blocos; por dentro do circuito ficam as duas piscinas grandes e as torres de espuma.
import * as THREE from 'three';
import type { Track } from '../game/track';
import { Balls } from './balls';
import * as F from './foamProps';
import { Chunks, createSign, GATE_X, type World } from './scenery';
import { SUN } from './sky';
import { Builder, mat, rng, squircle, toyMaterial, tube } from './toy';
import { addCurbs, createRoad, noiseCanvas, surfaceTexture } from './trackMesh';

const CURB = 0.36;
/** Salão: centro, meias medidas, altura da parede e do teto acima dela. */
const HALL = { x: 112.7, z: 77.6, a: 125, b: 92, n: 3.2, wall: 21, rise: 25 };
/** Vão entre as varetas do teto. No chão o desenho é mais miúdo, como na ilustração. */
const PANE = 8;
const LANE_FENCE = 10.5;

const wallAt = (t: number, inset = 0): [number, number] => [
  HALL.x + squircle(Math.cos(t), HALL.n) * (HALL.a - inset),
  HALL.z + squircle(Math.sin(t), HALL.n) * (HALL.b - inset),
];
/** 0 no centro do salão, 1 na parede. */
const reach = (x: number, z: number) => (Math.abs((x - HALL.x) / HALL.a) ** HALL.n + Math.abs((z - HALL.z) / HALL.b) ** HALL.n) ** (1 / HALL.n);
const roofY = (x: number, z: number) => HALL.wall + HALL.rise * Math.sqrt(Math.max(0, 1 - reach(x, z) ** 2));

/** Desenho do teto projetado pelo sol: claro nos vidros, sombra nas varetas e nos arcos. */
const SKYLIGHT = {
  functions: /* glsl */ `
    float paneBar(float x, float w) { float d = abs(fract(x) - 0.5); return smoothstep(0.5 - w - 0.03, 0.5 - w + 0.03, d); }
    vec3 skylight(vec2 p, float cloud) {
      vec2 q = (p - vec2(${(HALL.x + (SUN.x / SUN.y) * 36).toFixed(2)}, ${(HALL.z + (SUN.z / SUN.y) * 36).toFixed(2)}));
      q += vec2(sin(q.y * 0.03), sin(q.x * 0.025)) * 3.0;
      float bar = max(paneBar(q.x / 4.6, 0.10), paneBar(q.y / 3.8, 0.11));
      float rib = max(paneBar(q.x / 42.0, 0.05), paneBar(q.y / 60.0, 0.035));
      float light = (1.0 - bar) * (1.0 - rib) * smoothstep(0.42, 0.50, cloud);
      return mix(vec3(0.80, 0.77, 0.82), vec3(1.75, 1.45, 1.22), light);
    }`,
  main: /* glsl */ `
    diffuseColor.rgb *= skylight(vXZ, texture2D(surf, vXZ * 0.0045 + 0.2).b);
    // borda amarela, encostada na zebra
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.50, 0.015), band(abs(lat), 5.5, 7.0));`,
};

export function createReino(track: Track, quality: 'high' | 'low'): World {
  const group = new THREE.Group();
  const chunks = new Chunks();
  const r = rng(55);
  const balls = new Balls();
  const moving: ((t: number, eye: THREE.Vector3) => void)[] = [(t) => balls.update(t)];
  const [poolA, poolB, foam] = track.data.landmarks;
  const ball = quality === 'high' ? 0.62 : 0.78;

  group.add(createFloor(), createWall(), createRoof(), createClouds());

  // dentro do salão a luz rebate em tudo: sem isto o lado de sombra da espuma fica pardo
  group.add(new THREE.HemisphereLight('#fff0dc', '#ffcfa6', 0.85));

  // ---------- pista ----------
  const road = createRoad(track, { color: '#6b5c64', dash: true, sand: 0, edge: [1.0, 0.5, 0.015], paint: SKYLIGHT });
  group.add(road.mesh);
  moving.push((t) => (road.time.value = t));
  addCurbs(
    chunks.put, track, [F.RED, F.CREAM],
    [[-0.52, 0.0], [-0.5, 0.24], [-0.36, 0.35], [0, 0.375], [0.36, 0.35], [0.5, 0.24], [0.52, -0.05]], 6.56, 3,
  );
  addRails(chunks, track);

  // o que já ocupa lugar
  const busy: [number, number, number][] = [];
  const free = (x: number, z: number, q: number) => busy.every(([a, b, c]) => (a - x) ** 2 + (b - z) ** 2 > (q + c) ** 2);
  const place = (x: number, z: number, ry: number, scale: number, radius: number, fn: (b: Builder) => void) => {
    busy.push([x, z, radius]);
    chunks.prop(x, z, ry, scale, fn);
  };
  /** Posição pela pista, de frente para quem passa. */
  const beside = (s: number, lat: number, scale: number, radius: number, fn: (b: Builder) => void, turn = 0) => {
    const p = track.at(s, lat);
    place(p.x, p.z, Math.atan2(p.tz * lat, -p.tx * lat) + turn, scale, radius, fn);
  };

  // ---------- piscinas ----------
  const pool = (x: number, z: number, rx: number, rz: number, ry = 0, size = ball) => {
    const h = 1.9;
    chunks.prop(x, z, ry, 1, (b) => {
      F.poolRim(b, rx, rz, h, [F.RED, F.CREAM, F.YELLOW]);
      // fundo escuro, para nenhum vão mostrar o chão
      b.add(new THREE.CylinderGeometry(1, 1, 0.1, 40), '#7a2a1c', 0.9, mat(0, 0.55, 0, 0, 0, 0, rx, 1, rz));
      b.add(new THREE.CylinderGeometry(1, 1.02, 0.24, 48), F.YELLOW, 0.6, mat(0, 0.1, 0, 0, 0, 0, rx + 1.5, 1, rz + 1.5));
    });
    balls.fill({ x, z, rx: rx - 0.3, rz: rz - 0.3, ry, level: 1.35, ball: size });
    busy.push([x, z, Math.max(rx, rz) + 1.5]);
  };
  pool(poolA.x, poolA.z, 28.5, 26);
  pool(poolB.x, poolB.z, 27, 25);

  // ---------- castelo, com a pista por baixo ----------
  {
    const s = 257;
    const p = track.at(s);
    place(p.x, p.z, Math.atan2(-p.tx, -p.tz), 1, 0, F.castle);
    for (const lat of [-28, -21, -14, 14, 21, 26]) {
      const q = track.at(s, lat);
      busy.push([q.x, q.z, 6]);
    }
  }

  // ---------- torres de espuma ----------
  place(foam.x, foam.z, Math.PI, 1.1, 8, F.towers);

  // ---------- portal da largada ----------
  {
    const p = track.at(4);
    const yaw = Math.atan2(-p.tx, -p.tz);
    chunks.prop(p.x, p.z, yaw, 1, addGate);
    const sign = createSign(track.data.name.toUpperCase());
    sign.position.set(p.x, 0, p.z);
    sign.rotation.y = yaw;
    group.add(sign);
    for (const lat of [-GATE_X, GATE_X]) {
      const q = track.at(4, lat);
      busy.push([q.x, q.z, 2.4]);
    }
  }

  // ---------- tubos de rede ----------
  const net = (from: number, to: number, lat: number) => {
    const n = 7;
    const pts = Array.from({ length: n }, (_, i) => {
      const p = track.at(from + ((to - from) * i) / (n - 1), lat);
      return new THREE.Vector3(p.x, i === 0 || i === n - 1 ? 2.4 : 8.6 + Math.sin(i * 2) * 0.5, p.z);
    });
    const path = new THREE.CatmullRomCurve3(pts);
    const mid = path.getPointAt(0.5);
    chunks.put(mid.x, mid.z, (b) => group.add(F.netTube(b, path, 2.2)));
    for (let i = 0; i <= 12; i++) {
      const p = path.getPointAt(i / 12);
      busy.push([p.x, p.z, 2.6]);
    }
  };
  net(276, 322, -25);
  net(28, 74, -25);
  net(396, 440, -27);

  // ---------- brinquedos grandes por fora ----------
  const slideAt = (s: number, lat: number, scale = 1.1) => {
    beside(s, lat, scale, 9, F.slide, 0.5); // a rampa vira um pouco para a pista
  };
  slideAt(94, -20);
  slideAt(212, -21);
  slideAt(352, -21);
  slideAt(466, -21);
  beside(20, -19, 1.1, 6, F.cubby);
  beside(116, -20, 1.1, 6, (b) => F.cubby(b, F.RED, F.BLUE, F.YELLOW));
  beside(158, -20, 1.15, 6, F.cubby);
  beside(234, -19, 1.1, 6, (b) => F.cubby(b, F.BLUE, F.RED, F.YELLOW));
  beside(330, -18, 1.0, 5, F.rainbow, 0.5);
  beside(380, -19, 1.1, 6, F.cubby);
  beside(446, -18, 1.0, 5, F.rainbow, -0.4);
  beside(140, -18, 1.0, 5, F.rainbow, 0.5);
  beside(492, -20, 1.1, 6, (b) => F.cubby(b, F.YELLOW, F.BLUE, F.RED));

  // piscinas menores, coladas na cerca
  for (const [s, lat, q] of [[176, -20, 7], [52, -17, 5], [298, -16.8, 4.6], [418, -17, 5]]) {
    const p = track.at(s, lat);
    pool(p.x, p.z, q + 1.5, q, Math.atan2(-p.tz, p.tx), ball * 0.9);
  }

  // ---------- pilhas de blocos, cúpulas e escadinhas ----------
  for (let s = 12, i = 0; s < track.length - 6; s += 8.5, i++) {
    for (const lat of i % 2 ? [-(14.6 + r() * 2)] : [14.2 + r() * 1.5, -(24 + r() * 5)]) {
      const p = track.at(s, lat);
      const k = 0.62 + r() * 0.3 + (lat < -20 ? 0.6 : 0);
      if (!free(p.x, p.z, 3.4 * k) || track.distance(p.x, p.z) < 13.2 || reach(p.x, p.z) > 0.93) continue;
      const kind = Math.floor(r() * 7);
      const turn = (r() - 0.5) * 0.7;
      if (kind < 4) beside(s, lat, k, 3.6 * k, (b) => F.pile(b, kind), turn);
      else if (kind === 4) beside(s, lat, k, 3.6 * k, (b) => { F.dome(b, 2.8, F.BLUE); F.dome(b, 2, F.YELLOW, 3.4, 0, 0.8); });
      else if (kind === 5) beside(s, lat, k, 4 * k, (b) => F.stairs(b, F.BLUE, r() < 0.5 ? F.GREEN : F.YELLOW), turn);
      else beside(s, lat, k, 3.6 * k, (b) => { F.dome(b, 2.6, F.GREEN); F.block(b, 3.2, 2.2, 3, F.YELLOW, -3.4, 0, 0.3, 0.2); });
    }
  }
  // fileira encostada na parede
  for (let i = 0; i < 46; i++) {
    const [x, z] = wallAt((i / 46) * Math.PI * 2, 9);
    if (!free(x, z, 6)) continue;
    const kind = i % 5;
    place(x, z, Math.atan2(HALL.x - x, HALL.z - z), 1.9, 7, (b) => (kind === 3 ? F.stairs(b) : kind === 4 ? F.cubby(b, F.BLUE, F.YELLOW, F.RED) : F.pile(b, kind)));
  }

  // bolinhas que escaparam para o chão, longe da pista
  const loose: number[][] = [];
  for (let i = 0; i < 400 && loose.length < 90; i++) {
    const p = track.at(r() * track.length, (r() < 0.6 ? -1 : 1) * (12 + r() * 9));
    if (track.distance(p.x, p.z) < 11.6 || !free(p.x, p.z, 0.8)) continue;
    loose.push([p.x, 0.5, p.z, 0.5]);
  }
  balls.add(loose);

  group.add(balls.group);
  chunks.addTo(group);
  return {
    group,
    curb: CURB,
    haze: { color: '#f2dccb', near: 120, far: 620 },
    update: (t, eye) => moving.forEach((fn) => fn(t, eye)),
  };
}

/** Cerca de postes vermelhos gordinhos com barra creme, sobre um cordão amarelo. */
function addRails(chunks: Chunks, track: Track): void {
  addCurbs(chunks.put, track, [F.YELLOW], [[-0.62, 0], [-0.55, 0.16], [0, 0.22], [0.55, 0.16], [0.62, 0]], LANE_FENCE, 5);
  const n = Math.round(track.length / 5.2);
  const step = track.length / n;
  for (const lat of [-LANE_FENCE, LANE_FENCE])
    for (let i = 0; i < n; i++) {
      const a = track.at(i * step, lat);
      const m = track.at((i + 0.5) * step, lat);
      const c = track.at((i + 1) * step, lat);
      chunks.put(a.x, a.z, (b) => {
        F.block(b, 0.95, 1.5, 0.95, F.RED, a.x, 0.05, a.z, Math.atan2(a.tx, a.tz), 0.32);
        b.add(tube([[a.x, 1.02, a.z], [m.x, 1.02, m.z], [c.x, 1.02, c.z]], 0.2, 4, 8), F.CREAM, 0.5);
      });
    }
}

function addGate(b: Builder): void {
  for (const s of [-1, 1]) {
    b.at(mat(s * GATE_X, 0, 0), () => {
      F.block(b, 3, 2.6, 3, F.BLUE);
      F.block(b, 2.6, 2.4, 2.6, F.YELLOW, 0, 2.6, 0, 0.1);
      F.drum(b, 1.15, 2.6, F.RED, 0, 5, 0);
      F.roof(b, 3.4, 2, 3.4, s < 0 ? F.GREEN : F.BLUE, 0, 12.4, 0);
      F.block(b, 2.6, 2.6, 2.4, F.YELLOW, 0, 7.5, 0);
      F.drum(b, 1.1, 2.4, F.CREAM, 0, 10.1, 0);
    });
  }
  F.block(b, 2 * GATE_X - 2.4, 1.6, 1.5, F.RED, 0, 8, 0);
  F.block(b, 9.4, 3.5, 1.2, F.RED, 0, 7.55, 0.25);
  F.block(b, 8.5, 2.9, 0.5, F.YELLOW, 0, 7.85, 0.65);
  F.star(b, 1.2, 0, 12.1, 0.2);
  F.star(b, 1.2, 0, 12.1, -0.2, Math.PI);
}

/** Piso liso lilás, com a luz do teto desenhada. */
function createFloor(): THREE.Mesh {
  const surf = surfaceTexture(256, noiseCanvas(256, [96, 48, 24, 8], 3), 1.3);
  const m = new THREE.MeshStandardMaterial({ color: '#8f87b8', roughness: 0.34 });
  m.userData.textures = [surf];
  m.onBeforeCompile = (s) => {
    s.uniforms.surf = { value: surf };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vXZ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvXZ = position.xz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vXZ;\nuniform sampler2D surf;\n${SKYLIGHT.functions}`)
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        diffuseColor.rgb *= skylight(vXZ, texture2D(surf, vXZ * 0.0045 + 0.2).b) * (0.94 + 0.12 * texture2D(surf, vXZ * 0.05).b);
        // emendas do tatame
        vec2 seam = abs(fract(vXZ / 6.0) - 0.5) * 6.0;
        vec2 w = fwidth(vXZ) + 0.02;
        diffuseColor.rgb *= 1.0 - 0.14 * max(smoothstep(3.0 - 0.05 - w.x, 3.0, seam.x) , smoothstep(3.0 - 0.05 - w.y, 3.0, seam.y));`,
      );
  };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2 * HALL.a + 4, 2 * HALL.b + 4).rotateX(-Math.PI / 2).translate(HALL.x, 0, HALL.z), m);
  mesh.receiveShadow = true;
  return mesh;
}

/** Pontos do contorno do salão, igualmente espaçados. */
function outline(count: number): [number, number][] {
  const fine = Array.from({ length: 2001 }, (_, i) => wallAt((i / 2000) * Math.PI * 2));
  const acc = [0];
  for (let i = 1; i < fine.length; i++) acc.push(acc[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]));
  let k = 0;
  return Array.from({ length: count + 1 }, (_, i) => {
    const d = (i / count) * acc[2000];
    while (k < 1999 && acc[k + 1] < d) k++;
    const t = (d - acc[k]) / (acc[k + 1] - acc[k] || 1);
    return [fine[k][0] + (fine[k + 1][0] - fine[k][0]) * t, fine[k][1] + (fine[k + 1][1] - fine[k][1]) * t];
  });
}

/** Parede de gomos verticais vermelhos e creme, com a viga laranja em cima. */
function createWall(): THREE.Group {
  const group = new THREE.Group();
  const SUB = 4;
  const n = 2 * Math.round(700 / 5.2 / 2);
  const line = outline(n * SUB);
  const ys = [0, 2.5, 8, HALL.wall];
  const colors = [new THREE.Color('#c8201d'), new THREE.Color('#ffdcb4')];
  const sectors = 8;
  for (let q = 0; q < sectors; q++) {
    const pos: number[] = [];
    const nor: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    for (let i = Math.floor((q * n) / sectors); i < Math.floor(((q + 1) * n) / sectors); i++) {
      const base = pos.length / 3;
      const c = colors[i % 2];
      for (let k = 0; k <= SUB; k++) {
        const j = i * SUB + k;
        const p = line[j];
        const a = line[(j + n * SUB - 1) % (n * SUB)];
        const b = line[(j + 1) % (n * SUB)];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const [tx, tz] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
        const t = (k / SUB) * 2 - 1;
        const puff = 0.35 * (1 - t * t);
        for (const y of ys) {
          pos.push(p[0] - tz * puff, y, p[1] + tx * puff);
          // normal para dentro, inclinada nas emendas para o gomo parecer cheio
          nor.push(-tz + tx * t * 0.42, 0, tx + tz * t * 0.42);
          const shade = (y ? 1 : 0.72) * (Math.abs(t) === 1 ? 0.82 : 1);
          col.push(c.r * shade, c.g * shade, c.b * shade);
        }
      }
      for (let k = 0; k < SUB; k++)
        for (let y = 0; y < ys.length - 1; y++) {
          const a = base + k * ys.length + y;
          const b = a + ys.length;
          idx.push(a, b, a + 1, b, b + 1, a + 1);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('aRough', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3).fill(0.7), 1));
    g.setIndex(idx);
    group.add(new THREE.Mesh(g, toyMaterial()));
  }
  return group;
}

/** Vigas laranja, varetas claras e um véu de vidro. */
function createRoof(): THREE.Group {
  const group = new THREE.Group();
  const beams = new Builder();
  const bars = new Builder();
  const orange = '#f0780c';
  const ring = outline(96).slice(0, -1).map(([x, z]) => [x, HALL.wall, z] as [number, number, number]);
  beams.add(tube(ring, 1.35, 192, 8, true), orange, 0.55);
  beams.add(tube(ring.map(([x, y, z]) => [x, y - 1.9, z]), 0.55, 192, 6, true), '#ffb514', 0.55);

  /** Curva do teto por cima de uma reta do piso, de parede a parede. */
  const over = (along: 'x' | 'z', v: number, seg: number): [number, number, number][] => {
    const [c, half, o, side] = along === 'x' ? [HALL.x, HALL.a, HALL.z, HALL.b] : [HALL.z, HALL.b, HALL.x, HALL.a];
    const f = Math.abs((v - o) / side);
    if (f >= 0.985) return [];
    const w = half * (1 - f ** HALL.n) ** (1 / HALL.n);
    return Array.from({ length: seg + 1 }, (_, i) => {
      const u = c - Math.cos((i / seg) * Math.PI) * w;
      return along === 'x' ? [u, roofY(u, v), v] : [v, roofY(v, u), u];
    });
  };
  const rib = (along: 'x' | 'z', v: number, k: number) => {
    const pts = over(along, v, 22);
    beams.add(tube(pts, k, 44, 8), orange, 0.55);
    for (const [x, , z] of [pts[0], pts[pts.length - 1]]) beams.add(new THREE.CylinderGeometry(k, k * 1.1, HALL.wall, 10), orange, 0.55, mat(x, HALL.wall / 2, z));
  };
  for (const d of [-84, -42, 0, 42, 84]) rib('z', HALL.x + d, 1.6);
  for (const d of [-60, 0, 60]) rib('x', HALL.z + d * 0.75, 1.4);
  for (let x = HALL.x - 120; x <= HALL.x + 120; x += PANE) {
    const pts = over('z', x, 16);
    if (pts.length) bars.add(tube(pts, 0.24, 26, 4), '#cfc8dc', 0.5);
  }
  for (let z = HALL.z - 88; z <= HALL.z + 88; z += PANE) {
    const pts = over('x', z, 16);
    if (pts.length) bars.add(tube(pts, 0.24, 32, 4), '#cfc8dc', 0.5);
  }
  for (const b of [beams, bars]) {
    const m = b.mesh(false);
    m.receiveShadow = false;
    group.add(m);
  }
  return group;
}

/** Nuvens altas, vistas pelo vidro. */
function createClouds(): THREE.Mesh {
  const r = rng(8);
  const b = new Builder();
  const puff = new THREE.IcosahedronGeometry(1, 3);
  const paint = (_p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color) => out.setRGB(0.8, 0.92, 1.1).lerp(new THREE.Color(1.9, 1.9, 1.9), THREE.MathUtils.smoothstep(n.y, -0.7, 0.5));
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4;
    const up = 0.5 + (i % 4) * 0.17;
    const s = 7 + r() * 6;
    b.at(mat(HALL.x + Math.cos(a) * Math.cos(up) * 330, Math.sin(up) * 330, HALL.z + Math.sin(a) * Math.cos(up) * 330, 0, -a + Math.PI / 2, 0, s), () => {
      for (let k = 0; k < 5; k++) {
        const t = k / 4 - 0.5;
        const h = 0.55 + 0.6 * Math.cos(t * 2.6) * (0.75 + r() * 0.4);
        b.add(puff, paint, 1, mat(t * 3.6, h * 0.35, 0, 0, 0, 0, h * 0.95, h * 0.85, h * 0.7));
      }
    });
  }
  const g = b.build();
  g.deleteAttribute('aRough');
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
}
