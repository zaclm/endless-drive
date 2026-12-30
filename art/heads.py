"""
Heads: one real head (base.py), mixed and shaped into everybody.
    python art/heads.py look [name ...]      check pictures in artifacts/art/shots
Used by figures.py. Every head has its eyes and its mouth in the same place, so that the game can make all of them
blink and talk with one rule (src/game/personModel.ts). They are also wired the same way: every point knows where it
lies on the shared head, so the painted skin (faces.py) follows each face, however wide its nose or full its lips.
"""
import sys, os, time
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import *
from base import EYE, BALL, mouth_line, normals, KEPT
def side(p): return np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], -1)
def lids(x, big=1.):
    """Upper and lower edge of the open eye, measured from the middle of the eyeball; x runs outwards. The same curves are in the game."""
    u = np.clip((x + .0003) / .0146, -1, 1); up = big * .0045 * np.clip(1 - np.abs(u) ** 2.3, 0, 1) ** 1.6 + .028 * x; low = -big * .0056 * np.clip(1 - np.abs(u - .30 * (1 - u * u)) ** 2.3, 0, 1) ** .44 + .028 * x; return up, low

# The shared head -------------------------------------------------------------------------------------------
class Base:
    """Half a head (x from the middle outwards): the man, the woman, and in between the places everything is measured from."""
    def __init__(self):
        if not os.path.exists(KEPT): import base; base.make()
        z = np.load(KEPT); self.man, self.woman, self.t, self.mid, self.deep = (z[k] for k in ('man', 'woman', 't', 'mid', 'deep')); self.U = (self.man + self.woman) / 2; self.slim = {}; self.teeth = z['tooth'], z['tooth_t'], z['tooth_n']
        # The surface seen from outside: what hair, brows and beards lie on.
        self.skin = ~self.deep & (self.U[:, 1] > 1.40)
    def wires(self, n, closed=False):
        """
        Which points and triangles are left when half a head may have n triangles. Worked out once, the same for everybody.
        Gives for each point its number on the shared head, the triangles, and how far it lies from that point. `closed`: for
        the distance, one skin over mouth and eyes.
        """
        if (n, closed) not in self.slim:
            kept = KEPT.replace('base.npz', f'base-{n}.npz'); fresh = os.path.exists(kept) and os.path.getmtime(kept) > max(os.path.getmtime(KEPT), os.path.getmtime(os.path.abspath(__file__)))
            if not fresh:
                from scipy.spatial import cKDTree
                near = lambda v: (np.hypot(v[:, 0], v[:, 2] + .02) < .150) & (v[:, 1] > 1.40)
                if closed:
                    s = Look(); s._v = self.U; f = lambda p: np.minimum(skull(p, s)[0], np.linalg.norm(side(p) - EYE, axis=-1) - BALL + .0006); g = grow(f, (0, 1.4, -.125), (.115, 1.785, .135), .002, half=True, relax=1, axes=grid(.0036, .0065)); own = np.where(self.skin)[0]; tree = cKDTree(self.U[own]); d = tree.query(g.v)[0]; g = g.only((near(g.v) & ((d < .004) | (np.linalg.norm(g.v - EYE, axis=1) < .02)))[g.t].all(1)); g = thin(g, n, care=lambda v: care(v) ** .5, turns=400); i = own[tree.query(g.v)[1]]
                else: g = thin(Mesh(self.U, self.t[near(self.U)[self.t].all(1)]), n, care=care, turns=400); d, i = cKDTree(self.U).query(g.v); assert d.max() < 3e-5
                mine = f'{kept}.{os.getpid()}.npz'; np.savez(mine, i=i, t=g.t, off=g.v - self.U[i] if closed else 0 * g.v)
                # Several people are made side by side: whoever is first keeps theirs, and they are all the same.
                try: os.replace(mine, kept)
                except PermissionError: os.remove(mine)
            for again in range(40):
                try: z = dict(np.load(kept)); break
                except (PermissionError, EOFError, ValueError): time.sleep(.25)
            self.slim[(n, closed)] = (z['i'], z['t'], z['off'])
        return self.slim[(n, closed)]
_base = None
def base():
    global _base; _base = _base or Base(); return _base
