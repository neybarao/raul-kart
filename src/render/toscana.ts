// Cenário das Colinas da Toscana, no fim da tarde. Por dentro do circuito ficam o povoado de pedra, os vinhedos, o
// trigal e o moinho; por fora, a casa grande, mais parreiras e as colinas que sobem até a vila do campanário.
import * as THREE from 'three';
import type { Track } from '../game/track';
import { createMotes } from './forestLight';
import { Chunks, createSign, createTufts, GATE_X, scatter, scatterLod, signedDistance, smooth, type World } from './scenery';
import { Builder, mat, rng, softEdges } from './toy';
import { addCurbs, createRoad, noiseCanvas, surfaceTexture, turfHeight } from './trackMesh';
import * as T from './tuscanProps';
import { createSunset } from './tuscanSky';

const X0 = -130;
const Z0 = -130;
const SIZE = 480;
const CURB = 0.36;
const HAZE = { color: '#ecc09a', near: 95, far: 560 };
/** Distância do meio da pista até o muro ou a cerca. */
const EDGE = 10.7;

/** Alto da colina da vila e a casa grande, os dois por fora do circuito. */
const HILL = { x: -28, z: 168, h: 27 };
const HOUSE_S = 398;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function createToscana(track: Track, quality: 'high' | 'low'): World {
  const group = new THREE.Group();
  const r = rng(808);
  const chunks = new Chunks();
  const moving: ((t: number, eye: THREE.Vector3) => void)[] = [];
  const high = quality === 'high';
  const [hamlet, mill, vineyard] = track.data.landmarks;
  const houseAt = track.at(HOUSE_S, -26);
  // de frente para a pista, um pouco virada para quem vem chegando
  const houseYaw = Math.atan2(-houseAt.tz - houseAt.tx * 0.42, houseAt.tx - houseAt.tz * 0.42);

  // ---------- terreno ----------
  const field = signedDistance(track, X0, Z0, SIZE);
  const swell = (x: number, z: number) => 0.55 + 0.3 * Math.sin(x * 0.037 + 0.8) * Math.cos(z * 0.033 + 0.4) + 0.2 * Math.sin(x * 0.019 - z * 0.027 + 2);
  const height = (x: number, z: number): number => {
    const sd = field(x, z);
    const d = Math.abs(sd);
    if (sd > 0) {
      let h = smooth(12, 26, d) * 0.9 * swell(x * 2, z * 2);
      h = mix(h, 0.35, smooth(26, 17, Math.hypot(x - hamlet.x, z - hamlet.z)));
      return h + 2.3 * smooth(15, 5, Math.hypot(x - mill.x, z - mill.z));
    }
    const out = Math.max(0, X0 - x, x - X0 - SIZE, Z0 - z, z - Z0 - SIZE);
    const far = d + out;
    let h = smooth(13, 62, far) * 9 * swell(x, z) + smooth(55, 150, far) * 15 * swell(x * 0.8 + 40, z * 0.8);
    const q = Math.hypot((x - HILL.x) / 1.25, z - HILL.z);
    h = mix(h, HILL.h, smooth(74, 16, q) * smooth(14, 46, far));
    h *= smooth(18, 34, Math.hypot(x - houseAt.x, z - houseAt.z));
    // depois da última colina o chão desce e some atrás dela
    return h - 45 * smooth(165, 290, far);
  };
  /** Quanto o ponto é trigal, de 0 a 1. */
  const wheat = (x: number, z: number): number => {
    const sd = field(x, z);
    if (sd > 0) return smooth(130, 135, x) * smooth(11.4, 12.6, sd) * smooth(9.5, 11, Math.hypot(x - mill.x, z - mill.z)) * smooth(44, 48, z);
    return 0;
  };
  group.add(createGround(height, wheat, field));

  // ---------- pista ----------
  const road = createRoad(track, { color: '#d6a07c', dash: false, sand: 0, edge: [0.72, 0.52, 0.42], dapple: 0.5 });
  group.add(road.mesh);
  moving.push((t) => (road.time.value = t));
  addCurbs(
    chunks.put, track, ['#cf3a2c', '#fbe6c6'],
    [[-0.52, 0.0], [-0.5, 0.24], [-0.36, 0.35], [0, 0.375], [0.36, 0.35], [0.5, 0.24], [0.52, -0.05]], 6.56, 3,
  );

  const busy: [number, number, number][] = [
    [mill.x, mill.z, 7.5],
    [hamlet.x, hamlet.z, 14],
    ...[-8, 0, 8].map((k): [number, number, number] => [houseAt.x + Math.cos(houseYaw) * k, houseAt.z - Math.sin(houseYaw) * k, 11.5]),
  ];
  const free = (x: number, z: number, rad: number) => busy.every(([a, b, q]) => (a - x) ** 2 + (b - z) ** 2 > (q + rad) ** 2);
  const facing = (s: number, lat: number) => {
    const p = track.at(s, lat);
    return { ...p, yaw: Math.atan2(p.tz * lat, -p.tx * lat) };
  };
  /** Peça comprida em X entre dois pontos do chão, esticada para encostar na próxima. */
  const span = (x0: number, z0: number, x1: number, z1: number, len: number, sink = 0): THREE.Matrix4 => {
    const [y0, y1] = [height(x0, z0), height(x1, z1)];
    const flat = Math.hypot(x1 - x0, z1 - z0);
    return mat((x0 + x1) / 2, (y0 + y1) / 2 - sink, (z0 + z1) / 2, 0, Math.atan2(z0 - z1, x1 - x0), Math.atan2(y1 - y0, flat), Math.hypot(flat, y1 - y0) / len, 1, 1);
  };
  /** Peças de comprimento `len` seguindo a pista a `lat` metros do centro, entre s0 e s1. */
  const follow = (lat: number, s0: number, s1: number, len: number, put: (m: THREE.Matrix4, i: number, s: number) => void, sink = 0): void => {
    const pts: [number, number, number][] = [];
    let [px, pz] = [1e9, 1e9];
    for (let s = s0; s <= s1; s += 0.15) {
      const p = track.at(s, lat);
      if (Math.hypot(p.x - px, p.z - pz) < len) continue;
      pts.push([p.x, p.z, s]);
      [px, pz] = [p.x, p.z];
    }
    for (let i = 0; i < pts.length - 1; i++) put(span(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], len, sink), i, pts[i][2]);
  };

  // ---------- muro de pedra e cerca, em trechos alternados ----------
  const walls: THREE.Matrix4[] = [];
  const pillars: THREE.Matrix4[] = [];
  const rails: THREE.Matrix4[] = [];
  const L = track.length;
  // [s inicial, s final, é muro]; os trechos se encontram em pilares
  const outer: [number, number, boolean][] = [[8, 66, false], [66, 128, true], [128, 172, false], [172, 236, true], [236, 292, false], [292, 372, true], [372, 384, false], [414, L, false]];
  const inner: [number, number, boolean][] = [[8, 48, true], [48, 110, false], [110, 150, true], [150, 214, false], [214, 262, true], [262, 318, false], [318, 392, true], [392, L, true]];
  for (const [side, list] of [[-1, outer], [1, inner]] as const)
    for (const [a, c, stone] of list) {
      if (stone) follow(side * EDGE, a + 0.4, c, T.WALL, (m) => walls.push(m));
      else follow(side * EDGE, a + 0.4, c, T.FENCE, (m) => rails.push(m));
      for (const s of stone ? [a, (a + c) / 2, c] : [a, c]) {
        const p = facing(s, side * EDGE);
        pillars.push(mat(p.x, height(p.x, p.z), p.z, 0, p.yaw, 0));
      }
    }
  scatterLod(group, (b) => T.wall(b, 'near'), (b) => T.wall(b, 'far'), walls, 18, high ? 13 : 7, moving, true);
  scatterLod(group, (b) => T.pillar(b, 'near'), (b) => T.pillar(b, 'far'), pillars, 30, 14, moving, true);
  scatterLod(group, (b) => T.fence(b, 'near'), (b) => T.fence(b, 'far'), rails, 30, 16, moving, true);

  // ---------- construções ----------
  /** Construção com duas versões, trocadas a `reach` metros. A sombra vem de `shadowOnly`. */
  const building = (x: number, z: number, m: THREE.Matrix4, reach: number, draw: (b: Builder) => void) => {
    const [near, far] = [new Builder(), new Builder()];
    near.at(m, () => draw(near));
    T.fromAfar(() => far.at(m, () => draw(far)));
    const [a, c] = [near.mesh(false), far.mesh(false)];
    group.add(a, c);
    moving.push((_t, eye) => {
      a.visible = Math.hypot(x - eye.x, z - eye.z) < reach;
      c.visible = !a.visible;
    });
  };
  /** As construções têm muitas pedrinhas e telhas; a sombra delas sai de umas poucas caixas invisíveis. */
  const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const shadowOnly = (m: THREE.Matrix4, boxes: number[][]) => {
    const b = new Builder();
    b.at(m, () => { for (const [x, y, z, w, h, d] of boxes) b.add(new THREE.BoxGeometry(w, h, d), '#000', 1, mat(x, y, z)); });
    const mesh = new THREE.Mesh(b.build(), unseen);
    mesh.castShadow = true;
    group.add(mesh);
  };
  {
    building(houseAt.x, houseAt.z, mat(houseAt.x, height(houseAt.x, houseAt.z) - 0.05, houseAt.z, 0, houseYaw, 0), high ? 42 : 26, T.farmhouse);
    shadowOnly(mat(houseAt.x, 0, houseAt.z, 0, houseYaw, 0), [[-2.2, 3.4, 0, 12, 6.2, 8], [-2.2, 7.2, 0, 7, 1.6, 4], [-3.5, 8.6, 0, 4.4, 3.4, 4.4], [4.6, 3.5, 1.4, 6.8, 2, 8], [4.6, 1.8, -0.4, 6, 3.4, 4], [10.2, 4.1, 2.6, 5, 0.6, 5.6], [1.5, 0.6, 10.1, 22, 1, 0.8]]);
  }
  {
    const yaw = Math.atan2(track.at(396, 0).x - mill.x, track.at(396, 0).z - mill.z);
    const y = height(mill.x, mill.z);
    const b = new Builder();
    b.at(mat(mill.x, y, mill.z, 0, yaw, 0, 1.25), () => T.windmill(b));
    group.add(b.mesh());
    const s = new Builder();
    T.sails(s);
    const blades = s.mesh();
    blades.scale.setScalar(1.25);
    blades.rotation.order = 'YXZ';
    blades.position.set(mill.x + Math.sin(yaw) * T.HUB.z * 1.25, y + T.HUB.y * 1.25, mill.z + Math.cos(yaw) * T.HUB.z * 1.25);
    blades.rotation.y = yaw;
    group.add(blades);
    moving.push((t) => (blades.rotation.z = -t * 0.45));
  }
  // povoado: quatro casas em volta do poço
  for (const [dx, dz, w, h, d, yaw] of [[-8, 6, 7.5, 3.7, 5.6, 0.25], [7.5, 7, 7, 5.8, 5.6, -0.3], [-7, -8, 7, 5.6, 5.6, 0.5], [8.5, -7, 8, 3.7, 5.6, -0.45]]) {
    const [x, z] = [hamlet.x + dx, hamlet.z + dz];
    building(x, z, mat(x, 0.3, z, 0, yaw, 0), high ? 38 : 24, (b) => T.cottage(b, w, h, d, Math.round(w * 10 + dx)));
    shadowOnly(mat(x, 0.3, z, 0, yaw, 0), [[0, h / 2, 0, w, h, d], [0, h + 0.3, 0, w + 0.8, 0.6, d + 0.8], [0, h + 1, 0, w * 0.6, 0.9, d * 0.5]]);
  }
  chunks.prop(hamlet.x, hamlet.z, 0.4, 1, T.well, 0.35);
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9 + 0.3;
    chunks.prop(hamlet.x + Math.cos(a) * 3.6, hamlet.z + Math.sin(a) * 3.2, a, 1, i % 3 ? T.pot : T.barrel, 0.35);
  }
  // vila do campanário, de frente para quem chega pela reta do moinho
  const towards = Math.atan2(120 - HILL.x, 112 - HILL.z);
  {
    const b = new Builder();
    b.at(mat(HILL.x, HILL.h, HILL.z, 0, towards, 0, 1.15), () => T.village(b));
    group.add(b.mesh(false));
  }
  for (const [x, z, yaw] of [[62, 205, 2.6], [-58, 62, 1.2], [250, 150, -2.2], [40, -42, 0.3], [185, -40, 0], [258, 40, -1.6]]) {
    const b = new Builder();
    b.at(mat(x, height(x, z), z, 0, yaw, 0, 1.1), () => T.lonelyHouse(b));
    group.add(b.mesh(false));
    busy.push([x, z, 9]);
  }

  // ---------- portal da largada ----------
  {
    const p = track.at(4);
    const yaw = Math.atan2(-p.tx, -p.tz);
    building(p.x, p.z, mat(p.x, 0, p.z, 0, yaw, 0), high ? 34 : 22, (b) => T.vineGate(b, GATE_X));
    shadowOnly(mat(p.x, 0, p.z, 0, yaw, 0), [[-GATE_X, 3.6, 0, 1.8, 7.2, 1.8], [GATE_X, 3.6, 0, 1.8, 7.2, 1.8], [0, 7.9, 0, GATE_X * 2 + 3, 0.9, 2.4], [0, 9.3, 1.4, 8.8, 3.1, 0.6]]);
    const sign = createSign(track.data.name.toUpperCase(), '#fff3d6', '#7a2f63');
    sign.position.set(p.x - p.tx * 0.9, 0, p.z - p.tz * 0.9);
    sign.rotation.y = yaw;
    group.add(sign);
    for (const lat of [-GATE_X, GATE_X]) {
      const q = track.at(4, lat);
      busy.push([q.x, q.z, 3]);
    }
  }

  // ---------- parreiras ----------
  const vines: THREE.Matrix4[] = [];
  const addVine = (m: THREE.Matrix4) => {
    const [x, z] = [m.elements[12], m.elements[14]];
    if (!free(x, z, 1.4)) return;
    vines.push(m);
  };
  // fileiras que acompanham a pista por fora: antes da casa grande e na reta da largada
  for (const [lat, a, c] of [[-13.1, 352, 384], [-16.4, 350, 386], [-19.7, 350, 382], [-13.1, 414, L - 4], [-16.4, 416, L - 4], [-19.7, 420, L - 2], [-13.4, 12, 46], [-16.7, 12, 48], [-20, 12, 46]]) follow(lat, a, c, T.VINE, addVine);
  // o vinhedo do meio, em fileiras retas
  for (let j = 0; j < 9; j++) {
    const z = vineyard.z - 14 + j * 3.7;
    for (let x = vineyard.x - 24; x < vineyard.x + 9; x += T.VINE) if (field(x, z) > 14 && field(x + T.VINE, z) > 14) addVine(span(x, z, x + T.VINE, z, T.VINE));
  }
  for (const m of vines) busy.push([m.elements[12], m.elements[14], 1.5]);
  scatterLod(group, (b) => T.vine(b, 'near'), (b) => T.vine(b, 'far'), vines, 15, high ? 9 : 5, moving, true);
  // encostas plantadas ao longe
  const slopes: THREE.Matrix4[] = [];
  for (const [cx, cz, w, d, turn] of [[52, 178, 46, 34, 0.5], [150, 176, 50, 26, 0.1], [-22, 112, 40, 34, -0.5], [100, -22, 56, 30, -0.1], [246, 92, 40, 40, 1.2], [10, 20, 34, 30, 0.9]]) {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    for (let v = -d / 2; v < d / 2; v += 4) for (let u = -w / 2; u < w / 2; u += 4.4) {
      const [x, z] = [cx + u * c - v * s, cz + u * s + v * c];
      const [x1, z1] = [x + 4.4 * c, z + 4.4 * s];
      if (field(x, z) > -24 || !free(x, z, 3)) continue;
      slopes.push(span(x, z, x1, z1, 4.4));
    }
    busy.push([cx, cz, Math.min(w, d) / 2]);
  }
  scatter(group, T.vineDistant, slopes, false);

  // ---------- fardos de feno ----------
  const bales: THREE.Matrix4[] = [];
  for (const [s, lat, yaw] of [[366, 15, 0.5], [378, 17, 1.0], [391, 14.6, -0.4], [404, 19, 0.7], [416, 15, 0.2], [352, 20, 1.3], [428, 21, -0.7], [338, 15.5, 0.4], [324, 15, 1.1]]) {
    const p = facing(s, lat);
    if (!free(p.x, p.z, 1.2) || wheat(p.x, p.z) < 0.6) continue;
    bales.push(mat(p.x, height(p.x, p.z) - 0.05, p.z, 0, p.yaw + yaw, 0, 1.12));
    busy.push([p.x, p.z, 1.7]);
  }
  scatterLod(group, (b) => T.hayBale(b, 'near'), (b) => T.hayBale(b, 'far'), bales, 24, 26, moving, true);

  // ---------- árvores ----------
  const spin = (x: number, z: number, k: number, stretch = 1) => mat(x, height(x, z) - 0.05, z, 0, r() * 6.28, 0, k, k * stretch, k);
  const tall: THREE.Matrix4[] = [];
  const olives: THREE.Matrix4[] = [];
  const shade: THREE.Matrix4[] = [];
  const plant = (list: THREE.Matrix4[], x: number, z: number, k: number, rad: number, stretch = 1) => {
    if (!free(x, z, rad) || Math.abs(field(x, z)) < 11.6 + rad) return;
    list.push(spin(x, z, k, stretch));
    busy.push([x, z, rad]);
  };
  // árvores de sombra: duas na chegada da casa grande, como na moldura da ilustração, e outras pela volta
  for (const [s, lat] of [[367, -25], [20, 17], [118, -16], [196, 16], [268, -16.5], [330, -16.5], [452, 18]]) {
    const p = track.at(s, lat);
    plant(shade, p.x, p.z, 0.92 + r() * 0.15, 1.6);
  }
  /** Lado de dentro diante do trigal: fica aberto, para o moinho e os fardos aparecerem como na ilustração. */
  const open = (s: number, lat: number) => lat > 0 && s > 322 && s < 446;
  // ciprestes em trios
  for (let s = 14, i = 0; s < L; s += 15.5, i++) {
    const side = i % 3 === 2 ? 1 : -1;
    // nada tapa a casa grande
    if (open(s, side) || (side < 0 && s > 374 && s < 420)) continue;
    for (let k = 0; k < 3; k++) {
      const p = track.at(s + (k - 1) * 3.6, side * (15.5 + (k % 2) * 2.2 + (i % 2) * 3));
      plant(tall, p.x, p.z, 0.85 + r() * 0.25, 1.1, 0.85 + r() * 0.35);
    }
  }
  // atrás da casa grande e em volta do moinho
  for (const [dx, dz] of [[-13, -6], [-9, -8.5], [-4, -9.5], [3, -9.5], [8, -8], [12.5, -6.5]]) {
    const [c, s] = [Math.cos(houseYaw), Math.sin(houseYaw)];
    const [x, z] = [houseAt.x + dx * c + dz * s, houseAt.z - dx * s + dz * c];
    tall.push(spin(x, z, 1.15, 1.05 + r() * 0.3));
  }
  for (const a of [0.2, 0.9, 3.6, 4.4]) plant(tall, mill.x + Math.cos(a) * 11, mill.z + Math.sin(a) * 11, 1, 1.1, 1.1);
  for (let s = 6, i = 0; s < L; s += 21, i++) {
    if (open(s, i % 2 ? 1 : -1)) continue;
    const p = track.at(s, (i % 2 ? 1 : -1) * (17 + (i % 3) * 3));
    plant(olives, p.x, p.z, 0.85 + r() * 0.35, 2.7);
  }
  for (let i = 0; i < 26; i++) plant(olives, 30 + r() * 98, 30 + r() * 95, 0.9 + r() * 0.3, 3);
  scatterLod(group, (b) => T.shadeTree(b, 'near'), (b) => T.shadeTree(b, 'far'), shade, 30, high ? 20 : 10, moving, true);
  scatterLod(group, (b) => T.cypress(b, 'near'), (b) => T.cypress(b, 'far'), tall, 22, high ? 20 : 10, moving, true);
  scatterLod(group, (b) => T.olive(b, 'near'), (b) => T.olive(b, 'far'), olives, 30, high ? 17 : 8, moving, true);

  // colinas: ciprestes em fila, olivais e moitas, sempre na versão simples
  const farTall: THREE.Matrix4[] = [];
  const farRound: THREE.Matrix4[] = [];
  const [cv, sv] = [Math.cos(towards), Math.sin(towards)];
  for (const [u, v] of [[-32, 6], [-35, 3], [-38, 6], [-29, -7], [-22, -11], [-19, -11], [38, 6], [41, 3], [36, -5], [26, -7], [29, -9], [-9, 13], [12, 15], [25, 13], [-20, 15], [44, 8]]) {
    const [x, z] = [HILL.x + u * 1.15 * cv + v * 1.15 * sv, HILL.z - u * 1.15 * sv + v * 1.15 * cv];
    farTall.push(spin(x, z, 1.25 + r() * 0.35, 1.1));
  }
  for (let i = 0; i < 40; i++) {
    const a = i * 2.4;
    const q = 30 + (i % 9) * 3;
    farRound.push(spin(HILL.x + Math.cos(a) * q * 1.2, HILL.z + Math.sin(a) * q, 1.7 + r() * 1.3, 0.85));
  }
  for (let n = 0, i = 0; i < 500 && n < (high ? 34 : 20); i++) {
    const [x, z] = [X0 + r() * SIZE, Z0 + r() * SIZE];
    const sd = field(x, z);
    if (sd > -30 || sd < -145 || !free(x, z, 9)) continue;
    n++;
    busy.push([x, z, 9]);
    const turn = r() * 3.14;
    for (let k = 0; k < 6; k++) {
      const q = (k - 2.5) * (n % 3 ? 3.4 : 5.5);
      const [px, pz] = [x + Math.cos(turn) * q + r(), z + Math.sin(turn) * q + r()];
      if (n % 3) farTall.push(spin(px, pz, 0.95 + r() * 0.5, 1.05));
      else farRound.push(spin(px, pz, 1.6 + r() * 1.4, 0.9));
    }
  }
  scatter(group, (b) => T.cypress(b, 'far'), farTall, false);
  scatter(group, (b) => T.bush(b, 'far'), farRound, false);

  // ---------- moitas e papoulas ----------
  const bushes: THREE.Matrix4[] = [];
  const reds: THREE.Matrix4[] = [];
  for (let i = 0, n = 0; i < 2600 && n < (high ? 330 : 190); i++) {
    const s = r() * L;
    const side = r() < 0.5 ? -1 : 1;
    // as papoulas nascem em manchas, dos dois lados do muro
    const patch = Math.sin(s * 0.16 + side) > 0.1;
    const near = r() < 0.38;
    const lat = side * (near ? 8.2 + r() * 1.3 : 11.9 + r() ** 1.4 * 6);
    const p = track.at(s, lat);
    if (Math.abs(field(p.x, p.z)) < (near ? 8 : 11.6) || !free(p.x, p.z, 0.45)) continue;
    if (Math.abs(track.delta(s, 0)) < 14 && near) continue;
    if (!near && wheat(p.x, p.z) > 0.2 && Math.abs(lat) > 12.8) continue;
    if (near || i % 4) {
      if (!patch) continue;
      reds.push(spin(p.x, p.z, near ? 0.8 + r() * 0.25 : 1.15 + r() * 0.5));
      busy.push([p.x, p.z, 0.45]);
    } else {
      const k = (open(s, lat) ? 0.6 : 0.85) + r() * (open(s, lat) ? 0.3 : 0.7);
      bushes.push(spin(p.x, p.z, k));
      busy.push([p.x, p.z, k]);
    }
    n++;
  }
  // canteiros junto da casa grande e do moinho
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * 6.283;
    const [x, z] = [mill.x + Math.cos(a) * 7.6, mill.z + Math.sin(a) * 7.6];
    reds.push(spin(x, z, 1.3));
    const p = track.at(HOUSE_S - 14 + i * 1.1, -(9.9 + (i % 3) * 0.45));
    if (i % 3 !== 1) reds.push(spin(p.x, p.z, 1.1 + r() * 0.3));
  }
  scatterLod(group, (b) => T.bush(b, 'near'), (b) => T.bush(b, 'far'), bushes, 24, high ? 15 : 8, moving, false);
  scatterLod(group, (b) => T.poppies(b, 'near'), (b) => T.poppies(b, 'far'), reds, 16, high ? 9 : 4, moving, false);

  group.add(createTufts(track, high ? 13000 : 3600, moving, (x, z) => height(x, z) > 0.3 || wheat(x, z) > 0.2 || !free(x, z, -0.6), '#a7b440'));
  const motes = createMotes(high ? 70 : 30);
  group.add(motes.points);
  moving.push(motes.update);

  chunks.addTo(group);
  const sky = createSunset();
  moving.push((_t, eye) => sky.dome.position.set(eye.x, 0, eye.z));
  return { group, curb: CURB, haze: HAZE, sky, update: (t, eye) => moving.forEach((fn) => fn(t, eye)) };
}

