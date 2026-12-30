"""
A small sculpting kit. Shapes are functions that give the distance to a surface (negative
inside), so they blend into each other as smoothly as clay. A mesh is grown over the surface,
cut along drawn outlines, and gets its shading from the exact shape instead of the triangles.

Game axes everywhere: x to the car's left, y up, z forwards. Metres.
"""
import numpy as np
from scipy.ndimage import map_coordinates, spline_filter

F = np.float32
def v3(p): return p[..., 0], p[..., 1], p[..., 2]

# Curves ----------------------------------------------------------------------------------------

def curve(pts, closed=False, n=24):
    """A smooth line through points. A point given twice is a corner."""
    p = np.asarray(pts, float); m = len(p); out = []
    for i in range(m if closed else m - 1):
        a, b = p[i], p[(i + 1) % m]
        if np.allclose(a, b): continue
        pa = p[(i - 1) % m] if closed or i else a; pb = p[(i + 2) % m] if closed or i + 2 < m else b
        ta = np.zeros(2) if np.allclose(pa, a) else (b - pa) * 0.5; tb = np.zeros(2) if np.allclose(pb, b) else (pb - a) * 0.5
        l = np.linalg.norm(b - a)
        for t, q in ((ta, pa), (tb, pb)):
            k = np.linalg.norm(t)
            if k > l: t *= l / k
        if np.allclose(ta, 0): ta = (b - a) * 0.6
        if np.allclose(tb, 0): tb = (b - a) * 0.6
        t = np.linspace(0, 1, n, endpoint=False)[:, None]
        out.append((2 * t**3 - 3 * t**2 + 1) * a + (t**3 - 2 * t**2 + t) * ta + (-2 * t**3 + 3 * t**2) * b + (t**3 - t**2) * tb)
    if not closed: out.append(p[-1:])
    return np.concatenate(out)

_lines = {}
def along(pts, x):
    """Height of a smooth line at x. Points run from small to large x."""
    key = tuple(map(tuple, pts))
    if key not in _lines: c = curve(pts, n=16); k = np.argsort(c[:, 0], kind='stable'); _lines[key] = (c[k, 0], c[k, 1])
    return np.interp(x, *_lines[key])

class Outline:
    """Signed distance to a drawn outline, looked up in a fine table so it is quick and smooth."""
    def __init__(self, pts, smooth=True, step=0.009, pad=0.35, mirror=False):
        # A mirrored outline is drawn as its left half, from the middle line round to the middle line.
        c = curve(pts, not mirror) if smooth else np.asarray(pts, float)
        if mirror: c = np.concatenate([c, (c * [-1, 1])[::-1]])
        self.c = c; self.lo = c.min(0) - pad; self.step = step
        n = np.ceil((c.max(0) + pad - self.lo) / step).astype(int) + 1
        gx = self.lo[0] + np.arange(n[0]) * step; gy = self.lo[1] + np.arange(n[1]) * step
        d2 = np.full((n[0], n[1]), 1e9); inside = np.zeros((n[0], n[1]), bool)
        for a, b in zip(c, np.roll(c, -1, 0)):
            e = b - a; l = e @ e
            if l < 1e-14: continue
            wx = gx[:, None] - a[0]; wy = gy[None, :] - a[1]
            t = np.clip((wx * e[0] + wy * e[1]) / l, 0, 1)
            d2 = np.minimum(d2, (wx - t * e[0]) ** 2 + (wy - t * e[1]) ** 2)
            if a[1] != b[1]:
                up = (gy >= min(a[1], b[1])) & (gy < max(a[1], b[1])); xs = a[0] + (gy - a[1]) / (b[1] - a[1]) * e[0]
                inside ^= up[None, :] & (gx[:, None] < xs[None, :])
        self.t = spline_filter(np.where(inside, -1, 1) * np.sqrt(d2), order=3).astype(np.float64)
    def __call__(self, a, b):
        q = np.stack([(np.asarray(a, float) - self.lo[0]) / self.step, (np.asarray(b, float) - self.lo[1]) / self.step])
        n = np.array(self.t.shape)[(slice(None),) + (None,) * (q.ndim - 1)]
        far = np.sqrt((np.maximum(0, np.maximum(-q, q - (n - 1))) ** 2).sum(0)) * self.step
        return map_coordinates(self.t, np.clip(q, 0, n - 1), order=3, prefilter=False, mode='nearest') + far

