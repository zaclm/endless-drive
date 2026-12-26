"""
Grows the trees: python art/trees.py
Leaves are modelled one by one and photographed in Blender in even light; the trees carry those
pictures on small cards at the ends of real branches. Far away a tree is a picture of itself.
Writes public/trees/trees.bin and public/tex/trees.webp.
"""
import sys, os
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import Mesh, together
import pack
HERE = os.path.dirname(os.path.abspath(__file__)); CELL = 512; ROWS = 3
# Where each picture lies on the sheet: column, row from the top.
SHEET = {'broad': (0, 0), 'small': (1, 0), 'needle': (2, 0), 'frond': (3, 0), 'tree': (0, 1), 'poplar': (1, 1), 'conifer': (2, 1), 'palm': (3, 1), 'blossom': (0, 2), 'ember': (1, 2), 'tuft': (2, 2), 'paddle': (3, 2)}
def place(name, u, v):
    """Sheet position of a point of a picture; u to the right and v upwards, 0..1."""
    c, r = SHEET[name]; e = .006; return (c + e + u * (1 - 2 * e)) / 4, 1 - (r + 1 - e - v * (1 - 2 * e)) / ROWS
BARK_AT = place('frond', .985, .985)

R = np.random.default_rng(5)
unit = lambda v: v / (np.linalg.norm(v) + 1e-9)

# Leaves ------------------------------------------------------------------------------------------------
def leaf(base, way, up, long, wide, bend=.25, kind='broad'):
    """One leaf: a pointed oval folded along its rib."""
    way = unit(way); side = unit(np.cross(way, up)); up = np.cross(side, way); prof = {'broad': [(0, .0), (.12, .55), (.35, 1), (.62, .8), (.85, .35), (1, 0)], 'small': [(0, 0), (.2, .8), (.45, 1), (.75, .6), (1, 0)], 'blade': [(0, .6), (.5, 1), (1, .1)]}[kind]
    v, t = [], []
    for s, w in prof:
        c = base + way * s * long + up * (-bend * s * s * long); v += [c - side * w * wide / 2 + up * w * wide * .16, c, c + side * w * wide / 2 + up * w * wide * .16]
    for k in range(len(prof) - 1):
        a = k * 3; t += [[a, a + 1, a + 3], [a + 1, a + 4, a + 3], [a + 1, a + 2, a + 4], [a + 2, a + 5, a + 4]]
    return Mesh(np.array(v), np.array(t))
def stem(p, r0, r1, seg=5):
    p = np.asarray(p); k = len(p); r = np.linspace(r0, r1, k); a = np.arange(seg) / seg * 2 * np.pi; d = np.gradient(p, axis=0); v = []; ref = np.array([.13, .2, .97])
    for i in range(k): s = unit(np.cross(ref, d[i])); u = unit(np.cross(d[i], s)); v.append(p[i] + r[i] * (np.cos(a)[:, None] * s + np.sin(a)[:, None] * u))
    v = np.concatenate(v); q = np.arange(seg); s = (q + 1) % seg; t = np.concatenate([np.concatenate([np.stack([i * seg + q, i * seg + s, (i + 1) * seg + s], 1), np.stack([i * seg + q, (i + 1) * seg + s, (i + 1) * seg + q], 1)]) for i in range(k - 1)])
    n = v - np.repeat(p, seg, 0); return Mesh(v, t, n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9))

