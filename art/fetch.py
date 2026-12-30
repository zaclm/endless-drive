"""
Fetches the car models that art/autos.py reworks: python art/fetch.py
All by Daniel Zhabotinsky (sketchfab.com/DanielZhabotinsky), licence CC BY 4.0, from the public Objaverse archive.
They land in art/source/cars and are not part of the repository.
"""
import gzip, hashlib, json, os, sys, urllib.request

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

if __name__ == '__main__':
    os.makedirs(HERE, exist_ok=True); paths = None
    for name, (uid, title, start) in CARS.items():
        path = os.path.join(HERE, name + '.glb')
        if not os.path.exists(path):
            if paths is None: paths = json.loads(gzip.decompress(urllib.request.urlopen(ROOT + 'object-paths.json.gz').read()))
            data = urllib.request.urlopen(ROOT + paths[uid]).read(); open(path, 'wb').write(data)
        got = hashlib.sha256(open(path, 'rb').read()).hexdigest()[:12]
        if got != start: sys.exit(f'{name} ({title}) is not the file expected: {got}')
        print(name, title, got)
