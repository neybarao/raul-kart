// Luz e ar da floresta: raios de sol entre as copas, brilho das lanternas e pontinhos de luz no ar.
import * as THREE from 'three';
import { SUN } from './sky';

export interface Shaft { x: number; y: number; z: number; width: number; length: number }

/**
 * Luz volumétrica: cada feixe é uma faixa alinhada com o sol que gira em torno do próprio eixo para encarar a câmera.
 * Um passo de ray marching por pixel daria o mesmo desenho e custaria caro demais num celular.
 */
export class SunShafts {
  readonly mesh: THREE.InstancedMesh;
  private readonly time = { value: 0 };

  constructor(private readonly list: Shaft[]) {
    const g = new THREE.PlaneGeometry(1, 1, 1, 6).translate(0, 0.5, 0);
    const size = new Float32Array(list.length * 3);
    list.forEach((s, i) => size.set([s.width, s.length, (i * 0.618) % 1], i * 3));
    g.setAttribute('size', new THREE.InstancedBufferAttribute(size, 3));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      // meio soma, meio cobertura: clareia o tronco sem acinzentar e continua dourado contra o céu
      premultipliedAlpha: true,
      uniforms: { sun: { value: SUN }, time: this.time },
      vertexShader: /* glsl */ `
        attribute vec3 size;
        uniform vec3 sun;
        varying vec2 vUv; varying float vSeed; varying float vFade; varying float vWide; varying float vLow;
        void main() {
          vec3 foot = instanceMatrix[3].xyz;
          vec3 axis = foot + sun * position.y * size.y;
          vec3 toEye = cameraPosition - axis;
          vec3 side = cross(sun, toEye);
          float across = length(side);
          // o feixe abre um pouco ao descer
          vec3 p = axis + side / max(across, 0.001) * position.x * size.x * mix(1.0, 0.62, position.y);
          vUv = vec2(position.x, position.y);
          vSeed = size.z;
          vWide = size.x;
          // contra o céu aberto o feixe pareceria uma aurora: ele termina na altura das copas
          vLow = 1.0 - smoothstep(6.5, 12.0, p.y - foot.y);
          float d = length(toEye);
          // some perto da câmera, muito longe e quando se olha ao longo dele
          vFade = smoothstep(5.0, 16.0, d) * (1.0 - smoothstep(70.0, 130.0, d)) * smoothstep(0.12, 0.45, across / d);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float time;
        varying vec2 vUv; varying float vSeed; varying float vFade; varying float vWide; varying float vLow;
        float wave(float x) { return 0.5 + 0.5 * sin(x); }
        void main() {
          float x = vUv.x * vWide;
          float s = vSeed * 40.0;
          // feixes finos dentro do largo, que respiram como se as folhas mexessem
          float rays = 0.30 + 0.45 * pow(wave(x * 2.1 + s + time * 0.16), 2.0) + 0.45 * pow(wave(x * 4.7 - s * 1.7 - time * 0.23), 3.0);
          float edge = pow(max(0.0, 1.0 - 4.0 * vUv.x * vUv.x), 1.5);
          float along = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
          float a = rays * edge * along * vFade * 0.72 * vLow;
          gl_FragColor = vec4(vec3(1.0, 0.90, 0.50) * a, a * 0.5);
        }`,
    });
    this.mesh = new THREE.InstancedMesh(g, m, list.length);
    const at = new THREE.Matrix4();
    list.forEach((s, i) => this.mesh.setMatrixAt(i, at.makeTranslation(s.x, s.y, s.z)));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
  }

  update(t: number): void {
    this.time.value = t;
  }

  /** Metade dos feixes; devolve se ainda havia o que cortar. */
  thin(): boolean {
    if (this.mesh.count < this.list.length) return false;
    this.mesh.count = Math.ceil(this.list.length / 2);
    return true;
  }
}

