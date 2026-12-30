"""
Builds a person from a short description: sex, build, age, face, hair, clothes and what they carry.
Every garment is its own closed shape laid over the body, so edges between cloth and skin are crisp.
Used by people.py for passers-by and by cast.py for the fifty people with a story.

Parts know the limb they hang on: (height of the joint, height of the bend, side, how firmly). Sides: legs +-1, arms +-2, 0 none.
"""
import sys, os
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import *
from heads import skull, head, bald, base, shaped, EYE
from strands import comb_over
# What a part is made of; the game gives each person their own colours. The order is the same in src/game/personModel.ts.
STUFF = ['own', 'coat', 'trousers', 'skin', 'hair', 'shoe', 'bag', 'shirt', 'eye', 'lip', 'iris', 'pupil', 'hat', 'metal', 'lens', 'sole', 'brow', 'trim', 'tooth', 'mouth', 'tongue', 'lash']
S = {n: k for k, n in enumerate(STUFF)}
HIP, KNEE, SHOULDER, ELBOW = .93, .5, 1.43, 1.12
DEFAULT = dict(sex='m', w=1.0, belly=0.0, old=0.0, seed=1, hair='short', beard=None, hat=None, glasses=None, top='jacket', legs='trousers', shoes='shoe', extra=(), nose=0., lips=0., tilt=0., lid=0.)

class Who:
    def __init__(self, **k):
        for n, v in {**DEFAULT, **k}.items(): setattr(self, n, v)
        self.man = self.sex == 'm'; self.r = np.random.default_rng(1000 + self.seed); self.j = self.r.uniform(-1, 1, 24)
        self.wide = (.178 if self.man else .15) * (.45 + .55 * self.w); self.hip = (.152 if self.man else .162) * (.4 + .6 * self.w) + .02 * self.belly; self.ax = self.wide + .033 + .012 * (self.w - 1) + .03 * self.belly
        self.deep = .118 * (.5 + .5 * self.w); self.arm = (.044 if self.man else .036) * (.45 + .55 * self.w); self.leg = (.079 if self.man else .076) * (.45 + .55 * self.w)

def side(p): return np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], -1)
def folds(p, y0, wide, size=.004, wave=.034, slant=.5, turn=0.0):
    """Creases of cloth around a height."""
    x, y, z = v3(p); q = y + slant * np.abs(x) * np.sin(z * 9 + turn) + .012 * np.sin(x * 31 + z * 17 + turn) + .3 * z * np.sin(x * 7 + turn); return size * np.sin(q * 6.283 / wave + turn) * bump(y - y0, wide)

# Hair ---------------------------------------------------------------------------------------------------
def haircut(s, plain=False):
    """A haircut as a shape with combed grooves: how far a point is from it. `back` moves its edge away from the face. `plain`: without the grooves, for the distance."""
    kind = s.hair
    top = {'crop': .004, 'short': .0115, 'side': .015, 'slick': .010, 'long': .013, 'bob': .014, 'bun': .010, 'pony': .010, 'curly': .024, 'afro': .055, 'braids': .009, 'wavy': .017, 'bald': .004, 'quiff': .014, 'locks': .012, 'mohawk': .004}[kind]
    high = 1.7270 + .003 * s.j[12] + (.009 * s.old if s.man else 0) + (.003 if kind in ('slick', 'quiff') else 0)
    def comb(p, n=24, deep=.0022):
        if plain: return 0.
        x, y, z = v3(p); a = np.arctan2(x, y - 1.66) if kind in ('slick', 'bun', 'pony', 'quiff', 'braids') else np.arctan2(x, z + .02); return deep * (np.sin(a * n + 3 * np.sin(y * 60)) + .5 * np.sin(a * n * 2.3 + z * 90))
    def f(p, back=0.):
        m = side(p); x, y, z = v3(p); d = bald(p) - top
        # The edge: over the forehead, in front of the ears, down to the nape.
        ears = 1.655 if s.man else 1.63; low = np.where(z > .0, high - 5 * np.clip((X := m[..., 0]) - .020, 0, .022) ** 2 * (1 if s.man else 1.6) - np.clip(X - .046, 0, 1) * (2.4 if s.man else 3.2) * ease(.09, .02, z), np.where(z > -.035, ears, ears - (.055 if s.man else .075) * ease(-.03, -.075, z))) + .0022 * np.sin(x * 330 + 1) + .0016 * np.sin(x * 710 + z * 300)
        edge = low - y + back
        if kind == 'bald': edge = np.maximum(edge, y - 1.695 + .3 * np.maximum(z, 0) - .12 * np.maximum(-z - .06, 0)); edge = np.maximum(edge, z - .03)
        if kind == 'mohawk': return np.maximum(ball(p, (0, 1.734, -.018), (.0165, .070, .106)), 1.69 - y) + comb(p, 30)
        if kind == 'side': d = join(d, ball(p, (.018, 1.746, .03), (.055, .02, .058)), .025)
        if kind == 'quiff': d = join(d, ball(p, (0, 1.757, .056), (.043, .022, .035)), .03)
        if kind == 'curly': d = d + (0 if plain else .006) * (np.sin(x * 210) * np.sin(y * 190 + 1) + np.sin(z * 200 + 2) * np.sin(x * 140 + y * 120))
        elif kind == 'afro': d = ball(p, (0, 1.703, -.022), (.126, .110, .122)) + (0 if plain else .003) * (np.sin(x * 330) * np.sin(y * 310) + np.sin(z * 320) * np.sin(x * 260 + y * 200)); edge = np.minimum(edge, 9) - .004
        d = np.maximum(d + (comb(p) if kind not in ('curly', 'afro', 'crop', 'bald') else 0), edge)
        fall = None
        if kind in ('long', 'wavy'): fall = np.maximum(join(ball(p, (0, 1.53, -.055), (.098, .2, .052)), ball(m, (.074, 1.56, -.01), (.026, .14, .036)), .03), y - 1.725) + comb(p, 26, .0034) + (.006 * np.sin(y * 85 + 3 * x) if kind == 'wavy' else 0)
        if kind == 'bob': fall = np.maximum(join(ball(p, (0, 1.63, -.04), (.094, .1, .07)), ball(m, (.079, 1.615, .005), (.02, .068, .045)), .02), 1.562 - y) + comb(p, 28, .003)
        if kind == 'bun': fall = ball(p, (0, 1.728, -.108), (.036, .034, .033)) + .002 * np.sin(np.arctan2(x, y - 1.728) * 9 + z * 160)
        if kind == 'pony': fall = join(ball(p, (0, 1.712, -.106), (.021, .021, .02)), rod(p, (0, 1.710, -.12), (0, 1.52, -.145), .024, .010), .015) + comb(p, 30, .002)
        if kind == 'locks': a = np.arctan2(x, z + .02); fall = np.maximum(np.hypot(np.hypot(x, z + .02) - .088, .03 * np.sin(a * 12)) - .017, np.maximum(y - 1.7, 1.47 + .03 * np.sin(a * 5) - y)); fall = np.where(z > .035, 1, fall) + .0025 * np.sin(y * 300 + a * 12)
        return d if fall is None else join(d, fall, .012)
    return f
