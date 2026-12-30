"""Tools for building the inside of a car from exact shapes. Used by cockpits.py. Metres: x left, y up, z ahead."""
import numpy as np
from autos import Skin, join, NONE

KINDS = ['dash', 'soft', 'lining', 'accent', 'gloss', 'black', 'chrome', 'carpet', 'cloth', 'thread', 'mirror', 'metal', 'red', 'belt', 'skin', 'carbon', 'wood', 'paint', 'perf', 'glow', 'print', 'second']
C = {n: k for k, n in enumerate(KINDS)}

def skin(v, t, kind, uv=None, page=NONE): v = np.asarray(v, float); return Skin(v, np.zeros_like(v), np.zeros((len(v), 2)) if uv is None else uv, t, C[kind] if isinstance(kind, str) else kind, page)
def flip(s): s.t = s.t[:, ::-1]; return s
def outward(s):
    """A closed shape with its faces to the outside."""
    a, b, c = (s.v[s.t[:, k]] for k in range(3)); return flip(s) if np.einsum('ij,ij->i', a, np.cross(b, c)).sum() < np.einsum('ij,ij->i', np.broadcast_to(s.v.mean(0), a.shape), np.cross(b - a, c - a)).sum() else s
def facing(s, at):
    """An open sheet with its faces towards a place."""
    a, b, c = (s.v[s.t[:, k]] for k in range(3)); n = np.cross(b - a, c - a); return flip(s) if np.einsum('ij,ij->i', n, np.asarray(at) - (a + b + c) / 3).sum() < 0 else s
def sheet(g, kind, closed=False):
    """A grid of points (rows, columns, 3) as a surface; `closed` joins the last column to the first."""
    g = np.asarray(g, float); r, c = g.shape[:2]; k = np.arange(r * c).reshape(r, c); k = np.concatenate([k, k[:, :1]], 1) if closed else k
    a, b, d, e = k[:-1, :-1].ravel(), k[:-1, 1:].ravel(), k[1:, 1:].ravel(), k[1:, :-1].ravel(); t = np.concatenate([np.stack([a, b, d], 1), np.stack([a, d, e], 1)]); return skin(g.reshape(-1, 3), t, kind)
def creased(s, angle=32):
    """Soft where the surface bends gently, hard at real edges."""
    p = s.v[s.t]; f = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]); area = np.linalg.norm(f, axis=1); ok = area > 1e-12; t, f, area = s.t[ok], f[ok], area[ok]; unit = f / area[:, None]; m, pg = s.m[ok], s.page[ok]
    _, w = np.unique(np.round(s.v / 2e-5).astype(np.int64), axis=0, return_inverse=True); w = w.reshape(-1); corner = w[t].reshape(-1); face = np.repeat(np.arange(len(t)), 3); order = np.argsort(corner, kind='stable'); start = np.searchsorted(corner[order], np.arange(w.max() + 2)); n = np.zeros((len(corner), 3)); cosine = np.cos(np.radians(angle)); count = np.diff(start)
    for size in np.unique(count):
        if size == 0: continue
        rows = order[start[:-1][count == size][:, None] + np.arange(size)]; u = unit[face[rows]]; big = f[face[rows]]; near = np.einsum('aij,akj->aik', u, u) > cosine; n[rows] = np.einsum('aik,akj->aij', near.astype(float), big)
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12; return Skin(s.v[t].reshape(-1, 3), n, s.uv[t].reshape(-1, 2), np.arange(len(t) * 3).reshape(-1, 3), m, pg)

# Lines ------------------------------------------------------------------------------------------------------------------
def fillet(pts, n=5):
    """A line of (a, b, radius) with rounded corners. Always the same number of points for the same number of corners."""
    p = np.asarray(pts, float); out = [p[0, :2]]
    for k in range(1, len(p) - 1):
        o, q, w, r = p[k, :2], p[k - 1, :2], p[k + 1, :2], p[k, 2]; d, e = q - o, w - o; ld, le = np.linalg.norm(d), np.linalg.norm(e); reach = min(r, ld * .48, le * .48); a, b = o + d / ld * reach, o + e / le * reach; s = np.linspace(0, 1, n)[:, None]; out.extend((1 - s) ** 2 * a + 2 * s * (1 - s) * o + s ** 2 * b)
    out.append(p[-1, :2]); return np.array(out)
def smooth(xs, stations):
    """Numbers given at a few places, as a smooth line through them."""
    from scipy.interpolate import PchipInterpolator
    k = sorted(stations); return PchipInterpolator(k, np.array([stations[q] for q in k], float), axis=0)(np.clip(xs, k[0], k[-1]))
def rounded(w, h, r, n=6):
    """The outline of a rounded rectangle, anticlockwise from the right."""
    r = min(r, w / 2 - 1e-5, h / 2 - 1e-5); a = np.linspace(0, np.pi / 2, n); out = []
    for k, (x, y) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))): out.extend(np.stack([x * (w / 2 - r) + r * np.cos(a + k * np.pi / 2), y * (h / 2 - r) + r * np.sin(a + k * np.pi / 2)], 1))
    return np.array(out)
