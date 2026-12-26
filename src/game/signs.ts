import * as THREE from 'three';
import type { Sign } from '../sim/world/city.ts';
import { CITY_NAMES, TOWN_NAMES } from '../sim/world/country.ts';
import { STREET_NAMES } from '../sim/world/districts.ts';
import { GUIDE_TEXT } from '../sim/world/land.ts';
import { BOARD_TEXTS, SHOP_NAMES } from '../sim/world/shops.ts';

/** Background and lettering. The dark ones glow like neon at night. */
const HUES = [
  ['#14161a', '#ffcf6b'], ['#7c1f1f', '#fff1dc'], ['#123a52', '#dff3ff'], ['#f1ede2', '#222'], ['#16402f', '#f4e9c6'], ['#141218', '#ff5fa2'], ['#101820', '#5fe0ff'], ['#d8a02c', '#1b1a18'], ['#2b2140', '#d9b8ff'], ['#b2432f', '#fff'],
  ['#0f1a14', '#7dffb0'], ['#e9dcc3', '#7a2b1e'], ['#1d3b2c', '#ffd9a0'], ['#243a6b', '#ffe27a'], ['#f4f4f2', '#0d5c63'], ['#3a1420', '#ffb3c4'], ['#5a3a22', '#ffe9c9'], ['#0d5c63', '#f2fbfa'], ['#191512', '#ff9040'], ['#c9d8c5', '#23402b'], ['#efc7bd', '#5b2333'], ['#2f3338', '#e8ecef'],
] as const;
const W = 4096, H = 4096;
const CELLS: Record<Sign['set'], { cols: number; w: number; h: number; top: number }> = {
  shop: { cols: 8, w: 512, h: 98, top: 0 }, billboard: { cols: 8, w: 512, h: 128, top: 1764 }, street: { cols: 16, w: 256, h: 45, top: 2276 }, road: { cols: 16, w: 256, h: 256, top: 2456 },
  place: { cols: 8, w: 512, h: 104, top: 2712 }, km: { cols: 16, w: 256, h: 104, top: 3544 }, guide: { cols: 8, w: 512, h: 98, top: 3856 },
};
const FONTS = ['700 #px "Arial Narrow", Arial, sans-serif', '700 #px Georgia, serif', '900 #px Impact, "Arial Black", sans-serif', 'italic 700 #px Georgia, serif', '700 #px "Trebuchet MS", sans-serif', '600 #px "Segoe UI", Arial, sans-serif', '700 #px "Courier New", monospace', '400 #px "Brush Script MT", "Segoe Script", cursive'];

/** One big picture with every sign on it, so all signs in view cost a single draw call. */
export function signAtlas(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d')!;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const cell = (set: Sign['set'], n: number, back: string, front: string, text: string, font: string, size: number) => {
    const g = CELLS[set], x = (n % g.cols) * g.w, y = g.top + Math.floor(n / g.cols) * g.h;
    c.fillStyle = back;
    c.fillRect(x, y, g.w, g.h);
    c.fillStyle = front;
    c.font = `${font.replace('#', String(size))}`;
    c.fillText(text, x + g.w / 2, y + g.h / 2 + size * 0.05, g.w * 0.9);
    return { x, y, g };
  };
  SHOP_NAMES.forEach((name, n) => shopSign(c, n, name));
  BOARD_TEXTS.forEach((name, n) => { const h = HUES[(n * 5 + 1) % HUES.length]!; cell('billboard', n, h[0], h[1], name, FONTS[n % 6]!, 50); });
  STREET_NAMES.forEach((name, n) => {
    const { x, y, g } = cell('street', n, '#0f5b3c', '#fff', name, '700 #px "Arial Narrow", Arial, sans-serif', 32);
    c.strokeStyle = '#fff';
    c.lineWidth = 2;
    c.strokeRect(x + 3, y + 3, g.w - 6, g.h - 6);
  });
  const GUIDE = '#0f5b3c', plain = '700 #px "Arial Narrow", Arial, sans-serif';
  [...CITY_NAMES, ...TOWN_NAMES].forEach((name, n) => cell('place', n, GUIDE, '#fff', name, plain, 76));
  for (let n = 1; n < 32; n++) cell('km', n, GUIDE, '#fff', `${n} km`, plain, 80);
  ['←', '→', '↑', '↗'].forEach((arrow, k) => cell('km', 32 + k, GUIDE, '#fff', arrow, '900 #px Arial, sans-serif', 100));
  GUIDE_TEXT.forEach((text, n) => cell('guide', n, GUIDE, '#fff', text, plain, 66));
  cell('road', 0, '#a8161c', '#fff', 'STOP', '900 #px Arial, sans-serif', 96);
  [25, 35, 65].forEach((limit, k) => {
    const { x, y } = cell('road', k + 1, '#f4f4f0', '#16181a', '', '700 #px Arial', 40);
    c.lineWidth = 6;
    c.strokeStyle = '#16181a';
    c.strokeRect(x + 9, y + 9, 238, 238);
    c.font = '700 44px Arial, sans-serif';
    c.fillText('SPEED', x + 128, y + 48);
    c.fillText('LIMIT', x + 128, y + 92);
    c.font = '700 128px Arial, sans-serif';
    c.fillText(String(limit), x + 128, y + 178);
  });
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = anisotropy;
  return t;
}

