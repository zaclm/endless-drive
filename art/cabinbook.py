"""The last pages of the car book: leather, cloth, and everything printed inside the cars (buttons, small gauges). python art/cabinbook.py"""
import os, json
import numpy as np
from PIL import Image, ImageDraw, ImageFont
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '..', 'public', 'cars', 'book'); LIST = os.path.join(HERE, 'build', 'controls.json')
LEATHER, CLOTH, PRINT = 14, 15, 16
N, MM = 1024, 2.3  # picture points, and points per millimetre of what is printed
F = lambda s, bold=True: ImageFont.truetype('C:/Windows/Fonts/' + ('arialbd.ttf' if bold else 'arial.ttf'), s)

def save(k, colour, slope, rough, metal=None):
    c = np.dstack([np.clip(colour, 0, 255).astype(np.uint8), np.zeros((N, N), np.uint8)]); Image.fromarray(c).save(f'{OUT}/{k:02d}.webp', quality=92, method=6, exact=True)
    g = np.zeros((2 * N, 2 * N), np.uint8); g[:N, :N], g[:N, N:], g[N:, :N], g[N:, N:] = slope[..., 0], slope[..., 1], np.clip(rough, 0, 255), 0 if metal is None else metal; Image.fromarray(g).save(f'{OUT}/{k:02d}.n.webp', quality=90, method=6)
def slope_of(h, k):
    dx, dy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k, (np.roll(h, 1, 0) - np.roll(h, -1, 0)) * k; l = np.sqrt(dx * dx + dy * dy + 1); return np.clip(np.dstack([-dx / l, -dy / l]) * 127 + 128, 0, 255).astype(np.uint8)

def leather():
    from scipy.spatial import cKDTree; from scipy.ndimage import gaussian_filter
    rng = np.random.default_rng(5); n = 62; g = (np.stack(np.meshgrid(np.arange(n), np.arange(n)), -1).reshape(-1, 2) + rng.uniform(.08, .92, (n * n, 2))) / n; tree = cKDTree(g % 1, boxsize=1); y, x = np.mgrid[:N, :N] / N; warp = lambda s: gaussian_filter(rng.standard_normal((N, N)), s, mode='wrap'); w1, w2 = warp(14), warp(14); q = np.stack([x + w1 / w1.std() * .0022, y + w2 / w2.std() * .0022], -1) % 1
    d, _ = tree.query(q.reshape(-1, 2), k=2); f = ((d[:, 1] - d[:, 0]) * n).reshape(N, N); h = 1 - np.exp(-(f / .2) ** 1.4); h = gaussian_filter(h, 1., mode='wrap'); b = warp(30); b /= b.std(); fine = warp(1.2); fine /= fine.std()
    c = 214 + 30 * h + b * 3; save(LEATHER, np.dstack([c] * 3), slope_of(h * 1.0 + fine * .02, 3.2), 128 + (1 - h) * 40 + b * 5)
def cloth():
    n = 32; y, x = np.mgrid[:N, :N] / N * n; i, j = np.floor(x), np.floor(y); fx, fy = x - i - .5, y - j - .5; over = (i + j) % 2 == 0; round_ = lambda t: np.sqrt(np.clip(1 - (t / .5) ** 2, 0, 1)); warp = round_(fx) * (.55 + .45 * np.cos(fy * np.pi)); weft = round_(fy) * (.55 + .45 * np.cos(fx * np.pi)); a = np.where(over, warp, weft * .75); b = np.where(over, weft * .55, warp * .55); h = np.maximum(a, b)
    rng = np.random.default_rng(3); fibre = rng.uniform(-1, 1, (N, N)); h = h + .06 * fibre * np.where(over, 1, .8); c = 150 + 95 * np.clip(h, 0, 1); save(CLOTH, np.dstack([c] * 3), slope_of(h, 2.2), 215 + 20 * (1 - h))

