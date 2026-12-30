"""
Turns the car models fetched by fetch.py into cars of this game: python art/autos.py [book] [name ...]
Originals: Daniel Zhabotinsky, CC BY 4.0. Ours: size and place, paint, lamps, glass, plates, wheels, soft shading, distance versions.
Places are metres: x to the left, y up, z ahead; 0,0,0 is the road under the middle between the axles.
"""
import sys, os, io, json, struct, hashlib
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '..', 'public', 'cars')
STUFF = ['paint', 'gap', 'trim', 'gloss', 'chrome', 'glass', 'lens', 'head', 'red', 'tail', 'left', 'right', 'rubber', 'rim', 'steel', 'caliper', 'plate', 'mirror', 'liner', 'cloth', 'reverse', 'amber', 'pocket', 'mesh', 'skin', 'sign']
K = {n: k for k, n in enumerate(STUFF)}
NONE = 255  # no picture: the colour comes from the list in carMaterials.ts

# Cars ------------------------------------------------------------------------------------------------------------------
# half: half the wheelbase to reach; R: wheel radius in the game; own: our own wheel design instead of the one in the file.
CARS = {
    'sedan': dict(half=1.38, R=.325, own='Sedan', plate=(.47, .70)), 'suv': dict(half=1.36, R=.35, own='Suv', plate=(.52, .84)),
    'hatch': dict(half=1.24, R=.292), 'sport': dict(half=1.32, R=.34, bare=True), 'taxi': dict(half=1.4, R=.32), 'offroad': dict(half=1.38, R=.4),
    'van': dict(half=1.62, R=.36), 'truck': dict(half=2.12, R=.42), 'saloon': dict(half=1.3, R=.3), 'limo': dict(half=1.31, R=.31),
    'wagon': dict(half=1.33, R=.315), 'pickup': dict(half=1.4, R=.35), 'coupe': dict(half=1.36, R=.335),
}
PAINTED = {'bodycolor', 'solar_body', 'dust_body', 'body', 'prototipos95_bodycolour', 'taxi_old_bodycolour'}
PLAIN = {'plastic': 'trim', 'solar_glass_rim': 'gloss', 'dust_glass_rim': 'gloss', 'solar_void': 'cloth', 'dust_void': 'cloth', '07_-_default': 'gloss', 'void': 'cloth', 'metall': 'trim', 'interior': 'cloth'}
LAMPS = ('headlights', 'light')
INSIDE = ('interior', 'dashboard', 'seat', 'steering', 'doorcard', 'gearknob', 'gear')
GONE = ('numberplate', 'taxi_rooflight')

# The book of pictures ---------------------------------------------------------------------------------------------------
# Same picture in several cars: all take the first one.
SAME = {'e1dd18': 'a33086', '480edc': 'a33086', 'bbf301': '34d26f', '399eb1': '8c893b', '114cff': 'd9ce62'}
WHOLE = ['a33086', '34d26f', '2837c9', 'bfd043', '715343', '1893e7', '60b170', '863c3a']  # a page each
QUARTER = ['1bf5b5', 'adcf02', '8c893b', 'ef187d', '7b3a7d', '0287e1', '55e336', 'e6edc3', 'c680b2', '6681b7', '5b7528', '34dbad', '5478da', 'd8dd28', '1ccc25', '6f0c67', '5284ac', 'cb6e78', 'e1c389', 'd7d876', 'd9ce62', 'c3f186', 'taxi']
def place(key):
    """Page of a picture, and where on it: (page, left, bottom, size)."""
    if key in WHOLE: return WHOLE.index(key), 0., 0., 1.
    q = QUARTER.index(key); return len(WHOLE) + q // 4, (q % 4 % 2) * .5, (q % 4 // 2) * .5, .5
