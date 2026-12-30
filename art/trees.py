"""
Grows the trees: python art/trees.py            everything
                 python art/trees.py shapes     only the shapes, with the leaf pictures as they are
Leaves are drawn, laid along small branches and photographed in Blender in even light; the trees carry those
pictures at the ends of real branches, which grow towards free space as in nature. Far away a tree is a picture of itself.
Writes public/trees/trees.bin, public/tex/trees.webp (colour) and public/tex/trees.n.webp (which way each leaf looks).
"""
import sys, os, json, subprocess
import numpy as np
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import Mesh, together
import pack
HERE = os.path.dirname(os.path.abspath(__file__)); UNIT = 512; COLS, ROWS = 8, 4; T = pack.TMP
# Where each picture lies on the sheet, in units: column, row from the top, width, height.
SHEET = {'plane': (0, 0, 2, 2), 'locust': (2, 0, 2, 2), 'broad': (4, 0, 2, 2), 'small': (6, 0, 2, 2), 'needle': (0, 2, 2, 2), 'frond': (2, 2, 1, 2),
         'far-tree': (3, 2, 1, 1), 'far-plane': (4, 2, 1, 1), 'far-locust': (5, 2, 1, 1), 'far-poplar': (6, 2, 1, 1), 'far-conifer': (7, 2, 1, 1), 'far-palm': (3, 3, 1, 1), 'blossom': (4, 3, 1, 1), 'ember': (5, 3, 1, 1), 'tuft': (6, 3, 1, 1), 'paddle': (7, 3, 1, 1)}
def place(name, u, v):
    """Sheet position of a point of a picture; u to the right and v upwards, 0..1."""
    c, r, w, h = SHEET[name]; e = .004; return (c + (e + u * (1 - 2 * e)) * w) / COLS, 1 - (r + (1 - e - v * (1 - 2 * e)) * h) / ROWS
BARK_AT = place('frond', .985, .992)

R = np.random.default_rng(5)
unit = lambda v: v / (np.linalg.norm(v) + 1e-9)
units = lambda v: v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9)

# Leaves ------------------------------------------------------------------------------------------------
def leaf_picture(kind, H=320):
    """One leaf seen from above: outline, veins and colour. Base at the bottom, tip at the top. Grey-green; each tree brings its own green."""
    W = H; y, x = np.mgrid[0:H, 0:W]; y = 1 - (y + .5) / H; x = (x + .5) / W * 2 - 1; r = np.random.default_rng(3); a = np.abs(x)
    saw = lambda t: 1 - (t % 1)
    if kind == 'plane':
        # Five pointed lobes around the end of the stalk, as on a plane or a maple.
        px, py = x, (y - .24) * 2 / 1.5; rad = np.hypot(px, py); ang = np.degrees(np.arctan2(px, py)); edge = np.zeros_like(rad)
        for at, long, wide in ((0, 1.0, 34), (50, .88, 31), (-50, .88, 31), (108, .6, 34), (-108, .6, 34)): d = np.abs((ang - at + 180) % 360 - 180) / wide; edge = np.maximum(edge, long * np.clip(1 - d, 0, 1) ** .62 * (.96 + .09 * saw(rad * 7 + d * .8)))
        edge = np.maximum(edge, .42 * (np.abs(ang) < 150)); inside = (edge - rad) * W * .28; vein = np.zeros_like(rad)
        for at, long in ((0, 1.), (50, .88), (-50, .88), (108, .6), (-108, .6)):
            t = np.radians(at); along = px * np.sin(t) + py * np.cos(t); off = np.abs(px * np.cos(t) - py * np.sin(t)); ok = (along > 0) & (along < long); vein = np.maximum(vein, ok * np.exp(-(off / (.018 * (1.2 - along))) ** 2)); s = (along - off * .9) * 8; vein = np.maximum(vein, ok * (off < .30) * .55 * np.exp(-(np.abs((s % 1) - .5) / .07) ** 2))
        stalk = (a < .016) & (y < .26); inside = np.maximum(inside, np.where(stalk, 3, -9))
    else:
        w = {'broad': lambda t: .80 * np.sin(np.pi * np.clip(t, 0, 1) ** .74) ** .62 * (1 + .30 * np.cos(2 * np.pi * (t * 4.1 + .08))) * .86,
             'small': lambda t: .66 * np.sin(np.pi * np.clip(t, 0, 1) ** .62) ** .85 * (.96 + .08 * saw(t * 17)),
             'locust': lambda t: .42 * np.sin(np.pi * np.clip(t, 0, 1) ** .85) ** .5}[kind]((y - .07) / .93); inside = (np.where(y > .07, w, 0) - a) * W * .42; n = {'broad': 4.1, 'small': 8, 'locust': 7}[kind]; s = (y - a * .5) * n
        vein = np.maximum(np.exp(-(a / (.02 * (1.3 - y))) ** 2), .6 * np.exp(-(np.abs(((s + .5) % 1) - .5) / .06) ** 2)); inside = np.maximum(inside, np.where((a < .016) & (y < .09), 3, -9))
    k = np.fft.fftfreq(H)[:, None] ** 2 + np.fft.fftfreq(W)[None] ** 2; cloud = np.real(np.fft.ifft2(np.fft.fft2(r.normal(size=(H, W))) * np.exp(-k * 1500))); cloud /= cloud.std(); rim = np.exp(-np.clip(inside, 0, None) / 9)
    c = np.array([.50, .525, .385]) * (1 + .07 * cloud + .22 * vein - .10 * rim)[..., None]; c = c * (1 - rim[..., None] * np.array([-.04, .03, .16])); spots = np.clip((np.roll(cloud, 40, 1) - 2.35) * 2, 0, 1)[..., None]; c = c * (1 - .5 * spots * np.array([.4, .8, .9])); return np.concatenate([np.clip(c, 0, 1) ** (1 / 2.2), np.clip(inside + .5, 0, 1)[..., None]], -1)
def blade(base, way, up, long, wide, bend=.25, fold=.16):
    """A leaf as a small bent strip that carries the picture of a leaf."""
    way = unit(way); side = unit(np.cross(way, up)); up = np.cross(side, way); v, uv, t = [], [], []; n = 5
    for k in range(n + 1):
        s = k / n; c = base + way * s * long + up * (-bend * s * s * long)
        for e in (-1, 0, 1): v.append(c + side * e * wide / 2 + up * abs(e) * wide * fold); uv.append(((e + 1) / 2, s))
    for k in range(n):
        for e in range(2): q = k * 3 + e; t += [[q, q + 1, q + 4], [q, q + 4, q + 3]]
    m = Mesh(np.array(v), np.array(t)); m.uv = np.array(uv); return m
