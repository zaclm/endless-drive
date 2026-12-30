import * as THREE from 'three';
import { patched } from './air.ts';
import { GROUND_PARS, WALL_PARS, WALLS } from './surfaces.ts';
import { WATER_LAST, WATER_NORMAL, WATER_PARS, WATER_ROUGH } from './water.ts';

// Buildings ------------------------------------------------------------------------

/**
 * One material for every wall and roof. A tower is a box of ten triangles; everything on it is
 * worked out per pixel. Windows are set back into the wall: the view ray is followed into the
 * hollow, so frames, sills and the sides of the opening move against each other as you drive by.
 * Behind the glass it goes on into a furnished room (see art/rooms.py).
 */
export function facadeMaterial(): THREE.MeshStandardMaterial {
  return patched(new THREE.MeshStandardMaterial({ roughness: 0.85 }), 'facade', {
    vertexPars: /* glsl */ `
      attribute vec4 aLook; flat varying vec4 vLook; varying vec3 vWall; varying vec2 vSize; varying float vBase; varying float vSlope; varying vec3 vAlong;`,
    vertex: /* glsl */ `
      vLook = aLook;
      vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      vec3 metres = position * size, along;
      vBase = instanceMatrix[3].y;
      vSlope = normal.y;
      // vWall: along the wall, up the wall, and 1 on roofs.
      if (abs(normal.y) > 0.9) { vWall = vec3(metres.xz, 1.0); vSize = size.xz; along = vec3(1.0, 0.0, 0.0); }
      else if (aLook.w > 0.5) { float a = atan(position.x, position.z); vWall = vec3(a * size.x * 0.5, metres.y, 0.0); vSize = vec2(size.x * 3.1416, size.y); along = vec3(normal.z, 0.0, -normal.x); }
      else if (abs(normal.x) > abs(normal.z)) { vWall = vec3(metres.z * -sign(normal.x), metres.y, 0.0); vSize = vec2(size.z, size.y); along = vec3(0.0, 0.0, -sign(normal.x)); }
      else { vWall = vec3(metres.x * sign(normal.z), metres.y, 0.0); vSize = vec2(size.x, size.y); along = vec3(sign(normal.z), 0.0, 0.0); }
      vAlong = (modelViewMatrix * vec4(mat3(instanceMatrix) * (along / (size * size + 1e-6) * size), 0.0)).xyz;`,
    pars: /* glsl */ `
      flat varying vec4 vLook; varying vec3 vWall; varying vec2 vSize; varying float vBase; varying float vSlope; varying vec3 vAlong;
      ${WALL_PARS}
      float gRough = 0.86; float gMetal = 0.0; vec3 gLit = vec3(0.0); vec2 gTilt = vec2(0.0); vec3 gFace = vec3(0.0, 0.0, 1.0); vec3 gT; vec3 gB;
      float gNear = 0.0; vec2 gSlide = vec2(0.0); vec2 gSunSlide = vec2(0.0);
      const float PLASTER = 0.0, BRICK = 1.0, STONE = 2.0, PANEL = 3.0, RIBS = 4.0, BOARDS = 5.0, SHINGLES = 6.0, ROOFING = 7.0, MARBLE = 8.0;
      /** Lays a surface on the wall: colour factor (about 1 on average), and its bumps, roughness and cracks into the globals. */
      vec3 cover(float kind, vec2 at, float fine) {
        vec2 q = at / WALL_TILE[int(kind)], qx = dFdx(q), qy = dFdy(q); float deep = WALL_DEPTH[int(kind)] * gNear * step(0.001, fine); vec3 c; vec4 n = vec4(0.5, 0.5, 0.9, 1.0);
        if (deep > 0.0) {
          float open, k = deep / WALL_TILE[int(kind)]; q += sink(q, kind, gSlide * k, gSunSlide * k, mipOf(qx, qy), open); gSunGate = min(gSunGate, mix(1.0, open, 0.8 * gNear));
          c = textureGrad(uWall, vec3(q, kind), qx, qy).rgb; n = textureGrad(uWallN, vec3(q, kind), qx, qy);
        } else { c = texture(uWall, vec3(q, kind)).rgb; if (fine > 0.0) n = texture(uWallN, vec3(q, kind)); }
        if (fine > 0.0) { gTilt = (n.xy * 2.0 - 1.0) * fine; gRough = mix(0.85, n.z, fine); gCavity *= mix(1.0, n.w, fine); }
        return c * c * 2.0;
      }
      /** The picture of a room, seen from \`from\` on the glass (0..1 across and up) along \`way\` (sizes of the window per window depth). */
      vec3 look(vec2 from, vec2 way, float deep, float which, float lod) {
        vec2 safe = mix(way, vec2(1e-4), vec2(lessThan(abs(way), vec2(1e-4)))), side = (step(vec2(0.0), safe) - from) / safe;
        float t = min(min(side.x, side.y), deep), z = t / deep;
        vec2 p = from + way * t - 0.5;
        vec3 c = textureLod(uRooms, vec3(0.5 + p / (1.0 + z) * 0.985, which), lod).rgb;
        return c * c;
      }`,
    colour: /* glsl */ `
      {
        int look1 = int(vLook.x + 0.5);
        float seed = vLook.y, dist = length(vFogView);
        vec3 wall = diffuseColor.rgb;
        float up = vWall.y + vBase;
        vec2 px = fwidth(vWall.xy) + 1e-5;
        vec3 face = normalize(vNormal);
        gT = normalize(vAlong); gB = cross(face, gT);
        vec3 eye = -vFogView / dist; vec3 seen3 = vec3(dot(eye, gT), dot(eye, gB), max(dot(eye, face), 0.04));
        // How far the view slides along the wall for every metre it goes in.
        vec2 lean = -seen3.xy / seen3.z;
        if (uFine > 2.5) {
          gNear = 1.0 - smoothstep(11.0, 20.0, dist); vec3 sunV = mat3(viewMatrix) * uSunward;
          gSlide = -seen3.xy / max(seen3.z, 0.16); gSunSlide = vec2(dot(sunV, gT), dot(sunV, gB)) / max(dot(sunV, face), 0.2);
        }
        float close = (1.0 - smoothstep(90.0, 170.0, dist)) * step(0.5, uFine), fine = (1.0 - smoothstep(35.0, 110.0, dist)) * min(uFine, 1.0);
        float pick = hash1(vec2(seed * 91.7, 3.1));
        if (vWall.z > 0.5 && look1 != 8) {
          vec3 felt = cover(ROOFING, vWall.xy, fine);
          wall = (look1 == 0 ? wall : mix(vec3(0.2, 0.2, 0.205), wall, 0.16)) * mix(vec3(1.0), felt, 0.8);
          vec2 e = vSize * 0.5 - abs(vWall.xy);
          if (look1 != 0 && look1 != 6) wall = mix(vec3(0.34, 0.33, 0.31), wall, smoothstep(0.35, 0.35 + px.x * 2.0, min(e.x, e.y)));
          gB = -gB;
        } else if (look1 == 8) {
          if (vSlope < 0.05) wall = vec3(0.66, 0.64, 0.6) * cover(BOARDS, vWall.xy, fine);
          else wall *= cover(SHINGLES, vec2(vWall.x, vWall.y * 1.7), fine);
        } else if (look1 == 0) {
          wall *= vSize.x > 1.2 && vSize.y > 0.7 ? cover(PLASTER, vec2(vWall.x, up), fine) : vec3(1.0);
          gRough = max(gRough, 0.7);
        } else if (look1 == 6) {
          wall *= cover(RIBS, vec2(vWall.x, up), fine);
          gMetal = 0.25;
          wall *= 0.86 + 0.28 * texture2D(uNoise, vec2(vWall.x * 0.02, up * 0.004) + seed).r;
          if (vBase < 1.0 && vSize.x > 14.0 && vSize.y > 5.0) {
            float n = floor(vSize.x / 9.0), cell = vSize.x / n, fu = fract((vWall.x + vSize.x * 0.5) / cell), id = floor((vWall.x + vSize.x * 0.5) / cell);
            float there = step(0.35, hash1(vec2(id, seed * 77.0))), door = span(fu, 0.28, 0.72, px.x / cell) * (1.0 - smoothstep(4.0 - px.y, 4.0 + px.y, vWall.y)) * there;
            float frame = span(fu, 0.262, 0.738, px.x / cell) * (1.0 - smoothstep(4.2 - px.y, 4.2 + px.y, vWall.y)) * there - door;
            float slat = fract(vWall.y / 0.24);
            vec3 shut = mix(vec3(0.5, 0.51, 0.5), vec3(0.16, 0.24, 0.32), step(0.6, hash1(vec2(id, seed * 13.0))));
            wall = mix(wall, shut * mix(1.0, 0.72 + 0.28 * smoothstep(0.0, 0.2, slat), fine), door); wall = mix(wall, vec3(0.1), clamp(frame, 0.0, 1.0));
            gTilt = mix(gTilt, vec2(0.0, (slat < 0.16 ? 0.7 : -0.05) * fine), door); gMetal *= 1.0 - door;
            float win = span(fract(vWall.x / 2.4), 0.05, 0.95, px.x / 2.4) * span(vWall.y / vSize.y, 0.66, 0.8, px.y / vSize.y);
            wall = mix(wall, vec3(0.05), win); gRough = mix(gRough, 0.12, win); gTilt *= 1.0 - win;
            gLit = vec3(1.0, 0.86, 0.6) * step(0.45, hash1(vec2(floor(vWall.x / 2.4), 3.0) + seed * 40.0)) * win * uNight * 0.8;
          }
        } else {
          // Floors of windows. First the measures of this kind of house, in metres.
          float storey = look1 == 7 ? 2.95 : look1 == 3 ? 3.7 : 3.3;
          float bay = look1 == 1 ? 2.6 : look1 == 2 ? 3.0 : look1 == 3 ? 1.6 : look1 == 4 ? 1.8 : look1 == 5 ? 4.2 : look1 == 9 ? 2.5 : 2.7;
          bay *= 0.9 + 0.35 * seed;
          float street = vLook.z > 0.5 && vBase < 1.0 ? 4.5 : 0.0;
          bool shop = street > 0.0 && up < street;
          float n = max(1.0, floor(vSize.x / (shop ? 4.5 : bay))), cell = vSize.x / n;
          vec2 at = vec2((vWall.x + vSize.x * 0.5) / cell, shop ? up / street : (up - street) / storey), size2 = vec2(cell, shop ? street : storey);
          vec2 id = floor(at), f = fract(at), w = px / size2;
          float h = hash1(id + seed * 137.0), h2 = hash1(id.yx * 1.7 + seed * 53.0);
          // The opening: left, bottom, right, top as shares of the cell; how deep it is; frame width; panes across and up.
          vec4 hole; float deep = 0.16, bar = 0.05; vec2 panes = vec2(1.0); float kind = PLASTER; vec3 frame = vec3(0.09, 0.095, 0.1); float tint = 0.0; bool blank = false;
          if (shop && vLook.z > 1.5) { hole = vec4(0.1, 0.2, 0.9, 0.68); deep = 0.2; bar = 0.05; panes = vec2(4.0, 1.0); kind = BOARDS; frame = vec3(0.62, 0.58, 0.48); }
          else if (shop) { hole = vec4(0.055, 0.1, 0.945, 0.7); deep = 0.28; bar = 0.06; panes = vec2(3.0, 1.0); kind = pick < 0.4 ? MARBLE : pick < 0.7 ? STONE : look1 == 9 ? BRICK : PANEL; frame = mix(vec3(0.045), vec3(0.3, 0.2, 0.11), step(0.75, pick)); }
          else if (look1 == 9) { hole = vec4(0.27, 0.24, 0.73, 0.82); deep = 0.2; panes = vec2(1.0, 2.0); kind = BRICK; frame = pick < 0.5 ? vec3(0.62, 0.6, 0.55) : vec3(0.07, 0.08, 0.075); }
          else if (look1 == 7) { hole = vec4(0.27, 0.3, 0.73, 0.78); deep = 0.09; panes = vec2(2.0, 2.0); kind = BOARDS; frame = vec3(0.75); blank = h2 < 0.24; }
          else if (look1 == 2) { hole = vec4(0.0, 0.32, 1.0, 0.86); deep = 0.14; kind = PANEL; bar = 0.04; tint = 0.1; }
          else if (look1 == 3) { hole = vec4(0.0, 0.0, 1.0, 1.0); deep = 0.05; bar = 0.035; kind = PANEL; tint = 0.24; frame = vec3(0.2, 0.21, 0.22); }
          else if (look1 == 4) { hole = vec4(0.26, 0.03, 1.0, 0.95); deep = 0.42; kind = STONE; tint = 0.12; }
          else if (look1 == 5) { hole = vec4(0.05, 0.08, 0.95, 1.0); deep = 1.25; panes = vec2(3.0, 1.0); bar = 0.06; kind = PLASTER; frame = vec3(0.5); }
          else { hole = vec4(0.2, 0.24, 0.8, 0.84); kind = pick < 0.45 ? STONE : pick < 0.75 ? PLASTER : PANEL; panes = vec2(2.0, 1.0); bar = 0.045; }
          float inside = blank ? 0.0 : span(f.x, hole.x, hole.z, w.x) * span(f.y, hole.y, hole.w, w.y);
          vec2 flat2 = vec2(vWall.x, up);
          vec3 tone = shop && kind != BRICK ? mix(vec3(0.2, 0.2, 0.21), wall, kind == STONE ? 0.8 : kind == MARBLE ? 0.12 : 0.25) : wall;
          // Old wooden shop fronts: green, blue, wine red, ochre or teal.
          if (shop && vLook.z > 1.5) tone = pick < 0.24 ? vec3(0.032, 0.07, 0.046) : pick < 0.46 ? vec3(0.03, 0.048, 0.09) : pick < 0.66 ? vec3(0.105, 0.028, 0.028) : pick < 0.82 ? vec3(0.29, 0.19, 0.08) : vec3(0.036, 0.082, 0.086);

          // The wall itself, with sills, lintels, bands between floors, and rain streaks under the windows.
          vec3 skin = tone * cover(kind, flat2, fine);
          float streak = texture2D(uNoise, vec2(vWall.x * 0.31 + seed, up * 0.013)).g;
          skin *= 0.86 + 0.24 * texture2D(uNoise, vec2(vWall.x, up) * 0.017 + seed).r;
          skin *= 1.0 - 0.32 * smoothstep(0.5, 0.75, streak) * smoothstep(hole.y - 0.3, hole.y, f.y) * step(f.y, hole.y) * span(f.x, hole.x, hole.z, w.x);
          if (!shop && (look1 == 9 || look1 == 1 || look1 == 7) && !blank) {
            float rim = look1 == 7 ? 0.045 : 0.03, sill = span(f.x, hole.x - rim, hole.z + rim, w.x) * span(f.y, hole.y - (look1 == 7 ? 0.04 : 0.055), hole.y, w.y), lintel = span(f.x, hole.x - rim, hole.z + rim, w.x) * span(f.y, hole.w, hole.w + (look1 == 9 ? 0.085 : 0.03), w.y);
            float jambs = look1 == 7 ? span(f.x, hole.x - rim, hole.z + rim, w.x) * span(f.y, hole.y, hole.w, w.y) - inside : 0.0, trim = clamp(sill + lintel + jambs, 0.0, 1.0);
            vec3 trimmed = look1 == 7 ? vec3(0.74, 0.73, 0.7) : look1 == 9 ? vec3(0.5, 0.46, 0.39) : tone * 1.12;
            skin = mix(skin, trimmed * (0.92 + 0.16 * streak), trim); gTilt = mix(gTilt, vec2(0.0, sill * 0.35 * smoothstep(hole.y - 0.02, hole.y, f.y)), trim * fine);
            // The shadow right under a sill that sticks out.
            skin *= 1.0 - 0.45 * fine * span(f.x, hole.x - rim, hole.z + rim, w.x) * smoothstep(hole.y - 0.085, hole.y - 0.056, f.y) * step(f.y, hole.y - 0.055);
          }
          if (shop) {
            // Sign board above the panes, plinth below.
            float board = span(f.y, 0.72, 0.965, w.y); skin = mix(skin, vLook.z > 1.5 ? tone * 0.8 : mix(vec3(0.05), tone, 0.25), board * 0.85); gTilt *= 1.0 - board; gRough = mix(gRough, 0.45, board);
            skin *= 1.0 - 0.5 * smoothstep(0.985, 0.999, f.y);
          }
          float base = vBase < 1.0 ? 1.0 : 0.0;
          skin *= mix(1.0, 0.6 + 0.4 * smoothstep(0.0, 1.6, vWall.y + 0.7 * (streak - 0.5)), base);
          // Coping along the top edge.
          float edgeTop = vSize.y - vWall.y; skin *= 1.0 - 0.4 * fine * smoothstep(0.62, 0.55, edgeTop) * smoothstep(0.45, 0.52, edgeTop);

          if (inside > 0.0) {
            vec2 tiltWall = gTilt; float roughWall = gRough, cavityWall = gCavity, gateWall = gSunGate; gSunGate = 1.0;
            vec2 p = f * size2, lo = hole.xy * size2, hi = hole.zw * size2, q = p + lean * deep * close;
            vec3 c; vec2 cut = clamp(q, lo, hi);
            // Where sunlight comes in: its slant along the wall for every metre of depth.
            vec3 sunT = vec3(dot((viewMatrix * vec4(uSunward, 0.0)).xyz, gT), dot((viewMatrix * vec4(uSunward, 0.0)).xyz, gB), max(dot((viewMatrix * vec4(uSunward, 0.0)).xyz, face), 0.02));
            if (close > 0.0 && (q.x < lo.x || q.x > hi.x || (q.y < lo.y) || q.y > hi.y)) {
              // The ray meets the side of the opening before it gets to the glass.
              vec2 way = lean * close, side = vec2(way.x > 0.0 ? hi.x - p.x : p.x - lo.x, way.y > 0.0 ? hi.y - p.y : p.y - lo.y) / max(abs(way), vec2(1e-4));
              bool cheek = side.x < side.y; float t = min(side.x, side.y); vec2 there = p + way * t;
              c = tone * (look1 == 7 ? 1.3 : 0.92);
              gTilt = vec2(0.0); gFace = cheek ? vec3(-sign(way.x), 0.0, 0.12) : vec3(0.0, -sign(way.y), 0.12);
              gCavity = mix(0.75, 0.35, t / deep) * (!cheek && way.y > 0.0 ? 0.7 : 1.0); gRough = 0.8;
              vec2 lightAt2 = there + sunT.xy / sunT.z * t; gSunGate = step(lo.x - 0.01, lightAt2.x) * step(lightAt2.x, hi.x + 0.01) * step(lightAt2.y, hi.y + 0.01) * step(lo.y - 0.01, lightAt2.y);
            } else {
              vec2 lit2 = cut + sunT.xy / sunT.z * deep, soft = vec2(0.03 + deep * 0.05);
              gSunGate = mix(1.0, smoothstep(lo.x - soft.x, lo.x + soft.x, lit2.x) * smoothstep(hi.x + soft.x, hi.x - soft.x, lit2.x) * smoothstep(hi.y + soft.y, hi.y - soft.y, lit2.y), close);
              gCavity = mix(0.9, 0.55 + 0.45 * smoothstep(0.0, 0.3 + deep * 0.4, min(min(cut.x - lo.x, hi.x - cut.x), hi.y - cut.y)), close); gTilt = vec2(0.0);
              vec2 g = (cut - lo) / (hi - lo), gw = px / (hi - lo);
              // Frame round the glass and bars between the panes.
              vec2 pane = fract(g * panes), pw = gw * panes, thick = bar / ((hi - lo) / panes);
              float glass = span(pane.x, thick.x, 1.0 - thick.x, pw.x) * span(pane.y, thick.y, 1.0 - thick.y, pw.y);
              float solid = 0.0;
              if (look1 == 3) { solid = 1.0 - smoothstep(0.215 - w.y, 0.215 + w.y, f.y); glass = min(glass, span(abs(f.y - 0.215), bar / storey * 0.6, 1.0, w.y)); }
              if (look1 == 5) { float back = span(g.x, 0.1, 0.9, gw.x) * (1.0 - smoothstep(0.78 - gw.y, 0.78 + gw.y, g.y)); solid = 1.0 - back; }
              // Panes are never quite flat: each one catches the sky a little differently.
              vec2 paneId = id * panes + floor(g * panes); vec2 warp = (vec2(hash1(paneId + 3.1), hash1(paneId + 7.7)) - 0.5) * (look1 == 3 ? 0.022 : 0.014) * close;
              // Behind the glass: a blind, a curtain, or the room.
              float deepRoom = shop ? 5.0 : 4.2; vec2 open = shop ? vec2(cell, 3.6) : vec2(max(cell, 2.4), storey);
              float roomId = floor(hash1(vec2(id.x, seed * 31.0) + (shop ? 0.0 : id.y * 3.7)) * 7.999) + (shop ? 8.0 : 0.0); if (!shop && (look1 == 2 || look1 == 3 || look1 == 4)) roomId = 4.0 + mod(roomId, 4.0);
              vec2 from = vec2((cut.x - (cell - open.x) * 0.5) / open.x, (cut.y - (shop ? 0.3 : 0.1)) / open.y);
              float flip = step(0.5, hash1(id + 9.3)); vec2 way = lean / open; if (flip > 0.5) { from.x = 1.0 - from.x; way.x = -way.x; }
              float lod = log2(max(px.x / open.x, px.y / open.y) * 512.0);
              vec3 room = look(clamp(from, 0.001, 0.999), way * close, deepRoom, roomId, clamp(lod, 0.0, 7.0));
              float on = shop ? step(hash1(vec2(id.x, seed * 5.0)), 0.88) * max(uNight, 0.025) : step(h2, (look1 == 2 || look1 == 3 || look1 == 4 ? 0.42 : 0.4) * uLit) * uNight;
              // By day a room gets what comes in through its window, by night only its lamps.
              vec3 seenRoom = room * ((shop ? 0.025 : 0.06) * (1.0 - uNight) + on * (shop ? 1.5 : 0.95) * (0.6 + 0.6 * h));
              float drawn = shop ? 0.0 : step(0.62, h) * (0.25 + 0.75 * h2), slat = 0.0, cloth = 0.0;
              if (look1 != 3) {
                cloth = smoothstep(1.0 - drawn - gw.y, 1.0 - drawn + gw.y, g.y);
                float side1 = h < 0.35 && !shop ? 0.12 + 0.2 * h2 : 0.0; float folds = 0.75 + 0.25 * sin(g.x * (hi.x - lo.x) * 46.0);
                cloth = max(cloth, 1.0 - span(g.x, side1, 1.0 - side1, gw.x)); slat = mix(1.0, side1 > 0.0 ? folds : 0.82 + 0.18 * smoothstep(0.1, 0.4, fract(g.y * (hi.y - lo.y) / 0.06)), fine);
              } else cloth = step(0.8, h) * smoothstep(1.0 - drawn - gw.y, 1.0 - drawn + gw.y, g.y) * 0.8;
              vec3 fabric = mix(vec3(0.62, 0.59, 0.53), vec3(0.4, 0.42, 0.44), step(0.5, h2)) * slat;
              vec3 inner = mix(seenRoom, fabric * on * 0.34 * vec3(1.0, 0.78, 0.5), cloth);
              float shine = mix(0.045, tint, step(0.001, tint)) + 0.02;
              // Glass shows the room and mirrors the street; more the flatter you look at it.
              float slant = 1.0 - seen3.z, mirror2 = clamp(shine + (1.0 - shine) * slant * slant * slant * slant * slant, 0.0, 1.0);
              gLit = inner * (1.0 - mirror2) * (tint > 0.2 ? wall * 1.6 : vec3(1.0));
              c = mix(tint > 0.0 ? mix(vec3(shine), wall * tint * 2.2, 0.7) : vec3(0.055), fabric * 0.55, cloth * (1.0 - uNight * 0.7) * (look1 == 3 ? 0.35 : 0.8));
              gMetal = 1.0 - cloth * 0.85; gRough = 0.035; gTilt = warp;
              if (solid > 0.0) {
                vec3 dull = look1 == 5 ? tone * 0.8 * (0.9 + 0.2 * streak) : wall * 0.5;
                c = mix(c, dull, solid); gLit *= 1.0 - solid; gMetal = mix(gMetal, look1 == 5 ? 0.0 : 0.75, solid); gRough = mix(gRough, look1 == 5 ? 0.9 : 0.16, solid);
              }
              if (look1 != 5 || solid < 0.5) { c = mix(frame, c, glass); gLit *= glass; gMetal *= glass; gRough = mix(0.5, gRough, glass); }
              if (look1 == 5) {
                // The balcony: a deep shaded space behind a glass rail with a steel top.
                gCavity *= 0.7; float rail = span(f.y, hole.y, 0.4, w.y), top = span(f.y, 0.385, 0.41, w.y);
                c = mix(c, mix(c, vec3(0.32, 0.38, 0.4), 0.35), rail); gLit *= 1.0 - rail * 0.3; c = mix(c, vec3(0.45), top); gRough = mix(gRough, 0.12, rail * 0.6);
              }
            }
            wall = mix(skin, c, inside); gLit *= inside; gMetal *= inside; gRough = mix(roughWall, gRough, inside); gTilt = mix(tiltWall, gTilt, inside); gCavity = mix(cavityWall, gCavity, inside); gSunGate = mix(gateWall, gSunGate, inside); gFace = mix(vec3(0.0, 0.0, 1.0), gFace, inside);
          } else wall = skin;
        }
        diffuseColor.rgb = wall;
      }`,
    rough: 'roughnessFactor = gRough;',
    metal: 'metalnessFactor = gMetal;',
    normal: 'normal = normalize(gT * (gFace.x + gTilt.x) + gB * (gFace.y + gTilt.y) + normal * gFace.z);',
    emissive: 'totalEmissiveRadiance += gLit * 1.25;',
  });
}

