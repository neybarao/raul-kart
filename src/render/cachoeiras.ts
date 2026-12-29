// Cenário do Parque das Cachoeiras. No miolo do circuito, a montanha das cachoeiras cercada pelo lago, a piscina com
// a torre de tobogãs e o jardim tropical; por fora, os bangalôs, as palmeiras e os morros verdes.
import * as THREE from 'three';
import type { Track } from '../game/track';
import * as B from './beachProps';
import { createFalls, createFoam, foamAt, rockHill, type Fall, type Lump, type Puff } from './cascade';
import * as K from './parkProps';
import { RED } from './props';
import { addBunting, Chunks, createSign, createTufts, GATE_X, scatter, scatterLod, signedDistance, smooth, type World } from './scenery';
import { Builder, mat, rng, softEdges, toyMaterial } from './toy';
import { addCurbs, createRoad, noiseCanvas, surfaceTexture, turfHeight } from './trackMesh';
import { REFLECTED, Water } from './water';

const X0 = -130;
const Z0 = -130;
const SIZE = 480;
const LEVEL = -0.35;
const CURB = 0.36;
const HAZE = { color: '#a9d8f0', near: 60, far: 330 };

/** Montanha: centro, para onde a frente olha e escala. */
interface Hill { x: number; z: number; yaw: number; k: number }

/** A do lago, que fica no miolo. */
const HILL: Hill = { x: 110, z: 62, yaw: 0, k: 1 };

/** Duas menores por fora, no fim da reta da largada e na curva do nascente: o miolo fica sempre à direita de
 *  quem dirige, e assim há cachoeira também de frente. */
const AHEAD: Hill[] = [{ x: -24, z: 119, yaw: 1.5, k: 1.3 }, { x: 239, z: 97, yaw: -2.1, k: 1.15 }];

/** Ponto do mundo visto da montanha, já sem a escala. */
const local = (h: Hill, x: number, z: number): [number, number] => {
  const [dx, dz, c, s] = [(x - h.x) / h.k, (z - h.z) / h.k, Math.cos(h.yaw), Math.sin(h.yaw)];
  return [dx * c - dz * s, dx * s + dz * c];
};

const placeFall = (h: Hill, f: Fall): Fall => {
  const [c, s] = [Math.cos(h.yaw), Math.sin(h.yaw)];
  const y = (v: number) => (v === LEVEL ? LEVEL : v * h.k);
  return { x: h.x + (f.x * c + f.z * s) * h.k, z: h.z + (f.z * c - f.x * s) * h.k, yaw: f.yaw + h.yaw, w: f.w * h.k, top: y(f.top), foot: y(f.foot) };
};

/** Pedras e quedas são relativas ao centro da montanha, com a frente em +Z. */
const LUMPS: Lump[] = [
  // topo
  { x: 5.5, z: -9, rx: 6.6, rz: 5.4, h: 19.7 },
  { x: -1.8, z: -6, rx: 5.6, rz: 6, h: 20.6, moss: 1.12 },
  { x: 12.4, z: -6, rx: 5.6, rz: 6.4, h: 21.4 },
  { x: 3, z: -11, rx: 7.5, rz: 4.6, h: 21.8, moss: 1.02 },
  // patamar do meio, de onde cai a queda grande
  { x: 3, z: -2.2, rx: 7.6, rz: 4.4, h: 11.8 },
  { x: -7, z: -0.6, rx: 5.4, rz: 6.2, h: 14.6 },
  { x: -12.6, z: -2.4, rx: 6.4, rz: 6, h: 13, moss: 0.86 },
  { x: 9.7, z: 1.6, rx: 3.9, rz: 4.4, h: 13.6 },
  { x: 9.6, z: 5.2, rx: 4, rz: 4.4, h: 9.2, moss: 1.05 },
  { x: 9.4, z: 9.2, rx: 3.2, rz: 2.8, h: 4.2 },
  { x: -5.8, z: 5.2, rx: 3.6, rz: 4.2, h: 9 },
  { x: -7.2, z: 9, rx: 3.6, rz: 3.2, h: 4.6 },
  // queda da esquerda
  { x: -12.8, z: 1.4, rx: 4.2, rz: 4.2, h: 8.7 },
  { x: -18, z: 2.2, rx: 4.2, rz: 4.8, h: 9.8 },
  { x: -22.6, z: 2.6, rx: 4, rz: 4.4, h: 6.4, moss: 1.0 },
  { x: -25.6, z: 4, rx: 2.8, rz: 3, h: 3 },
  // quedas da direita
  { x: 15.2, z: -2.2, rx: 4.6, rz: 4.6, h: 15 },
  { x: 16, z: 2.6, rx: 4.8, rz: 4.2, h: 8 },
  { x: 20.4, z: -2.6, rx: 4.8, rz: 5.4, h: 15.2, moss: 1.05 },
  { x: 21.4, z: 2, rx: 3.8, rz: 3.6, h: 6.7 },
  { x: 15.4, z: 7.2, rx: 3.9, rz: 3.2, h: 5.6, moss: 0.8 },
  { x: 25.8, z: 1.6, rx: 3.4, rz: 4.2, h: 7.6 },
  { x: 28, z: 4, rx: 2.6, rz: 2.8, h: 3 },
  // costas
  { x: 4.5, z: -14, rx: 7.4, rz: 4.2, h: 9.6 },
  { x: -3.4, z: -12, rx: 5, rz: 5, h: 15 },
  { x: 12, z: -12, rx: 5, rz: 5, h: 15.4 },
  { x: -9.6, z: -9, rx: 5.6, rz: 5.6, h: 13.6 },
  { x: 17.6, z: -9, rx: 5, rz: 5, h: 12, moss: 0.84 },
  { x: -3.6, z: -16.4, rx: 3.8, rz: 3.2, h: 7.4 },
  { x: 11.8, z: -16.2, rx: 3.8, rz: 3.2, h: 8 },
  { x: -15, z: -8, rx: 5, rz: 5, h: 10.6 },
  { x: 23, z: -7, rx: 4.4, rz: 4.6, h: 8.6 },
  { x: -10, z: -14, rx: 4, rz: 3.6, h: 6.4, moss: 0.8 },
  { x: 18, z: -14, rx: 3.8, rz: 3.4, h: 5.4 },
  // poente
  { x: -19.4, z: -2.8, rx: 4.6, rz: 3.6, h: 8.2 },
  { x: -21.4, z: -7.2, rx: 3.6, rz: 3.6, h: 7.4 },
];

