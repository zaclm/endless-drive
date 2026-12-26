/** Paint, glass, rubber and lamps. One material draws a whole car: a number at every point says what it is made of. */
import * as THREE from 'three';
import { patched } from './air.ts';
import { CABIN_STUFF, CAR_STUFF } from './models.ts';

/** Colour (linear), roughness, metal, and how much of the car's own colour it takes. */
type Stuff = readonly [r: number, g: number, b: number, rough: number, metal: number, tint: number];
const CARS: Record<(typeof CAR_STUFF)[number], Stuff> = {
  paint: [1, 1, 1, 0.2, 0, 1], gap: [0.004, 0.004, 0.004, 0.95, 0, 0], trim: [0.014, 0.014, 0.015, 0.62, 0, 0], gloss: [0.006, 0.006, 0.007, 0.09, 0, 0], chrome: [0.72, 0.73, 0.75, 0.1, 1, 0],
  glass: [0.012, 0.015, 0.017, 0.03, 0, 0], lens: [0.3, 0.31, 0.33, 0.04, 0.6, 0], head: [0.85, 0.85, 0.82, 0.12, 0.2, 0], red: [0.055, 0.002, 0.002, 0.06, 0, 0], tail: [0.32, 0.008, 0.006, 0.12, 0, 0],
  left: [0.4, 0.13, 0.01, 0.2, 0, 0], right: [0.4, 0.13, 0.01, 0.2, 0, 0], rubber: [0.014, 0.014, 0.0145, 0.88, 0, 0], rim: [0.46, 0.47, 0.49, 0.24, 1, 0], steel: [0.38, 0.38, 0.39, 0.32, 1, 0],
  caliper: [0.5, 0.012, 0.01, 0.3, 0, 0], plate: [0.72, 0.72, 0.68, 0.45, 0, 0], mirror: [0.75, 0.78, 0.8, 0.02, 1, 0], liner: [0.005, 0.005, 0.005, 1, 0, 0], cloth: [0.62, 0.63, 0.63, 0.7, 0, 0], reverse: [0.55, 0.55, 0.57, 0.15, 0, 0], amber: [0.5, 0.2, 0.02, 0.25, 0, 0],
};
const CABIN: Record<(typeof CABIN_STUFF)[number], Stuff> = {
  dash: [1, 1, 1, 0.72, 0, 1], soft: [1, 1, 1, 0.52, 0, 2], lining: [0.36, 0.35, 0.33, 0.96, 0, 0], accent: [1, 1, 1, 0.3, 0.8, 3], gloss: [0.007, 0.007, 0.008, 0.1, 0, 0], black: [0.014, 0.014, 0.015, 0.55, 0, 0], chrome: [0.72, 0.73, 0.75, 0.12, 1, 0],
  carpet: [0.017, 0.017, 0.018, 1, 0, 0], cloth: [0.04, 0.038, 0.037, 0.95, 0, 0], thread: [0.42, 0.37, 0.3, 0.8, 0, 0], mirror: [0.72, 0.75, 0.78, 0.02, 1, 0], metal: [0.42, 0.42, 0.44, 0.34, 1, 0], red: [0.45, 0.012, 0.01, 0.4, 0, 0], belt: [0.02, 0.02, 0.022, 0.85, 0, 0],
};
const table = (name: string, list: readonly Stuff[], from: number, to: number): string =>
  `const vec${to - from} ${name}[${list.length}] = vec${to - from}[${list.length}](${list.map((s) => `vec${to - from}(${s.slice(from, to).map((v) => v.toFixed(4)).join(',')})`).join(',')});`;
const tables = (list: readonly Stuff[]): string => `${table('STUFF', list, 0, 4)}\n${table('STUFF2', list, 4, 6)}`;
const id = (n: (typeof CAR_STUFF)[number]): string => `${CAR_STUFF.indexOf(n)}`;

/** Road dust: more towards the ground and behind the wheels. */
const DUST = /* glsl */ `
  float dust(vec3 at, float n) { return (0.38 * smoothstep(0.62, 0.16, at.y) + 0.04) * (0.4 + 0.9 * n); }`;

/** Lights of a car. aLook.x: driving with its lamps on, y: which indicator, z: the brake pedal. */
const LAMPS = (glow: string): string => /* glsl */ `
  { vec4 g = ${glow}; vec3 lamp = vec3(0.0);
    if (kind == ${id('head')}) lamp = vec3(1.0, 0.95, 0.86) * g.x;
    else if (kind == ${id('tail')}) lamp = vec3(1.0, 0.03, 0.015) * g.y;
    else if (kind == ${id('red')}) lamp = vec3(0.5, 0.006, 0.004) * g.y * 0.12;
    else if (kind == ${id('left')} || kind == ${id('amber')}) lamp = vec3(1.0, 0.36, 0.02) * g.z;
    else if (kind == ${id('right')}) lamp = vec3(1.0, 0.36, 0.02) * g.w;
    else if (kind == ${id('lens')}) lamp = vec3(1.0, 0.95, 0.86) * g.x * 0.05;
    totalEmissiveRadiance += lamp; }`;

