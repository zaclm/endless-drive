"""
Hair as ribbons of strands laid over the shape of a haircut, and the sheet with the pictures of strands.
    python art/strands.py        writes public/tex/hair.webp (cover) and hair.n.webp (how light and how far to the side each strand is)
"""
import sys, os
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import *
from heads import strip, ribbons, facing, bald, LOCK

def comb(kind, p, n, r):
    """Which way the hair runs at a point, before it is laid flat."""
    x, y, z = p; side_ = np.sign(x) if abs(x) > 1e-4 else 1.
    if kind in ('slick', 'quiff', 'pony', 'bun', 'braids', 'mohawk'): to = np.array([0, 1.735, -.125]) if kind in ('pony', 'bun') else np.array([.2 * x, 1.66, -.24]); d = to - p; d = d / np.linalg.norm(d); return d + ([0, .5, 0] if kind == 'quiff' and z > .03 else 0)
    if kind in ('long', 'wavy', 'bob', 'locks'): part = .018; w = float(ease(.02, .05, z) * ease(1.690, 1.705, y)); return np.array([1.5 * np.sign(x - part), -.25, -.9]) if w > .5 else np.array([1.1 * np.sign(x - part) * max(0, (y - 1.70) / .08), -1.0, .10 if z > 0 else -.12])
    if kind == 'side': return np.array([-1.0 if x < .032 else 1.0, -.55, .20]) if y > 1.70 else np.array([.2 * side_, -1., -.28])
    whorl = np.array([.008, 1.775, -.065]); d = p - whorl; return d / (np.linalg.norm(d) + 1e-6) + np.array([0, -.55, .10])