def leaf(base, way, up, long, wide, bend=.25, kind='broad'):
    """A plain leaf without a picture, for grass, needles and petals."""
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

def spray(kind):
    """A small branch full of leaves in a square from (-1,-1) to (1,1), looking at it along -z: (wood, leaves with their pictures, tone of each leaf)."""
    r = np.random.default_rng({'plane': 21, 'broad': 22, 'small': 23, 'locust': 24}[kind]); wood, out, tone = [], [], []
    size, gap = {'plane': (.31, .165), 'broad': (.215, .088), 'small': (.15, .066), 'locust': (.30, .125)}[kind]
    def put(b, way, up, z, wide=1.):
        if np.abs(b + way * z)[:2].max() < .975 and np.abs(b)[:2].max() < .975: m = blade(b, way, up, z, z * wide, .12 + .3 * r.random(), .05 + .16 * r.random()); out.append(m); tone.append(np.full(len(m.v), r.random()))
    def leafy(p):
        """Leaves on alternating sides along a twig."""
        L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; at = np.arange(gap * .8, L[-1] + 1e-6, gap); at = np.append(at, L[-1])
        for q, s in enumerate(at):
            b = np.array([np.interp(s, L, p[:, k]) for k in range(3)]); d = unit(np.array([np.interp(min(s + .02, L[-1]), L, p[:, k]) - np.interp(s - .02, L, p[:, k]) for k in range(3)])); side = np.cross(d, [0, 0, 1]) * (1 if q % 2 else -1); last = q == len(at) - 1
            way = unit(d * (2. if last else .75) + side * (.1 if last else 1.) + r.normal(size=3) * [.24, .24, .30] + [0, -.12, 0]); up = unit(np.array([0, .25, 1]) + r.normal(size=3) * .42); z = size * (.72 + .5 * r.random())
            if kind != 'locust': put(b + [0, 0, r.normal() * .05], way, up, z, .98 if kind == 'plane' else .74)
            else:
                # A leaf made of many small ones.
                e = b + way * z * 1.25 + [0, -.03, 0]; wood.append(stem([b, (b + e) / 2 + up * .015, e], .0045, .002, 4)); sd = unit(np.cross(way, up))
                for j in range(9):
                    f = .14 + .86 * j / 8
                    for sg in (-1, 1): put(b + (e - b) * f + up * .012 * np.sin(np.pi * f), unit(sd * sg + way * .45 + r.normal(size=3) * .1), unit(up + r.normal(size=3) * .22), .098 * (1.1 - .35 * abs(f - .5)), .9)
    p = np.stack([.05 * np.sin(np.linspace(0, 2.6, 9)), np.linspace(-.99, .72, 9), np.zeros(9)], 1); wood.append(stem(p, .017, .006, 6)); leafy(p[4:]); n = 9
    for k in range(n):
        f = .12 + .80 * k / (n - 1); b = np.array([np.interp(f, np.linspace(0, 1, 9), p[:, i]) for i in range(3)]); s = 1 if k % 2 else -1; l = 1.02 * (np.sin(np.pi * (f * .80 + .14)) ** .8) * (.78 + .34 * r.random()); d = unit(np.array([s, .62 + .5 * f, r.normal() * .22])); q = np.array([b + d * l * t + np.array([0, .10 * t * t * l, -.05 * t]) for t in np.linspace(0, 1, 6)]); wood.append(stem(q, .010, .004, 5)); leafy(q)
        if l > .55 and kind != 'locust': b2 = q[2]; d2 = unit(np.array([s * .35, 1.0, r.normal() * .25])); q2 = np.array([b2 + d2 * .42 * l * t for t in np.linspace(0, 1, 4)]); wood.append(stem(q2, .006, .003, 4)); leafy(q2)
    m = together(out); m.uv = np.concatenate([o.uv for o in out]); return together(wood), m, np.concatenate(tone)
def twig(kind):
    """Pictures without drawn leaves. Materials 0..5 are shades of leaf, 6 is wood."""
    out = []
    def put(m, k): m.m[:] = k; out.append(m)
    if kind == 'needle':
        arms = [(np.array([0, -.95, 0]), np.array([0, 1, 0]), 1.8)] + [(np.array([0, -.8 + 1.55 * f, 0]), unit(np.array([s, .55, 0])), .95 * (1.1 - .8 * f)) for f in np.linspace(0, .92, 12) for s in (-1, 1)]
        for a, d, l in arms:
            put(stem([a, a + d * l * .5 - [0, .03 * l, 0], a + d * l - [0, .02, .05]], .009, .004), 6)
            for q in range(int(l * 150)):
                b = a + d * l * R.random(); t = R.random() * 6.28; side = unit(np.cross(d, [0, 0, 1])); way = unit(d * .75 + (side * np.cos(t) + np.array([0, 0, 1]) * np.sin(t)) * .9); z = .095 + .05 * R.random()
                if np.abs(b + way * z)[:2].max() < .98: put(leaf(b, way, R.normal(size=3), z, .013, 0, 'blade'), int(R.random() * 6))
    if kind == 'frond':
        p = np.array([[np.sin(t * .5) * .05, -.98 + 1.94 * t, -.1 * t * t] for t in np.linspace(0, 1, 9)]); put(stem(p, .022, .005), 6)
        for q in range(92):
            t = .1 + .88 * q / 92; b = np.array([np.interp(t, np.linspace(0, 1, 9), p[:, k]) for k in range(3)]); s = 1 if q % 2 else -1; l = .82 * np.sin(np.pi * min(1, t * .86 + .1)) ** .7; way = unit(np.array([s, .5 + t * .8 + R.normal() * .07, -.12 + R.normal() * .08])); put(leaf(b, way, unit(np.array([0, .55, 1])), l * (.9 + .14 * R.random()), .027, .24, 'blade'), int(R.random() * 6))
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

