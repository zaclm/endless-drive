import { FixedClock, FrameStats } from '../sim/core/clock.ts';
import { SettingsRegistry } from '../sim/core/settings.ts';
import { PauseMenu } from '../ui/menu.ts';
import { FpsCounter } from '../ui/fps.ts';
import { SceneView } from './scene.ts';

export class Game {
  readonly settings: SettingsRegistry;
  readonly view: SceneView;
  readonly menu: PauseMenu;
  readonly stats = new FrameStats();
  frames = 0;
  private clock = new FixedClock();
  private fps: FpsCounter;
  private last = 0;

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement) {
    this.settings = new SettingsRegistry(safeStorage());
    this.view = new SceneView(canvas, this.settings);
    this.fps = new FpsCounter(ui, this.settings);
    this.menu = new PauseMenu(ui, this.settings);
    addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && !e.repeat) this.menu.toggle();
    });
  }

  get paused(): boolean { return this.menu.open; }

  start(): void {
    this.last = performance.now();
    this.view.renderer.setAnimationLoop((now) => this.frame(now));
  }

  /** One fixed simulation step. */
  step(_dt: number): void {}

  private frame(now: number): void {
    const ms = now - this.last;
    this.last = now;
    this.stats.push(ms);
    if (!this.paused) {
      const steps = this.clock.tick(ms / 1000);
      for (let i = 0; i < steps; i++) this.step(this.clock.step);
    }
    this.view.render();
    this.fps.update(now, this.stats);
    this.frames++;
  }
}

function safeStorage(): Storage | null {
  try { return window.localStorage; } catch { return null; }
}
