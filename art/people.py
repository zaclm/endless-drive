"""
Models the people on the pavements: python art/people.py [look]
Each figure is blended from simple volumes like clay. Every point also knows which limb it hangs on and how
firmly, so the graphics card can make hundreds of them walk.
"""
import sys, os
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import *
import pack
# What a part is made of; the game gives each person their own colours.
OWN, COAT, TROUSERS, SKIN, HAIR, SHOE, BAG, SHIRT = range(8)
HIP, KNEE, SHOULDER, ELBOW = .93, .5, 1.43, 1.12

def figure(kind):
    man = kind in 'ac'; wide = .205 if man else .172; hip = .155 if man else .165; ax = wide + .035; long = kind == 'b'; hood = kind == 'c'
    def parts(p):
        x, y, z = v3(p); m = np.stack([np.abs(x), y, z], -1); X = m[..., 0]; out = {}
        # Trunk: chest, waist, hips.
        chest = ball(p, (0, 1.29, .0), (wide * .98, .2, .122)); belly = ball(p, (0, 1.08, .005), (wide * (.84 if man else .74), .19, .108)); d = join(chest, belly, .09); d = join(d, rod(m, (0, 1.42, -.005), (wide * .86, 1.425, -.01), .062, .056), .06)
        if not man: d = join(d, ball(m, (.075, 1.27, .085), (.068, .066, .055)), .04)
        seat = join(ball(p, (0, .95, -.01), (hip, .13, .118)), ball(m, (.075, .93, -.05), (.082, .085, .075)), .05)
        arm = join(rod(m, (wide * .92, 1.41, -.01), (ax + .012, ELBOW, -.015), .056 if man else .046, .047 if man else .039), rod(m, (ax + .012, ELBOW, -.015), (ax + .014, .885, .045), .046 if man else .038, .034 if man else .03), .02)
        if long: skirt = np.maximum(np.hypot(x / 1.12, z) - (.125 + .10 * np.clip(1.02 - y, 0, .5)), np.maximum(y - 1.06, .55 - y)); d = join(d, skirt, .06)
        else: d = join(d, np.maximum(ball(p, (0, 1.0, 0), (hip * 1.06, .14, .13)), .9 - y), .04)
        if hood: d = join(d, ball(p, (0, 1.485, -.085), (.12, .062, .062)), .04); d = join(d, box(p, (0, .985, .0), (.15, .02, .11), .02), .03)
        else: d = join(d, ring(p * [1, 1, 1] - [0, 0, -.01], (0, 1.492, 0), .062, .016, 1), .02)
        out[COAT] = join(d, arm, .035)
        leg = join(rod(m, (.088, .9, -.005), (.092, KNEE, .012), .083 if man else .08, .056 if man else .052), rod(m, (.092, KNEE, .012), (.092, .1, -.012), .058 if man else .05, .043 if man else .037), .03); out[TROUSERS] = join(seat, leg, .05)
        out[SHOE] = join(join(ball(m, (.093, .045, .062), (.044, .04, .1)), ball(m, (.092, .055, -.02), (.04, .055, .052)), .03), np.maximum(np.abs(X - .093) - .045, np.maximum(np.abs(y - .012) - .012, np.abs(z - .03) - .13)), .012)
        head = join(ball(p, (0, 1.655, .0), (.077, .107, .094)), ball(p, (0, 1.60, .028), (.055, .062, .062)), .04); head = join(head, rod(p, (0, 1.645, .088), (0, 1.622, .108), .011, .014), .014); head = join(head, ball(m, (.079, 1.64, -.005), (.012, .03, .018)), .008); head = carve(head, ball(m, (.032, 1.662, .1), (.02, .012, .02)), .012)
        hand = join(ball(m, (ax + .016, .83, .056), (.024, .05, .038)), rod(m, (ax + .006, .845, .085), (ax + .0, .81, .1), .011, .01), .012); out[SKIN] = np.minimum(np.minimum(head, rod(p, (0, 1.42, -.012), (0, 1.58, -.005), .052 if man else .044)), hand)
        cap = ball(p, (0, 1.685, -.014), (.09, .096, .106)); face = ball(p, (0, 1.615, .075), (.085, .105, .075)); h = carve(cap, face, .015)
        if kind == 'b': h = join(h, ball(p, (0, 1.53, -.062), (.095, .16, .055)), .04)
        if kind == 'd': h = join(h, ball(p, (0, 1.735, -.105), (.046, .044, .046)), .012)
        if kind == 'c': h = np.maximum(join(cap, box(p, (0, 1.70, .115), (.07, .008, .05), .008), .012), 1.665 - y - .3 * np.maximum(-z, 0))
        out[HAIR] = h
        if kind == 'c': bag = box(p, (0, 1.24, -.185), (.135, .2, .07), .055); out[BAG] = join(np.minimum(bag, box(p, (0, 1.14, -.255), (.1, .08, .025), .02)), ring(np.stack([X - .1, y, z], -1), (0, 1.26, -.02), .165, .015, 0) + (z < -.16) * 1.0, .01)
        if kind == 'b': bag = box(p, (-.235, .8, -.0), (.045, .1, .13), .03); out[BAG] = np.minimum(bag, ring(p, (-.225, .92, -.0), .09, .009, 0))
        if kind == 'a': out[SHIRT] = np.maximum(ball(p, (0, 1.36, .055), (.06, .14, .085)), -(.0) + 0 * y)
        return out
    def f(p): return np.min(np.stack(list(parts(p).values())), 0)
    m = grow(f, (-.42, -.01, -.33), (.42, 1.82, .3), .0165, relax=3); mid = m.v[m.t].mean(1); d = parts(mid); keys = list(d); m.m = np.array(keys)[np.argmin(np.stack([d[k] for k in keys]), 0)]; return m