# Joining ------------------------------------------------------------------------------------------

def join(a, b, k=0.0):
    if not np.any(k): return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * h * k / 6
def meet(a, b, k=0.0): return -join(-a, -b, k)
def carve(a, b, k=0.0): return meet(a, -b, k)
def box(p, c, half, r=0.0):
    q = np.abs(p - np.asarray(c)) - (np.asarray(half) - r)
    return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - r
def ball(p, c, half):
    h = np.asarray(half, float); q = (p - np.asarray(c)) / h; l = np.linalg.norm(q, axis=-1)
    return l * (l - 1) / np.maximum(np.linalg.norm(q / h, axis=-1), 1e-9)
def rod(p, a, b, ra, rb=None):
    a, b = np.asarray(a, float), np.asarray(b, float); e = b - a; t = np.clip(((p - a) @ e) / (e @ e), 0, 1)
    return np.linalg.norm(p - a - t[..., None] * e, axis=-1) - (ra if rb is None else ra + (rb - ra) * t)
def ring(p, c, R, r, axis=2):
    q = p - np.asarray(c); o = [k for k in range(3) if k != axis]
    return np.hypot(np.hypot(q[..., o[0]], q[..., o[1]]) - R, q[..., axis]) - r
def drum(p, c, R, half, axis=0, r=0.0):
    q = p - np.asarray(c); o = [k for k in range(3) if k != axis]
    a = np.hypot(q[..., o[0]], q[..., o[1]]) - R + r; b = np.abs(q[..., axis]) - half + r
    return np.minimum(np.maximum(a, b), 0) + np.hypot(np.maximum(a, 0), np.maximum(b, 0)) - r
def turned(p, c, angle, axis=0):
    """Points as seen by something at c that is turned by angle about an axis."""
    q = p - np.asarray(c); s, k = np.sin(angle), np.cos(angle); a, b = [i for i in range(3) if i != axis]
    out = q.copy(); out[..., a] = q[..., a] * k + q[..., b] * s; out[..., b] = -q[..., a] * s + q[..., b] * k
    return out
def ease(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def bump(d, wide): return np.exp(-(d / wide) ** 2)

# Meshes -------------------------------------------------------------------------------------------

class Mesh:
    """Triangles with a normal per corner point and a material per triangle."""
    def __init__(self, v, t, n=None, m=None):
        self.v = np.asarray(v, float); self.t = np.asarray(t, int).reshape(-1, 3)
        self.n = flat_normals(self.v, self.t) if n is None else np.asarray(n, float)
        self.m = np.zeros(len(self.t), int) if m is None else (np.full(len(self.t), m) if np.isscalar(m) else np.array(m, int))
    def copy(self): return Mesh(self.v.copy(), self.t.copy(), self.n.copy(), self.m.copy())
    def moved(self, by=(0, 0, 0), scale=1.0):
        s = np.broadcast_to(np.asarray(scale, float), (3,)); n = self.n / s; n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
        t = self.t if np.prod(s) > 0 else self.t[:, ::-1]
        return Mesh(self.v * s + by, t, n, self.m)
    def turned(self, angle, axis=1, about=(0, 0, 0)):
        s, k = np.sin(angle), np.cos(angle); R = {0: [[1, 0, 0], [0, k, -s], [0, s, k]], 1: [[k, 0, s], [0, 1, 0], [-s, 0, k]], 2: [[k, -s, 0], [s, k, 0], [0, 0, 1]]}[axis]; R = np.array(R, float)
        return Mesh((self.v - about) @ R.T + about, self.t, self.n @ R.T, self.m)
    def mirrored(self): return self.moved(scale=(-1, 1, 1))
    def paint(self, m): self.m[:] = m; return self
    def only(self, keep):
        t = self.t[keep]; used, inv = np.unique(t, return_inverse=True)
        return Mesh(self.v[used], inv.reshape(-1, 3), self.n[used], self.m[keep])
def together(parts):
    parts = [p for p in parts if p is not None and len(p.t)]
    if not parts: return Mesh(np.zeros((0, 3)), np.zeros((0, 3), int), np.zeros((0, 3)), np.zeros(0, int))
    o = np.cumsum([0] + [len(p.v) for p in parts[:-1]])
    return Mesh(np.concatenate([p.v for p in parts]), np.concatenate([p.t + k for p, k in zip(parts, o)]), np.concatenate([p.n for p in parts]), np.concatenate([p.m for p in parts]))
def flat_normals(v, t):
    f = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); n = np.zeros_like(v)
    for k in range(3): np.add.at(n, t[:, k], f)
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)

