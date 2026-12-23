/** Pictures painted by code at start-up, so the game ships without image files. */
import * as THREE from 'three';
import { mulberry32 } from '../sim/core/rng.ts';

/** Fine grain so speed can be felt on the road surface. Seeded, so it always looks the same. */
export function grainTexture(size: number, low: number, spread: number, blotches: number, anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!;
  const rand = mulberry32(size + low);
  const image = c.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const v = low + rand() * spread;
    image.data.set([v, v, v, 255], i * 4);
  }
  c.putImageData(image, 0, 0);
  for (let i = 0; i < blotches; i++) {
    const r = size * (0.03 + rand() * 0.09), x = rand() * size, y = rand() * size;
    // Drawn nine times so blotches wrap round the edges and the tile has no seam.
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      const g = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      g.addColorStop(0, i % 2 ? 'rgb(0 0 0 / 0.1)' : 'rgb(255 255 255 / 0.1)');
      g.addColorStop(1, 'rgb(128 128 128 / 0)');
      c.fillStyle = g;
      c.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    }
  }
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = anisotropy;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export const tarmacTexture = (anisotropy: number) => grainTexture(256, 196, 58, 14, anisotropy);

/** A clump of leaves with see-through gaps. Grey-white, so each tree can have its own green. */
export function leafTexture(): THREE.CanvasTexture {
  const size = 256, canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!, rand = mulberry32(77);
  for (let i = 0; i < 190; i++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * size * 0.4, s = 10 + rand() * 11;
    c.save();
    c.translate(size / 2 + Math.cos(a) * r, size / 2 + Math.sin(a) * r);
    c.rotate(rand() * Math.PI * 2);
    const v = 120 + (i / 190) * 105 + rand() * 30;
    c.fillStyle = `rgb(${v} ${v} ${v * 0.94})`;
    c.beginPath();
    c.ellipse(0, 0, s, s * 0.42, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
