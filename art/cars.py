"""
Models every car of the game: python art/cars.py [name ...]
Needs numpy, scipy and Blender as a python module (bpy), which bakes the soft shading.
Original designs; no real brand is copied. The kit is in sculpt.py, the file format in pack.py.
"""
import sys, os
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import *

MATERIALS = ['paint', 'gap', 'trim', 'gloss', 'chrome', 'glass', 'lens', 'head', 'red', 'tail', 'left', 'right', 'rubber', 'rim', 'steel', 'caliper', 'plate', 'mirror', 'liner', 'cloth', 'reverse', 'amber', 'pocket', 'mesh']
M = {n: k for k, n in enumerate(MATERIALS)}

class Car:
    """What all cars have in common. Every number is in metres; see the designs below."""
    base = 1.36; track = .8; R = .33; tyre = .235; rim = .235; arch = .372
    ground = .16
    crown = .045; bow_front = .16; bow_rear = .14
    lower_k = .075; glass_k = .085; belt_k = .035
    gap = .0028

    # The three views ------------------------------------------------------------------------
    def setup(self):
        self.side = Outline(self.side_line, step=.008); self.cabin = Outline(self.cabin_line, step=.008)
    def half_width(self, z, y):
        w = along(self.plan, z) * along(self.tumble, y)
        ys = along(self.shoulder, z)
        # The shoulder is a crease that catches the light, with a hollow below it that holds the shade.
        long = ease(-2.15, -1.7, z) * ease(2.1, 1.7, z)
        w = w - self.waist * bump(y - (ys - .07), .052) * long + self.crease * np.exp(-(np.sqrt((y - ys) ** 2 + .011 ** 2) - .011) / .02) * long
        w = w - .014 * bump(y - .47, .075) * ease(-1.5, -.8, z) * ease(1.6, .8, z)
        for c in (self.base, -self.base):
            r = np.hypot(z - c, y - self.R)
            w = w + self.flare * bump(np.maximum(r - self.arch, 0), .085) * ease(self.R - .2, self.R, y)
        return w
    flare = .02; waist = .017; crease = .0085
    # Two lines run over the bonnet, from the windscreen towards the lamps.
    dome = .007
    def bonnet(self, x, y, z): return self.dome * ease(.34, .30, np.abs(x) - .12 * ease(1.9, 1.0, z)) * ease(.9, 1.2, z) * ease(self.bounds[1][2] - .25, self.bounds[1][2] - .6, z) if self.dome else 0
    def lower(self, p):
        x, y, z = v3(p); front = ease(-.6, .6, z); q = x * x
        s = self.side(z + (self.bow_front * front - self.bow_rear * (1 - front)) * q, y + self.crown * q * ease(.6, .9, y))
        return meet(s - self.bonnet(x, y, z), np.abs(x) - self.half_width(z, y), self.lower_k)
    def upper(self, p):
        x, y, z = v3(p); front = ease(-.9, .2, z); q = x * x
        s = self.cabin(z + (.2 * front - .16 * (1 - front)) * q, y + .05 * q)
        return meet(s, np.abs(x) - along(self.cabin_wide, y) * along(self.cabin_plan, z), self.glass_k)
    def extra(self, d, p): return d
    def body(self, p): return self.extra(join(self.lower(p), self.upper(p), self.belt_k), p)

    # Cutting ------------------------------------------------------------------------------------
    def line(self, mesh, d, width=None, m='gap', where=None):
        """A thin line along the edge of an outline: cut on both sides of it."""
        w = width or self.gap; ok = where or (lambda q: np.ones(len(q.t), bool)); before = mesh.m
        a = cut(mesh, lambda v: np.abs(d(v)) - w if False else d(v) - w, -1, lambda q: ok(q) & (q.m == M['paint']))
        b = cut(a, lambda v: d(v) + w, -2, lambda q: q.m == -1)
        b.m[b.m == -1] = M[m]; b.m[b.m == -2] = M['paint']
        return b
    def facing(self, axis, least=.35, sign=0):
        def f(q):
            n = q.n[q.t].mean(1)[:, axis]; return (np.abs(n) if sign == 0 else n * sign) > least
        return f

    def shell(self, h, lod=0):
        """The painted body with everything cut into it."""
        lo, hi = self.bounds; b = grow(self.body, lo, hi, h, half=True, relax=5)
        z_ = lambda v: v[:, 2]; y_ = lambda v: v[:, 1]; x_ = lambda v: v[:, 0]; side = self.facing(0, .3); parts = []
        # Wheel openings.
        for c in (self.base, -self.base):
            d = lambda v: np.maximum(np.hypot(z_(v) - c, y_(v) - self.R) - self.arch, .45 - x_(v))
            b = cut(b, d, 99, lambda q: q.v[q.t].mean(1)[:, 0] > .4)
            e = border(b, b.m == 99); parts.append(wall(b, e, lambda q: np.stack([np.full(len(q), .5), q[:, 1], q[:, 2]], 1), M['liner'], 2))
            b = b.only(b.m != 99)
            # A wall behind the wheel, so no daylight shows through the car.
            parts.append(lathe([(0, 0), (0, self.arch + .004)][::-1], 40, m=M['liner']).moved((.5, self.R, c)))
            lip = self.arch + .02; b = cut(b, lambda v: np.hypot(z_(v) - c, y_(v) - self.R) - lip, M['trim'], lambda q: side(q) & (q.m == 0)) if self.clad else b
        # Glass: first a black border, then the pane inside it, set back a little.
        for name, d, where, rim, *more in self.panes():
            whole = more[0] if more and self.black_posts else d
            if name == 'side' and self.bright and lod < 2: b = cut(b, lambda v: whole(v) - rim - .009, M[self.bright], lambda q: where(q) & (q.m == 0)); b = cut(b, lambda v: whole(v) - rim, M['gloss'], lambda q: where(q) & (q.m == M[self.bright]))
            else: b = cut(b, lambda v: whole(v) - rim, M['gloss'], lambda q: where(q) & (q.m == 0))
            b = cut(b, d, M['glass'], lambda q: where(q) & (q.m == M['gloss']))
        b = self.details(b, h)
        if lod == 0:
            for d, where in self.gaps(): b = self.line(b, d, where=where)
        b, more = self.sink(b, M['glass'], .004); parts += more
        if lod < 2: parts += self.lamps_inside(b)
        else: b.m[b.m == M['lens']] = M['head']; b.m[(b.m >= 90)] = M['liner']
        return b, parts
    clad = False; black_posts = True; bright = None
    def sink(self, b, m, depth, edge='gap'):
        """Pushes one material in along the surface, with a wall round it."""
        pick = b.m == m; e = border(b, pick); on = np.zeros(len(b.v), bool); on[e] = True
        w = wall(b, e, lambda q: q, M[edge])
        inner = b.only(pick); rest = b.only(~pick); inner.v = inner.v - inner.n * depth
        a, c = b.v[e], b.v[e] - b.n[e] * depth; v = np.stack([a[:, 0], a[:, 1], c[:, 1], c[:, 0]], 1).reshape(-1, 3); k = np.arange(len(e))[:, None] * 4
        w = Mesh(v, np.concatenate([k + [0, 1, 2], k + [0, 2, 3]]), None, M[edge])
        return together([rest, inner]), [w]
    def lamps_inside(self, b): return []

    # Wheels, the same for the whole car -----------------------------------------------------------------
    def wheel(self, lod=0):
        R, w, r = self.R, self.tyre, self.rim; seg = (72, 28, 14)[lod]; o = w / 2
        high = R - r
        side = lambda s: [(s * (o - .012), r - .004), (s * (o + .006), r + .006), (s * (o + .0075), r + .012), (s * (o + .004), r + .016), (s * (o + .0105), r + high * .42), (s * (o + .0125), r + high * .5), (s * (o + .0108), r + high * .58), (s * (o + .004), r + high * .82), (s * (o + .0055), r + high * .84), (s * (o - .012), R - .008), (s * (o - .03), R)] if lod == 0 else [(s * (o - .012), r - .004), (s * (o + .004), r + .012), (s * (o + .012), r + high * .45), (s * (o + .004), r + high * .8), (s * (o - .016), R - .007), (s * (o - .032), R)]
        tread = []
        if lod == 0:
            for g in (-.062, -.022, .022, .062): tread += [(g + .0045, R), (g + .0035, R - .007), (g - .0035, R - .007), (g - .0045, R)]
        prof = side(1) + tread[::-1] + side(-1)[::-1]
        parts = [creased(lathe(prof[::-1], seg, m=M['rubber']), 40) if lod < 2 else lathe([(-o, r), (-o, R), (o, R), (o, r)], seg, m=M['rubber'])]
        if lod == 2:
            parts.append(lathe([(o - .02, 0), (o - .02, r)][::-1], seg, m=M['rim'])); return together(parts)
        # Barrel and lip of the rim, then the disc and its brake behind the spokes.
        lip = [(o - .004, r + .002), (o + .002, r - .004), (o - .004, r - .014), (o - .02, r - .022), (-o + .03, r - .03), (-o, r - .01)]
        parts.append(creased(lathe(lip[::-1], seg, m=M['rim']), 40))
        parts.append(self.spokes(lod))
        disc = r - .045; parts.append(creased(lathe([(-.028, disc * .45), (-.028, disc), (-.004, disc), (-.004, disc * .45), (.012, disc * .42), (.012, .0)], 40 if lod == 0 else 16, m=M['steel']), 30).moved((-.01, 0, 0)))
        # Behind the disc it is dark.
        parts.append(lathe([(-.045, 0), (-.045, r - .02)][::-1], 28 if lod == 0 else 14, m=M['liner']))
        return together(parts)
    style = dict(n=5, twin=True, width=.022, dish=.03, twist=0.0, centre=.05)
    def spokes(self, lod):
        s = self.style; r = self.rim - .012; o = self.tyre / 2; n = s['n']; tau = 2 * np.pi / n
        def f(p):
            x, y, z = v3(p); d = np.hypot(y, z); a = np.arctan2(z, y) + s['twist'] * (d / r)
            a = (a + tau / 2) % tau - tau / 2; u = d * np.cos(a); w = d * np.sin(a); t = np.clip(d / r, 0, 1)
            front = o - .012 - s['dish'] * (1 - t) ** 1.6 * 1.0
            if s['twin']: w = np.abs(w) - (.012 + .034 * t)
            wide = s['width'] * (1.0 - .35 * t) if s['twin'] else s['width'] * (1.35 - .5 * t + .5 * ease(.8, 1, t))
            bar = meet(np.abs(w) - wide * (1 + .35 * np.clip((front - x) / .03, 0, 1)), np.maximum(x - front - .004 * (1 - (w / np.maximum(wide, .001)) ** 2), front - .036 - x), .012)
            hub = np.maximum(d - s['centre'], np.maximum(x - (o - .014 - s['dish']), (o - .07 - s['dish']) - x))
            rim = np.maximum(np.abs(d - r) - .009, np.maximum(x - (o - .01), o - .05 - x))
            return np.maximum(join(join(bar, hub, .03), rim, .022), d - r - .012)
        h = .0062 if lod == 0 else .017
        m = grow(f, (o - .1, -r - .02, -r - .02), (o + .012, r + .02, r + .02), h, relax=2, m=M['rim'])
        keep = m.n[m.t].mean(1)[:, 0] > -.75; m = m.only(keep); caps = []
        # Turned bright on the front, painted dark in the pockets.
        if s.get('dark', True): m.m[m.n[m.t].mean(1)[:, 0] < .72] = M['pocket']
        if lod == 0:
            face = o - .014 - s['dish']; caps.append(creased(lathe([(face + .006, 0), (face + .006, .021), (face + .003, .025), (face - .01, .026)][::-1], 24, m=M['gloss']), 30))
            for k in range(5): a = k / 5 * 2 * np.pi + tau / 2; caps.append(creased(lathe([(face + .004, 0), (face + .004, .0065), (face - .006, .0065)][::-1], 6, m=M['steel']), 30).moved((0, np.cos(a) * .036, np.sin(a) * .036)))
        return together([m] + caps)

    # Things fixed to the body ------------------------------------------------------------------------------
    def mirrors(self, h):
        x, y, z = self.mirror
        # A rounded wedge, higher outside than inside, cut off flat at the glass.
        def head(p):
            q = turned(p, (x + .085, y + .06, z), .1, 2); out = np.clip((q[..., 0] + .1) / .2, 0, 1); return meet(box(q, (0, 0, .01), (.108, .046 + .018 * 1, .07), .048) + .012 * (1 - out) + .012 * np.clip(q[..., 2] / .08, 0, 1), -(q[..., 2] + .035), .01)
        foot = lambda p: rod(p, (x - .06, y - .02, z + .035), (x + .03, y + .035, z + .01), .016, .02)
        m = grow(lambda p: join(head(p), foot(p), .03), (x - .1, y - .06, z - .08), (x + .22, y + .15, z + .1), h, relax=3)
        pane = lambda v: box(np.stack([v[:, 0] - x - .087, v[:, 1] - y - .06 - (v[:, 0] - x - .085) * .1, 0 * v[:, 0]], 1), (0, 0, 0), (.09, .046, 1), .036)
        m = cut(m, pane, M['mirror'], lambda q: q.n[q.t].mean(1)[:, 2] < -.25); m = cut(m, lambda v: v[:, 1] - y - .018, M['trim'], lambda q: q.m == 0)
        return flatten(m, M['mirror'], (-.12, .02, -1))
    def handle(self, z, y, h):
        """A door handle over a shallow cup."""
        x = self.skin(z, y)
        g = lambda p: carve(box(p, (x + .012, y, z), (.013, .0125, .098), .0115), box(p, (x + .0, y, z + .0), (.012, .03, .07), .008), .004)
        return grow(g, (x - .01, y - .03, z - .12), (x + .04, y + .03, z + .12), min(h, .008), relax=2, m=M[self.handle_in])
    handle_in = 'paint'
    def skin(self, z, y):
        """How far out the side of the body is at a point."""
        a, b = .3, 1.3
        for _ in range(40):
            c = (a + b) / 2
            if self.body(np.array([[c, y, z]]))[0] < 0: a = c
            else: b = c
        return a
    def depth(self, x, y, sign):
        """How far forward (or back) the body reaches at a point seen from the front (or rear)."""
        a, b = 1.0, 3.0
        for _ in range(40):
            c = (a + b) / 2
            if self.body(np.array([[x, y, sign * c]]))[0] < 0: a = c
            else: b = c
        return sign * a
    def depths(self, x, y, sign):
        """The same for many places at once."""
        a, b = np.full(len(x), 1.0), np.full(len(x), 3.0)
        for _ in range(26): c = (a + b) / 2; inside = self.body(np.stack([x, np.broadcast_to(np.asarray(y, float), x.shape), sign * c], 1)) < 0; a = np.where(inside, c, a); b = np.where(inside, b, c)
        return sign * a
    def pillar(self, front, y0, y1):
        """Where the side windows have to end in front: a hand's breadth behind the corner of the windscreen. Returns z for a height."""
        y = np.linspace(y0, y1, 24); x = np.array([max((p[0] for p in front.c if abs(p[1] - q) < .02), default=.6) for q in y]) + .02; z = self.depths_from(x, y)
        return lambda q: np.interp(q, y, z) - .05
    def depths_from(self, x, y):
        a, b = np.full(len(x), -.3), np.full(len(x), 3.6)
        for _ in range(28): c = (a + b) / 2; inside = self.body(np.stack([x, y, c], 1)) < 0; a = np.where(inside, c, a); b = np.where(inside, b, c)
        return a
    def top(self, x, z):
        a, b = .5, 2.6
        for _ in range(40):
            c = (a + b) / 2
            if self.body(np.array([[x, c, z]]))[0] < 0: a = c
            else: b = c
        return a
    def plates(self):
        out = []
        for sign, y in ((1, self.plate[0]), (-1, self.plate[1])):
            z = max(abs(self.depth(0, y, sign)), abs(self.depth(.2, y, sign))) + .006; out.append(block(.5, .11, .008, 0, y, sign * z, .002, M['trim'])); out.append(block(.47, .09, .004, 0, y, sign * (z + .005), .001, M['plate']))
        return together(out)
    def seats(self, y, z, x=.36, h=.03):
        def f(p):
            q = p - np.array([x, y, z]); cushion = box(q, (0, 0, .02), (.25, .075, .26), .06); back = box(turned(q, (0, .04, -.24), .28, 0), (0, .32, 0), (.24, .33, .06), .055); head = box(turned(q, (0, .04, -.24), .28, 0), (0, .76, .01), (.13, .085, .045), .04)
            return join(join(cushion, back, .06), head, .02)
        return grow(f, (x - .3, y - .12, z - .62), (x + .3, y + .95, z + .34), h, relax=2, m=M['cloth'])
    def inside(self, h):
        """Just enough of a cabin to see through the windows."""
        (y, front, rear), out = self.cabin_floor, []
        for z in ([front, rear] if rear is not None else [front]):
            s = self.seats(y, z, h=max(h, .03)); out += [s, s.mirrored()]
        dash = grow(lambda p: box(p, (0, y + .33, front + .76), (.68, .13, .17), .08), (0, y + .15, front + .5), (.8, y + .5, front + 1.0), max(h, .035), half=True, relax=2, m=M['trim']); out += [dash, dash.mirrored()]
        rim = pipe([(np.cos(a) * .18 + .36, np.sin(a) * .17 + y + .4, front + .47 - np.sin(a) * .06) for a in np.linspace(0, 2 * np.pi, 25)[:-1]], .014, 6, M['trim'], True); out.append(rim)
        out.append(block(1.45, .02, 2.9, 0, y - .16, -.25, .005, M['liner']))
        return together(out)

    def build(self, h=.021, lod=0):
        b, parts = self.shell(h, lod); small = min(h, .014)
        half = [b] + parts + ([self.mirrors(small if lod == 0 else .03)] if self.mirror else []) + (self.fixed(h) if lod == 0 or self.name in ('truck', 'taxi') or (self.name == 'offroad' and lod < 2) else [])
        if lod == 0: half += [self.handle(z, y, .008) for z, y in self.handles]
        half = together(half); other = half.mirrored(); swap = other.m == M['left']; other.m[swap] = M['right']
        whole = [half, other]
        # The cars you can drive get a full cabin of their own; see cabins.py.
        if lod == 0: whole += self.middle(h)
        if lod < 2: whole.append(self.plates())
        return together(whole)
    handles = []; mirror = None
    def fixed(self, h): return []
    def middle(self, h): return []

