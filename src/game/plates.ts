import * as THREE from 'three';
import { mulberry32 } from '../sim/core/rng.ts';

/** 2 columns of 16 number plates; the last row is the writing on the side of a tyre. */
export const PLATE_ROWS = 17;
const W = 1024, ROW = 64;

/** Number plates of a country that does not exist, and the name on the tyres. */
export function plateTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas'), rand = mulberry32(0x91a7e), pick = (s: string) => s[Math.floor(rand() * s.length)]!;
  canvas.width = W;
  canvas.height = ROW * PLATE_ROWS;
  const c = canvas.getContext('2d')!;
  c.textBaseline = 'middle';
  for (let k = 0; k < 32; k++) {
    const x = (k % 2) * 512, y = Math.floor(k / 2) * ROW, style = k % 8;
    const [paper, ink] = style === 7 ? ['#e9c23c', '#15181c'] : style === 3 ? ['#e6eef0', '#1c5a4e'] : ['#eef0ec', '#1b2740'];
    c.fillStyle = paper!;
    c.fillRect(x, y, 512, ROW);
    // A strip with the sun over the sea.
    const sky = c.createLinearGradient(0, y, 0, y + ROW);
    sky.addColorStop(0, '#2b6ca3'); sky.addColorStop(0.55, '#e88b4d'); sky.addColorStop(0.56, '#1d4a72'); sky.addColorStop(1, '#16365a');
    c.fillStyle = sky;
    c.fillRect(x + 8, y + 6, 46, ROW - 12);
    c.fillStyle = '#ffe2a0';
    c.beginPath(); c.arc(x + 31, y + 35, 9, Math.PI, 0); c.fill();
    c.fillStyle = ink!;
    const L = () => pick('ABCDEFGHJKLMNPRSTUVXYZ'), D = () => pick('0123456789');
    c.font = '700 52px "Arial Narrow", Arial, sans-serif';
    c.textAlign = 'center';
    c.save(); c.translate(x + 280, y + 35); c.scale(1.12, 1); c.fillText(`${L()}${L()} ${D()}${D()}${D()} ${L()}${L()}`, 0, 0); c.restore();
    // A small round seal, and two screws.
    c.beginPath(); c.arc(x + 482, y + 32, 11, 0, 7); c.fillStyle = style % 2 ? '#c23b2e' : '#2f8a5b'; c.fill();
    c.strokeStyle = ink!; c.lineWidth = 3; c.strokeRect(x + 3, y + 3, 506, ROW - 6);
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
