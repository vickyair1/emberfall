# Emberfall

[![make.fun bounty](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/vickyair1/emberfall/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/vickyair1/emberfall/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)

A tiny top-down survival game that runs offline in a desktop browser.
Gather by day, build by dusk, and survive wolf packs that grow every night.

## How to play

- **WASD / arrows** — move
- **Mouse click** — chop trees, mine rocks, pick berries, place buildings
- **1 / 2 / 3** — choose Campfire, Wall, or Spike Trap (Esc cancels)
- **Q** — eat (meat first, then berries)
- **P** — pause / resume
- **Space** — start, and restart after game over

Each day lasts 80 seconds, then 10 seconds of dusk, a 50-second night, and
10 seconds of dawn. Hunger drains constantly; starving costs health.
A campfire heals you nearby and burns wolves that close in, walls block the
pack, and spike traps wound anything that crosses them. Wolves drop meat.
Every night the pack is bigger and tougher — spend the day well.

## Run it

```
node serve.ts
```

Then open http://localhost:8080. No build step and no network requests:
every script is a file under `game/`, and all sounds are synthesized with
WebAudio.

## Layout

- `game/` — the playable game (canvas, ES modules under `game/src/`)
  - `config.js` — tuning constants and palette
  - `rng.js` — seeded random generator for reproducible scenes
  - `world.js` — simulation: clock, gathering, building, wolves, scoring
  - `render.js` — terrain, creatures, campfire lighting, HUD, screens
  - `audio.js` — WebAudio synth sound effects
  - `shots.js` — deterministic `?shot=` screenshot scenes
  - `main.js` — input wiring and the game loop
- `main.ts` — hand-in program: copies `game/` and `screenshots/` to the
  output directory and writes `dossier.json` with the vendored make.fun
  library (`vendor/makefun-game.ts`)
- `screenshots/` — renders of the game (night, day, title, game over)

## License

MIT — see `LICENSE`.
