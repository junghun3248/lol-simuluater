import { readFile } from 'node:fs/promises';
import { createMacroTelemetry } from './macro-telemetry.mjs';
import { createMatch } from '../src/match.mjs';
import { combatCatalog } from '../src/rift-progression.mjs';
import { mapUnit } from '../src/rift-26-23.mjs';
import { humanProxy } from '../src/mechanical-limits.mjs';
import { makeRng, roles } from '../src/toy-engine.mjs';
import { freeSpellChoices, summonerSpells, teleportTarget } from '../src/summoner-spells.mjs';
import patch from '../config/kr-patch.json' with { type: 'json' };
import pro from '../config/pro-rosters-2026.json' with { type: 'json' };

const [generations = 8, firstSeed = 31001] = process.argv.slice(2, 4).map(Number);
const rosterChoice = process.argv[4] ?? 'baseline';
const cap = process.argv[5] ?? 'none';
const maxTicks = cap === 'none' ? null : Number(cap);
const riftRules = maxTicks === null;
const mechanics = process.argv[6] ?? (riftRules ? humanProxy.id : 'instant');
const mechanicalProfile = mechanics === 'instant' ? null : mechanics;
const proRank = { 'pro-1': 0, 'pro-2': 1, 'pro-3': 2 };
if (!Number.isInteger(generations) || generations < 1 || generations > 200 ||
    !Number.isInteger(firstSeed) || firstSeed < 1 || firstSeed > 0xffffffff - 10000 ||
    (rosterChoice !== 'baseline' && !Object.hasOwn(proRank, rosterChoice)) ||
    (maxTicks !== null && (!Number.isSafeInteger(maxTicks) || maxTicks < 1)) ||
    (mechanicalProfile !== null && (!riftRules || mechanicalProfile !== humanProxy.id))) {
  throw new RangeError('Usage: node experiments/nexus-self-play.mjs [generations] [first-seed] [baseline|pro-1|pro-2|pro-3] [max-ticks|none] [coarse-human-v1|instant]');
}
const rng = makeRng(firstSeed);
const names = Object.keys(summonerSpells).filter(name => name !== 'Teleport');
const choices = riftRules ? freeSpellChoices : freeSpellChoices.filter(name => name !== 'Teleport');
const kinds = ['player', 'tower', 'nexus', 'minion', 'camp', 'objective'];
const randomOf = list => list[Math.floor(rng() * list.length)];
const signed = () => 2 * rng() - 1;
const rosterIds = rosterChoice === 'baseline' ? ['Garen', 'Warwick', 'Annie', 'Ashe', 'Leona'] :
  ['top', 'jng', 'mid', 'bot', 'sup'].map(role => pro.ranking[role][proRank[rosterChoice]].id);
const { data } = JSON.parse(await readFile(new URL('../.patch-cache/' + patch.version + '/championFull.json', import.meta.url)));
const champions = [...rosterIds, ...rosterIds].map(id => {
  const { name, stats } = data[id];
  const { hp, attackdamage, armor, movespeed, attackrange, attackspeed, hpregen } = stats;
  return { id, name, hp, attackdamage, armor, movespeed, attackrange,
    ...(riftRules && stats) };
});
const itemData = riftRules ? JSON.parse(await readFile(new URL('../.patch-cache/' + patch.version + '/item.json', import.meta.url))).data : null;
const catalog = riftRules ? combatCatalog(data, itemData) : null;
const loadout = { version: patch.version, champions, ...(catalog && { catalog }) };
const fresh = () => roles.map(role => {
  const first = role === 'jungle' ? 'Smite' : randomOf(choices);
  const second = randomOf(choices.filter(name => name !== first));
  return { weights: Array.from({ length: riftRules ? 33 : 26 }, signed), spells: [first, second] };
});
const mutate = policy => policy.map(gene => {
  const spells = [...gene.spells];
  if (rng() < 0.35) {
    const mutableSlots = spells.flatMap((spell, index) => spell === 'Smite' ? [] : [index]);
    const index = randomOf(mutableSlots);
    spells[index] = randomOf(choices.filter(name => !spells.includes(name)));
  }
  return { spells, weights: gene.weights.map(weight => weight + 0.65 * signed()) };
});

