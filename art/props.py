"""
Models street furniture and small things of the open country: python art/props.py [look]
Origin on the ground, front to +z, metres. Colours, glow and soft shading sit in the points.
"""
import sys, os
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import *
import pack

lin = lambda h: tuple(((h >> s & 255) / 255) ** 2.2 for s in (16, 8, 0))
# Colour, tint (takes the colour of the instance), glow (see propMaterial in cityMaterials.ts), gloss.
LOOK = {'steel': (lin(0x7d8388), 0, 0, .35), 'dark': (lin(0x2a2d30), 0, 0, .3), 'black': (lin(0x17191b), 0, 0, .15), 'lamp': (lin(0xffc98a), 0, 1.4, 0), 'glass': (lin(0x9aa4aa), 0, 0, .9), 'red': (lin(0xa8231b), 0, 0, .55), 'silver': (lin(0xb9bdc0), 0, 0, .7), 'yellow': (lin(0xd9a21f), 0, 0, .3),
        'wood': (lin(0x8a5f3c), 0, 0, .2), 'wood2': (lin(0x7a5233), 0, 0, .2), 'green': (lin(0x27463a), 0, 0, .4), 'white': (lin(0xe8e8e2), 0, 0, .3), 'sign': (lin(0xa8161c), 0, 0, .3), 'tint': ((1, 1, 1), 1, 0, 0), 'straw': (lin(0xb99a52), 0, 0, 0), 'straw2': (lin(0x8f7438), 0, 0, 0),
        'r': (lin(0xff2a1c), 0, 2, 0), 'y': (lin(0xffb01c), 0, 3, 0), 'g': (lin(0x2bff8a), 0, 4, 0), 'walk': (lin(0xff7a2a), 0, 1.2, 0),
        'bark': (lin(0x6d5644), 0, 0, .05), 'china': (lin(0x7d8a86), 0, 0, .7), 'stone': (lin(0xb9b3a8), 0, 0, .05), 'soil': (lin(0x3a2c20), 0, 0, 0), 'orange': (lin(0xe8571c), 0, 0, .3), 'bag': (lin(0x15161a), 0, 0, .75), 'cream': (lin(0xcfcabb), 0, 0, .25), 'navy': (lin(0x1f3f73), 0, 0, .5), 'iron': (lin(0x23262a), 0, 0, .25)}
K = {n: k for k, n in enumerate(LOOK)}
tube = lambda p, r, seg=8, m='steel': pipe(p, r, seg, K[m])
turned_on = lambda prof, seg, m, at=(0, 0, 0): creased(lathe([(y, r) for y, r in prof][::-1], seg, 1, m=K[m]), 32).moved(at)

def arm(y, long, r, m='steel'):
    """A lamp arm that leaves the pole in a curve."""
    t = np.linspace(0, 1, 9); return tube([(0, y - .75 * (1 - k) ** 2.2, .02 + long * k) for k in t], np.linspace(r * 1.25, r * .8, 9), 8, m)
def head(y, z, w, d):
    f = lambda p: box(np.stack([p[..., 0] / (1 - .3 * np.clip((p[..., 2] - z) / d + .5, 0, 1)), p[..., 1] - y - .03 * np.clip((p[..., 2] - z) / d, -1, 1), p[..., 2] - z], -1), (0, 0, 0), (w / 2, .042, d / 2), .03)
    a = grow(f, (-w, y - .1, z - d), (w, y + .12, z + d), .026, relax=2, m=K['dark']); return [thin(a, 150), block(w * .72, .012, d * .74, 0, y - .046, z, .003, K['lamp'])]
def lamp(tall):
    h, long = (11.4, 3.6) if tall else (7.42, 2.2); r = .095 if tall else .075
    return [turned_on([(0, 0), (0, .19), (.03, .19), (.06, .13), (.75 if not tall else 1.1, .11 if not tall else .13), (.8 if not tall else 1.15, r * 1.05)], 14, 'dark'), tube([(0, .7, 0), (0, h * .5, 0), (0, h - .35, 0)], [r, r * .85, r * .68], 12), arm(h + .02, long - .35, r * .6)] + head(h + .045, long, .3 if tall else .24, .86 if tall else .68) + [block(.012, .22, .1, .115 if not tall else .135, .35, 0, .003, K['steel'])] + [turned_on([(0, 0), (0, .017), (.02, .017), (.02, 0)], 6, 'silver', (np.cos(a) * .155, .03, np.sin(a) * .155)) for a in (.8, 2.4, 3.9, 5.5)]
