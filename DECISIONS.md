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

## Phase 3

- **Stations play through a plain audio element**, not through the game's sound mixer. Most stations forbid the mixer and would go silent. Volume still follows Overall volume and Radio volume.
- **Starter list:** 15 stations from Radio Paradise, FIP, Swiss radio, Global (Heart, Capital, Smooth), Rock Antenne and 1.FM. Each has a backup address. On Dec 25, 2026 all 30 addresses played in the game's own engine on Zac's laptop. The first list also had eight SomaFM stations; SomaFM refused every address from Zac's connection (error 403), so they were replaced.
- **Dead station rule:** nothing heard for 9 seconds (22 if data is trickling in) means try the backup address, then skip on in the direction you were going. A station that cuts out gets one reconnect. A dead one is passed over for 5 minutes. If everything is dead, it shows "No signal" and tries again after 45 seconds.
- **Song names show for My Music only** (from the file name). Browsers cannot read song names inside internet streams, so those show the genre.
- **My Music** has one station per folder, shuffled, joining mid-song. The first time you tune in it guesses a point in the song. After that the station keeps running while you listen elsewhere.
- **Chrome and Edge remember the folder** but may want one click ("Click to allow this folder again") after a restart. Other browsers must pick it again.
- **Keys:** Q and E change station, minus and equals change volume, F favourite, M on or off. Controller: D-pad left/right station, up/down volume, RB favourite, LB on or off. Wheel: the paddles change station.
- **Station search sends your search words** to the public Radio Browser directory, and tells it when you add a station, which is how that directory ranks stations. Nothing else is sent.
- **Radio Browser's documentation site was blocked** where this was built. The addresses and field names come from the published `radio-browser-api` package and web search results, so the live search needs your check.

## Phase 4

- **Buildings are boxes with windows worked out per pixel.** A tower costs about a dozen triangles, so thousands fit in a frame. No image files are used: signs, leaves and ground are painted by code at start-up.
- **All shop and street names are made up.**
- **Waterfront means harbour basins with quays,** because the land is flat until phase 8. Railings keep the car out of the water.
- **Kerbs are a soft ramp for the physics** and 10 cm high to the eye, so clipping one does not upset the car.
- **Buildings, parked cars, trees and benches are solid. Lamp and sign posts are not,** so brushing a corner does not end a relaxed drive.
- **Traffic lights stand still** (one road green, the other red) until phase 6 makes them work.
- **A new game starts on an avenue in the nearest downtown,** so the first view is the best one. The same code still gives the same city.
- **Tests for phases 0 and 3 now run on the empty test area** (`?map=pad`), as phase 1 already did. The sky check needs open sky, and the radio tests count real seconds while this machine draws the city at one frame per second. What they check is unchanged.
- **The 30-minute drive test draws less often and without shadows** to save time. Its checks are unchanged.

## Phase 5

- **The first start is at 16:30,** so sunset comes after about three minutes and the night city soon after. The clock then carries on where the last drive ended.
- **Weather lasts three to six minutes per kind** and follows a plan made from the city code. Rain always needs clouds first.
- **Street lamps are painted into one picture seen from above** instead of being hundreds of real lights. That costs almost nothing, at the price of light passing through walls.
- **Wet roads use a real mirrored picture at low resolution.** It is only drawn while the road is wet and can be switched off.
- **Wet grip is 80 percent, 72 percent in heavy rain.** 100 km/h to zero takes 51 m instead of 37 m. No ice, no surprise spins.
- **The physics library ignores grip when braking in a straight line,** so the brakes are weakened directly on wet roads.
- **Parked cars have their lights off.** Traffic brings the moving lights.
- **All weather sounds are made by code,** no sound files.

## Phase 6

- **Cars follow rails, not physics.** Each one moves along a lane and becomes a solid, immovable body only within 40 m of the player. That allows 240 cars for 0.3 ms per step. A car that touches the player stops at once instead of pushing.
- **Junctions give out permission.** A driver may only enter when no crossing path is in use and there is room to leave on the far side. That is what prevents gridlock and collisions.
- **Traffic lights are worked out from the clock alone.** Nothing has to be stored. Faster roads get a longer yellow.
- **Nothing happens to a player who jumps a red light.** The others brake.
- **Cars never appear or vanish within 130 m, or within 430 m ahead.**
- **At most 240 cars.** The slider starts at 50 percent. At 3 am about a tenth of rush hour is on the road.
- **Cars that have stood still for 100 seconds are taken away once out of sight.** In the test hour this was never needed.
- **Earlier phases are tested with traffic off,** so a check of the road or radio does not depend on who is in the way. Phase 6 has its own drives with traffic on.

## Phase 7

