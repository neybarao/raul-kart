import '@fontsource/lilita-one/latin-400.css';
import '@fontsource-variable/nunito/wght.css';
import './ui/style.css';
import { applyVolumes, play, setEngine, startMusic, stopMusic, suspendAudio, unlockAudio } from './audio';
import { DRIVERS, type Driver } from './data/drivers';
import type { TrackEntry } from './data/tracks';
import { Race } from './game/race';
import { Track } from './game/track';
import { Input, type Action } from './input';
import { setBusy, setupFullscreen, setupPWA } from './pwa';
import { loadPilots } from './render/pilotModel';
import { Stage } from './render/stage';
import { save, settings } from './settings';
import { Ui } from './ui/ui';

const STEP = 1 / 60;
const MAX_FRAME = 0.1;

let track: Track;
let loading = true;
let race: Race | null = null;
let grid: Driver[] = [];
let driver = DRIVERS[0];
let paused = false;
let resultAt = 0;
let wasReady = false;
let touchedAt = 0;

const buzz = (ms: number | number[]) => {
  if (settings.vibration && 'vibrate' in navigator) navigator.vibrate(ms);
};

const ui = new Ui({
  tap: () => {
    unlockAudio();
    play('tap');
  },
  driver: (d) => (driver = d),
  track: (t: TrackEntry) => {
    if (track?.data.id !== t.id) track = new Track(t.data!);
  },
  start,
  pause,
  resume,
  restart: start,
  quit,
  nitro: () => race && !paused && race.nitro(race.player),
  item: () => race && !paused && race.item(race.player),
  settings: applySettings,
});

const input = new Input((a: Action) => {
  if (a === 'mute') {
    settings.music = settings.sound = !(settings.music || settings.sound);
    save();
    ui.syncSettings();
    applySettings();
  } else if (a === 'pause') {
    if (ui.screen === 'race') pause();
    else if (ui.screen === 'pause') resume();
    else if (ui.screen === 'settings' || ui.screen === 'tracks') ui.show('drivers');
    else if (ui.screen === 'confirm') ui.show('pause');
  } else if (race && !paused) {
    if (a === 'nitro') race.nitro(race.player);
    else race.item(race.player);
  }
});
const [left, right] = ui.root.querySelectorAll<HTMLElement>('.steer .round');
input.bindSteering(ui.$('.steer'), left, right);

function applySettings(): void {
  applyVolumes(paused);
  stage.reducedMotion = settings.reducedMotion;
  if (race) race.player.assist = settings.assist;
}

/** Prepara o cenário da pista escolhida, com o aviso na tela enquanto isso. */
async function prepare(): Promise<void> {
  if (stage.hasTrack(track)) return;
  loading = true;
  notice.hidden = false;
  // dois quadros: o aviso precisa aparecer antes do trabalho pesado
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));
  stage.loadTrack(track);
  stage.warmUp();
  notice.hidden = true;
  loading = false;
  previous = performance.now();
}

async function start(): Promise<void> {
  if (loading) return;
  unlockAudio();
  await prepare();
  // os sete colegas entram em ordem sorteada
  const others = DRIVERS.filter((d) => d !== driver).sort(() => Math.random() - 0.5);
  grid = [driver, ...others];
  race = new Race(track);
  race.player.assist = settings.assist;
  stage.setRace(race, grid);
  ui.setupRace(track, grid);
  ui.show('race');
  input.reset();
  input.enabled = true;
  paused = false;
  resultAt = 0;
  wasReady = false;
  accumulator = 0;
  setBusy(true);
  suspendAudio(false);
  applyVolumes();
  stopMusic();
}

function pause(): void {
  if (!race || paused || ui.screen !== 'race') return;
  paused = true;
  input.enabled = false;
  setEngine(false);
  applyVolumes(true);
  ui.show('pause');
}

function resume(): void {
  paused = false;
  input.reset();
  input.enabled = true;
  applyVolumes();
  ui.show('race');
}

function quit(): void {
  race = null;
  paused = false;
  input.enabled = false;
  setEngine(false);
  stopMusic();
  setBusy(false);
  ui.show('tracks');
}