const VERTEX = 'attribute vec2 aBake; varying float vBake; flat varying float vStuff; varying vec3 vPlace;';
const PASS = 'vBake = aBake.x / 255.0; vStuff = aBake.y; vPlace = position;';

/** All other cars. The wheels turn in the shader: aLook.w is how far they have rolled, in turns of a circle. */
export function fleetMaterial(): THREE.MeshStandardMaterial {
  return patched(new THREE.MeshStandardMaterial({ roughness: 0.5 }), 'fleet', {
    vertexPars: `${VERTEX} attribute vec3 aHub; attribute vec4 aLook; varying vec4 vLook;`,
    shape: 'if (aHub.z > 0.5) { vec2 q = transformed.yz - aHub.xy; float c = cos(aLook.w), s = sin(aLook.w); transformed.yz = aHub.xy + vec2(q.x * c - q.y * s, q.x * s + q.y * c); }',
    turn: 'if (aHub.z > 0.5) { float c = cos(aLook.w), s = sin(aLook.w); objectNormal.yz = vec2(objectNormal.y * c - objectNormal.z * s, objectNormal.y * s + objectNormal.z * c); }',
    vertex: `${PASS} vLook = aLook;`,
    pars: `varying float vBake; flat varying float vStuff; varying vec3 vPlace; varying vec4 vLook; ${tables(CAR_STUFF.map((n) => CARS[n]))} ${DUST} int kind; float gR; float gM;`,
    colour: /* glsl */ `
      { kind = int(vStuff + 0.5); vec4 s = STUFF[kind]; vec2 t = STUFF2[kind]; vec3 own = diffuseColor.rgb;
        diffuseColor.rgb = t.y > 0.5 ? own : s.rgb; gR = s.w; gM = t.x; gCavity = vBake; gRim = 0.3;
        float n = texture2D(uNoise, vPlace.zy * 0.7 + own.rg).r, dirt = kind == ${id('glass')} ? 0.0 : dust(vPlace, n);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.115, 0.095), dirt * 0.5); gR = mix(gR, 0.8, dirt * 0.8);
        // Light upholstery and a dark dash behind the glass, just enough to look like a cabin.
        if (kind == ${id('glass')}) diffuseColor.rgb += vec3(0.02, 0.019, 0.017) * smoothstep(1.28, 1.02, vPlace.y) * n; }`,
    rough: 'roughnessFactor = gR;',
    metal: 'metalnessFactor = gM;',
    emissive: LAMPS('vec4(vLook.x * (0.7 + 5.0 * uNight), vLook.x * (0.25 + 1.1 * uNight) + vLook.z * 6.0, 1.0 - step(0.5, abs(vLook.y - 5.0)), 1.0 - step(0.5, abs(vLook.y - 6.0))) * vec4(1.0, 1.0, 5.0, 5.0)'),
  });
}

/** The lamps of the player's car: head, tail, left, right. */
export const ownLamps = { value: new THREE.Vector4() };

/** The player's car, seen from close by: clear varnish over a colour with fine flakes in it. */
export function ownMaterial(): THREE.MeshPhysicalMaterial {
  const m = patched(new THREE.MeshPhysicalMaterial({ color: 0x9c1f24, roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.025 }), 'own', {
    cube: true,
    vertexPars: VERTEX, vertex: PASS,
    pars: `varying float vBake; flat varying float vStuff; varying vec3 vPlace; uniform vec4 uOwnLamps; ${tables(CAR_STUFF.map((n) => CARS[n]))} ${DUST} int kind; float gR; float gM; float gCoat;`,
    colour: /* glsl */ `
      { kind = int(vStuff + 0.5); vec4 s = STUFF[kind]; vec2 t = STUFF2[kind]; vec3 own = diffuseColor.rgb; bool painted = kind == ${id('paint')};
        diffuseColor.rgb = painted ? own : s.rgb; gR = painted ? 0.42 : s.w; gM = painted ? 0.55 : t.x; gCavity = kind == ${id('rim')} || kind == ${id('steel')} ? sqrt(vBake) : vBake; gCoat = painted || kind == ${id('gloss')} || kind == ${id('red')} || kind == ${id('tail')} ? 1.0 : 0.0;
        float n = texture2D(uNoise, vPlace.zy * 0.7).r, dirt = dust(vPlace, n) * 0.6;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.115, 0.095), dirt * 0.4); gR = mix(gR, 0.8, dirt * 0.5); gCoat *= 1.0 - dirt * 0.8;
        // Colour runs a little darker where the surface turns away, as metallic paint does.
        if (painted) diffuseColor.rgb *= 0.72 + 0.5 * abs(dot(normalize(vNormal), normalize(vFogView))); }`,
    rough: 'roughnessFactor = gR;',
    metal: 'metalnessFactor = gM;',
    normal: /* glsl */ `
      if (kind == ${id('paint')}) { float near = 1.0 - smoothstep(3.0, 11.0, length(vFogView)); if (near > 0.0) {
        vec3 c = floor(vPlace * 700.0); vec3 f = fract(sin(vec3(dot(c, vec3(127.1, 311.7, 74.7)), dot(c, vec3(269.5, 183.3, 246.1)), dot(c, vec3(113.5, 271.9, 124.6)))) * 43758.5453) - 0.5; normal = normalize(normal + f * 0.075 * near); } }`,
    physical: 'material.clearcoat *= gCoat;',
    emissive: LAMPS('uOwnLamps'),
  });
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.uniforms.uOwnLamps = ownLamps; };
  return m;
}