class Sedan(Car):
    """A calm modern four-door with a sloping tail."""
    name = 'sedan'; rim = .252; bright = 'chrome'
    bounds = ((0, .1, -2.5), (1.0, 1.6, 2.5))
    side_line = [(-2.2, .27), (-2.31, .42), (-2.345, .6), (-2.335, .78), (-2.30, .93), (-2.27, 1.005), (-2.2, 1.02), (-1.9, 1.0), (-1.0, .99), (.7, .975), (1.05, .965), (1.45, .915), (1.9, .81), (2.16, .7), (2.3, .58), (2.335, .46), (2.32, .33), (2.24, .24), (1.95, .19), (0, .175), (-1.8, .19)]
    plan = [(-2.45, .55), (-2.35, .7), (-2.2, .82), (-1.8, .885), (-1.3, .902), (0, .89), (1.2, .9), (1.75, .875), (2.05, .8), (2.25, .69), (2.36, .54), (2.5, .3)]
    tumble = [(0, .86), (.2, .93), (.34, .985), (.55, 1.0), (.75, .995), (.9, .965), (1.0, .93), (1.2, .86)]
    shoulder = [(-2.4, .88), (-1.4, .855), (0, .825), (1.4, .79), (2.4, .7)]
    cabin_line = [(1.22, .9), (.75, 1.155), (.32, 1.36), (.02, 1.432), (-.35, 1.45), (-.8, 1.425), (-1.25, 1.31), (-1.7, 1.13), (-2.02, .98), (-1.9, .85), (-1.9, .8), (0, .75), (1.1, .8)]
    cabin_wide = [(.6, .8), (.95, .765), (1.1, .725), (1.25, .665), (1.4, .585), (1.5, .52)]
    cabin_plan = [(-2.2, .74), (-1.7, .86), (-1.1, .955), (-.4, 1), (.4, .995), (.9, .965), (1.4, .9)]
    plate = (.455, .66); mirror = (.8, .985, .66); cabin_floor = (.48, -.05, -1.0)
    handles = [(-.06, .845), (-.93, .865)]
    arch = .374

    def panes(self):
        s = self.facing(0, .07)
        dlo = [(.93, 1.0), (.93, 1.0), (.62, 1.17), (.33, 1.318), (.05, 1.375), (-.35, 1.392), (-.8, 1.366), (-1.12, 1.28), (-1.46, 1.09), (-1.46, 1.09), (-1.3, 1.045), (-.6, 1.018)]
        o = Outline(dlo); post = lambda v: np.abs(v[:, 2] + .27 - (v[:, 1] - 1.0) * .1) - .038; post2 = lambda v: np.abs(v[:, 2] + 1.02 + (v[:, 1] - 1.0) * .12) - .014
        # Front and rear windows are drawn as seen along the car: x against the distance up the slope.
        front = Outline([(0, .985), (.45, .99), (.66, 1.025), (.66, 1.025), (.6, 1.2), (.52, 1.34), (.52, 1.34), (.3, 1.362), (0, 1.368)], mirror=True); back = Outline([(0, 1.05), (.42, 1.06), (.55, 1.09), (.55, 1.09), (.535, 1.22), (.48, 1.345), (.48, 1.345), (.3, 1.368), (0, 1.375)], mirror=True)
        yield 'front', lambda v: front(v[:, 0], v[:, 1]), lambda q: (q.v[q.t].mean(1)[:, 2] > .12) & (q.v[q.t].mean(1)[:, 1] > .965), .016
        yield 'back', lambda v: back(v[:, 0], v[:, 1]), lambda q: (q.v[q.t].mean(1)[:, 2] < -.8) & (q.v[q.t].mean(1)[:, 1] > 1.02), .018
        # The side windows come last: what already belongs to the windscreen stays with it.
        edge = self.pillar(front, 1.0, 1.36); yield 'side', lambda v: np.maximum(np.maximum(np.maximum(o(v[:, 2], v[:, 1]), -post(v)), -post2(v)), v[:, 2] - edge(v[:, 1])), lambda q: s(q) & (q.v[q.t].mean(1)[:, 1] > .97), .013, lambda v: np.maximum(o(v[:, 2], v[:, 1]), v[:, 2] - edge(v[:, 1]))

    def gaps(self):
        s = self.facing(0, .3); a = Outline([(1.0, .33), (1.03, .6), (1.0, .88), (.95, .985), (.6, 1.2), (.28, 1.375), (-.3, 1.44), (-.3, 1.44), (-.275, .98), (-.29, .33), (-.29, .33)], smooth=True); b = Outline([(-.29, .33), (-.29, .33), (-.275, .98), (-.3, 1.44), (-.3, 1.44), (-.85, 1.405), (-1.2, 1.27), (-1.44, 1.09), (-1.27, .93), (-1.03, .74), (-.955, .55), (-.955, .33), (-.955, .33)])
        yield lambda v: a(v[:, 2], v[:, 1]), s
        yield lambda v: b(v[:, 2], v[:, 1]), s
        f = self.facing(1, .25)
        hood = Outline([(0, 1.07), (.5, 1.06), (.735, 1.0), (.735, 1.0), (.74, 1.5), (.69, 1.9), (.58, 2.1), (.35, 2.2), (0, 2.225)], mirror=True)
        yield lambda v: hood(v[:, 0], v[:, 2]), lambda q: f(q) & (q.v[q.t].mean(1)[:, 2] > .9)
        deck = Outline([(0, -1.94), (.5, -1.93), (.6, -1.95), (.6, -1.95), (.615, -2.3), (.6, -2.44), (.5, -2.62), (.36, -2.66), (0, -2.665)], mirror=True)
        yield lambda v: deck(v[:, 0], v[:, 2] + v[:, 1] - 1.02), lambda q: q.v[q.t].mean(1)[:, 2] < -1.8
        cap = lambda v: np.hypot(v[:, 2] + 1.72, v[:, 1] - .85) - .078
        yield cap, s
        # Where the bumpers meet the wings.
        bf = Outline([(1.72, .5), (1.72, .5), (1.78, .66), (2.0, .715), (2.6, .72), (2.6, .72), (2.6, .1), (1.7, .1)]); yield lambda v: bf(v[:, 2], v[:, 1]), s
        br = Outline([(-1.735, .5), (-1.735, .5), (-1.8, .7), (-2.0, .755), (-2.6, .76), (-2.6, .76), (-2.6, .1), (-1.7, .1)]); yield lambda v: br(v[:, 2], v[:, 1]), lambda q: s(q) | (q.n[q.t].mean(1)[:, 2] < -.3)

    def details(self, b, h):
        mid = lambda q: q.v[q.t].mean(1); wrap = lambda v: v[:, 0] + np.maximum(0, 2.2 - v[:, 2]) * .9; tail = lambda v: v[:, 0] + np.maximum(0, v[:, 2] + 2.27) * .9
        paint = lambda q: q.m == 0
        # Headlamps: a slim wedge that runs round the corner.
        lamp = Outline([(.37, .612), (.37, .612), (.4, .652), (.62, .698), (.86, .748), (1.13, .795), (1.13, .795), (1.04, .725), (.82, .662), (.6, .625)]); front = lambda q: paint(q) & (mid(q)[:, 2] > 1.7)
        b = cut(b, lambda v: lamp(wrap(v), v[:, 1]), M['lens'], front)
        # Grille between the lamps, wide intake below, and a fin at each corner.
        grille = Outline([(0, .545), (.3, .55), (.41, .575), (.41, .575), (.36, .628), (0, .645)], mirror=True); b = cut(b, lambda v: grille(v[:, 0], v[:, 1]), 90, front)
        low = Outline([(0, .27), (.5, .275), (.6, .3), (.6, .3), (.53, .4), (.4, .415), (0, .418)], mirror=True); b = cut(b, lambda v: low(v[:, 0], v[:, 1]), 91, front)
        vent = Outline([(.66, .31), (.66, .31), (.78, .33), (.86, .47), (.86, .47), (.78, .5), (.69, .42)]); b = cut(b, lambda v: vent(wrap(v), v[:, 1]), 92, front)
        # Tail lamps with a bar of light across the whole car.
        light = Outline([(0, .866), (.36, .866), (.5, .858), (1.12, .86), (1.12, .86), (1.09, .925), (.9, .93), (.6, .915), (.45, .895), (.3, .89), (0, .89)], mirror=False)
        back = lambda q: paint(q) & (mid(q)[:, 2] < -1.75); b = cut(b, lambda v: light(tail(v), v[:, 1]), M['red'], back)
        red = M['red']; wide = lambda a, c: (lambda v: a - tail(v), lambda v: tail(v) - c)
        b = cut_all(b, [lambda v: .8725 - v[:, 1], lambda v: v[:, 1] - .8835, *wide(-1, 1.06)], M['tail'], red)
        b = cut_all(b, [lambda v: .898 - v[:, 1], lambda v: v[:, 1] - .912, *wide(.72, .98)], M['left'], red)
        b = cut_all(b, [lambda v: .898 - v[:, 1], lambda v: v[:, 1] - .909, *wide(.55, .68)], M['reverse'], red)
        # Dark lower edge: sills, splitter and the diffuser with the pipes.
        dif = Outline([(0, .1), (0, .43), (.42, .43), (.56, .36), (.78, .335), (1.0, .33), (1.2, .33), (1.2, .1)], smooth=False); b = cut(b, lambda v: dif(v[:, 0], v[:, 1]), M['trim'], back)
        b = cut(b, lambda v: v[:, 1] - .262, M['trim'], paint)
        b = cut(b, lambda v: np.maximum(np.abs(v[:, 1] - .47) - .04, np.abs(tail(v) - .72) - .1), 95, back); b = cut_all(b, [lambda v: .462 - v[:, 1], lambda v: v[:, 1] - .482], M['red'], 95); b.m[b.m == 95] = 0
        # A dish in the boot lid for the number plate, painted as shade.
        return b
    def fixed(self, h):
        out = []
        for s in (.36,): out.append(creased(lathe([(-.06, .036), (.0, .04), (.0, .034), (-.05, .032)], 24, 2, m=M['chrome']), 35).moved((s + .06, .368, -2.315), (1.3, 1, -1)))
        return out
    def lamps_inside(self, b):
        """Behind the clear lens: a dark housing, two projectors and a line of daylight lamps."""
        out = []
        for m, depth, face in ((M['lens'], .05, 'gloss'), (90, .03, 'mesh'), (91, .04, 'mesh'), (92, .03, 'mesh')):
            pick = b.m == m
            if not pick.any(): continue
            e = border(b, pick); back = lambda q: q - np.array([0.25, 0, 1.0]) / 1.03 * depth
            out.append(wall(b, e, back, M['gloss'])); floor = b.only(pick); floor.v = back(floor.v); floor.m[:] = M[face]; out.append(floor)
            if m != M['lens']: b.m[pick] = 98
        for x, y in ((.475, .641), (.575, .656), (.675, .674)):
            z = self.depth(x, y, 1) - .035; out.append(creased(lathe([(-.02, .021), (.004, .023), (.006, .02), (.002, .018)][::-1], 24, 2, m=M['chrome']), 40).moved((x, y, z)))
            eye = grow(lambda p: ball(p, (x, y, z), (.018, .018, .012)), (x - .03, y - .03, z - .03), (x + .03, y + .03, z + .03), .006, relax=1, m=M['head']); out.append(eye)
        path = [(s, along([(.4, .625), (.62, .652), (.78, .69), (.9, .73)], s)) for s in np.linspace(.4, .8, 14)]
        out.append(pipe([(x, y - .006, self.depth(x, y, 1) - .012) for x, y in path], .0045, 6, M['head']))
        out.append(pipe([(x, y + .012, self.depth(x, y, 1) - .02) for x, y in [(s, along([(.7, .69), (.8, .72), (.86, .742)], s)) for s in np.linspace(.7, .8, 6)]], .0045, 6, M['left']))
        # Bars in the grille and a mesh of slats in the intake.
        for y in (.57, .592, .614): out.append(pipe([(x, y, self.depth(x, y, 1) - .012) for x in np.linspace(0, .355 + (y - .57) * -.1, 9)], .0055, 6, M['gloss']))
        for y in (.31, .345, .38): out.append(pipe([(x, y, self.depth(x, y, 1) - .02) for x in np.linspace(0, .53, 9)], .005, 6, M['trim']))
        self.holes = True
        return out
    def middle(self, h):
        out = []; y = self.top(0, -.98)
        fin = lambda p: np.maximum(meet(ball(p, (0, y - .012, -1.02), (.02, .062, .085)), v3(p)[2] - (-.98) + (v3(p)[1] - y) * .9, .01) if False else ball(turned(p, (0, y - .02, -1.0), -.5, 0), (0, 0, 0), (.017, .05, .085)), y - .02 - v3(p)[1])
        out.append(grow(fin, (-.04, y - .03, -1.14), (.04, y + .08, -.86), .008, relax=2, m=M['gloss']))
        z = self.depth(0, .955, -1); out.append(creased(lathe([(0, .0), (0, .026), (.004, .03), (.007, .026), (.007, .0)], 28, 2, m=M['chrome']), 30).moved((0, .955, z - .002), (1, .75, -1)))
        z = self.depth(0, .69, 1); out.append(creased(lathe([(0, .0), (0, .028), (.004, .032), (.007, .028), (.007, .0)], 28, 2, m=M['chrome']), 30).moved((0, .69, z + .001), (1, .8, 1)))
        return out