def signal():
    out = [turned_on([(0, 0), (0, .24), (.04, .24), (.08, .17), (.4, .145), (.46, .125)], 16, 'steel'), tube([(0, .4, 0), (0, 3.4, 0), (0, 6.32, 0)], [.115, .1, .085], 14), turned_on([(6.3, .09), (6.34, .06), (6.36, 0)], 12, 'steel')]
    # Cabinet, push button, and the little man for people on foot.
    out += [block(.42, .62, .26, 0, 1.35, -.24, .02, K['steel']), block(.36, .54, .01, 0, 1.35, -.375, .004, K['dark']), block(.11, .17, .07, 0, 1.12, .14, .01, K['yellow']), turned_on([(0, 0), (0, .03), (.012, .028), (.016, 0)], 14, 'silver').turned(np.pi / 2, 0).moved((0, 1.11, .175))]
    out += [block(.36, .38, .18, -.32, 2.75, .0, .03, K['black']), block(.29, .3, .01, -.32, 2.75, .092, .004, K['glass']), block(.1, .16, .012, -.32, 2.75, .095, .01, K['walk']), tube([(0, 2.62, 0), (-.18, 2.62, 0)], .02, 6), tube([(0, 2.88, 0), (-.18, 2.88, 0)], .02, 6)]; return out
def signal_head():
    out = [grow(lambda p: box(p, (0, 0, 0), (.17, .53, .1), .035), (-.24, -.6, -.16), (.24, .6, .16), .03, relax=2, m=K['black']), block(.54, 1.26, .018, 0, 0, -.06, .006, K['black']), block(.5, 1.22, .006, 0, 0, -.052, .002, K['black'])]; out[0] = thin(out[0], 160)
    for s in (-1, 1): out += [block(.028, 1.22, .006, s * .245, 0, -.047, .002, K['yellow'])]
    for s in (-1, 1): out += [block(.5, .028, .006, 0, s * .605, -.047, .002, K['yellow'])]
    for y, m in ((.33, 'r'), (0, 'y'), (-.33, 'g')):
        out.append(creased(lathe([(0, 0), (.006, .06), (.0, .112), (-.02, .116)], 20, 2, m=K[m]), 60).moved((0, y, .118)))
        # A tube cut open below, as a visor against the sun.
        a = np.linspace(-.35, np.pi + .35, 13); v = np.concatenate([np.stack([np.cos(a) * .128, np.sin(a) * .128 + y, 0 * a + .1], 1), np.stack([np.cos(a) * .128, np.sin(a) * .128 + y, .1 + .19 * np.clip(np.sin(a) + .45, .1, 1) ** .6], 1)]); q = np.arange(12); t = np.concatenate([np.stack([q, q + 1, q + 14], 1), np.stack([q, q + 14, q + 13], 1)]); w = Mesh(v, t, None, K['black']); w2 = Mesh(v * 1, t[:, ::-1], None, K['black']); out += [w, w2]
    return out
def bench():
    out = []
    for k in range(5): out.append(block(1.75, .032, .075, 0, .455 - .004 * abs(k - 2), -.17 + k * .088, .008, K['wood' if k % 2 else 'wood2']))
    for k in range(4): out.append(block(1.75, .075, .03, 0, 0, 0, .008, K['wood' if k % 2 else 'wood2']).turned(-.22, 0).moved((0, .56 + k * .098, -.235 - k * .022)))
    for x in (-.72, .72): out += [tube([(x, .02, .22), (x, .24, .16), (x, .42, .2), (x, .435, .0), (x, .425, -.2), (x, .22, -.2), (x, .02, -.3)], .02, 8, 'black'), tube([(x, .425, -.2), (x, .7, -.27), (x, .92, -.335)], .018, 8, 'black'), tube([(x, .43, .19), (x, .62, .17), (x, .665, .08), (x, .66, -.1), (x, .64, -.25)], .015, 8, 'black'), block(.07, .02, .08, x, .01, .22, .004, K['black']), block(.07, .02, .08, x, .01, -.3, .004, K['black'])]
    return out
