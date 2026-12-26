"""Pictures of models for checking (preview), soft shading (bake), and the file format of the game (write)."""
import os, json, math
import numpy as np

COLOURS = {'pocket': ((.03, .031, .033), .35, .8), 'mesh': ((.01, .01, .011), .5, 0), 'paint': ((.30, .008, .012), .3, .6), 'gap': ((.004, .004, .004), .9, 0), 'trim': ((.012, .012, .013), .6, 0), 'gloss': ((.006, .006, .007), .12, 0), 'chrome': ((.75, .76, .78), .12, 1), 'glass': ((.02, .025, .03), .03, 0), 'lens': ((.6, .62, .65), .03, 0), 'head': ((1, .97, .9), .2, 0), 'red': ((.05, .001, .002), .05, 0), 'tail': ((1, .03, .02), .3, 0), 'left': ((.9, .35, .03), .3, 0), 'right': ((.9, .35, .03), .3, 0), 'rubber': ((.012, .012, .012), .85, 0), 'rim': ((.42, .43, .45), .25, 1), 'steel': ((.35, .35, .36), .3, 1), 'caliper': ((.5, .02, .02), .3, 0), 'plate': ((.8, .8, .76), .5, 0), 'mirror': ((.8, .85, .9), .02, 1), 'liner': ((.004, .004, .004), 1, 0), 'cloth': ((.03, .028, .026), .9, 0), 'reverse': ((.6, .6, .62), .2, 0), 'amber': ((.6, .25, .02), .3, 0)}
GLOW = {'head': 6, 'tail': 5}
# Check pictures and half-finished files. Not part of the game.
TMP = os.path.join(os.environ.get('ART_TMP') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'artifacts', 'art'), '')
os.makedirs(TMP + 'shots', exist_ok=True)

def scene(size=(960, 540), samples=24):
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = samples; s.cycles.use_denoising = True; s.cycles.max_bounces = 5
    s.render.resolution_x, s.render.resolution_y = size; s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - Medium High Contrast'
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; n = w.node_tree.nodes; bg = n['Background']
    # A street panorama that comes with Blender, as light for the check pictures.
    hdr = os.path.join(bpy.utils.resource_path('LOCAL'), 'datafiles', 'studiolights', 'world', 'city.exr')
    if os.path.exists(hdr): e = n.new('ShaderNodeTexEnvironment'); e.image = bpy.data.images.load(hdr); w.node_tree.links.new(e.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = 1.1
    else: bg.inputs[0].default_value = (.6, .7, .85, 1)
    return s
def to_blender(v): return np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)
def thing(name, mesh, names, colours=COLOURS, glow=GLOW):
    import bpy
    me = bpy.data.meshes.new(name); me.from_pydata(to_blender(mesh.v).tolist(), [], mesh.t.tolist()); used = sorted(set(mesh.m.tolist())); slot = {m: k for k, m in enumerate(used)}
    for m in used:
        c, r, metal = colours[names[m]]; mt = bpy.data.materials.new(names[m]); mt.use_nodes = True; b = mt.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = r; b.inputs['Metallic'].default_value = metal
        if names[m] == 'paint': b.inputs['Coat Weight'].default_value = 1; b.inputs['Coat Roughness'].default_value = .03
        if names[m] in ('glass', 'lens'): b.inputs['Alpha'].default_value = .55 if names[m] == 'glass' else .16
        if names[m] in glow: b.inputs['Emission Color'].default_value = (*c, 1); b.inputs['Emission Strength'].default_value = glow[names[m]]
        me.materials.append(mt)
    me.polygons.foreach_set('material_index', [slot[m] for m in mesh.m.tolist()]); me.polygons.foreach_set('use_smooth', [True] * len(mesh.t))
    me.normals_split_custom_set_from_vertices(to_blender(mesh.n).tolist()); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o
def shoot(path, at, to, lens=50):
    import bpy
    from mathutils import Vector
    s = bpy.context.scene; c = bpy.data.cameras.new('c'); c.lens = lens; o = bpy.data.objects.new('c', c); s.collection.objects.link(o); s.camera = o
    f = lambda v: Vector((v[0], -v[2], v[1])); o.location = f(at); o.rotation_euler = (f(to) - f(at)).to_track_quat('-Z', 'Y').to_euler(); s.render.filepath = path; bpy.ops.render.render(write_still=True)

