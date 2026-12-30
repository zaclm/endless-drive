"""
Paints the skin of all faces on one sheet, measured on the shared head (heads.py). Every point of a face knows its place on it.
    python art/faces.py     writes public/tex/face.webp (red: blood close to the skin, green: darker spots, blue: stubble, see-through: lips)
                            and face.n.webp (red, green: slopes of pores and lips; blue, alpha: slopes of the lines of age)
The sheet is wrapped around an axis behind the face: across is the angle, down is the height. The same rule is in src/game/personModel.ts.
"""
import sys, os
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from heads import *
from scipy.ndimage import gaussian_filter, zoom
N = 1024; WIDE, AXIS, TOP, TALL = 2.6, -.035, 1.78, .28
r = np.random.default_rng(11)

def places(n=256):
    """Where every dot of the sheet lies on an average head."""
    s = Look(); s._v = base().U; a = ((np.arange(n) + .5) / n - .5) * WIDE; y = TOP - (np.arange(n) + .5) / n * TALL; A, Y = np.meshgrid(a, y); way = np.stack([np.sin(A), 0 * A, np.cos(A)], -1); t = np.full(A.shape, .165)
    for _ in range(26): p = way * t[..., None] + np.stack([0 * A, Y, 0 * A + AXIS], -1); t = np.maximum(t - np.clip(np.minimum(skull(p, s)[0], np.linalg.norm(side(p) - EYE, axis=-1) - BALL), -.004, .02) * .85, .05)
    k = N / n; big = gaussian_filter(t, .8); T = zoom(big, k, order=1); a = ((np.arange(N) + .5) / N - .5) * WIDE; y = TOP - (np.arange(N) + .5) / N * TALL; A, Y = np.meshgrid(a, y); return np.sin(A) * T, Y, np.cos(A) * T + AXIS, T
def noise(lo, hi, seed, slope_=.8, sx=1., sy=1.):
    q = np.random.default_rng(seed); f = np.fft.fftfreq(N) * N; fx, fy = np.meshgrid(f * sx, f * sy); R_ = np.hypot(fx, fy); v = np.real(np.fft.ifft2(np.where((R_ >= lo) & (R_ <= hi), 1 / np.maximum(R_, 1e-6) ** slope_, 0) * np.exp(2j * np.pi * q.random((N, N))))); return v / v.std()
def spot(x, y, X, Y, wide, tall=None): return np.exp(-((X - x) / wide) ** 2 - ((Y - y) / (tall or wide)) ** 2)
def crease(X, Y, pts, wide, n=360):
    """1 on a line drawn through points (metres), fading to nothing over `wide`; thinner at its ends."""
    p = np.asarray(pts, float); k = np.linspace(0, len(p) - 1, n); q = np.stack([np.interp(k, np.arange(len(p)), p[:, i]) for i in (0, 1)], 1); out = np.zeros(X.shape); lo, hi = q.min(0) - wide * 4, q.max(0) + wide * 4; box_ = (X > lo[0]) & (X < hi[0]) & (Y > lo[1]) & (Y < hi[1])
    if not box_.any(): return out
    P = np.stack([X[box_], Y[box_]], 1); d = np.full(len(P), 9.)
    for i, c in enumerate(q): e = np.sin(np.pi * (i + .5) / n) ** .5; d = np.minimum(d, np.hypot(*(P - c).T) / (wide * (.35 + .65 * e)))
    out[box_] = np.exp(-d * d); return out

