// Bichos do Aquário Azul. Desenhos originais: a ilustração trazia peixes que lembravam os de um filme conhecido,
// então aqui cada espécie tem forma, cores e rosto próprios. Todos nadam para +Z.
import * as THREE from 'three';
import { tide } from './aquarioWater';
import { Builder, extrude, mat, rng, softEdges, starShape, surface, tube, type Paint } from './toy';

const ball = (w = 10, h = 8) => new THREE.SphereGeometry(1, w, h);
const C = (h: string) => new THREE.Color(h);
const INK = '#1a1430';

/** Olho grande com íris colorida, virado para fora e um pouco para a frente. */
function eye(b: Builder, x: number, y: number, z: number, r: number, iris: string, turn = 1.05): void {
  b.at(mat(x, y, z, 0, Math.sign(x) * turn, 0, r), () => {
    b.add(ball(12, 9), '#ffffff', 0.25, mat(0, 0, 0, 0, 0, 0, 1, 1.08, 0.7));
    b.add(ball(10, 8), iris, 0.3, mat(0, 0, 0.32, 0, 0, 0, 0.72, 0.8, 0.46));
    b.add(ball(9, 7), INK, 0.15, mat(0, 0, 0.5, 0, 0, 0, 0.48, 0.56, 0.34));
    b.add(ball(6, 5), '#ffffff', 0.2, mat(0.2, 0.28, 0.78, 0, 0, 0, 0.18, 0.2, 0.1));
  });
}

const smile = (b: Builder, y: number, z: number, w: number, r = 0.022, dip = 0.6) =>
  b.add(tube([[-w, y, z - w * 0.45], [-w * 0.5, y - w * dip * 0.75, z - w * 0.08], [0, y - w * dip, z], [w * 0.5, y - w * dip * 0.75, z - w * 0.08], [w, y, z - w * 0.45]], r, 8, 5), INK, 0.5);

/** Corpo roliço: `shape(t)` dá meia largura, meia altura e desvio em Y, da cauda (0) ao focinho (1). */
const body = (len: number, shape: (t: number) => [number, number, number], nu = 14, nv = 12) =>
  surface(nu, nv, (u, v, out) => {
    const [w, h, y] = shape(u);
    const a = v * Math.PI * 2;
    out.set(Math.cos(a) * w, y + Math.sin(a) * h, (u - 0.5) * len);
  });
const round = (t: number, back: number, front: number) => Math.max(0, t ** back * (1 - t) ** front * ((back + front) ** (back + front) / (back ** back * front ** front)));

/** Pompom: baiacu verde-água com bolinhas framboesa e três pontinhas na cabeça. */
export function pompom(b: Builder): void {
  const paint: Paint = (p, _n, out) => out.set('#1fc79a').lerp(C('#fff3cf'), THREE.MathUtils.smoothstep(-p.y, 0.02, 0.2));
  // bolinhas: calotas coladas no corpo, para a borda ficar nítida
  for (const [a, h, k] of [[1.9, 0.32, 0.11], [2.5, 0.12, 0.13], [2.45, 0.62, 0.09], [1.62, 0.02, 0.07], [2.85, 0.42, 0.08]])
    for (const s of [-1, 1]) {
      const d = new THREE.Vector3(s * Math.sin(a) * Math.cos(h), Math.sin(h), Math.cos(a) * Math.cos(h));
      const m = new THREE.Matrix4().compose(new THREE.Vector3(d.x * 0.6, d.y * 0.6, d.z * 0.7), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d), new THREE.Vector3(k, k, 0.03));
      b.add(ball(9, 6), '#e8437e', 0.4, m);
    }
  b.add(surface(20, 22, (u, v, out) => {
    const a = v * Math.PI * 2;
    const k = Math.sin(u * Math.PI) ** 0.8;
    out.set(Math.cos(a) * 0.6 * k, Math.sin(a) * 0.62 * k, -Math.cos(u * Math.PI) * 0.72);
  }), paint, 0.4);
  for (const x of [-1, 0, 1]) b.add(new THREE.ConeGeometry(0.075, 0.24, 7), '#ff8b5e', 0.5, mat(x * 0.2, 0.68 - Math.abs(x) * 0.05, 0.16, 0.2, 0, -x * 0.35));
  for (const k of [-0.5, 0, 0.5]) b.add(ball(8, 6), '#ff8b5e', 0.5, mat(0, k * 0.42, -0.92, k * 1.1, 0, 0, 0.055, 0.13, 0.27));
  for (const s of [-1, 1]) {
    b.add(ball(8, 6), '#ff8b5e', 0.5, mat(s * 0.66, -0.08, 0.02, 0.3, 0, s * 0.5, 0.06, 0.2, 0.24));
    eye(b, s * 0.38, 0.2, 0.46, 0.19, '#7a4fd0', 0.7);
    b.add(ball(6, 5), '#ff9db0', 0.6, mat(s * 0.4, -0.04, 0.53, 0, s * 0.6, 0, 0.09, 0.06, 0.04));
  }
  smile(b, -0.03, 0.74, 0.16);
}