PAGES = len(WHOLE) + -(-len(QUARTER) // 4)

# Reading a glb ------------------------------------------------------------------------------------------------------------
TYPES = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}; SIZE = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
class File:
    def __init__(self, name):
        self.b = b = open(os.path.join(HERE, 'source', 'cars', name + '.glb'), 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; self.j = json.loads(b[20:20 + n]); self.off = 20 + n + 8
    def view(self, i): v = self.j['bufferViews'][i]; o = self.off + v.get('byteOffset', 0); return self.b[o:o + v['byteLength']]
    def numbers(self, i):
        a = self.j['accessors'][i]; v = self.j['bufferViews'][a['bufferView']]; t = TYPES[a['componentType']]; c = SIZE[a['type']]; w = t().nbytes * c; st = v.get('byteStride') or w; o = self.off + v.get('byteOffset', 0) + a.get('byteOffset', 0)
        r = np.lib.stride_tricks.as_strided(np.frombuffer(self.b, np.uint8, (a['count'] - 1) * st + w, o), (a['count'], w), (st, 1)); return np.frombuffer(r.tobytes(), t).reshape(-1, c)
    def picture(self, tex):
        """Short number of a picture, or None."""
        if tex is None: return None
        d = self.view(self.j['images'][self.j['textures'][tex['index']]['source']]['bufferView']); return hashlib.md5(d).hexdigest()[:6], d
    def pieces(self):
        j, out = self.j, []
        def walk(i, M):
            x = j['nodes'][i]; L = np.eye(4)
            if 'matrix' in x: L = np.array(x['matrix'], float).reshape(4, 4).T
            else:
                X, Y, Z, W = x.get('rotation', [0, 0, 0, 1]); R = np.array([[1 - 2 * (Y * Y + Z * Z), 2 * (X * Y - Z * W), 2 * (X * Z + Y * W)], [2 * (X * Y + Z * W), 1 - 2 * (X * X + Z * Z), 2 * (Y * Z - X * W)], [2 * (X * Z - Y * W), 2 * (Y * Z + X * W), 1 - 2 * (X * X + Y * Y)]]); L[:3, :3] = R * np.array(x.get('scale', [1, 1, 1])); L[:3, 3] = x.get('translation', [0, 0, 0])
            M = M @ L
            if 'mesh' in x:
                for p in j['meshes'][x['mesh']]['primitives']:
                    at = p['attributes']; A = M[:3, :3]; v = self.numbers(at['POSITION']).astype(float) @ A.T + M[:3, 3]; n = self.numbers(at['NORMAL']).astype(float) @ np.linalg.inv(A); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
                    t = self.numbers(p['indices']).reshape(-1, 3).astype(int); t = t[:, ::-1] if np.linalg.det(A) < 0 else t; uv = self.numbers(at['TEXCOORD_0']).astype(float) if 'TEXCOORD_0' in at else np.zeros((len(v), 2))
                    turn = lambda q: np.stack([q[:, 2], q[:, 1], -q[:, 0]], 1); out.append((x['name'].lower(), j['materials'][p['material']], turn(v), turn(n), uv, t))
            for c in x.get('children', []): walk(c, M)
        for r in j['scenes'][j.get('scene', 0)]['nodes']: walk(r, np.eye(4))
        return out

# A mesh whose triangles own their corners' data: place and direction, picture place, stuff and page ---------------------------
class Skin:
    def __init__(self, v, n, uv, t, m, page, ao=None):
        self.v, self.n, self.uv, self.t = np.asarray(v, float), np.asarray(n, float), np.asarray(uv, float), np.asarray(t, int).reshape(-1, 3)
        k = len(self.t); self.m = np.full(k, m) if np.isscalar(m) else np.asarray(m); self.page = np.full(k, page) if np.isscalar(page) else np.asarray(page); self.ao = np.ones(len(self.v)) if ao is None else ao
    def only(self, pick):
        t = self.t[pick]; u, i = np.unique(t.reshape(-1), return_inverse=True); return Skin(self.v[u], self.n[u], self.uv[u], i.reshape(-1, 3), self.m[pick], self.page[pick], self.ao[u])
    def moved(self, by): return Skin(self.v + np.asarray(by, float), self.n, self.uv, self.t, self.m, self.page, self.ao)
    def mirrored(self): f = np.array([-1, 1, 1.]); return Skin(self.v * f, self.n * f, self.uv, self.t[:, ::-1], self.m, self.page, self.ao)
    def mid(self): return self.v[self.t].mean(1)
def join(parts):
    parts = [p for p in parts if len(p.t)]; at = np.cumsum([0] + [len(p.v) for p in parts])[:-1]
    return Skin(np.concatenate([p.v for p in parts]), np.concatenate([p.n for p in parts]), np.concatenate([p.uv for p in parts]), np.concatenate([p.t + a for p, a in zip(parts, at)]), np.concatenate([p.m for p in parts]), np.concatenate([p.page for p in parts]), np.concatenate([p.ao for p in parts]))

def lamp_kind(rgb, z, x):
    """What a piece of lamp glass is, from its colour and place."""
    r, g, b = rgb; top = max(rgb) + 1e-6
    if b > .55 * top: return np.where(z > 0, K['head'], K['reverse'])
    if g > .3 * r: return np.where(x > 0, K['left'], K['right'])
    return np.where(z > 0, K['amber'], K['tail'])

def read(name):
    """Body, wheel (rear left, around its own middle) and what is known about the car."""
    spec, f = CARS[name], File(name); pieces = f.pieces(); pics = {}
    body, wheels, inside, rooms = [], [], [], []
    size = np.ptp(np.concatenate([v for _, _, v, *_ in pieces]), 0)
    if size[0] > size[2]:
        # Lies across: turned so that the bonnet is ahead.
        hood = np.concatenate([v for n, _, v, *_ in pieces if 'hood' in n]).mean(0)[0]; s = 1 if hood > np.concatenate([v for _, _, v, *_ in pieces])[:, 0].mean() else -1
        q = lambda a: np.stack([-s * a[:, 2], a[:, 1], s * a[:, 0]], 1); pieces = [(n, m, q(v), q(d), uv, t) for n, m, v, d, uv, t in pieces]
    everything = np.concatenate([v for _, _, v, *_ in pieces]); mid = (everything.min(0) + everything.max(0)) / 2; ground = everything[:, 1].min()
    for node, mat, v, n, uv, t in pieces:
        v = v - [mid[0], ground, mid[2]]; mn = mat['name'].lower(); pbr = mat.get('pbrMetallicRoughness', {}); pic = f.picture(pbr.get('baseColorTexture'))
        if any(g in node for g in GONE):
            if 'plate' in node: spec.setdefault('found', []).append((v.min(0), v.max(0)))
            continue
        is_wheel = ('wheel' in node and 'steering' not in node and 'spare' not in node) or 'brake_disk' in node; is_in = any(k in node for k in INSIDE) and not is_wheel and 'glass' not in node
        if 'stoplight' in node and spec.get('own') and ('glass' in mn or 'bottom' in mn): continue  # a dark pane and a housing that cut through the lamp
        page, kind = NONE, 'skin'; uv = np.stack([uv[:, 0], 1 - uv[:, 1]], 1)
        if mn in PAINTED: kind = 'paint'
        elif ('glass' in mn and 'light' not in mn): kind = 'lens' if 'headlight' in node else 'glass'; pic = None
        elif mn in PLAIN: kind = PLAIN[mn]; pic = None
        elif pic is None: kind = 'trim'
        if is_wheel and spec.get('own'): pic = None
        lamp = pic and kind == 'skin' and any(k in mn for k in LAMPS)
        if pic:
            key, data = pic; key = SAME.get(key, key); page, a, b, s = place(key)
            if key not in pics: pics[key] = np.asarray(Image.open(io.BytesIO(data)).convert('RGB').resize((256, 256)), float)[::-1] / 255
            if lamp:
                c = uv[t].mean(1); c = c - np.floor(c); at = np.clip((c * 256).astype(int), 0, 255); col = np.stack([pics[key][np.clip(at[:, 1] + dy, 0, 255), np.clip(at[:, 0] + dx, 0, 255)] for dy in (-4, 0, 4) for dx in (-4, 0, 4)]).mean(0); q = v[t].mean(1)
                kind = np.array([int(lamp_kind(col[k], q[k, 2], q[k, 0])) for k in range(len(t))]); lum = col.max(1); kind = np.where(lum < .45, K['tail'], kind) if 'stoplight' in node and spec.get('own') else np.where(lum < .09, K['skin'], kind)
            if key == 'e6edc3':
                # The bright corner of this picture stands for polished metal.
                c = uv[t].mean(1); c = c - np.floor(c); kind = np.where((c[:, 0] < .1) & (c[:, 1] > .62) & (c[:, 1] < .71), K['chrome'], K['skin']); page = np.where(kind == K['chrome'], NONE, page)
            if s < 1 or kind_is(kind, 'paint'): uv = uv - np.floor(uv[t].mean(1).min(0)); uv = np.clip(uv, .003, .997) if s < 1 else uv
            uv = uv * s + [a, b]
        sk = Skin(v, n, uv, t, K[kind] if isinstance(kind, str) else kind, page)
        (wheels if is_wheel else inside if is_in else body).append(sk)
        if is_in or kind_is(kind, 'glass'): rooms.append((node, sk))
    W = join(wheels); c = W.mid(); rear = W.only((c[:, 2] < 0) & (c[:, 0] > 0)); front = W.only((c[:, 2] > 0) & (c[:, 0] > 0))
    hub = lambda q: (q.v.min(0) + q.v.max(0)) / 2
    r0 = (rear.v[:, 1].max() - rear.v[:, 1].min()) / 2; zr, zf = hub(rear)[2], hub(front)[2]; scale = spec['half'] * 2 / (zf - zr); shift = -(zf + zr) / 2; x = hub(rear)[0]
    lift = spec['R'] - r0 * scale
    fit = lambda q: Skin((q.v + [0, 0, shift]) * scale + [0, lift, 0], q.n, q.uv, q.t, q.m, q.page)
    spec['rooms'] = [(n, fit(q)) for n, q in rooms]; body, inside = fit(join(body)), fit(join(inside)); wheel = rear.moved(-hub(rear)); g = spec['R'] / r0; wheel.v = wheel.v * g
    lo, hi = body.v.min(0), body.v.max(0); print(f"{name}: scale {scale:.4f} length {hi[2] - lo[2]:.2f} width {hi[0] - lo[0]:.2f} height {hi[1]:.2f} tyre {r0 * scale:.3f} track {x * scale:.3f} nose {hi[2]:.2f} tail {lo[2]:.2f}  triangles {len(body.t)}+{len(inside.t)}+4x{len(wheel.t)}", flush=True)
    info = dict(base=spec['half'], track=round(x * scale, 4), radius=spec['R'], nose=round(float(hi[2]), 3), tail=round(float(lo[2]), 3), high=round(float(hi[1]), 3))
    plates = [((a + [0, 0, shift]) * scale + [0, lift, 0], (b + [0, 0, shift]) * scale + [0, lift, 0]) for a, b in spec.get('found', [])]
    return body, inside, wheel, info, plates
def kind_is(kind, name): return isinstance(kind, str) and kind == name

# Blender's help ---------------------------------------------------------------------------------------------------------------
def bl(v): return np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)
def unbl(v): return np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)
def fresh():
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True); return bpy
def weld(s, eps=2e-5):
    """Corners at the same place become one point; what differs from triangle to triangle moves to the corners."""
    q = np.round(s.v / eps).astype(np.int64); _, first, inv = np.unique(q, axis=0, return_index=True, return_inverse=True); return s.v[first], inv.reshape(-1)[s.t]