# How a tree grows ---------------------------------------------------------------------------------------------
class Tree:
    def __init__(self): self.wood = []; self.thin = []; self.cards = []
    def card(self, at, size, out, name, tilt=.6):
        """A square of leaves around a point, turned roughly outwards."""
        n = unit(np.asarray(out) + R.normal(size=3) * tilt); s = unit(np.cross(n, [0, 1, 0]) + R.normal(size=3) * .25); u = unit(np.cross(s, n)); self.cards.append((np.asarray(at, float), n, s * size / 2, u * size / 2, name))
    def sprig(self, base, way, size, name, droop=.25, tilt=.45):
        """A small branch that starts at `base` and bends down under its leaves: two pieces."""
        way = unit(way); up = unit(np.array([0, 1, 0]) * .8 + units(np.array([way[0], 0, way[2]])) * .35 + R.normal(size=3) * tilt); s = unit(np.cross(way, up)); d2 = unit(way + np.array([0, -droop * (1 + R.random()), 0])); a = np.asarray(base, float); mid = a + way * size * .5; e = mid + d2 * size * .5
        for k, (p, q, d) in enumerate(((a, mid, way), (mid, e, d2))): self.cards.append(((p + q) / 2, unit(np.cross(s, d)), s * size / 2, (q - p) / 2, (name, k, 2)))
def tube(p, r, seg, kind=0, flare=0.):
    """A branch with bark laid around it. `kind` 0: furrowed bark, 1: smooth bark that peels."""
    p = np.asarray(p, float); r = np.asarray(r, float); k = len(p); d = units(np.gradient(p, axis=0)); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1) / (2 * np.pi * np.maximum((r[1:] + r[:-1]) / 2, .045)))]; a = np.linspace(0, 2 * np.pi, seg + 1); v, n, uv = [], [], []; s = unit(np.cross([.13, .2, .97], d[0])); u = np.cross(d[0], s)
    for i in range(k):
        s = unit(s - d[i] * (s @ d[i])); u = np.cross(d[i], s); w = np.cos(a)[:, None] * s + np.sin(a)[:, None] * u; q = np.full(seg + 1, r[i])
        if flare: h = p[i, 1]; q = q * (1 + flare * np.exp(-h / .16) * (1 + .34 * np.cos(5 * a + 1)) + .035 * np.sin(3 * a + h * 1.7) + .02 * np.sin(7 * a - h * 2.3)); q[-1] = q[0]
        v.append(p[i] + q[:, None] * w); n.append(w); uv.append(np.stack([(kind + np.linspace(0, 1, seg + 1) * .996 + .002) / 2, np.full(seg + 1, (L[i] % 31.) / 32)], 1))
    q = np.arange(seg); t = np.concatenate([np.concatenate([np.stack([i * (seg + 1) + q, i * (seg + 1) + q + 1, (i + 1) * (seg + 1) + q + 1], 1), np.stack([i * (seg + 1) + q, (i + 1) * (seg + 1) + q + 1, (i + 1) * (seg + 1) + q], 1)]) for i in range(k - 1)]); m = Mesh(np.concatenate(v), t, np.concatenate(n)); m.uv = np.concatenate(uv); return m
def grow(points, trunk, low, step=.21, reach=2.6, kill=.42, keep=.45, lift=.10):
    """Branches grow from the trunk towards free points of the crown, as in nature (space colonization). Gives places and the place each one grew from."""
    from scipy.spatial import cKDTree
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(trunk, axis=0), axis=1))]; at = np.arange(0, L[-1], step); V = [np.array([np.interp(s, L, trunk[:, k]) for k in range(3)]) for s in at]; par = [-1] + list(range(len(V) - 1)); P = np.array(points)
    for _ in range(260):
        if not len(P): break
        A = np.array(V); ok = np.where(A[:, 1] > low)[0]; d, i = cKDTree(A[ok]).query(P); near = d < reach
        if not near.any(): break
        i = ok[i]; new = []
        for j in np.unique(i[near]):
            w = unit(units(P[near & (i == j)] - A[j]).sum(0)); back = unit(A[j] - A[par[j]]) if par[j] >= 0 else np.array([0, 1, 0]); q = A[j] + step * unit(w * (1 - keep) + back * keep + [0, lift, 0] + R.normal(size=3) * .10); new.append((q, j))
        tree = cKDTree(A); put = [(q, j) for q, j in new if tree.query(q)[0] > step * .45]
        if not put: break
        for q, j in put: V.append(q); par.append(j)
        P = P[cKDTree(np.array([q for q, _ in put])).query(P)[0] > kill]
    return np.array(V), np.array(par)
def branches(t, V, par, foot, kind, tip=.0042, fine=.0052, flare=.55):
    """Turns grown places into tapering branches and returns the leafy ends: (place, direction, thickness)."""
    n = len(V); kids = [[] for _ in range(n)]; [kids[par[i]].append(i) for i in range(1, n)]; r = np.zeros(n)
    for i in range(n - 1, -1, -1): r[i] = tip if not kids[i] else (sum(r[k] ** 2.25 for k in kids[i])) ** (1 / 2.25) * 1.012
    breast = r[np.argmin(np.abs(V[:, 1] - 1.2) + 9 * (np.arange(n) > 14))]; r = tip + (r - tip) * ((foot - tip) / (breast - tip)) ** np.clip((r - tip) / (breast - tip) * 3, .25, 1); lines, todo = [], [0]
    while todo:
        a = todo.pop(); line = [par[a], a] if par[a] >= 0 else [a]; q = a
        while kids[q]: ks = sorted(kids[q], key=lambda k: -r[k]); todo += ks[1:]; q = ks[0]; line.append(q)
        lines.append(line)
    S = V.copy()
    for _ in range(3):
        for line in lines:
            if len(line) > 2: l = np.array(line); S[l[1:-1]] = S[l[1:-1]] * .5 + (S[l[:-2]] + S[l[2:]]) * .25
    ends = []
    for k, line in enumerate(lines):
        p, q = S[line], r[line].copy()
        if k and len(line) > 1: q[0] = min(q[0] * .8, q[1] * 1.25)
        if q[0] < fine and len(line) < 3: pass
        seg = 18 if q[0] > .12 else 11 if q[0] > .06 else 7 if q[0] > .025 else 5 if q[0] > .012 else 3; take = np.arange(len(line)) if q[0] > .03 else np.unique(np.r_[np.arange(0, len(line), 2), len(line) - 1])
        if k == 0: fineness = np.linspace(0, len(p) - 1, len(p) * 2 - 1); p2 = np.stack([np.interp(fineness, np.arange(len(p)), p[:, i]) for i in range(3)], 1); t.wood.append(tube(np.concatenate([[p2[0] - [0, .12, 0]], p2]), np.r_[q[0], np.interp(fineness, np.arange(len(p)), q)], seg, kind, flare))
        elif len(take) > 1: t.wood.append(tube(p[take], q[take], seg, kind))
        if len(line) > 1 and (q[0] > .02 or k == 0): t.thin.append(tube(p[::3] if len(p) > 6 else p[[0, -1]], (q[::3] if len(p) > 6 else q[[0, -1]]), 8 if k == 0 else 4, kind, flare if k == 0 else 0))
        d = units(np.gradient(p, axis=0)); [ends.append((p[i], d[i], q[i], i == len(line) - 1)) for i in range(1, len(line)) if q[i] < .015]
    return ends
