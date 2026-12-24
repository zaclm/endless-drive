# Checks only Zac can do

## First: the new look

The game was rebuilt to look much better, but no graphics card has ever run it here. These five checks decide what comes next.

1. **Make sure the NVIDIA card is used.** This matters more than any setting. Easiest: start with `Endless Drive.cmd` instead of `npm run dev`; it asks Windows for the fast card. If you prefer `npm run dev`: Windows Settings, System, Display, Graphics, add your browser (`msedge.exe`), Options, High performance, then close the browser completely and open it again. Esc, Graphics tells you when the game runs on the slow chip.
   The very first start can stay on the loading screen for a minute while Windows prepares the shaders. Later starts are quick. Tell me if it takes longer or stops with an error.
2. **High, then Ultra.** Esc, Graphics, switch "Keep it smooth" off. Drive downtown for a minute on each, by day, at night and in the rain. No black boxes, nothing missing, nothing flickering? A screenshot helps most.
3. **Frame rate.** Top right shows frames per second and, if the browser allows it, "card" with the milliseconds the graphics card needs. Tell me both numbers for High and Ultra. Under 16 ms means 60 fps.
4. **Keep it smooth** back on. Does it settle at a steady rate?
5. **Taste.** Too dark, too bright, too much blur, too shiny? Motion blur, glow and contact shadows each have their own setting under Graphics.

> Dec 23, 2026: Zac tried phases 0 to 3 and said everything seems to work. The items below for those phases stay open only where you want to tune something.

Start the game with `npm install` once, then `npm run dev`. Use Chrome or Edge.

## Phase 0

- [ ] **Real frame rate.** This was built on a machine with no graphics card, so 60 fps on the RTX 3050 is not confirmed.
  1. Open the game full screen at 1080p (F11).
  2. Look at the counter in the top right for 30 seconds. It should sit at your screen's refresh rate (60 or more).
  3. If it does not, check `chrome://gpu` says "Hardware accelerated" and that Windows uses the NVIDIA card for Chrome.

## Phase 1

