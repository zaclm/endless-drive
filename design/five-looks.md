# Five looks: cars outside, cars inside, trees, faces, light

Asked for by Zac on Dec 30, 2026: "better trees and better faces, better light, edit the inside of the car, or find a model online and re-model it so it looks realistic like a real car, do it to all cars inside and out, but give each one its own phase, time and attention, and run on autopilot, don't stop until you finish all of them."

Order: A car bodies, B car interiors, C trees and plants, D faces, E light, then all tests, notes, installer. One commit per phase on `autopilot`, never merged into `main` without Zac's word.

## Decisions

- **Downloaded models are allowed now, for cars** (Zac's words above). Before, everything was made by our own scripts. Rules that stay: free licence that allows changes, maker named in the credits, no real brand, no real logo.
- **Maker:** Daniel Zhabotinsky (Sketchfab), licence CC BY 4.0. Realistic cars with invented names ("Kiri", "Shvan", "Canyon"). Fetched from the public Objaverse archive on Hugging Face with `art/fetch.py`; the originals stay out of the repository (`art/source/`, ignored by git).
- **Our rework** (`art/autos.py`): measured to fit our driving data, our paint, glass, lamps that light up, number plates, smoother wheels, soft shading, three simpler versions for the distance.
- **Interiors:** the shell, seats and door panels of these models have the right proportions, but dashboards are too coarse for the driver's seat. Those are built new and in detail, a different one for each car.

## Checklist

- [x] A. Car bodies: sedan, hatchback, sports car, taxi, 4x4, SUV, van, truck, and five more models in traffic (saloon, limousine, estate, pickup, coupe). Measured on Zac's laptop, 1080p High: 4.8 to 8.7 ms per picture (before: 5.7 to 9.9)
- [ ] B. Interiors: sedan, sports car, taxi, 4x4
- [ ] C. Trees and plants
- [ ] D. Faces: better shapes and skin, blinking, moving lips, gestures
- [ ] E. Light: walls and streets give their colour to each other
- [ ] All tests, measurements, notes, installer

Every phase ends with pictures looked at, frame rate measured (60 fps at 1080p on High), notes and a commit.