LONG = {'crop': (.013, 4, .0085), 'short': (.030, 4, .013), 'side': (.048, 5, .014), 'slick': (.060, 5, .013), 'long': (.150, 8, .017), 'bob': (.085, 6, .016), 'bun': (.060, 5, .013), 'pony': (.070, 5, .013), 'curly': (.030, 5, .0085), 'afro': (.026, 5, .0088), 'braids': (.055, 5, .012), 'wavy': (.145, 9, .017), 'bald': (.012, 3, .008), 'quiff': (.050, 5, .014), 'locks': (.10, 6, .012), 'mohawk': (.030, 4, .011), 'beard': (.0095, 3, .0026), 'full': (.019, 4, .0042), 'moustache': (.0078, 3, .0023)}
MANY = {'crop': 620, 'bald': 300, 'short': 520, 'side': 430, 'slick': 400, 'long': 380, 'wavy': 380, 'bob': 380, 'bun': 380, 'pony': 400, 'curly': 980, 'afro': 1150, 'braids': 380, 'quiff': 420, 'locks': 220, 'mohawk': 300, 'beard': 900, 'full': 1050, 'moustache': 150}
def comb_over(f, kind, shape, m, seed, below=None, skin=None):
    """Lays ribbons of strands over the surface f. `shape` is a mesh of it to start from. `below`: hair starts only where this is true. `skin`: strands never dip under it."""
    r = np.random.default_rng(seed); long, seg, wide = LONG[kind]; c = shape.v[shape.t]; area = np.linalg.norm(np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]), axis=1); mid = c.mean(1); n = shape.n[shape.t].mean(1); ok = np.ones(len(mid), bool) if below is None else below(mid, n); area = area * ok
    count = MANY[kind]; pick = r.choice(len(mid), count * 6, p=area / area.sum()); a, b = r.random(len(pick)), r.random(len(pick)); a, b = np.where(a + b > 1, 1 - a, a), np.where(a + b > 1, 1 - b, b); spots = c[pick, 0] + a[:, None] * (c[pick, 1] - c[pick, 0]) + b[:, None] * (c[pick, 2] - c[pick, 0])
    # Even spacing: of many candidates only those are kept that keep their distance.
    from scipy.spatial import cKDTree
    gap = np.sqrt(area.sum() / 2 / count) * .86; keep = []; P = spots
    grid = {}
    for i, q in enumerate(P):
        key = tuple((q // gap).astype(int)); near = [grid[k] for k in ((key[0] + a, key[1] + b, key[2] + d) for a in (-1, 0, 1) for b in (-1, 0, 1) for d in (-1, 0, 1)) if k in grid]
        if all(np.linalg.norm(P[j] - q) > gap for j in near): grid[key] = i; keep.append(i)
        if len(keep) >= count: break
    p = P[keep]
    if skin is not None and kind not in ('beard', 'full', 'moustache'): p = p[skin(p) > (.0075 if kind in ('curly', 'afro') else .0022)]
    K = len(p); curl = kind in ('curly', 'afro'); face = kind in ('beard', 'full', 'moustache'); wave = kind in ('wavy', 'full'); spin = r.normal(size=K) * (.9 if curl else .42 if kind == 'full' else .16); turn = r.choice([-1, 1], K) * r.uniform(.6, 1.1, K); L = long * r.uniform(.72, 1.22, K); lift = r.uniform(.0004, .0030 if not curl else .0034, K) * (1 if kind not in ('crop', 'bald', 'moustache') else .5); path, ups = [], []; q = p.copy(); t = None
    for k in range(seg + 1):
        g, l = slope(f, q, .002); g = g / np.maximum(l, 1e-6); smooth = slope(f, q, .011)[0]; smooth /= np.linalg.norm(smooth, axis=1, keepdims=True) + 1e-9; h = k / seg; rise = lift * np.sin(np.pi * min(1, .25 + h)) + (.0015 if kind not in ('crop', 'bald') else .0006) * h; d = f(q); q = q - g * np.clip(d - rise, -.004, .010 if k else .02)[:, None]
        if skin is not None: deep = skin(q); a = slope(skin, q, .003)[0]; q = q + a / (np.linalg.norm(a, axis=1, keepdims=True) + 1e-9) * np.maximum(.0018 - deep, 0)[:, None]
        away = q - (0, 1.690, -.018); away /= np.linalg.norm(away, axis=1, keepdims=True) + 1e-9; path.append(q.copy()); ups.append(smooth * .6 + away * .4 if kind not in ('beard', 'full', 'moustache') else smooth)
        way = np.array([comb(kind, a, b, r) if kind not in ('beard', 'full', 'moustache') else np.array([.25 * np.sign(a[0]) if kind != 'moustache' else 1.0 * np.sign(a[0]), -1. if kind != 'moustache' else -.45, .15 if kind != 'full' else .15 + .8 * max(0, a[2] - .06) / .04]) for a, b in zip(q, g)]); way = way / (np.linalg.norm(way, axis=1, keepdims=True) + 1e-9)
        if curl: a = spin * 2 + turn * k * 1.15; s1 = np.cross(g, [.3, .9, .2]); s1 /= np.linalg.norm(s1, axis=1, keepdims=True) + 1e-9; s2 = np.cross(g, s1); way = np.cos(a)[:, None] * s1 + np.sin(a)[:, None] * s2
        way = way - g * (way * g).sum(1)[:, None]; way /= np.linalg.norm(way, axis=1, keepdims=True) + 1e-9
        if not curl: a = spin + (.55 * np.sin(k * 1.5 + turn * 5) if wave else 0); sd = np.cross(g, way); way = np.cos(a)[:, None] * way + np.sin(a)[:, None] * sd
        t = way if t is None or curl else (t * .45 + way * .55); t = t - g * (t * g).sum(1)[:, None] * (.8 if k < seg - 2 else .5); t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9; q = q + t * (L / seg)[:, None]
    path, ups = np.stack(path, 1), np.stack(ups, 1); out = []
    for i in range(K):
        # Short hair goes round the ears, not over them.
        if kind not in ('long', 'wavy', 'bob', 'locks', 'beard', 'full', 'moustache', 'afro') and ((np.abs(path[i][:, 0]) > .067) & (np.abs(path[i][:, 1] - 1.640) < .030) & (path[i][:, 2] > -.022)).any(): continue
        if kind not in ('beard', 'full', 'moustache') and ((path[i][:, 2] > .035) & (np.abs(path[i][:, 0]) < .047) & (path[i][:, 1] < 1.7215)).any(): continue
        d = np.gradient(path[i], axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True) + 1e-9; w = np.cross(ups[i], d); w /= np.linalg.norm(w, axis=1, keepdims=True) + 1e-9; h = np.linspace(0, 1, seg + 1); size = wide * r.uniform(.75, 1.2) / 2 * (.80 + .30 * np.sin(np.pi * h ** .8)); u = LOCK[r.integers(6)]; u = u if r.random() < .5 else u[::-1]; out.append(strip(path[i], w * size[:, None], ups[i], u=u, v=(0, 1), tone=np.clip(r.normal(.55, .17), .15, 1), m=m, round_=.45))
    return facing(ribbons(out))

def sheet():
    from PIL import Image, ImageFilter
    N = 1024; Q = 2; r = np.random.default_rng(7); cover = np.zeros((N * Q, N * Q), np.float32); tone = np.full_like(cover, .5); lean = np.full_like(cover, .5)
    def hair(xs, ys, wide, t, a=1.):
        """One hair from a line of points in pixels of the sheet, y downwards."""
        n = int(max(np.abs(np.diff(xs)).max(), np.abs(np.diff(ys)).max()) * (len(xs) - 1) * Q * 1.3) + 2; k = np.linspace(0, len(xs) - 1, n); X, Y = np.interp(k, np.arange(len(xs)), xs) * Q, np.interp(k, np.arange(len(xs)), ys) * Q; W = np.interp(k, np.arange(len(xs)), wide) * Q
        for o in range(-5, 6):
            f = np.clip(W / 2 + .5 - abs(o), 0, 1); i, j = np.clip(Y.astype(int), 0, N * Q - 1), np.clip((X + o).astype(int), 0, N * Q - 1); ok = f > 0; i, j, g = i[ok], j[ok], f[ok] * a; better = g >= cover[i, j] * .6; i, j, g = i[better], j[better], g[better]; cover[i, j] = np.maximum(cover[i, j], g); tone[i, j] = t; lean[i, j] = np.clip(.5 + .5 * o / np.maximum(W[ok][better] / 2, 1), 0, 1)
    # Six locks: strands run from the root at the top of the picture to loose tips.
    # Hair hangs together in tufts with gaps between them: that is what one sees from a few steps away.
    for c in range(6):
        x0 = c * 128 + 6; k = np.linspace(0, 1, 26); tufts = (8, 6, 9, 5, 7, 6)[c]; each = (17, 20, 15, 17, 16, 19)[c]
        for q in range(tufts):
            mid = (q + .5 + .3 * r.normal()) / tufts; mid = .5 + (mid - .5) * .88; end = .5 + (mid - .5) * (.75 + .5 * r.random()) + .05 * r.normal(); wide = .45 / tufts * (.8 + .5 * r.random()); shade = .30 + .55 * r.random(); long = np.clip(1.06 - .9 * abs(mid - .5) - abs(r.normal()) * .14, .45, 1.02); bend = .035 * r.normal(); late = abs(r.normal()) * .05 + .10 * abs(mid - .5)
            for _ in range(each):
                b = r.normal() * .62; stop = np.clip(long - abs(r.normal()) * .10, .3, 1.02); start = max(0, late + r.normal() * .02); x = mid + (end - mid) * k + bend * np.sin(np.pi * k) + b * wide * (1 - .72 * k ** 1.6); hair(x0 + 116 * np.clip(x, .01, .99), N * (start + (stop - start) * k), (1.8 + 1.7 * r.random()) * (1 - .7 * k ** 3), np.clip(shade + .13 * r.normal(), .05, 1))
        for _ in range(16): b, e = r.random(2); x = .5 + (b - .5) * .95 + (e - .5) * .22 * k + .03 * np.sin(5 * k + 6 * e); hair(x0 + 116 * np.clip(x, .01, .99), N * (.02 + .85 * k * (.6 + .4 * r.random())), 1.5 + 0 * k, .5 + .5 * r.random(), .8)
    # Brows: at the top right, the inner end left; short hairs that lean outwards.
    for _ in range(620):
        a = r.random(); b = r.normal() * .42; X = 773 + 238 * a; Y = 10 + 236 + 0; mid = 125; y = mid + b * 74 * (1 - .35 * a); lean_ = .25 + 1.35 * a if b < .1 else .35 + 1.2 * a; l = (30 + 20 * r.random()) * (1 - .25 * a); up = -1 if b > -.15 else .35; dx, dy = np.sin(lean_) * l, up * np.cos(lean_) * l
        if abs(b) < .95: k = np.linspace(0, 1, 6); hair(X + dx * k, y + dy * k + 6 * k * k, (2.6 + r.random()) * (1 - .8 * k), .3 + .6 * r.random(), .9)
    # Lashes: below them, roots at the bottom.
    for i in range(64): a = (i + .5 + r.normal() * .3) / 64; k = np.linspace(0, 1, 10); l = 190 * (.70 + .35 * r.random()); sway = (a - .45) * 60; hair(775 + 234 * a + sway * k ** 1.5 + r.normal() * 7 * k, 1000 - l * k, 4.2 * (1 - .85 * k), .2, 1.)
    half = lambda a: np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).resize((N, N), Image.LANCZOS)).astype(np.float32) / 255
    c = half(cover); spread = lambda a: (lambda w: np.where(c > .3, half(a), w))(np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(9)).resize((N, N))).astype(np.float32) / 255); d = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'tex')
    Image.fromarray((np.stack([c, spread(tone), spread(lean)], -1) * 255).astype(np.uint8)).save(f'{d}/hair.webp', quality=92, method=4); print('hair.webp', os.path.getsize(f'{d}/hair.webp') // 1024, 'KB', 'cover', c[:, :768].mean().round(2))
if __name__ == '__main__': sheet()