- **People use the same road map as the cars.** The pavement is the right-hand side of every lane graph link, so corners and crossings always fit.
- **Cars and people ask each other for the zebra crossing.** People start only with enough green left to reach the other side, and pause on the centre line for a car that already has the right of way. At junctions without lights both take turns.
- **Everybody waits for the player.** Nobody steps out in front of a moving player's car.
- **People are never solid.** They step aside early, and as a last resort are moved next to the car.
- **They live within 190 m of the player.** Further away they would be a few pixels tall.
- **No umbrellas, groups or people sitting down.** Not in the plan.

## Phase 8

- **Cities lie on a loose grid, 30 km apart.** One highway runs along each side of the grid, so every highway out of town leads to a city. At 110 km/h a stretch is 12 to 14 minutes of open road.
- **Every city is about 4 to 5 km wide and ends at a ring road.** No street stops in a field.
- **Three different landscapes per stretch,** with a small town near the middle and two pairs of stops.
- **The land is flat inside cities.** Hills begin about a kilometre outside. That keeps everything from phases 2 to 7 exactly as it was.
- **Exits are for the player only.** Other cars drive past them.
- **The open country is solid everywhere.** You can leave the road and drive over the hills. The sea has a shallow solid floor just under the surface, so nobody can sink: no fail states.
- **The switch rebuilds the world on the spot.** Inside the first city the car stays where it is. Further out it goes back to the start.
- **Cities look different now, so a code from before phase 8 gives the same streets but other houses.**
- **Tests of phases 0 to 7 run with the country switched off,** because they are about one city without end.

## Phase 9

- **Cars are data only.** `garage.ts` holds handling, shape, sound, cabin and dials of each car. A fifth car is one more entry. Names are generic, no real brands.
- **Changing cars keeps place and speed.** No loading, no garage building to drive to.
- **Each car remembers its own tuning** from the T panel. Paint is shared by all of them.
- **Cruise control brakes gently downhill** and lets go when you brake. The accelerator overrules it without ending it. It starts at 30 km/h.
- **Indicators go out by themselves** after the turn. They do not change what other cars do.
- **In the cockpit the numbers on screen are hidden,** because the dashboard shows them. Display, "Also in the cockpit view" brings them back.
- **The game starts in a main menu.** It can be switched off under Display. Every start is a new city; one button goes back to the last one.
- **Photo mode stays within 90 m of the car,** because beyond that the city is drawn with less detail.
- **"Keep it smooth" is on.** When the game stays under about 54 frames per second it lowers the resolution in small steps, down to 60 percent, and gives up if that does not help. For an honest look at the frame rate switch it off first.
- **Presets:** Low, Medium, High (the standard) and Ultra. Changing one thing makes it "My own mix".
- **The app window needs no extra library.** `Endless Drive.cmd` serves the finished game on this computer only and opens Chrome or Edge without browser bars. A real .exe comes with Godot.
- **Cars far away have a third, very simple model,** and the parts of the player's car are joined. That took 19 percent off the triangles and 10 percent off the draw calls.
- **The City page now also shows its switches** (buildings, trees, parked cars, skyline). They existed since phase 4 but could not be reached in the menu.
- **Browser tests start without the main menu and without automatic resolution,** except the ones that test them.
- **Drivers let each other in.** The two-hour drive found a queue that stood for 168 seconds: a truck needs the space beside it to pull away, and turning cars kept taking it. Whoever has missed a green light at the front of a queue now goes before cars that would cut across. The longest wait in 40 minutes of rush hour fell from 235 to 96 seconds.
- **The test driver now stops at red lights on highways.** It drove through one at 123 km/h and hit a truck. That was the test's fault, not the game's.

## New look (after phase 9, asked for by Zac)

- **Same game, new drawing.** Rules, world, traffic, people and radio are unchanged. Only what paints them was rebuilt. A city code still gives the same city.
- **Cars, people, trees and street furniture are modelled by scripts in Blender** (folder `art/`). No real car brands. Since Dec 30, 2026 Zac allows downloaded models that are free to use and change: the cars are now reworked models by Daniel Zhabotinsky (see CREDITS.md), everything else is still our own. Blender is only needed to change a model, never to play.
- **"Baked" light:** the soft dark in seams, under arches and inside the cabin is calculated in Blender and stored in the models. The city is endless and different every time, so its light cannot be baked beforehand. It is worked out live: sun shadows in three zones, how much sky each spot sees between the houses, and contact shadows.
- **Rooms behind windows are 16 small pictures** rendered in Blender and shown with depth. There is no real room to look into from the side.
- **The car's paint, windows and mirrors reflect a live picture of the street.** One of its six sides is painted per frame, so a reflection can be up to six frames old. The driving mirrors use the same picture, so they are a little soft.
- **Low skips bumps, rooms, live reflections and contact shadows.** It is made for built-in graphics chips and costs about what the old Low did.
- **The preset is chosen once by graphics card.** Built-in chips start on Low, real cards on High. After that your own choice counts.
- **"Keep it smooth" now also steps the preset down** when even the lowest resolution is too slow, and says so on screen. With a picture taking over 0.12 s five times in a row it reacts at once.
- **If the graphics card resets, the game goes on** one preset lower and loads its surfaces again.
- **Shadow lists are sorted by distance.** Each shadow zone draws only what can reach it. A test compares it with drawing everything: not one pixel differs.
- **The people test of phase 7 now compares one and the same spot.** Things out of view are no longer drawn at all, so two streets have different numbers. The limit of 12 draw calls stayed; people take 10.