def crown(blobs, count, hollow=.45):
    """Points to grow towards: in the outer part of a heap of soft balls (centre, radius, squash)."""
    out = []; w = np.array([b[1] ** 2 for b in blobs]); w /= w.sum()
    for k in range(count): c, q, flat = blobs[R.choice(len(blobs), p=w)]; o = units(R.normal(size=3)); out.append(np.array(c) + o * q * (hollow + (1 - hollow) * R.random() ** .5) * [1, flat, 1])
    return np.array(out)
def heap(c, rad, count, ball, seed, bottom=-.62, core=True):
    """A crown made of balls of leaves with air between them."""
    r = np.random.default_rng(seed); out = [(c, min(rad) * .62, 1.)] if core else []
    for k in range(count): y = 1 - (1 - bottom) * (k + .5) / count; q = np.sqrt(max(0, 1 - y * y)); a = k * 2.39996 + r.normal() * .35; f = .80 + .16 * r.random(); s = ball * (.78 + .5 * r.random()); out.append((np.array(c) + np.array([np.cos(a) * q, y, np.sin(a) * q]) * (np.array(rad) - s * .8) * f / .88, s, .8))
    return out
def lined(points, n=30):
    from scipy.interpolate import PchipInterpolator
    p = np.array(points, float); return np.stack([PchipInterpolator(p[:, 1], p[:, k])(np.linspace(p[0, 1], p[-1, 1], n)) if k != 1 else np.linspace(p[0, 1], p[-1, 1], n) for k in range(3)], 1)
def leafed(t, ends, name, size, every=.30, extra=1, droop=.25):
    """Leaves on every thin branch: at its end, and on the way there."""
    for p, d, q, last in ends:
        if last:
            for _ in range(1 + extra): t.sprig(p - d * .10, d + R.normal(size=3) * .55, size * (.8 + .4 * R.random()), name, droop)
        elif R.random() < every: t.sprig(p, d * .5 + units(R.normal(size=3) + [0, .3, 0]), size * (.7 + .4 * R.random()), name, droop)

def oak(seed):
    """Broad and dense, on a short furrowed trunk."""
    global R; R = np.random.default_rng(seed); t = Tree(); c, rad = np.array([.1, 5.0, 0]), np.array([2.95, 2.45, 2.85]); V, par = grow(crown(heap(c, rad, 19, 1.02, seed), 560), lined([(0, 0, 0), (.05, 1.2, .02), (-.03, 2.3, .06), (.10, 3.6, 0), (.12, 4.9, .05)]), 2.05); leafed(t, branches(t, V, par, .165, 0), 'broad', .98, .30); return t, c, rad
def plane(seed):
    """The tree of the avenues: tall, high crown, bark that peels in plates."""
    global R; R = np.random.default_rng(seed); t = Tree(); c, rad = np.array([0, 5.9, 0]), np.array([2.65, 2.75, 2.65]); V, par = grow(crown(heap(c, rad, 17, .98, seed), 480), lined([(0, 0, 0), (-.03, 1.5, .03), (.04, 3.0, 0), (.0, 5.0, .05), (.05, 6.9, 0)]), 2.9, keep=.5, lift=.16); leafed(t, branches(t, V, par, .16, 1), 'plane', 1.06, .30, droop=.34); return t, c, rad
def locust(seed):
    """Airy and light: the sky shows through its fine leaves."""
    global R; R = np.random.default_rng(seed); t = Tree(); c, rad = np.array([0, 5.2, 0]), np.array([2.9, 2.1, 2.9]); V, par = grow(crown(heap(c, rad, 18, .98, seed, -.42), 420), lined([(0, 0, 0), (.06, 1.3, 0), (0, 2.5, .05), (.12, 3.9, .1)]), 2.3, reach=3.2, keep=.55, lift=.12); leafed(t, branches(t, V, par, .135, 0), 'locust', 1.0, .26, droop=.30); return t, c, rad
def poplar(seed):
    global R; R = np.random.default_rng(seed); t = Tree(); c, rad = np.array([0, 5.4, 0]), np.array([1.15, 4.2, 1.15]); blobs = [((np.cos(k * 2.4) * .42 * w, y, np.sin(k * 2.4) * .42 * w), .62 * w + .12, 1.25) for k, y in enumerate(np.linspace(1.9, 9.0, 17)) for w in [np.sin(np.pi * ((y - 1.0) / 8.9) ** .72) ** .7]]
    V, par = grow(crown(blobs, 430, .3), lined([(0, 0, 0), (.03, 3, 0), (-.02, 6, .02), (0, 9.2, 0)]), 1.3, step=.2, reach=1.5, kill=.36, keep=.35, lift=.75); leafed(t, branches(t, V, par, .15, 0, flare=.4), 'small', .80, .62, droop=.05); return t, c, rad
def bush(seed):
    global R; R = np.random.default_rng(seed); t = Tree(); c = np.array([0, .52, 0]); rad = np.array([.72, .58, .72]); V, par = grow(crown(heap(c, rad, 9, .34, seed, -.5), 130), np.array([(0, 0, 0), (.0, .12, 0), (.02, .24, 0)], float), .05, step=.10, reach=1.2, kill=.17, lift=.05); leafed(t, branches(t, V, par, .024, 0, .003, .002, 0), 'small', .40, .5, 1, .1); return t, c, rad