// Street furniture, cars --------------------------------------------------------------

/**
 * Props carry their own colours per vertex. aMask: x takes the instance colour, y glows at
 * night, z is how shiny. aLook.x scales the glow, so single things can be dark.
 */
export function propMaterial(): THREE.MeshStandardMaterial {
  return patched(new THREE.MeshStandardMaterial({ roughness: 0.7 }), 'prop', {
    vertexPars: 'attribute vec3 aMask; attribute vec3 aColour; attribute vec4 aLook; varying vec3 vMask; varying vec3 vPaint; varying vec4 vLook; uniform float uTime; uniform float uGust;',
    // aLook.w is only set for boats, which rise, roll and pitch a little.
    shape: 'if (aLook.w > 0.5) { float t = uTime * 0.9 + aLook.w * 3.1, big = 0.6 + uGust; transformed.y += (0.055 * sin(t) + 0.02 * sin(t * 2.3) + transformed.x * 0.03 * sin(t * 0.8 + 1.0) + transformed.z * 0.012 * sin(t * 0.6)) * big; transformed.x -= transformed.y * 0.03 * sin(t * 0.8 + 1.0) * big; }',
    vertex: 'vMask = aMask; vPaint = aColour; vLook = aLook;',
    pars: 'varying vec3 vMask; varying vec3 vPaint; varying vec4 vLook;',
    // Weather leaves its marks on everything that stands outside.
    colour: 'gRim = 0.35; diffuseColor.rgb = mix(vec3(1.0), diffuseColor.rgb, vMask.x) * vPaint * (0.82 + 0.32 * texture2D(uNoise, gSpot.xy * 0.41 + gSpot.zz * 0.37).r);',
    rough: 'roughnessFactor = mix(0.85, 0.1, vMask.z);',
    metal: 'metalnessFactor = vMask.z * 0.35;',
    // Glow 2, 3, 4 are the lenses of a traffic light, 5 and 6 a car's indicators; aLook.y says which
    // one is on, day and night. Glow 0.6 are tail lamps, and aLook.z is the brake pedal.
    emissive: `if (vMask.y > 1.5) { float on = 1.0 - step(0.5, abs(vMask.y - vLook.y)); diffuseColor.rgb *= 0.12; totalEmissiveRadiance += vPaint * on * 3.2; }
      else totalEmissiveRadiance += vPaint * (vMask.y * uNight * vLook.x * 7.0 + (1.0 - step(0.01, abs(vMask.y - 0.6))) * vLook.z * 7.0);`,
  });
}