/** Serpentina: alto e achatado, framboesa em degradê com ondas douradas e nadadeiras em fita. */
export function streamer(b: Builder): void {
  const paint: Paint = (p, _n, out) => out.set('#6a3fd1').lerp(C('#ff5f9e'), THREE.MathUtils.smoothstep(p.z, -0.6, 0.45));
  const shape = (t: number): [number, number, number] => [0.24 * round(t, 0.8, 0.55) + 0.015, 0.52 * round(t, 0.9, 0.7) + 0.05, 0];
  b.add(body(1.5, shape, 18, 16), paint, 0.4);
  // ondas douradas: fitas finas que acompanham o flanco
  for (const s of [-1, 1]) for (const y of [0.24, 0.02, -0.2]) {
    const pts = Array.from({ length: 9 }, (_, i): [number, number, number] => {
      const z = -0.48 + i * 0.085;
      const [w, h] = shape(z / 1.5 + 0.5);
      const q = y * Math.min(1, h / 0.42) + 0.045 * Math.sin(i * 1.5);
      return [s * w * Math.sqrt(Math.max(0, 1 - (q / h) ** 2)), q, z];
    });
    b.add(tube(pts, 0.026, 14, 5), '#ffd24d', 0.4);
  }
  const fin = (pts: [number, number][]) => {
    const s = new THREE.Shape();
    s.moveTo(...pts[0]);
    s.splineThru(pts.slice(1).map(([x, y]) => new THREE.Vector2(x, y)));
    s.closePath();
    return extrude(s, 0.02, 0.025, 6, 1).rotateY(-Math.PI / 2);
  };
  b.add(fin([[0.25, 0.42], [0.0, 0.8], [-0.45, 1.0], [-0.95, 0.85], [-0.55, 0.6], [-0.35, 0.36]]), '#22b8c9', 0.5);
  b.add(fin([[0.2, -0.42], [-0.1, -0.75], [-0.5, -0.86], [-0.8, -0.72], [-0.45, -0.52], [-0.3, -0.36]]), '#22b8c9', 0.5);
  b.add(fin([[-0.68, 0.05], [-1.0, 0.42], [-1.4, 0.38], [-1.15, 0.0], [-1.4, -0.38], [-1.0, -0.42], [-0.68, -0.05]]), '#22b8c9', 0.5);
  for (const s of [-1, 1]) {
    b.add(ball(7, 5), '#ffd24d', 0.5, mat(s * 0.25, -0.12, 0.05, 0.5, 0, s * 0.5, 0.03, 0.1, 0.2));
    eye(b, s * 0.17, 0.13, 0.42, 0.14, '#1d8fa8', 1.15);
  }
  smile(b, -0.06, 0.73, 0.1, 0.02);
}

/** Limãozinho: peixe pequeno de cardume, amarelo com o dorso verde. */
export function lemon(b: Builder): void {
  const paint: Paint = (p, _n, out) => out.set('#ffd52e').lerp(C('#7fc62e'), THREE.MathUtils.smoothstep(p.y, 0.05, 0.22));
  b.add(body(1.1, (t) => [0.16 * round(t, 0.8, 0.5) + 0.01, 0.25 * round(t, 0.8, 0.6) + 0.03, 0], 9, 9), paint, 0.4);
  for (const s of [-1, 1]) {
    b.add(ball(6, 4), '#ffb21f', 0.5, mat(0, s * 0.13, -0.66, s * 0.75, 0, 0, 0.03, 0.09, 0.22));
    b.add(ball(6, 5), '#ffffff', 0.3, mat(s * 0.12, 0.05, 0.3, 0, s, 0, 0.09, 0.1, 0.05));
    b.add(ball(6, 5), INK, 0.2, mat(s * 0.15, 0.05, 0.325, 0, s, 0, 0.05, 0.06, 0.04));
  }
  b.add(ball(6, 4), '#7fc62e', 0.5, mat(0, 0.27, -0.05, -0.5, 0, 0, 0.025, 0.09, 0.2));
}

