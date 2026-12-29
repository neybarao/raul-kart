// Pilotos feitos da própria folha de personagem: malha e textura saem de tools/pilot_mesh.py.
// A arte é projetada de frente, de lado e de costas; o shader mistura as três pela direção da superfície.
import * as THREE from 'three';

export type Face = 'smile' | 'laugh' | 'wow' | 'brave' | 'sad';
type V4 = [number, number, number, number];
/** Rosto na textura. `px`: tamanho dela em px da folha; `shift` e `mask`: onde está cada expressão; `iris` e `lid`: centro e raios. */
interface FaceInfo {
  px: [number, number];
  shift: Record<Face | 'bare', [number, number]>;
  mask: Partial<Record<Face, [number, number]>>;
  iris: Partial<Record<Face, [V4, V4]>>;
  lid: [V4, V4];
  tint: [number, number, number][];
}
interface PartInfo { n: number; i: number; at: number; min: number[]; size: number[] }
interface Header { neck: [number, number, number]; shoulder: [number, number, number]; face: FaceInfo; parts: Record<string, PartInfo> }

export interface PilotAsset {
  neck: THREE.Vector3;
  shoulder: THREE.Vector3;
  parts: Record<string, THREE.BufferGeometry>;
  /** Compartilhada pelos materiais do piloto: a textura menor ou, no piloto em destaque, a inteira. */
  art: { value: THREE.Texture };
  face: FaceInfo;
}

const assets = new Map<string, PilotAsset>();
export const pilotAsset = (name: string): PilotAsset | undefined => assets.get(name);

const urlOf = (file: string) => `./pilots/${file}?v=${__BUILD_ID__}`;
let star: { name: string; small: THREE.Texture; full?: THREE.Texture } | null = null;

/**
 * Põe a textura inteira no piloto visto de perto (vitrine ou jogador) e devolve a menor ao anterior.
 * Só uma inteira por vez na memória do celular. Enquanto ela não chega, a menor continua na tela.
 */
export function starPilot(name: string): void {
  const a = assets.get(name);
  if (!a || star?.name === name) return;
  if (star) {
    assets.get(star.name)!.art.value = star.small;
    star.full?.dispose();
  }
  const mine: NonNullable<typeof star> = (star = { name, small: a.art.value });
  new THREE.TextureLoader().load(
    urlOf(`${name}-hd.webp`),
    (t) => {
      if (star === mine) a.art.value = mine.full = prepare(t);
    },
    undefined,
    () => {
      if (star === mine) star = null; // sem rede: fica a menor, e tenta de novo na próxima vez
    },
  );
}

function prepare(t: THREE.Texture): THREE.Texture {
  t.flipY = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Baixa malha e textura dos pilotos antes da primeira tela. */
export async function loadPilots(names: string[]): Promise<void> {
  const loader = new THREE.TextureLoader();
  await Promise.all(
    names.map(async (n) => {
      const [bin, texture] = await Promise.all([
        fetch(urlOf(`${n}.bin`)).then((r) => {
          if (!r.ok) throw new Error(`${r.status} ${r.url}`);
          return r.arrayBuffer();
        }),
        loader.loadAsync(urlOf(`${n}.webp`)),
      ]);
      assets.set(n, parsePilot(bin, texture));
    }),
  );
}

export function parsePilot(buffer: ArrayBuffer, texture: THREE.Texture): PilotAsset {
  const size = new DataView(buffer).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size))) as Header;
  const parts: PilotAsset['parts'] = {};
  for (const [name, p] of Object.entries(head.parts)) {
    let at = 4 + size + p.at;
    const take = <T>(bytes: number, make: (at: number) => T): T => {
      const a = make(at);
      at += bytes;
      return a;
    };
    const raw = take(p.n * 8, (o) => new Uint16Array(buffer, o, p.n * 4));
    const pos = new Float32Array(p.n * 3);
    for (let i = 0; i < p.n; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = p.min[k] + (raw[i * 4 + k] / 65535) * p.size[k];
    const kind = new Uint8Array(p.n);
    for (let i = 0; i < p.n; i++) kind[i] = raw[i * 4 + 3];
    const uv = new THREE.InterleavedBuffer(take(p.n * 12, (o) => new Uint16Array(buffer, o, p.n * 6)), 6);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
    g.setAttribute('aFrontSide', new THREE.InterleavedBufferAttribute(uv, 4, 0, true));
    g.setAttribute('aBack', new THREE.InterleavedBufferAttribute(uv, 2, 4, true));
    const normal = new THREE.InterleavedBuffer(take(p.n * 4, (o) => new Int8Array(buffer, o, p.n * 4)), 4);
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(normal, 3, 0, true));
    g.setAttribute('aShade', new THREE.InterleavedBufferAttribute(normal, 1, 3, true));
    g.setAttribute('aView', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(take(p.n * 4, (o) => new Uint8Array(buffer, o, p.n * 4)), 4), 4, 0, true));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(buffer, at, p.i), 1));
    parts[name] = g;
  }
  return { neck: new THREE.Vector3(...head.neck), shoulder: new THREE.Vector3(...head.shoulder), parts, art: { value: prepare(texture) }, face: head.face };
}