/** Trees bend a little in the wind, the top more than the trunk, and every spray of leaves trembles on its own. */
const WIND = /* glsl */ `
  { vec3 root = instanceMatrix[3].xyz; float t = uTime * 0.9 + root.x * 0.13 + root.z * 0.09, up = max(transformed.y, 0.0), k = (0.35 + uGust) * 0.0035 * up * up / (1.0 + up * 0.12);
    transformed.xz += vec2(sin(t) + 0.4 * sin(t * 2.7 + 1.0), cos(t * 0.8) * 0.6) * k;
    transformed += LEAFY * (0.4 + uGust) * 0.022 * vec3(sin(uTime * 3.1 + position.x * 3.0 + position.y * 2.0), sin(uTime * 3.7 + position.z * 3.0), cos(uTime * 2.9 + position.y * 3.0)); }`;

const leafy = new Set<THREE.Material>();
let softLeaves = true;
/** With several samples per pixel leaves get soft edges. A film smooths them by itself and needs whole pixels. */
export function leafEdges(soft: boolean): void { softLeaves = soft; for (const m of leafy) { m.alphaToCoverage = soft; m.needsUpdate = true; } }
/** Leaves and pictures of leaves. The sheet is grey-green; each tree brings its own colour. */
export function leafMaterial(map: THREE.Texture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.72, side: THREE.DoubleSide, alphaTest: 0.42, alphaToCoverage: softLeaves });
  leafy.add(m);
  return patched(m, 'leaf', {
    thin: 0.32,
    vertexPars: 'attribute float aOpen; varying float vOpen; uniform float uTime; uniform float uGust;\n#define LEAFY 1.0',
    shape: WIND, vertex: 'vOpen = aOpen;',
    pars: 'varying float vOpen; uniform float uGrain; uniform sampler2D uLeafN;',
    colour: /* glsl */ `
      { vec4 leaf = texture2D(map, vMapUv); vec2 size = vec2(textureSize(map, 0)), dx = dFdx(vMapUv * size), dy = dFdy(vMapUv * size); float lod = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
        // Bark on the sheet is brown and keeps its colour.
        float wood = smoothstep(0.1, 0.22, (leaf.r - leaf.g) / max(leaf.g, 0.01));
        vec3 tint = mix(vec3(dot(vColor.rgb, vec3(0.3, 0.6, 0.1))), vColor.rgb, 0.82);
        diffuseColor.rgb = mix(leaf.rgb * 1.35 * tint, mix(leaf.rgb * 0.8, max(mix(vec3(dot(leaf.rgb, vec3(0.3, 0.6, 0.1))), leaf.rgb, 1.35), vec3(0.0)) * 0.62, smoothstep(0.7, 1.5, (leaf.r - leaf.g) / max(leaf.g, 0.01))), wood);
        // Small pictures lose their fine edges; without help trees would get thinner with distance.
        diffuseColor.a = leaf.a * (1.0 + lod * 0.24);
        // In a film the sprays stay airy: each pixel draws lots whether it is leaf or gap, and the pictures add up to the right share.
        if (uGrain > 0.0) { float lot = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uGrain, vec2(0.06711056, 0.00583715)))); diffuseColor.a = min(leaf.a * (1.0 + lod * 0.06), 1.0) + 0.42 - mix(0.42, 0.1 + 0.85 * lot, smoothstep(0.2, 1.8, lod)); }
        gCavity = 0.24 + 0.76 * vOpen; }`,
    // Cards face every way; light them all from their place on the crown. What looks away from the eye would mirror the bright sky and seem frosted.
    // Every leaf turns its own way a little, as photographed with the sheet.
    normal: '{ vec3 to = normalize(vViewPosition); normal = normalize(vNormal); vec2 lean = texture2D(uLeafN, vMapUv).xy * 2.0 - 1.0; normal = bumped(normal, vFogView, vMapUv, lean * 0.9); normal = normalize(normal + to * max(0.0, 0.2 - dot(normal, to))); }',
    physical: 'material.specularF90 = 0.3;',
  });
}