def twig(kind):
    """A flat spray of leaves in a square from (-1,-1) to (1,1), looking at it along -z. Materials 0..5 are shades of leaf, 6 is wood."""
    out = []
    def put(m, k): m.m[:] = k; out.append(m)
    if kind in ('broad', 'small'):
        big = kind == 'broad'; arms = [(np.array([0, -.95, 0]), np.array([0, 1, 0]), 1.55)]; n = 13 if big else 13
        for k in range(n): f = (k + 1) / (n + 1); s = 1 if k % 2 else -1; arms.append((np.array([0, -.95 + 1.55 * f, 0]), unit(np.array([s * 1.0, .75, R.normal() * .25])), (.98 if big else .86) * (.32 + .72 * np.sin(np.pi * f ** .75)) * (.8 + .35 * R.random())))
        for a, d, l in arms:
            put(stem([a, a + d * l * .5 + [0, .02, 0], a + d * l], .012, .004), 6); m = int(l * (38 if big else 42))
            for q in range(m):
                f = (q + .7) / m; b = a + d * l * f; s = 1 if q % 2 else -1; side = np.cross(d, [0, 0, 1]); way = unit(side * s * .9 + d * .7 + R.normal(size=3) * .3); up = unit(np.array([0, 0, 1]) + R.normal(size=3) * .45)
                z = (.122 if big else .1) * (.8 + .4 * R.random()); b2 = b + [0, 0, R.normal() * .1]
                if np.abs(b2 + way * z)[:2].max() < .97: put(leaf(b2, way, up, z, z * (.72 if big else .62), .3 * R.random(), kind), int(R.random() * 6))
    if kind == 'needle':
        arms = [(np.array([0, -.95, 0]), np.array([0, 1, 0]), 1.8)] + [(np.array([0, -.8 + 1.55 * f, 0]), unit(np.array([s, .55, 0])), .95 * (1.1 - .8 * f)) for f in np.linspace(0, .92, 13) for s in (-1, 1)]
        for a, d, l in arms:
            put(stem([a, a + d * l * .5 - [0, .03 * l, 0], a + d * l - [0, .02, .05]], .013, .005), 6)
            for q in range(int(l * 95)):
                b = a + d * l * R.random(); t = R.random() * 6.28; side = unit(np.cross(d, [0, 0, 1])); way = unit(d * .75 + (side * np.cos(t) + np.array([0, 0, 1]) * np.sin(t)) * .9); z = .085 + .05 * R.random()
                if np.abs(b + way * z)[:2].max() < .98: put(leaf(b, way, R.normal(size=3), z, .013, 0, 'blade'), int(R.random() * 6))
    if kind == 'frond':
        p = np.array([[np.sin(t * .5) * .05, -.98 + 1.94 * t, -.1 * t * t] for t in np.linspace(0, 1, 9)]); put(stem(p, .022, .005), 6)
        for q in range(128):
            t = .1 + .88 * q / 128; b = np.array([np.interp(t, np.linspace(0, 1, 9), p[:, k]) for k in range(3)]); s = 1 if q % 2 else -1; l = .82 * np.sin(np.pi * min(1, t * .86 + .1)) ** .7; way = unit(np.array([s, .55 + t * .7, -.12 + R.normal() * .06])); put(leaf(b, way, np.array([0, 0, 1]), l, .04, .28, 'blade'), int(R.random() * 6))
    if kind in ('blossom', 'ember'):
        # A spray full of flowers. Their colour is redder than any leaf, by which the game knows to leave it as it is.
        for k in range(150):
            a, r = R.random() * 6.28, .93 * np.sqrt(R.random()); b = np.array([np.cos(a) * r, np.sin(a) * r, -.12 - .1 * R.random()]); way = unit(np.array([R.normal(), R.normal(), .4])); z = .12 + .06 * R.random()
            if np.abs(b + way * z)[:2].max() < .97: put(leaf(b, way, unit(np.array([0, 0, 1]) + R.normal(size=3) * .4), z, z * .6, .3, 'small'), int(R.random() * 6))
        for k in range(230):
            a, r = R.random() * 6.28, .88 * np.sqrt(R.random()); c = np.array([np.cos(a) * r, np.sin(a) * r, .02 + .08 * R.random()]); face = unit(np.array([0, 0, 1]) + R.normal(size=3) * .45); s = unit(np.cross(face, [.3, 1, 0])); u = np.cross(face, s); m = (7 if kind == 'blossom' else 9) + int(R.random() * 2)
            for p in range(5): q = p / 5 * 6.283 + a; way = unit(s * np.cos(q) + u * np.sin(q) + face * .35); put(leaf(c, way, face, .078, .066, -.3, 'small'), m)
    if kind == 'tuft':
        for k in range(130):
            x = R.normal() * .3; lean = x * .9 + R.normal() * .35; h = (1.0 + .85 * R.random()) * (1 - .3 * abs(x)); way = unit(np.array([lean, 1.35, R.normal() * .3])); b = np.array([np.clip(x, -.6, .6), -.985, R.normal() * .06])
            if abs((b + way * h)[0]) < .97 and (b + way * h)[1] < .97: put(leaf(b, way, unit(np.array([R.normal() * .5, 0, 1])), h, .035 + .02 * R.random(), .25 * R.random(), 'blade'), int(R.random() * 6))
    if kind == 'paddle':
        # One big leaf like a banana's, torn along its ribs.
        put(stem([(0, -.98, 0), (0, 0, .03), (0, .92, 0)], .03, .008), 5); n = 46
        for q in range(n):
            t = q / n; y = -.72 + 1.62 * t; wide = .43 * np.sin(np.pi * min(1, t * .9 + .09)) ** .55
            for s in (-1, 1):
                gap = .02 * (R.random() < .12); a = np.array([0, y, .02]); way = unit(np.array([s, .42 + .2 * t, -.1 + .05 * R.normal()])); l = wide * (.96 + .07 * R.random()) * 1.1; h = 1.62 / n * (1.15 - gap * 20)
                v = np.array([a, a + [0, h, 0], a + way * l + [0, h * .75, 0], a + way * l]); put(Mesh(v, np.array([[0, 1, 2], [0, 2, 3]] if s < 0 else [[0, 2, 1], [0, 3, 2]])), 2 + int(R.random() * 4))
    return together(out)

