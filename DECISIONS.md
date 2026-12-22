# Decisions made while Zac was away

Simplest option that fits PLAN.md, newest phase last. Change any of them.

## Phase 0

- **No test library.** Unit tests use Node's built-in test runner, which runs TypeScript directly (Node 22.18 or newer). Rule 9 says not to add libraries without asking.
- **Browser tests use a globally installed Playwright**, not a project dependency. The game never needs it.
- **Type packages** (`@types/three`, `@types/node`) were added for the type checker only. They are not in the game.
- **Settings are stored in the browser's local storage** as one JSON value. Values saved by a feature that is missing are kept, not wiped.
- **Fixed 60 steps per second simulation** with smooth drawing in between, so handling is the same at any frame rate.