## Windows program (asked for by Zac)

- **Electron.** Plan and rule 9 allow the optional wrapper of phase 9, and Zac asked for an .exe. It brings its own graphics engine, so no browser is involved. The two packages it needs live in `desktop/` and not in the game. Price: the installer is 130 MB.
- **The installer sets one Windows option:** Settings, System, Display, Graphics, "High performance", for this game only. Laptops otherwise give programs the slow chip. An own choice there is kept, and uninstalling removes it.
- **Full screen is a setting** (Display), on at the start.
- **The game may only load itself and internet sound.** It cannot open other pages or read files, except a music folder you choose.
- **No automatic updates,** no accounts, nothing is sent anywhere.
- **Tested with Microsoft's own shader compiler.** The program ships it, and it ran here in Wine: all shaders compile without errors or warnings, and the pictures match. This was the largest unknown of the new look.
- **The base ground lies half a metre under the city now.** At road level a green rim showed under the tyres.

## Water, highways and effects (Dec 26, 2026, asked for by Zac)

- **Harbours and ponds are real hollows now.** Before, water was a flat floor at street level that one could drive on. Harbours lie 1.35 m below the quay, with walls, jetties and floating boats.
- **Nobody gets stuck in water.** An invisible wall stands along harbour edges. Whoever still gets in is back on the nearest road after a moment, without any penalty. R does the same from anywhere off the road.
- **Highways are easier to find.** They always existed, but nothing pointed to them. There is a button in the main menu and in the pause menu, green signs over the road, HIGHWAY signs on avenues, and a small sign on screen (Display, "Way to the highway").
- **Shops: 144 names instead of 48,** dealt out so that no name comes twice in the same block or the ones next to it.
- **What was already there from Zac's list:** procedural noise, normal and roughness maps, ambient occlusion, soft sun shadows in three cascades, emissive bloom, ACES film colours. **New:** planar reflections and caustics on water, parallax depth in joints and cracks, light under the skin, light along edges, and light beams in haze and fog. Each has a switch or slider under Graphics.
- **Light beams are worked out at half resolution** with 12 steps (20 on Best) and then smoothed. They read the same shadow maps as everything else.
- **Parallax only within 9 to 20 metres** and only on surfaces with deep joints. Further away nobody can see it.
- **All 48 pieces of water are made at the start** (5 MB), because making them on the way costs time while driving. A wide city needs up to 40 at once.
- **Water mirrors only from 150 metres on,** small ponds later still. Beside water a street may use 360 draw calls instead of 320.
- **4K is a preset and a resolution setting,** never chosen automatically.
- **The preset is picked once more after this update,** so that the new effects arrive. A choice made before is therefore reset once.
- **No Blender work was needed for this.** Better people would need it.

## Closer to real, and the Neighbourhood (Dec 26, 2026, asked for by Zac)

- **GTA 6 was the teacher, not the template.** Light, materials and density are learned from its pictures; no car, sign, person or place is copied.
- **The world is drawn smaller and put together over time** (72 percent, "Film"). It costs half as much and has calmer edges than before. The other kinds of edge smoothing are still there.
- **The graphics preset is picked once more after this update,** because the presets now contain Film. A custom choice is reset once.
- **The fifty are a mode.** "Drive" switches them off; their 13 MB file is only read when the mode starts.
- **Talking happens from the car.** Getting out would need a whole second game. Conversation needs a standing car within 9.5 m, and driving away in the middle of a sentence is fine.
- **No quest log.** Words to pass on are not listed anywhere, do not run out and have no reward except what those two say to each other later.
- **Their places are found, not built.** Every city has shops, water, homes and parks; the café is the shop front closest to the start. So the mode works with every city code, and everything still comes from the seed.
- **They never appear or vanish in view.** Whoever has to be elsewhere walks to the end of the pavement and leaves when nobody looks.
- **T is for talking in the mode,** and opens the tuning panel only outside of it. The panel is in the menu under Car all the same.
- **The camera goes over to whoever you talk to** (switch: "Camera goes to who you talk to"). In the cockpit you only turn your head.
- **Wren is "they".** Everybody else is he or she as written on their page.