/** Trunks and branches. The bark is a picture laid around them: once around is one tile, on every branch. */
export function woodMaterial(): THREE.MeshStandardMaterial {
  return patched(new THREE.MeshStandardMaterial({ roughness: 0.92 }), 'wood', {
    vertexPars: 'attribute float aOpen; varying float vOpen; varying vec3 vBark; uniform float uTime; uniform float uGust;\n#define LEAFY 0.0',
    shape: WIND, vertex: 'vOpen = aOpen; vBark = vec3(uv, position.y);',
    pars: `varying float vOpen; varying vec3 vBark; uniform sampler2DArray uWall; uniform sampler2DArray uWallN; vec2 gBump = vec2(0.0); vec2 gLay; float gRough = 0.9; const float BARK = ${WALLS.indexOf('bark')}.0;`,
    colour: /* glsl */ `
      { float smoothBark = step(0.5, vBark.x), kind = BARK + smoothBark; gLay = vec2(vBark.x * 2.0 - smoothBark, vBark.y * 32.0);
        vec3 c = texture(uWall, vec3(gLay, kind)).rgb; vec4 n = texture(uWallN, vec3(gLay, kind)); float moss = texture2D(uNoise, gSpot.xz * 0.21 + vBark.y).r;
        gBump = (n.xy * 2.0 - 1.0) * 1.15; gRough = n.z; diffuseColor.rgb = c * c * (0.8 + 0.4 * moss);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.075, 0.03), 0.45 * smoothstep(0.5, 0.75, moss) * smoothstep(1.6, 0.1, vBark.z) * (1.0 - smoothBark)); gCavity = vOpen * n.w; gRim = 0.2; }`,
    rough: 'roughnessFactor = gRough;',
    normal: 'normal = bumped(normal, vFogView, gLay, gBump);',
  });
}

