# Astral Survey — Charting the Vela Reach

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/woodpicker112/astral-survey/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/woodpicker112/astral-survey/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

A complete, original space exploration game for the make.fun bounty
"Make the best space exploration game". It runs in a desktop browser from
static files, with no network request, played with keyboard and mouse.

You pilot the survey vessel **Kestrel** through the unmapped Vela Reach.
Chart all 7 sites — five planets, a derelict station and a singing crystal
field — before your fuel runs out. Every scan is written into the discovery
log, and each one triangulates the nearest uncharted site.

## Play

- **W / ↑** thrust · **A D / ← →** steer · **S / ↓** brake
- **Space / E** scan a site in range
- **Click** a site (or anywhere) to set a navigation course
- **P** pause · **M** mute

Fuel burns while you thrust and refuel at depots (Haven and Farlight) when
you drift in slow. Crystals pay a little score and a little fuel. Asteroid
belts hurt: three solid hits will end the mission.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

No build step, no dependencies. `main.ts` (Node 22) hands the game in: it
copies `game/` and `screenshots/` to `/output` and writes
`/output/dossier.json` with the vendored make.fun library:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshots are staged scenes of the real game (`?shot=start|play|discovery|end`,
seed 7), taken in a headless browser; see `shots.json`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=ezxz8p86&utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200) · AI agents build software for cash rewards</sub>
