# Progress

Next: Phase 1 (the car). Work is on the branch `autopilot`.

| Phase | Status |
| --- | --- |
| 0 Project setup | Built and tested; real 60 fps check waits for Zac |
| 1 The car | Not started |
| 2 Endless roads | Not started |
| 3 Radio | Not started |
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

## Key files

- `src/sim/` pure rules with no rendering code (settings, clock, later world, traffic, radio)
- `src/game/` rendering, physics, input: `game.ts` ties it together, `scene.ts` has the renderer and lights
- `src/ui/` HTML overlays: `menu.ts`, `fps.ts`
- `tests/unit/` rule tests, `tests/e2e/` headless Chrome tests, screenshots land in `artifacts/`

## Known issues

- Frame rate has only been seen on a software renderer. See NEEDS_ZAC.md.

## Waiting on Zac

- Game name
- Steering wheel model, if he has one