def hair(s):
    """Hair up close is ribbons of strands over a darker core; from across the street the plain shape."""
    kind = s.hair; out = []
    if kind == 'none': return out
    f = haircut(s)
    big = kind in ('long', 'wavy', 'locks', 'pony'); g = grow(f, (-.16, 1.3 if big else 1.52, -.19), (.16, 1.85, .125), .0062, relax=1); g.m[:] = S['hair']; g = thin(g, 3000 if big or kind in ('afro', 'curly') else 2200)
    q = grow(haircut(s, True), (-.16, 1.3 if big else 1.52, -.19), (.16, 1.85, .125), .0075, relax=2); q.m[:] = S['hair']; q = thin(q, 1200, turns=400); q.far = True; out.append(q)
    # Up close: a darker, slightly smaller shape, and strands combed over it.
    under = grow(lambda p: f(p, .0110 if kind not in ('crop', 'bald', 'mohawk') else .0060) + (.0014 if kind in ('crop', 'bald', 'mohawk') else .0040 if kind in ('afro', 'curly') else .0038), (-.16, 1.3 if big else 1.52, -.19), (.16, 1.85, .125), .0062, relax=1); under.m[:] = S['hair']; under = thin(under, 1500); under.h = np.tile(np.array([0, 0, 135 if kind in ('afro', 'curly', 'crop', 'bald') else 90, 0], np.uint8), (len(under.v), 1)); under.near = True; out.append(under)
    # Hair of a few millimetres is only seen as a shade on the skin.
    if kind in ('crop', 'bald'): return out
    mid = np.array([0, 1.685, -.015]); out.append(comb_over(f, kind, g, S['hair'], s.seed, lambda q, n: ((n * (q - mid)).sum(1) / np.linalg.norm(q - mid, axis=1) > .3) & ((np.abs(q[:, 0]) < .019) & (q[:, 1] > 1.715) if kind == 'mohawk' else True), lambda q: skull(q, s)[0]))
    if kind == 'braids':
        for x in (-1, 1): q = np.linspace(0, 1, 26); out.append(pipe(np.stack([x * (.062 + .035 * q), 1.62 - .27 * q, -.045 + .06 * q], 1), .0125 + .0035 * np.abs(np.sin(q * 26)) - .006 * q, 8, S['hair']))
    return out
BEARD = {'stubble': .0012, 'short': .0042, 'full': .0115, 'moustache': .0042, 'goatee': .0062}
def grown(p, kind):
    """Where a beard grows: below zero inside, about in metres."""
    x, y, z = v3(p); X = np.abs(x); cheek = 1.575 + np.clip(X - .03, 0, 1) * 1.12 + ease(.066, .074, X) * .05 + .0010 * np.sin(x * 260 + 1); edge = np.maximum(np.maximum(y - cheek, (1.508 + .50 * np.clip(.074 - z, 0, .1) if kind == 'full' else 1.519 + .10 * np.maximum(z, 0) + .16 * np.clip(.05 - z, 0, .1)) - y), -.012 - z); line = 1.5865 + 2.4 * X * X; up = np.maximum(np.maximum(np.maximum(y - 1.6090 + 7.0 * X * X, line + .0072 - .10 * X - y), X - .0315), .06 - z); lips = 1 - np.hypot(x / .0265, (y - 1.5852) / .0118)
    if kind == 'moustache': return up
    edge = np.maximum(edge, lips * .011)
    if kind == 'goatee': return np.minimum(np.maximum(edge, (np.hypot(X / .0215, (y - 1.550) / .029) - 1) * .02), np.maximum(up, X - .029))
    return np.minimum(edge, up)
def beard(s):
    if not s.beard or s.beard == 'stubble': return []
    kind = s.beard; thick = BEARD[kind]
    def f(p):
        x, y, z = v3(p); d = skull(p, s)[0] - thick * ease(.0015, -.010, grown(p, kind)) - (.0008 * np.sin(x * 420 + y * 160) if kind != 'full' else .0010 * np.sin(x * 150 + 2) * np.sin(y * 210 + z * 130))
        if kind == 'full': d = join(d, ball(p, (0, 1.538, .074), (.030, .032, .026)), .025)
        return np.maximum(np.maximum(d, grown(p, kind)), -(skull(p, s)[0] + .004))
    lo, hi = (-.09, 1.485, -.02), (.09, 1.69, .135); g = grow(f, lo, hi, .0042, relax=1); g = g.only(skull(g.v[g.t].mean(1), s)[0] > .0004); g.m[:] = S['hair']; body = g; g = thin(g, 1100); g.far = True; out = [g]
    # A long beard has a body. It dips under the skin well inside its edge; strands and painted roots cover the rest.
    if kind == 'full': under = grow(lambda p: join(skull(p, s)[0] - thick * .85 * ease(-.006, -.018, grown(p, kind)), ball(p, (0, 1.538, .072), (.027, .029, .023)), .02) + .0020, lo, hi, .0036, relax=2); c = under.v[under.t].mean(1); under = under.only((grown(c, kind) < -.004) & (skull(c, s)[0] > -.0010)); under.m[:] = S['hair']; under = thin(under, 800); under.h = np.tile(np.array([0, 0, 105, 0], np.uint8), (len(under.v), 1)); under.near = True; out.append(under)
    if kind == 'full': return out + [comb_over(f, 'full', body, S['hair'], s.seed + 7, None, lambda q: skull(q, s)[0] + .0012)]
    # Strands of a shorter one start on the skin itself, everywhere the beard grows.
    b = base(); V = shaped(s); t = b.t[~b.deep[b.t].any(1)]; c = V[t].mean(1); t = t[(grown(c, kind) < .0002) & (c[:, 1] > 1.49)]; n = np.concatenate([V, V * [-1, 1, 1]]); bed = Mesh(n, np.concatenate([t, t[:, ::-1] + len(V)])).only(np.ones(len(t) * 2, bool)); lay = lambda p: skull(p, s)[0] - thick * .45 * ease(.0015, -.012, grown(p, kind))
    return out + [comb_over(lay, 'moustache' if kind == 'moustache' else 'beard', bed, S['hair'], s.seed + 7, None, lambda q: skull(q, s)[0] + .0012)]
def brow_line(s, n=10):
    """The middle of a brow from the nose outwards, before it is laid on the skin, and half its height at each point."""
    k = np.linspace(0, 1, n); high = 1.6728 + .0018 * s.j[11] + (.0014 if not s.man else 0) - .0014 * s.old; arch = (.0048 if s.man else .0068) + .0014 * s.j[18]; return np.stack([.0110 + .0385 * k, high + arch * np.sin(np.pi * np.clip(k * .80 + .02, 0, 1)) ** 1.1 - .0052 * k ** 3, .1 - .03 * k], 1), (.0060 if s.man else .0046) * (1 + .22 * s.j[10] + .15 * s.old * s.man) * (1 - .55 * k ** 1.6)
def roots(s, p, n):
    """How dense hair grows out of the skin at a point, 0..1: the game darkens the skin there, so that no haircut, brow or beard starts at a hard edge."""
    out = np.zeros(len(p))
    if getattr(s, 'hair', 'none') != 'none': f = haircut(s); up = p[:, 1] > 1.60; q = p[up] + n[up] * .0035; out[up] = .92 * ease(.0045, -.0045, f(q)) * ease(.0700, .0665, np.abs(p[up, 0]) * (np.abs(p[up, 1] - 1.645) < .03))
    if getattr(s, 'beard', None): kind = s.beard; out = np.maximum(out, (.55 if kind == 'stubble' else .86) * ease(.0030, -.0050, grown(p, kind)) * (skull(p, s)[0] < .002))
    line, wide = brow_line(s, 24); q = side(p); front = q[:, 2] > .05; i = np.argmin(np.hypot(q[front, None, 0] - line[None, :, 0], q[front, None, 1] - line[None, :, 1]), 1); d = np.hypot(q[front, 0] - line[i, 0], q[front, 1] - line[i, 1]) / wide[i]; b = np.zeros(len(p)); b[front] = .62 * ease(1.25, .35, d); return np.maximum(out, b)

