// O que todas as pistas usam para montar o cenário: blocos do mapa, plantas em série, letreiro e bandeirinhas.
import * as THREE from 'three';
import type { Track } from '../game/track';
import * as P from './props';
import { Builder, extrude, mat, rng, toyMaterial, tube } from './toy';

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
