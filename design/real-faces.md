# Real faces

Allowed by Zac on Dec 30, 2026: download the **Human Base Meshes 1.4.1** by the Blender Studio (zip, 49 MB, from blender.org) and rebuild the faces from it if a test head is clearly better than ours. It was: see `artifacts/new-heads-compare.jpg`.

- **What it is:** realistic and stylised bodies and heads by the makers of Blender, public domain (CC0). We use the realistic man and woman, from the shoulders up, and the front teeth of the realistic jaw. The file stays out of the repository (`art/source/`); `art/fetch.py` fetches it again and checks it.
- **One head for everybody** (`art/base.py`): the man and the woman are wired alike, only numbered differently. Their 169,362 points are matched one to one, so a person can be anything between the two. Eyes and mouth are moved to where the game expects them, the inside of the mouth and the eye sockets are cut away.
- **Everybody's own face** (`art/heads.py`): skull, cheekbones, jaw, chin, nose, lips, brows, lids, ears, neck, weight and age are pushes on that head, chosen by the seed of the person. Nobody is the same on both sides.
- **The painted skin follows the face.** Every point knows its place on the shared head and tells the game how far it has moved, so nostrils, lips and lines stay where they belong however wide the nose is.
- **Roots.** The skin takes the colour of the hair where hair grows: scalp, brows, beard. No haircut or beard starts at a hard edge any more, and short beards need no solid shape under them.
- **Moves as before:** one rule in the game blinks, talks and smiles for all of them, measured again on the new lids and lips. The corners of the eyes are closed with soft tissue.
- **What frames a face** was fitted as well: hairline, hats, headband, a real folded shirt collar, straps that lie on the shoulders, a V-neck for waistcoats.
- **Hair that is really drawn.** Checking the beards showed an old mistake: the ribbons of strands of the "Five looks" version faced inwards, so one saw mostly the smooth shape under them. They are turned outwards now (`art/strands.py`), which changed every haircut. Full beards got finer strands of their own.
- **Skin that is not chalk.** Very light skin reflected more than 60 % of the light, real skin about 40 %. The game now tones it down.
