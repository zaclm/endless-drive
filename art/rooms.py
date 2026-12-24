"""
Builds and lights the rooms behind the windows: python art/rooms.py [first [last]]
Needs Blender as a python module (bpy). Every room is a box seen from the street. The camera
stands as far in front of the window as the room is deep, so the game can work out which spot of
the picture belongs to any point on the walls and give the room real depth.
"""
import bpy, math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pack
from mathutils import Vector

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'tex', 'rooms')
W, H, D = 4.0, 3.0, 4.0

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'; s.cycles.samples = 72; s.cycles.use_denoising = True; s.cycles.max_bounces = 6
    s.render.resolution_x = s.render.resolution_y = 512
    s.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.35, .42, .55, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.25
    cam = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', cam); s.collection.objects.link(o); s.camera = o
    # x right, y into the room, z up. The window is the plane y = 0.
    o.location = (0, -D, H / 2); o.rotation_euler = (math.pi / 2, 0, 0)
    cam.sensor_fit = 'HORIZONTAL'; cam.angle = 2 * math.atan(W / 2 / D); s.render.pixel_aspect_x = 1.0; s.render.pixel_aspect_y = W / H if False else 1.0
    return s

MATS = {}
def mat(c, rough=.6, glow=0, metal=0):
    key = (tuple(c), rough, glow, metal)
    if key in MATS: return MATS[key]
    m = bpy.data.materials.new('m'); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if glow: b.inputs['Emission Color'].default_value = (*c, 1); b.inputs['Emission Strength'].default_value = glow
    MATS[key] = m
    return m
def add(m):
    o = bpy.context.object; o.data.materials.append(m); return o
