// Cenário da Praia dos Coqueiros. O miolo do circuito é a enseada (areia, mar, coqueiral e farol), sempre à
// direita de quem dirige, como na ilustração; por fora ficam as barracas e os morros e, ao norte, o mar aberto.
import * as THREE from 'three';
import type { Track } from '../game/track';
import * as B from './beachProps';
import * as P from './props';
import { addBunting, Chunks, createSign, GATE_X, scatter, smooth, type World } from './scenery';
import { Builder, extrude, mat, rng, softEdges, starShape, toyMaterial, tube } from './toy';
import { addCurbs, createRoad, noiseCanvas, surfaceTexture } from './trackMesh';
import { REFLECTED, Water } from './water';

const X0 = -130;
const Z0 = -130;
const SIZE = 480;
const SEA = -0.42;
const CURB = 0.36;

/** Distância até a pista com sinal (positiva por dentro), guardada em grade: consultar a pista toda hora é caro. */
function signedDistance(track: Track): (x: number, z: number) => number {
  const cell = 2.5;
  const n = SIZE / cell + 1;
  const grid = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = X0 + i * cell;
      const z = Z0 + j * cell;
      grid[i + j * n] = track.distance(x, z) * (track.project(x, z).lat > 0 ? 1 : -1);
    }
  return (x, z) => {
    const fx = Math.min(n - 1.001, Math.max(0, (x - X0) / cell));
    const fz = Math.min(n - 1.001, Math.max(0, (z - Z0) / cell));
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const a = grid[i + j * n] + (grid[i + 1 + j * n] - grid[i + j * n]) * (fx - i);
    const b = grid[i + (j + 1) * n] + (grid[i + 1 + (j + 1) * n] - grid[i + (j + 1) * n]) * (fx - i);
    return a + (b - a) * (fz - j);
  };
}

