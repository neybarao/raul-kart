// Cenário do Aquário Azul: um salão de pedra e vidro no fundo do mar. Por fora da pista corre uma parede de tanques; no
// trecho do túnel ela dá lugar ao vidro curvo e o mar chega até a beira da pista. No meio ficam os dois tanques redondos
// e a rotunda de arcos.
import * as THREE from 'three';
import type { Track } from '../game/track';
import { Fauna, type Species } from './aquarioFauna';
import * as A from './aquarioProps';
import { createBubbles, createHalos, createSea, glassMaterial, groundMaterial, seaTextures, tankWaterMaterial, tide, wetRoad } from './aquarioWater';
import { box } from './props';
import { createSign, Chunks, GATE_X, scatterLod, smooth, type SkyLook, type World } from './scenery';
import { Builder, extrude, mat, rng, starShape, tube } from './toy';
import { addCurbs, createRoad } from './trackMesh';

const CURB = 0.36;
const CENTER = { x: 116, z: 86 };
const HAZE = { color: '#0f78b4', near: 50, far: 250 };
/** Trecho coberto pelo vidro, igual ao da planta. */
const TUNNEL: [number, number] = [196, 258];
/** Paredes que fecham o salão antes e depois do túnel. */
const ENDS: [number, number] = [195.4, 258.6];
const WALL = -18;
const REEF = 25;
const TOP = 18;
const TUBE = { rx: 11.5, ry: 8.6 };

