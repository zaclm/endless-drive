"""
Heads: bone and flesh shaped after real measurements, lids that lie on the eyeball, lips that can part.
    python art/heads.py look [name ...]      check pictures in artifacts/art/shots
Used by figures.py. Every head has its eyes and its mouth in the same place, so that the game can make
all of them blink and talk with one rule (src/game/personModel.ts) and paint them with one sheet (faces.py).
"""
import sys, os
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import *
def side(p): return np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], -1)

EYE = np.array([.0315, 1.654, .0722]); BALL = .0122
def mouth_line(x): return 1.5865 + 2.4 * x * x - .0011 * np.exp(-(x / .0065) ** 2)
def lids(x, big=1.):
    """Upper and lower edge of the open eye, measured from the middle of the eyeball; x runs outwards."""
    u = np.clip((x + .0004) / .0146, -1, 1); up = big * .0044 * np.clip(1 - np.abs(u + .10 * (1 - u * u)) ** 2.3, 0, 1) ** .72; low = -big * .0050 * np.clip(1 - np.abs(u - .12 * (1 - u * u)) ** 2.3, 0, 1) ** .80; return up, low

def skull(p, s):
    """Distance to the skin. Second: distance to the red of the lips."""
    from sculpt import join as join_, carve as carve_
    join = lambda a, b, k: join_(a, b, k * 2.3); carve = lambda a, b, k: carve_(a, b, k * 2.3)
    m = side(p); X, y, z = v3(m); j = s.j; man = s.man; fat = max(0., s.w - 1) * 1.6 + .55 * s.belly; thin_ = max(0., 1 - s.w); old = s.old; g = lambda a, b: a if man else b
    # Bone.
    d = join(ball(p, (0, 1.697, -.016), (.0730 + .001 * j[0], .0790, .0885)), ball(p, (0, 1.703, .020), (.0570, .060, .0690 + g(0, .0015))), .034)
    d = join(d, ball(p, (0, 1.637, .028), (.0570 + .0016 * j[0] + .004 * fat, .076, .0600)), .035)
    d = join(d, ball(m, (.0465 + .001 * j[4], 1.6335 + .0025 * j[4], .0510), (.0170, .0130, .0215 + .0012 * j[4])), .016)
    d = join(d, rod(m, (.0560, 1.6375, .040), (.0665, 1.6440, -.002), .0050, .0045), .014)
    wide = g(.0498, .0432) + .0030 * j[1] + .008 * fat
    d = join(d, rod(m, (wide + .0065, 1.632, .000), (wide, 1.588, .007), .0100, .0105), .018); d = join(d, rod(m, (wide - .001, 1.586, .009), (.0175, 1.5575, .0745), .0105, .0095), .016)
    chin = (0, 1.5575 - .0022 * j[2], .0775 + .0022 * j[3]); d = join(d, ball(p, chin, (g(.0205, .0155) + .0018 * j[1], .0140, .0155)), .012)
    if man and j[2] > .3: d = carve(d, rod(p, (0, 1.563, .0985), (0, 1.548, .0965), .0008), .006)
    # Flesh.
    d = join(d, ball(m, (.0350, 1.6050, .0500 - .003 * thin_), (g(.0225, .0215) + .008 * fat, .0270 + .006 * fat, .0240 + .006 * fat)), .017); d = join(d, ball(p, (0, 1.5935, .0705), (.0290, .0240, .0265)), .011)
    if fat > .1: d = join(d, ball(p, (0, 1.551 - .006 * fat, .026), (.043 + .010 * fat, .022 + .010 * fat, .046)), .026)
    d = carve(d, ball(m, (.0850, 1.6880, .0480), (.0130, .0260, .0300)), .022)
    # Brow, socket, bridge.
    d = join(d, rod(m, (.0075, 1.6745, .0835), (.0360, 1.6790, .0725), g(.0068, .0046), g(.0064, .0044)), .014); d = join(d, rod(m, (.0380, 1.6785, .0710), (.0530, 1.6620, .0510), g(.0058, .0048), .0052), .013)
    e = m - EYE; ex, ey, ez = v3(e); d = carve(d, ball(m, EYE + [.0005, .0010, .0180], (.0190, .0120, .0120)), .007); d = carve(d, ball(m, (.0170, 1.6570, .0890), (.0050, .0075, .0055)), .006)
    nw = .0014 * j[6] + s.nose * .0030; tip = .1105 + .0028 * j[5] + g(.0012, -.0010); ty = 1.6235 + .0016 * j[7] + g(0, .0010); hump = .0011 * j[15] * g(1, .5)
    d = join(d, rod(p, (0, 1.6700, .0858), (0, 1.6520, .0962 + hump), .0050 + .2 * nw, .0052 + .3 * nw), .0070); d = join(d, rod(p, (0, 1.6520, .0962 + hump), (0, ty + .004, tip - .0030), .0052 + .3 * nw, .0068 + .5 * nw), .0062)
    d = join(d, ball(p, (0, ty, tip), (.0080 + .7 * nw, .0074, .0080)), .0045); d = join(d, ball(m, (.0044 + .4 * nw, ty - .0004, tip + .0004), (.0048, .0054, .0058)), .0026)
    al = .0106 + nw + g(.0010, 0); d = join(d, ball(m, (al, 1.6202, .0958), (.0056 + .2 * nw, .0074, .0104)), .0040); d = join(d, rod(p, (0, ty - .0046, tip - .002), (0, 1.6130, .0975), .0028, .0036), .0034)
    d = carve(d, ball(turned(m, (.0064 + .8 * nw, 1.6136, .1020), -.35, 1), (0, 0, 0), (.0031 + .3 * nw, .0050, .0064)), .0012); d = carve(d, rod(m, (al + .0046, 1.6266, .0945), (al + .0056, 1.6140, .0915), .0008), .0028)
    # Folds from the nose to the mouth, under the eyes and on the forehead: a hint when young, clear with age.
    d = carve(d, rod(m, (al + .0065, 1.6170, .0935), (.0330, 1.5880, .0775), .0003 + .0013 * old), .010); d = carve(d, rod(m, (.0205, 1.6420, .0860), (.0400, 1.6385, .0745), .0002 + .0012 * old), .008)
    if old > .3: d = carve(d, rod(m, (.0290, 1.5830, .0800), (.0275, 1.5630, .0745), .0002 * old), .009)
    # Mouth.
    full = (g(.0036, .0047) + .0008 * j[8]) * (1 + .38 * s.lips) * (1 - .22 * old); mw = .0248
    d = carve(d, rod(p, (0, 1.6095, .1012), (0, 1.6000, .1025), .0010), .0035)
    top = join(ball(m, (.0070, 1.5905 + .16 * full, .0925), (.0125, full, .0078)), ball(p, (0, 1.5888, .0942), (.0056, full * .84, .0074)), .0016); top = join(top, rod(m, (.0110, 1.5898, .0925), (mw - .0008, 1.5880, .0812), full * .70, .0011), .004)
    low = join(ball(m, (.0060, 1.5812 - .10 * full, .0915), (.0135, full * 1.13, .0080)), rod(m, (.0105, 1.5820, .0905), (mw - .0008, 1.5868, .0808), full * .74, .0011), .004); lip = np.minimum(top, low)
    d = join(d, top, .0028); d = join(d, low, .0032); d = carve(d, ball(p, (0, 1.5700, .0990), (.0190, .0040, .0080)), .006); d = carve(d, ball(m, (mw + .0022, 1.5880, .0815), (.0022, .0036, .0034)), .0050)
    line = mouth_line(X); slit = np.maximum(np.abs(y - line) - .0004, np.maximum(X - mw, .0935 - 13 * X * X - z)); d = carve(d, slit, .0014)
    # Lids: skin over the eyeball, open like an almond, with the crease above.
    tilt = .035 + .05 * s.tilt; yy = ey - tilt * ex; r = np.linalg.norm(e, axis=-1); up, lo = lids(ex, g(.97, 1.10) + .07 * j[16]); shell = join(r - (BALL + .0025), ball(m, EYE + [-.0135, -.0006, .0040], (.0060, .0040, .0050)), .004)
    d = join(d, shell, .0040); crease = np.abs(r - .0164) ; arc = np.abs(yy - (.0098 - 34 * (ex + .0005) ** 2 - .0012 * old)) ; d = carve(d, np.maximum(np.hypot(arc, np.maximum(np.abs(ez - .0085) - .008, 0)) - .0004, np.abs(ex) - .0150), .0016 * (1 - .75 * s.lid)) if s.lid < .95 else d
    if s.lid > .3: d = join(d, rod(m, EYE + [-.0135, .0062, .0100], EYE + [.0120, .0085, .0070], .0022, .0030), .006)
    if old > .3: d = join(d, ball(m, EYE + [.002, -.0125, .0075], (.0110, .0040 * old, .0060)), .005)
    slot = np.maximum(np.maximum(yy - up, lo - yy) * .85, np.maximum(-ez, np.abs(ex + .0004) - .0146)); d = carve(d, slot, .0005); d = np.maximum(d, -(r - BALL + .0002))
    # Ears.
    q = turned(turned(m, (.0735, 1.6440, -.0090), -.20, 0), (0, 0, 0), .42, 1); qx, qy, qz = v3(q); rim = np.hypot(np.hypot(qy / 1.62, qz * 1.0 + .06 * qy) - .0158, (qx - .0045) * .95) - .0031
    ear = ball(q, (.0020, 0, 0), (.0042, .0290, .0170)); ear = carve_(ear, ball(q, (.0095, .0010, .0035), (.0070, .0175, .0105)), .003); ear = join_(ear, np.maximum(rim, -.024 - qy), .0022); ear = join_(ear, rod(q, (.0058, .0150, -.0050), (.0058, -.0090, -.0070), .0021, .0024), .003); ear = join_(ear, ball(q, (.0025, -.0265, .0045), (.0042, .0082, .0070)), .005); ear = join_(ear, ball(q, (.0048, -.0035, .0145), (.0032, .0052, .0036)), .004)
    d = join_(d, ear, .0060)
    # Neck: the two cords that run to the breastbone, the larynx, and the slope to the shoulders.
    nk = g(.0490, .0385) * (.72 + .28 * s.w) + .010 * fat; d = join(d, rod(p, (0, 1.40, -.0200), (0, 1.590, -.0170), nk * 1.06, nk * .98), .022)
    d = join(d, rod(m, (.0110, 1.4350, .0300), (.0560, 1.6050, -.0220), g(.0068, .0050), g(.0090, .0070)), .011); d = join(d, rod(m, (.0130, 1.5450, -.0420), (.1150, 1.4240, -.0300), g(.0200, .0150), g(.0240, .0190)), .015)
    if man: d = join(d, ball(p, (0, 1.5050, .0290), (.0080, .0110, .0085)), .010)
    d = carve(d, ball(p, (0, 1.4430, .0460), (.0110, .0090, .0110)), .012)
    if old > .2: d = d + .00035 * old * np.sin((y - 1.705) * 760 + 2.5 * np.cos(X * 60) + 1.2 * np.sin(p[..., 0] * 95 + 9 * y)) * bump(y - 1.715, .017) * ease(.05, .08, z) + .0004 * old * np.sin(np.arctan2(ey, ex) * 11) * bump(np.hypot(ex - .021, ey) - .002, .008)
    return d, lip