# Trees --------------------------------------------------------------------------------------------------
class Tree:
    def __init__(self): self.wood = []; self.cards = []; self.ends = []
    def limb(self, a, way, long, r0, r1, steps=5, sag=0.0, wander=.12, seg=6):
        p = [np.array(a, float)]; d = unit(np.array(way, float))
        for k in range(steps): d = unit(d + R.normal(size=3) * wander + np.array([0, -sag, 0])); p.append(p[-1] + d * long / steps)
        self.wood.append(stem(p, r0, r1, seg)); return np.array(p), d
    def card(self, at, size, out, name, tilt=.6):
        """A square of leaves around a point, turned roughly outwards."""
        n = unit(np.asarray(out) + R.normal(size=3) * tilt); s = unit(np.cross(n, [0, 1, 0]) + R.normal(size=3) * .25); u = unit(np.cross(s, n)); self.cards.append((np.asarray(at, float), n, s * size / 2, u * size / 2, name))

def broad(seed):
    """A street tree with a round crown."""
    global R; R = np.random.default_rng(seed); t = Tree(); p, d = t.limb((0, 0, 0), (0, 1, 0), 2.7, .16, .11, 5, 0, .04, 9); top = p[-1]; c = np.array([0, 4.95, 0]); rad = np.array([2.5, 2.15, 2.5])
    for k in range(7):
        a = k * 2.4 + R.random() * .5; lean = .55 + .5 * R.random() if k else .1; q, dq = t.limb(top - [0, .3 * R.random(), 0], (np.cos(a) * lean, 1, np.sin(a) * lean), 1.9 + .8 * R.random(), .075, .035, 5, .02, .1, 6)
        for j in range(4):
            s = q[2 + j % 4]; b = a + R.normal() * 1.1; w, dw = t.limb(s, (np.cos(b), .55 + .6 * R.random(), np.sin(b)), 1.0 + .6 * R.random(), .03, .012, 3, .03, .16, 4); t.ends += [w[-1], w[-2]]
        t.ends.append(q[-1])
    for e in t.ends: [t.card(e + R.normal(size=3) * .18, .85 + .3 * R.random(), (e - c) + [0, .6, 0], 'broad', 1.0) for _ in range(2)]
    for k in range(230):
        y = 1 - 1.72 * (k + .5) / 230; r = np.sqrt(1 - y * y); a = k * 2.39996; o = np.array([np.cos(a) * r, y, np.sin(a) * r]); t.card(c + o * rad * (.66 + .4 * R.random()), .7 + .45 * R.random(), o + [0, .25, 0], 'broad', .95)
    return t, c, rad