def slope(f, v, e=0.0015):
    g = np.stack([f(v + d) - f(v - d) for d in np.eye(3) * e], -1) / (2 * e)
    return g, np.linalg.norm(g, axis=-1, keepdims=True)

def grow(f, lo, hi, h, half=False, relax=6, e=0.0015, m=0, axes=None):
    """Covers the surface f = 0 inside a box with triangles about h large. half: only x >= 0, for shapes that are the same on both sides. axes: three lists of places for the grid, closer together where a shape is finer."""
    lo, hi = np.asarray(lo, float), np.asarray(hi, float); h = np.broadcast_to(np.asarray(h, float), (3,)).copy()
    if half: lo[0] = -h[0] / 2
    n = np.ceil((hi - lo) / h).astype(int) + 1
    ax = [lo[k] + np.arange(n[k]) * h[k] for k in range(3)] if axes is None else [np.asarray(a, float) for a in axes]
    if axes is not None: n = np.array([len(a) for a in ax]); h = np.array([np.diff(a).min() for a in ax])
    val = np.empty(n, F)
    for i in range(0, n[0], 24):
        g = np.stack(np.meshgrid(ax[0][i:i + 24], ax[1], ax[2], indexing='ij'), -1); val[i:i + 24] = f(g)
    neg = val < 0
    # One point in every cell the surface passes through, at the middle of its crossings.
    c = neg[:-1, :-1, :-1].astype(np.int8)
    for a in (0, 1):
        for b in (0, 1):
            for d in (0, 1):
                if a + b + d: c = c + neg[a:n[0] - 1 + a, b:n[1] - 1 + b, d:n[2] - 1 + d]
    cell = np.argwhere((c > 0) & (c < 8)); num = np.full(np.array(n) - 1, -1, int); num[tuple(cell.T)] = np.arange(len(cell))
    s = np.zeros((len(cell), 3)); w = np.zeros(len(cell)); corners = [(a, b, d) for a in (0, 1) for b in (0, 1) for d in (0, 1)]
    for p in corners:
        for k in range(3):
            if p[k]: continue
            q = list(p); q[k] = 1
            a = val[tuple((cell + p).T)]; b = val[tuple((cell + q).T)]; hit = (a < 0) != (b < 0); t = np.where(hit, a / np.where(hit, a - b, 1), 0)
            pos = np.array(p, float) + np.eye(3)[k] * t[:, None]; s += np.where(hit[:, None], pos, 0); w += hit
    v = lo + (cell + s / np.maximum(w, 1)[:, None]) * h if axes is None else np.stack([np.interp(cell[:, k] + s[:, k] / np.maximum(w, 1), np.arange(n[k]), ax[k]) for k in range(3)], 1)
    quads = []
    for k in range(3):
        i, j = [(1, 2), (2, 0), (0, 1)][k]
        sl = [slice(None)] * 3; sl[k] = slice(0, -1); up = [slice(None)] * 3; up[k] = slice(1, None)
        cross = np.argwhere(neg[tuple(sl)] != neg[tuple(up)]); ok = (cross[:, i] > 0) & (cross[:, j] > 0) & (cross[:, i] < n[i] - 1) & (cross[:, j] < n[j] - 1); cross = cross[ok]
        ei, ej = np.eye(3, dtype=int)[i], np.eye(3, dtype=int)[j]
        q = np.stack([num[tuple((cross - a * ei - b * ej).T)] for a, b in ((1, 1), (0, 1), (0, 0), (1, 0))], 1)
        out = neg[tuple(cross.T)]; q = np.where(out[:, None], q, q[:, ::-1]); quads.append(q)
    q = np.concatenate(quads); q = q[(q >= 0).all(1)]
    # Even out the points along the surface, then put them back on it exactly.
    edges = np.concatenate([q[:, [0, 1]], q[:, [1, 2]], q[:, [2, 3]], q[:, [3, 0]]])
    seam = v[:, 0] < h[0] * 0.75 if half else np.zeros(len(v), bool)
    for r in range(relax + 3):
        if r < relax:
            sm = np.zeros_like(v); cnt = np.zeros(len(v))
            for a, b in ((0, 1), (1, 0)): np.add.at(sm, edges[:, a], v[edges[:, b]]); np.add.at(cnt, edges[:, a], 1)
            v = v + 0.5 * (sm / np.maximum(cnt, 1)[:, None] - v)
        if half: v[seam, 0] = 0
        g, l = slope(f, v, e); d = f(v)[:, None]; step = np.clip(d / np.maximum(l, 0.2), -h.max(), h.max()); g = g / np.maximum(l, 1e-9)
        if half: g[seam, 0] = 0
        v = v - g * step
    g, l = slope(f, v, e); g = g / np.maximum(l, 1e-9)
    if half: g[seam, 0] = 0; g /= np.linalg.norm(g, axis=1, keepdims=True) + 1e-12
    d1 = np.linalg.norm(v[q[:, 0]] - v[q[:, 2]], axis=1) <= np.linalg.norm(v[q[:, 1]] - v[q[:, 3]], axis=1)
    t = np.concatenate([np.where(d1[:, None], q[:, [0, 1, 2]], q[:, [0, 1, 3]]), np.where(d1[:, None], q[:, [0, 2, 3]], q[:, [1, 2, 3]])])
    t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
    out = Mesh(v, t, g, m)
    # Make sure every triangle looks outwards.
    f0 = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); flip = (f0 * g[t].mean(1)).sum(1) < 0; out.t[flip] = out.t[flip][:, ::-1]
    return out

