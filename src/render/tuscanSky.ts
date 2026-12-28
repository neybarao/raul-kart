// Pôr do sol da Toscana: céu pêssego que vira lilás, sol baixo e redondo, nuvens rosadas e serras azuladas ao longe.
import * as THREE from 'three';
import type { SkyLook } from './scenery';
import { createClouds } from './sky';

/** Onde o disco do sol aparece: baixo, quase na linha das colinas. */
const DISC = new THREE.Vector3(-0.82, 0.17, 0.57).normalize();
/** De onde vem a luz: do mesmo lado, porém mais alta e de lado, para as sombras não cobrirem a pista inteira. */
const LIGHT = new THREE.Vector3(-0.5, 0.62, 0.62).normalize();

const lin = (hex: string) => {
  const c = new THREE.Color(hex);
  return new THREE.Vector3(c.r, c.g, c.b);
};

const vertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position.z = gl_Position.w * 0.99999;
}`;

const fragment = /* glsl */ `
varying vec3 vDir;
uniform vec3 sun; uniform vec3 disc; uniform vec3 peach; uniform vec3 pink; uniform vec3 blue; uniform vec3 gold;
uniform float env;
void main() {
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  // perto do sol o dourado sobe mais; do outro lado o lilás desce
  float side = dot(normalize(d.xz + 1e-4), normalize(disc.xz)) * 0.5 + 0.5;
  float lift = h * mix(1.9, 1.0, side * side);
  vec3 c = mix(peach, pink, smoothstep(0.02, 0.24, lift));
  c = mix(c, blue, smoothstep(0.16, 0.62, lift));
  float s = max(dot(d, disc), 0.0);
  c = mix(c, gold, pow(s, 9.0) * 0.72);
  c += gold * pow(s, 90.0) * 0.55;
  if (env > 0.5) {
    c += vec3(1.0, 0.82, 0.5) * pow(max(dot(d, sun), 0.0), 300.0) * 16.0;
    c = mix(vec3(dot(c, vec3(0.33))) * vec3(1.05, 1.0, 0.93), c, 0.55) * 1.18;
    c = mix(c, vec3(0.46, 0.39, 0.21), smoothstep(0.02, -0.12, d.y));
  } else {
    c = mix(c, vec3(1.7, 1.45, 0.85), smoothstep(0.9978, 0.9982, dot(d, disc)));
  }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function dome(env: number): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(400, 32, 20),
    new THREE.ShaderMaterial({
      vertexShader: vertex, fragmentShader: fragment, side: THREE.BackSide, depthWrite: false,
      uniforms: {
        sun: { value: LIGHT }, disc: { value: DISC }, env: { value: env },
        peach: { value: lin('#ffcf9c') }, pink: { value: lin('#eebfca') }, blue: { value: lin('#7f9fe6') }, gold: { value: lin('#ffd069') },
      },
    }),
  );
  m.frustumCulled = false;
  m.renderOrder = -10;
  return m;
}

/** Serras em camadas: cada uma é uma faixa recortada, mais clara quanto mais longe. */
function ranges(): THREE.Group {
  const g = new THREE.Group();
  const layers: [number, number, number, string, string, number][] = [
    [395, 25, 13, '#a99ac2', '#efc0ac', 1.3],
    [375, 13, 10, '#8d8cb4', '#dcb2a2', 4.1],
  ];
  layers.forEach(([radius, base, swing, top, foot, seed], k) => {
    const n = 180;
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const [a, b] = [new THREE.Color(foot), new THREE.Color(top)];
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * Math.PI * 2;
      const h = base + swing * (0.6 * Math.sin(t * 5 + seed) + 0.45 * Math.sin(t * 11 + seed * 2) + 0.2 * Math.sin(t * 23 + seed));
      const [x, z] = [Math.cos(t) * radius, Math.sin(t) * radius];
      pos.push(x, -30, z, x, h, z);
      col.push(a.r, a.g, a.b, b.r, b.g, b.b);
      if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
    m.frustumCulled = false;
    m.renderOrder = -9 + k;
    g.add(m);
  });
  return g;
}

export function createSunset(): SkyLook {
  const group = new THREE.Group();
  group.add(dome(0), createClouds(new THREE.Vector3(1.12, 0.93, 0.72), lin('#f4bfa6')), ranges());
  const env = new THREE.Scene();
  env.add(dome(1));
  return { dome: group, env, ambient: 1.02, light: LIGHT, color: '#ffd9a0', intensity: 3.5 };
}
