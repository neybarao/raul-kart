import {
  BOX_RESPAWN, COUNTDOWN, DRIVE, GRID, ITEM_BOXES, KART_RADIUS, LAPS, NITRO, PAD, PICKUP_RADIUS, STAR_RESPAWN,
} from './config';
import { Kart, wrapAngle, type Controls, type Item } from './kart';
import type { Track } from './track';

export interface Pickup {
  kind: 'star' | 'box';
  s: number;
  x: number;
  z: number;
  /** tempo que falta para reaparecer; 0 = disponível */
  wait: number;
}

export type RaceEvent =
  | { type: 'count'; value: number }
  | { type: 'go' }
  | { type: 'star' | 'box' | 'nitro' | 'pad' | 'bump' | 'lap' | 'finish'; kart: Kart }
  | { type: 'item'; kart: Kart; item: Item }
  | { type: 'touch'; kart: Kart; other: Kart };

interface Rival {
  lane: number;
  laneTime: number;
  pace: number;
  wait: number;
}

/** Regras da corrida: grid, contagem, voltas, coletáveis, rivais e classificação. */
export class Race {
  readonly karts: Kart[] = [];
  readonly player: Kart;
  readonly pickups: Pickup[] = [];
  readonly laps = LAPS;
  time = -COUNTDOWN;
  private events: RaceEvent[] = [];
  private rivals: Rival[] = [];
  private lastCount = 4;

  constructor(readonly track: Track, private readonly random: () => number = Math.random, count = 8) {
    for (let i = 0; i < count; i++) {
      // o índice 0 é o jogador; os outros ocupam as demais vagas do grid
      const slot = i === 0 ? Math.min(GRID.playerSlot, count - 1) : i <= GRID.playerSlot ? i - 1 : i;
      const kart = new Kart(i);
      kart.place(track, -(GRID.first + Math.floor(slot / 2) * GRID.row), slot % 2 ? GRID.lat : -GRID.lat);
      this.karts.push(kart);
      this.rivals.push({
        lane: slot % 2 ? 2.7 : -2.7,
        laneTime: 1 + this.random() * 3,
        pace: 0.84 + 0.085 * (1 - slot / Math.max(1, count - 1)),
        wait: 0,
      });
    }
    this.player = this.karts[0];
    const add = (kind: Pickup['kind'], s: number, lat: number) => {
      const p = track.at(s, lat);
      this.pickups.push({ kind, s, x: p.x, z: p.z, wait: 0 });
    };
    for (const g of track.data.stars) for (const o of g.offsets) add('star', g.s, o);
    for (const f of ITEM_BOXES.fractions) for (const o of ITEM_BOXES.offsets) add('box', f * track.length, o);
  }

  get started(): boolean {
    return this.time >= 0;
  }

  drainEvents(): RaceEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  step(dt: number, input: Controls): void {
    this.time += dt;
    if (!this.started) {
      const n = Math.ceil(-this.time);
      if (n < this.lastCount && n <= 3) {
        this.lastCount = n;
        this.events.push({ type: 'count', value: n });
      }
      return;
    }
    if (this.lastCount > 0) {
      this.lastCount = 0;
      this.events.push({ type: 'go' });
    }

    for (const kart of this.karts) {
      const auto = kart !== this.player || kart.finished;
      const before = kart.dist;
      const bump = kart.bump;
      kart.step(dt, auto ? this.drive(kart, dt) : input, this.track);
      if (kart.bump > bump) this.events.push({ type: 'bump', kart });
      kart.chargeNitro(Math.max(0, kart.dist - before) * NITRO.perMeter);
      this.checkPads(kart);
      this.checkLap(kart);
    }
    this.separate();
    this.collect(dt);
  }