const FALLS: Fall[] = [
  { x: 5.4, z: -3.7, yaw: 0, w: 7.4, top: 20.1, foot: 12.3 },
  { x: 1.9, z: 3.1, yaw: 0, w: 8.8, top: 12.3, foot: LEVEL },
  { x: -12.6, z: 5.3, yaw: 0, w: 4.8, top: 9.1, foot: LEVEL },
  { x: 15.2, z: 2.2, yaw: 0, w: 4.6, top: 15.3, foot: 8.3 },
  { x: 20.9, z: 5.2, yaw: 0, w: 3.8, top: 7.1, foot: LEVEL },
  { x: 4.6, z: -14, yaw: Math.PI, w: 6.2, top: 19.8, foot: 10 },
  { x: 4.2, z: -17.9, yaw: Math.PI, w: 7.4, top: 10, foot: LEVEL },
  { x: -23.6, z: -3.2, yaw: -Math.PI / 2, w: 4.6, top: 8.5, foot: LEVEL },
];

export function createCachoeiras(track: Track, quality: 'high' | 'low'): World {
  const group = new THREE.Group();
  const r = rng(404);
  const chunks = new Chunks();
  const moving: ((t: number, eye: THREE.Vector3) => void)[] = [];
  const high = quality === 'high';
  const [, pool, garden] = track.data.landmarks;
  const basin = { x: pool.x, z: pool.z + 4, rx: 12.5, rz: 8 };
  const tower = { x: basin.x, z: basin.z - 15.2 };
  const hut = { x: 95.5, z: 96 };

  // ---------- terreno ----------
  const field = signedDistance(track, X0, Z0, SIZE);
  const inBasin = (x: number, z: number) => Math.hypot((x - basin.x) / basin.rx, (z - basin.z) / basin.rz);
  /** 1 no meio do lago, 0 na margem */
  const lake = (x: number, z: number): number => {
    const wob = 0.05 * Math.sin(Math.atan2(z - 80, x - 110) * 7);
    const a = Math.hypot((x - 110) / 32, (z - HILL.z) / 23.5) + wob;
    const c = Math.hypot((x - 113) / 34, (z - 98) / 24) + wob;
    // a água chega até perto da pista, mas nunca nela
    return Math.max(smooth(1.02, 0.86, a), smooth(1.02, 0.84, c)) * smooth(12.6, 15.4, field(x, z)) * smooth(77.5, 80.5, x);
  };
  /** laguna na frente das montanhas de fora: 1 é a margem */
  const shore = (h: Hill, x: number, z: number): number => {
    const [u, w] = local(h, x, z);
    return Math.hypot(u / 27, (w - 6) / 13) + 0.05 * Math.sin(Math.atan2(w, u) * 7);
  };
  /** ilhota de pedras e flores na frente da montanha */
  const islet = (x: number, z: number) => Math.max(smooth(6.5, 2.5, Math.hypot((x - 125) / 1.5, z - 97)), smooth(4.6, 1.8, Math.hypot(x - 84.5, z - 111)));
  const swell = (x: number, z: number) => 0.62 + 0.38 * Math.sin(x * 0.036 + 0.7) * Math.cos(z * 0.043) + 0.24 * Math.sin(x * 0.07 - z * 0.05);
  const height = (x: number, z: number): number => {
    const sd = field(x, z);
    if (sd <= 0) {
      const out = smooth(28, 105, -sd) * 21 * swell(x, z);
      return AHEAD.reduce((h, a) => {
        const e = shore(a, x, z);
        return e > 2 ? h : (h * smooth(1.05, 2, e)) * (1 - smooth(1, 0.84, e)) - 2 * smooth(1, 0.84, e);
      }, out);
    }
    const deck = smooth(1.9, 1.5, inBasin(x, z));
    let h = smooth(13, 24, sd) * 0.7 * swell(x * 2, z * 2) * (1 - deck);
    h += (-2 - h) * lake(x, z);
    h += (0.35 - h) * islet(x, z);
    return h + (-1.7 - h) * smooth(1.03, 0.95, inBasin(x, z));
  };
  /** 1 = grama, 0 = piso claro em volta da piscina */
  const grassy = (x: number, z: number): number => {
    const q = Math.min(inBasin(x, z) / 1.62, Math.hypot((x - tower.x) / 11, (z - tower.z - 3) / 8));
    return Math.max(smooth(0.94, 1.02, q), smooth(12.4, 11.6, field(x, z)));
  };

  // pedras do lago: a água precisa saber onde estão para fazer espuma em volta
  const rocks: { x: number; z: number; k: number; y: number }[] = [];
  const rock = (x: number, z: number, k: number) => {
    if (track.distance(x, z) > 10.8 + k) rocks.push({ x, z, k, y: Math.max(height(x, z), LEVEL - 0.5) + k * 0.18 });
  };
  for (const [x, z, k] of [
    [121, 88, 2.7], [117.5, 91.5, 2.1], [118, 97, 1.9], [121, 101.5, 1.8], [126, 103.5, 1.7], [131, 102, 2], [134, 97, 1.6], [130, 91, 1.7],
    [86, 107, 1.7], [89, 109.5, 1.2], [81.5, 107.5, 1.5], [106, 113.5, 1.9], [109.5, 114.8, 1.3], [136, 112, 1.9], [139, 109, 1.4], [97, 114.5, 1.2],
    [84, 80, 1.8], [82, 84, 1.3], [141, 78, 2], [143, 82, 1.4], [139, 72, 1.5], [104, 81, 1.4], [126, 80, 1.6],
  ]) rock(x, z, k);
  for (let i = 0; i < 90 && rocks.length < 64; i++) {
    const a = i * 2.4;
    const [x, z] = [110 + Math.cos(a) * (24 + r() * 14), 82 + Math.sin(a) * (28 + r() * 16)];
    const l = lake(x, z);
    if (l > 0.02 && l < 0.5) rock(x, z, 0.6 + r() * 1.1);
  }

  const falls = [...FALLS.map((f) => placeFall(HILL, f)), ...AHEAD.flatMap((h) => FALLS.slice(0, 5).map((f) => placeFall(h, f)))];
  const spouts = K.SPOUTS.map(([x, y, z, w]) => ({ x: tower.x + x, z: tower.z + z - 0.3, yaw: 0, w: w * 0.92, top: y + 0.12, foot: LEVEL }));

  const T = high ? 640 : 384;
  const data = new Uint16Array(T * T * 4);
  const half = THREE.DataUtils.toHalfFloat;
  const froth: [number, number, number][] = [
    ...rocks.map((q): [number, number, number] => [q.x, q.z, q.k * 0.95]),
    ...[...falls, ...spouts].filter((f) => f.foot === LEVEL).flatMap((f) =>
      [-0.36, 0, 0.36].map((v): [number, number, number] => [f.x + Math.sin(f.yaw) * 1.6 + Math.cos(f.yaw) * v * f.w, f.z + Math.cos(f.yaw) * 1.6 - Math.sin(f.yaw) * v * f.w, f.w * 0.3])),
  ];
  const wet = new Float32Array(T * T);
  for (const [x, z, k] of froth) {
    const reach = k + 1.3;
    const [i0, j0] = [x - reach - X0, z - reach - Z0].map((v) => Math.floor((v / SIZE) * T));
    const span = Math.ceil(((reach * 2) / SIZE) * T) + 1;
    for (let j = j0; j <= j0 + span; j++)
      for (let i = i0; i <= i0 + span; i++) {
        const d = Math.hypot(((i + 0.5) / T) * SIZE + X0 - x, ((j + 0.5) / T) * SIZE + Z0 - z);
        wet[i + j * T] = Math.max(wet[i + j * T], 1 - smooth(k * 0.75, reach, d));
      }
  }
  for (let j = 0; j < T; j++)
    for (let i = 0; i < T; i++) {
      const x = ((i + 0.5) / T) * SIZE + X0;
      const z = ((j + 0.5) / T) * SIZE + Z0;
      data.set([half(height(x, z)), half(grassy(x, z)), half(wet[i + j * T]), half(smooth(1.06, 1.02, inBasin(x, z)))], (i + j * T) * 4);
    }
  const ground = new THREE.DataTexture(data, T, T, THREE.RGBAFormat, THREE.HalfFloatType);
  ground.magFilter = ground.minFilter = THREE.LinearFilter;
  ground.needsUpdate = true;
  group.add(createGround(height, ground));

  const water = new Water(ground, X0, Z0, SIZE, LEVEL, high, 0);
  group.add(water.mesh);
  moving.push((t) => water.update(t));

  // ---------- pista ----------
  const road = createRoad(track, { color: '#6a6169', dash: false, sand: 0 });
  group.add(road.mesh);
  moving.push((t) => (road.time.value = t));
  addCurbs(
    chunks.put, track, ['#d8332e', '#fbedd2'],
    [[-0.52, 0.0], [-0.5, 0.24], [-0.36, 0.35], [0, 0.375], [0.36, 0.35], [0.5, 0.24], [0.52, -0.05]], 6.56, 3.4,
  );
  {
    const n = Math.round(track.length / 5);
    const step = track.length / n;
    for (const lat of [-10.5, 10.5])
      for (let i = 0; i < n; i++) {
        const a = track.at(i * step, lat);
        const c = track.at((i + 1) * step, lat);
        chunks.put(a.x, a.z, (b) => B.ropeFence(b, a.x, a.z, c.x, c.z, 0.95));
      }
  }

  // ---------- montanha e cachoeiras ----------
  const reflected = (m: THREE.Object3D) => {
    m.layers.enable(REFLECTED);
    group.add(m);
  };
  {
    for (const h of [HILL, ...AHEAD]) {
      const b = new Builder();
      // nas de fora ninguém vê as costas
      b.at(mat(h.x, 0, h.z, 0, h.yaw, 0, h.k), () => rockHill(b, h === HILL ? LUMPS : LUMPS.filter((l) => l.z > -13), high ? 1 : 0.75));
      reflected(b.mesh());
    }
    const sheets = createFalls([...falls, ...spouts], HAZE.color);
    reflected(sheets.mesh);
    moving.push(sheets.update);
    const puffs: Puff[] = [];
    [...falls, ...spouts].forEach((f, i) => foamAt(f, i, puffs));
    const foam = createFoam(puffs, HAZE.color);
    group.add(foam.mesh);
    moving.push(foam.update);
  }

  const busy: [number, number, number][] = rocks.map((q) => [q.x, q.z, q.k * 0.9]);
  busy.push([basin.x, basin.z, 15], [basin.x - 7, basin.z, 13], [basin.x + 7, basin.z, 13], [tower.x, tower.z, 9], [tower.x, tower.z + 7, 9], [hut.x, hut.z, 7]);
  for (const h of AHEAD) for (const u of [-16, 0, 16]) {
    const f = placeFall(h, { x: u, z: 4, yaw: 0, w: 1, top: 1, foot: 0 });
    busy.push([f.x, f.z, 15 * h.k]);
  }
  const free = (x: number, z: number, rad: number) => busy.every(([a, b, q]) => (a - x) ** 2 + (b - z) ** 2 > (q + rad) ** 2);
  const dry = (x: number, z: number) => height(x, z) > -0.12;
  const beside = (s: number, lat: number, scale: number, radius: number, fn: (b: Builder) => void, turn = 0) => {
    const p = track.at(s, lat);
    busy.push([p.x, p.z, radius]);
    chunks.prop(p.x, p.z, Math.atan2(p.tz * lat, -p.tx * lat) + turn, scale, fn, height(p.x, p.z));
  };

  // ---------- quiosque no lago ----------
  {
    const b = new Builder();
    b.at(mat(hut.x, LEVEL - 0.1, hut.z, 0, 0.12, 0, 1.12), () => K.gazebo(b));
    reflected(b.mesh());
  }

  // ---------- piscina e torre ----------
  const wave = (m: THREE.Object3D, i: number) => moving.push((t) => (m.rotation.y = 0.25 + Math.sin(t * 1.8 + i * 2) * 0.35));
  {
    const b = new Builder();
    b.at(mat(tower.x, 0, tower.z), () => K.slideTower(b));
    // borda de pedra clara
    const rim = new THREE.TorusGeometry(1, 0.045, 8, 72).rotateX(Math.PI / 2);
    b.add(rim, '#fff1d6', 0.6, mat(basin.x, 0.02, basin.z, 0, 0, 0, basin.rx * 1.02, 5.5, basin.rz * 1.03));
    reflected(b.mesh());
    const one = new Builder();
    K.pennant(one);
    const geo = one.build();
    K.TOWER_FLAGS.forEach(([x, y, z], i) => {
      const m = new THREE.Mesh(geo, toyMaterial());
      m.position.set(tower.x + x, y - (i ? 1 : 0), tower.z + z);
      group.add(m);
      wave(m, i);
    });
    // boias
    [[RED, '#fff6ea'], ['#ffbf1f', '#fff6ea'], ['#2f8fea', '#fff6ea']].forEach(([a, c], i) => {
      const f = new Builder();
      K.swimRing(f, a, c);
      const m = f.mesh();
      group.add(m);
      const [x, z] = [basin.x + [-5, 1.5, 6.5][i], basin.z + [3, 4.6, 1.6][i]];
      moving.push((t) => {
        m.position.set(x + Math.sin(t * 0.3 + i * 2) * 0.8, LEVEL + 0.12 + Math.sin(t * 1.3 + i) * 0.05, z + Math.cos(t * 0.24 + i) * 0.5);
        m.rotation.y = t * 0.12 + i;
      });
    });
    // cerca de corda, guarda-sóis e espreguiçadeiras em volta
    const ring = (a: number, k: number): [number, number] => [basin.x + Math.cos(a) * basin.rx * k, basin.z + Math.sin(a) * basin.rz * k];
    const n = 15;
    for (let i = 0; i < n; i++) {
      const [a, c] = [i, i + 1].map((q) => ring(-0.35 + (q / n) * (Math.PI + 0.7), 1.56));
      chunks.put(a[0], a[1], (q) => B.ropeFence(q, a[0], a[1], c[0], c[1], 1.15));
    }
    for (const a of [0.12, 1.05, 2.1, 3.02]) {
      const [x, z] = ring(a, 1.34);
      chunks.prop(x, z, 0, 1.15, (q) => B.umbrella(q, RED, '#fff3df'));
      for (const s of [-1, 1]) {
        const [u, w] = ring(a + s * 0.17, 1.27);
        chunks.prop(u, w, Math.atan2(basin.x - u, basin.z - w), 1.15, K.sunbed);
      }
    }
  }

  // ---------- bangalôs ----------
  const cabins: THREE.Matrix4[] = [];
  const cabin = (x: number, z: number, yaw: number, k: number) => {
    if (!free(x, z, 3.5)) return;
    busy.push([x, z, 4.4 * k]);
    cabins.push(mat(x, height(x, z) - 0.05, z, 0, yaw, 0, k));
  };
  const lounge = (s: number, lat: number) => {
    if (!free(track.at(s, lat).x, track.at(s, lat).z, 2)) return;
    beside(s, lat, 1.2, 2, (b) => B.umbrella(b, RED, '#fff3df'));
    beside(s - 2.2, lat + 0.5, 1.2, 1.3, K.sunbed, 0.35);
    beside(s + 2.2, lat + 0.5, 1.2, 1.3, K.sunbed, -0.1);
  };
  for (const [s, lat] of [[24, -17], [40, -17.4], [57, -17], [107, -17], [136, -16.8], [168, -17], [206, -16.6], [236, -17], [262, -17], [284, -16.6], [338, -16.8], [370, -17], [388, -17.6], [406, -17], [430, -17.4]]) {
    const p = track.at(s, lat);
    cabin(p.x, p.z, Math.atan2(p.tz * lat, -p.tx * lat) - 0.3, 1.12);
  }
  for (const s of [32, 48.5, 94.5, 152, 221, 249, 273, 302, 328, 379, 397, 418]) lounge(s, -14.6);
  // jardim tropical: dois bangalôs de frente para o lago
  cabin(garden.x + 9, garden.z - 9, -1.1, 1.1);
  cabin(garden.x - 1, garden.z + 11, -2.3, 1.1);

  // ---------- portal da largada ----------
  {
    const p = track.at(4);
    const yaw = Math.atan2(-p.tx, -p.tz);
    chunks.prop(p.x, p.z, yaw, 1, (b) => K.parkGate(b, GATE_X));
    const sign = createSign(track.data.name.toUpperCase(), '#fff3d9', '#0f6a86');
    sign.position.set(p.x, 0, p.z);
    sign.rotation.y = yaw;
    group.add(sign);
    for (const lat of [-GATE_X, GATE_X]) {
      const q = track.at(4, lat);
      busy.push([q.x, q.z, 2.4]);
    }
  }
  for (const s of [122, 214, 350]) addBunting(chunks, track, s, [RED, '#fff6ea', '#ffbf1f', '#2f8fea']);

  // ---------- palmeiras ----------
  const palms: THREE.Matrix4[] = [];
  const plant = (x: number, z: number, ry: number, k: number, y = height(x, z)) => {
    busy.push([x, z, 1.1]);
    palms.push(mat(x, y - 0.1, z, 0, ry, 0, k, k * (0.94 + r() * 0.16), k));
  };
  /** Palmeira na beira, inclinada para a pista. */
  const leaning = (s: number, lat: number, k: number) => {
    const p = track.at(s, lat);
    if (free(p.x, p.z, 1) && dry(p.x, p.z)) plant(p.x, p.z, Math.atan2(p.tz * lat, -p.tx * lat) + (r() - 0.5) * 0.9, k);
  };
  for (let s = 14, i = 0; s < track.length - 3; s += 12.6, i++) leaning(s + r() * 3, -(12.7 + r() * 1.4), 1.05 + r() * 0.35);
  for (const s of [22, 44, 62, 80, 98, 128, 146, 164, 184, 204, 226, 246, 268, 290, 312, 332, 352, 372, 392, 414]) leaning(s, 13 + r() * 1.2, 1.0 + r() * 0.3);
  plant(125.5, 96.5, 0.4, 1.3);
  plant(84.4, 111, 2.6, 1.05);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const [x, z] = [garden.x + Math.cos(a) * (2 + i), garden.z + Math.sin(a) * (2 + i) * 0.9];
    if (free(x, z, 0.8) && field(x, z) > 12.5 && dry(x, z)) plant(x, z, Math.PI / 2 - a, 1.05 + r() * 0.45);
  }
  // as que crescem entre as pedras da montanha
  const onHills = (list: THREE.Matrix4[], x: number, y: number, z: number, ry: number, k: number) => {
    for (const h of [HILL, ...AHEAD]) {
      if (h !== HILL && z < -12) continue;
      const f = placeFall(h, { x, z, yaw: ry, w: 1, top: y, foot: 0 });
      list.push(mat(f.x, f.top, f.z, 0, f.yaw, 0, k * h.k));
    }
  };
  for (const [x, y, z, ry, k] of [[-2.6, 19.8, -8.5, -0.5, 0.9], [13.8, 20.4, -8.5, 0.7, 0.95], [-13.5, 12.2, -4, -0.8, 0.95], [21.4, 14.2, -4.5, 0.9, 0.9], [-20.4, 7.6, -5.5, -1.2, 0.95], [25.6, 6.8, -1.5, 1.2, 0.95], [-9.8, 12.8, -10.5, 3.4, 0.85], [17.8, 11.4, -10.6, 2.6, 0.9]])
    onHills(palms, x, y, z, ry, k);
  for (let i = 0, n = 0; i < 1200 && n < (high ? 120 : 70); i++) {
    const x = X0 + 45 + r() * (SIZE - 105);
    const z = Z0 + 45 + r() * (SIZE - 110);
    const sd = field(x, z);
    if (sd > -21 || sd < -110 || !free(x, z, 3)) continue;
    n++;
    plant(x, z, r() * 6.28, 1.1 + r() * 0.5);
  }
  scatterLod(group, (b) => K.palm(b, 'near'), (b) => K.palm(b, 'far'), palms, 22, high ? 26 : 20, moving, true);
  scatterLod(group, (b) => K.cabana(b, 'near'), (b) => K.cabana(b, 'far'), cabins, 16, high ? 28 : 18, moving, true);

  // ---------- hibiscos, folhagens e moitas ----------
  const spin = (x: number, z: number, k: number, y = height(x, z)) => mat(x, y - 0.05, z, 0, r() * 6.28, 0, k, k * (0.9 + r() * 0.25), k);
  const blooms: THREE.Matrix4[] = [];
  const dark: THREE.Matrix4[] = [];
  const bright: THREE.Matrix4[] = [];
  const shrubs: THREE.Matrix4[] = [];
  const pebbles: THREE.Matrix4[] = [];
  const kinds = [blooms, dark, bright];
  for (let i = 0, n = 0; i < 2200 && n < (high ? 330 : 180); i++) {
    const lat = (r() < 0.6 ? -1 : 1) * (11.7 + r() ** 1.4 * 9);
    const s = r() * track.length;
    const p = track.at(s, lat);
    if (Math.abs(field(p.x, p.z)) < 11.5 || !dry(p.x, p.z) || grassy(p.x, p.z) < 0.5 || !free(p.x, p.z, 0.85)) continue;
    n++;
    busy.push([p.x, p.z, 0.8]);
    if (n % 11 === 0) {
      const k = 0.5 + r() * 0.6;
      pebbles.push(mat(p.x, height(p.x, p.z) + k * 0.3, p.z, 0, r() * 6.28, 0, k * 1.15, k, k));
      continue;
    }
    // a flor da frente olha para a pista
    if (n % 3 === 0) blooms.push(mat(p.x, height(p.x, p.z) - 0.05, p.z, 0, Math.atan2(p.tz * lat, -p.tx * lat) + (r() - 0.5) * 0.8, 0, 0.95 + r() * 0.5));
    else kinds[1 + (n % 2)].push(spin(p.x, p.z, 0.8 + r() * 0.6));
  }
  // jardim, ilhotas e volta da torre
  const patch = (x: number, z: number, reach: number, count: number) => {
    for (let i = 0; i < count; i++) {
      const a = i * 2.4;
      const q = reach * Math.sqrt((i + 0.6) / count);
      const [u, w] = [x + Math.cos(a) * q, z + Math.sin(a) * q];
      if (field(u, w) < 11.6 || !dry(u, w) || grassy(u, w) < 0.5 || !free(u, w, 0.35)) continue;
      busy.push([u, w, 0.6]);
      kinds[i % 3].push(i % 3 ? spin(u, w, 0.9 + r() * 0.5) : mat(u, height(u, w) - 0.05, w, 0, r() * 1.6 - 0.8, 0, 1 + r() * 0.35));
    }
  };
  patch(garden.x, garden.z, 22, high ? 100 : 60);
  patch(125, 97, 9, 26);
  patch(84.5, 111, 4.5, 8);
  patch(tower.x, tower.z - 4, 17, high ? 60 : 34);
  // tufos nas frestas da montanha
  for (const [x, y, z, k] of [
    [-8.6, 13.6, 4, 1.35], [7.6, 13, 4, 1.2], [11, 8.6, 7.4, 1.3], [-5, 8.6, 7.6, 1.15], [13.4, 7.6, 5.4, 1], [19.6, 13.4, 1.6, 1.5], [24.6, 7.2, 3.4, 1.3], [11.6, 18.6, -1.4, 1.2],
    [-17.6, 9.4, 4.4, 1.3], [-22.2, 6, 4, 1.4], [-8, 4.2, 10, 1.1], [9.2, 3.8, 10.4, 1], [-1, 20.2, -9.5, 1.2], [6.8, 21.2, -11.6, 1.4], [-15.5, 10.2, -9, 1.4], [-3.2, 14.4, -14, 1.3],
    [12.4, 14.8, -14, 1.3], [-4, 7, -17.4, 1.1], [12, 7.6, -17.4, 1.1], [23.4, 8.2, -8.6, 1.4], [-21.6, 7, -8.4, 1.2],
  ]) onHills(k > 1.25 ? dark : bright, x, y, z, x * 3, k * 1.15);
  for (const [x, y, z] of [[-14.6, 12.4, 1.2], [16, 5.3, 8.8], [-19.4, 9, 5.6], [18.4, 11.3, -12]]) onHills(blooms, x, y, z, z < 0 ? Math.PI : 0, 1.25);

  for (let i = 0; i < 2400 && shrubs.length < (high ? 560 : 260); i++) {
    const p = track.at(r() * track.length, -(20 + r() ** 1.3 * 85));
    const sd = field(p.x, p.z);
    if (sd > -20 || !free(p.x, p.z, 0.8)) continue;
    const k = 1.5 + Math.min(1, -sd / 70) * 3.6 * r() + r() * 0.8;
    busy.push([p.x, p.z, k * 0.45]);
    shrubs.push(spin(p.x, p.z, k));
  }
  const reach = high ? 15 : 10;
  scatterLod(group, (b) => K.hibiscusBush(b, 'near'), (b) => K.hibiscusBush(b, 'far'), blooms, 18, reach + 4, moving, false);
  scatterLod(group, (b) => K.bush(b, 'near'), (b) => K.bush(b, 'far'), dark, 18, reach, moving, false);
  scatterLod(group, (b) => K.bush(b, 'near', true), (b) => K.bush(b, 'far', true), bright, 18, reach, moving, false);
  scatter(group, K.shrub, shrubs, false);
  const boulders = [...rocks.map((q) => mat(q.x, q.y, q.z, 0, r() * 6.28, 0, q.k * 1.2, q.k, q.k)), ...pebbles];
  for (const seed of [1, 4]) scatter(group, (b) => K.stone(b, seed), boulders.filter((_, i) => (i % 2 ? 1 : 4) === seed), true);

  group.add(createTufts(track, high ? 13000 : 3600, moving, (x, z) => Math.abs(height(x, z)) > 0.25 || grassy(x, z) < 0.6));

  chunks.addTo(group);
  return {
    group,
    curb: CURB,
    haze: HAZE,
    update: (t, eye) => moving.forEach((fn) => fn(t, eye)),
    reflect: (renderer, scene, camera) => water.reflect(renderer, scene, camera),
    lighten: () => water.dropReflection(),
    dispose: () => water.dispose(),
  };
}

