# Where the models and textures come from

Everything in `public/cars`, `public/people`, `public/props`, `public/trees` and `public/tex` is made by the scripts in this folder. No bought or downloaded models, no real brands. The game does not need any of this to run: the finished files are in the repository.

You only need this folder to change a model. Once:

```bash
python -m venv art/.venv
```

```bash
art/.venv/bin/pip install bpy numpy scipy pillow
```

`bpy` is Blender as a Python package, so Blender itself does not have to be installed.

| Script | Makes |
| --- | --- |
| `cars.py [look] [name ...]` | the four cars to drive and the cars in traffic, each in three levels of detail |
| `cabins.py [look] [name ...]` | the insides of the four cars |
| `people.py [look]` | the passers-by |
| `cast.py [id ...]` | the fifty people of the Neighbourhood, from `cast.json` (written by `node scripts/cast.ts`) |
| `figures.py` | bodies, faces, hair and clothes: the workshop both of them use |
| `props.py [look]` | lamps, traffic lights, benches, hydrants, bins, signs, rocks, cacti |
| `trees.py` | trees and the leaf sheet |
| `rooms.py [from to]` | the rooms behind the windows |
| `textures.py [name ...]` | asphalt, brick, paving, grass and so on |

With `look` a script also takes check pictures. They land in `artifacts/art/shots` (or in the folder in `ART_TMP`).

`sculpt.py` holds the modelling tools, `pack.py` the soft shading baked in Blender and the file format the game reads.