def care(v):
    """Where people look: lips and lids first, then the nose, the rest of the face, and hardly the scalp under the hair."""
    X = np.abs(v[:, 0]); y, z = v[:, 1], v[:, 2]; at = lambda x0, y0, z0, r0, r1: ease(r1, r0, np.sqrt((X - x0) ** 2 + (y - y0) ** 2 + (z - z0) ** 2)); w = np.full(len(v), -1.3)
    front = ease(.0, .035, z) * ease(1.515, 1.54, y) * ease(1.758, 1.735, y); w = w + 2.1 * front; w = np.maximum(w, .9 * ease(.066, .073, X) * ease(.05, .035, np.abs(y - 1.645)))
    for x0, y0, z0, r0, r1, k in ((0, 1.5865, .100, .020, .034, 2.7), (.015, 1.5865, .096, .018, .032, 2.7), (EYE[0], EYE[1], .082, .015, .028, 2.8), (.028, 1.677, .088, .020, .034, 1.4), (.007, 1.618, .104, .018, .030, 2.1)): w = np.maximum(w, k * at(x0, y0, z0, r0, r1) - 1.2 * (1 - at(x0, y0, z0, r0, r1)))
    return 10 ** w

# Everybody's own head --------------------------------------------------------------------------------------
def shaped(s):
    """The points of the shared half head, moved to make one person. Eyes and the line between the lips stay where they are."""
    if hasattr(s, '_v'): return s._v
    b = base(); U = b.U; X, y, z = U.T; j = s.j; old = s.old; fat = np.clip((s.w - 1) * 2.2 + .55 * s.belly, -.45, 1.5); thin_ = max(0., -fat); fat = max(0., fat); g = lambda c, r: np.exp(-(((X - c[0]) / r[0]) ** 2 + ((y - c[1]) / r[1]) ** 2 + ((z - c[2]) / r[2]) ** 2)); n = normals(U, b.t); n[b.mid, 0] = 0
    t = np.clip((.04 + .22 * j[21]) if s.man else (.93 + .22 * j[21]), -.10, 1.10); V = b.man * (1 - t) + b.woman * t; D = np.zeros_like(V); face = ease(-.02, .03, z)
    def push(w, dx=0, dy=0, dz=0): D[:, 0] += w * dx; D[:, 1] += w * dy; D[:, 2] += w * dz
    # Skull: broad or narrow, high or low, a steep or a sloping forehead.
    push(ease(1.57, 1.64, y), X * .036 * j[0]); push(ease(1.700, 1.765, y), 0, .0055 * j[12]); push(ease(-.03, -.10, z) * ease(1.62, 1.68, y), 0, 0, -.0045 * j[13]); push(g((0, 1.712, .082), (.055, .024, .05)), 0, 0, .0036 * j[14])
    # Cheekbones, jaw and chin.
    push(g((.060, 1.632, .045), (.022, .024, .036)), .0040 * j[4], 0, .0020 * j[4]); push(g((.054, 1.580, .010), (.022, .028, .036)), .0062 * j[1] + .002 * (not s.man) * min(j[1], 0))
    low = ease(1.577, 1.553, y) * ease(1.500, 1.530, y) * ease(.0, .04, z); push(low, 0, -.0062 * j[2]); push(g((0, 1.553, .093), (.026, .016, .035)), 0, 0, .0050 * j[3]); push(g((.014, 1.552, .088), (.016, .014, .03)), .0030 * j[9])
    # The nose: its wings, its length, its bridge and its tip.
    nw = .0018 * j[6] + .0040 * s.nose; wing = ease(.034, .020, X) * np.exp(-((y - 1.6175) / .0115) ** 2) * ease(.078, .092, z); push(wing * np.minimum(X / .0185, 1.15), nw); push(wing * ease(.013, 0, X), 0, 0, -.0016 * s.nose); push(g((0, 1.6215, .114), (.016, .013, .024)), 0, .0022 * j[7] - .0024 * old, .0044 * j[5] - .0028 * s.nose + .0010 * old)
    ridge = np.exp(-(X / .0100) ** 2) * ease(1.622, 1.640, y) * ease(1.680, 1.660, y) * ease(.07, .085, z); push(ridge, 0, 0, .0028 * j[15] - .0032 * max(0, s.nose) - .0030 * s.lid); push(g((0, 1.641, .103), (.009, .008, .02)), 0, 0, .0022 * max(0, j[16]) * (1 - min(1, max(0, s.nose)))); push(g((.008, 1.640, .098), (.007, .018, .02)), .0011 * j[17] + .0012 * max(0, s.nose))
    # Lips: full or fine, a wide or a narrow mouth.
    line = mouth_line(np.minimum(X, .03)); full = .17 * j[8] + .42 * s.lips - .30 * old; reach = ease(.033, .022, X) * ease(.075, .085, z); near = np.exp(-(np.abs(y - line) / .0105) ** 3) * reach; push(near, 0, 0, .0046 * full); D[:, 1] += (y - line) * near * np.clip(full, -.45, .75) * .85; push(ease(.045, .022, X) * np.exp(-((y - 1.5865) / .020) ** 2) * ease(.06, .08, z), X / .0255 * .0019 * j[19])
    # Brows and the bone under them.
    push(g((.026, 1.6745, .088), (.024, .009, .03)), 0, 0, .0018 * j[10] - .0014 * s.lid); push(g((.028, 1.676, .086), (.026, .010, .03)), 0, .0022 * j[11] - .0016 * old)
    # Weight: cheeks, jowls, a second chin, or hollow cheeks.
    push(g((.047, 1.598, .055), (.026, .030, .044)), .0074 * fat - .0036 * thin_ - .0022 * old, 0, .0040 * fat - .0022 * thin_ - .0010 * old); push(g((.050, 1.572, .025), (.026, .030, .046)), .0066 * fat, -.0025 * fat, 0); under = np.exp(-((y - 1.531) / .022) ** 2) * ease(.062, .020, X) * ease(-.02, .04, z) * ease(.110, .070, z); push(under, 0, -.0085 * fat - .0020 * old, .0050 * fat); push(g((.034, 1.622, .080), (.014, .012, .025)), .0008 * fat, .0010 * fat, .0024 * fat)
    # Age: the cheek slides down and folds beside nose and mouth, bags under the eyes, hollow temples, longer ears.
    if old > 0:
        push(g((.041, 1.562, .060), (.013, .014, .028)), .0028 * old, -.0044 * old, .0010 * old); push(g((.063, 1.678, .045), (.012, .018, .025)), -.0034 * old); push(g((.031, 1.6400, .083), (.011, .0038, .02)), 0, -.0006 * old, .0017 * old); push(g((.031, 1.6335, .083), (.013, .0030, .02)), 0, 0, -.0011 * old)
        fold = np.interp(y, [1.580, 1.592, 1.606, 1.619, 1.627], [.0330, .0315, .0260, .0205, .0185]); w = ease(1.572, 1.590, y) * ease(1.630, 1.621, y) * ease(.055, .07, z); D += n * (w * (-.0020 * np.exp(-((X - fold) / .0022) ** 2) + .0018 * np.exp(-((X - fold - .0075) / .0055) ** 2)) * old)[:, None]; w = ease(1.555, 1.565, y) * ease(1.587, 1.577, y) * ease(.055, .07, z); D += n * (w * -.0012 * np.exp(-((X - .0275) / .0020) ** 2) * old)[:, None]
    # Ears: small or large, close to the head or standing off.
    ear = ease(.0015, .0080, bald(U)) * ease(.052, .040, np.abs(y - 1.645)) * ease(.030, .012, z) * ease(-.065, -.050, z) * ease(.060, .070, X); big = .07 * j[18] + .09 * old; D[:, 1] += (y - 1.650) * ear * big; D[:, 2] += (z + .005) * ear * big; push(ear * ease(.02, -.03, z), .0040 * j[20])
    # The neck follows the weight.
    neck = ease(1.565, 1.505, y) * ease(1.425, 1.450, y) * ease(.105, .065, np.hypot(X, z + .02)); k = -1 + (.74 + .26 * s.w) + .13 * fat; D[:, 0] += X * neck * k; D[:, 2] += (z + .022) * neck * k
    if old > 0: push(np.exp(-((X - .012) / .0045) ** 2) * ease(1.455, 1.475, y) * ease(1.532, 1.512, y) * ease(.0, .015, z), 0, 0, .0011 * old)
    # The neck stands straighter than on the original, over the shoulders our clothes are cut for.
    push(ease(1.565, 1.470, y) * ease(.080, .045, z), 0, 0, .042)
    # Eyes keep their place, whatever happens around them.
    e = U - EYE; r = np.linalg.norm(e * [1, 1.15, .7], axis=1); D *= ease(.0125, .030, r)[:, None]; D[:, 1] *= ease(.0, .0045, np.abs(y - line) + ease(.028, .036, X) * .01 + ease(.075, .06, z) * .01); V = V + D; ex, ey, ez = (V - EYE).T; ring = ease(.026, .015, np.linalg.norm(V - EYE, axis=1)) * (ez > -.002)
    # Lids: slanted, or with a fold that hides the crease.
    V[:, 1] += ring * (.045 * s.tilt + .05 * (j[22] if s.man else j[22] + .5)) * ex; above = np.exp(-((ey - .0088) / .0040) ** 2) * ease(.022, .013, np.abs(ex)) * (ez > .002); sag = max(s.lid, .55 * old); V[:, 2] += above * .0026 * sag; V[:, 1] -= above * .0007 * sag * ease(.0052, .0075, ey); inner = np.exp(-(((ex + .0125) / .0045) ** 2 + ((ey + .0005) / .0050) ** 2)) * (ez > .002); V[:, 2] += inner * .0016 * s.lid
    e = V - EYE; r = np.linalg.norm(e, axis=1); V += e / np.maximum(r, 1e-6)[:, None] * (np.maximum(BALL + .00025 - r, 0) * (e[:, 2] > .001))[:, None]; V[b.mid, 0] = 0; V[~b.mid, 0] = np.maximum(V[~b.mid, 0], 1e-5); s._v = V; return V