const clamp = value => Math.min(100, Math.max(0, value));
function decide({ tick, self, visible, allies }, gene, noise) {
  if (!self.hp || self.teleport) return { type: 'wait' };
  const weights = gene.weights;
  const hp = self.hp / self.maxHp;
  const progress = self.quest ? self.quest.points / self.quest.target : 0;
  const side = self.team === 'blue' ? 1 : -1;
  const distance = unit => Math.hypot(unit.x - self.x, unit.y - self.y);
  let best;
  let highest = -Infinity;
  const consider = (action, score) => {
    const value = score + noise() * 0.8;
    if (value > highest) {
      highest = value;
      best = action;
    }
  };
  consider({ type: 'wait' }, weights[0]);
  consider({ type: 'recall' }, weights[1] + weights[2] * (1 - hp));
  const directions = Array.from({ length: 8 }, (_, index) => {
    const angle = index * Math.PI / 4;
    return { x: clamp(self.x + side * 16 * Math.cos(angle)), y: clamp(self.y + side * 16 * Math.sin(angle)) };
  }).filter(point => distance(point) >= 2);
  directions.forEach(point => consider({ type: 'move', ...point },
    weights[3] + weights[4] * side * (point.x - self.x) / 16 +
    weights[5] * side * (point.y - self.y) / 16 + weights[6] * progress));
  if (catalog && Math.hypot(self.x - (self.team === 'blue' ? 8 : 92), self.y - (self.team === 'blue' ? 92 : 8)) <= 3
      && self.items.length < 6) {
    Object.entries(catalog.items).forEach(([id, item], index) => {
      if (self.gold >= item.cost) consider({ type: 'buy', item: id }, weights[26 + index]);
    });
  }
  for (const target of visible) {
    const kind = kinds.indexOf(target.kind === 'inhibitor' ? 'tower' : target.kind);
    if (kind < 0) continue;
    const range = distance(target);
    const attack = range <= self.range;
    if (self.skill && self.mana >= self.skill.cost && (self.skillReadyAt ?? 0) <= tick &&
        !['tower', 'nexus', 'inhibitor'].includes(target.kind) && range <= self.skill.range / mapUnit) {
      consider({ type: 'ability', target: target.id }, weights[31] + weights[7 + kind] + weights[15] * range / 20);
    }
    if (range >= 1 || attack) {
      const action = attack ? { type: 'attack', target: target.id } : { type: 'move', x: target.x, y: target.y };
      consider(action, weights[7 + kind] + weights[13 + Number(attack)] +
        weights[15] * range / 20 + weights[16] * (target.hp / (target.maxHp ?? 240)));
    }
  }
  for (const spell of self.spells) {
    if (spell.readyAt > tick) continue;
    const spellScore = weights[spell.id === 'Teleport' ? 32 : 17 + names.indexOf(spell.id)] + weights[23] * (1 - hp);
    const use = (point, target = null, extra = 0) => consider({
      type: 'spell', spell: spell.id, x: point.x, y: point.y, target,
    }, spellScore + extra);
    if (spell.id === 'Teleport') {
      allies.filter(unit => teleportTarget(unit) && distance(unit) >= 12)
        .forEach(unit => use(unit, unit.id, weights[15] * distance(unit) / 100));
    } else if (spell.id === 'Flash') {
      directions.forEach(point => use(point, null,
        weights[24] * side * (point.x - self.x) / 16 + weights[25] * side * (point.y - self.y) / 16));
    } else if (spell.id === 'Ignite' || spell.id === 'Smite') {
      visible.filter(unit => distance(unit) <= 12 && (spell.id === 'Ignite'
        ? unit.kind === 'player' : ['camp', 'minion', 'objective'].includes(unit.kind)))
        .forEach(unit => use(unit, unit.id, weights[16] * unit.hp / (unit.maxHp ?? 240)));
    } else {
      use(self);
    }
  }
  return best;
}