def cut(mesh, d, inside, where=None):
    """Splits the triangles along the line where d (a function of points) is zero. Triangles with d < 0 get material `inside`."""
    v, n = mesh.v, mesh.n; val = d(v); val = np.where(np.abs(val) < 1e-6, -1e-6, val)
    pick = np.ones(len(mesh.t), bool) if where is None else where(mesh)
    s = val[mesh.t] < 0; k = s.sum(1); whole = pick & (k == 3); part = pick & (k > 0) & (k < 3)
    m = mesh.m.copy(); m[whole] = inside
    if not part.any(): return Mesh(v, mesh.t, n, m)
    T = mesh.t[part]; S = s[part]; M = m[part]
    # Turn each triangle so that the corner that is alone on its side comes first.
    alone = np.where(S.sum(1)[:, None] == 1, S, ~S).argmax(1); r = np.arange(len(T)); T = np.stack([T[r, (alone + j) % 3] for j in range(3)], 1); first_in = S[r, alone]
    key = np.concatenate([np.sort(T[:, [0, 1]], 1), np.sort(T[:, [0, 2]], 1)]); uniq, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.reshape(-1)
    a, b = v[uniq[:, 0]], v[uniq[:, 1]]; fa = val[uniq[:, 0]]; lo, hi = np.zeros(len(uniq)), np.ones(len(uniq))
    for _ in range(18):
        mid = (lo + hi) / 2; f = d(a + (b - a) * mid[:, None]); same = (f < 0) == (fa < 0); lo = np.where(same, mid, lo); hi = np.where(same, hi, mid)
    t = ((lo + hi) / 2)[:, None]; nv = a + (b - a) * t; nn = n[uniq[:, 0]] * (1 - t) + n[uniq[:, 1]] * t; nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-12
    base = len(v); p = base + inv[:len(T)]; q = base + inv[len(T):]
    tip = np.stack([T[:, 0], p, q], 1); r1 = np.stack([p, T[:, 1], T[:, 2]], 1); r2 = np.stack([p, T[:, 2], q], 1)
    mt = np.where(first_in, inside, M); mr = np.where(first_in, M, inside)
    return Mesh(np.concatenate([v, nv]), np.concatenate([mesh.t[~part], tip, r1, r2]), np.concatenate([n, nn]), np.concatenate([m[~part], mt, mr, mr]))

