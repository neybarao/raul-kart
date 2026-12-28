// Montanha das cachoeiras: pedras altas e arredondadas encostadas umas nas outras, capas de musgo,
// lâminas d'água e as bolas de espuma onde elas batem. Coordenadas locais, com a frente em +Z.
import * as THREE from 'three';
import { SUN } from './sky';
import { Builder, mat, rng, surface, type Paint } from './toy';
import { noiseCanvas, surfaceTexture } from './trackMesh';

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Pedra: centro, raios, altura do topo e, se tiver, até onde o musgo desce (1 = só o topo). */
export interface Lump { x: number; z: number; rx: number; rz: number; h: number; moss?: number }

/** Queda: o lábio fica em (x, z), virada para `yaw`; cai de `top` até `foot`. */
export interface Fall { x: number; z: number; yaw: number; w: number; top: number; foot: number }

const BASE = -2.2;

/** Raio da pedra (0 a 1) na altura relativa t: lados quase retos e topo redondo. */
const girth = (t: number) => Math.sqrt(Math.max(0, 1 - Math.max(0, t) ** 4.5)) * (1.12 - 0.12 * t);

const groove = (a: number, seed: number, count: number): number => {
  let g = 0;
  for (let i = 0; i < count; i++) {
    const c = ((i + 0.5 * Math.sin(seed * 7.1 + i * 2.3)) / count) * 6.283 + seed;
    const d = Math.atan2(Math.sin(a - c), Math.cos(a - c));
    g += Math.exp(-((d / 0.12) ** 2));
  }
  return g;
};

/** Superfície da pedra a partir do ângulo `a` e da elevação `f` (0 = pé, π/2 = topo), inflada em `grow`. */
function onLump(l: Lump, seed: number, a: number, f: number, grow: number, out: THREE.Vector3): THREE.Vector3 {
  const t = Math.sin(f) ** (2 / 4.5);
  const wave = 1 + 0.07 * Math.sin(a * 2 + seed * 3 + t * 2) + 0.045 * Math.sin(a * 3 - seed + t * 5) + 0.03 * Math.sin(t * 8 + seed * 2);
  // planta quase quadrada, para a pedra não parecer um ovo
  const q = a + seed * 0.7;
  const block = 0.93 / (Math.abs(Math.cos(q)) ** 3 + Math.abs(Math.sin(q)) ** 3) ** (1 / 3);
  const cut = 1 - 0.085 * groove(a + 0.22 * Math.sin(t * 5 + seed), seed, l.rx > 3.2 ? 5 : 3) * (1 - t ** 6) * (grow ? 0.3 : 1);
  const r = Math.cos(f) * (1.12 - 0.12 * t) * wave * block * cut;
  return out.set(l.x + Math.cos(a) * (l.rx + grow) * r, BASE + (l.h - BASE) * t + grow * t, l.z + Math.sin(a) * (l.rz + grow) * r);
}

/** Quanto falta para sair da pedra: negativo por dentro, em metros aproximados. */
const gap = (l: Lump, p: THREE.Vector3): number => {
  const t = (p.y - BASE) / (l.h - BASE);
  if (t > 1) return p.y - l.h + Math.max(0, Math.hypot((p.x - l.x) / l.rx, (p.z - l.z) / l.rz) - 0.4) * l.rx;
  return (Math.hypot((p.x - l.x) / l.rx, (p.z - l.z) / l.rz) - girth(t)) * Math.min(l.rx, l.rz);
};

/** Tira os triângulos que ficam inteiros dentro de outra pedra. */
function cull(g: THREE.BufferGeometry, hidden: (p: THREE.Vector3) => boolean): THREE.BufferGeometry {
  const p = g.getAttribute('position');
  const v = new THREE.Vector3();
  const off = Array.from({ length: p.count }, (_, i) => hidden(v.fromBufferAttribute(p, i)));
  const src = g.index!.array;
  const idx: number[] = [];
  for (let i = 0; i < src.length; i += 3) if (!(off[src[i]] && off[src[i + 1]] && off[src[i + 2]])) idx.push(src[i], src[i + 1], src[i + 2]);
  g.setIndex(idx);
  return g;
}