def skull(p, s):
    """Distance to the skin of one person, from the nearest points of it."""
    if not hasattr(s, '_near'):
        from scipy.spatial import cKDTree
        b = base(); V = shaped(s); n = normals(V, b.t); n[b.mid, 0] = 0; n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12; s._near = (cKDTree(V[b.skin]), V[b.skin], n[b.skin])
    tree, V, n = s._near; m = side(np.asarray(p, float)); q = m.reshape(-1, 3); d, i = tree.query(q, k=4); w = 1 / (d * d + 1e-8); w /= w.sum(1, keepdims=True); a = q[:, None] - V[i]; flat = ((a * n[i]).sum(-1) * w).sum(1); off = np.sqrt(np.maximum(d[:, 0] ** 2 - flat ** 2, 0)); out = np.sign(flat) * np.hypot(flat, np.maximum(off - .0016, 0)); return out.reshape(m.shape[:-1]), None
def sheet_place(p):
    """Where a point lies on the sheet of skin, 0..1 from the left and from the top. The same rule is in the game."""
    return np.stack([.5 + np.arctan2(p[:, 0], p[:, 2] + .035) / 2.6, (1.78 - p[:, 1]) / .28], 1)
def notes(U, V, dense):
    """What the skin tells the game: how far each point has moved on the sheet from where the shared head has it, and how dense hair grows there."""
    d = sheet_place(U) - sheet_place(V); turn = 2 * np.pi / 2.6; d[:, 0] = (d[:, 0] + turn / 2) % turn - turn / 2; return np.concatenate([np.clip(np.round(d / .10 * 254 + 128), 1, 255), np.round(np.clip(dense, 0, 1) * 255)[:, None], np.zeros((len(U), 1))], 1).astype(np.uint8)

