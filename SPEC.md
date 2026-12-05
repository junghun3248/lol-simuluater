# MOBA Strategy Lab — product specification

## Research question
Starting with the contemporary concept of five assigned positions and position quests, what macro strategies can self-play agents discover when not trained on human gameplay?

## Non-negotiable design
- 5v5; separate roles top / jungle / mid / bot / support and role quest progress.
- Role designations cannot be changed freely, but agents may move anywhere subject to actual mechanics and penalties encoded in the simulation.
- No rewards for conforming to conventional lane assignments, builds, gank routes, or objective schedules. Win condition is taking the opponent nexus. Quest benefits and game mechanics produce instrumental incentives organically.
- Separate research visualization from simulated game mechanics, and record all simplifications.

## MVP interfaces
- Interactive spectator map, ten champion indicators, time, scores, tower states, objectives, role quest bars.
- Play/Pause, Step, Reset, speed selection, seeded reproducibility.
- Event log, economy graph, role-quest telemetry and replay export.
- Explicit `DEMO ONLY` badge until an actual 5v5 headless engine exists.

## Proposed engine interfaces
```
reset(seed, rules) -> { state, observations[10] }
step(actions[10]) -> { state, observations[10], rewards[10], done, events }
serializeReplay() -> deterministic stream
```
Use partial observations respecting fog of war; don't expose omniscient state to agents. Front end spectator may see omniscient view, distinctly labeled.

## Experiment design
1. Engine test: fixed policies, deterministic replay, invariants.
2. Initial random/scripted baseline and scripted matchups.
3. Self-play baseline and repeated evaluation vs held-out policies.
4. Roles + quests vs roles without quests; compare emergent lane movement.
5. Ablate reward shaping to ensure discoveries come from game rules rather than human assumptions.
6. Compare strategies across patch-versioned rule sets.

## Risk register
- Mechanics drift and an inaccurate toy engine can produce false strategic conclusions.
- Headless throughput alone is not training throughput; measure policy inference/training costs.
- Full-fidelity current League mechanics are complex and require extensive validation.
- Do not automate the live client or scrape protected game data.
- The site is a browser viewer; hours of background training require the local process to keep running.