// Signs ----------------------------------------------------------------------------------

export function signMaterial(atlas: THREE.Texture): THREE.MeshStandardMaterial {
  return patched(new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.6 }), 'sign', {
    pars: 'varying vec4 vLook;',
    vertexPars: 'attribute vec4 aLook; varying vec4 vLook;',
    vertex: 'vMapUv = aLook.xy + uv * aLook.zw; vLook = aLook;',
    emissive: `{ vec3 c = diffuseColor.rgb; float hi = max(c.r, max(c.g, c.b)), sat = (hi - min(c.r, min(c.g, c.b))) / (hi + 0.02);
      totalEmissiveRadiance += c * vColor.r * uNight * (0.55 + 3.2 * sat); }`,
    colour: 'diffuseColor.rgb = texture2D(map, vMapUv).rgb;',
  });
}

// Ground ---------------------------------------------------------------------------------

const LAY = /* glsl */ `
  ${GROUND_PARS}
  const float TAR = 0.0, OLD = 1.0, SLABS = 2.0, SETTS = 3.0, CONCRETE = 4.0, LAWN = 5.0, GRAVEL = 6.0;
  float gRough = 0.9; vec2 gBump = vec2(0.0); vec2 gLay = vec2(0.0);
  /** How near the surface is for its joints to show depth, and how far the view and the sun slide over it for every metre down. */
  float gNear = 0.0; vec2 gSlide = vec2(0.0); vec2 gSunSlide = vec2(0.0);
  /** p: place seen from the eye, n: direction of the surface, both as the camera sees them; uv: metres along the surface. */
  void lean(vec3 p, vec3 n, vec2 uv, float dist) {
    vec3 dx = dFdx(p), dy = dFdy(p), a = cross(dy, n), b = cross(n, dx); vec2 ux = dFdx(uv), uy = dFdy(uv); float det = dot(dx, a);
    gNear = uFine > 2.5 && abs(det) > 1e-13 ? 1.0 - smoothstep(9.0, 17.0, dist) : 0.0;
    if (gNear <= 0.0) return;
    vec3 gu = (a * ux.x + b * uy.x) / det, gv = (a * ux.y + b * uy.y) / det, e = p / dist, s = mat3(viewMatrix) * uSunward;
    gSlide = vec2(dot(gu, e), dot(gv, e)) / max(-dot(e, n), 0.16); gSunSlide = vec2(dot(gu, s), dot(gv, s)) / max(dot(s, n), 0.2);
  }
  /** One surface laid out on the ground: its colour, with bumps, roughness and cracks into the globals. */
  vec3 lay(float kind, vec2 at, float fine) {
    vec2 q = at / GROUND_TILE[int(kind)], qx = dFdx(q), qy = dFdy(q); gLay = at;
    float deep = GROUND_DEPTH[int(kind)] * gNear * step(0.001, fine); vec3 c; vec4 n = vec4(0.5, 0.5, 0.9, 1.0);
    if (deep > 0.0) {
      float open, k = deep / GROUND_TILE[int(kind)]; q += sink(q, kind, gSlide * k, gSunSlide * k, mipOf(qx, qy), open); gSunGate = min(gSunGate, mix(1.0, open, 0.8 * gNear));
      c = textureGrad(uGround, vec3(q, kind), qx, qy).rgb; n = textureGrad(uGroundN, vec3(q, kind), qx, qy);
    } else { c = texture(uGround, vec3(q, kind)).rgb; if (fine > 0.0) n = texture(uGroundN, vec3(q, kind)); }
    gBump = (n.xy * 2.0 - 1.0) * fine; gRough = mix(0.9, n.z, fine); gCavity = mix(1.0, n.w, fine);
    return c * c;
  }
  /** Far away a repeating pattern shows as stripes, so it gives way to its average. */
  vec3 calm(vec3 c, float kind, vec3 mean, float dist) { return mix(c, mean * GROUND_MEAN[int(kind)] / max(dot(mean, vec3(0.33)), 0.001), 0.65 * smoothstep(60.0, 260.0, dist)); }`;