def poplar(seed):
    global R; R = np.random.default_rng(seed); t = Tree(); p, _ = t.limb((0, 0, 0), (0, 1, 0), 9.0, .15, .02, 9, 0, .02, 7); c = np.array([0, 5.3, 0]); rad = np.array([1.1, 4.2, 1.1])
    for k in range(26):
        f = .16 + .8 * k / 26; s = np.array([np.interp(f, np.linspace(0, 1, 10), p[:, i]) for i in range(3)]); a = k * 2.4; w, _ = t.limb(s, (np.cos(a) * .55, 1, np.sin(a) * .55), 1.5 * (1.1 - .6 * f), .03, .008, 3, 0, .06, 4); t.card(w[-1], .8, (np.cos(a), .5, np.sin(a)), 'small', .9); t.card(w[-2], .8, (np.cos(a), .4, np.sin(a)), 'small')
    for k in range(120):
        y = 1 - 1.9 * (k + .5) / 120; r = np.sqrt(max(0, 1 - y * y)) ** .8; a = k * 2.39996; o = np.array([np.cos(a) * r, y, np.sin(a) * r]); t.card(c + o * rad * (.66 + .4 * R.random()), .6 + .3 * R.random(), o + [0, .2, 0], 'small', .9)
    return t, c, rad
def conifer(seed):
    global R; R = np.random.default_rng(seed); t = Tree(); p, _ = t.limb((0, 0, 0), (0, 1, 0), 9.2, .17, .015, 9, 0, .012, 8); c = np.array([0, 4.6, 0]); rad = np.array([2.0, 4.6, 2.0])
    for ring in range(17):
        f = ring / 17; y = 1.0 + 7.9 * f ** .95; long = 2.15 * (1 - f) ** .85 + .22; n = 8 if f < .7 else 6
        for k in range(n):
            a = (k + .5 * (ring % 2)) / n * 6.283 + R.normal() * .12; o = np.array([np.cos(a), 0, np.sin(a)]); l = long * (.85 + .3 * R.random()); drop = .28 + .25 * (1 - f); m = np.array([0, y, 0]) + o * l * .52 + [0, -l * .5 * drop, 0]; way = unit(o + [0, -drop, 0]); side = np.cross([0, 1, 0], o)
            t.cards.append((m, unit(np.cross(side, way) * -1), unit(side) * l * .36 * (1 if f < .8 else 1.2), way * l * .55, 'needle'))
    t.card(np.array([0, 9.1, 0]), .8, (1, 0, 0), 'needle', 0); t.card(np.array([0, 9.1, 0]), .8, (0, 0, 1), 'needle', 0)
    return t, c, rad
def palm(seed):
    global R; R = np.random.default_rng(seed); t = Tree(); q = np.linspace(0, 1, 9); p = np.stack([.55 * q * q, 6.4 * q, 0 * q], 1); t.wood.append(stem(p, .2, .13, 10)); top = p[-1]; c = top; rad = np.array([2.6, 1.8, 2.6])
    for k in range(34):
        a = k * 2.39996; up = 1.2 - 1.95 * k / 34; l = 2.7 + .4 * R.random(); o = np.array([np.cos(a), 0, np.sin(a)]); side = np.cross([0, 1, 0], o); last = top + [0, .1, 0]; d = unit(o * np.cos(up) + np.array([0, 1, 0]) * np.sin(up))
        # Three bent pieces per frond.
        for s in range(3): d2 = unit(d + np.array([0, -.34 * s, 0])); e = last + d2 * l / 3; t.cards.append(((last + e) / 2, unit(np.cross(d2, side)), side * .7, (e - last) / 2, ('frond', s))); last = e; d = d2
    t.wood.append(stem([top - [0, .15, 0], top + [0, .12, 0]], .2, .1, 9)); return t, c, rad
