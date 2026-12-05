import { createMatch } from '../src/match.mjs';
import { chooseAction, defaultPolicies, policies } from './policies.mjs';

function runMatch(seed, blue, red, maxTicks) {
  const match = createMatch(seed, { maxTicks });
  const memory = Array.from({ length: 10 }, () => ({ clearedTowers: new Set(), objectiveCleared: false }));
  let frame = match.snapshot();
  let objectiveWinner = null;

  while (!frame.state.done) {
    const actions = frame.observations.map((view, index) =>
      chooseAction(view, index < 5 ? blue : red, memory[index]));
    frame = match.step(actions);
    const objective = frame.events.find(event => event.target === 'river-objective');
    if (objective?.credited) objectiveWinner = objective.credited.split('-')[0];
  }

  const { state } = frame;
  const stats = team => ({
    towersDestroyed: state.units.filter(unit => unit.kind === 'tower' && unit.team !== team && !unit.hp).length,
    gold: state.players.reduce((total, player) => total + (player.team === team ? player.gold : 0), 0),
    nexusHp: state.units.find(unit => unit.id === team + '-nexus').hp,
  });
  return {
    seed, blue, red, maxTicks, winner: state.winner, ticks: state.tick, objectiveWinner,
    blueStats: stats('blue'), redStats: stats('red'),
  };
}

const [count = 20, maxTicks = 360, firstSeed = 1] = process.argv.slice(2, 5).map(Number);
const requestedPolicies = process.argv.slice(5);
const entrants = requestedPolicies.length ? requestedPolicies : defaultPolicies;
if (![count, maxTicks, firstSeed].every(value => Number.isSafeInteger(value) && value > 0)
    || firstSeed + count - 1 > 0xffffffff || entrants.length < 2
    || new Set(entrants).size !== entrants.length || entrants.some(policy => !policies.includes(policy))) {
  throw new RangeError('Usage: node experiments/tournament.mjs [seed-count] [max-ticks] [first-seed] [policy ...]');
}
for (const [index, a] of entrants.entries()) {
  for (const b of entrants.slice(index + 1)) {
    for (let seed = firstSeed; seed < firstSeed + count; seed++) {
      for (const [blue, red] of [[a, b], [b, a]]) {
        process.stdout.write(JSON.stringify(runMatch(seed, blue, red, maxTicks)) + '\n');
      }
    }
  }
}
