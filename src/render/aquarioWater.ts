// Água do Aquário Azul: o mar em volta do prédio, os vidros, os reflexos ondulados (cáusticas) no piso e as bolhas.
import * as THREE from 'three';
import { rng } from './toy';
import { noiseCanvas, surfaceTexture } from './trackMesh';

/** Relógio de tudo o que se mexe na água. */
export const tide = { value: 0 };

/** Teia de luz que a água desenha no chão, sem emenda nas bordas. */
export function causticTexture(size = 256, cells = 7): THREE.DataTexture {
  const r = rng(64);
  const pts = Array.from({ length: cells * cells }, () => [r(), r()]);
  const warp = noiseCanvas(size, [6, 12], 8);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const w = warp[x + y * size] - 0.5;
      const u = (x / size) * cells + w * 1.1;
      const v = (y / size) * cells - w * 0.9;
      const [iu, iv] = [Math.floor(u), Math.floor(v)];
      let [a, b] = [9, 9];
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) {
          const p = pts[((iu + i + cells) % cells) + ((iv + j + cells) % cells) * cells];
          const d = Math.hypot(iu + i + p[0] - u, iv + j + p[1] - v);
          if (d < a) [a, b] = [d, a];
          else if (d < b) b = d;
        }
      const line = Math.max(0, 1 - (b - a) * 2.6) ** 2.2;
      data.set([line * 255, 0, 0, 255], (x + y * size) * 4);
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

/** Duas teias que se cruzam andando em sentidos diferentes: onde coincidem, a luz acende. */
export const CAUSTICS = /* glsl */ `
uniform sampler2D web; uniform float tide;
float caustic(vec2 p) {
  vec2 q = p + 0.35 * vec2(sin(p.y * 0.45 + tide * 0.5), cos(p.x * 0.4 - tide * 0.4));
  float a = texture2D(web, q * vec2(0.050, 0.078) + tide * vec2(0.011, 0.007)).r;
  float b = texture2D(web, q * vec2(0.067, 0.058) - tide * vec2(0.008, 0.012)).r;
  return min(a, b) * 1.7 + a * b * 0.6;
}`;

export interface SeaTextures { web: THREE.DataTexture; noise: THREE.DataTexture }

export function seaTextures(): SeaTextures {
  return { web: causticTexture(), noise: surfaceTexture(256, noiseCanvas(256, [48, 24, 12, 96], 6), 1.2) };
}

/**
 * Luz da pista e do piso: placas de pedra, luz quente junto dos postes e reflexo da água.
 * Usa `lat`, `s` e `pos` (posição no mapa) e muda `diffuseColor`; o brilho sai em `wet`.
 */
export const floorGlsl = (lampGap: number) => /* glsl */ `
  float inLane = step(abs(lat), 50.0);
  vec2 cellSize = vec2(3.05, 4.3);
  vec2 tile = mix(pos / 4.3, vec2(lat / cellSize.x + 0.5, s / cellSize.y), inLane);
  tile.y += 0.5 * mod(floor(tile.x), 2.0);
  vec2 cell = floor(tile); vec2 f = abs(fract(tile) - 0.5);
  vec2 fw = fwidth(tile) + 0.0005;
  float seam = max(smoothstep(0.5 - 0.012 - fw.x, 0.5, f.x), smoothstep(0.5 - 0.009 - fw.y, 0.5, f.y));
  float shade = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
  diffuseColor.rgb *= 0.93 + 0.14 * shade;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.10, 0.98, 0.95), step(0.6, fract(shade * 7.0)));
  diffuseColor.rgb *= 1.0 - 0.30 * seam * (1.0 - smoothstep(30.0, 110.0, vDepth));
  // postes de luz: um círculo quente no chão em volta de cada um
  float along = (fract(s / ${lampGap.toFixed(4)} + 0.5) - 0.5) * ${lampGap.toFixed(4)};
  float lampLit = inLane * exp(-(along * along * 0.055 + pow(abs(lat) - 10.4, 2.0) * 0.075));
  float patches = smoothstep(0.47, 0.60, texture2D(grain, pos * 0.013 + 0.13).b);
  wet = vec3(0.07, 0.74, 0.90) * caustic(pos) * (0.08 + 0.92 * patches) * 0.85 * (1.0 - 0.6 * lampLit);
  wet += diffuseColor.rgb * vec3(1.6, 0.72, 0.18) * lampLit;
  // manchas de luz quente do teto
  wet += diffuseColor.rgb * vec3(0.85, 0.36, 0.10) * smoothstep(0.46, 0.64, texture2D(grain, pos.yx * 0.009 + 0.61).b);
  // clarão azul que vem dos vidros
  wet += vec3(0.0, 0.10, 0.14) * smoothstep(10.0, 17.0, abs(lat)) * inLane;`;

