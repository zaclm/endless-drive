# Checks only Zac can do

## First: the new look

The game was rebuilt to look much better, but no graphics card has ever run it here. These five checks decide what comes next.

1. **Install it.** (Passed Dec 24, 2026: Zac says it looks good.) Double-click `Endless-Drive-Setup.exe`. Windows may say "Windows protected your PC": click More info, then Run anyway. It says that about every program without a paid certificate. The game starts by itself and has an icon on the desktop.
   - The very first start can stay on the loading screen for a minute while the graphics card gets ready. Later starts are quick.
   - Esc, Graphics shows "Drawn by". It should name your NVIDIA card. If not, tell me what it says.
   - Settings from the browser version do not carry over.
   - If the screen stays white or black, press F11 once and tell me. Full screen together with DirectX is the one thing that could not be checked here.
2. **High, then Ultra.** (Passed Dec 25, 2026: both clean. White lines on the horizon found and fixed. The fix only reached Zac's laptop on Dec 26, so look at the horizon once more.) Esc, Graphics, switch "Keep it smooth" off. Drive downtown for a minute on each, by day, at night and in the rain. No black boxes, nothing missing, nothing flickering? A screenshot helps most.
3. **Frame rate.** (Passed Dec 25, 2026: High and Ultra both stay above 60 downtown.) Top right shows frames per second and, if the browser allows it, "card" with the milliseconds the graphics card needs. Tell me both numbers for High and Ultra. Under 16 ms means 60 fps.
4. **Keep it smooth** back on. (Passed Dec 25, 2026: settles at a steady rate.) Does it settle at a steady rate?
5. **Taste.** (Passed Dec 25, 2026: Zac likes it as it is.) Too dark, too bright, too much blur, too shiny? Motion blur, glow and contact shadows each have their own setting under Graphics.

> Dec 23, 2026: Zac tried phases 0 to 3 and said everything seems to work. The items below for those phases stay open only where you want to tune something.

Start the game from its desktop icon.

## New on Dec 26, 2026: closer to real, and the Neighbourhood

1. **The look.** Drive ten minutes by day, towards evening and in the rain. What still looks like a game to you? Name the thing (cars, trees, people, road, houses), then I know where to go on.
2. **Sharp enough?** The picture is now put together from smaller ones. If it seems soft or leaves trails behind cars, set Graphics, "Smooth edges" to "Best" and tell me which you like better.
3. **The Neighbourhood.** Main menu. You stand in front of Little Rosa. Stop beside somebody, press T, answer with 1 to 4. Do the texts and the people feel right?
4. **Listening.** Stand still in front of the café for two minutes. Two of them should start talking to each other. Is it too much, too little, readable?
5. **The camera** goes to the face while you talk. Nice, or would you rather stay behind the car? (Switch in the menu, page Neighbourhood.)
6. **Controller:** B talks and answers, the D-pad moves the mark up and down.

## New on Dec 26, 2026: water, highway, effects

1. **Water.** Drive to a harbour (white railings, boats) and to the sea. Does the water look right to you by day and at night?
2. **Boats.** Try to drive into a harbour. You should stop at the edge. If you get in anyway, you should be back on the road within a second.
3. **Highway.** Main menu, "Drive on the highway", or Esc, "To the highway". Also follow the green sign at the top left from downtown.
4. **Shops.** Do the names still repeat too much?
5. **Effects and speed.** Graphics is set to your card's standard once more, so set your own choice again if you had one. Drive downtown and along a harbour and tell me the lowest number on the counter.
6. **4K.** Esc, Graphics, preset "4K". Expect about 20 pictures a second: it is meant for photos. Is it visibly nicer on your screen?

## Phase 0

- [x] **Real frame rate.** (Covered Dec 25, 2026 by check 3 above: High and Ultra stay above 60 downtown.) This was built on a machine with no graphics card, so 60 fps on the RTX 3050 is not confirmed.
  1. Open the game full screen at 1080p (F11).
  2. Look at the counter in the top right for 30 seconds. It should sit at your screen's refresh rate (60 or more).
  3. If it does not, check `chrome://gpu` says "Hardware accelerated" and that Windows uses the NVIDIA card for Chrome.

## Phase 1

- [x] **Car feel (this is the phase's real test).** (Passed Dec 25, 2026: feels good.) Run `npm run dev` and open the game with `?map=pad` at the end of the address and drive figure eights for ten minutes.
  1. Try 50 km/h and 180 km/h, hard braking, and a handbrake turn.
  2. Press T and move the sliders while driving. Start with Front grip, Rear grip, Fast steering and Steering speed.
  3. If you find numbers you like, press "Copy my changes" and paste them to Claude to make them the standard.
- [x] **Xbox controller.** (Passed Dec 25, 2026: all good.) Plug it in, press a button. Left stick steers, RT gas, LT brake/reverse, A handbrake, Y camera, X headlights, View puts the car upright, Menu pauses. Check the steering is not too twitchy (Esc, Controls, Steering sensitivity) and that it vibrates in slides.
- [ ] **Steering wheel and pedals.** (Untested, Dec 25, 2026: Zac has no wheel.) Esc, Controls. Choose "Steering wheel". For Steer left, Steer right, Accelerate and Brake: click the box in the right column, then turn or press all the way. Watch the three bars at the top move. Tell Claude the wheel model.
- [x] **Engine and tyre sound.** (Passed Dec 25, 2026: sounds good.) Only checked that sound comes out, not whether it is pleasant. Listen at idle, at full throttle, while cruising and in a slide. Volume is in Esc, Sound.
- [x] **Cameras.** (Passed Dec 25, 2026: all good.) Press C for hood and cockpit. Check that chase camera movement is comfortable.

## Phase 2

- [x] **Smoothness on your laptop.** (Passed Dec 25, 2026: smooth.) Drive a highway for ten minutes at 150 km/h or more. Watch the "worst" number in the top right: it should stay under about 20 ms. If you feel hitches, note the city code and lower Esc, Graphics, Draw distance to see if they stop.
- [x] **Do the roads feel right?** (Passed Dec 25, 2026: nothing to change.) Check road width, curve sharpness and how often junctions come. Say if you want longer blocks, more curves or more highways.

## Phase 3

No radio host could be reached from the build machine. Everything below was tested against stand-in stations only.

- [x] **Which stations are really on air.** (Done Dec 25, 2026: SomaFM refused all eight of its stations, so they were replaced. All 15 now play.) In a terminal in the project folder run `npm run radio:check`. It prints ON AIR or DEAD for all 15. Paste the result to Claude so dead ones can be replaced.
- [x] **The phase's real test.** (Passed Dec 26, 2026 with the new list.) Start the game, then without opening the menu press E until you have heard five different internet stations. Check the static, and that a dead one says "is off air" and moves on.
- [ ] **Your own folder.** (Untested, Dec 25, 2026: Zac has no music files at the moment.) Esc, Radio, "Add a music folder", pick a folder with music. It should start in the middle of a song. Switch away with E, come back with Q: the song should have moved on. Then close the browser, reopen, and see if the folder is still there.
- [x] **Station search.** (Passed Dec 25, 2026. Zac keeps it as it is, dead results included.) Esc, Radio, type `hit radio` or `deep house`, press Search, click a result. It should play and stay in your list after a reload.
- [x] **The mix.** (Passed Dec 25, 2026: just right.) At 120 km/h, is the music clearly on top of the engine? If not, tell Claude the values you like from Esc, Radio (Radio volume) and Esc, Sound (Engine and tyre volume).
- [x] **Do you like the stations?** (Passed Dec 26, 2026 with the new list.) The list leans towards tasteful rather than chart music.

## Phase 4

1. **Frame rate in the densest place** (Covered Dec 25, 2026 by check 3 at the top: above 60 downtown on High and Ultra.) (this decides if phase 4 is done). Start the game: it begins downtown. Drive around there for two minutes and watch the counter in the top right corner. It should stay at 60. If it does not, note the number, then try Esc, Graphics: Shadow sharpness "Soft and fast", then Detail distance 0.6, then Render scale 0.8, and tell me which one fixed it.
2. **Districts.** (Passed Dec 26, 2026: clearly different, after mid-rise and downtown were rebuilt.) In the City menu go to `ZAC` and drive out of downtown. Do the areas feel different enough?
3. **Hitting things.** (Passed Dec 26, 2026: soft and fine.) Drive into a building and a parked car at about 40 km/h. It should bump, not launch the car.

## Phase 5

1. **Frame rate in the rain, downtown, at night.** (Passed Dec 26, 2026: stays above 60.) This is the heaviest picture in the game. Esc, Time and weather: Time of day 22:00, Weather "Storm". Drive two minutes and watch the counter. If it drops under 60, switch off "Reflections on wet roads" and tell me both numbers.
2. **The look.** (Passed Dec 26, 2026: loves it.) Same settings, all three cameras (C). Is it good enough to screenshot? Too dark, too bright, too much neon?
3. **Windscreen.** (Passed Dec 26, 2026: feels right.) In the cockpit: do the drops and wipers feel right, or do they get in the way?
4. **Sound.** (Passed Dec 26, 2026: much better, after driving fast was made quieter inside the car.) Rain, tyre spray, wipers and thunder against the radio. Volume is under Sound, "Rain and thunder volume".
5. **Wet road.** (Passed Dec 26, 2026: feels right.) Brake hard from 100 km/h in the storm. It should slide on noticeably longer but stay calm.

## Phase 6

1. **Frame rate at rush hour.** (Passed Dec 26, 2026: stays above 60.) Esc, Traffic: "How many cars" to the far right. Time and weather: 17:00. Drive downtown for three minutes and tell me the lowest number on the counter.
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

1. **Full screen and quitting.** F11 switches full screen. Quit is in the main menu and under Esc. Does Alt+Tab work without trouble?
2. **Real frame rate, the most important check.** Esc, Graphics: switch "Keep it smooth" off, Quality "High". Drive downtown at 17:00 with traffic and people to the far right, once dry and once in a storm at night. Tell me the lowest number each time. If it is under 60, try Medium and tell me that number too.
3. **Keep it smooth.** Switch it on again with the same settings. Does the game stay smooth, and can you see the picture getting softer?
4. **One hour of driving.** This decides if version 1 is done and if we go on to Godot. Two hours were only simulated. Is it fun? What made you stop?
5. **The four cars.** Esc, Car. Drive each for five minutes. Sports car: too nervous? Taxi: too slow? 4x4: good in the hills? Press T to change a car, then "Copy my changes" and paste it to me.
6. **Engine sounds, horn and indicator click.** Does each car sound like itself? Which one gets annoying after ten minutes?
7. **Cockpit.** (Passed Dec 25, 2026 with the Phase 1 camera check.) C twice. Can you read the dials? Is the seat at the right height (Esc, Cockpit)?
8. **Controller.** (Passed Dec 25, 2026 with the Phase 1 controller check.) B is cruise control, pressing the left stick is the horn, pressing the right stick is photo mode.
9. **Photo mode.** P. Take a picture and check it is in Pictures, Endless Drive.
10. **Your music folder.** (Untested, see Phase 3.) Esc, Radio, add a folder. After closing and starting the game again, is it still there?

## Five looks (Dec 30, 2026)

1. **Frame rate, the most important one.** Esc, Graphics, Quality "High", "Keep it smooth" off. Downtown at noon, then at 22:00 in the rain. Lowest number on the counter?
2. **Cars.** Press C until you sit inside and look around in all four cars. Which cabin looks least like a real car, and what gives it away?
3. **Trees.** Drive through three neighbourhoods. Do you see the trees change shape as you come closer?
4. **Faces (new heads since the evening of Dec 30).** The Neighbourhood, talk to five people, among them one with a beard and one with a hat. Who looks right, who looks strange? Look at the eyes when they blink and at the mouth when they talk.
5. **Light.** Same street at 9:00, 13:00, 17:30 and 22:00. Too dark, too bright, or right? The slider is "Light from walls and streets" under Graphics.
