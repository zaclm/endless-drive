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

- [ ] Light, sky and colours
- [ ] House colours, balconies, brighter glass
- [ ] Plants
- [ ] Street clutter: poles and wires, litter, stains, parked cars
- [ ] Cars: paint, lamps, wheels, plates, shapes
- [ ] People: bodies, faces, clothes
- [ ] Measure: 60 fps at 1080p on High stays the rule

## Notes for whoever continues

- Blender 5.3 is at `D:\Program Files\Blender Foundation\Blender 5.3`. The model workshop is `art/.venv` (`art/.venv/Scripts/python art/cars.py ...`), see `art/README.md`.
- Pictures from fixed angles: script `look.ts` in the session's scratch folder, spots `hero`, `street`, `coast`, `shops`, `basin`.
