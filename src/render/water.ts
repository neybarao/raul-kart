// Mar da praia: cor pela profundidade, espuma que vai e vem na areia e reflexo planar do cenário alto
// (céu, coqueiros, morros e farol). O reflexo é desenhado em baixa resolução, quadro sim, quadro não.
import * as THREE from 'three';
import { SUN } from './sky';
import { noiseCanvas, surfaceTexture } from './trackMesh';

/** Camada dos objetos que aparecem refletidos. */
export const REFLECTED = 1;

const vertexShader = /* glsl */ `
uniform mat4 mirror;
varying vec3 vWorld;
varying vec4 vMirror;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vMirror = mirror * w;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const fragmentShader = /* glsl */ `
uniform sampler2D ground;   // R: altura do fundo, B: perto de pedra
uniform sampler2D surf;
uniform sampler2D reflection;
uniform float useReflection;
uniform vec4 area;          // canto x, z e 1 / tamanho
uniform float level;
uniform float streaks;
uniform float time;
uniform vec3 sun;
uniform vec3 fogColor;
varying vec3 vWorld;
varying vec4 vMirror;

void main() {
  vec2 p = vWorld.xz;
  vec2 uv = (p - area.xy) * area.zw;
  float in01 = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  vec4 g = texture2D(ground, uv);
  float depth = mix(6.0, level - g.r, in01);
  if (depth < -0.12) discard;
  vec3 toEye = cameraPosition - vWorld;
  float dist = length(toEye);
  vec3 V = toEye / dist;

  vec3 a = texture2D(surf, p * 0.045 + time * vec2(0.012, 0.009)).rgb;
  vec3 b = texture2D(surf, p * 0.13 - time * vec2(0.017, -0.012)).rgb;
  vec2 slope = (a.rg + b.rg - 1.0) * mix(0.75, 0.22, smoothstep(10.0, 140.0, dist));
  vec3 n = normalize(vec3(slope.x, 1.0, slope.y));

  // turquesa claro na beira, azul mais fundo ao longe
  float soft = depth + (a.b - 0.5) * 0.5;
  vec3 c = mix(vec3(0.24, 0.86, 0.76), vec3(0.018, 0.56, 0.66), smoothstep(0.0, 1.0, soft));
  c = mix(c, vec3(0.006, 0.37, 0.62), smoothstep(1.3, 4.6, soft));
  c *= 0.88 + 0.34 * a.b + (b.b - 0.5) * 0.22;

  float fresnel = 0.05 + 0.95 * pow(1.0 - max(dot(V, n), 0.0), 4.0);
  vec3 sky = mix(vec3(0.62, 0.86, 1.0), vec3(0.16, 0.50, 0.98), 0.55);
  vec2 m = vMirror.xy / vMirror.w + slope * vec2(0.10, 0.16);
  vec3 mirrored = mix(sky, texture2D(reflection, clamp(m, 0.002, 0.998)).rgb, useReflection);
  c = mix(c, mirrored, min(fresnel, 0.42) * smoothstep(0.02, 0.5, depth));

  // brilhos do sol
  vec3 H = normalize(V + sun);
  c += vec3(1.0, 0.95, 0.8) * pow(max(dot(normalize(vec3(slope.x * 2.2, 1.0, slope.y * 2.2)), H), 0.0), 220.0) * 1.4;

  // riscos de espuma no meio da água
  float streak = texture2D(surf, vec2(p.x * 0.018 + p.y * 0.006, p.y * 0.085) + vec2(time * 0.004, time * 0.010)).b;
  float patches = texture2D(surf, p * 0.011 + 0.4).b;
  float foam = smoothstep(0.645, 0.70, streak * 0.75 + patches * 0.35 - 0.04 + (b.b - 0.5) * 0.25) * smoothstep(0.7, 1.6, depth) * 0.6 * streaks * (1.0 - smoothstep(60.0, 220.0, dist));

  // ondinhas que chegam à areia: a borda respira e uma segunda linha vem atrás
  float wob = (a.b - 0.5) * 0.30 + (b.b - 0.5) * 0.22;
  float breath = sin(time * 0.75 + p.x * 0.05 + p.y * 0.04);
  float edge = depth - 0.03 - 0.045 * breath + wob * 0.22;
  float lace = smoothstep(0.30, 0.55, b.b * 0.6 + a.b * 0.5);
  float shore = 1.0 - smoothstep(0.05, 0.10 + 0.13 * lace, edge);
  float run = fract(time * 0.085 + p.x * 0.004);
  float line = mix(0.72, 0.14, run);
  float second = (1.0 - smoothstep(0.02, 0.075, abs(depth + wob * 0.6 - line))) * smoothstep(0.0, 0.25, run) * (1.0 - smoothstep(0.8, 1.0, run)) * (0.35 + 0.65 * lace);
  float rocks = smoothstep(0.30, 0.55, g.b * in01 + wob * 0.6);
  foam = max(foam, max(max(shore, second * 0.9), rocks * 0.85));
  c = mix(c, vec3(1.0, 1.0, 0.98), foam);

  float alpha = max(smoothstep(-0.02, 0.55, depth) * 0.55 + 0.40, foam) * smoothstep(-0.015, 0.02, edge);
  c = mix(c, fogColor, smoothstep(160.0, 800.0, dist) * 0.4);
  gl_FragColor = vec4(c, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Water {
  readonly mesh: THREE.Mesh;
  private readonly target: THREE.WebGLRenderTarget | null;
  private readonly eye = new THREE.PerspectiveCamera();
  private readonly mirror = new THREE.Matrix4();
  private readonly uniforms: Record<string, THREE.IUniform>;
  private odd = false;

  /** `streaks` são os riscos de espuma do mar aberto (0 = água parada). `ground` é a textura de altura do terreno, que cobre o quadrado que começa em (x0, z0). */
  constructor(ground: THREE.Texture, x0: number, z0: number, size: number, private readonly level: number, reflection: boolean, streaks = 1) {
    this.target = reflection ? new THREE.WebGLRenderTarget(640, 360, { type: THREE.HalfFloatType }) : null;
    this.eye.layers.set(REFLECTED);
    this.uniforms = {
      ground: { value: ground },
      surf: { value: surfaceTexture(256, noiseCanvas(256, [12, 24, 48], 31), 5) },
      reflection: { value: this.target?.texture ?? null },
      useReflection: { value: 0 },
      mirror: { value: this.mirror },
      area: { value: new THREE.Vector4(x0, z0, 1 / size, 1 / size) },
      level: { value: level },
      streaks: { value: streaks },
      time: { value: 0 },
      sun: { value: SUN },
      fogColor: { value: new THREE.Color('#a9d8f5') },
    };
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1700, 1700).rotateX(-Math.PI / 2).translate(x0 + size / 2, level, z0 + size / 2),
      new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: this.uniforms, transparent: true, depthWrite: false }),
    );
    this.mesh.frustumCulled = false;
    // antes das outras transparências: sombras redondas, partículas e brilhos
    this.mesh.renderOrder = -1;
  }

  update(t: number): void {
    this.uniforms.time.value = t;
  }

  reflect(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    if (!this.target || (this.odd = !this.odd) === false) return;
    const { eye, level } = this;
    camera.updateMatrixWorld();
    const e = camera.matrixWorld.elements;
    // câmera espelhada pelo plano da água
    eye.position.set(e[12], 2 * level - e[13], e[14]);
    eye.up.set(e[4], -e[5], e[6]);
    eye.lookAt(e[12] - e[8], 2 * level - (e[13] - e[9]), e[14] - e[10]);
    eye.far = camera.far;
    eye.updateMatrixWorld();
    const proj = eye.projectionMatrix.copy(camera.projectionMatrix);
    proj.elements[8] *= -1;
    proj.elements[12] *= -1;
    this.mirror.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(proj).multiply(eye.matrixWorldInverse);
    // corta tudo o que está debaixo da água (projeção oblíqua, como no Reflector do Three.js)
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -level).applyMatrix4(eye.matrixWorldInverse);
    const clip = new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const p = proj.elements;
    const q = new THREE.Vector4((Math.sign(clip.x) + p[8]) / p[0], (Math.sign(clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    p[2] = clip.x;
    p[6] = clip.y;
    p[10] = clip.z + 1;
    p[14] = clip.w;

    const auto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.target);
    renderer.render(scene, eye);
    renderer.setRenderTarget(null);
    renderer.shadowMap.autoUpdate = auto;
    this.uniforms.useReflection.value = 1;
  }

  /** Troca o reflexo pela cor do céu. */
  dropReflection(): boolean {
    const on = this.uniforms.useReflection.value === 1;
    this.uniforms.useReflection.value = 0;
    return on;
  }

  dispose(): void {
    this.target?.dispose();
    (this.uniforms.surf.value as THREE.Texture).dispose();
    (this.uniforms.ground.value as THREE.Texture).dispose();
  }
}
