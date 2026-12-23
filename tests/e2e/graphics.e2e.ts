import assert from 'node:assert/strict';
import test from 'node:test';
import { openGame } from './helpers.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */
test('graphics: a pixel without a valid colour never grows into a black box', { timeout: 120000 }, async () => {
  const g = await openGame({ path: '?seed=ZAC', viewport: { width: 640, height: 360 } });
  try {
    const dark = await g.page.evaluate(() => {
      const G = (window as any).__game, v = G.view, r = v.renderer, gl = r.getContext();
      r.setAnimationLoop(null);
      G.settings.set('graphics.preset', 'high');
      G.settings.set('time.flow', false);
      G.settings.set('time.hour', 13);
      G.settings.set('weather.mode', 'clear');
      /** Share of the picture that is black. */
      const black = () => {
        G.draw(0, 1000);
        const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
        let n = 0;
        for (let i = 0; i < px.length; i += 4) if (px[i]! + px[i + 1]! + px[i + 2]! < 6) n++;
        return n / (w * h);
      };
      const out: Record<string, number> = { clean: black() };
      // A small patch straight ahead that gives what graphics cards give for pow(-1.0, 1.6) or 1.0 / 0.0.
      const Mesh = v.ground.constructor, Plane = v.ground.geometry.constructor, Shader = v.sky.mesh.material.constructor;
      for (const [name, bits] of [['not a number', '0x7fc00000u'], ['infinite', '0x7f800000u']] as const) {
        const patch = new Mesh(new Plane(0.04, 0.04), new Shader({
          depthTest: false, toneMapped: false, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `void main() { gl_FragColor = vec4(vec3(uintBitsToFloat(${bits})), 1.0); }`,
        }));
        patch.frustumCulled = false;
        patch.renderOrder = 9999;
        v.scene.add(patch);
        out[name] = black();
        v.scene.remove(patch);
      }
      return out;
    });
    console.log('   ', dark);
    // The patch itself is a few pixels. In the glow it used to become a tenth of the screen.
    assert.ok(dark['not a number']! - dark.clean! < 0.002, `black area ${dark['not a number']}`);
    assert.ok(dark.infinite! - dark.clean! < 0.002, `black area ${dark.infinite}`);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