const vertexArt = /* glsl */ `
attribute vec4 aFrontSide; attribute vec2 aBack; attribute vec4 aView; attribute float aShade; attribute float aKind;
varying vec4 vFrontSide; varying vec2 vBack; varying vec4 vArt; varying float vShade; varying vec3 vEye; varying vec4 vKind;`;

const fragmentArt = /* glsl */ `
uniform sampler2D uArt; uniform vec2 uPx; uniform vec4 uShift; uniform vec3 uMask; uniform vec4 uIris[2]; uniform vec4 uLid[2]; uniform vec3 uTint[3];
uniform vec2 uGaze; uniform float uBlink;
varying vec4 vFrontSide; varying vec2 vBack; varying vec4 vArt; varying float vShade; varying vec3 vEye; varying vec4 vKind;

// Relevo tirado da luz da própria arte: fio de cabelo claro é fio alto, costura escura é funda.
vec3 artRelief(vec3 n, vec3 pos, float h, float amount) {
  vec3 dx = dFdx(pos), dy = dFdy(pos);
  vec3 r1 = cross(dy, n), r2 = cross(n, dx);
  float det = dot(dx, r1);
  vec2 dh = clamp(vec2(dFdx(h), dFdy(h)), -0.12, 0.12) * amount;
  return normalize(abs(det) * n - sign(det) * (dh.x * r1 + dh.y * r2));
}

// Olho de verdade por cima da arte: o branco e os cílios são da folha; íris, pupila e brilho são calculados aqui,
// com a pupila mais funda que a superfície e o brilho preso à luz, então os dois se mexem com o ângulo de visão.
vec3 faceArt(vec2 uv) {
  vec3 art = texture2D(uArt, uv + uShift.xy).rgb;
  vec2 p = uv * uPx;
  float soft = max(0.3, length(fwidth(p)) * 0.6);
  bool right = p.x > 0.5 * (uIris[0].x + uIris[1].x);
  vec4 iris = right ? uIris[1] : uIris[0];
  if (uMask.z > 0.5) {
    // a máscara guarda distância, não cor: desfaz a conversão de sRGB da textura
    float open = (pow(texture2D(uArt, uv * 0.5 + uMask.xy).r, 1.0 / 2.2) - 0.5) * 16.0;
    vec3 v = normalize(vEye);
    vec2 tilt = clamp(vec2(v.x, -v.y) / max(0.35, v.z), -1.2, 1.2);
    vec2 q = (p - iris.xy - uGaze) / iris.zw;
    float edge = soft / iris.z;
    float r = length(q);
    vec2 deep = q + tilt * 0.13 * (1.0 - r * 0.6);
    float d = length(deep);
    vec3 c = mix(uTint[0], uTint[1], smoothstep(0.55, -0.35, deep.y));
    c *= 0.9 + 0.16 * sin(atan(deep.y, deep.x) * 23.0) * smoothstep(0.45, 0.75, d);
    c = mix(c, uTint[2], smoothstep(edge, -edge, d - 0.53));
    c = mix(c, uTint[2], smoothstep(0.80, 0.97, r) * 0.9);
    float s = right ? 1.0 : -1.0;
    vec2 spot = q - vec2(-s * 0.24, -0.43) + tilt * 0.22;
    c = mix(c, vec3(1.0), smoothstep(edge, -edge, length(spot) - 0.235));
    c += vec3(0.42, 0.32, 0.25) * smoothstep(0.2, 0.0, length(q - vec2(s * 0.3, 0.42) + tilt * 0.3)) * step(r, 0.9);
    art = mix(art, c, smoothstep(edge, -edge, r - 1.0) * smoothstep(-soft, soft, open + 0.35));
  }
  if (uBlink > 0.02) {
    vec4 lid = right ? uLid[1] : uLid[0];
    float u = (p.x - lid.x) / lid.z;
    float bow = sqrt(max(0.0, 1.0 - u * u));
    float y = p.y - (lid.y + lid.w * bow * mix(-1.0, 0.94, uBlink));
    art = mix(art, texture2D(uArt, uv + uShift.zw).rgb, smoothstep(soft, -soft, y) * step(abs(u), 1.6));
    float line = abs(y) - 0.7 - 1.5 * bow;
    art = mix(art, vec3(0.012, 0.005, 0.004), smoothstep(soft, -soft, line) * smoothstep(1.12, 1.0, abs(u)));
  }
  return art;
}`;

