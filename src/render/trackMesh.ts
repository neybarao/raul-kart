// Asfalto, zebras e cercas gerados a partir da linha central. As faixas pintadas (bordas, tracejado,
// largada e nitro) são desenhadas no shader, então ficam nítidas de perto e de longe.
import * as THREE from 'three';
import type { Track } from '../game/track';
import { Builder, mat, rng } from './toy';

/** Ruído suave que se repete sem emenda, em tons de cinza. */
export function noiseCanvas(size: number, octaves: number[], seed: number): Float32Array {
  const r = rng(seed);
  const out = new Float32Array(size * size);
  let sum = 0;
  octaves.forEach((cells, o) => {
    const amp = 1 / (o + 1);
    sum += amp;
    const grid = Float32Array.from({ length: cells * cells }, () => r());
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * cells;
      const y0 = Math.floor(fy);
      const ty = fy - y0;
      const sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * cells;
        const x0 = Math.floor(fx);
        const tx = fx - x0;
        const sx = tx * tx * (3 - 2 * tx);
        const g = (i: number, j: number) => grid[(i % cells) + (j % cells) * cells];
        const a = g(x0, y0) + (g(x0 + 1, y0) - g(x0, y0)) * sx;
        const b = g(x0, y0 + 1) + (g(x0 + 1, y0 + 1) - g(x0, y0 + 1)) * sx;
        out[x + y * size] += (a + (b - a) * sy) * amp;
      }
    }
  });
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}

function texture(size: number, pixel: (i: number, x: number, y: number) => [number, number, number, number]): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const [r, g, b, a] = pixel(i, i % size, Math.floor(i / size));
    data.set([r * 255, g * 255, b * 255, a * 255], i * 4);
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Textura única com normal em RG e altura em B; `broad` vai no alfa, para as manchas largas não mostrarem o desenho fino ampliado. */
export function surfaceTexture(size: number, height: Float32Array, strength: number, broad = height): THREE.DataTexture {
  return texture(size, (i, x, y) => {
    const h = (dx: number, dy: number) => height[((x + dx + size) % size) + ((y + dy + size) % size) * size];
    const nx = (h(-1, 0) - h(1, 0)) * strength;
    const ny = (h(0, -1) - h(0, 1)) * strength;
    const l = Math.hypot(nx, ny, 1);
    return [(nx / l) * 0.5 + 0.5, (ny / l) * 0.5 + 0.5, height[i], broad[i]];
  });
}

/** Altura de um gramado visto de cima: milhares de folhinhas riscadas, sem emenda. Média perto de 0,5, como o ruído. */
export function turfHeight(size: number): Float32Array {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  const r = rng(17);
  g.fillStyle = '#4a4a4a';
  g.fillRect(0, 0, size, size);
  g.lineCap = 'round';
  const count = Math.round(size * size * 0.028);
  for (let i = 0; i < count; i++) {
    const [x, y, a] = [r() * size, r() * size, r() * 6.283];
    const len = 9 + r() * 15;
    const bend = (r() - 0.5) * 8;
    const [dx, dy] = [Math.cos(a), Math.sin(a)];
    // as últimas ficam por cima e mais claras
    const v = Math.round(60 + (i / count) * 85 + r() * 75);
    g.strokeStyle = `rgb(${v},${v},${v})`;
    g.lineWidth = 1.3 + r() * 1.5;
    for (const ox of x < 30 ? [0, size] : x > size - 30 ? [0, -size] : [0])
      for (const oy of y < 30 ? [0, size] : y > size - 30 ? [0, -size] : [0]) {
        g.beginPath();
        g.moveTo(x + ox, y + oy);
        g.quadraticCurveTo(x + ox + dx * len * 0.5 - dy * bend, y + oy + dy * len * 0.5 + dx * bend, x + ox + dx * len, y + oy + dy * len);
        g.stroke();
      }
  }
  const px = g.getImageData(0, 0, size, size).data;
  const soft = noiseCanvas(size, [24, 8], 3);
  let mean = 0;
  const out = Float32Array.from({ length: size * size }, (_, i) => (px[i * 4] / 255) * 0.75 + soft[i] * 0.25);
  for (const v of out) mean += v / out.length;
  return out.map((v) => Math.min(1, Math.max(0, v - mean + 0.5)));
}

