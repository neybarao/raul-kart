// Cenário do Bosque Encantado. Por dentro do circuito ficam a colina do castelo, o riacho que desce até o lago do
// jardim e o bosque antigo; por fora, as árvores com rosto fecham a pista e deixam o sol passar em feixes.
import * as THREE from 'three';
import type { Track } from '../game/track';
import { createGlow, createMotes, SunShafts, type Shaft } from './forestLight';
import * as F from './forestProps';
import { Chunks, createSign, createTufts, GATE_X, scatter, scatterLod, signedDistance, smooth, type World } from './scenery';
import { Stream, type Bed, type Pond } from './stream';
import { Builder, mat, rng, softEdges, toyMaterial, tube } from './toy';
import { addCurbs, createRoad, noiseCanvas, surfaceTexture, turfHeight } from './trackMesh';

const X0 = -130;
const Z0 = -130;
const SIZE = 480;
const CURB = 0.36;
const HAZE = { color: '#a5dccb', near: 45, far: 300 };

/** Trecho em que o lado de dentro fica aberto, para o castelo aparecer como na ilustração. */
const VISTA: [number, number] = [396, 492];

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function createBosque(track: Track, quality: 'high' | 'low'): World {
  const group = new THREE.Group();
  const r = rng(303);
  const chunks = new Chunks();
  const blooms = new Chunks();
  const moving: ((t: number, eye: THREE.Vector3) => void)[] = [];
  const high = quality === 'high';
  const [fort, oldWood, garden] = track.data.landmarks;

  // ---------- terreno ----------
  const field = signedDistance(track, X0, Z0, SIZE);
  const pond: Pond = { x: garden.x - 5, z: garden.z + 7, rx: 16, rz: 12, level: -0.5 };
  const path = new THREE.CatmullRomCurve3([[70, 59], [77, 67], [83, 76], [91, 82], [99, 88], [104, 94]].map(([x, z]) => new THREE.Vector3(x, 0, z)));
  const FALLS = [[0.52, 0.565, 4.5, 2.0], [0.78, 0.83, 2.0, pond.level + 0.02]];
  const levelAt = (t: number) => FALLS.reduce((l, [a, b, from, to]) => l + (to - from) * smooth(a, b, t), FALLS[0][2]);
  const spine = Array.from({ length: 81 }, (_, i) => ({ t: i / 80, p: path.getPointAt(i / 80) }));
  const bed: Bed = {
    length: path.getLength(),
    at: (t) => {
      const p = path.getPointAt(t);
      return { x: p.x, z: p.z, level: levelAt(t), half: 1.7 + t * 1.1 };
    },
  };
  /** Distância até o riacho e o ponto dele mais próximo. */
  const toStream = (x: number, z: number): [number, number] => {
    let best = 1e9;
    let t = 0;
    for (const s of spine) {
      const d = (s.p.x - x) ** 2 + (s.p.z - z) ** 2;
      if (d < best) [best, t] = [d, s.t];
    }
    return [Math.sqrt(best), t];
  };
  const swell = (x: number, z: number) => 0.6 + 0.4 * Math.sin(x * 0.034 + 1.3) * Math.cos(z * 0.041) + 0.25 * Math.sin(x * 0.071 - z * 0.05);
  const height = (x: number, z: number): number => {
    const sd = field(x, z);
    const d = Math.abs(sd);
    if (sd <= 0) return smooth(14, 75, d) * 15 * swell(x, z);
    let h = smooth(12, 24, d) * 0.9 * swell(x * 2, z * 2);
    h += 6.2 * smooth(30, 11, Math.hypot(x - fort.x, z - fort.z));
    const [w, t] = x > 55 && x < 125 && z > 45 && z < 115 ? toStream(x, z) : [99, 0];
    if (w < 12) {
      const l = levelAt(t);
      h = mix(h, l + 0.5, smooth(9, 3, w));
      h = mix(h, l - 0.75, smooth(3.4 + t, 1.7 + t, w));
    }
    const e = Math.hypot((x - pond.x) / (pond.rx - 2), (z - pond.z) / (pond.rz - 2)) + 0.07 * Math.sin(Math.atan2(z - pond.z, x - pond.x) * 5 + 1);
    return mix(h, -1.9, smooth(1.1, 0.72, e));
  };
  group.add(createGround(height));

  const stream = new Stream(bed, pond, height, HAZE.color);
  group.add(stream.mesh);
  moving.push((t) => stream.update(t));

  // ---------- pista ----------
  const road = createRoad(track, { color: '#cf9f7c', dash: false, sand: 0, edge: [0.76, 0.53, 0.36], dapple: 0.7 });
  group.add(road.mesh);
  moving.push((t) => (road.time.value = t));
  addCurbs(
    chunks.put, track, ['#d8332e', '#fbedd2'],
    [[-0.52, 0.0], [-0.5, 0.24], [-0.36, 0.35], [0, 0.375], [0.36, 0.35], [0.5, 0.24], [0.52, -0.05]], 6.56, 3,
  );
  {
    const n = Math.round(track.length / 4.4);
    const step = track.length / n;
    for (const lat of [-10.5, 10.5])
      for (let i = 0; i < n; i++) {
        const a = track.at(i * step, lat);
        const c = track.at((i + 1) * step, lat);
        chunks.put(a.x, a.z, (b) => F.logFence(b, a.x, a.z, c.x, c.z));
      }
  }

  // o que já ocupa lugar; o riacho e o lago entram como círculos
  const busy: [number, number, number][] = [];
  for (const s of spine) if (Math.round(s.t * 80) % 5 === 0) busy.push([s.p.x, s.p.z, 3.4]);
  for (const k of [-0.55, 0, 0.55]) busy.push([pond.x + k * pond.rx, pond.z, pond.rz * (k ? 0.72 : 0.95)]);
  busy.push([fort.x, fort.z, 11.5]);
  const free = (x: number, z: number, rad: number) => busy.every(([a, b, q]) => (a - x) ** 2 + (b - z) ** 2 > (q + rad) ** 2);
  const facing = (s: number, lat: number) => {
    const p = track.at(s, lat);
    return { ...p, yaw: Math.atan2(p.tz * lat, -p.tx * lat) };
  };
  const inVista = (s: number) => track.wrap(s) > VISTA[0] && track.wrap(s) < VISTA[1];

  // ---------- castelo, ponte e cachoeira ----------
  {
    const look = track.at(446, 0);
    const yaw = Math.atan2(look.x - fort.x, look.z - fort.z);
    const y = height(fort.x, fort.z) - 0.25;
    const b = new Builder();
    let flags: { x: number; y: number; z: number }[] = [];
    b.at(mat(fort.x, y, fort.z, 0, yaw, 0, 1.12), () => (flags = F.castle(b)));
    group.add(b.mesh());
    const one = new Builder();
    F.pennant(one);
    const geo = one.build();
    flags.forEach((f, i) => {
      const m = new THREE.Mesh(geo, toyMaterial());
      m.position.set(f.x, f.y, f.z).multiplyScalar(1.12).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).add(new THREE.Vector3(fort.x, y, fort.z));
      m.scale.setScalar(1.15);
      group.add(m);
      moving.push((t) => (m.rotation.y = yaw + Math.sin(t * 1.9 + i * 2) * 0.32));
    });

    const t = 0.45;
    const p = path.getPointAt(t);
    const d = path.getTangentAt(t);
    chunks.prop(p.x, p.z, Math.atan2(d.x, d.z), 1, F.bridge, levelAt(t) + 0.55);
  }

  // pedras nas margens, mais juntas ao lado das quedas
  const stones: THREE.Matrix4[] = [];
  const rock = (x: number, z: number, k: number, sink = 0.2) => {
    stones.push(mat(x, height(x, z) + k * (0.5 - sink), z, 0, r() * 6.28, 0, k * (0.95 + r() * 0.3), k, k));
    busy.push([x, z, k]);
  };
  for (const s of spine) {
    const i = Math.round(s.t * 80);
    if (s.t > 0.96) continue;
    const fall = FALLS.some(([a, b]) => s.t > a - 0.04 && s.t < b + 0.06);
    if (!fall && i % 6) continue;
    const d = path.getTangentAt(s.t);
    for (const side of [-1, 1]) {
      const w = side * (2.6 + s.t * 1.1 + r() * 1.5);
      rock(s.p.x - d.z * w, s.p.z + d.x * w, fall ? 0.6 + r() * 1.1 : 0.6 + r() * 0.5, 0.12);
    }
  }
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * 6.283 + r() * 0.1;
    const x = pond.x + Math.cos(a) * (pond.rx - 1.6 + r() * 1.4);
    const z = pond.z + Math.sin(a) * (pond.rz - 1.6 + r() * 1.2);
    if (toStream(x, z)[0] > 3.4 && i % 5) rock(x, z, 0.6 + r() * 0.8, 0.15);
  }
  for (let i = 0; i < 40; i++) {
    const s = r() * track.length;
    const p = track.at(s, (r() < 0.6 ? -1 : 1) * (12.3 + r() * 3.5));
    const k = 0.7 + r() * 0.8;
    if (free(p.x, p.z, k)) rock(p.x, p.z, k);
  }

  // ---------- portal da largada ----------
  {
    const p = track.at(4);
    const yaw = Math.atan2(-p.tx, -p.tz);
    chunks.prop(p.x, p.z, yaw, 1, (b) => F.forestGate(b, GATE_X));
    const sign = createSign(track.data.name.toUpperCase(), '#fff3d6', '#2f6b22');
    sign.position.set(p.x - p.tx * 0.9, 0, p.z - p.tz * 0.9);
    sign.rotation.y = yaw;
    group.add(sign);
    for (const lat of [-GATE_X, GATE_X]) {
      const q = track.at(4, lat);
      busy.push([q.x, q.z, 2.4]);
    }
  }

  // ---------- árvores com rosto ----------
  const trees: Record<F.Face, THREE.Matrix4[]> = { happy: [], laugh: [], none: [] };
  const hooks: THREE.Vector3[] = [];
  const v = new THREE.Vector3();
  const plantTree = (x: number, z: number, yaw: number, k: number, face: F.Face, lights: number) => {
    const m = mat(x, height(x, z) - 0.15, z, 0, yaw, 0, k, k * (0.95 + r() * 0.12), k);
    trees[face].push(m);
    busy.push([x, z, 3.1 * k]);
    F.HOOKS.slice(0, lights).forEach((h) => hooks.push(v.set(...h).applyMatrix4(m).clone()));
  };
  const faces: F.Face[] = ['happy', 'laugh', 'happy', 'none', 'laugh', 'happy', 'none'];
  // por fora: uma fila junto da cerca, com o rosto virado para quem vem chegando
  for (let s = 16, i = 0; s < track.length - 4; s += 17.2, i++) {
    const p = facing(s, -(15.4 + (i % 3) * 1.1));
    if (!free(p.x, p.z, 2.6)) continue;
    plantTree(p.x, p.z, p.yaw - 0.55, 0.92 + (i % 4) * 0.09, faces[i % 7], i % 2 ? 3 : 2);
  }
  // por dentro, fora do trecho aberto
  for (let s = 26, i = 0; s < VISTA[0]; s += 27, i++) {
    const p = facing(s, 15.6 + (i % 2) * 1.6);
    if (!free(p.x, p.z, 3)) continue;
    plantTree(p.x, p.z, p.yaw + 0.55, 0.86 + (i % 3) * 0.09, faces[(i + 1) % 7], 3);
  }
  // bosque antigo: uma roda de árvores conversando
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 6.283 + 0.4;
    const [x, z] = [oldWood.x + Math.cos(a) * 11, oldWood.z + Math.sin(a) * 10];
    if (track.distance(x, z) > 14 && free(x, z, 2.4)) plantTree(x, z, Math.PI / 2 - a, 0.95 + (i % 3) * 0.12, faces[i % 3], 2);
  }
  // duas guardam o castelo, por trás
  for (const [dx, dz] of [[-17, 6], [-8, -17]]) if (free(fort.x + dx, fort.z + dz, 2)) plantTree(fort.x + dx, fort.z + dz, 0.9, 0.9, 'happy', 2);
  for (const face of ['happy', 'laugh', 'none'] as const)
    scatterLod(group, (b) => F.bigTree(b, face, 'near'), (b) => F.bigTree(b, face, 'far'), trees[face], 24, high ? 27 : 16, moving, true);

  // ---------- varal de lanternas atravessando a pista ----------
  for (const s of [104, 226, 352]) {
    const [a, c] = [track.at(s, -11.3), track.at(s, 11.3)];
    chunks.put(a.x, a.z, (b) => {
      for (const p of [a, c]) {
        b.add(new THREE.CylinderGeometry(0.2, 0.3, 8.4, 9), F.BARK, 0.8, mat(p.x, 4.2, p.z));
        b.at(mat(p.x, 8.3, p.z, 0, 0, 0, 0.55), () => F.puffBush(b));
      }
      const at = (t: number): [number, number, number] => [mix(a.x, c.x, t), 8.2 - 1.0 * Math.sin(t * Math.PI), mix(a.z, c.z, t)];
      b.add(tube([0, 0.25, 0.5, 0.75, 1].map(at), 0.05, 14, 5), '#c99a5c', 0.85);
      for (const t of [0.17, 0.39, 0.61, 0.83]) hooks.push(new THREE.Vector3(...at(t)));
    });
    for (const p of [a, c]) busy.push([p.x, p.z, 0.8]);
  }
  scatterLod(group, (b) => F.lantern(b, 'near'), (b) => F.lantern(b, 'far'), hooks.map((h) => mat(h.x, h.y, h.z)), 40, high ? 22 : 12, moving, true);
  group.add(createGlow(hooks.map((h) => new THREE.Vector3(h.x, h.y + F.LANTERN_GLASS.y, h.z)), F.LANTERN_GLASS));

  // ---------- cogumelos ----------
  const caps: THREE.Matrix4[] = [];
  const cap = (x: number, z: number, k: number) => {
    busy.push([x, z, 0.9 * k]);
    caps.push(mat(x, height(x, z) - 0.05, z, (r() - 0.5) * 0.12, r() * 6.28, (r() - 0.5) * 0.12, k));
  };
  /** Um grande e dois pequenos ao lado. */
  const family = (s: number, lat: number, k: number) => {
    const p = track.at(s, lat);
    if (!free(p.x, p.z, k * 1.1)) return;
    cap(p.x, p.z, k);
    const side = Math.sign(lat);
    const q = track.at(s - k * 1.35, lat - side * k * 0.55);
    cap(q.x, q.z, k * 0.48);
    const w = track.at(s + k * 1.25, lat - side * k * 0.35);
    cap(w.x, w.z, k * 0.36);
  };
  for (let s = 24.5, i = 0; s < track.length - 6; s += 17.2, i++) family(s, -(13.2 + (i % 2) * 0.7), 1.15 + (i % 3) * 0.35);
  for (let s = 12, i = 0; s < track.length - 6; s += 27, i++) family(s, 13.4 + (i % 2) * 0.8, 1.2 + ((i + 1) % 3) * 0.32);
  // roda das fadas no jardim e cogumelos do bosque antigo
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 6.283;
    cap(garden.x + 16 + Math.cos(a) * 3.6, garden.z - 6 + Math.sin(a) * 3.6, 0.65 + (i % 3) * 0.2);
    if (i < 5) cap(oldWood.x + Math.cos(a * 1.8) * 4, oldWood.z + Math.sin(a * 1.8) * 4, 0.9 + (i % 3) * 0.6);
  }
  scatterLod(group, (b) => F.mushroom(b), (b) => F.mushroom(b, 'far'), caps, 30, high ? 22 : 14, moving, true);

  // ---------- moitas, folhagens e flores ----------
  const spin = (x: number, z: number, k: number) => mat(x, height(x, z) - 0.05, z, 0, r() * 6.28, 0, k, k * (0.9 + r() * 0.25), k);
  const bushes: THREE.Matrix4[] = [];
  const leaves: THREE.Matrix4[] = [];
  const kinds: F.FlowerKind[] = ['purple', 'white', 'yellow', 'pink'];
  const clump = (x: number, z: number, yaw: number, kind: F.FlowerKind, k: number) => {
    blooms.prop(x, z, yaw, k, (b) => {
      for (let j = 0; j < 3; j++) b.at(mat((j - 1) * 0.62 + (r() - 0.5) * 0.2, 0, r() * 0.5, 0, (r() - 0.5) * 0.9, 0, 0.8 + r() * 0.45), () => F.flower(b, kind));
    }, height(x, z));
  };
  for (let i = 0, n = 0; i < 2600 && n < (high ? 430 : 230); i++) {
    const side = r() < 0.55 ? -1 : 1;
    const s = r() * track.length;
    const lat = side * (11.6 + r() ** 1.3 * 8);
    const p = facing(s, lat);
    if (Math.abs(field(p.x, p.z)) < 11.4) continue;
    const kind = i % 5;
    if (!free(p.x, p.z, kind < 2 ? 1 : 0.6)) continue;
    // na frente do castelo, só plantas baixas
    if (side > 0 && inVista(s) && kind < 2 && r() < 0.6) continue;
    n++;
    if (kind < 2) {
      const k = 0.95 + r() * 0.85;
      bushes.push(spin(p.x, p.z, k));
      busy.push([p.x, p.z, k * 0.95]);
    } else if (kind === 2) {
      leaves.push(spin(p.x, p.z, 0.95 + r() * 0.5));
      busy.push([p.x, p.z, 0.75]);
    } else {
      clump(p.x, p.z, p.yaw, kinds[Math.floor(r() * 4)], 1.2 + r() * 0.5);
      busy.push([p.x, p.z, 0.8]);
    }
  }
  // jardim encantado: canteiros em volta do lago e na colina do castelo
  for (let i = 0; i < (high ? 90 : 50); i++) {
    const a = i * 2.4;
    const q = 1.08 + (i % 9) * 0.11;
    const [x, z] = [pond.x + Math.cos(a) * pond.rx * q, pond.z + Math.sin(a) * pond.rz * q];
    if (field(x, z) < 11.6 || !free(x, z, 0.5)) continue;
    busy.push([x, z, 0.7]);
    if (i % 4 === 3) leaves.push(spin(x, z, 1 + r() * 0.4));
    else clump(x, z, Math.PI / 2 - a, kinds[i % 4], 1.35);
  }
  for (let i = 0; i < 70; i++) {
    const a = i * 2.4;
    const q = 11.5 + (i % 8) * 1.7;
    const [x, z] = [fort.x + Math.cos(a) * q, fort.z + Math.sin(a) * q];
    if (!free(x, z, 0.4)) continue;
    busy.push([x, z, 0.9]);
    // diante do portão, só flores
    if (i % 3 && Math.cos(a - Math.atan2(garden.z + 30 - fort.z, garden.x + 30 - fort.x)) < 0.75) bushes.push(spin(x, z, 1 + r() * 0.7));
    else clump(x, z, 0.9, kinds[i % 4], 1.4);
  }
  scatterLod(group, F.puffBush, F.puffBushFar, bushes, 24, high ? 20 : 12, moving, false);
  scatterLod(group, (b) => F.broadLeaf(b, 'near'), (b) => F.broadLeaf(b, 'far'), leaves, 40, high ? 20 : 10, moving, false);
  for (const seed of [1, 4]) scatter(group, (b) => F.stone(b, seed), stones.filter((_, i) => (i % 2 ? 1 : 4) === seed), true);

  // ---------- mata ao fundo ----------
  const back: THREE.Matrix4[] = [];
  for (let i = 0; i < 3000 && back.length < (high ? 330 : 180); i++) {
    const x = X0 + 45 + r() * (SIZE - 105);
    const z = Z0 + 45 + r() * (SIZE - 110);
    const sd = field(x, z);
    if (sd > 0 ? sd < 26 || !free(x, z, 9) || (x < 135 && z > 60) : sd > -23 || sd < -125 || !free(x, z, 3)) continue;
    const k = 0.95 + r() * 0.6;
    busy.push([x, z, 3 * k]);
    back.push(spin(x, z, k));
  }
  scatterLod(group, (b) => F.backTree(b, 'near'), (b) => F.backTree(b, 'far'), back, 26, high ? 14 : 4, moving, false);

  group.add(createTufts(track, high ? 13000 : 3600, moving, (x, z) => height(x, z) > 0.25 || height(x, z) < -0.05, '#78bb2c'));

  // ---------- raios de sol e luzinhas ----------
  const shafts: Shaft[] = [];
  for (let s = 9, i = 0; s < track.length; s += high ? 11.5 : 23, i++) {
    // o pé do feixe cai na beira da pista, alternando os lados
    const p = track.at(s, (i % 2 && !inVista(s) ? 1 : -1) * (7.5 + r() * 6));
    shafts.push({ x: p.x, y: height(p.x, p.z) - 0.5, z: p.z, width: 5 + r() * 3.5, length: 14 + r() * 3 });
  }
  for (const [x, z] of [[oldWood.x, oldWood.z], [oldWood.x + 6, oldWood.z - 5]]) shafts.push({ x, y: height(x, z) - 0.5, z, width: 8, length: 16 });
  const light = new SunShafts(shafts);
  group.add(light.mesh);
  moving.push((t) => light.update(t));
  const motes = createMotes(high ? 150 : 70);
  group.add(motes.points);
  moving.push(motes.update);

  chunks.addTo(group);
  blooms.addTo(group, false);
  return {
    group,
    curb: CURB,
    haze: HAZE,
    update: (t, eye) => moving.forEach((fn) => fn(t, eye)),
    lighten: () => light.thin(),
  };
}