def grid(fine, coarse=.0040):
    """Places for the grid of a head: close together over the face, wide apart behind it. One half, from the middle outwards."""
    def line(*parts): out = [parts[0][0]]; [out.extend(np.arange(out[-1] + h, b, h)) for a, b, h in parts]; return np.array(out)
    return line((-fine / 2, .056, fine), (.056, .086, fine * 1.7), (.086, .119, coarse)), line((1.40, 1.56, coarse), (1.56, 1.69, fine), (1.69, 1.787, coarse)), line((-.125, .048, coarse * .8), (.048, .126, fine), (.126, .135, coarse))
def bald(p):
    """The skull without face and ears: what hair grows on."""
    return join(ball(p, (0, 1.697, -.016), (.0730, .0790, .0885)), ball(p, (0, 1.703, .020), (.0570, .060, .0700)), .078)
def strip(mid, wide, up, u=(0, 1), v=(0, 1), tone=.5, m=0, round_=0.):
    """A ribbon along a line of points. `wide`: half its width as arrows, `up`: where it looks, `round_`: how much it catches light like a round lock. Carries its place on the sheet of strands."""
    k = len(mid); a = np.stack([mid - wide, mid + wide], 1).reshape(-1, 3); side_ = wide / (np.linalg.norm(wide, axis=1, keepdims=True) + 1e-9) * round_; q = np.arange(k - 1)[:, None] * 2; t = np.concatenate([q + [0, 1, 3], q + [0, 3, 2]]); N = np.stack([up - side_, up + side_], 1).reshape(-1, 3); g = Mesh(a, t, N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-9), m)
    f = np.linspace(v[0], v[1], k); tone = np.broadcast_to(tone, (k,)); g.h = np.clip(np.stack([np.tile(u, k), np.repeat(f, 2), np.repeat(tone, 2), np.ones(k * 2)], 1) * 255, 0, 255).round().astype(np.uint8); g.near = True; return g
