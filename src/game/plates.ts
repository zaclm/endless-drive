import * as THREE from 'three';
import { mulberry32 } from '../sim/core/rng.ts';

/** 4 columns of 8 number plates, each two rows high; the last row is the writing on the side of a tyre. */
export const PLATE_ROWS = 17;
const W = 1024, ROW = 64;

/** Number plates of a country that does not exist, and the name on the tyres. */
export function plateTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas'), rand = mulberry32(0x91a7e), pick = (s: string) => s[Math.floor(rand() * s.length)]!;
  canvas.width = W;
  canvas.height = ROW * PLATE_ROWS;
  const c = canvas.getContext('2d')!;
  c.textBaseline = 'middle';
  const wide = W / 4, high = ROW * 2;
  for (let k = 0; k < 32; k++) {
    const x = (k % 4) * wide, y = Math.floor(k / 4) * high, style = k % 8;
    const [paper, ink] = style === 7 ? ['#e9c23c', '#15181c'] : style === 3 ? ['#2a4a3c', '#eef0e6'] : ['#eef0ec', '#1b2740'];
    c.fillStyle = paper!;
    c.fillRect(x, y, wide, high);
    // A low sun over the sea along the lower edge, faded into the paper.
    if (style !== 7 && style !== 3) {
      const sky = c.createLinearGradient(0, y, 0, y + high);
      sky.addColorStop(0, 'rgb(88 150 196 / 0.55)'); sky.addColorStop(0.45, 'rgb(240 176 120 / 0.28)'); sky.addColorStop(0.74, 'rgb(236 130 84 / 0.5)'); sky.addColorStop(0.75, 'rgb(40 96 134 / 0.6)'); sky.addColorStop(1, 'rgb(28 70 104 / 0.75)');
      c.fillStyle = sky;
      c.fillRect(x, y, wide, high);
      c.fillStyle = 'rgb(255 214 140 / 0.7)';
      c.beginPath(); c.arc(x + wide / 2, y + high * 0.75, 24, Math.PI, 0); c.fill();
    }
    const L = () => pick('ABCDEFGHJKLMNPRSTUVXYZ'), D = () => pick('0123456789');
    c.fillStyle = ink!;
    c.textAlign = 'center';
    c.font = '700 17px Arial, sans-serif';
    c.fillText(style === 7 ? 'CITY CAB' : 'SOLANA COAST', x + wide / 2, y + 17);
    // The characters are pressed into the metal: a light edge below, a dark one above.
    c.font = '700 74px "Arial Narrow", Arial, sans-serif';
    const text = `${L()}${L()}${D()} ${D()}${D()}${L()}`;
    for (const [dy, style2] of [[2, 'rgb(255 255 255 / 0.6)'], [-1.5, 'rgb(0 0 0 / 0.35)'], [0, ink!]] as const) { c.fillStyle = style2; c.save(); c.translate(x + wide / 2, y + 71 + dy); c.scale(0.9, 1); c.fillText(text, 0, 0, 262); c.restore(); }
    c.fillStyle = style === 3 ? '#c8d2c4' : '#4a5563';
    c.font = '600 12px Arial, sans-serif';
    c.fillText('THE LONG WAY HOME', x + wide / 2, y + high - 11);
    // Four screws and the pressed rim.
    c.strokeStyle = 'rgb(0 0 0 / 0.35)'; c.lineWidth = 2.5; c.beginPath(); c.roundRect(x + 4, y + 4, wide - 8, high - 8, 9); c.stroke();
    for (const [sx, sy] of [[30, 13], [wide - 30, 13], [30, high - 11], [wide - 30, high - 11]] as const) { c.fillStyle = '#6d7277'; c.beginPath(); c.arc(x + sx, y + sy, 4.5, 0, 7); c.fill(); }
  }
  const y = 16 * ROW;
  c.fillStyle = '#000';
  c.fillRect(0, y, W, ROW);
  c.fillStyle = '#fff';
  c.textAlign = 'left';
  c.font = '800 46px Arial, sans-serif';
  c.fillText('MARLOW  GRAND TOUR', 30, y + 34);
  c.font = '600 26px Arial, sans-serif';
  c.fillText('245/40 R19 98Y', 640, y + 34);
  c.fillRect(890, y + 30, 110, 5);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
