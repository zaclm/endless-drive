# Design notes: read this first after a compact

This folder keeps what Zac asked for and where the work stands, so nothing depends on the memory of a chat.

## What Zac asked for (Dec 26, 2026, his own words)

> still doesn't look like gta 6 need to be so realistic looking like real life with everything search gta 6 cars and see how good they look and the world around them i want that level of realism ,
> and after that satrt the next phase wich is Add 50 special NPC with deep background that they interact with the player an each other's, first create the the background and how they look and behave then you cna start adding them to the game vbut add them as a mode not as the game , create a folder and write this down so even when it compact is still available

In order:

1. **Realism.** Look at GTA 6 (cars and the world around them) and bring this game as close as possible, with everything.
2. **50 special characters.** Deep backgrounds. They interact with the player and with each other.
   1. First write who they are, how they look and how they behave.
   2. Only then add them to the game.
   3. They are a **mode**, not the game: the normal game stays as it is.

## Standing rules from Zac

- "Merge into main only when I say so." Work happens on `autopilot`.
- "pls go easy on my laptop": heavy jobs one after another, low priority, limited cores.
- No missions, score, police, damage, fuel or fail states, in the new mode either (CLAUDE.md, rule 2).
- 60 fps at 1080p on his RTX 3050 laptop.

## Files here

- `README.md`: this page, with the state of the work.
- `realism.md`: what GTA 6 does, what this game does, and the list of gaps.
- `people/`: the 50 characters, one file per circle, who knows whom, what they say to each other. Written by `node scripts/cast.ts` from `src/sim/cast/`, so change the texts there, not here.

## State

- [x] Realism: study
- [x] Realism: cars
- [x] Realism: light, streets, plants
- [x] Realism: people
- [x] Characters: written (50 people, 104 conversations, 24 words you can carry from one to another)
- [x] Characters: mode in the game ("The Neighbourhood")

## The Neighbourhood, in short

- Main menu, "The Neighbourhood". "Drive" is the plain game, without any of them. Menu page "Neighbourhood": who you have met, and the switches.
- They have a day of their own: where they are and what they do depends on the hour. They visit each other, talk, walk home, sit on benches. Nobody appears or vanishes in view.
- Stop beside somebody: T (or B on a controller) talks, 1 to 4 answers. They remember you. Each tells one piece of their story per visit.
- Some ask you to pass on a word. If you do, those two talk about it later on, and you may be there to hear it. No list, no marker, no reward, nothing goes wrong if you forget (CLAUDE.md, rule 2).
- Horn, speeding, rain and night: they have something to say about it. Close friends wave.

| Where | What |
| --- | --- |
| `src/sim/cast/cafe.ts`, `harbour.ts`, `downtown.ts`, `homes.ts`, `nights.ts` | The fifty: past, wish, secret, looks, day, ties, lines |
| `src/sim/cast/chats.ts` | What they say to each other, and the words you can carry |
| `src/sim/cast/places.ts`, `neighbourhood.ts` | Their places, and where those are in any city |
| `src/sim/cast/town.ts` | How they live: hours, ways, visits, talks, reactions |
| `src/sim/cast/talk.ts`, `memory.ts` | The talk with you, and what stays |
| `src/game/castWorld.ts`, `src/ui/castUi.ts` | Drawing, signs, benches; names, lines, talk panel, notebook |
| `art/cast.py`, `art/figures.py` | Their bodies. `art/.venv/Scripts/python art/cast.py` writes `public/people/cast.bin`; finished bodies are kept in `art/build/cast`. All fifty take half an hour in one go; `cast.py rosa dani ...` builds some, so three can run at once |

To change somebody: edit them in `src/sim/cast/`, run `node scripts/cast.ts`, then `art/cast.py` if their looks changed, then `node --test tests/unit/cast.test.ts`.