export function createAquario(track: Track, quality: 'high' | 'low'): World {
  const group = new THREE.Group();
  const r = rng(606);
  const high = quality === 'high';
  const chunks = new Chunks();
  const lights = new Chunks();
  const moving: ((t: number, eye: THREE.Vector3) => void)[] = [];
  const halos: THREE.Vector3[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const bubbles: { x: number; y: number; z: number; rise: number }[] = [];
  const fauna = new Fauna();
  const [fishTank, , coralTank] = track.data.landmarks;
  const L = track.length;
  /** Peça opaca e peça acesa no mesmo lugar. */
  const both = (x: number, z: number, yaw: number, k: number, fn: (b: Builder, glow: Builder) => void, y = 0) => {
    const m = mat(x, y, z, 0, yaw, 0, k);
    chunks.put(x, z, (b) => lights.put(x, z, (g) => b.at(m, () => g.at(m, () => fn(b, g)))));
  };
  const crossYaw = (s: number) => {
    const p = track.at(s);
    return Math.atan2(-p.tx, -p.tz);
  };
  const facing = (s: number, lat: number) => {
    const p = track.at(s, lat);
    return { ...p, yaw: Math.atan2(p.tz * lat, -p.tx * lat) };
  };
  const inTunnel = (s: number, pad = 0) => track.wrap(s) > ENDS[0] - pad && track.wrap(s) < ENDS[1] + pad;

  // ---------- pista e piso ----------
  const sea = seaTextures();
  const posts = Math.round(L / 13 / 2) * 2;
  const lampGap = L / posts;
  const road = createRoad(track, { color: '#59627f', dash: false, sand: 0, edge: [0.80, 0.62, 0.44] });
  wetRoad(road.mesh, sea, lampGap);
  group.add(road.mesh);
  addCurbs(
    chunks.put, track, ['#c9282a', '#fbdcb0'],
    [[-0.52, 0.0], [-0.5, 0.24], [-0.36, 0.35], [0, 0.375], [0.36, 0.35], [0.5, 0.24], [0.52, -0.05]], 6.56, 3,
  );
  const floor = groundMaterial(sea, '#50628a', lampGap);
  const slab = new THREE.PlaneGeometry(250, 170).rotateX(-Math.PI / 2).translate(CENTER.x, -0.03, CENTER.z);
  slab.getAttribute('uv').array.fill(99);
  const n = Math.round(L / 2.4);
  const strips: THREE.BufferGeometry[] = [slab];
  for (const side of [-1, 1] as const) {
    const g = A.sweep(track, 0, L, 0, 1, () => (side < 0 ? [[-18.4, 0], [-12, 0.01], [-6.4, 0.02]] : [[6.4, 0.02], [11, 0.01], [16.5, 0]]), n);
    // aqui o uv é (deslocamento lateral, distância), como no asfalto
    const uv = g.getAttribute('uv');
    const lats = side < 0 ? [-18.4, -12, -12, -6.4] : [6.4, 11, 11, 16.5];
    for (let i = 0; i < uv.count; i++) uv.setXY(i, lats[i % 4], uv.getX(i));
    strips.push(g);
  }
  const ground = new THREE.Mesh(A.joined(strips), floor);
  ground.receiveShadow = true;
  group.add(ground);

  // ---------- corrimão com lâmpadas ----------
  for (const side of [-1, 1])
    for (let i = 0; i < posts; i++) {
      const s = i * lampGap;
      const lat = side * 10.6;
      const p = track.at(s, lat);
      const covered = inTunnel(s, 1);
      if (!covered || i % 2 === 0) {
        both(p.x, p.z, 0, covered ? 0.8 : 1, (b, g) => A.bollard(b, g));
        halos.push(new THREE.Vector3(p.x, 1.3, p.z));
      }
      if (covered || inTunnel(s + lampGap, 1)) continue;
      const parts = 3;
      for (let k = 0; k < parts; k++) {
        const [a, c] = [track.at(s + (k * lampGap) / parts, lat), track.at(s + ((k + 1) * lampGap) / parts, lat)];
        const yaw = Math.atan2(c.x - a.x, c.z - a.z);
        chunks.put(a.x, a.z, (b) => {
          b.add(box(0.44, 0.4, Math.hypot(c.x - a.x, c.z - a.z) + 0.1, 0.14), '#f0d2ae', 0.5, mat((a.x + c.x) / 2, 0.98, (a.z + c.z) / 2, 0, yaw, 0));
          if (k) b.add(box(0.4, 0.86, 0.5, 0.08), A.SAND_DARK, 0.6, mat(a.x, 0.42, a.z, 0, yaw, 0));
        });
      }
    }

  // ---------- parede de tanques ----------
  /** Moldura inferior com janelinhas acesas. */
  const footing = (path: A.Path, s0: number, s1: number, lat: number, dir: 1 | -1, cuts: number) => {
    const mid = path.at((s0 + s1) / 2, lat);
    chunks.put(mid.x, mid.z, (b) => b.add(A.sweep(path, s0, s1, lat, dir, () => A.FOOT, cuts), (_p, q, o) => o.set(q.y > 0.5 ? '#3c62a4' : A.NAVY), 0.42));
    const m = Math.max(1, Math.round(Math.abs(s1 - s0) / 2.7));
    const w = (s1 - s0) / m;
    lights.put(mid.x, mid.z, (g) => {
      for (let i = 0; i < m; i++) g.add(A.sweep(path, s0 + (i + 0.14) * w, s0 + (i + 0.86) * w, lat, dir, A.flat(0.31, 1.06, 0.46), 1), A.AQUA);
    });
  };
  const band = (path: A.Path, s0: number, s1: number, lat: number, dir: 1 | -1, prof: () => number[][], cuts: number, color: string) => {
    const mid = path.at((s0 + s1) / 2, lat);
    chunks.put(mid.x, mid.z, (b) => b.add(A.sweep(path, s0, s1, lat, dir, prof, cuts), color, 0.48));
  };
  const star = (x: number, y: number, z: number, yaw: number, k: number) =>
    both(x, z, yaw, k, (b, g) => {
      b.add(extrude(starShape(1), 0.2, 0.16), '#e8901c', 0.4);
      g.add(extrude(starShape(0.84), 0.52, 0.08), (_p, _n, o) => o.setRGB(1.5, 0.62, 0.04));
    }, y);
  /**
   * Arcos de pedra lado a lado: enchem a parede de `lat` entre o vão e a altura `hi`.
   * Devolve o meio de cada arco, para pendurar as estrelas.
   */
  const arcade = (path: A.Path, s0: number, s1: number, lat: number, dir: 1 | -1, count: number, hi: number, seg: number) => {
    const w = (s1 - s0) / count;
    const pier = 0.13;
    const open = (t: number) => {
      const u = (t - 0.5) / (0.5 - pier);
      return Math.abs(u) >= 1 ? 2.6 : 2.6 + (hi - 3.7) * Math.sqrt(1 - u * u);
    };
    const mids: number[] = [];
    for (let i = 0; i < count; i++) {
      const a = s0 + i * w;
      const mid = path.at(a + w / 2, lat);
      mids.push(a + w / 2);
      chunks.put(mid.x, mid.z, (b) => {
        const e = 0.004;
        // pés dos dois lados e o pano em volta do arco
        for (const [f, t] of [[0, pier], [1 - pier, 1]]) b.add(A.sweep(path, a + f * w, a + t * w, lat, dir, () => [[-0.5, hi], [0.5, hi], [0.5, 0], [-0.5, 0]], 2), A.SAND, 0.7);
        b.add(A.sweep(path, a + pier * w, a + (1 - pier) * w, lat, dir, (t) => {
          const y = open(pier + e + t * (1 - 2 * pier - 2 * e));
          return [[-0.5, hi], [0.5, hi], [0.5, y], [-0.5, y]];
        }, seg), '#3563ad', 0.5);
        // anel aceso no alto do pé, como nas colunas
        const foot = path.at(a, lat);
        lights.put(mid.x, mid.z, (g) => g.add(box(w * pier * 1.6, 0.34, 1.16, 0.1), A.WARM_SOFT, 1, mat(foot.x, 3.4, foot.z, 0, Math.atan2(-foot.tz, foot.tx), 0)));
        const pts: [number, number, number][] = [];
        for (let k = 0; k <= 12; k++) {
          const g = -Math.cos((k / 12) * Math.PI) * (0.5 - pier);
          const p = path.at(a + (0.5 + g) * w, lat + dir * 0.5);
          pts.push([p.x, 2.6 + (hi - 3.7) * Math.sin((k / 12) * Math.PI), p.z]);
        }
        const [p0, p1] = [pts[0], pts[12]];
        b.add(tube([[p0[0], 0, p0[2]], [p0[0], 1.4, p0[2]], ...pts, [p1[0], 1.4, p1[2]], [p1[0], 0, p1[2]]], 0.36, high ? 34 : 24, 7), '#f0cba4', 0.6);
      });
    }
    return mids;
  };

  const span = L - (ENDS[1] - ENDS[0]);
  const bays = 18;
  const bay = span / bays;
  const PATTERN = ['tank', 'tank', 'arcade'];
  for (let i = 0; i < bays; i++) {
    const [s0, s1] = [ENDS[1] + i * bay, ENDS[1] + (i + 1) * bay];
    const mid = (s0 + s1) / 2;
    footing(track, s0, s1, WALL, 1, 8);
    glass.push(A.sweep(track, s0, s1, WALL, 1, A.flat(0, TOP, 1.6), 8));
    if (PATTERN[i % 3] === 'arcade') {
      for (const s of arcade(track, s0, s1, WALL + 0.7, 1, 2, 9.4, high ? 16 : 10)) {
        const p = track.at(s, WALL + 1.6);
        star(p.x, 8.9, p.z, Math.atan2(-p.tz, p.tx), 0.95);
      }
    } else {
      const p = track.at(mid, WALL + 0.1);
      chunks.put(p.x, p.z, (b) => b.add(box(0.36, 8, 0.36, 0.1), A.NAVY_DARK, 0.45, mat(p.x, 5.4, p.z)));
    }
    // galeria: viga clara entre dois frisos, com corrimão e luzinhas
    band(track, s0, s1, WALL, 1, A.trim(8.9, 9.7, 0.95), 8, A.NAVY);
    band(track, s0, s1, WALL, 1, A.trim(9.7, 10.7, 0.75), 8, A.SAND);
    band(track, s0, s1, WALL + 0.45, 1, A.trim(11.45, 11.7, 0.13, 0.05), 6, '#f0d2ae');
    const p = track.at(mid, WALL);
    for (let k = 1; k < 6; k++) {
      const q = track.at(s0 + (k / 6) * bay, WALL + 0.45);
      chunks.put(p.x, p.z, (b) => b.add(box(0.22, 0.9, 0.22, 0.05), A.SAND_DARK, 0.6, mat(q.x, 11.1, q.z)));
      if (k % 2) lights.put(p.x, p.z, (g) => g.add(new THREE.CapsuleGeometry(0.2, 0.35, 3, 8), A.WARM, 1, mat(q.x, 11.9, q.z)));
    }
    band(track, s0, s1, WALL, 1, A.trim(TOP - 0.2, TOP + 1.3, 0.8, 0.3), 8, A.NAVY);
    chunks.put(p.x, p.z, (b) => b.add(box(0.4, 7.4, 0.4, 0.1), A.NAVY_DARK, 0.45, mat(p.x, 14.2, p.z)));
  }
  for (let i = 0; i <= bays; i++) {
    const s = ENDS[1] + i * bay;
    const p = track.at(s, WALL + 0.9);
    const yaw = Math.atan2(-p.tz, p.tx);
    both(p.x, p.z, yaw, 1, (b, g) => A.column(b, g, TOP));
    halos.push(new THREE.Vector3(p.x + Math.sin(yaw) * 1.7, 3.2, p.z + Math.cos(yaw) * 1.7));
    // arco de pedra sobre a pista, uma coluna sim, outra não
    if (i % 2 === 0 || i === bays || Math.abs(track.delta(s, 0)) < 12) continue;
    const half = (WALL + 0.9 - 15.2) / -2;
    const c = track.at(s, WALL + 0.9 + half);
    both(c.x, c.z, crossYaw(s), 1, (b, g) => A.vault(b, g, half, 8.6, 6.4));
    const q = track.at(s, 15.2);
    both(q.x, q.z, yaw + Math.PI, 0.94, (b, g) => A.column(b, g, 10));
  }

  // ---------- túnel ----------
  {
    const ribs = 9;
    const at = (s: number, a: number): [number, number, number] => {
      const p = track.at(s, -Math.cos(a) * TUBE.rx);
      return [p.x, 1.2 + Math.sin(a) * TUBE.ry, p.z];
    };
    for (let i = 0; i < ribs; i++) {
      const s = TUNNEL[0] + ((TUNNEL[1] - TUNNEL[0]) * i) / (ribs - 1);
      const end = i === 0 || i === ribs - 1;
      const p = track.at(s);
      chunks.put(p.x, p.z, (b) => b.add(A.hoop(TUBE.rx - 0.1, TUBE.ry - 0.1, end ? 1.0 : 0.42, end ? 1.7 : 0.6, high ? 30 : 20, end ? 0.24 : 0.08), A.NAVY, 0.38, mat(p.x, 1.2, p.z, 0, crossYaw(s), 0)));
      // sapata que fecha a ponta da mureta
      if (end) for (const lat of [-1, 1]) {
        const q = track.at(s, lat * (TUBE.rx + 0.42));
        chunks.put(q.x, q.z, (b) => b.add(box(1.9, 2.0, 2.0, 0.2), A.NAVY, 0.42, mat(q.x, 0.95, q.z, 0, crossYaw(s), 0)));
      }
    }
    for (const k of [0.2, 0.4, 0.6, 0.8]) {
      const pts = Array.from({ length: 13 }, (_, i) => at(TUNNEL[0] + ((TUNNEL[1] - TUNNEL[0]) * i) / 12, k * Math.PI));
      chunks.put(pts[6][0], pts[6][2], (b) => b.add(tube(pts, 0.13, 24, 6), A.NAVY, 0.4));
    }
    // vidro curvo
    const [m, w] = [24, 18];
    const g = new THREE.PlaneGeometry(1, 1, w, m);
    const pos = g.getAttribute('position');
    for (let j = 0; j <= m; j++)
      for (let i = 0; i <= w; i++) {
        const s = TUNNEL[0] + ((TUNNEL[1] - TUNNEL[0]) * j) / m;
        pos.setXYZ(i + j * (w + 1), ...at(s, (i / w) * Math.PI));
        g.getAttribute('uv').setXY(i + j * (w + 1), s, (i / w) * 26);
      }
    g.computeVertexNormals();
    glass.push(g);
    for (const side of [-1, 1] as const) for (let i = 0; i < 4; i++) {
      const w4 = (TUNNEL[1] - TUNNEL[0]) / 4;
      footing(track, TUNNEL[0] + i * w4, TUNNEL[0] + (i + 1) * w4, side * TUBE.rx, side < 0 ? 1 : -1, 4);
    }
    // recife por dentro do circuito: parede de vidro virada para o salão
    for (let i = 0; i < 3; i++) {
      const [s0, s1] = [0, 1].map((k) => ENDS[0] + ((ENDS[1] - ENDS[0]) * (i + k)) / 3);
      footing(track, s0, s1, REEF, 1, 5);
      band(track, s0, s1, REEF, 1, A.trim(10.4, 12, 0.8, 0.3), 5, A.NAVY);
      glass.push(A.sweep(track, s0, s1, REEF, 1, A.flat(0, 10.5, 1.6), 5));
    }
    // fachadas: vidro dos dois lados da boca do túnel, com viga e estrelas
    ENDS.forEach((s, e) => {
      const c = track.at(s);
      const yaw = crossYaw(s);
      const face: 1 | -1 = e ? -1 : 1;
      // caminho reto que atravessa a pista
      const across: A.Path = { at: (u, o = 0) => ({ x: c.x - c.tz * u - c.tx * o, z: c.z + c.tx * u - c.tz * o, tx: -c.tz, tz: c.tx }) };
      for (const [u0, u1] of [[WALL, -TUBE.rx - 0.4], [TUBE.rx + 0.4, REEF]]) {
        footing(across, u0, u1, 0, face, 1);
        glass.push(A.sweep(across, u0, u1, 0, face, A.flat(0, 11.2, 1.6), 1));
      }
      band(across, WALL + 0.6, REEF, 0, face, A.trim(11.2, 12.1, 0.6, 0.2), 1, A.NAVY);
      for (const u of [-14.6, 0, 14.6]) {
        const p = across.at(u, face * 0.8);
        star(p.x, 11.7, p.z, yaw + (e ? Math.PI : 0), u ? 0.75 : 1.1);
      }
      for (const u of [REEF]) {
        const p = across.at(u);
        both(p.x, p.z, yaw + Math.PI / 2, 1, (b, g2) => A.column(b, g2, 12.6));
      }
    });
  }

  // ---------- tanques redondos ----------
  const vat = (x: number, z: number, R: number, h: number) => {
    const path = A.ring(x, z, R);
    const round = 2 * Math.PI * R;
    for (let i = 0; i < 4; i++) {
      const [a, c] = [(i / 4) * round, ((i + 1) / 4) * round];
      footing(path, a, c, 0, 1, 12);
      band(path, a, c, 0, 1, A.trim(h, h + 1.5, 0.9, 0.35), 12, A.NAVY);
      band(path, a, c, 0, 1, A.trim(h + 1.5, h + 2.0, 0.6, 0.15), 12, A.SAND);
      const p = path.at((a + c) / 2);
      lights.put(p.x, p.z, (g) => { for (let k = 0; k < 3; k++) g.add(A.sweep(path, a + ((k + 0.2) / 3) * (c - a), a + ((k + 0.8) / 3) * (c - a), 0, 1, A.flat(0.93, h + 0.95, h + 0.6), 4), A.WARM_SOFT); });
    }
    glass.push(A.sweep(path, 0, round, 0, 1, A.flat(0, h, 1.6), 48));
    const water = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.1, R - 0.1, h - 0.9, 40, 6, true).translate(0, (h + 1) / 2, 0), tankWaterMaterial(sea, h));
    water.position.set(x, 0, z);
    group.add(water);
    const lid = new THREE.Mesh(new THREE.CircleGeometry(R, 40).rotateX(-Math.PI / 2).translate(0, h + 1.9, 0), new THREE.MeshBasicMaterial({ color: '#1fb4dc' }));
    lid.position.set(x, 0, z);
    group.add(lid);
  };
  vat(fishTank.x, fishTank.z, 13, 9.5);
  vat(coralTank.x, coralTank.z, 11, 8.5);

  // rotunda: arcos embaixo, aquário panorâmico em cima
  const hall = { x: 117, z: 90, r: 12 };
  {
    const path = A.ring(hall.x, hall.z, hall.r);
    const round = 2 * Math.PI * hall.r;
    for (const s of arcade(path, 0, round, 0, 1, 8, 8.2, high ? 14 : 10)) {
      const p = path.at(s, 0.95);
      star(p.x, 7.6, p.z, Math.atan2(-p.tz, p.tx), 0.85);
    }
    for (let i = 0; i < 4; i++) {
      const [a, c] = [(i / 4) * round, ((i + 1) / 4) * round];
      band(path, a, c, 0, 1, A.trim(8.2, 9.0, 0.9), 12, A.NAVY);
      band(path, a, c, 0, 1, A.trim(9.0, 9.8, 0.7), 12, A.SAND);
      band(path, a, c, 0, 1, A.trim(14.6, 15.9, 0.8, 0.3), 12, A.NAVY);
    }
    glass.push(A.sweep(path, 0, round, 0, 1, A.flat(-0.2, 14.8, 9.8), 40));
    const water = new THREE.Mesh(new THREE.CylinderGeometry(hall.r - 0.7, hall.r - 0.7, 14.8, 40, 6, true).translate(0, 7.4, 0), tankWaterMaterial(sea, 15));
    water.position.set(hall.x, 0, hall.z);
    group.add(water);
    chunks.put(hall.x, hall.z, (b) => {
      b.add(new THREE.LatheGeometry([[12.4, 15.8], [11.4, 17.2], [8.5, 19], [4.5, 20.3], [0, 20.8]].map(([a, y]) => new THREE.Vector2(a, y)), 32), '#2f62ad', 0.4, mat(hall.x, 0, hall.z));
      for (let i = 0; i < 8; i++) b.add(new THREE.CylinderGeometry(0.16, 0.16, 5, 6), A.NAVY_DARK, 0.45, mat(...((p) => [p.x, 12.2, p.z] as [number, number, number])(path.at((i / 8) * round))));
    });
    star(hall.x, 22.6, hall.z, 0, 2);
    star(hall.x, 22.6, hall.z, Math.PI / 2, 2);
  }

  // ---------- fundo do mar ----------
  /** Onde a areia começa, por fora: na parede do salão ou na beira do túnel. */
  const shore = (s: number) => (inTunnel(s) ? TUBE.rx + 0.2 : -WALL + 0.1);
  const bed = (x: number, z: number, d: number) => 1.15 + 3.6 * smooth(2, 34, d) + 0.35 * Math.sin(x * 0.21) * Math.cos(z * 0.24) * smooth(0, 5, d);
  const beds: THREE.BufferGeometry[] = [];
  const bedGrid = (s0: number, s1: number, m: number, w: number, lat: (s: number, k: number) => number, depth: (lat: number, s: number) => number, flip: boolean) => {
    const g = new THREE.PlaneGeometry(1, 1, w, m);
    const pos = g.getAttribute('position');
    for (let j = 0; j <= m; j++)
      for (let i = 0; i <= w; i++) {
        const s = s0 + ((s1 - s0) * j) / m;
        const l = lat(s, i / w);
        const p = track.at(s, l);
        pos.setXYZ(i + j * (w + 1), p.x, bed(p.x, p.z, depth(l, s)), p.z);
      }
    if (flip) { const ix = g.index!; for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, a); } }
    g.computeVertexNormals();
    beds.push(g);
  };
  const outer = (a: number, b: number, m: number, from: number) => bedGrid(a, b, m, 12, (_s, k) => -(from + (62 - from) * k ** 1.6), (l) => -l - from, false);
  outer(ENDS[1], ENDS[0] + L, 130, -WALL + 0.1);
  outer(ENDS[0], ENDS[1], 26, TUBE.rx + 0.2);
  bedGrid(ENDS[0], ENDS[1], 26, 6, (_s, k) => TUBE.rx + 0.2 + (REEF - TUBE.rx - 0.3) * k, () => 1.5, true);
  for (const [t, R] of [[fishTank, 13], [coralTank, 11]] as const) {
    const g = new THREE.CircleGeometry(R - 0.1, 36).rotateX(-Math.PI / 2).translate(t.x, 1.5, t.z);
    beds.push(g);
  }
  const sand = new THREE.Mesh(A.joined(beds), groundMaterial(sea, '#7fc3bd', 0));
  sand.receiveShadow = true;
  group.add(sand);

  // corais em moitas de várias cores
  type Kind = 'pink' | 'coral' | 'yellow' | 'magenta' | 'brain' | 'kelp' | 'rock' | 'orange';
  const plants: Record<Kind, THREE.Matrix4[]> = { pink: [], coral: [], yellow: [], magenta: [], brain: [], kelp: [], rock: [], orange: [] };
  const plant = (kind: Kind, x: number, y: number, z: number, k: number) => plants[kind].push(mat(x, y - 0.12 * k, z, 0, r() * 6.28, 0, k, k * (0.9 + r() * 0.25), k));
  const SETS: Kind[][] = [['pink', 'yellow', 'kelp', 'rock'], ['brain', 'magenta', 'yellow', 'kelp'], ['rock', 'kelp', 'orange', 'magenta'], ['coral', 'brain', 'kelp', 'yellow'], ['rock', 'pink', 'kelp', 'kelp']];
  const reef = (s: number, lat: number, i: number, k: number, y?: number) => {
    const set = SETS[i % SETS.length];
    set.forEach((kind, j) => {
      const ds = (j - 1.5) * 2.1 * k + (r() - 0.5);
      const p = track.at(s + ds, lat + (r() - 0.5) * 2.2);
      const from = Math.max(0, Math.abs(lat) - shore(s));
      plant(kind, p.x, y ?? bed(p.x, p.z, from), p.z, k * (0.85 + r() * 0.5) * (kind === 'kelp' ? 1.25 : 1));
    });
  };
  const gap = high ? 8.6 : 12;
  for (let s = 0, i = 0; s < L; s += gap, i++) {
    if (Math.abs(s - ENDS[0]) < 4 || Math.abs(s - ENDS[1]) < 4) continue;
    const from = shore(s);
    reef(s, -(from + 3.2 + (i % 3) * 0.9), i, 1.15);
    if (i % 2) reef(s + 3, -(from + 9 + (i % 5)), i + 2, 1.9);
    if (i % 3 === 0) reef(s, -(from + 20), i + 1, 3);
    if (inTunnel(s, -3)) for (const [k, lat] of [[3, 3.2], [1, 8.6]]) reef(s + k, TUBE.rx + lat, i + k, 1.35, 1.4);
  }
  for (const [t, R] of [[fishTank, 13], [coralTank, 11]] as const) {
    const many = t === coralTank;
    for (let i = 0; i < (many ? 34 : 24); i++) {
      const a = (i / (many ? 34 : 24)) * 6.283;
      const q = R * (i % 2 ? 0.82 : 0.6);
      plant((['pink', 'kelp', 'brain', 'yellow', 'rock', 'magenta', 'orange', 'kelp'] as Kind[])[i % 8], t.x + Math.cos(a) * q, 1.5, t.z + Math.sin(a) * q, (many ? 1.35 : 1.05) + r() * 0.4);
    }
    if (many) for (const [dx, dz, k, kind] of [[0, 0, 2.6, 'coral'], [2.8, 1, 2.1, 'pink'], [-2.6, 1.5, 2.2, 'orange'], [0.5, -2.8, 2, 'magenta']] as const) plant(kind, t.x + dx, 1.5, t.z + dz, k);
  }
  // vasos de alga e coral ao pé dos arcos da rotunda
  for (let i = 0; i < 16; i++) {
    const p = A.ring(hall.x, hall.z, hall.r).at(((i + 0.3 + r() * 0.4) / 16) * 6.283 * hall.r, -1.1 + (i % 2) * 0.3);
    plant((['kelp', 'magenta', 'brain', 'yellow'] as Kind[])[i % 4], p.x, i % 4 === 2 ? 0.4 : 0.2, p.z, 0.9);
    plant((['magenta', 'kelp'] as Kind[])[i % 2], hall.x + (p.x - hall.x) * 1.02, 9.7, hall.z + (p.z - hall.z) * 1.02, 0.95);
  }
  const near = high ? 27 : 14;
  const grow = (kind: Kind, make: (b: Builder, d: 'near' | 'far') => void) => scatterLod(group, (b) => make(b, 'near'), (b) => make(b, 'far'), plants[kind], 46, near, moving, false);
  grow('pink', (b, d) => A.sponge(b, d, '#ff5f86'));
  grow('orange', (b, d) => A.sponge(b, d, '#ff8a3c'));
  grow('coral', (b, d) => A.branches(b, d, '#ff6257'));
  grow('yellow', (b, d) => A.branches(b, d, '#ffc62e'));
  grow('magenta', (b, d) => A.branches(b, d, '#e858b8'));
  grow('brain', (b, d) => A.brain(b, d, '#8b62dc'));
  grow('kelp', (b, d) => A.kelp(b, d));
  grow('rock', A.reefRock);

  // ---------- móveis e enfeites do salão ----------
  for (let s = 14, i = 0; s < L - 8; s += 15.5, i++) {
    for (const side of [-1, 1]) {
      if (inTunnel(s, 6)) continue;
      const kind = (i + (side > 0 ? 2 : 0)) % 4;
      const p = facing(s + side * 3, side * 13.4);
      if (kind === 0) both(p.x, p.z, p.yaw, 1, (b, g) => A.starRock(b, g));
      else if (kind === 1) chunks.prop(p.x, p.z, p.yaw, 1.05, A.sofa);
      else chunks.prop(p.x, p.z, p.yaw + i, 1.05, (b) => A.planter(b, i));
    }
  }

  // ---------- portal da largada ----------
  {
    const p = track.at(4);
    const yaw = crossYaw(4);
    both(p.x, p.z, yaw, 1, (b, g) => A.gate(b, g, GATE_X + 0.7));
    const sign = createSign(track.data.name.toUpperCase(), '#fff3d6', '#1d4f9a');
    sign.position.set(p.x, 0, p.z);
    sign.rotation.y = yaw;
    group.add(sign);
  }

  // ---------- bichos ----------
  const wall = (kind: Species, size: number, s: number, lat: number, y: number, v: number, wob = 1) => {
    const [a, b] = [r() * 6, r() * 6];
    fauna.add(kind, size, (t, o) => {
      const q = track.wrap(s + v * t);
      const p = track.at(q, lat + Math.sin(t * 0.21 + a) * 1.3 * wob);
      o.set(p.x, y + Math.sin(t * 0.37 + b) * 0.8 * wob, p.z);
    });
  };
  const circle = (kind: Species, size: number, x: number, z: number, R: number, y: number, v: number, wob = 0.6) => {
    const a = r() * 6.28;
    fauna.add(kind, size, (t, o) => {
      const q = a + (v * t) / R;
      const w = R + Math.sin(t * 0.3 + a) * wob;
      o.set(x + Math.cos(q) * w, y + Math.sin(t * 0.45 + a * 2) * wob, z + Math.sin(q) * w);
    });
  };
  const k = high ? 1 : 0.6;
  for (let i = 0; i < Math.round(20 * k); i++) wall('pompom', 1.25 + r() * 0.35, r() * L, -(21.5 + r() * 2), 3.6 + r() * 3, (i % 2 ? 1 : -1) * (0.9 + r() * 0.5));
  for (let i = 0; i < Math.round(20 * k); i++) wall('streamer', 1.35 + r() * 0.4, r() * L, -(21.5 + r() * 2.5), 4.2 + r() * 3.2, (i % 2 ? -1 : 1) * (1.1 + r() * 0.6));
  for (let i = 0; i < Math.round(9 * k); i++) wall('turtle', 1.4 + (i % 3) * 0.45, (i / 9) * L, -(23.5 + (i % 2) * 2), 5.6 + (i % 3) * 0.7, i % 2 ? 1.5 : -1.3);
  for (let i = 0; i < Math.round(8 * k); i++) wall('ray', 2.1 + (i % 3) * 0.5, (i / 8) * L + 20, -25, 13.2 + (i % 2) * 1.6, i % 2 ? 2.4 : -2.2);
  for (let i = 0; i < Math.round(14 * k); i++) wall('jelly', 0.8 + r() * 0.5, (i / 14) * L, -(23 + r() * 3), 12.5 + r() * 3, 0.25, 1.6);
  for (let i = 0; i < Math.round(16 * k); i++) {
    const [s, y, v] = [(i / 16) * L, i % 2 ? 13 + r() * 2 : 5 + r() * 2.5, (i % 3 ? 1 : -1) * 1.7];
    for (let j = 0; j < 8; j++) wall('lemon', 0.75 + r() * 0.2, s + (j % 4) * 1.5 + r(), -(22 + (j % 3) * 0.9), y + ((j * 5) % 7) * 0.32, v, 0.35);
  }
  // no túnel: em volta e por cima do vidro
  const over = (kind: Species, size: number, a: number, y: number, rs: number, rl: number, v: number) =>
    fauna.add(kind, size, (t, o) => {
      const q = a + v * t;
      const p = track.at((TUNNEL[0] + TUNNEL[1]) / 2 + Math.sin(q) * rs, Math.cos(q) * rl);
      o.set(p.x, y + Math.sin(t * 0.4 + a) * 0.5, p.z);
    });
  over('ray', 2.6, 0, 13.4, 22, 9, 0.11);
  over('ray', 1.35, 2.6, 14.6, 24, 6, -0.1);
  over('turtle', 1.9, 1.2, 12.8, 20, 10, -0.08);
  over('turtle', 1.0, 4.4, 12.6, 24, 7, 0.09);
  for (let i = 0; i < 6; i++) {
    const s = TUNNEL[0] + 8 + i * 9;
    const p = track.at(s, 18.5);
    circle(i % 2 ? 'streamer' : 'pompom', 1.15, p.x, p.z, 3.6, 4 + (i % 3) * 1.5, i % 2 ? 1.2 : -1.1);
  }
  // tanques redondos
  circle('turtle', 2.1, fishTank.x, fishTank.z, 8.8, 6.2, 1.6);
  circle('turtle', 1.2, fishTank.x, fishTank.z, 9.6, 4.6, 1.3);
  for (let i = 0; i < 7; i++) circle(i % 2 ? 'pompom' : 'streamer', 1.25, fishTank.x, fishTank.z, 10.2 - (i % 3) * 0.8, 3.6 + (i % 4) * 1.3, i % 2 ? 1.1 : -1.3);
  for (let i = 0; i < 6; i++) circle(i % 2 ? 'streamer' : 'jelly', 1.05, coralTank.x, coralTank.z, 8.6 - (i % 3), 4.6 + (i % 3) * 1.3, i % 2 ? 1.2 : 0.4);
  for (let i = 0; i < 9; i++) circle('lemon', 0.85, coralTank.x, coralTank.z, 9.2 - (i % 2) * 0.7, 5 + (i % 4) * 0.6, 1.6, 0.3);
  // o vidro de cima da rotunda fica quase colado na água de trás: só passam os miúdos
  group.add(fauna.finish());
  moving.push((t, eye) => fauna.update(t, eye));

  // ---------- bolhas, brilhos, vidros e luz ----------
  for (let s = 5; s < L; s += 17) {
    const p = track.at(s, -(shore(s) + 3.4));
    bubbles.push({ x: p.x, y: 1.6, z: p.z, rise: 15 });
    if (inTunnel(s, -4)) { const q = track.at(s, 17.5); bubbles.push({ x: q.x, y: 1.6, z: q.z, rise: 8.6 }); }
  }
  for (const [t, R, h] of [[fishTank, 13, 7.8], [coralTank, 11, 6.8]] as const) for (let i = 0; i < 5; i++) bubbles.push({ x: t.x + Math.cos(i * 1.257) * R * 0.8, y: 1.6, z: t.z + Math.sin(i * 1.257) * R * 0.8, rise: h });
  group.add(createBubbles(bubbles, high ? 11 : 6), createHalos(halos));

  const panes = new THREE.Mesh(A.joined(glass), glassMaterial());
  panes.frustumCulled = false;
  group.add(panes);

  chunks.addTo(group);
  const lamps = new THREE.Group();
  lights.addTo(lamps, false);
  const shine = new THREE.MeshBasicMaterial({ vertexColors: true });
  for (const m of lamps.children as THREE.Mesh[]) {
    m.material = shine;
    m.receiveShadow = false;
  }
  group.add(lamps);

  return {
    group,
    curb: CURB,
    haze: HAZE,
    sky: aquaLight(createSea(CENTER.x, CENTER.z, 172, sea)),
    update: (t, eye) => {
      tide.value = t;
      road.time.value = t;
      moving.forEach((fn) => fn(t, eye));
    },
  };
}

/** Luz do salão: azul do mar por cima, quente das lâmpadas pelos lados e do piso claro por baixo. */
function aquaLight(dome: THREE.Object3D): SkyLook {
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `varying vec3 vDir; void main() {
      vec3 d = normalize(vDir);
      vec3 c = mix(vec3(1.05, 0.78, 0.60), vec3(0.80, 1.05, 1.18), smoothstep(0.0, 0.45, d.y));
      c += vec3(0.6, 0.85, 0.9) * smoothstep(0.75, 1.0, d.y);
      c += vec3(3.2, 1.7, 0.6) * smoothstep(0.93, 1.0, sin(atan(d.z, d.x) * 6.0)) * smoothstep(0.16, 0.04, abs(d.y - 0.22));
      c = mix(c, vec3(0.52, 0.50, 0.55), smoothstep(0.02, -0.15, d.y));
      gl_FragColor = vec4(c, 1.0);
    }`,
  })));
  return { dome, env, ambient: 0.5, light: new THREE.Vector3(0.36, 0.9, 0.26).normalize(), color: '#ffeeda', intensity: 2.6 };
}