VIEWS = {'front': ((3.3, 1.15, 5.0), (0, .62, .35)), 'rear': ((-2.9, 1.35, -5.3), (0, .65, -.3)), 'side': ((7.2, .95, 0), (0, .68, 0)), 'chase': ((0, 2.3, -6.6), (0, .8, 0)), 'nose': ((1.2, .95, 4.1), (.35, .6, 1.8)), 'tail': ((1.3, 1.15, -4.2), (.35, .72, -1.8)), 'top': ((3.0, 4.2, 3.2), (0, .6, 0))}
def preview(name, car, body, wheel, names, views=None, size=(800, 450)):
    import bpy
    scene(size, 14); thing('body', body, names); lay = {}
    for i, (x, z) in enumerate(((car.track, car.base), (-car.track, car.base), (car.track, -car.base), (-car.track, -car.base))):
        w = wheel if x > 0 else wheel.mirrored(); thing(f'w{i}', w.moved((x, car.R, z)), names)
    bpy.ops.mesh.primitive_plane_add(size=60); g = bpy.context.object; m = bpy.data.materials.new('g'); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (.09, .09, .095, 1); b.inputs['Roughness'].default_value = .55; g.data.materials.append(m)
    for v in views or os.environ.get('VIEWS', 'front,rear').split(','): shoot(f'{TMP}shots/{name}-{v}.png', *VIEWS[v], lens=62 if v in ('front', 'rear', 'side') else 50)

def bake(car, body, wheel):
    """How open every point is to the sky, with the wheels on and the road below: soft shading that never has to be worked out again."""
    import bpy
    scene((16, 16), 40); s = bpy.context.scene; s.cycles.use_denoising = False; s.world.light_settings.distance = 1.2
    names = [str(k) for k in range(100)]; flat = {n: ((.5, .5, .5), 1, 0) for n in names}; made = []
    places = [(car.track, car.base), (-car.track, car.base), (car.track, -car.base), (-car.track, -car.base)] if car.name != 'truck' else [(car.track, 2.5), (-car.track, 2.5), (car.track, -2.3), (-car.track, -2.3)]
    one = lambda m: type(m)(m.v, m.t, m.n, 0)
    made.append(thing('body', one(body), names, flat, {}))
    for i, (x, z) in enumerate(places): made.append(thing(f'w{i}', one(wheel if x > 0 else wheel.mirrored()).moved((x, car.R, z)), names, flat, {}))
    bpy.ops.mesh.primitive_plane_add(size=30)
    out = []
    for o, m in ((made[0], body), (made[1], wheel)):
        a = o.data.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT'); o.data.color_attributes.active_color = a
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.object.bake(type='AO', target='VERTEX_COLORS'); c = np.empty(len(m.v) * 4); o.data.color_attributes['ao'].data.foreach_get('color', c); q = m.copy(); q.ao = np.clip(c.reshape(-1, 4)[:, 0], 0, 1); out.append(q)
    return out

def write(name, car, lods, names, folder='cars', info=None, kinds=('body', 'wheel')):
    """
    One file per model: the length of a JSON text, the text, then the numbers it points to.
    A point is four 16-bit numbers (place, openness to the sky) and four 8-bit numbers (direction, material).
    """
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', folder); os.makedirs(out, exist_ok=True); blob = b''; parts = []
    def add(a):
        nonlocal blob
        blob += b'\0' * (-len(blob) % 4); at = len(blob); blob += a.tobytes(); return at
    for part, mesh in [(f'{n}{k}', m) for k, *ms in lods for n, m in zip(kinds, ms)]:
        # Points on the line between two materials belong to both.
        order = np.argsort(mesh.m, kind='stable'); t = mesh.t[order]; m = mesh.m[order]; key = t.reshape(-1) * 256 + np.repeat(m, 3); u, inv = np.unique(key, return_inverse=True); inv = inv.reshape(-1); v = u // 256; mat = u % 256
        p = mesh.v[v]; lo, hi = p.min(0), p.max(0); mid = (lo + hi) / 2; half = max((hi - lo).max() / 2, 1e-6); q = np.round((p - mid) / half * 32767).astype(np.int16); ao = np.round(mesh.ao[v] * 32767).astype(np.int16)
        n = np.round(mesh.n[v] / (np.linalg.norm(mesh.n[v], axis=1, keepdims=True) + 1e-9) * 127).astype(np.int8); big = len(v) > 65535
        groups = [[names[g], int(np.searchsorted(m, g) * 3), int((m == g).sum() * 3)] for g in np.unique(m)]
        parts.append(dict(name=part, points=len(v), indices=len(inv), wide=big, place=add(np.concatenate([q, ao[:, None]], 1).astype(np.int16)), turn=add(np.concatenate([n, mat[:, None].astype(np.int8)], 1)), index=add(inv.astype(np.uint32 if big else np.uint16)), middle=[round(float(x), 5) for x in mid], half=round(float(half), 5), groups=groups))
    head = json.dumps(dict(name=name, parts=parts, info=info or (dict(base=car.base, track=car.track, radius=car.R) if car else {}))).encode(); head += b' ' * (-(len(head) + 4) % 4)
    with open(f'{out}/{name}.bin', 'wb') as f: f.write(len(head).to_bytes(4, 'little') + head + blob)
    print(name, round((len(head) + len(blob)) / 1024), 'KB', flush=True)

