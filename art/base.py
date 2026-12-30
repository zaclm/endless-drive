"""
The head all faces start from: "Human Base Meshes 1.4.1" by the Blender Studio (CC0), fetched by fetch.py.
    python art/base.py      makes art/build/base.npz from the file in art/source/human-base-meshes
The man and the woman in that file are wired the same way, only numbered differently. Here their points are matched
one to one, made even on both sides, and moved so that eyes and mouth sit where the game expects them. What lies
deep inside (the mouth, behind the eyeballs) is left out. heads.py mixes and shapes them into people.
"""
import sys, os, collections
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
FILE = os.path.join(HERE, 'source', 'human-base-meshes', 'human_base_meshes_bundle.blend'); KEPT = os.path.join(HERE, 'build', 'base.npz')
EYE = np.array([.0315, 1.654, .0722]); BALL = .0122
def mouth_line(x): return 1.5865 + 2.4 * x * x - .0011 * np.exp(-(x / .0065) ** 2)
def ease(a, b, x): t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def read(level=2):
    """The two bodies as points (y up, the face towards +z) and squares, and where their eyes are. Scripts in the file stay switched off."""
    import bpy
    bpy.ops.wm.open_mainfile(filepath=FILE, use_scripts=False, load_ui=False); out = []
    for name in ('GEO-body_male_realistic', 'GEO-body_female_realistic'):
        o = bpy.data.objects[name]
        for m in o.modifiers: m.levels = level; m.show_viewport = True
        if o.name not in bpy.context.view_layer.objects: bpy.context.scene.collection.objects.link(o)
        o.hide_viewport = False; bpy.context.view_layer.update(); e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); me = e.to_mesh(); turn = lambda v: np.stack([v[..., 0], v[..., 2], -v[..., 1]], -1)
        v = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', v); q = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', q); eyes = [np.array(bpy.data.objects[f'{name}.eye.{s}'].matrix_world.translation - o.matrix_world.translation) for s in 'LR']; e.to_mesh_clear()
        out.append((turn(v.reshape(-1, 3).astype(float)), q.reshape(-1, 4), turn(np.mean([eyes[0], eyes[1] * [-1, 1, 1]], 0))))
    # The teeth one sees when somebody talks: five on each side above, four below. Each is a small closed shape.
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    from sculpt import Mesh, thin, together
    o = bpy.data.objects['Jaw - Realistic']; me = o.data; me.calc_loop_triangles(); v = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', v); v = turn(v.reshape(-1, 3).astype(float) * np.array(o.scale)); t = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('vertices', t); t = t.reshape(-1, 3); n, l = connected_components(coo_matrix((np.ones(t.size), (t.ravel(), t[:, [1, 2, 0]].ravel())), shape=(len(v),) * 2), directed=False); teeth = []
    for i in range(n):
        q = v[l == i]; top = q[:, 1].mean() > .001
        if len(q) > 400 or q[:, 2].mean() < (.004 if top else .010): continue
        g = Mesh(v, t).only(l[t[:, 0]] == i); g = thin(g, 64 if top and abs(q[:, 0].mean()) < .016 else 28); g.v = g.v + ([0, 1.5862, .0609] if top else [0, 1.5822, .0609]); teeth.append(g)
    g = together(teeth); print(len(teeth), 'teeth', len(g.t), 'triangles'); return out, g
class Wiring:
    def __init__(self, q, n):
        self.q = q; self.val = np.bincount(q.reshape(-1), minlength=n); self.at = {}; self.out = collections.defaultdict(list)
        for f, r in enumerate(q.tolist()):
            for k in range(4): self.at[(r[k], r[(k + 1) % 4])] = (f, k); self.out[r[k]].append(r[(k + 1) % 4])
