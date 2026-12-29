// Cenário da Neve no Chile. Um vale nevado cercado pela cordilheira: no miolo ficam o chalé, os picos e o vale de
// pinheiros; por fora, casinhas, bonecos de neve e o morro onde sobe o teleférico, que cruza por cima da pista.
import * as THREE from 'three';
import type { Track } from '../game/track';
import { createClouds } from './sky';
import { createCrags, createRange } from './snowPeaks';
import * as S from './snowProps';
import { Chunks, createSign, GATE_X, scatterLod, signedDistance, smooth, type SkyLook, type World } from './scenery';
import { Builder, mat, rng, softEdges, toyMaterial, tube } from './toy';
import { addCurbs, createRoad, noiseCanvas, surfaceTexture } from './trackMesh';

const X0 = -130;
const Z0 = -130;
const SIZE = 480;
const CURB = 0.36;
const HAZE = { color: '#bcdcfb', near: 110, far: 620 };
const HILL = { x: -52, z: 52, h: 23, r: 62 };

export function createNeve(track: Track, quality: 'high' | 'low'): World {
  const group = new THREE.Group();
  const r = rng(707);
  const chunks = new Chunks();
  const moving: ((t: number, eye: THREE.Vector3) => void)[] = [];
  const high = quality === 'high';
  const [lodge, valley, peaks] = track.data.landmarks;

  // ---------- terreno ----------
  const field = signedDistance(track, X0, Z0, SIZE);
  const height = (x: number, z: number): number => {
    const sd = field(x, z);
    const d = Math.abs(sd);
    // ondas fofas logo depois da cerca
    const fluff = 0.5 + 0.5 * Math.sin(x * 0.31 + 1.7 * Math.sin(z * 0.12)) * Math.cos(z * 0.27 + 1.3 * Math.sin(x * 0.15));
    let h = (0.9 * smooth(10.8, 14, d) + 1.3 * smooth(13, 21, d)) * fluff;
    if (sd > 0) {
      h *= 1 - 0.85 * smooth(17, 11, Math.hypot(x - lodge.x, z - lodge.z));
      return h + 2.2 * smooth(24, 12, Math.hypot(x - peaks.x, z - peaks.z));
    }
    const roll = 0.62 + 0.4 * Math.sin(x * 0.036 + 0.7) * Math.cos(z * 0.043) + 0.22 * Math.sin(x * 0.075 - z * 0.05);
    h += smooth(16, 110, d) * 15 * roll;
    const k = smooth(HILL.r, 6, Math.hypot(x - HILL.x, (z - HILL.z) * 0.85)) * smooth(13, 42, d);
    return h + (HILL.h - h) * k;
  };
  const snowfield = createGround(height, high);
  group.add(snowfield);
  group.add(createRange(115, 75, high));
  group.add(createCrags(peaks.x, peaks.z, height(peaks.x, peaks.z) - 1.4));

  // ---------- pista ----------
  const road = createRoad(track, { color: '#ffffff', dash: false, sand: 0, paint: { main: PACKED_SNOW } });
  group.add(road.mesh);
  moving.push((t) => (road.time.value = t));
  addCurbs(
    chunks.put, track, [S.SCARLET, S.CREAM],
    [[-0.52, 0.0], [-0.5, 0.24], [-0.36, 0.35], [0, 0.375], [0.36, 0.35], [0.5, 0.24], [0.52, -0.05]], 6.56, 3,
  );
  {
    const n = Math.round(track.length / 4.2);
    const step = track.length / n;
    for (const lat of [-10.6, 10.6])
      for (let i = 0; i < n; i++) {
        const a = track.at(i * step, lat);
        const c = track.at((i + 1) * step, lat);
        chunks.put(a.x, a.z, (b) => S.snowFence(b, a.x, a.z, c.x, c.z));
      }
  }

  const busy: [number, number, number][] = [];
  const free = (x: number, z: number, rad: number) => busy.every(([a, b, q]) => (a - x) ** 2 + (b - z) ** 2 > (q + rad) ** 2);
  const facing = (s: number, lat: number) => {
    const p = track.at(s, lat);
    return { ...p, yaw: Math.atan2(p.tz * lat, -p.tx * lat) };
  };
  for (const [dx, q] of [[0, 14], [-12, 10], [12, 10]]) busy.push([peaks.x + dx, peaks.z + 3, q]);

  // ---------- portal da largada ----------
  {
    const p = track.at(4);
    const yaw = Math.atan2(-p.tx, -p.tz);
    chunks.prop(p.x, p.z, yaw, 1, (b) => S.snowGate(b, GATE_X));
    const sign = createSign(track.data.name.toUpperCase(), '#fff6e2', '#1f4f96');
    // a placa comum fica a 9,3 m; aqui ela pende do arco
    sign.position.set(p.x + p.tx * 0.32, S.SIGN_Y - 9.3, p.z + p.tz * 0.32);
    sign.rotation.y = yaw;
    group.add(sign);
    for (const lat of [-GATE_X, GATE_X]) {
      const q = track.at(4, lat);
      busy.push([q.x, q.z, 3.2]);
    }
  }

  // ---------- chalé da montanha ----------
  const smokes: THREE.Vector3[] = [];
  {
    const look = track.at(462, 0);
    const yaw = Math.atan2(look.x - lodge.x, look.z - lodge.z) - 0.25;
    const at = mat(lodge.x, height(lodge.x, lodge.z) - 0.1, lodge.z, 0, yaw, 0, 1.3);
    const b = new Builder();
    b.at(at, () => S.chalet(b));
    group.add(b.mesh());
    smokes.push(S.CHALET_SMOKE.clone().applyMatrix4(at));
    busy.push([lodge.x, lodge.z, 15]);
  }

  // ---------- casinhas ----------
  const homes: [number, number, string, string][] = [
    [30, -21, '#c4392f', '#a65a2e'], [57, -23, '#2f6fb3', '#b5392f'], [96, -20, '#e0a02c', '#c4392f'], [150, -22, '#2f6fb3', '#b5392f'],
    [186, -21, '#c4392f', '#e0a02c'], [246, -22, '#e0a02c', '#2f6fb3'], [290, -23, '#2f6fb3', '#b5392f'], [338, -21, '#c4392f', '#a65a2e'],
    [385, -22, '#e0a02c', '#c4392f'], [424, -21, '#2f6fb3', '#b5392f'], [250, 22, '#c4392f', '#e0a02c'], [350, 21, '#2f6fb3', '#b5392f'], [418, 23, '#c4392f', '#e0a02c'],
  ];
  homes.forEach(([s, lat, wall, annex], i) => {
    const p = facing(s, lat);
    if (Math.abs(field(p.x, p.z)) < 16) return;
    busy.push([p.x, p.z, 6.8]);
    const k = 1.25 + (i % 3) * 0.1;
    const yaw = p.yaw + (lat < 0 ? -0.45 : 0.45);
    chunks.prop(p.x, p.z, yaw, k, (b) => S.cottage(b, wall, annex), height(p.x, p.z) - 0.35);
    if (i % 3 === 0) smokes.push(new THREE.Vector3(1.35, 6.3, -0.8).applyMatrix4(mat(p.x, height(p.x, p.z) - 0.35, p.z, 0, yaw, 0, k)));
  });
  // vilarejo na encosta, visto de longe
  for (const [x, z, wall] of [[-14, 96, '#e0a02c'], [-24, 14, '#c4392f'], [40, -28, '#2f6fb3'], [170, -20, '#c4392f'], [246, 60, '#e0a02c'], [60, 178, '#c4392f'], [150, 186, '#2f6fb3']] as const) {
    if (!free(x, z, 6)) continue;
    busy.push([x, z, 6.5]);
    chunks.prop(x, z, Math.atan2(115 - x, 75 - z), 1.35, (b) => S.cottage(b, wall, '#a65a2e', false), height(x, z) - 0.6);
  }
  group.add(createSmoke(smokes, moving));

  // ---------- teleférico ----------
  {
    const low = new THREE.Vector3(88, 0, 58);
    const top = new THREE.Vector3(HILL.x, 0, HILL.z);
    const dir = top.clone().sub(low).normalize();
    const yaw = Math.atan2(dir.x, dir.z);
    const spots = [0, 0.27, 0.66, 1].map((t) => low.clone().lerp(top, t));
    const tall = [4.6, 12.5, 12, 4.6];
    const line = spots.map((p, i) => new THREE.Vector3(p.x, height(p.x, p.z) + tall[i], p.z));
    chunks.prop(low.x, low.z, yaw, 1, (b) => S.station(b, 4.6), height(low.x, low.z));
    chunks.prop(top.x, top.z, yaw + Math.PI, 1.25, (b) => S.station(b, 4.6 / 1.25), height(top.x, top.z));
    busy.push([low.x, low.z, 6.5], [top.x, top.z, 8]);
    for (const i of [1, 2]) {
      chunks.prop(spots[i].x, spots[i].z, yaw, 1, (b) => S.pylon(b, tall[i]), height(spots[i].x, spots[i].z));
      busy.push([spots[i].x, spots[i].z, 2]);
    }
    /** Altura do cabo, com a barriga entre as torres. */
    const cable = (t: number, out: THREE.Vector3) => {
      const q = Math.min(2, [0.27, 0.66].filter((v) => t > v).length);
      const [a, c] = [[0, 0.27, 0.66][q], [0.27, 0.66, 1][q]];
      const k = (t - a) / (c - a);
      out.lerpVectors(line[q], line[q + 1], k);
      out.y -= Math.sin(k * Math.PI) * 0.9;
      return out;
    };
    const side = new THREE.Vector3(dir.z, 0, -dir.x).multiplyScalar(S.LIFT_ARM);
    const b = new Builder();
    const v = new THREE.Vector3();
    for (const s of [-1, 1]) b.add(tube(Array.from({ length: 31 }, (_, i) => cable(i / 30, v).addScaledVector(side, s).toArray()), 0.06, 60, 5), '#4b4f57', 0.5);
    group.add(b.mesh(false));
    const seat = new Builder();
    S.chair(seat);
    const n = 14;
    const chairs = new THREE.InstancedMesh(seat.build(), toyMaterial(), n);
    chairs.castShadow = true;
    chairs.frustumCulled = false;
    group.add(chairs);
    const m = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const one = new THREE.Vector3(1.1, 1.1, 1.1);
    const seconds = line[0].distanceTo(line[3]) / 2.6;
    moving.push((t) => {
      for (let i = 0; i < n; i++) {
        const k = (i / n + t / seconds / 2) % 1;
        const up = k < 0.5;
        cable(up ? k * 2 : 2 - k * 2, v).addScaledVector(side, up ? 1 : -1);
        turn.setFromEuler(euler.set(Math.sin(t * 1.1 + i * 2) * 0.05, yaw + (up ? 0 : Math.PI), 0, 'YXZ'));
        chairs.setMatrixAt(i, m.compose(v, turn, one));
      }
      chairs.instanceMatrix.needsUpdate = true;
    });
  }

  // ---------- bonecos de neve ----------
  const men: Record<'red' | 'blue', THREE.Matrix4[]> = { red: [], blue: [] };
  [12, 44, 80, 118, 140, 172, 204, 232, 262, 300, 322, 360, 400, 436, 452].forEach((s, i) => {
    const lat = i % 3 === 1 ? 14.2 : -(13.8 + (i % 2) * 0.8);
    const p = facing(s, lat);
    if (!free(p.x, p.z, 1.7)) return;
    busy.push([p.x, p.z, 2]);
    const k = 1.15 + (i % 3) * 0.14;
    // meio virado para quem vem chegando
    men[i % 2 ? 'blue' : 'red'].push(mat(p.x, height(p.x, p.z) - 0.12, p.z, 0, p.yaw + (lat < 0 ? -0.6 : 0.6), 0, k));
  });
  for (const [kind, wool] of [['red', '#d3282b'], ['blue', '#2f86cf']] as const)
    scatterLod(group, (b) => S.snowman(b, wool, 'near'), (b) => S.snowman(b, wool, 'far'), men[kind], 20, high ? 24 : 14, moving, true);

  // ---------- estandartes ----------
  {
    const cloths = ['#d5302f', '#f09a1e'].map((c) => {
      const b = new Builder();
      S.bannerCloth(b, c);
      return b.build();
    });
    const list: { x: number; y: number; z: number; yaw: number; k: number }[][] = [[], []];
    for (let s = 24, i = 0; s < track.length - 10; s += 21.5, i++) {
      const lat = (i % 2 ? 1 : -1) * 12.3;
      const p = track.at(s, lat);
      if (!free(p.x, p.z, 0.8)) continue;
      busy.push([p.x, p.z, 0.9]);
      // de frente para quem vem, com o pano para fora da pista
      const yaw = Math.atan2(-p.tx, -p.tz) + (lat > 0 ? Math.PI : 0);
      const y = height(p.x, p.z) - 0.1;
      chunks.prop(p.x, p.z, yaw, 1.1, S.bannerPole, y);
      list[i % 3 === 2 ? 1 : 0].push({ x: p.x, y, z: p.z, yaw, k: i });
    }
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const at = new THREE.Vector3();
    const size = new THREE.Vector3(1.1, 1.1, 1.1);
    cloths.forEach((geo, c) => {
      const flags = new THREE.InstancedMesh(geo, toyMaterial(), list[c].length);
      flags.castShadow = true;
      flags.frustumCulled = false;
      group.add(flags);
      moving.push((t) => {
        list[c].forEach((f, i) => flags.setMatrixAt(i, m.compose(at.set(f.x, f.y, f.z), q.setFromEuler(e.set(0, f.yaw + Math.sin(t * 1.6 + f.k * 1.7) * 0.16, 0)), size)));
        flags.instanceMatrix.needsUpdate = true;
      });
    });
  }

  // ---------- pinheiros ----------
  const trees: THREE.Matrix4[] = [];
  /** Frente do chalé: fica aberta para ele aparecer desde a largada. */
  const porch = (x: number, z: number) => x > 48 && x < 106 && z > lodge.z + 6 && z < 124;
  const plant = (x: number, z: number, k: number) => {
    busy.push([x, z, 1.9 * k]);
    trees.push(mat(x, height(x, z) - 0.2, z, 0, r() * 6.28, 0, k, k * (0.95 + r() * 0.2), k));
  };
  for (let s = 8, i = 0; s < track.length - 4; s += 8.6, i++) {
    const lat = (i % 3 === 2 ? 1 : -1) * (14.6 + r() * 3);
    const p = track.at(s, lat);
    const k = 0.75 + r() * 0.75;
    if (Math.abs(field(p.x, p.z)) > 13.4 && !porch(p.x, p.z) && free(p.x, p.z, 1.9 * k)) plant(p.x, p.z, k);
  }
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4;
    const q = 2 + Math.sqrt(i) * 3.5;
    const [x, z] = [valley.x + Math.cos(a) * q, valley.z + Math.sin(a) * q * 0.85];
    const k = 0.85 + r() * 0.75;
    if (field(x, z) > 15 && free(x, z, 1.5 * k)) plant(x, z, k);
  }
  // capões soltos no miolo
  for (let i = 0, n = 0; i < 700 && n < 24; i++) {
    const [x, z] = [40 + r() * 150, 30 + r() * 95];
    const k = 0.6 + r() * 0.65;
    if (field(x, z) < 15 || !free(x, z, 2.4 * k) || porch(x, z) || (Math.abs(z - 56) < 6 && x < 92)) continue;
    n++;
    plant(x, z, k);
  }
  for (let i = 0, n = 0; i < 2600 && n < (high ? 210 : 120); i++) {
    const x = X0 + 30 + r() * (SIZE - 90);
    const z = Z0 + 40 + r() * (SIZE - 110);
    const sd = field(x, z);
    // no morro do teleférico eles são ralos, para as cadeirinhas aparecerem
    const hill = Math.hypot(x - HILL.x, z - HILL.z) < HILL.r;
    if (sd > -20 || sd < -135 || (hill && r() < 0.55) || !free(x, z, 2.6)) continue;
    n++;
    plant(x, z, 0.9 + r() * 0.7);
  }
  scatterLod(group, (b) => S.pine(b, 'near'), (b) => S.pine(b, 'far'), trees, 26, high ? 26 : 12, moving, true);

  // ---------- montes de neve e folhagens ----------
  const drifts: THREE.Matrix4[] = [];
  const sprouts: THREE.Matrix4[] = [];
  for (let i = 0, n = 0; i < 1500 && n < (high ? 260 : 150); i++) {
    const s = r() * track.length;
    const p = track.at(s, (r() < 0.55 ? -1 : 1) * (12.4 + r() ** 1.4 * 12));
    const d = Math.abs(field(p.x, p.z));
    const k = 0.7 + r() * 0.7;
    if (d < 11.6 + k * 0.9 || !free(p.x, p.z, k * 1.1)) continue;
    n++;
    busy.push([p.x, p.z, k * 1.1]);
    const y = height(p.x, p.z);
    if (n % 3) drifts.push(mat(p.x, y - 0.1, p.z, 0, r() * 6.28, 0, k, k * (0.8 + r() * 0.5), k));
    if (n % 3 !== 1) {
      const e = n % 3 ? 1.35 * k : 0;
      const a = r() * 6.28;
      const [x, z] = [p.x + Math.cos(a) * e, p.z + Math.sin(a) * e];
      if (Math.abs(field(x, z)) > 11.4) sprouts.push(mat(x, height(x, z) - 0.05, z, 0, a, 0, 0.85 + r() * 0.55));
    }
  }
  {
    // mesmo material do chão, para o monte parecer parte dele
    const heap = new THREE.Group();
    scatterLod(heap, (b) => S.drift(b, 'near'), (b) => S.drift(b, 'far'), drifts, 32, high ? 24 : 12, moving, false);
    const same = (snowfield.children[0] as THREE.Mesh).material;
    for (const o of heap.children) (o as THREE.Mesh).material = same;
    group.add(heap);
  }
  scatterLod(group, (b) => S.sprout(b, 'near'), (b) => S.sprout(b, 'far'), sprouts, 32, high ? 20 : 12, moving, false);

  const flakes = createFlakes(high ? 170 : 80);
  group.add(flakes.points);
  moving.push(flakes.update);

  chunks.addTo(group);
  return {
    group,
    curb: CURB,
    haze: HAZE,
    sky: createAlpineSky(),
    dust: ['#f4f8ff', '#cfe0fb'],
    update: (t, eye) => moving.forEach((fn) => fn(t, eye)),
  };
}