# Hats and glasses ------------------------------------------------------------------------------------------
def hat(s):
    k = s.hat; H = S['hat']; T = S['trim']
    if not k: return []
    # Whatever the shape of the skull, a hat goes round it.
    over = lambda p, d, gap=.0085: join(d, bald(p) - gap, .006)
    def made(f, lo, hi, n=900, m=H, h=.0065): g = grow(f, lo, hi, h, relax=2); g.m[:] = m; return thin(g, n)
    if k in ('cap', 'capback'):
        z = 1 if k == 'cap' else -1; dome = lambda p: np.maximum(over(p, ball(p, (0, 1.694, -.012), (.0915, .084, .112))), 1.697 - .1 * p[..., 2] - p[..., 1]); a = np.linspace(-1.12, 1.12, 25); k_ = np.linspace(0, 1, 6)[:, None]; long = .066 * np.cos(a * 1.18) ** .55
        x = np.sin(a) * (.0905 + long * k_ * .72); zz = -.012 + np.cos(a) * .108 + long * k_; y = 1.7010 - .1 * (np.cos(a) * .108) * (z > 0) - 2.0 * x ** 2 * k_ - .008 * k_ ** 1.5 + .002
        return [made(dome, (-.11, 1.66, -.2), (.11, 1.82, .2), 1500, h=.0048), sheet_of(np.stack([x, y, zz * z], -1), .0028, H), made(lambda p: ball(p, (0, 1.779, -.012), (.007, .005, .007)), (-.02, 1.76, -.03), (.02, 1.80, .01), 40, T, .004)]
    if k == 'beanie': return [made(lambda p: np.maximum(over(p, ball(p, (0, 1.698, -.016), (.094, .098, .115))) + .0016 * np.sin(np.arctan2(p[..., 0], p[..., 2]) * 44), 1.682 - .12 * p[..., 2] - p[..., 1]), (-.12, 1.64, -.15), (.12, 1.84, .12), 1400), made(lambda p: np.maximum(over(p, ball(p, (0, 1.70, -.016), (.0985, .11, .119)), .0140), np.abs(p[..., 1] - 1.703 + .12 * p[..., 2]) - .02), (-.12, 1.64, -.15), (.12, 1.76, .12), 900)]
    if k in ('sunhat', 'fedora', 'cowboy', 'straw'):
        R = {'sunhat': .2, 'fedora': .148, 'cowboy': .185, 'straw': .165}[k]; bend = {'sunhat': -.25, 'fedora': .15, 'cowboy': 2.4, 'straw': .0}[k]; tall = {'sunhat': .09, 'fedora': .115, 'cowboy': .125, 'straw': .1}[k]
        def crown(p): x, y, z = v3(p); c = np.maximum(over(p, ball(p, (0, 1.70, -.014), (.092, tall + .02, .114))), 1.70 - y); return carve(c, ball(p, (0, 1.83, .0), (.018, .03, .09)), .03) if k in ('fedora', 'cowboy') else c
        a = np.linspace(0, 2 * np.pi, 57); k_ = np.linspace(0, 1, 7)[:, None]; r = .078 + (R - .078) * k_; x = np.sin(a) * r / 1.08; z = np.cos(a) * r - .012; y = 1.7050 + bend * (x ** 2 if k == 'cowboy' else np.maximum(r - .09, 0) * .35) + (.004 * np.sin(a * 3 + 1) * k_ ** 2 if k == 'sunhat' else 0); brim = sheet_of(np.stack(np.broadcast_arrays(x, y, z), -1), .0034, H)
        return [made(crown, (-.13, 1.66, -.16), (.13, 1.86, .14), 1100, h=.0060), brim, made(lambda p: np.maximum(np.abs(over(p, ball(p, (0, 1.70, -.014), (.0935, tall + .022, .1155)), .0105)) - .0030, np.abs(p[..., 1] - 1.722) - .013), (-.12, 1.7, -.15), (.12, 1.75, .12), 600, T, .0040)]
    if k == 'scarf':
        def f(p): x, y, z = v3(p); m = side(p); d = join(over(p, ball(p, (0, 1.688, -.016), (.0885, .088, .112))), ball(p, (0, 1.56, -.012), (.085, .12, .085)), .05); d = join(d, ball(p, (0, 1.44, .0), (.16, .07, .115)), .05); return carve(d, ball(p, (0, 1.635, .105), (.054, .079, .062)), .012) + .0018 * np.sin((y + .5 * np.abs(x) + .35 * z) * 170)
        return [made(f, (-.19, 1.36, -.15), (.19, 1.82, .14), 3400, h=.0055)]
    if k == 'band':
        a = np.linspace(0, 2 * np.pi, 49); way = np.stack([np.sin(a), 0 * a, np.cos(a)], 1); t = np.full(49, .16)
        for _ in range(16): p = way * t[:, None] + [0, 1.724, -.012]; t = t - (skull(p, s)[0] - .0062) * .9
        return [strap(p, .021, .0042, H, (0, .12))]
    if k == 'phones': a = np.linspace(-1.75, 1.75, 23); return [pipe(np.stack([np.sin(a) * .094, 1.652 + np.cos(a) * .125, 0 * a - .01], 1), .0065, 7, H)] + [made(lambda p, x=x: drum(p, (x * .091, 1.64, -.006), .033, .014, 0, .008), (x * .091 - .03, 1.6, -.05), (x * .091 + .03, 1.68, .04), 260, H, .005) for x in (-1, 1)]
def sheet_of(p, thick, m):
    """A thin stiff piece from rows of points, with an upper and a lower side and a rim."""
    a, b = p.shape[:2]; v = p.reshape(-1, 3); q = np.arange(a * b).reshape(a, b); t = np.concatenate([np.stack([q[:-1, :-1], q[1:, :-1], q[1:, 1:]], -1).reshape(-1, 3), np.stack([q[:-1, :-1], q[1:, 1:], q[:-1, 1:]], -1).reshape(-1, 3)]); n = flat_normals(v, t)
    if n[:, 1].mean() < 0: t = t[:, ::-1]; n = -n
    up, low = v + n * thick / 2, v - n * thick / 2; e = np.concatenate([q[-1], q[:-1, -1][::-1], q[0, :-1][::-1], q[1:-1, 0]]); f = np.roll(e, -1); k = len(v); r = np.concatenate([np.stack([e, e + k, f + k], 1), np.stack([e, f + k, f], 1)]); g = Mesh(np.concatenate([up, low]), r, None, m); mid = v.mean(0); w = (g.n * (g.v - mid))[e].sum(1).mean() < 0
    return together([Mesh(up, t, n, m), Mesh(low, t[:, ::-1], -n, m), Mesh(g.v, r[:, ::-1] if w else r, None, m)])
def glasses(s):
    if not s.glasses: return []
    k = s.glasses; dark = k in ('sun', 'aviator'); out = []; M = S['metal'] if k in ('aviator', 'wire') else S['pupil']; w, h = {'round': (.0215, .0205), 'wire': (.022, .018), 'square': (.0245, .017), 'sun': (.0265, .0195), 'aviator': (.0265, .023)}[k]; n = 2.0 if k in ('round', 'wire', 'aviator') else 4.0
    for x in (-1, 1):
        a = np.linspace(0, 2 * np.pi, 29)[:-1]; c, q = np.cos(a), np.sin(a); e = np.stack([x * .0325 + np.sign(c) * np.abs(c) ** (2 / n) * w, 1.6525 + np.sign(q) * np.abs(q) ** (2 / n) * h, 0 * a + .1005 - np.abs(np.cos(a) * w + .0) * 0], 1); e[:, 2] -= np.clip((np.abs(e[:, 0]) - .03), 0, 1) ** 2 * 9; out.append(pipe(e, .0016 if M == S['metal'] else .0026, 6, M, True))
        if dark: v = np.concatenate([e, [e.mean(0) + [0, 0, .001]]]); i = np.arange(28); t = np.stack([0 * i + 28, i, (i + 1) % 28], 1); g = Mesh(v, t, None, S['lens']); out.append(g if g.n[28, 2] > 0 else Mesh(v, t[:, ::-1], None, S['lens']))
        out.append(pipe([(x * (.0325 + w), 1.657, .097), (x * .074, 1.657, .075), (x * .08, 1.655, .0), (x * .078, 1.64, -.018)], .0018, 5, M))
    out.append(pipe([(-.0125, 1.655, .1015), (0, 1.659, .104), (.0125, 1.655, .1015)], .002, 5, M)); return out