def hydrant():
    out = [turned_on([(0, 0), (0, .165), (.035, .165), (.045, .125), (.09, .112), (.44, .105), (.46, .14), (.495, .14), (.51, .118), (.58, .1), (.64, .068), (.67, .05), (.68, .028), (.735, .026), (.74, 0)], 20, 'red')]
    for a, r, l in ((0, .062, .2), (np.pi / 2, .05, .185), (-np.pi / 2, .05, .185)): c = creased(lathe([(0, r * .8), (l - .05, r * .8), (l - .045, r * 1.25), (l - .01, r * 1.25), (l, r * .9), (l + .001, r * .42), (l + .03, r * .4), (l + .031, 0)], 14, 2, m=K['silver']), 32); out.append(c.turned(a, 1).moved((0, .36, 0)))
    for k in range(6): a = k / 6 * 6.283; out.append(turned_on([(0, 0), (0, .014), (.02, .014), (.02, 0)], 6, 'silver', (np.cos(a) * .125, .495, np.sin(a) * .125)))
    return out
def bin_():
    out = [turned_on([(.04, 0), (.04, .21), (.82, .245), (.84, .235), (.84, 0)], 18, 'black')]
    for k in range(20): a = k / 20 * 6.283; s = np.array([np.cos(a), 0, np.sin(a)]); out.append(tube([s * .225 + [0, .03, 0], s * .262 + [0, .5, 0], s * .275 + [0, .86, 0]], .013, 5, 'green'))
    for y, r in ((.05, .228), (.47, .262), (.86, .278)): out.append(pipe([(np.cos(a) * r, y, np.sin(a) * r) for a in np.linspace(0, 6.283, 25)[:-1]], .014, 6, K['green'], True))
    out.append(turned_on([(.9, .29), (.92, .3), (.95, .29), (1.03, .2), (1.06, .13), (1.03, .125), (.98, .13)], 20, 'green')); out += [tube([(np.cos(a) * .26, .85, np.sin(a) * .26), (np.cos(a) * .26, .92, np.sin(a) * .26)], .012, 5, 'green') for a in (0, 2.1, 4.2)]; return out
def stop():
    a = np.arange(8) / 8 * 2 * np.pi + np.pi / 8; o = lambda r, z, d, m: Mesh(np.concatenate([np.stack([np.cos(a) * r, np.sin(a) * r + 2.35, 0 * a + z], 1), np.stack([np.cos(a) * r, np.sin(a) * r + 2.35, 0 * a + z + d], 1), [[0, 2.35, z], [0, 2.35, z + d]]]), np.array([t for k in range(8) for j in [(k + 1) % 8] for t in ((k, j, j + 8), (k, j + 8, k + 8), (17, k + 8, j + 8), (16, j, k))]), None, K[m])
    return [tube([(0, 0, -.03), (0, 1.3, -.03), (0, 2.62, -.03)], .03, 8), creased(o(.42, 0, .012, 'white'), 30), creased(o(.392, .008, .008, 'sign'), 30), block(.05, .05, .02, 0, 2.52, -.012, .004, K['silver']), block(.05, .05, .02, 0, 2.18, -.012, .004, K['silver'])]
