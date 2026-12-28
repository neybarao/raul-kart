// Todo o som é sintetizado na hora com WebAudio: motor, efeitos e a música original da pista.
import { settings } from './settings';

let ctx: AudioContext | null = null;
let master: GainNode;
let sfx: GainNode;
let music: GainNode;
let noise: AudioBuffer;
let engine: { a: OscillatorNode; b: OscillatorNode; filter: BiquadFilterNode; gain: GainNode } | null = null;

/** Precisa vir de um toque ou tecla: o navegador só libera som depois disso. */
export function unlockAudio(): void {
  if (ctx) {
    if (ctx.state !== 'running') void ctx.resume();
    return;
  }
  ctx = new AudioContext();
  master = ctx.createGain();
  const limiter = ctx.createDynamicsCompressor();
  master.connect(limiter).connect(ctx.destination);
  sfx = ctx.createGain();
  music = ctx.createGain();
  sfx.connect(master);
  music.connect(master);
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  applyVolumes();
}

export function applyVolumes(ducked = false): void {
  if (!ctx) return;
  sfx.gain.setTargetAtTime(settings.sound ? 0.9 : 0, ctx.currentTime, 0.03);
  music.gain.setTargetAtTime(settings.music ? (ducked ? 0.1 : 0.3) : 0, ctx.currentTime, 0.08);
}

export function suspendAudio(off: boolean): void {
  if (!ctx) return;
  void (off ? ctx.suspend() : ctx.resume());
}

function tone(freq: number, at: number, len: number, vol: number, type: OscillatorType = 'triangle', to?: number, out: AudioNode = sfx): void {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (to) o.frequency.exponentialRampToValueAtTime(to, at + len);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + len + 0.02);
}

function hiss(at: number, len: number, vol: number, from: number, to: number, out: AudioNode = sfx, q = 0.8): void {
  if (!ctx) return;
  const s = ctx.createBufferSource();
  s.buffer = noise;
  s.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = q;
  f.frequency.setValueAtTime(from, at);
  f.frequency.exponentialRampToValueAtTime(to, at + len);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  s.connect(f).connect(g).connect(out);
  s.start(at);
  s.stop(at + len + 0.02);
}

export type Sound = 'tap' | 'count' | 'go' | 'star' | 'box' | 'nitro' | 'pad' | 'mola' | 'bolha' | 'bump' | 'ready' | 'lap' | 'finish';

export function play(name: Sound): void {
  if (!ctx || !settings.sound) return;
  const t = ctx.currentTime;
  switch (name) {
    case 'tap': tone(660, t, 0.09, 0.22, 'triangle', 880); break;
    case 'count': tone(440, t, 0.32, 0.4, 'triangle'); tone(880, t, 0.18, 0.12, 'sine'); break;
    case 'go': [523, 659, 784, 1047].forEach((f) => tone(f, t, 0.7, 0.2, 'triangle')); break;
    case 'star': tone(988, t, 0.1, 0.24); tone(1319, t + 0.07, 0.26, 0.24); break;
    case 'box': [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, t + i * 0.055, 0.14, 0.2)); break;
    case 'nitro': hiss(t, 1.1, 0.5, 400, 3200); tone(120, t, 0.8, 0.28, 'sawtooth', 420); break;
    case 'pad': hiss(t, 0.5, 0.32, 700, 2800); tone(330, t, 0.3, 0.16, 'triangle', 880); break;
    case 'mola': tone(180, t, 0.4, 0.42, 'sine', 760); tone(360, t + 0.05, 0.35, 0.16, 'triangle', 1200); break;
    case 'bolha': tone(420, t, 0.18, 0.26, 'sine', 900); tone(700, t + 0.14, 0.24, 0.22, 'sine', 1400); break;
    case 'bump': tone(170, t, 0.16, 0.34, 'sine', 90); hiss(t, 0.08, 0.16, 500, 200); break;
    case 'ready': [784, 1047, 1568].forEach((f, i) => tone(f, t + i * 0.08, 0.22, 0.18)); break;
    case 'lap': [659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.1, 0.25, 0.24)); break;
    case 'finish': [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => { tone(f, t + i * 0.13, 0.4, 0.24); tone(f / 2, t + i * 0.13, 0.4, 0.12); }); break;
  }
}