def conifer(seed):
    global R; R = np.random.default_rng(seed); t = Tree(); h = 9.4; c = np.array([0, 4.6, 0]); rad = np.array([2.0, 4.6, 2.0]); p = lined([(0, 0, 0), (.03, 3, 0), (0, h, 0)], 24); t.wood.append(tube(np.concatenate([[p[0] - [0, .12, 0]], p]), np.r_[.18, .18 * (1 - p[:, 1] / h * .95)], 12, 0, .45)); t.thin.append(tube(p[::5], .18 * (1 - p[::5, 1] / h * .95), 6, 0, .3)); k = 0; y = 1.2
    while y < h - .15:
        f = (y - 1.2) / (h - 1.2); long = (2.25 * (1 - f) ** .82 + .16) * (.82 + .32 * R.random()); a = k * 2.39996 + R.normal() * .2; o = np.array([np.cos(a), 0, np.sin(a)]); side = np.cross([0, 1, 0], o); drop = .34 - .67 * f + R.normal() * .06; b = np.array([0, y, 0]); d = unit(o + [0, -drop, 0]); m = b + d * long * .5; d2 = unit(d + [0, .34, 0]); e = m + d2 * long * .5; w = .30 + .26 * long; roll = R.normal() * .25; s = unit(side + np.array([0, roll, 0]))
        t.wood.append(tube([b, m, e], [.012 + .012 * long, .01 + .004 * long, .004], 4, 0)); [t.cards.append(((q + z) / 2, unit(np.cross(s, z - q)) * -1, s * w, (z - q) / 2, ('needle', j, 2))) for j, (q, z) in enumerate(((b + d * .04, m), (m, e)))]
        # Smaller twigs hang from the branch.
        for j in range(int(1 + long * 1.7)): g = .3 + .65 * R.random(); at = b + (e - b) * g; w2 = unit(o * .7 + side * (1 if j % 2 else -1) * .8 + [0, -.55, 0]); l2 = (.34 + .3 * long * (1 - g)); s2 = unit(np.cross(w2, [0, 1, 0]) + R.normal(size=3) * .3); t.cards.append((at + w2 * l2 * .5, unit(np.cross(s2, w2)), s2 * l2 * .5, w2 * l2 * .5, 'needle'))
        k += 1; y += .068 + .02 * f
    [t.cards.append((np.array([0, h - .12, 0]), np.array(q, float), np.array(w, float) * .26, np.array([0, .34, 0]), 'needle')) for q, w in (((1, 0, 0), (0, 0, 1)), ((0, 0, 1), (1, 0, 0)))]; return t, c, rad
def palm(seed):
    """Fronds folded along their rib and bent by their own weight, dry ones below."""
    global R; R = np.random.default_rng(seed); t = Tree(); q = np.linspace(0, 1, 22); p = np.stack([.55 * q * q, 6.4 * q, 0 * q], 1); r = .17 - .05 * q + .012 * (np.arange(22) % 2) + .05 * np.exp(-((1 - q) / .05) ** 2); t.wood.append(tube(np.concatenate([[p[0] - [0, .1, 0]], p]), np.r_[r[0], r], 12, 0, .5)); t.thin.append(tube(p[::7], r[::7], 6, 0, .3)); top = p[-1]; c = top; rad = np.array([2.7, 1.9, 2.7])
    for k in range(38):
        a = k * 2.39996; up = 1.3 - 2.25 * k / 38 + R.normal() * .08; l = 2.55 + .5 * R.random(); o = np.array([np.cos(a), 0, np.sin(a)]); side = np.cross([0, 1, 0], o); last = top + [0, .08, 0] + o * .06; d = unit(o * np.cos(up) + np.array([0, 1, 0]) * np.sin(up)); n = 5; twist = R.normal() * .25
        for s in range(n):
            d2 = unit(d + np.array([0, -.21 * s * (1 + .5 * (up < .3)), 0])); e = last + d2 * l / n; nn = unit(np.cross(d2, side)); nn = nn if nn[1] > 0 else -nn
            # Two halves, hanging down from the rib like a roof.
            for sg in (-1, 1): h = unit(side * sg * np.cos(.42 + twist * sg) - nn * np.sin(.42 + twist * sg)); t.cards.append(((last + e) / 2 + h * .36, unit(nn + side * sg * .4), h * .36 * sg, (e - last) / 2, ('frond', s, n, (0, .5) if sg < 0 else (.5, 1))))
            last = e; d = d2
    t.wood.append(tube([top - [0, .25, 0], top - [0, .02, 0], top + [0, .16, 0]], [.15, .17, .05], 9, 0)); return t, c, rad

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
        for s in range(3): d2 = unit(d + np.array([0, -.3 * s, 0])); e = last + d2 * l / 3; t.cards.append(((last + e) / 2, unit(np.cross(d2, side)), side * .42, (e - last) / 2, ('paddle', s, 3))); last = e; d = d2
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


# Shade ------------------------------------------------------------------------------------------------------------
class Shade:
    """How much sky reaches every place in a crown, and which way its leaves look: worked out from how densely they stand."""
    def __init__(self, cards, cell=.22, full=.55):
        from scipy.ndimage import gaussian_filter
        P = np.concatenate([[at + s * a + u * b for a in (-.5, .5) for b in (-.5, .5)] for at, n, s, u, name in cards]); A = np.repeat([4 * np.linalg.norm(s) * np.linalg.norm(u) for at, n, s, u, name in cards], 4) / 4; self.lo = P.min(0) - 1.4; self.cell = cell; size = np.ceil((P.max(0) + 1.4 - self.lo) / cell).astype(int); g = np.zeros(size); np.add.at(g, tuple(((P - self.lo) / cell).astype(int).T), A * full / cell ** 3); self.g = gaussian_filter(g, .9); self.soft = gaussian_filter(g, 1.7); self.n = size
        k = np.arange(40) + .5; y = 1 - 1.5 * k / 40; a = k * 2.39996; q = np.sqrt(np.maximum(0, 1 - y * y)); self.dirs = np.stack([np.cos(a) * q, y, np.sin(a) * q], 1); self.w = np.clip(y + .75, .1, None); self.w /= self.w.sum()
    def at(self, g, P):
        from scipy.ndimage import map_coordinates
        return map_coordinates(g, ((P - self.lo) / self.cell - .5).T, order=1, mode='constant')
    def open(self, P, k=.62):
        out = np.zeros(len(P))
        for d, w in zip(self.dirs, self.w): out += w * np.exp(-k * sum(self.at(self.g, P + d * s) for s in np.arange(.22, 4.2, .26)) * .26)
        return out
    def way(self, P): e = self.cell; return units(-np.stack([self.at(self.soft, P + np.eye(3)[k] * e) - self.at(self.soft, P - np.eye(3)[k] * e) for k in range(3)], 1))