/** Troca o asfalto por pedra polida com reflexo de água, sem mexer no gerador de pista. */
export function wetRoad(mesh: THREE.Mesh, sea: SeaTextures, lampGap: number): void {
  const m = mesh.material as THREE.MeshStandardMaterial;
  const base = m.onBeforeCompile;
  m.userData.textures = [...(m.userData.textures as THREE.Texture[]), sea.web, sea.noise];
  m.onBeforeCompile = (s, r) => {
    base.call(m, s, r);
    Object.assign(s.uniforms, { web: { value: sea.web }, grain: { value: sea.noise }, tide });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vDepth;').replace('#include <project_vertex>', '#include <project_vertex>\nvDepth = -mvPosition.z;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vDepth; uniform sampler2D grain; vec3 wet = vec3(0.0);${CAUSTICS}`)
      .replace('// faixas de nitro', `{ vec2 pos = vXZ; ${floorGlsl(lampGap)} }\nwet *= 1.0 - paintRough * 0.5;\n// faixas de nitro`)
      .replace('0.98 - 0.22 * fine.b', '0.56 - 0.16 * fine.b')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += wet * (1.0 - min(1.0, padGlow * 4.0));');
  };
  m.customProgramCacheKey = () => 'aquario-road';
}

/** Piso do salão (`lamps` = distância entre postes) ou areia do fundo do mar (`lamps` = 0). */
export function groundMaterial(sea: SeaTextures, color: string, lamps: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, roughness: lamps ? 0.45 : 0.95 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { web: { value: sea.web }, grain: { value: sea.noise }, tide });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vDepth; varying vec2 vLane; varying vec2 vSpot;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLane = uv; vSpot = position.xz;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvDepth = -mvPosition.z;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vDepth; varying vec2 vLane; varying vec2 vSpot; uniform sampler2D grain; vec3 wet = vec3(0.0);${CAUSTICS}`)
      .replace('#include <color_fragment>', lamps
        ? `#include <color_fragment>
          { float lat = vLane.x; float s = vLane.y; vec2 pos = vSpot;
            ${floorGlsl(lamps)}
            // moldura clara que acompanha a zebra
            float lip = step(abs(lat), 50.0) * (1.0 - smoothstep(7.75, 7.82, abs(lat)));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.55, 0.34), lip); wet *= 1.0 - 0.7 * lip; }`
        : `#include <color_fragment>
          { float g = texture2D(grain, vSpot * 0.05).b; float w = texture2D(grain, vSpot * 0.35).b;
            diffuseColor.rgb *= 0.72 + 0.36 * g + 0.22 * w;
            wet = vec3(0.18, 0.75, 0.80) * caustic(vSpot * 1.3) * 0.55 + vec3(0.0, 0.10, 0.13); }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += wet;');
  };
  m.customProgramCacheKey = () => `aquario-ground-${lamps}`;
  return m;
}