def walk(a, b, start_a, start_b, flip=False):
    """Follows two wirings from one edge on and gives every point of the first its partner in the second, or nothing if they disagree. `flip`: the second is a mirror picture."""
    pair = np.full(len(a.val), -1); seen = np.zeros(len(a.q), bool); todo = collections.deque([(start_a, start_b)])
    while todo:
        (a0, a1), (b0, b1) = todo.popleft(); fa, ka = a.at[(a0, a1)]
        if seen[fa]: continue
        e = (b1, b0) if flip else (b0, b1)
        if e not in b.at: return None
        fb, kb = b.at[e]; seen[fa] = True; ra = [int(a.q[fa][(ka + i) % 4]) for i in range(4)]; rb = [int(b.q[fb][(kb + i) % 4]) for i in range(4)]; rb = [rb[1], rb[0], rb[3], rb[2]] if flip else rb
        for i, j in zip(ra, rb):
            if pair[i] not in (-1, j) or a.val[i] != b.val[j]: return None
            pair[i] = j
        for i in range(4):
            x, y = ra[i], ra[(i + 1) % 4]
            if (y, x) in a.at: todo.append(((y, x), (rb[(i + 1) % 4], rb[i])))
    return pair if (pair >= 0).all() else None
def partners(a, va, b, vb, flip=False):
    """Tries the odd points of the face (where three or five lines meet) until everything fits."""
    odd = lambda w, v: np.where((w.val != 4) & (np.abs(v[:, 1] - EYE[1] + .03) < .09) & (v[:, 2] > .03))[0]; A, B = odd(a, va), odd(b, vb); target = va * ([-1, 1, 1] if flip else 1)
    for i in A[np.argsort(-va[A, 2])]:
        for j in B[np.argsort(np.linalg.norm(vb[B] - target[i], axis=1))][:8]:
            for w in b.out[int(j)]:
                got = walk(a, b, (int(i), a.out[int(i)][0]), (int(j), w), flip)
                if got is not None and np.median(np.linalg.norm(vb[got] - target, axis=1)[va[:, 1] > 1.5]) < .02: return got
    raise SystemExit('the two bodies do not match')
def normals(v, t):
    f = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); n = np.stack([sum(np.bincount(t[:, k], f[:, i], len(v)) for k in range(3)) for i in range(3)], 1); return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)
def lift(v, X, line, width, corner):
    """Moves a mouth so that its lips meet on the line the game opens them on, with the corners at `corner`."""
    y = v[:, 1]; near = ease(.040, .012, np.abs(y - line(X))) * ease(.060, .034, X) * ease(.045, .070, v[:, 2]); q = v.copy(); q[:, 0] = X * (1 + (corner / width - 1) * near); q[:, 1] = y + (mouth_line(np.minimum(q[:, 0], .030)) - line(np.minimum(X, width))) * near; return q
def cut_out(v, t, mid):
    """What nobody can see: marks the points inside the mouth and behind the eyeballs, but keeps the first few millimetres behind lips and lids."""
    import bpy
    from mathutils.bvhtree import BVHTree
    from mathutils import Vector
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import dijkstra
    n = normals(v, t); n[mid, 0] = 0; a, b = np.meshgrid(np.linspace(0, 2 * np.pi, 25)[:-1], np.linspace(0, np.pi, 13)); ball = np.stack([np.sin(b) * np.cos(a), np.cos(b), np.sin(b) * np.sin(a)], -1).reshape(-1, 3) * (BALL - .0006); k = np.arange(12 * 24).reshape(12, 24); bt = np.concatenate([np.stack([k, np.roll(k, -1, 1), k + 24], -1).reshape(-1, 3), np.stack([np.roll(k, -1, 1), np.roll(k, -1, 1) + 24, k + 24], -1).reshape(-1, 3)])
    P = np.concatenate([v, v * [-1, 1, 1], ball + EYE]); T = np.concatenate([t, t[:, ::-1] + len(v), bt + 2 * len(v)]); tree = BVHTree.FromPolygons(P.tolist(), T.tolist()); deep = np.zeros(len(v), bool); e = v - EYE
    mouth = (v[:, 1] > 1.545) & (v[:, 1] < 1.632) & (v[:, 0] < .046) & (v[:, 2] > -.01); eye = (np.linalg.norm(e, axis=1) < .0168)
    for i in np.where(mouth | eye)[0]: d = Vector(n[i]); r = tree.ray_cast(Vector(v[i]) + d * 2e-5, d, .10); deep[i] = r[0] is not None
    # Nostrils are caves too, but they belong to the face.
    deep &= ~(mouth & (v[:, 1] > 1.6095) & (v[:, 2] > .088)); E = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]); g = coo_matrix((np.linalg.norm(v[E[:, 0]] - v[E[:, 1]], axis=1), (E[:, 0], E[:, 1])), shape=(len(v),) * 2).tocsr(); far = dijkstra(g, directed=False, indices=np.where(~deep)[0], min_only=True, limit=.012); return deep, deep & (far > np.where(eye, .0022, .0060))

