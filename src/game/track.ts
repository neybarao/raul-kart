// Geometria de uma pista a partir da linha central do layout.
// s = distância percorrida; lat = deslocamento lateral, positivo para a direita de quem dirige
// (normal (-tz, tx), a mesma convenção da especificação das pistas).

export interface TrackData {
  id: string;
  slug: string;
  name: string;
  roadWidth: number;
  length: number;
  checkpoints: number[];
  stars: { s: number; offsets: number[] }[];
  boosts: { s: number; length: number; width: number }[];
  landmarks: { name: string; x: number; z: number; r?: number | null }[];
  centerline: number[];
}

export interface TrackPoint {
  x: number;
  z: number;
  tx: number;
  tz: number;
  curvature: number;
}

export interface Projection {
  s: number;
  lat: number;
}

export class Track {
  readonly count: number;
  readonly length: number;
  readonly step: number;
  readonly halfWidth: number;
  private readonly xs: Float32Array;
  private readonly zs: Float32Array;
  private readonly txs: Float32Array;
  private readonly tzs: Float32Array;
  private readonly curv: Float32Array;

  constructor(readonly data: TrackData) {
    const n = data.centerline.length / 2;
    this.count = n;
    this.length = data.length;
    this.step = data.length / n;
    this.halfWidth = data.roadWidth / 2;
    this.xs = new Float32Array(n);
    this.zs = new Float32Array(n);
    this.txs = new Float32Array(n);
    this.tzs = new Float32Array(n);
    this.curv = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      this.xs[i] = data.centerline[i * 2];
      this.zs[i] = data.centerline[i * 2 + 1];
    }
    for (let i = 0; i < n; i++) {
      const a = (i + n - 1) % n;
      const b = (i + 1) % n;
      const dx = this.xs[b] - this.xs[a];
      const dz = this.zs[b] - this.zs[a];
      const len = Math.hypot(dx, dz);
      this.txs[i] = dx / len;
      this.tzs[i] = dz / len;
    }
    // curvatura média em ~6 m, para não herdar o arredondamento dos dados; positiva = curva à direita
    const w = 4;
    for (let i = 0; i < n; i++) {
      const a = (i + n - w) % n;
      const b = (i + w) % n;
      const cross = this.txs[a] * this.tzs[b] - this.tzs[a] * this.txs[b];
      this.curv[i] = Math.asin(Math.max(-1, Math.min(1, cross))) / (2 * w * this.step);
    }
  }

  wrap(s: number): number {
    const r = s % this.length;
    return r < 0 ? r + this.length : r;
  }

  /** Diferença a - b pelo caminho mais curto do circuito. */
  delta(a: number, b: number): number {
    const d = this.wrap(a - b);
    return d > this.length / 2 ? d - this.length : d;
  }

  at(s: number, lat = 0): TrackPoint {
    const f = this.wrap(s) / this.step;
    const i = Math.floor(f) % this.count;
    const j = (i + 1) % this.count;
    const t = f - Math.floor(f);
    let tx = this.txs[i] + (this.txs[j] - this.txs[i]) * t;
    let tz = this.tzs[i] + (this.tzs[j] - this.tzs[i]) * t;
    const len = Math.hypot(tx, tz);
    tx /= len;
    tz /= len;
    return {
      x: this.xs[i] + (this.xs[j] - this.xs[i]) * t - tz * lat,
      z: this.zs[i] + (this.zs[j] - this.zs[i]) * t + tx * lat,
      tx,
      tz,
      curvature: this.curv[i] + (this.curv[j] - this.curv[i]) * t,
    };
  }

  /** Posição na pista do ponto (x, z). Com `hint` procura só perto de lá, o que evita pular de trecho. */
  project(x: number, z: number, hint?: number): Projection {
    let best = 0;
    let bestD = Infinity;
    const start = hint === undefined ? 0 : Math.round(this.wrap(hint) / this.step) - 14;
    const total = hint === undefined ? this.count : 29;
    for (let k = 0; k < total; k++) {
      const i = (start + k + this.count) % this.count;
      const d = (this.xs[i] - x) ** 2 + (this.zs[i] - z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    const dx = x - this.xs[best];
    const dz = z - this.zs[best];
    const lat = -dx * this.tzs[best] + dz * this.txs[best];
    // por dentro da curva o mesmo deslocamento vale mais metros da linha central; por fora, menos
    const along = (dx * this.txs[best] + dz * this.tzs[best]) / Math.max(0.2, 1 - lat * this.curv[best]);
    return { s: this.wrap(best * this.step + along), lat };
  }

  /** Distância até a linha central, para posicionar cenário. */
  distance(x: number, z: number): number {
    let d = Infinity;
    for (let i = 0; i < this.count; i += 2) {
      d = Math.min(d, (this.xs[i] - x) ** 2 + (this.zs[i] - z) ** 2);
    }
    return Math.sqrt(d);
  }
}