def cut_all(mesh, ds, inside, within):
    """Cuts out the area where all distances are negative, one straight edge after the other, so it may be narrower than the triangles."""
    out, last = mesh, within
    for k, d in enumerate(ds):
        out = cut(out, d, 900 + k, lambda q, last=last: q.m == last); last = 900 + k
    out.m[(out.m >= 900) & (out.m < last)] = within; out.m[out.m == last] = inside
    return out

def border(mesh, inside):
    """Edges between the chosen triangles and the rest, running round the chosen ones."""
    t = mesh.t[inside]; e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]); k = np.sort(e, 1)
    _, inv, cnt = np.unique(k, axis=0, return_inverse=True, return_counts=True)
    # The middle line of a half model is no edge.
    x = np.abs(mesh.v[e][:, :, 0]).max(1); return e[(cnt[inv.reshape(-1)] == 1) & (x > 1e-6)]
def wall(mesh, edges, move, m, rows=1):
    """A strip that runs from an edge line inwards. `move` gives the new place of points."""
    parts = []; p = mesh.v[edges]; last = p; end = move(p.reshape(-1, 3)).reshape(p.shape)
    for r in range(1, rows + 1):
        q = p + (end - p) * r / rows
        v = np.stack([last[:, 0], last[:, 1], q[:, 1], q[:, 0]], 1).reshape(-1, 3); b = np.arange(len(edges))[:, None] * 4
        parts.append(Mesh(v, np.concatenate([b + [0, 1, 2], b + [0, 2, 3]]), None, m)); last = q
    out = together(parts)
    # Weld, so round openings look round.
    key = np.round(out.v / 1e-5).astype(np.int64); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.reshape(-1)
    return Mesh(out.v[first], inv[out.t], None, out.m)

def lathe(profile, seg=48, axis=0, closed=False, m=0):
    """Turns a line of (distance along the axis, radius) round the axis. The outside is on the left when walking along it."""
    p = np.asarray(profile, float); k = len(p); a = np.arange(seg) / seg * 2 * np.pi
    v = np.stack([np.repeat(p[:, 0], seg), (p[:, 1][:, None] * np.cos(a)).ravel(), (p[:, 1][:, None] * np.sin(a)).ravel()], 1)
    t = []
    for i in range(k if closed else k - 1):
        j = (i + 1) % k; r = np.arange(seg); s = (r + 1) % seg
        t += [np.stack([i * seg + r, i * seg + s, j * seg + s], 1), np.stack([i * seg + r, j * seg + s, j * seg + r], 1)]
    t = np.concatenate(t); f = np.linalg.norm(np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]), axis=1); o = Mesh(v, t[f > 1e-10], None, m)
    if axis == 1: o = Mesh(o.v[:, [2, 0, 1]], o.t, o.n[:, [2, 0, 1]], o.m)
    if axis == 2: o = Mesh(o.v[:, [1, 2, 0]], o.t, o.n[:, [1, 2, 0]], o.m)
    return o
