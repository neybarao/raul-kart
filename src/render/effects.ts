// Partículas, rastro do nitro, bolha e coletáveis.
import * as THREE from 'three';
import type { Pickup } from '../game/race';
import { Builder, extrude, mat, starShape } from './toy';
import { SHARP_BLEND, SHARP_GLOW } from './post';
import { box } from './props';

const MAX = 420;

export class Particles {
  readonly points: THREE.Points;
  private readonly pos = new Float32Array(MAX * 3);
  private readonly col = new Float32Array(MAX * 4);
  private readonly size = new Float32Array(MAX);
  private readonly vel = new Float32Array(MAX * 3);
  private readonly life = new Float32Array(MAX);
  private readonly total = new Float32Array(MAX).fill(1);
  private readonly grav = new Float32Array(MAX);
  private readonly size0 = new Float32Array(MAX);
  private next = 0;
  readonly scale = { value: 600 };

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('tint', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      ...SHARP_BLEND,
      uniforms: { scale: this.scale },
      vertexShader: `attribute vec4 tint; attribute float size; varying vec4 vTint; uniform float scale;
        void main() { vTint = tint; vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = min(size * scale / max(0.1, -mv.z), 160.0); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec4 vTint;
        void main() { float d = length(gl_PointCoord - 0.5) * 2.0;
          gl_FragColor = vec4(vTint.rgb, vTint.a * (1.0 - smoothstep(0.55, 1.0, d)));
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
  }

  emit(p: THREE.Vector3, v: [number, number, number], color: THREE.Color, size: number, life: number, gravity = 0): void {
    const i = this.next;
    this.next = (this.next + 1) % MAX;
    this.pos.set([p.x, p.y, p.z], i * 3);
    this.vel.set(v, i * 3);
    this.col.set([color.r, color.g, color.b, 1], i * 4);
    this.size0[i] = size;
    this.life[i] = this.total[i] = life;
    this.grav[i] = gravity;
  }

  burst(p: THREE.Vector3, colors: THREE.Color[], count: number, speed: number, size: number, life: number, gravity: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.283;
      const u = Math.random() * 0.9 + 0.1;
      const s = speed * (0.5 + Math.random() * 0.6);
      this.emit(p, [Math.cos(a) * s * (1 - u * 0.4), u * s, Math.sin(a) * s * (1 - u * 0.4)], colors[i % colors.length], size * (0.6 + Math.random() * 0.7), life * (0.6 + Math.random() * 0.5), gravity);
    }
  }

  update(dt: number): void {
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) {
        this.size[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      for (let k = 0; k < 3; k++) this.pos[i * 3 + k] += this.vel[i * 3 + k] * dt;
      if (this.pos[i * 3 + 1] < 0.08) this.pos[i * 3 + 1] = 0.08;
      const t = Math.max(0, this.life[i] / this.total[i]);
      this.col[i * 4 + 3] = Math.min(1, t * 1.8);
      this.size[i] = this.size0[i] * (0.45 + 0.55 * t);
    }
    for (const n of ['position', 'tint', 'size']) this.points.geometry.getAttribute(n).needsUpdate = true;
  }
}

const flameGeo = new THREE.ConeGeometry(0.2, 1, 14, 6, true).translate(0, -0.5, 0).rotateX(-Math.PI / 2).rotateY(Math.PI);
export const flameTime = { value: 0 };
const flameMat = (inner: string, outer: string) =>
  new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, ...SHARP_GLOW, side: THREE.DoubleSide,
    uniforms: { time: flameTime, a: { value: new THREE.Color(inner) }, b: { value: new THREE.Color(outer) } },
    vertexShader: `varying float vT; varying vec3 vN; varying vec3 vV; uniform float time;
      void main() { vT = -position.z; vec3 p = position;
        p.xy *= 1.0 + 0.22 * sin(vT * 16.0 - time * 44.0) * vT;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying float vT; varying vec3 vN; varying vec3 vV; uniform vec3 a; uniform vec3 b;
      void main() { float f = abs(dot(normalize(vN), normalize(vV)));
        float k = pow(1.0 - vT, 1.4) * smoothstep(0.0, 0.7, f);
        gl_FragColor = vec4(mix(b, a, k * k) * 0.85, k);
        #include <colorspace_fragment>
      }`,
  });
const flameOuter = flameMat('#ffc23a', '#ff5a00');
const flameInner = flameMat('#8fe4ff', '#0a5cff');

/** Jatos coloridos atrás do kart enquanto o turbo dura. */
export function createFlames(): THREE.Group {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    for (const [m, w, l] of [[flameOuter, 1.15, 1], [flameInner, 0.75, 1.5]] as const) {
      const f = new THREE.Mesh(flameGeo, m);
      f.position.set(s * 0.3, 0.2, -1.3);
      f.scale.set(w, w, l);
      f.userData.length = l;
      g.add(f);
    }
  }
  g.visible = false;
  return g;
}

const bubbleGeo = new THREE.SphereGeometry(1.75, 32, 22);
export function createBubble(): THREE.Mesh {
  const m = new THREE.Mesh(
    bubbleGeo,
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, ...SHARP_BLEND,
      uniforms: { time: flameTime },
      vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP;
        void main() { vP = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP; uniform float time;
        void main() { vec3 n = normalize(vN); float f = 1.0 - abs(dot(n, normalize(vV)));
          vec3 c = 0.6 + 0.4 * cos(6.283 * (vec3(0.55, 0.8, 0.95) + f * 0.9 + vP.y * 0.12 + time * 0.12));
          float spot = smoothstep(0.982, 0.995, dot(n, normalize(vec3(-0.5, 0.66, 0.56))));
          gl_FragColor = vec4(mix(c, vec3(1.0), spot), 0.08 + pow(f, 2.2) * 0.75 + spot * 0.7);
          #include <colorspace_fragment>
        }`,
    }),
  );
  m.position.y = 0.85;
  m.visible = false;
  return m;
}

