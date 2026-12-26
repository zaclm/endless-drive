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
# What a part is made of; the game gives each person their own colours. The order is the same in src/game/personModel.ts.
STUFF = ['own', 'coat', 'trousers', 'skin', 'hair', 'shoe', 'bag', 'shirt', 'eye', 'lip', 'iris', 'pupil', 'hat', 'metal', 'lens', 'sole', 'brow', 'trim']
S = {n: k for k, n in enumerate(STUFF)}
HIP, KNEE, SHOULDER, ELBOW = .93, .5, 1.43, 1.12
DEFAULT = dict(sex='m', w=1.0, belly=0.0, old=0.0, seed=1, hair='short', beard=None, hat=None, glasses=None, top='jacket', legs='trousers', shoes='shoe', extra=())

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

# Head ---------------------------------------------------------------------------------------------------
EYE = np.array([.0315, 1.654, .0745])
def skull(p, s):
    m = side(p); j = s.j; man = s.man; fat = max(0, s.w - 1) + .5 * s.belly
    d = join(ball(p, (0, 1.692, -.012), (.0735, .083, .094)), ball(p, (0, 1.64, .024), (.061 + .003 * j[0] + .008 * fat, .078, .066)), .035)
    jaw = (.053 if man else .046) + .004 * j[1] + .012 * fat
    d = join(d, ball(p, (0, 1.588, .028), (jaw, .042, .056)), .03); d = join(d, ball(p, (0, 1.557 - .004 * j[2], .066 + .003 * j[3]), (.022 if man else .016, .016, .018)), .022)
    d = join(d, ball(m, (.045, 1.632 + .003 * j[4], .057), (.02 + .006 * fat, .017 + .006 * fat, .021)), .024)
    d = join(d, rod(m, (.014, 1.673, .087), (.05, 1.677, .066), .0085 if man else .0055, .006), .014)
    d = carve(d, ball(m, EYE + [0, 0, .021], (.0205, .0115, .0165)), .014)
    if s.old: d = carve(d, rod(m, (.017, 1.613, .1), (.031, 1.578, .078), .0025 * s.old, .002), .011); d = carve(d, rod(m, (.02, 1.637, .089), (.042, 1.634, .08), .002 * s.old, .002), .008); d = d + .0009 * s.old * np.sin((v3(p)[1] - 1.7) * 900) * bump(v3(p)[1] - 1.71, .016) * (p[..., 2] > .05)
    # Nose, lips, ears, neck.
    long = .1055 + .0045 * j[5] + (.002 if man else -.002); wide = .0098 + .002 * j[6] + (.0012 if man else 0)
    d = join(d, rod(p, (0, 1.667, .087), (0, 1.6265, long - .004), .0062, .0082), .014); d = join(d, ball(p, (0, 1.6205 + .002 * j[7], long), (wide, .0095, .0105)), .009); d = join(d, ball(m, (.0112 + .002 * j[6], 1.6175, .0955), (.0066, .0066, .0095)), .006); d = carve(d, ball(m, (.006, 1.609, .103), (.0032, .004, .0052)), .003)
    d = join(d, ball(p, (0, 1.586, .078), (.026, .019, .02)), .02); full = (.0052 if man else .0068) + .0012 * j[8]
    lip = join(ball(p, (0, 1.5915, .0945), (.0215, full * .85, .009)), ball(p, (0, 1.581, .0925), (.018, full, .0095)), .002)
    d = join(d, lip, .003); d = carve(d, np.maximum(np.abs(v3(p)[1] - 1.5865 - 6 * p[..., 0] ** 2 * (.6 + .5 * j[9])) - .0002, np.maximum(np.abs(p[..., 0]) - .0185, .0965 - p[..., 2])), .004)
    ear = carve(join(ball(turned(m, (.0765, 1.642, -.008), -.25, 0), (0, 0, 0), (.0085, .031, .0185)), ball(m, (.075, 1.615, .0), (.007, .011, .009)), .008), ball(m, (.0845, 1.644, -.005), (.006, .019, .0105)), .004)
    d = join(d, ear, .007); neck = (.0495 if man else .0385) * (.7 + .3 * s.w) + .008 * fat
    d = join(d, rod(p, (0, 1.40, -.022), (0, 1.585, -.016), neck * 1.08, neck), .026); d = join(d, rod(m, (.012, 1.44, .03), (.05, 1.6, -.022), .011, .013), .02)
    # Lids: a thin shell round the eyeball with an almond opening.
    e = m - EYE; shell = np.linalg.norm(e, axis=-1) - .0148; almond = np.maximum(np.abs(e[..., 1] - .0008 - .14 * e[..., 0]) - (.0054 if not man else .0047) * (1 - .25 * s.old) * np.sqrt(np.clip(1 - (e[..., 0] / .0142) ** 2, 0, 1)), -e[..., 2])
    return join(d, carve(shell, np.maximum(almond, -.02), .001), .004), lip