def creased(mesh, angle=35):
    """Splits points where the surface turns sharply, so edges look crisp."""
    v, t = mesh.v, mesh.t; f = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); u = f / (np.linalg.norm(f, axis=1, keepdims=True) + 1e-14)
    tv = t.reshape(-1); fn = np.repeat(np.arange(len(t)), 3); order = np.argsort(tv, kind='stable'); start = np.searchsorted(tv[order], np.arange(len(v) + 1)); c = np.cos(np.radians(angle)); n = np.empty((len(t) * 3, 3))
    for k in range(len(v)):
        o = order[start[k]:start[k + 1]]
        if len(o) == 0: continue
        fs = fn[o]; near = (u[fs] @ u[fs].T) > c; n[o] = near @ f[fs]
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-14
    key = np.concatenate([tv[:, None], np.round(n * 500).astype(int)], 1); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.reshape(-1)
    return Mesh(v[tv[first]], inv.reshape(-1, 3), n[first], mesh.m)
def block(w, h, d, x=0, y=0, z=0, r=0.004, m=0):
    """A box with small slanted edges that catch the light."""
    r = min(r, w * .45, h * .45, d * .45); H = np.array([w, h, d]) / 2; v, t = [], []
    for a in range(3):
        b, c = (a + 1) % 3, (a + 2) % 3
        for s in (-1, 1):
            q = []
            for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1)): p = np.zeros(3); p[a] = s * H[a]; p[b] = i * (H[b] - r); p[c] = j * (H[c] - r); q.append(p)
            k = len(v); v += q; t += [[k, k + 1, k + 2], [k, k + 2, k + 3]] if s > 0 else [[k, k + 2, k + 1], [k, k + 3, k + 2]]
    from scipy.spatial import ConvexHull
    h1 = ConvexHull(np.array(v)); T = h1.simplices.copy(); C = np.cross(h1.points[T[:, 1]] - h1.points[T[:, 0]], h1.points[T[:, 2]] - h1.points[T[:, 0]]); f = (C * h1.equations[:, :3]).sum(1) < 0; T[f] = T[f][:, ::-1]
    return creased(Mesh(np.array(v) + (x, y, z), T, None, m), 20)
def pipe(path, r, seg=10, m=0, closed=False):
    """A round tube along a line of points."""
    p = np.asarray(path, float); k = len(p); d = np.gradient(p, axis=0) if not closed else np.roll(p, -1, 0) - np.roll(p, 1, 0); d /= np.linalg.norm(d, axis=1, keepdims=True); up = np.array([0, 1, 0]) if abs(d[0][1]) < .9 else np.array([1, 0, 0])
    r = np.broadcast_to(np.asarray(r, float), (k,)); a = np.arange(seg) / seg * 2 * np.pi; v = []
    for i in range(k):
        s = np.cross(up, d[i]); s /= np.linalg.norm(s); u = np.cross(d[i], s); up = u; v.append(p[i] + r[i] * (np.cos(a)[:, None] * s + np.sin(a)[:, None] * u))
    v = np.concatenate(v); t = []
    for i in range(k if closed else k - 1):
        j = (i + 1) % k; q = np.arange(seg); s = (q + 1) % seg; t += [np.stack([i * seg + q, i * seg + s, j * seg + s], 1), np.stack([i * seg + q, j * seg + s, j * seg + q], 1)]
    if not closed:
        for e, o in ((0, 1), (k - 1, -1)): v = np.concatenate([v, p[e:e + 1]]); c = len(v) - 1; q = np.arange(seg); s = (q + 1) % seg; T = np.stack([np.full(seg, c), e * seg + s, e * seg + q], 1); t.append(T if o > 0 else T[:, ::-1])
    return Mesh(v, np.concatenate(t), None, m)