/** One shop sign. Name, colours, lettering and layout all change from shop to shop. */
function shopSign(c: CanvasRenderingContext2D, n: number, name: string): void {
  const g = CELLS.shop, x = (n % g.cols) * g.w, y = g.top + Math.floor(n / g.cols) * g.h, [back, front] = HUES[(n * 7 + Math.floor(n / 22) * 3) % HUES.length]!, form = (n * 5 + Math.floor(n / 6)) % 6;
  const write = (text: string, at: number, wide: number, size: number, font = FONTS[(n * 3 + Math.floor(n / 8)) % FONTS.length]!, down = 0) => { c.font = font.replace('#', String(size)); c.fillText(text, x + at, y + g.h / 2 + size * 0.05 + down, wide); };
  c.save();
  c.beginPath();
  c.rect(x, y, g.w, g.h);
  c.clip();
  c.fillStyle = back;
  c.fillRect(x, y, g.w, g.h);
  c.fillStyle = c.strokeStyle = front;
  if (form === 0) write(name, 256, 460, 56);
  else if (form === 1) {
    // A thin frame with cut corners.
    c.lineWidth = 3;
    c.strokeRect(x + 10, y + 9, g.w - 20, g.h - 18);
    write(name, 256, 440, 48);
  } else if (form === 2) {
    // Neon tubes: only outlines, on black.
    c.fillStyle = '#0b0b0e';
    c.fillRect(x, y, g.w, g.h);
    c.strokeStyle = HUES[[0, 5, 6, 10, 18, 8][n % 6]!]![1];
    c.lineWidth = 3.4;
    c.font = FONTS[[2, 4, 5][n % 3]!]!.replace('#', '58');
    c.strokeText(name, x + 256, y + g.h / 2 + 3, 460);
  } else if (form === 3) {
    // A round badge with the first letter, and the name beside it.
    c.beginPath();
    c.arc(x + 54, y + g.h / 2, 33, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = back;
    write(name.replace('THE ', '')[0]!, 54, 60, 46, FONTS[1]);
    c.fillStyle = front;
    write(name, 296, 390, 48);
  } else if (form === 4) {
    // Name over a line, with a small second line.
    write(name, 256, 450, 46, undefined, -10);
    c.fillRect(x + 150, y + 70, 212, 2.5);
    write(['since 1968', 'open late', 'fresh daily', 'est. 1984', 'family owned', 'come on in'][n % 6]!, 256, 200, 17, FONTS[5], 34);
  } else {
    // Stripes above and below.
    c.fillRect(x, y + 6, g.w, 7);
    c.fillRect(x, y + g.h - 13, g.w, 7);
    write(name, 256, 460, 50);
  }
  c.restore();
}

/** Where a sign sits in the atlas: left, bottom, width, height in texture units. */
export function signArea(s: Pick<Sign, 'set' | 'art'>): [number, number, number, number] {
  const g = CELLS[s.set], x = (s.art % g.cols) * g.w + 3, y = g.top + Math.floor(s.art / g.cols) * g.h + 3;
  return [x / W, 1 - (y + g.h - 6) / H, (g.w - 6) / W, (g.h - 6) / H];
}
