import * as THREE from 'three';
import { airUniforms } from './air.ts';

/** Surfaces made by art/textures.py. Their place in the list is their number in the shaders. */
export const GROUNDS = ['asphalt', 'asphalt_old', 'pavement', 'granite', 'concrete', 'grass', 'gravel'] as const;
export const WALLS = ['plaster', 'brick', 'stone', 'panel', 'corrugated', 'boards', 'shingles', 'roofing', 'marble', 'bark', 'bark_plane'] as const;
/** Pages with the pictures of all cars, made by art/autos.py; the last three are for the cabins (art/cabinbook.py). */
export const CAR_PAGES = 17;
/** Metres covered by one tile. */
const TILE: Record<(typeof GROUNDS)[number] | (typeof WALLS)[number], number> = {
  asphalt: 3, asphalt_old: 5, pavement: 3, granite: 2.4, concrete: 4, grass: 2, gravel: 2.5,
  plaster: 3, brick: 2.08, stone: 3.2, panel: 3, corrugated: 2, boards: 2.4, shingles: 2, roofing: 4, marble: 2.4, bark: 0.95, bark_plane: 0.95,
};
/** Rooms seen through windows, made by art/rooms.py. The first eight are homes and offices, the others shops. */
export const ROOMS = 16;

const glslList = (name: string, v: readonly number[]) => `const float ${name}[${v.length}] = float[${v.length}](${v.map((x) => x.toFixed(3)).join(', ')});`;
const sampler = (name: string) => `uniform sampler2DArray ${name};`;
/** Colours are stored as square roots, which keeps dark tones fine and is quick to undo. */
/** How deep cracks, joints and blades go, in metres. 0: too fine to be worth following. */
const DEPTH: Record<(typeof GROUNDS)[number] | (typeof WALLS)[number], number> = {
  asphalt: 0, asphalt_old: 0.007, pavement: 0.014, granite: 0.02, concrete: 0, grass: 0.045, gravel: 0.014,
  plaster: 0, brick: 0.02, stone: 0.026, panel: 0.016, corrugated: 0, boards: 0.016, shingles: 0.024, roofing: 0, marble: 0, bark: 0, bark_plane: 0,
};
/**
 * Parallax: the view ray is followed into the joints of a surface until it meets something, and from
 * there a short way towards the sun to see if the edge above throws a shadow. `slide` and `sunSlide` are
 * how far the two rays move over the surface for each share of the depth, in tiles.
 */
const SINK = (stack: string, size: number): string => /* glsl */ `
  float hollow(vec2 q, float kind, float lod) { return clamp((1.0 - textureLod(${stack}N, vec3(q, kind), lod).w) * 2.0, 0.0, 1.0); }
  vec2 sink(vec2 q, float kind, vec2 slide, vec2 sunSlide, float lod, out float open) {
    float was = hollow(q, kind, lod), t = 0.0, before = 0.0; open = 1.0;
    if (was > 0.02) for (int k = 1; k <= 9; k++) {
      t = float(k) / 9.0; float here = hollow(q + slide * t, kind, lod);
      if (here <= t) { float over = t - here; t = mix(before, t, was / max(was + over, 1e-4)); break; }
      was = here - t; before = t;
    }
    if (t > 0.06) { vec2 at = q + slide * t; for (int k = 1; k <= 4; k++) { float up = t * (1.0 - float(k) / 4.6); open = min(open, 1.0 - smoothstep(0.02, 0.16, up - hollow(at + sunSlide * (t - up), kind, lod))); } }
    return slide * t;
  }
  float mipOf(vec2 qx, vec2 qy) { vec2 a = qx * ${size}.0, b = qy * ${size}.0; return max(0.0, 0.5 * log2(max(dot(a, a), dot(b, b))) - 0.6); }`;
export const WALL_PARS = `${sampler('uWall')} ${sampler('uWallN')} ${sampler('uRooms')} ${glslList('WALL_TILE', WALLS.map((w) => TILE[w]))} ${glslList('WALL_DEPTH', WALLS.map((w) => DEPTH[w]))} ${SINK('uWall', 512)}`;
export const GROUND_PARS = `${sampler('uGround')} ${sampler('uGroundN')} ${glslList('GROUND_TILE', GROUNDS.map((g) => TILE[g]))} ${glslList('GROUND_DEPTH', GROUNDS.map((g) => DEPTH[g]))} ${SINK('uGround', 1024)}
  const float GROUND_MEAN[${GROUNDS.length}] = float[${GROUNDS.length}](0.043, 0.07, 0.319, 0.294, 0.317, 0.058, 0.2);`;

const image = async (name: string, side?: number, folder = 'tex'): Promise<ImageBitmap> => {
  const answer = await fetch(`./${folder}/${name}.webp`);
  if (!answer.ok) throw new Error(`Picture ${name} is missing`);
  return createImageBitmap(await answer.blob(), { imageOrientation: 'flipY', colorSpaceConversion: 'none', premultiplyAlpha: 'none', ...(side ? { resizeWidth: side, resizeHeight: side, resizeQuality: 'high' as const } : {}) });
};