const srgb = (c: [number, number, number]) => new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace);
const pair = () => [new THREE.Vector4(), new THREE.Vector4()];

export interface PilotMaterial extends THREE.MeshStandardMaterial {
  setFace(face: Face): void;
  /** `x` e `y` de -1 a 1 (direita da tela de quem vê de frente, para cima); `blink` de 0 a 1 */
  setEyes(x: number, y: number, blink: number): void;
}

/**
 * A folha já vem iluminada: a luz da cena só entra de leve, para o piloto pertencer ao lugar.
 * A sombra suave entre cabelo, rosto e roupa vem pronta em cada vértice; a luz de contorno só existe aqui, não na cena.
 */
export function pilotMaterial(a: PilotAsset): PilotMaterial {
  const f = a.face;
  const u = {
    uArt: a.art,
    uPx: { value: new THREE.Vector2(...f.px) },
    uShift: { value: new THREE.Vector4(0, 0, ...f.shift.bare) },
    uMask: { value: new THREE.Vector3() },
    uIris: { value: pair() },
    uLid: { value: f.lid.map((v) => new THREE.Vector4(...v)) },
    uTint: { value: f.tint.map(srgb) },
    uGaze: { value: new THREE.Vector2() },
    uBlink: { value: 0 },
  };
  let current: Face | null = null;
  const m = Object.assign(new THREE.MeshStandardMaterial({ roughness: 0.75 }), {
    setFace(face: Face) {
      if (face === current) return;
      current = face;
      u.uBlink.value = 0;
      u.uShift.value.setX(f.shift[face][0]).setY(f.shift[face][1]);
      const mask = f.mask[face];
      u.uMask.value.set(mask?.[0] ?? 0, mask?.[1] ?? 0, mask ? 1 : 0);
      (f.iris[face] ?? f.iris.smile)!.forEach((v, i) => u.uIris.value[i].set(...v));
    },
    setEyes(x: number, y: number, blink: number) {
      u.uGaze.value.set(x * 7.5, -y * 4);
      // só o rosto sorrindo tem a versão sem olhos por baixo da pálpebra
      u.uBlink.value = current === 'smile' ? blink : 0;
    },
  });
  m.setFace('smile');
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${vertexArt}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFrontSide = aFrontSide; vBack = aBack; vArt = aView; vShade = aShade; vKind = vec4(equal(vec4(aKind), vec4(0.0, 1.0, 2.0, 3.0)));')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvEye = -mvPosition.xyz * mat3(modelViewMatrix);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${fragmentArt}`)
      .replace(
        '#include <map_fragment>',
        `vec3 front = vArt.w > 0.004 ? mix(texture2D(uArt, vFrontSide.xy).rgb, faceArt(vFrontSide.xy), vArt.w) : texture2D(uArt, vFrontSide.xy).rgb;
        vec3 art = (front * vArt.x + texture2D(uArt, vFrontSide.zw).rgb * vArt.y + texture2D(uArt, vBack).rgb * vArt.z) / max(0.001, vArt.x + vArt.y + vArt.z);
        float relief = dot(art, vec3(0.3, 0.6, 0.1));
        // sombra quente: escurece mais o azul que o vermelho, como na pele
        art *= mix(vec3(1.0), vec3(0.80, 0.60, 0.55), 1.0 - vShade) * mix(0.62, 1.0, vShade);
        #ifdef TONE_MAPPING
        // desfaz a curva de cor do jogo (sky.ts), para a arte chegar à tela com as cores da folha
        float l = dot(art, vec3(0.2126, 0.7152, 0.0722));
        art -= mix(vec3(-0.002, 0.001, 0.010), vec3(0.014, 0.005, -0.010), smoothstep(0.0, 0.7, l));
        art = max(vec3(0.0), mix(vec3(l), art, 1.0 / 1.16));
        vec3 k = 1.0 - 0.52 * art;
        art = (sqrt(k * k + 0.48 * art) - k) / 0.24 / toneMappingExposure;
        #endif
        diffuseColor.rgb = art;`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        // o rosto fica liso: olhos e sobrancelhas são pintura, não relevo
        float carve = (vKind.y * 0.013 + vKind.z * 0.012) * (1.0 - vArt.w);
        vec3 smoothN = normal;
        normal = artRelief(normal, -vViewPosition, sqrt(relief), carve);`,
      )
      .replace('#include <opaque_fragment>', `// só a intensidade da luz, sem mudar o tom da arte
        const vec3 grey = vec3(0.2126, 0.7152, 0.0722);
        float light = clamp(dot(outgoingLight, grey) / max(0.004, dot(art, grey)), 0.0, 1.8);
        outgoingLight = art * mix(1.0, light, vArt.w > 0.5 ? 0.3 : 0.3 + 0.12 * vKind.y + 0.12 * vKind.z);
        vec3 V = normalize(vViewPosition);
        #if NUM_DIR_LIGHTS > 0
        // brilho de cada material com o sol: faixa que corre pelos fios, pele macia e penugem do tecido
        vec3 L = directionalLights[0].direction, H = normalize(L + V);
        float lit = smoothstep(0.35, 1.1, light) * vShade;
        vec3 down = normalize((viewMatrix * vec4(0.0, -1.0, 0.0, 0.0)).xyz + vec3(1e-3));
        vec3 T = normalize(down - smoothN * dot(down, smoothN) + smoothN * (sqrt(relief) - 0.45) * 0.9);
        float th = dot(T, H), band = pow(max(0.0, 1.0 - th * th), 40.0) * smoothstep(-0.1, 0.5, dot(smoothN, L));
        outgoingLight += vKind.y * lit * band * (art * 1.5 + 0.03) * (1.0 - 0.8 * dot(art, grey));
        float ndl = dot(smoothN, L);
        outgoingLight += vKind.x * art * vec3(0.18, 0.04, 0.02) * smoothstep(-0.35, 0.05, ndl) * smoothstep(0.5, 0.05, ndl);
        float gloss = max(0.0, dot(smoothN, H));
        outgoingLight += lit * (vKind.x * 0.055 * pow(gloss, 18.0) + vKind.w * 0.55 * pow(gloss, 90.0)) * (1.0 - vArt.w * 0.5);
        #endif
        float graze = 1.0 - saturate(dot(smoothN, V));
        outgoingLight += vKind.z * art * graze * graze * 0.35 * vShade;
        // luz de contorno, mais forte por cima: destaca o piloto da pista
        float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
        float above = 0.35 + 0.65 * smoothstep(-0.3, 0.7, (vec4(normal, 0.0) * viewMatrix).y);
        outgoingLight += (art * 1.5 + vec3(0.10, 0.075, 0.045)) * rim * above * vShade * 0.6 * (1.0 - 0.75 * dot(art, grey));\n#include <opaque_fragment>`);
  };
  return m;
}