def spline(pts, n=40, closed=False):
    from scipy.interpolate import splprep, splev
    p = np.asarray(pts, float); p = np.concatenate([p, p[:1]]) if closed else p; tck, _ = splprep(p.T, s=0, k=min(3, len(p) - 1), per=closed); return np.stack(splev(np.linspace(0, 1, n), tck), 1)

# Places --------------------------------------------------------------------------------------------------------------------
class At:
    """A place on a panel as the driver sees it: u to the right, v up, w towards the driver. `lean`: top away from the driver, `turn`: towards the left."""
    def __init__(self, x, y, z, lean=0., turn=0., roll=0.):
        c, s = np.cos(lean), np.sin(lean); right, up, out = np.array([-1., 0, 0]), np.array([0, c, s]), np.array([0, s, -c]); ct, st = np.cos(turn), np.sin(turn); T = np.array([[ct, 0, st], [0, 1, 0], [-st, 0, ct]])
        if roll: a, b = np.cos(roll), np.sin(roll); right, up = right * a + up * b, up * a - right * b
        self.o, self.M = np.array([x, y, z], float), np.stack([right, up, out]) @ T.T
    def __call__(self, s, u=0., v=0., w=0.): s = Skin((s.v + [u, v, w]) @ self.M + self.o, s.n, s.uv, s.t, s.m, s.page); return outward(s) if getattr(s, 'solid', False) else s
    def point(self, u=0., v=0., w=0.): return np.array([u, v, w]) @ self.M + self.o
    def on(self, u=0., v=0., w=0.):
        q = At(0, 0, 0); q.o, q.M = self.point(u, v, w), self.M; return q
# Everything below is built in (u, v, w).
def layers(rings, kind, cap=None, back=False):
    """Stacks outlines (each a list of points u, v, w) and closes the front with a flat face."""
    g = np.array(rings); s = sheet(g, kind, True); parts = [s]; n = g.shape[1]; last = g[-1]; mid = last.mean(0); f = skin(np.concatenate([last, [mid]]), [[k, (k + 1) % n, n] for k in range(n)], cap or kind); parts.append(f)
    if back: b = g[0]; parts.append(skin(np.concatenate([b, [b.mean(0)]]), [[(k + 1) % n, k, n] for k in range(n)], kind))
    return join(parts)
def slab(w, h, d, r=.004, bevel=.0015, kind='black', cap=None, art=None, dome=0.):
    """A rounded plate standing out by d. `art`: (place in the picture, page) for its front."""
    o = rounded(w, h, r); up = lambda k, z: np.concatenate([o * [(w / 2 - k) / (w / 2), (h / 2 - k) / (h / 2)], np.full((len(o), 1), z)], 1); a = np.linspace(0, np.pi / 2, 4); rings = [up(0, 0)] + [up(bevel * (1 - np.cos(q)), d - bevel * (1 - np.sin(q))) for q in a]
    if dome: rings += [up(min(w, h) * .5 * f, d + dome * (1 - (1 - f) ** 2)) for f in (.25, .5, .8)]
    s = layers(rings, kind, cap)
    if art:
        (x, y, aw, ah), page = art; front = s.v[s.t].mean(1)[:, 2] > d - 1e-6; pick = s.only(front); rest = s.only(~front); pick.uv = (pick.v[:, :2] / [w, h] + .5) * [aw, ah] + [x, y]; pick.m[:] = C['print']; pick.page[:] = page; s = join([rest, pick])
    return s
def frame(w, h, rim, d, r=.008, bevel=.0015, kind='chrome', deep=.0):
    """A rounded ring; inside it goes down by `deep`."""
    o = rounded(w, h, r, 8); ring = lambda k, z: np.concatenate([o * [(w / 2 - k) / (w / 2), (h / 2 - k) / (h / 2)], np.full((len(o), 1), z)], 1)
    return sheet([ring(0, 0), ring(0, d - bevel), ring(bevel * .4, d - bevel * .3), ring(bevel, d), ring(rim - bevel, d), ring(rim - bevel * .4, d - bevel * .3), ring(rim, d - bevel), ring(rim, -deep)], kind, True)
def turned(profile, kind, seg=40, ribs=0, rib=0.):
    """A round thing: profile of (radius, w). `ribs` grooves on its side."""
    p = np.asarray(profile, float); a = np.arange(seg) / seg * 2 * np.pi; k = 1 - rib * (np.arange(seg) % 2) if ribs else np.ones(seg); g = np.stack([p[:, :1] * np.cos(a) * k, p[:, :1] * np.sin(a) * k, np.repeat(p[:, 1:], seg, 1)], -1); return sheet(g, kind, True)
def knob(r, d, kind='black', cap='gloss', mark=True, ribs=True):
    s = [turned([(r * 1.1, 0), (r * 1.1, .002), (r, .003), (r * .97, d - .002), (r * .9, d)], kind, 56 if ribs else 40, 1 if ribs else 0, .035), turned([(r * .9, d), (r * .82, d + .0008), (r * .4, d + .0006), (0, d + .0005)], cap, 40)]
    if mark: s.append(moved(slab(r * .12, r * .5, .0012, r * .05, .0003, 'thread'), 0, r * .55, d))
    return join(s)