# Printed things -----------------------------------------------------------------------------------------------------------
W, DIM, RED, BLUE, AMB = (236, 240, 244), (120, 128, 136), (232, 60, 44), (70, 150, 235), (255, 170, 60)
class Things:
    def __init__(self): self.im = Image.new('RGB', (N, N), (8, 8, 9)); self.rough = np.full((N, N), 70, np.uint8); self.x = self.y = self.row = 2; self.at = {}
    def add(self, name, w, h, draw, paper=(8, 8, 9), rough=60):
        pw, ph = round(w * MM), round(h * MM)
        if self.x + pw + 2 > N: self.x = 2; self.y += self.row + 3; self.row = 0
        assert self.y + ph < N, name
        S = 3; t = Image.new('RGB', (pw * S, ph * S), paper); draw(ImageDraw.Draw(t), pw * S, ph * S, MM * S); self.im.paste(t.resize((pw, ph), Image.LANCZOS), (self.x, self.y)); self.rough[self.y:self.y + ph, self.x:self.x + pw] = rough
        self.at[name] = [self.x / N, 1 - (self.y + ph) / N, pw / N, ph / N]; self.x += pw + 3; self.row = max(self.row, ph)
def mid(d, x, y, s, size, fill=W, bold=True): d.text((x, y), s, font=F(max(6, int(size)), bold), fill=fill, anchor='mm')
def arrow(d, x, y, r, way, fill=W): a = {'l': 180, 'r': 0, 'u': 270, 'd': 90}[way]; q = np.radians([a, a + 130, a - 130]); d.polygon([(x + np.cos(t) * r, y + np.sin(t) * r) for t in q], fill=fill)
def fan(d, x, y, r, fill=W):
    for k in range(4): a = 90 * k; d.pieslice((x - r, y - r, x + r, y + r), a, a + 52, fill=fill)
    d.ellipse((x - r * .28, y - r * .28, x + r * .28, y + r * .28), fill=(8, 8, 9))
def small_gauge(label, lo, hi, at, red=None, unit='', paper=(10, 10, 11), ink=W):
    def draw(d, w, h, u):
        c, r = w / 2, w / 2 * .96; d.ellipse((c - r, c - r, c + r, c + r), fill=paper, outline=(70, 72, 74), width=int(u * .5))
        for k in range(21):
            a = np.radians(150 + 240 * k / 20); big = k % 5 == 0; col = RED if red and k / 20 >= red else ink; r0 = r * (.72 if big else .8); d.line((c + np.cos(a) * r0, c + np.sin(a) * r0, c + np.cos(a) * r * .9, c + np.sin(a) * r * .9), fill=col, width=int(u * (.9 if big else .45)))
        mid(d, c, c + r * .42, label, u * 4.6, ink); mid(d, c - r * .52, c + r * .62, lo, u * 3.6, ink); mid(d, c + r * .52, c + r * .62, hi, u * 3.6, ink); mid(d, c, c - r * .38, unit, u * 3, DIM)
        a = np.radians(150 + 240 * at); d.line((c - np.cos(a) * r * .16, c - np.sin(a) * r * .16, c + np.cos(a) * r * .76, c + np.sin(a) * r * .76), fill=(245, 96, 40), width=int(u * 1.)); d.ellipse((c - u * 2.6, c - u * 2.6, c + u * 2.6, c + u * 2.6), fill=(28, 28, 30))
    return draw
def clock(d, w, h, u):
    c, r = w / 2, w / 2 * .96; d.ellipse((c - r, c - r, c + r, c + r), fill=(238, 232, 214))
    for k in range(12): a = np.radians(30 * k); r0 = r * (.72 if k % 3 == 0 else .8); d.line((c + np.cos(a) * r0, c + np.sin(a) * r0, c + np.cos(a) * r * .92, c + np.sin(a) * r * .92), fill=(30, 28, 26), width=int(u * (1. if k % 3 == 0 else .5)))
    for a, l, t in ((-150, .5, 1.3), (-48, .76, .9)): a = np.radians(a); d.line((c, c, c + np.cos(a) * r * l, c + np.sin(a) * r * l), fill=(24, 22, 20), width=int(u * t))
    mid(d, c, c + r * .4, 'QUARTZ', u * 2.8, (90, 80, 66))