def head(s):
    m = grow(lambda p: skull(p, s)[0], (-.1, 1.4, -.12), (.1, 1.785, .135), .0046, relax=2)
    lips = lambda v: np.maximum(skull(v, s)[1] - .0008, np.maximum(np.abs(v[:, 1] - 1.5865) - .0095, .083 - v[:, 2])); m = thin(m, 5200); m.m[:] = S['skin']; m = cut(m, lips, S['lip'])
    out = [m]; a = np.linspace(np.pi, 0, 13)
    for x in (-1, 1):
        c = EYE * [x, 1, 1]; r = .0128; t = np.array([0, .16, .34, .5, .72, 1.05, 1.45]); g = lathe(np.stack([np.cos(t[::-1]) * r, np.sin(t[::-1]) * r], 1), 14, axis=2)
        if (g.n[:, 2] * (g.v[:, 2])).sum() < 0: g = Mesh(g.v, g.t[:, ::-1], -g.n)
        mid = np.arccos(np.clip(g.v[g.t].mean(1)[:, 2] / r, -1, 1)); g.m = np.where(mid < .2, S['pupil'], np.where(mid < .47, S['iris'], S['eye'])); g.n = g.v / r; out.append(g.moved(c))
        # Lashes and brows.
        q = np.linspace(-1, 1, 9); lash = np.stack([q * .0138, .0061 * np.sqrt(1 - q * q * .96) + .14 * q * .0138 * x * x, np.sqrt(np.maximum(.0152 ** 2 - (q * .0138) ** 2 - .00004, 0))], 1) * [x, 1, 1] + c; out.append(pipe(lash, .0009 if s.man else .0015, 4, S['pupil']))
        k = np.linspace(0, 1, 9); thick = (.0042 if s.man else .0026) * (.75 + .5 * np.abs(s.j[10])); y = 1.6735 + .0065 * np.sin(k * 2.2) - .003 * k + .002 * s.j[11]; b = np.stack([.0125 + .037 * k, y, 0 * k + .1], 1)
        for _ in range(30): b[:, 2] -= np.clip(skull(b, s)[0], -.004, .004)
        b = pipe((b + [0, 0, .0004]) * [x, 1, 1], thick * np.sin(np.pi * (.12 + .8 * k)) ** .6, 6, S['brow']); out.append(b)
    return out

