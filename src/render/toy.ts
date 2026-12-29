// Base do visual de brinquedo: um único material para quase tudo (cor e rugosidade por vértice),
// um construtor que junta muitas peças em uma malha e um gerador de formas macias por SDF.
import * as THREE from 'three';

export type Paint = THREE.ColorRepresentation | ((p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color) => void);

const v = new THREE.Vector3();
const n = new THREE.Vector3();
const c = new THREE.Color();
const nm = new THREE.Matrix3();

/** Junta geometrias em uma só, com cor e rugosidade gravadas nos vértices. */
export class Builder {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private rough: number[] = [];
  private index: number[] = [];
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()];

  /** Desenha `fn` no espaço local de `m`. */
  at(m: THREE.Matrix4, fn: () => void): void {
    this.stack.push(this.stack[this.stack.length - 1].clone().multiply(m));
    fn();
    this.stack.pop();
  }

  /** `paint` em função recebe posição e normal da peça antes de qualquer transformação. */
  add(geo: THREE.BufferGeometry, paint: Paint, rough = 0.5, m?: THREE.Matrix4): this {
    const world = m ? this.stack[this.stack.length - 1].clone().multiply(m) : this.stack[this.stack.length - 1];
    nm.getNormalMatrix(world);
    const base = this.pos.length / 3;
    const p = geo.getAttribute('position');
    const q = geo.getAttribute('normal');
    if (typeof paint !== 'function') c.set(paint);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      n.fromBufferAttribute(q, i);
      if (typeof paint === 'function') paint(v, n, c);
      v.applyMatrix4(world);
      n.applyMatrix3(nm).normalize();
      this.pos.push(v.x, v.y, v.z);
      this.nor.push(n.x, n.y, n.z);
      this.col.push(c.r, c.g, c.b);
      this.rough.push(rough);
    }
    const flip = world.determinant() < 0;
    const count = geo.index ? geo.index.count : p.count;
    for (let i = 0; i < count; i += 3) {
      const t = [0, 1, 2].map((k) => base + (geo.index ? geo.index.getX(i + k) : i + k));
      if (flip) this.index.push(t[0], t[2], t[1]);
      else this.index.push(t[0], t[1], t[2]);
    }
    return this;
  }

  get empty(): boolean {
    return this.index.length === 0;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aRough', new THREE.Float32BufferAttribute(this.rough, 1));
    g.setIndex(this.index);
    g.computeBoundingSphere();
    return g;
  }

  mesh(shadow = true): THREE.Mesh {
    const m = new THREE.Mesh(this.build(), toyMaterial());
    m.castShadow = shadow;
    m.receiveShadow = true;
    return m;
  }
}

/** Matriz a partir de posição, rotação (Euler XYZ) e escala. */
export function mat(
  x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx,
): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz),
  );
}

/** Luz que "atravessa" pele, folhas e plástico nas bordas: versão barata de subsurface scattering. */
export function softEdges(shader: { fragmentShader: string }, strength = 0.4): void {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <lights_fragment_end>',
    `#include <lights_fragment_end>
    float softRim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.6);
    reflectedLight.indirectDiffuse += diffuseColor.rgb * (diffuseColor.rgb * 0.6 + vec3(0.5, 0.42, 0.36)) * softRim * ${strength.toFixed(2)};`,
  );
}