def to_mesh(bpy, s, name='m', welded=True):
    v, t = weld(s) if welded else (s.v, s.t); ok = (t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2]); t0 = s.t[ok]; t = t[ok]
    me = bpy.data.meshes.new(name); me.vertices.add(len(v)); me.vertices.foreach_set('co', bl(v).reshape(-1)); me.loops.add(len(t) * 3); me.loops.foreach_set('vertex_index', t.reshape(-1)); me.polygons.add(len(t)); me.polygons.foreach_set('loop_start', np.arange(len(t)) * 3); me.polygons.foreach_set('loop_total', np.full(len(t), 3)); me.update(calc_edges=True)
    uv = me.uv_layers.new(name='uv'); uv.data.foreach_set('uv', s.uv[t0].reshape(-1)); a = me.attributes.new('what', 'INT', 'FACE'); a.data.foreach_set('value', (s.m[ok] * 256 + s.page[ok]).astype(np.int32)); me.polygons.foreach_set('use_smooth', [True] * len(t))
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o
def from_object(bpy, o, angle=38):
    """The finished shape, with edges sharper than `angle` left hard."""
    dep = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dep)); me.set_sharp_from_angle(angle=np.radians(angle)); me.calc_loop_triangles(); k = len(me.loop_triangles)
    lt = np.empty(k * 3, int); me.loop_triangles.foreach_get('loops', lt); pi = np.empty(k, int); me.loop_triangles.foreach_get('polygon_index', pi); vi = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', vi)
    co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); no = np.empty(len(me.loops) * 3); me.corner_normals.foreach_get('vector', no); uv = np.empty(len(me.loops) * 2); me.uv_layers[0].data.foreach_get('uv', uv); what = np.empty(len(me.polygons), np.int32); me.attributes['what'].data.foreach_get('value', what)
    w = what[pi]; return Skin(unbl(co.reshape(-1, 3))[vi[lt]], unbl(no.reshape(-1, 3))[lt], uv.reshape(-1, 2)[lt], np.arange(k * 3).reshape(-1, 3), w // 256, w % 256)
def thinner(bpy, s, target, angle=38):
    if len(s.t) <= target: return s
    o = to_mesh(bpy, s, welded=True); d = o.modifiers.new('d', 'DECIMATE'); d.ratio = target / len(o.data.polygons); d.use_collapse_triangulate = True; out = from_object(bpy, o, angle); bpy.data.objects.remove(o); return out
def rounder(bpy, s, times=1, angle=38):
    """A smoother version for close by: flat triangles pair up to squares, then every square becomes four."""
    o = to_mesh(bpy, s); bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.tris_convert_to_quads(face_threshold=np.radians(50), shape_threshold=np.radians(60), uvs=True); bpy.ops.object.mode_set(mode='OBJECT')
    me = o.data; me.set_sharp_from_angle(angle=np.radians(angle)); sharp = me.attributes.get('sharp_edge')
    if sharp: v = np.empty(len(me.edges), bool); sharp.data.foreach_get('value', v); c = me.attributes.new('crease_edge', 'FLOAT', 'EDGE'); c.data.foreach_set('value', v.astype(np.float32))
    m = o.modifiers.new('s', 'SUBSURF'); m.levels = m.render_levels = times; m.uv_smooth = 'PRESERVE_BOUNDARIES'; m.boundary_smooth = 'PRESERVE_CORNERS'; out = from_object(bpy, o, angle); bpy.data.objects.remove(o); return out

def seen(s, solid, rays=40, near=.004):
    """Which triangles anyone can see from outside, above the road. `solid`: which triangles block the view."""
    from mathutils.bvhtree import BVHTree; from mathutils import Vector
    b = s.only(solid); tree = BVHTree.FromPolygons(b.v.tolist(), b.t.tolist(), all_triangles=True); c = s.v[s.t]; mid = c.mean(1); n = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    k = np.arange(rays) + .5; ph = np.arccos(1 - 2 * k / rays); th = np.pi * (1 + 5 ** .5) * k; dirs = np.stack([np.cos(th) * np.sin(ph), np.cos(ph), np.sin(th) * np.sin(ph)], 1); dirs = dirs[dirs[:, 1] > -.12]; out = np.zeros(len(s.t), bool); V = [Vector(d) for d in dirs]
    for i in range(len(s.t)):
        for p in (mid[i], *(mid[i] * .25 + c[i] * .75)):
            o = Vector(p + n[i] * near)
            for d, q in zip(V, dirs):
                if q @ n[i] < .06: continue
                if tree.ray_cast(o, d, 12.)[0] is None: out[i] = True; break
            if out[i]: break
    return out

def shade(bpy, body, wheel, info, extra=None, dist=1.1, samples=40):
    """How open every point is to the sky, with wheels on and the road below."""
    s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = samples; s.cycles.use_denoising = False; w = bpy.data.worlds.get('w') or bpy.data.worlds.new('w'); s.world = w; w.light_settings.distance = dist
    made = []
    def plain(m, name): o = to_mesh(bpy, m, name, welded=False); made.append(o); return o
    a = plain(body, 'body'); spots = [(sx * info['track'], z) for z in (info['base'], -info['base']) for sx in (1, -1)]; ws = [plain((wheel if x > 0 else wheel.mirrored()).moved((x, info['radius'], z)), 'w') for x, z in spots]
    if extra is not None: plain(extra, 'e')
    bpy.ops.mesh.primitive_plane_add(size=30); made.append(bpy.context.object); out = []
    for o, m in ((a, body), (ws[0], wheel)):
        c = o.data.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT'); o.data.color_attributes.active_color = c; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
        q = np.empty(len(m.v) * 4); o.data.color_attributes['ao'].data.foreach_get('color', q); m.ao = np.clip(q.reshape(-1, 4)[:, 0], 0, 1); out.append(m)
    for o in made: bpy.data.objects.remove(o)
    return out

def quad(w, h, x, y, z, sign, kind, tilt=0., frame=.0):
    """An upright board that looks ahead (sign 1) or back (-1), its picture running left to right for the onlooker."""
    a = np.array([[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0.]]) * [w / 2, h / 2, 1]; uv = (a[:, :2] / [w, h]) + .5; c, s = np.cos(tilt), np.sin(tilt); v = np.stack([a[:, 0], a[:, 1] * c, a[:, 1] * s], 1); n = np.array([[0, -s, c]] * 4)
    if sign < 0: v, n = v * [-1, 1, -1], n * [-1, 1, -1]
    return Skin(v + [x, y, z], n, uv, [[0, 1, 2], [0, 2, 3]], K[kind], NONE)
def number_plate(y, z, sign, tilt=0.):
    return join([quad(.325, .172, 0, y, z, sign, 'trim', tilt), quad(.305, .152, 0, y, z + sign * .004, sign, 'plate', tilt)])
def taxi_sign(y, z):
    """The lit box on the roof: TAXI to the front and the back."""
    page, a, b, s = place('taxi'); w, h, d = .5, .17, .16; box = []
    for sign in (1, -1):
        q = quad(w, h, 0, y + h / 2 + .02, z + sign * d / 2, sign, 'sign', -.12); q.uv = q.uv * [.96, .30] + [.02, .35]; q.uv = q.uv * s + [a, b]; q.page[:] = page; box.append(q)
    c = np.concatenate([box[0].v, box[1].v]); side = lambda k: Skin(c[k], np.tile(np.cross(c[k[1]] - c[k[0]], c[k[2]] - c[k[0]]), (4, 1)), np.tile(np.array([.5, .1]) * s + [a, b], (4, 1)), [[0, 1, 2], [0, 2, 3]], K['sign'], page)
    box += [side([3, 2, 7, 6]), side([1, 4, 7, 2]), side([5, 0, 3, 6])]
    foot = np.array([[-.27, 0, -.1], [.27, 0, -.1], [.27, 0, .1], [-.27, 0, .1]]) + [0, y + .022, z]; box.append(Skin(foot, np.tile([0, 1., 0], (4, 1)), np.zeros((4, 2)), [[0, 2, 1], [0, 3, 2]], K['gloss'], NONE)); return join(box)
def reach(body, y, sign, x=0.):
    """How far the body comes out at a height, seen from the front or the back."""
    from mathutils.bvhtree import BVHTree; from mathutils import Vector
    t = BVHTree.FromPolygons(body.v.tolist(), body.t.tolist(), all_triangles=True); h = t.ray_cast(Vector((x, y, sign * 9)), Vector((0, 0, -sign)), 18.); return h[0].z if h[0] else sign * 2.2

def write(name, parts, info, stuff=STUFF):
    """One file per car. Every point: place and openness (4 x 16 bit), direction and stuff (4 x 8 bit), place in the picture (2 x 16 bit, quarters), page (8 bit)."""
    blob = bytearray(); list_ = []
    def add(a):
        blob.extend(b'\0' * (-len(blob) % 4)); at = len(blob); blob.extend(a.tobytes()); return at
    for part, s in parts:
        order = np.lexsort((s.page, s.m)); t, m, pg = s.t[order], s.m[order], s.page[order]; c = t.reshape(-1); lo, hi = s.v.min(0), s.v.max(0); mid = (lo + hi) / 2; half = max((hi - lo).max() / 2, 1e-6)
        q = np.round((s.v[c] - mid) / half * 32767).astype(np.int16); ao = np.round(s.ao[c] * 32767).astype(np.int16); n = s.n[c]; n = np.round(n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9) * 127).astype(np.int8); uv = np.round(np.clip(s.uv[c] / 4, -1, 1) * 32767).astype(np.int16)
        rows = np.concatenate([q, ao[:, None], n.astype(np.int16), np.repeat(m, 3)[:, None].astype(np.int16), uv, np.repeat(pg, 3)[:, None].astype(np.int16)], 1); u, inv = np.unique(rows, axis=0, return_inverse=True); inv = inv.reshape(-1); big = len(u) > 65535
        groups = [[stuff[g], int(np.searchsorted(m, g) * 3), int((m == g).sum() * 3)] for g in np.unique(m)]
        list_.append(dict(name=part, points=len(u), indices=len(inv), wide=big, place=add(u[:, :4].astype(np.int16)), turn=add(u[:, 4:8].astype(np.int8)), uv=add(u[:, 8:10].astype(np.int16)), page=add(u[:, 10].astype(np.uint8)), index=add(inv.astype(np.uint32 if big else np.uint16)), middle=[round(float(x), 5) for x in mid], half=round(float(half), 6), groups=groups))
    head = json.dumps(dict(name=name, parts=list_, info=info)).encode(); head += b' ' * (-(len(head) + 4) % 4); os.makedirs(OUT, exist_ok=True)
    with open(f'{OUT}/{name}.bin', 'wb') as f: f.write(len(head).to_bytes(4, 'little') + head + bytes(blob))
    print(name, (len(head) + len(blob)) // 1024, 'KB', {p['name']: p['indices'] // 3 for p in list_}, flush=True)

def our_wheel(design, R, lod):
    """Wheels of the modern cars are our own design, from cars.py."""
    import cars
    c = getattr(cars, design)(); c.rim = c.rim * R / c.R; c.R = R; w = c.wheel(lod); n = cars.MATERIALS; return Skin(w.v, w.n, np.zeros((len(w.v), 2)), w.t, np.array([K[n[m]] for m in w.m]), NONE)

def distant(body, rows=22, ring=16):
    """The body as one closed skin for far away: felt from all sides, coloured by what lies there. No holes that could shimmer."""
    from mathutils.bvhtree import BVHTree; from mathutils import Vector
    b = body.only(~np.isin(body.m, [K['lens']])); q = b.mid(); half = np.quantile(np.abs(q[q[:, 1] < .7][:, 0]), .995); b = b.only(~((np.abs(q[:, 0]) > half + .015) & (q[:, 1] > .75))); tree = BVHTree.FromPolygons(b.v.tolist(), b.t.tolist(), all_triangles=True); v = b.v
    z0, z1 = v[:, 2].min(), v[:, 2].max(); u = np.linspace(-1, 1, rows); zs = (z0 + z1) / 2 + (z1 - z0) / 2 * np.sin(u * np.pi / 2 * .93) / np.sin(np.pi / 2 * .93) * .992; low = .24 + .1 * (v[:, 1].max() > 1.9); a = (np.arange(ring) + .5) / ring * 2 * np.pi; far = np.zeros((rows, ring)); mid = np.zeros(rows); tall = np.zeros(rows)
    for i, z in enumerate(zs): t = [tree.ray_cast((x, 4., z), (0, -1, 0))[0] for x in (0, .2, -.2, .45)]; top = max([h[1] for h in t if h] or [.8]); mid[i] = (top + low) / 2; tall[i] = (top - low) / 2
    d = np.stack([np.cos(a), np.sin(a)], 1); d = np.sign(d) * np.abs(d) ** .72; way = np.stack([np.broadcast_to(d[:, 0] * half, (rows, ring)), d[None, :, 1] * tall[:, None]], -1); long = np.linalg.norm(way, axis=-1); way /= long[..., None]
    for i, z in enumerate(zs):
        for j in range(ring): o = Vector((way[i, j, 0] * 3, mid[i] + way[i, j, 1] * 3, z)); h = tree.ray_cast(o, Vector((-way[i, j, 0], -way[i, j, 1], 0)), 2.95); far[i, j] = min(3 - h[3], long[i, j] * 1.12) if h[0] else np.nan
    for i in range(rows): f = far[i]; ok = ~np.isnan(f); far[i] = np.where(ok, f, long[i] * (np.median(f[ok] / long[i][ok]) if ok.any() else .8))
    far = np.minimum(far, (low - mid[:, None]) / np.minimum(way[..., 1], -1e-3) * 1.0 + 9 * (way[..., 1] >= 0)); m = far.copy(); m[1:-1] = np.median(np.stack([far[:-2], far[1:-1], far[2:]]), 0); far = np.where(np.abs(far - m) > .07, m, far)
    g = np.stack([way[..., 0] * far, mid[:, None] + way[..., 1] * far, np.broadcast_to(zs[:, None], far.shape)], -1); ends = [np.array([0, g[k, :, 1].mean(), z + e]) for k, z, e in ((0, zs[0], -.004), (-1, zs[-1], .004))]; P = np.concatenate([g.reshape(-1, 3), ends]); n = rows * ring; t = []
    for i in range(rows - 1):
        for j in range(ring): k = (j + 1) % ring; A, B, D, E = i * ring + j, i * ring + k, (i + 1) * ring + k, (i + 1) * ring + j; t += [[A, D, B], [A, E, D]]
    t += [[n, j, (j + 1) % ring] for j in range(ring)] + [[n + 1, (rows - 1) * ring + (j + 1) % ring, (rows - 1) * ring + j] for j in range(ring)]; t = np.array(t); c = P[t]; f = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0])
    if np.einsum('ij,ij->i', f, c.mean(1) - P.mean(0)).sum() < 0: t = t[:, ::-1]; c = P[t]; f = -f
    ok = np.linalg.norm(f, axis=1) > 1e-7; t, c, f = t[ok], c[ok], f[ok]; N = np.zeros_like(P); [np.add.at(N, t[:, k], f) for k in range(3)]; N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9; f /= np.linalg.norm(f, axis=1, keepdims=True); mt, pg, uv = np.zeros(len(t), int), np.zeros(len(t), int), np.zeros((len(t), 3, 2))
    for i, (w, e) in enumerate(zip(c.mean(1), f)):
        h = tree.find_nearest(Vector(w)) if e[1] < -.8 else tree.ray_cast(Vector(w + e * .35), Vector(-e), .8); h = h if h[0] else tree.find_nearest(Vector(w)); k = h[2]; mt[i], pg[i] = b.m[k], b.page[k]; uv[i] = b.uv[b.t[k]].mean(0)
    return Skin(c.reshape(-1, 3), N[t].reshape(-1, 3), uv.reshape(-1, 2), np.arange(len(t) * 3).reshape(-1, 3), mt, pg)
