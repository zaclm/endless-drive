"""
Fetches the models that our own scripts rework: python art/fetch.py
The cars (art/autos.py) are by Daniel Zhabotinsky (sketchfab.com/DanielZhabotinsky), licence CC BY 4.0, from the
public Objaverse archive. The heads (art/base.py) are the Human Base Meshes 1.4.1 by the Blender Studio, CC0.
They land in art/source and are not part of the repository.
"""
import gzip, hashlib, io, json, os, sys, urllib.request, zipfile

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'source', 'cars')
ROOT = 'https://huggingface.co/datasets/allenai/objaverse/resolve/main/'
# Our name: number of the model, its own title, how the file starts (sha-256).
CARS = {
    'sedan': ('7fd6e15785fa4aa9bfd6e31eb7c97ba6', "Kiri '10", '6a3336e33bbd'), 'hatch': ('122a22d210234596ad23623588d0d166', "Milano '95", 'e86fbeb5c256'),
    'sport': ('3ab977050c334c13b6abb5de078b4957', "Saba V12 '95", '1989c089fd2b'), 'taxi': ('9e8f92a215784f3d8aaaaeab1bef54c4', "Canyon '75 Taxi", '3ded27ed0dd7'),
    'offroad': ('22015d1863d6455aa31cfd738b972c50', "Bokaroo '67", 'cfba7a774202'), 'suv': ('2866efdfa943484391ef8313768e074d', "Urban '10", 'b951f07d92af'),
    'van': ('09d718c9cf72401b8534d265a06a803f', "Shvan '92", 'ac67cf2f6191'), 'truck': ('3be03b6a43aa41898c9ca806b8787052', "LCT 3000 '07", 'a77f386a8223'),
    'saloon': ('5c17c582ef9549798f694b660feea42a', "Kiri '86", '27ca0bb14296'), 'limo': ('8509a7f82665442592627940b7a1cfab', "Riverside '88", 'f2e94b399697'),
    'wagon': ('aa0becb6e854422596cac6b21bf79787', "Fairheaven SW '84", '09205542726d'), 'pickup': ('6c48c94be8974dc7a5932f697c0ba68f', "Conquer '89 Pickup", '5b1a31bb053d'),
    'coupe': ('955edc733c6d44fabc0ad7c246a15896', "Phoenix 455 '71", '4d8f55d0b511'),
}

HEADS = 'https://download.blender.org/demo/asset-bundles/human-base-meshes/human-base-meshes-bundle-v1.4.1.zip', '811f43accbb3'

def heads():
    """Only the one Blender file is taken out of the zip."""
    folder = os.path.join(os.path.dirname(HERE), 'human-base-meshes'); name = 'human_base_meshes_bundle.blend'; path = os.path.join(folder, name); os.makedirs(folder, exist_ok=True)
    if os.path.exists(path): return print('heads are there')
    data = urllib.request.urlopen(HEADS[0]).read(); got = hashlib.sha256(data).hexdigest()[:12]
    if got != HEADS[1]: sys.exit(f'the heads are not the file expected: {got}')
    with zipfile.ZipFile(io.BytesIO(data)) as z: open(path, 'wb').write(z.read(next(n for n in z.namelist() if n.endswith('/' + name))))
    print('heads', got)

if __name__ == '__main__':
    heads()
    os.makedirs(HERE, exist_ok=True); paths = None
    for name, (uid, title, start) in CARS.items():
        path = os.path.join(HERE, name + '.glb')
        if not os.path.exists(path):
            if paths is None: paths = json.loads(gzip.decompress(urllib.request.urlopen(ROOT + 'object-paths.json.gz').read()))
            data = urllib.request.urlopen(ROOT + paths[uid]).read(); open(path, 'wb').write(data)
        got = hashlib.sha256(open(path, 'rb').read()).hexdigest()[:12]
        if got != start: sys.exit(f'{name} ({title}) is not the file expected: {got}')
        print(name, title, got)