def make():
    ((m, qm, em), (f, qf, ef)), teeth = read(); m = m - em * [0, 1, 1] + EYE * [0, 1, 1]; f = f - ef * [0, 1, 1] + EYE * [0, 1, 1]; wm, wf = Wiring(qm, len(m)), Wiring(qf, len(f)); f = f[partners(wm, m, wf, f)]; print('man and woman match:', len(m), 'points', flush=True)
    twin = partners(wm, m, wm, m, True); mid = twin == np.arange(len(m)); both = [(v + v[twin] * [-1, 1, 1]) / 2 for v in (m, f)]; print('left and right match, on the middle:', mid.sum(), flush=True)
    for v in both: v[mid, 0] = 0
    U = (both[0] + both[1]) / 2; q = qm[(U[qm][:, :, 1] > 1.385).all(1)]; q = q[(U[q][:, :, 0]).mean(1) > 0]; used, q = np.unique(q, return_inverse=True); q = q.reshape(-1, 4); both = [v[used] for v in both]; mid = mid[used]; out = []
    # Where the lips meet, measured on both: height at the distances 0, 5, 10 ... millimetres from the middle, and the corner of the mouth.
    at = np.arange(0, .031, .005); lines = (np.array([1.58260, 1.58274, 1.58284, 1.58258, 1.58187, 1.58155, 1.58138]), np.array([1.58666, 1.58668, 1.58650, 1.58612, 1.58548, 1.58430, 1.58400])); wide = (.0278, .0248)
    for v, l, w, corner, ex in zip(both, lines, wide, (.0262, .0248), (em[0], ef[0])):
        v = lift(v, v[:, 0], lambda x: np.interp(x, at, l), w, corner)
        # Eyes to their place, and the slit between the lids a little longer. The lids lie on the eyeball.
        c = EYE + [ex - EYE[0], 0, 0]; e = v - c; r = np.linalg.norm(e * [1, 1, .8], axis=1); near = ease(.046, .019, r); v[:, 0] += (EYE[0] - ex) * near * np.minimum(1, v[:, 0] / .008); e = v - EYE; v[:, 0] += e[:, 0] * .15 * ease(.030, .013, np.linalg.norm(e * [1, 1.2, .8], axis=1)); e = v - EYE; r = np.linalg.norm(e, axis=1); v += e / np.maximum(r, 1e-6)[:, None] * (np.maximum(BALL + .00025 - r, 0) * (e[:, 2] > 0))[:, None]; v[mid, 0] = 0; out.append(v)
    t = np.concatenate([q[:, :3], q[:, [0, 2, 3]]]); U = (out[0] + out[1]) / 2; deep, gone = cut_out(U, t, mid); keep = ~gone[t].any(1); print('half a head:', len(used), 'points,', keep.sum(), 'triangles;', deep.sum(), 'points inside,', gone.sum(), 'left out')
    t = t[keep]; some, t = np.unique(t, return_inverse=True); np.savez(KEPT, man=out[0][some], woman=out[1][some], t=t.reshape(-1, 3), mid=mid[some], deep=deep[some], tooth=teeth.v, tooth_t=teeth.t, tooth_n=teeth.n)
if __name__ == '__main__': os.makedirs(os.path.dirname(KEPT), exist_ok=True); make()