/** Windows and lamp covers: mostly mirror, a little tint. */
export function glassMaterial(): THREE.MeshStandardMaterial {
  return patched(new THREE.MeshStandardMaterial({ color: 0x05080a, roughness: 0.03, transparent: true, opacity: 0.42, depthWrite: false }), 'glass', {
    cube: true,
    vertexPars: VERTEX, vertex: PASS, pars: 'varying float vBake; flat varying float vStuff; varying vec3 vPlace;',
    colour: `if (int(vStuff + 0.5) == ${id('lens')}) diffuseColor = vec4(0.4, 0.42, 0.45, 0.1);`,
    // What the pane mirrors is added at full strength, however clear the pane is.
    last: '{ vec3 shine = reflectedLight.directSpecular + reflectedLight.indirectSpecular; float a = clamp(diffuseColor.a + max(shine.r, max(shine.g, shine.b)), diffuseColor.a, 1.0); outgoingLight = ((totalDiffuse) * diffuseColor.a + shine) / a; diffuseColor.a = a; }',
  });
}

/** The cabin. Colours of dash, seats and trim come from the car; bright wood grain if it has any. */
export function cabinMaterial(): THREE.MeshStandardMaterial & { own: { dash: THREE.Color; soft: THREE.Color; accent: THREE.Color; wood: { value: number }; glow: { value: number } } } {
  const own = { dash: new THREE.Color(0x23262b), soft: new THREE.Color(0x3a322c), accent: new THREE.Color(0xb8bcc2), wood: { value: 0 }, glow: { value: 0 } };
  const m = patched(new THREE.MeshStandardMaterial({ roughness: 0.7 }), 'cabin', {
    cube: true,
    vertexPars: VERTEX, vertex: PASS,
    pars: `varying float vBake; flat varying float vStuff; varying vec3 vPlace; uniform vec3 uDash; uniform vec3 uSeat; uniform vec3 uAccent; uniform float uWood; uniform float uCabinGlow; ${tables(CABIN_STUFF.map((n) => CABIN[n]))} int kind; float gR; float gM; float gGrain;`,
    colour: /* glsl */ `
      { kind = int(vStuff + 0.5); vec4 s = STUFF[kind]; vec2 t = STUFF2[kind];
        vec3 c = t.y < 0.5 ? s.rgb : t.y < 1.5 ? uDash : t.y < 2.5 ? uSeat : uAccent; gR = s.w; gM = t.x; gGrain = 0.0;
        vec2 q = vPlace.xy + vPlace.zz * vec2(0.7, 0.4);
        if (t.y > 2.5 && uWood > 0.5) { float ring = texture2D(uNoise, vec2(vPlace.x * 0.6, vPlace.y * 7.0 + vPlace.z * 3.0)).r; c = mix(vec3(0.05, 0.017, 0.006), vec3(0.26, 0.1, 0.035), smoothstep(0.25, 0.75, ring)); gM = 0.0; gR = 0.16; }
        if (kind == 0) gGrain = 0.1; else if (kind == 1) gGrain = 0.14; else if (kind == 8 || kind == 2 || kind == 7) { gGrain = 0.3; c *= 0.85 + 0.3 * texture2D(uNoise, q * 9.0).b; }
        diffuseColor.rgb = c;
        // Eyes get used to the inside of a car, so it is lit more than a meter would say. Most near the windows.
        gCavity = vBake * (1.2 + 0.9 * smoothstep(0.1, 0.9, vPlace.z)); gShine = kind == 10 ? 1.0 : 0.22; }`,
    rough: 'roughnessFactor = gR;',
    metal: 'metalnessFactor = gM;',
    normal: /* glsl */ `
      if (gGrain > 0.0) { vec2 q = vPlace.xy + vPlace.zz * vec2(0.7, 0.4); vec2 g = texture2D(uNoise, q * 11.0).rg + 0.6 * texture2D(uNoise, q * 27.0).ba - 0.8; normal = normalize(normal + (viewMatrix * vec4(g.x, g.y, g.x - g.y, 0.0)).xyz * gGrain); }`,
    // At night the lit dials and the screen lift the cabin out of the dark.
    emissive: 'totalEmissiveRadiance += diffuseColor.rgb * (1.0 - gM) * uCabinGlow * vec3(1.0, 0.86, 0.7) * smoothstep(0.2, 0.9, vBake) * smoothstep(-0.6, 0.5, vPlace.z);',
  }) as THREE.MeshStandardMaterial & { own: typeof own };
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => { base.call(m, s, r); Object.assign(s.uniforms, { uDash: { value: own.dash }, uSeat: { value: own.soft }, uAccent: { value: own.accent }, uWood: own.wood, uCabinGlow: own.glow }); };
  m.own = own;
  return m;
}
