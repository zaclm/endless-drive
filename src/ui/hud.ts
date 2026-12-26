import type { SettingsRegistry } from '../sim/core/settings.ts';
import type { Display } from '../game/radio.ts';
import { el } from './dom.ts';

const ARC = 2 * Math.PI * 52 * 0.75;

/** Speed, gear and engine speed in the corner of the screen. */
export class Hud {
  readonly root = el('div.hud');
  unit: 'km/h' | 'mph' = 'km/h';
  private speed = el('b', {}, '0');
  private unitNode = el('span', {}, 'km/h');
  private gear = el('i', {}, '1');
  private arc: SVGCircleElement;
  private radio = el('div.radio');
  private radioBar = el('div.bar');
  private radioName = el('b');
  private radioLine = el('span');
  private clock = el('div.clock');
  private way = el('div.way');
  private wayArrow = el('i', {}, '↑');
  private wayName = el('b');
  private wayFar = el('span');
  private lamps = { left: el('i.lamp', {}, '◀'), cruise: el('i.lamp.cruise'), right: el('i.lamp', {}, '▶') };
  private inside = false;
  private settings: SettingsRegistry;

  constructor(ui: HTMLElement, settings: SettingsRegistry) {
    this.settings = settings;
    settings.register(
      { id: 'hud.on', group: 'Display', label: 'Information on screen', type: 'toggle', default: true, hint: 'Off hides everything below at once.' },
      { id: 'hud.speed', group: 'Display', label: 'Speedometer', type: 'toggle', default: true },
      { id: 'hud.radio', group: 'Display', label: 'Radio', type: 'toggle', default: true },
      { id: 'hud.clock', group: 'Display', label: 'Clock', type: 'toggle', default: false },
      { id: 'hud.way', group: 'Display', label: 'Way to the highway', type: 'toggle', default: true, hint: 'A small green sign: where the nearest highway is, or which city it leads to.' },
      { id: 'hud.cockpit', group: 'Display', label: 'Also in the cockpit view', type: 'toggle', default: false, hint: 'The cockpit has its own dials and radio.' },
      { id: 'hud.size', group: 'Display', label: 'Size', type: 'slider', default: 1, min: 0.7, max: 1.6, step: 0.05, unit: '×' },
      { id: 'hud.unit', group: 'Display', label: 'Speed in', type: 'choice', default: 'km/h', options: [{ value: 'km/h', label: 'km/h' }, { value: 'mph', label: 'mph' }] },
    );
    const dial = el('div.dial');
    dial.innerHTML = `<svg viewBox="0 0 120 120" aria-hidden="true"><g transform="rotate(135 60 60)" fill="none" stroke-width="5" stroke-linecap="round">
      <circle cx="60" cy="60" r="52" stroke="rgb(255 255 255 / 0.16)" stroke-dasharray="${ARC} 999"/><circle class="rpm" cx="60" cy="60" r="52" stroke="var(--accent)" stroke-dasharray="0 999"/></g></svg>`;
    this.arc = dial.querySelector('.rpm')!;
    dial.append(el('div.digits', {}, this.speed, this.unitNode, this.gear));
    dial.append(el('div.lamps', {}, this.lamps.left, this.lamps.cruise, this.lamps.right));
    this.root.append(dial);
    this.radio.append(this.radioBar, this.radioName, this.radioLine);
    this.way.append(this.wayArrow, this.wayName, this.wayFar);
    ui.append(this.root, this.radio, this.clock, this.way);
    for (const id of ['hud.on', 'hud.speed', 'hud.radio', 'hud.clock', 'hud.way', 'hud.cockpit']) settings.bind(id, () => this.arrange());
    settings.bind('hud.size', (v) => ui.style.setProperty('--hud', String(v)));
    settings.bind('hud.unit', (v) => { this.unit = v as 'mph'; this.unitNode.textContent = v as string; });
  }

  private arrange(): void {
    const { settings: s } = this, on = s.bool('hud.on') && (!this.inside || s.bool('hud.cockpit'));
    this.root.hidden = !(on && s.bool('hud.speed'));
    this.radio.hidden = !(on && s.bool('hud.radio'));
    this.clock.hidden = !(on && s.bool('hud.clock'));
    this.way.hidden = !(on && s.bool('hud.way') && this.wayName.textContent);
    this.wantsWay = on && s.bool('hud.way');
  }
  wantsWay = false;

  /** A place, the metres to it, and the direction clockwise from straight ahead; null when the road simply leads there. */
  showWay(name: string, metres: number, turn: number | null): void {
    const miles = this.unit === 'mph', big = miles ? metres / 1609 : metres / 1000;
    const far = metres < 1 ? '' : big >= 1 ? `${big < 10 ? big.toFixed(1) : Math.round(big)} ${miles ? 'mi' : 'km'}` : miles ? `${Math.round(metres / 91.44) * 100} yd` : `${Math.max(10, Math.round(metres / 10) * 10)} m`;
    if (this.wayName.textContent !== name) this.wayName.textContent = name;
    if (this.wayFar.textContent !== far) this.wayFar.textContent = far;
    this.wayArrow.style.transform = `rotate(${(((turn ?? 0) * 180) / Math.PI).toFixed(0)}deg)`;
    if (this.way.hidden) this.arrange();
  }

  /** Clock, indicators, cruise speed, and whether we look from inside the car. */
  extras(clock: string, left: boolean, right: boolean, cruise: string, inside: boolean): void {
    if (inside !== this.inside) { this.inside = inside; this.arrange(); }
    if (this.clock.textContent !== clock) this.clock.textContent = clock;
    const { lamps } = this;
    lamps.left.classList.toggle('on', left);
    lamps.right.classList.toggle('on', right);
    if (lamps.cruise.textContent !== cruise) lamps.cruise.textContent = cruise;
  }

  showRadio(d: Display): void {
    this.radioName.textContent = d.name;
    this.radioName.dataset.star = d.favourite ? '★' : '';
    this.radioLine.textContent = d.line;
    this.radioBar.style.background = d.status === 'playing' ? d.colour : '#5c6570';
  }

  static gearName(gear: number, speed: number): string { return gear < 0 ? 'R' : Math.abs(speed) < 0.2 ? 'P' : `D${gear}`; }
  speedText(ms: number): string { return String(Math.round(Math.abs(ms) * (this.unit === 'mph' ? 2.23694 : 3.6))); }

  update(ms: number, gear: number, rpm01: number): void {
    if (this.root.hidden) return;
    const text = this.speedText(ms);
    if (this.speed.textContent !== text) this.speed.textContent = text;
    const g = Hud.gearName(gear, ms);
    if (this.gear.textContent !== g) this.gear.textContent = g;
    this.arc.setAttribute('stroke-dasharray', `${(ARC * Math.min(1, rpm01)).toFixed(1)} 999`);
  }
}