/** Altura do asfalto: grãos de brita de tamanhos diferentes sobre um fundo fino. */
function asphaltHeight(size: number): Float32Array {
  const out = noiseCanvas(size, [256, 128, 64], 5);
  const r = rng(29);
  for (let i = 0; i < out.length; i++) out[i] = 0.5 + (out[i] - 0.5) * 0.9;
  for (let k = 0; k < size * size * 0.03; k++) {
    const [cx, cy, rad] = [Math.floor(r() * size), Math.floor(r() * size), 0.8 + r() * 1.7];
    const h = (r() - 0.42) * 0.42;
    const n = Math.ceil(rad);
    for (let y = -n; y <= n; y++)
      for (let x = -n; x <= n; x++) {
        const d = Math.hypot(x, y) / rad;
        if (d >= 1) continue;
        const i = ((cx + x + size) % size) + ((cy + y + size) % size) * size;
        out[i] = Math.min(1, Math.max(0, out[i] + h * (1 - d * d)));
      }
  }
  return out;
}

/** Sombra de copa vista no chão: cachos de folhas redondas, sem emenda nas bordas. */
function leafShade(): THREE.CanvasTexture {
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d')!;
  const r = rng(61);
  g.fillStyle = '#000';
  g.fillRect(0, 0, S, S);
  g.fillStyle = '#fff';
  for (let i = 0; i < 8; i++) {
    const [cx, cy] = [r() * S, r() * S];
    const reach = 45 + r() * 45;
    for (let k = 0; k < 115; k++) {
      const a = r() * 6.283;
      const d = Math.sqrt(r()) * reach * (r() < 0.2 ? 1.35 : 1);
      const x = cx + Math.cos(a) * d * 1.35;
      const y = cy + Math.sin(a) * d * 0.8;
      const [rx, ry, turn] = [4 + r() * 5, 3 + r() * 3.5, r() * 3];
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
        g.beginPath();
        g.ellipse(x + ox, y + oy, rx, ry, turn, 0, 6.283);
        g.fill();
      }
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

export interface RoadMesh {
  mesh: THREE.Mesh;
  time: { value: number };
}

export interface RoadLook {
  color: string;
  /** tracejado no meio da pista */
  dash: boolean;
  /** areia espalhada nas beiradas, de 0 a 1 */
  sand: number;
  /** cor da linha das bordas; branca se não vier */
  edge?: [number, number, number];
  /** sombra de folhas pintada na pista, de 0 a 1: a sombra de verdade só alcança uns 30 m */
  dapple?: number;
  /** GLSL que pinta por cima do asfalto e das linhas e por baixo das faixas de nitro; enxerga `lat`, `s`, `vXZ` e `diffuseColor` */
  paint?: { functions?: string; main: string };
}

export function createRoad(track: Track, look: RoadLook = { color: '#6d6a72', dash: true, sand: 0 }): RoadMesh {
  const across = [-6.6, -4.4, -2.2, 0, 2.2, 4.4, 6.6];
  const n = track.count;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const s = i * track.step;
    for (const lat of across) {
      const p = track.at(s, lat);
      pos.push(p.x, 0.03 + 0.05 * (1 - (lat / 6.6) ** 2), p.z);
      uv.push(lat, s);
    }
    if (i === n) break;
    for (let k = 0; k < across.length - 1; k++) {
      const a = i * across.length + k;
      const b = a + across.length;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (g.getAttribute('normal').getY(0) < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
    g.setIndex(idx);
    g.computeVertexNormals();
  }

  const surf = surfaceTexture(512, asphaltHeight(512), 1.5, noiseCanvas(512, [128, 64, 32], 5));
  const time = { value: 0 };
  const m = new THREE.MeshStandardMaterial({ color: look.color, roughness: 0.86 });
  const shade = look.dapple ? leafShade() : null;
  m.userData.textures = shade ? [surf, shade] : [surf];
  const boosts = track.data.boosts.map((b) => new THREE.Vector4(b.s, b.length, b.width, 0));
  m.onBeforeCompile = (shader) => {
    shader.uniforms.surf = { value: surf };
    shader.uniforms.time = time;
    if (shade) shader.uniforms.shade = { value: shade };
    shader.uniforms.trackLength = { value: track.length };
    shader.uniforms.boosts = { value: boosts };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRoad;\nvarying vec2 vXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad = uv; vXZ = position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec2 vRoad; varying vec2 vXZ;
        uniform sampler2D surf; uniform float time; uniform float trackLength;${look.dapple ? ' uniform sampler2D shade;' : ''}
        uniform vec4 boosts[${boosts.length}];
        float paintRough = 0.0; float padGlow = 0.0;
        ${look.paint?.functions ?? ''}
        // faixa com borda suave do tamanho de um pixel
        float band(float x, float a, float b) {
          float w = fwidth(x) + 0.001;
          return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x));
        }`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        float lat = vRoad.x; float s = vRoad.y;
        vec3 fine = texture2D(surf, vXZ * 0.42).rgb;
        float wide = texture2D(surf, vXZ * 0.013).a;
        diffuseColor.rgb *= 0.80 + 0.26 * fine.b + 0.28 * (wide - 0.5);
        // borracha dos pneus: faixas escuras e falhadas onde os karts passam
        float rubber = exp(-pow((abs(lat) - 2.6) * 1.1, 2.0)) * smoothstep(0.38, 0.62, texture2D(surf, vec2(lat * 0.09, s * 0.004)).a);
        diffuseColor.rgb *= 1.03 - 0.17 * rubber;
        // remendos e manchas largas
        diffuseColor.rgb *= 0.94 + 0.12 * smoothstep(0.42, 0.58, texture2D(surf, vXZ * 0.0047 + 0.3).a);
        float wear = 0.84 + 0.22 * fine.b;
        float edge = band(abs(lat), 5.45, 5.72);
        float dash = ${look.dash ? '1.0' : '0.0'} * band(abs(lat), -1.0, 0.13) * band(mod(s, 7.0), 0.0, 3.0);
        float start = 1.0 - smoothstep(9.0, 10.0, abs(s - trackLength * step(trackLength * 0.5, s)));
        float line = max(edge, dash * (1.0 - start));
        // grid de largada
        float sb = s - trackLength;
        float cell = mod(-sb - 6.0 + 1.9, 5.0);
        float inGrid = step(-24.5, sb) * step(sb, -4.0);
        float slot = band(abs(abs(lat) - 2.7), -1.0, 1.35) * band(cell, 0.0, 0.16) * inGrid;
        line = max(line * (1.0 - inGrid * band(abs(lat), -1.0, 0.3)), slot);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.93, 0.91, 0.86), vec3(${(look.edge ?? [0.93, 0.91, 0.86]).map((v) => v.toFixed(3)).join(', ')}), edge) * wear, line);
        // quadriculado da chegada
        float ds = s - trackLength * step(trackLength * 0.5, s);
        float chk = band(ds, -1.2, 1.2) * band(abs(lat), -1.0, 5.72) * step(abs(ds), 3.0);
        float sq = mod(floor(lat / 0.8) + floor((ds + 1.2) / 0.8), 2.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.05), vec3(0.95), sq) * wear, chk);
        paintRough = max(line, chk);
        ${look.sand > 0 ? `float drift = smoothstep(5.0, 6.5, abs(lat) + (texture2D(surf, vXZ * 0.05).a - 0.5) * 3.2) * ${look.sand.toFixed(2)};
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.58, 0.32) * (0.85 + 0.3 * fine.b), drift);` : ''}
        ${look.dapple ? `float leafy = max(texture2D(shade, vXZ / 27.0).r, texture2D(shade, vXZ.yx / 41.0 + 0.3).r * 0.8);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.57, 0.62), leafy * ${look.dapple.toFixed(2)});` : ''}
        ${look.paint?.main ?? ''}
        // faixas de nitro: placa turquesa com setas que correm
        for (int i = 0; i < ${boosts.length}; i++) {
          float bs = s - boosts[i].x;
          float inside = band(abs(bs), -1.0, boosts[i].y * 0.5) * band(abs(lat), -1.0, boosts[i].z * 0.5);
          float rim = inside * (1.0 - band(abs(bs), -1.0, boosts[i].y * 0.5 - 0.22) * band(abs(lat), -1.0, boosts[i].z * 0.5 - 0.22));
          float w = bs - time * 5.0 + abs(mod(lat + 5.0, 3.334) - 1.667) * 1.1;
          float arrow = smoothstep(0.42, 0.50, abs(fract(w / 2.4) - 0.5) + 0.0) ;
          arrow = 1.0 - smoothstep(0.20, 0.25, abs(fract(w / 2.4) - 0.5));
          vec3 pad = mix(vec3(0.01, 0.36, 0.55), vec3(0.10, 0.92, 1.0), arrow);
          pad = mix(pad, vec3(1.0, 0.80, 0.12), rim);
          diffuseColor.rgb = mix(diffuseColor.rgb, pad, inside);
          padGlow = max(padGlow, inside * (0.12 + arrow * 0.5) * (1.0 - rim));
          paintRough = max(paintRough, inside);
        }`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.98 - 0.22 * fine.b, 0.5, paintRough);')
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `vec2 bump = (fine.rg - 0.5) * 0.7 * (1.0 - paintRough * 0.7);
        normal = normalize(normal + (viewMatrix * vec4(bump.x, 0.0, bump.y, 0.0)).xyz);`,
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.05, 0.75, 0.95) * padGlow;');
  };
  const mesh = new THREE.Mesh(g, m);
  mesh.receiveShadow = true;
  // o texto do shader muda com o visual da pista, então cada um tem o próprio programa
  m.customProgramCacheKey = () => `road-${boosts.length}-${look.dash}-${look.sand}-${look.edge}-${look.dapple}-${look.paint?.main ?? ''}`;
  return { mesh, time };
}

