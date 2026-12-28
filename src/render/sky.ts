// Céu, nuvens e luz ambiente. O mapa de reflexos (papel do HDRI) é gerado a partir deste mesmo céu,
// então a luz combina com o cenário e não há arquivo pesado para baixar.
import * as THREE from 'three';
import { Builder, mat, rng } from './toy';

export const SUN = new THREE.Vector3(0.52, 0.78, 0.36).normalize();

const skyVertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position.z = gl_Position.w * 0.99999;
}`;

const skyFragment = /* glsl */ `
varying vec3 vDir;
uniform vec3 sun;
uniform float env;
void main() {
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  vec3 top = vec3(0.045, 0.24, 0.80);
  vec3 mid = vec3(0.16, 0.50, 0.98);
  vec3 low = vec3(0.62, 0.86, 1.0);
  vec3 c = mix(low, mid, smoothstep(0.0, 0.28, h));
  c = mix(c, top, smoothstep(0.22, 0.95, h));
  float s = max(dot(d, sun), 0.0);
  c += vec3(1.0, 0.82, 0.5) * (pow(s, 6.0) * 0.12 + pow(s, 60.0) * 0.35);
  if (env > 0.5) {
    c += vec3(1.0, 0.9, 0.7) * pow(s, 350.0) * 24.0;
    c = mix(vec3(dot(c, vec3(0.33))) * vec3(1.06, 1.0, 0.94), c, 0.45) * 1.25;
    c = mix(c, vec3(0.44, 0.40, 0.29), smoothstep(0.02, -0.12, d.y));
  }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Mapa de reflexos e luz ambiente tirado de uma cena só com o céu. */
export function bakeSky(renderer: THREE.WebGLRenderer, env: THREE.Scene): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const out = pmrem.fromScene(env, 0.02, 0.1, 1000);
  pmrem.dispose();
  return out;
}

export function createSky(renderer: THREE.WebGLRenderer, scene: THREE.Scene): THREE.Group {
  const group = new THREE.Group();
  const make = (env: number) =>
    new THREE.Mesh(
      new THREE.SphereGeometry(400, 32, 20),
      new THREE.ShaderMaterial({
        vertexShader: skyVertex, fragmentShader: skyFragment, side: THREE.BackSide, depthWrite: false,
        uniforms: { sun: { value: SUN }, env: { value: env } },
      }),
    );
  const envScene = new THREE.Scene();
  const envSky = make(1);
  envScene.add(envSky);
  scene.environment = bakeSky(renderer, envScene).texture;
  envSky.geometry.dispose();

  const dome = make(0);
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  group.add(dome);
  group.add(createClouds());
  return group;
}

/** Nuvens gordinhas em volta do mapa; `lit` é a cor do lado do sol e `shade`, a de baixo. */
export function createClouds(lit = new THREE.Vector3(1.08, 1.06, 1.03), shade = new THREE.Vector3(0.55, 0.76, 1.0)): THREE.Mesh {
  const r = rng(21);
  const b = new Builder();
  const puff = new THREE.IcosahedronGeometry(1, 3);
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * Math.PI * 2 + r() * 0.25;
    const dist = 250 + r() * 70;
    const s = 9 + r() * 9;
    b.at(mat(Math.cos(a) * dist, 62 + r() * 75, Math.sin(a) * dist, 0, -a + Math.PI / 2, 0, s), () => {
      const n = 4 + Math.floor(r() * 3);
      for (let k = 0; k < n; k++) {
        const t = k / (n - 1) - 0.5;
        const h = 0.55 + 0.6 * Math.cos(t * 2.6) * (0.75 + r() * 0.4);
        b.add(puff, '#ffffff', 1, mat(t * 3.6, h * 0.35, (r() - 0.5) * 0.5, 0, 0, 0, h * 0.95, h * 0.85, h * 0.7));
      }
      b.add(puff, '#ffffff', 1, mat(0, -0.05, 0, 0, 0, 0, 2.1, 0.34, 0.6));
    });
  }
  // nuvem não recebe sombra nem reflexo: branco em cima, azul bem claro embaixo
  const m = new THREE.ShaderMaterial({
    vertexShader: `varying vec3 vN; varying vec3 vP;
      void main() { vN = normal; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 vN; uniform vec3 sun; uniform vec3 lit; uniform vec3 shade;
      void main() {
        vec3 n = normalize(vN);
        float l = smoothstep(-0.7, 0.8, n.y * 0.8 + dot(n, sun) * 0.5);
        gl_FragColor = vec4(mix(shade, lit, l), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    uniforms: { sun: { value: SUN }, lit: { value: lit }, shade: { value: shade } },
  });
  const mesh = new THREE.Mesh(b.build(), m);
  mesh.frustumCulled = false;
  return mesh;
}

/** Tom final da imagem (color grade), aplicado dentro do próprio tone mapping: não custa uma passada extra. */
export function installColorGrade(): void {
  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
    'vec3 CustomToneMapping( vec3 color ) { return color; }',
    /* glsl */ `vec3 CustomToneMapping( vec3 color ) {
      color *= toneMappingExposure;
      // curva suave que segura os brancos sem lavar as cores
      vec3 x = max(color, vec3(0.0));
      vec3 mapped = x * (1.0 + x * 0.12) / (1.0 + x * 0.52);
      float l = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
      mapped = mix(vec3(l), mapped, 1.16);
      // sombras levemente azuladas, luzes quentes
      mapped += mix(vec3(-0.002, 0.001, 0.010), vec3(0.014, 0.005, -0.010), smoothstep(0.0, 0.7, l));
      return clamp(mapped, 0.0, 1.0);
    }`,
  );
}
