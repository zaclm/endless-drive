"""
The people on the pavements: python art/people.py [look]
Twelve kinds built with figures.py. Every point also knows which limb it hangs on and how firmly, so the
graphics card can make hundreds of them walk. The game gives each person their own colours.
"""
import sys, os
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from figures import *
import pack
KINDS = {
    'a': dict(sex='m', top='blazer', hair='side', seed=3, extra=('tie', 'briefcase')),
    'b': dict(sex='f', top='dress', hair='long', seed=5, shoes='heel', extra=('necklace',)),
    'c': dict(sex='m', top='hoodie', hair='crop', hat='cap', legs='jeans', shoes='sneaker', seed=11, extra=('backpack',)),
    'd': dict(sex='f', top='shirt', hair='bun', legs='high', shoes='heel', seed=14, extra=('tote',)),
    'e': dict(sex='m', top='tee', hair='short', beard='short', legs='shorts', shoes='sneaker', seed=21, w=1.08),
    'f': dict(sex='f', top='jacket', hair='wavy', legs='jeans', shoes='boot', seed=25, extra=('neckscarf',)),
    'g': dict(sex='m', top='shirt', hair='bald', glasses='square', w=1.2, belly=.8, old=.6, seed=8),
    'h': dict(sex='f', top='cardigan', hair='bob', legs='skirt', glasses='round', old=.8, w=1.12, seed=31),
    'i': dict(sex='m', top='jacket', hair='short', hat='beanie', beard='full', legs='jeans', shoes='boot', seed=36),
    'j': dict(sex='f', top='tank', hair='pony', legs='leggings', shoes='sneaker', hat='phones', seed=41, w=.95),
    'k': dict(sex='m', top='polo', hair='quiff', glasses='sun', legs='trousers', shoes='sneaker', seed=44, extra=('watch',)),
    'l': dict(sex='f', top='coat', hat='scarf', legs='wide', seed=52, extra=('satchel',)),
}
# Triangles up close, across the street and far away.
SIZES = (7000, 1500, 340)

def shade(m, samples=40):
    """Soft shading from the ground up and in the folds between limbs, per point."""
    import bpy
    pack.scene((16, 16), samples); s = bpy.context.scene; s.cycles.use_denoising = False; s.world.light_settings.distance = .4; o = pack.thing('p', Mesh(m.v, m.t, m.n, 0), ['x'], {'x': ((.5, .5, .5), 1, 0)}, {}); c = o.data.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT'); o.data.color_attributes.active_color = c; o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='AO', target='VERTEX_COLORS'); q = np.empty(len(m.v) * 4); o.data.color_attributes['ao'].data.foreach_get('color', q); return q.reshape(-1, 4)[:, 0]
def ready(name, m, l, ao):
    """Points with one material each, packed small: place, direction, openness, material, limb and firmness (on a head: age and stubble), place on the sheet of strands."""
    key = m.t.reshape(-1) * 32 + np.repeat(m.m, 3); u, inv = np.unique(key, return_inverse=True); v = u // 32
    paint = np.stack([np.clip(ao[v], 0, 1) * 255, u % 32, l[v, 2] + 2, np.clip(l[v, 3], 0, 1) * 255], 1).round().astype(np.uint8)
    return dict(name=name, index=inv.reshape(-1), attrs=dict(position=(m.v[v].astype(np.float32), 3, False), normal=(np.concatenate([np.round(m.n[v] / (np.linalg.norm(m.n[v], axis=1, keepdims=True) + 1e-9) * 127), 0 * v[:, None]], 1).astype(np.int8), 4, True), aPaint=(paint, 4, False), aHair=(m.h[v], 4, True)))
def made(name, spec, sizes=SIZES):
    """All sizes of one person."""
    s, parts = figure(**spec); out = []
    for k, n in enumerate(sizes):
        m, l = finish(parts, n, k == 0); strand = m.h[:, 3] > 0; solid = ~strand[m.t].any(1); used = np.unique(m.t[solid]); ao = np.ones(len(m.v)); ao[used] = shade(m.only(solid)); ao[strand] = .62 + .38 * m.h[strand, 1] / 255; hole = (m.v[:, 1] > 1.24) & (m.v[:, 1] < 1.47) & (np.abs(m.v[:, 0]) > .12); ao[hole] = np.maximum(ao[hole], .78); face = (l[:, 2] == 0) & (m.v[:, 1] > 1.5) & ~strand; ao[face] = 1 - (1 - .38 * ease(1.530, 1.565, m.v[face, 1])) * (1 - ao[face]); inner = np.isin(np.arange(len(m.v)), m.t[np.isin(m.m, [S['tooth'], S['mouth'], S['tongue']])]); ao[inner] = .30; out.append(ready(f'{name}{k}', m, l, ao)); print(name, k, len(m.t), flush=True)
    return out

def kept(name, spec):
    """A passer-by, kept in art/build/people until a script that shapes them changes. `people.py one a` makes a single one, so several can be made side by side."""
    import hashlib, pickle
    here = os.path.dirname(os.path.abspath(__file__)); store = os.path.join(here, 'build', 'people'); os.makedirs(store, exist_ok=True); key = hashlib.sha1((repr((spec, SIZES)) + ''.join(open(os.path.join(here, f), encoding='utf-8').read() for f in ('people.py', 'figures.py', 'heads.py', 'strands.py', 'base.py'))).encode()).hexdigest()[:12]; path = os.path.join(store, f'{name}-{key}.pickle')
    if not os.path.exists(path): pickle.dump(made(name, spec), open(path, 'wb'))
    return pickle.load(open(path, 'rb'))
if __name__ == '__main__':
    if sys.argv[1:2] == ['one']: [kept(k, KINDS[k]) for k in sys.argv[2:]]
    else: pack.bundle('people/people.bin', [p for k, s in KINDS.items() for p in kept(k, s)])