def facing(g, both=False):
    """Turns every triangle to the side its directions say. `both`: a second layer looks the other way."""
    c = g.v[g.t]; wrong = (np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]) * g.n[g.t].sum(1)).sum(1) < 0; g.t = np.where(wrong[:, None], g.t[:, ::-1], g.t)
    if both: k = len(g.v); h = g.h; q = Mesh(np.concatenate([g.v, g.v]), np.concatenate([g.t, g.t[:, ::-1] + k]), np.concatenate([g.n, g.n]), np.concatenate([g.m, g.m])); q.h = np.concatenate([h, h]); q.near = True; return q
    return g
def care(v):
    """Where people look: lips and lids first, then the nose, the rest of the face, and hardly the scalp under the hair."""
    X = np.abs(v[:, 0]); y, z = v[:, 1], v[:, 2]; at = lambda x0, y0, z0, r0, r1: ease(r1, r0, np.sqrt((X - x0) ** 2 + (y - y0) ** 2 + (z - z0) ** 2)); w = np.full(len(v), -1.2)
    front = ease(.0, .035, z) * ease(1.515, 1.54, y) * ease(1.735, 1.71, y); w = w + 2.0 * front; w = np.maximum(w, .9 * ease(.063, .070, X) * ease(.05, .035, np.abs(y - 1.645)))
    for x0, y0, z0, r0, r1, k in ((0, 1.5865, .094, .024, .036, 2.7), (.013, 1.5865, .090, .020, .034, 2.7), (*EYE, .021, .034, 2.0), (.030, 1.677, .086, .020, .034, 1.5), (.006, 1.618, .098, .018, .030, 1.9)): w = np.maximum(w, k * at(x0, y0, z0, r0, r1) - 1.2 * (1 - at(x0, y0, z0, r0, r1)))
    return 10 ** w
