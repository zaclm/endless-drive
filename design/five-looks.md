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

## Checklist

- [x] A. Car bodies: sedan, hatchback, sports car, taxi, 4x4, SUV, van, truck, and five more models in traffic (saloon, limousine, estate, pickup, coupe). Measured on Zac's laptop, 1080p High: 4.8 to 8.7 ms per picture (before: 5.7 to 9.9)
- [x] B. Interiors: sedan, sports car, taxi, 4x4, each with its own dashboard, seats, wheel, doors, dials and radio. Measured on Zac's laptop, 1080p High: 4.9 to 8.1 ms per picture from the driver's seat, 5.1 to 8.6 ms from behind the car
- [ ] C. Trees and plants
- [ ] D. Faces: better shapes and skin, blinking, moving lips, gestures
- [ ] E. Light: walls and streets give their colour to each other
- [ ] All tests, measurements, notes, installer

Every phase ends with pictures looked at, frame rate measured (60 fps at 1080p on High), notes and a commit.
