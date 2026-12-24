import type { GpuKind } from '../sim/core/gpu.ts';
import { desktop } from './desktop.ts';
import { el } from './dom.ts';

/** Which browser this is, in the words of the Windows settings page. */
const browserName = (): string => (/Edg\//.test(navigator.userAgent) ? 'Microsoft Edge' : /OPR\//.test(navigator.userAgent) ? 'Opera' : /Firefox\//.test(navigator.userAgent) ? 'Firefox' : 'Google Chrome');

/** What to do when the browser draws the game with the wrong chip. Null when all is well. */
export function gpuAdvice(kind: GpuKind, name: string): HTMLElement | null {
  if (kind === 'strong' || kind === 'unknown') return null;
  if (desktop) return el('div.advice', { role: 'note' },
    el('b', {}, kind === 'software' ? 'The game is running without a graphics card' : 'The game is not using your fast graphics card'),
    el('p', {}, kind === 'software' ? `Everything is drawn by the processor (${name}). Installing the newest driver of your graphics card usually helps.`
      : `Windows gave the game the chip built into your processor (${name}). If your computer also has an NVIDIA or AMD card: open Windows Settings, System, Display, Graphics, choose Endless Drive, Options, High performance. Then start the game again.`));
  const browser = browserName();
  return el('div.advice', { role: 'note' },
    el('b', {}, kind === 'software' ? 'The game is running without a graphics card' : 'The game is not using your fast graphics card'),
    el('p', {}, kind === 'software' ? `Your browser draws everything with the processor (${name}). Switch on "Use graphics acceleration when available" in the settings of ${browser} and restart it.`
      : `Windows gave the browser the chip built into your processor (${name}). If your computer also has an NVIDIA or AMD card, the game will be many times faster on it:`),
    kind === 'software' ? null : el('ol', {},
      el('li', {}, 'Easiest: close this and start the game with "Endless Drive.cmd". It asks for the fast card by itself.'),
      el('li', {}, `Or open Windows Settings, System, Display, Graphics. Add ${browser}, choose Options, High performance, Save. Then close every ${browser} window and open the game again.`)));
}
