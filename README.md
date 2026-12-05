# MOBA Strategy Lab

A local-first, unofficial 5v5 MOBA strategy self-play simulator and spectator dashboard. **Not** a League of Legends client, bot, or Riot API integration.

## Goals
- Assign the five roles (top, jungle, mid, bot, support) and configurable role-quest objectives; never prescribe optimal routes, item builds, or rotations.
- Explore learned macro decisions with a simplified, auditable simulation model and repeated self-play. Do not claim discovered strategies work in the live game without external validation.
- Watch simulated match states, map positions, role-quest progress, team economy and events in a local browser.

## Start the demo
Requires Node.js 20+. No API keys or external dependencies are required.

```bash
node server.mjs
```
Open http://localhost:3000. Press Play to run the illustrative mock simulation, or Step to advance one tick. This starter has **no trained AI**; it is a deterministic toy simulator for the visual interface. See `AGENTS.md` for the project goals and `SPEC.md` for the experiment design.

## Headless simulation

Run `npm test` for engine and demo checks. The browser still runs the starter demo. For scripted experiments, import the separate headless engine in Node.js:

```js
import { createMatch, waitActions } from './src/match.mjs';

const match = createMatch(42, { maxTicks: 1800 });
const { observations } = match.snapshot();
const actions = waitActions();
actions[0] = { type: 'move', x: 28, y: 43 };
const result = match.step(actions);
const replay = JSON.parse(match.serializeReplay());
```

Player order is blue then red, each in top, jungle, mid, bot, support order. Each player supplies one action per tick. Use `wait`, `move` (coordinates from 0 to 100), `attack` (a visible target ID within range), or `recall`. Policies can use their own entry in `observations`. The full `state` is for spectators or evaluation. Replay a match by creating it with the recorded seed and tick cap and applying each frame's actions in order.

### Abstract rules (abstract-1)

- Teams share circular vision. Movement is unobstructed and combat uses range checks with seeded damage variation.
- Each lane spawns one aggregate minion per side every 20 ticks. Minions automatically move and fight, and expire after 100 ticks. Each side has one tower per lane. All three towers must fall before players can damage that side's nexus.
- Neutral camps and the river objective are stationary single-spawn targets. Defeating units grants flat gold and experience to the first player contributor in action order. Gold and experience have no spending or leveling effects yet.
- Recall is immediate when no enemy is nearby. Defeated players respawn at base after eight ticks. Nexus destruction decides the winner, while simultaneous destruction or timeout draws. Agent reward is available only on a win or loss.
- Patch-calibrated role quests, items, policy evaluation, and training are future work. The example quest JSON serves as reference material for that work.

## Key boundaries
- Role-quest thresholds and rewards change with patches. The JSON config here uses illustrative placeholders, **not verified live League values**.
- Do not automate the League client or bypass anti-cheat; do not reuse Riot copyrighted art or imply endorsement.
- Validate the abstract rules and establish scripted evaluation baselines before using them for training experiments.

## Repeat scripted matchups

Run all three pairings between group push, split pressure, and neutral-objective-first policies. Each pair plays twice per seed with sides swapped. The policies use per-player observations. The runner writes one JSON object per match with the winner, end tick, objective credit, destroyed towers, gold, and nexus HP.

```bash
node experiments/tournament.mjs 100 360 1 > matches-360.jsonl
node experiments/tournament.mjs 60 720 1001 > matches-720.jsonl
python3 experiments/summarize.py matches-360.jsonl matches-720.jsonl
```

The arguments are seed count, tick cap, and first seed. A win is worth one standings point and a draw half a point. Tick caps and seed ranges are shown separately because changing both prevents attributing differences to either one in isolation.

To compare the opening route separately from the choice to attack the neutral objective, use the optional policy names to select a pairing:

```bash
node experiments/tournament.mjs 100 360 1 route group > route-group.jsonl
node experiments/tournament.mjs 100 360 1 route split > route-split.jsonl
node experiments/tournament.mjs 100 360 1 route objective > route-objective.jsonl
```

`route` visits the same waypoint as `objective` and continues without attacking the neutral objective. The comparison changes both the attack and the time spent there. The simulator records gold and experience, and neither changes unit power in this version.

## Opening timing study

The [manuscript draft](experiments/MANUSCRIPT.md) compares objective attack, immediate departure, and a two-tick dwell against the same opponent on fresh seeds. Generate the data and analysis with:

```bash
mkdir -p opening-data
for policy in objective route dwell; do
  node experiments/tournament.mjs 150 360 2001 "$policy" group > "opening-data/$policy-group.jsonl"
done
python3 experiments/micro_analysis.py opening-data
MOBA_TRACE=1 node experiments/tournament.mjs 1 360 2001 objective group | gzip > opening-data/objective-seed2001-trace.jsonl.gz
```

The optional trace adds per-tick orders, events, positions, and unit HP. Omit it for larger batches unless full trajectories are required.