def post(): return [tube([(0, 0, 0), (0, 1.6, 0), (0, 3.15, 0)], .036, 10), turned_on([(0, 0), (0, .09), (.02, .09), (.03, .045)], 12, 'dark'), turned_on([(3.15, .04), (3.17, .03), (3.175, 0)], 10, 'steel')]
def signal_arm(): return [pipe([(0, 6.15, 0), (-.5, 6.15, 0), (-1, 6.15, 0)], .062, 10, K['steel'])]
def rock():
    r = np.random.default_rng(3); C = r.normal(size=(9, 3)); C /= np.linalg.norm(C, axis=1, keepdims=True); d0 = .72 + .2 * r.random(9)
    def f(p):
        q = p / [1.12, .78, 1.0] - [0, .28, 0]; d = np.linalg.norm(q, axis=-1) - .92
        for c, k in zip(C, d0): d = meet(d, q @ c - k, .05)
        return d + .02 * np.sin(q[..., 0] * 9 + q[..., 1] * 5) * np.sin(q[..., 2] * 8) + .012 * np.sin(q[..., 1] * 21 + q[..., 0] * 7)
    return [thin(grow(f, (-1.3, -.55, -1.2), (1.3, 1.1, 1.2), .055, relax=3, m=K['tint']), 420)]
def cactus():
    def rib(p, a, b, r):
        a, b = np.array(a), np.array(b); e = b - a; t = np.clip(((p - a) @ e) / (e @ e), 0, 1); q = p - a - t[..., None] * e; ang = np.arctan2(q[..., 2], q[..., 0] if abs(e[1]) > .3 else q[..., 1]); return np.linalg.norm(q, axis=-1) - r * (1 + .09 * np.cos(ang * 9))
    def f(p):
        d = rib(p, (0, 0, 0), (0, 3.15, 0), .23)
        for s, y, h in ((1, 1.3, 1.15), (-1, 1.75, .85)): d = join(d, rib(p, (s * .1, y, 0), (s * .62, y + .06, 0), .13), .06); d = join(d, rib(p, (s * .72, y + .14, 0), (s * .74, y + h, 0), .14), .1)
        return d
    return [thin(grow(f, (-1, -.05, -.32), (1, 3.5, .32), .04, relax=1, m=K['tint']), 900)]
def bale():
    b = creased(lathe([(-.62, 0), (-.625, .3), (-.615, .62), (-.58, .7), (0, .72), (.58, .7), (.615, .62), (.625, .3), (.62, 0)], 28, 0, m=K['straw']), 50).moved((0, .7, 0)); return [b] + [pipe([(x, .7 + np.cos(a) * .722, np.sin(a) * .722) for a in np.linspace(0, 6.283, 29)[:-1]], .006, 4, K['straw2'], True) for x in (-.4, -.13, .13, .4)]

# Clutter that makes a street look lived in ---------------------------------------------------------------
def ringed(r, at, thick, m, axis=2, n=25):
    a = np.linspace(0, 2 * np.pi, n)[:-1]; c, s = np.cos(a) * r, np.sin(a) * r; o = 0 * a
    p = np.stack([c, s, o] if axis == 2 else [c, o, s] if axis == 1 else [o, c, s], 1) + np.array(at); return pipe(p, thick, 5, K[m], True)
def pole():
    """A wooden pole for power and telephone, with its transformer. The wires run along x."""
    out = [tube([(0, 0, 0), (0, 5, 0), (0, 10.4, 0)], [.16, .14, .105], 10, 'bark'), block(.1, .12, 2.3, .13, 9.7, 0, .01, K['bark']), block(.08, .1, 1.5, .12, 8.6, 0, .01, K['bark'])]
    for z in (-1.05, 0, 1.05): out += [turned_on([(9.76, .02), (9.8, .05), (9.84, .035), (9.88, .05), (9.92, .035), (9.95, .02), (9.96, 0)], 8, 'china', (.13, 0, z))]
    for s in (-1, 1): out.append(tube([(.13, 9.25, 0), (.13, 9.64, s * .7)], .014, 5, 'steel'))
    out += [turned_on([(7.35, 0), (7.35, .24), (7.4, .27), (8.2, .27), (8.26, .24), (8.3, 0)], 16, 'steel', (-.1, 0, .42)), turned_on([(8.28, .045), (8.5, .045), (8.52, 0)], 8, 'china', (-.1, 0, .42)), block(.08, .5, .22, 0, 7.85, .2, .01, K['dark']), tube([(-.1, 8.5, .42), (.05, 9.2, .2), (.13, 9.7, .02)], .012, 5, 'black')]
    out += [block(.24, .34, .14, 0, 1.7, .18, .02, K['steel']), tube([(.0, 1.9, .17), (.0, 4.2, .16), (.0, 7.1, .13)], .022, 6, 'steel'), block(.16, .22, .008, 0, 1.25, .165, .003, K['yellow'])]
    for y in (3, 3.4, 3.8): out.append(tube([(.13, y, 0), (.24, y, 0)], .01, 5, 'steel'))
    return out