# Hair ---------------------------------------------------------------------------------------------------
def hair(s):
    """Hair as a shape with combed grooves. The skull below shows where it ends."""
    kind = s.hair; out = []
    if kind == 'none': return out
    top = {'crop': .004, 'short': .0115, 'side': .015, 'slick': .010, 'long': .013, 'bob': .014, 'bun': .010, 'pony': .010, 'curly': .024, 'afro': .055, 'braids': .009, 'wavy': .017, 'bald': .004, 'quiff': .014, 'locks': .012, 'mohawk': .004}[kind]
    high = 1.7165 + .004 * s.j[12] + (.012 * s.old if s.man else 0) + (.006 if kind in ('slick', 'quiff') else 0)
    def comb(p, n=24, deep=.0022):
        x, y, z = v3(p); a = np.arctan2(x, y - 1.66) if kind in ('slick', 'bun', 'pony', 'quiff', 'braids') else np.arctan2(x, z + .02); return deep * (np.sin(a * n + 3 * np.sin(y * 60)) + .5 * np.sin(a * n * 2.3 + z * 90))
    def f(p):
        m = side(p); x, y, z = v3(p); d = ball(p, (0, 1.692, -.014), (.0745 + top, .085 + top, .0965 + top))
        # The edge: over the forehead, in front of the ears, down to the nape.
        ears = 1.655 if s.man else 1.63; low = np.where(z > .0, high - np.clip((X := m[..., 0]) - .043, 0, 1) * (2.2 if s.man else 3.2) * ease(.09, .02, z), np.where(z > -.035, ears, ears - (.055 if s.man else .075) * ease(-.03, -.075, z))) + .0022 * np.sin(x * 330 + 1) + .0016 * np.sin(x * 710 + z * 300)
        edge = low - y
        if kind == 'bald': edge = np.maximum(edge, y - 1.695 + .3 * np.maximum(z, 0) - .12 * np.maximum(-z - .06, 0)); edge = np.maximum(edge, z - .03)
        if kind == 'mohawk': return join(np.maximum(d, edge), np.maximum(np.maximum(ball(p, (0, 1.735, -.02), (.017, .06, .1)), 1.69 - y), 0 * y - 9) + comb(p, 30), .006)
        if kind == 'side': d = join(d, ball(p, (.018, 1.762, .03), (.055, .02, .06)), .025)
        if kind == 'quiff': d = join(d, ball(p, (0, 1.768, .058), (.045, .024, .035)), .03)
        if kind == 'curly': d = d + .006 * (np.sin(x * 210) * np.sin(y * 190 + 1) + np.sin(z * 200 + 2) * np.sin(x * 140 + y * 120))
        elif kind == 'afro': d = ball(p, (0, 1.715, -.022), (.128, .118, .125)) + .003 * (np.sin(x * 330) * np.sin(y * 310) + np.sin(z * 320) * np.sin(x * 260 + y * 200)); edge = np.minimum(edge, 9) - .004
        d = np.maximum(d + (comb(p) if kind not in ('curly', 'afro', 'crop', 'bald') else 0), edge)
        fall = None
        if kind in ('long', 'wavy'): fall = np.maximum(join(ball(p, (0, 1.53, -.055), (.098, .2, .052)), ball(m, (.074, 1.56, -.01), (.026, .14, .036)), .03), y - 1.74) + comb(p, 26, .0034) + (.006 * np.sin(y * 85 + 3 * x) if kind == 'wavy' else 0)
        if kind == 'bob': fall = np.maximum(join(ball(p, (0, 1.63, -.04), (.094, .1, .07)), ball(m, (.079, 1.615, .005), (.02, .068, .045)), .02), 1.562 - y) + comb(p, 28, .003)
        if kind == 'bun': fall = ball(p, (0, 1.742, -.108), (.04, .038, .036)) + .002 * np.sin(np.arctan2(x, y - 1.742) * 9 + z * 160)
        if kind == 'pony': fall = join(ball(p, (0, 1.72, -.108), (.022, .022, .02)), rod(p, (0, 1.715, -.12), (0, 1.52, -.145), .026, .010), .015) + comb(p, 30, .002)
        if kind == 'locks': a = np.arctan2(x, z + .02); fall = np.maximum(np.hypot(np.hypot(x, z + .02) - .088, .03 * np.sin(a * 12)) - .017, np.maximum(y - 1.7, 1.47 + .03 * np.sin(a * 5) - y)); fall = np.where(z > .035, 1, fall) + .0025 * np.sin(y * 300 + a * 12)
        return d if fall is None else join(d, fall, .012)
    big = kind in ('long', 'wavy', 'locks', 'pony'); g = grow(f, (-.16, 1.3 if big else 1.52, -.19), (.16, 1.85, .125), .0062, relax=1); g.m[:] = S['hair']; out.append(thin(g, 3000 if big or kind in ('afro', 'curly') else 2200))
    if kind == 'braids':
        for x in (-1, 1): q = np.linspace(0, 1, 26); out.append(pipe(np.stack([x * (.062 + .035 * q), 1.62 - .27 * q, -.045 + .06 * q], 1), .0125 + .0035 * np.abs(np.sin(q * 26)) - .006 * q, 8, S['hair']))
    return out
