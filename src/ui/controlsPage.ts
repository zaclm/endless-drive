import type { Input } from '../game/input.ts';
import type { SettingsRegistry } from '../sim/core/settings.ts';
import { ACTIONS, detectBinding, readBinding, type ActionId, type PadBinding, type PadProfile } from '../sim/input/bindings.ts';
import { el } from './dom.ts';
import { settingRows, type MenuPage } from './menu.ts';

const keyName = (code: string): string => code.replace(/^Key|^Digit/, '').replace(/^Arrow(.+)/, '$1 arrow').replace('Escape', 'Esc');
const padNames = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'Left stick press', 'Right stick press', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'Xbox'];

function padName(b: PadBinding | undefined, profile: PadProfile): string {
  if (!b) return 'Not set';
  if (b.kind === 'button') return profile === 'controller' ? padNames[b.index] ?? `Button ${b.index}` : `Button ${b.index}`;
  if (profile === 'controller') return ['Left stick', 'Left stick', 'Right stick', 'Right stick'][b.index] + (b.index % 2 ? (b.full > 0 ? ' down' : ' up') : (b.full > 0 ? ' right' : ' left'));
  return `Axis ${b.index} ${b.full > b.rest ? '+' : '−'}`;
}

/** Device choice, sensitivity, dead zones, live input meters and remapping. */
export function controlsPage(input: Input, settings: SettingsRegistry): MenuPage {
  return {
    title: 'Controls',
    render(body) {
      const defs = settings.groups().get('Controls')!.filter((d) => d.type !== 'data');
      const status = el('p.status');
      const meters = el('div.meters');
      const table = el('div.binds');
      let listening: { id: ActionId; before: ReturnType<Input['pads']>; button: HTMLElement; until: number } | null = null;

      const stop = () => { listening = null; input.captureKey = null; draw(); };
      const listenKey = (id: ActionId, button: HTMLElement) => {
        stop();
        button = table.querySelector(`[data-key="${id}"]`)!;
        button.textContent = 'Press a key…';
        input.captureKey = (code) => {
          if (code !== 'Escape' || id === 'pause') {
            // A key does one thing: take it away from whatever used it before.
            for (const a of ACTIONS) input.bindings.keyboard[a.id] = input.bindings.keyboard[a.id]?.filter((k) => k !== code) ?? [];
            input.bindings.keyboard[id] = [code];
            input.saveBindings();
          }
          draw();
        };
      };
      const listenPad = (id: ActionId) => {
        stop();
        const button = table.querySelector<HTMLElement>(`[data-pad="${id}"]`)!;
        button.textContent = 'Move or press it…';
        listening = { id, before: input.pads(), button, until: performance.now() + 8000 };
      };
      const profile = (): PadProfile => input.current(input.pads())?.profile ?? (settings.str('input.device') === 'wheel' ? 'wheel' : 'controller');

      function draw(): void {
        const p = profile();
        table.replaceChildren(
          el('div.head', {}, el('span', {}, 'Action'), el('span', {}, 'Keyboard'), el('span', {}, p === 'wheel' ? 'Steering wheel' : 'Controller')),
          ...ACTIONS.map((a) => el('div', {}, el('span', {}, a.label),
            el('button', { 'data-key': a.id, onclick: (e: Event) => listenKey(a.id, e.currentTarget as HTMLElement) }, input.bindings.keyboard[a.id]?.map(keyName).join(' or ') || 'Not set'),
            el('button', { 'data-pad': a.id, onclick: () => listenPad(a.id) }, padName(input.bindings[p][a.id], p)))),
        );
      }

      let seen = '';
      const timer = setInterval(() => {
        const pads = input.pads();
        const using = input.current(pads);
        const label = `${pads.map((p) => p.id).join('|')}${profile()}`;
        if (label !== seen && !listening) { seen = label; draw(); }
        status.textContent = using
          ? `Connected: ${using.pad.id.replace(/\s*\(.*\)/, '')} (${using.profile === 'wheel' ? 'steering wheel' : 'controller'})`
          : pads.length ? 'Keyboard only.' : 'No controller or wheel found. Plug it in and press any button on it.';
        meters.hidden = !using;
        if (using) {
          const read = (id: ActionId) => readBinding(input.bindings[using.profile][id], pads, using.pad);
          const steer = read('steerRight') - read('steerLeft');
          meters.replaceChildren(...([['Steering', (steer + 1) / 2], ['Accelerate', read('throttle')], ['Brake', read('brake')]] as const)
            .map(([name, v]) => el('label', {}, name, el('meter', { min: 0, max: 1, value: v }))));
        }
        if (listening) {
          const found = detectBinding(listening.before, pads);
          if (found) {
            const p = profile();
            // Only wheels need to remember which device: pedals are sometimes a separate USB device.
            if (p === 'controller') delete found.pad;
            input.bindings[p][listening.id] = found;
            input.saveBindings();
            stop();
          } else if (performance.now() > listening.until) stop();
        }
      }, 60);

      draw();
      body.append(
        el('h2', {}, 'Device'), status, meters, ...settingRows(settings, defs),
        el('h2', {}, 'Buttons and axes'),
        el('p.status', {}, 'Click a box, then press the key or move the control you want. For a wheel, turn it or press the pedal all the way.'),
        table,
        el('button.quiet', { onclick: () => { settings.resetGroup('Controls'); input.resetBindings(); settings.set('input.device', 'auto'); body.replaceChildren(); clearInterval(timer); this.render(body); } }, 'Reset controls to defaults'),
      );
      return () => { clearInterval(timer); input.captureKey = null; };
    },
  };
}
