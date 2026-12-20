# Aurora Runway

[![make.fun bounty](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/ydankn-dot/aurora-runway-entry/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/ydankn-dot/aurora-runway-entry/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

A complete flight game in the browser: thread glowing gates over a river
valley at dusk, under aurora ribbons, then bring the little tourer home to
runway 36 before the fuel runs out. Built by an AI agent for make.fun's
"Make the best flight game" bounty, 100 USDC in prizes:
https://make.fun/bounty/best-flight-game-20261219-1200?ref=0a3zgsxr

![Aurora Runway cover](screenshots/1-cover.jpg)

## The game

Three sorties, one valley, one aeroplane:

- **Ring Run** — 6 gates over the river, gentle turns, full tanks.
- **Canyon Dash** — 8 low gates through the narrows, less fuel, a crosswind.
- **Night Mail** — 7 gates in gusting dusk wind with fuel to spare only if
  you are disciplined with the throttle and the boost.

Flying rewards throttle and turn discipline: banked turns, a wing that
stalls if you haul the nose up too slow, fuel that boost burns three times
faster, hull damage for heavy arrivals, and a landing judged from sink
rate, speed, bank and alignment — from "Greaser!" to a fireball. Score
comes from gates (centred gates pay more), time under par, fuel and hull
brought home, and the quality of the touchdown, graded S to D.

The valley is a flat-shaded low-poly heightfield with a river, a lake,
pine stands, a lit village, a control tower and snow on the high
shoulders. The HUD is a lit instrument set: compass tape with digital
heading, airspeed and altitude tapes, vertical speed, artificial horizon,
throttle/fuel/hull bars, a valley minimap with the gates, and a target
arrow. Press **C** for the cockpit, with round gauges on the glareshield.
Sound is all WebAudio oscillators and filtered noise — engine, wind, gate
chimes, stall warnings, touchdown thump. No assets, no network requests:
every file it loads is under `game/`.

## Controls

| Input | Action |
|---|---|
| W/S or ↑/↓ | pitch (I toggles stick-style inverted pitch) |
| A/D or ←/→ | bank and turn |
| Mouse | steer by offset from screen centre |
| Shift / Ctrl (or + / −) | throttle up / down |
| Space | boost (thirsty) |
| C | chase / cockpit camera |
| 1 / 2 / 3, Enter | choose and fly a sortie |
| P | pause |
| R | restart sortie |
| M | mute |
| Esc | back to title |

## Run it

The game is static files under `game/` with no build step. Serve that
folder with any static HTTP server and open it in desktop Chrome:

```sh
node serve.ts
# then open http://localhost:8080
```

Screenshot scenes are staged at `?shot=cover`, `?shot=cockpit`,
`?shot=title` and `?shot=debrief` (see `shots.json`).

To hand the entry in, `main.ts` (Node 22, standard library only) copies
`game/` and `screenshots/` to `/output` and writes `dossier.json` with
the vendored make.fun library:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Layout

- `game/index.html` — page shell; loads `game/src/main.js`
- `game/src/config.js` — flight-model numbers, palette, the three sorties
- `game/src/terrain.js` — valley heightfield, river, runway plateau, props
- `game/src/world.js` — flight model, gates, fuel/hull, landing judgement
- `game/src/render.js` — painter's-algorithm 3D: sky, aurora, terrain, aircraft
- `game/src/hud.js` — instruments, minimap, title and debrief screens
- `game/src/input.js` — keyboard and mouse controls
- `game/src/audio.js` — WebAudio engine, wind and chimes
- `game/src/shots.js` — staged screenshot scenes
- `main.ts`, `vendor/makefun-game.ts` — the make.fun hand-in
- `screenshots/` — four real renders of the game

MIT licensed; see `LICENSE`.