/** Grama dourada pelo sol, trigal em sulcos e talhões de cores diferentes nas colinas. */
function createGround(height: (x: number, z: number) => number, wheat: (x: number, z: number) => number, field: (x: number, z: number) => number): THREE.Group {
  const axis = (from: number, a: number, b: number, to: number) => {
    const out: number[] = [];
    for (let v = from; v < a; v += 9) out.push(v);
    for (let v = a; v < b; v += 2.4) out.push(v);
    for (let v = b; v <= to; v += 9) out.push(v);
    return out;
  };
  const xs = axis(-300, 5, 222, 520);
  const zs = axis(-300, 5, 150, 470);
  const w = xs.length;
  const pos = new Float32Array(w * zs.length * 3);
  const crop = new Float32Array(w * zs.length * 2);
  zs.forEach((z, j) => xs.forEach((x, i) => {
    pos.set([x, height(x, z), z], (i + j * w) * 3);
    // segundo canal: 0 perto da pista, 1 nas colinas
    crop.set([wheat(x, z), smooth(-24, -60, field(x, z))], (i + j * w) * 2);
  }));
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
  full.setAttribute('crop', new THREE.BufferAttribute(crop, 2));
  full.setIndex(faces(0, w - 1, 0, zs.length - 1));
  full.computeVertexNormals();

  const surf = surfaceTexture(512, turfHeight(512), 1.6, noiseCanvas(512, [96, 48, 24, 8], 3));
  const m = new THREE.MeshStandardMaterial({ color: '#93a528', roughness: 0.95 });
  m.userData.textures = [surf];
  m.onBeforeCompile = (s) => {
    s.uniforms.surf = { value: surf };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 crop;\nvarying vec3 vSpot;\nvarying vec2 vCrop;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position; vCrop = crop;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSpot;\nvarying vec2 vCrop;\nuniform sampler2D surf;')
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        vec3 fine = texture2D(surf, vSpot.xz * 0.23).rgb;
        float mid = texture2D(surf, vSpot.xz * 0.031).a;
        float wide = texture2D(surf, vSpot.xz * 0.0063 + 0.37).a;
        diffuseColor.rgb = mix(diffuseColor.rgb * vec3(0.66, 0.84, 0.75), diffuseColor.rgb * vec3(1.28, 1.12, 0.95), smoothstep(0.35, 0.65, wide * 0.6 + mid * 0.4));
        // talhões das colinas: pasto claro, verde e dourado
        float plot = texture2D(surf, vSpot.xz * 0.0031 + 0.11).b;
        vec3 hill = mix(vec3(0.25, 0.34, 0.06), vec3(0.50, 0.47, 0.10), smoothstep(0.42, 0.56, plot));
        hill = mix(hill, vec3(0.74, 0.50, 0.13), smoothstep(0.58, 0.63, plot));
        diffuseColor.rgb = mix(diffuseColor.rgb, hill * (0.85 + 0.3 * mid), vCrop.y * 0.85);
        diffuseColor.rgb *= 0.76 + 0.48 * fine.b;
        // trigal: sulcos ondulados
        float gold = smoothstep(0.35, 0.62, vCrop.x + (fine.b - 0.5) * 0.5);
        float furrow = sin((vSpot.z * 0.86 + vSpot.x * 0.5 + 1.3 * sin(vSpot.x * 0.13)) * 2.1);
        vec3 straw = mix(vec3(0.62, 0.33, 0.055), vec3(0.95, 0.63, 0.17), 0.5 + 0.38 * furrow + (fine.b - 0.5) * 0.9);
        diffuseColor.rgb = mix(diffuseColor.rgb, straw, gold);`,
      )
      .replace('#include <normal_fragment_maps>', 'vec2 bump = (fine.rg - 0.5) * 0.9;\nnormal = normalize(normal + (viewMatrix * vec4(bump.x, 0.0, bump.y, 0.0)).xyz);');
    softEdges(s, 0.16);
  };
  const out = new THREE.Group();
  const [cols, rows] = [5, 4];
  for (let q = 0; q < rows; q++)
    for (let p = 0; p < cols; p++) {
      const idx = faces(Math.floor((p * (w - 1)) / cols), Math.floor(((p + 1) * (w - 1)) / cols), Math.floor((q * (zs.length - 1)) / rows), Math.floor(((q + 1) * (zs.length - 1)) / rows));
      const g = new THREE.BufferGeometry();
      for (const name of ['position', 'normal', 'crop']) g.setAttribute(name, full.getAttribute(name));
      g.setIndex(idx);
      const bounds = new THREE.Box3();
      const at = new THREE.Vector3();
      for (const i of idx) bounds.expandByPoint(at.fromArray(pos, i * 3));
      g.boundingBox = bounds;
      g.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());
      const mesh = new THREE.Mesh(g, m);
      mesh.receiveShadow = true;
      out.add(mesh);
    }
  return out;
}
