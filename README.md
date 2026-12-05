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
