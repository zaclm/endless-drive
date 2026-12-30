"""
Paints the surface textures of the game: python art/textures.py [name ...]
Needs numpy and pillow. Everything repeats without a seam and comes from fixed seeds.

Each surface becomes two files in public/tex:
  <name>.webp    colour
  <name>.n.webp  four grey pictures in one: slope across, slope up, roughness, dark cracks
"""
import sys, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'tex')
N = 1024

def rng(seed): return np.random.default_rng(seed)

def noise(seed, lo, hi, slope=1.0, n=N, stretch=(1, 1)):
    """Repeating noise with waves between lo and hi per tile. Bigger slope: softer. Mean 0, spread 1."""
    f = np.fft.fftfreq(n) * n
    fx, fy = np.meshgrid(f * stretch[0], f * stretch[1])
    r = np.hypot(fx, fy)
    amp = np.where((r >= lo) & (r <= hi), 1.0 / np.maximum(r, 1e-6) ** slope, 0)
    phase = np.exp(2j * np.pi * rng(seed).random((n, n)))
    v = np.real(np.fft.ifft2(amp * phase))
    return (v - v.mean()) / (v.std() + 1e-12)

def cells(seed, count, n=N, jitter=1.0, stretch=1.0):
    """Distance to the nearest and second nearest of many points, and the number of the nearest."""
    r = rng(seed)
    g = int(round(np.sqrt(count)))
    pts = (np.stack(np.meshgrid(np.arange(g), np.arange(g)), -1).reshape(-1, 2) + 0.5 + (r.random((g * g, 2)) - 0.5) * jitter) / g * n
    from collections import defaultdict
    y, x = np.mgrid[0:n, 0:n].astype(np.float32)
    f1 = np.full((n, n), 1e9, np.float32); f2 = f1.copy(); who = np.zeros((n, n), np.int32)
    size = n / g
    for k, (px, py) in enumerate(pts):
        rad = int(size * 2.2) + 2
        xs = np.arange(int(px) - rad, int(px) + rad + 1); ys = np.arange(int(py) - rad, int(py) + rad + 1)
        dx = (xs - px)[None, :] ; dy = (ys - py)[:, None] * stretch
        d = np.sqrt(dx * dx + dy * dy).astype(np.float32)
        ix = np.ix_(ys % n, xs % n)
        a, b, w = f1[ix], f2[ix], who[ix]
        near = d < a
        f2[ix] = np.where(near, a, np.minimum(b, d)); f1[ix] = np.where(near, d, a); who[ix] = np.where(near, k, w)
    return f1 / size, f2 / size, who

def blur(a, r):
    """Soft copy that repeats as well."""
    f = np.fft.fftfreq(a.shape[0])
    g = np.exp(-2 * (np.pi * r) ** 2 * (f[None, :] ** 2 + f[:, None] ** 2))
    return np.real(np.fft.ifft2(np.fft.fft2(a) * g))

def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)

def mix(a, b, t):
    t = np.asarray(t)
    if np.ndim(a) == 3 or np.ndim(b) == 3 or np.size(a) == 3: t = t[..., None]
    return np.asarray(a) * (1 - t) + np.asarray(b) * t

def grey(v): return np.repeat(np.asarray(v)[..., None], 3, -1)

def cracks(seed, count, wide, n=N, wobble=14):
    """Thin branching lines between big cells, bent by noise."""
    a, b, _ = cells(seed, count, n)
    e = b - a
    dx = (noise(seed + 1, 2, 40, 1.4, n) * wobble).astype(int); dy = (noise(seed + 2, 2, 40, 1.4, n) * wobble).astype(int)
    y, x = np.mgrid[0:n, 0:n]
    e = e[(y + dy) % n, (x + dx) % n]
    return 1 - smooth(0, wide, e)

def lines(seed, waves, wide):
    """Long wandering lines: where slow noise passes zero."""
    v = noise(seed, 1, waves, 1.5); gx = np.roll(v, -1, 1) - np.roll(v, 1, 1); gy = np.roll(v, -1, 0) - np.roll(v, 1, 0)
    return 1 - smooth(wide * 0.55, wide, np.abs(v) / (np.hypot(gx, gy) * 0.5 + 1e-5))