  /** Classificação, do primeiro ao último. */
  ranking(): Kart[] {
    return [...this.karts].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      return b.dist - a.dist;
    });
  }

  position(kart: Kart): number {
    return this.ranking().indexOf(kart) + 1;
  }

  nitro(kart: Kart): void {
    if (this.started && !kart.finished && kart.startNitro()) this.events.push({ type: 'nitro', kart });
  }

  item(kart: Kart): void {
    if (!this.started || kart.finished) return;
    const item = kart.useItem();
    if (item) this.events.push({ type: 'item', kart, item });
  }

  private checkPads(kart: Kart): void {
    if (kart.y > 0.3) return;
    for (const b of this.track.data.boosts) {
      if (Math.abs(this.track.delta(kart.s, b.s)) < b.length / 2 && Math.abs(kart.lat) < b.width / 2) {
        if (kart.padTime <= 0) this.events.push({ type: 'pad', kart });
        kart.padTime = PAD.duration;
      }
    }
  }

  private checkLap(kart: Kart): void {
    if (kart.finished) return;
    const cps = this.track.data.checkpoints;
    if (kart.lap === 0) {
      if (kart.dist >= 0) {
        kart.lap = 1;
        kart.nextCheckpoint = 0;
      }
      return;
    }
    const base = (kart.lap - 1) * this.track.length;
    if (kart.nextCheckpoint < cps.length) {
      if (kart.dist >= base + cps[kart.nextCheckpoint]) kart.nextCheckpoint++;
      return;
    }
    if (kart.dist < base + this.track.length) return;
    kart.nextCheckpoint = 0;
    if (kart.lap >= this.laps) {
      kart.finished = true;
      kart.finishTime = this.time;
      this.events.push({ type: 'finish', kart });
    } else {
      kart.lap++;
      this.events.push({ type: 'lap', kart });
    }
  }

  private separate(): void {
    const min = KART_RADIUS * 2;
    for (let i = 0; i < this.karts.length; i++) {
      for (let j = i + 1; j < this.karts.length; j++) {
        const a = this.karts[i];
        const b = this.karts[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d >= min || Math.abs(a.y - b.y) > 0.9) continue;
        const nx = d > 0.001 ? dx / d : 1;
        const nz = d > 0.001 ? dz / d : 0;
        const over = min - d;
        // quem está na bolha não é empurrado
        const wa = a.bubbleTime > 0 ? 0 : b.bubbleTime > 0 ? 1 : 0.5;
        const wb = b.bubbleTime > 0 ? 0 : a.bubbleTime > 0 ? 1 : 0.5;
        a.x -= nx * over * wa;
        a.z -= nz * over * wa;
        b.x += nx * over * wb;
        b.z += nz * over * wb;
        a.pushX -= nx * 1.6 * wa;
        a.pushZ -= nz * 1.6 * wa;
        b.pushX += nx * 1.6 * wb;
        b.pushZ += nz * 1.6 * wb;
        a.track(this.track);
        b.track(this.track);
        if (a === this.player || b === this.player) {
          this.events.push({ type: 'touch', kart: this.player, other: a === this.player ? b : a });
        }
      }
    }
  }

  private collect(dt: number): void {
    for (const p of this.pickups) {
      p.wait = Math.max(0, p.wait - dt);
      for (const kart of this.karts) {
        // só o jogador esvazia a pista: a criança nunca chega e encontra tudo já levado pelos rivais
        const mine = kart === this.player;
        if (mine && p.wait > 0) continue;
        if (kart.y > 1.6 || (kart.x - p.x) ** 2 + (kart.z - p.z) ** 2 > PICKUP_RADIUS ** 2) continue;
        if (!mine) {
          if (p.kind === 'star') kart.chargeNitro(NITRO.perStar * dt * 5);
          else if (!kart.item) kart.item = this.random() < 0.5 ? 'mola' : 'bolha';
          continue;
        }
        if (p.kind === 'star') {
          kart.stars++;
          kart.chargeNitro(NITRO.perStar);
          p.wait = STAR_RESPAWN;
          this.events.push({ type: 'star', kart });
        } else {
          if (!kart.item) kart.item = this.random() < 0.5 ? 'mola' : 'bolha';
          p.wait = BOX_RESPAWN;
          this.events.push({ type: 'box', kart });
        }
      }
    }
  }

  /** Piloto automático dos rivais (e do jogador depois da chegada). */
  private drive(kart: Kart, dt: number): Controls {
    const r = this.rivals[kart.index];
    r.laneTime -= dt;
    if (r.laneTime <= 0) {
      r.laneTime = 2 + this.random() * 3.5;
      r.lane = (this.random() * 2 - 1) * 3.6;
    }
    // desvia de quem está logo à frente
    let lane = r.lane;
    for (const o of this.karts) {
      if (o === kart) continue;
      const gap = this.track.delta(o.s, kart.s);
      if (gap > 0 && gap < 7 && Math.abs(o.lat - kart.lat) < 2.4 && o.speed < kart.speed + 1) {
        lane = o.lat > 0 ? o.lat - 3.2 : o.lat + 3.2;
      }
    }
    if (kart.finished) {
      kart.pace = 0.6;
    } else {
      // corrida sempre por perto: quem abre muito alivia, quem ficou para trás aperta um pouco
      const lead = kart.dist - this.player.dist;
      kart.pace = r.pace - Math.max(-0.05, Math.min(0.2, lead * 0.005));
    }
    r.wait += dt;
    if (r.wait > 7 && !kart.finished) {
      if (kart.item) {
        this.item(kart);
        r.wait = 0;
      } else if (kart.nitro >= 1 && Math.abs(this.track.at(kart.s + 12).curvature) < 0.018) {
        this.nitro(kart);
        r.wait = 0;
      }
    }
    const look = 5 + kart.speed * 0.35;
    const t = this.track.at(kart.s + look, Math.max(-DRIVE.grassLat + 2, Math.min(DRIVE.grassLat - 2, lane)));
    const err = wrapAngle(Math.atan2(t.x - kart.x, t.z - kart.z) - kart.heading);
    return { steer: Math.max(-1, Math.min(1, -err * 2.6)), throttle: 1, brake: false };
  }
}