def beard(s):
    if not s.beard: return []
    kind = s.beard; thick = {'stubble': .0012, 'short': .0048, 'full': .0125, 'moustache': .005, 'goatee': .007}[kind]
    def f(p):
        x, y, z = v3(p); X = np.abs(x); base = skull(p, s)[0]; cheek = 1.574 + np.clip(X - .03, 0, 1) * 1.15 + ease(.063, .069, X) * .05; d = base - (thick if kind == 'moustache' else thick * ease(.002, -.016, y - cheek) * ease(-.012, .02, z) * ease(1.508 if kind == 'full' else 1.53, 1.55, y)) - .0012 * np.sin(x * 420 + y * 160) * (kind != 'stubble')
        if kind == 'full': d = join(d, ball(p, (0, 1.546, .066), (.031, .036, .028)), .025)
        mouth = np.hypot(x / .025, (y - 1.5865) / .0105) - 1; edge = np.maximum(np.maximum(y - cheek, 1.532 - (.03 if kind == 'full' else 0) - y), -.012 - z); up = np.maximum(np.maximum(np.abs(y - 1.6015) - .0065, X - .028), .07 - z)
        if kind == 'moustache': edge = up
        elif kind == 'goatee': edge = np.minimum(np.maximum(edge, X - .024), up)
        else: edge = np.minimum(edge, up)
        return np.maximum(np.maximum(np.maximum(d, edge), -mouth * .01), -(skull(p, s)[0] + .004))
    if kind == 'stubble': return []
    g = grow(f, (-.09, 1.49, -.02), (.09, 1.69, .135), .0042, relax=1); g = g.only(skull(g.v[g.t].mean(1), s)[0] > .0004); g.m[:] = S['hair']; return [thin(g, 1100)]

