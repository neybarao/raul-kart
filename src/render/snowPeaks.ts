// Montanhas nevadas: a cordilheira em volta do vale e os picos no miolo da pista.
// Cristas afiadas saem de uma soma de cones com nervuras; a rocha aparece nas dobras e a base some no azul da distância.
import * as THREE from 'three';
import { SUN } from './sky';
import { rng } from './toy';

export interface Peak { x: number; z: number; h: number; r: number; ribs: number; turn: number }


/** Altura e quanto o ponto está numa dobra (0 = crista, 1 = fundo). */
function relief(peaks: Peak[], x: number, z: number): [number, number] {
  let best = -1e9;
  let fold = 0;
  for (const p of peaks) {
    const [dx, dz] = [x - p.x, z - p.z];
    const d = Math.hypot(dx, dz) / p.r;
    if (d > 1.3) continue;
    const a = Math.atan2(dz, dx) + Math.sin(d * 7 + p.turn * 3) * 0.16;
    const s = Math.abs(Math.sin((a * p.ribs) / 2 + p.turn));
    const s2 = Math.abs(Math.sin(a * p.ribs * 1.5 + p.turn * 2 + d * 3));
    const depth = Math.min(1, d * 4) * (1 - d * 0.55);
    const h = p.h * ((1 - Math.sqrt(d * d + 0.0025) + 0.05) * 0.86 + 0.14 * Math.max(0, 1 - d) ** 3 - (0.2 * s ** 0.8 + 0.05 * s2) * depth);
    if (h > best) {
      best = h;
      fold = s * 0.75 + s2 * 0.25;
    }
  }
  return [best, fold];
}

function material(haze: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { sun: { value: SUN }, haze: { value: haze } },
    vertexShader: /* glsl */ `attribute vec2 rock; varying vec3 vN; varying vec3 vP; varying vec2 vRock;
      void main() { vN = normal; vP = position; vRock = rock; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `varying vec3 vN; varying vec3 vP; varying vec2 vRock; uniform vec3 sun; uniform float haze;
      float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
      float noise(vec2 x) { vec2 i = floor(x); vec2 f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        vec3 n = normalize(vN);
        float l = dot(n, sun);
        float grain = mix(0.55, 0.10, haze);
        vec2 q = vP.xz * grain + vP.y * grain * 0.6;
        float w = noise(q) * 0.6 + noise(q * 2.7) * 0.4;
        vec3 snow = mix(vec3(0.44, 0.58, 0.90), vec3(1.12, 1.10, 1.08), smoothstep(0.05, 0.85, l));
        vec3 stone = mix(vec3(0.08, 0.07, 0.17), vec3(0.27, 0.145, 0.15), smoothstep(-0.1, 0.9, l)) * (0.8 + 0.45 * w);
        // rocha nas dobras íngremes da metade de cima; a ponta e o pé ficam brancos
        float bare = smoothstep(0.50, 0.60, vRock.x * 0.62 + w * 0.42) * smoothstep(0.34, 0.46, vRock.y) * smoothstep(0.97, 0.88, vRock.y);
        vec3 c = mix(snow, stone, bare);
        c = mix(c, vec3(0.26, 0.44, 0.82), haze * 0.9 * smoothstep(0.62, 0.22, vRock.y));
        c = mix(c, vec3(0.55, 0.76, 1.0), haze * 0.10);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

function build(cols: number, rows: number, wrap: boolean, at: (i: number, j: number) => [number, number], peaks: Peak[], floor: number, haze: number): THREE.Mesh {
  const pos: number[] = [];
  const rock: number[] = [];
  const idx: number[] = [];
  const width = wrap ? cols : cols + 1;
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i < width; i++) {
      const [x, z] = at(i / cols, j / rows);
      const [h, fold] = relief(peaks, x, z);
      const near = peaks.reduce((a, p) => (Math.hypot(x - p.x, z - p.z) / p.r < Math.hypot(x - a.x, z - a.z) / a.r ? p : a));
      pos.push(x, Math.max(floor, h), z);
      rock.push(fold, Math.max(0, h) / near.h);
    }
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const a = i + j * width;
      const b = ((i + 1) % width) + j * width;
      if (pos[a * 3 + 1] <= floor && pos[b * 3 + 1] <= floor && pos[(a + width) * 3 + 1] <= floor && pos[(b + width) * 3 + 1] <= floor) continue;
      idx.push(a, b, a + width, b, b + width, a + width);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('rock', new THREE.Float32BufferAttribute(rock, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const n = g.getAttribute('normal');
  let up = 0;
  for (let i = 0; i < n.count; i++) up += n.getY(i);
  if (up < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  return new THREE.Mesh(g, material(haze));
}

/** Cordilheira em anel, partida em gomos para a câmera só desenhar os que vê. */
export function createRange(cx: number, cz: number, high: boolean): THREE.Group {
  const r = rng(707);
  const peaks: Peak[] = [];
  // picos grandes atrás, morros menores na frente
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * Math.PI * 2 + r() * 0.2;
    const d = 305 + r() * 25;
    const h = 62 + r() * 34 + (i % 4 === 0 ? 34 : 0);
    peaks.push({ x: cx + Math.cos(a) * d, z: cz + Math.sin(a) * d, h, r: h * 1.45, ribs: 7 + Math.floor(r() * 3), turn: r() * 6 });
  }
  for (let i = 0; i < 17; i++) {
    const a = (i / 17) * Math.PI * 2 + 0.12 + r() * 0.2;
    const d = 238 + r() * 22;
    const h = 34 + r() * 22;
    peaks.push({ x: cx + Math.cos(a) * d, z: cz + Math.sin(a) * d, h, r: h * 1.7, ribs: 6 + Math.floor(r() * 3), turn: r() * 6 });
  }
  const group = new THREE.Group();
  const parts = 8;
  const cols = high ? 60 : 36;
  for (let k = 0; k < parts; k++)
    group.add(build(cols, high ? 44 : 28, false, (u, v) => {
      const a = ((k + u) / parts) * Math.PI * 2;
      const d = 172 + v * 158;
      return [cx + Math.cos(a) * d, cz + Math.sin(a) * d];
    }, peaks, -4, 1));
  return group;
}

/** Trio de picos do marco C, no miolo do circuito. */
export function createCrags(x: number, z: number, y: number): THREE.Mesh {
  const peaks: Peak[] = [
    { x, z, h: 14, r: 15, ribs: 7, turn: 0.6 },
    { x: x - 10, z: z + 4, h: 8.5, r: 11, ribs: 6, turn: 2.1 },
    { x: x + 10, z: z + 2.5, h: 9.5, r: 11.5, ribs: 6, turn: 4.2 },
  ];
  const m = build(80, 56, false, (u, v) => [x - 22 + u * 44, z - 15 + v * 30], peaks, -0.8, 0);
  m.position.y = y;
  return m;
}