/** Tartaruga de casco castanho com uma estrela dourada em cima. */
export function turtle(b: Builder): void {
  const plates: [number, number][] = [[0, 0.62], [0, -0.05], [0, -0.7], [0.62, 0.36], [0.66, -0.36], [-0.62, 0.36], [-0.66, -0.36], [1.05, 0.02], [-1.05, 0.02], [0.45, 1.02], [-0.45, 1.02], [0.45, -1.05], [-0.45, -1.05]];
  const shell: Paint = (p, _n, out) => {
    const d = plates.map(([x, z]) => Math.hypot(p.x - x, p.z - z)).sort((a, c) => a - c);
    out.set('#7a5433').lerp(C('#d9b57c'), THREE.MathUtils.smoothstep(d[1] - d[0], 0.08, 0.17));
  };
  const skin = (spots: number): Paint => (p, _n, out) => {
    out.set('#a9d66c').lerp(C('#e9f3b2'), THREE.MathUtils.smoothstep(-p.y, 0.0, 0.7));
    if (Math.sin(p.x * spots + 1) * Math.sin(p.z * spots * 1.3 + 0.4) > 0.42) out.set('#5fa257');
  };
  b.add(surface(24, 40, (u, v, out) => {
    const a = v * Math.PI * 2;
    const k = Math.sin((u * Math.PI) / 2);
    out.set(Math.cos(a) * 0.98 * k, 0.62 * Math.cos((u * Math.PI) / 2) ** 0.8, Math.sin(a) * 1.22 * k);
  }), shell, 0.55);
  b.add(new THREE.TorusGeometry(1, 0.1, 7, 30).rotateX(Math.PI / 2), '#b58a55', 0.55, mat(0, 0.02, 0, 0, 0, 0, 0.98, 1, 1.22));
  b.add(ball(16, 8), '#f4e7b4', 0.6, mat(0, -0.02, 0, 0, 0, 0, 0.94, 0.26, 1.16));
  b.add(extrude(starShape(0.24), 0.05, 0.04).rotateX(-Math.PI / 2), '#ffc928', 0.35, mat(0, 0.66, -0.05));
  b.add(tube([[0, 0.05, 1.0], [0, 0.18, 1.35], [0, 0.32, 1.6]], 0.26, 4, 10), '#b9dc7c', 0.6);
  b.add(ball(18, 13), (p, _n, out) => out.set('#a9d66c').lerp(C('#eef5bd'), THREE.MathUtils.smoothstep(-p.y, -0.1, 0.5)), 0.55, mat(0, 0.42, 1.82, 0, 0, 0, 0.44, 0.42, 0.5));
  for (const s of [-1, 1]) {
    eye(b, s * 0.3, 0.55, 2.02, 0.17, '#8a5a2a', 0.85);
    b.add(ball(6, 5), '#ffa89a', 0.6, mat(s * 0.36, 0.33, 2.02, 0, s * 0.8, 0, 0.08, 0.055, 0.04));
    b.add(ball(16, 7), skin(7), 0.6, mat(s * 1.42, -0.05, 0.72, 0, s * 0.62, s * -0.12, 0.92, 0.09, 0.36));
    b.add(ball(12, 6), skin(8), 0.6, mat(s * 0.86, -0.05, -1.15, 0, s * -0.75, s * -0.1, 0.52, 0.08, 0.26));
  }
  b.add(new THREE.ConeGeometry(0.12, 0.4, 7).rotateX(-Math.PI / 2), '#a9d66c', 0.6, mat(0, 0.0, -1.38));
  smile(b, 0.32, 2.32, 0.18, 0.024);
}