def moved(s, u=0., v=0., w=0.): return Skin(s.v + [u, v, w], s.n, s.uv, s.t, s.m, s.page)
def vent(w, h, n=5, r=.01, kind='black', rim='chrome', deep=.022, across=True, tab=True):
    """An air vent: a rim, a dark box behind, blades and the little tab that turns them."""
    p = [frame(w, h, .0045, .004, r, .0012, rim, deep)]; iw, ih = w - .009, h - .009; o = rounded(iw, ih, r * .7, 8); back = np.concatenate([o, np.full((len(o), 1), -deep)], 1); p.append(skin(np.concatenate([back, [[0, 0, -deep]]]), [[k, (k + 1) % len(o), len(o)] for k in range(len(o))], 'gloss'))
    for k in range(n):
        q = (k + .5) / n - .5; a = .5; L = iw if across else ih; e = np.array([[-L / 2, -.0009, 0], [L / 2, -.0009, 0], [L / 2, .0009, 0], [-L / 2, .0009, 0]]); prof = [(-.0006, -.007), (-.0009, 0), (0, .0011), (.0009, 0), (.0006, -.007)]; g = np.array([[(s2 * L / 2, y * np.cos(a) - z * np.sin(a) * .55, z * np.cos(a)) for y, z in prof] for s2 in (-1, 1)]); b = sheet(g, kind, True)
        b = moved(b, 0, q * ih, -.003) if across else moved(Skin(b.v[:, [1, 0, 2]], b.n, b.uv, b.t[:, ::-1], b.m, b.page), q * iw, 0, -.003); p.append(b)
    for k in (-1, 1): p.append(moved(slab(.0012, ih, .001, .0004, .0003, kind), k * iw * .22, 0, -.014) if across else moved(slab(iw, .0012, .001, .0004, .0003, kind), 0, k * ih * .22, -.014))
    if tab: p.append(moved(slab(.012, .008, .006, .002, .001, kind, 'chrome'), 0, 0 if n % 2 else ih / n / 2, -.004))
    return join(p)
def pipe(path, r, kind, seg=12, closed=False, caps=True, flat=1., up=(0, 1, 0)):
    """A tube along points; r may change along it; `flat` squeezes it."""
    p = np.asarray(path, float); n = len(p); r = np.broadcast_to(r, n); d = np.gradient(p, axis=0) if not closed else np.roll(p, -1, 0) - np.roll(p, 1, 0); d /= np.linalg.norm(d, axis=1, keepdims=True); a = np.cross(d, up); a /= np.linalg.norm(a, axis=1, keepdims=True) + 1e-9; b = np.cross(d, a); q = np.arange(seg) / seg * 2 * np.pi
    g = p[:, None] + r[:, None, None] * (a[:, None] * np.cos(q)[None, :, None] + b[:, None] * np.sin(q)[None, :, None] * flat); g = np.concatenate([g, g[:1]]) if closed else g; s = sheet(g, kind, True)
    if caps and not closed: s = join([s] + [skin(np.concatenate([g[k], [p[k]]]), [[i, (i + 1) % seg, seg] for i in range(seg)], kind) for k in (0, -1)])
    return outward(s)
def stitches(path, out, kind='thread', step=.006, long=.0042, r=.0004, lift=.0002):
    """A seam: single stitches along a line. `out` points away from the surface."""
    p = np.asarray(path, float); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; at = np.arange(step / 2, L[-1], step); f = lambda s: np.stack([np.interp(s, L, p[:, k]) for k in range(3)], 1); a, b = f(at - long / 2), f(at + long / 2); o = np.broadcast_to(out, a.shape) if np.ndim(out) == 1 else np.stack([np.interp(at, L, np.asarray(out)[:, k]) for k in range(3)], 1)
    d = b - a; d /= np.linalg.norm(d, axis=1, keepdims=True) + 1e-9; s = np.cross(d, o); s /= np.linalg.norm(s, axis=1, keepdims=True) + 1e-9; o = np.cross(s, d); k = len(at); v = np.stack([a - o * r, a + s * r + o * lift, a + o * r * 1.8, a - s * r + o * lift, b - o * r, b + s * r + o * lift, b + o * r * 1.8, b - s * r + o * lift], 1).reshape(-1, 3)
    base = np.array([[1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [0, 1, 5], [0, 5, 4], [3, 0, 4], [3, 4, 7]]); t = (base[None] + np.arange(k)[:, None, None] * 8).reshape(-1, 3); m = skin(v, t, kind)
    a0, b0, c0 = m.v[m.t[0]]; return flip(m) if np.dot(np.cross(b0 - a0, c0 - a0), (a0 + b0 + c0) / 3 - (a[0] + b[0]) / 2) < 0 else m
def seam(path, out, r=.0011, kind='gloss'): return pipe(path, r, kind, 6, caps=False)
def tidy(parts): return [p for p in parts if p is not None and len(p.t)]
