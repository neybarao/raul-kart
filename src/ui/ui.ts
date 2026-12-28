// Telas e HUD em HTML, por cima da cena 3D.
import { DRIVERS, type Driver } from '../data/drivers';
import { TRACKS, type TrackEntry } from '../data/tracks';
import type { Race } from '../game/race';
import type { Track } from '../game/track';
import { NITRO } from '../game/config';
import { save, settings, type Settings } from '../settings';
import { icons } from './icons';

export type Screen = 'drivers' | 'tracks' | 'race' | 'pause' | 'confirm' | 'settings' | 'result';

export interface UiEvents {
  tap(): void;
  driver(d: Driver): void;
  track(t: TrackEntry): void;
  start(): void;
  resume(): void;
  pause(): void;
  restart(): void;
  quit(): void;
  nitro(): void;
  item(): void;
  settings(): void;
}

const V = `?v=${__BUILD_ID__}`;
const face = (id: string) => `url("./thumbs/piloto-${id}.webp${V}")`;

const TOGGLES: [keyof Settings, string][] = [
  ['music', 'Música'], ['sound', 'Sons'], ['vibration', 'Vibração'], ['assist', 'Ajuda na direção'], ['reducedMotion', 'Menos movimento'],
];

const html = /* html */ `
<section id="drivers" class="pick">
  <header><h1>Escolha seu piloto</h1><button class="plate square" data-do="settings" aria-label="Ajustes">${icons.gear}</button></header>
  <div class="cards" role="radiogroup" aria-label="Pilotos">
    ${DRIVERS.map((d) => `<button class="card plate" role="radio" data-driver="${d.id}"><span class="pic" style='background-image:${face(d.id)}'></span><span class="name">${d.name}</span><span class="tick">${icons.check}</span></button>`).join('')}
  </div>
  <div class="preview"><div class="who plate"></div></div>
  <footer><button class="cta" data-do="tracks">Continuar ${icons.next}</button></footer>
</section>
<section id="tracks" class="pick" hidden>
  <header><button class="plate square" data-do="drivers" aria-label="Voltar">${icons.back}</button><h1>Escolha a pista</h1></header>
  <div class="cards" role="radiogroup" aria-label="Pistas">
    ${TRACKS.map((t) => `<button class="card plate" role="radio" aria-checked="false" data-track="${t.id}" ${t.data ? '' : 'disabled'}><span class="pic" style='background-image:url("./thumbs/mundo-${t.id}.webp${V}")'></span><span class="name">${t.name}</span>${t.data ? `<span class="tick">${icons.check}</span>` : '<span class="soon">Em breve</span>'}</button>`).join('')}
  </div>
  <footer><button class="cta" data-do="start">${icons.flag} Correr!</button></footer>
</section>
<section id="hud" hidden>
  <div class="lines"></div>
  <div class="tl">
    <div class="pos plate" aria-label="Posição"></div>
    <div class="stars plate">${icons.star}<b>0</b></div>
    <div class="lap plate"></div>
  </div>
  <div class="tr"><svg class="map" aria-hidden="true"></svg><button class="plate square" data-do="pause" aria-label="Pausar">${icons.pause}</button></div>
  <div class="steer"><div class="round" role="button" aria-label="Esquerda">${icons.left}</div><div class="round" role="button" aria-label="Direita">${icons.right}</div></div>
  <div class="br">
    <button class="round item" disabled><span class="ic">${icons.gift}</span>ITEM</button>
    <button class="round nitro"><svg class="ring" viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="none" stroke="#fff4db" stroke-width="7"/><circle class="fill" cx="50" cy="50" r="46" fill="none" stroke="#ffc928" stroke-width="7" stroke-linecap="round" pathLength="100" stroke-dasharray="0 200"/></svg><span class="ic">${icons.rocket}</span>NITRO<span class="state"></span></button>
  </div>
  <div class="hint plate keys"><kbd>←</kbd> <kbd>→</kbd> dirigir &nbsp; <kbd>Espaço</kbd> nitro &nbsp; <kbd>X</kbd> item &nbsp; <kbd>P</kbd> pausa</div>
  <div class="big" role="status"></div>
</section>
<section id="pause" class="veil" hidden><div class="panel plate"><h2>Pausa</h2>
  <button class="cta" data-do="resume">Continuar</button>
  <div class="row"><button class="cta light" data-do="ask-restart">Reiniciar</button><button class="cta light" data-do="ask-quit">Sair</button></div>
  <div class="toggles"></div></div></section>
<section id="settings" class="veil" hidden><div class="panel plate"><h2>Ajustes</h2><div class="toggles"></div><button class="cta" data-do="drivers">Pronto</button></div></section>
<section id="confirm" class="veil" hidden><div class="panel plate"><h2></h2><p>A corrida de agora vai recomeçar do zero.</p>
  <div class="row"><button class="cta light" data-do="back-pause">Não</button><button class="cta" data-do="yes">Sim</button></div></div></section>
<section id="result" class="veil" hidden><div class="panel plate"><h2></h2><div class="place"></div><div class="got">${icons.star}<span></span></div><ol></ol>
  <div class="row"><button class="cta light" data-do="tracks-again">Trocar pista</button><button class="cta" data-do="again">De novo!</button></div></div></section>`;