def printed():
    T = Things()
    def climate(d, w, h, u):
        m = h / 2; mid(d, w * .085, m, '21.0°', u * 9); mid(d, w * .915, m, '21.0°', u * 9)
        for x, s in ((.2, 'AUTO'), (.80, 'A/C')): mid(d, w * x, m, s, u * 5.4)
        fan(d, w * .5, m, u * 5.2); arrow(d, w * .435, m, u * 2.6, 'l', DIM); arrow(d, w * .565, m, u * 2.6, 'r', DIM); mid(d, w * .33, m, 'SYNC', u * 4.6, DIM); mid(d, w * .67, m, 'MAX', u * 4.6, DIM)
        d.rectangle((w * .175, h * .86, w * .225, h * .9), fill=AMB)
        for x in (.15, .26, .4, .6, .74, .85): d.line((w * x, h * .22, w * x, h * .78), fill=(44, 46, 50), width=int(u * .4))
    T.add('climate', 240, 32, climate, rough=22)
    def pod(items):
        def draw(d, w, h, u):
            for x, y, s in items:
                X, Y = w * x, h * y
                if s in ('l', 'r', 'u', 'd'): arrow(d, X, Y, u * 2.4, s)
                elif s == 'o': d.ellipse((X - u * 4, Y - u * 4, X + u * 4, Y + u * 4), outline=(90, 94, 98), width=int(u * .6)); mid(d, X, Y, 'OK', u * 3.4)
                else: mid(d, X, Y, s, u * (6 if len(s) == 1 else 3.6))
        return draw
    T.add('podL', 46, 40, pod([(.5, .5, 'o'), (.5, .2, 'u'), (.5, .8, 'd'), (.22, .5, 'l'), (.78, .5, 'r'), (.14, .14, 'VOL'), (.86, .14, '+'), (.86, .86, '-'), (.14, .86, 'MUTE')]), (13, 13, 14), 95)
    T.add('podR', 46, 40, pod([(.5, .22, 'SET +'), (.5, .5, 'CRUISE'), (.5, .78, 'RES -'), (.12, .2, 'l'), (.88, .2, 'r'), (.12, .8, 'VOICE'[:3]), (.88, .8, 'TEL')]), (13, 13, 14), 95)
    def windows(d, w, h, u):
        for x in (.27, .73):
            for y in (.3, .72): d.rounded_rectangle((w * x - u * 9, h * y - u * 9, w * x + u * 9, h * y + u * 9), u * 2, outline=(46, 48, 50), width=int(u * .5)); d.rectangle((w * x - u * 4, h * y - u * 3, w * x + u * 4, h * y + u * 2), outline=W, width=int(u * .6)); arrow(d, w * x, h * y + u * 5.5, u * 1.5, 'd')
    T.add('windows', 60, 62, windows, (12, 12, 13), 90)
    def start(d, w, h, u): c = w / 2; d.ellipse((u, u, w - u, h - u), fill=(16, 16, 18), outline=(150, 154, 158), width=int(u * .7)); mid(d, c, h * .3, 'ENGINE', u * 3.2, DIM); mid(d, c, h * .5, 'START', u * 5); mid(d, c, h * .7, 'STOP', u * 4.4, AMB)
    T.add('start', 30, 30, start, rough=50)
    def gears(d, w, h, u):
        for k, s in enumerate('PRND'): mid(d, w / 2, h * (.14 + .24 * k), s, u * 6, AMB if s == 'D' else W)
    T.add('gears', 12, 44, gears, rough=24)
    def road(d, w, h, u):
        c, r = w / 2, w / 2 * .94; d.ellipse((c - r, c - r, c + r, c + r), fill=(186, 190, 194)); r *= .9; d.ellipse((c - r, c - r, c + r, c + r), fill=(18, 22, 28)); r *= .92; d.pieslice((c - r * .5, c - r * .62, c + r * .5, c + r * .38), 180, 360, fill=(214, 218, 222)); d.rectangle((c - r * .86, c - r * .1, c + r * .86, c - r * .03), fill=(214, 218, 222)); d.polygon([(c - r * .1, c + r * .03), (c + r * .1, c + r * .03), (c + r * .46, c + r * .8), (c - r * .46, c + r * .8)], fill=(214, 218, 222)); d.polygon([(c - r * .015, c + r * .12), (c + r * .015, c + r * .12), (c + r * .05, c + r * .7), (c - r * .05, c + r * .7)], fill=(18, 22, 28))
    T.add('badge', 46, 46, road, rough=40)
    def dots(d, w, h, u):
        c = w / 2; q = u * 3.1
        for i in range(-24, 25):
            for j in range(-28, 29):
                x, y = c + (i + .5 * (j % 2)) * q, c + j * q * .866
                if np.hypot(x - c, y - c) < c * .95: d.ellipse((x - u * .95, y - u * .95, x + u * .95, y + u * .95), fill=(2, 2, 2))
    T.add('speaker', 120, 120, dots, (34, 34, 36), 130)
    def gate(d, w, h, u):
        d.rounded_rectangle((0, 0, w, h), u * 5, fill=(196, 198, 200)); X, t = (.22, .5, .78), u * 3.6
        for x in X: d.rounded_rectangle((w * x - t, h * .16, w * x + t, h * .84), t, fill=(8, 8, 8))
        d.rectangle((w * X[0], h * .5 - t, w * X[2], h * .5 + t), fill=(8, 8, 8))
        for x, y, s in ((X[0], .07, '1'), (X[0], .93, '2'), (X[1], .07, '3'), (X[1], .93, '4'), (X[2], .07, '5'), (X[2], .93, 'R')): mid(d, w * x, h * y, s, u * 7, (30, 30, 32))
        for x in (.06, .94):
            for y in (.06, .94): d.ellipse((w * x - u * 2, h * y - u * 2, w * x + u * 2, h * y + u * 2), fill=(90, 92, 94))
    T.add('gate', 78, 88, gate, rough=80)
    for n, a in dict(oil=('OIL', '0', '8', .55, None, 'bar'), water=('WATER', '50', '130', .48, .82, '°C'), fuel=('FUEL', 'E', 'F', .7, None, ''), amps=('AMP', '-', '+', .52, None, '')).items(): T.add(n, 48, 48, small_gauge(*a), (12, 12, 13), 50)
    T.add('clock', 48, 48, clock, (12, 12, 13), 60)
    for n, a in dict(fuelOld=('FUEL', 'E', 'F', .62), tempOld=('TEMP', 'C', 'H', .45), oilOld=('OIL', '0', '80', .5), ampOld=('AMPS', '-', '+', .52)).items(): T.add(n, 48, 48, small_gauge(*a, paper=(24, 26, 26), ink=(226, 222, 196)), (12, 12, 13), 60)
    def heater(d, w, h, u):
        for k, (a, b) in enumerate((('OFF', 'FAN HI'), ('COOL', 'WARM'), ('VENT', 'DEFROST'))):
            y = h * (.2 + .3 * k); d.rounded_rectangle((w * .24, y - u * 1.4, w * .76, y + u * 1.4), u * 1.4, fill=(2, 2, 2)); mid(d, w * .115, y, a, u * 4.4, (226, 222, 196)); mid(d, w * .885, y, b, u * 4.4, (226, 222, 196)); x = w * (.42 + .11 * k); d.rounded_rectangle((x - u * 3, y - u * 4, x + u * 3, y + u * 4), u, fill=(196, 198, 196))
            if k == 1: d.line((w * .27, y - u * 3.2, w * .73, y - u * 3.2), fill=(150, 60, 50), width=int(u * .8))
    T.add('heater', 120, 44, heater, (20, 21, 22), 70)
    def meter(d, w, h, u):
        d.rounded_rectangle((u * 3, u * 3, w - u * 3, h * .56), u * 2, fill=(20, 4, 3)); d.text((w * .93, h * .3), '4.20', font=F(int(u * 21)), fill=(255, 66, 36), anchor='rm'); mid(d, w * .2, h * .2, 'FARE', u * 5, (255, 120, 90)); mid(d, w * .2, h * .4, '$', u * 9, (255, 66, 36))
        for k, s in enumerate(('TIME', 'HIRED', 'EXTRAS')): x = w * (.2 + .3 * k); d.rounded_rectangle((x - u * 13, h * .68, x + u * 13, h * .9), u * 2, fill=(222, 216, 196) if k != 1 else (214, 70, 40)); mid(d, x, h * .79, s, u * 4.6, (30, 28, 26))
    T.add('meter', 110, 62, meter, (26, 27, 28), 70)
    def switches(d, w, h, u):
        for k, s in enumerate(('LIGHTS', 'FOG', 'WIPER', 'HEAT', 'HORN')): x = w * (.1 + .2 * k); mid(d, x, h * .5, s, u * 3.6)
    T.add('labels', 150, 8, switches, (14, 14, 15), 110)
    def script(d, w, h, u): d.text((w / 2, h / 2), 'Solana', font=ImageFont.truetype('C:/Windows/Fonts/segoescb.ttf', int(u * 21)), fill=(214, 218, 220), anchor='mm')
    T.add('script', 96, 30, script, (12, 12, 13), 60)
    def tuner(d, w, h, u):
        d.rectangle((0, 0, w, h), fill=(16, 18, 18)); d.rounded_rectangle((w * .02, h * .1, w * .98, h * .9), u, fill=(30, 44, 40))
        for k, s in enumerate(('54', '60', '70', '80', '100', '130', '160')): mid(d, w * (.08 + .14 * k), h * .36, s, u * 4.6, (226, 232, 200))
        for k in range(45): x = w * (.05 + .9 * k / 44); d.line((x, h * .62, x, h * (.8 if k % 5 == 0 else .72)), fill=(200, 206, 180), width=int(u * .4))
        d.rectangle((w * .61, h * .14, w * .617, h * .86), fill=(240, 80, 40))
    T.add('tuner', 120, 18, tuner, rough=30)
    def wheel_text(d, w, h, u): mid(d, w / 2, h / 2, 'MARLOW', u * 6)
    T.add('marlow', 44, 9, wheel_text, (12, 12, 13), 70)
    def toggles(d, w, h, u):
        for k, s in enumerate(('FUEL', 'PUMP', 'FAN', 'AUX', 'TC')): mid(d, w * (.1 + .2 * k), h * .5, s, u * 4)
    T.add('toggles', 150, 8, toggles, (10, 10, 10), 90)
    save(PRINT, np.asarray(T.im), np.full((N, N, 2), 128, np.uint8), T.rough); os.makedirs(os.path.dirname(LIST), exist_ok=True); json.dump(T.at, open(LIST, 'w')); print('printed', len(T.at), 'used', T.y + T.row, 'of', N); return T
def art(name): return tuple(json.load(open(LIST))[name]), PRINT
if __name__ == '__main__':
    import sys; from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(3) as p: r = [p.submit(f) for f in (leather, cloth, printed)]; [q.result() for q in r]
    S = os.environ.get('SHEET')
    if S: a = [Image.open(f'{OUT}/{k}.webp').convert('RGB') for k in (14, 15, 16)]; w = Image.new('RGB', (2048, 1024)); w.paste(a[2], (0, 0)); w.paste(a[0].crop((0, 0, 512, 512)).resize((1024, 512)).crop((0, 0, 512, 512)), (1024, 0)); w.paste(Image.open(f'{OUT}/14.n.webp').crop((0, 0, 512, 512)).convert('RGB'), (1536, 0)); w.paste(a[1].crop((0, 0, 256, 256)).resize((512, 512)), (1024, 512)); w.save(S)