def bush(seed):
    global R; R = np.random.default_rng(seed); t = Tree(); c = np.array([0, .5, 0]); rad = np.array([.68, .55, .68])
    for k in range(4): a = k * 1.7; t.limb((0, 0, 0), (np.cos(a) * .6, 1, np.sin(a) * .6), .7, .02, .008, 3, 0, .1, 4)
    for k in range(80): y = 1 - 1.35 * (k + .5) / 80; r = np.sqrt(max(0, 1 - y * y)); a = k * 2.39996; o = np.array([np.cos(a) * r, y, np.sin(a) * r]); t.card(c + o * rad * (.55 + .45 * R.random()), .4 + .16 * R.random(), o + [0, .3, 0], 'small', .9)
    return t, c, rad

# Garden plants: only leaves, no wood of their own ----------------------------------------------------------
def hedge():
    """Two metres of clipped hedge along x."""
    t = Tree(); c = np.array([0, .5, 0]); rad = np.array([1.1, .52, .36])
    for k in range(120):
        side = R.integers(0, 5); x, y, z = R.uniform(-.98, .98), R.uniform(.08, .95), R.uniform(-.27, .27)
        at, out = ((x, y, .28), (0, .1, 1)) if side < 2 else ((x, y, -.28), (0, .1, -1)) if side < 4 else ((x, .95, z), (0, 1, 0)); t.card(np.array(at) + R.normal(size=3) * .025, .4 + .14 * R.random(), np.array(out, float), 'small', .28)
    for s in (-1, 1): [t.card((s, y, z), .5, (s, 0, 0), 'small', .3) for y in (.25, .6, .8) for z in (-.12, .12)]
    return t.cards, c, rad
def bed(kind):
    """A flower bed, one metre sixty along x: tufts of grass with flowers above them."""
    def make():
        t = Tree(); c = np.array([0, .1, 0]); rad = np.array([.95, .55, .45])
        for k in range(13): x = -.72 + 1.44 * (k + .5) / 13; a = R.random() * 3.1; s = np.array([np.cos(a), 0, np.sin(a)]); h = .2 + .08 * R.random(); t.cards.append((np.array([x, h, R.uniform(-.16, .16)]), unit(np.cross(s, [0, 1, 0])), s * .26, np.array([0, h, 0]), 'tuft'))
        for k in range(20): t.card((R.uniform(-.7, .7), .2 + .22 * R.random(), R.uniform(-.2, .2)), .36 + .12 * R.random(), (R.normal() * .5, 1, R.normal() * .5), kind if k % 4 else 'small', .4)
        return t.cards, c, rad
    return make
def tuft():
    t = Tree()
    for k in range(4): a = k * np.pi / 4 + .2; s = np.array([np.cos(a), 0, np.sin(a)]); h = .19 + .05 * R.random(); t.cards.append((np.array([.03 * (k - 1.5), h, 0]), unit(np.cross(s, [0, 1, 0])), s * .27, np.array([0, h, 0]), 'tuft'))
    return t.cards, np.array([0, 0, 0]), np.array([.35, .5, .35])
def paddles():
    """A tropical plant with leaves as long as an arm."""
    t = Tree(); c = np.array([0, .8, 0]); rad = np.array([1.5, 1.7, 1.5])
    for k in range(13):
        a = k * 2.39996; up = 1.42 - .95 * k / 13; o = np.array([np.cos(a), 0, np.sin(a)]); side = np.cross([0, 1, 0], o); l = 1.75 + .5 * R.random(); last = o * .06; d = unit(o * np.cos(up) + np.array([0, np.sin(up), 0]))
        for s in range(3): d2 = unit(d + np.array([0, -.3 * s, 0])); e = last + d2 * l / 3; t.cards.append(((last + e) / 2, unit(np.cross(d2, side)), side * .42, (e - last) / 2, ('paddle', s))); last = e; d = d2
    return t.cards, c, rad