const OCEAN = /* glsl */ `
vec3 ocean(float h) {
  vec3 c = mix(vec3(0.0, 0.10, 0.32), vec3(0.0, 0.21, 0.50), smoothstep(-0.05, 0.10, h));
  c = mix(c, vec3(0.0, 0.40, 0.68), smoothstep(0.06, 0.34, h));
  return mix(c, vec3(0.03, 0.70, 0.86), smoothstep(0.26, 0.85, h));
}`;

/** O mar visto de dentro do prédio: fica na frente do céu comum e tampa as nuvens. */
export function createSea(x: number, z: number, radius: number, sea: SeaTextures): THREE.Mesh {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { web: { value: sea.web }, grain: { value: sea.noise }, tide },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      varying vec3 vDir; uniform sampler2D grain;
      ${CAUSTICS} ${OCEAN}
      void main() {
        vec3 d = normalize(vDir);
        vec3 c = ocean(d.y);
        // superfície lá em cima, com manchas claras achatadas pela distância
        float up = max(d.y, 0.02);
        vec2 top = d.xz / up * 15.0;
        // (manchas soltas, como lascas de espelho, em vez de uma rede contínua)
        float flake = smoothstep(0.52, 0.76, texture2D(grain, top * vec2(0.012, 0.040) + tide * 0.004).b);
        c += vec3(0.30, 0.85, 0.95) * (flake * 0.65 + caustic(top) * 0.16) * smoothstep(0.18, 0.6, d.y);
        // raios de luz que descem da superfície
        float a = atan(d.z, d.x);
        float ray = texture2D(grain, vec2(a * 1.6 + d.y * 0.22, tide * 0.006)).b * 0.6 + texture2D(grain, vec2(a * 3.7 + d.y * 0.4, 0.4 - tide * 0.009)).b * 0.4;
        c += vec3(0.08, 0.50, 0.58) * smoothstep(0.52, 0.74, ray) * smoothstep(0.02, 0.45, d.y) * 0.8;
        // montes de coral ao longe
        float ridge = 0.035 + 0.05 * texture2D(grain, vec2(a * 0.48, 0.3)).b + 0.02 * texture2D(grain, vec2(a * 2.1, 0.7)).b;
        c = mix(c, vec3(0.0, 0.15, 0.38), smoothstep(ridge + 0.006, ridge - 0.006, d.y) * 0.75);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 40, 24), m);
  mesh.position.set(x, 0, z);
  mesh.frustumCulled = false;
  // por último entre os opacos: só pinta onde nada tampou
  mesh.renderOrder = 1;
  return mesh;
}