/** Raia-estrela: ameixa com estrelinhas douradas, asas curtas arredondadas e coração na ponta da cauda. */
export function starRay(b: Builder): void {
  const W = 2.2;
  const dots = [[0.75, 0.1, 0.13], [1.25, -0.15, 0.1], [0.55, -0.55, 0.11], [1.0, -0.6, 0.08], [0.25, -0.95, 0.09], [1.6, -0.35, 0.07]];
  const paint: Paint = (p, n, out) => {
    if (n.y < -0.05) out.set('#ffeccb');
    else {
      out.set('#8c4fc4').lerp(C('#c77be0'), THREE.MathUtils.smoothstep(Math.abs(p.x), 0.8, W));
      for (const [x, z, r] of dots) if (Math.hypot(Math.abs(p.x) - x, p.z - z) < r) out.set('#ffd24d');
    }
  };
  b.add(surface(40, 28, (u, v, out) => {
    const x = (u * 2 - 1) * W;
    const k = Math.abs(u * 2 - 1);
    const chord = 1.18 * Math.max(0, 1 - k ** 1.9) ** 0.62;
    const thick = 0.44 * Math.exp(-((x / 0.72) ** 2)) + 0.07 * (1 - k);
    const a = v * Math.PI * 2;
    out.set(x, Math.sin(a) * thick * (0.55 + 0.45 * Math.cos(a)) ** 0.35 + 0.16 * k * k, Math.cos(a) * chord - k * k * 0.42);
  }), paint, 0.42);
  b.add(tube([[0, 0.02, -1.05], [0, 0.05, -1.8], [0.12, 0.12, -2.5], [0.0, 0.2, -3.1]], 0.055, 10, 6), '#8c4fc4', 0.5);
  for (const s of [-1, 1]) {
    b.add(ball(7, 5), '#ff7fa6', 0.45, mat(s * 0.09, 0.2, -3.18, 0, s * 0.7, 0, 0.13, 0.07, 0.2));
    eye(b, s * 0.4, 0.36, 0.82, 0.21, '#2f9f8f', 0.35);
    b.add(ball(7, 5), '#ff9db0', 0.6, mat(s * 0.62, 0.02, 1.02, 0, s * 0.3, 0, 0.12, 0.07, 0.05));
  }
  smile(b, 0.02, 1.2, 0.24, 0.03);
}

/** Água-viva sorridente. */
export function jelly(b: Builder): void {
  const paint: Paint = (p, _n, out) => out.set('#ff7fc0').lerp(C('#ffd9ee'), THREE.MathUtils.smoothstep(p.y, 0.1, 0.75));
  b.add(new THREE.LatheGeometry([[0, 0.78], [0.3, 0.74], [0.56, 0.55], [0.7, 0.25], [0.74, 0], [0.64, -0.06], [0.4, 0.04], [0, 0.1]].reverse().map(([r, y]) => new THREE.Vector2(r, y)), 18), paint, 0.35);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 6.283;
    b.add(ball(6, 5), '#ff9ed0', 0.4, mat(Math.cos(a) * 0.66, -0.02, Math.sin(a) * 0.66, 0, 0, 0, 0.17));
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 6.283 + 0.3;
    const [x, z] = [Math.cos(a) * 0.34, Math.sin(a) * 0.34];
    b.add(tube([[x, 0, z], [x * 1.3, -0.5, z * 1.1], [x * 0.9, -1.0, z * 1.4], [x * 1.3, -1.5, z]], 0.06, 7, 5), i % 2 ? '#c79bff' : '#ffb3dc', 0.4);
  }
  for (const s of [-1, 1]) {
    b.add(ball(7, 6), INK, 0.2, mat(s * 0.22, 0.3, 0.64, 0, 0, 0, 0.075, 0.1, 0.05));
    b.add(ball(5, 4), '#ffffff', 0.2, mat(s * 0.22 + 0.025, 0.34, 0.685, 0, 0, 0, 0.028));
  }
  smile(b, 0.2, 0.74, 0.1, 0.018);
}

export type Species = 'pompom' | 'streamer' | 'lemon' | 'turtle' | 'ray' | 'jelly';
const MAKE: Record<Species, (b: Builder) => void> = { pompom, streamer, lemon, turtle, ray: starRay, jelly };