def grid(fine, coarse=.0040):
    """Places for the grid of a head: close together over the face, wide apart behind it. One half, from the middle outwards."""
    def line(*parts): out = [parts[0][0]]; [out.extend(np.arange(out[-1] + h, b, h)) for a, b, h in parts]; return np.array(out)
    return line((-fine / 2, .056, fine), (.056, .086, fine * 1.7), (.086, .119, coarse)), line((1.40, 1.56, coarse), (1.56, 1.69, fine), (1.69, 1.787, coarse)), line((-.125, .048, coarse * .8), (.048, .126, fine), (.126, .135, coarse))
def bald(p):
    """The skull without face and ears: what hair grows on and hats sit on."""
    return join(ball(p, (0, 1.6936, -.0295), (.0709, .0620, .0631)), ball(p, (0, 1.6684, .0203), (.0695, .0829, .0755)), .078)
def strip(mid, wide, up, u=(0, 1), v=(0, 1), tone=.5, m=0, round_=0.):
    """A ribbon along a line of points. `wide`: half its width as arrows, `up`: where it looks, `round_`: how much it catches light like a round lock. Carries its place on the sheet of strands."""
    k = len(mid); a = np.stack([mid - wide, mid + wide], 1).reshape(-1, 3); side_ = wide / (np.linalg.norm(wide, axis=1, keepdims=True) + 1e-9) * round_; q = np.arange(k - 1)[:, None] * 2; t = np.concatenate([q + [0, 1, 3], q + [0, 3, 2]]); N = np.stack([up - side_, up + side_], 1).reshape(-1, 3); g = Mesh(a, t, N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-9), m)
    f = np.linspace(v[0], v[1], k); tone = np.broadcast_to(tone, (k,)); g.h = np.clip(np.stack([np.tile(u, k), np.repeat(f, 2), np.repeat(tone, 2), np.ones(k * 2)], 1) * 255, 0, 255).round().astype(np.uint8); g.near = True; return g
