# Five looks: cars outside, cars inside, trees, faces, light

Asked for by Zac on Dec 30, 2026: "better trees and better faces, better light, edit the inside of the car, or find a model online and re-model it so it looks realistic like a real car, do it to all cars inside and out, but give each one its own phase, time and attention, and run on autopilot, don't stop until you finish all of them."

Order: A car bodies, B car interiors, C trees and plants, D faces, E light, then all tests, notes, installer. One commit per phase on `autopilot`, never merged into `main` without Zac's word.

## Decisions

- **Downloaded models are allowed now, for cars** (Zac's words above). Before, everything was made by our own scripts. Rules that stay: free licence that allows changes, maker named in the credits, no real brand, no real logo.
- **Maker:** Daniel Zhabotinsky (Sketchfab), licence CC BY 4.0. Realistic cars with invented names ("Kiri", "Shvan", "Canyon"). Fetched from the public Objaverse archive on Hugging Face with `art/fetch.py`; the originals stay out of the repository (`art/source/`, ignored by git).
- **Our rework** (`art/autos.py`): measured to fit our driving data, our paint, glass, lamps that light up, number plates, smoother wheels, soft shading, three simpler versions for the distance.
- **Interiors:** the shell, seats and door panels of these models have the right proportions, but dashboards are too coarse for the driver's seat. Those are built new and in detail, a different one for each car.

## The four interiors

| Car | Idea | What is in it |
| --- | --- | --- |
| Sedan | a calm modern car | one long glass screen with dials and radio, a slot of air from door to door, wood with a line of light that glows at night, climate panel, brown leather with holes and seams, console with cups and drive selector |
| Sports car | low, dark, red | hooded round dials, a leaning carbon middle with three small gauges, toggles and an open metal gate, bucket seats, drilled metal wheel, red pull straps |
| Taxi | the seventies | padded brown vinyl, wood, chrome horn ring, bench with pleats, gear lever on the column, taximeter, clock knob, dice on the mirror |
| 4x4 | a farm car of 1967 | flat dashboard in the paint of the car, screws, grab bar, long floor levers, chrome switches, sand and saddle brown |

How it works: `art/fit.py` has the tools (plates, vents, knobs, seams, pipes), `art/cabinbook.py` paints leather, cloth and printed switches on three pages of the car book, `art/cockpits.py` builds the cars. The same file tells the game where eye, wheel, dials, radio and windscreen are, so a dashboard and its dials can never drift apart. Shiny things in the cabin mirror the street only where a window lets it in.

## The trees

- **They grow.** Branches reach for free space in the crown, thicken towards the trunk by the rule real trees follow, and carry leaves at their ends (`art/trees.py`). No downloads: all our own.
- **Three street trees instead of one:** plane, oak and honey locust. Each neighbourhood has its own, with a few others between them. Poplars, firs, palms and bushes are new as well.
- **Real leaves:** lobed plane leaves, oak leaves, feathered locust leaves, each with veins, laid along twigs and photographed in Blender. A second sheet knows which way each leaf looks, so light plays over the crown.
- **Bark is a surface:** furrowed for oaks, peeling in cream and olive patches for planes.
- **Light in the crown:** how much sky reaches a leaf is worked out from how densely the leaves around it stand; leaves seen from their dark side glow yellow-green.
- **Four versions by distance:** all branches up to 44 m, then two simpler crowns, from 180 m on a portrait of the same tree, lit by the same sun.

## The faces

- **Heads are sculpted, not posed dolls** (`art/heads.py`): forehead, cheekbones, jaw, lids that lie on a real eyeball, wings of the nose, lips with a line between them, ears with their folds. Age, weight, nose, lips and lids differ from person to person; for the fifty neighbours they follow from where the story says they come from.
- **One rule moves every face.** Eyes and mouths are in the same place on all heads, so the graphics card can make them blink, look around, talk, smile and lift their brows without a skeleton. Whoever speaks moves the lips in syllables, with short breaks; behind them are teeth and a tongue.
- **Skin** has blood under it (cheeks, nose, ears), pores, stubble and, with the years, lines. All faces share one painted sheet; the colours stay each person's own.
- **Eyes** are painted by the graphics card: fibres in the iris, a dark edge, fine veins, the shadow of the upper lid.
- **Hair** is a dark shape with 300 to 700 ribbons of strands combed over it. Hats fit the skull below them.
- **Three versions by distance:** everything up to 15 m, then a closed head without strands, then a few strokes.
- Made by our own scripts. If a face should look like a photo, a free human base model would be the next step; that needs a download and Zac's word.

## The light

- **Walls light the street, the street lights the walls** (`src/game/bounceLight.ts`). A net of 160 by 160 probes, four metres apart and at two heights, looks around in the picture of the town from above, finds the nearest walls and works out how much of them the sun reaches. A red brick front in the sun now warms the pavement across from it. The result of one round feeds the next, so light bounces several times.
- **It costs next to nothing:** the probes look one way per picture, 0.2 ms. A place keeps its light when you drive on (a test checks it), and in open country there are no walls, so nothing changes there.
- **Shop windows light the pavement at night** (`src/sim/world/shopLight.ts`, plain rules from the seed): warm white, amber or neutral, one window in eight stays dark. Cars, trees and wet roads catch it.
- **The sun is stronger and the shade less grey**, since the light in the shade now comes from somewhere. Mornings and late afternoons are warmer. Street lamps make clearer pools, the night between them is darker and less purple.
- **Switch:** "Light from walls and streets" in the graphics settings, 0 to 200 %. The Low preset does without.

## Checklist

- [x] A. Car bodies: sedan, hatchback, sports car, taxi, 4x4, SUV, van, truck, and five more models in traffic (saloon, limousine, estate, pickup, coupe). Measured on Zac's laptop, 1080p High: 4.8 to 8.7 ms per picture (before: 5.7 to 9.9)
- [x] B. Interiors: sedan, sports car, taxi, 4x4, each with its own dashboard, seats, wheel, doors, dials and radio. Measured on Zac's laptop, 1080p High: 4.9 to 8.1 ms per picture from the driver's seat, 5.1 to 8.6 ms from behind the car
- [x] C. Trees and plants: seven new kinds with real leaves, bark and shade. Measured on Zac's laptop, 1080p High: 5.1 to 8.6 ms per picture, the same as before them
- [x] D. Faces: sculpted heads, skin, eyes, strands of hair; blinking, looking around, talking, smiling. Measured on Zac's laptop, 1080p High: twelve neighbours right in front of the camera cost 1.9 ms, 8.2 to 8.6 ms for the whole picture
- [x] E. Light: walls and streets give their colour to each other, shop windows light the pavement. Measured on Zac's laptop, 1080p High: 5.1 to 8.9 ms per picture, 0.2 ms of it for the new light
- [x] All tests, measurements, notes, installer: 110 rule tests and all 44 browser and program tests pass, installed on Zac's laptop on Dec 30, 2026

Every phase ends with pictures looked at, frame rate measured (60 fps at 1080p on High), notes and a commit.
