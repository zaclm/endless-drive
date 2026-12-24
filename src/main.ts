import './ui/style.css';
import { Game } from './game/game.ts';
import { el } from './ui/dom.ts';

declare global {
  interface Window { __game?: Game }
}

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const ui = document.querySelector<HTMLElement>('#ui')!;

// The first picture of the page: a bar that fills while pictures load and the graphics card learns its shaders.
const bar = el('i'), what = el('span', {}, 'Loading the city'), loading = el('div.loading', { role: 'status' }, el('b', {}, 'Endless Drive'), el('div', {}, bar), what);
ui.append(loading);
const show = (share: number, text: string) => { bar.style.width = `${Math.round(share * 100)}%`; what.textContent = text; };

try {
  const game = await Game.create(canvas, ui, (share) => show(0.05 + share * 0.55, 'Laying out the streets'));
  await game.prepare((share) => show(0.6 + share * 0.4, share > 0.6 && share < 1 ? 'Preparing your graphics card. The first start can take a minute.' : 'Switching on the lights'));
  loading.remove();
  // Handle for the automated tests and for poking at the game from the browser console.
  window.__game = game;
  game.start();
} catch (error) {
  console.error(error);
  loading.remove();
  ui.innerHTML = '<div class="fatal">The game could not start. ' + (window.desktop ? 'Please update the driver of your graphics card and try again.' : 'It needs WebGL 2: try Chrome or Edge with hardware acceleration switched on.') + '</div>';
}