/** Fundo de água dos tanques redondos, desenhado na parede de trás. */
export function tankWaterMaterial(sea: SeaTextures, top: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { web: { value: sea.web }, tide },
    vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `varying vec3 vP; ${CAUSTICS} ${OCEAN}
      void main() {
        float h = vP.y / ${top.toFixed(2)};
        vec3 c = ocean(0.05 + h * 0.62);
        float a = atan(vP.z, vP.x);
        c += vec3(0.3, 0.9, 1.0) * caustic(vec2(a * 14.0 + vP.y * 0.8, vP.y * 0.35)) * h * h * 0.5;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** Vidro: película azul com faixas de brilho. `uv` em metros (ao longo, altura de 0 a 1 em `aTop`). */
export function glassMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `varying vec2 vUv; varying vec3 vN; varying vec3 vE;
      void main() { vUv = uv; vN = normal; vec4 w = modelMatrix * vec4(position, 1.0); vE = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `varying vec2 vUv; varying vec3 vN; varying vec3 vE;
      void main() {
        float face = abs(dot(normalize(vN), normalize(vE)));
        float rim = pow(1.0 - face, 3.0);
        // brilho diagonal largo e um fino ao lado, repetidos a cada placa
        float d = fract((vUv.x + vUv.y * 0.55) / 11.0);
        float sheen = smoothstep(0.10, 0.13, d) * (1.0 - smoothstep(0.22, 0.25, d)) + 0.7 * smoothstep(0.28, 0.29, d) * (1.0 - smoothstep(0.31, 0.32, d));
        float a = 0.10 + 0.20 * rim + sheen * 0.10;
        gl_FragColor = vec4(mix(vec3(0.05, 0.62, 0.86), vec3(0.72, 0.98, 1.0), clamp(sheen * 0.7 + rim * 0.6, 0.0, 1.0)), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** Colunas de bolhas que sobem, estouram no alto e recomeçam. `list`: base e altura da subida. */
export function createBubbles(list: { x: number; y: number; z: number; rise: number }[], each: number): THREE.Points {
  const n = list.length * each;
  const pos = new Float32Array(n * 3);
  const run = new Float32Array(n * 3);
  const r = rng(77);
  list.forEach((c, i) => {
    for (let k = 0; k < each; k++) {
      pos.set([c.x + (r() - 0.5) * 0.9, c.y, c.z + (r() - 0.5) * 0.9], (i * each + k) * 3);
      run.set([c.rise, r(), 0.12 + r() ** 2 * 0.34], (i * each + k) * 3);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('run', new THREE.BufferAttribute(run, 3));
  const view = { value: 600 };
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { tide, view },
    vertexShader: /* glsl */ `attribute vec3 run; uniform float tide; uniform float view; varying float vA;
      void main() {
        float t = fract(run.y + tide * (0.9 + run.z * 2.0) / run.x);
        vec3 p = position + vec3(sin(tide * 1.7 + run.y * 40.0) * 0.22, t * run.x, cos(tide * 1.4 + run.y * 30.0) * 0.22);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        vA = smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.93, 1.0, t)) * (1.0 - smoothstep(45.0, 80.0, -mv.z));
        gl_Position = projectionMatrix * mv;
        gl_PointSize = min(run.z * (0.7 + 0.5 * t) * 2.0 * view / max(1.0, -mv.z), 90.0);
      }`,
    fragmentShader: /* glsl */ `varying float vA;
      void main() {
        vec2 q = gl_PointCoord * 2.0 - 1.0; float d = length(q);
        float ring = smoothstep(0.62, 0.88, d) * (1.0 - smoothstep(0.90, 1.0, d));
        float dot_ = 1.0 - smoothstep(0.10, 0.24, length(q - vec2(-0.34, -0.38)));
        float a = (max(ring * 0.75, dot_) + 0.12 * (1.0 - smoothstep(0.9, 1.0, d))) * vA;
        if (a < 0.01) discard;
        gl_FragColor = vec4(0.80, 0.98, 1.0, a);
      }`,
  }));
  points.frustumCulled = false;
  points.renderOrder = 2;
  points.onBeforeRender = (renderer, _s, camera) => {
    view.value = (renderer.domElement.height / 2) * camera.projectionMatrix.elements[5];
    (points.material as THREE.ShaderMaterial).uniformsNeedUpdate = true;
  };
  return points;
}

/** Halo quente em volta das lâmpadas. */
export function createHalos(points: THREE.Vector3[]): THREE.Points {
  const view = { value: 600 };
  const halo = new THREE.Points(new THREE.BufferGeometry().setFromPoints(points), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { view },
    vertexShader: `uniform float view; varying float vA; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0);
      vA = 1.0 - smoothstep(50.0, 110.0, -p.z);
      gl_Position = projectionMatrix * p; gl_PointSize = min(3.0 * view / max(1.0, -p.z), 260.0); }`,
    fragmentShader: `varying float vA; void main() { float d = length(gl_PointCoord - 0.5) * 2.0;
      gl_FragColor = vec4(1.0, 0.62, 0.20, pow(max(0.0, 1.0 - d), 2.2) * 0.42 * vA);
      #include <colorspace_fragment>
    }`,
  }));
  halo.renderOrder = 3;
  halo.onBeforeRender = (renderer, _s, camera) => {
    view.value = (renderer.domElement.height / 2) * camera.projectionMatrix.elements[5];
    (halo.material as THREE.ShaderMaterial).uniformsNeedUpdate = true;
  };
  return halo;
}