# Hands and arms --------------------------------------------------------------------------------------------
def hands(s):
    """Relaxed hands at the sides, thumbs forward."""
    out = []; k = .92 if not s.man else 1.0; ax = s.ax
    def f(p):
        q = (p - np.array([ax + .014, .885, .03])) / k; d = join(rod(q, (0, .02, 0), (-.001, -.02, .004), .024, .022), box(turned(q, (-.002, -.048, .012), .12, 0), (0, 0, 0), (.0135, .042, .034), .013), .014)
        for i, (z, l) in enumerate(((.036, .066), (.017, .076), (-.001, .071), (-.018, .056))): a = np.array([-.002, -.085 + .002 * i, z + .004]); b = a + [-.006, -l * .5, .006]; d = join(d, np.minimum(rod(q, a, b, .0092, .0085), rod(q, b, b + [-.02, -l * .42, .004], .0085, .0068)), .004)
        return join(d, np.minimum(rod(q, (-.004, -.03, .036), (-.012, -.062, .062), .0125, .0098), rod(q, (-.012, -.062, .062), (-.018, -.09, .064), .0095, .0075)), .012)
    g = grow(f, (ax - .05, .71, -.03), (ax + .06, .93, .12), .0058, relax=1); g = thin(g, 760); g.m[:] = S['skin']; return [(g, 1), (g.mirrored(), -1)]
def limb_arm(s, p, grow_by, y0=9, y1=-9):
    """The arm from the shoulder to the wrist, thicker by `grow_by`, between two heights."""
    m = side(p); a = s.arm; d = join(rod(m, (s.wide * .9, 1.405, -.012), (s.ax + .012, ELBOW, -.015), a * 1.2 + grow_by, a + grow_by), rod(m, (s.ax + .012, ELBOW, -.015), (s.ax + .014, .885, .028), a * .98 + grow_by, a * .66 + grow_by * 1.25), .02); y = p[..., 1]; return np.maximum(d, np.maximum(y - y0, y1 - y))
def trunk(s, p, more):
    """Chest, waist and hips under cloth that is `more` thicker."""
    x, y, z = v3(p); m = side(p); w, b = s.wide, s.belly
    d = join(ball(p, (0, 1.29, -.002), (w * .97 + more, .2 + more, s.deep + more)), ball(p, (0, 1.09, .005 + .05 * b), (w * ((.84 if s.man else .73) + .22 * b) + more, .19, s.deep * (.88 + .85 * b) + more)), .09); d = join(d, rod(m, (0, 1.418, -.012), (w * .86, 1.415, -.014), .06 + more, .05 + more), .055)
    # The slope from the neck to the shoulders.
    d = join(d, rod(m, (.0150, 1.5350, -.0420), (.1150, 1.4240, -.0300), (.0200 if s.man else .0150) + more, (.0240 if s.man else .0190) + more), .036)
    if not s.man: d = join(d, ball(m, (.073, 1.268, .078 + .01 * (s.w - 1)), (.066 + more, .064 + more, .052 + more)), .04)
    return join(d, ball(p, (0, .97, -.008 + .02 * b), (s.hip * 1.02 + more, .13, s.deep * (1.02 + .3 * b) + more)), .07)

# Clothes ---------------------------------------------------------------------------------------------------
LONG = ('shirt', 'jacket', 'blazer', 'coat', 'hoodie', 'cardigan', 'raincoat', 'uniform'); OPEN = ('jacket', 'blazer', 'coat', 'cardigan')
def clothes(s):
    out = []; top = s.top; X = lambda p: np.abs(p[..., 0]); deep = .32 + (.16 if s.top in ('dress', 'gown') else 0); lo, hi = np.array([-max(s.ax + .11, deep * 1.15), .09 if s.top == 'gown' else .3, -deep]), np.array([max(s.ax + .11, deep * 1.15), 1.53, deep + .1 * s.belly])
    more = {'tee': .006, 'tank': .002, 'shirt': .007, 'polo': .006, 'jacket': .02, 'blazer': .017, 'coat': .024, 'hoodie': .021, 'cardigan': .017, 'raincoat': .026, 'dress': .003, 'uniform': .009, 'vest': .015, 'overall': .007, 'gown': .004}[top]
    hem = {'tee': .885, 'tank': .895, 'shirt': .875, 'polo': .885, 'jacket': .87, 'blazer': .80, 'coat': .5, 'hoodie': .885, 'cardigan': .83, 'raincoat': .56, 'dress': .52, 'uniform': .97, 'vest': .9, 'overall': .95, 'gown': .12}[top]
    if s.legs == 'skirt' and top in OPEN: hem = .965
    s.hem = hem
    if s.legs in ('skirt', 'high') and top in ('tee', 'tank', 'shirt', 'polo'): hem = .99
    sleeve = {'tee': 1.215, 'polo': 1.215, 'tank': None, 'dress': 1.27, 'vest': None, 'overall': 1.215, 'gown': None}.get(top, .895); neck = {'tee': .066, 'tank': .085, 'dress': .085, 'overall': .066, 'gown': .095}.get(top, .06)
    def whole(p, cut=True):
        x, y, z = v3(p); d = trunk(s, p, more)
        if hem < .85: out_ = np.clip(1.0 - y, 0, .9); flare = {'coat': .09, 'dress': .19, 'gown': .2, 'raincoat': .12}.get(top, .05); r = np.hypot(x / 1.18, z + .004) - (s.hip * .84 + more + flare * out_ + (.006 * np.sin(np.arctan2(x, z) * (9 if top in ('dress', 'gown') else 5)) * out_ * 3 if top in ('dress', 'gown', 'coat') else 0)); d = join(d, np.maximum(r, y - 1.03), .06)
        else: d = join(d, np.maximum(ball(p, (0, .96, .02 * s.belly), (s.hip * 1.05 + more, .16, s.deep * (1.08 + .35 * s.belly) + more)), y - 1.02), .04)
        d = d + folds(p, 1.02, .07, .0026 if top not in ('blazer', 'dress') else .0012, .04, .3, s.seed)
        if sleeve is not None: d = np.maximum(join(d, ball(side(p), (s.wide * .93, 1.392, -.012), (s.arm * .98 + more, .044 + more, .044 + more)), .03), X(p) - s.wide * 1.02 - s.arm * .55 - more * .5)
        else: d = np.maximum(d, X(p) - s.wide * (.93 if top == 'vest' else .8) - (y < 1.3) * .2 * (1.3 - y) - .0)
        # Over a skirt the hem stands clear of it all the way round.
        if s.legs == 'skirt' and top in OPEN: d = d - .024 * ease(1.12, 1.0, y)
        d = np.maximum(d, hem - y)
        if not cut: return d
        cutneck = np.hypot(x / 1.05, (z - .004) * (1 if top not in ('dress', 'gown', 'tank') else .8)) - neck - np.maximum(y - 1.49, 0) * .2 
        return carve(d, np.maximum(cutneck, 1.40 - y), .006)
    def opened(p):
        x, y, z = v3(p); d = whole(p)
        if top in OPEN: v = np.maximum(X(p) - .016 - np.maximum(y - (1.13 if top != 'coat' else 1.2), 0) * .27 - (.05 * np.maximum(1.0 - y, 0) + (.012 if top in ('jacket', 'cardigan') else 0)), .02 - z); d = carve(d, v, .004)
        if top == 'vest': d = carve(d, np.maximum(np.maximum(X(p) - .004 - np.maximum(y - 1.235, 0) * .36, 1.235 - y), .02 - z), .004)
        return d
    g = grow(opened, lo, hi, .0128, relax=2); g = thin(g, 4200); g.m[:] = S['coat']; out.append(('cloth', g))
    # Sleeves are pieces of their own, as on a real jacket, so they swing without pulling at the rest.
    if sleeve is not None: g = grow(lambda p: limb_arm(s, p, more * .75 + (.007 if sleeve > 1 else 0) + .0055 * ease(1.24, 1.36, p[..., 1]), 9, sleeve) + folds(side(p), ELBOW, .07, .0034, .03, 0, 1.3) + folds(side(p), .93, .035, .003, .022, 0, .4), lo, hi, .0125, relax=2); g.m[:] = S['coat']; out.append(('arm', thin(g, 1700)))
    if top in OPEN or top == 'vest':
        inner = lambda p: carve(np.maximum(trunk(s, p, .004), np.maximum(.95 - p[..., 1], X(p) - s.wide * .75)), np.maximum(np.hypot(p[..., 0], p[..., 2] - .01) - .058, 1.41 - p[..., 1]), .005); g = grow(inner, (-.24, .93, -.2), (.24, 1.5, .3), .0135, relax=2); g.m[:] = S['shirt']; out.append(('cloth', thin(g, 900)))
        if top == 'vest': g = grow(lambda p: limb_arm(s, p, .009, 9, .895) + folds(side(p), ELBOW, .07, .003, .03, 0, 1.3), lo, hi, .0128, relax=1); g.m[:] = S['shirt']; out.append(('arm', thin(g, 1100)))
    # A band round the neckline, as on any knitted shirt.
    if top in ('tee', 'tank', 'dress', 'gown', 'overall'): out.append(('cloth', rim(lambda p: whole(p, False), neck, .012, 1 if top in ('tee', 'overall') else .8, .0052 if top == 'tee' else .0036, S['coat'])))
    if top in OPEN and top != 'blazer': out.append(('cloth', rim(lambda p: trunk(s, p, .004), .058, .01, 1, .0040, S['shirt'])))
    # Collars, hoods, belts, pockets, buttons.
    C = S['shirt'] if top in ('blazer', 'vest') else S['coat']
    if top in ('shirt', 'polo', 'uniform', 'blazer', 'vest'):
        out.append(('cloth', collar(s, whole if top not in ('blazer', 'vest') else lambda p: trunk(s, p, .0035), C)))
        if top != 'blazer':
            for y in np.arange(1.40 if top != 'vest' else 1.21, max(hem + .03, .99), -.075): z = _front(whole, y) + .0012; out.append(('cloth', lathe([(0, .0055), (.003, .005), (.0032, 0)], 8, axis=2, m=S['trim']).moved((0, y, z))))
    if top == 'blazer':
        for x in (-1, 1): out.append(('cloth', slab([(x * .064, 1.458, .050), (x * .1, 1.36, .108 + s.deep - .118), (x * .075, 1.335, .118 + s.deep - .118), (x * .018, 1.14, .128 + s.deep - .118 + .05 * s.belly), (x * .012, 1.16, .13 + s.deep - .118 + .05 * s.belly)], .006, S['coat'])))
    if top in ('hoodie', 'raincoat'):
        g = grow(lambda p: join(np.maximum(ball(p, (0, 1.462, -.075), (.115, .07, .07)), -ball(p, (0, 1.50, -.05), (.07, .06, .055))), ring(p, (0, 1.472, -.005), .076, .02, 1), .03) + .002 * np.sin(p[..., 1] * 120 + p[..., 0] * 40), (-.15, 1.36, -.17), (.15, 1.56, .11), .009, relax=1); g.m[:] = S['coat']; out.append(('cloth', thin(g, 1100)))
        if top == 'hoodie':
            for x in (-1, 1): z = _front(whole, 1.38); out.append(('cloth', pipe([(x * .03, 1.465, .083), (x * .034, 1.42, z + .006), (x * .036, 1.34, _front(whole, 1.34, x * .036) + .003)], .0026, 5, S['trim'])))
    if top == 'overall': g = grow(lambda p: np.maximum(trunk(s, p, .014), np.maximum(np.maximum(.93 - p[..., 1], p[..., 1] - 1.31), np.maximum(X(p) - .105 - .6 * np.maximum(1.05 - p[..., 1], 0), .02 - p[..., 2]))), (-.25, .9, -.02), (.25, 1.34, .3), .0125, relax=1); g.m[:] = S['trousers']; out.append(('cloth', thin(g, 700))); out += [('cloth', strap(onto(s, dense([(x * .085, 1.27, _front(whole, 1.27, x * .085) + .008), (x * .092, 1.41, .06), (x * .088, 1.465, -.01), (x * .065, 1.40, -.09), (x * .03, 1.2, -s.deep - .012), (x * .02, .98, -s.deep - .02)], 25), .0195), .034, .005, S['trousers'], (0, 0))) for x in (-1, 1)]
    # Bare arms.
    if sleeve is None and top != 'vest' or (sleeve or 0) > 1: g = grow(lambda p: limb_arm(s, p, -.002, 9 if sleeve is None else sleeve + .03, .86), lo, hi, .0125, relax=1); g.m[:] = S['skin']; out.append(('arm', thin(g, 900)))
    if top in ('dress', 'gown', 'tank'): g = grow(lambda p: np.maximum(trunk(s, p, -.006), 1.25 - p[..., 1]), (-.24, 1.23, -.2), (.24, 1.5, .24), .0125, relax=1); g.m[:] = S['skin']; out.append(('cloth', thin(g, 700)))
    return out
