# Decisions made while Zac was away

Simplest option that fits PLAN.md, newest phase last. Change any of them.

## Phase 0

- **No test library.** Unit tests use Node's built-in test runner, which runs TypeScript directly (Node 22.18 or newer). Rule 9 says not to add libraries without asking.
- **Browser tests use a globally installed Playwright**, not a project dependency. The game never needs it.
- **Type packages** (`@types/three`, `@types/node`) were added for the type checker only. They are not in the game.
- **Settings are stored in the browser's local storage** as one JSON value. Values saved by a feature that is missing are kept, not wiped.
- **Fixed 60 steps per second simulation** with smooth drawing in between, so handling is the same at any frame rate.

## Phase 1

- **Physics:** Rapier's own raycast vehicle for wheels and suspension. The gearbox, engine, brakes and steering rules are separate plain functions in `src/sim/car/`, so they port to Godot.
- **Steering limit falls with speed.** Full key or full stick asks for about as much turn as the tyres can give, so 180 km/h stays calm. A steering wheel instead maps straight to wheel angle, up to the same limit.
- **Horn, indicators and cruise control are left out.** The Driving section mentions them, but phase 1's build list does not. Cruise control is in phase 9.
- **Free look** (hold the mouse, or right stick) is included, because the Decisions table lists it with the cameras.
- **Headlights are on by default** but barely show, because it is always daytime until phase 5.
- **Sound is generated in code**, no sound files needed.
- **Tuning is saved** and has "Copy my changes", so you can paste numbers you like into a chat.
- **Wheel defaults are a guess** (common Logitech layout). Every axis can be rebound, and pedals on a separate USB plug work.

## Phase 2

- **One endless street grid, gently bent.** Roads are unbroken lines across the whole world and chunks only cut pieces out, so they always meet at borders. Curves have a radius of 250 m or more, fine at 180 km/h.
- **Missing streets make T-junctions and bigger blocks.** The rule removes at most one street from any junction, so dead ends and cut-off areas cannot happen.
- **Highways only meet avenues**, on flat crossings with stop lines. Ramps, bridges and exits need height, which is phase 8. A highway comes about every 2.2 to 2.4 km.
- **City codes** are six letters and numbers, but any word works. The code is in the pause menu under City, and `?seed=WORD` in the address also works.
- **The test pad is kept** at `?map=pad` for tuning the car.
- **Off-road is flat grass** with the same grip. Pavements, kerbs and buildings are phase 4.
- **Settings:** draw distance (Graphics) now also controls how far roads load. Roads themselves have no off switch.
