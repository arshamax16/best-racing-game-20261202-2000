# Duskline Ridge GP

[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/arshamax16/best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/arshamax16/best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

An original 3D racing game for the make.fun **best-racing-game-20261202-2000** bounty. Built with Three.js, no network, no build step — open `game/index.html` in desktop Chrome and drive.

## The game

A sunset ridge circuit. Three laps, three rival cars, one dirt shortcut through the hairpin — and the light dies as you race: golden hour on lap 1, deep dusk on lap 2, full night with headlights on lap 3.

- **Race:** 3 laps, 4 cars, lap timing (last / best / total), live position, gates that must be crossed in order for a lap to count.
- **Risk-reward:** SHIFT boosts top speed but costs handling and drains the boost meter; a dirt chord cuts the hairpin but the dirt is slow and the tyre stacks bite; going off-track onto the grass costs speed.
- **Feel:** responsive arcade driving (steer / accelerate / brake / drift with SPACE), a chase camera that looks into the corner, speed-sensitive FOV, wall scrapes that slide you along the barrier.
- **Look:** a dusk gradient sky, ridge mountains, pine forest, a grandstand crowd and floodlights at the start straight, a checkered finish line under the DUSKLINE RIDGE GP gantry.

## Controls

| Key | Action |
| --- | --- |
| W / ↑ | Accelerate |
| S / ↓ | Brake / reverse |
| A D / ← → | Steer |
| SPACE | Drift |
| SHIFT | Boost |
| R | Reset to track |
| M | Mute |
| ESC | Pause |

## Play it

Serve `game/` with any static server (for example `python3 -m http.server` inside `game/`) and open `http://localhost:8000/` — or just open `game/index.html`. Everything the game loads is a file under `game/` or a `data:` URI; it makes no network request.

## Hand-in

`main.ts` (Node 22, stdlib only) copies `game/` and `screenshots/` to `/output` and writes `/output/dossier.json` with `buildDossier` from `vendor/makefun-game.ts`.

## License

MIT — see `LICENSE`.