def onto(s, path, gap):
    """Lays a line of points on the trunk, so straps neither cut in nor float."""
    p = np.asarray(path, float).copy(); f = lambda q: np.minimum(trunk(s, q, gap), np.hypot(q[..., 0], q[..., 2] + .012) - .06 - gap + 9 * (q[..., 1] < 1.42))
    for _ in range(12): g, l = slope(f, p); g[:, 1] *= .3; p -= g / np.maximum(l, .3) * np.clip(f(p), -.03, .02)[:, None]
    return p
def rim(f, R, z0, deep, r, m, n=44):
    """A knitted band that lies on the cloth f around the round neck hole, and hides its edge."""
    a = np.arange(n) / n * 2 * np.pi; y = np.linspace(1.58, 1.36, 160); rows = []
    for out, lift in ((-.0035, -.010), (-.0030, r * .7), (.0010, r), (.0080, r), (.0150, r * .8), (.0175, -.004)):
        q = R + out; x, z = np.sin(a) * q * (1.05 if R > .06 else 1), z0 - .008 + np.cos(a) * q / deep; d = f(np.stack(np.broadcast_arrays(x[:, None], y[None], z[:, None]), -1).reshape(-1, 3)).reshape(n, -1); k = np.argmax(d < 0, 1); h = np.where((d < 0).any(1), y[k], 1.36); h = (np.roll(h, 1) + 2 * h + np.roll(h, -1)) / 4; p = np.stack([x, h, z], 1); g, l = slope(f, p, .006); rows.append(p + g / np.maximum(l, 1e-6) * lift)
    v = np.concatenate(rows); k = np.arange(n); t = []
    for w in range(len(rows) - 1): b = w * n; e = (k + 1) % n; t += [np.stack([b + k, b + n + k, b + n + e], 1), np.stack([b + k, b + n + e, b + e], 1)]
    t = np.concatenate(t); g = Mesh(v, t, None, m); return g if g.n[n * 2:n * 3, 1].mean() > 0 else Mesh(v, t[:, ::-1], None, m)
def collar(s, f, m, n=41):
    """A folded shirt collar: a band that stands around the neck, turned over, with two points that lie on the chest. f is the cloth below it."""
    a = np.linspace(.16, 2 * np.pi - .16, n); back = (1 - np.cos(a)) / 2; V = shaped(s); V = np.concatenate([V, V * [-1, 1, 1]]); high = 1.474 + .026 * back ** .8; ring_ = V[(np.abs(V[:, 1] - 1.492) < .012) & (np.hypot(V[:, 0], V[:, 2] + .005) < .092)]; at = np.arctan2(ring_[:, 0], ring_[:, 2] + .005) % (2 * np.pi); far = np.hypot(ring_[:, 0], ring_[:, 2] + .005)
    # As wide as the neck in every direction, and a finger more.
    R = np.array([np.median(far[np.abs((at - q + np.pi) % (2 * np.pi) - np.pi) < .22]) if (np.abs((at - q + np.pi) % (2 * np.pi) - np.pi) < .22).any() else np.nan for q in a]); R = np.clip(np.where(np.isfinite(R), R, np.nanmedian(R)), .048, .074); R = np.convolve(np.r_[R[:3][::-1], R, R[-3:][::-1]], np.ones(7) / 7, 'valid') + .0045
    tip = np.exp(-((np.minimum(a, 2 * np.pi - a) - .42) / .30) ** 2); fall = .034 + .030 * tip; rows = []
    for r, y in ((-.0015, -.030), (0, -.012), (.0004, -.001), (.0030, .0018), (.0062, -.0010), (.0085, -.010)): rows.append(np.stack([np.sin(a) * (R + r), high + y, -.005 + np.cos(a) * (R + r)], 1))
    g = lambda q: slope(f, q, .004)
    for k in (.45, .75, 1., 1.02): w = R + .0085 + .030 * k + .012 * k * tip; p = np.stack([np.sin(a) * w, high - .010 - fall * k, -.005 + np.cos(a) * w], 1); rows.append(p)
    for i in range(5, 10):
        for _ in range(8): d, l = g(rows[i]); rows[i] = rows[i] + d / np.maximum(l, .3) * np.clip((.0062 if i < 9 else .0012) - f(rows[i]), -.012 if i > 6 else 0, .02)[:, None]
    v = np.concatenate(rows); k = np.arange(n - 1); t = np.concatenate([np.concatenate([np.stack([w * n + k, w * n + k + 1, w * n + n + k + 1], 1), np.stack([w * n + k, w * n + n + k + 1, w * n + n + k], 1)]) for w in range(len(rows) - 1)]); q = Mesh(v, t, None, m); out = q.v[n * 7:n * 8] - [0, 1.40, -.005]
    if (q.n[n * 7:n * 8] * out).sum(1).mean() < 0: q = Mesh(v, t[:, ::-1], None, m)
    # Both sides of the cloth can be seen where it stands open.
    return together([q, Mesh(q.v - q.n * .0012, q.t[:, ::-1], -q.n, m)])
