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

  constructor(ui: HTMLElement, settings: SettingsRegistry) {
    settings.register(
      { id: 'hud.on', group: 'Display', label: 'Speedometer and radio on screen', type: 'toggle', default: true },
      { id: 'hud.unit', group: 'Display', label: 'Speed in', type: 'choice', default: 'km/h', options: [{ value: 'km/h', label: 'km/h' }, { value: 'mph', label: 'mph' }] },
    );
    const dial = el('div.dial');
    dial.innerHTML = `<svg viewBox="0 0 120 120" aria-hidden="true"><g transform="rotate(135 60 60)" fill="none" stroke-width="5" stroke-linecap="round">
      <circle cx="60" cy="60" r="52" stroke="rgb(255 255 255 / 0.16)" stroke-dasharray="${ARC} 999"/><circle class="rpm" cx="60" cy="60" r="52" stroke="var(--accent)" stroke-dasharray="0 999"/></g></svg>`;
    this.arc = dial.querySelector('.rpm')!;
    dial.append(el('div.digits', {}, this.speed, this.unitNode, this.gear));
    this.root.append(dial);
    this.radio.append(this.radioBar, this.radioName, this.radioLine);
    ui.append(this.root, this.radio);
    settings.bind('hud.on', (v) => { this.root.hidden = this.radio.hidden = !v; });
    settings.bind('hud.unit', (v) => { this.unit = v as 'mph'; this.unitNode.textContent = v as string; });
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
