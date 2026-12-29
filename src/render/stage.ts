// Palco 3D: renderizador, luz, câmera, karts e efeitos. Lê o estado da corrida, nunca o altera.
import * as THREE from 'three';
import type { Driver } from '../data/drivers';
import { DRIVE } from '../game/config';
import type { Kart } from '../game/kart';
import type { Race } from '../game/race';
import type { Track } from '../game/track';
import { createDriver, poseArms, type DriverModel } from './driverModel';
import { starPilot } from './pilotModel';
import { createBubble, createFlames, flameTime, glowTexture, Particles, Pickups } from './effects';
import { createKart, type KartModel } from './kartModel';
import { Mood } from './mood';
import { keepSharp, Post } from './post';
import { FarShadow, installFarShadow } from './shadows';
import { bakeSky, createSky, installColorGrade, SUN } from './sky';
import { Builder, mat, toyMaterial } from './toy';
import { box } from './props';
import { createAquario } from './aquario';
import { createBosque } from './bosque';
import { createCachoeiras } from './cachoeiras';
import { createNeve } from './neve';
import { createPraia } from './praia';
import { createReino } from './reino';
import { smooth, type World } from './scenery';
import { createToscana } from './toscana';
import { createVila } from './vila';
import { REFLECTED } from './water';

/** Construtor do cenário de cada pista, pelo id dela. */
const WORLDS: Record<string, (track: Track, quality: 'high' | 'low') => World> = {
  '01': createVila,
  '02': createPraia,
  '03': createBosque,
  '04': createCachoeiras,
  '05': createReino,
  '06': createAquario,
  '07': createNeve,
  '08': createToscana,
};

/** metade do lado do quadrado coberto pela sombra em tempo real */
const NEAR_SHADOW = 28;
const HAZE = { color: '#a9d8f5', near: 90, far: 430 };

export const KART_SCALE = 1.25;

interface Actor {
  kart: KartModel;
  driver: DriverModel;
  flames: THREE.Group;
  bubble: THREE.Mesh;
  blob: THREE.Mesh;
  root: THREE.Group;
  /** estado do passo anterior, para interpolar */
  px: number; pz: number; py: number; ph: number;
  spin: number;
  lastSpeed: number;
  pitch: number;
  roll: number;
  squash: number;
  happy: number;
  mood: Mood;
  /** colocação no quadro anterior */
  place: number;
}

