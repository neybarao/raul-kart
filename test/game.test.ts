import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DRIVE } from '../src/game/config';
import { Race } from '../src/game/race';
import { Track, type TrackData } from '../src/game/track';
import { Mood, type Feeling } from '../src/render/mood';

const dir = new URL('../src/data/tracks/', import.meta.url);
const tracks = readdirSync(dir).sort().map((f) => new Track(JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as TrackData));
const vila = tracks[0];
const DT = 1 / 60;
const seeded = () => {
  let s = 7;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};
const run = (race: Race, seconds: number, steer: (r: Race) => number = () => 0, each?: () => void) => {
  for (let t = 0; t < seconds && !race.player.finished; t += DT) {
    race.step(DT, { steer: steer(race), throttle: 1, brake: false });
    each?.();
  }
};

describe('pistas', () => {
  it.each(tracks.map((t) => [t.data.name, t] as const))('%s: ida e volta entre posição na pista e no mundo', (_n, t) => {
    for (let s = 0; s < t.length; s += 13) {
      for (const lat of [-5, 0, 5]) {
        const p = t.at(s, lat);
        const q = t.project(p.x, p.z);
        expect(Math.abs(t.delta(q.s, s))).toBeLessThan(1);
        expect(q.lat).toBeCloseTo(lat, 0);
      }
    }
  });
});

describe('corrida', () => {
  it('ninguém anda antes do JÁ', () => {
    const race = new Race(vila, seeded());
    run(race, 3.4);
    expect(race.started).toBe(false);
    expect(race.karts.every((k) => k.speed === 0)).toBe(true);
  });

  it.each(tracks.map((t) => [t.data.name, t] as const))('%s: sem tocar em nada a criança termina a corrida, sem travar', (_n, t) => {
    const race = new Race(t, seeded());
    let maxLat = 0;
    run(race, 200, undefined, () => (maxLat = Math.max(maxLat, Math.abs(race.player.lat))));
    expect(race.player.finished).toBe(true);
    expect(maxLat).toBeLessThanOrEqual(DRIVE.wallLat + 0.01);
  });

  it('segurar a seta para um lado só não prende o kart', () => {
    const race = new Race(vila, seeded());
    run(race, 240, () => 1);
    expect(race.player.finished).toBe(true);
  });

  it('voltas contam uma vez cada e a classificação tem os 8', () => {
    const race = new Race(vila, seeded());
    let laps = 0;
    run(race, 200, undefined, () => {
      for (const e of race.drainEvents()) if (e.type === 'lap' && e.kart === race.player) laps++;
    });
    expect(laps).toBe(race.laps - 1);
    expect(new Set(race.ranking()).size).toBe(8);
  });

  it('atravessar a largada de ré não soma volta', () => {
    const race = new Race(vila, seeded(), 1);
    const k = race.player;
    run(race, 8);
    expect(k.lap).toBe(1);
    k.dist = vila.length + 5;
    k.nextCheckpoint = 1;
    race.step(DT, { steer: 0, throttle: 1, brake: false });
    expect(k.lap).toBe(1);
  });

  it('nitro só dispara cheio e esvazia depois', () => {
    const race = new Race(vila, seeded(), 1);
    run(race, 5);
    race.nitro(race.player);
    expect(race.player.nitroTime).toBe(0);
    race.player.nitro = 1;
    race.nitro(race.player);
    run(race, 1);
    expect(race.player.speed).toBeGreaterThan(DRIVE.maxSpeed);
    expect(race.player.nitro).toBe(0);
  });

  it('com as setas dá para usar a pista toda', () => {
    const race = new Race(vila, seeded(), 1);
    run(race, 6);
    run(race, 1.2, () => -1);
    expect(race.player.lat).toBeLessThan(-3.5);
    run(race, 2.2, () => 1);
    expect(race.player.lat).toBeGreaterThan(1.5);
  });
});

describe('humor do piloto', () => {
  const calm: Feeling = { steer: 0, joy: false, flying: false, countdown: 0, finished: false };
  const live = (m: Mood, seconds: number, f: Partial<Feeling> = {}, each?: () => void) => {
    for (let t = 0; t < seconds; t += DT) {
      m.update(DT, { ...calm, ...f });
      each?.();
    }
  };

  it('pisca de vez em quando e abre os olhos de novo', () => {
    const m = new Mood(seeded());
    let closed = 0;
    let blinks = 0;
    live(m, 30, {}, () => {
      if (m.blink > 0.9 && !closed) blinks++;
      closed = m.blink > 0.9 ? 1 : 0;
    });
    expect(blinks).toBeGreaterThan(4);
    expect(blinks).toBeLessThan(20);
  });

  it('olha para dentro da curva e se concentra', () => {
    const m = new Mood(seeded());
    live(m, 1, { steer: 1 });
    // a direita do piloto é a esquerda de quem o vê de frente
    expect(m.lookX).toBeLessThan(-0.9);
    expect(m.face).toBe('brave');
  });

  it('se assusta no esbarrão e volta a sorrir', () => {
    const m = new Mood(seeded());
    m.startle();
    live(m, 0.2);
    expect(m.face).toBe('wow');
    live(m, 1);
    expect(m.face).toBe('smile');
  });

  it('fica triste por pouco tempo ao ser ultrapassado, sem repetir em seguida', () => {
    const m = new Mood(seeded());
    m.overtaken();
    live(m, 0.2);
    expect(m.face).toBe('sad');
    live(m, 1.5);
    m.overtaken();
    live(m, 0.2);
    expect(m.face).toBe('smile');
  });

  it('comemora na chegada de braços para cima, em qualquer colocação', () => {
    const m = new Mood(seeded());
    m.overtaken();
    live(m, 1.5, { finished: true });
    expect(m.face).toBe('laugh');
    expect(m.cheer).toBeGreaterThan(0.95);
  });
});