def flat_mirrors(s):
    """The glass of the outside mirrors as one even sheet; its corners had been rounded with the frame."""
    c = s.v[s.t]; n = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12; q = c.mean(1); out = [s]
    for side in (1, -1):
        pick = (s.m == K['chrome']) & (q[:, 0] * side > .66) & (q[:, 1] > .85) & (q[:, 2] > .2) & (n[:, 2] < -.4)
        if not pick.any(): continue
        g = s.only(pick); a = n[pick].mean(0); g.n[:] = a / np.linalg.norm(a); g.m[:] = K['mirror']; out[0] = out[0].only(~pick[:len(out[0].t)]) if side > 0 else out[0]; out.append(g)
        if side > 0: s = join([out[0]]); c = s.v[s.t]; n = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12; q = c.mean(1)
        else: out[0] = s.only(~pick)
    print('  mirrors', [len(g.t) for g in out[1:]]); return join(out)
# Direction of the glass in the outside mirrors on the left, and the least x and y of its middle.
MIRRORS = {'sport': ((-.4, 0, -.92), .86, .80), 'taxi': ((-.1, 0, -1), .78, 1.0), 'offroad': ((0, 0, -1), .93, 1.28)}
def clear_mirrors(s, way, x, y):
    c = s.v[s.t]; n = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12; m = c.mean(1); way = np.array(way, float); way /= np.linalg.norm(way)
    for k in (1, -1): p = (n @ (way * [k, 1, 1]) > .985) & (m[:, 0] * k > x) & (m[:, 1] > y) & (m[:, 2] > .1) & (m[:, 2] < .9) & (s.m == K['skin']); s.m[p] = K['mirror']; s.page[p] = NONE; print('  mirror glass', int(p.sum()))
    return s