export function createPraia(track: Track, quality: 'high' | 'low'): World {
  const group = new THREE.Group();
  const r = rng(202);
  const chunks = new Chunks();
  const blooms = new Chunks();
  const moving: ((t: number, eye: THREE.Vector3) => void)[] = [];
  const high = quality === 'high';
  const [, grove, light] = track.data.landmarks;

  // ---------- terreno ----------
  const field = signedDistance(track);
  const wobble = (x: number, z: number) => 1.6 * Math.sin(x * 0.11 + 1) * Math.cos(z * 0.13) + 0.9 * Math.sin(x * 0.23 - z * 0.19);
  /** metros de terra firme até o mar aberto; negativo já é mar */
  const inland = (x: number, z: number) => z - 7 - 3 * Math.sin(x * 0.05) + 48 * (smooth(20, -60, x) + smooth(212, 290, x)) + wobble(x, z);
  const height = (x: number, z: number): number => {
    const sd = field(x, z);
    const d = Math.abs(sd);
    if (sd > 0) {
      const w = d + wobble(x, z);
      let h = -0.5 * smooth(13, 22, w) - 2.9 * smooth(20, 37, w);
      const island = Math.hypot(x - grove.x, z - grove.z) + wobble(x, z) * 0.7;
      h = Math.max(h, 1.0 - 4 * smooth(2, 22, island));
      const cape = Math.hypot(x - light.x, z - light.z) + wobble(x, z) * 0.5;
      return Math.max(h, 5.2 - 8.6 * smooth(3, 18.5, cape));
    }
    const c = inland(x, z);
    const bumps = 0.62 + 0.38 * Math.sin(x * 0.036 + 0.7) * Math.cos(z * 0.043) + 0.22 * Math.sin(x * 0.075 - z * 0.05);
    return smooth(24, 95, d) * 17 * bumps * smooth(4, 60, c) - 0.5 * smooth(11, 0, c) - 5 * smooth(1, -38, c);
  };
  /** 1 = grama, 0 = areia */
  const grassy = (x: number, z: number): number => {
    const sd = field(x, z);
    if (sd > 0) return Math.max(smooth(12, 8, Math.hypot(x - light.x, z - light.z)), smooth(8.5, 5, Math.hypot(x - grove.x, z - grove.z)));
    return smooth(19, 27, inland(x, z));
  };

  // pedras: a água precisa saber onde estão para fazer espuma em volta
  const rocks: { x: number; z: number; k: number; y: number }[] = [];
  const rock = (x: number, z: number, k: number, sink = 0.25) => rocks.push({ x, z, k, y: height(x, z) + k * (0.55 - sink) });
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    const q = 11.6 + r() * 3.6;
    rock(light.x + Math.cos(a) * q, light.z + Math.sin(a) * q, 1.2 + r() * 1.6);
  }
  for (const [x, z] of [[118, 91], [136, 88], [114, 70], [60, 62], [92, 53], [142, 52], [58, 92], [98, 97]] as const)
    for (let i = 0; i < 3; i++) rock(x + (r() - 0.5) * 5, z + (r() - 0.5) * 4, 0.7 + r() * 1.1);
  for (let i = 0; i < 16; i++) {
    const x = 20 + r() * 200;
    rock(x, 2 + r() * 5 - 40 * smooth(20, -60, x), 0.9 + r() * 1.9);
  }

  const T = high ? 640 : 384;
  const data = new Uint16Array(T * T * 4);
  const half = THREE.DataUtils.toHalfFloat;
  const one = half(1);
  const wet = new Float32Array(T * T);
  for (const q of rocks) {
    const reach = q.k + 1.3;
    const i0 = Math.floor(((q.x - reach - X0) / SIZE) * T);
    const j0 = Math.floor(((q.z - reach - Z0) / SIZE) * T);
    const span = Math.ceil(((reach * 2) / SIZE) * T) + 1;
    for (let j = j0; j <= j0 + span; j++)
      for (let i = i0; i <= i0 + span; i++) {
        const d = Math.hypot(((i + 0.5) / T) * SIZE + X0 - q.x, ((j + 0.5) / T) * SIZE + Z0 - q.z);
        wet[i + j * T] = Math.max(wet[i + j * T], 1 - smooth(q.k * 0.75, reach, d));
      }
  }
  for (let j = 0; j < T; j++)
    for (let i = 0; i < T; i++) {
      const x = ((i + 0.5) / T) * SIZE + X0;
      const z = ((j + 0.5) / T) * SIZE + Z0;
      const o = (i + j * T) * 4;
      data[o] = half(height(x, z));
      data[o + 1] = half(grassy(x, z));
      data[o + 2] = half(wet[i + j * T]);
      data[o + 3] = one;
    }
  const ground = new THREE.DataTexture(data, T, T, THREE.RGBAFormat, THREE.HalfFloatType);
  ground.magFilter = ground.minFilter = THREE.LinearFilter;
  ground.needsUpdate = true;
  group.add(createGround(height, ground));

  const water = new Water(ground, X0, Z0, SIZE, SEA, high);
  group.add(water.mesh);
  moving.push((t) => water.update(t));

  // ---------- pista ----------
  const road = createRoad(track, { color: '#d8b298', dash: false, sand: 0.75 });
  group.add(road.mesh);
  moving.push((t) => (road.time.value = t));
  addCurbs(
    chunks.put, track, [B.SUNNY, B.SEA_BLUE, B.SHELL],
    [[-0.52, 0.0], [-0.5, 0.24], [-0.36, 0.35], [0, 0.375], [0.36, 0.35], [0.5, 0.24], [0.52, -0.05]], 6.56, 3,
  );
  {
    const n = Math.round(track.length / 5);
    const step = track.length / n;
    for (const [lat, h] of [[-10.5, 1.15], [10.5, 0.85]])
      for (let i = 0; i < n; i++) {
        const a = track.at(i * step, lat);
        const c = track.at((i + 1) * step, lat);
        chunks.put(a.x, a.z, (b) => B.ropeFence(b, a.x, a.z, c.x, c.z, h));
      }
  }

  const busy: [number, number, number][] = rocks.map((q) => [q.x, q.z, q.k]);
  const free = (x: number, z: number, rad: number) => busy.every(([a, b, q]) => (a - x) ** 2 + (b - z) ** 2 > (q + rad) ** 2);
  const beside = (s: number, lat: number, scale: number, radius: number, fn: (b: Builder) => void, turn = 0) => {
    const p = track.at(s, lat);
    busy.push([p.x, p.z, radius]);
    chunks.prop(p.x, p.z, Math.atan2(p.tz * lat, -p.tx * lat) + turn, scale, fn, height(p.x, p.z));
  };

  // ---------- barracas, do lado de fora ----------
  const shop = (s: number, kind: 'kiosk' | 'yellow' | 'blue', lat = -15.6) => {
    beside(s, lat, 1.3, 4.6, (b) => B.hut(b, kind), -0.16);
    if (kind === 'yellow') beside(s - 3.6, lat + 2.9, 1.25, 0.9, (b) => B.surfboard(b, B.SUNNY, B.SEA_BLUE), -0.2);
    else beside(s - 3.9, lat + 2.4, 1.1, 0.9, B.pottedPlant);
  };
  shop(20, 'kiosk');
  shop(35, 'yellow', -16.4);
  shop(48, 'blue', -16);
  shop(98, 'yellow');
  shop(112, 'kiosk');
  shop(338, 'blue');
  shop(352, 'kiosk');
  shop(388, 'yellow');
  shop(402, 'kiosk');
  shop(417, 'blue', -16.4);
  for (const s of [172, 236]) beside(s, -15.8, 1.25, 4.4, (b) => B.hut(b, 'kiosk'), -0.16);

  // ---------- areia da enseada ----------
  const colors: [string, string][] = [[B.SUNNY, '#fff8ea'], [B.SEA_BLUE, '#fff8ea']];
  const parasol = (s: number, lat: number, k: number) => {
    const [a, c] = colors[k % 2];
    beside(s, lat, 1.2, 1.6, (b) => B.umbrella(b, a, c));
    // a cadeira olha para o mar
    beside(s - 3.0, lat + Math.sign(lat) * 0.6, 1.25, 1.3, (b) => B.lounger(b, a), Math.PI + 0.5);
  };
  [10, 21, 33, 45, 66, 88, 104, 124, 150, 176, 204, 228, 256, 284, 306, 350, 366, 384, 400, 416, 428].forEach((s, i) => parasol(s, 14 + (i % 3) * 1.1, i));
  [158, 188, 206, 222, 252, 268].forEach((s, i) => parasol(s, -(14 + (i % 2) * 1.8), i + 1));
  const ball = (b: Builder) => P.beachBall(b, 0.75, ['#fff6ea', B.SUNNY, B.SEA_BLUE, '#fff6ea', B.SUNNY, B.SEA_BLUE]);
  for (const s of [15.5, 78, 136, 214, 296, 375, 408]) if (free(track.at(s, 12.8).x, track.at(s, 12.8).z, 0.8)) beside(s, 12.8, 1.15, 0.9, ball);
  for (const s of [26.5, 96, 166, 246, 318, 392, 434]) {
    beside(s, 13.6, 1.15, 1.7, B.sandCastle);
    beside(s + 2.6, 13.1, 1.2, 0.8, B.bucket);
  }
  for (let i = 0; i < 34; i++) {
    const p = track.at(r() * track.length, 11.6 + r() * 6);
    if (!free(p.x, p.z, 0.7)) continue;
    busy.push([p.x, p.z, 0.6]);
    chunks.prop(p.x, p.z, r() * 6, 1 + r() * 0.4, B.starfish, height(p.x, p.z));
  }

  // ---------- farol ----------
  {
    const b = new Builder();
    b.at(mat(light.x, height(light.x, light.z) - 0.35, light.z, 0, 2.6, 0, 1.12), () => B.lighthouse(b));
    const m = b.mesh();
    m.layers.enable(REFLECTED);
    group.add(m);
    busy.push([light.x, light.z, 3.4]);
  }

  // ---------- portal da largada ----------
  {
    const p = track.at(4);
    const yaw = Math.atan2(-p.tx, -p.tz);
    chunks.prop(p.x, p.z, yaw, 1, addBeachGate);
    const sign = createSign(track.data.name.toUpperCase(), '#fff6e2', '#1f4f96');
    sign.position.set(p.x, 0, p.z);
    sign.rotation.y = yaw;
    group.add(sign);
    for (const lat of [-GATE_X, GATE_X]) {
      const q = track.at(4, lat);
      busy.push([q.x, q.z, 2]);
    }
  }
  for (const s of [142, 262, 312]) addBunting(chunks, track, s, [B.SUNNY, B.SEA_BLUE, '#fff6ea', P.RED]);

  // ---------- pedras ----------
  const near = rocks.map((q) => mat(q.x, q.y - q.k * 0.3, q.z, 0, r() * 6.28, 0, q.k * (0.95 + r() * 0.25), q.k * 0.95, q.k));
  for (let i = 0; i < 26; i++) {
    const p = track.at(r() * track.length, -(12.4 + r() * 5));
    const k = 0.5 + r() * 0.75;
    if (!free(p.x, p.z, k + 0.2)) continue;
    busy.push([p.x, p.z, k]);
    near.push(mat(p.x, height(p.x, p.z) + k * 0.25, p.z, 0, r() * 6.28, 0, k * 1.15, k, k));
  }
  for (const seed of [1, 4]) {
    scatter(group, (b) => B.boulder(b, seed), near.filter((_, i) => (i % 2 ? 1 : 4) === seed), true);
  }

  // ---------- coqueiros ----------
  const palms: THREE.Matrix4[] = [];
  const plant = (x: number, z: number, ry: number, k: number) => {
    busy.push([x, z, 1.1]);
    palms.push(mat(x, height(x, z) - 0.1, z, 0, ry, 0, k, k * (0.94 + r() * 0.16), k));
  };
  /** Coqueiro na beira, inclinado para a pista. */
  const leaning = (s: number, lat: number, k: number) => {
    const p = track.at(s, lat);
    if (free(p.x, p.z, 1.1)) plant(p.x, p.z, Math.atan2(p.tz * lat, -p.tx * lat) + (r() - 0.5) * 0.9, k);
  };
  for (const s of [13, 27.5, 41.5, 55, 63, 74, 86, 105, 119, 130, 146, 161, 180, 196, 213, 229, 245, 259, 276, 291, 304, 317, 329, 345, 360, 371, 381, 395, 410, 424]) leaning(s, -(12.6 + r() * 1.3), 1.0 + r() * 0.32);
  for (const s of [56, 98, 142, 193, 239, 275, 327, 358, 398]) leaning(s, 12.8 + r(), 0.95 + r() * 0.25);
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4;
    const q = 1.8 + i * 0.85;
    const [x, z] = [grove.x + Math.cos(a) * q, grove.z + Math.sin(a) * q * 0.8];
    plant(x, z, Math.PI / 2 - a, 0.95 + r() * 0.5);
  }
  for (const a of [0.6, 2.3, 3.9, 5.2]) plant(light.x + Math.cos(a) * 7.2, light.z + Math.sin(a) * 7.2, Math.PI / 2 - a, 0.8 + r() * 0.2);
  for (let i = 0, n = 0; i < 900 && n < (high ? 96 : 60); i++) {
    const x = X0 + 40 + r() * (SIZE - 100);
    const z = Z0 + 60 + r() * (SIZE - 130);
    const sd = field(x, z);
    if (sd > -19 || sd < -120 || inland(x, z) < 9 || !free(x, z, 3)) continue;
    n++;
    plant(x, z, r() * 6.28, 1 + r() * 0.5);
  }
  scatterLod(group, (b) => B.palm(b, 'near'), (b) => B.palm(b, 'far'), palms, 32, high ? 44 : 28, moving, true);

  // ---------- folhagens, flores e moitas ----------
  const spin = (x: number, z: number, k: number) => mat(x, height(x, z) - 0.04, z, 0, r() * 6.28, 0, k, k * (0.9 + r() * 0.25), k);
  const leaves: THREE.Matrix4[] = [];
  const big: THREE.Matrix4[] = [];
  const shrubs: THREE.Matrix4[] = [];
  const petals = ['#e23a26', '#ffbe14', '#e23a26', '#f2622e'];
  for (let i = 0, n = 0; i < 900 && n < (high ? 210 : 110); i++) {
    const s = r() * track.length;
    const lat = -(11.7 + r() ** 1.4 * 9);
    const p = track.at(s, lat);
    if (grassy(p.x, p.z) < 0.5 || !free(p.x, p.z, 0.75)) continue;
    n++;
    busy.push([p.x, p.z, 0.65]);
    if (n % 9 === 0) big.push(spin(p.x, p.z, 0.75 + r() * 0.35));
    else leaves.push(spin(p.x, p.z, 0.8 + r() * 0.6));
    if (n % 2) {
      const c = Math.floor(r() * 4);
      const y = height(p.x, p.z);
      blooms.prop(p.x, p.z, Math.atan2(p.tz * lat, -p.tx * lat), 1.25, (b) => {
        for (let k = 0; k < 3; k++) b.at(mat((k - 1) * 0.62 + (r() - 0.5) * 0.3, 0.05, 0.45 + r() * 0.35, 0, (r() - 0.5) * 1.2, 0, 0.85 + r() * 0.4), () => B.hibiscus(b, petals[(c + (k === 1 ? 1 : 0)) % 4]));
      }, y);
    }
  }
  // tufos na areia e nas duas ilhas
  for (let i = 0; i < 60; i++) {
    const p = track.at(r() * track.length, (r() < 0.7 ? 1 : -1) * (11.7 + r() * 5));
    if (free(p.x, p.z, 0.7)) leaves.push(spin(p.x, p.z, 0.55 + r() * 0.35));
  }
  for (const [c, reach, count] of [[light, 10, 26], [grove, 7, 16]] as const)
    for (let i = 0; i < count; i++) {
      const a = r() * 6.28;
      const q = 2.6 + r() * (reach - 2.6);
      const [x, z] = [c.x + Math.cos(a) * q, c.z + Math.sin(a) * q];
      if (free(x, z, 0.3)) (i % 3 ? leaves : shrubs).push(spin(x, z, i % 3 ? 1.1 + r() * 0.6 : 1.2 + r() * 0.6));
    }
  for (let i = 0; i < 1600 && shrubs.length < (high ? 330 : 190); i++) {
    const s = r() * track.length;
    const p = track.at(s, -(19 + r() ** 1.3 * 75));
    const sd = field(p.x, p.z);
    if (sd > -18 || grassy(p.x, p.z) < 0.8 || !free(p.x, p.z, 0.8)) continue;
    const k = 1.5 + Math.min(1, -sd / 70) * 3.2 * r() + r() * 0.8;
    busy.push([p.x, p.z, k * 0.45]);
    shrubs.push(spin(p.x, p.z, k));
  }
  scatterLod(group, B.leafy, B.leafyFar, leaves, 32, high ? 26 : 16, moving, false);
  scatterLod(group, B.monstera, B.leafyFar, big, 60, high ? 50 : 30, moving, true);
  scatter(group, B.shrub, shrubs, false);

  // ---------- veleiros no mar aberto ----------
  ([[70, -62, B.SUNNY], [168, -84, P.RED], [250, -58, B.SEA_BLUE]] as const).forEach(([x, z, c], i) => {
    const b = new Builder();
    B.sailboat(b, c);
    const m = b.mesh(false);
    m.scale.setScalar(1.7);
    group.add(m);
    moving.push((t) => {
      m.position.set(x + Math.sin(t * 0.06 + i * 2) * 14, SEA + 0.1 + Math.sin(t * 0.9 + i) * 0.14, z + Math.cos(t * 0.05 + i) * 5);
      m.rotation.set(0, Math.PI / 2 + Math.cos(t * 0.06 + i * 2) * 0.35, Math.sin(t * 0.8 + i) * 0.05);
    });
  });

  chunks.addTo(group);
  blooms.addTo(group, false);
  return {
    group,
    curb: CURB,
    update: (t, eye) => moving.forEach((fn) => fn(t, eye)),
    reflect: (renderer, scene, camera) => water.reflect(renderer, scene, camera),
    lighten: () => water.dropReflection(),
    dispose: () => water.dispose(),
  };
}