export class Ui {
  readonly root = document.getElementById('ui')!;
  screen: Screen = 'drivers';
  private dots: SVGElement[] = [];
  private asking: 'restart' | 'quit' = 'restart';
  private last: Record<string, string | number | boolean> = {};
  private bigTimer = 0;

  constructor(private readonly on: UiEvents) {
    this.root.innerHTML = html;
    for (const box of this.root.querySelectorAll('.toggles')) {
      box.innerHTML = TOGGLES.map(([k, label]) => `<button class="toggle" role="switch" data-set="${k}">${label}<i></i></button>`).join('');
    }
    this.root.addEventListener('click', (e) => this.click(e));
    // nitro e item respondem ao encostar, sem esperar o dedo sair
    const press = (sel: string, fn: () => void) =>
      this.$(sel).addEventListener('pointerdown', (e) => {
        e.preventDefault();
        fn();
      });
    press('.nitro', () => on.nitro());
    press('.item', () => on.item());
    this.syncSettings();
    this.chooseDriver(settings.driver);
    this.chooseTrack(settings.track);
  }

  $<T extends Element = HTMLElement>(sel: string): T {
    return this.root.querySelector(sel) as unknown as T;
  }

  private click(e: Event): void {
    const el = (e.target as Element).closest('button');
    if (!el || el.disabled) return;
    if (el.dataset.driver) {
      this.on.tap();
      this.chooseDriver(el.dataset.driver);
    } else if (el.dataset.track) {
      this.on.tap();
      this.chooseTrack(el.dataset.track);
    } else if (el.dataset.set) {
      const k = el.dataset.set as 'music';
      settings[k] = !settings[k];
      save();
      this.syncSettings();
      this.on.settings();
      this.on.tap();
    } else if (el.dataset.do) {
      this.on.tap();
      this.act(el.dataset.do);
    }
  }

  private act(what: string): void {
    switch (what) {
      case 'settings': case 'tracks': case 'drivers': return this.show(what);
      case 'start': return this.on.start();
      case 'pause': return this.on.pause();
      case 'resume': return this.on.resume();
      case 'back-pause': return this.show('pause');
      case 'again': return this.on.restart();
      case 'tracks-again': return this.on.quit();
      case 'yes': return this.asking === 'restart' ? this.on.restart() : this.on.quit();
      case 'ask-restart': case 'ask-quit': {
        this.asking = what === 'ask-restart' ? 'restart' : 'quit';
        this.$('#confirm h2').textContent = this.asking === 'restart' ? 'Reiniciar a corrida?' : 'Sair da corrida?';
        this.$('#confirm p').textContent = this.asking === 'restart' ? 'Ela volta para a largada.' : 'Você volta para a escolha de pista.';
        return this.show('confirm');
      }
    }
  }

  show(s: Screen): void {
    this.screen = s;
    const racing = s === 'race' || s === 'pause' || s === 'confirm' || s === 'result';
    this.$('#drivers').hidden = s !== 'drivers' && s !== 'settings';
    this.$('#tracks').hidden = s !== 'tracks';
    this.$('#hud').hidden = !racing || s === 'result';
    for (const id of ['pause', 'confirm', 'settings', 'result']) this.$(`#${id}`).hidden = s !== id;
    if (s !== 'race' && s !== 'drivers') this.$<HTMLButtonElement>(`#${s} .cta:not(.light)`)?.focus({ preventScroll: true });
    else (document.activeElement as HTMLElement | null)?.blur();
  }