def ribbons(parts):
    parts = [q for q in parts if q is not None]; g = together(parts); g.h = np.concatenate([q.h for q in parts]); g.near = True; return g
def on_skin(s, p, gap, turns=14):
    f = lambda q: skull(q, s)[0]; p = np.array(p, float)
    for _ in range(turns): g, l = slope(f, p, .0008); p = p - g / np.maximum(l, .3) ** 2 * (f(p) - gap)[:, None]
    g, l = slope(f, p, .0015); return p, g / np.maximum(l, 1e-6)
# Where the ribbons lie on the sheet of strands (strands.py): six locks side by side, then brows and lashes.
LOCK = [(k * .125 + .004, (k + 1) * .125 - .004) for k in range(6)]; BROW = ((.755, .995), (.200, .045)); LASH = ((.755, .995), (.977, .775))
def brow_ribbon(s, x, n=10):
    """A brow lies on the skin as a ribbon of drawn hairs."""
    from figures import S
    k = np.linspace(0, 1, n); high = 1.6735 + .0018 * s.j[11] + (.0012 if not s.man else 0); arch = (.0050 if s.man else .0072) + .0014 * s.j[18]; line = np.stack([.0105 + .0415 * k, high + arch * np.sin(np.pi * np.clip(k * .80 + .02, 0, 1)) ** 1.1 - .0052 * k ** 3, .1 - .03 * k], 1); line, nn = on_skin(s, line, .0013); d = np.gradient(line, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True); w = np.cross(nn, d); w *= np.sign(w[:, 1:2]); thick = (.0068 if s.man else .0050) * (1 + .22 * s.j[10] + .15 * s.old * s.man) * (1 - .45 * k ** 2) * (1 if n > 4 else .6)
    g = strip(line, w * thick[:, None], nn, u=BROW[1], v=BROW[0], tone=.5, m=S['brow']); g.h[:, :2] = g.h[:, [1, 0]]; a = g.v
    for _ in range(2): a = on_skin(s, a, .0014 if n > 4 else .0022)[0]
    g.v = a * [x, 1, 1]; g.n = g.n * [x, 1, 1]; return facing(g)