export function rockHill(b: Builder, lumps: Lump[], detail = 1): void {
  const deep = new THREE.Color('#5e3a26');
  const mid = new THREE.Color('#a86f4c');
  const pale = new THREE.Color('#dcae88');
  lumps.forEach((l, i) => {
    const seed = i * 1.7 + 0.6;
    const others = lumps.filter((o) => o !== l && Math.hypot(o.x - l.x, o.z - l.z) < Math.max(o.rx, o.rz) + Math.max(l.rx, l.rz) + 2);
    const near = (p: THREE.Vector3) => others.reduce((m, o) => Math.min(m, gap(o, p)), 9);
    const g = surface(Math.round(11 * detail), Math.round((l.rx > 3.2 ? 42 : 28) * detail), (u, v, out) => void onLump(l, seed, v * 6.283, 1.5707 * u ** 1.25, 0, out));
    const paint: Paint = (p, n, out) => {
      // sombra gravada: mais escuro no pé, nos sulcos e onde uma pedra encosta na outra
      const a = Math.atan2((p.z - l.z) / l.rz, (p.x - l.x) / l.rx);
      const t = clamp01((p.y - BASE) / (l.h - BASE));
      const crease = 1 - 0.5 * clamp01(groove(a + 0.22 * Math.sin(t * 5 + seed), seed, l.rx > 3.2 ? 5 : 3)) * (1 - t ** 6);
      const touch = 0.5 + 0.5 * clamp01(near(p) / 1.5);
      const light = clamp01(n.y * 0.55 + 0.32 + 0.3 * t);
      out.copy(deep).lerp(mid, clamp01(light * 1.7)).lerp(pale, clamp01((light - 0.55) * 1.5)).multiplyScalar(crease * touch * (0.94 + 0.1 * Math.sin(seed * 5)));
    };
    b.add(cull(g, (p) => near(p) < -1.1), paint, 0.91);
    if (l.moss === undefined) return;
    const edge = l.moss;
    const cap = surface(7, 34, (u, v, out) => {
      const a = v * 6.283;
      // a barra do musgo escorre em gomos e enrola para dentro
      const low = edge - 0.13 * Math.abs(Math.sin(a * 3.5 + seed)) ** 0.7 - 0.05 * Math.sin(a * 2 + seed);
      const k = Math.max(0, 1 - u / 0.86);
      onLump(l, seed, a, 1.5707 - (1.5707 - low) * (1 - k), u > 0.99 ? 0.02 : 0.42, out);
    });
    const dark = new THREE.Color('#3f7a1f');
    const lit = new THREE.Color('#9acb3a');
    b.add(cap, (_p, n, out) => out.copy(dark).lerp(lit, clamp01(n.y * 0.75 + 0.35)), 0.95);
  });
}