# Helpers for the other designs: outlines of glass, lamps and gaps as lists of points ---------------------------
mid = lambda q: q.v[q.t].mean(1)
paint = lambda q: q.m == 0

class Drawn(Car):
    """A car whose windows, gaps and openings are given as lists. Side views are (z, y), front and rear views (x, y)."""
    glass_side = []; posts = []; glass_front = glass_back = None; belt = 1.0; rim_w = .013
    doors = []; hood = None; deck = None; splits = []; lid = 1.0; nose = 2.2; stern = -2.2
    low = .26
    def panes(self):
        if self.glass_front:
            f = Outline(self.glass_front, mirror=True); yield 'front', lambda v: f(v[:, 0], v[:, 1]), lambda q: (mid(q)[:, 2] > self.front_from) & (mid(q)[:, 1] > self.glass_front[0][1] - .03), self.rim_w + .003
        if self.glass_back:
            g = Outline(self.glass_back, mirror=True); yield 'back', lambda v: g(v[:, 0], v[:, 1]), lambda q: (mid(q)[:, 2] < self.back_from) & (mid(q)[:, 1] > self.glass_back[0][1] - .03) & (q.n[q.t].mean(1)[:, 2] < -.1), self.rim_w + .003
        # The side windows come last: what already belongs to the windscreen stays with it.
        s = self.facing(0, .07); edge = self.pillar(f, self.glass_front[0][1], self.glass_front[-1][1])
        for pts in self.glass_side:
            o = Outline(pts)
            def d(v, o=o):
                q = np.maximum(o(v[:, 2], v[:, 1]), v[:, 2] - edge(v[:, 1]))
                for z, y, lean, w in self.posts: q = np.maximum(q, w - np.abs(v[:, 2] - z - (v[:, 1] - y) * lean))
                return q
            yield 'side', d, lambda q: s(q) & (mid(q)[:, 1] > self.belt - .03), self.rim_w, lambda v, o=o: np.maximum(o(v[:, 2], v[:, 1]), v[:, 2] - edge(v[:, 1]))
    front_from = .1; back_from = -.8
    def gaps(self):
        s = self.facing(0, .3); f = self.facing(1, .25)
        # The line in front of the front window runs in the seal of the windscreen and is not seen.
        clear = lambda q: s(q) & ~((mid(q)[:, 1] > self.belt + .03) & (mid(q)[:, 2] > self.front_from + .1))
        for pts in self.doors: o = Outline(pts); yield (lambda v, o=o: o(v[:, 2], v[:, 1])), clear
        if self.hood: h = Outline(self.hood, mirror=True); yield lambda v: h(v[:, 0], v[:, 2]), lambda q: f(q) & (mid(q)[:, 2] > .8)
        if self.deck: d = Outline(self.deck, mirror=True); yield lambda v: d(v[:, 0], v[:, 2] + v[:, 1] - self.lid), lambda q: mid(q)[:, 2] < self.stern + .6
        for pts, end in self.splits: o = Outline(pts); yield (lambda v, o=o: o(v[:, 2], v[:, 1])), lambda q, end=end: s(q) & (np.sign(mid(q)[:, 2]) == end)
    # Openings: (points, name of material or number to hollow out, 'front' or 'rear', mirrored)
    openings = []
    def wrap(self, end):
        z = self.nose if end == 'front' else self.stern
        return (lambda v: v[:, 0] + np.maximum(0, z - v[:, 2]) * .9) if end == 'front' else (lambda v: v[:, 0] + np.maximum(0, v[:, 2] - z) * .9)
    def details(self, b, h):
        for pts, m, end, mirror in self.openings:
            o = Outline(pts, mirror=mirror); w = self.wrap(end); far = (lambda q: mid(q)[:, 2] > self.nose - .75) if end == 'front' else (lambda q: mid(q)[:, 2] < self.stern + .75)
            b = cut(b, lambda v: o(w(v), v[:, 1]), M[m] if isinstance(m, str) else m, lambda q: paint(q) & far(q))
        b = self.lights(b)
        if self.low: b = cut(b, lambda v: v[:, 1] - self.low, M['trim'], paint)
        return b
    def lights(self, b): return b
    def strip(self, b, y0, y1, a, c, m, within='red', end='rear'):
        w = self.wrap(end); return cut_all(b, [lambda v: y0 - v[:, 1], lambda v: v[:, 1] - y1, lambda v: a - w(v), lambda v: w(v) - c], M[m], M[within])
    hollow = {}
    def lamps_inside(self, b):
        out = []
        for m, (depth, face) in self.hollow.items():
            k = M[m] if isinstance(m, str) else m; pick = b.m == k
            if not pick.any(): continue
            e = border(b, pick); sign = np.sign(b.v[b.t[pick]].mean((0, 1))[2]); back = lambda q: q - np.array([.2, 0, sign]) * depth
            out.append(wall(b, e, back, M['gloss'])); floor = b.only(pick); floor.v = back(floor.v); floor.m[:] = M[face]; out.append(floor)
            if not isinstance(m, str): b.m[pick] = 98
        return out + self.inner(b)
    def inner(self, b): return []
    def at(self, s, y, end=1):
        """The place on the nose that is s along the lamp when followed round the corner."""
        x = np.linspace(0, .95, 80); z = self.depths(x, y, end); d = x + np.maximum(0, (self.nose - z) if end > 0 else (z - self.stern)) * .9
        k = int(np.argmax(d >= s)) if (d >= s).any() else len(x) - 1; k = max(k, 1); t = np.clip((s - d[k - 1]) / max(d[k] - d[k - 1], 1e-6), 0, 1)
        return float(x[k - 1] + (x[k] - x[k - 1]) * t), float(z[k - 1] + (z[k] - z[k - 1]) * t)
    def eye(self, x, y, r, back=.035, m='head', ring='chrome'):
        x, z = self.at(x, y); z -= back
        return [creased(lathe([(-.02, r * 1.2), (.004, r * 1.32), (.006, r * 1.14), (.002, r * 1.0)][::-1], 28, 2, m=M[ring]), 40).moved((x, y, z)), grow(lambda p: ball(p, (x, y, z), (r, r, r * .65)), (x - r * 1.5,) * 1 + (y - r * 1.5, z - r * 1.5), (x + r * 1.5, y + r * 1.5, z + r * 1.5), r / 3, relax=1, m=M[m])]
    def glowline(self, line, a, b, back, m, r=.0045, n=12):
        out = []
        for s in np.linspace(a, b, n): y = along(line, s); x, z = self.at(s, y); out.append((x - back * .25, y, z - back))
        return pipe(out, r, 6, M[m])
    def slat(self, y, x1, r=.006, back=.012, m='gloss', end=1, x0=0): return pipe([(x, y, self.depth(x, y, end) - end * back) for x in np.linspace(x0, x1, 9)], r, 6, M[m])
    def pipes(self, x, y, r=.036): return creased(lathe([(-.06, r * .95), (.0, r * 1.08), (.0, r * .92), (-.05, r * .86)], 24, 2, m=M['chrome']), 35).moved((x, y, self.depth(x, y + .05, -1) + .0), (1, 1, -1))
    def badge(self, y, end, r=.028): z = self.depth(0, y, end); return creased(lathe([(0, .0), (0, r), (.004, r * 1.14), (.007, r), (.007, .0)], 28, 2, m=M['chrome']), 30).moved((0, y, z + end * .001), (1, .8, end))
    def wipers(self, y, z):
        out = []
        for a, b in (((.05, .0), (.5, .1)), ((-.45, .0), (.02, .09))):
            p = [(a[0] + (b[0] - a[0]) * t, 0, 0) for t in np.linspace(0, 1, 6)]; q = []
            for (x, _, _), t in zip(p, np.linspace(0, 1, 6)): zz = z - t * .14; q.append((x, self.top(x, zz) + .012, zz))
            out.append(pipe(q, .006, 5, M['trim']))
        return out