def planter():
    # Four thick walls with soft edges. There are dozens in every street, so it has to stay light.
    k = K['stone']; walls = [block(1.8, .6, .08, 0, .3, s * .28, .014, k) for s in (-1, 1)] + [block(.08, .6, .5, s * .86, .3, 0, .014, k) for s in (-1, 1)]
    return walls + [block(1.66, .04, .5, 0, .5, 0, .005, K['soil'])]
def news():
    out = [block(.46, .82, .4, 0, .62, 0, .03, K['tint']), block(.36, .3, .012, 0, .78, .204, .01, K['glass']), block(.4, .36, .008, 0, .78, .2, .01, K['black']), block(.42, .1, .3, 0, 1.06, -.02, .02, K['tint']), block(.1, .02, .04, 0, .55, .215, .005, K['silver'])]
    for x in (-.18, .18):
        for z in (-.15, .15): out.append(block(.03, .22, .03, x, .1, z, .004, K['dark']))
    return out
def cone():
    return [block(.38, .035, .38, 0, .018, 0, .012, K['black']), turned_on([(.03, .15), (.05, .135), (.26, .095)], 18, 'orange'), turned_on([(.26, .096), (.4, .07)], 18, 'white'), turned_on([(.4, .07), (.68, .024), (.69, .02), (.69, 0)], 18, 'orange')]
def bags():
    out = []; r = np.random.default_rng(4)
    for x, z, s in ((-.34, 0, 1), (.28, .08, .85), (0, -.32, .95)):
        c = np.array([x, .26 * s, z])
        def f(p, c=c, s=s): q = (p - c) / s; a = np.arctan2(q[..., 2], q[..., 0]); return ball(q, (0, 0, 0), (.33, .3, .31)) + .012 * np.sin(a * 9 + q[..., 1] * 14) + .01 * np.sin(q[..., 1] * 26 + a * 4)
        g = lambda p, c=c, s=s: np.maximum(join(f(p), rod(p, c + [0, .26 * s, 0], c + [.02, .42 * s, 0], .035, .06), .06), -p[..., 1])
        out.append(thin(grow(g, c - .42, c + [.42, .55, .42], .032, relax=2, m=K['bag']), 420))
    return out
def dumpster():
    out = [Mesh(*skew(1.85, 1.15, 1.05, .16), None, K['tint'])]; out = [creased(out[0], 30)]
    out += [block(.95, .04, 1.1, x, 1.2, -.02, .01, K['black']).turned(.06, 0, (0, 1.2, -.5)) for x in (-.48, .48)]
    for x in (-.96, .96): out.append(block(.1, .1, .9, x, .82, 0, .01, K['tint']))
    for x in np.linspace(-.75, .75, 5): out.append(block(.05, .7, .04, x, .6, .56, .006, K['tint']))
    for x in (-.75, .75):
        for z in (-.38, .38): out.append(turned_on([(-.03, 0), (-.03, .08), (.03, .08), (.03, 0)], 12, 'black', (0, 0, 0)).turned(np.pi / 2, 2).moved((x, .08, z)))
    return out
def skew(w, h, d, lean):
    a, b = w / 2, d / 2; v = np.array([[x * a, y, z] for y, z0, z1 in ((.12, -b, b - lean), (h, -b, b)) for x, z in ((-1, z0), (1, z0), (1, z1), (-1, z1))]); t = [[0, 4, 5], [0, 5, 1], [1, 5, 6], [1, 6, 2], [2, 6, 7], [2, 7, 3], [3, 7, 4], [3, 4, 0], [4, 7, 6], [4, 6, 5]]; return v, np.array(t)