def facing(g, both=False):
    """Turns every triangle to the side its directions say. `both`: a second layer looks the other way."""
    c = g.v[g.t]; wrong = (np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]) * g.n[g.t].sum(1)).sum(1) < 0; g.t = np.where(wrong[:, None], g.t[:, ::-1], g.t)
    if both: k = len(g.v); h = g.h; q = Mesh(np.concatenate([g.v, g.v]), np.concatenate([g.t, g.t[:, ::-1] + k]), np.concatenate([g.n, g.n]), np.concatenate([g.m, g.m])); q.h = np.concatenate([h, h]); q.near = True; return q
    return g
def ribbons(parts):
    parts = [q for q in parts if q is not None]; g = together(parts); g.h = np.concatenate([q.h for q in parts]); g.near = True; return g
def on_skin(s, p, gap, turns=14):
    f = lambda q: skull(q, s)[0]; p = np.array(p, float)
    for _ in range(turns): g, l = slope(f, p, .0008); p = p - g / np.maximum(l, .3) ** 2 * (f(p) - gap)[:, None]
    g, l = slope(f, p, .0015); return p, g / np.maximum(l, 1e-6)
# Where the ribbons lie on the sheet of strands (strands.py): six locks side by side, then brows and lashes.
LOCK = [(k * .125 + .004, (k + 1) * .125 - .004) for k in range(6)]; BROW = ((.755, .995), (.200, .045)); LASH = ((.755, .995), (.977, .775))
def brow_ribbon(s, x, n=10):
    """A brow lies on the skin as a ribbon of drawn hairs; the skin under it is darkened too (`roots` in figures.py)."""
    from figures import S, brow_line
    k = np.linspace(0, 1, n); line, thick = brow_line(s, n); line, nn = on_skin(s, line, .0012); d = np.gradient(line, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True); w = np.cross(nn, d); w *= np.sign(w[:, 1:2]); thick = thick * (1.12 if n > 4 else .6)
    g = strip(line, w * thick[:, None], nn, u=BROW[1], v=BROW[0], tone=.5, m=S['brow']); g.h[:, :2] = g.h[:, [1, 0]]; a = g.v
    for _ in range(2): a = on_skin(s, a, .0012 if n > 4 else .0022)[0]
    g.v = a * [x, 1, 1]; g.n = g.n * [x, 1, 1]; return facing(g)
def lid_edge(s, xs):
    """Where the upper lid of one person ends in front of the eyeball."""
    e = shaped(s) - EYE; r = np.linalg.norm(e, axis=1); up, low = lids(e[:, 0]); q = e[(r < .0152) & (e[:, 2] > .001) & (e[:, 1] > (up + low) / 2) & (np.abs(e[:, 0]) < .0145)]; y = np.array([(q[np.abs(q[:, 0] - x) < .0011][:, 1].min() if (np.abs(q[:, 0] - x) < .0011).any() else np.nan) for x in xs]); ok = np.isfinite(y); y = np.interp(xs, xs[ok], y[ok]); return np.convolve(np.r_[y[0], y, y[-1]], [.25, .5, .25], 'valid')
