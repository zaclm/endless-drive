"""
Builds the inside of the four cars you can drive: python art/cockpits.py [name ...]
Roof, pillars and rear come from the real shell of each car (autos.py); dashboards, steering wheels, seats, doors and
everything on them are built here, a different set for every car. Places as in autos.py. Run cabinbook.py first.
"""
import sys, os
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import autos
from autos import Skin, join, NONE
from fit import *
from cabinbook import art
FLAT = np.pi / 2  # a plate lying on a table

# Pieces every car uses ------------------------------------------------------------------------------------------------------
def dashboard(stations, xs, kinds, corner=5, eye=(0, 1.1, -.2)):
    """A dashboard as one skin: `stations` {x: profile of (z, y, corner radius)}; `kinds` for each straight part of the profile."""
    P = smooth(xs, stations); lines = np.array([fillet(p, corner) for p in P]); g = np.stack([np.broadcast_to(xs[:, None], lines.shape[:2]), lines[..., 1], lines[..., 0]], -1); s = facing(sheet(g, 'dash'), eye); c = lines.shape[1]
    # Which straight part a strip of the skin belongs to: corners are shared half and half.
    owner = np.zeros(c - 1, int); at = 1
    for k in range(1, len(kinds)): owner[at - 1:at - 1 + corner // 2 + 1] = k - 1; owner[at + corner // 2:at + corner] = k; at += corner
    owner[at - 1:] = len(kinds) - 1; per = np.tile(owner, len(xs) - 1); s.m = np.array([C[k] for k in kinds])[np.concatenate([per, per])]; return s
def along_dash(stations, k, xs, off=(0, 0)):
    """The line where corner k of the profile runs along the dashboard, moved by (z, y)."""
    P = smooth(xs, stations); return np.stack([xs, P[:, k, 1] + off[1], P[:, k, 0] + off[0]], 1)
def steering(R, tube, spokes, pad, kind='soft', flat=0., squash=.86, seams=True, thumb=0.):
    """A wheel around its middle, seen by a driver at -z. `spokes`: angles, 90 is up."""
    a = np.linspace(0, 2 * np.pi, 144, endpoint=False); y = np.sin(a) * R; x = np.cos(a) * R
    if flat: low = -R * (1 - flat); k = np.clip((low + .02 - y) / .04, 0, 1); y = np.where(y < low, low + (y - low) * .12, y)
    grip = tube * (1 + thumb * sum(np.exp(-((np.degrees(a) - q + 180) % 360 - 180) ** 2 / 180) for q in (28, 152))); path = np.stack([x, y, np.zeros_like(a)], 1); q = np.arange(16) / 16 * 2 * np.pi; r = np.hypot(x, y); d = np.stack([x / r, y / r], 1)
    g = np.stack([np.concatenate([path[:, :2] + d * (grip * np.cos(t) * squash)[:, None], (grip * np.sin(t))[:, None]], 1) for t in q], 1); g = np.concatenate([g, g[:1]]); parts = [outward(sheet(g, kind, True))]
    if seams:
        inner = path - np.concatenate([d * (grip * squash * 1.0)[:, None], np.zeros((144, 1))], 1); n = -np.concatenate([d, np.zeros((144, 1))], 1)
        for w in (-.0022, .0022): parts.append(stitches(np.concatenate([inner, inner[:1]]) + [0, 0, w], np.concatenate([n, n[:1]]), 'thread', .0062, .0046, .00055))
    return parts, lambda deg: (np.cos(np.radians(deg)) * R, np.interp(deg % 360, np.degrees(a), y))
def ribbon(path, wide, thick, kind, up=(0, 0, -1), dome=.4):
    """A flat arm along points: `wide` across, `thick` deep, with soft edges; `up` is the side the driver sees."""
    p = np.asarray(path, float); n = len(p); wide, thick = np.broadcast_to(wide, n), np.broadcast_to(thick, n); d = np.gradient(p, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True); u = np.broadcast_to(np.asarray(up, float), p.shape); s = np.cross(d, u); s /= np.linalg.norm(s, axis=1, keepdims=True); u = np.cross(s, d); o = rounded(1, 1, .32, 5)
    g = p[:, None] + s[:, None] * (wide[:, None] * o[:, 0])[..., None] + u[:, None] * (thick[:, None] * (o[:, 1] + dome * (o[:, 1] > .3) * (.25 - o[:, 0] ** 2)))[..., None]; b = sheet(g, kind, True); caps = [skin(np.concatenate([g[k], [p[k]]]), [[i, (i + 1) % len(o), len(o)] for i in range(len(o))], kind) for k in (0, -1)]; return outward(join([b] + caps))
def pillow(outline, depth, kind, rows=9, power=2.4, base=0.):
    """A domed pad over any outline (list of u, v), highest in the middle."""
    o = np.asarray(outline, float); mid = (o.min(0) + o.max(0)) / 2; rings = []
    for k in range(rows): f = 1 - k / rows; rings.append(np.concatenate([(o - mid) * f + mid, np.full((len(o), 1), base + depth * (1 - f ** power) ** (1 / power))], 1))
    return layers([np.concatenate([o, np.full((len(o), 1), base - .012)], 1)] + rings, kind)
def seat(x, spine, half, kind='soft', middle='perf', bolster=(.05, .045), seam_at=.6, cross=(), pipe_kind=None, deep=.085, rows=74, cols=57, thread='thread', pleats=0):
    """One seat as a skin over a side line (z, y): from the front of the cushion up over the back rest and down behind it."""
    p = spline(spine, rows); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; s = L / L[-1]; t = np.gradient(p, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True); n = np.stack([t[:, 1], -t[:, 0]], 1); n = n if n[rows // 6, 1] > 0 else -n
    u = np.sin(np.linspace(-1, 1, cols) * np.pi / 2 * .985) / np.sin(np.pi / 2 * .985); w = np.interp(s, *half); side = np.interp(s, *bolster) if np.ndim(bolster[0]) else np.where(s < .45, bolster[0], bolster[1]); a = np.abs(u)
    rise = side[:, None] * np.clip((a - seam_at * .92) / (.86 - seam_at * .92), 0, 1)[None] ** 1.3 * (1 - np.clip((a - .86) / .14, 0, 1)[None] ** 2); fall = -deep * np.clip((a - .84) / .16, 0, 1)[None] ** 2.2; groove = -.006 * np.exp(-((a - seam_at) / .018) ** 2)[None]; h = rise + fall + groove
    for q in cross: h = h - .007 * np.exp(-((s - q) / .006) ** 2)[:, None] * (a < seam_at)[None]
    if pleats: h = h + .009 * (np.abs(np.sin(np.pi * np.clip(u / seam_at, -1, 1) * pleats / 2)) ** .6 * (a < seam_at) - .5)[None] * ((s > .06) & (s < .72))[:, None]
    puff = .006 * np.cos(np.clip(a / seam_at, 0, 1) * np.pi / 2)[None]; h = h + puff * (s < .82)[:, None]; g = np.stack([x + w[:, None] * u[None], p[:, 1:2] + n[:, 1:2] * h, p[:, :1] + n[:, :1] * h], -1); m = sheet(g, kind); k = facing(m, (x, 1.9, .9)); c = k.v[k.t].mean(1); rr = np.repeat(np.arange(rows - 1), cols - 1); cc = np.tile(np.arange(cols - 1), rows - 1); inner = (np.abs((u[cc] + u[cc + 1]) / 2) < seam_at) & (s[rr] < .74) & (s[rr] > .03); k.m[np.concatenate([inner, inner])] = C[middle]; parts = [k]
    for sg in (-1, 1):
        i = np.argmin(np.abs(u - sg * (seam_at + .045))); line = g[2:int(rows * .74), i]; o = np.stack([np.zeros(rows), n[:, 1], n[:, 0]], 1)[2:int(rows * .74)]; parts.append(stitches(line, o, thread, .0075, .0052, .0006, .0006))
        if pipe_kind: j = np.argmin(np.abs(u - sg * .87)); parts.append(seam(g[1:int(rows * .74), j] + o[:1] * 0, None, .003, pipe_kind))
    return parts
def headrest(x, y, z, w=.24, h=.15, d=.09, kind='soft', posts=True, lean=.2):
    A = At(x, y, z, lean); o = rounded(w, h, .055, 7); p = []; f = [(-.5, .72), (-.42, .9), (-.2, 1.), (.15, 1.), (.38, .92), (.5, .74)]; p.append(A(layers([np.concatenate([o * k, np.full((len(o), 1), q * d)], 1) for q, k in f], kind, back=True)))
    if posts: p += [pipe([A.point(k * w * .24, -h * .4, 0), A.point(k * w * .24, -h * .4 - .1, .0)], .006, 'chrome') for k in (-1, 1)]
    return p
def door(side, stations, zs, kinds, eye=(0, 1.0, 0)):
    """A door panel: `stations` {z: profile of (x, y, radius)} for the left side."""
    P = smooth(zs, stations); lines = np.array([fillet(p, 5) for p in P]); g = np.stack([lines[..., 0], lines[..., 1], np.broadcast_to(zs[:, None], lines.shape[:2])], -1); s = facing(sheet(g, 'dash'), (0, eye[1], eye[2])); c = lines.shape[1]; owner = np.zeros(c - 1, int); at = 1
    for k in range(1, len(kinds)): owner[at - 1:at + 2] = k - 1; owner[at + 2:at + 5] = k; at += 5
    owner[at - 1:] = len(kinds) - 1; per = np.tile(owner, len(zs) - 1); s.m = np.array([C[k] for k in kinds])[np.concatenate([per, per])]; return s if side > 0 else s.mirrored()
def both(parts): return parts + [p.mirrored() for p in parts]
def side_at(x, y, z, lean=0.): return At(x, y, z, lean, turn=-np.pi / 2 if x > 0 else np.pi / 2)
def bar(u, v, w0, w1, r, kind): return pipe([(u, v, w0), (u, v, w1)], r, kind, 10)
def screw(r=.004): return join([turned([(r, 0), (r, .0008), (r * .8, .0016), (0, .002)], 'chrome', 18), moved(slab(r * 1.3, r * .28, .0004, r * .1, .0001, 'black'), 0, 0, .0018)])
def visor(x, y, z, w=.36, h=.15, lean=-1.35, kind='lining'):
    A = At(x, y, z, lean); return [A(slab(w, h, .014, .02, .005, kind, dome=.004)), A(moved(slab(.09, .05, .002, .004, .0008, 'black'), 0, -.01, .0165)), pipe([A.point(-w / 2 + .02, h / 2 + .004, .006), A.point(w / 2 - .02, h / 2 + .004, .006)], .005, 'metal')]
def mirror(x, y, z, w=.235, h=.062, turn=.32, kind='black', up=.05, rim='black'):
    A = At(x, y, z, .06, turn); return [A(slab(w, h, .02, h * .46, .008, kind)), A(moved(slab(w - .01, h - .01, .003, h * .4, .0008, rim, 'mirror'), 0, 0, .019)), pipe([A.point(0, 0, 0), A.point(0, up * .4, -.03), (x, y + up, z + .055)], .008, 'black'), A.on(0, up * .2, -.02)(turned([(.013, 0), (.013, .012), (.009, .018)], 'black', 20))]
def grab(x, y, z, L=.17, kind='lining'): return [ribbon(spline([(x, y, z - L / 2), (x - np.sign(x) * .028, y - .016, z - L * .34), (x - np.sign(x) * .032, y - .02, z), (x - np.sign(x) * .028, y - .016, z + L * .34), (x, y, z + L / 2)], 24), .018, .012, kind, (-np.sign(x), -.4, 0))]
def pedals(x, y, z, kind='metal', gap=.11, n=2):
    p = []
    for k in range(n): A = At(x + gap * (n - 1) / 2 - gap * k, y, z, .7); w = (.05, .07)[n - 1 - k == 1 or n == 3 and k == 1]; p += [A(slab(w, .075 if w > .06 else .12, .012, .008, .003, 'black', kind))] + [A(moved(slab(w * .7, .005, .003, .002, .001, 'black'), 0, q, .012)) for q in (-.022, -.007, .008, .023)] + [pipe([A.point(0, 0, -.002), A.point(0, .12, -.09)], .007, 'black')]
    return p
def floor(y, x=.68, z=(-1.9, .95), tunnel=(.11, .16)):
    zs = np.linspace(*z, 24); prof = np.array(fillet([(-x, y + .1, 0), (-x + .02, y, .03), (-tunnel[0] - .04, y, .03), (-tunnel[0], y + tunnel[1], .04), (tunnel[0], y + tunnel[1], .04), (tunnel[0] + .04, y, .03), (x - .02, y, .03), (x, y + .1, 0)], 5)); g = np.stack([np.broadcast_to(prof[None, :, 0], (24, len(prof))), np.broadcast_to(prof[None, :, 1], (24, len(prof))), np.broadcast_to(zs[:, None], (24, len(prof)))], -1); return [facing(sheet(g, 'carpet'), (0, 1.4, -.2))]
def mat(x, y, z, w=.44, d=.5, kind='black'): A = At(x, y, z, FLAT); return [A(slab(w, d, .008, .05, .003, kind, 'belt'))] + [A(moved(slab(w * .7, .008, .003, .003, .001, kind), 0, q, .008)) for q in np.linspace(-.16, .16, 9)]
def belt(x, y0, z0, y1, z1, lean=.0): L = [(x, y0, z0), (x - np.sign(x) * .015, (y0 + y1) / 2, (z0 + z1) / 2), (x - np.sign(x) * .03, y1, z1)]; return [ribbon(spline(L, 16), .046, .0016, 'belt', (-np.sign(x), 0, .25), 0), At(x, y0, z0, 0, -np.pi / 2 * np.sign(x))(slab(.06, .035, .014, .008, .003, 'black'))]
def shell(name, keep, role=None):
    """The parts of the real cabin that stay: `keep(node, middles)` picks triangles, `role` says what they are made of."""
    out = []
    for node, s in autos.CARS[name]['rooms']:
        if 'glass' in node: continue
        ok = keep(node, s.mid())
        if ok is None: continue
        q = s.only(ok); page = q.page != NONE; q.m = np.where(page, C['skin'], C['lining'])
        if role: q.m = np.where(page, [C[k] for k in role(node, q.mid())], q.m)
        out.append(q)
    return out
def glass_of(name): return join([s for n, s in autos.CARS[name]['rooms'] if s.m[0] == autos.K['glass']])
def windscreen(name):
    """The front pane: its lower and upper corner on the left, for rain and wipers."""
    s = glass_of(name); c = s.v[s.t]; n = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9; front = s.only((n[:, 2] > .3) & (c.mean(1)[:, 2] > .1)); v = front.v; y0, y1 = v[:, 1].min(), v[:, 1].max(); mid = np.abs(v[:, 0]) < .3; low, top = v[mid & (v[:, 1] < y0 + .12)], v[mid & (v[:, 1] > y1 - .12)]; low, top = (low if len(low) else v[v[:, 1] < y0 + .05]), (top if len(top) else v[v[:, 1] > y1 - .05])
    wide = lambda y: np.abs(v[np.abs(v[:, 1] - y) < .07][:, 0]).max(); return [[round(float(wide(y0 + .05)), 3), round(float(low[:, 1].mean()), 3), round(float(low[:, 2].mean()), 3)], [round(float(wide(y1 - .03)), 3), round(float(top[:, 1].mean()), 3), round(float(top[:, 2].mean()), 3)]]

def cowl(name, eye, start, w=.68):
    """The dark panel below the windscreen, from the dashboard to the highest line of the bonnet as the driver sees it."""
    import bpy; from mathutils.bvhtree import BVHTree; body = autos.CARS[name]['body']; b = body.only(~np.isin(body.m, [autos.K['glass'], autos.K['lens']])); tree = BVHTree.FromPolygons(b.v.tolist(), b.t.tolist(), all_triangles=True); y0, z0 = start; g = []
    for x in np.linspace(-w, w, 45):
        zs = np.linspace(z0 + .04, z0 + 1.1, 90); h = np.array([(tree.ray_cast((x, eye[1] + .02, z), (0, -1, 0), 2.)[0] or (0, 0, 0))[1] for z in zs]); ok = h > y0 - .12; rise = np.where(ok, (h - eye[1]) / (zs - eye[2]), -9); k = max(int(np.argmax(rise)), 1); q = np.linspace(0, k, 9).astype(int)
        g.append([(x, y0 - .03, z0 - .02)] + [(x, h[i] - .014 if ok[i] else y0, zs[i]) for i in q[:-1]] + [(x, h[k] - .004, zs[k])])
    g = np.array(g); from_ends = np.array(g[:, -1]);
    for _ in range(2): from_ends[1:-1, 1:] = (from_ends[:-2, 1:] + 2 * from_ends[1:-1, 1:] + from_ends[2:, 1:]) / 4
    g[:, -1, 1:] = np.minimum(g[:, -1, 1:], from_ends[:, 1:]); return [facing(sheet(g, 'black'), (0, 3, 0))]
def tub(w, y, ahead, high, back, kind='carpet'):
    """Closes the room for the feet: a wall ahead and one on each side."""
    f = [[(x, y - .01, ahead - .16), (x, y + .10, ahead - .03), (x, y + .22, ahead), (x, high, ahead + .03)] for x in np.linspace(-w, w, 9)]; p = [facing(sheet(f, kind), (0, high, ahead - 1))]
    for k in (-1, 1): p.append(facing(sheet([[(k * w, y - .01, z), (k * w, (y + high) / 2, z), (k * w, high, z)] for z in (back, max(back, ahead - .3), ahead + .04)], kind), (0, high, back)))
    return p
def die(size, at, turn, lean):
    """One of the dice on the mirror."""
    n = 9; a = np.linspace(-1, 1, n); u, v = np.meshgrid(a, a, indexing='ij'); s = []; h = size / 2; A = At(*at, lean, turn, .3)
    soft = lambda p: p / (np.abs(p) ** 6).sum(-1, keepdims=True) ** (1 / 6) * h
    for k in range(3):
        for sg in (-1, 1): p = np.empty((n, n, 3)); p[..., k] = sg; p[..., (k + 1) % 3] = u; p[..., (k + 2) % 3] = v; s.append(sheet(soft(p), 'red'))
    s = [outward(q) if False else facing(flip(q), (0, 0, 0)) for q in s]; s = [flip(q) for q in s]; spots = {(2, 1): ((0, 0), (-1, 1), (1, -1), (1, 1), (-1, -1)), (0, 1): ((-1, 1), (1, -1)), (0, -1): ((-1, -1), (1, 1), (0, 0)), (1, -1): ((0, 0),), (2, -1): ((-1, 1), (1, -1), (1, 1), (-1, -1))}
    for (k, sg), places in spots.items():
        for a1, a2 in places:
            d = turned([(size * .095, .0), (size * .09, .0005), (0, .0007)], 'thread', 14); e = np.zeros((3, 3)); e[2, k] = sg; e[0, (k + 1) % 3] = 1; e[1] = np.cross(e[2], e[0]); c = np.zeros(3); c[k] = sg * (h - .0002); c[(k + 1) % 3] = a1 * size * .24; c[(k + 2) % 3] = a2 * size * .24; s.append(Skin(d.v @ e + c, d.n, d.uv, d.t, d.m, d.page))
    return [A(q) for q in s]

def split(s, times=2):
    """Every triangle into four, so soft shading has points to live on."""
    for _ in range(times):
        c, n = s.v[s.t], s.n[s.t]; ab, bc, ca = [(c[:, i] + c[:, (i + 1) % 3]) / 2 for i in range(3)]; nab, nbc, nca = [(n[:, i] + n[:, (i + 1) % 3]) / 2 for i in range(3)]
        v = np.concatenate([np.stack(q, 1) for q in ((c[:, 0], ab, ca), (ab, c[:, 1], bc), (ca, bc, c[:, 2]), (ab, bc, ca))]); w = np.concatenate([np.stack(q, 1) for q in ((n[:, 0], nab, nca), (nab, n[:, 1], nbc), (nca, nbc, n[:, 2]), (nab, nbc, nca))]); k = len(v); s = Skin(v.reshape(-1, 3), w.reshape(-1, 3), np.zeros((k * 3, 2)), np.arange(k * 3).reshape(-1, 3), np.tile(s.m, 4), np.tile(s.page, 4))
    return s
def post(a, b, n=26, bulge=.020, mid=(0, 1.0, 0), kind='lining'):
    """A padded pillar on the left between the edges of two windows, given from bottom to top."""
    a, b = spline(a, n), spline(b, n); q = np.array(mid, float) - (a + b) / 2; q[:, 1:] *= .5; q /= np.linalg.norm(q, axis=1, keepdims=True); t = np.linspace(0, 1, 9)[None, :, None]
    return facing(sheet(a[:, None] * (1 - t) + b[:, None] * t + q[:, None] * (.006 + bulge * (4 * t * (1 - t)) ** .6), kind), mid)
def roof(front, side, back, peak, n=26, m=33, kind='lining', dip=.012):
    """The roof lining: `front`, `back` lines from the middle to the left, `side` the edge above the doors, `peak` {z: height in the middle}."""
    u = np.linspace(-1, 1, m); side = spline(side, 60); k = np.linspace(0, 1, n)[1:-1]; e = np.stack([np.interp(k * 59, np.arange(60), side[:, q]) for q in range(3)], 1); zs = sorted(peak); p = smooth(e[:, 2], {z: [peak[z]] for z in zs})[:, 0]
    line = lambda f: np.stack([np.interp(np.abs(u), np.linspace(0, 1, 30), spline(f, 30)[:, q]) * (np.sign(u) if q == 0 else 1) for q in range(3)], 1); f, b = line(front), line(back)
    # Between front and back edge the lines bend from one to the other.
    g = np.stack([u[None] * e[:, :1], e[:, 1:2] + np.maximum(p - e[:, 1], .003)[:, None] * (1 - np.abs(u[None]) ** 3.4), e[:, 2:] + ((1 - k) ** 6)[:, None] * (f[:, 2] - f[-1, 2])[None] + (k ** 6)[:, None] * (b[:, 2] - b[-1, 2])[None]], -1)
    g = np.concatenate([f[None], g, b[None]]); g[1] -= [0, dip, 0]; g[-2] -= [0, dip * .6, 0]; return facing(sheet(g, kind), (0, .6, 0))

def finish(name, static, wheel, column, layout, body, info):
    """Soft shading for everything, then one file. Wheel and column are around the hub and lean with it."""
    import bpy; bpy = autos.fresh(); hub, lean = np.array(layout['hub']), layout['lean']; c, s = np.cos(lean), np.sin(lean); T = np.array([[1, 0, 0], [0, c, s], [0, -s, c]]); put = lambda m: Skin(m.v @ T + hub, m.n @ T, m.uv, m.t, m.m, m.page)
    # Seams, screws and other small things are a part of their own, drawn only from the driver's seat.
    small = lambda p: (p.m == C['thread']).all() or np.linalg.norm(np.ptp(p.v, axis=0)) < .10; static = tidy(static); parts = [creased(join(p)) for p in ([p for p in static if not small(p)], [p for p in static if small(p)], tidy(wheel), tidy(column))]; world = [*parts[:2], put(parts[2]), put(parts[3])]; solid = body.only(~np.isin(body.m, [autos.K['glass'], autos.K['lens']])); sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 144; w = bpy.data.worlds.new('w'); sc.world = w; w.light_settings.distance = .42; objs = [autos.to_mesh(bpy, m, f'p{k}', welded=False) for k, m in enumerate(world + [solid])]
    for o, m in zip(objs, parts):
        q = o.data.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT'); o.data.color_attributes.active_color = q; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='AO', target='VERTEX_COLORS'); r = np.empty(len(m.v) * 4); o.data.color_attributes['ao'].data.foreach_get('color', r); m.ao = np.clip(r.reshape(-1, 4)[:, 0], 0, 1)
    autos.write(name + '.cabin', list(zip(('cabin0', 'fine0', 'wheel0', 'column0'), parts)), layout, KINDS)

# The sedan: a modern car. One long screen, a line of air vents from door to door, climate panel, soft light in the trim ----------
def sedan():
    lay = dict(eye=[.36, 1.19, -.04], hub=[.36, .912, .43], lean=.38, tilt=.2, look='new')
    A = At(.198, .992, .603, .2); on = lambda u, v=0., w=.0128: [round(float(q), 4) for q in A.point(u, v, w)]
    lay.update(dials=[on(-.262) + [.05], on(-.066) + [.05]], middle=on(-.164) + [.058, .058], radio=on(.2) + [.25, .108, .2])
    # Pillars and roof between the edges of its windows, and the black border of the front and rear glass.
    top = [(.567, 1.334, .172), (.558, 1.354, .079), (.551, 1.368, -.001), (.548, 1.385, -.26)]; S = both([post([(.622, 1.032, 1.03), (.632, 1.057, .966), (.574, 1.21, .665), (.514, 1.372, .303)], [(.672, 1.0, .85), (.646, 1.099, .684), (.63, 1.15, .595), (.581, 1.303, .269), (.560, 1.352, .1)]), post([(.688, 1.02, -.185), (.62, 1.205, -.225), (.547, 1.385, -.262)], [(.69, 1.03, -.36), (.62, 1.215, -.378), (.55, 1.384, -.402)], mid=(0, 1.1, -.3)),
        post([(.69, 1.09, -1.17), (.674, 1.127, -1.193), (.604, 1.272, -1.125), (.582, 1.322, -.988), (.558, 1.372, -.85)], [(.60, 1.15, -1.66), (.547, 1.211, -1.566), (.558, 1.252, -1.442), (.544, 1.297, -1.333), (.515, 1.396, -1.034), (.508, 1.418, -.94)], mid=(0, 1.1, -.8)), pipe(spline([(.672, 1.0, .85), (.646, 1.099, .684), (.63, 1.15, .595), (.581, 1.303, .269)] + top, 40) - [.004, .004, 0], .006, 'black', 8), pipe(spline([(.551, 1.384, -.4), (.557, 1.379, -.59), (.566, 1.362, -.795), (.573, 1.344, -.893), (.583, 1.322, -.988), (.603, 1.275, -1.118), (.675, 1.127, -1.193)], 40) - [.004, .004, 0], .006, 'black', 8)])
    S.append(roof([(0, 1.386, .335), (.143, 1.386, .333), (.277, 1.385, .326), (.413, 1.378, .314), (.514, 1.369, .303)], [(.514, 1.369, .303), (.545, 1.366, .15), (.549, 1.368, 0), (.546, 1.384, -.26), (.548, 1.383, -.4), (.554, 1.378, -.6), (.560, 1.374, -.8), (.508, 1.416, -.94)], [(0, 1.442, -.976), (.13, 1.441, -.975), (.31, 1.435, -.965), (.41, 1.428, -.951), (.508, 1.416, -.94)], {.303: 1.386, 0: 1.444, -.3: 1.458, -.6: 1.456, -.94: 1.442}))
    for n, q in autos.CARS['sedan']['rooms']:
        if n.startswith('glass_trim'): q = Skin(q.v - [0, .004, 0], q.n, q.uv, q.t[:, ::-1], np.full(len(q.t), C['black']), np.full(len(q.t), NONE)); S.append(q)
    S.append(facing(sheet([[(x, 1.02, -1.38), (x, 1.055, -1.45), (x, 1.17 - .012 * (x / .6) ** 2, -1.735 + .16 * (abs(x) / .6) ** 3)] for x in np.linspace(-.62, .62, 17)], 'carpet'), (0, 1.6, -.8)))
    xs = np.unique(np.concatenate([np.linspace(-.72, .72, 61), [-.14, .14, -.15, .15]]))
    prof = lambda lift=0., out=0., low=0.: [(1.13, .93, 0), (.86, .964 + lift * .5, .12), (.655, .968 + lift, .02), (.622, .955 + lift, .012), (.618, .918, .006), (.652, .915, .003), (.652, .893, .003), (.612 - out, .889, .004), (.602 - out, .854, .004), (.608 - out, .85, .003), (.582 - out, .80 + low, .035), (.60 - out, .70 + low, .05), (.67, .62, .05), (.84, .55, .05), (1.02, .45, 0)]
    st = {-.72: prof(-.004), -.5: prof(), -.18: prof(0, .004), 0: prof(0, .012), .18: prof(0, .004), .36: prof(.004), .54: prof(), .72: prof(-.004)}
    P = S + [dashboard(st, xs, ['dash', 'dash', 'dash', 'dash', 'gloss', 'gloss', 'gloss', 'wood', 'gloss', 'soft', 'soft', 'dash', 'black', 'black'])]
    P.append(stitches(along_dash(st, 10, xs[2:-2], (-.0068, .009)), (0, .55, -.83), step=.0068)); P.append(stitches(along_dash(st, 3, xs[2:-2], (.012, .0075)), (0, 1, -.15), step=.0068))
    P.append(pipe(along_dash(st, 7, xs, (-.0015, .001)), .0016, 'chrome', 6)); P.append(pipe(along_dash(st, 8, xs, (-.001, -.0022)), .0013, 'glow', 6))
    # Blades in the long air slot, and the little tabs where the four vents are.
    P.append(pipe(along_dash(st, 5, xs, (-.012, -.011)), .0045, 'black', 8, flat=.22))
    for x0 in (.60, .06, -.06, -.60):
        for k in np.linspace(-.05, .05, 9): P.append(At(x0 + k, .904, .646)(slab(.0014, .022, .012, .0004, .0003, 'black')))
        P.append(At(x0, .904, .628)(slab(.013, .009, .006, .002, .001, 'chrome')))
    # The screen: one pane of dark glass on a slim foot.
    A = At(.198, .992, .603, .2); P += [A(slab(.70, .125, .012, .012, .002, 'black', 'gloss')), A(moved(frame(.703, .128, .0022, .0068, .0135, .0007, 'chrome'), 0, 0, 0)), At(.198, .952, .62, .1)(slab(.42, .05, .012, .01, .003, 'black'))]
    # Climate panel and a row of real switches below the wood.
    A = At(0, .825, .5815, .32); P += [A(slab(.25, .034, .006, .005, .0012, 'gloss', art=art('climate'))), A(frame(.254, .038, .0022, .0068, .006, .0006, 'chrome'))]
    B = At(0, .775, .574, .1)
    for k in range(7): P.append(B(moved(slab(.026, .012, .009, .0025, .0014, 'metal' if k != 3 else 'black'), (k - 3) * .031, 0, 0)))
    P.append(B(moved(slab(.007, .005, .0098, .0012, .0008, 'red'), 0, 0, 0))); P.append(B(slab(.232, .018, .003, .004, .001, 'gloss')))
    A = At(.196, .812, .583, .28); P += [A(slab(.034, .034, .005, .017, .001, 'black')), A(moved(slab(.030, .030, .0085, .0149, .001, 'gloss', art=art('start')), 0, 0, 0))]
    # Middle console.
    zs = np.linspace(-.62, .63, 40); top = np.interp(zs, [-.62, -.05, .12, .36, .52, .63], [.60, .60, .605, .625, .66, .72]); prof2 = [np.array(fillet([(-.135, .24, 0), (-.13, t - .012, .0), (-.122, t, .012), (.122, t, .012), (.13, t - .012, .0), (.135, .24, 0)], 5)) for t in top]
    g = np.stack([np.stack([q[:, 0], q[:, 1], np.full(len(q), z)], 1) for q, z in zip(prof2, zs)]); c = facing(sheet(g, 'soft'), (0, 1.2, .1)); up = c.v[c.t].mean(1); c.m[up[:, 1] > np.interp(up[:, 2], zs, top) - .002] = C['wood']; P.append(c)
    for sg in (-1, 1): P.append(pipe(np.stack([np.full(40, sg * .1235), top + .0005, zs], 1), .0022, 'chrome', 6)); P.append(stitches(np.stack([np.full(38, sg * .1318), top[1:-1] - .022, zs[1:-1]], 1), (sg, .1, 0)))
    T = At(0, .6785, .545, FLAT - .42); P += [T(frame(.19, .10, .004, .003, .02, .001, 'chrome', .016)), T(moved(slab(.18, .09, .002, .018, .0005, 'belt'), 0, 0, -.004))]
    G = At(.045, .632, .335, FLAT - .1); P += [G(frame(.075, .13, .0035, .003, .02, .001, 'chrome', .004)), G(moved(slab(.068, .122, .004, .018, .001, 'gloss'), 0, 0, 0)), G(moved(slab(.012, .044, .0052, .002, .0004, 'gloss', art=art('gears')), .024, -.01, 0))]
    L = At(.052, .636, .34, FLAT - .1); P += [L(layers([np.concatenate([rounded(w, h, .012, 6) + [0, d], np.full((24, 1), z)], 1) for w, h, z, d in ((.02, .03, 0, 0), (.02, .03, .018, .002), (.034, .05, .03, .004), (.04, .06, .042, .006), (.038, .058, .052, .007), (.028, .046, .058, .008))], 'soft', 'chrome')), L(moved(slab(.012, .016, .0012, .003, .0005, 'black'), 0, .008, .0581))]
    K = At(-.05, .634, .335, FLAT - .1); P += [K(knob(.024, .02, 'metal', 'gloss')), K(turned([(.031, 0), (.031, .002), (.027, .003)], 'chrome'))] + [K(moved(slab(.026, .012, .004, .003, .001, 'black'), (k - .5) * .032, -.05, 0)) for k in range(2)]
    for u in (-.05, .05): Q = At(u, .609, .165, FLAT); P += [Q(turned([(.0405, 0), (.0405, .0025), (.0385, .0035), (.0365, .0025), (.036, -.05), (0, -.052)], 'chrome', 44)), Q(moved(turned([(.0355, 0), (0, .0002)], 'black', 40), 0, 0, -.049))]
    arm = pillow(rounded(.235, .42, .045, 8), .03, 'soft', 7, 3.2); R = At(0, .632, -.20, FLAT); P += [R(arm), R(slab(.236, .421, .008, .046, .003, 'black'))]; e = rounded(.19, .37, .04, 10); line = np.array([R.point(a, b, .0255) for a, b in np.concatenate([e, e[:1]])]); P.append(stitches(line, (0, 1, 0)))
    # Doors.
    sill = lambda z: np.interp(z, [-1.5, -.9, -.3, .3, .8], [1.03, 1.012, .995, .978, .965])
    def side(z, arm=1.): b = sill(z) + .012; r = .092 * arm; return [(.765, b - .035, 0), (.742, b, .012), (.70, b + .001, .014), (.684, b - .02, .012), (.672, b - .10, .01), (.679, b - .105, .003), (.679, b - .135, .003), (.670, b - .14, .003), (.664, b - .19, .015), (.668 - r, b - .212, .014), (.664 - r, b - .262, .022), (.668, b - .33, .03), (.672, .46, .03), (.70, .28, 0)]
    zs = np.unique(np.concatenate([np.linspace(-.98, .80, 60)])); ds = {-.98: side(-.98, .5), -.7: side(-.7, .6), -.45: side(-.45, 1), .1: side(.1, 1), .32: side(.32, .95), .52: side(.52, .35), .80: side(.80, .15)}
    D = [door(1, ds, zs, ['dash', 'dash', 'dash', 'soft', 'gloss', 'wood', 'gloss', 'soft', 'soft', 'soft', 'dash', 'dash', 'black'])]; Pz = smooth(zs, ds); D += [pipe(np.stack([Pz[:, 5, 0] - .0008, Pz[:, 5, 1], zs], 1), .0014, 'chrome', 6), pipe(np.stack([Pz[:, 6, 0] - .001, Pz[:, 6, 1] - .001, zs], 1), .0013, 'glow', 6), stitches(np.stack([Pz[:, 8, 0] - .0012, Pz[:, 7, 1] - .012, zs], 1)[2:-2], (-1, .1, 0))]
    b = sill(.12); D += [At(.622, b - .1965, .20, FLAT)(slab(.056, .062, .004, .008, .0012, 'black', art=art('windows')))]; H = side_at(.6715, b - .15, .46); D += [H(frame(.115, .036, .003, .004, .016, .001, 'chrome', .012)), H(moved(slab(.109, .03, .002, .014, .0006, 'gloss'), 0, 0, -.006)), H(moved(ribbon(spline([(-.045, 0, 0), (-.02, 0, .010), (.02, 0, .012), (.05, 0, .006)], 14), .017, .005, 'chrome', (0, 0, 1)), 0, 0, 0))]
    V = side_at(.671, .56, .52); D += [V(slab(.17, .17, .005, .085, .002, 'black', art=art('speaker'))), V(frame(.176, .176, .004, .0065, .088, .001, 'chrome'))]; D += [side_at(.673, .43, .05)(slab(.62, .10, .035, .03, .01, 'dash')), side_at(.64, .485, .05)(slab(.60, .006, .002, .002, .0008, 'black'))]
    P += both(D)
    # Seats, belts, roof and small things.
    line = [(.40, .33), (.415, .43), (.36, .492), (.12, .485), (-.06, .462), (-.13, .50), (-.19, .66), (-.27, .86), (-.33, 1.0), (-.365, 1.045), (-.41, 1.02), (-.42, .86), (-.33, .52), (-.28, .36)]; half = ([0, .1, .4, .55, .72, 1], [.245, .262, .262, .25, .2, .22]); cr = (.12, .19, .26, .46, .52, .58, .64)
    for x in (.36, -.36): P += seat(x, line, half, cross=cr) + headrest(x, 1.145, -.375)
    P += seat(0, [(-.62, .34), (-.60, .44), (-.66, .49), (-.95, .47), (-1.08, .46), (-1.14, .52), (-1.24, .78), (-1.33, 1.0), (-1.38, 1.03), (-1.44, 1.0), (-1.45, .6)], ([0, 1], [.62, .56]), bolster=(.012, .02), seam_at=.33, cross=(.2, .5, .62), rows=50, cols=61)
    for x in (.36, -.36): P += headrest(x, 1.08, -1.42, .23, .12, .08)
    P += cowl('sedan', lay['eye'], (.945, 1.10)) + tub(.69, .265, .95, .94, -1.0) + floor(.265) + mat(.36, .275, .48) + mat(-.36, .275, .48) + pedals(.36, .42, .80) + belt(.668, .60, -.34, 1.24, -.40) + belt(-.668, .60, -.34, 1.24, -.40)
    P += visor(.355, 1.388, .225, lean=-1.28) + visor(-.355, 1.388, .225, lean=-1.28) + mirror(0, 1.325, .345, up=.055) + [At(0, 1.415, .02, -FLAT + .06)(slab(.13, .10, .014, .02, .004, 'black')), At(0, 1.414, .02, -FLAT + .06)(moved(slab(.05, .02, .003, .006, .001, 'print'), 0, 0, .013))] + both(grab(.545, 1.375, -.18))
    # Steering wheel: three arms, thumb rests, switches, paddles.
    W, on = steering(.184, .0155, (), None, flat=.13, thumb=.13); pad = np.concatenate([rounded(.155, .118, .05, 9)]); pad[:, 0] *= 1 - .20 * np.clip((-.0 - pad[:, 1]) / .06, 0, 1); f = At(0, 0, 0)
    seen = lambda s, u=0, v=0, w=0, roll=0.: At(-u, v, -w, 0, 0, roll)(s)
    W += [seen(pillow(pad, .024, 'soft', 9, 2.6), 0, .004, .008), seen(slab(.13, .10, .03, .045, .006, 'black'), 0, .002, -.018), seen(slab(.044, .044, .0035, .0219, .001, 'chrome', art=art('badge')), 0, .008, .0315)]
    for sg in (-1, 1):
        W.append(ribbon(spline([(sg * .062, .012, -.004), (sg * .10, .014, -.010), (sg * .145, .010, -.008), (sg * .176, .006, 0)], 18), np.linspace(.05, .036, 18), np.linspace(.013, .011, 18), 'black')); W.append(ribbon(spline([(sg * .070, -.020, -.0105), (sg * .11, -.013, -.0155), (sg * .150, -.010, -.0125), (sg * .171, -.010, -.004)], 14), .0045, .003, 'chrome')); W.append(seen(slab(.05, .036, .0055, .010, .0015, 'gloss', art=art('podL' if sg > 0 else 'podR')), -sg * .112, .014, .0125))
        W.append(At(-sg * .118 * -1, .03, .028)(slab(.045, .07, .003, .012, .001, 'metal')))
    W.append(ribbon(spline([(0, -.05, -.004), (0, -.09, -.010), (0, -.13, -.007), (0, on(270)[1] + .004, 0)], 16), np.linspace(.056, .036, 16), np.linspace(.013, .011, 16), 'black')); W.append(ribbon(spline([(0, -.062, -.0125), (0, -.095, -.0175), (0, -.135, -.0125)], 12), np.linspace(.03, .017, 12), .003, 'chrome'))
    # Column with two levers.
    K = [turned([(.0, -.02), (.052, -.02), (.058, -.03), (.062, -.10), (.075, -.20)], 'black', 36)]
    K = [At(0, 0, 0)(q) for q in K]
    for sg in (-1, 1): K += [pipe(spline([(sg * .04, .012, .05), (sg * .10, .022, .055), (sg * .165, .034, .045)], 12), np.linspace(.0065, .0085, 12), 'black', 12), pipe([(sg * .165, .034, .045), (sg * .172, .0355, .0435)], .0088, 'chrome', 14), pipe([(sg * .172, .0355, .0435), (sg * .20, .041, .038)], [.0088, .0075], 'black', 14)]
    return P, W, K, lay

# The sports car: low, dark, red seams. Hooded round dials, a leaning middle with small gauges, an open gate for the gears --------
def sport():
    lay = dict(eye=[.36, 1.0, -.02], hub=[.36, .782, .50], lean=.30, tilt=.34, look='sport'); D0 = At(.36, .868, .705, .34); C0 = At(0, .735, .60, .62); at = lambda A, u, v=0., w=.001: [round(float(q), 4) for q in A.point(u, v, w)]
    lay.update(dials=[at(D0, -.068, 0, .0055) + [.056], at(D0, .068, 0, .0055) + [.056]], middle=at(D0, 0, -.046, .0068) + [.032, .032], radio=at(C0, 0, .012, .0145) + [.168, .066, .62])
    keep = lambda node, m: None if any(k in node for k in ('steering', 'seat')) else m[:, 2] < -.30
    S = shell('sport', keep); xs = np.unique(np.concatenate([np.linspace(-.72, .72, 73), [.36]]))
    prof = lambda up=0., out=0., hood=0.: [(1.28, .835, 0), (1.02, .858 + up * .3, .1), (.80, .868 + up + hood * .9, .05), (.685 - hood * .35, .858 + up + hood, .016), (.68 - hood * .3, .842 + up + hood, .008), (.705, .832 + up + hood * .8, .006), (.712, .80, .01), (.655 - out, .785, .015), (.635 - out, .755, .012), (.64 - out, .70, .03), (.70, .60, .05), (.86, .52, .05), (1.05, .42, 0)]
    st = {-.72: prof(-.02), -.5: prof(), -.2: prof(), .14: prof(), .20: prof(0, 0, .02), .25: prof(0, 0, .082), .36: prof(0, 0, .095), .47: prof(0, 0, .082), .52: prof(0, 0, .02), .57: prof(), .72: prof(-.02)}
    P = S + [dashboard(st, xs, ['dash', 'dash', 'dash', 'dash', 'black', 'gloss', 'carbon', 'soft', 'soft', 'dash', 'black', 'black'])]
    P.append(stitches(along_dash(st, 3, xs[2:-2], (.014, .006)), (0, 1, -.3), step=.007)); P.append(stitches(along_dash(st, 8, xs[2:-2], (-.0012, .012)), (0, .3, -1), step=.007)); P.append(pipe(along_dash(st, 7, xs, (-.001, .002)), .0014, 'red', 6))
    # Roof and pillars, along the edges of the real windows.
    rail = spline([(.722, .884, .735), (.640, .998, .612), (.598, 1.073, .452), (.573, 1.115, .334), (.561, 1.139, .237), (.546, 1.166, .033), (.545, 1.163, -.25), (.53, 1.12, -.52)], 60); cut = np.argmin(np.abs(rail[:, 2] - .22)); P += both([post([(.655, .885, 1.01), (.624, .969, .828), (.588, 1.037, .676), (.553, 1.111, .491), (.529, 1.152, .368)], rail[:cut + 1:3], mid=(0, 1.0, .1)), pipe(rail - [.004, .004, 0], .007, 'black', 8)])
    P.append(roof([(0, 1.158, .449), (.28, 1.155, .435), (.40, 1.151, .425), (.531, 1.146, .387)], [(.531, 1.146, .387), (.55, 1.146, .2), (.546, 1.160, .033), (.545, 1.155, -.25), (.53, 1.112, -.52)], [(0, 1.185, -.52), (.27, 1.175, -.52), (.45, 1.145, -.52), (.53, 1.112, -.52)], {.387: 1.158, .2: 1.186, 0: 1.204, -.3: 1.204, -.52: 1.187}))
    # Two deep dials in the hood, with rings.
    P += [D0(slab(.30, .135, .004, .05, .002, 'black'))] + [D0(moved(turned([(.063, 0), (.063, .014), (.0605, .0155), (.058, .014), (.0565, .002)], 'chrome', 64), u)) for u in (-.068, .068)] + [D0(moved(slab(.04, .04, .006, .006, .0008, 'gloss'), 0, -.046))]
    # The leaning middle: radio, three small gauges, vents, toggles.
    P += [C0(slab(.225, .30, .012, .016, .003, 'carbon')), C0(moved(slab(.182, .080, .0135, .005, .001, 'gloss'), 0, .012)), C0(moved(frame(.186, .084, .003, .0148, .007, .0008, 'metal'), 0, .012))] + [C0(moved(knob(.0105, .014, 'metal', 'gloss'), k * .098, .012, .012)) for k in (-1, 1)]
    for k, n in enumerate(('oil', 'water', 'fuel')): u = (k - 1) * .068; P += [C0(moved(slab(.05, .05, .0125, .0249, .0008, 'gloss', art=art(n)), u, .098)), C0(moved(turned([(.029, .010), (.029, .017), (.027, .0185), (.0252, .017), (.0246, .0128)], 'chrome', 48), u, .098))]
    P.append(C0(moved(slab(.15, .008, .0128, .001, .0003, 'gloss', art=art('toggles')), 0, -.052)))
    for k in range(5): u = (k - 2) * .030; P += [C0(moved(turned([(.0085, .010), (.0085, .0145), (.006, .0155), (.0055, .014)], 'chrome', 20), u, -.076)), pipe([C0.point(u, -.076, .012), C0.point(u, -.076 + (.010 if k % 2 else -.010), .034)], [.0028, .0042], 'chrome', 12)]
    for k in range(3): P += [C0(moved(knob(.0165, .017, 'black', 'gloss'), (k - 1) * .064, -.118, .012)), C0(moved(turned([(.0205, .0115), (.0205, .0135), (.018, .0145)], 'metal', 40), (k - 1) * .064, -.118))]
    for u, v in ((-.103, .14), (.103, .14), (-.103, -.14), (.103, -.14)): P.append(C0(moved(screw(.0035), u, v, .012)))
    for x in (.625, -.60, -.36): A = At(x, .805, .704, .5); P.append(A(moved(vent(.10, .046, 5, .021, 'black', 'metal', .02), 0, 0, .012)))
    # High tunnel with the gate.
    zs = np.linspace(-.45, .56, 36); top = np.interp(zs, [-.45, -.12, .1, .35, .56], [.60, .575, .555, .565, .60]); g = []
    for t, z in zip(top, zs): q = np.array(fillet([(-.13, .22, 0), (-.122, t - .03, .02), (-.095, t, .03), (.095, t, .03), (.122, t - .03, .02), (.13, .22, 0)], 6)); g.append(np.stack([q[:, 0], q[:, 1], np.full(len(q), z)], 1))
    c = facing(sheet(g, 'soft'), (0, 1.2, .1)); P.append(c); P += [stitches(np.stack([np.full(34, k * .112), top[1:-1] - .008, zs[1:-1]], 1), (k * .6, .8, 0), step=.007) for k in (-1, 1)]
    G = At(0, .5605, .235, FLAT - .03); P += [G(slab(.088, .098, .006, .008, .0015, 'metal', art=art('gate'))), pipe(spline([G.point(-.0, .0, -.02), G.point(0, .004, .05), G.point(.0, .012, .105)], 12), .0052, 'chrome', 16)]; K = G.on(0, .0125, .118); P += [K(turned([(.006, -.022), (.012, -.02), (.0195, -.010), (.0225, .002), (.0195, .014), (.012, .0205), (0, .0225)], 'metal', 36)), G(turned([(.013, .006), (.013, .010), (.008, .016)], 'black', 24))]
    H = At(.062, .578, -.02, FLAT - .08); P += [pipe(spline([H.point(0, -.09, .0), H.point(0, -.02, .012), H.point(0, .07, .034)], 14), np.linspace(.010, .013, 14), 'soft', 16), pipe([H.point(0, .07, .034), H.point(0, .078, .036)], .009, 'chrome', 14)]
    A = At(0, .5785, -.18, FLAT + .02); P += [A(frame(.15, .16, .004, .004, .02, .001, 'metal', .02)), A(moved(slab(.14, .15, .002, .017, .0005, 'belt'), 0, 0, -.012))]
    # Doors: carbon, a red pull strap, a speaker.
    sill = lambda z: np.interp(z, [-.6, -.27, .2, .72, 1.0], [.90, .885, .855, .825, .81])
    def side(z, arm=1.): b = sill(z) + .012; r = .06 * arm; return [(.80, b - .03, 0), (.772, b, .012), (.715, b, .018), (.700, b - .025, .015), (.698, b - .095, .006), (.704, b - .10, .003), (.704, b - .165, .003), (.697, b - .17, .006), (.695 - r, b - .20, .016), (.69 - r, b - .25, .025), (.70, b - .32, .03), (.715, .38, .03), (.74, .24, 0)]
    zs = np.linspace(-.55, .96, 58); ds = {-.55: side(-.55, .7), -.2: side(-.2, 1), .25: side(.25, 1), .5: side(.5, .5), .96: side(.96, .15)}; Q = smooth(zs, ds); b = sill(.2)
    D = [door(1, ds, zs, ['dash', 'dash', 'dash', 'second', 'gloss', 'carbon', 'gloss', 'soft', 'soft', 'soft', 'dash', 'black'])]; D += [stitches(np.stack([Q[:, 3, 0] - .0012, Q[:, 3, 1] - .01, zs], 1)[2:-2], (-1, .1, 0), step=.007)]; V = side_at(.7015, .47, .55); D += [V(slab(.17, .17, .005, .085, .002, 'black', art=art('speaker'))), V(frame(.176, .176, .004, .0065, .088, .001, 'metal'))]
    D += [ribbon(spline([(.70, b - .135, .33), (.665, b - .131, .29), (.66, b - .131, .22), (.70, b - .135, .17)], 18), .022, .005, 'red', (-1, 0, 0), .1)] + [side_at(.7025, b - .135, z)(screw(.006)) for z in (.335, .165)]; H = side_at(.7035, b - .125, .46); D += [H(slab(.07, .03, .004, .013, .001, 'metal')), H(moved(ribbon(spline([(-.026, 0, .002), (-.01, 0, .012), (.018, 0, .013), (.03, 0, .008)], 12), .013, .0045, 'chrome', (0, 0, 1)), 0, 0, .003))]; P += both(D)
    # Bucket seats: high sides, red centre stripes.
    line = [(.50, .24), (.52, .34), (.46, .405), (.2, .375), (-.02, .335), (-.10, .37), (-.16, .52), (-.25, .72), (-.32, .88), (-.375, 1.0), (-.41, 1.02), (-.45, .98), (-.42, .70), (-.33, .36), (-.28, .26)]; half = ([0, .1, .4, .55, .68, .76, .82, 1], [.23, .245, .25, .25, .21, .13, .125, .2])
    for x in (.36, -.36): P += seat(x, line, half, 'soft', 'second', (([0, .1, .4, .6, .75, 1]), [.05, .075, .08, .085, .02, 0]), .56, (.13, .18, .23, .28, .33, .47, .51, .55, .59, .63), 'red', .09)
    P += cowl('sport', lay['eye'], (.852, 1.24)) + tub(.72, .20, 1.05, .84, -.5) + visor(.30, 1.135, .335, .30, .10, -1.30, 'lining') + visor(-.30, 1.135, .335, .30, .10, -1.30, 'lining') + floor(.20, .70, (-.5, 1.05), (.12, .3)) + mat(.36, .21, .62) + mat(-.36, .21, .62) + pedals(.36, .36, .93, 'metal', .085, 3) + belt(.69, .30, -.36, 1.02, -.42) + belt(-.69, .30, -.36, 1.02, -.42) + mirror(0, 1.115, .40, .19, .046, .34, up=.04)
    # A small wheel with three drilled metal arms.
    W, on = steering(.172, .0165, (), None, seams=True, thumb=.16); seen = lambda s, u=0, v=0, w=0: At(-u, v, -w)(s)
    for a in (8, 172, 270):
        x, y = on(a); d = np.array([x, y]) / np.hypot(x, y); p0, p1 = np.append(d * .036, -.022), np.append(d * .162, 0.); W.append(ribbon(spline([p0, p0 * .6 + p1 * .4 + [0, 0, .004], p1], 18), np.interp(np.linspace(0, 1, 18), [0, .25, 1], [.05, .034, .044]), .0045, 'metal', dome=0)); n = np.array([0, 0, -1.])
        for k in (.36, .54, .72): q = p0 * (1 - k) + p1 * k; W.append(At(q[0], q[1], q[2] + .0014)(turned([(.0098, .0), (.0098, .0050), (.0085, .0056), (.0078, .0048), (0, .0046)], 'black', 24)))
    W += [seen(turned([(.047, .012), (.047, .024), (.043, .029), (.030, .030), (.0285, .0275)], 'black', 48), 0, 0, 0), seen(turned([(.0285, .0275), (.026, .031), (.0215, .0325)], 'metal', 40)), seen(slab(.043, .043, .0335, .0214, .001, 'gloss', art=art('badge')))] + [seen(screw(.0035), .038 * np.cos(a), .038 * np.sin(a), .0288) for a in np.arange(6) * np.pi / 3]
    W += [ribbon(np.array([(-.0105, on(90)[1] + .0002 - .0165 * .86 * 0, 0), (.0105, on(90)[1], 0)]), .035, .0295, 'red', (0, 1, 0), 0)]
    K = [At(0, 0, 0)(q) for q in (turned([(0, -.02), (.044, -.02), (.05, -.03), (.055, -.12), (.07, -.24)], 'black', 36),)]
    for sg in (-1, 1): K += [pipe(spline([(sg * .04, .008, .05), (sg * .10, .014, .055), (sg * .165, .02, .046)], 12), .0052, 'chrome', 12), pipe([(sg * .165, .02, .046), (sg * .20, .025, .040)], [.0075, .0085], 'black', 16)]
    return P, W, K, lay

# The old taxi: padded vinyl, wood, chrome, a taximeter and a bench ---------------------------------------------------------------
def taxi():
    lay = dict(eye=[.33, 1.24, -.06], hub=[.33, .935, .37], lean=.52, tilt=.16, look='old'); D0 = At(.33, .945, .568, .16); R0 = At(-.02, .955, .566, .16); at = lambda A, u, v=0., w=.001: [round(float(q), 4) for q in A.point(u, v, w)]
    lay.update(dials=[at(D0, -.082, 0, .0045) + [.052], at(D0, .082, 0, .0045) + [.052]], middle=at(D0, 0, .018, .0055) + [.044, .044], radio=at(R0, 0, .0, .0075) + [.150, .052, .16])
    keep = lambda node, m: None if any(k in node for k in ('steering', 'dash')) else m[:, 2] < -.46 if 'seat' in node else ~((m[:, 2] > .42) & (m[:, 1] < 1.115) & (np.abs(m[:, 0]) < .66)) & ~((np.abs(m[:, 0]) < .17) & (m[:, 1] > 1.26) & (m[:, 1] < 1.435) & (m[:, 2] > .36) & (m[:, 2] < .56)) if 'interior' in node else m[:, 1] > -1
    S = shell('taxi', keep, lambda node, m: ['soft'] * len(m) if 'seat' in node else np.where(m[:, 1] > 1.06, 'lining', np.where(np.abs(m[:, 0]) > .55, 'second', 'dash'))); xs = np.linspace(-.70, .70, 57)
    prof = lambda d=0.: [(.95, 1.03, 0), (.74, 1.052 - d, .08), (.575, 1.046 - d, .045), (.528, 1.018 - d, .028), (.532, .998 - d, .012), (.568, .99 - d, .004), (.590, .892, .004), (.560, .884, .01), (.548, .86, .012), (.565, .80, .03), (.64, .74, .05), (.86, .62, .05), (1.0, .5, 0)]
    st = {-.70: prof(.012), -.45: prof(.003), 0: prof(), .45: prof(.003), .70: prof(.012)}
    P = S + [dashboard(st, xs, ['dash', 'dash', 'dash', 'dash', 'black', 'wood', 'black', 'dash', 'dash', 'dash', 'black', 'black'])]
    P += [pipe(along_dash(st, 5, xs, (-.002, -.001)), .0028, 'chrome', 8), pipe(along_dash(st, 6, xs, (-.002, .001)), .0028, 'chrome', 8)] + [stitches(along_dash(st, 3, xs[2:-2], (-.0005, .009)), (0, .5, -.8), step=.009, long=.006)]
    ring = lambda A, u, v, r: A(moved(turned([(r + .009, 0), (r + .009, .007), (r + .005, .0115), (r + .001, .0085), (r - .0005, .004)], 'chrome', 56), u, v))
    P += [D0(slab(.27, .088, .003, .010, .001, 'black'))] + [q for u in (-.082, .082) for q in (D0(moved(turned([(.056, 0), (.056, .003), (0, .0032)], 'black', 40), u)), ring(D0, u, 0, .052))] + [D0(moved(frame(.050, .050, .003, .0072, .005, .0008, 'chrome'), 0, .018))]
    for k in range(3): P += [D0(moved(knob(.0085, .012, 'chrome', 'black', False), (k - 1) * .022, -.032, .003))]
    # Radio with two knobs and five keys; heater levers; glove box with a script.
    P += [R0(slab(.232, .078, .006, .006, .0015, 'chrome')), R0(moved(slab(.158, .058, .0068, .003, .0006, 'gloss'), 0, .0))] + [R0(moved(knob(.0145, .018, 'chrome', 'black', False), k * .098, 0, .006)) for k in (-1, 1)] + [R0(moved(turned([(.018, .006), (.018, .010), (.0155, .0115)], 'black', 36), k * .098, 0)) for k in (-1, 1)] + [R0(moved(slab(.026, .008, .014, .002, .001, 'chrome'), (k - 2) * .0305, -.0335)) for k in range(5)]
    X = At(-.40, .945, .570, .16); P += [X(frame(.36, .086, .0025, .0025, .008, .0008, 'black')), X(moved(slab(.352, .078, .002, .006, .0006, 'wood'), 0, 0)), X(moved(slab(.11, .034, .0024, .002, .0004, 'wood', art=art('script')), .09, .008)), X(moved(turned([(.013, .0), (.013, .008), (.011, .011), (0, .0115)], 'chrome', 32), 0, .026)), X(moved(slab(.0022, .012, .0118, .0008, .0002, 'black'), 0, .026))]
    H = At(0, .835, .549, -.12); P += [H(slab(.17, .054, .006, .005, .0012, 'chrome')), H(moved(slab(.158, .044, .0066, .003, .0006, 'gloss', art=art('heater')), 0, 0))]; Q = At(-.33, .84, .548, -.12); P.append(Q(slab(.15, .02, .012, .008, .003, 'black', 'chrome')))
    for k, x in enumerate((.60, .56, .10, -.10)): P += [At(x, .842, .550, -.12)(moved(knob(.0095, .02, 'chrome', 'black', False), 0, 0, 0))]
    # Taximeter on the dash, a clock, and dice on the mirror.
    M = At(-.27, 1.098, .66, .12, .42); P += [M(slab(.135, .078, .05, .010, .003, 'black')), M(moved(slab(.122, .066, .0535, .004, .0008, 'gloss', art=art('meter')), 0, 0)), M(moved(slab(.05, .03, .02, .004, .001, 'metal'), 0, -.046, .01)), M(moved(slab(.030, .015, .02, .004, .001, 'red', dome=.002), .02, .045, .015))]
    P += mirror(0, 1.355, .47, .25, .062, .30, 'chrome', .06); M = np.array([.0, 1.318, .44])
    for k, (dx, dy, dz, ro) in enumerate(((.022, -.092, 0, .5), (-.018, -.122, -.01, 1.1))):
        c = M + [dx, dy, dz]; A = At(*c, .25, ro, .3); P += [pipe(spline([M, M * .4 + c * .6 + [dx * .4, 0, 0], c + [0, .02, 0]], 10), .0011, 'thread', 6), *die(.04, c, ro, .25)]
    # On the real door panels: arm rest, window crank, handle.
    D = [side_at(.605, .815, .30)(layers([np.concatenate([rounded(w, h, .02, 6), np.full((24, 1), d)], 1) for w, h, d in ((.30, .05, -.01), (.30, .05, .03), (.285, .042, .045), (.24, .02, .05))], 'soft'))]; X = side_at(.603, .72, .42); D += [X(turned([(.022, -.01), (.022, .006), (.017, .012), (0, .013)], 'chrome', 32)), pipe(spline([X.point(0, 0, .010), X.point(.045, .02, .016), X.point(.085, .035, .014)], 10), .0055, 'chrome', 12), pipe([X.point(.085, .035, .012), X.point(.085, .035, .042)], [.009, .0105], 'black', 16)]; H = side_at(.603, .895, .44); D += [H(slab(.085, .028, .005, .010, .0015, 'chrome')), H(moved(ribbon(spline([(-.034, 0, .002), (-.01, .001, .014), (.02, 0, .014), (.036, 0, .009)], 12), .013, .005, 'chrome', (0, 0, 1)), 0, 0, .003))]; P += both(D)
    line = [(.42, .36), (.455, .50), (.435, .62), (.36, .672), (.15, .672), (-.06, .650), (-.14, .675), (-.20, .80), (-.27, .99), (-.31, 1.08), (-.345, 1.105), (-.39, 1.08), (-.405, .92), (-.36, .60), (-.32, .40)]; half = ([0, 1], [.29, .29])
    for x in (.295, -.295): P += seat(x, line, half, 'soft', 'cloth', (.012, .012), .84, (), None, .045, 80, 97, pleats=13) + headrest(x, 1.185, -.36, .25, .12, .075)
    P.append(pipe([(0, .665, .36), (0, .668, .1), (0, .655, -.08)], .012, 'soft', 10))
    P += cowl('taxi', lay['eye'], (1.03, .92), .66) + tub(.70, .325, .95, 1.02, -.05) + floor(.325, .69, (-1.4, .95), (.10, .10)) + mat(.33, .335, .42) + mat(-.36, .335, .42) + pedals(.33, .47, .74, 'black', .13, 2) + visor(.34, 1.405, .40, .34, .13, -1.30) + visor(-.34, 1.405, .40, .34, .13, -1.30) + both(grab(.60, 1.40, -.22))
    # A big thin wheel with two arms and a chrome horn ring.
    W, on = steering(.196, .0112, (), None, 'black', seams=False); seen = lambda s, u=0, v=0, w=0: At(-u, v, -w)(s)
    for sg in (-1, 1):
        x, y = on(-12 if sg > 0 else 192); W += [ribbon(spline([(sg * .03, -.004, -.006), (sg * .10, -.014, -.013), (x, y, 0)], 18), np.linspace(.060, .030, 18), np.linspace(.016, .010, 18), 'black'), ribbon(spline([(sg * .04, -.006, -.0165), (sg * .10, -.015, -.0225), (sg * .168, -.032, -.011)], 14), np.linspace(.020, .008, 14), .003, 'chrome')]
    a = np.radians(np.linspace(198, 342, 40)); W += [pipe(np.stack([np.cos(a) * .125, np.sin(a) * .125, np.full(40, -.022)], 1), .0036, 'chrome', 10)] + [pipe([(np.cos(q) * .125, np.sin(q) * .125, -.022), (np.cos(q) * .06, np.sin(q) * .06 - .004, -.014)], .0034, 'chrome', 10) for q in np.radians((214, 326))]
    W += [seen(pillow(rounded(.135, .082, .036, 9), .022, 'black', 8, 2.4), 0, .002, .010), seen(turned([(.026, .0315), (.024, .0345), (.0215, .035)], 'chrome', 40), 0, .002), seen(slab(.0425, .0425, .0352, .0212, .001, 'gloss', art=art('badge')), 0, .002)]
    K = [At(0, 0, 0)(q) for q in (turned([(0, -.016), (.036, -.016), (.040, -.026), (.042, -.16), (.05, -.30)], 'dash', 36),)]; K += [pipe(spline([(-.035, .012, .055), (-.10, .034, .056), (-.18, .062, .036)], 14), .0048, 'chrome', 12), pipe([(-.18, .062, .036), (-.20, .069, .030)], [.0105, .0115], 'black', 16), pipe(spline([(.035, .008, .06), (.10, .016, .062), (.16, .022, .05)], 12), .004, 'chrome', 10), pipe([(.16, .022, .05), (.178, .024, .046)], .0072, 'black', 14)]
    return P, W, K, lay

# The 4x4: painted steel, round dials in chrome, screws, a grab bar, long levers --------------------------------------------------
def offroad():
    lay = dict(eye=[.41, 1.62, -.30], hub=[.41, 1.262, .115], lean=.62, tilt=.18, look='old'); D0 = At(.41, 1.318, .345, .18); R0 = At(0, 1.325, .345, .18); at = lambda A, u, v=0., w=.001: [round(float(q), 4) for q in A.point(u, v, w)]
    lay.update(dials=[at(D0, -.078, 0, .0075) + [.054], at(D0, .078, 0, .0075) + [.054]], middle=at(D0, 0, .026, .0065) + [.038, .038], radio=at(R0, 0, .018, .0085) + [.150, .052, .18])
    keep = lambda node, m: None if any(k in node for k in ('steering', 'dash')) or node.startswith('interior_interior') else ~((m[:, 2] > .30) & (m[:, 1] > 1.0) & (m[:, 1] < 1.44)) & ~((np.abs(m[:, 0]) < .16) & (m[:, 1] > 1.70) & (m[:, 1] < 1.825) & (m[:, 2] > .2) & (m[:, 2] < .47)) if node.startswith('interior') else m[:, 1] > -1
    S = shell('offroad', keep, lambda node, m: ['soft'] * len(m) if 'seat' in node else np.where(m[:, 1] > 1.40, 'lining', np.where(np.abs(m[:, 0]) > .70, 'second', 'dash'))); xs = np.linspace(-.80, .80, 57)
    prof = lambda: [(.80, 1.415, 0), (.56, 1.432, .03), (.372, 1.430, .03), (.338, 1.412, .018), (.342, 1.395, .008), (.352, 1.392, .003), (.376, 1.235, .012), (.372, 1.21, .012), (.386, 1.202, .004), (.42, 1.20, .02), (.62, 1.06, .05), (.80, .9, 0)]
    st = {-.80: prof(), 0: prof(), .80: prof()}
    P = S + [dashboard(st, xs, ['dash', 'dash', 'dash', 'dash', 'paint', 'paint', 'paint', 'paint', 'paint', 'black', 'black'])]
    P += [pipe(along_dash(st, 7, xs, (-.002, .002)), .0035, 'chrome', 8), stitches(along_dash(st, 3, xs[2:-2], (.004, .0085)), (0, .8, -.6), step=.009, long=.006)]
    for x in np.linspace(-.76, .76, 9): P.append(At(x, 1.383, .3535, .15)(screw(.0055)))
    ring = lambda A, u, v, r, k='chrome': A(moved(turned([(r + .010, 0), (r + .010, .008), (r + .006, .0145), (r + .001, .012), (r - .0005, .007)], k, 56), u, v))
    P += [D0(slab(.30, .142, .005, .014, .002, 'metal')), D0(moved(slab(.284, .126, .0058, .008, .0006, 'black'), 0, 0))] + [q for u in (-.078, .078) for q in (D0(moved(turned([(.058, 0), (.058, .0065), (0, .0068)], 'black', 40), u)), ring(D0, u, 0, .054))] + [D0(moved(screw(.005), a * .138, b * .060, .005)) for a in (-1, 1) for b in (-1, 1)]
    for k, n in enumerate(('fuelOld', 'tempOld')): u = (k * 2 - 1) * .0; P += []
    # Radio in the middle, three small round gauges to its right, switches with labels below.
    P += [R0(slab(.225, .080, .007, .006, .0015, 'chrome')), R0(moved(slab(.156, .058, .0078, .003, .0006, 'gloss'), 0, .0))]; P[-2], P[-1] = moved(P[-2]), moved(P[-1])
    P[-2:] = [R0(moved(slab(.225, .080, .007, .006, .0015, 'chrome'), 0, .018)), R0(moved(slab(.156, .058, .0078, .003, .0006, 'gloss'), 0, .018))]; P += [R0(moved(knob(.0145, .018, 'black', 'chrome', False), k * .095, .018, .007)) for k in (-1, 1)]
    P.append(R0(moved(slab(.15, .008, .0012, .001, .0003, 'gloss', art=art('labels')), 0, -.034, .001)))
    for k in range(5): u = (k - 2) * .030; P += [R0(moved(turned([(.0085, 0), (.0085, .0045), (.006, .0055), (.0055, .004)], 'chrome', 20), u, -.056)), pipe([R0.point(u, -.056, .002), R0.point(u, -.056 + (.011 if k % 2 else -.011), .026)], [.0026, .0046], 'chrome', 12)]
    for k, n in enumerate(('fuelOld', 'tempOld', 'oilOld')): A = At(-.215 - k * .078, 1.348, .3475, .18); P += [A(slab(.05, .05, .0045, .0249, .0008, 'gloss', art=art(n))), A(turned([(.031, 0), (.031, .0065), (.028, .0105), (.0252, .0085), (.0246, .0046)], 'chrome', 48))]
    B = At(-.52, 1.292, .352, .18); P += [B(pipe(spline([(-.17, 0, 0), (-.165, 0, .034), (-.13, 0, .046), (.13, 0, .046), (.165, 0, .034), (.17, 0, 0)], 30), .0098, 'black', 16))] + [B(moved(turned([(.021, 0), (.021, .004), (.017, .007), (.010, .008)], 'chrome', 30), u)) for u in (-.17, .17)]
    X = At(-.52, 1.232, .372, .1); P += [X(slab(.13, .014, .012, .005, .002, 'chrome'))]; P += [At(x, 1.238, .372, .1)(moved(knob(.0115, .02, 'black', 'chrome', False), 0, 0, 0)) for x in (.68, .635, .15, .11)]; P += [At(.73, 1.335, .347, .18)(vent(.074, .074, 5, .036, 'black', 'chrome', .02)), At(-.735, 1.335, .347, .18)(vent(.074, .074, 5, .036, 'black', 'chrome', .02))]
    # Levers from the floor.
    for x, z, L, lean, r, kind in ((.03, .16, .44, -.36, .021, 'black'), (-.055, .10, .33, -.22, .017, 'red')): a = np.array([x, .82, z]); b = a + np.array([.03 * (x > 0), np.cos(lean) * L, np.sin(lean) * L]); P += [pipe(spline([a, a * .5 + b * .5 + [0, 0, .02], b], 16), .0068, 'chrome', 14), At(*(b + [0, .012, 0]), FLAT)(turned([(.006, -r), (r * .75, -r * .7), (r, 0), (r * .85, r * .55), (r * .45, r * .9), (0, r)], kind, 32)), At(x, .80, z, FLAT)(turned([(.062, 0), (.052, .02), (.044, .026), (.036, .045), (.026, .05), (.018, .075), (.010, .08)], 'black', 32))]
    D = []; X = side_at(.728, 1.05, .28); D += [X(turned([(.022, -.01), (.022, .006), (.017, .012), (0, .013)], 'chrome', 32)), pipe(spline([X.point(0, 0, .010), X.point(.045, .02, .016), X.point(.085, .035, .014)], 10), .0055, 'chrome', 12), pipe([X.point(.085, .035, .012), X.point(.085, .035, .042)], [.009, .0105], 'black', 16)]; H = side_at(.728, 1.24, .30); D += [H(slab(.09, .03, .005, .010, .0015, 'chrome')), H(moved(ribbon(spline([(-.034, 0, .002), (-.01, .001, .014), (.02, 0, .014), (.036, 0, .009)], 12), .013, .005, 'chrome', (0, 0, 1)), 0, 0, .003))]; D += [side_at(.728, 1.15, .06)(layers([np.concatenate([rounded(w, h, .02, 6), np.full((24, 1), d)], 1) for w, h, d in ((.28, .05, -.01), (.28, .05, .035), (.265, .042, .05), (.22, .02, .055))], 'soft'))]; P += both(D)
    P += cowl('offroad', lay['eye'], (1.41, .76), .74) + tub(.79, .635, .74, 1.40, .60) + floor(.635, .78, (-1.9, .72), (.13, .15)) + mat(.41, .645, .28, kind='black') + mat(-.41, .645, .28) + pedals(.41, .79, .56, 'metal', .10, 3) + mirror(0, 1.795, .335, .23, .06, .30, 'chrome', .05) + visor(.37, 1.845, .345, .40, .14, -1.36) + visor(-.37, 1.845, .345, .40, .14, -1.36)
    W, on = steering(.200, .0125, (), None, 'black', seams=False); seen = lambda s, u=0, v=0, w=0: At(-u, v, -w)(s)
    for a in (2, 178, 270): x, y = on(a); d = np.array([x, y]) / np.hypot(x, y); W += [ribbon(spline([np.append(d * .025, .004), np.append(d * .11, -.004), np.append(d * .194, 0)], 16), np.linspace(.032, .020, 16), np.linspace(.013, .009, 16), 'metal', dome=.2)]
    n = 40; a = np.arange(n) / n * 2 * np.pi; W += [outward(pipe([(np.cos(q) * .1905, np.sin(q) * .1905, -.004), (np.cos(q) * .1905, np.sin(q) * .1905, .004)], .0035, 'black', 6)) for q in a]
    W += [seen(turned([(.052, .0), (.052, .012), (.046, .022), (.030, .028), (.0265, .0285)], 'black', 48)), seen(turned([(.0265, .0285), (.0245, .0325), (.0215, .0335)], 'chrome', 40)), seen(slab(.043, .043, .0338, .0214, .001, 'gloss', art=art('badge')))]
    K = [At(0, 0, 0)(q) for q in (turned([(0, -.014), (.032, -.014), (.036, -.024), (.036, -.14), (.045, -.32)], 'black', 36),)]; K += [pipe(spline([(.03, .008, .06), (.10, .018, .064), (.165, .026, .05)], 12), .0042, 'chrome', 10), pipe([(.165, .026, .05), (.184, .029, .045)], .0078, 'black', 14)]
    return P, W, K, lay

CARS = {'sedan': sedan, 'sport': sport, 'taxi': taxi, 'offroad': offroad}
def build(name):
    body, inside, wheel, info, plates = autos.read(name); autos.CARS[name]['body'] = body; P, W, K, lay = CARS[name](); lay['screen'] = windscreen(name); finish(name, P, W, K, lay, body, info)
if __name__ == '__main__':
    for n in sys.argv[1:] or CARS: build(n)