def cafe():
    """A small table, two chairs and a parasol."""
    out = [turned_on([(0, 0), (0, .24), (.02, .23), (.03, .03), (.7, .025), (.715, .36), (.735, .36), (.74, 0)], 24, 'steel'), tube([(0, .7, 0), (0, 1.6, 0), (0, 2.5, 0)], .02, 8, 'silver')]
    n = 8; a = np.arange(n) / n * 2 * np.pi; rim = np.stack([np.cos(a) * 1.35, 0 * a + 2.02, np.sin(a) * 1.35], 1); drop = rim - [0, .16, 0]; v = np.concatenate([[[0, 2.52, 0]], rim, drop]); t = []
    for k in range(n): j = (k + 1) % n; t += [[0, 1 + j, 1 + k], [1 + k, 1 + j, 9 + j], [1 + k, 9 + j, 9 + k]]
    top = creased(Mesh(v, np.array(t), None, K['tint']), 20); under = Mesh(top.v - [0, .01, 0], top.t[:, ::-1], -top.n, K['tint']); out += [top, under]
    for s in (-1, 1):
        x = s * .72
        for k in range(4): out.append(block(.4, .015, .075, x, .45, -.15 + k * .1, .005, K['wood']))
        for k in range(3): out.append(block(.02, .06, .36, x + s * (.2 + .02 * k), .62 + k * .1, 0, .005, K['wood']))
        for z in (-.18, .18): out += [tube([(x - s * .18, 0, z), (x - s * .17, .44, z)], .011, 5, 'black'), tube([(x + s * .24, 0, z), (x + s * .19, .45, z), (x + s * .25, .9, z)], .011, 5, 'black')]
    return out
def ac():
    out = [block(.72, .46, .5, 0, .23, .25, .02, K['cream']), block(.6, .34, .01, 0, .23, .505, .01, K['dark'])]
    for y in np.linspace(.09, .37, 8): out.append(block(.6, .012, .012, 0, y, .512, .002, K['cream']))
    for x in (-.3, .3): out.append(tube([(x, -.02, .45), (x, -.3, .02)], .012, 5, 'dark'))
    return out
def meter(): return [tube([(0, 0, 0), (0, .6, 0), (0, 1.12, 0)], .03, 8), grow(lambda p: join(box(p, (0, 1.27, 0), (.085, .12, .05), .045), ball(p, (0, 1.4, 0), (.09, .08, .055)), .05), (-.13, 1.08, -.1), (.13, 1.52, .1), .02, relax=2, m=K['dark']), block(.11, .07, .006, 0, 1.4, .053, .003, K['glass']), block(.06, .03, .008, 0, 1.26, .054, .003, K['silver'])]
def mail():
    f = lambda p: np.maximum(join(box(p, (0, .75, 0), (.26, .42, .27), .02), drum(p, (0, 1.12, 0), .27, .26, 0, .02), .01), .28 - p[..., 1])
    out = [thin(grow(f, (-.3, .25, -.32), (.3, 1.45, .32), .03, relax=2, m=K['navy']), 700), block(.36, .025, .02, 0, 1.13, .275, .005, K['silver']), block(.34, .2, .008, 0, .8, .272, .004, K['white'])]
    for x in (-.2, .2):
        for z in (-.2, .2): out.append(block(.05, .32, .05, x, .16, z, .006, K['navy']))
    return out