def dense(path, n=21):
    p = np.asarray(path, float); a = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]); q = np.linspace(0, a[-1], n); return np.stack([np.interp(q, a, p[:, k]) for k in range(3)], 1)
def _front(f, y, x=0.0):
    z = np.linspace(.03, .34, 120); d = f(np.stack([0 * z + x, 0 * z + y, z], 1)); k = np.where(d < 0)[0]; return z[k[-1]] + .0015 if len(k) else .1
def strap(path, wide, thick, m, lean=(0, 0)):
    """A flat band along a line of points, standing upright or lying flat against the body."""
    p = np.asarray(path, float); d = np.gradient(p, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True); c = np.array([0, p[:, 1].mean() if lean[1] else 1.25, -.01]); o = p - c; o[:, 1] *= .2; o -= (o * d).sum(1)[:, None] * d; o /= np.linalg.norm(o, axis=1, keepdims=True); u = np.cross(d, o); a = u * wide / 2; b = o * thick / 2; tilt = o * lean[1] * wide / 2 * np.sign(u[:, 1:2] + 1e-9); q = np.stack([p - a - b - tilt * -1, p + a - b - tilt, p + a + b - tilt, p - a + b + tilt], 1); k = len(p); t = []
    for i in range(k - 1):
        for e in range(4): f = (e + 1) % 4; t += [[i * 4 + e, i * 4 + f, i * 4 + 4 + f], [i * 4 + e, i * 4 + 4 + f, i * 4 + 4 + e]]
    t += [[0, 1, 2], [0, 2, 3], [k * 4 - 4, k * 4 - 2, k * 4 - 3], [k * 4 - 4, k * 4 - 1, k * 4 - 2]]; g = Mesh(q.reshape(-1, 3), np.array(t), None, m); f = np.cross(g.v[g.t[:, 1]] - g.v[g.t[:, 0]], g.v[g.t[:, 2]] - g.v[g.t[:, 0]]); mid = g.v[g.t].mean(1); near = np.argmin(((mid[:, None] - p[None]) ** 2).sum(-1), 1); bad = (f * (mid - p[near])).sum(1) < 0; g.t[bad] = g.t[bad][:, ::-1]; return creased(Mesh(g.v, g.t, None, m), 40)
def slab(outline, thick, m):
    """A flat piece of cloth from its outline."""
    p = np.asarray(outline, float); n = np.cross(p[1] - p[0], p[2] - p[0]); n /= np.linalg.norm(n) + 1e-12; n = n if n[2] > 0 else -n; k = len(p); v = np.concatenate([p + n * thick, p - n * thick * .2]); t = []
    for i in range(1, k - 1): t += [[0, i, i + 1], [k, k + i + 1, k + i]]
    for i in range(k): j = (i + 1) % k; t += [[i, k + i, k + j], [i, k + j, j]]
    t = np.array(t); f = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); bad = (f * (v[t].mean(1) - v.mean(0))).sum(1) < 0; t[bad] = t[bad][:, ::-1]; return creased(Mesh(v, t, None, m), 40)
def legs(s):
    out = []; k = s.legs; a = s.leg; bare = k in ('shorts', 'skirt') or s.top in ('dress',)
    def leg(p, more, y0=9, y1=-9, straight=0.0):
        m = side(p); d = join(rod(m, (.086 * (.7 + .3 * s.w), .9, -.006), (.09, KNEE, .012), a * 1.03 + more, a * .7 + more + straight * .35), rod(m, (.09, KNEE, .012), (.091, .085, -.014), a * .72 + more + straight * .35, a * .5 + more + straight), .03); d = join(d, ball(m, (.09, .36, -.025), (a * .72 + more, .12, a * .74 + more)), .02); return np.maximum(d, np.maximum(p[..., 1] - y0, y1 - p[..., 1]))
    seat = lambda p, more: join(ball(p, (0, .955, -.006 + .015 * s.belly), (s.hip * 1.0 + more, .125, s.deep * (1.0 + .3 * s.belly) + more)), ball(side(p), (.074, .925, -.052), (.08 * (.5 + .5 * s.w) + more, .085, .073 * (.5 + .5 * s.w) + more)), .05)
    lo, hi = np.array([-.27 - .1 * s.belly, .02, -.24]), np.array([.27 + .1 * s.belly, 1.09, .26]); 
    if s.top == 'gown': return out
    if k in ('trousers', 'jeans', 'wide', 'high', 'leggings', 'shorts') and s.top != 'dress':
        more = {'leggings': -.002, 'wide': .014, 'jeans': .004}.get(k, .008); st = {'wide': .05, 'leggings': 0, 'jeans': .008}.get(k, .02); end = .47 if k == 'shorts' else .05
        f = lambda p: join(np.maximum(seat(p, more), p[..., 1] - (1.06 if k == 'high' else min(1.02, getattr(s, 'hem', 1) + .06))), leg(p, more + (.012 if k == 'shorts' else 0), 9, end, st) + (folds(side(p), KNEE - .02, .08, .003, .036, 0, s.seed) + folds(side(p), .13, .07, .0045, .03, 0, 1 + s.seed) if k != 'leggings' else 0) + folds(side(p), .87, .05, .003, .03, 1.2, .5), .045)
        g = grow(f, lo, hi, .0132, relax=2); g.m[:] = S['trousers']; out.append(('leg', thin(g, 3000)))
    if k == 'skirt' and s.top not in ('dress', 'gown'): g = grow(lambda p: np.maximum(join(np.maximum(seat(p, .008), .9 - p[..., 1]), np.hypot(p[..., 0] / 1.15, p[..., 2]) - (s.hip * .82 + .012 + .16 * np.clip(1.02 - p[..., 1], 0, 1)) - .012 * np.sin(np.arctan2(p[..., 0], p[..., 2]) * 14) * np.clip(1.0 - p[..., 1], 0, .5), .05), np.maximum(p[..., 1] - 1.04, .56 - p[..., 1])), (-.32, .5, -.3), (.32, 1.09, .3), .0128, relax=1); g.m[:] = S['trousers']; out.append(('skirt', thin(g, 2200)))
    if bare: g = grow(lambda p: leg(p, -.004, .8, .06), lo, hi, .0128, relax=1); g.m[:] = S['skin']; out.append(('leg', thin(g, 1500)))
    if s.top in ('shirt', 'uniform', 'tee', 'polo') and k in ('trousers', 'jeans', 'high', 'shorts') and s.top == 'uniform' or (k == 'high'): y = 1.0 if k != 'high' else 1.035; g = grow(lambda p: np.maximum(seat(p, .016), np.abs(p[..., 1] - y) - .018), (-.27 - .1 * s.belly, .95, -.24), (.27 + .1 * s.belly, 1.08, .27), .01, relax=1); g.m[:] = S['shoe']; out.append(('cloth', thin(g, 500))); out.append(('cloth', block(.036, .03, .006, 0, y, _front(lambda p: seat(p, .016), y) + .002, .002, S['metal'])))
    return out
