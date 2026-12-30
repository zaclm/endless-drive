# Progress

Phases 0 to 9 are built: version 1 of the browser game is complete. Work is on the branch `autopilot`.

Next: Zac looks at the new picture and at the Neighbourhood (NEEDS_ZAC.md, first list of Dec 26, 2026). Phase 10 (Godot) starts only after Zac says the game is fun to drive for an hour (PLAN.md, Stage B). What Zac asked for in their own words, and how far it is: `design/README.md`.

| Phase | Status |
| --- | --- |
| 0 Project setup | Built and tested; real 60 fps check waits for Zac |
| 1 The car | Built and tested by simulation; feel, controller, wheel and sound wait for Zac |
| 2 Endless roads | Built and tested (30 min, 91 km, no gaps); smoothness on the laptop waits for Zac |
| 3 Radio | Built and tested with stand-in stations; live stations, own music folder and mix wait for Zac |
| 4 The city | Built and tested; 60 fps in downtown on the laptop waits for Zac |
| 5 Time and weather | Built and tested; looks, sound and frame rate in heavy rain wait for Zac |
| 6 Traffic | Built and tested; feel and frame rate at rush hour wait for Zac |
| 7 Pedestrians | Built and tested; looks and frame rate wait for Zac |
| 8 Highways and countryside | Built and tested; looks and frame rate wait for Zac |
| 9 Polish and performance | Built and tested (two simulated hours, memory and speed flat); real frame rate, car feel and sounds wait for Zac |
| New look (asked for by Zac after phase 9) | Built and tested on a software renderer; High and Ultra on the RTX 3050 wait for Zac |
| Closer to real (asked for by Zac) | Built, tested and measured on Zac's laptop; his eyes decide what comes next |
| The Neighbourhood, a mode with fifty people (asked for by Zac) | Built and tested; whether the texts and people feel right waits for Zac |
| Windows program (the optional wrapper of phase 9, asked for by Zac) | Built and tested in a Windows environment on Linux (Wine); start on a real Windows laptop waits for Zac |
| Five looks: car bodies, car interiors, trees, faces, light (asked for by Zac) | All five built, tested and measured |
| Real faces, from the free heads of the Blender Studio (allowed by Zac) | Built, tested and measured; whether they look right waits for Zac |
| 10 Godot rebuild | Not started |
| 11 Unreal rebuild (optional) | Not started |

## What exists

- Real faces (Dec 30, 2026, see `design/real-faces.md`): all fifty neighbours and the twelve passers-by have new heads, made from one realistic man and woman (Blender Studio, public domain) by `art/base.py` and `art/heads.py`. Everybody has a face of their own; painted skin, hair roots, beards, lids and lips follow it. Hats, headbands, shirt collars and straps were fitted to the new heads.
- Five looks (Dec 30, 2026, see `design/five-looks.md`): asked for by Zac, one phase each. A, car bodies: thirteen real-looking cars from freely licensed models (CREDITS.md), reworked by `art/autos.py`; their pictures share one book of 14 pages; new number plates; every neighbourhood parks its own mix; small things no longer cost drawing in the far shadow zone. B, car interiors: four cabins built from exact shapes by `art/cockpits.py`, each with its own dashboard, seats, wheel, dials and radio; leather, cloth, wood and carbon with grain; switches that glow at night. C, trees and plants: seven kinds grown by `art/trees.py`, with real leaves, bark and shade; every neighbourhood has its own street tree. D, faces: sculpted heads with lids, lips, teeth and real eyes (`art/heads.py`), one painted sheet of skin for all (`art/faces.py`), hair from ribbons of strands (`art/strands.py`); the graphics card makes them blink, look around, talk and smile (`src/game/personModel.ts`). E, light: walls and streets throw their colour at each other (`src/game/bounceLight.ts`), shop windows light the pavement at night (`src/sim/world/shopLight.ts`), stronger sun, less flat grey in the shade, warmer mornings and evenings. New slider "Light from walls and streets".
- Closer to real (Dec 26, 2026, see `design/realism.md`): the world is drawn as a film, put together from slightly shifted pictures; new clouds, sky and light; pale houses with balconies; streets full of small things; new trees, palms and flowers; eight finely modelled cars with print on plates and tyres; people with faces, hair and folds.
- The Neighbourhood (mode, see `design/README.md`): fifty people with a past, a wish and a secret live around the start of every city. They have their hours, sit, stroll, visit each other and talk (104 conversations). You talk to them from the car, they remember you, and you can pass on a word. Notebook and switches in the menu.