def box(x, y, z, w, d, h, c, rough=.6, glow=0, bevel=.012, turn=0, metal=0):
    """A box standing on height z, its middle at (x, y)."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z + h / 2), rotation=(0, 0, turn)); o = add(mat(c, rough, glow, metal)); o.scale = (w, d, h)
    if bevel and min(w, d, h) > bevel * 2.2:
        bpy.ops.object.transform_apply(scale=True, location=False, rotation=False); b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 2
    return o
def tube(x, y, z, r, h, c, rough=.5, glow=0, r2=None, metal=0):
    bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=r if r2 is None else r2, depth=h, location=(x, y, z + h / 2), vertices=28); return add(mat(c, rough, glow, metal))
def ball(x, y, z, r, c, rough=.6, glow=0, flat=1):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=(x, y, z), segments=20, ring_count=12); o = add(mat(c, rough, glow)); o.scale.z = flat; return o
def lamp(x, y, z, power, size=.5, c=(1, .82, .6)):
    l = bpy.data.lights.new('l', 'AREA'); l.energy = power; l.size = size; l.color = c
    o = bpy.data.objects.new('l', l); o.location = (x, y, z); bpy.context.scene.collection.objects.link(o)
def shell(wall, floor, ceiling=(.8, .79, .76), left=None, right=None, rough=.5):
    t = .1
    box(0, D + t / 2, 0, W + .4, t, H, wall, .85, bevel=0); box(-W / 2 - t / 2, D / 2, 0, t, D, H, left or wall, .85, bevel=0); box(W / 2 + t / 2, D / 2, 0, t, D, H, right or wall, .85, bevel=0)
    box(0, D / 2, -t, W + .4, D, t, floor, rough, bevel=0); box(0, D / 2, H, W + .4, D, t, ceiling, .9, bevel=0)
    for x in (-1, 1): box(x * (W / 2 - .01), D / 2, 0, .02, D, .1, (.75, .73, .7), bevel=0)
    box(0, D - .01, 0, W, .02, .1, (.75, .73, .7), bevel=0)
def boards(c=(.36, .22, .12)):
    for k in range(22):
        v = .8 + .4 * R.random(); box(-W / 2 + (k + .5) * W / 22, D / 2, 0, W / 22 - .006, D, .008, tuple(q * v for q in c), .35, bevel=0)
def plant(x, y, s=1):
    tube(x, y, 0, .16 * s, .32 * s, (.55, .5, .45), r2=.2 * s)
    for k in range(26):
        a = R.random() * 6.28; l = (.35 + .45 * R.random()) * s; t = .3 + R.random() * .9
        bpy.ops.mesh.primitive_plane_add(size=1, location=(x + math.cos(a) * l * .4, y + math.sin(a) * l * .4, .4 * s + l * .75 * math.cos(t * .6)), rotation=(t, 0, a + 1.57)); o = add(mat((.06 + .06 * R.random(), .2 + .1 * R.random(), .06), .5)); o.scale = (.11 * s, l * .8, 1)
def books(x0, x1, y, z, tall=.24, deep=.2):
    x = x0
    while x < x1 - .03:
        w = .02 + .03 * R.random(); h = tall * (.7 + .3 * R.random())
        if R.random() < .93: box(x + w / 2, y, z, w, deep, h, pick([(.45, .08, .06), (.08, .16, .32), (.6, .52, .36), (.1, .28, .2), (.55, .3, .08), (.7, .68, .62), (.05, .05, .06), (.35, .12, .3)]), .6, bevel=0)
        x += w + .003
def shelf(x, y, w, h, rows, c=(.3, .18, .1), fill=None, deep=.3, turn=False):
    box(x, y + deep / 2, 0, w, .02, h, c, bevel=0)
    for s in (-1, 1): box(x + s * w / 2, y, 0, .03, deep, h, c, bevel=0)
    for k in range(rows + 1):
        z = k * (h - .03) / rows; box(x, y, z, w, deep, .03, c, bevel=0)
        if fill and k < rows: fill(x - w / 2 + .03, x + w / 2 - .03, y, z + .03, (h - .03) / rows - .06)
def picture(x, z, w, h, side=0):
    c = pick([(.65, .3, .12), (.12, .3, .45), (.7, .6, .3), (.2, .35, .25), (.6, .12, .15)])
    y = D - .02
    box(x, y, z, w + .06, .03, h + .06, (.06, .06, .06)); box(x, y - .02, z + .03, w, .02, h, (.85, .82, .75), bevel=0); box(x + w * .1, y - .035, z + .03 + h * .2, w * .5, .01, h * .5, c, bevel=0)
def sofa(x, y, w, c, face=1):
    box(x, y, .12, w, .85, .3, c, .9, bevel=.06); box(x, y + .33 * face, .3, w, .22, .5, c, .9, bevel=.08)
    for s in (-1, 1): box(x + s * w / 2, y, .12, .2, .85, .48, c, .9, bevel=.07)
    for k in range(2): box(x - w * .22 + k * w * .44, y - .08 * face, .42, w * .4, .6, .14, tuple(q * 1.15 for q in c), .9, bevel=.05)
    box(x - w * .28, y + .12 * face, .5, .38, .14, .34, pick([(.7, .5, .15), (.6, .2, .15), (.2, .35, .42)]), .9, bevel=.05, turn=.2)
def table(x, y, w, d, h, c=(.32, .19, .1)):
    box(x, y, h - .04, w, d, .04, c, .3)
    for a in (-1, 1):
        for b in (-1, 1): box(x + a * (w / 2 - .05), y + b * (d / 2 - .05), 0, .045, .045, h - .04, c)
def chair(x, y, turn, c):
    o = [(0, 0, .42, .42, .42, .05), (0, .19, .45, .42, .04, .45)]
    for (a, b, z, w, d, h) in o:
        ca, sa = math.cos(turn), math.sin(turn); box(x + a * ca - b * sa, y + a * sa + b * ca, z, w, d, h, c, turn=turn)
    for a in (-.18, .18):
        for b in (-.18, .18): ca, sa = math.cos(turn), math.sin(turn); box(x + a * ca - b * sa, y + a * sa + b * ca, 0, .03, .03, .42, (.1, .09, .08))
def pendant(x, y, z, c=(1, .8, .55), power=26, shade=(.08, .08, .09)):
    tube(x, y, z + .2, .006, H - z - .2, (.05, .05, .05)); tube(x, y, z, .17, .2, shade, r2=.05); ball(x, y, z + .03, .06, c, glow=26); lamp(x, y, z - .03, power, .22, c)
def person(x, y, c, trousers=(.05, .06, .09), h=1.72):
    k = h / 1.72; skin = pick([(.55, .34, .24), (.3, .17, .1), (.62, .42, .3)])
    for s in (-1, 1): tube(x + s * .09, y, 0, .07 * k, .85 * k, trousers, .9); tube(x + s * .23, y, .82 * k, .045 * k, .6 * k, c, .9)
    box(x, y, .82 * k, .4 * k, .24, .62 * k, c, .9, bevel=.09); tube(x, y, 1.42 * k, .05, .1, skin); ball(x, y, 1.6 * k, .115 * k, skin, flat=1.2); ball(x, y + .02, 1.65 * k, .12 * k, pick([(.03, .02, .02), (.12, .06, .03), (.4, .28, .14)]))
def ceiling_panels(c=(.95, .98, 1.0), power=60):
    for x in (-1, 1):
        for y in (.9, 2.7): box(x, y, H - .03, .6, 1.2, .03, c, glow=5, bevel=0); lamp(x, y, H - .06, power, .9, c)
def spots(n=4, c=(1, .88, .7), power=22):
    box(0, 1.2, H - .08, W * .9, .04, .04, (.05, .05, .05))
    for k in range(n): x = (k + .5) / n * W * .9 - W * .45; tube(x, 1.2, H - .24, .05, .15, (.06, .06, .06)); ball(x, 1.2, H - .25, .035, c, glow=40); lamp(x, 1.3, H - .3, power, .12, c)

R = random.Random(1)
def pick(l): return l[int(R.random() * len(l))]
ROOMS = []
def room(f): ROOMS.append(f); return f

# Homes and offices ----------------------------------------------------------------------------
@room
def living():
    shell((.72, .62, .48), (.3, .18, .1)); boards(); sofa(-.5, 3.2, 2.0, (.18, .28, .34)); picture(-.7, 1.45, .9, .6); picture(.35, 1.5, .5, .5)
    box(-.4, 1.9, .008, 2.6, 1.8, .015, (.55, .4, .3), .95); table(-.4, 1.9, 1.1, .6, .4); shelf(1.55, D - .2, .8, 2.1, 5, fill=lambda a, b, y, z, h: books(a, b, y, z, h))
    tube(.85, 3.4, 0, .14, .03, (.1, .1, .1)); tube(.85, 3.4, 0, .012, 1.5, (.1, .1, .1)); tube(.85, 3.4, 1.4, .24, .3, (1, .78, .5), glow=5, r2=.16); lamp(.85, 3.3, 1.35, 45, .3); lamp(0, 2, 2.9, 34, .6); plant(-1.65, 3.4)
@room
def kitchen():
    shell((.8, .78, .7), (.5, .47, .42), rough=.25)
    for k in range(5): box(-1.6 + k * .8, D - .32, 0, .78, .6, .86, (.18, .3, .3)); box(-1.6 + k * .8, D - .18, 1.55, .78, .34, .8, (.18, .3, .3)) if k != 2 else None; box(-1.45 + k * .8, D - .64, .62, .16, .02, .02, (.8, .65, .3), metal=1)
    box(0, D - .32, .86, W, .66, .05, (.75, .73, .7), .2); box(0, D - .02, .91, W, .02, .6, (.82, .82, .78), .2); box(0, D - .3, 1.75, .7, .4, .1, (.7, .7, .7), .3, metal=1); box(0, D - .34, .92, .56, .48, .02, (.02, .02, .02), .1)
    for k in range(6): tube(-1.7 + k * .28, D - .25, .91, .04, .1 + .12 * R.random(), pick([(.7, .2, .1), (.8, .7, .5), (.2, .4, .3)]))
    table(-.2, 1.7, 1.3, .8, .75, (.6, .42, .26)); [chair(-.6 + k * .8, 1.15, math.pi, (.8, .78, .72)) for k in range(2)]; [chair(-.6 + k * .8, 2.3, 0, (.8, .78, .72)) for k in range(2)]
    ball(-.2, 1.7, .84, .1, (.75, .4, .08)); pendant(-.2, 1.7, 1.75, power=60); box(1.75, 3.0, 0, .45, .7, 1.9, (.75, .75, .74), .3); lamp(0, 3, 2.9, 30, .8)
@room
def bedroom():
    shell((.36, .42, .48), (.42, .34, .26)); box(-.3, 2.95, .2, 1.7, 2.0, .3, (.85, .82, .78), .95, bevel=.08); box(-.3, 2.6, .42, 1.75, 1.3, .12, (.5, .28, .22), .95, bevel=.05); box(-.3, D - .08, .2, 1.8, .1, 1.0, (.3, .18, .1))
    for x in (-.75, .15): box(x, 3.65, .5, .7, .4, .16, (.9, .88, .84), .95, bevel=.07)
    for x in (-1.5, .9): box(x, 3.7, 0, .4, .4, .5, (.3, .18, .1)); tube(x, 3.7, .5, .06, .2, (.6, .6, .6)); tube(x, 3.7, .68, .15, .2, (1, .75, .45), glow=6, r2=.1); lamp(x, 3.6, .8, 22, .2)
    box(1.68, 2.2, 0, .6, 1.8, 2.3, (.75, .72, .66)); picture(-.3, 1.75, 1.1, .5); lamp(0, 1.5, 2.9, 20, .6)
@room
def study():
    shell((.62, .6, .55), (.24, .15, .09)); boards((.24, .15, .09)); shelf(-1.0, D - .18, 1.8, 2.5, 6, fill=lambda a, b, y, z, h: books(a, b, y, z, h)); shelf(1.0, D - .18, 1.8, 2.5, 6, fill=lambda a, b, y, z, h: books(a, b, y, z, h))
    table(.2, 1.9, 1.6, .75, .75); box(.2, 2.0, .78, .55, .05, .34, (.02, .02, .03), .2); box(.2, 1.97, .8, .5, .01, .29, (.35, .55, .8), glow=1.6, bevel=0); chair(.2, 2.7, 0, (.1, .1, .11)); tube(-.4, 1.9, .75, .07, .02, (.1, .3, .2)); tube(-.4, 1.9, 1.05, .12, .13, (.15, .5, .3), glow=1.5, r2=.08); lamp(-.4, 1.85, 1.0, 14, .15); lamp(0, 2.4, 2.9, 46, .7)
@room
def office():
    shell((.74, .76, .77), (.2, .23, .27), (.85, .86, .86), rough=.95); ceiling_panels()
    for y in (1.2, 2.7):
        for x in (-1.0, 1.0):
            table(x, y, 1.6, .7, .73, (.75, .73, .7)); box(x, y + .12, .76, .56, .04, .34, (.03, .03, .03)); box(x, y + .09, .78, .52, .01, .3, pick([(.3, .5, .8), (.75, .78, .8), (.15, .4, .35)]), glow=1.2, bevel=0); chair(x + .1, y - .55, math.pi + .3 * R.random(), (.06, .07, .09)); box(x + .55, y, .73, .22, .3, .03, (.85, .85, .82))
        box(0, y + .36, .5, 3.9, .04, .7, (.3, .42, .46), .95)
    box(.6, D - .03, 1.1, 1.6, .03, .9, (.92, .92, .92), .2); box(.4, D - .05, 1.5, .5, .01, .03, (.1, .2, .6)); box(.5, D - .05, 1.35, .7, .01, .03, (.6, .1, .1)); plant(-1.6, 3.5, 1.2); person(1.35, 2.15, (.3, .4, .55))
@room
def meeting():
    shell((.8, .8, .78), (.28, .28, .3), left=(.12, .3, .34), rough=.95); table(0, 2.2, 1.3, 2.4, .74, (.42, .27, .16))
    for y in (1.3, 2.1, 2.9): chair(-1.0, y, math.pi / 2, (.08, .08, .09)); chair(1.0, y, -math.pi / 2, (.08, .08, .09))
    box(0, D - .05, 1.1, 1.7, .05, .95, (.02, .02, .02)); box(0, D - .08, 1.14, 1.6, .01, .87, (.18, .35, .6), glow=1.8, bevel=0); box(-.3, D - .09, 1.3, .5, .005, .4, (.8, .85, .9), glow=1.6, bevel=0)
    box(0, 2.2, 2.45, .12, 2.2, .05, (1, .95, .85), glow=9); lamp(0, 2.2, 2.4, 110, 1.2, (1, .94, .84)); plant(1.6, 3.6, 1.1)
@room
def corridor():
    shell((.68, .64, .56), (.36, .33, .3), rough=.2)
    for k, x in enumerate((-1.2, 0, 1.2)): box(x, D - .04, 0, .9, .06, 2.1, (.32, .2, .12)); ball(x + .34, D - .1, 1.0, .035, (.8, .7, .4), .2); box(x, D - .08, 1.6, .16, .01, .07, (.8, .8, .8))
    ceiling_panels((1, .93, .82), 34); box(1.9, 2.4, 0, .08, 1.2, 1.1, (.5, .5, .5)); plant(-1.6, 3.2)
@room
def empty():
    shell((.7, .69, .66), (.4, .38, .35)); box(-1.0, 3.0, 0, .6, .5, .45, (.55, .4, .24)); box(-.8, 2.9, .45, .5, .4, .35, (.5, .36, .22), turn=.3); tube(.9, 2.6, 0, .012, 2.1, (.2, .2, .2)); box(1.1, 3.5, 0, .9, .1, 1.8, (.8, .8, .78), turn=.1); tube(0, 2, 2.75, .004, .25, (0, 0, 0)); ball(0, 2, 2.7, .06, (1, .8, .55), glow=30); lamp(0, 2, 2.6, 55, .1)

# Shops -------------------------------------------------------------------------------------------
def goods(sizes, colours, deep=.24):
    def f(a, b, y, z, h):
        x = a
        while x < b - sizes[0]:
            w = sizes[0] + (sizes[1] - sizes[0]) * R.random(); c = pick(colours); hh = h * (.5 + .45 * R.random())
            for k in range(1 + int(R.random() * 3)):
                if x + w > b: break
                box(x + w / 2, y - .02, z, w * .94, deep, hh, c, .5, bevel=0); x += w
            x += .01
    return f
PACKS = [(.75, .1, .08), (.85, .65, .08), (.1, .35, .65), (.12, .5, .22), (.85, .8, .72), (.85, .4, .08), (.5, .15, .45), (.08, .08, .1), (.2, .6, .65)]
@room
def clothes():
    shell((.82, .8, .76), (.5, .4, .3)); boards((.5, .36, .24)); spots(5)
    for x, y in ((-1.1, 3.4), (1.1, 3.4), (-1.3, 2.0)):
        tube(x - .6, y, 0, .015, 1.55, (.1, .1, .1)); tube(x + .6, y, 0, .015, 1.55, (.1, .1, .1)); box(x, y, 1.53, 1.2, .025, .025, (.1, .1, .1))
        for k in range(17): c = pick([(.1, .14, .22), (.6, .2, .16), (.75, .7, .62), (.2, .25, .18), (.03, .03, .03), (.5, .35, .2), (.35, .42, .5)]); box(x - .52 + k * .065, y, .62 + .1 * R.random(), .045, .4, .86, c, .95, bevel=.015)
    table(.9, 1.7, 1.2, .7, .7, (.7, .55, .38))
    for k in range(4):
        for q in range(3): box(.48 + k * .28, 1.7, .7 + q * .045, .24, .32, .04, pick([(.7, .68, .62), (.15, .2, .32), (.55, .15, .12), (.25, .3, .22)]), .95)
    person(-.35, .75, (.08, .1, .16)); person(.25, .7, (.62, .2, .14), (.55, .5, .42)); lamp(0, .5, 2.8, 40, 1.2, (1, .9, .75)); picture(0, 1.9, .9, .6)
@room
def cafe():
    shell((.2, .3, .28), (.28, .17, .1), (.3, .28, .26), rough=.3); boards((.3, .18, .1)); box(.4, 3.0, 0, 2.6, .6, 1.05, (.42, .26, .14)); box(.4, 2.96, 1.05, 2.7, .7, .05, (.8, .78, .74), .15)
    for k in range(3): box(-.4 + k * .8, D - .03, 1.75, .74, .03, .8, (.04, .04, .04), .9); [box(-.5 + k * .8 + .1 * R.random(), D - .05, 2.4 - q * .1, .3 + .2 * R.random(), .005, .025, (.85, .85, .8), bevel=0) for q in range(6)]
    box(1.2, 3.0, 1.1, .6, .45, .45, (.7, .7, .72), .25, metal=1); box(-.4, 2.8, 1.1, .8, .35, .3, (.75, .8, .8), .05); [ball(-.68 + k * .19, 2.8, 1.18, .07, (.6, .35, .12)) for k in range(4)]
    for x, y in ((-1.3, 1.2), (-1.3, 2.4), (.9, 1.3)): tube(x, y, 0, .2, .03, (.05, .05, .05)); tube(x, y, 0, .03, .72, (.05, .05, .05)); tube(x, y, .72, .34, .03, (.45, .28, .15)); chair(x - .5, y, math.pi / 2, (.3, .18, .1)); chair(x + .5, y, -math.pi / 2, (.3, .18, .1)); tube(x + .1, y, .75, .035, .08, (.9, .9, .88))
    for x in (-.5, .4, 1.3): pendant(x, 2.7, 1.95, power=40)
    pendant(-1.3, 1.5, 1.9, power=36); person(.6, 3.45, (.8, .78, .72)); person(-.85, 1.25, (.5, .16, .12), h=1.3); plant(-1.7, 3.5)
@room
def bookshop():
    shell((.55, .42, .3), (.3, .18, .1)); boards(); f = lambda a, b, y, z, h: books(a, b, y, z, h); [shelf(x, D - .18, 1.25, 2.6, 7, fill=f) for x in (-1.33, 0, 1.33)]
    table(-.3, 1.8, 2.2, .9, .7)
    for k in range(7):
        for q in range(2): box(-1.2 + k * .3, 1.6 + q * .4, .7, .2, .28, .05 + .12 * R.random(), pick(PACKS), .4, bevel=.004, turn=.2 * R.random())
    spots(4, power=34); lamp(0, 3, 2.9, 40, .8); person(1.3, 2.6, (.2, .3, .22)); plant(1.7, 1.2, .9)
@room
def grocery():
    shell((.85, .85, .82), (.62, .6, .56), rough=.15); ceiling_panels((1, 1, .97), 62); g = goods((.07, .16), PACKS); [shelf(x, D - .2, 1.3, 2.2, 5, (.8, .8, .8), g, .35) for x in (-1.34, 0, 1.34)]; [shelf(x, 2.2, 1.2, 1.5, 4, (.8, .8, .8), g, .4) for x in (-.9, .75)]
    for k in range(4):
        x = -1.35 + k * .9; box(x, .9, .35, .8, .6, .12, (.35, .22, .12)); box(x, .9, 0, .7, .5, .35, (.2, .3, .16)); c = [(.75, .12, .08), (.85, .5, .06), (.3, .5, .1), (.8, .7, .1)][k]
        for q in range(26): ball(x - .32 + .64 * R.random(), .68 + .44 * R.random(), .5 + .05 * R.random(), .055, c, .35)
    box(0, D - .03, 2.35, 3.6, .03, .4, (.1, .42, .2)); person(-1.5, 1.6, (.12, .4, .2))
@room
def shoes():
    shell((.88, .87, .85), (.6, .5, .38), right=(.8, .3, .18)); boards((.6, .46, .32)); spots(5, (1, .93, .82), 30)
    for r in range(5):
        box(0, D - .16, .45 + r * .42, 3.8, .3, .025, (.75, .6, .42))
        for k in range(11): x = -1.75 + k * .35; c = pick([(.05, .05, .05), (.35, .18, .08), (.8, .8, .78), (.6, .1, .1), (.1, .2, .4), (.8, .6, .1)]); [box(x + s * .06, D - .2, .475 + r * .42, .085, .24, .06, c, .35, bevel=.025) or box(x + s * .06, D - .13, .5 + r * .42, .08, .11, .09, c, .35, bevel=.03) for s in (-1, 1)]
    box(0, 1.9, 0, 1.7, .55, .42, (.15, .16, .18), .9, bevel=.06); lamp(0, 2.2, 2.9, 60, 1); person(.6, 2.6, (.75, .72, .66)); [box(-1.4 + (k % 2) * .4, 1.0, (k // 2) * .14, .36, .24, .13, pick([(.75, .72, .66), (.8, .35, .15), (.2, .2, .22)])) for k in range(8)]
@room
def screens():
    shell((.12, .13, .16), (.25, .25, .27), (.1, .1, .12), rough=.12)
    for k in range(3):
        for q in range(2): x, z = -1.25 + k * 1.25, .75 + q * 1.0; box(x, D - .06, z, 1.12, .05, .72, (.01, .01, .01)); c = pick([(.1, .4, .9), (.9, .35, .15), (.2, .8, .5), (.8, .2, .6), (.9, .75, .2)]); box(x, D - .09, z + .03, 1.06, .01, .66, c, glow=2.4, bevel=0); box(x + .15, D - .1, z + .12, .4, .005, .35, tuple(1 - v * .8 for v in c), glow=2.0, bevel=0); lamp(x, D - .4, z + .3, 10, .6, c)
    for x in (-1.0, .9): box(x, 1.8, 0, 1.3, .7, .85, (.85, .85, .86), .3); [box(x - .45 + k * .3, 1.75, .86, .2, .13, .01, (.3, .5, .8), glow=1.5, bevel=0) for k in range(4)]
    box(0, 2.2, H - .05, 3.4, .06, .04, (.8, .9, 1), glow=14); lamp(0, 2.2, H - .1, 70, 1.4, (.8, .9, 1)); person(.1, 2.6, (.05, .3, .55))
@room
def restaurant():
    shell((.4, .12, .1), (.22, .13, .08), (.2, .15, .12)); boards((.22, .13, .08))
    for x, y in ((-1.1, 1.2), (.9, 1.3), (-1.0, 2.8), (1.0, 2.9)):
        table(x, y, .85, .7, .74, (.85, .82, .78)); box(x, y, .735, .95, .8, .02, (.88, .86, .82), .95, bevel=.01); chair(x - .65, y, math.pi / 2, (.15, .08, .06)); chair(x + .65, y, -math.pi / 2, (.15, .08, .06)); tube(x, y, .75, .03, .1, (1, .6, .25), glow=8); lamp(x, y, 1.0, 5, .08, (1, .6, .3)); [tube(x + s * .22, y, .755, .1, .01, (.95, .95, .93)) for s in (-1, 1)]
    for x in (-1.05, .95): pendant(x, 2.0, 1.85, (1, .68, .38), 40, (.55, .3, .08))
    person(-.45, 2.75, (.08, .08, .1), h=1.32); person(1.65, 2.85, (.6, .55, .5), h=1.32); person(0, 3.6, (.85, .84, .8)); [picture(-1.2 + k * 1.2, 1.5, .55, .7) for k in range(3)]; lamp(0, 2.5, 2.9, 18, .8, (1, .75, .5))
@room
def salon():
    shell((.75, .82, .8), (.72, .7, .67), rough=.12); ceiling_panels((1, .98, .94), 46)
    for x in (-1.25, 0, 1.25): box(x, D - .04, 1.0, .75, .03, 1.2, (.75, .8, .82), .03, metal=1); box(x, D - .08, .98, .85, .08, .04, (.9, .9, .9)); box(x, D - .2, .8, .9, .35, .05, (.35, .22, .14)); [tube(x - .3 + k * .12, D - .2, .85, .025, .12 + .08 * R.random(), pick(PACKS)) for k in range(5)]; tube(x, 2.7, 0, .24, .04, (.7, .7, .7), .2, metal=1); tube(x, 2.7, 0, .04, .45, (.7, .7, .7), .2, metal=1); box(x, 2.7, .45, .55, .5, .14, (.06, .06, .07), .4, bevel=.05); box(x, 2.45, .55, .55, .14, .6, (.06, .06, .07), .4, bevel=.05)
    person(0, 2.2, (.1, .1, .12)); person(-.05, 2.75, (.8, .8, .82), h=1.28); plant(1.65, 1.2)

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    a = int(sys.argv[1]) if len(sys.argv) > 1 else 0; b = int(sys.argv[2]) if len(sys.argv) > 2 else len(ROOMS)
    for k in range(a, b):
        MATS.clear(); s = reset(); R.seed(k * 17 + 3); ROOMS[k]()
        # The picture is square although the window is not: stretch it so the window fills it.
        s.render.resolution_y = 384; s.render.filepath = f'{pack.TMP}room{k}.png'; bpy.ops.render.render(write_still=True)
        from PIL import Image
        Image.open(f'{pack.TMP}room{k}.png').convert('RGB').resize((512, 512), Image.LANCZOS).save(f'{OUT}/{k:02d}.webp', quality=84, method=6)
        print('ROOM', k, ROOMS[k].__name__, flush=True)