class Hatch(Drawn):
    """A small friendly town car."""
    name = 'hatch'; base = 1.28; track = .77; R = .315; arch = .355; tyre = .205; rim = .232
    bounds = ((0, .1, -2.2), (1.0, 1.65, 2.2)); nose = 1.92; stern = -1.95; lid = 1.5; low = .275
    side_line = [(-1.86, .3), (-1.95, .45), (-1.97, .62), (-1.94, .85), (-1.88, 1.0), (-1.7, 1.02), (-.8, 1.0), (.8, .985), (1.0, .98), (1.35, .935), (1.7, .83), (1.88, .72), (1.98, .58), (2.0, .45), (1.97, .32), (1.86, .23), (1.6, .19), (0, .18), (-1.5, .2)]
    plan = [(-2.1, .5), (-1.98, .68), (-1.82, .79), (-1.5, .85), (-1.1, .868), (0, .86), (1.0, .865), (1.45, .84), (1.75, .75), (1.92, .62), (2.02, .48), (2.2, .2)]
    tumble = [(0, .86), (.2, .93), (.34, .985), (.55, 1.0), (.75, .995), (.92, .965), (1.02, .93), (1.2, .86)]
    shoulder = [(-2.0, .93), (-1.2, .9), (0, .85), (1.4, .8), (2.4, .72)]
    cabin_line = [(1.12, .92), (.7, 1.2), (.32, 1.41), (.0, 1.485), (-.45, 1.505), (-1.0, 1.485), (-1.45, 1.435), (-1.62, 1.37), (-1.78, 1.12), (-1.9, .95), (-1.8, .8), (0, .75), (1.05, .8)]
    cabin_wide = [(.6, .77), (.95, .74), (1.1, .71), (1.3, .645), (1.45, .575), (1.55, .52)]
    cabin_plan = [(-2.0, .84), (-1.6, .92), (-1.1, .98), (-.4, 1), (.4, .995), (.9, .965), (1.4, .9)]
    glass_side = [[(.84, 1.01), (.84, 1.01), (.55, 1.2), (.3, 1.355), (.02, 1.425), (-.45, 1.442), (-1.0, 1.42), (-1.38, 1.37), (-1.38, 1.37), (-1.42, 1.22), (-1.3, 1.13), (-.6, 1.055)]]
    posts = [(-.24, 1.0, .08, .036), (-1.02, 1.0, -.1, .034)]; belt = 1.0
    glass_front = [(0, 1.0), (.43, 1.005), (.63, 1.04), (.63, 1.04), (.585, 1.2), (.515, 1.385), (.515, 1.385), (.3, 1.41), (0, 1.417)]
    glass_back = [(0, 1.09), (.42, 1.095), (.6, 1.12), (.6, 1.12), (.58, 1.25), (.52, 1.375), (.52, 1.375), (.3, 1.39), (0, 1.395)]; back_from = -1.4
    doors = [[(.93, .33), (.96, .6), (.93, .9), (.87, 1.0), (.55, 1.23), (.27, 1.41), (-.27, 1.485), (-.27, 1.485), (-.245, 1.0), (-.26, .33), (-.26, .33)], [(-.26, .33), (-.26, .33), (-.245, 1.0), (-.27, 1.485), (-.27, 1.485), (-.95, 1.465), (-1.08, 1.2), (-1.08, .95), (-.95, .74), (-.88, .55), (-.88, .33), (-.88, .33)]]
    hood = [(0, 1.04), (.5, 1.03), (.7, .98), (.7, .98), (.69, 1.4), (.6, 1.7), (.4, 1.82), (0, 1.86)]
    deck = [(0, -1.55), (.52, -1.55), (.57, -1.6), (.6, -2.2), (.6, -2.5), (.55, -2.82), (.4, -2.88), (0, -2.885)]
    splits = [([(1.62, .5), (1.62, .5), (1.66, .64), (1.8, .69), (2.4, .7), (2.4, .7), (2.4, .1), (1.6, .1)], 1), ([(-1.62, .5), (-1.62, .5), (-1.66, .66), (-1.8, .7), (-2.4, .7), (-2.4, .7), (-2.4, .1), (-1.6, .1)], -1)]
    openings = [([(.42, .64), (.42, .64), (.47, .715), (.66, .775), (.9, .82), (1.0, .8), (1.0, .8), (.93, .72), (.75, .655), (.55, .63)], 'lens', 'front', False), ([(0, .64), (.3, .642), (.4, .655), (.4, .655), (.38, .685), (0, .695)], 90, 'front', True), ([(0, .29), (.42, .295), (.56, .33), (.56, .33), (.5, .47), (.35, .5), (0, .505)], 91, 'front', True),
        ([(.44, .84), (.44, .84), (.52, .81), (.98, .84), (1.04, .9), (1.02, .99), (.86, 1.01), (.52, .99), (.44, .95)], 'red', 'rear', False), ([(0, .1), (0, .47), (.45, .47), (.6, .4), (.8, .36), (1.1, .35), (1.1, .1), (1.1, .1)], 'trim', 'rear', False)]
    hollow = {'lens': (.05, 'gloss'), 90: (.04, 'mesh'), 91: (.05, 'mesh')}
    plate = (.4, .62); mirror = (.76, 1.0, .58); cabin_floor = (.5, -.08, -.92); handles = [(-.08, .89), (-.86, .91)]
    style = dict(n=5, twin=False, width=.034, dish=.018, twist=0.0, centre=.045)
    def lights(self, b):
        b = self.strip(b, .955, .97, .4, .98, 'tail'); b = self.strip(b, .87, .885, .4, .98, 'tail'); b = self.strip(b, .905, .935, .8, .97, 'left'); return self.strip(b, .905, .935, .56, .74, 'reverse')
    def inner(self, b): return self.eye(.56, .69, .032) + [self.slat(.668, .37, m='chrome', r=.004)] + [self.slat(y, .47, m='trim') for y in (.34, .39, .44)] + [self.glowline([(.6, .74), (.95, .795)], .66, .88, .02, 'left', .005)]
    def middle(self, h): return [self.badge(.735, 1), self.badge(.95, -1)] + self.wipers(1.0, 1.02)