export function setEngine(on: boolean, speed = 0, boost = false): void {
  if (!ctx) return;
  if (!engine) {
    if (!on) return;
    const a = ctx.createOscillator();
    const b = ctx.createOscillator();
    a.type = 'sawtooth';
    b.type = 'square';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const gain = ctx.createGain();
    gain.gain.value = 0;
    a.connect(filter);
    b.connect(filter);
    filter.connect(gain).connect(sfx);
    a.start();
    b.start();
    engine = { a, b, filter, gain };
  }
  const t = ctx.currentTime;
  const f = 46 + speed * 4.6 + (boost ? 22 : 0);
  engine.a.frequency.setTargetAtTime(f, t, 0.06);
  engine.b.frequency.setTargetAtTime(f * 0.5, t, 0.06);
  engine.filter.frequency.setTargetAtTime(260 + speed * 26, t, 0.08);
  engine.gain.gain.setTargetAtTime(on ? 0.05 + speed * 0.0012 : 0, t, 0.08);
}

// ---------- música ----------
// Tema original em Dó maior, 8 compassos: marimba, baixo, palmas e chocalho.
const N = (n: number) => 440 * 2 ** ((n - 69) / 12);
const _ = 0;
const MELODY = [
  72, _, 76, _, 79, _, 76, 79, 81, _, 79, _, 76, _, _, _,
  74, _, 77, _, 81, _, 77, 81, 79, _, 77, _, 74, _, _, _,
  72, _, 76, _, 79, _, 84, _, 83, _, 81, 79, 81, _, _, _,
  79, 77, 76, 74, 76, _, 72, _, 74, _, 71, _, 72, _, _, _,
  81, _, _, 81, 79, _, 77, _, 76, _, 77, _, 79, _, _, _,
  79, _, _, 79, 77, _, 76, _, 74, _, 76, _, 77, _, _, _,
  76, _, 79, _, 84, _, 79, _, 81, _, 84, _, 86, _, 84, _,
  83, _, 79, _, 81, 83, 84, _, _, _, 79, _, 84, _, _, _,
];
const CHORDS = [[48, 55, 64], [50, 57, 65], [48, 55, 64], [43, 50, 59], [53, 57, 60], [48, 55, 64], [45, 52, 60], [43, 50, 59]];
let step = 0;
let nextAt = 0;
let timer = 0;
let fast = false;

export function startMusic(finalLap = false): void {
  fast = finalLap;
  if (!ctx || timer) return;
  step = 0;
  nextAt = ctx.currentTime + 0.1;
  timer = window.setInterval(schedule, 60);
}

export function stopMusic(): void {
  clearInterval(timer);
  timer = 0;
}

function schedule(): void {
  if (!ctx || ctx.state !== 'running') return;
  if (nextAt < ctx.currentTime - 0.5) nextAt = ctx.currentTime + 0.05;
  while (nextAt < ctx.currentTime + 0.2) {
    const len = 60 / (fast ? 156 : 138) / 4;
    const t = nextAt + (step % 2 ? len * 0.14 : 0);
    const m = MELODY[step % MELODY.length];
    const c = CHORDS[Math.floor(step / 16) % CHORDS.length];
    const beat = step % 16;
    if (m) {
      tone(N(m), t, 0.34, 0.42, 'triangle', undefined, music);
      tone(N(m + 12), t, 0.12, 0.13, 'sine', undefined, music);
    }
    if (beat % 4 === 0) tone(N(beat % 8 === 0 ? c[0] : c[1] - 12), t, 0.26, 0.5, 'triangle', undefined, music);
    if (beat % 4 === 2) for (const n of [c[1], c[2]]) tone(N(n + 12), t, 0.09, 0.16, 'square', undefined, music);
    if (beat === 4 || beat === 12) hiss(t, 0.09, 0.42, 1700, 1300, music, 1.4);
    hiss(t, 0.035, beat % 2 ? 0.1 : 0.17, 7000, 8000, music, 1);
    step++;
    nextAt += len;
  }
}
