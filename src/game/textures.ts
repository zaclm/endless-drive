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

/** Soft cloudy noise that repeats without a seam; each colour channel is a different pattern. */
export function noiseTexture(size = 256): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let ch = 0; ch < 4; ch++) {
    const rand = mulberry32(500 + ch), sum = new Float32Array(size * size);
    for (let n = 4, amp = 0.5; n <= 128; n *= 2, amp *= 0.52) {
      const grid = Float32Array.from({ length: n * n }, () => rand()), cell = size / n;
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const gx = x / cell, gy = y / cell, x0 = Math.floor(gx), y0 = Math.floor(gy);
        let u = gx - x0, v = gy - y0;
        u = u * u * (3 - 2 * u);
        v = v * v * (3 - 2 * v);
        const at = (i: number, j: number) => grid[(j % n) * n + (i % n)]!;
        sum[y * size + x]! += amp * ((at(x0, y0) * (1 - u) + at(x0 + 1, y0) * u) * (1 - v) + (at(x0, y0 + 1) * (1 - u) + at(x0 + 1, y0 + 1) * u) * v);
      }
    }
    let lo = Infinity, hi = -Infinity;
    for (const v of sum) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    sum.forEach((v, i) => { data[i * 4 + ch] = Math.round(((v - lo) / (hi - lo)) * 255); });
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
