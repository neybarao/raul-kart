// O que todas as pistas usam para montar o cenário: blocos do mapa, plantas em série, letreiro e bandeirinhas.
import * as THREE from 'three';
import type { Track } from '../game/track';
import * as P from './props';
import { Builder, extrude, mat, rng, toyMaterial, tube } from './toy';
import { REFLECTED } from './water';

export interface SkyLook {
  /** entra no lugar do céu padrão; quem cria move com a câmera, se precisar */
  dome: THREE.Object3D;
  /** cena pequena de onde sai o mapa de reflexos e de luz ambiente */
  env: THREE.Scene;
  ambient: number;
  /** direção de onde vem a luz do sol, com a cor e a força dela */
  light: THREE.Vector3;
  color: string;
  intensity: number;
}

export interface World {
  group: THREE.Group;
  /** altura da zebra que o kart sobe ao sair da pista; 0 = não sobe */
  curb: number;
  /** `t` em segundos; `eye` é a posição da câmera */
  update(t: number, eye: THREE.Vector3): void;
  /** Desenha o reflexo da água, antes do quadro. */
  reflect?(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void;
  /** Desliga o efeito mais caro num aparelho que não acompanha; devolve se havia algo para desligar. */
  lighten?(): boolean;
  /** Cor da névoa ao longe e onde ela começa e termina. */
  haze?: { color: string; near: number; far: number };
  /** Céu e luz próprios da pista; sem isto valem o céu azul e o sol do meio-dia. */
  sky?: SkyLook;
  /** Cores do pó levantado fora da pista; sem isto, terra e grama. */
  dust?: string[];
  /** Libera o que não está na árvore de `group`. */
  dispose?(): void;
}

/** Distância do centro da pista até as colunas do portal da largada. */
export const GATE_X = 11.4;

/** Degrau suave de 0 a 1 entre `a` e `b` (que podem vir em ordem inversa). */
export const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const CHUNK = 42;

/** Separa o cenário em blocos do mapa, para a câmera e a sombra só desenharem o que está por perto. */
export class Chunks {
  private readonly map = new Map<string, Builder>();
  readonly put = (x: number, z: number, fn: (b: Builder) => void): void => {
    const key = `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
    let b = this.map.get(key);
    if (!b) this.map.set(key, (b = new Builder()));
    fn(b);
  };
  /** Peça com origem em (x, z), girada em Y. */
  prop(x: number, z: number, ry: number, scale: number, fn: (b: Builder) => void, y = 0): void {
    this.put(x, z, (b) => b.at(mat(x, y, z, 0, ry, 0, scale), () => fn(b)));
  }
  addTo(group: THREE.Group, shadow = true): void {
    for (const b of this.map.values()) if (!b.empty) group.add(b.mesh(shadow));
  }
}

/** Instâncias agrupadas por região, para o corte de câmera funcionar também nas plantas. */
export function scatter(group: THREE.Group, make: (b: Builder) => void, list: THREE.Matrix4[], shadow: boolean): void {
  const b = new Builder();
  make(b);
  const geo = b.build();
  const cells = new Map<string, THREE.Matrix4[]>();
  const size = shadow ? 55 : 120;
  for (const m of list) {
    const k = `${Math.floor(m.elements[12] / size)},${Math.floor(m.elements[14] / size)}`;
    cells.set(k, [...(cells.get(k) ?? []), m]);
  }
  const tint = new THREE.Color();
  const r = rng(list.length);
  for (const ms of cells.values()) {
    const mesh = new THREE.InstancedMesh(geo, toyMaterial(), ms.length);
    ms.forEach((m, i) => {
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, tint.setRGB(0.88 + r() * 0.3, 0.9 + r() * 0.2, 0.82 + r() * 0.2));
    });
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
}

export function createSign(text: string, paper = '#fff3d9', ink = '#152b57'): THREE.Mesh {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 340;
  const g = cv.getContext('2d')!;
  g.fillStyle = paper;
  g.beginPath();
  g.roundRect(0, 0, 1024, 340, 50);
  g.fill();
  const words = text.split(' ');
  const lines = words.length > 2 ? [words.slice(0, -1).join(' '), words[words.length - 1]] : [text];
  g.fillStyle = ink;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  lines.forEach((l, i) => {
    let size = 160;
    do g.font = `${(size -= 4)}px "Lilita One", sans-serif`;
    while (g.measureText(l).width > 930);
    g.fillText(l, 512, lines.length === 1 ? 175 : 95 + i * 155);
  });
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(7.8, 2.55).translate(0, 9.3, 0.94), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.6 }));
  return m;
}

export function addBunting(chunks: Chunks, track: Track, s: number, cs = [P.RED, P.YELLOW, P.BLUE, P.GREEN, P.PURPLE]): void {
  const a = track.at(s, -11.2);
  const c = track.at(s, 11.2);
  const yaw = Math.atan2(-(c.z - a.z), c.x - a.x);
  chunks.put((a.x + c.x) / 2, (a.z + c.z) / 2, (b) => {
    for (const p of [a, c]) {
      b.add(new THREE.CylinderGeometry(0.13, 0.2, 7.4, 10), P.CREAM, 0.5, mat(p.x, 3.7, p.z));
      b.add(new THREE.SphereGeometry(0.34, 12, 9), P.RED, 0.4, mat(p.x, 7.5, p.z));
    }
    const at = (t: number): [number, number, number] => [a.x + (c.x - a.x) * t, 7.2 - 1.5 * Math.sin(t * Math.PI), a.z + (c.z - a.z) * t];
    b.add(tube([0, 0.25, 0.5, 0.75, 1].map(at), 0.04, 14, 4), '#fff4e0', 0.6);
    const tri = extrude(new THREE.Shape([[-0.48, 0], [0.48, 0], [0, -1.05]].map(([x, y]) => new THREE.Vector2(x, y))), 0.03, 0.02);
    for (let i = 0; i < 16; i++) {
      const [x, y, z] = at((i + 0.8) / 16.6);
      b.add(tri, cs[i % cs.length], 0.6, mat(x, y, z, 0.12, yaw, 0));
    }
  });
}

/** Distância até a pista com sinal (positiva por dentro), guardada em grade: consultar a pista toda hora é caro. */
export function signedDistance(track: Track, X0: number, Z0: number, SIZE: number): (x: number, z: number) => number {
  const cell = 2.5;
  const n = SIZE / cell + 1;
  const grid = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = X0 + i * cell;
      const z = Z0 + j * cell;
      grid[i + j * n] = track.distance(x, z) * (track.project(x, z).lat > 0 ? 1 : -1);
    }
  return (x, z) => {
    const fx = Math.min(n - 1.001, Math.max(0, (x - X0) / cell));
    const fz = Math.min(n - 1.001, Math.max(0, (z - Z0) / cell));
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const a = grid[i + j * n] + (grid[i + 1 + j * n] - grid[i + j * n]) * (fx - i);
    const b = grid[i + (j + 1) * n] + (grid[i + 1 + (j + 1) * n] - grid[i + (j + 1) * n]) * (fx - i);
    return a + (b - a) * (fz - j);
  };
}

/** Plantas em série, agrupadas por região: de perto a versão detalhada, de longe a simples. */
export function scatterLod(
  group: THREE.Group, nearMake: (b: Builder) => void, farMake: (b: Builder) => void, list: THREE.Matrix4[], cell: number, reach: number,
  moving: ((t: number, eye: THREE.Vector3) => void)[], tall: boolean,
): void {
  const [near, far] = [nearMake, farMake].map((make) => {
    const b = new Builder();
    make(b);
    return b.build();
  });
  const cells = new Map<string, THREE.Matrix4[]>();
  for (const m of list) {
    const k = `${Math.floor(m.elements[12] / cell)},${Math.floor(m.elements[14] / cell)}`;
    cells.set(k, [...(cells.get(k) ?? []), m]);
  }
  const r = rng(list.length + 5);
  const tint = new THREE.Color();
  for (const ms of cells.values()) {
    const a = new THREE.InstancedMesh(near, toyMaterial(), ms.length);
    const z = new THREE.InstancedMesh(far, toyMaterial(), ms.length);
    ms.forEach((m, i) => {
      a.setMatrixAt(i, m);
      a.setColorAt(i, tint.setRGB(0.92 + r() * 0.2, 0.92 + r() * 0.16, 0.86 + r() * 0.16));
    });
    z.instanceMatrix = a.instanceMatrix;
    z.instanceColor = a.instanceColor;
    a.castShadow = tall;
    for (const m of [a, z]) {
      m.receiveShadow = true;
      m.computeBoundingSphere();
      if (tall) m.layers.enable(REFLECTED);
    }
    group.add(a, z);
    const { center, radius } = a.boundingSphere!;
    moving.push((_t, eye) => {
      const close = Math.hypot(center.x - eye.x, center.z - eye.z) - radius < reach;
      a.visible = close;
      z.visible = !close;
    });
  }
}

/** Tufos de grama junto da pista, balançando com o vento no próprio shader. */
export function createTufts(track: Track, count: number, moving: ((t: number, eye: THREE.Vector3) => void)[], skip: (x: number, z: number) => boolean, color = '#7cc436'): THREE.Group {
  const pos: number[] = [];
  const nor: number[] = [];
  const tip: number[] = [];
  // moita de 7 folhas em leque, cada uma com uma dobra
  for (let k = 0; k < 7; k++) {
    const a = k * 2.4;
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    const h = 0.2 + ((k * 5) % 7) * 0.035;
    const out = 0.04 + (k % 3) * 0.03;
    const w = 0.026;
    const at = (side: number, up: number, away: number) => {
      pos.push(dx * away - dz * side, h * up, dz * away + dx * side);
      nor.push(0, 1, 0);
      tip.push(up);
    };
    const [a0, a1, b0, b1, c0] = [[-w, 0, out * 0.4], [w, 0, out * 0.4], [-w * 0.75, 0.55, out], [w * 0.75, 0.55, out], [0, 1, out * 2.4]];
    for (const v of [a0, a1, b1, a0, b1, b0, b0, b1, c0]) at(v[0], v[1], v[2]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('tip', new THREE.Float32BufferAttribute(tip, 1));
  const time = { value: 0 };
  moving.push((t) => (time.value = t));
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide, depthWrite: false });
  m.onBeforeCompile = (s) => {
    s.uniforms.time = time;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float tip;\nuniform float time;\nvarying float vTip;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTip = tip;
        vec2 where = instanceMatrix[3].xz;
        transformed.x += tip * 0.09 * sin(time * 1.9 + where.x * 0.35 + where.y * 0.22);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vTip;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.62 + 0.5 * vTip;')
      // lâmina vista por trás recebe a mesma luz do chão, sem virar uma mancha escura
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);');
  };
  const r = rng(909);
  const tint = new THREE.Color();
  const sectors = 16;
  const lists: THREE.Matrix4[][] = Array.from({ length: sectors }, () => []);
  for (let i = 0; i < count; i++) {
    const s = r() * track.length;
    const lat = (r() < 0.5 ? -1 : 1) * (7.1 + r() ** 1.9 * 11);
    const p = track.at(s, lat);
    if (skip(p.x, p.z)) continue;
    const k = 0.8 + r() * 0.9;
    lists[Math.floor((s / track.length) * sectors) % sectors].push(mat(p.x, 0, p.z, 0, r() * 6.28, 0, k));
  }
  const group = new THREE.Group();
  for (const l of lists) {
    const mesh = new THREE.InstancedMesh(g, m, l.length);
    l.forEach((x, i) => mesh.setMatrixAt(i, x));
    l.forEach((_, i) => mesh.setColorAt(i, tint.setRGB(0.82 + r() * 0.36, 0.86 + r() * 0.26, 0.7 + r() * 0.4)));
    mesh.receiveShadow = true;
    // por último e sem gravar profundidade: folha fina viraria mancha na oclusão de contato
    mesh.renderOrder = 1;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  return group;
}
