import { advanceQuest, addProgress, laneQuests, questKill } from './quest-rules.mjs';
import { castSpell, legalSpellPicks, summonerSpells } from './summoner-spells.mjs';
import { makeRng, roles } from './toy-engine.mjs';

const bases = { blue: { x: 8, y: 92 }, red: { x: 92, y: 8 } };
const teams = Object.keys(bases);
const lanes = [
  [bases.blue, { x: 8, y: 8 }, bases.red],
  [bases.blue, bases.red],
  [bases.blue, { x: 92, y: 92 }, bases.red],
];
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const pointBetween = (a, b, ratio) => ({
  x: a.x + (b.x - a.x) * ratio,
  y: a.y + (b.y - a.y) * ratio,
});
const moveToward = (unit, target, speed) => {
  Object.assign(unit, pointBetween(unit, target, Math.min(1, speed / (distance(unit, target) || 1))));
};
const alive = unit => unit.hp > 0;
const idle = { type: 'wait' };

function initialUnits(questMode) {
  const units = teams.flatMap(team => [
    { id: team + '-nexus', kind: 'nexus', team, hp: 240, ...bases[team] },
    ...lanes.map((path, lane) => ({
      id: team + '-tower-' + lane, kind: 'tower', team, hp: 120, ...(questMode && { lane }),
      ...pointBetween(bases[team], path.length === 3 ? path[1] : bases[team === 'blue' ? 'red' : 'blue'], 0.38),
    })),
  ]);
  return units.concat([
    { id: 'north-camp', kind: 'camp', team: null, hp: 65, x: 28, y: 43 },
    { id: 'south-camp', kind: 'camp', team: null, hp: 65, x: 72, y: 57 },
    { id: 'river-objective', kind: 'objective', team: null, hp: 140, x: 62, y: 62 },
  ]);
}

function observe(state, player) {
  const allies = [...state.players, ...state.units].filter(unit => unit.team === player.team && alive(unit));
  const visible = unit => allies.some(ally => distance(ally, unit) <= 20);
  return {
    tick: state.tick,
    self: player,
    allies,
    visible: [...state.players, ...state.units].filter(unit =>
      unit.team !== player.team && alive(unit) && visible(unit)),
  };
}

function validateAction(action) {
  if (!action || typeof action !== 'object') throw new TypeError('Expected an action object');
  if (action.type === 'wait' || action.type === 'recall') return { type: action.type };
  if (action.type === 'attack' && typeof action.target === 'string') {
    return { type: 'attack', target: action.target };
  }
  if (action.type === 'spell' && Object.hasOwn(summonerSpells, action.spell) &&
      [action.x, action.y].every(n => Number.isFinite(n) && n >= 0 && n <= 100)) {
    return { type: 'spell', spell: action.spell, x: action.x, y: action.y,
      target: typeof action.target === 'string' ? action.target : null };
  }
  if (action.type === 'move' && [action.x, action.y].every(n => Number.isFinite(n) && n >= 0 && n <= 100)) {
    return { type: 'move', x: action.x, y: action.y };
  }
  throw new TypeError('Invalid action');
}

