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

test('graphics: when the graphics card is reset in the middle of a drive, the picture comes back', { timeout: 120000 }, async () => {
  const g = await openGame({ path: '?seed=ZAC', viewport: { width: 480, height: 270 }, traffic: true });
  try {
    const r = await g.page.evaluate(async () => {
      const G = (window as any).__game, v = G.view, gl = v.renderer.getContext(), lose = gl.getExtension('WEBGL_lose_context');
      v.renderer.setAnimationLoop(null);
      G.settings.set('time.flow', false);
      G.settings.set('time.hour', 13);
      G.settings.set('weather.mode', 'clear');
      G.autopilot = () => ({ handbrake: 1 });
      /** Average brightness and how much it varies. An empty or half-drawn picture has other numbers. */
      const look = () => {
        v.post.cut();
        for (let k = 0; k < 7; k++) G.draw(1 / 60, 1000 + k * 16);
        const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
        const cells = new Array(64).fill(0);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cells[Math.floor((y * 8) / h) * 8 + Math.floor((x * 8) / w)] += px[(y * w + x) * 4 + 1]! / ((w * h) / 64);
        return cells as number[];
      };
      const before = look(), told: string[] = [];
      new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) told.push((n as HTMLElement).textContent ?? ''); }).observe(document.body, { childList: true, subtree: true });
      const wait = (name: string) => new Promise((done) => v.canvas.addEventListener(name, () => setTimeout(done, 50), { once: true }));
      const gone = wait('webglcontextlost');
      lose.loseContext();
      await gone;
      const back = wait('webglcontextrestored');
      lose.restoreContext();
      await back;
      const preset = G.settings.get('graphics.preset');
      G.settings.set('graphics.preset', 'high');
      v.renderer.setAnimationLoop(null);
      // Roads and walls get their pictures again within a few seconds.
      const off = (now: number[]) => Math.max(...now.map((n, k) => Math.abs(n - before[k]!)));
      let after = look();
      for (let k = 0; k < 20 && off(after) > 12; k++) { await new Promise((done) => setTimeout(done, 500)); after = look(); }
      return { before, after, told, preset };
    });
    const worst = Math.max(...r.before.map((b: number, k: number) => Math.abs(b - r.after[k]!)));
    console.log('   ', `largest difference in brightness ${worst.toFixed(1)} of 255, then preset ${r.preset}`, r.told);
    assert.ok(worst < 12, `the picture changed by ${worst}`);
    assert.equal(r.preset, 'medium');
    assert.ok(r.told.some((t: string) => t.includes('graphics card stopped')));
    assert.deepEqual(g.errors.filter((e) => !/context (was )?lost/i.test(e)), []);
  } finally { await g.close(); }
});