/** Terreno com areia e grama no mesmo material. A malha é fina perto da pista e larga ao longe. */
function createGround(height: (x: number, z: number) => number, ground: THREE.Texture): THREE.Group {
  const axis = (a: number, b: number) => {
    const out: number[] = [];
    for (let v = X0; v < a; v += 10) out.push(v);
    for (let v = a; v < b; v += 2) out.push(v);
    for (let v = b; v <= X0 + SIZE; v += 10) out.push(v);
    return out;
  };
  const xs = axis(0, 230);
  const zs = axis(-10, 150);
  const w = xs.length;
  const pos = new Float32Array(w * zs.length * 3);
  zs.forEach((z, j) => xs.forEach((x, i) => pos.set([x, height(x, z), z], (i + j * w) * 3)));
  const full = new THREE.BufferGeometry();
  full.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const faces = (i0: number, i1: number, j0: number, j1: number) => {
    const idx: number[] = [];
    for (let j = j0; j < j1; j++)
      for (let i = i0; i < i1; i++) {
        const a = i + j * w;
        // o fundo do mar que ninguém vê fica de fora
        if (Math.max(pos[a * 3 + 1], pos[(a + 1) * 3 + 1], pos[(a + w) * 3 + 1], pos[(a + w + 1) * 3 + 1]) < -3.2) continue;
        idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
      }
    return idx;
  };
  full.setIndex(faces(0, w - 1, 0, zs.length - 1));
  full.computeVertexNormals();

  const surf = surfaceTexture(256, noiseCanvas(256, [96, 48, 24, 8], 3), 1.3);
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 });
  m.userData.textures = [surf];
  m.onBeforeCompile = (s) => {
    s.uniforms.surf = { value: surf };
    s.uniforms.ground = { value: ground };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSpot;\nuniform sampler2D surf;\nuniform sampler2D ground;\nfloat wetSand = 0.0;')
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        vec2 at = vSpot.xz;
        vec3 fine = texture2D(surf, at * 0.23).rgb;
        float mid = texture2D(surf, at * 0.031).b;
        float wide = texture2D(surf, at * 0.0063 + 0.37).b;
        float mask = texture2D(ground, (at - vec2(${X0.toFixed(1)}, ${Z0.toFixed(1)})) / ${SIZE.toFixed(1)}).g;
        float turf = smoothstep(0.46, 0.54, mask + (fine.b - 0.5) * 0.35 + (mid - 0.5) * 0.5 * step(0.01, mask) * step(mask, 0.99));
        vec3 lawn = vec3(0.16, 0.40, 0.035);
        lawn = mix(lawn * vec3(0.72, 0.86, 0.7), lawn * vec3(1.3, 1.12, 0.9), smoothstep(0.35, 0.65, wide * 0.6 + mid * 0.4));
        lawn *= 0.74 + 0.5 * fine.b;
        // areia com ondulações do vento, mais escura onde a água acabou de passar
        float ripple = sin(at.x * 1.1 + at.y * 2.3 + mid * 16.0);
        vec3 beach = vec3(0.90, 0.66, 0.36) * (0.86 + 0.18 * fine.b + 0.10 * (wide - 0.5) + 0.018 * ripple);
        wetSand = smoothstep(${(SEA + 0.17).toFixed(2)}, ${(SEA + 0.02).toFixed(2)}, vSpot.y + (mid - 0.5) * 0.10);
        beach = mix(beach, vec3(0.62, 0.41, 0.20), wetSand * 0.8);
        diffuseColor.rgb = mix(beach, lawn, turf);`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.95, 0.35, wetSand * (1.0 - turf));')
      .replace('#include <normal_fragment_maps>', 'vec2 bump = (fine.rg - 0.5) * mix(0.35, 0.9, turf) * (1.0 - wetSand * 0.8);\nnormal = normalize(normal + (viewMatrix * vec4(bump.x, 0.0, bump.y, 0.0)).xyz);');
    softEdges(s, 0.16);
  };
  const out = new THREE.Group();
  const cols = 5;
  const rows = 4;
  for (let q = 0; q < rows; q++)
    for (let p = 0; p < cols; p++) {
      const idx = faces(Math.floor((p * (w - 1)) / cols), Math.floor(((p + 1) * (w - 1)) / cols), Math.floor((q * (zs.length - 1)) / rows), Math.floor(((q + 1) * (zs.length - 1)) / rows));
      if (!idx.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', full.getAttribute('position'));
      g.setAttribute('normal', full.getAttribute('normal'));
      g.setIndex(idx);
      const bounds = new THREE.Box3();
      const v = new THREE.Vector3();
      for (const i of idx) bounds.expandByPoint(v.fromArray(pos, i * 3));
      g.boundingBox = bounds;
      g.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());
      const mesh = new THREE.Mesh(g, m);
      mesh.receiveShadow = true;
      mesh.layers.enable(REFLECTED);
      out.add(mesh);
    }
  return out;
}

/** Plantas em série, agrupadas por região: de perto a versão detalhada, de longe a simples. */
function scatterLod(
  group: THREE.Group, nearMake: (b: Builder) => void, farMake: (b: Builder) => void, list: THREE.Matrix4[], cell: number, reach: number,
  moving: ((t: number, eye: THREE.Vector3) => void)[], tall: boolean,
): void {
  const [near, far] = [nearMake, farMake].map((make) => {
    const b = new Builder();
    make(b);
    return b.build();
  });
  const cells = new Map<string, THREE.Matrix4[]>();
  for (const m of list) {
    const k = `${Math.floor(m.elements[12] / cell)},${Math.floor(m.elements[14] / cell)}`;
    cells.set(k, [...(cells.get(k) ?? []), m]);
  }
  const r = rng(list.length + 5);
  const tint = new THREE.Color();
  for (const ms of cells.values()) {
    const a = new THREE.InstancedMesh(near, toyMaterial(), ms.length);
    const z = new THREE.InstancedMesh(far, toyMaterial(), ms.length);
    ms.forEach((m, i) => {
      a.setMatrixAt(i, m);
      a.setColorAt(i, tint.setRGB(0.92 + r() * 0.2, 0.92 + r() * 0.16, 0.86 + r() * 0.16));
    });
    z.instanceMatrix = a.instanceMatrix;
    z.instanceColor = a.instanceColor;
    a.castShadow = tall;
    for (const m of [a, z]) {
      m.receiveShadow = true;
      m.computeBoundingSphere();
      if (tall) m.layers.enable(REFLECTED);
    }
    group.add(a, z);
    const { center, radius } = a.boundingSphere!;
    moving.push((_t, eye) => {
      const close = Math.hypot(center.x - eye.x, center.z - eye.z) - radius < reach;
      a.visible = close;
      z.visible = !close;
    });
  }
}

/** Portal de troncos com arco listrado e placa de madeira. */
function addBeachGate(b: Builder): void {
  for (const s of [-1, 1]) {
    b.at(mat(s * GATE_X, 0, 0), () => {
      b.add(P.box(2.2, 0.9, 2.2, 0.3), B.SEA_BLUE, 0.45, mat(0, 0.4, 0));
      for (let i = 0; i < 9; i++) b.add(new THREE.CylinderGeometry(0.78 - i * 0.012, 0.64 - i * 0.012, 0.62, 16), new THREE.Color(B.TIMBER).multiplyScalar(1 + (i % 2) * 0.16), 0.8, mat(0, 1.1 + i * 0.6, 0));
      for (const y of [1.7, 4.9]) for (let k = 0; k < 3; k++) b.add(new THREE.TorusGeometry(0.76, 0.1, 7, 20).rotateX(Math.PI / 2), '#ecd2a0', 0.8, mat(0, y + k * 0.18, 0));
      b.at(mat(0, 3.5, 0.72), () => B.lifeRing(b, 0.62));
      b.add(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 6), P.CREAM, 0.5, mat(0, 8.3, 0));
      b.add(new THREE.SphereGeometry(0.85, 18, 12), B.SUNNY, 0.4, mat(0, 6.7, 0));
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) b.add(new THREE.BoxGeometry(0.42, 0.36, 0.06), (i + j) % 2 ? '#1d1a1d' : '#fffaf0', 0.7, mat(0.25 + i * 0.42, 8.5 + j * 0.36, Math.sin(i * 1.1) * 0.1));
    });
  }
  const n = 15;
  const cs = [B.SUNNY, B.SEA_BLUE, B.SHELL];
  for (let i = 0; i < n; i++) {
    const pts: [number, number, number][] = [];
    for (let k = 0; k <= 3; k++) {
      const a = Math.PI * ((i + 0.03 + (k / 3) * 0.94) / n);
      pts.push([Math.cos(a) * GATE_X, 6.1 + Math.sin(a) * 4.4, 0]);
    }
    b.add(tube(pts, 0.62, 4, 12), cs[Math.abs(i - 7) % 3], 0.42);
  }
  b.add(P.box(8.9, 3.4, 0.4, 0.28), B.SEA_BLUE, 0.45, mat(0, 9.3, 0.42));
  b.add(P.box(8.4, 2.9, 0.6, 0.28), '#e0a75c', 0.6, mat(0, 9.3, 0.62));
  for (const s of [-1, 1]) b.add(extrude(starShape(0.7, 0.27), 0.12, 0.12), '#ff8b45', 0.6, mat(s * 4.3, 8.0, 1.0, 0, 0, s * 0.25));
  // coco e folhas no alto
  for (const s of [-1, 0, 1]) b.add(new THREE.SphereGeometry(0.5, 14, 10), '#9a5a2c', 0.8, mat(s * 0.72, 11.25 + (s ? 0 : 0.2), 0.45));
  b.at(mat(0, 11.2, 0.1, 0, 0, 0, 1.25), () => B.monstera(b));
}
