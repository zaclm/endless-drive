import * as THREE from 'three';
import type { Sign } from '../sim/world/city.ts';
import { CITY_NAMES, TOWN_NAMES } from '../sim/world/country.ts';
import { STREET_NAMES } from '../sim/world/districts.ts';
import { GUIDE_TEXT } from '../sim/world/land.ts';

/** All names are made up. */
const SHOPS = [
  'NOODLE HOUSE', 'CORNER CAFE', 'NIGHT OWL DINER', 'BLUE DOOR BOOKS', 'SLOW COFFEE', 'GOLDEN LAUNDRY', 'VINYL ROOM', 'SUNNY MARKET', 'PIZZA NOVA', 'THE TAILOR', 'FLOWER SHOP', 'ROXY CINEMA',
  'OPEN 24 HOURS', 'HOTEL AURORA', 'LUCKY RAMEN', 'BARBER', 'PAWN & LOAN', 'MOON BAR', 'TACOS EL SOL', 'CITY PHARMACY', 'BIKE WORKS', 'JAZZ CELLAR', 'DELI & GRILL', 'NEON ARCADE',
  'HARDWARE', 'PHO LOTUS', 'CLUB VELVET', 'BAKERY', 'GALLERY NINE', 'RECORDS', 'SUSHI KOI', 'OPTICIAN', 'BURGER YARD', 'LIQUOR', 'KARAOKE', 'TEA HOUSE',
  'GYM 7', 'CAMERA SHOP', 'MIDNIGHT DONUTS', 'SHOE REPAIR', 'WINE CELLAR', 'TOY PALACE', 'CURRY CORNER', 'THE ANCHOR', 'PRINT & COPY', 'ICE CREAM', 'MATTRESS WORLD', 'PIANO LOUNGE',
];
const BOARDS = [
  'TAKE THE LONG WAY HOME', 'NORTHSIDE STORAGE', 'KEEP DRIVING', 'HARBOR FREIGHT LINES', 'SUNSET SOUND 88.8', 'ACE COLD STORAGE', 'GOOD NIGHT CITY', 'UNION STEEL WORKS',
  'SLEEP AT THE AURORA', 'PACIFIC PAPER CO', 'RAIN OR SHINE', 'DELTA MACHINE PARTS', 'FRESH EVERY MORNING', 'EASTERN CARGO', 'NO RUSH', 'BLUE STAR MOVERS',
];
const HUES = [
  ['#14161a', '#ffcf6b'], ['#7c1f1f', '#fff1dc'], ['#123a52', '#dff3ff'], ['#f1ede2', '#222'], ['#16402f', '#f4e9c6'], ['#141218', '#ff5fa2'], ['#101820', '#5fe0ff'], ['#d8a02c', '#1b1a18'], ['#2b2140', '#d9b8ff'], ['#b2432f', '#fff'],
];
const W = 2048, H = 2944;
const CELLS: Record<Sign['set'], { cols: number; w: number; h: number; top: number }> = {
  shop: { cols: 4, w: 512, h: 98, top: 0 }, billboard: { cols: 4, w: 512, h: 128, top: 1176 }, street: { cols: 8, w: 256, h: 45, top: 1688 }, road: { cols: 8, w: 256, h: 256, top: 2048 },
  place: { cols: 8, w: 256, h: 52, top: 2304 }, km: { cols: 16, w: 128, h: 52, top: 2720 }, guide: { cols: 4, w: 512, h: 98, top: 2824 },
};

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
  const FONTS = ['700 #px "Arial Narrow", Arial, sans-serif', '700 #px Georgia, serif', '900 #px Impact, "Arial Black", sans-serif', 'italic 700 #px Georgia, serif', '700 #px "Trebuchet MS", sans-serif'];
  SHOPS.forEach((name, n) => { const h = HUES[(n * 7) % HUES.length]!; cell('shop', n, h[0]!, h[1]!, name, FONTS[n % FONTS.length]!, 54); });
  BOARDS.forEach((name, n) => { const h = HUES[(n * 3 + 1) % HUES.length]!; cell('billboard', n, h[0]!, h[1]!, name, FONTS[n % 3]!, 50); });
  STREET_NAMES.forEach((name, n) => {
    const { x, y, g } = cell('street', n, '#0f5b3c', '#fff', name, '700 #px "Arial Narrow", Arial, sans-serif', 32);
    c.strokeStyle = '#fff';
    c.lineWidth = 2;
    c.strokeRect(x + 3, y + 3, g.w - 6, g.h - 6);
  });
  const GUIDE = '#0f5b3c', plain = '700 #px "Arial Narrow", Arial, sans-serif';
  [...CITY_NAMES, ...TOWN_NAMES].forEach((name, n) => cell('place', n, GUIDE, '#fff', name, plain, 38));
  for (let n = 1; n < 32; n++) cell('km', n, GUIDE, '#fff', `${n} km`, plain, 40);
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

/** Where a sign sits in the atlas: left, bottom, width, height in texture units. */
export function signArea(s: Pick<Sign, 'set' | 'art'>): [number, number, number, number] {
  const g = CELLS[s.set], x = (s.art % g.cols) * g.w + 3, y = g.top + Math.floor(s.art / g.cols) * g.h + 3;
  return [x / W, 1 - (y + g.h - 6) / H, (g.w - 6) / W, (g.h - 6) / H];
}
