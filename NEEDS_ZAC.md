# Checks only Zac can do

Start the game with `npm install` once, then `npm run dev`. Use Chrome or Edge.

## Phase 0

- [ ] **Real frame rate.** This was built on a machine with no graphics card, so 60 fps on the RTX 3050 is not confirmed.
  1. Open the game full screen at 1080p (F11).
  2. Look at the counter in the top right for 30 seconds. It should sit at your screen's refresh rate (60 or more).
  3. If it does not, check `chrome://gpu` says "Hardware accelerated" and that Windows uses the NVIDIA card for Chrome.