const LAID = 'normal = bumped(normal, vFogView, gLay, gBump);';

/**
 * Roads. vUv.x is metres from the middle plus 100 for each class of road, vUv.y metres along it.
 * The last byte of the colour says if a place is tarmac, paint or the green strip in the middle.
 */
export function roadMaterial(over: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return patched(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, ...over }), 'road', {
    vertexPars: 'varying vec2 vRoad;',
    vertex: 'vRoad = uv;',
    pars: `varying vec2 vRoad; ${LAY}`,
    colour: /* glsl */ `
      {
        vec2 w = gSpot.xz + uOrigin; float dist = length(vFogView), fine = (1.0 - smoothstep(28.0, 95.0, dist)) * min(uFine, 1.0), kind = vColor.a;
        float cls = floor((vRoad.x + 50.0) / 100.0), x = vRoad.x - cls * 100.0, along = vRoad.y;
        lean(vFogView, normalize(vNormal), w, dist);
        float big = texture2D(uNoise, w / 128.0).r, mid = texture2D(uNoise, w / 37.0).g;
        // Old and new tarmac in long stretches.
        float old = smoothstep(0.54, 0.66, big * 0.7 + mid * 0.3);
        // Driven smooth: the stones hardly stand out from the bitumen between them.
        vec3 tar = mix(vec3(GROUND_MEAN[0]), lay(TAR, w * 1.35, fine), 0.5) * vec3(2.35, 2.24, 2.08); vec2 bump = gBump * 0.6; float rough = gRough, cavity = gCavity;
        vec3 worn = mix(vec3(GROUND_MEAN[1]), lay(OLD, w * 1.2, fine), 0.62) * vec3(1.62, 1.55, 1.43);
        vec3 c = mix(tar, worn, old); gBump = mix(bump, gBump, old); gRough = mix(rough, gRough, old); gCavity = mix(cavity, gCavity, old); gLay = w;
        c = calm(c, TAR, vec3(1.65, 1.58, 1.48), dist) * (cls > 1.5 && cls < 2.5 ? 1.35 : 1.0);
        c *= 0.8 + 0.4 * mid;
        if (cls < 2.5 && kind < 0.25) {
          float lane = cls < 0.5 ? 3.4 : cls < 1.5 ? 3.5 : 3.7, start = cls < 0.5 ? 0.0 : cls < 1.5 ? 0.2 : 1.5, side = abs(x) - start, k = floor(side / lane), in1 = side - (k + 0.5) * lane;
          float lanes = cls < 0.5 ? 1.0 : cls < 1.5 ? 2.0 : 3.0, on = step(0.0, side) * step(k, lanes - 0.5);
          // Wheels polish two tracks per lane; oil drips between them.
          float tracks = exp(-pow((abs(in1) - 0.78) / 0.3, 2.0)) * on, oil = exp(-in1 * in1 / 0.09) * on;
          float patchy = 0.4 + 0.9 * texture2D(uNoise, vec2(x * 0.12, along / 90.0)).b;
          c *= 1.0 - 0.2 * tracks * patchy; gRough -= 0.13 * tracks * patchy; gBump *= 1.0 - 0.35 * tracks; c *= 1.0 - 0.34 * oil * patchy;
          // Dust and grit collect along the kerb. Never past it: with smooth edges the graphics card also asks for places just outside a far, thin road,
          // where this would grow without end and draw a white line on the horizon.
          float edge = (cls < 0.5 ? 5.6 : cls < 1.5 ? 8.6 : 14.2) - abs(x); c = mix(c, vec3(0.13, 0.12, 0.1), 0.4 * exp(-max(edge, 0.0) * 2.6) * mid * 1.6);
          float way = x < 0.0 ? 0.0 : 7.0;
          // Long joints between two strips of tarmac, sealed with bitumen; only on some stretches.
          float seam = side - k * lane - 0.12 + 0.1 * (texture2D(uNoise, vec2(along / 40.0, k * 0.37 + way * 0.1)).g - 0.5), some = step(0.62, hash1(vec2(floor(along / 73.0), k + way + cls * 9.0)));
          float bead = some * on * (1.0 - smoothstep(0.022, 0.03 + fwidth(seam), abs(seam))); c = mix(c, vec3(0.014), bead * 0.85); gRough = mix(gRough, 0.55, bead);
          // Mended squares, darker than the rest, with a sealed edge.
          vec2 spot = vec2(along / 17.0, k + way), sid = floor(spot); float r1 = hash1(sid + cls * 31.0), r2 = hash1(sid.yx + 4.7);
          if (r1 < 0.16 && on > 0.5) {
            vec2 e = vec2((fract(spot.x) - 0.2 - 0.4 * r2) * 17.0, in1 - (r2 - 0.5) * 0.9), half2 = vec2(0.7 + 2.6 * fract(r2 * 7.0), 0.45 + 0.7 * fract(r1 * 91.0));
            vec2 d = half2 - abs(e); float in2 = min(d.x, d.y), px = fwidth(in2) + 0.004;
            float mend = smoothstep(-px, px, in2), seal = mend * (1.0 - smoothstep(0.05, 0.05 + px, in2));
            c = mix(c, tar * 0.62, mend * 0.85); c = mix(c, vec3(0.014), seal * 0.8); gRough = mix(gRough, 0.6, seal);
          }
          // Manhole covers.
          vec2 hole = vec2(along / 41.0, k + way), hid = floor(hole); float r3 = hash1(hid + 17.0 + cls * 5.0);
          if (r3 < 0.42 && on > 0.5 && cls < 1.5) {
            vec2 e = vec2((fract(hole.x) - 0.3 - 0.4 * fract(r3 * 37.0)) * 41.0, in1 - (fract(r3 * 11.0) - 0.5) * 1.4); float d = length(e), px = fwidth(d) + 0.002;
            float lid = 1.0 - smoothstep(0.34 - px, 0.34 + px, d), ring = lid * smoothstep(0.285 - px, 0.285 + px, d);
            vec2 s = fract(e / 0.052) - 0.5; float studs = step(max(abs(s.x), abs(s.y)), 0.3) * fine;
            if (lid > 0.0) { c = mix(c, mix(vec3(0.085, 0.08, 0.075), vec3(0.15, 0.142, 0.132), studs), lid); c = mix(c, vec3(0.05), ring * 0.7); gRough = mix(gRough, 0.46, lid); gBump = mix(gBump, s * (1.0 - studs) * 0.5 * fine, lid); }
          }
        }
        if (kind > 0.75) {
          // Paint wears off where wheels run and flakes at its edges.
          float wear = texture2D(uNoise, w * (37.0 / 64.0)).b * 0.55 + texture2D(uNoise, w * (5.0 / 64.0)).r * 0.45, left = smoothstep(0.8, 0.62, wear);
          vec3 paint = vColor.rgb * (0.82 + 0.25 * mid) * mix(1.0, 0.75 + 0.5 * c.g / 0.06, 0.25 * fine);
          c = mix(c, paint, left * 0.94); gRough = mix(gRough, 0.55, left); gBump *= 1.0 - 0.45 * left;
        } else if (kind > 0.25) {
          vec3 lawn = calm(lay(LAWN, w, fine), LAWN, vec3(0.045, 0.077, 0.012), dist);
          c = lawn / vec3(0.045, 0.077, 0.02) * vColor.rgb * 0.62 * (0.7 + 0.6 * big);
        }
        diffuseColor = vec4(c, 1.0);
      }`,
    rough: 'roughnessFactor = gRough;',
    normal: LAID,
  }, true);
}