/** Todas as lâminas d'água numa malha só. */
export function createFalls(falls: Fall[], fog: string): { mesh: THREE.Mesh; update(t: number): void } {
  const pos: number[] = [];
  const flow: number[] = [];
  const info: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const across = 10;
  falls.forEach((f, id) => {
    const drop = f.top - f.foot;
    // perfil: corre no plano, dobra no lábio e cai abrindo um pouco para a frente
    const path: [number, number][] = [[-2.2, 0.0], [-1.2, 0.02], [-0.5, 0], [0, -0.14], [0.36, -0.46], [0.58, -1.0]];
    for (let i = 1; i <= 8; i++) path.push([0.58 + 0.5 * (i / 8) ** 0.7, -1 - (drop - 1) * (i / 8)]);
    const [c, s] = [Math.cos(f.yaw), Math.sin(f.yaw)];
    let run = 0;
    const base = pos.length / 3;
    path.forEach(([z, y], r) => {
      if (r) run += Math.hypot(z - path[r - 1][0], y - path[r - 1][1]);
      const down = clamp01(-y / drop);
      const half = (f.w / 2) * (1 + 0.1 * down);
      for (let k = 0; k <= across; k++) {
        const v = (k / across) * 2 - 1;
        const ripple = 0.1 * Math.sin(v * 9 + id) * clamp01(-y);
        const lz = z + ripple - 0.5 * Math.abs(v) ** 4 * clamp01(-y);
        const lx = v * half;
        pos.push(f.x + lx * c + lz * s, f.top + y, f.z - lx * s + lz * c);
        const steep = clamp01(-y * 1.4);
        const nx = v * 0.35 + 0.25 * Math.cos(v * 9 + id);
        nor.push((nx * c + s) * steep, 1 - steep * 0.9, (c - nx * s) * steep);
        flow.push(lx + id * 7.3, run);
        info.push(steep, down, Math.abs(v), f.top + y - f.foot);
        if (r < path.length - 1 && k < across) {
          const a = base + r * (across + 1) + k;
          idx.push(a, a + across + 1, a + 1, a + 1, a + across + 1, a + across + 2);
        }
      }
    });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 2));
  g.setAttribute('info', new THREE.Float32BufferAttribute(info, 4));
  g.setIndex(idx);
  const surf = surfaceTexture(256, noiseCanvas(256, [12, 24, 48], 47), 4);
  const time = { value: 0 };
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { surf: { value: surf }, time, sun: { value: SUN }, fogColor: { value: new THREE.Color(fog) } },
    vertexShader: /* glsl */ `
      attribute vec2 flow; attribute vec4 info;
      varying vec2 vFlow; varying vec4 vInfo; varying vec3 vN; varying float vDist;
      void main() {
        vFlow = flow; vInfo = info; vN = mat3(modelMatrix) * normal;
        vec4 e = modelViewMatrix * vec4(position, 1.0);
        vDist = -e.z;
        gl_Position = projectionMatrix * e;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D surf; uniform float time; uniform vec3 sun; uniform vec3 fogColor;
      varying vec2 vFlow; varying vec4 vInfo; varying vec3 vN; varying float vDist;
      void main() {
        float steep = vInfo.x; float down = vInfo.y; float side = vInfo.z;
        float x = vFlow.x; float y = vFlow.y;
        // fios largos quase parados e fios finos que correm para baixo
        float wide = texture2D(surf, vec2(x * 0.085, y * 0.004 - time * 0.012)).b;
        float s1 = texture2D(surf, vec2(x * 0.19, y * 0.016 - time * 0.16)).b;
        float s2 = texture2D(surf, vec2(x * 0.40 + 0.3, y * 0.030 - time * 0.27)).b;
        vec3 c = mix(vec3(0.015, 0.36, 0.66), vec3(0.09, 0.66, 0.90), smoothstep(0.36, 0.62, wide * 0.55 + s1 * 0.45));
        c = mix(c, vec3(0.42, 0.88, 1.0), smoothstep(0.50, 0.66, s1 * 0.5 + s2 * 0.5) * 0.8);
        float white = smoothstep(0.565, 0.66, s1 * 0.45 + s2 * 0.35 + wide * 0.22);
        float lip = smoothstep(0.02, 0.5, steep) * (1.0 - smoothstep(0.75, 1.0, steep));
        white = max(white, lip * 0.75 * smoothstep(0.40, 0.55, s2 + 0.05));
        // esbranquiça nas bordas e onde bate
        white = max(white, smoothstep(0.80, 1.0, side + (s2 - 0.5) * 0.35) * steep * 0.8);
        white = max(white, smoothstep(2.2, 0.1, vInfo.w + (s2 - 0.5) * 2.6));
        c = mix(c, vec3(0.93, 0.99, 1.0), clamp(white, 0.0, 1.0));
        c *= 0.86 + 0.26 * max(dot(normalize(vN), sun), 0.0);
        c = mix(c, fogColor, smoothstep(90.0, 430.0, vDist) * 0.6);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  m.userData.textures = [surf];
  return { mesh: new THREE.Mesh(g, m), update: (t) => void (time.value = t) };
}

/** Bola de espuma: posição e raio. */
export type Puff = [number, number, number, number];

export function foamAt(f: Fall, seed: number, out: Puff[]): void {
  const r = rng(seed * 77 + 5);
  const [c, s] = [Math.cos(f.yaw), Math.sin(f.yaw)];
  const n = Math.round(f.w * 3.2);
  for (let i = 0; i < n; i++) {
    const v = ((i + 0.5) / n) * 2 - 1 + (r() - 0.5) * 0.15;
    const k = (0.32 + r() * 0.5) * Math.min(1.15, 0.55 + f.w / 9);
    const lx = v * (f.w / 2 + 0.7);
    const lz = 1.15 + r() * 1.5 - Math.abs(v) * 0.35;
    out.push([f.x + lx * c + lz * s, f.foot + k * (0.1 + r() * 0.45), f.z - lx * s + lz * c, k]);
  }
}

/** Espuma em bolas que borbulham, como na ilustração. */
export function createFoam(puffs: Puff[], fog: string): { mesh: THREE.InstancedMesh; update(t: number): void } {
  const time = { value: 0 };
  const m = new THREE.ShaderMaterial({
    uniforms: { time, sun: { value: SUN }, fogColor: { value: new THREE.Color(fog) } },
    vertexShader: /* glsl */ `
      uniform float time; varying vec3 vN; varying float vDist;
      void main() {
        vec3 at = instanceMatrix[3].xyz;
        float beat = sin(time * 2.6 + at.x * 5.1 + at.z * 3.7);
        vN = normal;
        vec4 w = modelMatrix * instanceMatrix * vec4(position * (0.88 + 0.16 * beat), 1.0);
        w.y += 0.09 * sin(time * 3.3 + at.x * 3.0 + at.z * 6.0);
        vec4 e = viewMatrix * w;
        vDist = -e.z;
        gl_Position = projectionMatrix * e;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 sun; uniform vec3 fogColor; varying vec3 vN; varying float vDist;
      void main() {
        vec3 n = normalize(vN);
        vec3 c = mix(vec3(0.50, 0.82, 0.96), vec3(1.05, 1.06, 1.06), smoothstep(-0.55, 0.55, n.y * 0.7 + dot(n, sun) * 0.5));
        gl_FragColor = vec4(mix(c, fogColor, smoothstep(90.0, 430.0, vDist) * 0.6), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 7), m, puffs.length);
  puffs.forEach(([x, y, z, k], i) => mesh.setMatrixAt(i, mat(x, y, z, 0, 0, 0, k, k * 0.9, k)));
  mesh.computeBoundingSphere();
  return { mesh, update: (t) => void (time.value = t) };
}