function play(seed, blue, red, leg) {
  const genes = [...blue, ...red];
  const noise = makeRng(seed ^ 0xc1a0);
  const match = createMatch(seed, {
    loadout, spellPicks: genes.map(gene => gene.spells), questMode: true, maxTicks, recordReplay: false, riftRules, mechanicalProfile,
  });
  let frame = match.snapshot();
  const macro = riftRules ? createMacroTelemetry() : null;
  const casts = {};
  const purchases = {};
  const championCasts = {};
  const teamStats = { blue: { championKills: 0, towers: 0 }, red: { championKills: 0, towers: 0 } };
  while (!frame.state.done) {
    frame = match.step(frame.observations.map((view, index) => decide(view, genes[index], noise)));
    macro?.record(frame.state, frame.events);
    if (maxTicks === null && frame.state.tick % 1000 === 0) {
      const structures = frame.state.units.filter(unit => unit.kind === 'nexus' || unit.kind === 'tower')
        .map(({ id, hp }) => [id, hp]);
      process.stderr.write(JSON.stringify({ rosterChoice, mechanicalProfile, seed, leg, tick: frame.state.tick, structures, purchases, championCasts,
        levels: frame.state.players.map(player => player.level), macro: macro.summary(),
        monsters: frame.state.units.filter(unit => unit.team === null && unit.hp > 0)
          .map(({ id, hp, maxHp, level, aggro }) => ({ id, hp, maxHp, level, aggro })) }) + '\n');
    }
    for (const event of frame.events) {
      if (event.type === 'defeated') {
        const creditedSide = event.credited?.split('-')[0];
        if (creditedSide && frame.state.players.some(player => player.id === event.target)) {
          teamStats[creditedSide].championKills++;
        }
        if (/^(blue|red)-tower-/.test(event.target)) {
          teamStats[event.target.startsWith('blue-') ? 'red' : 'blue'].towers++;
        }
      }
      if (event.type === 'purchase' || event.type === 'ability') {
        const counter = event.type === 'purchase' ? purchases : championCasts;
        const key = event.player + ':' + (event.item ?? event.ability);
        counter[key] = (counter[key] ?? 0) + 1;
      }
      if (event.type !== 'spell') continue;
      const key = event.player + ':' + event.spell;
      casts[key] = (casts[key] ?? 0) + 1;
    }
  }
  return {
    ...(riftRules && { rules: 'rift-26.23-progression', mechanicalProfile }), seed, winner: frame.state.winner, ticks: frame.state.tick, casts, teamStats, ...(riftRules && { purchases, championCasts, macro: macro.summary() }),
    players: frame.state.players.map(({ id, quest, spells, level, items }) => ({ id, quest, ...(riftRules && { level, items }), spells: spells.map(spell => spell.id) })),
  };
}

const founding = fresh();
let current = founding;
let archive = fresh();
const print = row => process.stdout.write(JSON.stringify(row) + '\n');

function pairing(seed, bluePolicy, opponent) {
  const home = play(seed, bluePolicy, opponent, 'home');
  if (riftRules) print({ phase: 'completed-leg', leg: 'home', ...home });
  const away = play(seed, opponent, bluePolicy, 'away');
  if (riftRules) print({ phase: 'completed-leg', leg: 'away', ...away });
  const score = Number(home.winner === 'blue') - Number(home.winner === 'red') +
    Number(away.winner === 'red') - Number(away.winner === 'blue');
  return { score, home, away };
}

for (let generation = 0; generation < generations; generation++) {
  const incumbent = current;
  const seed = firstSeed + generation;
  const baseline = pairing(seed, incumbent, archive);
  let bestScore = baseline.score;
  print({ phase: 'training', generation, candidate: 'incumbent', ...baseline });
  for (let candidate = 0; candidate < 5; candidate++) {
    const trial = candidate < 4 ? mutate(incumbent) : fresh();
    const outcome = pairing(seed, trial, archive);
    print({ phase: 'training', generation, candidate, ...outcome });
    if (outcome.score > bestScore) {
      current = trial;
      bestScore = outcome.score;
    }
  }
  archive = generation % 2 === 0 ? incumbent : founding;
  print({ phase: 'checkpoint', generation, policy: current, promoted: current !== incumbent });
}
const randomLoadouts = fresh();
const alternative = current.map((gene, index) => ({ ...gene, spells: randomLoadouts[index].spells }));
for (let offset = 0; offset < 12; offset++) {
  const seed = firstSeed + 9000 + offset;
  print({ phase: 'evaluation', variant: 'selected', ...pairing(seed, current, founding) });
  print({ phase: 'evaluation', variant: 'rerolledSpells', ...pairing(seed, alternative, founding) });
}
print({ phase: 'loadouts', rosterChoice, roster: rosterIds, selected: current.map(gene => gene.spells),
  rerolledSpells: alternative.map(gene => gene.spells) });
