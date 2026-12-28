import { ASSIST, BUBBLE, DRIVE, GRAVITY, NITRO, PAD, SPRING } from './config';
import type { Track } from './track';

export type Item = 'mola' | 'bolha';

export interface Controls {
  /** -1 esquerda, 1 direita */
  steer: number;
  throttle: number;
  brake: boolean;
}

/** Estado e física arcade de um kart. Não sabe nada de desenho nem de regras da corrida. */
export class Kart {
  x = 0;
  z = 0;
  y = 0;
  vy = 0;
  heading = 0;
  speed = 0;
  steer = 0;
  s = 0;
  lat = 0;
  /** distância total desde a largada; negativa no grid */
  dist = 0;
  lap = 0;
  nextCheckpoint = 0;
  finished = false;
  finishTime = 0;
  stars = 0;
  nitro = 0;
  nitroTime = 0;
  padTime = 0;
  springTime = 0;
  bubbleTime = 0;
  item: Item | null = null;
  /** empurrão lateral de esbarrões, some sozinho */
  pushX = 0;
  pushZ = 0;
  /** velocidade máxima relativa; muda só nos rivais */
  pace = 1;
  assist = true;
  /** instante do último toque na cerca, para som e partículas */
  bump = 0;

  constructor(readonly index: number) {}

  place(track: Track, dist: number, lat: number): void {
    const p = track.at(dist, lat);
    this.x = p.x;
    this.z = p.z;
    this.heading = Math.atan2(p.tx, p.tz);
    this.s = track.wrap(dist);
    this.lat = lat;
    this.dist = dist;
  }

  get boosting(): boolean {
    return this.nitroTime > 0 || this.padTime > 0 || this.springTime > 0;
  }

  get onGrass(): boolean {
    return Math.abs(this.lat) > DRIVE.grassLat && this.y < 0.05;
  }

  startNitro(): boolean {
    if (this.nitro < 1 || this.nitroTime > 0) return false;
    this.nitro = 0;
    this.nitroTime = NITRO.duration;
    return true;
  }

  useItem(): Item | null {
    const item = this.item;
    if (item === 'mola') {
      this.springTime = SPRING.duration;
      this.vy = SPRING.jump;
      this.y = Math.max(this.y, 0.01);
    } else if (item === 'bolha') {
      this.bubbleTime = BUBBLE.duration;
    }
    this.item = null;
    return item;
  }

  chargeNitro(amount: number): void {
    if (this.nitroTime <= 0) this.nitro = Math.min(1, this.nitro + amount);
  }

  topSpeed(): number {
    if (this.nitroTime > 0) return NITRO.speed;
    if (this.springTime > 0) return SPRING.speed;
    if (this.padTime > 0) return PAD.speed;
    const base = DRIVE.maxSpeed * this.pace;
    return this.onGrass && this.bubbleTime <= 0 ? base * DRIVE.grassFactor : base;
  }

  step(dt: number, c: Controls, track: Track): void {
    this.nitroTime = Math.max(0, this.nitroTime - dt);
    this.padTime = Math.max(0, this.padTime - dt);
    this.springTime = Math.max(0, this.springTime - dt);
    this.bubbleTime = Math.max(0, this.bubbleTime - dt);
    this.bump = Math.max(0, this.bump - dt);

    const rate = Math.abs(c.steer) > Math.abs(this.steer) || c.steer * this.steer < 0 ? DRIVE.steerIn : DRIVE.steerOut;
    this.steer += (c.steer - this.steer) * Math.min(1, rate * dt);

    const top = this.topSpeed() * (this.boosting ? 1 : c.throttle);
    if (c.brake && !this.boosting) this.speed -= DRIVE.brake * dt;
    else if (this.speed < top) this.speed = Math.min(top, this.speed + (this.boosting ? NITRO.accel : DRIVE.accel) * dt);
    else this.speed = Math.max(top, this.speed - DRIVE.coast * dt);
    this.speed = Math.max(0, this.speed);

    const here = track.at(this.s);
    const grip = Math.min(1, this.speed / 5);
    // para a direita o ângulo diminui (x = sin, z = cos)
    let yaw = -this.steer * DRIVE.steerRate * grip;
    if (this.assist) {
      const free = 1 - Math.min(1, Math.abs(this.steer));
      const ahead = track.at(this.s + this.speed * 0.12);
      yaw -= ahead.curvature * this.speed * ASSIST.curve;
      const over = Math.abs(this.lat) - ASSIST.edgeLat;
      const pull = over > 0 ? Math.min(0.5, over * 0.12) * Math.sign(this.lat) : 0;
      const target = Math.atan2(here.tx, here.tz) + pull;
      const err = wrapAngle(target - this.heading);
      yaw += err * ASSIST.align * grip * (0.15 + 0.85 * free);
      if (over > 0) yaw += err * over * ASSIST.edge * grip;
    }
    this.heading = wrapAngle(this.heading + yaw * dt);

    this.x += (Math.sin(this.heading) * this.speed + this.pushX) * dt;
    this.z += (Math.cos(this.heading) * this.speed + this.pushZ) * dt;
    const fade = Math.exp(-6 * dt);
    this.pushX *= fade;
    this.pushZ *= fade;

    if (this.y > 0 || this.vy > 0) {
      this.vy -= GRAVITY * dt;
      this.y = Math.max(0, this.y + this.vy * dt);
      if (this.y === 0) this.vy = 0;
    }

    this.track(track);
  }

  /** Atualiza a posição na pista e segura o kart na cerca macia. */
  track(track: Track): void {
    let p = track.project(this.x, this.z, this.s);
    if (Math.abs(p.lat) > DRIVE.wallLat) {
      const side = Math.sign(p.lat);
      const t = track.at(p.s, side * DRIVE.wallLat);
      this.x = t.x;
      this.z = t.z;
      // vira o kart de volta para a pista, sem parar nem quicar forte
      const along = Math.atan2(t.tx, t.tz);
      const err = wrapAngle(this.heading - along);
      if (err * side < 0.12) {
        const hit = Math.min(1, Math.abs(Math.sin(err)));
        this.heading = wrapAngle(along + side * 0.12);
        this.speed *= 1 - 0.35 * hit;
        if (this.bump <= 0 && hit > 0.08) this.bump = 0.4;
      }
      p = { s: p.s, lat: side * DRIVE.wallLat };
    }
    this.dist += track.delta(p.s, this.s);
    this.s = p.s;
    this.lat = p.lat;
  }
}

export function wrapAngle(a: number): number {
  return a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2));
}
