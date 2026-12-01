[![best-survival-game-20261130-2200](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/vickyair1/emberfall/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/vickyair1/emberfall/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)

# EMBERFALL — Survive the Ashen Wilds

A complete, original survival game that runs offline in desktop Chrome from its own files. An entry for [make.fun's "Make the best survival game" bounty](https://make.fun/bounty/best-survival-game-20261130-2200).

You wake in a clearing as the sun climbs. Chop wood, mine stone, pick berries — and before dusk, raise a campfire and walls, because when night falls the wolves come hunting. Survive the night, and the next one brings a bigger pack.

## What is in the game

- **A full day/night cycle**: 80 seconds of daylight, dusk, 50 seconds of night, dawn — with a sun/moon dial, warm dusk light, and real darkness at night broken only by your firelight.
- **Health and hunger**: both drain for real — hunger empties over five minutes, starvation eats your health, and a lit campfire slowly heals you.
- **Gathering**: chop trees for wood, mine rocks for stone, pick berries from bushes that regrow; every swing is aimed with the mouse.
- **Building**: campfire (5 wood + 3 stone, heals you and burns wolves that come too close), wooden wall (4 wood, wolves chew through it), spike trap (3 wood + 2 stone, hurts anything that steps on it). Keys 1–3 pick a blueprint, click to place.
- **The threat**: wolves hunt in packs that grow every night — 3 on night one, more after — faster and bolder each day, with a lone wolf stalking the midday from day two. Slain wolves drop meat.
- **Score**: days survived, wolves slain, resources gathered, structures built — with a game-over screen that shows it all and keeps your best score.
- **Synthesised sound, no audio files**: chops, clinks, growls, howls and a nightfall sting made live with WebAudio. **M** quiets it entirely.
- **Keyboard and mouse**: WASD/arrows to move, click to swing the axe, 1–3 to build, F to eat, P to pause.
- **Deterministic screenshot scenes**: open with `?shot=start|day|night|end&seed=1` to replay a fixed scene.

## Play it

Serve `game/` with any static server and open `index.html` — no install, no network.

## Files

- `main.ts` — the handover program; `vendor/makefun-game.ts` is the kit's file, unchanged.
- `game/` — the playable game as static files: `index.html`, `style.css`, `config.js` (all tuning in one place), `random.js` (seeded RNG), `world.js` (generation, day/night, gathering, building, wolves, scoring), `render.js` (camera, lighting, HUD, panels), `input.js`, `audio.js` (WebAudio synth), `shots.js` (deterministic screenshot scenes with autopilot), `main.js` (loop and screens).
- `screenshots/` — four real renders of the game's own code: night at the campfire with a wolf closing in, daytime gathering, the title screen, and game over.