test('graphics: every choice of every graphics setting draws the whole street, from both a light and a heavy start', { timeout: 240000 }, async () => {
  const g = await openGame({ path: '?seed=ZAC', viewport: { width: 256, height: 144 }, traffic: true });
  try {
    const r = await g.page.evaluate(() => {
      const G = (window as any).__game, v = G.view, gl = v.renderer.getContext(), S = G.settings;
      v.renderer.setAnimationLoop(null);
      S.set('time.flow', false); S.set('time.hour', 13); S.set('weather.mode', 'clear');
      G.autopilot = () => ({ handbrake: 1 });
      G.advance(1);
      const wrong: string[] = [];
      let looks = 0;
      const look = (name: string) => {
        while (gl.getError());
        for (let k = 0; k < 2; k++) G.draw(1 / 60, 1000 + k * 16);
        looks++;
        const error = gl.getError(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
        // Dark tarmac below, houses on both sides: 95 to 146. If the ground is not drawn, the bright haze shows through: 185 to 212.
        let below = 0;
        for (let i = 0; i < w * Math.floor(h / 3) * 4; i += 4) below += px[i + 1]! / (w * Math.floor(h / 3));
        if (error || below > 165 || below < 15) wrong.push(`${name}: error 0x${error.toString(16)}, ground ${below.toFixed(0)}`);
      };
      const all = S.list().filter((d: any) => d.group === 'Graphics' && ['choice', 'toggle', 'slider'].includes(d.type) && !['graphics.preset', 'graphics.auto'].includes(d.id));
      const values = (d: any) => (d.type === 'choice' ? d.options.map((o: any) => o.value) : d.type === 'toggle' ? [false, true] : [d.min, d.max]);
      for (const start of ['low', 'ultra']) for (const shadows of [true, false]) {
        S.set('graphics.preset', start);
        S.set('graphics.shadows', shadows);
        S.set('graphics.scale', 1);
        for (const d of all) {
          const was = S.get(d.id);
          for (const value of values(d)) { S.set(d.id, value); look(`${start}, shadows ${shadows}, ${d.id} ${value}`); }
          S.set(d.id, was);
        }
      }
      return { wrong, looks, settings: all.length };
    });
    console.log('   ', `${r.looks} pictures over ${r.settings} settings, ${r.wrong.length} wrong`);
    assert.deepEqual(r.wrong, []);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('graphics: leaving out what cannot throw a shadow into the picture changes no pixel of it', { timeout: 180000 }, async () => {
  const g = await openGame({ path: '?seed=ZAC', viewport: { width: 320, height: 180 }, traffic: true });
  try {
    const r = await g.page.evaluate(() => {
      const G = (window as any).__game, v = G.view, info = v.renderer.info, gl = v.renderer.getContext(), S = G.settings;
      v.renderer.setAnimationLoop(null);
      S.set('time.flow', false); S.set('weather.mode', 'clear'); S.set('traffic.density', 1); S.set('graphics.preset', 'high'); S.set('graphics.motion', 0);
      S.set('graphics.antialias', '4'); // a film moves every picture by part of a pixel, so no two are the same
      S.set('graphics.clouds', '0'); // and clouds are painted a little further with every picture
      G.autopilot = () => ({ handbrake: 1 });
      const Pool = Object.getPrototypeOf(G.city.pools.get('box')), cast = Pool.cast;
      const picture = () => { v.refresh(); for (let k = 0; k < 2; k++) G.draw(0, 1000); const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
      return [6.6, 7.5, 9, 13, 17.3, 23].map((hour) => {
        S.set('time.hour', hour);
        G.advance(1);
        // The first picture after a change still settles, and light goes from wall to wall for some fifty more.
        for (let k = 0; k < 60; k++) G.draw(0, 1000);
        picture();
        const a = picture(), few = info.render.triangles;
        Pool.cast = function (this: any) { this.castAll(); };
        const b = picture(), many = info.render.triangles;
        Pool.cast = cast;
        let off = 0;
        for (let i = 0; i < a.length; i++) if (Math.abs(a[i]! - b[i]!) > 3) off++;
        return { hour, off, few, many };
      });
    });
    console.log('   ', r.map((q: any) => `${q.hour} h: ${q.off} pixels differ, ${(q.few / 1e6).toFixed(2)} instead of ${(q.many / 1e6).toFixed(2)} M triangles`).join('; '));
    for (const q of r) assert.equal(q.off, 0, `at ${q.hour} h`);
    assert.ok(r.some((q: any) => q.few < q.many * 0.85), 'and it saves work');
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('graphics: no surface gives an invalid or negative brightness, on the street or in the paint of the car', { timeout: 180000 }, async () => {
  const g = await openGame({ path: '?seed=ZAC', viewport: { width: 640, height: 360 }, traffic: true });
  try {
    const r = await g.page.evaluate(() => {
      const G = (window as any).__game, v = G.view, S = G.settings, out: Record<string, number> = {};
      v.renderer.setAnimationLoop(null);
      S.set('time.flow', false); S.set('traffic.density', 1); S.set('people.density', 1); S.set('graphics.preset', 'high');
      G.autopilot = () => ({ throttle: 0.4 });
      /** Half floats: all exponent bits set is infinite or not a number, the top bit is the sign. */
      const bad = (t: any, side?: number) => {
        const b = new Uint16Array(t.width * t.height * 4);
        v.renderer.readRenderTargetPixels(t, 0, 0, t.width, t.height, b, side);
        let n = 0;
        for (let i = 0; i < b.length; i++) if (i % 4 !== 3 && ((b[i]! & 0x7fff) >= 0x7c00 || ((b[i]! & 0x8000) && (b[i]! & 0x7fff)))) n++;
        return n;
      };
      for (const [hour, weather, seconds] of [[13, 'clear', 2.5], [18.4, 'clear', 3], [22, 'rain', 3], [8, 'fog', 3]] as const) {
        S.set('time.hour', hour); S.set('weather.mode', weather);
        for (let k = 0; k < 40; k++) { G.air.hurry = 9; G.air.preview(0.25); }
        G.advance(seconds);
        v.carMirror.invalidate();
        for (let k = 0; k < 2; k++) G.draw(1 / 60, 1000 + k * 16);
        out[`${weather} at ${hour}`] = bad(v.post.target);
        out[`${weather} at ${hour}, in the paint`] = [0, 1, 2, 3, 4, 5].reduce((n, side) => n + bad(v.carMirror.target, side), 0);
      }
      return out;
    });
    console.log('   ', JSON.stringify(r));
    for (const [where, n] of Object.entries(r)) assert.equal(n, 0, where);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('graphics: every shader stays inside what any graphics card with WebGL 2 must offer', { timeout: 120000 }, async () => {
  const g = await openGame({ path: '?seed=ZAC', viewport: { width: 256, height: 144 }, traffic: true });
  try {
    const r = await g.page.evaluate(() => {
      const G = (window as any).__game, gl = G.view.renderer.getContext() as WebGL2RenderingContext;
      const textures = new Set<number>([gl.SAMPLER_2D, gl.SAMPLER_CUBE, gl.SAMPLER_3D, gl.SAMPLER_2D_ARRAY, gl.SAMPLER_2D_SHADOW, gl.SAMPLER_CUBE_SHADOW]);
      const most = { programs: 0, textures: 0, uniforms: 0, attributes: 0 };
      for (const { program } of G.view.renderer.info.programs) {
        let t = 0, u = 0, a = 0;
        for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) { const x = gl.getActiveUniform(program, i)!; if (textures.has(x.type)) t += x.size; else u += x.size * (x.type === gl.FLOAT_MAT4 ? 4 : x.type === gl.FLOAT_MAT3 ? 3 : 1); }
        for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_ATTRIBUTES); i++) a += gl.getActiveAttrib(program, i)!.type === gl.FLOAT_MAT4 ? 4 : 1;
        most.programs++;
        most.textures = Math.max(most.textures, t); most.uniforms = Math.max(most.uniforms, u); most.attributes = Math.max(most.attributes, a);
      }
      return most;
    });
    console.log('   ', JSON.stringify(r));
    // Windows draws with DirectX and allows 16 textures. The computer that runs these tests allows 32 and would not notice.
    assert.ok(r.programs > 20);
    assert.ok(r.textures <= 16 && r.uniforms <= 224 && r.attributes <= 16);
  } finally { await g.close(); }
});

test('graphics: no base ground shows under the tyres, from the very first pictures on', { timeout: 150000 }, async () => {
  // In the second picture after a start the wheels are still pressed 5 cm into the road: the worst moment there is.
  const g = await openGame({ path: '?seed=6H8DPQ', viewport: { width: 1280, height: 720 }, traffic: true, country: true, asPlayer: true, before: async (context) => {
    await context.addInitScript(() => {
      let game: any;
      Object.defineProperty(window, '__game', { configurable: true, get: () => game, set: (G) => {
        game = G;
        const start = G.start.bind(G);
        G.start = () => {
          const v = G.view, gl = v.renderer.getContext(), out: number[] = [];
          const picture = () => { v.render(1000, 0); const px = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4); gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
          // Without live reflections in the paint, which change from picture to picture.
          G.settings.set('graphics.preset', 'low');
          let t = performance.now();
          G.last = t;
          for (let k = 0; k < 4; k++) {
            G.frame((t += 16));
            picture();
            const a = picture(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
            v.ground.visible = false;
            picture();
            const b = picture();
            v.ground.visible = true;
            // Around the car, below the middle of the picture.
            let n = 0;
            for (let y = 0; y < h * 0.45; y++) for (let x = Math.floor(w * 0.33); x < w * 0.8; x++) { const i = (y * w + x) * 4; if (Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!) > 30) n++; }
            out.push(n);
          }
          (window as any).__seen = out;
          start();
        };
      } });
    });
  } });
  try {
    const seen = await g.page.evaluate(() => (window as any).__seen);
    console.log('   ', `pixels of base ground around the car in the first four pictures: ${seen.join(', ')}`);
    // It used to be 146 to 488. A single pixel can be a hairline seam between two pieces of road.
    assert.equal(seen.length, 4);
    assert.ok(Math.max(...seen) <= 4);
  } finally { await g.close(); }
});

test('graphics: far roads, thinner than a pixel, draw no glowing lines on the horizon', { timeout: 120000 }, async () => {
  const g = await openGame({ path: '?seed=ZAC', viewport: { width: 960, height: 540 } });
  try {
    const r = await g.page.evaluate(() => {
      const G = (window as any).__game, v = G.view, R = v.renderer, S = G.settings, map = G.roads.map, T = v.post.target;
      R.setAnimationLoop(null);
      S.set('graphics.preset', 'high'); S.set('graphics.antialias', '4'); S.set('time.flow', false); S.set('time.hour', 19.25); S.set('weather.mode', 'clear'); S.set('car.headlights', false);
      G.autopilot = () => ({ handbrake: 1 });
      const p = map.point(0, map.lineNear(0, map.unwarp(G.where.x, G.where.z).u) - 9, 130), x = p.x - p.dz * 2, z = p.z + p.dx * 2;
      G.roads.shift(x, z); G.roads.update(x, z, Infinity); G.city.update(x, z, Infinity);
      G.car.place(0, 0, Math.atan2(p.dx, p.dz), map.heightAt(x, z) + 0.75);
      G.advance(0.2);
      // Only the ground, so lamps and lit windows, which may be bright, are not in the picture.
      v.scene.traverse((o: any) => { if (o.material && !o.material.stencilWrite) o.layers.mask = 0; });
      for (let k = 0; k < 2; k++) G.draw(1 / 60, 1000 + k * 16);
      // The unclipped picture around the horizon, as 16 bit numbers: 0x3c00 is 1, and they sort like the brightness they stand for.
      const w = T.width, y = Math.floor(T.height * 0.58), h = Math.floor(T.height * 0.1), px = new Uint16Array(w * h * 4);
      R.readRenderTargetPixels(T, 0, y, w, h, px);
      let glowing = 0, seen = 0;
      for (let i = 0; i < px.length; i += 4) { if (px[i + 1]! > 0) seen++; if (px[i + 1]! > 0x3c00) glowing++; }
      return { glowing, seen: seen / (w * h) };
    });
    console.log('   ', r);
    // The sky is hidden too, so about two thirds are left.
    assert.ok(r.seen > 0.5, 'the ground was drawn');
    assert.equal(r.glowing, 0);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('graphics: walls and streets light each other, and a place keeps its light when you drive on', { timeout: 120000 }, async () => {
  const g = await openGame({ path: '?seed=ZAC', viewport: { width: 480, height: 270 } });
  try {
    const r = await g.page.evaluate(() => {
      const G = (window as any).__game, v = G.view, b = v.bounce, S = G.settings, SIDE = 160;
      v.renderer.setAnimationLoop(null);
      S.set('graphics.preset', 'high'); S.set('time.flow', false); S.set('time.hour', 10); S.set('weather.mode', 'clear');
      Object.assign(G.air.weather, { cloud: 0.1, fog: 0, rain: 0, wet: 0 });
      let t = 1000;
      const settle = () => { b.again(); for (let k = 0; k < 60; k++) G.draw(1 / 60, t += 16); };
      const half = (h: number) => { const s = h >> 15 ? -1 : 1, e = (h >> 10) & 31, f = h & 1023; return e === 31 ? NaN : s * (e ? 2 ** (e - 15) * (1 + f / 1024) : 2 ** -14 * (f / 1024)); };
      /** Light from walls at street level, by place in the world. */
      const read = () => {
        const px = new Uint16Array(SIDE * SIDE * 4), a = b.areas[b.shown], o = G.roads.origin, out = new Map<string, number>();
        v.renderer.readRenderTargetPixels(b.targets[b.shown], 0, 0, SIDE, SIDE, px);
        for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) {
          const k = (j * SIDE + i) * 4, x = a.x + ((i + 0.5) / SIDE - 0.5) * a.z + o.x, z = a.y + ((j + 0.5) / SIDE - 0.5) * a.z + o.z;
          if (Math.max(Math.abs(x - at.x), Math.abs(z - at.z)) < 120) out.set(`${Math.round(x)},${Math.round(z)}`, half(px[k]!) + half(px[k + 1]!) + half(px[k + 2]!));
        }
        return out;
      };
      const at = { x: G.where.x, z: G.where.z };
      settle();
      const first = read(), values = [...first.values()], p = G.car.body.translation(), yaw = G.car.yaw;
      G.car.place(p.x + Math.sin(yaw) * 64, p.z + Math.cos(yaw) * 64, yaw);
      G.settle(); G.cameras.snap(); settle();
      const second = read();
      let same = 0, off = 0;
      for (const [k, a] of first) { const c = second.get(k); if (c === undefined) continue; same++; off += Math.abs(a - c); }
      const mean = values.reduce((a, c) => a + c, 0) / values.length;
      const low = (S.set('graphics.preset', 'low'), G.draw(1 / 60, t += 16), b.strength);
      return { places: values.length, bad: values.filter((q) => !Number.isFinite(q) || q < 0).length, mean, same, off: off / Math.max(1, same) / mean, low, lamps: G.city.lamps.count, lost: G.city.lamps.lost };
    });
    console.log('   ', JSON.stringify(r));
    assert.equal(r.bad, 0, 'light that is no light');
    assert.ok(r.mean > 0.01, 'walls in town send light back');
    assert.ok(r.same > 1000 && r.off < 0.12, `the same places changed by ${(r.off * 100).toFixed(0)} %`);
    assert.equal(r.low, 0, 'the lowest preset does without');
    assert.ok(r.lamps > 100 && r.lost === 0, 'every lamp and shop window finds room');
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