def climber(kind):
    """Flowers that climb a wall: three metres wide, hanging over at the top. The wall is at z = 0."""
    def make():
        t = Tree(); c = np.array([0, 1.6, -.6]); rad = np.array([1.9, 1.9, 1.0])
        for k in range(95):
            x = np.clip(R.normal() * .62, -1.45, 1.45); y = R.uniform(.1, 2.75) * (1 - .22 * abs(x) / 1.45); full = .08 + .3 * (y / 2.75) ** 2; t.card((x, y, full * R.random() + .04), .5 + .28 * R.random(), (R.normal() * .4, .25, 1), kind if R.random() < .3 + .55 * y / 2.75 else 'small', .4)
        return t.cards, c, rad
    return make
PLANTS = {'hedge': hedge, 'bed': bed('blossom'), 'bed2': bed('ember'), 'tuft': tuft, 'paddles': paddles, 'climber': climber('blossom'), 'climber2': climber('ember')}

def cards(list_, c, rad, soft=.74):
    """Two triangles per card. Lit as if the crown were one soft ball, so it does not sparkle."""
    v, n, uv, t, ao = [], [], [], [], []
    for at, face, s, u, name in list_:
        k = len(v); piece = name[1] if isinstance(name, tuple) else None; name = name[0] if isinstance(name, tuple) else name
        for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            p = at + s * a + u * b; o = (p - c) / rad; v.append(p); n.append(unit(unit(o + [0, .3, 0]) * soft + face * (1 - soft) * np.sign(face @ (o + [0, .2, 0]) + 1e-6)))
            vv = (b + 1) / 2 if piece is None else (piece + (b + 1) / 2) / 3; uv.append(place(name, (a + 1) / 2, vv)); d = np.linalg.norm(o); ao.append(np.clip(.28 + .62 * min(d, 1.05) ** 1.6 + .16 * o[1], .16, 1))
        t += [[k, k + 1, k + 2], [k, k + 2, k + 3]]
    m = Mesh(np.array(v), np.array(t), np.array(n)); m.uv = np.array(uv); m.ao = np.array(ao); return m
def bark(mesh, c, rad):
    mesh.uv = np.tile(BARK_AT, (len(mesh.v), 1)); o = np.linalg.norm((mesh.v - c) / rad, axis=1); mesh.ao = np.clip(.45 + .6 * o, .4, 1) * np.clip(.55 + mesh.v[:, 1] * .8, .55, 1); return mesh
def plus(a, b):
    m = together([a, b]); m.uv = np.concatenate([a.uv, b.uv]); m.ao = np.concatenate([a.ao, b.ao]); return m
def stand(name, wide, tall, y0=0.0):
    """A picture of the whole tree on three crossing planes."""
    v, n, uv, t = [], [], [], []
    for k in range(3):
        a = k * np.pi / 3; s = np.array([np.cos(a), 0, np.sin(a)]); q = len(v)
        for x, y in ((-1, 0), (1, 0), (1, 1), (-1, 1)): v.append(s * x * wide / 2 + [0, y0 + y * tall, 0]); n.append(unit(s * x * .75 + [0, .3 + y * .5, 0] + np.cross(s, [0, 1, 0]) * .3)); uv.append(place(name, (x + 1) / 2, y))
        t += [[q, q + 1, q + 2], [q, q + 2, q + 3]]
    m = Mesh(np.array(v), np.array(t), np.array(n)); m.uv = np.array(uv); m.ao = np.full(len(v), .85); return m

# Pictures ---------------------------------------------------------------------------------------------------
def photograph(objects, half, centre, out, samples=40):
    """Even light from everywhere, no background, seen along -z in game axes."""
    import bpy
    s = bpy.context.scene; s.render.film_transparent = True; s.view_settings.view_transform = 'Standard'; s.view_settings.look = 'None'; s.cycles.samples = samples; s.render.resolution_x = s.render.resolution_y = CELL
    c = bpy.data.cameras.new('c'); c.type = 'ORTHO'; c.ortho_scale = half * 2; o = bpy.data.objects.new('c', c); s.collection.objects.link(o); s.camera = o; o.location = (centre[0], -40, centre[1]); o.rotation_euler = (np.pi / 2, 0, 0); s.render.image_settings.color_mode = 'RGBA'; s.render.filepath = out; bpy.ops.render.render(write_still=True)
