// O humor do piloto: decide a expressão, para onde ele olha, quando pisca e quando levanta os braços.
import type { Face } from './pilotModel';

export interface Feeling {
  steer: number;
  /** acelerado, ganhou estrela ou item: ri */
  joy: boolean;
  /** no ar por causa da mola */
  flying: boolean;
  /** segundos até a largada; 0 ou menos depois dela */
  countdown: number;
  finished: boolean;
}

export class Mood {
  face: Face = 'smile';
  lookX = 0;
  lookY = 0;
  blink = 0;
  /** 0 com as mãos no volante, 1 com os braços para cima */
  cheer = 0;
  private react: { face: Face; time: number } | null = null;
  private calm = 0;
  private focus = 0;
  private nextBlink: number;
  private blinking = 0;
  private glance = 0;
  private nextGlance = 0;

  constructor(private readonly random: () => number = Math.random) {
    this.nextBlink = 1 + random() * 3;
  }

  /** Susto do esbarrão. */
  startle(): void {
    this.react = { face: 'wow', time: 0.8 };
  }

  /** Foi ultrapassado: uma tristeza curta, e só de vez em quando. */
  overtaken(): void {
    if (this.calm > 0 || this.react) return;
    this.react = { face: 'sad', time: 1.3 };
    this.calm = 9;
  }

  update(dt: number, f: Feeling): void {
    this.calm = Math.max(0, this.calm - dt);
    if (this.react && (this.react.time -= dt) <= 0) this.react = null;
    // concentração: curva fechada mantida por um instante, ou o fim da contagem
    this.focus = Math.abs(f.steer) > 0.6 ? Math.min(1, this.focus + dt * 2.5) : Math.max(0, this.focus - dt * 2);
    const ready = f.countdown > 0 && f.countdown < 1.6;

    this.face = f.finished ? 'laugh'
      : this.react?.face === 'wow' || (f.flying && !this.react) ? 'wow'
      : f.joy ? 'laugh'
      : this.react ? this.react.face
      : ready || this.focus > 0.7 ? 'brave'
      : 'smile';

    // na reta, os olhos passeiam; na curva, vão antes da cabeça
    this.nextGlance -= dt;
    if (this.nextGlance <= 0) {
      this.nextGlance = 0.8 + this.random() * 2.4;
      this.glance = this.random() < 0.45 ? 0 : (this.random() * 2 - 1) * 0.6;
    }
    const goal = Math.abs(f.steer) > 0.12 ? -Math.max(-1, Math.min(1, f.steer * 1.3)) : this.glance;
    const quick = Math.min(1, dt * 14);
    this.lookX += (goal - this.lookX) * quick;
    this.lookY += ((this.face === 'sad' ? -0.7 : f.flying ? 0.5 : 0) - this.lookY) * quick;

    this.nextBlink -= dt;
    if (this.nextBlink <= 0) {
      this.blinking = 0.2;
      // às vezes pisca duas vezes seguidas
      this.nextBlink = this.random() < 0.18 ? 0.32 : 2 + this.random() * 3.2;
    }
    this.blinking = Math.max(0, this.blinking - dt);
    this.blink = Math.sin((this.blinking / 0.2) * Math.PI);

    this.cheer += ((f.finished ? 1 : 0) - this.cheer) * Math.min(1, dt * 7);
    if (this.cheer < 0.002) this.cheer = 0;
  }
}