class Sport(Drawn):
    """Low and wide, with the engine behind the seats."""
    name = 'sport'; base = 1.32; track = .83; R = .34; arch = .378; tyre = .285; rim = .27; crease = .006; dome = 0; flare = .036; ground = .11
    bounds = ((0, .05, -2.4), (1.12, 1.4, 2.45)); nose = 2.1; stern = -2.05; low = .19; bow_front = .24; bow_rear = .16; crown = .05; lower_k = .085; glass_k = .1; belt_k = .06
    side_line = [(-2.05, .3), (-2.16, .42), (-2.2, .6), (-2.19, .78), (-2.2, .9), (-2.17, .935), (-2.0, .925), (-1.5, .9), (-.8, .86), (.6, .8), (1.0, .785), (1.45, .76), (1.85, .66), (2.12, .53), (2.28, .4), (2.33, .3), (2.28, .2), (2.1, .14), (1.6, .125), (0, .12), (-1.6, .13)]
    plan = [(-2.35, .6), (-2.2, .78), (-2.05, .89), (-1.7, .955), (-1.3, .965), (-.7, .93), (0, .9), (.8, .915), (1.3, .945), (1.7, .915), (2.0, .82), (2.2, .68), (2.35, .5), (2.5, .2)]
    tumble = [(0, .88), (.15, .94), (.3, .985), (.5, 1.0), (.68, .985), (.8, .94), (.92, .87), (1.1, .78)]
    shoulder = [(-2.3, .8), (-1.3, .78), (0, .7), (1.3, .72), (2.4, .6)]
    cabin_line = [(1.32, .74), (.85, .97), (.42, 1.14), (.1, 1.21), (-.25, 1.225), (-.65, 1.195), (-1.15, 1.09), (-1.65, .96), (-1.95, .88), (-1.8, .7), (0, .62), (1.1, .66)]
    cabin_wide = [(.5, .78), (.8, .74), (.95, .69), (1.08, .61), (1.2, .5), (1.3, .42)]
    cabin_plan = [(-2.0, .62), (-1.5, .74), (-1.0, .87), (-.4, .985), (.2, 1), (.8, .97), (1.4, .9)]
    glass_side = [[(.98, .845), (.98, .845), (.6, 1.0), (.3, 1.105), (.0, 1.155), (-.3, 1.158), (-.62, 1.115), (-.98, 1.0), (-1.02, .955), (-.85, .905), (-.3, .87)]]; posts = [(-.5, .9, .25, .02)]; belt = .85
    glass_front = [(0, .835), (.42, .84), (.62, .87), (.62, .87), (.56, 1.0), (.46, 1.12), (.46, 1.12), (.25, 1.148), (0, 1.155)]
    glass_back = [(0, .985), (.28, .985), (.38, 1.0), (.38, 1.0), (.4, 1.06), (.38, 1.125), (.38, 1.125), (.2, 1.145), (0, 1.148)]; back_from = -.55
    doors = [[(.92, .3), (.95, .5), (.98, .7), (.95, .83), (.6, 1.02), (.3, 1.14), (-.1, 1.2), (-.45, 1.17), (-.45, 1.17), (-.55, .86), (-.62, .6), (-.56, .3), (-.56, .3)]]
    hood = [(0, 1.1), (.45, 1.1), (.63, 1.03), (.63, 1.03), (.66, 1.4), (.6, 1.8), (.42, 1.98), (0, 2.03)]
    deck = [(0, -1.42), (.4, -1.42), (.56, -1.5), (.62, -1.8), (.6, -2.1), (.5, -2.14), (0, -2.145)]; lid = .93
    openings = [([(.47, .565), (.47, .565), (.58, .625), (.86, .7), (1.24, .765), (1.24, .765), (1.12, .7), (.9, .625), (.66, .572)], 'lens', 'front', False), ([(0, .2), (.4, .2), (.5, .22), (.5, .22), (.44, .35), (.3, .37), (0, .375)], 90, 'front', True), ([(.56, .215), (.56, .215), (.98, .28), (1.08, .4), (1.08, .4), (.92, .44), (.66, .4)], 91, 'front', False),
        ([(0, .64), (.8, .64), (1.02, .66), (1.06, .7), (1.06, .7), (1.02, .79), (.8, .815), (0, .815)], 'gloss', 'rear', True), ([(0, .1), (0, .44), (.62, .44), (.74, .36), (.9, .32), (1.3, .3), (1.3, .1), (1.3, .1)], 'trim', 'rear', False)]
    hollow = {'lens': (.05, 'gloss'), 90: (.07, 'mesh'), 91: (.07, 'mesh')}
    plate = (.42, .53); mirror = (.76, .875, .62); cabin_floor = (.3, -.12, None); handles = [(-.36, .74)]; handle_in = 'gloss'
    style = dict(n=10, twin=False, width=.016, dish=.045, twist=.28, centre=.04)
    def extra(self, d, p):
        x, y, z = v3(p); ax = np.abs(x)
        # Air intakes behind the doors, and a tail that turns up.
        scoop = ball(turned(p * [0, 1, 1] + np.stack([ax, 0 * y, 0 * z], -1), (.955, .6, -.72), .32, 0), (0, 0, 0), (.055, .13, .2)); d = carve(d, scoop, .05)
        return join(d, box(p, (0, .955 - 1.0 * 0, -2.1), (.74, .012, .075), .012), .05)
    def lights(self, b):
        w = self.wrap('rear'); g = M['gloss']
        for x in (.6, .84):
            b = cut(b, lambda v: np.hypot(w(v) - x, v[:, 1] - .728) - .076, M['red'], lambda q: q.m == g); b = cut(b, lambda v: np.hypot(w(v) - x, v[:, 1] - .728) - .062, 95, lambda q: q.m == M['red']); b = cut(b, lambda v: np.hypot(w(v) - x, v[:, 1] - .728) - .046, 96, lambda q: q.m == 95)
            b.m[b.m == 95] = M['tail']; b.m[b.m == 96] = M['left'] if x > .7 else M['reverse']
        return b
    def inner(self, b): return self.eye(.76, .632, .024) + self.eye(.9, .664, .024) + [self.glowline([(.5, .576), (.7, .588), (.9, .634), (1.1, .702), (1.2, .745)], .53, 1.14, .014, 'head'), self.glowline([(.8, .672), (1.0, .72)], .84, .98, .02, 'left')] + [self.slat(y, .42, m='trim') for y in (.25, .3)]
    def fixed(self, h):
        out = [self.pipes(.16, .33, .042)]
        for x in (.3, .46, .62): out.append(block(.012, .1, .2, x, .23, -2.02, .004, M['trim']))
        return out
    def middle(self, h): return [self.badge(.555, 1, .024), self.badge(.87, -1, .024)]