SHADES = {str(k): (tuple(np.array([.50, .52, .40]) * (.62 + .13 * k) * np.array([1 + .05 * (k % 3 - 1), 1, 1 - .06 * (k % 2)])), .7, 0) for k in range(6)}; SHADES['6'] = ((.16, .12, .085), .9, 0); SHADES.update({'7': ((.78, .09, .36), .6, 0), '8': ((.86, .22, .5), .6, 0), '9': ((.9, .2, .05), .6, 0), '10': ((.95, .36, .08), .6, 0)})
def clean_scene():
    import bpy
    pack.scene((CELL, CELL), 40); w = bpy.context.scene.world; [w.node_tree.links.remove(l) for l in list(w.node_tree.links) if l.to_node.name == 'Background']; w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 1.0
def sheet(trees):
    import bpy
    from PIL import Image, ImageFilter
    S = Image.new('RGBA', (CELL * 4, CELL * ROWS)); T = pack.TMP
    def paste(name, f):
        c, r = SHEET[name]; S.paste(Image.open(f).convert('RGBA'), (c * CELL, r * CELL))
    for name in ('broad', 'small', 'needle', 'frond', 'blossom', 'ember', 'tuft', 'paddle'):
        clean_scene(); pack.thing(name, twig(name), [str(k) for k in range(11)], SHADES, {}); photograph(None, 1.0, (0, 0), f'{T}leaf-{name}.png'); paste(name, f'{T}leaf-{name}.png')
    # A patch of bark in a corner that no leaf reaches.
    c, r = SHEET['frond']; S.paste((92, 78, 64, 255), (int((c + .965) * CELL), int(r * CELL), int((c + 1) * CELL), int((r + .035) * CELL))); S.save(f'{T}sheet0.png')
    for name in ('tree', 'poplar', 'conifer', 'palm'):
        clean_scene(); wood, leaves, wide, tall = trees[name]; o = pack.thing('w', Mesh(wood.v, wood.t, wood.n, 6), [str(k) for k in range(7)], SHADES, {})
        me = bpy.data.meshes.new('l'); me.from_pydata(pack.to_blender(leaves.v).tolist(), [], leaves.t.tolist()); u = me.uv_layers.new(name='u'); u.data.foreach_set('uv', leaves.uv[leaves.t.ravel()].ravel()); lo = bpy.data.objects.new('l', me); bpy.context.scene.collection.objects.link(lo)
        m = bpy.data.materials.new('l'); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; i = nt.nodes.new('ShaderNodeTexImage'); i.image = bpy.data.images.load(f'{T}sheet0.png', check_existing=False); nt.links.new(i.outputs[0], b.inputs['Base Color']); nt.links.new(i.outputs[1], b.inputs['Alpha']); b.inputs['Roughness'].default_value = .9; b.inputs['Specular IOR Level'].default_value = 0; me.materials.append(m)
        bpy.context.scene.cycles.transparent_max_bounces = 24; photograph(None, max(wide, tall) / 2, (0 if name != 'palm' else .3, tall / 2), f'{T}far-{name}.png', 28); im = Image.open(f'{T}far-{name}.png').convert('RGBA')
        # Fill the cell with the tree, whatever its shape.
        k = wide / max(wide, tall); j = tall / max(wide, tall); w = im.crop((int(CELL * (1 - k) / 2), int(CELL * (1 - j) / 2), int(CELL * (1 + k) / 2), int(CELL * (1 + j) / 2))).resize((CELL, CELL), Image.LANCZOS); w.save(f'{T}far-{name}.png'); paste(name, f'{T}far-{name}.png')
    # Colour runs on under the clear parts, or every leaf would get a dark rim from a distance.
    a = np.asarray(S).astype(float) / 255; rgb, al = a[..., :3], a[..., 3:]
    for rad in (2, 4, 8, 16, 32):
        w = np.stack([np.asarray(Image.fromarray((np.clip(q, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(rad))).astype(float) / 255 for q in list(np.moveaxis(rgb * al, -1, 0)) + [al[..., 0]]], -1); fill = w[..., :3] / np.maximum(w[..., 3:], 1e-3); hit = (al < .5) & (w[..., 3:] > .02); rgb = np.where(hit, fill, rgb); al2 = np.where(hit, 1, al); al_keep = al if rad == 2 else al_keep; al = al2
    out = np.concatenate([rgb, np.asarray(S).astype(float)[..., 3:] / 255], -1); im = Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)); im.save(os.path.join(HERE, '..', 'public', 'tex', 'trees.webp'), quality=88, method=6, exact=True); im.save(f'{T}shots/trees.png')