const shared: Partial<Record<'world' | 'kart', THREE.MeshStandardMaterial>> = {};
/** O material do cenário inteiro; o dos karts é igual, mas separado, para o motion blur saber quem é quem. */
export function toyMaterial(kind: 'world' | 'kart' = 'world'): THREE.MeshStandardMaterial {
  const ready = shared[kind];
  if (ready) return ready;
  const m = (shared[kind] = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0 }));
  // pintura dos karts: mais lisa, com o céu refletido
  const gloss = kind === 'kart' ? '(vRough < 0.5 ? 0.68 : 1.0) * ' : '';
  if (kind === 'kart') m.envMapIntensity = 1.3;
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aRough;\nvarying float vRough;\nvarying vec3 vToy;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRough = aRough; vToy = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vRough;
        varying vec3 vToy;
        float toyBump = 0.0; float toyWear = 0.0;
        float toyHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float toyNoise(vec3 x) {
          vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(toyHash(i), toyHash(i + vec3(1,0,0)), f.x), mix(toyHash(i + vec3(0,1,0)), toyHash(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(toyHash(i + vec3(0,0,1)), toyHash(i + vec3(1,0,1)), f.x), mix(toyHash(i + vec3(0,1,1)), toyHash(i + vec3(1,1,1)), f.x), f.y), f.z);
        }`,
      )
      // folhagem (rugosidade acima de 0.9) ganha textura de feltro por ruído procedural
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (vRough > 0.9) {
          float leaf = toyNoise(vToy * 5.0) * 0.6 + toyNoise(vToy * 13.0) * 0.4;
          // folhinhas: só de perto, para não cintilar ao longe
          float close = 1.0 - smoothstep(0.10, 0.45, length(fwidth(vToy)) * 9.0);
          vec3 q = vToy * 9.0 + toyNoise(vToy * 4.0) * 2.0;
          float sprig = mix(0.5, toyNoise(q) * 0.55 + toyNoise(q * 2.3) * 0.45, close);
          toyBump = sprig * 0.055;
          diffuseColor.rgb *= (0.72 + 0.56 * leaf) * (0.62 + 0.76 * smoothstep(0.22, 0.78, sprig));
        }${kind === 'kart' ? '' : ` else {
          // desgaste leve: nada de cor lisa demais
          float worn = toyNoise(vToy * 2.3) * 0.6 + toyNoise(vToy * 7.0) * 0.4;
          diffuseColor.rgb *= 0.95 + 0.10 * worn;
          toyWear = (worn - 0.5) * 0.22;
        }`}`,
      )
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = clamp(${gloss}vRough + toyWear, 0.05, 1.0);`)
      // relevo das folhas pela inclinação do próprio ruído na tela
      .replace(
        '#include <normal_fragment_maps>',
        `if (vRough > 0.9) {
          vec3 px = dFdx(vViewPosition); vec3 py = dFdy(vViewPosition);
          vec3 r1 = cross(py, normal); vec3 r2 = cross(normal, px);
          float det = dot(px, r1);
          vec3 slope = sign(det) * (dFdx(toyBump) * r1 + dFdy(toyBump) * r2);
          normal = normalize(max(abs(det), 1e-9) * normal + slope);
        }`,
      );
    softEdges(shader);
  };
  return m;
}

// ---------- formas macias (SDF) ----------

export type Sdf = (x: number, y: number, z: number) => number;

export const smin = (a: number, b: number, k: number): number => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

export const ellipsoid = (x: number, y: number, z: number, rx: number, ry: number, rz: number): number => {
  const k0 = Math.hypot(x / rx, y / ry, z / rz);
  const k1 = Math.hypot(x / (rx * rx), y / (ry * ry), z / (rz * rz));
  return k1 < 1e-6 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
};

export const rbox = (x: number, y: number, z: number, hx: number, hy: number, hz: number, r: number): number => {
  const qx = Math.abs(x) - hx + r;
  const qy = Math.abs(y) - hy + r;
  const qz = Math.abs(z) - hz + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
};

/** Malha lisa da superfície f = 0 (surface nets), com normais tiradas do próprio campo. */
export function sdfGeometry(f: Sdf, min: [number, number, number], max: [number, number, number], cell: number): THREE.BufferGeometry {
  const nx = Math.ceil((max[0] - min[0]) / cell) + 1;
  const ny = Math.ceil((max[1] - min[1]) / cell) + 1;
  const nz = Math.ceil((max[2] - min[2]) / cell) + 1;
  const d = new Float32Array(nx * ny * nz);
  const id = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) d[id(i, j, k)] = f(min[0] + i * cell, min[1] + j * cell, min[2] + k * cell);

  const vert = new Int32Array(nx * ny * nz).fill(-1);
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const e = cell * 0.4;
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let cnt = 0;
        let px = 0;
        let py = 0;
        let pz = 0;
        for (let a = 0; a < 8; a++) {
          const ax = a & 1;
          const ay = (a >> 1) & 1;
          const az = a >> 2;
          const da = d[id(i + ax, j + ay, k + az)];
          for (let bit = 1; bit < 8; bit <<= 1) {
            if (a & bit) continue;
            const b = a | bit;
            const db = d[id(i + (b & 1), j + ((b >> 1) & 1), k + (b >> 2))];
            if (da < 0 === db < 0) continue;
            const t = da / (da - db);
            px += ax + (bit === 1 ? t : 0);
            py += ay + (bit === 2 ? t : 0);
            pz += az + (bit === 4 ? t : 0);
            cnt++;
          }
        }
        if (!cnt) continue;
        const x = min[0] + (i + px / cnt) * cell;
        const y = min[1] + (j + py / cnt) * cell;
        const z = min[2] + (k + pz / cnt) * cell;
        const gx = f(x + e, y, z) - f(x - e, y, z);
        const gy = f(x, y + e, z) - f(x, y - e, z);
        const gz = f(x, y, z + e) - f(x, y, z - e);
        const gl = Math.hypot(gx, gy, gz) || 1;
        vert[id(i, j, k)] = pos.length / 3;
        pos.push(x, y, z);
        nor.push(gx / gl, gy / gl, gz / gl);
      }
  const quad = (a: number, b: number, q: number, r: number, flip: boolean) => {
    if (flip) idx.push(a, q, b, a, r, q);
    else idx.push(a, b, q, a, q, r);
  };
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const here = d[id(i, j, k)] < 0;
        if (here !== d[id(i + 1, j, k)] < 0)
          quad(vert[id(i, j - 1, k - 1)], vert[id(i, j, k - 1)], vert[id(i, j, k)], vert[id(i, j - 1, k)], !here);
        if (here !== d[id(i, j + 1, k)] < 0)
          quad(vert[id(i - 1, j, k - 1)], vert[id(i - 1, j, k)], vert[id(i, j, k)], vert[id(i, j, k - 1)], !here);
        if (here !== d[id(i, j, k + 1)] < 0)
          quad(vert[id(i - 1, j - 1, k)], vert[id(i, j - 1, k)], vert[id(i, j, k)], vert[id(i - 1, j, k)], !here);
      }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

/** Superfície fechada em `v` a partir de uma função; as normais ficam contínuas e sempre para fora. */
export function surface(nu: number, nv: number, f: (u: number, v: number, out: THREE.Vector3) => void): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const p = new THREE.Vector3();
  for (let i = 0; i <= nu; i++)
    for (let j = 0; j < nv; j++) {
      f(i / nu, j / nv, p);
      pos.push(p.x, p.y, p.z);
    }
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      const a = i * nv + j;
      const b = i * nv + ((j + 1) % nv);
      idx.push(a, b, a + nv, b, b + nv, a + nv);
    }
  let volume = 0;
  const [a, b, d] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < idx.length; i += 3) {
    a.fromArray(pos, idx[i] * 3);
    b.fromArray(pos, idx[i + 1] * 3);
    d.fromArray(pos, idx[i + 2] * 3);
    volume += a.dot(b.cross(d));
  }
  if (volume < 0) for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Seno ou cosseno "quadrado": com n = 2 é um círculo; quanto maior, mais reto o lado. */
export const squircle = (c: number, n: number): number => Math.sign(c) * Math.abs(c) ** (2 / n);

/** Tubo por uma lista de pontos. */
export function tube(points: [number, number, number][], radius: number, seg = 10, sides = 8, closed = false): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed);
  return new THREE.TubeGeometry(curve, seg, radius, sides, closed);
}

export function starShape(outer: number, inner = outer * 0.52): THREE.Shape {
  const s = new THREE.Shape();
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? inner : outer;
    pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r));
  }
  // cantos arredondados, como nas folhas de referência
  pts.forEach((p, i) => {
    const prev = pts[(i + 9) % 10];
    const next = pts[(i + 1) % 10];
    const k = i % 2 ? 0.12 : 0.24;
    const a = p.clone().lerp(prev, k);
    const b = p.clone().lerp(next, k);
    if (i) s.lineTo(a.x, a.y);
    else s.moveTo(a.x, a.y);
    s.quadraticCurveTo(p.x, p.y, b.x, b.y);
  });
  s.closePath();
  return s;
}

export function extrude(shape: THREE.Shape, depth: number, bevel: number, curveSegments = 4, bevelSegments = 3): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments, curveSegments,
  });
  g.translate(0, 0, -depth / 2);
  return g;
}

/** Gerador pseudoaleatório com semente: o cenário sai igual em todo aparelho. */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