/** Céu de montanha com o sol à vista. O chão claro do mapa de luz devolve azul para as sombras da neve. */
function createAlpineSky(): SkyLook {
  const light = new THREE.Vector3(0.6, 0.62, 0.42).normalize();
  const make = (env: number) => new THREE.Mesh(
    new THREE.SphereGeometry(400, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: { sun: { value: light }, env: { value: env } },
      vertexShader: /* glsl */ `varying vec3 vDir;
        void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.99999; }`,
      fragmentShader: /* glsl */ `varying vec3 vDir; uniform vec3 sun; uniform float env;
        void main() {
          vec3 d = normalize(vDir);
          float h = max(d.y, 0.0);
          vec3 c = mix(vec3(0.60, 0.86, 1.05), vec3(0.15, 0.50, 1.05), smoothstep(0.0, 0.34, h));
          c = mix(c, vec3(0.05, 0.27, 0.88), smoothstep(0.28, 0.95, h));
          float a = acos(clamp(dot(d, sun), -1.0, 1.0));
          if (env > 0.5) {
            c = mix(vec3(dot(c, vec3(0.33))), c, 0.55) * 1.2 + vec3(1.0, 0.9, 0.7) * smoothstep(0.09, 0.04, a) * 12.0;
            c = mix(c, vec3(0.62, 0.65, 0.80), smoothstep(0.02, -0.12, d.y));
          } else {
            // disco, halo e raios curtos
            vec3 u = normalize(cross(sun, vec3(0.0, 1.0, 0.0)));
            float turn = atan(dot(d, cross(u, sun)), dot(d, u));
            float rays = 0.5 + 0.5 * sin(turn * 14.0) * sin(turn * 5.0 + 1.0);
            c += vec3(1.0, 0.72, 0.34) * (exp(-a * 5.0) * 0.45 + exp(-a * 13.0) * (0.7 + 0.9 * rays));
            c = mix(c, vec3(3.0, 2.8, 2.0), smoothstep(0.082, 0.070, a));
          }
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  const dome = new THREE.Group();
  const sky = make(0);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  dome.add(sky, createClouds());
  const env = new THREE.Scene();
  env.add(make(1));
  return { dome, env, ambient: 0.8, light, color: '#fff0d8', intensity: 2.75 };
}

/** Neve batida: sulcos de pneu ao longo da pista, fofa nas beiradas; as pinturas ficam azuis para aparecer. */
const PACKED_SNOW = /* glsl */ `
  vec3 rut = texture2D(surf, vec2(lat * 0.23 + 0.10 * sin(s * 0.045), s * 0.004)).rgb;
  vec3 rut2 = texture2D(surf, vec2(lat * 0.083 + 0.3 + 0.05 * sin(s * 0.03 + 1.0), s * 0.0025)).rgb;
  float worn = 1.0 - smoothstep(4.6, 6.2, abs(lat) + (fine.b - 0.5) * 1.2);
  float groove = (rut.b - 0.5) * 0.75 + (rut2.b - 0.5) * 0.6;
  vec3 packed = mix(vec3(0.80, 0.85, 0.95), vec3(0.655, 0.70, 0.86) * (1.0 + groove * 0.55), worn);
  packed *= 0.95 + 0.1 * fine.b;
  float painted = max(slot, dash * (1.0 - start));
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(packed, vec3(0.16, 0.36, 0.72), painted * wear), 1.0 - chk);
  fine.rg = mix(fine.rg, vec2(0.5) + (rut.rg - 0.5) * vec2(0.9, 0.2), worn * 0.7);
  paintRough = max(painted, chk);`;

/** Neve do vale: malha fina perto da pista, com brilhinhos e sombra azulada. */
function createGround(height: (x: number, z: number) => number, high: boolean): THREE.Group {
  const fine = high ? 2 : 3;
  const axis = (a: number, b: number) => {
    const out: number[] = [];
    for (let v = X0; v < a; v += 10) out.push(v);
    for (let v = a; v < b; v += fine) out.push(v);
    for (let v = b; v <= X0 + SIZE; v += 10) out.push(v);
    return out;
  };
  const xs = axis(0, 230);
  const zs = axis(-10, 160);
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

  const surf = surfaceTexture(256, noiseCanvas(256, [96, 48, 24, 8], 3), 1.3);
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88 });
  m.userData.textures = [surf];
  m.onBeforeCompile = (s) => {
    s.uniforms.surf = { value: surf };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSpot; varying float vUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position; vUp = normal.y;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSpot; varying float vUp;\nuniform sampler2D surf;')
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        vec3 fine = texture2D(surf, vSpot.xz * 0.19).rgb;
        float mid = texture2D(surf, vSpot.xz * 0.027).b;
        // encosta e baixada azuladas, topo dos montes claro
        float lit = clamp(smoothstep(0.80, 1.0, vUp) * 0.75 + (mid - 0.5) * 0.7 + 0.18, 0.0, 1.0);
        diffuseColor.rgb = mix(vec3(0.53, 0.61, 0.89), vec3(0.82, 0.835, 0.92), lit) * (0.94 + 0.12 * fine.b);`,
      )
      .replace('#include <normal_fragment_maps>', 'vec2 bump = (fine.rg - 0.5) * 0.4;\nnormal = normalize(normal + (viewMatrix * vec4(bump.x, 0.0, bump.y, 0.0)).xyz);')
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        // cristais que faíscam conforme a câmera anda
        vec2 cell = floor(vSpot.xz * 9.0);
        float seed = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
        vec2 off = fract(vSpot.xz * 9.0) - 0.5;
        float dist = length(vViewPosition);
        float flash = pow(0.5 + 0.5 * sin(seed * 600.0 + (cameraPosition.x + cameraPosition.z) * 1.7), 10.0);
        totalEmissiveRadiance += vec3(0.9, 0.95, 1.0) * step(0.985, seed) * flash * smoothstep(0.32, 0.05, length(off)) * (1.0 - smoothstep(10.0, 24.0, dist)) * 1.2;`,
      );
    softEdges(s, 0.1);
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

/** Bolinhas de fumaça que saem das chaminés, crescem e somem encolhendo. */
function createSmoke(from: THREE.Vector3[], moving: ((t: number, eye: THREE.Vector3) => void)[]): THREE.InstancedMesh {
  const each = 4;
  const b = new Builder();
  b.add(new THREE.IcosahedronGeometry(1, 2), '#f4f7fd', 0.85);
  const mesh = new THREE.InstancedMesh(b.build(), toyMaterial(), from.length * each);
  mesh.frustumCulled = false;
  const m = new THREE.Matrix4();
  moving.push((t) => {
    from.forEach((p, i) => {
      for (let k = 0; k < each; k++) {
        const u = (k / each + t * 0.085 + i * 0.37) % 1;
        const size = 0.3 + 1.55 * Math.sin(Math.min(1, u * 1.25) * Math.PI * 0.62) * smooth(1, 0.82, u);
        mesh.setMatrixAt(i * each + k, m.makeScale(size, size * 0.92, size).setPosition(p.x + u * u * 6.5 + Math.sin(u * 7 + i) * 0.3, p.y + 0.6 + u * 8, p.z + Math.cos(u * 6 + i) * 0.3));
      }
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
  return mesh;
}

/** Flocos esparsos caindo em volta da câmera; a caixa se repete, então poucos bastam. */
function createFlakes(count: number): { points: THREE.Points; update(t: number, eye: THREE.Vector3): void } {
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) pos.set([(i * 0.7548) % 1, (i * 0.5698) % 1, (i * 0.3247 + (i % 7) * 0.13) % 1], i * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const time = { value: 0 };
  const center = { value: new THREE.Vector3() };
  const view = { value: 600 };
  const mt = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { time, center, view },
    vertexShader: /* glsl */ `uniform float time; uniform vec3 center; uniform float view; varying float vA;
      void main() {
        vec3 box = vec3(44.0, 14.0, 44.0);
        vec3 p = position * box;
        p.y = mod(p.y - time * (0.7 + position.x * 0.5), box.y);
        p.x += sin(time * 0.6 + position.y * 40.0) * 0.8;
        p.z += cos(time * 0.5 + position.x * 45.0) * 0.8;
        p.xz = center.xz + mod(p.xz - center.xz, box.xz) - box.xz * 0.5;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        float d = -mv.z;
        vA = smoothstep(2.0, 6.0, d) * (1.0 - smoothstep(16.0, 22.0, length(p.xz - center.xz)));
        gl_Position = projectionMatrix * mv;
        gl_PointSize = 0.15 * view / max(1.0, d);
      }`,
    fragmentShader: /* glsl */ `varying float vA; void main() { float d = length(gl_PointCoord - 0.5) * 2.0;
      gl_FragColor = vec4(1.0, 1.0, 1.0, vA * 0.9 * smoothstep(1.0, 0.35, d)); }`,
  });
  const points = new THREE.Points(g, mt);
  points.frustumCulled = false;
  points.renderOrder = 4;
  points.onBeforeRender = (renderer, _s, camera) => {
    view.value = (renderer.domElement.height / 2) * camera.projectionMatrix.elements[5];
    mt.uniformsNeedUpdate = true;
  };
  return { points, update: (t, eye) => { time.value = t; center.value.copy(eye); } };
}