class Taxi(Drawn):
    """An upright saloon from the eighties: flat sides, chrome, thick pillars."""
    name = 'taxi'; black_posts = False; crease = .004; waist = .008; dome = 0; base = 1.4; track = .74; R = .32; arch = .36; tyre = .195; rim = .19; flare = .012
    bounds = ((0, .1, -2.55), (1.0, 1.6, 2.55)); nose = 2.27; stern = -2.32; low = 0; bow_front = .05; bow_rear = .05; crown = .03; lower_k = .055; glass_k = .07; belt_k = .02
    side_line = [(-2.2, .34), (-2.33, .42), (-2.36, .6), (-2.35, .85), (-2.3, .955), (-2.2, .975), (-1.3, .985), (.9, .985), (1.1, .98), (1.6, .955), (2.1, .92), (2.25, .89), (2.29, .8), (2.3, .5), (2.24, .35), (2.0, .27), (0, .24), (-1.9, .26)]
    plan = [(-2.5, .7), (-2.36, .8), (-2.2, .85), (-1.7, .875), (-1.0, .885), (0, .888), (1.0, .885), (1.8, .87), (2.1, .85), (2.27, .81), (2.32, .77), (2.5, .6)]
    tumble = [(0, .9), (.25, .95), (.4, .985), (.6, 1.0), (.8, 1.0), (.93, .985), (1.0, .96), (1.2, .9)]
    shoulder = [(-2.5, .84), (0, .84), (2.5, .82)]
    cabin_line = [(1.16, .93), (.82, 1.16), (.46, 1.385), (.2, 1.435), (-.35, 1.45), (-.95, 1.43), (-1.12, 1.385), (-1.38, 1.17), (-1.62, .96), (-1.5, .8), (0, .75), (1.05, .8)]
    cabin_wide = [(.6, .8), (.95, .775), (1.1, .745), (1.3, .69), (1.42, .635), (1.5, .58)]
    cabin_plan = [(-1.8, .93), (-1.2, .97), (-.4, 1), (.6, 1), (1.3, .95)]
    glass_side = [[(.98, 1.03), (.98, 1.03), (.72, 1.19), (.47, 1.345), (.47, 1.345), (.1, 1.375), (-.4, 1.378), (-.98, 1.36), (-.98, 1.36), (-1.17, 1.2), (-1.36, 1.04), (-1.36, 1.04), (-.4, 1.035)]]; posts = [(-.26, 1.0, .03, .04), (-1.0, 1.0, .0, .03)]; belt = 1.02; rim_w = .016
    glass_front = [(0, 1.02), (.5, 1.025), (.66, 1.045), (.66, 1.045), (.63, 1.2), (.575, 1.365), (.575, 1.365), (.3, 1.382), (0, 1.388)]
    glass_back = [(0, 1.035), (.5, 1.04), (.64, 1.055), (.64, 1.055), (.61, 1.2), (.56, 1.355), (.56, 1.355), (.3, 1.37), (0, 1.375)]; back_from = -1.0
    doors = [[(1.04, .36), (1.04, .36), (1.06, .7), (1.04, 1.0), (.75, 1.2), (.46, 1.4), (.46, 1.4), (-.25, 1.435), (-.25, 1.435), (-.26, 1.0), (-.26, .36), (-.26, .36)], [(-.26, .36), (-.26, .36), (-.26, 1.0), (-.25, 1.435), (-.25, 1.435), (-1.0, 1.4), (-1.25, 1.2), (-1.42, 1.0), (-1.2, .85), (-1.03, .65), (-1.0, .36), (-1.0, .36)]]
    hood = [(0, 1.14), (.5, 1.13), (.72, 1.1), (.72, 1.1), (.735, 1.6), (.72, 2.16), (.72, 2.16), (.3, 2.19), (0, 2.19)]
    deck = [(0, -1.68), (.55, -1.68), (.68, -1.7), (.7, -2.25), (.69, -2.4), (.6, -2.72), (0, -2.73)]; lid = .975
    openings = [([(.36, .62), (.36, .62), (.36, .84), (.36, .84), (.77, .84), (.77, .84), (.77, .62), (.77, .62)], 'lens', 'front', False), ([(.785, .62), (.785, .62), (.785, .84), (.785, .84), (.93, .84), (.93, .84), (.93, .62), (.93, .62)], 'left', 'front', False), ([(0, .56), (.24, .56), (.24, .56), (.26, .86), (.26, .86), (.2, .905), (0, .91)], 90, 'front', True),
        ([(.42, .62), (.42, .62), (.42, .85), (.42, .85), (.95, .85), (.95, .85), (.95, .62), (.95, .62)], 'red', 'rear', False), ([(0, .3), (.55, .3), (.6, .32), (.6, .41), (0, .41)], 'trim', 'front', True)]
    hollow = {'lens': (.06, 'gloss'), 90: (.03, 'liner')}
    plate = (.5, .5); mirror = (.83, 1.03, .78); cabin_floor = (.5, .0, -.98); handles = [(-.08, .9), (-.83, .9)]; handle_in = 'chrome'; steel = True
    style = dict(n=5, twin=False, width=.04, dish=.02, twist=0, centre=.06)
    def lights(self, b):
        b = self.strip(b, .635, .72, .43, .6, 'reverse'); b = self.strip(b, .74, .835, .72, .94, 'left'); return self.strip(b, .74, .835, .43, .7, 'tail')
    def inner(self, b): return self.eye(.48, .73, .062, .05, ring='chrome') + self.eye(.67, .73, .05, .05, ring='chrome') + [self.slat(y, .235, .006, .012, 'chrome') for y in (.6, .64, .68, .72, .76, .8, .84)] + [pipe([(x, y, self.depth(min(x, .2), .72, 1) - .004) for x, y in ((.245, .565), (.25, .7), (.262, .86), (.2, .9), (.0, .905))], .012, 8, M['chrome']), block(.014, .32, .012, .0, .73, self.depth(0, .72, 1) - .004, .003, M['chrome'])]
    def spokes(self, lod):
        # Pressed steel wheel, painted, with a chrome cap.
        o = self.tyre / 2; r = self.rim; seg = 48 if lod == 0 else 20
        disc = lathe([(o - .012, 0), (o - .016, .07), (o - .04, .1), (o - .045, .12), (o - .018, .15), (o - .022, r - .018), (o - .03, r - .014)][::-1], seg, m=M['rim']); cap = lathe([(o + .016, 0), (o + .012, .03), (o + .002, .058), (o - .012, .066)][::-1], seg, m=M['chrome']); out = [disc, cap]
        if lod == 0: out += [lathe([(o - .012, 0), (o - .0125, .013)][::-1], 10, m=M['liner']).moved((-.012, np.cos(a) * .137, np.sin(a) * .137)) for a in np.arange(10) / 10 * 2 * np.pi]
        return together(out)
    def fixed(self, h):
        out = []
        # Chrome bumpers with a rubber strip, a trim line along the doors.
        for end, z0, y in ((1, 2.33, .455), (-1, -2.39, .47)):
            path = [(0, y, z0), (.4, y, z0 - end * .005), (.74, y, z0 - end * .03), (.86, y, z0 - end * .09), (.905, y, z0 - end * .22), (.905, y, z0 - end * .5)]; c = np.stack([curve([(p[0], p[2]) for p in path], n=5)[:, 0], np.full(26, y), curve([(p[0], p[2]) for p in path], n=5)[:, 1]], 1)
            bar = pipe(c, .058, 12, M['chrome']).moved((0, 0, 0)); bar.v[:, 1] = y + (bar.v[:, 1] - y) * 1.0; out.append(bar); d = c.copy(); g = np.gradient(c[:, [0, 2]], axis=0); g /= np.linalg.norm(g, axis=1, keepdims=True); d[:, 0] += g[:, 1] * -end * .05 * 1; d[:, 2] += g[:, 0] * end * .05; out.append(pipe(d, .018, 8, M['trim']))
        zs = np.concatenate([np.linspace(-.98, 1.0, 14)]); out.append(pipe([(self.skin(z, .62) + .002, .62, z) for z in zs], .009, 6, M['chrome']))
        zs = np.linspace(-1.36, 1.0, 14); out.append(pipe([(self.skin(z, 1.004) - .004, 1.008, z) for z in zs], .006, 6, M['chrome']))
        return out
    def middle(self, h): return [self.badge(.9, -1, .026), creased(lathe([(0, .0), (0, .03), (.004, .034), (.007, .03), (.007, 0)], 24, 2, m=M['chrome']), 30).moved((0, .955, 2.2))]

class Offroad(Drawn):
    """A square 4x4 with everything bolted on."""
    name = 'offroad'; black_posts = False; crease = .003; waist = .004; dome = 0; base = 1.38; track = .8; R = .4; arch = .46; tyre = .27; rim = .225; flare = 0; clad = True
    bounds = ((0, .25, -2.35), (1.1, 2.1, 2.35)); nose = 2.06; stern = -2.05; low = 0; bow_front = .03; bow_rear = .02; crown = .02; lower_k = .05; glass_k = .06; belt_k = .015
    side_line = [(-2.02, .52), (-2.02, .52), (-2.07, .7), (-2.08, 1.24), (-2.08, 1.24), (-1.0, 1.265), (.9, 1.265), (1.1, 1.245), (2.0, 1.17), (2.08, 1.12), (2.1, .95), (2.1, .6), (2.1, .6), (1.95, .5), (0, .47), (-1.8, .48)]
    plan = [(-2.3, .85), (-2.08, .9), (-1.9, .915), (0, .92), (1.4, .915), (1.9, .9), (2.05, .875), (2.12, .85), (2.3, .7)]
    tumble = [(.2, .96), (.5, .985), (.7, 1.0), (1.1, 1.0), (1.25, .985), (1.4, .96)]
    shoulder = [(-2.5, 1.14), (0, 1.14), (2.5, 1.1)]
    cabin_line = [(1.02, 1.2), (.82, 1.48), (.62, 1.77), (.62, 1.77), (.4, 1.85), (-1.0, 1.875), (-1.95, 1.855), (-2.04, 1.79), (-2.075, 1.5), (-2.07, 1.15), (-1.9, 1.0), (0, .95), (.95, 1.05)]
    cabin_wide = [(.8, .85), (1.2, .845), (1.4, .825), (1.75, .775), (1.9, .74)]
    cabin_plan = [(-2.2, .98), (-1, 1), (.5, 1), (1.2, .97)]
    glass_side = [[(.78, 1.31), (.78, 1.31), (.7, 1.45), (.53, 1.72), (.53, 1.72), (-.4, 1.745), (-1.9, 1.735), (-1.9, 1.735), (-1.93, 1.33), (-1.93, 1.33), (-.4, 1.31)]]; posts = [(-.2, 1.3, .0, .045), (-1.06, 1.3, .0, .05)]; belt = 1.3; rim_w = .018
    glass_front = [(0, 1.3), (.6, 1.305), (.72, 1.32), (.72, 1.32), (.7, 1.5), (.665, 1.715), (.665, 1.715), (.3, 1.735), (0, 1.74)]; front_from = .4
    glass_back = [(0, 1.34), (.55, 1.34), (.62, 1.35), (.62, 1.35), (.61, 1.5), (.59, 1.69), (.59, 1.69), (.3, 1.7), (0, 1.705)]; back_from = -1.9
    doors = [[(.9, .6), (.9, .6), (.93, .9), (.9, 1.24), (.78, 1.45), (.58, 1.79), (.58, 1.79), (-.2, 1.8), (-.2, 1.8), (-.2, .6), (-.2, .6)], [(-.2, .6), (-.2, .6), (-.2, 1.8), (-.2, 1.8), (-1.06, 1.8), (-1.06, 1.8), (-1.06, 1.0), (-.98, .8), (-.9, .6), (-.9, .6)]]
    hood = [(0, 1.04), (.6, 1.03), (.78, 1.02), (.78, 1.02), (.785, 1.5), (.77, 2.0), (.77, 2.0), (.3, 2.03), (0, 2.03)]
    openings = [([(0, .82), (.42, .82), (.5, .84), (.5, .84), (.5, 1.06), (.5, 1.06), (.42, 1.085), (0, 1.085)], 'gloss', 'front', True), ([(.52, .82), (.52, .82), (.52, 1.085), (.52, 1.085), (.8, 1.085), (.8, 1.085), (.8, .82), (.8, .82)], 'trim', 'front', False),
        ([(.72, .84), (.72, .84), (.72, 1.14), (.72, 1.14), (.86, 1.14), (.86, 1.14), (.86, .84), (.86, .84)], 'red', 'rear', False)]
    plate = (.72, .82); mirror = (.88, 1.33, .72); cabin_floor = (.82, .0, -.95); handles = [(-.05, 1.16), (-.92, 1.16)]; handle_in = 'trim'
    style = dict(n=6, twin=False, width=.036, dish=.012, twist=0, centre=.06)
    def lights(self, b):
        w = self.wrap('front'); t = M['trim']; b = cut(b, lambda v: np.hypot(w(v) - .66, v[:, 1] - .955) - .112, M['chrome'], lambda q: q.m == t); b = cut(b, lambda v: np.hypot(w(v) - .66, v[:, 1] - .955) - .1, M['lens'], lambda q: q.m == M['chrome'])
        b = self.strip(b, 1.0, 1.06, .73, .85, 'left'); b = self.strip(b, .86, .9, .73, .85, 'reverse'); return self.strip(b, 1.075, 1.125, .73, .85, 'tail')
    hollow = {'lens': (.05, 'chrome')}
    def inner(self, b):
        out = self.eye(.66, .955, .04, .04, ring='gloss'); z = self.depth(.66, .955, 1); out.append(pipe([(.66 + np.cos(a) * .088, .955 + np.sin(a) * .088, z - .008) for a in np.linspace(0, 2 * np.pi, 33)[:-1]], .0055, 6, M['head'], True))
        for x in np.linspace(.06, .42, 5): out.append(block(.03, .2, .03, x, .955, self.depth(x, .95, 1) + .004, .006, M['paint']))
        out.append(block(.09, .035, .03, .82, 1.135, 1.9, .006, M['left'])); return out
    def fixed(self, h):
        out = [grow(lambda p: box(p, (0, .64, 2.16), (.93, .095, .1), .03), (0, .5, 2.0), (1.0, .8, 2.3), .024, half=True, relax=1, m=M['trim']), grow(lambda p: box(p, (0, .64, -2.13), (.93, .09, .08), .03), (0, .5, -2.3), (1.0, .8, -2.0), .024, half=True, relax=1, m=M['trim'])]
        for c in (self.base, -self.base):
            f = lambda p: np.maximum(np.maximum(np.abs(np.hypot(v3(p)[1] - self.R, v3(p)[2] - c) - self.arch - .012) - .028, np.abs(v3(p)[0] - .93) - .055), .5 - v3(p)[1]) - .008
            out.append(grow(f, (.82, .45, c - .6), (1.05, 1.0, c + .6), .013 if h < .03 else .04, relax=3, m=M['trim']))
        out.append(pipe([(.96, .47, z) for z in np.linspace(-.82, .82, 9)], .045, 10, M['trim'])); out.append(pipe([(.7, 1.96, z) for z in np.linspace(-1.85, .3, 6)], .018, 8, M['trim']))
        for z in (-1.75, -.8, .2): out.append(block(.03, .1, .05, .7, 1.905, z, .005, M['trim']))
        out.append(creased(lathe([(-.03, .03), (.0, .05), (.012, .046), (.014, 0)][::-1], 20, 2, m=M['chrome']), 40).moved((.42, .66, 2.262))); out.append(creased(lathe([(0, 0), (.004, .038), (.012, .042)][::-1], 20, 2, m=M['head']), 40).moved((.42, .66, 2.266)))
        for x in (.62,): out.append(block(.06, .09, .06, x, .66, 2.27, .01, M['caliper']))
        return out
    def middle(self, h):
        out = [block(1.42, .025, .05, 0, 1.96, z, .006, M['trim']) for z in np.linspace(-1.7, .2, 7)]
        w = self.wheel(1); out.append(w.turned(-np.pi / 2, 1).moved((-.12, 1.12, -2.2))); out.append(grow(lambda p: drum(p, (-.12, 1.12, -2.2), .3, .125, 2, .03), (-.5, .75, -2.4), (.25, 1.5, -2.0), .035, relax=1, m=M['trim'])); return out

