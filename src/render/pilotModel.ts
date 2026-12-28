// Pilotos feitos da própria folha de personagem: malha e textura saem de tools/pilot_mesh.py.
// A arte é projetada de frente, de lado e de costas; o shader mistura as três pela direção da superfície.
import * as THREE from 'three';

interface PartInfo { n: number; i: number; at: number; min: number[]; size: number[] }
interface Header { neck: [number, number, number]; shoulder: [number, number, number]; laugh: [number, number]; parts: Record<string, PartInfo> }

export interface PilotAsset {
  neck: THREE.Vector3;
  shoulder: THREE.Vector3;
  parts: Record<string, THREE.BufferGeometry>;
  texture: THREE.Texture;
  laugh: THREE.Vector2;
}

const assets = new Map<string, PilotAsset>();
export const pilotAsset = (name: string): PilotAsset | undefined => assets.get(name);

/** Baixa malha e textura dos pilotos antes da primeira tela. */
export async function loadPilots(names: string[]): Promise<void> {
  const loader = new THREE.TextureLoader();
  await Promise.all(
    names.map(async (n) => {
      const url = (ext: string) => `./pilots/${n}.${ext}?v=${__BUILD_ID__}`;
      const [bin, texture] = await Promise.all([
        fetch(url('bin')).then((r) => {
          if (!r.ok) throw new Error(`${r.status} ${r.url}`);
          return r.arrayBuffer();
        }),
        loader.loadAsync(url('webp')),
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
    const uv = new THREE.InterleavedBuffer(take(p.n * 12, (o) => new Uint16Array(buffer, o, p.n * 6)), 6);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aFrontSide', new THREE.InterleavedBufferAttribute(uv, 4, 0, true));
    g.setAttribute('aBack', new THREE.InterleavedBufferAttribute(uv, 2, 4, true));
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(take(p.n * 4, (o) => new Int8Array(buffer, o, p.n * 4)), 4), 3, 0, true));
    g.setAttribute('aView', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(take(p.n * 4, (o) => new Uint8Array(buffer, o, p.n * 4)), 4), 4, 0, true));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(buffer, at, p.i), 1));
    parts[name] = g;
  }
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { neck: new THREE.Vector3(...head.neck), shoulder: new THREE.Vector3(...head.shoulder), parts, texture, laugh: new THREE.Vector2(...head.laugh) };
}

/** A folha já vem iluminada: a luz da cena só entra de leve, para o piloto pertencer ao lugar. */
export function pilotMaterial(a: PilotAsset): THREE.MeshStandardMaterial & { userData: { laugh: { value: THREE.Vector2 } } } {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.75 }) as ReturnType<typeof pilotMaterial>;
  m.userData.laugh = { value: new THREE.Vector2() };
  m.onBeforeCompile = (s) => {
    s.uniforms.uArt = { value: a.texture };
    s.uniforms.uLaugh = m.userData.laugh;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aFrontSide; attribute vec2 aBack; attribute vec4 aView;\nvarying vec4 vFrontSide; varying vec2 vBack; varying vec4 vArt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFrontSide = aFrontSide; vBack = aBack; vArt = aView;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uArt; uniform vec2 uLaugh;\nvarying vec4 vFrontSide; varying vec2 vBack; varying vec4 vArt;')
      .replace(
        '#include <map_fragment>',
        `// rindo, o canto do olho não pode vir do perfil, que tem o olho aberto
        float side = vArt.y * (1.0 - vArt.w * step(0.001, dot(uLaugh, uLaugh)));
        vec3 art = (mix(texture2D(uArt, vFrontSide.xy), texture2D(uArt, vFrontSide.xy + uLaugh), vArt.w).rgb * vArt.x + texture2D(uArt, vFrontSide.zw).rgb * side + texture2D(uArt, vBack).rgb * vArt.z) / max(0.001, vArt.x + side + vArt.z);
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
      .replace('#include <opaque_fragment>', `// só a intensidade da luz, sem mudar o tom da arte
        const vec3 grey = vec3(0.2126, 0.7152, 0.0722);
        outgoingLight = art * mix(1.0, clamp(dot(outgoingLight, grey) / max(0.004, dot(art, grey)), 0.0, 1.8), 0.3);\n#include <opaque_fragment>`);
  };
  return m;
}