/** Grama da floresta: fina perto do riacho, larga ao longe, com terra e musgo misturados. */
function createGround(height: (x: number, z: number) => number): THREE.Group {
  const axis = (from: number, a: number, b: number, c: number, d: number, to: number) => {
    const out: number[] = [];
    for (let v = from; v < a; v += 10) out.push(v);
    for (let v = a; v < b; v += 2.5) out.push(v);
    for (let v = b; v < c; v += 1) out.push(v);
    for (let v = c; v < d; v += 2.5) out.push(v);
    for (let v = d; v <= to; v += 10) out.push(v);
    return out;
  };
  const xs = axis(X0, 0, 65, 130, 230, X0 + SIZE);
  const zs = axis(Z0, 0, 55, 120, 160, Z0 + SIZE);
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
  const m = new THREE.MeshStandardMaterial({ color: '#68a626', roughness: 0.95 });
  m.userData.textures = [surf];
  m.onBeforeCompile = (s) => {
    s.uniforms.surf = { value: surf };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSpot;\nuniform sampler2D surf;')
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        vec3 fine = texture2D(surf, vSpot.xz * 0.23).rgb;
        float mid = texture2D(surf, vSpot.xz * 0.031).a;
        float wide = texture2D(surf, vSpot.xz * 0.0063 + 0.37).a;
        diffuseColor.rgb = mix(diffuseColor.rgb * vec3(0.62, 0.82, 0.7), diffuseColor.rgb * vec3(1.25, 1.1, 0.9), smoothstep(0.35, 0.65, wide * 0.6 + mid * 0.4));
        diffuseColor.rgb *= 0.74 + 0.5 * fine.b;
        // leito e margem do lago
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.22, 0.12), smoothstep(-0.25, -0.6, vSpot.y));`,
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
      out.add(mesh);
    }
  return out;
}