  syncSettings(): void {
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-set]')) b.setAttribute('aria-checked', String(settings[b.dataset.set as keyof Settings]));
    document.body.classList.toggle('calm', settings.reducedMotion);
  }

  private chooseDriver(id: string): void {
    const d = DRIVERS.find((x) => x.id === id) ?? DRIVERS[0];
    for (const c of this.root.querySelectorAll<HTMLElement>('[data-driver]')) c.setAttribute('aria-checked', String(c.dataset.driver === d.id));
    this.$('#drivers .who').textContent = d.name;
    settings.driver = d.id;
    save();
    this.on.driver(d);
  }

  private chooseTrack(id: string): void {
    const t = TRACKS.find((x) => x.id === id && x.data) ?? TRACKS[0];
    for (const c of this.root.querySelectorAll<HTMLElement>('[data-track]')) c.setAttribute('aria-checked', String(c.dataset.track === t.id));
    settings.track = t.id;
    save();
    this.on.track(t);
  }

  /** Espaço livre para a vitrine 3D na tela de pilotos. */
  previewArea(): DOMRect {
    return this.$('#drivers .preview').getBoundingClientRect();
  }

  // ---------- HUD ----------

  setupRace(track: Track, drivers: Driver[]): void {
    const c = track.data.centerline;
    let d = '';
    let [x0, z0, x1, z1] = [1e9, 1e9, -1e9, -1e9];
    for (let i = 0; i < c.length; i += 8) {
      d += `${d ? 'L' : 'M'}${c[i].toFixed(1)} ${c[i + 1].toFixed(1)}`;
      x0 = Math.min(x0, c[i]);
      x1 = Math.max(x1, c[i]);
      z0 = Math.min(z0, c[i + 1]);
      z1 = Math.max(z1, c[i + 1]);
    }
    const a = track.at(0, -9);
    const b = track.at(0, 9);
    const map = this.$('.map');
    map.setAttribute('viewBox', `${x0 - 14} ${z0 - 14} ${x1 - x0 + 28} ${z1 - z0 + 28}`);
    map.innerHTML = `<path d="${d}Z" fill="none" stroke="#152b57" stroke-width="17" stroke-linejoin="round"/><path d="${d}Z" fill="none" stroke="#fff4db" stroke-width="11" stroke-linejoin="round"/><path d="M${a.x} ${a.z}L${b.x} ${b.z}" stroke="#ef363b" stroke-width="5"/>${[...drivers].map((x, i) => [x, i] as const).reverse().map(([x, i]) => `<circle data-i="${i}" r="${i ? 6 : 10}" fill="${x.kart.main}" stroke="${i ? '#152b57' : '#fff'}" stroke-width="${i ? 1.8 : 4}"/>`).join('')}`;
    this.dots = drivers.map((_, i) => map.querySelector(`[data-i="${i}"]`)!);
    this.last = {};
    this.$('.big').innerHTML = '';
    this.$('.hint').hidden = false;
  }

  private set(key: string, value: string | number | boolean, fn: () => void): void {
    if (this.last[key] === value) return;
    this.last[key] = value;
    fn();
  }

  update(race: Race): void {
    const p = race.player;
    const pos = race.position(p);
    const n = race.karts.length;
    this.set('pos', race.started ? pos : 0, () => (this.$('.pos').innerHTML = race.started ? `${pos}<sup>º</sup><small> / ${n}</small>` : `–<small> / ${n}</small>`));
    this.set('lap', Math.max(1, p.lap), () => (this.$('.lap').textContent = `VOLTA ${Math.max(1, p.lap)}/${race.laps}`));
    this.set('stars', p.stars, () => {
      this.$('.stars b').textContent = String(p.stars).padStart(2, '0');
      if (p.stars) this.replay('.stars', 'pop');
    });
    this.set('item', p.item ?? '', () => {
      const b = this.$<HTMLButtonElement>('.item');
      b.disabled = !p.item;
      b.querySelector('.ic')!.innerHTML = p.item ? icons[p.item] : icons.gift;
      b.setAttribute('aria-label', p.item ? `Usar ${p.item}` : 'Sem item');
      if (p.item) this.replay('.item', 'pop');
    });
    const active = p.nitroTime > 0;
    const level = active ? p.nitroTime / NITRO.duration : p.nitro;
    const ready = !active && level >= 1;
    this.set('nitro', Math.round(level * 100), () => this.$('.nitro .fill').setAttribute('stroke-dasharray', `${level > 0.01 ? level * 100 : 0} 200`));
    this.set('nitroState', active ? 'a' : ready ? 'r' : 'c', () => {
      const b = this.$('.nitro');
      b.classList.toggle('ready', ready);
      b.classList.toggle('active', active);
      this.$('.nitro .state').textContent = active ? 'ATIVO!' : ready ? 'PRONTO!' : '';
    });
    this.set('lines', p.boosting, () => this.$('.lines').classList.toggle('on', p.boosting));
    if (race.time > 6) this.set('hint', false, () => (this.$('.hint').hidden = true));
    race.karts.forEach((k, i) => this.dots[i].setAttribute('transform', `translate(${k.x.toFixed(1)} ${k.z.toFixed(1)})`));
  }

  private replay(sel: string, cls: string): void {
    const el = this.$(sel);
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  big(text: string): void {
    const el = this.$('.big');
    el.classList.toggle('word', text.length > 3);
    el.innerHTML = `<span>${text}</span>`;
    clearTimeout(this.bigTimer);
    this.bigTimer = window.setTimeout(() => (el.innerHTML = ''), 950);
  }

  result(race: Race, drivers: Driver[]): void {
    const rank = race.ranking();
    const pos = rank.indexOf(race.player) + 1;
    this.$('#result h2').textContent = pos === 1 ? 'Você venceu!' : pos <= 3 ? 'Subiu no pódio!' : 'Que corrida legal!';
    this.$('#result .place').textContent = `${pos}º lugar`;
    const s = race.player.stars;
    this.$('#result .got span').textContent = `${s} ${s === 1 ? 'estrela' : 'estrelas'}`;
    this.$('#result ol').innerHTML = rank.map((k, i) => `<li class="${k === race.player ? 'me' : ''}" aria-label="${i + 1}º ${drivers[k.index].name}"><div style='background-image:${face(drivers[k.index].id)}'></div>${i + 1}º</li>`).join('');
    this.show('result');
  }
}