/** o material de brinquedo dos karts é uma cópia: o do cenário precisa borrar */
const SHARED = new Map<THREE.Material, THREE.Material>([[toyMaterial(), toyMaterial('kart')]]);

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const turn = (a: number, b: number, t: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
const C = (hex: string) => new THREE.Color(hex);
const GOLD = [C('#ffd23f'), C('#fff3c4'), C('#ffad1f')];
const PARTY = ['#ef363b', '#ffc928', '#2f8fea', '#46b84c', '#b06be0', '#ff8fb4'].map(C);
const DUST = [C('#d9c7a2'), C('#b9d08a')];
const BLUE = [C('#9ae8ff'), C('#ffffff'), C('#3aa8ff')];

const blobGeo = new THREE.PlaneGeometry(3.1, 4.3).rotateX(-Math.PI / 2);
let proxyGeo: THREE.BufferGeometry | null = null;
const proxyMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

function createShadowProxy(): THREE.Mesh {
  if (!proxyGeo) {
    const b = new Builder();
    b.add(new THREE.BoxGeometry(0.9, 0.3, 2.3), '#000', 1, mat(0, 0.42, 0));
    b.add(new THREE.BoxGeometry(0.66, 0.7, 0.3), '#000', 1, mat(0, 0.86, -0.66));
    b.add(new THREE.SphereGeometry(0.36, 10, 8), '#000', 1, mat(0, 1.45, -0.26));
    b.add(new THREE.CapsuleGeometry(0.17, 0.3, 3, 8), '#000', 1, mat(0, 0.85, -0.26));
    b.add(new THREE.TorusGeometry(0.19, 0.03, 5, 14), '#000', 1, mat(0, 0.99, 0.33, 0.86, 0, 0));
    for (const z of [0.74, -0.8]) for (const s of [-1, 1]) b.add(new THREE.CylinderGeometry(0.36, 0.36, 0.27, 12).rotateZ(Math.PI / 2), '#000', 1, mat(s * 0.62, 0.36, z));
    proxyGeo = b.build();
  }
  const m = new THREE.Mesh(proxyGeo, proxyMat);
  m.castShadow = true;
  return m;
}

function release(world: World): void {
  const shared = toyMaterial();
  const free = (o: THREE.Object3D) => {
    if (!(o instanceof THREE.Mesh || o instanceof THREE.Points)) return;
    o.geometry.dispose();
    if (o instanceof THREE.InstancedMesh) o.dispose();
    const m = o.material as THREE.Material & { map?: THREE.Texture | null };
    if (m === shared) return;
    m.map?.dispose();
    // texturas usadas só dentro do shader
    (m.userData.textures as THREE.Texture[] | undefined)?.forEach((t) => t.dispose());
    m.dispose();
  };
  world.group.traverse(free);
  world.sky?.dome.traverse(free);
  world.sky?.env.traverse(free);
  world.dispose?.();
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(58, 1, 0.1, 900);
  readonly particles = new Particles();
  reducedMotion = false;
  /** com o painel de resultado aberto, o kart vai para o lado livre da tela */
  sideStep = false;
  private readonly scene = new THREE.Scene();
  private readonly garage = new THREE.Scene();
  private readonly sun = new THREE.DirectionalLight('#fff0d6', 3.1);
  /** céu, luz ambiente e sol de quem não tem os próprios */
  private readonly far: FarShadow;
  private readonly post: Post;
  private drawn = { calls: 0, triangles: 0 };
  private readonly noon: { dome: THREE.Object3D; env: THREE.Texture | null; light: THREE.Vector3 };
  private ownEnv: THREE.WebGLRenderTarget | null = null;
  private readonly lowEnd: boolean;
  private world: World | null = null;
  private dust = DUST;
  private worldId = '';
  private pickups: Pickups | null = null;
  private actors: Actor[] = [];
  private readonly models = new Map<string, { kart: KartModel; driver: DriverModel }>();
  private preview: { id: string; node: THREE.Group; driver: DriverModel; since: number; mood: Mood } | null = null;
  private camYaw = 0;
  private camKick = 0;
  private rush = 0;
  private shift = 0;
  private time = 0;
  private ratio: number;
  private readonly maxRatio: number;
  private slow = 0;
  private samples = 0;
  private readonly tmp = new THREE.Vector3();
  private readonly look = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement) {
    installColorGrade();
    installFarShadow();
    const touch = matchMedia('(pointer: coarse)').matches;
    this.lowEnd = touch && (navigator.hardwareConcurrency ?? 4) <= 4;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'high-performance' });
    this.maxRatio = Math.min(devicePixelRatio || 1, touch ? (this.lowEnd ? 1.5 : 2) : 2);
    this.ratio = this.maxRatio;
    this.renderer.toneMapping = THREE.CustomToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    const sky = createSky(this.renderer, this.scene);
    sky.traverse((o) => o.layers.enable(REFLECTED));
    this.sun.layers.enable(REFLECTED);
    this.scene.add(sky);
    this.noon = { dome: sky, env: this.scene.environment, light: SUN.clone() };
    this.scene.environmentIntensity = 0.78;
    this.scene.fog = new THREE.Fog(HAZE.color, HAZE.near, HAZE.far);
    this.setupSun(this.sun, this.lowEnd ? 1024 : 2048, NEAR_SHADOW);
    this.far = new FarShadow(this.lowEnd ? 1024 : 2048);
    // a ordem importa: a luz da sombra de longe vem depois do sol
    this.scene.add(this.sun, this.sun.target, this.far.light, this.far.light.target, this.particles.points);
    // o iPhone pode informar poucos núcleos mesmo sendo rápido: começa com a oclusão, e `adapt` a desliga se precisar
    const apple = /iPhone|iPad|Macintosh/.test(navigator.userAgent);
    this.post = new Post(this.renderer, !this.lowEnd || apple);
    this.setupGarage();
    this.resize();
  }

  private setupSun(l: THREE.DirectionalLight, size: number, reach: number): void {
    l.castShadow = true;
    l.shadow.mapSize.set(size, size);
    Object.assign(l.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 160 });
    l.shadow.normalBias = 0.05;
    l.shadow.bias = -0.0004;
    l.shadow.radius = 3;
  }

  private setupGarage(): void {
    const g = this.garage;
    g.environment = this.scene.environment;
    g.environmentIntensity = 0.85;
    const l = new THREE.DirectionalLight('#fff0d6', 2.9);
    l.position.set(-3.5, 9, 7);
    this.setupSun(l, 1024, 4.5);
    g.add(l);
    // pódio: base de zebra e tampo claro
    const b = new Builder();
    b.add(new THREE.CylinderGeometry(2.35, 2.45, 0.3, 48), '#ffc928', 0.4, mat(0, -0.17, 0));
    b.add(new THREE.CylinderGeometry(2.2, 2.2, 0.1, 48), '#fff1d6', 0.5, mat(0, -0.03, 0));
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      b.add(box(0.68, 0.42, 0.24, 0.08), i % 2 ? '#fff1d6' : '#e2322f', 0.42, mat(Math.sin(a) * 2.52, -0.42, Math.cos(a) * 2.52, 0, a, 0));
    }
    const podium = b.mesh();
    g.add(podium);
  }

  hasTrack(track: Track): boolean {
    return this.worldId === track.data.id;
  }

  /** Monta o cenário da pista e joga fora o anterior: só um mundo fica na memória. */
  loadTrack(track: Track): void {
    if (this.hasTrack(track)) return;
    if (this.world) {
      this.scene.remove(this.world.group);
      if (this.world.sky) this.scene.remove(this.world.sky.dome);
      release(this.world);
    }
    this.world = WORLDS[track.data.id](track, this.lowEnd ? 'low' : 'high');
    this.worldId = track.data.id;
    this.dust = this.world.dust?.map(C) ?? DUST;
    this.scene.add(this.world.group);
    const { color, near, far } = this.world.haze ?? HAZE;
    const fog = this.scene.fog as THREE.Fog;
    fog.color.set(color);
    fog.near = near;
    fog.far = far;
    this.applySky(this.world.sky);
    this.far.bake(this.renderer, this.scene, this.world.group, track, [...this.actors.map((a) => a.root), ...(this.pickups ? [this.pickups.group] : [])]);
  }

  /** Troca céu, luz ambiente e sol pelos da pista, ou volta aos de sempre. */
  private applySky(look: World['sky']): void {
    this.ownEnv?.dispose();
    this.ownEnv = look ? bakeSky(this.renderer, look.env) : null;
    this.scene.environment = this.ownEnv?.texture ?? this.noon.env;
    this.scene.environmentIntensity = look?.ambient ?? 0.78;
    this.noon.dome.visible = !look;
    if (look) this.scene.add(look.dome);
    SUN.copy(look?.light ?? this.noon.light);
    this.sun.color.set(look?.color ?? '#fff0d6');
    this.sun.intensity = look?.intensity ?? 3.1;
  }

  private model(d: Driver): { kart: KartModel; driver: DriverModel } {
    let m = this.models.get(d.id);
    if (!m) {
      m = { kart: createKart(d), driver: createDriver(d) };
      m.kart.body.add(m.driver.root);
      keepSharp(m.kart.root, SHARED);
      this.models.set(d.id, m);
    }
    return m;
  }

  /** Tira chamas, bolha e silhueta que sobraram da corrida anterior. */
  private strip(kart: KartModel): void {
    for (const c of [...kart.root.children]) if (c !== kart.body && !kart.wheels.includes(c as THREE.Mesh)) kart.root.remove(c);
  }

  /** Monta os karts da corrida. `drivers[i]` dirige `race.karts[i]`. */
  setRace(race: Race, drivers: Driver[]): void {
    for (const a of this.actors) this.scene.remove(a.root);
    if (this.pickups) {
      this.scene.remove(this.pickups.group);
      this.pickups.dispose();
    }
    if (this.preview) this.garage.remove(this.preview.node);
    this.preview = null;
    if (drivers[0].sheet) starPilot(drivers[0].sheet);
    const blobMat = new THREE.MeshBasicMaterial({ map: glowTexture(), color: '#101828', transparent: true, opacity: 0.62, depthWrite: false });
    this.actors = race.karts.map((k, i) => {
      const { kart, driver } = this.model(drivers[i]);
      const root = new THREE.Group();
      this.strip(kart);
      kart.root.scale.setScalar(KART_SCALE);
      kart.root.rotation.set(0, 0, 0);
      kart.root.position.set(0, 0, 0);
      // os rivais fazem sombra com uma silhueta simples: metade dos triângulos do quadro iria só nisso
      kart.root.traverse((o) => (o.castShadow = i === 0));
      if (i) kart.root.add(createShadowProxy());
      const flames = createFlames();
      const bubble = createBubble();
      kart.root.add(flames, bubble);
      const blob = new THREE.Mesh(blobGeo, blobMat);
      blob.position.y = 0.1;
      root.add(kart.root, blob);
      this.scene.add(root);
      return { kart, driver, flames, bubble, blob, root, px: k.x, pz: k.z, py: 0, ph: k.heading, spin: 0, lastSpeed: 0, pitch: 0, roll: 0, squash: 0, happy: 0, mood: new Mood(), place: 0 };
    });
    this.pickups = new Pickups(race.pickups);
    this.scene.add(this.pickups.group);
    this.camYaw = race.player.heading;
    this.camKick = 0;
    this.shift = 0;
    this.sideStep = false;
  }

  /** Guarda o estado antes de cada passo da física. */
  capture(race: Race): void {
    race.karts.forEach((k, i) => {
      const a = this.actors[i];
      a.px = k.x;
      a.pz = k.z;
      a.py = k.y;
      a.ph = k.heading;
    });
  }

  starBurst(k: Kart): void {
    this.particles.burst(this.tmp.set(k.x, 1.2, k.z), GOLD, 16, 5, 0.3, 0.6, 7);
    this.cheer(k, 0.7);
  }

  itemBurst(k: Kart): void {
    this.particles.burst(this.tmp.set(k.x, 1.2, k.z), PARTY, 20, 5.5, 0.28, 0.7, 7);
    this.cheer(k, 1);
  }

  boostBurst(k: Kart): void {
    this.particles.burst(this.tmp.set(k.x - Math.sin(k.heading) * 1.5, 0.6, k.z - Math.cos(k.heading) * 1.5), BLUE, 16, 5, 0.34, 0.5, 2);
    this.cheer(k, 1.5);
  }

  bumpBurst(k: Kart): void {
    const t = this.tmp.set(k.x + Math.sign(k.lat) * -Math.cos(k.heading), 0.7, k.z + Math.sign(k.lat) * Math.sin(k.heading));
    this.particles.burst(t, GOLD, 8, 3.4, 0.24, 0.4, 5);
    this.actors[k.index].squash = 1;
    this.actors[k.index].mood.startle();
  }

  confetti(k: Kart): void {
    const p = this.tmp;
    for (let i = 0; i < 3; i++) {
      p.set(k.x + (Math.random() - 0.5) * 7, 4.5 + Math.random() * 2, k.z + (Math.random() - 0.5) * 7);
      this.particles.burst(p, PARTY, 5, 2.6, 0.26, 2.2, 3);
    }
  }

  cheer(k: Kart, seconds: number): void {
    const a = this.actors[k.index];
    if (a) a.happy = Math.max(a.happy, seconds);
  }

  renderRace(race: Race, alpha: number, dt: number): void {
    this.time += dt;
    flameTime.value = this.time;
    race.ranking().forEach((k, place) => {
      const a = this.actors[k.index];
      if (race.time > 6 && place > a.place && !k.finished) a.mood.overtaken();
      a.place = place;
    });
    race.karts.forEach((k, i) => this.poseActor(this.actors[i], k, alpha, dt, race));
    this.pickups?.update(this.time, dt);
    this.particles.update(dt);
    this.moveCamera(race, dt);
    this.world?.update(this.time, this.camera.position);
    this.shift = lerp(this.shift, this.sideStep ? 1 : 0, Math.min(1, dt * 4));
    if (this.shift > 0.01) {
      const wide = innerWidth > innerHeight;
      this.camera.setViewOffset(innerWidth, innerHeight, wide ? innerWidth * 0.23 * this.shift : 0, wide ? 0 : innerHeight * 0.2 * this.shift, innerWidth, innerHeight);
    }
    this.world?.reflect?.(this.renderer, this.scene, this.camera);
    const boost = this.camKick;
    const shutter = this.reducedMotion || !race.started || race.player.finished ? 0 : (0.018 + 0.010 * boost) * smooth(4, 14, race.player.speed);
    this.drawn = this.post.race(this.scene, this.camera, dt, shutter);
    this.camera.clearViewOffset();
  }

  private poseActor(a: Actor, k: Kart, alpha: number, dt: number, race: Race): void {
    const x = lerp(a.px, k.x, alpha);
    const z = lerp(a.pz, k.z, alpha);
    const y = lerp(a.py, k.y, alpha);
    const h = turn(a.ph, k.heading, alpha);
    a.root.position.set(x, 0, z);
    a.root.rotation.y = h;
    // zebra alta: o kart sobe nela em vez de atravessar
    const over = Math.abs(k.lat);
    const climb = (this.world?.curb ?? 0) * smooth(5.0, 5.9, over) * smooth(8.2, 7.2, over);
    a.kart.root.position.y = 0.06 + Math.max(y, climb);
    a.blob.scale.setScalar(1 - Math.min(0.5, y * 0.2));

    const ease = Math.min(1, dt * 8);
    const accel = dt > 0 ? (k.speed - a.lastSpeed) / Math.max(dt, 0.008) : 0;
    a.lastSpeed = k.speed;
    a.pitch = lerp(a.pitch, THREE.MathUtils.clamp(-accel * 0.0045, -0.08, 0.09), ease * 0.6);
    a.roll = lerp(a.roll, -k.steer * Math.min(1, k.speed / 10) * 0.075, ease);
    a.squash = Math.max(0, a.squash - dt * 3);
    const motion = this.reducedMotion ? 0.25 : 1;
    const shake = (k.onGrass ? 0.028 : 0.006) * Math.min(1, k.speed / 8) * motion;
    const idle = race.started ? 0 : 0.008 * motion;
    a.kart.body.position.y = Math.sin(this.time * 31 + k.index) * shake + Math.sin(this.time * 24 + k.index * 2) * idle;
    a.kart.body.rotation.set(a.pitch - THREE.MathUtils.clamp(k.vy * 0.035, -0.2, 0.25), 0, a.roll);
    // esbarrão: a carroceria amassa como borracha e volta
    const q = Math.sin(a.squash * Math.PI * 2) * a.squash * 0.09 * motion;
    a.kart.body.scale.set(1 + q, 1 - q, 1 + q);

    a.spin += (k.speed * dt) / (0.31 * KART_SCALE);
    a.kart.wheels.forEach((w, i) => w.rotation.set(a.spin, i < 2 ? -k.steer * 0.42 : 0, 0, 'YXZ'));
    // o volante gira no próprio plano; visto pelo piloto, direita = sentido horário
    const wheelTurn = k.steer * 0.7;
    a.kart.steering.rotation.z = wheelTurn;

    a.happy = Math.max(0, a.happy - dt);
    const joy = a.happy > 0 || k.boosting || k.finished;
    const m = a.mood;
    m.update(dt, { steer: k.steer, joy, flying: k.y > 0.35, countdown: -race.time, finished: k.finished });
    a.driver.setFace(m.face);
    a.driver.setEyes(m.lookX, m.lookY, m.blink);
    poseArms(a.driver, wheelTurn, m.cheer, Math.sin(this.time * 9 + k.index));
    a.driver.head.rotation.set(
      m.face === 'sad' ? 0.1 : joy ? -0.08 : 0,
      lerp(a.driver.head.rotation.y, -k.steer * 0.42 + (k.finished ? Math.sin(this.time * 2) * 0.35 : 0), ease),
      lerp(a.driver.head.rotation.z, k.steer * 0.12, ease),
    );

    const on = k.boosting && !(k.finished && k.nitroTime <= 0);
    a.flames.visible = on;
    if (on) {
      const power = k.nitroTime > 0 ? 1.75 : 1;
      for (const f of a.flames.children) f.scale.z = f.userData.length * power * (0.88 + Math.random() * 0.24);
      if (!this.reducedMotion && Math.random() < dt * 40) {
        const c = Math.random() < 0.5 ? GOLD[0] : BLUE[0];
        this.particles.emit(this.tmp.set(x - Math.sin(h) * 2.2 + (Math.random() - 0.5), 0.5 + y, z - Math.cos(h) * 2.2 + (Math.random() - 0.5)), [0, 0.8, 0], c, 0.22, 0.45);
      }
    }
    a.bubble.visible = k.bubbleTime > 0 && (k.bubbleTime > 1.2 || Math.sin(this.time * 22) > -0.2);
    a.bubble.scale.setScalar(1 + Math.sin(this.time * 4) * 0.02);

    if (k.onGrass && k.speed > 5 && Math.random() < dt * 26) {
      this.particles.emit(this.tmp.set(x - Math.sin(h) * 1.2 + (Math.random() - 0.5) * 1.6, 0.25, z - Math.cos(h) * 1.2 + (Math.random() - 0.5) * 1.6), [(Math.random() - 0.5) * 1.5, 1.6, (Math.random() - 0.5) * 1.5], this.dust[Math.random() < 0.5 ? 0 : 1], 0.5, 0.6, 1);
    }
  }

  private moveCamera(race: Race, dt: number): void {
    const k = race.player;
    const a = this.actors[0];
    const portrait = this.camera.aspect < 1;
    const p = a.root.position;
    const h = a.root.rotation.y;
    this.camYaw = turn(this.camYaw, h, 1 - Math.exp(-dt * 6.5));
    let yaw = this.camYaw;
    let dist = portrait ? 7.4 : 5.9;
    let high = portrait ? 4.1 : 3.05;
    let ahead = 4.6;
    if (!race.started) {
      // apresentação: começa de frente para o piloto e gira até as costas dele
      const t = THREE.MathUtils.smoothstep(race.time, -3.6, -0.9);
      yaw += (1 - t) * 2.75;
      dist = lerp(portrait ? 6.6 : 4.6, dist, t);
      high = lerp(1.9, high, t);
      ahead = lerp(0, ahead, t);
    } else if (k.finished) {
      const t = Math.min(1, (race.time - k.finishTime) / 1.6);
      yaw += THREE.MathUtils.smoothstep(t, 0, 1) * 2.6;
      dist = lerp(dist, 5.4, t);
      high = lerp(high, 2.2, t);
      ahead = lerp(ahead, 0, t);
    }
    this.camKick = lerp(this.camKick, k.nitroTime > 0 ? 1 : k.boosting ? 0.6 : 0, Math.min(1, dt * 5));
    // quanto mais rápido, mais aberta a câmera
    this.rush = lerp(this.rush, this.reducedMotion || k.finished ? 0 : smooth(8, DRIVE.maxSpeed, k.speed), Math.min(1, dt * 3));
    const kick = this.reducedMotion ? 0 : this.camKick;
    dist += kick * 0.55;
    this.camera.fov = (portrait ? 66 : 57) + kick * 12 + this.rush * 4;
    this.camera.updateProjectionMatrix();
    this.particles.scale.value = this.renderer.domElement.height / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    const lift = a.kart.root.position.y * 0.45;
    this.camera.position.set(p.x - Math.sin(yaw) * dist, high + lift, p.z - Math.cos(yaw) * dist);
    this.look.set(p.x + Math.sin(yaw) * ahead, 1.25 + lift, p.z + Math.cos(yaw) * ahead);
    this.camera.lookAt(this.look);

    // a sombra acompanha o jogador, em passos do tamanho de um texel para não tremer
    const f = this.sun.shadow.mapSize.x / (NEAR_SHADOW * 2);
    const cx = Math.round((p.x + Math.sin(yaw) * 15) * f) / f;
    const cz = Math.round((p.z + Math.cos(yaw) * 15) * f) / f;
    this.sun.target.position.set(cx, 0, cz);
    this.sun.position.set(cx, 0, cz).addScaledVector(SUN, 75);
  }

  /** Vitrine da tela de pilotos: kart girando no pódio, dentro do retângulo `area` da página. */
  renderPreview(d: Driver, area: DOMRect | null, dt: number): void {
    this.time += dt;
    if (this.preview?.id !== d.id) {
      if (this.preview) this.garage.remove(this.preview.node);
      if (d.sheet) starPilot(d.sheet);
      const { kart, driver } = this.model(d);
      kart.root.scale.setScalar(1.6);
      kart.root.position.set(0, 0.02, 0);
      kart.body.rotation.set(0, 0, 0);
      kart.body.position.y = 0;
      kart.wheels.forEach((w) => w.rotation.set(0, 0, 0));
      kart.steering.rotation.z = 0;
      poseArms(driver, 0);
      this.strip(kart);
      kart.root.traverse((o) => (o.castShadow = true));
      const node = new THREE.Group();
      node.add(kart.root);
      this.garage.add(node);
      this.preview = { id: d.id, node, driver, since: this.time, mood: new Mood() };
    }
    const { node, driver, since, mood } = this.preview;
    const t = this.time - since;
    node.rotation.y = -0.55 + (this.reducedMotion ? 0 : Math.sin(this.time * 0.5) * 0.45);
    const hop = Math.max(0, 1 - t * 2.4);
    node.position.y = this.reducedMotion ? 0 : Math.sin((1 - hop) * Math.PI) * 0.35 * (hop > 0 ? 1 : 0);
    // escolhido, comemora de braços para cima e depois volta para o volante
    mood.update(dt, { steer: 0, joy: false, flying: false, countdown: 0, finished: t < 1.6 });
    driver.setFace(mood.face);
    driver.setEyes(mood.lookX, mood.lookY, mood.blink);
    poseArms(driver, 0, mood.cheer, this.reducedMotion ? 0 : Math.sin(this.time * 9));
    driver.head.rotation.set(0, Math.sin(this.time * 0.9) * 0.18, Math.sin(this.time * 1.3) * 0.05);

    const w = innerWidth;
    const hgt = innerHeight;
    const cam = this.camera;
    cam.fov = 30;
    cam.aspect = w / hgt;
    const r = area && area.width > 10 ? area : new DOMRect(0, 0, w, hgt);
    // distância para o pódio caber no retângulo, e deslocamento para ele cair no centro
    const fit = Math.max(5.7 / (r.width / hgt), 4.5 / (r.height / hgt));
    const dist = fit / 2 / Math.tan((cam.fov * Math.PI) / 360);
    cam.position.set(0, 0.85 + dist * 0.24, dist);
    cam.lookAt(0, 0.85, 0);
    cam.setViewOffset(w, hgt, w / 2 - (r.x + r.width / 2), hgt / 2 - (r.y + r.height / 2), w, hgt);
    this.renderer.setClearColor('#000000', 0);
    this.post.plain(this.garage, cam);
    cam.clearViewOffset();
  }

  resize(): void {
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.post.resize();
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  /** Se o aparelho não acompanha, baixa a resolução aos poucos em vez de deixar o jogo travar. */
  adapt(frameMs: number): void {
    if (frameMs > 250) return;
    this.slow += frameMs;
    if (++this.samples < 50) return;
    const avg = this.slow / this.samples;
    this.slow = this.samples = 0;
    const min = Math.min(0.8, this.maxRatio);
    if (avg > 21 && (this.post.lighten() || this.world?.lighten?.())) return;
    if (avg > 21 && this.ratio > min) this.ratio = Math.max(min, this.ratio * 0.86);
    else if (avg > 30 && this.sun.shadow.mapSize.x > 1024) {
      this.sun.shadow.mapSize.set(1024, 1024);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
      return;
    } else return;
    this.resize();
  }

  /** Compila os shaders antes da largada, para o primeiro quadro não engasgar. */
  warmUp(): void {
    this.renderer.compile(this.scene, this.camera);
  }

  get stats(): { calls: number; triangles: number; ratio: number } {
    return { ...this.drawn, ratio: this.ratio };
  }
}