def weld(mesh):
    """Joins points that are the same in place and shading, such as the seam between two mirrored halves."""
    key = np.concatenate([np.round(mesh.v / 2e-5), np.round(mesh.n * 60)], 1).astype(np.int64); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); t = inv.reshape(-1)[mesh.t]
    return Mesh(mesh.v[first], t, mesh.n[first], mesh.m).only((t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2]))

def thin(mesh, target, keep=None, care=None, turns=140):
    """
    Fewer triangles where the surface is calm. Points are folded into a neighbour, cheapest first,
    many at once. A point on a line between two materials may only slide along that line, and only
    where it is straight; where lines meet nothing moves. `care` says for places how much a mistake
    there counts: 1 is usual, 100 makes triangles about 2.5 times as short.
    """
    from scipy.sparse import csr_matrix
    mesh = weld(mesh); v, t, m = mesh.v, mesh.t.copy(), mesh.m.copy(); N = len(v)
    # Split shapes can hold the same place twice. Those points must not move either.
    e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]); k = np.sort(e, 1); em = np.tile(m, 3); u, inv, cnt = np.unique(k, axis=0, return_inverse=True, return_counts=True); inv = inv.reshape(-1)
    lo = np.full(len(u), 10**6); hi = np.full(len(u), -1); np.minimum.at(lo, inv, em); np.maximum.at(hi, inv, em); edge = u[(cnt != 2) | (lo != hi)]; deg = np.bincount(edge.ravel(), minlength=N); line = deg == 2; hard = (deg > 0) & ~line; heed = np.ones(N) if care is None else care(v)
    if keep is not None: hard |= keep
    def plane(t):
        n = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); a = np.linalg.norm(n, axis=1); return n / np.maximum(a, 1e-15)[:, None], a
    n, a = plane(t); p4 = np.concatenate([n, -(n * v[t[:, 0]]).sum(1)[:, None]], 1); K = np.einsum('i,ij,ik->ijk', a, p4, p4).reshape(-1, 16); Q = np.zeros((N, 16))
    for c in range(3): np.add.at(Q, t[:, c], K)
    # Leaving a line costs as much as leaving the surface: planes that stand on it.
    d = v[edge[:, 1]] - v[edge[:, 0]]; l = np.linalg.norm(d, axis=1); w = np.cross(d, mesh.n[edge[:, 0]] + mesh.n[edge[:, 1]]); w /= np.linalg.norm(w, axis=1, keepdims=True) + 1e-15; q4 = np.concatenate([w, -(w * v[edge[:, 0]]).sum(1)[:, None]], 1); K = np.einsum('i,ij,ik->ijk', l * l * 6, q4, q4).reshape(-1, 16)
    for c in range(2): np.add.at(Q, edge[:, c], K)
    on_line = np.unique(np.sort(edge, 1) @ np.array([N, 1])); ban = np.zeros(N, int)
    rng = np.random.default_rng(1)
    for turn in range(turns):
        if len(t) <= target: break
        e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]]); code = np.unique(e @ np.array([N, 1])); e = np.stack([code // N, code % N], 1); e = e[~hard[e[:, 0]] & (ban[e[:, 0]] <= turn)]
        ln = line[e[:, 0]]; good = ~ln; good[ln] = np.isin(np.sort(e[ln], 1) @ np.array([N, 1]), on_line); e = e[good]
        if len(e) == 0:
            if (ban > turn).any(): continue
            break
        h = np.concatenate([v[e[:, 1]], np.ones((len(e), 1))], 1); cost = np.einsum('ij,ijk,ik->i', h, (Q[e[:, 0]] + Q[e[:, 1]]).reshape(-1, 4, 4), h)
        l2 = ((v[e[:, 0]] - v[e[:, 1]]) ** 2).sum(1); turned_ = 1 - (mesh.n[e[:, 0]] * mesh.n[e[:, 1]]).sum(1); cost = np.maximum(cost, 0) + l2 * (1e-6 + 2e-3 * turned_ * np.sqrt(l2)) + 1e-14; cost = cost * np.sqrt(heed[e[:, 0]] * heed[e[:, 1]])
        order = np.lexsort((cost, e[:, 0])); first = np.unique(e[order, 0], return_index=True)[1]; pick = order[first]; src, dst, cost = e[pick, 0], e[pick, 1], cost[pick]
        best = np.full(N, np.inf); best[src] = cost * (1 + 1e-6 * rng.random(len(cost)))
        limit = np.partition(cost, min(len(cost) - 1, max(8, int(len(cost) * .4))))[min(len(cost) - 1, max(8, int(len(cost) * .4)))]; best[src[cost > limit]] = np.inf
        tri = best[t]; low = tri.min(1); loser = np.zeros(N, bool)
        for c in range(3): loser[t[(tri[:, c] > low), c]] = True
        go = np.isfinite(best[src]) & ~loser[src]; src, dst, cost = src[go], dst[go], cost[go]
        if len(src) == 0: break
        # The two ends may share two neighbours only, or the surface would pinch.
        A = csr_matrix((np.ones(len(t) * 6), (np.concatenate([t[:, [0, 1, 2]].ravel(), t[:, [1, 2, 0]].ravel()]), np.concatenate([t[:, [1, 2, 0]].ravel(), t[:, [0, 1, 2]].ravel()]))), (N, N)); A.data[:] = 1; A = (A > 0).astype(np.int32)
        shared = np.asarray(A[src].multiply(A[dst]).sum(1)).ravel(); fine = (shared == 2) | ((shared == 1) & line[src]); ban[src[~fine]] = turn + 9; src, dst, cost = src[fine], dst[fine], cost[fine]
        extra = len(src) * 2 - (len(t) - target)
        if extra > 0: q = np.argsort(cost)[:max(1, (len(t) - target + 1) // 2)]; src, dst = src[q], dst[q]
        to = np.arange(N); to[src] = dst; hit = (to[t] != t).any(1); nt = to[t]; n0, _ = plane(t[hit]); n1, a1 = plane(nt[hit]); alive = (nt[hit][:, 0] != nt[hit][:, 1]) & (nt[hit][:, 1] != nt[hit][:, 2]) & (nt[hit][:, 0] != nt[hit][:, 2])
        wrong = alive & (((n0 * n1).sum(1) < .35) | (a1 < 1e-12)); bad = np.zeros(N, bool); T = t[hit][wrong]; moving = to[T] != T; bad[T[moving]] = True
        ok = ~bad[src]; ban[src[~ok]] = turn + 9; src, dst = src[ok], dst[ok]
        if len(src) == 0: continue
        # A line keeps its new, longer pieces.
        ls = line[src]; on_line = np.unique(np.concatenate([on_line, np.zeros(0, int)])); a_, b_ = on_line // N, on_line % N; map_ = np.arange(N); map_[src[ls]] = dst[ls]; a_, b_ = map_[a_], map_[b_]; q_ = a_ != b_; on_line = np.unique(np.minimum(a_, b_)[q_] * N + np.maximum(a_, b_)[q_])
        to = np.arange(N); to[src] = dst; np.add.at(Q, dst, Q[src]); t = to[t]; alive = (t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2]); t, m = t[alive], m[alive]
    return Mesh(v, t, mesh.n, m).only(np.ones(len(t), bool))

def flatten(mesh, m, normal):
    """Gives one material a perfectly even shading, like a mirror."""
    n = np.asarray(normal, float); n /= np.linalg.norm(n); pick = mesh.m == m; q = mesh.only(pick); q.n[:] = n; return together([mesh.only(~pick), q])