class Suv(Drawn):
    """A tall family car."""
    name = 'suv'; bright = 'gloss'; base = 1.36; track = .82; R = .37; arch = .418; tyre = .24; rim = .272; clad = True
    bounds = ((0, .1, -2.45), (1.08, 1.95, 2.45)); nose = 2.15; stern = -2.18; low = .36; lid = 1.5; crown = .035
    side_line = [(-2.1, .42), (-2.22, .55), (-2.25, .75), (-2.23, 1.0), (-2.18, 1.14), (-2.0, 1.16), (-1.0, 1.13), (.8, 1.1), (1.0, 1.09), (1.5, 1.03), (1.95, .93), (2.15, .82), (2.23, .66), (2.22, .48), (2.12, .35), (1.8, .29), (0, .27), (-1.8, .31)]
    plan = [(-2.4, .62), (-2.25, .78), (-2.1, .87), (-1.7, .925), (-1.2, .938), (0, .93), (1.2, .935), (1.7, .915), (2.0, .85), (2.16, .75), (2.26, .62), (2.45, .3)]
    tumble = [(0, .88), (.3, .94), (.45, .985), (.65, 1.0), (.88, .995), (1.05, .965), (1.15, .93), (1.35, .87)]
    shoulder = [(-2.4, 1.03), (-1.2, 1.0), (0, .96), (1.4, .93), (2.4, .85)]
    cabin_line = [(1.2, 1.03), (.78, 1.33), (.42, 1.57), (.1, 1.67), (-.4, 1.7), (-1.1, 1.68), (-1.8, 1.62), (-1.98, 1.55), (-2.1, 1.3), (-2.18, 1.1), (-2.0, .95), (0, .9), (1.1, .95)]
    cabin_wide = [(.7, .84), (1.1, .8), (1.3, .75), (1.5, .685), (1.65, .61), (1.75, .56)]
    cabin_plan = [(-2.3, .86), (-1.8, .93), (-1.1, .985), (-.4, 1), (.4, .995), (.9, .965), (1.4, .9)]
    glass_side = [[(.92, 1.14), (.92, 1.14), (.62, 1.34), (.4, 1.49), (.1, 1.585), (-.4, 1.612), (-1.1, 1.592), (-1.68, 1.535), (-1.68, 1.535), (-1.78, 1.36), (-1.6, 1.25), (-.6, 1.18)]]; posts = [(-.25, 1.1, .08, .04), (-1.12, 1.1, -.1, .036)]; belt = 1.12
    glass_front = [(0, 1.12), (.45, 1.125), (.68, 1.16), (.68, 1.16), (.625, 1.35), (.55, 1.555), (.55, 1.555), (.3, 1.585), (0, 1.592)]
    glass_back = [(0, 1.22), (.45, 1.225), (.64, 1.25), (.64, 1.25), (.61, 1.4), (.55, 1.545), (.55, 1.545), (.3, 1.565), (0, 1.572)]; back_from = -1.75
    doors = [[(.98, .45), (1.0, .7), (.98, 1.0), (.92, 1.13), (.62, 1.36), (.36, 1.55), (-.28, 1.67), (-.28, 1.67), (-.255, 1.1), (-.27, .45), (-.27, .45)], [(-.27, .45), (-.27, .45), (-.255, 1.1), (-.28, 1.67), (-.28, 1.67), (-1.05, 1.65), (-1.2, 1.4), (-1.22, 1.1), (-1.02, .88), (-.92, .65), (-.92, .45), (-.92, .45)]]
    hood = [(0, 1.1), (.5, 1.09), (.76, 1.03), (.76, 1.03), (.76, 1.5), (.68, 1.88), (.45, 2.0), (0, 2.04)]
    deck = [(0, -1.85), (.55, -1.85), (.62, -1.95), (.66, -2.5), (.66, -2.75), (.6, -2.98), (0, -3.0)]
    openings = [([(.36, .8), (.36, .8), (.4, .845), (.7, .885), (1.12, .945), (1.12, .945), (1.04, .87), (.8, .82), (.55, .795)], 'lens', 'front', False), ([(0, .57), (.36, .58), (.42, .62), (.42, .62), (.36, .79), (.28, .84), (0, .845)], 90, 'front', True), ([(.58, .52), (.58, .52), (.8, .55), (.93, .66), (.93, .66), (.8, .7), (.62, .66)], 91, 'front', False), ([(0, .1), (0, .5), (.5, .5), (.7, .46), (1.2, .45), (1.2, .1), (1.2, .1)], 'trim', 'front', False),
        ([(.34, 1.0), (.34, 1.0), (.5, .99), (1.12, .98), (1.12, .98), (1.1, 1.06), (.9, 1.09), (.5, 1.08), (.34, 1.06)], 'red', 'rear', False), ([(0, .1), (0, .6), (.5, .6), (.7, .52), (1.3, .5), (1.3, .1), (1.3, .1)], 'trim', 'rear', False)]
    hollow = {'lens': (.05, 'gloss'), 90: (.045, 'mesh'), 91: (.05, 'mesh')}
    plate = (.5, .8); mirror = (.84, 1.13, .64); cabin_floor = (.66, -.05, -.98); handles = [(-.06, .99), (-.93, 1.01)]
    style = dict(n=5, twin=True, width=.026, dish=.02, twist=0, centre=.055)
    def lights(self, b):
        b = self.strip(b, 1.055, 1.07, .34, 1.08, 'tail'); b = self.strip(b, 1.0, 1.012, .34, 1.08, 'tail'); b = self.strip(b, 1.022, 1.046, .82, 1.05, 'left'); return self.strip(b, 1.022, 1.046, .5, .7, 'reverse')
    def inner(self, b): return self.eye(.5, .83, .02) + self.eye(.62, .84, .02) + [self.slat(y, .37 - abs(y - .68) * .2, m='gloss') for y in (.61, .65, .69, .73, .77, .81)] + [self.glowline([(.4, .845), (.7, .875), (1.1, .938)], .44, 1.05, .014, 'head'), self.glowline([(.7, .85), (1.0, .893)], .76, .95, .022, 'left', .005)]
    def fixed(self, h): return [pipe([(.62, self.top(.62, z) + (.02 if abs(z + .7) < .85 else -.004), z) for z in np.linspace(-1.6, .2, 13)], .012, 6, M['chrome'])]
    def middle(self, h): return self.wipers(1.1, 1.08) + [self.badge(.72, 1, .034), self.badge(1.13, -1, .03)]

