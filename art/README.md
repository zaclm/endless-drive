# Where the models and textures come from

Everything in `public/cars`, `public/people`, `public/props`, `public/trees` and `public/tex` is made by the scripts in this folder. No bought models, no real brands. The cars start from freely licensed models by Daniel Zhabotinsky (CC BY 4.0) and the heads from the Human Base Meshes by the Blender Studio (CC0), see `CREDITS.md`; these scripts fetch and rework them. Everything else is our own from the first point on. The game does not need any of this to run: the finished files are in the repository.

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
| `fetch.py` | downloads the original heads and cars into `art/source` (not part of the repository) and checks them |
| `autos.py [book] [name ...]` | the thirteen cars, from those originals: size, paint, lamps, plates, soft shading, four levels of detail; `book` makes the pages with all their pictures |
| `cars.py` | our own cars of before; their wheels are still used for the sedan and the SUV |
| `cabins.py [look] [name ...]` | the insides of the four cars |
| `people.py [one a b]` | the passers-by; `one` makes single ones, so several can be made side by side |
| `cast.py [id ...]` | the fifty people of the Neighbourhood, from `cast.json` (written by `node scripts/cast.ts`) |
| `figures.py` | bodies, haircuts, hats and clothes: the workshop both of them use |
| `base.py` | the head everybody starts from: joins the man and the woman of the Blender Studio point by point, fits them to the eyes and mouth of the game, takes the teeth along (`art/build/base.npz`) |
| `heads.py` | shapes that head into one person: skull, jaw, nose, lips, lids, ears, weight and age; adds eyeballs, brows and lashes. Eyes and mouth are in the same place on everybody, because one rule in the game moves them all |
| `strands.py` | lays ribbons of strands over a haircut; run alone it draws the sheet with the strands (`tex/hair.webp`) |
| `faces.py` | paints the skin of all faces on one sheet: blood, dark spots, stubble, pores, lines of age (`tex/face.webp`, `tex/face.n.webp`) |
| `props.py [look]` | lamps, traffic lights, benches, hydrants, bins, signs, rocks, cacti |
| `cabinbook.py` | the three pages for the cabins: leather, cloth, and printed switches and small gauges |
| `cockpits.py [name ...]` | the inside of the four cars you can drive (run `cabinbook.py` first); `fit.py` has its tools |
| `trees.py [shapes]` | trees, their bark coordinates and the two leaf sheets (colour, and which way each leaf looks); `shapes` skips the sheets, which take about four minutes. The bark itself is in `textures.py` |
| `rooms.py [from to]` | the rooms behind the windows |
| `textures.py [name ...]` | asphalt, brick, paving, grass and so on |

With `look` a script also takes check pictures. They land in `artifacts/art/shots` (or in the folder in `ART_TMP`).

`sculpt.py` holds the modelling tools, `pack.py` the soft shading baked in Blender and the file format the game reads.