def cards(list_, c, rad, soft=.74, shade=None):
    """Two triangles per card. Lit as part of the ball of leaves it belongs to, so a crown has bright and dark sides instead of sparkling."""
    v, n, uv, t, ao = [], [], [], [], []
    for at, face, s, u, name in list_:
        k = len(v); piece = name[1:] if isinstance(name, tuple) else None; name = name[0] if isinstance(name, tuple) else name; us = piece[2] if piece and len(piece) > 2 else (0, 1)
        for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            p = at + s * a + u * b; o = (p - c) / rad; v.append(p); n.append(unit(unit(o + [0, .3, 0]) * soft + face * (1 - soft) * np.sign(face @ (o + [0, .2, 0]) + 1e-6)))
            vv = (b + 1) / 2 if piece is None else (piece[0] + (b + 1) / 2) / piece[1]; uv.append(place(name, us[0] + (us[1] - us[0]) * (a + 1) / 2, vv)); d = np.linalg.norm(o); ao.append(np.clip(.28 + .62 * min(d, 1.05) ** 1.6 + .16 * o[1], .16, 1))
        t += [[k, k + 1, k + 2], [k, k + 2, k + 3]]
    v, n, ao = np.array(v), np.array(n), np.array(ao)
    if shade: ao = np.clip(shade.open(v) * 1.12, .07, 1); n = units(shade.way(v) * .66 + n * .5 + [0, .12, 0])
    m = Mesh(v, np.array(t), n); m.uv = np.array(uv); m.ao = ao; return m
def bark(mesh, shade, sheet=False):
    """Bark in the shade of its crown. `sheet`: far away it is only a brown spot on the sheet of leaves."""
    if sheet: mesh.uv = np.tile(BARK_AT, (len(mesh.v), 1))
    mesh.ao = np.clip(shade.open(mesh.v + mesh.n * .05, .5) * 1.1, .10, 1) * np.clip(.5 + mesh.v[:, 1] * 1.6, .5, 1); return mesh
def plus(parts):
    m = together(parts); m.uv = np.concatenate([a.uv for a in parts]); m.ao = np.concatenate([a.ao for a in parts]); return m
def fewer(list_, n, seed=1):
    """The same crown with fewer, larger sprays."""
    whole = [q for q in list_ if not isinstance(q[4], tuple) or q[4][1] == 0]; r = np.random.default_rng(seed); pick = r.permutation(len(whole))[:n]; k = min((len(whole) / max(len(pick), 1)) ** .5, 1.75); out = []
    for i in pick:
        at, f, s, u, name = whole[i]
        # A spray of two pieces becomes one flat one.
        if isinstance(name, tuple): out.append((at + u, f, s * k, u * 2 * k, name[0]))
        else: out.append((at, f, s * k, u * k, name))
    return out
def stand(name, wide, tall, mid=0.):
    """A picture of the whole tree on three crossing planes."""
    v, n, uv, t = [], [], [], []
    for k in range(3):
        a = k * np.pi / 3; s = np.array([np.cos(a), 0, np.sin(a)]); q = len(v)
        for x, y in ((-1, 0), (1, 0), (1, 1), (-1, 1)): v.append(s * x * wide / 2 + [mid if k == 0 else 0, y * tall, 0]); n.append(unit(s * x * .75 + [0, .3 + y * .5, 0] + np.cross(s, [0, 1, 0]) * .3)); uv.append(place('far-' + name, (x + 1) / 2, y))
        t += [[q, q + 1, q + 2], [q, q + 2, q + 3]]
    m = Mesh(np.array(v), np.array(t), np.array(n)); m.uv = np.array(uv); m.ao = np.full(len(v), .85); return m

# Pictures ---------------------------------------------------------------------------------------------------
SHADES = {str(k): (tuple(np.array([.50, .52, .40]) * (.62 + .13 * k) * np.array([1 + .05 * (k % 3 - 1), 1, 1 - .06 * (k % 2)])), .7, 0) for k in range(6)}; SHADES['6'] = ((.16, .12, .085), .9, 0); SHADES.update({'7': ((.78, .09, .36), .6, 0), '8': ((.86, .22, .5), .6, 0), '9': ((.9, .2, .05), .6, 0), '10': ((.95, .36, .08), .6, 0)})
LEAVES = ('plane', 'locust', 'broad', 'small'); DRAWN = ('needle', 'frond', 'blossom', 'ember', 'tuft', 'paddle')
def studio(px, samples):
    """Even light from everywhere, no background."""
    import bpy
    pack.scene((px, px), samples); s = bpy.context.scene; w = s.world; [w.node_tree.links.remove(l) for l in list(w.node_tree.links) if l.to_node.type == 'BACKGROUND']; b = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); b.inputs[0].default_value = (1, 1, 1, 1); b.inputs[1].default_value = 1.0
    s.render.film_transparent = True; s.view_settings.view_transform = 'Standard'; s.view_settings.look = 'None'; s.cycles.samples = samples; s.cycles.transparent_max_bounces = 40; s.render.image_settings.color_mode = 'RGBA'; s.render.threads_mode = 'FIXED'; s.render.threads = 3; return s