# The middle of the steering wheel in the sedan, and how far it leans back.
HUB, LEAN = (.36, .9, .42), .42
def look_inside(name, cabin, body, wheel, col, names, looks):
    import bpy
    s = scene((960, 540), 40); s.cycles.max_bounces = 6; import cars
    c = cabin.car; shell = cars.finish(c, c.build(.03, 0)); shell.m[shell.m == cars.M['glass']] = 0 if False else shell.m[shell.m == cars.M['glass']]; shell = shell.only(~np.isin(shell.m, [cars.M['glass'], cars.M['cloth']])); o = thing('car', shell, cars.MATERIALS)
    for m in o.data.materials: m.use_backface_culling = True
    thing('cabin', body, names, looks, {}); up = np.array([0, cabin.up, cabin.ahead])
    for m in (wheel, col): thing('w', m.turned(LEAN, 0).moved(np.array(HUB) + up), names, looks, {})
    bpy.ops.mesh.primitive_plane_add(size=60)
    eye = np.array([.36, 1.163, -.02]) + up; shoot(f'{TMP}shots/{name}-in.png', eye, eye + np.array([-.02, -.16, 1]), lens=20)
    shoot(f'{TMP}shots/{name}-in2.png', eye, eye + np.array([-.8, -.45, .75]), lens=20)
def bake_inside(cabin, body, wheel, col):
    import bpy, cars
    s = scene((16, 16), 48); s.cycles.use_denoising = False; s.world.light_settings.distance = .5
    names = [str(k) for k in range(100)]; flat = {n: ((.5, .5, .5), 1, 0) for n in names}; one = lambda m: type(m)(m.v, m.t, m.n, 0); up = np.array([0, cabin.up, cabin.ahead])
    a = thing('cabin', one(body), names, flat, {}); w = thing('w', one(wheel.turned(LEAN, 0).moved(np.array(HUB) + up)), names, flat, {}); k = thing('k', one(col.turned(LEAN, 0).moved(np.array(HUB) + up)), names, flat, {}); out = []
    for o, m in ((a, body), (w, wheel), (k, col)):
        c = o.data.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT'); o.data.color_attributes.active_color = c
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='AO', target='VERTEX_COLORS'); v = np.empty(len(m.v) * 4); o.data.color_attributes['ao'].data.foreach_get('color', v); q = m.copy(); q.ao = np.clip(v.reshape(-1, 4)[:, 0], 0, 1); out.append(q)
    return out

def bundle(path, parts):
    """Several shapes in one file. Each part has an index and attributes: name -> (numbers, how many per point, stretch to 0..1)."""
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', path); os.makedirs(os.path.dirname(out), exist_ok=True); blob = b''; info = []
    def add(a):
        nonlocal blob
        blob += b'\0' * (-len(blob) % 4); at = len(blob); blob += a.tobytes(); return at
    for p in parts:
        n = len(next(iter(p['attrs'].values()))[0]); index = p['index'].astype(np.uint16 if n < 65536 else np.uint32)
        info.append(dict(name=p['name'], points=n, indices=len(index), index=add(index), wide=n >= 65536, attrs=[dict(name=k, type=str(a.dtype), size=size, stretch=stretch, at=add(a)) for k, (a, size, stretch) in p['attrs'].items()], **p.get('info', {})))
    head = json.dumps(info).encode(); head += b' ' * (-(len(head) + 4) % 4); open(out, 'wb').write(len(head).to_bytes(4, 'little') + head + blob); print(path, (len(head) + len(blob)) // 1024, 'KB', flush=True)