# Hats and glasses ------------------------------------------------------------------------------------------
def hat(s):
    k = s.hat; H = S['hat']; T = S['trim']
    if not k: return []
    def made(f, lo, hi, n=900, m=H, h=.0065): g = grow(f, lo, hi, h, relax=2); g.m[:] = m; return thin(g, n)
    if k in ('cap', 'capback'):
        z = 1 if k == 'cap' else -1; dome = lambda p: np.maximum(ball(p, (0, 1.70, -.012), (.0915, .094, .112)), 1.697 - .1 * p[..., 2] - p[..., 1]); brim = lambda p: np.maximum(np.maximum(np.hypot(p[..., 0] / 1.05, p[..., 2] - z * .105) - .076, np.abs(p[..., 1] - 1.706 + 6 * p[..., 0] ** 2 + .12 * (z * p[..., 2] - .1)) - .003), .06 - z * p[..., 2])
        return [made(lambda p: join(dome(p), brim(p), .004), (-.11, 1.66, -.2), (.11, 1.82, .2), 1300), made(lambda p: ball(p, (0, 1.795, -.012), (.007, .005, .007)), (-.02, 1.78, -.03), (.02, 1.81, .01), 40, T, .004)]
    if k == 'beanie': return [made(lambda p: np.maximum(ball(p, (0, 1.705, -.016), (.094, .108, .115)) + .0016 * np.sin(np.arctan2(p[..., 0], p[..., 2]) * 44), 1.682 - .12 * p[..., 2] - p[..., 1]), (-.12, 1.64, -.15), (.12, 1.84, .12), 1400), made(lambda p: np.maximum(ball(p, (0, 1.70, -.016), (.0985, .11, .119)), np.abs(p[..., 1] - 1.703 + .12 * p[..., 2]) - .02), (-.12, 1.64, -.15), (.12, 1.76, .12), 900)]
    if k in ('sunhat', 'fedora', 'cowboy', 'straw'):
        R = {'sunhat': .2, 'fedora': .148, 'cowboy': .185, 'straw': .165}[k]; bend = {'sunhat': -.25, 'fedora': .15, 'cowboy': 2.4, 'straw': .0}[k]; tall = {'sunhat': .09, 'fedora': .115, 'cowboy': .125, 'straw': .1}[k]
        def crown(p): x, y, z = v3(p); c = np.maximum(ball(p, (0, 1.70, -.014), (.092, tall + .02, .114)), 1.70 - y); return carve(c, ball(p, (0, 1.83, .0), (.018, .03, .09)), .03) if k in ('fedora', 'cowboy') else c
        def brim(p): x, y, z = v3(p); r = np.hypot(x * 1.08, z + .012); return np.maximum(np.maximum(r - R, np.abs(y - 1.704 - bend * (x ** 2 if k == 'cowboy' else np.maximum(r - .09, 0) ** 1.0 * .35)) - .0035), .08 - r)
        return [made(lambda p: join(crown(p), brim(p), .01), (-.24, 1.66, -.24), (.24, 1.85, .22), 1700, h=.0075), made(lambda p: np.maximum(np.abs(ball(p, (0, 1.70, -.014), (.0935, tall + .022, .1155))) - .0015, np.abs(p[..., 1] - 1.722) - .013), (-.12, 1.7, -.15), (.12, 1.75, .12), 400, T)]
    if k == 'scarf':
        def f(p): x, y, z = v3(p); m = side(p); d = join(ball(p, (0, 1.695, -.016), (.0885, .098, .112)), ball(p, (0, 1.56, -.012), (.085, .12, .085)), .05); d = join(d, ball(p, (0, 1.44, .0), (.16, .07, .115)), .05); return carve(d, ball(p, (0, 1.635, .105), (.054, .079, .062)), .012) + .0018 * np.sin((y + .5 * np.abs(x) + .35 * z) * 170)
        return [made(f, (-.19, 1.36, -.15), (.19, 1.82, .14), 2600)]
    if k == 'band': return [made(lambda p: np.maximum(np.abs(ball(p, (0, 1.692, -.014), (.092, .104, .113))) - .003, np.abs(p[..., 1] - 1.735 + .35 * p[..., 2]) - .013), (-.12, 1.64, -.15), (.12, 1.84, .13), 700)]
    if k == 'phones': a = np.linspace(-1.75, 1.75, 23); return [pipe(np.stack([np.sin(a) * .094, 1.665 + np.cos(a) * .125, 0 * a - .01], 1), .0065, 7, H)] + [made(lambda p, x=x: drum(p, (x * .091, 1.64, -.006), .033, .014, 0, .008), (x * .091 - .03, 1.6, -.05), (x * .091 + .03, 1.68, .04), 260, H, .005) for x in (-1, 1)]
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
    def whole(p):
        x, y, z = v3(p); d = trunk(s, p, more)
        if hem < .85: out_ = np.clip(1.0 - y, 0, .9); flare = {'coat': .09, 'dress': .19, 'gown': .2, 'raincoat': .12}.get(top, .05); r = np.hypot(x / 1.18, z + .004) - (s.hip * .84 + more + flare * out_ + (.006 * np.sin(np.arctan2(x, z) * (9 if top in ('dress', 'gown') else 5)) * out_ * 3 if top in ('dress', 'gown', 'coat') else 0)); d = join(d, np.maximum(r, y - 1.03), .06)
        else: d = join(d, np.maximum(ball(p, (0, .96, .02 * s.belly), (s.hip * 1.05 + more, .16, s.deep * (1.08 + .35 * s.belly) + more)), y - 1.02), .04)
        d = d + folds(p, 1.02, .07, .0026 if top not in ('blazer', 'dress') else .0012, .04, .3, s.seed)
        if sleeve is not None: d = np.maximum(join(d, ball(side(p), (s.wide * .93, 1.392, -.012), (s.arm * .98 + more, .044 + more, .044 + more)), .03), X(p) - s.wide * 1.02 - s.arm * .55 - more * .5)
        else: d = np.maximum(d, X(p) - s.wide * (.93 if top == 'vest' else .8) - (y < 1.3) * .2 * (1.3 - y) - .0)
        # Over a skirt the hem stands clear of it all the way round.
        if s.legs == 'skirt' and top in OPEN: d = d - .024 * ease(1.12, 1.0, y)
        d = np.maximum(d, hem - y); cutneck = np.hypot(x / 1.05, (z - .012) * (1 if top not in ('dress', 'gown', 'tank') else .8)) - neck - np.maximum(y - 1.49, 0) * .2 
        return carve(d, np.maximum(cutneck, 1.40 - y), .006)
    def opened(p):
        x, y, z = v3(p); d = whole(p)
        if top in OPEN: v = np.maximum(X(p) - .016 - np.maximum(y - (1.13 if top != 'coat' else 1.2), 0) * .27 - (.05 * np.maximum(1.0 - y, 0) + (.012 if top in ('jacket', 'cardigan') else 0)), .02 - z); d = carve(d, v, .004)
        return d
    g = grow(opened, lo, hi, .0128, relax=2); g = thin(g, 4200); g.m[:] = S['coat']; out.append(('cloth', g))
    # Sleeves are pieces of their own, as on a real jacket, so they swing without pulling at the rest.
    if sleeve is not None: g = grow(lambda p: limb_arm(s, p, more * .75 + (.007 if sleeve > 1 else 0) + .0055 * ease(1.24, 1.36, p[..., 1]), 9, sleeve) + folds(side(p), ELBOW, .07, .0034, .03, 0, 1.3) + folds(side(p), .93, .035, .003, .022, 0, .4), lo, hi, .0125, relax=2); g.m[:] = S['coat']; out.append(('arm', thin(g, 1700)))
    if top in OPEN or top == 'vest':
        inner = lambda p: carve(np.maximum(trunk(s, p, .004), np.maximum(.95 - p[..., 1], X(p) - s.wide * .75)), np.maximum(np.hypot(p[..., 0], p[..., 2] - .01) - .058, 1.41 - p[..., 1]), .005); g = grow(inner, (-.24, .93, -.2), (.24, 1.5, .3), .0135, relax=2); g.m[:] = S['shirt']; out.append(('cloth', thin(g, 900)))
        if top == 'vest': g = grow(lambda p: limb_arm(s, p, .009, 9, .895) + folds(side(p), ELBOW, .07, .003, .03, 0, 1.3), lo, hi, .0128, relax=1); g.m[:] = S['shirt']; out.append(('arm', thin(g, 1100)))
    # Collars, hoods, belts, pockets, buttons.
    C = S['shirt'] if top in ('blazer', 'vest') else S['coat']
    if top in ('shirt', 'polo', 'uniform', 'blazer', 'vest'):
        a = np.linspace(.35, 2 * np.pi - .35, 21); o = np.pi / 2; lift = .012 * np.cos(a); p = np.stack([np.cos(a + o) * .0655, 1.487 + lift * .6 - .012 * (np.abs(a - np.pi) > 2.4), np.sin(a + o) * .066 + .004], 1); out.append(('cloth', strap(p, .03, .006, C, (0, .35))))
        for x in (-1, 1): out.append(('cloth', slab([(x * .012, 1.468, .078), (x * .05, 1.492, .05), (x * .062, 1.455, .072), (x * .034, 1.425, .098)], .005, C)))
        if top != 'blazer':
            for y in np.arange(1.40, max(hem + .03, .99), -.075): z = _front(whole, y); out.append(('cloth', lathe([(0, .0055), (.003, .005), (.0032, 0)], 8, axis=2, m=S['trim']).moved((0, y, z))))
    if top == 'blazer':
        for x in (-1, 1): out.append(('cloth', slab([(x * .045, 1.47, .055), (x * .1, 1.36, .108 + s.deep - .118), (x * .075, 1.335, .118 + s.deep - .118), (x * .018, 1.14, .128 + s.deep - .118 + .05 * s.belly), (x * .012, 1.16, .13 + s.deep - .118 + .05 * s.belly)], .006, S['coat'])))
    if top in ('hoodie', 'raincoat'):
        g = grow(lambda p: join(np.maximum(ball(p, (0, 1.462, -.075), (.115, .07, .07)), -ball(p, (0, 1.50, -.05), (.07, .06, .055))), ring(p, (0, 1.472, -.005), .076, .02, 1), .03) + .002 * np.sin(p[..., 1] * 120 + p[..., 0] * 40), (-.15, 1.36, -.17), (.15, 1.56, .11), .009, relax=1); g.m[:] = S['coat']; out.append(('cloth', thin(g, 1100)))
        if top == 'hoodie':
            for x in (-1, 1): z = _front(whole, 1.38); out.append(('cloth', pipe([(x * .03, 1.465, .083), (x * .034, 1.42, z + .006), (x * .036, 1.34, _front(whole, 1.34, x * .036) + .003)], .0026, 5, S['trim'])))
    if top == 'overall': g = grow(lambda p: np.maximum(trunk(s, p, .014), np.maximum(np.maximum(.93 - p[..., 1], p[..., 1] - 1.31), np.maximum(X(p) - .105 - .6 * np.maximum(1.05 - p[..., 1], 0), .02 - p[..., 2]))), (-.25, .9, -.02), (.25, 1.34, .3), .0125, relax=1); g.m[:] = S['trousers']; out.append(('cloth', thin(g, 700))); out += [('cloth', strap(np.array([(x * .085, 1.29, _front(whole, 1.29, x * .085) + .008), (x * .095, 1.42, .06), (x * .085, 1.475, -.01), (x * .06, 1.40, -.09), (x * .03, 1.2, -s.deep - .012), (x * .02, .98, -s.deep - .02)]), .034, .005, S['trousers'], (0, 0))) for x in (-1, 1)]
    # Bare arms.
    if sleeve is None and top != 'vest' or (sleeve or 0) > 1: g = grow(lambda p: limb_arm(s, p, -.002, 9 if sleeve is None else sleeve + .03, .86), lo, hi, .0125, relax=1); g.m[:] = S['skin']; out.append(('arm', thin(g, 900)))
    if top in ('dress', 'gown', 'tank'): g = grow(lambda p: np.maximum(trunk(s, p, -.003), 1.25 - p[..., 1]), (-.24, 1.23, -.2), (.24, 1.5, .24), .0125, relax=1); g.m[:] = S['skin']; out.append(('cloth', thin(g, 700)))
    return out
