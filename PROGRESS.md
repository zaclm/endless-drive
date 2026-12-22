# Progress

Next: Phase 4 (the city), after Zac has gone through NEEDS_ZAC.md. Work is on the branch `autopilot`.

| Phase | Status |
| --- | --- |
| 0 Project setup | Built and tested; real 60 fps check waits for Zac |
| 1 The car | Built and tested by simulation; feel, controller, wheel and sound wait for Zac |
| 2 Endless roads | Built and tested (30 min, 91 km, no gaps); smoothness on the laptop waits for Zac |
| 3 Radio | Built and tested with stand-in stations; live stations, own music folder and mix wait for Zac |
| 4 The city | Not started |
| 5 Time and weather | Not started |
| 6 Traffic | Not started |
| 7 Pedestrians | Not started |
| 8 Highways and countryside | Not started |
| 9 Polish and performance | Not started |
| 10 Godot rebuild | Not started |
| 11 Unreal rebuild (optional) | Not started |

## What exists

- Phase 0: Vite + TypeScript + Three.js project, fixed-step game loop, lit ground plane, settings registry with save and load, pause menu generated from the registry (Esc), FPS counter.
- Phase 1: Rapier car (0 to 100 in about 6 s, top speed about 230 km/h), keyboard, controller and wheel input with remapping, vibration, chase, hood and cockpit cameras with free look, speedometer, generated engine and tyre sound, handbrake, headlights, live tuning panel (T), test pad.
- Phase 2: endless seeded road network (streets, avenues, highways) with junctions, bends, lane paint, zebra crossings; chunk streaming one chunk per step with reused meshes; origin shift every 2 km; random city each launch, code shown and typed in the City menu page.
- Phase 3: radio with 15 starter stations, backup addresses, dead-station skipping, static, favourites, station search and add (Radio Browser), My Music folder stations that join mid-song, display on screen and in the cockpit, volume mix. Keeps playing in the pause menu.

## Key files

- `src/sim/` pure rules with no rendering code (settings, clock, later world, traffic, radio)
- `src/game/` rendering, physics, input: `game.ts` ties it together, `scene.ts` has the renderer and lights
- `src/sim/car/spec.ts` handling numbers, `src/sim/car/drive.ts` gearbox and steering rules, `src/sim/input/bindings.ts` input rules
- `src/sim/world/roads.ts` road rules, `roadMesh.ts` road triangles, `noise.ts` seeded noise; `src/game/roadWorld.ts` loads and reuses chunks
- `src/sim/radio/` station list, tuner rules, on-air schedule, directory rules; `src/game/radio.ts` plays it, `musicFolders.ts` reads folders, `src/ui/radioPage.ts` the menu page
- `src/game/vehicle.ts` physics car, `carModel.ts` its looks, `cameras.ts`, `carAudio.ts`, `input.ts`, `testPad.ts`
- `src/ui/` HTML overlays: `menu.ts`, `fps.ts`
- `tests/unit/` rule tests, `tests/e2e/` headless Chrome tests, screenshots land in `artifacts/`

## Measurements

`npm run measure` at 1080p, no graphics card, so only CPU numbers and counts mean anything.

| After phase | Simulation step | Draw submit (CPU) | Draw calls | Triangles | JS heap |
| --- | --- | --- | --- | --- | --- |
| 1 | under 0.1 ms | 0.5 ms | 71 | 6,408 | 17 MB |
| 2 | under 0.1 ms, worst 7.7 ms in 30 min | 0.7 ms | 111 | 28,290 | 37 to 42 MB, flat over 30 min |
| 3 | under 0.1 ms | 0.6 ms | 112 | 30,464 | 40 MB, flat over 30 min |

## Known issues

- The 15 starter addresses and the live directory search have never been reached from the build machine. Run `npm run radio:check`.
- Internet stations show their genre, not the song, because browsers cannot read it.
- Far lane paint can shimmer a little, because roads have no level of detail yet.
- Highway crossings are flat until phase 8.
- Frame rate has only been seen on a software renderer. See NEEDS_ZAC.md.

## Waiting on Zac

- Game name
- Steering wheel model, if he has one