export function groundMaterial(): THREE.MeshStandardMaterial {
  return patched(new THREE.MeshStandardMaterial({ roughness: 0.95 }), 'ground', {
    vertexPars: 'attribute float aKind; varying float vKind; varying vec2 vM;',
    vertex: 'vKind = aKind; vM = uv;',
    pars: `varying float vKind; varying vec2 vM; ${LAY}`,
    colour: /* glsl */ `
      {
        int kind = int(vKind + 0.5);
        float dist = length(vFogView), fine = (1.0 - smoothstep(28.0, 95.0, dist)) * min(uFine, 1.0), big = texture2D(uNoise, vM / 61.0).r, mid = texture2D(uNoise, vM / 19.0).g;
        vec3 c; lean(vFogView, normalize(vNormal), vM, dist);
        if (kind == 1) {
          c = lay(LAWN, vM, fine); vec3 other = lay(LAWN, vM.yx * 0.37 + 5.0, 0.0); gLay = vM;
          c = calm(mix(c, other, 0.35), LAWN, vec3(0.045, 0.077, 0.012), dist) * mix(vec3(0.75, 0.95, 0.9), vec3(1.45, 1.2, 1.0), big) * (0.7 + 0.6 * mid);
          float bare = smoothstep(0.66, 0.78, big * 0.4 + mid * 0.6); if (bare > 0.0) c = mix(c, vec3(0.13, 0.1, 0.065), bare * 0.7);
        } else if (kind == 0) c = calm(lay(SETTS, vM, fine), SETTS, vec3(1.0, 0.98, 0.95), dist) * (0.78 + 0.35 * big);
        else if (kind == 5) c = calm(lay(SLABS, vM, fine), SLABS, vec3(1.0, 0.96, 0.89), dist) * (0.8 + 0.35 * big);
        else if (kind == 2) c = calm(lay(OLD, vM, fine), OLD, vec3(1.0), dist) * (0.75 + 0.5 * mid);
        else if (kind == 3) {
          c = calm(lay(CONCRETE, vM, fine), CONCRETE, vec3(1.0, 0.97, 0.91), dist) * (0.62 + 0.55 * big);
          vec2 q = vM / 5.0, px = fwidth(q); c *= 0.55 + 0.45 * span(fract(q.x), 0.004, 0.996, px.x) * span(fract(q.y), 0.004, 0.996, px.y);
        } else if (kind == 4) {
          // Only seen in the paint of the car. The real water lies lower; see waterWorld.ts.
          c = vec3(0.012, 0.05, 0.058); gRough = 0.05; gLay = vM;
        } else if (kind == 6) { c = lay(OLD, vM, fine); c = mix(c, vec3(0.68), smoothstep(0.8, 0.6, mid)); }
        else {
          // Kerb stones, a metre and a half long.
          c = lay(CONCRETE, vM * 1.7, fine) * 1.18; gLay = vM; float px = fwidth(vM.x) / 1.5; c *= 0.4 + 0.6 * span(fract(vM.x / 1.5), 0.012, 0.988, px); c *= 0.75 + 0.4 * mid;
        }
        diffuseColor.rgb = c;
      }`,
    rough: 'roughnessFactor = gRough;',
    normal: LAID,
  }, true);
}

