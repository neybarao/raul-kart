// Acabamento da imagem: motion blur e oclusão de contato. A corrida é desenhada numa textura com profundidade
// e uma passada final compõe a tela. A curva de cor continua dentro dos materiais: aqui nenhuma cor muda de tom.
import * as THREE from 'three';

/** 0 = pilotos e karts gravam alfa zero e ficam nítidos; 1 = alfa normal (vitrine, que é transparente). */
const keepAlpha = { value: 1 };
const done = new WeakSet<THREE.Material>();

/** Marca tudo dentro de `root` para o motion blur não borrar. Precisa vir antes do primeiro desenho. */
export function keepSharp(root: THREE.Object3D, swap: Map<THREE.Material, THREE.Material>): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    let m = o.material as THREE.Material;
    const other = swap.get(m);
    if (other) m = o.material = other;
    if (done.has(m)) return;
    done.add(m);
    const compile = m.onBeforeCompile;
    const key = m.customProgramCacheKey();
    m.onBeforeCompile = (s, r) => {
      compile.call(m, s, r);
      s.uniforms.keepAlpha = keepAlpha;
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float keepAlpha;')
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a *= keepAlpha;');
    };
    m.customProgramCacheKey = () => `${key}-sharp`;
  });
}

/** Mistura para o que voa em volta do kart (bolha, chamas, partículas): também não borra. */
export const SHARP_BLEND = {
  blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
} as const;
export const SHARP_GLOW = { ...SHARP_BLEND, blendDst: THREE.OneFactor } as const;

const vertexShader = /* glsl */ `
varying vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const noise = /* glsl */ `
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

// oclusão em meia resolução: 8 leituras em espiral num raio de uns 80 cm
const occlusion = /* glsl */ `
varying vec2 vUv;
uniform highp sampler2D depth; uniform mat4 unproject; uniform float reach;
${noise}
// lê sempre no centro do ponto: senão a posição não combina com a profundidade e o chão fica listrado
vec3 at(vec2 uv) {
  vec2 size = vec2(textureSize(depth, 0));
  uv = (floor(uv * size - 0.01) + 0.5) / size;
  vec4 p = unproject * vec4(uv * 2.0 - 1.0, texture2D(depth, uv).r * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
void main() {
  vec3 p = at(vUv);
  float far = smoothstep(55.0, 25.0, -p.z);
  vec3 n = normalize(cross(dFdx(p), dFdy(p)));
  float turn = ign(gl_FragCoord.xy) * 6.2832;
  vec2 size = vec2(textureSize(depth, 0));
  float r = min(reach * size.y / -p.z, size.y * 0.12);
  float sum = 0.0;
  for (int i = 0; i < 8; i++) {
    float k = (float(i) + 0.5) / 8.0;
    float a = turn + float(i) * 2.399963;
    vec3 v = at(vUv + vec2(cos(a), sin(a)) * r * sqrt(k) / size) - p;
    float d2 = dot(v, v);
    sum += max(0.0, dot(v, n) - 0.02 - 0.004 * -p.z) / (d2 + 0.04) * max(0.0, 1.0 - d2 / 0.9);
  }
  gl_FragColor = vec4(1.0 - clamp(sum * 0.16, 0.0, 0.65) * far, 0.0, 0.0, 1.0);
}`;

const compose = /* glsl */ `
varying vec2 vUv;
uniform sampler2D color; uniform highp sampler2D depth; uniform sampler2D occ;
uniform mat4 back; uniform float blur; uniform float shade; uniform float limit;
${noise}
void main() {
  vec4 c = texture2D(color, vUv);
  // alfa zero = piloto ou kart
  float world = c.a;
  if (blur > 0.0 && world > 0.01) {
    vec4 q = back * vec4(vUv * 2.0 - 1.0, texture2D(depth, vUv).r * 2.0 - 1.0, 1.0);
    vec2 size = vec2(textureSize(color, 0));
    vec2 v = (vUv - (q.xy / max(q.w, 0.01) * 0.5 + 0.5)) * vec2(size.x / size.y, 1.0);
    float l = length(v);
    v *= min(1.0, limit / max(l, 1e-5)) * vec2(size.y / size.x, 1.0) * blur;
    if (l * blur * size.y > 0.75) {
      float j = ign(gl_FragCoord.xy);
      vec4 sum = vec4(c.rgb, 1.0) * 0.5;
      for (int i = 0; i < TAPS; i++) {
        vec4 s = texture2D(color, vUv + v * ((float(i) + j) / float(TAPS) - 0.5));
        // o kart não escorre para o cenário
        sum += vec4(s.rgb, 1.0) * step(0.95, s.a);
      }
      c.rgb = mix(c.rgb, sum.rgb / sum.a, world);
    }
  }
  if (shade > 0.0) {
    vec2 t = 1.0 / vec2(textureSize(occ, 0));
    float o = 0.25 * (texture2D(occ, vUv + t * vec2(-1.0, -0.5)).r + texture2D(occ, vUv + t * vec2(0.5, -1.0)).r
      + texture2D(occ, vUv + t * vec2(1.0, 0.5)).r + texture2D(occ, vUv + t * vec2(-0.5, 1.0)).r);
    c.rgb *= mix(vec3(1.0), mix(vec3(0.20, 0.16, 0.22), vec3(1.0), o), world * shade);
  }
  gl_FragColor = vec4(c.rgb, 1.0);
}`;

