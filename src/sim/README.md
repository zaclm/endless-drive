# sim

Plain data and pure functions. Nothing in this folder may import Three.js, Rapier, or touch the DOM:
it will be ported to Godot. `tests/unit/purity.test.ts` enforces this.

- `core/` settings registry, fixed-step clock, seeded random numbers, small maths helpers
- `world/` world generator: seed + chunk coordinates in, roads out (phase 2)
- `traffic/` traffic and pedestrian rules (phases 6 and 7)
- `radio/` station model (phase 3)
