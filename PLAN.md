# Endless Drive — Game Plan and Build Phases

Nov 17, 2026 · @zac

## Vision

Endless Drive is a relaxing driving game with no goal: you get in a car, turn on the radio, and drive through a city that never ends. Every time you start the game a new city is generated, and it keeps building itself ahead of you for as long as you drive.

The feeling to protect in every phase: a late-night drive with good music. Smooth car, believable city, lights, weather, radio. A session should feel good for 5 minutes or 3 hours.

What the game is not: no missions, no police, no shooting, no score, no fail state. Anything that adds pressure is out of scope.

## Decisions

These come from Zac's answers and are fixed for version 1.

| Topic | Decision |
| --- | --- |
| Engine, version 1 | Browser game (Three.js), built and tested fully by Opus |
| Engine, later | Rebuild in Godot for realistic graphics; Unreal Engine only as an optional final step |
| Look, version 1 | Stylized realism: simple shapes, realistic lighting, reflections, rain, night neon |
| Look, later | As realistic as the hardware allows |
| Hardware target | RTX 3050, 16 GB RAM, 1080p at 60 fps |
| Radio | Real internet radio stations plus stations made from Zac's own music files |
| World content | Traffic, pedestrians, day/night, weather, highways and countryside between cities |
| Settings | Every world feature has an on/off switch in the settings menu |
| City | Endless, new random city on every launch |

Defaults assumed because they were not asked. Change any of them before handing the plan over.

| Topic | Assumed default |
| --- | --- |
| Controls | Keyboard, Xbox controller, and steering wheel with pedals, all from phase 1 |
| Cameras | Outside chase camera, hood camera, optional cockpit camera with a detailed interior, free look |
| Cars | One car first; four types by phase 9 (sedan, sports car, old Mercedes-style taxi, 4x4); room for 10 to 12 in total |
| Damage and fuel | None. Collisions bump the car but nothing breaks and the tank never empties |
| Players | Single player only |
| City style | US-style streets, country roads and highways in version 1; more city styles added later |
| Seed | Random each launch, with the seed shown so a favourite city can be reloaded |
| Selling it | Not in version 1. Real radio streams and personal music are fine for private play; a Steam release would need licensed or royalty-free music instead |

## Engine roadmap

The game is built three times at most, and each build reuses the design of the one before. The rules that generate the city, the traffic logic and the radio design are written as engine-independent logic so they can be ported, not reinvented.

1. **Stage A, browser (phases 0 to 9).** Three.js with TypeScript and Vite. Opus can write, run and test everything itself, and the game opens with a link. This stage proves the game is fun.
2. **Stage B, Godot 4 (phase 10).** Port the proven design to Godot on Windows. Gains: better lighting, real-time global illumination, volumetric fog, proper car physics, a real .exe, a path to Steam.
3. **Stage C, Unreal Engine 5 (phase 11, optional).** Only if Stage B still does not look real enough. Unreal's best lighting features are heavy for an RTX 3050, so expect lowered settings and upscaling. It also needs much more manual editor work from Zac, because Opus cannot operate the Unreal editor the way it writes browser code.

Rule for moving on: do not start Stage B until Stage A is fun to drive for an hour. Graphics do not fix a boring drive.

To make the ports cheap, Stage A keeps three things in plain data and pure functions with no Three.js code inside them: the world generator (seed in, roads and building lots out), the traffic and pedestrian rules, and the radio station model.

## Core systems

Seven systems make the game. Each is built in its own phase and can be switched off without breaking the others.

### Endless world generator

- The world is a grid of square chunks, about 200 m each. Only chunks near the car exist; chunks behind it are removed and their objects reused.
- Everything in a chunk comes from one function: world seed plus chunk coordinates in, the same roads and buildings out, every time. Driving back the way you came shows the same streets.
- A slow-changing noise map decides the district of each area: downtown towers, mid-rise, residential, industrial, waterfront, then countryside between cities.
- Roads are generated first (highways, avenues, streets), and they must connect across chunk borders. Building lots fill the blocks between roads.
- The world origin shifts back to the car every few kilometres so positions stay precise after hours of driving.
- A new random seed is picked at launch. The seed is shown in the pause menu and can be typed in to revisit a city.

### Driving

- Arcade-realistic handling: weight, body roll, grip loss in rain, but forgiving. The car must be pleasant at 50 km/h and at 180 km/h.
- Physics from a raycast vehicle model (Rapier in the browser, VehicleBody3D or a custom raycast car in Godot).
- Automatic gears, handbrake, headlights, indicators, horn, cruise control for long drives.
- Engine, tyre, wind and rain sound that mixes under the radio.

### Radio