- Phase 0: Vite + TypeScript + Three.js project, fixed-step game loop, lit ground plane, settings registry with save and load, pause menu generated from the registry (Esc), FPS counter.
- Phase 1: Rapier car (0 to 100 in about 6 s, top speed about 230 km/h), keyboard, controller and wheel input with remapping, vibration, chase, hood and cockpit cameras with free look, speedometer, generated engine and tyre sound, handbrake, headlights, live tuning panel (T), test pad.
- Phase 2: endless seeded road network (streets, avenues, highways) with junctions, bends, lane paint, zebra crossings; chunk streaming one chunk per step with reused meshes; origin shift every 2 km; random city each launch, code shown and typed in the City menu page.
- Phase 3: radio with 15 starter stations, backup addresses, dead-station skipping, static, favourites, station search and add (Radio Browser), My Music folder stations that join mid-song, display on screen and in the cockpit, volume mix. Keeps playing in the pause menu.

- Phase 4: five districts from slow noise (downtown, mid-rise, residential, industrial, waterfront) plus parks; procedural buildings with per-pixel window patterns, shops and signs; kerbs and pavements that meet the tarmac exactly; street lights, traffic lights (standing still until phase 6), stop, speed and street-name signs, trees in three detail levels, parked cars; far skyline made of the real towers; solid buildings, trees and parked cars. Each city now starts on a downtown avenue.

- Phase 5: sun, moon, stars and clouds over a 48 minute day; lit windows, shops, signs and street lamps at dusk; clear, cloudy, rain, storm and fog that change by themselves; wet roads that mirror the street; rain, drops on the windscreen, wipers; lightning and thunder; longer braking on wet roads; glow around lights. All in the menu under Time and weather.

- Phase 6: up to 240 other cars (sedans, SUVs, vans, trucks) that follow lanes, stop at red and at stop signs, turn, indicate, brake, overtake on highways and drive round a parked player. Traffic lights change. Fewer cars at night. Switch and density slider in the menu under Traffic.

- Phase 7: up to 420 people on the pavements who walk round corners, wait at crossings and cross on green. Cars let them cross. They step aside for the player and cannot be hit. Downtown is busy at midday, nearly empty at 3 am, and there are fewer in the rain. Switch and slider under People.

- Phase 8: cities now end. Four highways lead out of each one, over farmland, forest, hills, desert or along the sea, to the next city 30 km away. Real heights with slopes up to 5.5 percent, slip roads at city edges and towns, exits with ramps to petrol stations and rest stops, green signs with names and distances, one small town halfway. Seven looks for cities (heights, walls, trees, shop signs, lamp colour); neighbours always differ. Switch under Countryside for one city without end.

- Phase 9: four cars (sedan, sports car, old taxi, 4x4) with their own handling, engine sound, horn, look and tuning, changed on the spot in the middle of a drive; paint colours; a detailed cockpit with working dials, pedals, clock and radio, or a plain one; cruise control (X), indicators (, and .), horn (H); main menu with the car on its street; photo mode (P) with free camera, colour sliders and pictures at double size; graphics presets and automatic resolution; more choices for what is on screen; `Endless Drive.cmd` starts the game in its own window.

- New look (after phase 9): modelled cars with panel gaps, lamps, wheels, glass and full cabins; modelled people, trees and street furniture; painted surfaces with bumps for road, paving, brick, stone, plaster, metal, grass; rooms behind windows and in shops; paint, chrome, glass and mirrors that reflect the live street; sun shadows in three zones; darker corners where houses hide the sky; contact shadows, motion blur, eye adaptation, film colours. New switches under Graphics: Surface detail, Contact shadows, Motion blur, Smooth edges with four steps. The first preset is chosen by graphics card, "Keep it smooth" can step the preset down, and the game survives a reset of the graphics card.

- Windows program: `Endless-Drive-Setup.exe` installs the game with a desktop icon and a Start menu entry, for this user only, without administrator rights. It runs full screen in its own window (F11 or Alt+Enter switches), asks Windows for the fast graphics card, keeps the screen on, has Quit in the menus, and saves photos to Pictures, Endless Drive. Uninstall like any program.

## Key files

- `desktop/` the Windows program: `main.js` the window and what it may do, `preload.js` the few things the game can ask of it, `installer.nsh` graphics card choice and closing a running game, `electron-builder.yml` how the installer is made. `src/ui/desktop.ts` is the game's side of it
- Make the installer: `npm run app`, the file lands in `desktop/out`. On Windows that is all; on Linux it needs Wine