/** Loads all surface pictures and sorts them into stacks on the graphics card, so one draw call can use any of them. */
export async function loadSurfaces(renderer: THREE.WebGLRenderer, progress: (share: number) => void): Promise<void> {
  const small = Math.min(renderer.capabilities.maxTextureSize, 8192) < 4096;
  const stacks: [names: readonly string[], size: number, into: 'uGround' | 'uWall'][] = [[GROUNDS, small ? 512 : 1024, 'uGround'], [WALLS, 512, 'uWall']];
  const total = (GROUNDS.length + WALLS.length + CAR_PAGES) * 2 + ROOMS;
  let done = 0;
  const step = <T>(p: Promise<T>): Promise<T> => p.then((v) => { progress(++done / total); return v; });
  const painter = new Painter(renderer);
  const jobs: Promise<void>[] = [];
  for (const [names, size, into] of stacks) {
    const colour = stack(size, names.length, renderer), data = stack(size, names.length, renderer);
    airUniforms[into].value = colour.texture;
    airUniforms[`${into}N`].value = data.texture;
    names.forEach((n, k) => {
      jobs.push(step(image(n, size)).then((b) => painter.colour(b, colour, k)), step(image(`${n}.n`, size * 2)).then((b) => painter.data(b, data, k)));
    });
  }
  const pages = stack(1024, CAR_PAGES, renderer), slopes = stack(1024, CAR_PAGES, renderer);
  airUniforms.uBook.value = pages.texture;
  airUniforms.uBookN.value = slopes.texture;
  for (let k = 0; k < CAR_PAGES; k++) {
    const n = String(k).padStart(2, '0');
    jobs.push(step(image(n, undefined, 'cars/book')).then((b) => painter.page(b, pages, k)), step(image(`${n}.n`, undefined, 'cars/book')).then((b) => painter.data(b, slopes, k)));
  }
  const rooms = stack(512, ROOMS, renderer);
  airUniforms.uRooms.value = rooms.texture;
  for (let k = 0; k < ROOMS; k++) jobs.push(step(image(`rooms/${String(k).padStart(2, '0')}`)).then((b) => painter.colour(b, rooms, k)));
  await Promise.all(jobs);
  painter.dispose();
}

function stack(size: number, layers: number, renderer: THREE.WebGLRenderer): THREE.WebGLArrayRenderTarget {
  const t = new THREE.WebGLArrayRenderTarget(size, size, layers, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()) });
  return t;
}

/** Copies a loaded picture into one layer of a stack. */
class Painter {
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private renderer: THREE.WebGLRenderer;
  private one: THREE.ShaderMaterial;
  private withShare: THREE.ShaderMaterial;
  private four: THREE.ShaderMaterial;
  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    const make = (body: string) => new THREE.ShaderMaterial({ uniforms: { tIn: { value: null } }, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `varying vec2 vUv; uniform sampler2D tIn; void main() { ${body} }` });
    this.one = make('vec3 c = texture2D(tIn, vUv).rgb; c = mix(pow((c + 0.055) / 1.055, vec3(2.4)), c / 12.92, vec3(lessThan(c, vec3(0.04045)))); gl_FragColor = vec4(sqrt(c), 1.0);');
    this.withShare = make('vec4 t = texture2D(tIn, vUv); vec3 c = mix(pow((t.rgb + 0.055) / 1.055, vec3(2.4)), t.rgb / 12.92, vec3(lessThan(t.rgb, vec3(0.04045)))); gl_FragColor = vec4(sqrt(c), t.a);');
    // Four grey pictures side by side become the four channels of one.
    this.four = make('vec2 q = vUv * 0.5; gl_FragColor = vec4(texture2D(tIn, q + vec2(0.0, 0.5)).g, texture2D(tIn, q + 0.5).g, texture2D(tIn, q).g, texture2D(tIn, q + vec2(0.5, 0.0)).g);');
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.one);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }
  colour(b: ImageBitmap, to: THREE.WebGLArrayRenderTarget, layer: number): void { this.paint(this.one, b, to, layer); }
  /** A colour picture whose fourth channel says how much of it is paint. */
  page(b: ImageBitmap, to: THREE.WebGLArrayRenderTarget, layer: number): void { this.paint(this.withShare, b, to, layer); }
  data(b: ImageBitmap, to: THREE.WebGLArrayRenderTarget, layer: number): void { this.paint(this.four, b, to, layer); }
  private paint(m: THREE.ShaderMaterial, b: ImageBitmap, to: THREE.WebGLArrayRenderTarget, layer: number): void {
    const t = new THREE.Texture(b);
    t.flipY = false;
    t.generateMipmaps = false;
    t.minFilter = t.magFilter = THREE.NearestFilter;
    t.needsUpdate = true;
    m.uniforms.tIn!.value = t;
    this.quad.material = m;
    this.renderer.setRenderTarget(to, layer);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    t.dispose();
    b.close();
  }
  dispose(): void { this.one.dispose(); this.withShare.dispose(); this.four.dispose(); this.quad.geometry.dispose(); }
}