- A station is a name, a genre, a logo colour and a source. Two source types: an internet stream URL, or a folder of local music files.
- Internet stations: a starter list of working streams for pop, rock and house first, then chill, hip-hop and jazz, plus search through a public station directory such as Radio Browser so Zac can add any station.
- My Music stations: pick a folder; files play shuffled as if the station were already on air, so tuning in lands in the middle of a song.
- Car-radio behaviour: next and previous station keys, a short static burst when switching, favourites, volume, song or station name on the dashboard display.
- The radio keeps playing through pause menus and never stops for loading.

### Traffic

- Cars spawn out of sight ahead and are removed out of sight behind. They follow lanes, keep distance, stop at red lights, turn at junctions and overtake on highways.
- Density slider from empty roads to rush hour. Night has fewer cars.

### Pedestrians

- Simple animated people on pavements who wait at crossings and cross on green. More downtown, none on highways.
- They step back from the car and cannot be hit. This keeps the game calm and the system cheap.

### Time and weather

- Full day/night cycle with adjustable length (default 48 minutes per day) and a lock-time option, for example always night.
- Weather states: clear, cloudy, rain, storm, fog. Wet roads reflect lights; wipers run in the rain.
- Street lights, windows and signs switch on at dusk.

### Settings

- A single settings registry. Every feature registers its own switches and sliders when it is added, so the menu grows with the game.
- On/off: traffic, pedestrians, weather, day/night, countryside, HUD, engine sound. Sliders: densities, draw distance, graphics quality, volumes.
- Settings and favourite stations are saved between sessions.

## Build phases

Twelve phases, one per Opus session or small group of sessions. Each phase ends with a playable build and a test Zac can do himself. Phases 0 to 9 are the browser game; 10 and 11 are the rebuilds.

### Phase 0: Project setup

- Goal: an empty game that runs.
- Build: Vite, TypeScript and Three.js project; game loop; folder structure that keeps world rules, traffic rules and radio model free of rendering code; settings registry with save and load; pause menu shell; FPS counter.
- Done when: the page opens to a lit empty ground plane at 60 fps and a setting survives a reload.

### Phase 1: The car

- Goal: driving feels good on a flat test area before any city exists.
- Build: physics car with keyboard, Xbox controller and steering wheel with pedals; an input settings page to pick the device, remap buttons and axes, and set steering sensitivity and dead zone; controller vibration; chase, hood and cockpit cameras; speedometer; engine and tyre sound; handbrake; headlights. Add a tuning panel so handling numbers can be changed live.
- Done when: Zac enjoys driving figure-eights on the test pad for ten minutes.

### Phase 2: Endless roads

- Goal: roads that never end.
- Build: chunk system, seeded generator, road network with highways, avenues and streets that join across chunk borders, junctions, lane markings, chunk loading and unloading, object reuse, origin shifting, random seed on launch with seed display and entry.
- Done when: driving 30 minutes in one direction never shows a gap, a dead end at a chunk border, a stutter or a memory climb, and the same seed gives the same roads.

### Phase 3: Radio

- Goal: the drive has music. Built early because it is half of the game.
- Build: station model, starter list of internet stations (pop, rock, house, plus a few others), station search and add, My Music folder stations with mid-song tune-in, station switching with static, favourites, dashboard display, volume mix with engine sound.
- Done when: Zac can switch between five internet stations and a station made from his own folder without leaving the car, and a dead stream skips cleanly to the next station.

### Phase 4: The city

- Goal: roads become a city.
- Build: districts from the noise map; procedural buildings with varied height, shape and window patterns; pavements, street lights, traffic lights, signs, trees, parked cars; instanced rendering and level of detail; distant skyline.
- Done when: downtown, residential and industrial areas look clearly different, and frame rate holds 60 fps at 1080p on the RTX 3050 in the densest district.

### Phase 5: Time and weather

- Goal: the mood.
- Build: sun, moon and sky cycle; city lights at dusk; lit windows; weather states with transitions; rain on the road and windscreen, wipers, wet reflections, fog, thunder; grip change in rain; time and weather controls in settings.
- Done when: a night drive in the rain looks good enough to screenshot, and each of these can be switched off or locked.

### Phase 6: Traffic

- Goal: the city is alive.
- Build: lane graph from the road generator; traffic cars that follow lanes, obey lights, turn, brake for the player and overtake on highways; working traffic light cycles; spawn and remove out of view; density slider and off switch.
- Done when: an hour of driving shows no traffic jam that never clears, no cars driving through each other, and no frame drop at maximum density.

### Phase 7: Pedestrians