const LOW_CURB: [number, number][] = [[-0.42, 0.02], [-0.4, 0.13], [-0.27, 0.21], [0, 0.235], [0.27, 0.21], [0.4, 0.13], [0.42, -0.05]];

/** Zebra gordinha dos dois lados, com as cores e o perfil (deslocamento, altura) de cada mundo. */
export function addCurbs(
  add: (x: number, z: number, fn: (b: Builder) => void) => void, track: Track, colors: string[], profile = LOW_CURB, center = 6.42, block = 2.1,
): void {
  const count = Math.round(track.length / block / colors.length) * colors.length;
  const len = track.length / count;
  for (const side of [-1, 1]) {
    for (let i = 0; i < count; i++) {
      const pos: number[] = [];
      const nor: number[] = [];
      const idx: number[] = [];
      // cada gomo tem as pontas arredondadas, como peças encaixadas
      const cuts = [[0.0, 0.86], [0.05, 1], [0.5, 1], [0.95, 1], [1.0, 0.86]];
      cuts.forEach(([t, k]) => {
        const s = (i + t) * len;
        const c = track.at(s);
        profile.forEach(([px, py], j) => {
          const lat = side * center + px * k;
          pos.push(c.x - c.tz * lat, py * k, c.z + c.tx * lat);
          const a = profile[Math.max(0, j - 1)];
          const b = profile[Math.min(profile.length - 1, j + 1)];
          let nx = -(b[1] - a[1]);
          let ny = b[0] - a[0];
          const l = Math.hypot(nx, ny);
          nx /= l;
          ny /= l;
          const nt = t === 0 ? -0.5 : t === 1 ? 0.5 : 0;
          nor.push(-c.tz * nx + c.tx * nt, ny, c.tx * nx + c.tz * nt);
        });
      });
      const w = profile.length;
      for (let r = 0; r < cuts.length - 1; r++)
        for (let j = 0; j < w - 1; j++) {
          const a = r * w + j;
          idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      // garante a face para cima
      const [a, b, c] = idx;
      const e1 = [0, 1, 2].map((k) => pos[b * 3 + k] - pos[a * 3 + k]);
      const e2 = [0, 1, 2].map((k) => pos[c * 3 + k] - pos[a * 3 + k]);
      const up = nor[0] * (e1[1] * e2[2] - e1[2] * e2[1]) + nor[1] * (e1[2] * e2[0] - e1[0] * e2[2]) + nor[2] * (e1[0] * e2[1] - e1[1] * e2[0]);
      g.setIndex(up < 0 ? idx.map((_, k) => idx[k - (k % 3) + [0, 2, 1][k % 3]]) : idx);
      const mid = track.at((i + 0.5) * len, side * center);
      add(mid.x, mid.z, (bl) => bl.add(g, colors[i % colors.length], 0.5));
    }
  }
}

/** Cerca macia: postes amarelos com barra creme por fora, cerquinha branca por dentro. */
export function addFences(add: (x: number, z: number, fn: (b: Builder) => void) => void, track: Track): void {
  const LAT = 10.5;
  const posts = Math.round(track.length / 5);
  const step = track.length / posts;
  const post = new THREE.CapsuleGeometry(0.24, 0.62, 3, 10);
  const foot = new THREE.CylinderGeometry(0.3, 0.33, 0.2, 14);
  const rail = new THREE.CylinderGeometry(0.115, 0.115, 1, 8, 1, true).rotateX(Math.PI / 2);
  const picket = new THREE.CapsuleGeometry(0.13, 0.55, 2, 6);
  const slat = new THREE.CylinderGeometry(0.05, 0.05, 1, 6, 1, true).rotateX(Math.PI / 2);
  for (let i = 0; i < posts; i++) {
    const s = i * step;
    // por fora
    const p = track.at(s, -LAT);
    const q = track.at(s + step, -LAT);
    const yaw = Math.atan2(q.x - p.x, q.z - p.z);
    const len = Math.hypot(q.x - p.x, q.z - p.z);
    add(p.x, p.z, (b) => {
      b.add(post, '#ffbf1f', 0.42, mat(p.x, 0.52, p.z, 0, yaw, 0));
      b.add(foot, '#f0a315', 0.5, mat(p.x, 0.1, p.z));
      b.add(rail, '#fdf0d6', 0.45, mat((p.x + q.x) / 2, 0.68, (p.z + q.z) / 2, 0, yaw, 0, 1, 1, len));
    });
    // por dentro
    const a = track.at(s, LAT);
    const c = track.at(s + step, LAT);
    const ya = Math.atan2(c.x - a.x, c.z - a.z);
    const la = Math.hypot(c.x - a.x, c.z - a.z);
    add(a.x, a.z, (b) => {
      const n = 5;
      for (let k = 0; k < n; k++) b.add(picket, '#fff3df', 0.55, mat(a.x + ((c.x - a.x) * k) / n, 0.36, a.z + ((c.z - a.z) * k) / n, 0, ya, 0, 0.7, 1, 1.1));
      for (const h of [0.28, 0.52]) b.add(slat, '#f7e6c9', 0.55, mat((a.x + c.x) / 2, h, (a.z + c.z) / 2, 0, ya, 0, 1, 1, la));
    });
  }
}