def shoes(s):
    k = s.shoes; out = []; c = np.array([.091, 0, 0])
    def f(p):
        q = p - c; x, y, z = v3(q); toe = ball(q, (.002, .042, .085), (.044, .034 if k != 'sneaker' else .038, .075)); d = join(toe, ball(q, (0, .052, -.02), (.038, .05, .056)), .035); d = join(d, rod(q, (0, .05, -.022), (0, .11, -.014), .036, .034), .02)
        if k == 'boot': d = join(d, rod(q, (0, .06, -.02), (0, .24, -.012), .043, .049), .02)
        if k == 'heel': d = join(ball(q, (0, .035 + .0, .09), (.034, .02, .06)), rod(q, (0, .03, .08), (0, .078, -.03), .024, .026), .02); d = np.where((z < .07) & (y > .062 + .3 * np.maximum(-z, 0)), np.maximum(d, .004), d)
        if k == 'sandal': return np.minimum(np.maximum(np.abs(rod(q, (0, .035, .03), (0, .035, .09), .042)) - .004, np.abs(z - .06) - .014), np.maximum(np.abs(rod(q, (0, .07, -.02), (0, .072, -.018), .042)) - .004, np.abs(y - .078) - .008))
        return np.maximum(d, .012 - y)
    g = grow(f, (.02, -.005, -.11), (.16, .27 if k == 'boot' else .14, .18), .0068, relax=2); g.m[:] = S['shoe']; g = thin(g, 700); parts = [g]
    h = .024 if k in ('sneaker', 'boot') else .015
    o = Outline([(-.0, .163), (.032, .14), (.046, .085), (.036, .0), (.036, -.05), (.0, -.078), (-.034, -.05), (-.036, .0), (-.044, .085), (-.034, .14)], step=.004, pad=.05)
    sole = grow(lambda p: np.maximum(o(p[..., 0] - .091, p[..., 2]) + (0 if k != 'heel' else .012), np.abs(p[..., 1] - h / 2 - .001) - h / 2), (.03, -.006, -.1), (.16, .036, .19), .0062, relax=0); sole.m[:] = S['sole']; parts.append(creased(thin(sole, 420), 45))
    if k == 'heel': parts.append(lathe([(-.0, 0), (.0, .007), (.06, .013), (.062, 0)], 8, axis=1, m=S['shoe']).moved((.091, 0, -.05)))
    if k in ('sandal', 'heel'): foot = grow(lambda p: join(join(ball(p - c, (0, .036, .075), (.038, .02, .07)), ball(p - c, (0, .045, -.025), (.03, .032, .045)), .035), rod(p - c, (0, .05, -.02), (0, .13, -.014), .03, .033), .02), (.03, .0, -.09), (.15, .15, .17), .0068, relax=1); foot.m[:] = S['skin']; parts.append(thin(foot, 500))
    if k == 'sneaker': parts += [pipe([(.091 - .017, .088 - .012 * i, .025 + .016 * i), (.091, .094 - .012 * i, .032 + .016 * i), (.091 + .017, .088 - .012 * i, .025 + .016 * i)], .0024, 4, S['sole']) for i in range(4)]
    g = together(parts); return [(g, 1), (g.mirrored(), -1)]

# Things to carry ---------------------------------------------------------------------------------------------
def carried(s):
    """(part, limb): 'body' stays with the trunk, 'right' and 'left' go with an arm."""
    out = []; B = S['bag']; T = S['trim']; ax = s.ax; back = -s.deep - .03
    def made(f, lo, hi, n, h=.009, m=B): g = grow(f, lo, hi, h, relax=1); g.m[:] = m; return thin(g, n)
    for e in s.extra:
        if e == 'backpack':
            out.append((made(lambda p: join(box(p, (0, 1.24, back - .06), (.135, .2, .07), .055), box(p, (0, 1.15, back - .13), (.1, .085, .025), .02), .012), (-.17, 1.0, back - .19), (.17, 1.48, back + .04), 1100), 'body'))
            for x in (-1, 1): out.append((strap(onto(s, dense([(x * .085, 1.36, -s.deep - .02), (x * .09, 1.475, -.02), (x * .095, 1.42, .075), (x * .1, 1.28, s.deep + .035), (x * .125, 1.14, .05), (x * .11, 1.06, -s.deep * .8)]), more_of(s) + .008), .042, .008, T), 'body'))
        if e in ('satchel', 'camera'):
            y, z, w = (1.0, .02, .0) if e == 'satchel' else (1.18, s.deep + .06, 0); a = np.linspace(0, 1, 15); front = np.stack([-.09 + (s.hip + .12) * a if e == 'satchel' else .075 * np.cos(np.pi * a), 1.47 - (.42 * a if e == 'satchel' else .27 * np.sin(np.pi * a)), (s.deep + .045) * np.sin(np.pi * np.clip(a * .9 + .1, 0, 1)) ** .5 if e == 'satchel' else .03 + (s.deep + .03) * np.sin(np.pi * a) ** .6], 1); front = onto(s, front, more_of(s) + .005); out.append((strap(front, .022, .005, T), 'body'))
            if e == 'satchel': out += [(strap(onto(s, front * [1, 1, -1], more_of(s) + .005), .022, .005, T), 'body'), (made(lambda p: box(p, (s.hip + .055, .93, 0), (.04, .1, .14), .025), (s.hip - .01, .8, -.17), (s.hip + .12, 1.06, .17), 420), 'body')]
            else: out += [(block(.13, .085, .05, 0, y + .01, z + .02, .01, S['pupil']), 'body'), (lathe([(0, .034), (.05, .034), (.055, .028), (.055, 0)], 18, axis=2, m=S['pupil']).moved((0, y + .008, z + .04)), 'body')]
        if e == 'tote': out += [(made(lambda p: box(p, (-ax - .035, .62, .03), (.03, .15, .16), .02), (-ax - .09, .43, -.16), (-ax + .02, .8, .22), 420), 'right'), (pipe([(-ax - .035, .76, -.05), (-ax - .02, .83, .0), (-ax - .02, .83, .06), (-ax - .035, .76, .11)], .005, 5, B), 'right')]
        if e == 'briefcase': out += [(block(.075, .29, .4, -ax - .015, .62, .035, .012, B), 'right'), (pipe([(-ax - .015, .765, -.03), (-ax - .015, .79, -.02), (-ax - .015, .79, .09), (-ax - .015, .765, .1)], .008, 6, T), 'right')]
        if e == 'cane': out += [(pipe([(ax + .012, .775, .13), (ax + .01, .80, .09), (ax + .008, .795, .04), (ax + .01, .4, .045), (ax + .012, .02, .05)], .011, 8, B), 'left')]
        if e == 'guitar': o = Outline([(0, .22), (.12, .16), (.1, .02), (.15, -.12), (0, -.24), (-.15, -.12), (-.1, .02), (-.12, .16)], step=.008, pad=.1); g = made(lambda p: np.maximum(o(p[..., 0], p[..., 1]), np.abs(p[..., 2]) - .05), (-.2, -.28, -.08), (.2, .27, .08), 900, .011); out += [(t.turned(.42, 2).moved((.02, 1.12, back - .075)), 'body') for t in (g, block(.055, .5, .035, 0, .46, 0, .01, T), block(.08, .15, .03, 0, .77, 0, .01, B))]
        if e == 'apron': g = made(lambda p: np.maximum(np.minimum(trunk(s, p, more_of(s) + .008), np.maximum(np.hypot(p[..., 0] / 1.1, p[..., 2] - .0) - (s.hip * .95 + more_of(s) + .028 + (.23 if s.top == 'dress' else .06) * np.clip(1 - p[..., 1], 0, 1)), p[..., 1] - 1.0)), np.maximum(np.maximum(.6 - p[..., 1], p[..., 1] - 1.32), np.maximum(np.abs(p[..., 0]) - .105 - .28 * np.clip(1.2 - p[..., 1], 0, .3), .035 - p[..., 2]))), (-.25, .58, 0), (.25, 1.35, .34), 1100, .0125); out.append((g, 'body')); out.append((strap(onto(s, dense([(-.085, 1.30, s.deep + .015), (-.080, 1.42, .06), (-.072, 1.475, -.01), (-.045, 1.47, -.070), (0, 1.465, -.085), (.045, 1.47, -.070), (.072, 1.475, -.01), (.080, 1.42, .06), (.085, 1.30, s.deep + .015)], 33), more_of(s) + .009), .020, .004, B), 'body'))
        if e == 'tie': z = lambda y: _front(lambda p: trunk(s, p, .006), y) + .006; out.append((slab([(-.012, 1.455, .085), (.012, 1.455, .085), (.016, 1.40, z(1.4)), (.032, 1.08, z(1.08)), (0, 1.03, z(1.05)), (-.032, 1.08, z(1.08)), (-.016, 1.40, z(1.4))], .006, T), 'body'))
        if e == 'necklace': a = np.linspace(-1.7, 1.7, 31); out.append((pipe(onto(s, np.stack([np.sin(a) * .068, 1.475 - .075 * np.cos(a * .92) ** 2, .0 + np.cos(a) * .09], 1), .0035), .0028, 6, S['metal']), 'body'))
        if e == 'neckscarf': g = made(lambda p: join(ring(p, (0, 1.485, .004), .072, .026, 1), box(turned(p, (.045, 1.36, s.deep + .015), .1, 2), (0, 0, 0), (.035, .11, .012), .01), .02) + .003 * np.sin(p[..., 1] * 210 + np.arctan2(p[..., 0], p[..., 2]) * 4) * ease(1.42, 1.46, p[..., 1]) + .0014 * np.sin(p[..., 0] * 330) * ease(1.45, 1.41, p[..., 1]), (-.13, 1.22, -.11), (.13, 1.54, .2), 1400, .0075); g.m[:] = T; out.append((g, 'body'))
        if e == 'toolbelt': out += [(made(lambda p: np.minimum(box(p, (x * (s.hip + .03), .9, .02), (.035, .075, .07), .02), rod(p, (x * (s.hip + .035), .9, .03), (x * (s.hip + .03), 1.03, .035), .01)), (x * (s.hip + .03) - .06, .8, -.08), (x * (s.hip + .03) + .06, 1.06, .12), 400, .009), 'body') for x in (-1, 1)]
        if e == 'book': out.append((block(.03, .2, .15, -ax + .002, .78, .07, .004, B), 'right'))
        if e == 'phone': out.append((block(.012, .145, .072, -ax + .0, .775, .06, .003, S['pupil']), 'right'))
        if e == 'cup': out.append((lathe([(0, 0), (0, .03), (.1, .04), (.104, .041), (.104, 0)], 16, axis=1, m=S['sole']).moved((-ax + .005, .74, .1)), 'right'))
        if e == 'board': out.append((made(lambda p: np.maximum(np.maximum(np.abs(p[..., 0] + ax + .045) - .008, np.hypot(np.maximum(np.abs(p[..., 1] - .72) - .3, 0), p[..., 2] - .03) - .1), -9), (-ax - .09, .29, -.1), (-ax, 1.15, .16), 420, .011), 'right'))
        if e == 'flowers':
            r = np.random.default_rng(3); out.append((lathe([(0, 0), (0, .012), (.2, .06), (.2, 0)], 12, axis=1, m=S['shirt']).turned(.5, 0).moved((-ax, .74, .07)), 'right'))
            for _ in range(16): d = r.normal(size=3) * [.05, .03, .05]; out.append((lathe([(-.02, 0), (0, .024), (.014, .018), (.02, 0)], 8, axis=1, m=T).moved(np.array([-ax, .93, .19]) + d), 'right'))
        if e == 'watch': out.append((lathe([(-.012, .036), (.012, .036)], 14, axis=1, m=S['metal']).moved((ax + .014, .905, .026)), 'left'))
        if e == 'gloves': pass
    return out
