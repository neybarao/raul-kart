// Piscinas de bolinhas. Cada bolinha é um quadrado de 2 triângulos virado para a câmera, e o shader desenha nele uma
// esfera perfeita com luz, brilho e sombra das vizinhas: milhares delas custam menos que um personagem.
import * as THREE from 'three';
import { SUN } from './sky';
import { rng } from './toy';

export const BALL_COLORS = ['#e02420', '#ffbe12', '#1e6fdc', '#3da53a', '#ff7a14'];

export interface Pool { x: number; z: number; rx: number; rz: number; ry?: number; level: number; ball: number }

const vertexShader = /* glsl */ `
attribute vec4 ball;   // centro e raio
attribute vec4 tint;   // cor e semente
uniform float time;
varying vec2 vAt; varying vec3 vTint; varying vec3 vRight; varying vec3 vUp; varying vec3 vBack; varying float vHop;
void main() {
  vec3 c = ball.xyz;
  // de vez em quando uma bolinha pula, como pipoca
  float beat = fract(time * 0.16 + tint.a * 7.0);
  float hop = step(0.93, fract(tint.a * 31.7)) * max(0.0, 1.0 - pow(beat * 9.0 - 1.0, 2.0));
  c.y += hop * (0.9 + tint.a * 1.6);
  vHop = hop;
  vBack = normalize(cameraPosition - c);
  vRight = normalize(cross(vec3(0.0, 1.0, 0.0), vBack));
  vUp = cross(vBack, vRight);
  vAt = position.xy * 1.04;
  vTint = tint.rgb;
  gl_Position = projectionMatrix * viewMatrix * vec4(c + (vRight * vAt.x + vUp * vAt.y) * ball.w, 1.0);
}`;

const fragmentShader = /* glsl */ `
uniform vec3 sun;
varying vec2 vAt; varying vec3 vTint; varying vec3 vRight; varying vec3 vUp; varying vec3 vBack; varying float vHop;
void main() {
  float q = dot(vAt, vAt);
  float a = (1.0 - sqrt(q)) / max(fwidth(sqrt(q)), 0.0001) + 0.5;
  if (a <= 0.0) discard;
  float nz = sqrt(max(0.0, 1.0 - q));
  vec3 n = vRight * vAt.x + vUp * vAt.y + vBack * nz;
  float l = max(0.0, dot(n, sun));
  // embaixo as vizinhas tapam a luz
  float open = mix(smoothstep(-0.75, 0.55, n.y), 1.0, vHop * 0.6);
  vec3 c = vTint * (vec3(1.0, 0.92, 0.80) * l * mix(0.35, 1.0, open) + mix(vec3(0.16, 0.10, 0.10), vec3(0.66, 0.66, 0.70), open));
  // plástico: luz que vaza na borda, janela refletida e brilho do sol
  float rim = pow(1.0 - nz, 2.4) * open;
  c += (vTint * 0.6 + vec3(0.16, 0.15, 0.15)) * rim * 0.55;
  vec3 r = reflect(-vBack, n);
  c += vec3(0.75, 0.85, 1.0) * smoothstep(0.55, 0.95, r.y) * 0.10;
  float h = max(0.0, dot(n, normalize(sun + vBack)));
  c += vec3(1.0, 0.95, 0.86) * (pow(h, 26.0) * 0.22 + smoothstep(0.988, 0.996, h) * 0.45);
  gl_FragColor = vec4(c, min(a, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Balls {
  readonly group = new THREE.Group();
  private readonly time = { value: 0 };
  private readonly material = new THREE.ShaderMaterial({ vertexShader, fragmentShader, alphaToCoverage: true, uniforms: { sun: { value: SUN }, time: this.time } });
  private readonly random = rng(505);

  /** Enche a piscina: camada de cima quase encostada, um monte leve no meio e outra camada para tapar os vãos. */
  fill(p: Pool): void {
    const r = this.random;
    const list: number[][] = [];
    const cos = Math.cos(p.ry ?? 0);
    const sin = Math.sin(p.ry ?? 0);
    const gap = p.ball * 1.86;
    for (const layer of [0, 1]) {
      let row = 0;
      for (let z = -p.rz; z <= p.rz; z += gap * 0.87, row++)
        for (let x = -p.rx + ((row + layer) % 2) * gap * 0.5; x <= p.rx; x += gap) {
          const u = x + (r() - 0.5) * gap * 0.45;
          const w = z + (r() - 0.5) * gap * 0.45 + layer * gap * 0.3;
          const e = Math.hypot(u / (p.rx - p.ball), w / (p.rz - p.ball));
          if (e > 1) continue;
          const size = p.ball * (0.88 + r() * 0.3);
          const mound = (1 - e * e) * Math.min(2.6, p.rx * 0.1) + (1 - e) * 0.35 * Math.sin(u * 0.5) * Math.cos(w * 0.43);
          list.push([p.x + u * cos + w * sin, p.level + mound - layer * p.ball * 0.95 + (r() - 0.5) * p.ball * 0.6, p.z - u * sin + w * cos, size]);
        }
    }
    this.add(list);
  }

  /** Bolinhas soltas: [x, y, z, raio]. */
  add(list: number[][]): void {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.instanceCount = list.length;
    const tint = new Float32Array(list.length * 4);
    const c = new THREE.Color();
    list.forEach((_, i) => {
      c.set(BALL_COLORS[Math.floor(this.random() * BALL_COLORS.length)]);
      tint.set([c.r, c.g, c.b, this.random()], i * 4);
    });
    g.setAttribute('ball', new THREE.InstancedBufferAttribute(new Float32Array(list.flat()), 4));
    g.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 4));
    const bounds = new THREE.Box3().setFromPoints(list.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    g.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());
    g.boundingSphere.radius += 3;
    this.group.add(new THREE.Mesh(g, this.material));
  }

  update(t: number): void {
    this.time.value = t;
  }
}