/** Como cada corpo se mexe; `ph` muda de um bicho para outro. */
const SWIM: Record<Species, string> = {
  pompom: 'transformed.x += sin(tide * 5.0 + ph - position.z * 2.2) * 0.10 * smoothstep(0.3, -1.0, position.z);',
  streamer: 'transformed.x += sin(tide * 4.2 + ph + position.z * 2.6) * 0.16 * smoothstep(0.4, -1.3, position.z);',
  lemon: 'transformed.x += sin(tide * 8.0 + ph + position.z * 3.0) * 0.09 * smoothstep(0.4, -0.8, position.z);',
  turtle: 'transformed.y += sin(tide * 1.7 + ph) * 0.55 * max(0.0, abs(position.x) - 0.85) * step(-0.2, position.z); transformed.y += sin(tide * 1.7 + ph + 1.6) * 0.35 * max(0.0, abs(position.x) - 0.5) * step(position.z, -0.9);',
  ray: 'transformed.y += sin(tide * 1.9 + ph - abs(position.x) * 0.8) * 0.13 * position.x * position.x; transformed.x += sin(tide * 1.3 + ph + position.z) * 0.12 * max(0.0, -position.z - 1.0);',
  jelly: 'float beat = sin(tide * 2.4 + ph); transformed.xz *= 1.0 + 0.08 * beat * step(-0.15, position.y); transformed.xz += 0.12 * sin(tide * 1.8 + position.y * 3.0 + ph) * max(0.0, -position.y);',
};

function swimMaterial(kind: Species): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.uniforms.tide = tide;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aRough; varying float vRough; uniform float tide; attribute float phase;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvRough = aRough; float ph = phase; ${SWIM[kind]}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vRough;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRough;')
      // a água espalha luz por todo lado: a barriga nunca fica escura
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(0.20, 0.27, 0.30);');
    softEdges(s, 0.3);
  };
  m.customProgramCacheKey = () => `aquario-swim-${kind}`;
  return m;
}

/** Posição no instante `t`; a direção sai da diferença entre dois instantes. */
export type Route = (t: number, out: THREE.Vector3) => void;

/** Todos os bichos, uma malha por espécie. Quem está longe da câmera nem é desenhado. */
export class Fauna {
  readonly group = new THREE.Group();
  private readonly herds: { mesh: THREE.InstancedMesh; phase: THREE.InstancedBufferAttribute; list: { route: Route; size: number; phase: number }[]; reach: number; level: boolean }[] = [];
  private readonly lists = new Map<Species, { route: Route; size: number; phase: number }[]>();
  private readonly r = rng(12);

  add(kind: Species, size: number, route: Route): void {
    const l = this.lists.get(kind) ?? [];
    l.push({ route, size, phase: this.r() * 6.28 });
    this.lists.set(kind, l);
  }

  finish(): THREE.Group {
    for (const [kind, list] of this.lists) {
      const b = new Builder();
      MAKE[kind](b);
      const geo = b.build();
      const phase = new THREE.InstancedBufferAttribute(new Float32Array(list.length), 1);
      geo.setAttribute('phase', phase);
      const mesh = new THREE.InstancedMesh(geo, swimMaterial(kind), list.length);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.herds.push({ mesh, phase, list, reach: kind === 'lemon' ? 60 : kind === 'ray' || kind === 'turtle' ? 110 : 75, level: kind === 'jelly' });
    }
    return this.group;
  }

  update(t: number, eye: THREE.Vector3): void {
    for (const h of this.herds) {
      let n = 0;
      for (const f of h.list) {
        f.route(t, P);
        if (Math.hypot(P.x - eye.x, P.z - eye.z) > h.reach) continue;
        f.route(t + 0.12, Q);
        const [dx, dy, dz] = [Q.x - P.x, Q.y - P.y, Q.z - P.z];
        const flat = Math.hypot(dx, dz);
        // a água-viva só vira o rosto para quem passa
        E.set(h.level ? 0 : -Math.atan2(dy, flat) * 0.8, h.level ? Math.atan2(eye.x - P.x, eye.z - P.z) : Math.atan2(dx, dz), 0, 'YXZ');
        h.mesh.setMatrixAt(n, M.compose(P, R.setFromEuler(E), S.setScalar(f.size)));
        h.phase.setX(n++, f.phase);
      }
      h.mesh.count = n;
      h.mesh.visible = n > 0;
      h.mesh.instanceMatrix.needsUpdate = h.phase.needsUpdate = true;
    }
  }
}
const [P, Q, S] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const E = new THREE.Euler();
const R = new THREE.Quaternion();
const M = new THREE.Matrix4();
