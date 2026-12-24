"""
Builds the inside of the four cars you can drive: python art/cabins.py [look] [name ...]
Pillars, roof and doors are grown from the car's own body, so they always fit its windows.
Positions are given for the sedan; other cars move the whole cabin up, down, forwards or back.
"""
import sys, os
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import *
import cars
from cars import DESIGNS, finish

NAMES = ['dash', 'soft', 'lining', 'accent', 'gloss', 'black', 'chrome', 'carpet', 'cloth', 'thread', 'mirror', 'metal', 'red', 'belt']
C = {n: k for k, n in enumerate(NAMES)}
# How far each cabin is moved: up, ahead. The same numbers stand in src/sim/car/garage.ts.
SHIFT = {'sedan': (0, 0), 'sport': (-.13, 0), 'taxi': (.03, -.02), 'offroad': (.35, -.06)}
LOOKS = {n: v for n, v in dict(dash=((.022, .023, .026), .75, 0), soft=((.05, .04, .034), .55, 0), lining=((.32, .31, .29), .95, 0), accent=((.45, .46, .48), .3, 1), gloss=((.006, .006, .007), .1, 0), black=((.01, .01, .011), .6, 0), chrome=((.75, .76, .78), .12, 1), carpet=((.015, .015, .016), 1, 0), cloth=((.035, .033, .032), .95, 0), thread=((.35, .3, .24), .8, 0), mirror=((.7, .75, .8), .02, 1), metal=((.4, .4, .41), .35, 1), red=((.5, .01, .01), .4, 0), belt=((.02, .02, .022), .8, 0)).items()}