- Goal: people on the streets.
- Build: pavement paths, simple animated walkers, crossings on green, avoidance of the player's car, density by district and time of day, density slider and off switch.
- Done when: downtown feels busy at midday, quiet at 3 am, and frame rate is unaffected.

### Phase 8: Highways and countryside

- Goal: the city sometimes ends, and another begins.
- Build: countryside regions on the noise map with open highway, coast, hills and desert; terrain height; exits and ramps; road signs; small towns and petrol stations; a new city with a different character after each stretch; countryside on/off switch for city-only play.
- Done when: Zac can leave one city, drive ten minutes of open road, and arrive in a city that feels different.

### Phase 9: Polish and performance

- Goal: version 1 is finished.
- Build: four cars with different handling and sound (sedan, sports car, old Mercedes-style taxi, 4x4), set up as data so the garage can grow to 10 to 12; a detailed cockpit interior with working dials and radio display, switchable on and off; cruise control; photo mode; main menu; complete settings menu with graphics presets; dashboard and HUD options; a full performance pass; a two-hour soak test for memory leaks; optional desktop wrapper so it launches like an app.
- Done when: a two-hour session runs with stable frame rate and memory, and every feature in the settings list can be turned off and on mid-drive.

### The Neighbourhood (asked for by Zac on Dec 26, 2026, after phase 9)

- Goal: fifty people with a deep background who interact with the player and with each other. A mode of its own, not the game.
- Build: first who they are, how they look and how they behave (`design/people/`), then the mode: places found in any city, a day for everybody, visits and conversations, talking from the car, memory, a notebook, their own switches. No missions, no score.
- Done when: Zac can stop in front of the café, talk to somebody, overhear two others, come back the next day and be recognised, and the plain game is exactly as it was.

### Phase 10: Godot rebuild

- Goal: the same game with realistic lighting, as a Windows .exe.
- Build: port the world generator, traffic rules and radio model first; rebuild rendering with Godot's global illumination, volumetric fog and screen-space reflections; proper vehicle physics; better car and building models from free or bought asset packs; graphics presets tuned for the RTX 3050.
- Done when: the Godot build matches every phase 9 feature and looks clearly better at 60 fps on medium-high settings.

### Phase 11: Unreal rebuild (optional)

- Goal: maximum realism, only if phase 10 is not enough.
- Build: same port order as phase 10, with Zac doing the editor work and Opus writing the generation and gameplay code. Decide after phase 10 whether the visual gain is worth the hardware cost.
- Done when: decided at the time.

## Rules for Opus

Paste this section with the whole plan at the start of every build session, and say which phase to build.

1. Build one phase per session. Do not start the next phase until the current phase's done-when test passes.
2. Read the Vision and Decisions sections first. If a feature adds pressure, goals or failure, leave it out.
3. Keep world generation, traffic and pedestrian rules, and the radio model as plain data and pure functions with no rendering code. They will be ported to Godot.
4. Everything in the world must come from the seed and the chunk coordinates. No random calls that are not seeded.
5. Every new feature registers its on/off switch and sliders in the settings registry in the same phase it is built.
6. Performance budget: 60 fps at 1080p on an RTX 3050 with 16 GB RAM. Use instancing, object reuse and level of detail from the start. Measure before and after each phase.
7. Run the game and test it yourself before reporting. Report what was built, what was tested, and what is still weak.
8. At the end of each phase, update a PROGRESS.md file in the project with what exists, key file locations and known issues, so the next session can continue without this chat.
9. Do not add libraries, features or phases that are not in this plan without asking Zac first.
10. Check current documentation for Three.js, Rapier and the radio station directory before using them; APIs change.

## Risks and open questions

| Risk | Why it matters | Plan |
| --- | --- | --- |
| Roads not joining across chunks | The most common failure in endless cities; shows as dead ends and gaps | Phase 2 has no buildings on purpose, so this is solved alone |
| Memory growing over hours | The whole idea is long sessions | Object reuse from phase 2, soak test in phase 9 |
| Internet stations going offline | Stream URLs die often | Dead-stream detection, auto-skip, station search to replace them |
| Local music folder access in the browser | Folder picking works best in Chrome and Edge and asks permission again each session | Accept for Stage A; solved fully in the Godot build |
| Realistic graphics on an RTX 3050 | Heavy lighting features cost frame rate | Stylized realism first; quality presets; Unreal stays optional |
| City looking repetitive | Procedural buildings can feel copy-pasted after 20 minutes | Districts, per-city character in phase 8, asset packs in phase 10 |

Questions still open for Zac:

- [ ] Game name: not picked yet; Endless Drive stays as the working title.
- [ ] Steering wheel model: which wheel will be used? Force feedback is unreliable in browsers, so the browser version gives steering and pedals only; full force feedback is planned for the Godot build.