def bike():
    """A town bicycle on its stand, along x."""
    out = []; fr, re = (.52, .34, 0), (-.52, .34, 0); bb = (-.08, .3, 0); seat = (-.2, .82, 0); head = (.36, .8, 0)
    for c in (fr, re):
        out += [ringed(.33, c, .017, 'black'), ringed(.308, c, .009, 'silver')]
        for a in np.linspace(0, np.pi, 7)[:-1]: out.append(tube([(c[0] + np.cos(a) * .3, c[1] + np.sin(a) * .3, 0), (c[0] - np.cos(a) * .3, c[1] - np.sin(a) * .3, 0)], .0022, 3, 'silver'))
    for a, b, r in ((bb, seat, .016), (bb, head, .018), (seat, head, .016), (re, bb, .01), (re, seat, .009), (head, fr, .013)): out.append(tube([a, b], r, 7, 'tint'))
    out += [tube([seat, (-.22, .93, 0)], .012, 6, 'silver'), grow(lambda p: join(ball(p, (-.27, .95, 0), (.09, .03, .075)), rod(p, (-.22, .955, 0), (-.08, .95, 0), .022, .018), .04), (-.4, .88, -.1), (0, 1.02, .1), .016, relax=1, m=K['black']), tube([head, (.33, .96, 0)], .012, 6, 'silver'), tube([(.24, 1.0, -.27), (.33, .99, -.15), (.36, .97, 0), (.33, .99, .15), (.24, 1.0, .27)], .011, 6, 'silver')]
    for z in (-.25, .25): out.append(tube([(.25, 1.0, z), (.17, 1.0, z * 1.08)], .016, 6, 'black'))
    out += [ringed(.09, (bb[0], bb[1], .03), .006, 'steel'), tube([(bb[0], bb[1], .05), (bb[0] + .15, bb[1] - .08, .06)], .009, 5, 'silver'), tube([(-.1, .28, 0), (-.18, .02, .16)], .009, 5, 'black'), block(.18, .14, .16, .56, .84, 0, .01, K['wood'])]
    return out
def escape():
    """One storey of an iron fire escape on a front: a landing with its rail, and the stairs to the next. The wall is at z = 0."""
    out = []; w, d = 2.9, 1.15
    for x in np.linspace(-w / 2, w / 2, 25): out.append(block(.03, .025, d, x, 0, d / 2, .002, K['iron']))
    for z in (.03, d - .03): out.append(block(w, .07, .04, 0, -.02, z, .003, K['iron']))
    for y in (.5, .98): out += [tube([(-w / 2, y, .02), (-w / 2, y, d), (w / 2, y, d), (w / 2, y, .02)], .014, 5, 'iron')]
    for x in np.linspace(-w / 2, w / 2, 16): out.append(tube([(x, 0, d), (x, .98, d)], .008, 4, 'iron'))
    for x in (-w / 2, w / 2):
        for z in np.linspace(.12, d, 6)[:-1]: out.append(tube([(x, 0, z), (x, .98, z)], .008, 4, 'iron'))
        out.append(tube([(x, -.02, d - .1), (x, -.75, .02)], .016, 5, 'iron'))
    for z in (.5, 1.02): out.append(tube([(-1.2, 0, z), (.75, 3.28, z)], .022, 5, 'iron'))
    for k in range(1, 13): f = k / 13; out.append(block(.2, .02, .5, -1.2 + 1.95 * f, 3.28 * f, .76, .003, K['iron']))
    out.append(tube([(-1.25, .85, 1.04), (.7, 4.13, 1.04)], .012, 5, 'iron'))
    return out
def bollard(): return [turned_on([(0, .09), (.02, .09), (.04, .062), (.72, .056), (.75, .068), (.79, .068), (.82, .05), (.88, .04), (.9, 0)], 14, 'iron')]
def flag():
    """A long flag that hangs from a lamp post, its pole at x = 0."""
    out = [tube([(.1, 5.6, 0), (.82, 5.6, 0)], .014, 5, 'steel'), tube([(.1, 4.0, 0), (.82, 4.0, 0)], .012, 5, 'steel')]; xs, ys = np.linspace(.16, .78, 5), np.linspace(4.03, 5.57, 9); v = np.array([[x, y, .035 * np.sin((y - 4) * 2.4 + x * 3)] for y in ys for x in xs]); t = []
    for i in range(8):
        for j in range(4): a = i * 5 + j; t += [[a, a + 1, a + 6], [a, a + 6, a + 5]]
    m = Mesh(v, np.array(t), None, K['tint']); m = creased(m, 60); return out + [m, Mesh(m.v - [0, 0, .004], m.t[:, ::-1], -m.n, K['tint'])]