def more_of(s): return {'shirt': .007, 'tee': .006, 'polo': .006, 'uniform': .009, 'dress': .003, 'gown': .004, 'tank': .002, 'overall': .015}.get(s.top, .024)

# All together --------------------------------------------------------------------------------------------------
def figure(**spec):
    """The whole person as (mesh, limbs per point)."""
    s = Who(**spec); parts = []
    def put(m, how):
        far = hasattr(m, 'far'); m = m if hasattr(m, 'near') or hasattr(m, 'h') else weld(m); n = len(m.v); x, y, z = m.v.T; l = np.zeros((n, 4)); sg = np.sign(x) + (x == 0)
        if how == 'arm' or how in ('left', 'right'): q = sg if how == 'arm' else (1 if how == 'left' else -1) * np.ones(n); l = np.stack([0 * y + SHOULDER, 0 * y + ELBOW, q * 2, np.where(y > 1.36, ease(1.46, 1.36, y), 1)], 1)
        elif how in ('leg', 'skirt'): l = np.stack([0 * y + HIP, 0 * y + KNEE, sg, ease(1.0, .8, y) * (.55 if how == 'skirt' else 1) * ease(.0, .035, np.abs(x) + (y < .8) * (how != 'skirt'))], 1)
        elif how == 'cloth': skirt = y < .93; l[skirt] = np.stack([0 * y + HIP, 0 * y + KNEE, sg, ease(.93, .66, y) * .55 * ease(0, .1, np.abs(x))], 1)[skirt]
        elif how == 'head': l[:, 3] = (round(min(1, s.old) * 15) * 16 + round({'stubble': 15, None: 3}.get(s.beard, 9) if s.man else 0)) / 255
        if far: m.far = True
        parts.append((m, l))
    for m in head(s): put(m, 'head')
    for m in (hair(s) if s.hat not in ('scarf',) else []) + beard(s) + hat(s) + glasses(s): put(under_hat(s, m), 'head')
    for how, m in clothes(s) + legs(s): put(m, how)
    for m, x in hands(s):
        if 'gloves' in s.extra: m.m[:] = S['bag']
        put(m, 'left' if x > 0 else 'right')
    for m, x in shoes(s): put(m, 'leg')
    for m, how in carried(s): put(m, 'head' if how == 'body' else how)
    return s, parts
def under_hat(s, m):
    """Hair does not grow through a hat."""
    if s.hat in (None, 'phones', 'band') or (m.m != S['hair']).any() or s.beard and m.v[:, 1].max() < 1.68: return m
    line = 1.705; c = np.array([0, 1.688, -.014]); d = m.v - c; r = np.linalg.norm(d / [.0865, .080, .107], axis=1); k = np.where((m.v[:, 1] > line - .02) & (r > 1), 1 / r, 1); f = ease(line - .02, line + .005, m.v[:, 1]); m.v = c + d * (1 + (k - 1) * f)[:, None]; return m if not hasattr(m, 'near') or m.h[0, 3] == 0 else shorn(m, line + .012)
def shorn(m, y):
    """Strands that would lie wholly under the hat are left out."""
    q = m.only((m.v[m.t, 1] < y).any(1)); used = np.unique(m.t[(m.v[m.t, 1] < y).any(1)]); q.h = m.h[used]; q.near = True; return q
def finish(parts, target=None, close=False):
    """One mesh with its limbs and its places on the sheet of strands, at most `target` triangles, shared out by size.
    close: with strands, lashes and teeth; the head and they keep all their triangles, `target` is for the rest."""
    parts = [(m, l) for m, l in parts if not hasattr(m, 'far' if close else 'near')]
    if target:
        rest = [m for m, _ in parts if not (close and hasattr(m, 'near'))]; total = sum(len(m.t) for m in rest); small = []
        for m, l in parts:
            if not any(m is q for q in rest): small.append((m, l)); continue
            want = max(12, int(len(m.t) * target / total)); q = thin(m, want) if len(m.t) > want else m
            from scipy.spatial import cKDTree
            i = cKDTree(m.v).query(q.v)[1]; small.append((q, l[i]))
            if hasattr(m, 'h') and q is not m: q.h = m.h[i]
        parts = small
    out = together([m for m, _ in parts]); out.h = np.concatenate([getattr(m, 'h', np.zeros((len(m.v), 4), np.uint8)) for m, _ in parts]); return out, np.concatenate([l for _, l in parts])