- [ ] **Car feel (this is the phase's real test).** Open the game with `?map=pad` at the end of the address and drive figure eights for ten minutes.
  1. Try 50 km/h and 180 km/h, hard braking, and a handbrake turn.
  2. Press T and move the sliders while driving. Start with Front grip, Rear grip, Fast steering and Steering speed.
  3. If you find numbers you like, press "Copy my changes" and paste them to Claude to make them the standard.
- [ ] **Xbox controller.** Plug it in, press a button. Left stick steers, RT gas, LT brake/reverse, A handbrake, Y camera, X headlights, View puts the car upright, Menu pauses. Check the steering is not too twitchy (Esc, Controls, Steering sensitivity) and that it vibrates in slides.
- [ ] **Steering wheel and pedals.** Esc, Controls. Choose "Steering wheel". For Steer left, Steer right, Accelerate and Brake: click the box in the right column, then turn or press all the way. Watch the three bars at the top move. Tell Claude the wheel model.
- [ ] **Engine and tyre sound.** Only checked that sound comes out, not whether it is pleasant. Listen at idle, at full throttle, while cruising and in a slide. Volume is in Esc, Sound.
- [ ] **Cameras.** Press C for hood and cockpit. Check that chase camera movement is comfortable.

## Phase 2

- [ ] **Smoothness on your laptop.** Drive a highway for ten minutes at 150 km/h or more. Watch the "worst" number in the top right: it should stay under about 20 ms. If you feel hitches, note the city code and lower Esc, Graphics, Draw distance to see if they stop.
- [ ] **Do the roads feel right?** Check road width, curve sharpness and how often junctions come. Say if you want longer blocks, more curves or more highways.

## Phase 3

No radio host could be reached from the build machine. Everything below was tested against stand-in stations only.

- [ ] **Which stations are really on air.** In a terminal in the project folder run `npm run radio:check`. It prints ON AIR or DEAD for all 15. Paste the result to Claude so dead ones can be replaced.
- [ ] **The phase's real test.** Start the game, then without opening the menu press E until you have heard five different internet stations. Check the static, and that a dead one says "is off air" and moves on.
- [ ] **Your own folder.** Esc, Radio, "Add a music folder", pick a folder with music. It should start in the middle of a song. Switch away with E, come back with Q: the song should have moved on. Then close the browser, reopen, and see if the folder is still there.
- [ ] **Station search.** Esc, Radio, type `hit radio` or `deep house`, press Search, click a result. It should play and stay in your list after a reload.
- [ ] **The mix.** At 120 km/h, is the music clearly on top of the engine? If not, tell Claude the values you like from Esc, Radio (Radio volume) and Esc, Sound (Engine and tyre volume).
- [ ] **Do you like the stations?** The list leans towards tasteful rather than chart music.

## Phase 4

1. **Frame rate in the densest place** (this decides if phase 4 is done). Start the game: it begins downtown. Drive around there for two minutes and watch the counter in the top right corner. It should stay at 60. If it does not, note the number, then try Esc, Graphics: Shadow sharpness "Soft and fast", then Detail distance 0.6, then Render scale 0.8, and tell me which one fixed it.
2. **Districts.** In the City menu go to `ZAC` and drive out of downtown. Do the areas feel different enough?
3. **Hitting things.** Drive into a building and a parked car at about 40 km/h. It should bump, not launch the car.

## Phase 5

1. **Frame rate in the rain, downtown, at night.** This is the heaviest picture in the game. Esc, Time and weather: Time of day 22:00, Weather "Storm". Drive two minutes and watch the counter. If it drops under 60, switch off "Reflections on wet roads" and tell me both numbers.
2. **The look.** Same settings, all three cameras (C). Is it good enough to screenshot? Too dark, too bright, too much neon?
3. **Windscreen.** In the cockpit: do the drops and wipers feel right, or do they get in the way?
4. **Sound.** Rain, tyre spray, wipers and thunder against the radio. Volume is under Sound, "Rain and thunder volume".
5. **Wet road.** Brake hard from 100 km/h in the storm. It should slide on noticeably longer but stay calm.

## Phase 6

1. **Frame rate at rush hour.** Esc, Traffic: "How many cars" to the far right. Time and weather: 17:00. Drive downtown for three minutes and tell me the lowest number on the counter.
2. **The feel of the traffic.** Is 50 percent the right amount to start with? Do the others drive too slowly or too politely?
3. **Being a nuisance.** Stop in the middle of a street, then of a junction, for a minute. The others should wait, go round, and sort themselves out after you leave.
4. **A bump.** Drive into a standing car at 30 km/h. It should stop you softly. Tell me if it feels harsh.
5. **Night.** Do the headlights of oncoming cars look good or do they dazzle?

## Phase 7

1. **Frame rate with everything on.** Esc, People: "How many people" to the far right, Traffic to the far right, time 12:00, downtown. Lowest number on the counter over three minutes?
2. **Does midday feel busy and 3 am quiet?** Tell me if 50 percent is the right start for the slider.
3. **Drive along a pavement** at walking speed and then fast. People must step aside. Tell me if it ever looks cruel instead of calm.

## Phase 8

1. **The phase's real test.** Start the game, take any highway (the wide road with the green strip in the middle) and stay on it for about 15 minutes at 110 km/h or more. You should pass three kinds of land, a small town, and arrive in a city that feels different. Does it feel like a trip, or is it too long or too empty?
2. **Frame rate** in a forest and when a new city comes into view. Lowest number on the counter?
3. **Stop for petrol.** Follow a "FUEL" sign, take the exit, park, go back on the road. Is the ramp comfortable?
4. **Leave the road** in the hills or the desert. The car should bounce around but never fall through the ground.
5. **Night drive.** Country roads have no lamps. Are your headlights enough?

## Phase 9

Start it the new way: double-click `Endless Drive.cmd` in the project folder. The first start takes a minute.

1. **Does the app start work?** It was written for Windows but only tested on Linux. A black window opens, then the game in its own window. Settings from `npm run dev` do not carry over, because the address is different.
2. **Real frame rate, the most important check.** Esc, Graphics: switch "Keep it smooth" off, Quality "High". Drive downtown at 17:00 with traffic and people to the far right, once dry and once in a storm at night. Tell me the lowest number each time. If it is under 60, try Medium and tell me that number too.
3. **Keep it smooth.** Switch it on again with the same settings. Does the game stay smooth, and can you see the picture getting softer?
4. **One hour of driving.** This decides if version 1 is done and if we go on to Godot. Two hours were only simulated. Is it fun? What made you stop?
5. **The four cars.** Esc, Car. Drive each for five minutes. Sports car: too nervous? Taxi: too slow? 4x4: good in the hills? Press T to change a car, then "Copy my changes" and paste it to me.
6. **Engine sounds, horn and indicator click.** Does each car sound like itself? Which one gets annoying after ten minutes?
7. **Cockpit.** C twice. Can you read the dials? Is the seat at the right height (Esc, Cockpit)?
8. **Controller.** B is cruise control, pressing the left stick is the horn, pressing the right stick is photo mode.
9. **Photo mode.** P. Take a picture and check it is in your downloads.