def head(s, n=11000):
    """Skin with a mouth that can open, eyeballs, teeth, tongue, brows and lashes."""
    from figures import S
    f = lambda p: skull(p, s)[0]; m = grow(f, (0, 1.4, -.125), (.115, 1.785, .135), .002, half=True, relax=1, e=.0006, axes=grid(.0013)); m.m[:] = S['skin']
    m = cut(m, lambda v: np.where(v[:, 2] > .074, skull(v, s)[1] - .0006, 1.), S['lip']); inside = lambda v: (v[:, 0] < .0250) & (v[:, 2] > .074)
    low = cut(Mesh(m.v, m.t, m.n, m.m), lambda v: np.where(inside(v), v[:, 1] - mouth_line(v[:, 0]), 1.), 99)
    # Which triangles belong to the lower lip: those cut off below the line, kept apart by a number of their own while the mesh is thinned.
    c = low.v[low.t].mean(1); near = low.m == 99; red = skull(c, s)[1] < .0006; low.m = np.where(near, np.where(red, 41, 40), low.m); m = thin(low, n // 2, care=care)
    seam = np.zeros(len(m.v), int); lower = m.m >= 40; a = np.unique(m.t[lower]); b = np.unique(m.t[~lower]); both = np.intersect1d(a, b); both = both[np.abs(m.v[both, 1] - mouth_line(m.v[both, 0])) < 2e-4]
    copy = np.arange(len(m.v)); copy[both] = len(m.v) + np.arange(len(both)); v = np.concatenate([m.v, m.v[both] - [0, .00012, 0]]); v[both, 1] += .00012; t = m.t.copy(); t[lower] = copy[t[lower]]; m = Mesh(v, t, np.concatenate([m.n, m.n[both]]), np.where(m.m == 40, S['skin'], np.where(m.m == 41, S['lip'], m.m)))
    # No two faces are the same on both sides.
    q = m.mirrored(); m = weld(together([m, q])); k = s.r.normal(size=(5, 3)); x, y, z = m.v.T; calm = ease(.018, .034, np.linalg.norm(side(m.v) - EYE, axis=1)) * ease(.004, .02, np.hypot(np.maximum(np.abs(x) - .025, 0), y - 1.5865)); m.v = m.v + (.00042 * sum(np.sin(40 * (i + 1) * x + 31 * y * (i + 1) + 5 * k[i, 0])[:, None] * k[i] for i in range(3)) * (calm * ease(1.52, 1.56, y) * ease(1.672, 1.652, y))[:, None]); m.near = True; out = [m]
    # Eyeballs: the game paints iris and pupil on them.
    for x in (-1, 1):
        a = np.array([1.9, 1.5, 1.2, .95, .72, .5, .3, .14, 0]); g = lathe(np.stack([np.cos(a) * BALL, np.sin(a) * BALL], 1), 18, axis=2, m=S['iris'])
        if (g.n[:, 2] * g.v[:, 2]).sum() < 0: g = Mesh(g.v, g.t[:, ::-1], -g.n, g.m)
        g.n = g.v / BALL; out.append(g.moved(EYE * [x, 1, 1]))
        big = (.97 if s.man else 1.10) + .07 * s.j[16]; u = np.linspace(-.0138, .0136, 11); up = lids(u, big)[0] + (.035 + .05 * s.tilt) * u; R_ = BALL + .0022; zz = np.sqrt(np.maximum(R_ ** 2 - u ** 2 - up ** 2, 1e-7)); root = np.stack([u, up, zz], 1); long = (.0044 if s.man else .0074) * (1 + .15 * s.j[17]) * (.55 + .45 * np.sin(np.linspace(.35, 2.9, 11))); way = np.stack([u * 38, .38 + 0 * u, 1.0 + 0 * u], 1); way /= np.linalg.norm(way, axis=1, keepdims=True); tip = root + way * long[:, None] + np.stack([0 * u, long * .30, 0 * u], 1)
        mid, half = (root + tip) / 2, (tip - root) / 2; g = strip(mid, half, np.stack([0 * u, 0 * u + 1, 0 * u + .3], 1), u=(LASH[1][0], LASH[1][1]), v=LASH[0], tone=.2, m=S['lash']); g.h[:, :2] = g.h[:, [1, 0]]; g.v = g.v * [x, 1, 1] + EYE * [x, 1, 1]; g.n = g.n * [x, 1, 1]; out.append(facing(g, True))
        out.append(brow_ribbon(s, x))
    # Behind the lips.
    a = np.linspace(-1.05, 1.05, 13); arc = lambda R, z0, y0, y1, m: (lambda g: g)(Mesh(np.concatenate([np.stack([np.sin(a) * R, 0 * a + y, z0 + np.cos(a) * R * 1.05], 1) for y in (y0, y1)]), np.concatenate([np.stack([np.arange(12), np.arange(12) + 1, np.arange(12) + 14], 1), np.stack([np.arange(12), np.arange(12) + 14, np.arange(12) + 13], 1)]), np.tile(np.stack([np.sin(a), 0 * a, np.cos(a)], 1), (2, 1)), m))
    for g in (arc(.0225, .0660, 1.5846, 1.5945, S['tooth']), arc(.0208, .0655, 1.5745, 1.5832, S['tooth']), arc(.0265, .0520, 1.5650, 1.6050, S['mouth'])): g.near = True; out.append(g)
    g = grow(lambda p: ball(p, (0, 1.5765, .0710), (.0150, .0042, .0145)), (-.02, 1.57, .05), (.02, 1.583, .09), .0035, relax=1); g.m[:] = S['tongue']; g = thin(g, 90); g.near = True; out.append(g)
    # From across the street: one closed skin with the red of the lips, plain eyes and brows.
    q = grow(f, (0, 1.4, -.125), (.115, 1.785, .135), .002, half=True, relax=1, axes=grid(.0036, .0065)); q.m[:] = S['skin']; q = cut(q, lambda v: np.where(v[:, 2] > .074, skull(v, s)[1] - .0006, 1.), S['lip']); q = thin(q, 800, care=lambda v: care(v) ** .5); q = weld(together([q, q.mirrored()])); q.far = True; out.append(q)
    for x in (-1, 1):
        a = np.array([1.3, .85, .42, 0]); g = lathe(np.stack([np.cos(a) * BALL, np.sin(a) * BALL], 1), 8, axis=2, m=S['iris']); g = g if (g.n[:, 2] * g.v[:, 2]).sum() > 0 else Mesh(g.v, g.t[:, ::-1], -g.n, g.m); g.n = g.v / BALL; g = g.moved(EYE * [x, 1, 1]); g.far = True; out.append(g)
        g = Mesh(*(lambda b: (b.v, b.t, b.n, b.m))(brow_ribbon(s, x, 4))); g.far = True; out.append(g)
    return out

class Look:
    """Just enough of a person to look at a head."""
    def __init__(self, **k): self.__dict__.update(dict(man=True, w=1., belly=0., old=0., nose=0., lips=0., tilt=0., lid=0., j=np.zeros(24)), **k)
LOOKS = {'man': {}, 'woman': dict(man=False), 'old': dict(old=1., j=np.r_[.3, .5, -.4, .5, .2, .8, .5, -.8, -.6, .2, 0, 0, 0, 0, 0, .9, np.zeros(8)]), 'kofi': dict(nose=1.1, lips=1., j=np.r_[.5, .6, .2, .1, .6, -.5, .6, .2, np.zeros(16)]), 'mei': dict(man=False, lid=.7, tilt=1., nose=.35, lips=.1, j=np.r_[.5, .2, .4, -.4, .6, -.9, 0, 0, np.zeros(16)]), 'round': dict(man=True, w=1.3, belly=.8, old=.5)}
def look(names):
    import bpy, pack, time
    from mathutils import Vector
    for n in names:
        t = time.time(); s = Look(**LOOKS[n]); m = grow(lambda p: skull(p, s)[0], (0, 1.4, -.125), (.115, 1.785, .135), .002, half=True, relax=1, e=.0005, axes=grid(.0011)); eyes = [lathe([(np.cos(a) * BALL, np.sin(a) * BALL) for a in np.linspace(np.pi, 0, 24)], 32, axis=2).moved(EYE * [x, 1, 1]) for x in (-1, 1)]; print(n, len(m.t), round(time.time() - t, 1), 's', flush=True)
        lipv = lambda v: skull(v, s)[1]; m.m[:] = 0; red = (lipv(m.v[m.t].mean(1)) < .0007) & (m.v[m.t].mean(1)[:, 2] > .078); m.m[red] = 1; q = m.mirrored()
        pack.scene((560, 660), 20); sc = bpy.context.scene; sc.render.threads_mode = 'FIXED'; sc.render.threads = 5; pack.thing('h', together([m, q]), ['skin', 'lip'], {'skin': ((.52, .30, .21), .48, 0), 'lip': ((.40, .16, .13), .38, 0)}, {})
        for o in bpy.data.materials:
            b = next(k for k in o.node_tree.nodes if k.type == 'BSDF_PRINCIPLED'); b.inputs['Subsurface Weight'].default_value = .35; b.inputs['Subsurface Radius'].default_value = (.009, .003, .0015); b.inputs['Subsurface Scale'].default_value = 1
        pack.thing('e', together(eyes), ['eye'], {'eye': ((.78, .75, .72), .1, 0)}, {}); iris = [lathe([(np.cos(a) * (BALL + .0002), np.sin(a) * (BALL + .0002)) for a in np.linspace(r, 0, 8)], 32, axis=2, m=k).moved(EYE * [x, 1, 1] + [0, 0, .0001 * (k + 1)]) for x in (-1, 1) for k, r in ((0, .49), (1, .19))]; pack.thing('i', together(iris), ['iris', 'pupil'], {'iris': ((.09, .045, .02), .08, 0), 'pupil': ((.004, .004, .004), .05, 0)}, {})
        l = bpy.data.lights.new('l', 'AREA'); l.energy = 9; l.size = .5; o = bpy.data.objects.new('l', l); sc.collection.objects.link(o); o.location = (.7, -1.0, 2.25); o.rotation_euler = (Vector((0, 0, 1.63)) - o.location).to_track_quat('-Z', 'Y').to_euler()
        for v, at in (('f', (0, 1.645, 1.15)), ('q', (.72, 1.66, .88)), ('s', (1.12, 1.645, .02))):
            if v in os.environ.get('SEE', 'fqs'): pack.shoot(f'{pack.TMP}shots/head-{n}-{v}.png', at, (0, 1.625, .01), 118)
if __name__ == '__main__': look(sys.argv[2:] or list(LOOKS))