def hang(m, kind):
    """The limb each point belongs to: height of its joint and of the bend below it, side (legs 1, arms 2) and how firmly it is carried along."""
    x, y, z = m.v.T; s = np.sign(x); wide = .205 if kind in 'ac' else .172; out = np.zeros((len(m.v), 4)); zone = np.zeros(len(m.v), int); zone[m.t.ravel()] = np.repeat(m.m, 3)
    arm = (np.abs(x) > wide * .93 + .012 * (y < 1.3)) & (y > .7) & (y < 1.46) & np.isin(zone, [COAT, SKIN]) & ~((kind == 'b') & (y < 1.04) & (np.abs(x) < wide + .0)); leg = np.isin(zone, [TROUSERS, SHOE]) | ((zone == COAT) & (y < .92))
    if kind == 'b': arm |= (zone == BAG)
    out[leg] = np.stack([0 * y + HIP, 0 * y + KNEE, s, ease(.96, .78, y) * np.where((zone == COAT), .55, 1) * ease(.0, .035, np.abs(x) + (y < .8))], 1)[leg]
    out[arm] = np.stack([0 * y + SHOULDER, 0 * y + ELBOW, np.where(zone == BAG, -1, s) * 2, np.where(zone == BAG, 1, ease(1.46, 1.36, y))], 1)[arm]; return out

if __name__ == '__main__':
    out = []
    for kind in 'abcd':
        full = figure(kind); made = [thin(full, 1900), thin(full, 340)]
        for k, m in enumerate(made):
            # Soft shading from the ground up and in the folds between limbs.
            import bpy
            pack.scene((16, 16), 48); s = bpy.context.scene; s.cycles.use_denoising = False; s.world.light_settings.distance = .5; o = pack.thing('p', Mesh(m.v, m.t, m.n, 0), ['x'], {'x': ((.5, .5, .5), 1, 0)}, {}); c = o.data.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT'); o.data.color_attributes.active_color = c; o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='AO', target='VERTEX_COLORS'); q = np.empty(len(m.v) * 4); o.data.color_attributes['ao'].data.foreach_get('color', q); ao = q.reshape(-1, 4)[:, 0]
            limb = hang(m, kind); key = m.t.reshape(-1) * 16 + np.repeat(m.m, 3); u, inv = np.unique(key, return_inverse=True); v = u // 16
            out.append(dict(name=f'{kind}{k}', index=inv.reshape(-1), attrs=dict(position=(m.v[v].astype(np.float32), 3, False), normal=(np.concatenate([np.round(m.n[v] * 127), 0 * v[:, None]], 1).astype(np.int8), 4, True), aPaint=(np.stack([np.clip(ao[v], 0, 1) * 255, u % 16], 1).astype(np.uint8), 2, False), aLimb=(limb[v].astype(np.float32), 4, False)))); print(kind, k, len(m.t), len(v), flush=True)
    pack.bundle('people/people.bin', out)
    if 'look' in sys.argv:
        L = {str(k): v for k, v in enumerate([((.2, .2, .2), .8, 0), ((.05, .08, .14), .8, 0), ((.03, .035, .05), .8, 0), ((.5, .3, .22), .5, 0), ((.05, .03, .02), .6, 0), ((.03, .025, .02), .4, 0), ((.25, .1, .05), .5, 0), ((.7, .7, .66), .8, 0)])}; pack.scene((960, 540), 24)
        for i, kind in enumerate('abcd'): pack.thing(kind, thin(figure(kind), 1900).moved(((i - 1.5) * .85, 0, 0)), [str(k) for k in range(8)], L, {})
        import bpy; bpy.ops.mesh.primitive_plane_add(size=60); pack.shoot(f'{pack.TMP}shots/people.png', (.9, 1.35, 4.6), (0, .92, 0), 50)