def wire():
    """Three wires from one pole to the next, one metre long; the game stretches them. They hang through in the middle."""
    out = []; x = np.linspace(0, 1, 13); sag = -4 * x * (1 - x)
    for z, y, r, s in ((-1.05, 9.95, .013, .55), (0, 9.95, .013, .6), (1.05, 9.95, .013, .5), (-.35, 8.65, .024, .85), (.3, 8.62, .017, .7)): out.append(tube([(a, y + s * b, z) for a, b in zip(x, sag)], r, 4, 'black'))
    return out

MAKE2 = {'pole': pole, 'wire': wire, 'planter': planter, 'news': news, 'cone': cone, 'bags': bags, 'dumpster': dumpster, 'cafe': cafe, 'ac': ac, 'meter': meter, 'mail': mail, 'bike': bike, 'escape': escape, 'bollard': bollard, 'flag': flag}

MAKE = {'lamp': lambda: lamp(False), 'lampTall': lambda: lamp(True), 'signal': signal, 'signalHead': signal_head, 'signalArm': signal_arm, 'bench': bench, 'hydrant': hydrant, 'bin': bin_, 'stop': stop, 'post': post, 'rock': rock, 'cactus': cactus, 'bale': bale, **MAKE2}
if __name__ == '__main__':
    import bpy
    out = []; names = list(LOOK); made = {}
    for name, f in MAKE.items():
        m = together(f()); t = m.t; m = m.only((t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])); made[name] = m
        pack.scene((16, 16), 64); s = bpy.context.scene; s.cycles.use_denoising = False; s.world.light_settings.distance = .6; o = pack.thing('p', Mesh(m.v, m.t, m.n, 0), ['x'], {'x': ((.5, .5, .5), 1, 0)}, {})
        if name not in ('signalHead', 'signalArm', 'wire', 'escape', 'ac', 'flag'): bpy.ops.mesh.primitive_plane_add(size=30)
        c = o.data.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT'); o.data.color_attributes.active_color = c; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='AO', target='VERTEX_COLORS'); q = np.empty(len(m.v) * 4); o.data.color_attributes['ao'].data.foreach_get('color', q); ao = np.clip(q.reshape(-1, 4)[:, 0], 0, 1)
        key = m.t.reshape(-1) * 64 + np.repeat(m.m, 3); u, inv = np.unique(key, return_inverse=True); v = u // 64; L = [LOOK[names[k]] for k in u % 64]; col = np.array([l[0] for l in L]); mask = np.array([l[1:] for l in L]); shade = np.where(mask[:, 1:2] > 0, 1, (.25 + .75 * ao[v])[:, None])
        out.append(dict(name=name, index=inv.reshape(-1), attrs=dict(position=(m.v[v].astype(np.float32), 3, False), normal=(np.concatenate([np.round(m.n[v] * 127), 0 * v[:, None]], 1).astype(np.int8), 4, True), aColour=((col * shade).astype(np.float32), 3, False), aMask=(mask.astype(np.float32), 3, False)))); print(name, len(m.t), flush=True)
    pack.bundle('props/props.bin', out)
    if 'look' in sys.argv:
        L = {n: (c, .85 - .7 * g, .3 * (g > .3)) for n, (c, _, _, g) in LOOK.items()}; L['tint'] = ((.25, .3, .15), .9, 0); pack.scene((1280, 640), 24)
        for n, x, y in (('pole', -7.6, 0), ('bike', -5.6, 0), ('news', -4.2, 0), ('mail', -3.4, 0), ('cafe', -1.4, 0), ('planter', 1.2, 0), ('dumpster', 3.4, 0), ('bags', 5.2, 0), ('cone', 6.2, 0), ('bollard', 6.7, 0), ('meter', 7.2, 0), ('ac', 1.2, 1.6), ('escape', 4.6, 2.4)): pack.thing(n, made[n].moved((x, y, 0)), names, L, {'r': 4, 'lamp': 4, 'walk': 3})
        bpy.ops.mesh.primitive_plane_add(size=60); pack.shoot(f'{pack.TMP}shots/props.png', (0, 1.8, 9.5), (0, 1.5, 0), 32)