if __name__ == '__main__':
    import json
    trees, parts = {}, []
    make = {'tree': (broad, 11, 5.9, 7.3), 'poplar': (poplar, 12, 3.2, 9.8), 'conifer': (conifer, 13, 4.9, 9.8), 'palm': (palm, 14, 6.4, 8.3), 'bush': (bush, 15, 1.7, 1.2)}
    for name, (f, seed, wide, tall) in make.items():
        t, c, rad = f(seed); wood = bark(together(t.wood), c, rad); leaves = cards(t.cards, c, rad); trees[name] = (wood, leaves, wide, tall)
        # Half way off: fewer and larger cards on a bare trunk.
        n = {'tree': 150, 'poplar': 90, 'conifer': 96, 'palm': 36, 'bush': 34}[name]; pick_ = t.cards if name == 'palm' else [t.cards[int(k)] for k in np.linspace(0, len(t.cards) - 1, n)]; grown = {'tree': 1.3, 'poplar': 1.3, 'conifer': 1.2, 'palm': 1.0, 'bush': 1.1}[name]
        if name == 'palm': pick_ = [q for k, q in enumerate(t.cards) if (k // 3) % 3 != 2]; grown = 1.15
        trunk = bark(stem([(0, 0, 0), (0, min(3.0, tall * .4), 0)] if name != 'palm' else [(0, 0, 0), (.14, 3.2, 0), (.55, 6.4, 0)], .15, .1, 5), c, rad) if name != 'bush' else None
        far = cards([(a, n_, s * grown, u * (grown if name != 'palm' else 1), q) for a, n_, s, u, q in pick_], c, rad); far = plus(trunk, far) if trunk is not None else far
        parts += [(f'{name}0w', wood), (f'{name}0l', leaves), (f'{name}1', far)] + ([(f'{name}2', stand(name, wide, tall))] if name != 'bush' else [])
        print(name, 'wood', len(wood.t), 'leaves', len(leaves.t), 'middle', len(far.t), flush=True)
    R = np.random.default_rng(77)
    for name, f in PLANTS.items():
        m = cards(*f()); parts.append((f'{name}0l', m)); print(name, len(m.t), flush=True)
    blob = b''; info = []
    for name, m in parts:
        at = len(blob); p = m.v.astype(np.float32); n = np.concatenate([np.round(m.n / (np.linalg.norm(m.n, axis=1, keepdims=True) + 1e-9) * 127), np.zeros((len(m.v), 1))], 1).astype(np.int8); uv = np.round(np.clip(m.uv, 0, 1) * 65535).astype(np.uint16); ao = np.round(np.clip(m.ao, 0, 1) * 255).astype(np.uint8); ao = np.concatenate([ao, np.zeros(-len(ao) % 4, np.uint8)])
        info.append(dict(name=name, points=len(m.v), indices=int(m.t.size), at=at)); blob += p.tobytes() + n.tobytes() + uv.tobytes() + ao.tobytes() + m.t.astype(np.uint16).tobytes(); blob += b'\0' * (-len(blob) % 4)
    head = json.dumps(info).encode(); head += b' ' * (-(len(head) + 4) % 4); d = os.path.join(HERE, '..', 'public', 'trees'); os.makedirs(d, exist_ok=True); open(f'{d}/trees.bin', 'wb').write(len(head).to_bytes(4, 'little') + head + blob); print('trees.bin', len(blob) // 1024, 'KB', flush=True)
    if 'noshots' not in sys.argv: sheet(trees)