def skin(s, n, closed=False):
    """The head as a mesh of n triangles, both sides, with a place on the sheet of skin for every point."""
    from figures import S
    b = base(); i, t, off = b.wires(n // 2, closed); V = shaped(s); N = normals(V, b.t); N[b.mid, 0] = 0; v, nn, U = V[i] + off, N[i], b.U[i] + off; mid = U[:, 0] < 1e-6
    # The two lips never share a height, or the mouth could not open.
    line = mouth_line(v[:, 0]); close = (np.abs(v[:, 1] - line) < .0022) & (v[:, 0] < .0250) & (v[:, 2] > .078); upper = np.where(np.abs(nn[:, 1]) > .25, nn[:, 1] < 0, v[:, 1] > line); v[:, 1] = np.where(close, np.where(upper, np.maximum(v[:, 1], line + .00012), np.minimum(v[:, 1], line - .00012)), v[:, 1])
    # Shoulders lie under the clothes.
    if hasattr(s, 'wide'):
        from figures import trunk
        r = np.hypot(v[:, 0], v[:, 2] + .02); top = 1.474 + .071 * ease(.030, -.010, v[:, 2]); w = ease(.054, .080, r) * ease(0, -.040, v[:, 1] - top); deep = .0160 if s.top in ('dress', 'gown', 'tank') else .0045; f = lambda p: trunk(s, p, 0.)
        for _ in range(6): g, l = slope(f, v, .003); v = v - g / np.maximum(l, .3) * (np.maximum(f(v) + deep, 0) * w)[:, None]
        v[mid, 0] = 0
    k = len(v); other = np.where(mid, np.arange(k), k + np.arange(k)); P = np.concatenate([v, v * [-1, 1, 1]]); T = np.concatenate([t, other[t][:, ::-1]]); Q = np.concatenate([nn, nn * [-1, 1, 1]]); W = np.concatenate([U, U * [-1, 1, 1]])
    # No two sides of a face are the same.
    a = s.r.normal(size=(6, 3)); x, y, z = P.T; calm = ease(.018, .034, np.linalg.norm(side(P) - EYE, axis=1)) * ease(.004, .02, np.hypot(np.maximum(np.abs(x) - .025, 0), y - 1.5865)) * ease(1.52, 1.56, y); P = P + ((.00045 * sum(np.sin(36 * (j + 1) * x + 29 * y * (j + 1) + 5 * a[j, 0])[:, None] * a[j] for j in range(3))) + np.stack([.0009 * a[3, 0] * np.exp(-((y - 1.62) / .03) ** 2) * ease(.05, .10, z), .0008 * a[4, 1] * np.sign(x) * ease(.004, .02, np.abs(x)) * np.exp(-((y - 1.678) / .012) ** 2), 0 * x], 1)) * calm[:, None]
    g = Mesh(P, T, Q, S['skin']); from figures import roots; h = notes(W, P, roots(s, P, Q)); used, inv = np.unique(T, return_inverse=True); g = Mesh(P[used], inv.reshape(-1, 3), Q[used], S['skin']); g.h = h[used]; return g
def head(s, n=11000):
    """Skin with a mouth that can open, eyeballs, teeth, tongue, brows and lashes."""
    from figures import S
    m = skin(s, n); m.near = True; out = [m]
    # Eyeballs: the game paints iris and pupil on them.
    for x in (-1, 1):
        a = np.array([1.9, 1.5, 1.2, .95, .72, .5, .3, .14, 0]); g = lathe(np.stack([np.cos(a) * BALL, np.sin(a) * BALL], 1), 18, axis=2, m=S['iris'])
        if (g.n[:, 2] * g.v[:, 2]).sum() < 0: g = Mesh(g.v, g.t[:, ::-1], -g.n, g.m)
        g.n = g.v / BALL; g = g.moved(EYE * [x, 1, 1]); g.near = True; out.append(g)
        # The slit between the lids is wider than the eyeball: soft tissue closes its corners.
        a = np.arange(20) / 20 * 2 * np.pi; r = lambda k, z: np.stack([np.cos(a) * k, np.sin(a) * k * .8, z + 0 * a], 1); k = np.arange(20); q = np.roll(k, -1); g = Mesh(np.concatenate([r(BALL * .93, .0044), r(.0150, .0018)]) * [x, 1, 1] + EYE * [x, 1, 1], np.concatenate([np.stack([k, k + 20, q + 20], 1), np.stack([k, q + 20, q], 1)])[:, ::x], np.tile([0., 0, 1], (40, 1)), S['iris']); g.near = True; out.append(g)
        u = np.linspace(-.0110, .0122, 11); up = lid_edge(s, u) + .0003; R_ = BALL + .0016; zz = np.sqrt(np.maximum(R_ ** 2 - u ** 2 - up ** 2, 1e-7)); root = np.stack([u, up, zz], 1); long = (.0044 if s.man else .0074) * (1 + .15 * s.j[17]) * (.55 + .45 * np.sin(np.linspace(.35, 2.9, 11))); way = np.stack([u * 38, .38 + 0 * u, 1.0 + 0 * u], 1); way /= np.linalg.norm(way, axis=1, keepdims=True); tip = root + way * long[:, None] + np.stack([0 * u, long * .30, 0 * u], 1)
        mid, half = (root + tip) / 2, (tip - root) / 2; g = strip(mid, half, np.stack([0 * u, 0 * u + 1, 0 * u + .3], 1), u=(LASH[1][0], LASH[1][1]), v=LASH[0], tone=.2, m=S['lash']); g.h[:, :2] = g.h[:, [1, 0]]; g.v = g.v * [x, 1, 1] + EYE * [x, 1, 1]; g.n = g.n * [x, 1, 1]; out.append(facing(g, True))
        out.append(brow_ribbon(s, x))
    # Behind the lips.
    a = np.linspace(-1.05, 1.05, 13); arc = lambda R, z0, y0, y1, m: (lambda g: g)(Mesh(np.concatenate([np.stack([np.sin(a) * R, 0 * a + y, z0 + np.cos(a) * R * 1.05], 1) for y in (y0, y1)]), np.concatenate([np.stack([np.arange(12), np.arange(12) + 1, np.arange(12) + 14], 1), np.stack([np.arange(12), np.arange(12) + 14, np.arange(12) + 13], 1)]), np.tile(np.stack([np.sin(a), 0 * a, np.cos(a)], 1), (2, 1)), m))
    for g in (Mesh(*base().teeth, S['tooth']), arc(.0265, .0560, 1.5650, 1.6050, S['mouth'])): g.near = True; out.append(g)
    g = grow(lambda p: ball(p, (0, 1.5765, .0745), (.0150, .0042, .0145)), (-.02, 1.57, .054), (.02, 1.583, .094), .0035, relax=1); g.m[:] = S['tongue']; g = thin(g, 90); g.near = True; out.append(g)
    # From across the street: the same head with fewer points, and plain eyes and brows.
    q = skin(s, 800, True); q.far = True; out.append(q)
    for x in (-1, 1):
        a = np.array([1.3, .85, .42, 0]); g = lathe(np.stack([np.cos(a) * BALL, np.sin(a) * BALL], 1), 8, axis=2, m=S['iris']); g = g if (g.n[:, 2] * g.v[:, 2]).sum() > 0 else Mesh(g.v, g.t[:, ::-1], -g.n, g.m); g.n = g.v / BALL; g = g.moved(EYE * [x, 1, 1]); g.far = True; out.append(g)
        g = Mesh(*(lambda b: (b.v, b.t, b.n, b.m))(brow_ribbon(s, x, 4))); g.far = True; out.append(g)
    return out

class Look:
    """Just enough of a person to look at a head."""
    def __init__(self, **k): self.__dict__.update(dict(man=True, w=1., belly=0., old=0., nose=0., lips=0., tilt=0., lid=0., j=np.zeros(24)), **k)
LOOKS = {'man': {}, 'woman': dict(man=False), 'old': dict(old=1., j=np.r_[.3, .5, -.4, .5, .2, .8, .5, -.8, -.6, .2, 0, 0, 0, 0, 0, .9, np.zeros(8)]), 'kofi': dict(nose=1.1, lips=1., j=np.r_[.5, .6, .2, .1, .6, -.5, .6, .2, np.zeros(16)]), 'mei': dict(man=False, lid=.7, tilt=1., nose=.35, lips=.1, j=np.r_[.5, .2, .4, -.4, .6, -.9, 0, 0, np.zeros(16)]), 'round': dict(man=True, w=1.3, belly=.8, old=.5)}