def photograph(out, half, centre=(0, 0)):
    """Seen along -z in game axes: one picture of the colours, one of the directions the leaves look in."""
    import bpy
    s = bpy.context.scene; c = bpy.data.cameras.new('c'); c.type = 'ORTHO'; c.ortho_scale = half * 2; o = bpy.data.objects.new('c', c); s.collection.objects.link(o); s.camera = o; o.location = (centre[0], -40, centre[1]); o.rotation_euler = (np.pi / 2, 0, 0); s.render.filepath = out + '.png'; bpy.ops.render.render(write_still=True)
    for m in bpy.data.materials:
        if not m.use_nodes or not m.users: continue
        t = m.node_tree; nd, ln = t.nodes, t.links; end = next(n for n in nd if n.type == 'OUTPUT_MATERIAL'); e = nd.new('ShaderNodeEmission'); g = nd.new('ShaderNodeNewGeometry'); sep = nd.new('ShaderNodeSeparateXYZ'); mix = nd.new('ShaderNodeCombineColor'); pic = next((n for n in nd if n.type == 'TEX_IMAGE'), None); given = next((n for n in nd if n.type == 'ATTRIBUTE'), None); src = g.outputs['Normal']
        if given and given.attribute_name == 'nrm': ln.new(given.outputs['Color'], e.inputs[0])
        else:
            ln.new(src, sep.inputs[0])
            for k, axis in ((0, 0), (1, 2)): h = nd.new('ShaderNodeMath'); h.operation = 'MULTIPLY_ADD'; h.inputs[1].default_value = .5; h.inputs[2].default_value = .5; ln.new(sep.outputs[axis], h.inputs[0]); ln.new(h.outputs[0], mix.inputs[k])
            mix.inputs[2].default_value = .5
            if given: ln.new(given.outputs['Fac'], mix.inputs[2])
            ln.new(mix.outputs[0], e.inputs[0])
        if pic: tr = nd.new('ShaderNodeBsdfTransparent'); b = nd.new('ShaderNodeMixShader'); ln.new(pic.outputs[1], b.inputs[0]); ln.new(tr.outputs[0], b.inputs[1]); ln.new(e.outputs[0], b.inputs[2]); ln.new(b.outputs[0], end.inputs[0])
        else: ln.new(e.outputs[0], end.inputs[0])
    s.view_settings.view_transform = 'Raw'; s.cycles.samples = 24; s.render.filepath = out + '.n.png'; bpy.ops.render.render(write_still=True)
def pictured(name, m, image, tone=None, normals=None, clear=.38):
    """An object whose surface is a picture with clear parts. `tone`: brightness of each leaf; `normals`: directions to photograph."""
    import bpy
    me = bpy.data.meshes.new(name); me.from_pydata(pack.to_blender(m.v).tolist(), [], m.t.tolist()); u = me.uv_layers.new(name='u'); u.data.foreach_set('uv', m.uv[m.t.ravel()].ravel()); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); me.polygons.foreach_set('use_smooth', [True] * len(m.t))
    a = me.color_attributes.new('nrm' if normals is not None else 'tone', 'FLOAT_COLOR', 'POINT'); q = np.ones((len(m.v), 4))
    if normals is not None: q[:, 0], q[:, 1], q[:, 2] = normals[:, 0] * .5 + .5, normals[:, 1] * .5 + .5, .5
    else: q[:, :3] = (np.ones(len(m.v)) * .5 if tone is None else tone)[:, None]
    a.data.foreach_set('color', q.ravel()); mt = bpy.data.materials.new(name); mt.use_nodes = True; t = mt.node_tree; nd, ln = t.nodes, t.links; nd.clear(); end = nd.new('ShaderNodeOutputMaterial'); i = nd.new('ShaderNodeTexImage'); i.image = bpy.data.images.load(image, check_existing=False); at = nd.new('ShaderNodeAttribute'); at.attribute_name = a.name; d = nd.new('ShaderNodeBsdfDiffuse'); l = nd.new('ShaderNodeBsdfTranslucent'); two = nd.new('ShaderNodeMixShader'); two.inputs[0].default_value = clear; tr = nd.new('ShaderNodeBsdfTransparent'); cut = nd.new('ShaderNodeMixShader'); col = i.outputs[0]
    if normals is None: ramp = nd.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].color = (.60, .68, .60, 1); ramp.color_ramp.elements[1].color = (1.18, 1.10, .92, 1); ln.new(at.outputs['Fac'], ramp.inputs[0]); mul = nd.new('ShaderNodeVectorMath'); mul.operation = 'MULTIPLY'; ln.new(col, mul.inputs[0]); ln.new(ramp.outputs[0], mul.inputs[1]); col = mul.outputs[0]
    ln.new(col, d.inputs[0]); ln.new(col, l.inputs[0]); ln.new(d.outputs[0], two.inputs[1]); ln.new(l.outputs[0], two.inputs[2]); ln.new(i.outputs[1], cut.inputs[0]); ln.new(tr.outputs[0], cut.inputs[1]); ln.new(two.outputs[0], cut.inputs[2]); ln.new(cut.outputs[0], end.inputs[0]); me.materials.append(mt); return o
def picture(name):
    from PIL import Image
    big = SHEET[name][3] == 2; studio(1024 if big else 512, 72)
    if name in LEAVES:
        f = f'{T}one-{name}.png'; Image.fromarray((leaf_picture(name) * 255).astype(np.uint8), 'RGBA').save(f); wood, leaves, tone = spray(name); pack.thing('wood', Mesh(wood.v, wood.t, wood.n, 6), [str(k) for k in range(7)], SHADES, {}); pictured('leaves', leaves, f, tone)
    else:
        global R; R = np.random.default_rng(5); pack.thing(name, twig(name), [str(k) for k in range(11)], SHADES, {})
    photograph(f'{T}leaf-{name}', 1.0)
def far(name):
    from PIL import Image
    wood, leaves, wide, tall, mid = make(name)[2:]; studio(640, 40); pack.thing('w', Mesh(wood.v, wood.t, wood.n, 6), [str(k) for k in range(7)], SHADES, {}); pictured('l', leaves, f'{T}sheet0.png', normals=leaves.n); photograph(f'{T}far-{name}', max(wide, tall) / 2, (mid, tall / 2))
    for e in ('', '.n'):
        im = Image.open(f'{T}far-{name}{e}.png').convert('RGBA'); k, j, C = wide / max(wide, tall), tall / max(wide, tall), im.width; im.crop((int(C * (1 - k) / 2), int(C * (1 - j) / 2), int(C * (1 + k) / 2), int(C * (1 + j) / 2))).resize((UNIT, UNIT), Image.LANCZOS).save(f'{T}cell-far-{name}{e}.png')