def onto(s, path, gap):
    """Lays a line of points on the trunk, so straps neither cut in nor float."""
    p = np.asarray(path, float).copy(); f = lambda q: np.minimum(trunk(s, q, gap), np.hypot(q[..., 0], q[..., 2] + .012) - .06 - gap + 9 * (q[..., 1] < 1.42))
    for _ in range(12): g, l = slope(f, p); g[:, 1] *= .3; p -= g / np.maximum(l, .3) * np.clip(f(p), -.03, .02)[:, None]
    return p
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
        if e == 'apron': g = made(lambda p: np.maximum(np.minimum(trunk(s, p, more_of(s) + .008), np.maximum(np.hypot(p[..., 0] / 1.1, p[..., 2] - .0) - (s.hip * .95 + more_of(s) + .028 + (.23 if s.top == 'dress' else .06) * np.clip(1 - p[..., 1], 0, 1)), p[..., 1] - 1.0)), np.maximum(np.maximum(.6 - p[..., 1], p[..., 1] - 1.32), np.maximum(np.abs(p[..., 0]) - .105 - .28 * np.clip(1.2 - p[..., 1], 0, .3), .035 - p[..., 2]))), (-.25, .58, 0), (.25, 1.35, .34), 1100, .0125); out.append((g, 'body')); out.append((strap(np.array([(-.085, 1.31, s.deep + .015), (-.075, 1.44, .06), (-.06, 1.49, -.03), (0, 1.5, -.075), (.06, 1.49, -.03), (.075, 1.44, .06), (.085, 1.31, s.deep + .015)]), .018, .004, B), 'body'))
        if e == 'tie': z = lambda y: _front(lambda p: trunk(s, p, .006), y) + .006; out.append((slab([(-.012, 1.455, .085), (.012, 1.455, .085), (.016, 1.40, z(1.4)), (.032, 1.08, z(1.08)), (0, 1.03, z(1.05)), (-.032, 1.08, z(1.08)), (-.016, 1.40, z(1.4))], .006, T), 'body'))
        if e == 'necklace': a = np.linspace(-1.7, 1.7, 31); out.append((pipe(onto(s, np.stack([np.sin(a) * .068, 1.475 - .075 * np.cos(a * .92) ** 2, .0 + np.cos(a) * .09], 1), .0035), .0028, 6, S['metal']), 'body'))
        if e == 'neckscarf': g = made(lambda p: join(ring(p, (0, 1.485, .004), .072, .026, 1), box(turned(p, (.045, 1.36, s.deep + .015), .1, 2), (0, 0, 0), (.035, .11, .012), .01), .02) + .003 * np.sin(p[..., 1] * 210 + np.arctan2(p[..., 0], p[..., 2]) * 4), (-.13, 1.22, -.11), (.13, 1.54, .2), 1200); g.m[:] = T; out.append((g, 'body'))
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
        m = weld(m); n = len(m.v); x, y, z = m.v.T; l = np.zeros((n, 4)); sg = np.sign(x) + (x == 0)
        if how == 'arm' or how in ('left', 'right'): q = sg if how == 'arm' else (1 if how == 'left' else -1) * np.ones(n); l = np.stack([0 * y + SHOULDER, 0 * y + ELBOW, q * 2, np.where(y > 1.36, ease(1.46, 1.36, y), 1)], 1)
        elif how in ('leg', 'skirt'): l = np.stack([0 * y + HIP, 0 * y + KNEE, sg, ease(1.0, .8, y) * (.55 if how == 'skirt' else 1) * ease(.0, .035, np.abs(x) + (y < .8) * (how != 'skirt'))], 1)
        elif how == 'cloth': skirt = y < .93; l[skirt] = np.stack([0 * y + HIP, 0 * y + KNEE, sg, ease(.93, .66, y) * .55 * ease(0, .1, np.abs(x))], 1)[skirt]
        parts.append((m, l))
    for m in head(s) + (hair(s) if s.hat not in ('scarf',) else []) + beard(s) + hat(s) + glasses(s): put(under_hat(s, m), 'head')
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
    line = 1.705; c = np.array([0, 1.692, -.014]); d = m.v - c; r = np.linalg.norm(d / [.0865, .092, .107], axis=1); k = np.where((m.v[:, 1] > line - .02) & (r > 1), 1 / r, 1); f = ease(line - .02, line + .005, m.v[:, 1]); m.v = c + d * (1 + (k - 1) * f)[:, None]; return m
def finish(parts, target=None):
    """One mesh with its limbs, at most `target` triangles, shared out by size."""
    if target:
        total = sum(len(m.t) for m, _ in parts); small = []
        for m, l in parts:
            want = max(12, int(len(m.t) * target / total)); q = thin(m, want) if len(m.t) > want else m
            from scipy.spatial import cKDTree
            small.append((q, l[cKDTree(m.v).query(q.v)[1]]))
        parts = small
    return together([m for m, _ in parts]), np.concatenate([l for _, l in parts])