let halo: THREE.Texture | null = null;
export function glowTexture(): THREE.Texture {
  if (halo) return halo;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d')!;
  const d = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  d.addColorStop(0, 'rgba(255,255,255,1)');
  d.addColorStop(0.35, 'rgba(255,255,255,.45)');
  d.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = d;
  g.fillRect(0, 0, 128, 128);
  return (halo = new THREE.CanvasTexture(cv));
}

export class Pickups {
  readonly group = new THREE.Group();
  private readonly items: { p: Pickup; node: THREE.Group; pop: number }[] = [];

  constructor(list: Pickup[]) {
    const starB = new Builder();
    starB.add(extrude(starShape(0.62), 0.14, 0.13), '#ffc61a', 0.28);
    const boxB = new Builder();
    boxB.add(box(1.15, 1.15, 1.15, 0.16), '#8f5bd8', 0.35);
    for (const s of [0.24]) {
      boxB.add(box(s, 1.2, 1.2, 0.05), '#ffd23f', 0.35);
      boxB.add(box(1.2, 1.2, s, 0.05), '#ffd23f', 0.35);
    }
    for (const s of [-1, 1]) boxB.add(new THREE.TorusGeometry(0.2, 0.075, 8, 16), '#ffd23f', 0.35, mat(s * 0.2, 0.74, 0, 0, 0, s * 0.5));
    const geos = { star: starB.build(), box: boxB.build() };
    const base = starB.mesh().material as THREE.MeshStandardMaterial;
    const glow = base.clone();
    glow.onBeforeCompile = base.onBeforeCompile;
    glow.customProgramCacheKey = () => 'pickup';
    glow.emissive.set('#ff9a00');
    glow.emissiveIntensity = 0.42;
    const halos = {
      star: new THREE.SpriteMaterial({ map: glowTexture(), color: '#ffd23f', opacity: 0.55, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
      box: new THREE.SpriteMaterial({ map: glowTexture(), color: '#c79bff', opacity: 0.4, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    };
    for (const p of list) {
      const node = new THREE.Group();
      const m = new THREE.Mesh(geos[p.kind], p.kind === 'star' ? glow : base);
      m.castShadow = true;
      const h = new THREE.Sprite(halos[p.kind]);
      h.scale.setScalar(p.kind === 'star' ? 2.7 : 3);
      node.add(m, h);
      node.position.set(p.x, 1.05, p.z);
      this.group.add(node);
      this.items.push({ p, node, pop: 1 });
    }
  }

  dispose(): void {
    for (const { node } of this.items) (node.children[0] as THREE.Mesh).geometry.dispose();
  }

  update(t: number, dt: number): void {
    this.items.forEach(({ p, node, pop }, i) => {
      const it = this.items[i];
      it.pop = p.wait > 0 ? 0 : Math.min(1, pop + dt * 3);
      node.visible = it.pop > 0;
      const k = 1 - (1 - it.pop) ** 3;
      node.scale.setScalar(k);
      node.position.y = 1.05 + Math.sin(t * 2.4 + i) * 0.12;
      node.children[0].rotation.y = t * (p.kind === 'star' ? 2.1 : 1.2) + i * 0.4;
    });
  }
}