/** Vidros acesos e o halo em volta de cada lanterna. */
export function createGlow(points: THREE.Vector3[], glass: { r: number; h: number }): THREE.Group {
  const group = new THREE.Group();
  const lamp = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(glass.r, glass.r * 0.92, glass.h, 12, 4, true),
    new THREE.ShaderMaterial({
      vertexShader: 'varying float vY; void main() { vY = uv.y; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying float vY; void main() {
        float k = 1.0 - pow(abs(vY - 0.45) * 1.9, 2.0);
        gl_FragColor = vec4(mix(vec3(1.0, 0.36, 0.05), vec3(1.0, 0.86, 0.42), k), 1.0);
        #include <colorspace_fragment>
      }`,
    }),
    points.length,
  );
  const m = new THREE.Matrix4();
  points.forEach((p, i) => lamp.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)));
  lamp.computeBoundingSphere();
  const halo = new THREE.Points(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { view: { value: 600 } },
      vertexShader: `uniform float view; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * p; gl_PointSize = min(3.4 * view / max(1.0, -p.z), 220.0); }`,
      fragmentShader: `void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = pow(max(0.0, 1.0 - d), 2.2) * 0.55;
        gl_FragColor = vec4(1.0, 0.72, 0.30, a);
        #include <colorspace_fragment>
      }`,
    }),
  );
  halo.renderOrder = 2;
  halo.onBeforeRender = (renderer, _s, camera) => {
    const mt = halo.material as THREE.ShaderMaterial;
    mt.uniforms.view.value = (renderer.domElement.height / 2) * camera.projectionMatrix.elements[5];
    mt.uniformsNeedUpdate = true;
  };
  group.add(lamp, halo);
  return group;
}

/** Pontinhos de luz flutuando em volta da câmera: a caixa se repete, então poucos pontos enchem a pista toda. */
export function createMotes(count: number): { points: THREE.Points; update(t: number, eye: THREE.Vector3): void } {
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) pos.set([(i * 0.7548) % 1, (i * 0.5698) % 1, (i * 0.3247 + (i % 7) * 0.13) % 1], i * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const time = { value: 0 };
  const center = { value: new THREE.Vector3() };
  const view = { value: 600 };
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { time, center, view },
    vertexShader: /* glsl */ `
      uniform float time; uniform vec3 center; uniform float view;
      varying float vA;
      void main() {
        vec3 box = vec3(56.0, 9.0, 56.0);
        vec3 drift = vec3(sin(time * 0.3 + position.y * 40.0), sin(time * 0.5 + position.x * 50.0) * 0.6, cos(time * 0.27 + position.z * 45.0));
        vec3 p = position * box + drift;
        p.xz = center.xz + mod(p.xz - center.xz, box.xz) - box.xz * 0.5;
        p.y += 0.6;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        float d = -mv.z;
        vA = smoothstep(3.0, 9.0, d) * (1.0 - smoothstep(20.0, 28.0, length(p.xz - center.xz))) * (0.35 + 0.65 * pow(0.5 + 0.5 * sin(time * 1.4 + position.x * 90.0), 2.0));
        gl_Position = projectionMatrix * mv;
        gl_PointSize = 0.24 * view / max(1.0, d);
      }`,
    fragmentShader: `varying float vA; void main() { float d = length(gl_PointCoord - 0.5) * 2.0;
      gl_FragColor = vec4(1.0, 0.95, 0.60, vA * pow(max(0.0, 1.0 - d), 1.6));
      #include <colorspace_fragment>
    }`,
  }));
  points.frustumCulled = false;
  points.renderOrder = 4;
  points.onBeforeRender = (renderer, _s, camera) => {
    view.value = (renderer.domElement.height / 2) * camera.projectionMatrix.elements[5];
    (points.material as THREE.ShaderMaterial).uniformsNeedUpdate = true;
  };
  return { points, update: (t, eye) => { time.value = t; center.value.copy(eye); } };
}
