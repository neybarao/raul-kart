// Lago e riacho com cachoeira. É uma malha só: o lago é um plano e o riacho, uma fita que segue o leito.
// A profundidade e a queda vão gravadas nos vértices, então o shader sabe onde pôr espuma.
import * as THREE from 'three';
import { SUN } from './sky';
import { noiseCanvas, surfaceTexture } from './trackMesh';

export interface Bed {
  /** posição, nível da água e meia largura no ponto t (0 = nascente, 1 = lago) */
  at(t: number): { x: number; z: number; level: number; half: number };
  length: number;
}

export interface Pond { x: number; z: number; rx: number; rz: number; level: number }

export class Stream {
  readonly mesh: THREE.Mesh;
  private readonly time = { value: 0 };

  constructor(bed: Bed, pond: Pond, height: (x: number, z: number) => number, fog: string) {
    const pos: number[] = [];
    const flow: number[] = [];
    const info: number[] = [];
    const idx: number[] = [];

    // lago
    const mouth = bed.at(0.86);
    const step = 0.8;
    const nx = Math.ceil((pond.rx * 2) / step);
    const nz = Math.ceil((pond.rz * 2) / step);
    for (let j = 0; j <= nz; j++)
      for (let i = 0; i <= nx; i++) {
        const x = pond.x - pond.rx + i * step;
        const z = pond.z - pond.rz + j * step;
        pos.push(x, pond.level, z);
        flow.push(x, z);
        // espuma onde a queda bate
        info.push(pond.level - height(x, z), 0, Math.max(0, 1 - Math.hypot(x - mouth.x, z - mouth.z) / 4.2), 1);
        if (i < nx && j < nz) {
          const a = i + j * (nx + 1);
          idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2);
        }
      }

    // riacho
    const rows = 90;
    const across = 6;
    let run = 0;
    let last = bed.at(0);
    for (let r = 0; r <= rows; r++) {
      const p = bed.at(r / rows);
      const q = bed.at(Math.min(1, (r + 1) / rows));
      const o = bed.at(Math.max(0, (r - 1) / rows));
      const [dx, dz] = [q.x - o.x, q.z - o.z];
      const flat = Math.hypot(dx, dz) || 1;
      const steep = Math.min(1, ((o.level - q.level) / flat) * 0.8);
      run += Math.hypot(p.x - last.x, p.level - last.level, p.z - last.z);
      last = p;
      const base = pos.length / 3;
      for (let k = 0; k <= across; k++) {
        const v = (k / across) * 2 - 1;
        // a lâmina que cai é um pouco abaulada
        pos.push(p.x - (dz / flat) * v * p.half, p.level + steep * 0.18 * (1 - v * v), p.z + (dx / flat) * v * p.half);
        flow.push(v * p.half, run);
        info.push(0.08 + (1 - Math.abs(v)) * 0.9, steep, 0, Math.min(1, (1 - r / rows) * 9));
        if (r < rows && k < across) {
          const a = base + k;
          idx.push(a, a + 1, a + across + 1, a + 1, a + across + 2, a + across + 1);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 2));
    g.setAttribute('info', new THREE.Float32BufferAttribute(info, 4));
    g.setIndex(idx);
    g.computeBoundingSphere();

    const surf = surfaceTexture(256, noiseCanvas(256, [12, 24, 48], 31), 5);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { surf: { value: surf }, time: this.time, sun: { value: SUN }, fogColor: { value: new THREE.Color(fog) } },
      vertexShader: /* glsl */ `
        attribute vec2 flow; attribute vec4 info;
        varying vec2 vFlow; varying vec4 vInfo; varying vec3 vWorld;
        void main() { vFlow = flow; vInfo = info; vWorld = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D surf; uniform float time; uniform vec3 sun; uniform vec3 fogColor;
        varying vec2 vFlow; varying vec4 vInfo; varying vec3 vWorld;
        void main() {
          float depth = vInfo.x; float steep = vInfo.y; float splash = vInfo.z;
          if (depth < -0.05) discard;
          vec3 toEye = cameraPosition - vWorld;
          float dist = length(toEye);
          vec3 V = toEye / dist;
          vec3 a = texture2D(surf, vWorld.xz * 0.055 + time * vec2(0.014, 0.010)).rgb;
          vec3 b = texture2D(surf, vWorld.xz * 0.16 - time * vec2(0.021, -0.014)).rgb;
          vec2 slope = (a.rg + b.rg - 1.0) * 0.5;
          vec3 c = mix(vec3(0.20, 0.78, 0.78), vec3(0.02, 0.50, 0.66), smoothstep(0.0, 0.9, depth));
          c *= 0.86 + 0.34 * a.b;
          // copas e céu refletidos, só pela cor: verde na vertical, azul claro no raso
          float fresnel = pow(1.0 - max(V.y, 0.0), 3.0);
          c = mix(c, mix(vec3(0.16, 0.46, 0.24), vec3(0.55, 0.84, 1.0), smoothstep(0.28, 0.74, a.b * 0.6 + b.b * 0.4)), fresnel * 0.38 * (1.0 - steep));
          c += vec3(1.0, 0.95, 0.8) * pow(max(dot(normalize(vec3(slope.x * 2.2, 1.0, slope.y * 2.2)), normalize(V + sun)), 0.0), 160.0) * 1.2;
          // a queda: fios brancos que descem
          float s1 = texture2D(surf, vec2(vFlow.x * 0.20, vFlow.y * 0.030 - time * 0.22)).b;
          float s2 = texture2D(surf, vec2(vFlow.x * 0.42 + 0.3, vFlow.y * 0.045 - time * 0.31)).b;
          float threads = smoothstep(0.42, 0.62, s1 * 0.6 + s2 * 0.45);
          c = mix(c, mix(vec3(0.16, 0.70, 0.90), vec3(0.62, 0.92, 1.0), s2), steep * 0.85);
          float lip = smoothstep(0.03, 0.30, steep) * (1.0 - smoothstep(0.45, 0.9, steep));
          float foam = max(threads * smoothstep(0.1, 0.6, steep), lip * smoothstep(0.35, 0.55, s1 + 0.1));
          float edge = 1.0 - smoothstep(0.05, 0.16 + 0.10 * b.b, depth + (a.b - 0.5) * 0.12);
          foam = max(foam, edge * 0.85);
          foam = max(foam, smoothstep(0.42, 0.72, splash * 0.95 + (b.b - 0.5) * 0.9 + 0.06 * sin(time * 2.5 + splash * 14.0)));
          c = mix(c, vec3(1.0), clamp(foam, 0.0, 1.0) * 0.94);
          c = mix(c, fogColor, smoothstep(60.0, 400.0, dist) * 0.6);
          gl_FragColor = vec4(c, max(foam, 0.86) * smoothstep(-0.05, 0.03, depth) * vInfo.w);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    m.userData.textures = [surf];
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.renderOrder = -1;
  }

  update(t: number): void {
    this.time.value = t;
  }
}
