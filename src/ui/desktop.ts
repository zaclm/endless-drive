import type { SettingsRegistry } from '../sim/core/settings.ts';

/** What the Windows program around the game offers (desktop/preload.js). In a browser there is none. */
export interface Desktop { quit(): void; fullscreen(on: boolean): void; onFullscreen(tell: (on: boolean) => void): void }
declare global { interface Window { desktop?: Desktop } }

export const desktop: Desktop | null = typeof window === 'undefined' ? null : (window.desktop ?? null);

/** Full screen as a setting. The program has its own key for it, F11, and tells us when it was used. */
export function registerDesktop(settings: SettingsRegistry): void {
  if (!desktop) return;
  settings.register({ id: 'screen.full', group: 'Display', label: 'Full screen', type: 'toggle', default: true, hint: 'F11 does the same.' });
  settings.bind('screen.full', (v) => desktop.fullscreen(v as boolean));
  desktop.onFullscreen((on) => settings.set('screen.full', on));
}