def save(name, colour, height, rough, metres, cavity=1.0, strength=1.0, size=None):
    """colour: linear 0..1, height in metres, metres: width of the tile."""
    n = height.shape[0]
    px = metres / n
    gx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * px) * strength
    gy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / (2 * px) * strength
    l = np.sqrt(gx * gx + gy * gy + 1)
    nx, ny = -gx / l, gy / l          # the picture's y runs down, the texture's up
    ao = np.ones_like(height)
    for r, k in ((2, .35), (6, .35), (18, .3)):
        d = blur(height, r) - height
        ao *= 1 - np.clip(d / (r * px) * 1.6 * cavity, 0, 1) * k
    rough = np.broadcast_to(rough, height.shape)
    colour = np.clip(colour, 0, 1)
    srgb = np.where(colour < 0.0031308, colour * 12.92, 1.055 * np.maximum(colour, 1e-9) ** (1 / 2.4) - 0.055)
    a = Image.fromarray((srgb * 255 + 0.5).astype(np.uint8))
    q = np.block([[nx * 0.5 + 0.5, ny * 0.5 + 0.5], [np.clip(rough, 0, 1), np.clip(ao, 0, 1)]])
    b = Image.fromarray((np.clip(q, 0, 1) * 255 + 0.5).astype(np.uint8))
    if size and size != n: a = a.resize((size, size), Image.LANCZOS); b = b.resize((size * 2, size * 2), Image.LANCZOS)
    os.makedirs(OUT, exist_ok=True)
    a.save(f'{OUT}/{name}.webp', quality=86, method=6)
    b.convert('RGB').save(f'{OUT}/{name}.n.webp', quality=84, method=6)
    print(name, os.path.getsize(f'{OUT}/{name}.webp') // 1024, 'KB +', os.path.getsize(f'{OUT}/{name}.n.webp') // 1024, 'KB', 'mean', colour.reshape(-1, 3).mean(0).round(3))

SURFACES = {}
def surface(f): SURFACES[f.__name__] = f; return f

# Ground --------------------------------------------------------------------------------------

def stones(seed, count, size_px):
    a, b, who = cells(seed, count, jitter=1.0)
    r = rng(seed + 9)
    tone = r.random(who.max() + 1)[who]; big = 0.55 + 0.45 * r.random(who.max() + 1)[who]
    dome = np.clip(1 - (a / (0.62 * big)) ** 2, 0, 1) ** 0.5 * smooth(0.02, 0.2, b - a)
    return dome * big, tone

@surface
def asphalt():
    """Worn city tarmac: small stones in dark bitumen, polished on top. 3 m."""
    d1, t1 = stones(11, 240 ** 2 // 4, 0); d2, t2 = stones(12, 200 ** 2, 0)
    big = noise(13, 1, 10, 1.2); mid = noise(14, 8, 60, 1.0); fine = noise(15, 120, 500, 0.3)
    top = np.maximum(d1, d2 * 0.72)
    h = top * 0.0022 + mid * 0.00025 + fine * 0.00012
    tone = np.where(d1 > d2 * 0.72, t1, t2)
    stone = mix([.052, .052, .054], [.18, .172, .16], tone ** 2.2)
    col = mix([.028, .029, .031], stone, smooth(0.28, 0.75, top) * (0.55 + 0.12 * np.clip(big, -1, 1)))
    col = col * (1 + 0.07 * mid[..., None] + 0.09 * big[..., None])
    # Fine cracks, few of them.
    c = cracks(16, 9, 0.02, wobble=30) * smooth(0.2, 1.0, noise(17, 1, 6, 1.2))
    h -= c * 0.003; col = mix(col, [.012, .012, .013], c * 0.8)
    rough = 0.88 - 0.16 * smooth(0.6, 1, top) + 0.04 * fine
    save('asphalt', col, h, rough, 3.0, 0.9)

@surface
def asphalt_old():
    """Tired tarmac: lighter, crazed, with sealed cracks. 5 m."""
    d1, t1 = stones(21, 260 ** 2, 0)
    big = noise(23, 1, 8, 1.2); mid = noise(24, 8, 60, 1.0); fine = noise(25, 120, 500, 0.3)
    h = d1 * 0.002 + mid * 0.0006 + fine * 0.0002
    stone = mix([.085, .083, .08], [.24, .23, .21], t1 ** 1.6)
    col = mix([.055, .055, .055], stone, smooth(0.15, 0.7, d1) * 0.75) * (1 + 0.12 * big[..., None] + 0.08 * mid[..., None])
    net = cracks(26, 40, 0.035, wobble=16) * smooth(-0.1, 0.9, noise(27, 1, 5, 1.1))
    h -= net * 0.004; col = mix(col, [.018, .018, .018], net * 0.85)
    seal = 0 * big
    h = h * (1 - seal) + (0.0022 + 0.0004 * fine) * seal; col = mix(col, np.array([.02, .021, .023]) * (1 + 0.2 * mid[..., None]), seal)
    rough = mix(0.93 + 0.03 * fine, 0.5 + 0.08 * mid, seal)
    save('asphalt_old', col, h, rough, 5.0, 0.9)

def panels(cols, rows, gap, bevel, n=N, shift=0.0):
    """Distance to the joints of a regular pattern, 0 in the joint, 1 on the panel; and the number of each panel."""
    y, x = np.mgrid[0:n, 0:n] / n
    row = np.floor(y * rows)
    u = x * cols + shift * (row % 2)
    ex = np.minimum(u % 1, 1 - u % 1) / cols; ey = np.minimum((y * rows) % 1, 1 - (y * rows) % 1) / rows
    e = np.minimum(ex, ey)
    return smooth(gap, gap + bevel, e), ((np.floor(u) % cols) * 7 + row * 131).astype(int), e

@surface
def pavement():
    """Poured pavement slabs, broom finished, 1.5 m squares, with stains and old gum. 3 m."""
    on, who, e = panels(2, 2, 0.0022, 0.004)
    big = noise(31, 1, 8, 1.2); mid = noise(32, 8, 80, 1.0); fine = noise(33, 100, 500, 0.2)
    broom = noise(34, 60, 500, 0.4, stretch=(0.12, 1.0))
    r = rng(35); tone = 1 + (r.random(2000)[who % 2000] - 0.5) * 0.16
    pits, _, _ = cells(36, 90 ** 2); pit = (1 - smooth(0.05, 0.13, pits)) * smooth(0.2, 1.2, noise(37, 3, 30, 1))
    h = on * 0.006 + broom * 0.00022 + mid * 0.0003 + fine * 0.0001 - pit * 0.0012
    col = np.array([.35, .335, .31]) * tone[..., None] * (1 + 0.05 * broom[..., None] + 0.07 * mid[..., None] + 0.08 * big[..., None])
    col = mix([.09, .085, .078], col, on)
    col = mix(col, col * 0.62, pit)
    # Dirt gathers along the joints, and dark spots of gum.
    col = mix(col, col * 0.72, np.exp(-e * 42) * 0.75)
    g, _, gw = cells(38, 15 ** 2); gum = (1 - smooth(0.05, 0.075, g)) * (r.random(400)[gw % 400] > 0.62)
    col = mix(col, [.075, .072, .07], blur(gum, 1.2) * 0.75); h += blur(gum, 2) * 0.0008
    c = cracks(39, 5, 0.014, wobble=40) * smooth(0.5, 1.2, noise(40, 1, 5, 1.2)); h -= c * 0.004; col = mix(col, [.07, .065, .06], c * 0.8)
    save('pavement', col, h, 0.86 + 0.03 * fine - 0.12 * gum, 3.0, 1.0)

@surface
def granite():
    """Granite setts for squares and kerbs, half bond. 2.4 m."""
    on, who, e = panels(4, 8, 0.0016, 0.0032, shift=0.5)
    r = rng(41); tone = r.random(4000)[who % 4000]
    a, b, w = cells(42, 230 ** 2); speck = rng(43).random(w.max() + 1)[w]
    fine = noise(44, 60, 500, 0.5); big = noise(45, 1, 10, 1.1)
    base = mix([.27, .265, .26], [.42, .41, .395], tone)
    col = mix(base, [.09, .09, .095], (speck > 0.84) * 0.42); col = mix(col, [.55, .54, .52], (speck < 0.13) * 0.4)
    col *= (1 + 0.08 * big[..., None])
    col = mix(col, col * 0.7, np.exp(-e * 60) * 0.6); col = mix([.1, .095, .085], col, on)
    h = on * 0.007 + fine * 0.0002 + (tone - 0.5) * 0.0012 * on
    save('granite', col, h, 0.66 + 0.1 * fine * 0.4 + (1 - on) * 0.25, 2.4, 1.0)

@surface
def concrete():
    """Rough cast concrete with drips and patches. 4 m."""
    big = noise(51, 1, 7, 1.3); mid = noise(52, 6, 60, 1.0); fine = noise(53, 100, 500, 0.2)
    drip = noise(54, 8, 200, 0.9, stretch=(1.0, 0.06))
    pits, _, _ = cells(55, 80 ** 2); pit = (1 - smooth(0.06, 0.16, pits)) * smooth(0.1, 1.0, noise(56, 2, 20, 1))
    col = np.array([.33, .32, .3]) * (1 + 0.12 * big[..., None] + 0.07 * mid[..., None] + 0.03 * fine[..., None] + 0.07 * drip[..., None])
    c = cracks(57, 6, 0.013, wobble=44) * smooth(0.3, 1.1, noise(58, 1, 5, 1.2))
    col = mix(col, col * 0.4, np.clip(pit * 0.7 + c * 0.8, 0, 1))
    h = mid * 0.0006 + fine * 0.00018 - pit * 0.002 - c * 0.004
    save('concrete', col, h, 0.87 + 0.03 * fine, 4.0, 1.0)

@surface
def grass():
    """A mown lawn from above: thousands of blades. 2 m."""
    n = N; s = 2
    im = Image.new('RGB', (n * s, n * s), (18, 24, 8)); hm = Image.new('L', (n * s, n * s), 0)
    d, dh = ImageDraw.Draw(im), ImageDraw.Draw(hm); r = rng(61)
    clump = noise(62, 2, 14, 1.0)
    total = 52000
    for k in range(total):
        x, y = r.random(2) * n * s; t = k / total
        c = clump[int(y / s) % n, int(x / s) % n]
        a = r.random() * 6.283; l = (9 + 17 * r.random()) * s; bend = (r.random() - .5) * 1.4
        dry = r.random() < 0.1 + 0.05 * c
        g = 0.45 + 0.65 * t + 0.12 * c + 0.18 * r.random()
        col = np.array([118, 112, 60] if dry else [66 + 26 * r.random(), 98 + 20 * r.random(), 28 + 12 * r.random()]) * g
        p = [(x, y), (x + np.cos(a) * l * .55, y + np.sin(a) * l * .55), (x + np.cos(a + bend) * l, y + np.sin(a + bend) * l)]
        for ox in (-n * s, 0, n * s):
            for oy in (-n * s, 0, n * s):
                if -60 < p[0][0] + ox < n * s + 60 and -60 < p[0][1] + oy < n * s + 60:
                    q = [(u + ox, v + oy) for u, v in p]
                    d.line(q[:2], tuple(int(min(255, v)) for v in col * .82), 2 * s); d.line(q[1:], tuple(int(min(255, v)) for v in col), s)
                    dh.line(q, int(40 + 215 * t), 2 * s)
    im = np.asarray(im.resize((n, n), Image.LANCZOS)).astype(float) / 255; hh = np.asarray(hm.resize((n, n), Image.LANCZOS)).astype(float) / 255
    col = im ** 2.2 * (1 + 0.1 * clump[..., None])
    save('grass', col, hh * 0.012, 0.9 - 0.12 * hh, 2.0, 0.6, 0.55)

@surface
def gravel():
    """Loose stones and earth, for paths, tracks and dry land. 2.5 m."""
    d1, t1 = stones(71, 90 ** 2, 0); d2, t2 = stones(72, 190 ** 2, 0)
    big = noise(73, 1, 8, 1.2); fine = noise(74, 60, 500, 0.4)
    on = d1 * smooth(-0.6, 0.8, noise(75, 2, 16, 1)); top = np.maximum(on, d2 * 0.4)
    t = np.where(on > d2 * 0.4, t1, t2)
    col = mix(np.array([.2, .155, .105]), mix([.2, .175, .145], [.42, .38, .32], t), smooth(0.12, 0.45, top)) * (1 + 0.1 * big[..., None] + 0.05 * fine[..., None])
    save('gravel', col, top * 0.009 + fine * 0.0004, 0.92 - 0.06 * top, 2.5, 0.8, 0.8)

# Walls ------------------------------------------------------------------------------------------
# Their colour is a factor: the building's own colour is multiplied with it, so the mean is near 1/2.

@surface
def plaster():
    """Trowelled plaster, 3 m."""
    big = noise(81, 1, 8, 1.3); mid = noise(82, 10, 90, 0.9); fine = noise(83, 90, 400, 0.4)
    drip = noise(84, 10, 160, 0.9, stretch=(1.0, 0.05))
    col = 0.5 * (1 + 0.05 * big + 0.03 * mid + 0.025 * fine + 0.035 * drip)
    c = lines(85, 5, 1.3) * smooth(0.4, 1.0, noise(86, 1, 5, 1.2))
    col = col * (1 - 0.4 * c)
    save('plaster', grey(col), mid * 0.0007 + fine * 0.0005 - c * 0.002, 0.88 + 0.03 * fine, 3.0, 1.0, size=512)

@surface
def brick():
    """Running bond, 8 bricks by 24 courses. 2.08 m."""
    on, who, e = panels(8, 24, 0.0018, 0.0028, shift=0.5)
    r = rng(91); q = who % 5000; tone = r.random(5000)[q]; warm = r.random(5000)[q]; out = r.random(5000)[q]
    fine = noise(92, 60, 500, 0.4); mid = noise(93, 8, 60, 1.0); big = noise(94, 1, 6, 1.2)
    chip = smooth(0.9, 2.2, noise(95, 20, 120, 0.7))
    b = (0.36 + 0.3 * tone)[..., None] * np.stack([0.98 + 0.12 * warm, 0.98 - 0.02 * warm, 0.98 - 0.1 * warm], -1)
    b = np.where((tone > 0.93)[..., None], b * 0.45, b) * (1 + 0.07 * mid[..., None] + 0.07 * fine[..., None])
    b = mix(b, b * 1.35, chip * 0.5)
    mortar = np.array([.66, .69, .72]) * (0.72 + 0.06 * fine[..., None])
    col = mix(mortar, b, on) * (1 + 0.07 * big[..., None])
    h = on * (0.006 + 0.0022 * out) + fine * 0.00035 - chip * on * 0.0018
    save('brick', col, h, mix(0.95, 0.84 + 0.03 * fine, on), 2.08, 1.0, size=512)

@surface
def stone():
    """Sawn limestone blocks. 3.2 m."""
    on, who, e = panels(4, 6, 0.0012, 0.0022, shift=0.5)
    r = rng(101); tone = r.random(5000)[who % 5000]
    vein = noise(102, 3, 120, 1.0, stretch=(0.35, 1.0)); fine = noise(103, 90, 500, 0.3); big = noise(104, 1, 8, 1.2)
    col = (0.46 + 0.1 * tone) * (1 + 0.05 * vein + 0.03 * fine + 0.05 * big) * (0.4 + 0.6 * on) * (1 - 0.12 * np.exp(-e * 80))
    save('stone', grey(col) * np.array([1.02, 1.0, .96]), on * 0.005 + fine * 0.00016 + vein * 0.0002, 0.76 + 0.05 * vein * 0.5, 3.2, 1.0, size=512)

@surface
def panel():
    """Smooth metal cladding with thin joints. 3 m."""
    on, who, e = panels(2, 2, 0.0022, 0.0016)
    r = rng(111); tone = r.random(5000)[who % 5000]; big = noise(112, 1, 5, 1.6); fine = noise(113, 100, 500, 0.2)
    drip = noise(114, 10, 160, 0.9, stretch=(1.0, 0.04))
    col = (0.5 + 0.03 * tone) * (1 + 0.02 * big + 0.03 * drip) * (0.18 + 0.82 * on)
    save('panel', grey(col), on * 0.009 + big * 0.0006, 0.42 + 0.05 * drip * 0.6 + 0.02 * fine + 0.4 * (1 - on), 3.0, 1.0, size=512)

@surface
def corrugated():
    """Ribbed steel sheets with screws and rust. 2 m."""
    y, x = np.mgrid[0:N, 0:N] / N
    p = (x * 12) % 1; rib = smooth(0.08, 0.24, p) * (1 - smooth(0.5, 0.66, p))
    big = noise(121, 1, 8, 1.2); drip = noise(122, 12, 200, 0.9, stretch=(1.0, 0.04)); fine = noise(123, 80, 500, 0.4)
    seam = np.exp(-np.abs(((y * 1) % 1) - 0.5) * 260)
    rust = smooth(1.0, 2.0, drip * 0.7 + big * 0.7 + seam * 1.2)
    col = grey(0.5 * (1 + 0.04 * big + 0.06 * drip + 0.02 * fine) * (0.82 + 0.18 * rib))
    col = mix(col, np.array([.3, .14, .06]) * (1 + 0.2 * fine[..., None]), rust * 0.75)
    sx = np.abs(((x * 6) % 1) - 0.3) / 6; sy = np.abs(((y * 4) % 1) - 0.5) / 4; screw = 1 - smooth(0.0022, 0.0035, np.hypot(sx, sy))
    col = col * (1 - 0.45 * screw[..., None]); col = col * (1 - 0.35 * seam[..., None])
    save('corrugated', col, rib * 0.016 + screw * 0.002 - seam * 0.002 + fine * 0.0001, 0.48 + 0.4 * rust + 0.05 * drip * 0.5, 2.0, 0.5, 0.8, size=512)

@surface
def boards():
    """Painted weatherboards, each a little behind the one above. 2.4 m."""
    y, x = np.mgrid[0:N, 0:N] / N
    row = np.floor(y * 14); p = (y * 14) % 1
    r = rng(131); tone = r.random(20)[row.astype(int)]
    grain = noise(132, 10, 400, 0.8, stretch=(0.04, 1.0)); big = noise(133, 1, 8, 1.2)
    cut = ((x * 1 + r.random(20)[row.astype(int)]) % 1); joint = np.exp(-np.minimum(cut, 1 - cut) * 700)
    lap = smooth(0.94, 1.0, p)
    col = 0.5 * (0.95 + 0.08 * tone) * (1 + 0.025 * grain + 0.05 * big) * (1 - 0.62 * lap) * (1 - 0.45 * joint)
    save('boards', grey(col), p * 0.013 - lap * 0.013 + grain * 0.00018 - joint * 0.002, 0.68 + 0.03 * grain, 2.4, 1.0, 1.0, size=512)

@surface
def shingles():
    """Asphalt shingles in rows. 2 m."""
    y, x = np.mgrid[0:N, 0:N] / N
    rows, cols = 12, 7
    row = np.floor(y * rows); u = x * cols + 0.5 * (row % 2) + 0.17 * (row % 3); k = ((np.floor(u) % cols) + row * 17).astype(int)
    p = (y * rows) % 1; cx = np.minimum(u % 1, 1 - u % 1)
    r = rng(141); tone = r.random(400)[k % 400]
    sand = noise(142, 150, 512, 0.0); big = noise(143, 1, 8, 1.2)
    gap = 1 - smooth(0.012, 0.03, cx); lap = smooth(0.93, 1.0, p)
    col = (0.38 + 0.24 * tone) * (1 + 0.14 * sand + 0.08 * big) * (1 - 0.7 * gap) * (1 - 0.65 * lap)
    save('shingles', grey(col), p * 0.008 - lap * 0.008 + tone * 0.0015 - gap * 0.004 + sand * 0.00025, 0.93 + 0.02 * sand, 2.0, 1.0, size=512)

@surface
def roofing():
    """Flat roof: felt strips under pale gravel. 4 m."""
    d1, t1 = stones(151, 150 ** 2, 0); big = noise(152, 1, 8, 1.2); mid = noise(153, 8, 60, 1)
    x = np.mgrid[0:N, 0:N][1] / N; seam = np.exp(-np.minimum((x * 4) % 1, 1 - (x * 4) % 1) * 90)
    bare = smooth(-0.1, 0.7, big * 0.6 + mid * 0.6)
    col = mix(0.3 + 0.35 * t1 * d1, 0.24 * (1 + 0.1 * mid), bare) * (1 - 0.35 * seam) * (1 + 0.08 * big)
    save('roofing', grey(col), d1 * 0.004 * (1 - bare) + seam * 0.004, 0.93, 4.0, 0.8, size=512)

@surface
def marble():
    """Dark polished stone for shop fronts and lobbies. 2.4 m."""
    on, who, e = panels(2, 3, 0.0008, 0.0012)
    v = noise(161, 1, 40, 1.5); vein = np.exp(-np.abs(v) * 30) * smooth(-0.3, 1, noise(162, 1, 8, 1.2)); fine = noise(163, 60, 500, 0.4)
    col = (0.42 + 0.05 * fine + 0.03 * v + 0.5 * vein) * (0.35 + 0.65 * on)
    save('marble', grey(col), on * 0.002, 0.2 + 0.06 * fine * 0.5 + 0.5 * (1 - on), 2.4, 1.0, size=512)

@surface
def bark():
    """Furrowed bark of an old oak: long plates with deep cracks between them. Once around a trunk, 0.95 m."""
    a = noise(171, 8, 17, .3, stretch=(1, 4.5)) + .22 * noise(176, 20, 90, 1.1, stretch=(1, 2)); b = noise(172, 22, 90, .9, stretch=(1, 1.5)); fine = noise(173, 60, 500, .5, stretch=(1, 2)); big = noise(174, 1, 5, 1.2); moss = noise(175, 2, 60, 1.1)
    plate = smooth(0.05, 1.35, np.abs(a)) ** .8; small = smooth(0.0, 0.35, np.abs(b)); h = plate * (0.72 + 0.28 * small); top = smooth(.55, 1, h)
    col = mix(np.array([.036, .028, .021]), np.array([.205, .175, .142]), h) * (1 + .10 * fine + .12 * big + .10 * b * top)[..., None]
    green = smooth(1.0, 2.2, moss) * top * .55; col = mix(col, np.array([.17, .19, .10]), green)
    save('bark', col, h * .016 + fine * .0006 + b * .0012 * top, .93 + .02 * fine, .95, 1.1, 1.0, size=512)

@surface
def bark_plane():
    """Bark of a plane tree: grey-brown plates that fall off and leave olive and cream patches. 0.95 m."""
    a = noise(181, 2, 60, 1.35, stretch=(1, 1.5)); b = noise(182, 2, 70, 1.3, stretch=(1, 1.4)); fine = noise(183, 50, 500, .5); mid = noise(184, 8, 90, 1); soft = noise(185, 2, 20, 1.3)
    one = smooth(-.10, -.03, a); two = smooth(.55, .62, b); rim = np.exp(-((a + .065) / .05) ** 2) * .5 + np.exp(-((b - .585) / .05) ** 2) * .5
    col = mix(np.array([.46, .425, .31]), np.array([.245, .235, .150]), smooth(-.6, .9, soft)); col = mix(col, np.array([.205, .180, .142]), one); col = mix(col, np.array([.120, .104, .083]), two)
    spots = smooth(1.7, 2.3, noise(186, 12, 60, .8)); col = col * (1 + .05 * fine + .07 * mid - .34 * rim - .3 * spots)[..., None]
    save('bark_plane', col, one * .0022 + two * .0026 + mid * .0003 + fine * .00012, .82 + .08 * one + .02 * fine, .95, 1.0, 1.0, size=512)

if __name__ == '__main__':
    for name in sys.argv[1:] or SURFACES: SURFACES[name]()