def build(name):
    bpy = fresh(); body, inside, wheel, info, plates = read(name); spec = CARS[name]; design = spec.get('own')
    if design: wheel = our_wheel(design, spec['R'], 0)
    # Number plates of our own country, where the original has its plates.
    for sign in (1, -1):
        found = [(a, b) for a, b in plates if (a[2] + b[2]) * sign > 0]
        if found: a, b = found[0]; x, y = (a[0] + b[0]) / 2 if name in ('offroad', 'pickup') else 0., (a[1] + b[1]) / 2
        else: x, y = 0., spec.get('plate', (.5, .75))[0 if sign > 0 else 1]
        # As far out as whatever it is fixed to, but not as far as a bumper guard in front of it.
        far = [sign * reach(body, y + dy, sign, x + dx) for dy in (-.06, 0, .06) for dx in (-.13, 0, .13)]; z = sign * max(far)
        if found: own = sign * (b[2] if sign > 0 else a[2]); near = [f for f in far if f < own + .05]; z = sign * max([own] + near)
        print('  plate', 'front' if sign > 0 else 'rear', bool(found), round(float(x), 2), round(float(y), 2), round(float(z), 2))
        if not (sign > 0 and spec.get('bare')): body = join([body, number_plate(y, z + sign * .006, sign).moved((x, 0, 0))])
    if name == 'taxi': body = join([body, taxi_sign(1.5, .12)])
    if design: body = flat_mirrors(body)
    if name in MIRRORS: body = clear_mirrors(body, *MIRRORS[name])
    whole = join([body, inside]); part = np.r_[np.zeros(len(body.t), bool), np.ones(len(inside.t), bool)]
    clear = ~np.isin(whole.m, [K['glass'], K['lens']]); vis = seen(whole, clear); near = whole.only(vis | ~clear); part = part[vis | ~clear]; print('  seen', int(vis.sum()), 'of', len(vis), flush=True)
    if not design: fine = rounder(bpy, wheel)
    else: fine = wheel
    near, fine = shade(bpy, near, fine, info)
    # From further away the windows are dark mirrors, and nothing behind them has to be drawn.
    out = seen(body, body.m != K['lens'], 26); far = body.only(out)
    lods = [('0', near.only(~part), fine)]
    for k, (b, w) in (('1', (8600, 620)), ('2', (1700, 120)), ('3', (420, 36))):
        fb = distant(body) if k == '3' else thinner(bpy, far, b, 40 if k == '1' else 55); fw = our_wheel(design, spec['R'], 1 if k == '1' else 2) if design and k != '3' else thinner(bpy, wheel if not design else our_wheel(design, spec['R'], 2), w, 40 if k == '1' else 60); fw = thinner(bpy, fw, w * (1.5 if k == '1' else 1), 50); lods.append((k, *shade(bpy, fb, fw, info, samples=24)))
    write(name, [(f'{n}{k}', s) for k, b, w in lods for n, s in (('body', b), ('wheel', w))], info)