class Cabin:
    def __init__(self, name):
        self.car = c = DESIGNS[name](); c.setup(); self.name = name; self.up, self.ahead = SHIFT[name]; self.wood = name == 'taxi'; self.sport = name == 'sport'; self.old = name in ('taxi', 'offroad')
        self.belt = getattr(c, 'belt', 1.0); self.rear = c.cabin_floor[2]
    def P(self, p): return p - np.array([0, self.up, self.ahead])
    def fit(self, d, p, gap=.03): return meet(d, self.car.body(p) + gap, .006)

    # The shell, seen from inside --------------------------------------------------------------
    def lining(self):
        """Roof and pillars: the painted skin of the car between its windows, moved in and turned round."""
        c = self.car; b, _ = c.shell(.03, 1); paint = np.isin(b.m, [cars.M['paint'], cars.M['gloss'], cars.M['gap']]); y = b.v[b.t].mean(1)[:, 1]; z = b.v[b.t].mean(1)[:, 2]
        low = self.belt - .03; end = c.back_from - .75 if hasattr(c, 'back_from') else -1.95
        b = cut(b, lambda v: low - v[:, 1], 80, lambda q: np.isin(q.m, [cars.M['paint'], cars.M['gloss'], cars.M['gap']])); b = cut(b, lambda v: np.maximum(v[:, 2] - .98 - self.ahead * 0, -2.3 - v[:, 2]), 81, lambda q: q.m == 80)
        pick = b.m == 81; e = border(b, pick); on = set(e.ravel().tolist()); q = b.only(pick); q.v = q.v - q.n * .034; q.t = q.t[:, ::-1]; q.n = -q.n; q.m[:] = C['lining']
        a, d = b.v[e] - b.n[e] * .006, b.v[e] - b.n[e] * .034; v = np.stack([a[:, 1], a[:, 0], d[:, 0], d[:, 1]], 1).reshape(-1, 3); k = np.arange(len(e))[:, None] * 4; w = Mesh(v, np.concatenate([k + [0, 1, 2], k + [0, 2, 3]]), None, C['lining'])
        # The ledge under the windows is dark, like the doors.
        ledge = q.v[q.t].mean(1)[:, 1] < self.belt + .035; q.m[ledge] = C['black']; w = w.only(w.v[w.t].mean(1)[:, 1] > self.belt + .02)
        return [q, w]
    def doors(self):
        """Door skins with an arm rest, a pull, a pocket and a round speaker."""
        c = self.car; top = self.belt - .005; u, a = self.up, self.ahead; rest = .74 + u
        def f(p):
            x, y, z = v3(p); wall = -(c.body(p) + .055); d = np.maximum(wall, c.body(p) + .012)
            d = meet(d, np.maximum(y - top, .32 + u * .7 - y), .02); d = meet(d, np.maximum(z - .98 - a, -1.55 - z), .01)
            skin = c.half_width(z, np.full_like(z, .7)) - .06
            arm = box(np.stack([x - skin, y - rest - .02 * ease(-.3, .5, z - a), z - a + .1], -1), (0, 0, 0), (.065, .028, .36), .024)
            pocket = box(np.stack([x - skin, y - rest + .3, z - a - .02], -1), (0, 0, 0), (.05, .07, .34), .03)
            d = join(join(d, arm, .035), pocket, .03); d = carve(d, box(np.stack([x - skin + .035, y - rest - .01, z - a - .06], -1), (0, 0, 0), (.018, .05, .07), .012), .008)
            return d
        lo, hi = (.35, .2, -1.7), (1.02, top + .06, 1.1 + a); m = grow(f, lo, hi, .016, relax=3, m=C['dash']); face = m.n[m.t].mean(1)[:, 0] < .35; m = m.only(face)
        mid = lambda q: q.v[q.t].mean(1); m = cut(m, lambda v: v[:, 1] - rest - .165 - .03 * np.sin((v[:, 2] - a) * 2), C['soft'], lambda q: (mid(q)[:, 1] > rest - .06)); line = lambda v: rest + .165 + .03 * np.sin((v[:, 2] - a) * 2) - v[:, 1]
        m = cut_all(m, [lambda v: line(v), lambda v: -line(v) - .012], C['accent'], C['dash'])
        out = [m]; x = float(c.half_width(np.array([.42 + a]), np.array([.5 + u]))[0]) - .064
        out.append(creased(lathe([(0, 0), (.004, .066), (.009, .07), (.009, .076), (0, .08)][::-1], 32, 0, m=C['black']), 30).moved((x - .004, .47 + u, .5 + a), (-1, 1, 1)))
        hx = float(c.half_width(np.array([.3 + a]), np.array([.8 + u]))[0]) - .082; out.append(pipe([(hx + .012, rest + .11, .36 + a), (hx - .012, rest + .112, .34 + a), (hx - .014, rest + .112, .27 + a), (hx + .01, rest + .11, .235 + a)], .0065, 8, C['chrome']))
        for k in range(2): out.append(block(.03, .006, .034, hx + .02, rest + .036, .14 + a - k * .05, .003, C['gloss']))
        return out

    # The dashboard -------------------------------------------------------------------------------
    def dash(self):
        c, o = self.car, Outline([(1.16, .78), (1.1, .9), (.95, .947), (.76, .958), (.625, .946), (.565, .915), (.553, .872), (.572, .848), (.562, .8), (.575, .73), (.62, .655), (.7, .6), (.9, .56), (1.16, .56)] if not self.old else [(1.16, .8), (1.1, .93), (.7, .962), (.6, .955), (.56, .925), (.553, .8), (.56, .7), (.6, .66), (.9, .62), (1.16, .62)])
        def f(p):
            q = self.P(p); x, y, z = v3(q); d = o(z + .05 * x * x, y)
            # A hood over the instruments, hollow in front, and a middle part that leans out to the driver.
            hood = box(turned(q, (.36, .955, .6), .1, 0), (0, 0, 0), (.196, .062, .1), .05) if not self.old else box(q, (.36, .95, .6), (.2, .06, .085), .025); d = join(d, hood, .035)
            tower = box(turned(q, (0, .74, .61), .12, 0), (0, 0, 0), (.152, .2, .075), .025); d = join(d, tower, .03)
            d = carve(d, box(turned(q, (.36, .938, .53), .28, 0), (0, 0, 0), (.17, .0525, .062), .03), .006)
            for x0 in (.655, -.655): d = carve(d, box(q, (x0, .9, .53), (.062, .026, .075), .012), .004)
            d = carve(d, box(q, (0, .872 if not self.old else .79, .515), (.122, .024, .05), .01), .004)
            if not self.old: d = carve(d, box(q, (-.4, .848, .545), (.2, .004, .03), .002), .002)
            return self.fit(np.maximum(d, z - 1.12), p)
        lo, hi = np.array([-.86, .5 + self.up, .42 + self.ahead]), np.array([.86, 1.08 + self.up, 1.2 + self.ahead]); m = grow(f, lo, hi, .0115, relax=3, m=C['dash']); q0 = self.P(m.v[m.t].mean(1)); m = m.only(~((q0[:, 2] > 1.0) & (q0[:, 1] < .85)))
        P = lambda v: self.P(v); up = (0, self.up, self.ahead); out = []
        band = [lambda v: .842 - P(v)[:, 1], lambda v: P(v)[:, 1] - (.862 if not self.old else .9), lambda v: P(v)[:, 2] - .62]; front = lambda q: 0
        m = cut_all(m, [lambda v: .765 - P(v)[:, 1], lambda v: P(v)[:, 1] - .846, lambda v: P(v)[:, 2] - .64, lambda v: .175 - np.abs(P(v)[:, 0])], C['accent' if (self.wood or self.name == 'sedan') else 'soft'], C['dash'])
        # Thread along the front edge.
        for s in ([(-.74, -.2), (.6, .74)] if not self.old else []): out.append(self.on(pipe([(x, 0, 0) for x in np.linspace(*s, 24)], .0011, 5, C['thread']), lambda x: (.934 + 0 * x, .592 - .05 * x * x)))
        # The panel behind the dials with two rings, and louvres in the vents.
        t = .28; plate = block(.33, .1, .006, 0, 0, 0, .003, C['gloss']).turned(t, 0).moved((.36, .936, .588)); out.append(plate.moved(up))
        for x in (.445, .275): out.append(creased(lathe([(-.004, .066), (.006, .068), (.009, .0705), (.004, .0735), (-.004, .074)][::-1], 48, 2, m=C['chrome' if self.old else 'metal']), 30).moved(scale=(1, 1, -1)).turned(t, 0).moved((x, .938, .569)).moved(up))
        for x, w, y in ((.655, .056, .9), (-.655, .056, .9), (.06, .056, .872 if not self.old else .79), (-.06, .056, .872 if not self.old else .79)):
            for k in (-1, 0, 1): out.append(block(w * 2 - .004, .0022, .02, x, y + k * .0135, .56, .001, C['black']).moved(up))
            out.append(block(.006, .03, .014, x, y, .553, .002, C['chrome']).moved(up)); out.append(block(w * 2 + .004, .052, .004, x, y, .6, .001, C['carpet']).moved(up))
        # Screen of the radio, standing free on the dash; its picture is put on by the game.
        if not self.old: out.append(block(.262, .142, .012, 0, 0, 0, .005, C['gloss']).turned(.16, 0).moved((0, .992, .575)).moved(up)); out.append(block(.12, .05, .03, 0, .93, .6, .01, C['black']).moved(up))
        else: out.append(block(.262, .115, .014, 0, 0, 0, .004, C['gloss']).turned(.12, 0).moved((0, .872, .517)).moved(up))
        # Climate controls: knobs with grips, a row of keys.
        y0 = .8 if not self.old else .69; z0 = .527 if not self.old else .533
        for x in (-.105, .105): out += [creased(lathe([(-.004, .0), (-.004, .021), (-.018, .0195), (-.02, .017), (-.02, 0)], 28, 2, m=C['metal']), 25).moved((x, y0, z0)).moved(up), creased(lathe([(.002, .026), (-.003, .026), (-.003, .022)], 28, 2, m=C['chrome']), 25).moved((x, y0, z0)).moved(up), block(.002, .012, .003, x, y0 + .008, z0 - .0205, .0005, C['thread']).moved(up)]
        for k in range(5): out.append(block(.024, .015, .008, -.058 + k * .029, y0, z0 - .001, .002, C['gloss']).moved(up))
        out.append(block(.23, .012, .006, 0, y0 - .038, z0, .002, C['gloss']).moved(up)); out.append(block(.02, .02, .006, 0, y0 + .032, z0 + .001, .003, C['red']).moved(up))
        return [m] + out
    def on(self, mesh, where):
        v = mesh.v.copy(); y, z = where(v[:, 0]); mesh.v = v + np.stack([0 * v[:, 0], y + self.up, z + self.ahead], 1); return mesh

    def console(self):
        """Between the seats: gear lever, cup holders, arm rest, brake lever; pedals and floor."""
        up = np.array([0, self.up, self.ahead])
        def f(p):
            x, y, z = v3(self.P(p)); top = .655 + .04 * ease(.1, .5, z); d = box(np.stack([x, y - .5, z - .08], -1), (0, 0, 0), (.112, .3, .56), .03); d = meet(d, y - top, .02)
            arm = box(np.stack([x, y - .69, z + .32], -1), (0, 0, 0), (.095, .045, .19), .035); d = join(d, arm, .012)
            for zc in (-.02, .075): d = carve(d, np.maximum(np.hypot(x + .04, z - zc) - .037, top - .06 - y), .004)
            return np.maximum(d, .4 - y)
        m = grow(f, np.array([-.15, .38, -.55]) + up, np.array([.15, .76, .7]) + up, .0095, relax=2, m=C['dash']); P = self.P; mid = lambda q: P(q.v[q.t].mean(1))
        m = cut(m, lambda v: P(v)[:, 2] + .11, C['soft'], lambda q: mid(q)[:, 1] > .645); m = cut_all(m, [lambda v: .095 - 0 - (P(v)[:, 2] + .06), lambda v: P(v)[:, 2] - .42, lambda v: np.abs(P(v)[:, 0]) - .088, lambda v: .64 - P(v)[:, 1]], C['accent' if self.wood else 'gloss'], C['dash'])
        out = [m]; z, x = .25, .0
        boot = grow(lambda p: meet(ball(self.P(p), (x, .672, z), (.05, .055, .06)), .665 - v3(self.P(p))[1], .004), np.array([-.08, .65, z - .08]) + up, np.array([.08, .75, z + .08]) + up, .008, relax=2, m=C['soft']); stick = pipe([(x, .7, z), (x, .755, z - .006), (x, .79, z - .012)], .008, 10, C['chrome']).moved(up); knob = grow(lambda p: ball(self.P(p), (x, .812, z - .015), (.024, .032, .028)), np.array([-.04, .77, z - .06]) + up, np.array([.04, .86, z + .03]) + up, .0055, relax=2, m=C['soft']); out += [boot, stick, knob]
        out += [pipe([(.075, .69, -.12), (.075, .705, -.02), (.075, .715, .06)], [.014, .013, .011], 10, C['soft']).moved(up), creased(lathe([(0, 0), (0, .009), (.006, .0085), (.008, 0)], 14, 2, m=C['chrome']), 30).moved((.075, .7155, .062)).moved(up)]
        # Floor, bulkhead, foot rest.
        c = self.car; ground = max(.3, (c.cabin_floor[0] - .2)); floor = grow(lambda p: self.fit(np.maximum(np.abs(v3(p)[1] - ground) - .02, np.abs(v3(p)[2] + .4) - 1.65), p, .05), (-.95, ground - .06, -2.1), (.95, ground + .06, 1.3), .05, relax=1, m=C['carpet']); out.append(floor)
        fire = grow(lambda p: self.fit(np.maximum(np.abs(v3(p)[2] - 1.0 - self.ahead + (v3(p)[1] - .6 - self.up) * .4) - .02, v3(p)[1] - .9 - self.up), p, .05), (-.95, ground - .05, .6 + self.ahead), (.95, .95 + self.up, 1.45 + self.ahead), .05, relax=1, m=C['carpet']); out.append(fire)
        return out

    def seat(self, x, z, back=True):
        """A bucket with side bolsters, seams and a head rest."""
        y = .47 + self.up; tilt = .3 if not self.sport else .38; wide = .235
        def f(p):
            q = p - np.array([x, y, z + self.ahead]); X, Y, Z = v3(q); side = ease(.1, .2, np.abs(X))
            cushion = box(np.stack([X, Y - .035 * side * ease(-.2, .1, Z) - .02 * ease(0, .25, Z), Z], -1), (0, .02, .0), (wide, .075, .26), .055)
            b = turned(q, (0, .06, -.22), tilt, 0); bx, by, bz = v3(b); shape = wide * (1 - .18 * ease(.3, .62, by) - .05 * ease(.15, 0, by))
            lean = box(np.stack([bx * wide / shape, by - .31, bz - (.06 if not self.sport else .085) * ease(.09, .2, np.abs(bx)) * ease(.62, .3, by)], -1), (0, 0, 0), (wide, .33, .058), .05)
            head = box(np.stack([bx, by - .73, bz - .015], -1), (0, 0, 0), (.125, .085, .045), .04); d = join(cushion, lean, .05)
            for s in (-.115, .115): d = d + .006 * bump(X - s, .006) * ease(.02, .06, Y) * (1 - ease(.62, .66, by))
            for k in range(4): d = d + .004 * bump(by - .13 - k * .11, .006) * (np.abs(bx) < .115) * (bz > 0)
            return join(d, head, .008)
        m = grow(f, (x - .29, y - .1, z + self.ahead - .72), (x + .29, y + 1.0, z + self.ahead + .32), .0165, relax=2, m=C['soft']); q = lambda v: v - np.array([x, y, z + self.ahead]); m = cut(m, lambda v: np.maximum(np.abs(q(v)[:, 0]) - .112, np.maximum(turned(q(v), (0, .06, -.22), tilt, 0)[:, 1] - .56, -.01 - q(v)[:, 1])), C['cloth'], lambda s: (s.n[s.t].mean(1)[:, 1] + s.n[s.t].mean(1)[:, 2]) > .35)
        out = [m]
        for s in (-.05, .05): t = turned(np.zeros((1, 3)), (0, 0, 0), 0, 0); a = np.array([[s, .58, .01], [s, .68, .01]]); k, c = np.sin(tilt), np.cos(tilt); w = np.stack([a[:, 0], .06 + a[:, 1] * c - a[:, 2] * -k * 0 - 0, -.22 - a[:, 1] * k], 1); out.append(pipe([tuple(v) for v in w + np.array([x, y, z + self.ahead])], .006, 8, C['chrome']))
        return out
    def bench(self):
        if self.rear is None: return []
        y, z = .47 + self.up * .9, self.rear - .02; f = lambda p: self.fit(join(box(p, (0, y, z), (.62, .1, .26), .07), box(turned(p, (0, y + .05, z - .24), .36, 0), (0, .3, 0), (.6, .32, .07), .06), .05) + .006 * (bump(np.abs(v3(p)[0]) - .2, .007) + bump(np.abs(v3(p)[0]) - .5, .007)), p, .05)
        return [grow(f, (-.75, y - .15, z - .7), (.75, y + .8, z + .36), .03, relax=2, m=C['soft'])] + [grow(lambda p: box(p, (s, y + .68, z - .52), (.12, .07, .04), .035), (s - .16, y + .58, z - .6), (s + .16, y + .78, z - .44), .024, relax=1, m=C['soft']) for s in (-.36, .36)]

    def above(self):
        """Mirror, sun visors, roof lamp."""
        c = self.car; out = []; zf = .33 if self.name != 'offroad' else .5; top = c.top(0, zf - .1) - .04
        g = np.array([0, top - .105, zf + .0]); f = lambda p: box(turned(p, g, -.12, 0), (0, 0, 0), (.118, .031, .014), .013); m = grow(f, g - .15, g + .15, .0065, relax=2, m=C['black']); m = cut(m, lambda v: box(np.stack([v[:, 0], v[:, 1] - g[1], 0 * v[:, 0]], 1), (0, 0, 0), (.111, .0255, 1), .012), C['mirror'], lambda q: q.n[q.t].mean(1)[:, 2] < -.4); m = flatten(m, C['mirror'], (0, -.1, -1)); out += [m, pipe([(0, top - .01, zf + .06), (0, top - .05, zf + .045), (0, top - .095, zf + .016)], .008, 8, C['black'])]
        for x in (.36, -.36):
            z = zf - .02; y = c.top(x, z - .06) - .046; f = lambda p: box(turned(p, (x, y, z - .05), -.05, 0), (0, 0, 0), (.185, .009, .072), .008); out.append(grow(f, (x - .22, y - .04, z - .15), (x + .22, y + .04, z + .06), .012, relax=2, m=C['lining']))
        z = zf - .25; y = c.top(0, z) - .036; out.append(grow(lambda p: box(p, (0, y, z), (.09, .012, .06), .011), (-.12, y - .03, z - .09), (.12, y + .03, z + .09), .01, relax=1, m=C['lining'])); out += [block(.03, .004, .02, s * .04, y - .013, z, .002, C['gloss']) for s in (-1, 1)]
        for x in (.0,): pass
        return out
    def pedals(self):
        up = np.array([0, self.up, self.ahead]); out = []
        for x, w, h in ((.29, .045, .13), (.42, .075, .06)): out += [block(w, h, .012, x, .5, .74, .006, C['black']).turned(-.5, 0, (x, .5, .74)).moved(up), pipe([(x, .52, .75), (x, .6, .82), (x, .68, .86)], .006, 6, C['metal']).moved(up)]
        return out

    # The steering wheel, around its own middle: x left, y up, z ahead --------------------------------------
    def wheel(self):
        R = .182 if self.name != 'sport' else .174; r = .0158 if not self.old else (.0118 if self.name == 'taxi' else .0165); thin_ = self.old
        def rim(p):
            x, y, z = v3(p); a = np.arctan2(y, x); flat = R - (.012 * ease(-.8, -1, y / np.maximum(np.hypot(x, y), 1e-6)) if self.sport else 0); grip = r + (0 if thin_ else .0035 * (bump(np.abs(np.abs(a) - np.pi / 2) - .98, .16)) * (y > -.02))
            return np.hypot((np.hypot(x, y) - flat), z * .92) - grip
        def arms(p):
            x, y, z = v3(p); ax = np.abs(x)
            if thin_: hub = box(p, (0, -.004, .012), (.062, .052, .03), .03); s = meet(np.abs(y + .012 + ax * .02) - .02 + .03 * ax * .3, np.abs(z - .012 + .03 * (ax / R) ** 2) - .009, .008); low = meet(np.abs(ax + .0 + y * 0.45 + .0) - .016, np.abs(z - .01) - .009, .006); low = np.maximum(low, y + .02); return np.maximum(join(join(hub, s, .02), low, .02), np.hypot(x, y) - R)
            hub = box(np.stack([x * (1 + .9 * np.clip(-y, 0, .1)), y + .006, z - .008], -1), (0, 0, 0), (.072, .056, .03), .034)
            side = meet(np.abs(y + .012 + .12 * ax * ax) - (.027 - .05 * (ax - .06) * (ax > .06)), np.abs(z - .012 - .02 * (1 - ax / R)) - .011, .01); low = meet(np.abs(ax - .027) - .009, np.abs(z - .012) - .009, .008); low = np.maximum(low, y + .03); return np.maximum(join(join(hub, side, .022), low, .016), np.hypot(x, y) - R)
        a = grow(rim, (-.22, -.22, -.03), (.22, .22, .03), .0052, relax=2, m=C['soft']); b = grow(arms, (-.2, -.2, -.05), (.2, .2, .07), .0056, relax=2, m=C['black']); out = [a, b]
        if not thin_:
            b2 = cut(b, lambda v: box(np.stack([v[:, 0], v[:, 1] + .006, 0 * v[:, 0]], 1), (0, 0, 0), (.062, .046, 1), .03), C['soft'], lambda q: q.n[q.t].mean(1)[:, 2] < -.5); b2 = cut(b2, lambda v: np.maximum(np.abs(np.abs(v[:, 0]) - .108) - .03, np.abs(v[:, 1] + .013) - .0145), C['gloss'], lambda q: (q.n[q.t].mean(1)[:, 2] < -.5) & (q.m == C['black'])); out[1] = b2
            for s in (-1, 1):
                for k in range(3): out.append(block(.014, .008, .004, s * (.09 + k * .018), -.013, -.0075 + .004 * k * 0, .0015, C['metal']))
                out.append(pipe([(s * .078, -.034, -.003), (s * .12, -.031, -.002), (s * .155, -.024, .0)], .0022, 6, C['chrome']))
            out.append(pipe([(np.cos(t) * (R - r * .9), np.sin(t) * (R - r * .9), -r * .55) for t in np.linspace(0, 2 * np.pi, 90)[:-1]], .0009, 5, C['thread'], True))
        out.append(creased(lathe([(0, 0), (-.001, .014), (-.0035, .0165), (-.0035, .012), (-.003, 0)][::-1], 28, 2, m=C['chrome']), 30).moved((0, -.004, -.0215)))
        return finish_(together(out))
    def column(self):
        """The stalks and the cover behind the wheel, in the same coordinates as the wheel."""
        return finish_(together([grow(lambda p: box(p, (0, -.008, .13), (.05, .045, .085), .03), (-.08, -.08, .02), (.08, .07, .24), .012, relax=2, m=C['dash'])] + [pipe([(s * .03, .02, .055), (s * .1, .028, .052), (s * .165, .034, .045)], [.005, .0055, .0075], 8, C['black']) for s in (-1, 1)]))

    def build(self):
        d = self.doors(); d += [q.mirrored() for q in d]; l = self.lining(); l += [q.mirrored() for q in l]
        parts = l + d + self.dash() + self.console() + self.seat(.36, -.1) + self.seat(-.36, -.1) + self.bench() + self.above() + self.pedals()
        return finish_(together(parts))

def finish_(mesh):
    t = mesh.t; ok = (t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2]); _, first = np.unique(t, axis=0, return_index=True); once = np.zeros(len(t), bool); once[first] = True; return mesh.only(ok & once)

if __name__ == '__main__':
    import time, pack
    args = sys.argv[1:]; look = 'look' in args
    for name in [a for a in args if a != 'look'] or list(SHIFT):
        t = time.time(); c = Cabin(name); body = c.build(); wheel = c.wheel(); col = c.column(); print(name, len(body.t), len(wheel.t), len(col.t), round(time.time() - t, 1), 's', flush=True)
        body, wheel = thin(body, 60000), thin(wheel, 9000); print('thinned', len(body.t), len(wheel.t), round(time.time() - t, 1), 's', flush=True)
        if look: pack.look_inside(name, c, body, wheel, col, NAMES, LOOKS); continue
        pack.write(name + '.cabin', None, [(0, *pack.bake_inside(c, body, wheel, col))], NAMES, info=dict(up=c.up, ahead=c.ahead), kinds=('cabin', 'wheel', 'column')); print(name, 'done', round(time.time() - t, 1), 's', flush=True)
