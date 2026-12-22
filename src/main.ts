import './ui/style.css';
import { Game } from './game/game.ts';

declare global {
  interface Window { __game?: Game }
}

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const ui = document.querySelector<HTMLElement>('#ui')!;

try {
  const game = await Game.create(canvas, ui);
  // Handle for the automated tests and for poking at the game from the browser console.
  window.__game = game;
  game.start();
} catch (error) {
  console.error(error);
  ui.innerHTML = '<div class="fatal">The game could not start. It needs WebGL 2: try Chrome or Edge with hardware acceleration switched on.</div>';
}
