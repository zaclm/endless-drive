# Realism: what GTA 6 does, and what is missing here

Studied on Dec 26, 2026: the official screenshots at rockstargames.com/VI/media/screenshots, next to pictures of our game from the same kinds of angles. We learn from the light, the materials and the density. We copy no car, no logo, no person and no place.

Honest limit: GTA 6 is made by thousands of people and uses ray-traced light on consoles that are stronger than an RTX 3050 laptop. A browser engine at 60 fps will not equal it. The goal is the same **recipe**, as far as this card carries it.

## What makes their pictures look real

1. **Light with a direction.** Warm sun, clearly blue shade, long soft shadows across the road. Sunlit walls throw light back into the shade. The sky is really blue, with bright, sharp-edged clouds.
2. **Pale buildings.** White, cream, sand and light concrete; balconies, slabs and sun shades cast small shadows everywhere. Dark glass is the exception.
3. **Plants everywhere.** Palms with single visible fronds, hedges, flower beds, weeds in cracks, trees leaning over walls.
4. **Clutter.** Wooden poles with wires across the street, billboards, flags, bins, cones, parked cars, painted walls, leaves and litter by the kerb, stains, tyre marks, repairs.
5. **Roads** are light grey and bleached, not black. Every metre is a little different.
6. **Cars.** Tight, even gaps; calm, unbroken reflections with a clear horizon line; deep lamps with lenses and reflectors inside; wheels with thick rims, brakes behind them and tyres with a marked side wall; number plates with print; trim in several blacks.
7. **People** have real proportions, faces, hair with strands, and clothes that fall in folds.
8. **Camera.** Slight glow around bright things, a little haze far away, strong but soft contrast, rich colour.

## Where we stood on Dec 26, 2026

| Part | Problem seen in our pictures |
| --- | --- |
| Light | Streets lie in flat grey shade; morning and late afternoon look the same; pale sky |
| Houses | Downtown is navy, purple and black; windows are black holes; flat fronts |
| Plants | A round tree here and there, nothing at ground level |
| Clutter | Empty pavements and clean roads; no wires, no poles, no litter |
| Road | Almost black, the same everywhere |
| Cars | Wobbly reflections, thin rims, empty number plates, flat lamps, simple tyres |
| People | Stiff shapes, faces hardly there, plain clothes |

## Order of work (largest effect first)

- [x] Light, sky and colours
- [x] House colours, balconies, brighter glass
- [x] Plants
- [x] Street clutter: poles and wires, litter, stains, parked cars
- [x] Cars: paint, lamps, wheels, plates, shapes
- [x] People: bodies, faces, clothes
- [x] Measure: 60 fps at 1080p on High stays the rule (it needs about half the card's time it did before, see PROGRESS.md)

## Notes for whoever continues

- Blender 5.3 is at `D:\Program Files\Blender Foundation\Blender 5.3`. The model workshop is `art/.venv` (`art/.venv/Scripts/python art/cars.py ...`), see `art/README.md`.
- Pictures from fixed angles: script `look.ts` in the session's scratch folder, spots `hero`, `street`, `coast`, `shops`, `basin`.

## What was done (Dec 26, 2026)

- **Film drawing** (`temporal.ts`): the world is drawn at 72 percent size, each picture a hair's breadth beside the last, and put together to a full, calm picture. That pays for everything below. Setting: Graphics, "Smooth edges".
- **Light:** real clouds with shaded sides (`clouds.ts`), blue sky, warm sun and blue shade, light from sunlit walls.
- **Streets:** pale buildings with balconies, wires, bicycles, newspaper and post boxes, planters, cafe tables, bins, scaffolds, stains and repairs in the road (`clutter.ts`). Setting: City, clutter.
- **Plants:** leaves as sprays, palms with fronds, hedges and flower beds.
- **Cars:** eight models with tight gaps, lamps with depth, brakes behind the rims, print on plates and tyres.
- **People:** faces, hair in strands, clothes with folds, hands with fingers.

## What still separates us from GTA 6

- Light is estimated, not traced: a red wall does not colour the pavement beside it.
- People have calm faces: no blinking, no lips that move. They walk, sit, turn their heads and lift a hand, nothing finer.
- Trees up close are cards with leaves painted on them.
- Rooms behind windows are pictures.
- Beach sand shows a pattern, and hair has visible edges from half a metre away.

## Sources

rockstargames.com/VI/media/screenshots, and articles about the look of the trailers at tomsguide.com, creativebloq.com, gamingbolt.com, rockstarintel.com, purexbox.com, libertycity.net, redbull.com and fandomwire.com (read on Dec 26, 2026).