export function createMatch(seed = 42, { maxTicks = 1800, loadout, questMode = false, spellPicks } = {}) {
  if (!Number.isInteger(seed) || seed < 1 || seed > 0xffffffff) throw new RangeError('Invalid seed');
  if (!Number.isSafeInteger(maxTicks) || maxTicks < 1) throw new RangeError('Invalid maxTicks');
  const roster = loadout && structuredClone(loadout);
  if (roster && (typeof roster.version !== 'string' || !Array.isArray(roster.champions) ||
      roster.champions.length !== 10 || Array.from(roster.champions).some(champion =>
        !champion || typeof champion.id !== 'string' || typeof champion.name !== 'string' ||
        !['hp', 'attackdamage', 'armor', 'movespeed', 'attackrange'].every(field =>
          Number.isFinite(champion[field]) && champion[field] > 0)))) {
    throw new TypeError('Invalid champion loadout');
  }
  if (questMode && !roster) throw new TypeError('Quest mode requires patch champions');
  if (spellPicks && (!roster || !Array.isArray(spellPicks) || spellPicks.length !== 10 ||
      Array.from(spellPicks).some((picks, index) => !legalSpellPicks(roles[index % roles.length], picks)))) {
    throw new TypeError('Invalid spell picks: Smite is required in jungle and restricted to that role');
  }
  const rng = makeRng(seed);
  const state = {
    tick: 0,
    winner: null,
    done: false,
    players: teams.flatMap((team, side) => roles.map((role, index) => {
      const champion = roster?.champions[side * 5 + index];
      return {
        id: team + '-' + role, kind: 'player', team, role, ...bases[team],
        hp: champion?.hp ?? 100, gold: 500, xp: 0, respawnAt: 0,
        ...(questMode && laneQuests[role] && { quest: { points: 0, target: laneQuests[role].target, completedAt: null, roam: 0 } }),
        ...(spellPicks && { spells: spellPicks[side * 5 + index].map(id => ({ id, readyAt: 0 })) }),
        ...(champion && { champion, maxHp: champion.hp, range: 5 + champion.attackrange / 130 }),
      };
    })),
    units: initialUnits(questMode),
  };
  const frames = [];
  const observations = () => state.players.map(player => observe(state, player));
  const snapshot = () => structuredClone({ state, observations: observations() });

  function step(actions) {
    if (state.done) throw new Error('Match is complete');
    if (!Array.isArray(actions) || actions.length !== 10) throw new TypeError('Expected 10 actions');
    const orders = Array.from(actions, validateAction);
    const views = observations();
    const events = [];
    const damage = new Map();
    const hit = (attacker, target, amount, trueDamage = false) => {
      if (target.champion && !trueDamage) {
        const rawDamage = attacker.kind === 'player' ? amount : amount * 5;
        amount = rawDamage * 100 / (100 + target.champion.armor);
      }
      const hits = damage.get(target) ?? [];
      hits.push({ attacker, amount });
      damage.set(target, hits);
    };

    state.tick += 1;
    const activePlayers = state.players.filter(alive);
    for (const [index, player] of state.players.entries()) {
      if (!alive(player)) {
        if (state.tick >= player.respawnAt) Object.assign(player, bases[player.team], { hp: player.maxHp ?? 100 });
        continue;
      }
      const action = orders[index];
      if (action.type === 'move') moveToward(player, action,
        (player.champion ? player.champion.movespeed / 67 : 5) * (player.ghostUntil > state.tick ? 1.24 : 1));
      if (action.type === 'spell' && player.spells && castSpell(player, action, views[index], state.tick, hit)) {
        events.push({ tick: state.tick, type: 'spell', player: player.id, spell: action.spell });
      }
      if (questMode) advanceQuest(player, state.tick);
      if (action.type === 'recall' && !views[index].visible.some(unit =>
        unit.team && distance(player, unit) <= 12)) {
        Object.assign(player, bases[player.team], { hp: player.maxHp ?? 100 });
      }
    }

    for (const [index, player] of state.players.entries()) {
      const action = orders[index];
      if (!activePlayers.includes(player) || action.type !== 'attack') continue;
      const target = views[index].visible.find(unit => unit.id === action.target);
      if (!target || distance(player, target) > (player.range ?? 10)) continue;
      if (target.kind === 'nexus' && state.units.some(unit =>
        unit.kind === 'tower' && unit.team === target.team && alive(unit))) continue;
      const damageRoll = 14 + Math.floor(rng() * 5);
      const baseDamage = player.champion?.attackdamage;
      const amount = baseDamage === undefined ? damageRoll : baseDamage * (damageRoll / 16);
      hit(player, target, baseDamage !== undefined && target.kind !== 'player' ? amount / 4 : amount);
    }

    if (state.tick % 20 === 1) {
      teams.forEach(team => lanes.forEach((path, lane) => {
        state.units.push({
          id: team + '-wave-' + lane + '-' + state.tick, kind: 'minion', hp: 32, team,
          ...bases[team], lane, waypoint: 1, expiresAt: state.tick + 100,
        });
      }));
    }
    for (const unit of state.units.filter(alive)) {
      if (unit.kind !== 'tower' && unit.kind !== 'minion') continue;
      const target = [...state.units, ...activePlayers].find(candidate =>
        candidate.team && candidate.team !== unit.team && alive(candidate) &&
        (candidate.kind === 'minion' || candidate.kind === 'player' ||
          (unit.kind === 'minion' && candidate.kind === 'tower')) && distance(unit, candidate) <= 9);
      if (target) {
        hit(unit, target, unit.kind === 'tower' ? 20 : 5);
      } else if (unit.kind === 'minion') {
        const path = unit.team === 'blue' ? lanes[unit.lane] : [...lanes[unit.lane]].reverse();
        const waypoint = path[unit.waypoint];
        moveToward(unit, waypoint, 3);
        if (distance(unit, waypoint) < 0.01 && unit.waypoint < path.length - 1) unit.waypoint += 1;
      }
    }
    for (const [target, hits] of damage) {
      let total = hits.reduce((sum, entry) => sum + entry.amount, 0);
      if (target.shieldUntil > state.tick && target.shield > 0) {
        const blocked = Math.min(target.shield, total);
        target.shield -= blocked;
        total -= blocked;
      }
      if (questMode && target.kind === 'player' && state.tick >= 65) {
        const effective = total > 0 ? Math.min(target.hp, total) / hits.reduce((sum, entry) => sum + entry.amount, 0) : 0;
        for (const { attacker, amount } of hits) {
          if (attacker.role === 'mid') addProgress(attacker,
            amount * effective * (attacker.champion.attackrange < 300 ? 0.03 : 0.015), state.tick);
        }
      }
      target.hp = Math.max(0, target.hp - total);
      if (alive(target)) continue;
      if (target.kind === 'player') target.respawnAt = state.tick + 8;
      const credited = hits.find(({ attacker }) => attacker.kind === 'player')?.attacker;
      if (credited) {
        credited.gold += target.kind === 'minion' ? 20 : 75;
        credited.xp += target.kind === 'minion' ? 10 : 40;
        if (questMode) {
          if (credited.role === 'bot' && credited.quest.completedAt !== null) {
            credited.gold += target.kind === 'minion' ? 2 : target.kind === 'player' ? 40 : 0;
          }
          questKill(credited, target, state.tick);
        }
      }
      events.push({ tick: state.tick, type: 'defeated', target: target.id, credited: credited?.id ?? null });
    }
    state.units = state.units.filter(unit => unit.kind !== 'minion' || (alive(unit) && unit.expiresAt > state.tick));
    const surviving = state.units.filter(unit => unit.kind === 'nexus' && alive(unit));
    state.winner = surviving.length === 1 ? surviving[0].team : null;
    state.done = surviving.length < 2 || state.tick >= maxTicks;
    const rewards = state.players.map(player => state.winner ? (player.team === state.winner ? 1 : -1) : 0);
    frames.push({ actions: orders, events });
    return { ...snapshot(), done: state.done, rewards, events: structuredClone(events) };
  }

  return {
    snapshot,
    step,
    serializeReplay: () => JSON.stringify({ version: roster ? 'abstract-1-champion-stats' : 'abstract-1', seed, maxTicks, ...(roster && { loadout: roster }), ...(questMode && { questMode }), ...(spellPicks && { spellPicks }), frames }),
  };
}

export const waitActions = () => Array.from({ length: 10 }, () => ({ ...idle }));