/** Terreno com grama, piso da piscina e fundo do lago. A malha é fina onde há água e larga ao longe. */
function createGround(height: (x: number, z: number) => number, ground: THREE.Texture): THREE.Group {
  const axis = (from: number, a: number, b: number, c: number, d: number, to: number) => {
    const out: number[] = [];
    for (let v = from; v < a; v += 10) out.push(v);
    for (let v = a; v < b; v += 2.2) out.push(v);
    for (let v = b; v < c; v += 1.25) out.push(v);
    for (let v = c; v < d; v += 2.2) out.push(v);
    for (let v = d; v <= to; v += 10) out.push(v);
    return out;
  };
  const xs = axis(X0, -50, 45, 150, 265, X0 + SIZE);
  const zs = axis(Z0, -10, 32, 120, 160, Z0 + SIZE);
  const w = xs.length;
  const pos = new Float32Array(w * zs.length * 3);
  zs.forEach((z, j) => xs.forEach((x, i) => pos.set([x, height(x, z), z], (i + j * w) * 3)));
  const faces = (i0: number, i1: number, j0: number, j1: number) => {
    const idx: number[] = [];
    for (let j = j0; j < j1; j++)
      for (let i = i0; i < i1; i++) {
        const a = i + j * w;
        idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
      }
    return idx;
  };
  const full = new THREE.BufferGeometry();
  full.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  full.setIndex(faces(0, w - 1, 0, zs.length - 1));
  full.computeVertexNormals();

  const surf = surfaceTexture(512, turfHeight(512), 1.6, noiseCanvas(512, [96, 48, 24, 8], 3));
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 });
  m.userData.textures = [surf];
  m.onBeforeCompile = (s) => {
    s.uniforms.surf = { value: surf };
    s.uniforms.ground = { value: ground };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSpot;\nuniform sampler2D surf;\nuniform sampler2D ground;')
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        vec2 at = vSpot.xz;
        vec3 fine = texture2D(surf, at * 0.23).rgb;
        float mid = texture2D(surf, at * 0.031).a;
        float wide = texture2D(surf, at * 0.0063 + 0.37).a;
        vec4 g = texture2D(ground, (at - vec2(${X0.toFixed(1)}, ${Z0.toFixed(1)})) / ${SIZE.toFixed(1)});
        float turf = smoothstep(0.40, 0.60, g.g + (fine.b - 0.5) * 0.25);
        vec3 lawn = vec3(0.185, 0.43, 0.035);
        lawn = mix(lawn * vec3(0.72, 0.86, 0.7), lawn * vec3(1.3, 1.12, 0.9), smoothstep(0.35, 0.65, wide * 0.6 + mid * 0.4));
        lawn *= 0.74 + 0.5 * fine.b;
        // mata nos morros
        lawn = mix(lawn, vec3(0.06, 0.25, 0.07) * (0.6 + 0.8 * mid), smoothstep(2.0, 11.0, vSpot.y + (mid - 0.5) * 6.0));
        // piso claro, com juntas largas e macias
        vec2 tile = abs(fract(at / 2.2 + vec2(0.0, 0.5 * step(1.0, mod(at.x / 2.2, 2.0)))) - 0.5);
        float joint = smoothstep(0.455, 0.49, max(tile.x, tile.y));
        vec3 patio = vec3(0.80, 0.58, 0.35) * (0.88 + 0.16 * fine.b + 0.12 * (mid - 0.5)) * (1.0 - 0.20 * joint);
        vec3 c = mix(patio, lawn, turf);
        // fundo do lago em terra; o da piscina, azul claro
        c = mix(c, vec3(0.33, 0.27, 0.15), smoothstep(-0.18, -0.55, vSpot.y));
        c = mix(c, vec3(0.32, 0.80, 0.92), g.a * smoothstep(-0.05, -0.3, vSpot.y));
        diffuseColor.rgb = c;`,
      )
      .replace('#include <normal_fragment_maps>', 'vec2 bump = (fine.rg - 0.5) * mix(0.3, 0.9, turf);\nnormal = normalize(normal + (viewMatrix * vec4(bump.x, 0.0, bump.y, 0.0)).xyz);');
    softEdges(s, 0.16);
  };
  const out = new THREE.Group();
  const [cols, rows] = [5, 4];
  for (let q = 0; q < rows; q++)
    for (let p = 0; p < cols; p++) {
      const idx = faces(Math.floor((p * (w - 1)) / cols), Math.floor(((p + 1) * (w - 1)) / cols), Math.floor((q * (zs.length - 1)) / rows), Math.floor(((q + 1) * (zs.length - 1)) / rows));
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', full.getAttribute('position'));
      g.setAttribute('normal', full.getAttribute('normal'));
      g.setIndex(idx);
      const bounds = new THREE.Box3();
      const at = new THREE.Vector3();
      for (const i of idx) bounds.expandByPoint(at.fromArray(pos, i * 3));
      g.boundingBox = bounds;
      g.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());
      const mesh = new THREE.Mesh(g, m);
      mesh.receiveShadow = true;
      mesh.layers.enable(REFLECTED);
      out.add(mesh);
    }
  return out;
}
