# Endless Drive (working title)

A chill driving game: an endless generated city, car radio, no goals, no pressure.

Read PLAN.md (full design and phases) and PROGRESS.md (current state) before doing anything.

## Rules

1. Build one phase per session, only the phase Zac names. Stop when its "Done when" test passes. Never start the next phase on your own.
2. No missions, score, police, damage, fuel or fail states. If a feature adds pressure, leave it out.
3. World generation, traffic and pedestrian rules, and the radio model are plain data and pure functions with no rendering code. They will be ported to Godot.
4. Everything in the world comes from the seed and the chunk coordinates. No unseeded randomness in world generation.
5. Every new feature registers its on/off switch and sliders in the settings registry in the phase that builds it.
6. Budget: 60 fps at 1080p on an RTX 3050 with 16 GB RAM. Use instancing, object reuse and level of detail. Measure before and after each phase.
7. Run the game and test it before reporting. Say what was built, what was tested and what is still weak. Ask Zac to check anything you cannot test, such as controller feel and frame rate on his laptop.
8. At the end of each phase, update PROGRESS.md and commit.
9. Ask Zac before adding libraries, features or phases that are not in PLAN.md.
10. Check current documentation for Three.js, Rapier and the radio station directory before using them.

## Stack (phases 0 to 9)

TypeScript, Vite, Three.js, Rapier. Runs in the browser on Windows.
