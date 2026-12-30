# Granite & Ice

[![make.fun bounty](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/htd-muse-lab/granite-and-ice/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/htd-muse-lab/granite-and-ice/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)

A complete curling match in your browser. You throw red. The house is waiting.

An original top-down curling game that runs fully offline as static files —
no build step, no dependencies, no network requests.

## Play

Open `game/index.html` in any desktop browser (double-click works; it also
runs from `file://`).

- **Aim** — mouse, or `A` / `D`. The dotted line previews the curl.
- **Weight** — hold `Space` or the Throw button to charge, release to
  deliver. `W` / `S` or the mouse wheel fine-tunes.
- **Curl** — `Q` / `E` sets the handle (out-turn / in-turn). More handle
  means more bend late in the shot, just like real ice.
- **Sweep** — hold the mouse or `Space` while your stone slides. Sweeping
  lowers friction, so the stone runs farther and straighter.
- **Match** — four stones each per end, four ends, alternating first stone.
  The closest stone to the button scores one point for every stone closer
  than the rival's best. Blank ends and steals included.

The rival skip draws to the button, plays around guards, and throws
takeout weight when you sit shot stone. Hide behind a guard, freeze to a
stone, or clear the house — the strategy is real curling strategy.

## What's inside

| Path | Purpose |
| --- | --- |
| `game/index.html` | Page, scoreboard and controls |
| `game/style.css` | Layout and styling |
| `game/game.js` | Physics, rendering, rival AI, match flow |
| `main.ts` | Hands the game in: copies game/ and screenshots/ to /output, writes dossier.json |
| `vendor/makefun-game.ts` | make.fun kit library (unchanged), builds the dossier |
| `serve.ts` | Local static server for play-testing |
| `screenshots/` | Screenshots of the game in play |
| `LICENSE` | MIT |

## Dossier

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
# writes out/game/, out/screenshots/ and out/dossier.json
node serve.ts   # play locally at http://localhost:8080
```

## Physics notes

- Constant ice friction; sweeping reduces it in front of the stone.
- Curl acceleration grows as the stone slows, so the bend comes late.
- Stone-to-stone collisions are elastic with lively granite restitution.
- Stones crossing the back line or side lines are removed from play.
