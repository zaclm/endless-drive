"""
The fifty people with a story: python art/cast.py [id ...]
How they look comes from src/sim/cast/ by way of art/cast.json (node scripts/cast.ts). Built like the
passers-by, but everyone has their own body, face and clothes, and their colours are painted onto the points.
Finished people are kept in art/build/cast, so a change to one does not mean building all.
"""
import sys, os, json, hashlib, pickle
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from people import *
here = os.path.dirname(os.path.abspath(__file__)); store = os.path.join(here, 'build', 'cast'); os.makedirs(store, exist_ok=True)
SIZES = (8000, 1600, 340)
PLAIN = dict(own=0x808080, coat=0x555555, trousers=0x2c3038, skin=0xc99473, hair=0x2a1d16, shoe=0x1c1815, bag=0x6b4a2e, shirt=0xe6e1d6, eye=0xffffff, lip=0, iris=0x5a3a20, pupil=0x101010, hat=0x2b3340, metal=0xc9a050, lens=0x101010, sole=0xb0aca4, brow=0, trim=0x7a2f2f, tooth=0xe6dccb, mouth=0x2a0d0d, tongue=0x9a4a48, lash=0x0c0a0a)

def colours(ink):
    """The colour of every material, for straight light."""
    c = {**PLAIN, **ink}; c['lip'] = c['skin']; c['brow'] = c['hair']; h = np.array([[c[k] >> s & 255 for s in (16, 8, 0)] for k in STUFF]); return h.astype(np.uint8)
# The tints hair can have, by the same light: grey, sand, brown, chestnut, copper, wine, pink, teal. The same list is in src/game/personModel.ts.
TINTS = np.array([[1., 1, 1], [1.25, .95, .6], [1.45, .88, .42], [1.75, .78, .2], [2.2, .55, .15], [2.3, .4, .75], [1.9, .55, 1.0], [.3, 1.25, 1.55]])
def root_code(rgb):
    """The colour of hair in one number for the skin it grows from: its light in 32 steps, times eight, plus its tint."""
    c = (rgb / 255.) ** 2.2; light = c @ [.3, .59, .11]; return int(np.clip(np.round(np.sqrt(light) * 31), 0, 31)) * 8 + int(np.argmin(np.linalg.norm(TINTS - c / max(light, 1e-4), axis=1)))
def features(p):
    """Noses, lips and lids differ around the world; which of them somebody has follows from where the story says they come from."""
    if p['id'] == 'mei': return dict(lid=.75, tilt=1., nose=.3, lips=.1)
    r = np.random.default_rng(sum(map(ord, p['id'])) * 7); skin = p['ink'].get('skin', PLAIN['skin']); light = ((skin >> 16 & 255) * .3 + (skin >> 8 & 255) * .6 + (skin & 255) * .1) / 255; dark = float(np.clip((.52 - light) / .26, 0, 1)); return dict(nose=.95 * dark + .3 * r.normal(), lips=.85 * dark + .22 * r.normal(), tilt=.35 * r.normal(), lid=float(np.clip(.25 * r.normal(), 0, .5)))
def one(p):
    spec = dict(p['figure']); spec['extra'] = tuple(spec.get('extra', ())); spec.update(features(p)); key = hashlib.sha1((json.dumps([p, SIZES], sort_keys=True) + open(os.path.join(here, 'figures.py'), encoding='utf-8').read() + ''.join(open(os.path.join(here, f), encoding='utf-8').read() for f in ('people.py', 'heads.py', 'strands.py', 'base.py', 'cast.py'))).encode()).hexdigest()[:12]; path = os.path.join(store, f"{p['id']}-{key}.pickle")
    if os.path.exists(path): return pickle.load(open(path, 'rb'))
    ink = colours(p['ink']); denim, cloth = p['wear']; glow = root_code(ink[S['hair']]); parts = made(p['id'], spec, SIZES)
    for q in parts: m = q['attrs']['aPaint'][0][:, 1]; code = np.where(m == S['trousers'], round(denim * 100), np.where(m == S['coat'], cloth, np.where(m == S['skin'], glow, 0))); q['attrs']['aInk'] = (np.concatenate([ink[m], code[:, None]], 1).astype(np.uint8), 4, False)
    for old in os.listdir(store):
        if old.rsplit('-', 1)[0] == p['id']: os.remove(os.path.join(store, old))
    pickle.dump(parts, open(path, 'wb')); return parts

if __name__ == '__main__':
    everyone = json.load(open(os.path.join(here, 'cast.json'), encoding='utf-8')); some = sys.argv[1:]
    done = [one(p) for p in everyone if not some or p['id'] in some]
    if not some: pack.bundle('people/cast.bin', [q for d in done for q in d])