/** Open country. aExtra: height above the water, kind (0 ground, 1 rows of crops, 2 metal), metres across the rows. */
export function landMaterial(): THREE.MeshStandardMaterial {
  return patched(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), 'land', {
    vertexPars: 'attribute vec3 aExtra; varying vec3 vExtra;',
    vertex: 'vExtra = aExtra;',
    pars: `varying vec3 vExtra; ${LAY} ${WATER_PARS}`,
    colour: /* glsl */ `
      {
        vec2 w = gSpot.xz + uOrigin; float dist = length(vFogView), fine = (1.0 - smoothstep(30.0, 110.0, dist)) * min(uFine, 1.0);
        float big = texture2D(uNoise, w / 128.0).r, mid = texture2D(uNoise, w / 32.0).g;
        vec3 c = vColor.rgb;
        gLay = w;
        if (vExtra.y > 1.5) { gRough = 0.38; }
        else if (vExtra.x < 0.0) {
          // Water: green over sand, dark further out, with foam that comes and goes at the edge.
          ripple(w, 0.0, -vExtra.x, 9.0, dist); c = vec3(1.0);
        } else {
          // Lush hollows and dry patches, big enough to see from the road.
          float dry = smoothstep(0.35, 0.75, texture2D(uNoise, w / 420.0).r * 0.65 + texture2D(uNoise, w.yx / 57.0).r * 0.35);
          float green = smoothstep(0.9, 1.25, c.g / max(c.r, 0.001));
          lean(vFogView, normalize(vNormal), w, dist);
          // Each surface twice, turned and at another size, mixed by large soft patches. That way no pattern repeats in rows.
          vec2 w2 = vec2(w.x * 0.57 - w.y * 0.42, w.x * 0.42 + w.y * 0.57); float swap = smoothstep(0.38, 0.62, texture2D(uNoise, w / 23.27).b * 0.6 + texture2D(uNoise, w / 7.31).a * 0.4);
          vec3 lawn = mix(lay(LAWN, w, fine), lay(LAWN, w2, 0.0), swap * smoothstep(3.0, 14.0, dist)) / vec3(0.045, 0.077, 0.014); vec2 b1 = gBump; float r1 = gRough;
          vec3 earth = mix(lay(GRAVEL, w2, 0.0), lay(GRAVEL, w, fine), 1.0 - swap * smoothstep(3.0, 14.0, dist)) / vec3(0.236, 0.196, 0.147); earth = mix(vec3(1.0), earth, 0.55); gBump = mix(gBump, b1, green); gRough = mix(gRough, r1, green);
          if (vExtra.y < 0.5) c = mix(c * vec3(0.72, 0.84, 0.7), c * vec3(1.45, 1.12, 0.85), dry);
          c *= mix(vec3(1.0), mix(earth, mix(vec3(lawn.g), lawn, 0.4), green), mix(0.9, 0.12, smoothstep(22.0, 130.0, dist))) * (0.72 + 0.5 * mid) * (0.8 + 0.4 * big);
          if (vExtra.y > 0.5) { float f = fract(vExtra.z / 1.5), wide = fwidth(vExtra.z) / 1.5; c *= 0.5 + 0.7 * span(f, 0.22, 0.8, wide); }
          // Beaches: fine sand, dark where the last wave ran over it.
          float beach = smoothstep(2.6, 1.1, vExtra.x + (mid - 0.5) * 1.2) * step(-6.5, gSpot.y);
          if (beach > 0.0) { float ripple2 = texture2D(uNoise, w * vec2(0.19, 0.07)).r; c = mix(c, vec3(0.44, 0.36, 0.235) * (0.72 + 0.35 * mid + 0.2 * ripple2), beach); gBump *= 1.0 - 0.8 * beach; gCavity = mix(gCavity, 1.0, beach); gRough = mix(gRough, 0.95, beach);
            float run = smoothstep(0.42 + 0.14 * sin(uTime * 0.55 + big * 11.0), 0.1, vExtra.x); c *= mix(vec3(1.0), vec3(0.46, 0.43, 0.4), run * beach); gRough = mix(gRough, 0.32, run * beach); }
        }
        diffuseColor.rgb = c;
      }`,
    rough: `roughnessFactor = gRough; ${WATER_ROUGH}`,
    normal: LAID + WATER_NORMAL,
    last: WATER_LAST,
  }, true);
}

/** Harbour basins and ponds: the water, and the walls that hold it. See poolMesh.ts for aPool. */
export function poolMaterial(): THREE.MeshStandardMaterial {
  return patched(new THREE.MeshStandardMaterial({ roughness: 0.9 }), 'pool', {
    vertexPars: 'attribute vec4 aPool; varying vec4 vPool;',
    vertex: 'vPool = aPool;',
    pars: `varying vec4 vPool; ${LAY} ${WATER_PARS}`,
    colour: /* glsl */ `
      {
        vec2 w = gSpot.xz + uOrigin; float dist = length(vFogView);
        if (vPool.x < 0.5) { ripple(w, 1.0, vPool.z, vPool.y, dist); diffuseColor.rgb = vec3(1.0); }
        else {
          // Blocks of stone with a dark, green, wet band where the water licks at them.
          float fine = (1.0 - smoothstep(28.0, 95.0, dist)) * min(uFine, 1.0), high = vPool.y, wave = 0.05 * sin(uTime * 0.9 + vPool.w * 0.7), mid = texture2D(uNoise, vec2(vPool.w / 23.0, high * 0.11)).g;
          vec2 at = vec2(vPool.w, high); vec3 c = lay(SLABS, at * vec2(1.0, 1.5), fine) * (0.55 + 0.5 * mid); gLay = at;
          float wet = smoothstep(0.42 + 0.3 * mid, 0.08, high + wave), weed = smoothstep(0.3 + 0.35 * mid, 0.0, high + wave);
          c = mix(c, c * vec3(0.34, 0.37, 0.33), wet); c = mix(c, vec3(0.03, 0.045, 0.02), weed * 0.75); gRough = mix(gRough, 0.3, wet);
          // The wall stands in the shade of its own edge near the water.
          gCavity *= 0.6 + 0.4 * smoothstep(0.0, 1.0, high);
          diffuseColor.rgb = c;
        }
      }`,
    rough: `roughnessFactor = gRough; ${WATER_ROUGH}`,
    normal: LAID + WATER_NORMAL,
    // Sunlight that bounces off the waves dances on the wall above them.
    last: `${WATER_LAST} else if (uCaustics > 0.0) {
      vec2 q = vec2(vPool.w, vPool.y * 1.6); float t = uTime, net = min(texture2D(uWaves, q * 0.105 + t * vec2(0.021, 0.013)).a, texture2D(uWaves, q.yx * 0.141 - t * vec2(0.017, 0.024)).a);
      outgoingLight += diffuseColor.rgb * uWallSun * smoothstep(0.7, 2.2, net) * exp(-vPool.y * 0.9) * 2.4 * uCaustics * gSeen; }`,
  }, true);
}