function handleEvents(r: Race): void {
  for (const e of r.drainEvents()) {
    if (e.type === 'count') {
      ui.big(String(e.value));
      play('count');
      continue;
    }
    if (e.type === 'go') {
      ui.big('JÁ!');
      play('go');
      buzz(60);
      startMusic();
      continue;
    }
    if (e.type === 'item') stage.itemBurst(e.kart);
    if (e.type === 'nitro' || e.type === 'pad') stage.boostBurst(e.kart);
    if (e.kart !== r.player) continue;
    switch (e.type) {
      case 'star': stage.starBurst(e.kart); play('star'); buzz(15); break;
      case 'box': stage.itemBurst(e.kart); play('box'); buzz(25); break;
      case 'nitro': play('nitro'); buzz([30, 30, 60]); break;
      case 'pad': play('pad'); buzz(30); break;
      case 'item': play(e.item); buzz(30); break;
      case 'bump': stage.bumpBurst(e.kart); play('bump'); buzz(35); break;
      case 'touch':
        if (performance.now() - touchedAt > 450) {
          stage.bumpBurst(e.kart);
          play('bump');
          touchedAt = performance.now();
        }
        break;
      case 'lap':
        ui.big(e.kart.lap === r.laps ? 'ÚLTIMA VOLTA!' : `VOLTA ${e.kart.lap}`);
        play('lap');
        if (e.kart.lap === r.laps) startMusic(true);
        break;
      case 'finish':
        ui.big('CHEGADA!');
        play('finish');
        stopMusic();
        input.enabled = false;
        resultAt = r.time + 2.6;
        break;
    }
  }
}

const notice = document.getElementById('loading')!;
const canvas = document.getElementById('game') as HTMLCanvasElement;
const stage = new Stage(canvas);
let accumulator = 0;
let previous = performance.now();

/** Avança e desenha um quadro. Fica exposto em `window.__kart` para os testes no navegador. */
function frame(elapsed: number): void {
  if (race) {
    if (!paused) {
      accumulator += elapsed;
      while (accumulator >= STEP) {
        stage.capture(race);
        race.step(STEP, { steer: input.steer, throttle: 1, brake: input.brake });
        accumulator -= STEP;
      }
      handleEvents(race);
      const p = race.player;
      setEngine(true, p.finished ? p.speed * 0.6 : p.speed, p.boosting);
      const ready = p.nitro >= 1 && p.nitroTime <= 0;
      if (ready && !wasReady) play('ready');
      wasReady = ready;
      if (p.finished && Math.random() < elapsed * 5) stage.confetti(p);
      ui.update(race);
      if (resultAt && race.time > resultAt) {
        resultAt = 0;
        stage.sideStep = true;
        ui.result(race, grid);
        setBusy(false);
      }
      stage.renderRace(race, accumulator / STEP, elapsed);
    }
  } else if (ui.screen === 'drivers' || ui.screen === 'settings') {
    stage.renderPreview(driver, ui.previewArea(), elapsed);
  }
}

let running = true;
function loop(now: number): void {
  if (running) requestAnimationFrame(loop);
  const ms = now - previous;
  previous = now;
  frame(Math.min(MAX_FRAME, ms / 1000));
  if (race && !paused && race.started) stage.adapt(ms);
}

addEventListener('resize', () => {
  stage.resize();
  if (race && paused) stage.renderRace(race, 1, 0);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
  suspendAudio(document.hidden);
});
document.addEventListener('contextmenu', (e) => e.preventDefault());

applySettings();
// o letreiro da pista é desenhado com a fonte do jogo, então ela precisa ter chegado, assim como os pilotos
void Promise.allSettled([document.fonts.load('40px "Lilita One"'), loadPilots(DRIVERS.flatMap((d) => d.sheet ?? []))]).then((r) => {
  for (const x of r) if (x.status === 'rejected') console.error(x.reason);
  stage.loadTrack(track);
  stage.warmUp();
  loading = false;
  notice.hidden = true;
  previous = performance.now();
  requestAnimationFrame(loop);
  Object.assign(window, { __kart: { ready: true, frame, stage, input, start, ui, stop: () => (running = false), race: () => race } });
});
setupPWA();
setupFullscreen();