const copy = /* glsl */ `
varying vec2 vUv; uniform sampler2D color;
void main() { gl_FragColor = texture2D(color, vUv); }`;

export class Post {
  private target: THREE.WebGLRenderTarget;
  private readonly half = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  private readonly quad: THREE.Mesh;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly u = {
    color: { value: null as THREE.Texture | null }, depth: { value: null as THREE.Texture | null }, occ: { value: this.half.texture },
    back: { value: new THREE.Matrix4() }, unproject: { value: new THREE.Matrix4() },
    blur: { value: 0 }, shade: { value: 0 }, limit: { value: 0.055 }, reach: { value: 1 },
  };
  private readonly occlusion = this.pass(occlusion);
  private readonly compose: THREE.ShaderMaterial;
  private readonly copy = this.pass(copy);
  private readonly lastPos = new THREE.Vector3();
  private readonly lastTurn = new THREE.Quaternion();
  private readonly pos = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly one = new THREE.Vector3(1, 1, 1);
  private readonly tmp = new THREE.Matrix4();
  private checked = false;

  constructor(private readonly renderer: THREE.WebGLRenderer, private contact: boolean) {
    this.compose = this.pass(compose, { TAPS: contact ? 10 : 6 });
    this.target = this.create(1, 1, 4);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad = new THREE.Mesh(g, this.copy);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  private pass(fragmentShader: string, defines = {}): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({ vertexShader, fragmentShader, defines, uniforms: this.u, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false });
  }

  private create(w: number, h: number, samples: number): THREE.WebGLRenderTarget {
    const t = new THREE.WebGLRenderTarget(w, h, { samples, colorSpace: THREE.SRGBColorSpace, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
    // RGBA8 puro: sem isto a textura seria sRGB, o cartão da suavização não, e a cópia entre os dois falha
    t.texture.internalFormat = 'RGBA8';
    // com esta marca o Three.js aplica aqui a mesma curva de cor da tela: a imagem já chega pronta
    Object.assign(t, { isXRRenderTarget: true });
    this.u.color.value = t.texture;
    this.u.depth.value = t.depthTexture;
    return t;
  }

  resize(): void {
    const { width: w, height: h } = this.renderer.domElement;
    this.target.setSize(w, h);
    this.half.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
  }

  private draw(m: THREE.Material, to: THREE.WebGLRenderTarget | null): void {
    this.quad.material = m;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.scene, this.camera);
  }

  /** Vitrine: só desenha e copia, com fundo transparente. */
  plain(scene: THREE.Scene, camera: THREE.Camera): void {
    keepAlpha.value = 1;
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(scene, camera);
    this.draw(this.copy, null);
  }

  /**
   * Corrida. `shutter` é quanto tempo o "obturador" fica aberto, em segundos (0 = sem borrão).
   * O rastro vem do movimento da câmera por segundo, então é igual em telas de 60 e de 120 Hz.
   */
  race(scene: THREE.Scene, camera: THREE.PerspectiveCamera, dt: number, shutter: number): { calls: number; triangles: number } {
    const { renderer, u } = this;
    keepAlpha.value = 0;
    renderer.setRenderTarget(this.target);
    renderer.render(scene, camera);
    const { calls, triangles } = renderer.info.render;

    u.unproject.value.copy(camera.projectionMatrixInverse);
    const jump = this.lastPos.distanceTo(camera.position);
    const still = dt <= 0 || shutter <= 0 || jump > 6;
    u.blur.value = still ? 0 : 1;
    if (!still) {
      const k = shutter / dt;
      // o giro borra só um terço: nas curvas a criança precisa enxergar para onde vai
      this.pos.lerpVectors(camera.position, this.lastPos, k);
      this.turn.slerpQuaternions(camera.quaternion, this.lastTurn, Math.min(1, k * 0.33));
      this.tmp.compose(this.pos, this.turn, this.one).invert();
      u.back.value.copy(camera.projectionMatrix).multiply(this.tmp).multiply(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
    }
    this.lastPos.copy(camera.position);
    this.lastTurn.copy(camera.quaternion);

    u.shade.value = this.contact ? 1 : 0;
    u.reach.value = 0.4 * camera.projectionMatrix.elements[5];
    if (this.contact) this.draw(this.occlusion, this.half);
    this.draw(this.compose, null);
    if (!this.checked) this.check();
    return { calls, triangles };
  }

  /** Na primeira vez confere se o aparelho aceitou a textura suavizada com profundidade; se não, usa a simples. */
  private check(): void {
    this.checked = true;
    const gl = this.renderer.getContext();
    if (gl.getError() === gl.NO_ERROR || this.target.samples === 0) return;
    const { width, height } = this.target;
    this.target.dispose();
    this.target = this.create(width, height, 0);
  }

  /** Desliga a oclusão num aparelho que não acompanha; devolve se havia algo para desligar. */
  lighten(): boolean {
    const on = this.contact;
    this.contact = false;
    return on;
  }
}