- New look: `src/game/air.ts` shading all surfaces share, `shading.ts` sun and city light, `sunShadow.ts` three shadow zones, `cityMap.ts` the city from above (what hides the sky), `carMirror.ts` live reflections, `casters.ts` and `instancePool.ts` what is drawn where, `surfaces.ts` and `cityMaterials.ts` walls and ground, `carMaterials.ts` paint, glass and cabin, `models.ts` reads the model files, `post.ts` the finished picture, `gpuClock.ts` how long the card works
- `art/` scripts that model everything in Blender, see `art/README.md`. Finished files are in `public/cars`, `people`, `props`, `trees`, `tex`

- `src/sim/car/garage.ts` all cars as data: add an entry to add a car. `helpers.ts` cruise control and indicators
- `src/game/cockpit.ts` the cabin and its dials, `photoMode.ts`, `graphics.ts` presets and automatic resolution (rules in `src/sim/core/presets.ts`)
- `src/ui/mainMenu.ts`, `garagePage.ts`
- `scripts/play.mjs` and `Endless Drive.cmd` start the finished game like an app

- `src/sim/` pure rules with no rendering code (settings, clock, later world, traffic, radio)
- `src/game/` rendering, physics, input: `game.ts` ties it together, `scene.ts` has the renderer and lights
- `src/sim/car/spec.ts` handling numbers, `src/sim/car/drive.ts` gearbox and steering rules, `src/sim/input/bindings.ts` input rules
- `src/sim/world/roads.ts` road rules, `roadMesh.ts` road triangles, `noise.ts` seeded noise; `src/game/roadWorld.ts` loads and reuses chunks
- `src/sim/world/districts.ts` which area is what, `blocks.ts` outlines of blocks, `city.ts` everything standing on them, `blockMesh.ts` ground triangles and kerb shape for physics
- `src/game/cityWorld.ts` loads, draws and collides the city; `propModels.ts` simple shapes for things far away; `signs.ts` sign pictures
- `src/sim/weather/` sky colours by hour, weather plan, wetness, lightning, wipers (pure rules)
- `src/game/atmosphere.ts` clock and weather settings, sets lights and haze; `air.ts` shading shared by everything outside (haze, lamp light, wet ground); `skyDome.ts`, `lampMap.ts` (light pools of all lamps and shop windows in one picture), `bounceLight.ts` (light that walls and streets send back), `mirror.ts` (reflections), `post.ts` (glow, final colours), `rain.ts` (drops, windscreen, wipers), `weatherAudio.ts`
- `src/sim/traffic/` lanes.ts (lane graph and curves through junctions), signals.ts (lights from the clock), traffic.ts (all driver rules)
- `src/game/trafficWorld.ts` draws the cars and makes the near ones solid
- `tests/e2e/driver.ts` a careful test driver for city traffic; `tests/unit/trafficRun.ts` hours of traffic without drawing
- `src/sim/people/people.ts` all rules for people; `src/game/personModel.ts` the walking figure (legs move on the graphics card), `peopleWorld.ts` draws them
- `src/sim/world/country.ts` where cities, towns, highways and stops lie, how high the land is; `land.ts` ground, trees, farms and signs of the open country; `src/game/landWorld.ts` draws it out to the horizon and makes it solid near the car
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
| 4 | 0.1 ms, 13 of 108,000 steps over 8 ms (worst 17 ms) with other tests running alongside | 1.4 ms | 240 | 1.3 million, shadows included | 89 to 95 MB, flat over 30 min |
| 5 | 0.1 ms, 7 of 108,000 steps over 8 ms (worst 16 ms) | 1.7 ms | 261 dry, up to 352 wet | 1.3 million dry, up to 2.4 million wet | 88 to 98 MB, flat over 30 min |
| 6 (rush hour) | 0.5 ms, 12 min drive: 0 of 42,600 steps over 8 ms (worst 7.5 ms) | 2.1 ms | 278 dry, up to 323 wet | 1.5 million dry, up to 2.2 million wet | 99 MB, flat |
| 7 (rush hour, crowded) | 0.6 ms, 0.2 ms of it for 400 people | 2.3 ms | 315 | 1.9 million | 131 MB while measuring |
| 8 (rush hour, crowded) | 0.6 ms; city to city: 1 in 1000 steps over 4.8 ms, worst 7.3 to 9 ms | 2.3 ms | 291 in the city, 260 in the country | 1.7 million in the city, under 0.3 million in the country | 104 MB, flat over 30 min |
| 9 (rush hour, crowded) | 0.5 to 0.6 ms; two-hour drive: 1 in 1000 steps over 3.3 to 6.1 ms per ten minutes, worst 11.1 ms | 2.1 to 2.2 ms | 269 to 272 | 1.1 to 1.5 million (two runs) | 98 to 115 MB, flat over two hours |
| New look (rush hour, crowded) | 0.5 to 0.7 ms; two-hour drive: 1 in 1000 steps over 3.2 to 6.6 ms per ten minutes, worst 10.9 ms | 2.7 to 4.4 ms (two runs) | 280 to 333 | 1.3 to 1.5 million | 145 to 166 MB, flat over two hours |

