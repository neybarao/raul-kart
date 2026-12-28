// Teclado e toque viram o mesmo estado de controle.
export type Action = 'nitro' | 'item' | 'pause' | 'mute';

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const BRAKE = new Set(['ArrowDown', 'KeyS']);
const ACTIONS: Record<string, Action> = {
  Space: 'nitro', ShiftLeft: 'nitro', KeyX: 'item', KeyE: 'item', KeyP: 'pause', Escape: 'pause', KeyM: 'mute',
};

export class Input {
  enabled = false;
  private readonly keys = new Set<string>();
  private touch = 0;

  constructor(private readonly onAction: (a: Action) => void) {
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const action = ACTIONS[e.code];
      const drive = LEFT.has(e.code) || RIGHT.has(e.code) || BRAKE.has(e.code) || e.code === 'ArrowUp';
      if (this.enabled && (drive || action === 'nitro')) e.preventDefault();
      if (action && !e.repeat && (this.enabled || action === 'pause' || action === 'mute')) this.onAction(action);
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.reset());
  }

  /** Área das duas setas: o dedo pode escorregar de uma para a outra sem levantar. */
  bindSteering(area: HTMLElement, left: HTMLElement, right: HTMLElement): void {
    const fingers = new Map<number, number>();
    const update = () => {
      const sides = [...fingers.values()];
      this.touch = sides.length ? sides[sides.length - 1] : 0;
      left.classList.toggle('down', this.touch < 0);
      right.classList.toggle('down', this.touch > 0);
    };
    const side = (e: PointerEvent) => {
      const r = area.getBoundingClientRect();
      return e.clientX < r.left + r.width / 2 ? -1 : 1;
    };
    area.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      area.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, side(e));
      update();
    });
    area.addEventListener('pointermove', (e) => {
      if (!fingers.has(e.pointerId)) return;
      fingers.set(e.pointerId, side(e));
      update();
    });
    const up = (e: PointerEvent) => {
      fingers.delete(e.pointerId);
      update();
    };
    area.addEventListener('pointerup', up);
    area.addEventListener('pointercancel', up);
    area.addEventListener('lostpointercapture', up);
  }

  reset(): void {
    this.keys.clear();
  }

  private has(set: Set<string>): boolean {
    for (const k of set) if (this.keys.has(k)) return true;
    return false;
  }

  get steer(): number {
    const k = (this.has(RIGHT) ? 1 : 0) - (this.has(LEFT) ? 1 : 0);
    return k || this.touch;
  }

  get brake(): boolean {
    return this.has(BRAKE);
  }
}