## Korean live-patch data preview

Run `node scripts/sync-patch.mjs` with Node.js 22+ and curl, then start the server and open `/patch.html`. The snapshot is pinned to KR Data Dragon 16.23.1, corresponding to patch 26.23. Check the [KR realm manifest](https://ddragon.leagueoflegends.com/realms/kr.json) and [official patch notes](https://www.leagueoflegends.com/ko-kr/news/game-updates/league-of-legends-patch-26-23-notes/) before updating the pin. Downloaded catalogs stay in the local cache. The page offers champion/spell, item, rune, summoner spell, and map lookup.

The preview applies the selected champions' level-one HP, attack damage, armor, movement speed, and attack range to a scripted match. Movement is scaled by 1/67 and attack range is mapped to 5 + range/130 on the abstract map. Basic damage keeps the seeded ±12.5% variation, uses the armor multiplier 100/(100 + armor) against champions, and is quartered against other units. Tower and minion damage uses abstract values scaled fivefold against champions before armor. Health, movement, and damage units therefore differ from the live client. Abilities, items, runes, summoner spells, growth, position quests, and patch-specific terrain and objectives still need gameplay models. The existing abstract tournament and paper use their original rules.

## Nexus-only self-play with learned spell picks

After syncing the pinned patch data, run:

```bash
node experiments/nexus-self-play.mjs 8 32001 baseline 1200 > nexus-self-play.jsonl
python3 experiments/summarize-self-play.py nexus-self-play.jsonl
```

Each role has an independently mutable action policy. The jungler always has Smite and chooses one other spell. Every other role chooses two distinct spells from Flash, Heal, Ghost, Barrier, and Ignite. Free spell slots and action weights start randomly. The engine and trainer enforce the [Summoner’s Rift role binding](https://www.leagueoflegends.com/en-us/news/game-updates/patch-25-09-notes/) for initialization, mutation, and evaluation. An action can use the unit's own condition, team vision, and its own quest progress. There are no scripted paths or demonstrations. Champion assignments use a fixed mirrored roster so the experiment can focus on action and spell selection. Each candidate plays both sides against the same archived policy on the same seed as the incumbent. Only nexus wins and losses alter fitness. A timeout is a draw, and neither quest completion nor spell use earns fitness. The held-out evaluation also compares an independently redrawn set of spells while preserving the trained action weights.

This mode models a subset of top, mid, and bot quest points using the official [26.1 rules](https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-1-notes/) and [26.9 progression changes](https://www.leagueoflegends.com/en-us/news/game-updates/league-of-legends-patch-26-9-notes/), with simplified lane geometry, roaming time, kill credit, and a one-second tick. Bot completion grants modeled gold, which currently cannot be spent. Jungle and support quest progression, turret plates, most quest rewards, and full spell mechanics require gameplay models. Spell effects use the implementation in `src/summoner-spells.mjs`, including instant modeled Ignite damage and simplified cooldowns and ranges.

## LCK/LPL champion cohorts and an external benchmark

The [Oracle’s Elixir match data](https://oracleselixir.com/tools/downloads) supplies role-specific pick counts from complete LCK and LPL games in the window starting July 22, 2026. The pinned CSV is identified by its SHA-256 in `config/pro-rosters-2026.json`. The source rows span game patches 16.14–16.17. The simulator independently uses Korean Data Dragon 16.23.1, and the training inputs still contain no human actions. The optional roster flag selects a fixed mirrored roster composed of the first, second, or third most-picked champion per role. Counts are pooled across the two leagues.

```bash
python3 experiments/pro_roster.py oracle-2026.csv champion-en_US.json 2026-07-22 2026-12-05
node experiments/nexus-self-play.mjs 6 33001 pro-1 1200 > pro-1.jsonl
node experiments/nexus-self-play.mjs 6 33001 pro-2 1200 > pro-2.jsonl
python3 experiments/reference_benchmark.py full_data_100.csv benchmark.jsonl pro-1.jsonl pro-2.jsonl
```

The benchmark CSV is `full_data_100.csv` from Jailson Barros da Silva Junior and Claudio Campelo's [League of Legends Match Data at Various Time Intervals](https://doi.org/10.5281/zenodo.8303397), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The importer keeps matches of at least 15 minutes and projects their end-of-match fields into the same schema as the simulated held-out matches. It drops original match identifiers, retains cohort and duration unit, and computes descriptive summaries per cohort. League games and reference ranked games contribute to roster selection and benchmarking respectively.

## Nexus-only termination under the Rift ruleset

The self-play runner defaults to unlimited games with coarse mechanical limits and the [26.23 Rift ruleset](experiments/RIFT_26_23.md). A numeric tick cap replays the earlier abstract benchmark configuration.

The [macro study](experiments/MACRO_STUDY.md) describes formation, multi-lane pressure, Teleport arrivals, and support-position telemetry in the unlimited runs.