Old and new drawing side by side, same street at rush hour, 640 x 360, software renderer without a graphics card, so only the ratio means anything:

| Preset | Before | New look | Draw calls before / now | Triangles before / now |
| --- | --- | --- | --- | --- |
| Low | 197 ms | 200 ms | 258 / 190 | 0.99 / 0.71 million |
| Medium | 275 ms | 266 ms | 264 / 241 | 1.12 / 1.02 million |
| High | 373 ms | 508 ms | 263 / 265 | 1.30 / 1.15 million |
| Ultra | 556 ms | 672 ms | 301 / 299 | 1.36 / 1.17 million |

Water, highways and the new effects, Dec 26, 2026. Time per picture on Zac's laptop (RTX 3050 Laptop, 1920 x 1080, High, dry, midday, no traffic or people), old and new build in turns:

| Place | Before | Now | Now without light beams | Now with plain water |
| --- | --- | --- | --- | --- |
| Downtown | 14.6 ms | 14.9 ms | 14.3 ms | 14.7 ms |
| Mid-rise | 14.1 ms | 15.6 ms | 15.0 ms | 15.4 ms |
| Harbour | 16.7 ms | 18.9 ms | 18.2 ms | 17.6 ms |
| Coast | 12.1 ms | 13.0 ms | 12.3 ms | 12.8 ms |

After the work towards realism, same places, same way of measuring, High at 1920 x 1080 (Dec 26, 2026, evening):

| Place | Before | Closer to real |
| --- | --- | --- |
| Downtown | 16.3 ms | 8.3 ms |
| Mid-rise | 16.9 ms | 9.0 ms |
| Harbour | 20.7 ms | 9.9 ms |
| Coast | 14.3 ms | 5.6 ms |

Live at 1920 x 1080 on High with traffic, people and the fifty: 60 pictures a second in front of the café, while talking, driving through downtown and on a rainy night (1 in 100 pictures 16.8 ms). The card needed 7.4 to 8.7 ms. The rules of the fifty take about 0.012 ms per step, finding their places about 0.2 s when a city starts.

Real faces (Dec 30, 2026), graphics card at 1920 x 1080 on High: downtown 7.7 ms (7.4 before), mid-rise 9.2 (8.9), harbour 9.3, coast 5.1 (5.1). Twelve neighbours close up cost 2.0 to 2.2 ms (1.9 before). A person has about 24,700 triangles close up (at most 32,500), 1,900 across the street, 980 far away (1,430 before). The view from the driver's seat in rush hour needs 414 to 423 drawing calls; the limit of that test went from 420 to 440, like the other tests with mirrors.

Found on the way and fixed: a plain concrete planter had 9,384 triangles and made up half of everything drawn (now 220). The city used to refill one kind of thing per step, always from the front of the row, so at speed the last ones (shop signs) could stay behind; now they take turns, and small ones go fourteen at a time.

Building the next stretch of city is now spread over two steps: at 183 km/h for half an hour, 5 of 108,000 steps take longer than half a frame (14 before this round).

Tests on Dec 26, 2026, evening, on Zac's laptop with the graphics card drawing: all 102 rule tests and all browser tests of phases 0 to 9, graphics, water and the Neighbourhood pass (tests that time single steps were run alone). Two limits were raised on purpose: draw calls in a street from 320 to 400 (some 35 new kinds of things stand in it) and calls for passers-by from 12 to 24 (more different bodies). The simulated two-hour drive once waited 100.45 s at red lights, where the test allows 100; the next run passed with 58.6 s. Not run: the test of the Windows program (`desktop.e2e.ts`).

The paragraph below is about the version before.

60 pictures a second allow 16.7 ms. These runs draw without a pause, which heats the card and slows it down. In a live drive at 1920 x 1080 on High, midday, with traffic and people, it held 60 downtown, at a harbour and on the highway (1 in 100 pictures 16.8 ms). The card needed about 15.5 ms, so there is little left over. If it gets too much, "Keep it smooth" lowers the resolution. The new 4K preset took 45 to 60 ms: for photos, not for driving. Until now the game drew only 1536 x 864 on this laptop, because Windows magnifies everything by 125 percent there. It now uses all pixels of the screen, which is sharper and costs about a third more.

