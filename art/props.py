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
        'r': (lin(0xff2a1c), 0, 2, 0), 'y': (lin(0xffb01c), 0, 3, 0), 'g': (lin(0x2bff8a), 0, 4, 0), 'walk': (lin(0xff7a2a), 0, 1.2, 0)}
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

MAKE = {'lamp': lambda: lamp(False), 'lampTall': lambda: lamp(True), 'signal': signal, 'signalHead': signal_head, 'signalArm': signal_arm, 'bench': bench, 'hydrant': hydrant, 'bin': bin_, 'stop': stop, 'post': post, 'rock': rock, 'cactus': cactus, 'bale': bale}
if __name__ == '__main__':
    import bpy
    out = []; names = list(LOOK); made = {}
    for name, f in MAKE.items():
        m = together(f()); t = m.t; m = m.only((t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])); made[name] = m
        pack.scene((16, 16), 64); s = bpy.context.scene; s.cycles.use_denoising = False; s.world.light_settings.distance = .6; o = pack.thing('p', Mesh(m.v, m.t, m.n, 0), ['x'], {'x': ((.5, .5, .5), 1, 0)}, {})
        if name not in ('signalHead', 'signalArm'): bpy.ops.mesh.primitive_plane_add(size=30)
        c = o.data.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT'); o.data.color_attributes.active_color = c; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='AO', target='VERTEX_COLORS'); q = np.empty(len(m.v) * 4); o.data.color_attributes['ao'].data.foreach_get('color', q); ao = np.clip(q.reshape(-1, 4)[:, 0], 0, 1)
        key = m.t.reshape(-1) * 64 + np.repeat(m.m, 3); u, inv = np.unique(key, return_inverse=True); v = u // 64; L = [LOOK[names[k]] for k in u % 64]; col = np.array([l[0] for l in L]); mask = np.array([l[1:] for l in L]); shade = np.where(mask[:, 1:2] > 0, 1, (.25 + .75 * ao[v])[:, None])
        out.append(dict(name=name, index=inv.reshape(-1), attrs=dict(position=(m.v[v].astype(np.float32), 3, False), normal=(np.concatenate([np.round(m.n[v] * 127), 0 * v[:, None]], 1).astype(np.int8), 4, True), aColour=((col * shade).astype(np.float32), 3, False), aMask=(mask.astype(np.float32), 3, False)))); print(name, len(m.t), flush=True)
    pack.bundle('props/props.bin', out)
    if 'look' in sys.argv:
        L = {n: (c, .85 - .7 * g, .3 * (g > .3)) for n, (c, _, _, g) in LOOK.items()}; L['tint'] = ((.25, .3, .15), .9, 0); pack.scene((1280, 640), 24)
        for n, x, y in (('hydrant', -3.6, 0), ('bin', -2.7, 0), ('bench', -1.2, 0), ('signalHead', .3, 1.1), ('stop', 1.2, 0), ('rock', 2.8, 0), ('cactus', 4.6, 0), ('bale', -5.2, 0), ('signal', 6.0, 0), ('lamp', -6.6, 0)): pack.thing(n, made[n].moved((x, y, 0)), names, L, {'r': 4, 'lamp': 4, 'walk': 3})
        bpy.ops.mesh.primitive_plane_add(size=60); pack.shoot(f'{pack.TMP}shots/props.png', (0, 1.8, 9.5), (0, 1.5, 0), 32)