def compose(final):
    """Puts the pictures onto the sheet. Colour runs on under the clear parts, or every leaf would get a dark rim from a distance."""
    from PIL import Image, ImageFilter
    for e in ('', '.n'):
        S = Image.new('RGBA', (UNIT * COLS, UNIT * ROWS), (0, 0, 0, 0))
        for name, (c, r, w, h) in SHEET.items():
            f = f'{T}cell-{name}{e}.png' if name.startswith('far-') else f'{T}leaf-{name}{e}.png'
            if os.path.exists(f) and (final or not name.startswith('far-')): S.paste(Image.open(f).convert('RGBA').resize((w * UNIT, h * UNIT), Image.LANCZOS), (c * UNIT, r * UNIT))
        # A patch of bark in a corner that no leaf reaches.
        c, r, w, h = SHEET['frond']; S.paste((96, 84, 72, 255) if not e else (128, 128, 128, 255), (int((c + w * .97) * UNIT), int(r * UNIT), int((c + w) * UNIT), int((r + h * .016) * UNIT)))
        if not final:
            if not e: S.save(f'{T}sheet0.png')
            continue
        if e: S = S.resize((S.width // 2, S.height // 2), Image.LANCZOS)
        a = np.asarray(S).astype(np.float32) / 255; rgb, al = a[..., :3], a[..., 3:]
        for rad in (2, 5, 12, 30):
            w_ = np.stack([np.asarray(Image.fromarray((np.clip(q, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(rad))).astype(np.float32) / 255 for q in list(np.moveaxis(rgb * al, -1, 0)) + [al[..., 0]]], -1); hit = (al < .5) & (w_[..., 3:] > .02); rgb = np.where(hit, w_[..., :3] / np.maximum(w_[..., 3:], 1e-3), rgb); al = np.maximum(al, hit)
        if e: rgb = np.where(al < .5, .5, rgb); Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8)).save(os.path.join(HERE, '..', 'public', 'tex', 'trees.n.webp'), quality=88, method=4)
        else: out = np.concatenate([rgb, np.asarray(S).astype(np.float32)[..., 3:] / 255], -1); im = Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)); im.save(os.path.join(HERE, '..', 'public', 'tex', 'trees.webp'), quality=86, method=4, exact=True); im.resize((2048, 1024)).save(f'{T}shots/trees.png')

# All together ---------------------------------------------------------------------------------------------------
KIND = {'tree': (oak, 11, 210, 74), 'plane': (plane, 31, 200, 70), 'locust': (locust, 28, 170, 64), 'poplar': (poplar, 12, 190, 70), 'conifer': (conifer, 13, 260, 90), 'palm': (palm, 14, 0, 0), 'bush': (bush, 15, 0, 40)}
def make(name):
    """A tree and its simpler versions: [(name of part, shape)], then what its portrait needs."""
    f, seed, some, few = KIND[name]; t, c, rad = f(seed); shade = Shade(t.cards); wood = bark(plus_(t.wood), shade); leaves = cards(t.cards, c, rad, shade=shade); lo, hi = np.minimum(leaves.v.min(0), wood.v.min(0)), np.maximum(leaves.v.max(0), wood.v.max(0)); mid = (lo[0] + hi[0]) / 2 if name == 'palm' else 0; wide = (hi[0] - lo[0] if name == 'palm' else 2 * max(-lo[0], hi[0], -lo[2], hi[2])) * 1.01; tall = hi[1] * 1.01
    thin = bark(plus_(t.thin), shade, True) if t.thin else None; parts = [(name + '0w', wood), (name + '0l', leaves)]; low = lambda list_: plus(([thin] if thin else []) + [cards(list_, c, rad, shade=shade)])
    if name == 'palm': fronds = [t.cards[k:k + 10] for k in range(0, len(t.cards), 10)]; parts += [('palm1', low([q for f_ in fronds for q in f_[::1] if True][:])), ('palm2', low([(a + (0 if i % 2 else 0), n, s, u, q) for f_ in fronds[::2] for i, (a, n, s, u, q) in enumerate(f_)]))]
    else: parts += ([(name + '1', low(fewer(t.cards, some)))] if some else []) + [(name + '2', low(fewer(t.cards, few, 2)))]
    if name != 'bush': parts.append((name + '3', stand(name, wide, tall, mid)))
    return parts, None, wood, leaves, wide, tall, mid
def plus_(list_): m = together(list_); m.uv = np.concatenate([a.uv for a in list_]); return m
def shapes():
    global R; parts = []
    for name in KIND: p = make(name)[0]; parts += p; print(name, {n[len(name):]: len(m.t) for n, m in p}, flush=True)
    R = np.random.default_rng(77)
    for name, f in PLANTS.items(): l, c, rad = f(); m = cards(l, c, rad, shade=Shade(l, .09, .5) if name in ('hedge', 'climber', 'climber2') else None); parts.append((f'{name}0l', m)); print(name, len(m.t), flush=True)
    blob = b''; info = []
    for name, m in parts:
        at = len(blob); assert len(m.v) < 65536, name; p = m.v.astype(np.float32); n = np.concatenate([np.round(units(m.n) * 127), np.zeros((len(m.v), 1))], 1).astype(np.int8); uv = np.round(np.clip(m.uv, 0, 1) * 65535).astype(np.uint16); ao = np.round(np.clip(m.ao, 0, 1) * 255).astype(np.uint8); ao = np.concatenate([ao, np.zeros(-len(ao) % 4, np.uint8)])
        info.append(dict(name=name, points=len(m.v), indices=int(m.t.size), at=at)); blob += p.tobytes() + n.tobytes() + uv.tobytes() + ao.tobytes() + m.t.astype(np.uint16).tobytes(); blob += b'\0' * (-len(blob) % 4)
    head = json.dumps(info).encode(); head += b' ' * (-(len(head) + 4) % 4); d = os.path.join(HERE, '..', 'public', 'trees'); os.makedirs(d, exist_ok=True); open(f'{d}/trees.bin', 'wb').write(len(head).to_bytes(4, 'little') + head + blob); print('trees.bin', len(blob) // 1024, 'KB', flush=True)

if __name__ == '__main__':
    what = sys.argv[1] if len(sys.argv) > 1 else 'all'
    if what == 'picture': picture(sys.argv[2])
    elif what == 'far': far(sys.argv[2])
    elif what == 'sheet': compose(True)
    else:
        def side(jobs):
            """Several pictures at the same time, each in a program of its own."""
            with ThreadPoolExecutor(3) as pool:
                for a, r in zip(jobs, pool.map(lambda a: subprocess.run([sys.executable, __file__, *a], capture_output=True, text=True), jobs)):
                    if r.returncode: print(a, r.stderr[-900:], flush=True)
        shapes()
        if what == 'all': side([('picture', n) for n in LEAVES + DRAWN]); compose(False); side([('far', n) for n in KIND if n != 'bush']); compose(True)