Tests on Dec 26, 2026, on Zac's laptop: all 93 unit tests and all browser tests of phases 0 to 9, graphics and water pass, with the graphics card drawing (`REAL_GPU=1`, new: ten times faster than drawing with the processor). Not run: the test of the Windows program (`desktop.e2e.ts`). The fast drive through downtown, too slow here before, passes too.

## Known issues

- The installer is not signed, because a certificate costs money every year. Windows warns once ("Windows protected your PC", More info, Run anyway).
- Full screen together with DirectX showed a white window in Wine, even with an empty test page. In a window DirectX works, and full screen works with the other renderer. Real Windows uses the same code as F11 in Chrome and Edge. If it ever happens there: F11.
- The installed game does not update itself. Run a newer installer over it; settings stay.
- Doors do not open. The driving mirrors show the street, but softly and up to seven frames late.
- City light is worked out live and is an estimate. True ray-traced light, as in big studio games, is not possible in a browser at 60 fps; it belongs to the Godot stage.
- People blink, look around and move their lips, but the lips follow a rhythm and not the words. Talks are text, there are no voices.
- Faces are close to real people now. From very near, single ribbons of hair can be made out, curly hair has rough edges, and clothes are smooth and soft, without seams.
- Twice per game day, when the moon takes over from the sun and back, one picture takes about 25 ms instead of 10, because all shadows are drawn again at once. It was there before the new light.
- Moving the clock in the menu works out all light at once, one picture of about 45 ms.
- The fifty stay on their pavements. They do not cross the street, ride or enter a shop; who has to go somewhere else leaves out of sight.
- A tree or lamp post can stand between the camera and the person you talk to. Turn the view a little.
- The rooms behind windows are 16 pictures; the same ones come back.
- The horn is only a sound for other drivers and passers-by. In the Neighbourhood people do react.
- Automatic resolution and quality were tested with made-up frame times only, never on a real graphics card.
- All 15 starter stations played on Zac's laptop on Dec 25, 2026. Stations can go away: `npm run radio:check` shows which are on air.
- Dec 25, 2026: Zac found the districts too similar. Mid-rise areas are now old neighbourhoods in all six city styles: lower row houses in their own colours, some with pitched roofs, front gardens, painted wooden shop fronts, big trees. Downtown has fewer trees, lit billboards, and stone and glass that no house around it has. A city code still gives the same streets, but other buildings than before. Drawing time on the RTX 3050 did not change.
- Dec 26, 2026: engine, road, tyres and wind are about 7 dB quieter and duller in the cockpit, where they used to sound the same as outside. Slider under Sound, "Quieter inside the car". Road and spray are slightly quieter outside too.
- Station search works with the real directory (Dec 25, 2026), but it also lists stations that do not play here: 27 of 114 results for "deep house" and "lofi", all from one German network. The radio calls them off air and moves on.
- Live MP3 stations start at once in the Windows program and in Chrome 159, but not within 10 seconds in Edge 159 or Playwright's Chromium 161. The browser version of the game may change station slowly there.
- Internet stations show their genre, not the song, because browsers cannot read it.
- Far lane paint can shimmer a little, because roads have no level of detail yet.
- Shadows of cars, trees and lamps reach 130 m, those of houses about 470 m ahead.
- Lamp posts and sign posts are not solid, on purpose.
- Trees and small things change detail at set distances, which can be seen if you look for it.
- Lamp light goes through buildings and trees, because it is painted from above.
- Water leaves out benches, parked cars, window frames and people from its reflections, to save time.
- Rivers do not exist. There are harbours, ponds in parks and the sea.
- At 180 km/h or more a crash into a harbour wall can throw the car high and leave it on its side. R puts it right.
- Puddles do not mirror tree leaves up close, bushes or rain, to save time.
- Highway crossings inside cities are flat, with traffic lights, but have a wall in the middle and green signs since Dec 26, 2026. Only the country has slip roads and exits.
- Traffic stays on the highway: other cars do not use the slip roads or petrol stations.
- The far hills are drawn coarsely; they sharpen about 900 m away, hidden by haze most of the time.
- Country roads other than the highways do not exist.
- Frame rate has only been seen on a software renderer. See NEEDS_ZAC.md.
- The finished game grew from about 6 MB to about 43 MB because of models and surfaces. 13 MB of that are the fifty people.

## Waiting on Zac

- Game name
- Steering wheel model, if he has one
- Other cars make no sound, and their headlights do not light up walls.
- The timing checks in the browser tests only mean something when nothing else runs on the computer.
- People walk through each other when one overtakes another.
