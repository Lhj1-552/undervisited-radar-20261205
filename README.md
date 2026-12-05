# Undervisited Radar

[![make.fun · u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)
[![rank](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/Lhj1-552/undervisited-radar-20261205/rank.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)
[![reward](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/Lhj1-552/undervisited-radar-20261205/reward.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)

Entry for [make.fun's "Undervisited Radar: Rank the Next Roblox Breakout" bounty](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4): an offline program that reads one snapshot of Roblox game records and ranks the games under 25,000 total visits most likely to pass 100,000 visits within the next 30 days.

## How it works

`main.ts` (Node 22, standard library only, no network, no randomness) reads one snapshot from `MAKEFUN_INPUT_DIR` (default `/input`, one `<id>.in`) and writes `{"ranked": [...]}` to `MAKEFUN_OUTPUT_DIR` (default `/output`) as `<id>.out`.

1. **Spike-proof growth.** Each game's daily growth is a Theil–Sen slope over `log(1 + daily visits)` on its post-release days, with the fitted level at the last day. The median pairwise slope cannot be moved by a 1–3 day spike, so spiky games are not mistaken for growers.
2. **30-day projection.** Projected gain = fitted level × `35 · exp(9.5 · slope)`, scaled by staying power from the average session length (centred on 12 minutes, clamped to 0.6–1.6). Games launched inside the window get their slope shrunk in proportion to the history available; launches with under 7 days of history get no growth credit — a single day says nothing about whether growth lasts.
3. **Gate and cap.** A game is listed only when its projected total reaches 100,000 visits. Platform drift (established games' visits in the last 3 days over the first 3) sets the week type: below 0.92 the week is dead and the answer is empty; a viral week (drift above 1.18) lists up to 10, a normal week up to 9, a quiet week up to 6 — extra picks dilute the score, so quiet weeks stay short.

Constants were calibrated against the kit's 12 practice snapshots with known 30-day outcomes.

## Run it

```sh
MAKEFUN_INPUT_DIR=./in MAKEFUN_OUTPUT_DIR=./out node main.ts
```

## Verification

- Kit checker on all 13 public examples: **13/13 pass** (ex1 1.000; p01 0.613, p02 0.613, p03 0.704, p04 0.699, p05 0.637, p06 0.412, p07 0.703, p08 0.863, p09 0.640; p10–p12 1.000 with the correct empty list).
- `grade-local --driver process`: **score 100, 13/13 tests passed**, L1 regrade reproduced.
- Deterministic: two runs on the same input write identical bytes. Runtime ~170 ms per case including Node startup (cap 2 s).
- Edge cases all exit 0 with a valid answer: empty games list, all games ineligible, malformed JSON, all-zero daily visits, a 340-game snapshot, missing input directory.

## License

MIT — see [LICENSE](LICENSE).