if __name__ == '__main__':
    from PIL import Image
    x, Y, z, R_ = places(); X = np.abs(x); front = ease(.015, .05, z); eye = lambda dx, dy, w, h=None: spot(EYE[0] + dx, EYE[1] + dy, X, Y, w, h)
    over = np.interp(X, [0, .0025, .0045, .010, .015, .020, .0262], [1.5931, 1.5938, 1.5943, 1.5933, 1.5920, 1.5905, 1.5884]); below = np.interp(X, [0, .005, .010, .015, .020, .0262], [1.5755, 1.5757, 1.5767, 1.5788, 1.5821, 1.5876]); lips = gaussian_filter(((Y < over) & (Y > below) & (X < .0262) & (z > .06)).astype(float), (2.6, 2.0))
    # Blood: cheeks, nose, ears, lids, chin and round the lips, in clouds.
    cloud = noise(3, 40, 1, 1.2); fine = noise(30, 200, 2, .7); blood = .62 * spot(.044, 1.620, X, Y, .020, .017) + .55 * spot(0, 1.6215, X, Y, .0135, .010) + .38 * spot(.0155, 1.6165, X, Y, .006, .007) + .55 * ease(.068, .080, X) * np.exp(-((Y - 1.645) / .036) ** 4) + .42 * eye(0, 0, .021, .0135) + .22 * spot(0, 1.555, X, Y, .018, .010) + .25 * spot(0, 1.588, X, Y, .031, .014) + .10
    blood = np.clip(blood * (1 + .28 * cloud) + .05 * cloud + .035 * fine, 0, 1)
    # Darker: round the eyes, at the roots of the lashes, in the nostrils, under the lower lip, and freckles.
    up, lo = lids(X - EYE[0]); yy = Y - EYE[1]; at = np.abs(X - EYE[0]) < .0145; rim = at * (np.exp(-((yy - up - .0004) / .0008) ** 2) * .85 + np.exp(-((yy - lo + .0004) / .0007) ** 2) * .30); dark = .14 * eye(-.0125, .0005, .0085, .0095) + .10 * eye(.0, -.0085, .013, .0045) + .08 * eye(0, .0075, .016, .0055) + rim + .95 * spot(.0090, 1.6150, X, Y, .0040, .0028) * (z > .08) + .22 * spot(0, 1.5722, X, Y, .014, .0030) + .20 * crease(X, Y, [(.0168, 1.6262), (.0196, 1.6185), (.0190, 1.6115)], .0014)
    dots = np.zeros((N, N))
    for _ in range(420): i, j = r.integers(N, size=2); g = r.random() ** 3; w = .8 + 1.7 * r.random(); a, b = np.mgrid[max(i - 6, 0):min(i + 7, N), max(j - 6, 0):min(j + 7, N)]; dots[a, b] = np.maximum(dots[a, b], g * np.exp(-((a - i) ** 2 + (b - j) ** 2) / w ** 2))
    dark = np.clip(dark + .34 * dots * (1 - lips) + .05 * np.clip(-cloud, 0, 3), 0, 1)
    # Stubble: single short hairs where a beard would grow.
    cheek = 1.578 + np.clip(X - .03, 0, 1) * 1.05; area = ease(.004, -.012, Y - cheek) * ease(1.500, 1.530, Y) * ease(-.015, .015, z); area = np.maximum(area, spot(0, 1.6018, X, Y, .029, .0062) * 1.1); area = np.clip(area, 0, 1) * (1 - lips); hairs = np.zeros((N, N))
    for i, j in r.integers(N, size=(60000, 2)):
        if area[i, j] < .02: continue
        for k in range(4): a, b = min(i + k, N - 1), min(max(j + int(round(k * .35 * np.sign(x[i, j]))), 0), N - 1); hairs[a, b] = max(hairs[a, b], 1 - .18 * k)
    stub = area * (.38 + .62 * np.clip(gaussian_filter(hairs, .55) * 1.7, 0, 1))
    # Pores and the fine grid of skin; cross lines on the lips.
    pore = np.clip(noise(150, 420, 5, .2) - .6, 0, 3); skin = -pore * (.35 + .65 * np.clip(spot(.03, 1.618, X, Y, .03, .022) + spot(0, 1.62, X, Y, .014, .02) + .6 * spot(0, 1.70, X, Y, .05, .02), 0, 1)) + .30 * noise(60, 260, 6, .5); h1 = skin * 8e-5 * (1 - lips); h1 += lips * 1.5e-4 * np.sin(x * 6.283 / .0021 + 1.6 * noise(4, 30, 8, 1.)) * (.6 + .4 * noise(3, 20, 9, 1.))
    # The lines of a long life.
    old = np.zeros((N, N)); L = lambda pts, wide, deep: old.__isub__(deep * crease(X, Y, pts, wide)); S_ = lambda pts, wide, deep: old.__isub__(deep * crease(x, Y, pts, wide)); w = lambda: r.normal() * .0012
    for k, y0 in enumerate((1.6985, 1.7065, 1.7145, 1.7225)): S_([(-.044 + 6 * abs(w()), y0 - .003 + w()), (-.025, y0 + .0018 + w()), (0, y0 - .001 + w()), (.024, y0 + .002 + w()), (.045 - 6 * abs(w()), y0 - .002 + w())], .0013, .00050 - .00006 * k)
    for a in (-.75, -.35, .05, .42, .8): c = EYE[0] + .0165; L([(c, EYE[1] - .001 + .004 * a), (c + .009 * np.cos(a), EYE[1] - .001 + .006 * a + .008 * np.sin(a)), (c + .019 * np.cos(a), EYE[1] - .003 + .006 * a + .016 * np.sin(a))], .0009, .00036)
    for d in (.0088, .0118, .0150): L([(.0195, EYE[1] - d * .85), (.0300, EYE[1] - d * 1.05), (.0430, EYE[1] - d * .80)], .0009, .00032)
    L([(.0055, 1.6720), (.0060, 1.6800), (.0075, 1.6880)], .0012, .00045); L([(.0190, 1.6240), (.0252, 1.6085), (.0312, 1.5925), (.0330, 1.5805)], .0018, .00060); L([(.0278, 1.5850), (.0282, 1.5700), (.0265, 1.5600)], .0014, .00040)
    for i in range(9): c = -.020 + .005 * i; S_([(c, 1.5975), (c * 1.06, 1.6035), (c * 1.12, 1.6085)], .0006, .00020)
    for y0 in (1.527, 1.514, 1.505): S_([(-.06, y0 + .006), (-.02, y0 + w()), (.02, y0 + w()), (.06, y0 + .006)], .0014, .00045)
    old += 1.4e-5 * noise(20, 160, 12, .7) * ease(-.02, .03, z); old = gaussian_filter(old, .7)
    across = R_ * WIDE / N; down = TALL / N; slopes = lambda h: (-np.gradient(h, axis=1) / across, -np.gradient(h, axis=0) / down); a1, b1 = slopes(h1); a2, b2 = slopes(old); print('slopes', np.abs(a1).max().round(2), a1.std().round(3), np.abs(b2).max().round(2), b2.std().round(3))
    pack_ = lambda g: np.clip(g * .5 + .5, 0, 1) * 255; d = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'tex')
    Image.fromarray((np.stack([blood, dark, stub, 1 - lips], -1) * 255).astype(np.uint8), 'RGBA').save(f'{d}/face.webp', quality=90, method=4, exact=True); Image.fromarray(np.stack([pack_(a1), pack_(b1), pack_(a2), pack_(b2)], -1).astype(np.uint8), 'RGBA').save(f'{d}/face.n.webp', quality=90, method=4, exact=True); print(*[(f, os.path.getsize(f'{d}/{f}') // 1024) for f in ('face.webp', 'face.n.webp')])