class Van(Drawn):
    """A delivery van with a short bonnet."""
    name = 'van'; black_posts = False; crease = .004; waist = .01; dome = 0; base = 1.6; track = .83; R = .36; arch = .405; tyre = .225; rim = .2; flare = .01
    bounds = ((0, .1, -2.8), (1.12, 2.4, 2.75)); nose = 2.42; stern = -2.55; low = .33; crown = .02; bow_front = .12; bow_rear = .02; lower_k = .06; glass_k = .07; belt_k = .03
    side_line = [(-2.52, .4), (-2.52, .4), (-2.6, .5), (-2.61, 1.0), (-2.6, 2.0), (-2.56, 2.12), (-2.4, 2.15), (0, 2.16), (.5, 2.14), (.85, 2.05), (1.15, 1.8), (1.55, 1.4), (1.8, 1.16), (2.1, 1.06), (2.4, .92), (2.52, .76), (2.53, .55), (2.45, .38), (2.1, .3), (0, .28), (-2.2, .3)]
    plan = [(-2.8, .85), (-2.6, .95), (-2.4, .97), (0, .975), (1.0, .972), (1.7, .95), (2.1, .9), (2.4, .78), (2.55, .64), (2.75, .35)]
    tumble = [(0, .92), (.3, .96), (.5, .99), (.8, 1.0), (1.2, .985), (1.7, .945), (2.1, .905), (2.3, .88)]
    shoulder = [(-2.7, 1.08), (2.7, 1.0)]
    cabin_line = [(.2, 1.2), (.2, 1.2), (.2, 1.6), (.2, 1.6), (-.3, 1.6), (-.3, 1.6), (-.3, 1.2), (-.3, 1.2)]; cabin_wide = [(0, .5), (3, .5)]; cabin_plan = [(-3, 1), (3, 1)]
    glass_side = [[(1.52, 1.2), (1.52, 1.2), (1.25, 1.5), (.98, 1.78), (.88, 1.84), (.55, 1.86), (.55, 1.86), (.52, 1.22), (.52, 1.22)]]; belt = 1.2
    glass_front = [(0, 1.235), (.55, 1.24), (.8, 1.27), (.8, 1.27), (.79, 1.5), (.75, 1.86), (.75, 1.86), (.4, 1.9), (0, 1.905)]; front_from = .75
    glass_back = [(.06, 1.35), (.06, 1.35), (.06, 1.85), (.06, 1.85), (.68, 1.84), (.68, 1.84), (.7, 1.35), (.7, 1.35)]; back_from = -2.4
    doors = [[(1.3, .45), (1.32, .8), (1.6, 1.05), (1.58, 1.17), (1.2, 1.6), (.9, 1.9), (.45, 1.93), (.45, 1.93), (.42, 1.0), (.42, .45), (.42, .45)], [(.36, .45), (.36, .45), (.38, 1.98), (.38, 1.98), (-.75, 1.98), (-.75, 1.98), (-.77, .45), (-.77, .45)]]
    hood = [(0, 1.72), (.55, 1.7), (.8, 1.62), (.8, 1.62), (.78, 1.95), (.68, 2.25), (.45, 2.35), (0, 2.38)]
    openings = [([(.44, .8), (.44, .8), (.47, .9), (.66, .965), (.95, 1.03), (1.1, 1.05), (1.1, 1.05), (1.06, .93), (.85, .83), (.6, .79)], 'lens', 'front', False), ([(0, .8), (.36, .8), (.41, .82), (.41, .82), (.4, .9), (0, .92)], 90, 'front', True), ([(0, .4), (.55, .4), (.66, .43), (.66, .43), (.6, .6), (0, .62)], 91, 'front', True), ([(0, .1), (0, .72), (.6, .74), (.9, .68), (1.4, .6), (1.4, .1), (1.4, .1)], 'trim', 'front', False),
        ([(.83, .82), (.83, .82), (.83, 1.32), (.83, 1.32), (.985, 1.32), (.985, 1.32), (.985, .82), (.985, .82)], 'red', 'rear', False), ([(0, .1), (0, .5), (1.4, .5), (1.4, .1)], 'trim', 'rear', False)]
    hollow = {'lens': (.05, 'gloss'), 90: (.04, 'mesh'), 91: (.05, 'mesh')}
    plate = (.51, .62); mirror = (.93, 1.2, 1.3); cabin_floor = (.86, .52, None); handles = [(.62, 1.08), (.2, 1.08)]; handle_in = 'trim'
    style = dict(n=6, twin=False, width=.045, dish=.01, twist=0, centre=.07)
    def panes(self):
        for n, d, w, r in super().panes():
            if n == 'back': o = Outline(self.glass_back); d = lambda v, o=o: o(v[:, 0], v[:, 1])
            yield n, d, w, r
    def gaps(self):
        yield from super().gaps(); back = lambda q: (q.n[q.t].mean(1)[:, 2] < -.5) & (mid(q)[:, 2] < -2.3); o = Outline([(-.3, .55), (-.3, .55), (-.3, 2.05), (-.3, 2.05), (.8, 2.05), (.8, 2.05), (.8, .55), (.8, .55)]); yield lambda v: o(v[:, 0], v[:, 1]), back; yield lambda v: v[:, 0] - .004, back
        rail = Outline([(-2.35, 1.13), (-2.35, 1.13), (-2.35, 1.17), (-2.35, 1.17), (-.77, 1.17), (-.77, 1.17), (-.77, 1.13), (-.77, 1.13)]); yield lambda v: rail(v[:, 2], v[:, 1]), self.facing(0, .3)
    def lights(self, b):
        b = self.strip(b, 1.2, 1.3, .83, 1.0, 'left'); b = self.strip(b, .84, .93, .83, 1.0, 'reverse'); return self.strip(b, 1.0, 1.17, .85, .97, 'tail')
    def inner(self, b): return self.eye(.6, .87, .04, .045) + [self.slat(.86, .39, m='chrome', r=.006)] + [self.slat(y, .56, m='trim') for y in (.45, .51, .57)] + [self.glowline([(.6, .93), (1.05, 1.02)], .72, .98, .025, 'left', .007)]
    def fixed(self, h): return [grow(lambda p: box(p, (.985, .72, -.7), (.012, .035, 1.0), .01), (.95, .66, -1.75), (1.02, .78, .35), .02, relax=1, m=M['trim'])]
    def middle(self, h): return self.wipers(1.2, 1.7) + [self.badge(.99, 1, .036)]

class Truck(Drawn):
    """A box truck: a cab over the engine and a big white box behind it."""
    name = 'truck'; black_posts = False; crease = 0; waist = 0; dome = 0; base = 2.5; track = .95; R = .48; arch = .56; tyre = .28; rim = .27; flare = 0
    bounds = ((0, .3, 1.35), (1.25, 2.9, 3.95)); nose = 3.66; stern = -9; low = .62; crown = .02; bow_front = .1; bow_rear = 0; lower_k = .08; glass_k = .05; belt_k = .02
    side_line = [(1.62, .55), (1.62, .55), (1.6, 2.5), (1.6, 2.5), (1.75, 2.66), (2.9, 2.68), (3.18, 2.58), (3.42, 2.05), (3.62, 1.55), (3.74, 1.2), (3.78, .8), (3.74, .52), (3.6, .45), (2.0, .48)]
    plan = [(1.0, 1.08), (3.0, 1.09), (3.4, 1.06), (3.65, .98), (3.78, .86), (3.95, .6)]; tumble = [(0, .97), (.5, .99), (1.0, 1.0), (1.5, .99), (2.2, .95), (2.7, .91)]
    shoulder = [(0, 1.4), (4, 1.35)]
    cabin_line = [(2.2, 1.2), (2.2, 1.2), (2.2, 1.6), (2.2, 1.6), (1.9, 1.6), (1.9, 1.6), (1.9, 1.2), (1.9, 1.2)]; cabin_wide = [(0, .5), (3, .5)]; cabin_plan = [(-3, 1), (4, 1)]
    glass_side = [[(3.38, 1.55), (3.38, 1.55), (3.28, 1.9), (3.05, 2.36), (3.05, 2.36), (2.1, 2.38), (2.1, 2.38), (2.08, 1.56), (2.08, 1.56)]]; belt = 1.55
    glass_front = [(0, 1.5), (.7, 1.5), (.93, 1.52), (.93, 1.52), (.92, 1.9), (.87, 2.36), (.87, 2.36), (.4, 2.4), (0, 2.405)]; front_from = 2.9
    doors = [[(3.4, .72), (3.42, 1.1), (3.45, 1.5), (3.33, 1.9), (3.08, 2.42), (3.08, 2.42), (2.0, 2.45), (2.0, 2.45), (1.98, 1.1), (1.98, 1.1), (2.3, 1.0), (2.9, 1.0), (3.12, .72)]]
    openings = [([(.6, .74), (.6, .74), (.62, .9), (.8, .95), (1.1, .97), (1.1, .97), (1.1, .78), (1.1, .78), (.85, .73)], 'lens', 'front', False), ([(0, 1.02), (.7, 1.02), (.78, 1.05), (.78, 1.05), (.74, 1.3), (0, 1.33)], 90, 'front', True), ([(0, .1), (0, .72), (.5, .72), (.6, .69), (1.4, .69), (1.4, .1)], 'trim', 'front', False)]
    hollow = {'lens': (.05, 'gloss'), 90: (.05, 'liner')}
    plate = None; mirror = None; cabin_floor = (1.2, 2.35, None); handles = [(2.18, 1.42)]; handle_in = 'trim'; style = dict(n=8, twin=False, width=.05, dish=-.03, twist=0, centre=.1)
    axles = [2.5, -2.3]
    def inner(self, b): return self.eye(.72, .84, .05, .045) + self.eye(.9, .85, .04, .045, 'left') + [self.slat(y, .7, m='gloss', r=.012) for y in (1.08, 1.14, 1.2, 1.26)]
    def fixed(self, h):
        out = [block(.05, .5, .2, 1.2, 2.0, 3.42, .03, M['trim']), pipe([(1.03, 2.32, 3.2), (1.14, 2.32, 3.34), (1.18, 2.25, 3.4)], .014, 6, M['trim']), pipe([(1.05, 1.72, 3.42), (1.14, 1.74, 3.42), (1.18, 1.78, 3.42)], .014, 6, M['trim'])]
        # The box with its corner posts, the frame, tanks, mudguards and the lamps at the back.
        out += [block(1.17, 2.55, 5.3, .585, 2.27, -1.22, .03, M['cloth']), block(.05, 2.56, .05, 1.165, 2.27, 1.42, .01, M['steel']), block(.05, 2.56, .05, 1.165, 2.27, -3.86, .01, M['steel']), block(1.18, .06, 5.34, .59, 3.54, -1.22, .01, M['steel']), block(1.18, .09, 5.34, .59, .98, -1.22, .01, M['steel']), block(.12, .24, 6.9, .42, .78, -.3, .01, M['trim'])]
        out += [block(.5, .5, 1.0, .82, .7, .55, .06, M['steel']), block(.05, .5, 1.5, 1.12, .7, -.55, .01, M['trim']), block(.34, .02, 1.3, .95, 1.0, -2.3, .005, M['trim']), block(1.12, .12, .1, .56, .62, -3.8, .01, M['trim']), block(.3, .1, .03, .85, .78, -3.88, .006, M['red']), block(.14, .08, .02, .93, .78, -3.897, .004, M['tail']), block(.09, .08, .02, .76, .78, -3.897, .004, M['left']), block(.008, 2.3, .012, .01, 2.27, -3.878, .002, M['gap'])]
        for x in (.3, .8): out.append(pipe([(x, 1.1, -3.9), (x, 3.4, -3.9)], .014, 6, M['steel']))
        return out
    def plates(self): return together([block(.5, .11, .008, 0, .55, 3.79, .002, M['plate']), block(.5, .11, .008, 0, .62, -3.86, .002, M['plate'])])
    def middle(self, h): return self.wipers(1.45, 3.5)

DESIGNS = {c.name: c for c in (Sedan, Hatch, Sport, Taxi, Offroad, Suv, Van, Truck)}

def finish(car, mesh):
    """Drops what was only marked for cutting."""
    t = mesh.t; ok = (mesh.m < 90) & (t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])
    _, first = np.unique(np.sort(t, 1), axis=0, return_index=True); once = np.zeros(len(t), bool); once[first] = True
    return mesh.only(ok & once)

def lettered(b):
    """Number plates need no soft shade. They store how high up the plate a point is, so the game can write on them."""
    for end in (1, -1):
        t = (b.m == M['plate']) & (b.v[b.t].mean(1)[:, 2] * end > 0); k = np.unique(b.t[t])
        if len(k): y = b.v[k, 1]; b.ao[k] = (y - y.min()) / max(y.max() - y.min(), 1e-6)

# Triangles for the body and for each wheel, at three distances. Only the player's cars need the first.
BUDGET = [(92000, 13000), (10500, 900), (1700, 120), (420, 44)]

if __name__ == '__main__':
    from pack import preview, bake, write
    import time
    args = sys.argv[1:]; look = 'look' in args; names = [a for a in args if a != 'look'] or list(DESIGNS)
    for name in names:
        t = time.time(); c = DESIGNS[name](); c.setup(); lods = []
        steps = [(.016, 0, 0)] if look else [(.016, 0, 0), (.045, 1, 1), (.085, 2, 2), (.15, 2, 2)]
        for k, (h, lod, w) in enumerate(steps):
            if k == 0 and name in ('hatch', 'suv', 'van', 'truck') and not look: continue
            body = thin(finish(c, c.build(h, lod)), BUDGET[k][0]); wheel = thin(c.wheel(w if not look else 0), BUDGET[k][1]); lods.append((k, body, wheel))
            print(name, k, 'body', len(body.t), 'wheel', len(wheel.t), round(time.time() - t, 1), 's', flush=True)
        if look: preview(name, c, lods[0][1], lods[0][2], MATERIALS); continue
        done = [(k, *bake(c, b, w)) for k, b, w in lods]
        for _, b, _ in done: lettered(b)
        write(name, c, done, MATERIALS); print(name, 'done', round(time.time() - t, 1), 's', flush=True)