def book():
    """All pictures of all cars on a few pages: colour (with the painted share), and slope, roughness and metal."""
    got = {}
    for name in CARS:
        f = File(name)
        for mat in f.j['materials']:
            p = mat.get('pbrMetallicRoughness', {}); base = f.picture(p.get('baseColorTexture'))
            if not base or SAME.get(base[0], base[0]) in got: continue
            key = SAME.get(base[0], base[0])
            if key not in WHOLE and key not in QUARTER: continue
            got[key] = (base[1], f.picture(p.get('metallicRoughnessTexture')), f.picture(mat.get('normalTexture')), p.get('roughnessFactor', 1), p.get('metallicFactor', 1), any(k in mat['name'].lower() for k in LAMPS))
    print('missing', [k for k in WHOLE + QUARTER if k not in got]); os.makedirs(OUT + '/book', exist_ok=True); colour = np.zeros((PAGES, 1024, 1024, 4), np.uint8); data = np.zeros((PAGES, 1024, 1024, 4), np.uint8); colour[..., 3] = 0; data[..., :2] = 128; data[..., 2] = 200
    for key, (base, mr, nm, rough, metal, lamp) in got.items():
        page, a, b, s = place(key); n = int(1024 * s); y, x = int((1 - b - s) * 1024), int(a * 1024); im = lambda d: np.asarray(Image.open(io.BytesIO(d)).convert('RGB').resize((n, n), Image.LANCZOS)); c = im(base); colour[page, y:y + n, x:x + n, :3] = c; d = data[page, y:y + n, x:x + n]
        if nm: d[..., :2] = im(nm[1])[..., :2]
        q = im(mr[1]) if mr else None; d[..., 2] = np.clip(q[..., 1] * rough, 8, 255) if mr else 18 if lamp else int(rough * 255); d[..., 3] = q[..., 2] * metal if mr else 0 if lamp else int(metal * 255)
        if key == 'bfd043':
            # The taxi: what is yellow takes the car's own colour, rust and stickers keep theirs.
            f = c.astype(float) / 255; hsv = np.asarray(Image.fromarray(c).convert('HSV'), float); yellow = (np.abs(hsv[..., 0] - 28) < 7) & (hsv[..., 1] > 150) & (hsv[..., 2] > 150); lum = f.max(-1) / .82
            from scipy.ndimage import gaussian_filter
            m = gaussian_filter(yellow.astype(float), .7); colour[page, y:y + n, x:x + n, 3] = np.round(m * 255); colour[page, y:y + n, x:x + n, :3] = np.where(m[..., None] > .5, np.clip(lum * .5, 0, 1)[..., None] * 255, c)
    # The sign on the roof of a taxi, seen front on across the middle of its square.
    from PIL import ImageDraw, ImageFont
    page, a, b, s = place('taxi'); n = 512; im = Image.new('RGB', (n, n), (255, 190, 40)); d = ImageDraw.Draw(im); d.rectangle((0, 178, n, 333), fill=(255, 196, 44))
    f = ImageFont.truetype('C:/Windows/Fonts/ariblk.ttf', 118); w = d.textlength('TAXI', font=f); d.text(((n - w) / 2, 168), 'TAXI', font=f, fill=(12, 12, 12))
    for i in range(32):
        for r in range(2): d.rectangle((i * 16, 316 + r * 8, i * 16 + 15, 323 + r * 8), fill=(12, 12, 12) if (i + r) % 2 else (240, 240, 235))
    y, x = int((1 - b - s) * 1024), int(a * 1024); colour[page, y:y + n, x:x + n, :3] = np.asarray(im); data[page, y:y + n, x:x + n] = (128, 128, 70, 0)
    for k in range(PAGES):
        Image.fromarray(colour[k]).save(f'{OUT}/book/{k:02d}.webp', quality=90, method=6, exact=True)
        # Four grey pictures side by side, as for the other surfaces.
        g = np.zeros((2048, 2048), np.uint8); g[:1024, :1024], g[:1024, 1024:], g[1024:, :1024], g[1024:, 1024:] = (data[k, ..., q] for q in range(4)); Image.fromarray(g).save(f'{OUT}/book/{k:02d}.n.webp', quality=86, method=6)
    print('pages', PAGES, sum(os.path.getsize(f'{OUT}/book/{f}') for f in os.listdir(OUT + '/book')) // 1024, 'KB')

if __name__ == '__main__':
    os.makedirs(os.path.join(HERE, 'build'), exist_ok=True); a = sys.argv[1:]
    if 'book' in a or not a: book()
    for name in [n for n in a if n in CARS] or ([] if a else CARS): build(name)
