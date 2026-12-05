import { advanceQuest, addProgress, laneQuests, questKill } from './quest-rules.mjs';
import { advanceTeleport, castSpell, legalSpellPicks, summonerSpells } from './summoner-spells.mjs';
import { advanceRiftUnits, mapUnit, physicalDamage, riftUnits, structureProtected } from './rift-26-23.mjs';
import { buyComponent, castChampionSkill, refreshChampion } from './rift-progression.mjs';
import { humanProxy, limitMovement } from './mechanical-limits.mjs';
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
  if (action.type === 'buy' && typeof action.item === 'string') return { type: 'buy', item: action.item };
  if (action.type === 'ability' && typeof action.target === 'string') return { type: 'ability', target: action.target };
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

export function createMatch(seed = 42, { maxTicks = 1800, loadout, questMode = false, spellPicks, recordReplay = true, riftRules = false, mechanicalProfile = null } = {}) {
  if (!Number.isInteger(seed) || seed < 1 || seed > 0xffffffff) throw new RangeError('Invalid seed');
  if (maxTicks !== null && (!Number.isSafeInteger(maxTicks) || maxTicks < 1)) throw new RangeError('Invalid maxTicks');
  const roster = loadout && structuredClone(loadout);
  if (roster && (typeof roster.version !== 'string' || !Array.isArray(roster.champions) ||
      roster.champions.length !== 10 || Array.from(roster.champions).some(champion =>
        !champion || typeof champion.id !== 'string' || typeof champion.name !== 'string' ||
        !['hp', 'attackdamage', 'armor', 'movespeed', 'attackrange'].every(field =>
          Number.isFinite(champion[field]) && champion[field] > 0)))) {
    throw new TypeError('Invalid champion loadout');
  }
  if (riftRules && (!roster || maxTicks !== null)) throw new TypeError('Rift rules require a patch roster and no tick limit');
  if (questMode && !roster) throw new TypeError('Quest mode requires patch champions');
  if (spellPicks && (!roster || !Array.isArray(spellPicks) || spellPicks.length !== 10 ||
      Array.from(spellPicks).some((picks, index) => (!legalSpellPicks(roles[index % roles.length], picks) || (!riftRules && picks.includes('Teleport')))))) {
    throw new TypeError('Invalid spell picks: Smite is required in jungle and restricted to that role');
  }
  if (mechanicalProfile !== null && (!riftRules || mechanicalProfile !== humanProxy.id)) {
    throw new TypeError('Unknown or incompatible mechanical profile');
  }
  const limits = mechanicalProfile === humanProxy.id ? humanProxy : null;
  const queuedOrders = limits ? Array.from({ length: limits.commandDelayTicks }, () => Array(10).fill(idle)) : null;
  const rng = makeRng(seed);
  const state = {
    tick: 0,
    winner: null,
    done: false,
    players: teams.flatMap((team, side) => roles.map((role, index) => {
      const champion = roster?.champions[side * 5 + index];
      const player = {
        id: team + '-' + role, kind: 'player', team, role, ...bases[team],
        hp: champion?.hp ?? 100, gold: 500, xp: 0, respawnAt: 0,
        ...(questMode && laneQuests[role] && { quest: { points: 0, target: laneQuests[role].target, completedAt: null, roam: 0 } }),
        ...(spellPicks && { spells: spellPicks[side * 5 + index].map(id => ({ id, readyAt: 0 })) }),
        ...(champion && { champion, maxHp: champion.hp, range: riftRules ? (champion.attackrange + 110) / mapUnit : 5 + champion.attackrange / 130 }),
      };
      if (riftRules) {
        player.items = [];
        player.skill = roster.catalog?.skills?.[champion.id] ?? null;
        refreshChampion(player);
      }
      return player;
    })),
    units: riftRules ? riftUnits(bases, lanes) : initialUnits(questMode),
  };
  const frames = recordReplay ? [] : null;
  const observations = () => state.players.map(player => observe(state, player));
  const snapshot = () => structuredClone({ state, observations: observations() });

  function step(actions) {
    if (state.done) throw new Error('Match is complete');
    if (!Array.isArray(actions) || actions.length !== 10) throw new TypeError('Expected 10 actions');
    const submitted = Array.from(actions, validateAction);
    const orders = queuedOrders ? queuedOrders.shift() : submitted;
    queuedOrders?.push(submitted.map((action, index) => alive(state.players[index]) ? action : idle));
    if (riftRules) advanceRiftUnits(state.units, state.tick + 1, state.players);
    const views = observations();
    const events = [];
    const damage = new Map();
    const hit = (attacker, target, amount, trueDamage = false) => {
      if (riftRules && trueDamage !== true) {
        const armor = trueDamage === 'magic' ? (target.combat?.mr ?? target.mr ?? 0) :
          (target.combat?.armor ?? target.armor ?? 0);
        const hasWave = target.kind !== 'tower' || state.units.some(unit =>
          alive(unit) && unit.kind === 'minion' && unit.team === attacker.team &&
          distance(unit, target) <= 900 / mapUnit);
        amount = physicalDamage(amount, armor, trueDamage !== 'magic' && attacker.kind === 'tower' ? 0.3 : 0) * (hasWave ? 1 : 0.2);
      } else if (target.champion && !trueDamage) {
        const rawDamage = attacker.kind === 'player' ? amount : amount * 5;
        amount = rawDamage * 100 / (100 + target.champion.armor);
      }
      if (riftRules && target.team === null && attacker.kind === 'player') {
        target.aggro = attacker.id;
      }
      const hits = damage.get(target) ?? [];
      hits.push({ attacker, amount });
      damage.set(target, hits);
    };

    state.tick += 1;
    const activePlayers = state.players.filter(alive);
    const teleporting = new Set();
    for (const [index, player] of state.players.entries()) {
      if (!alive(player)) {
        if (state.tick >= player.respawnAt) {
          Object.assign(player, bases[player.team], { hp: player.maxHp ?? 100 });
          if (riftRules) player.mana = player.maxMana;
        }
        continue;
      }
      const action = orders[index];
      if (riftRules && player.teleport) {
        teleporting.add(player);
        const event = advanceTeleport(player, state.tick, views[index].allies);
        if (event) events.push({ tick: state.tick, ...event });
        continue;
      }
      if (limits && action.type !== 'attack') delete player.windup;
      if (riftRules) {
        if (state.tick >= 65) player.gold += 2.04;
        player.hp = Math.min(player.maxHp, player.hp + player.combat.hpRegen / 5);
        player.mana = Math.min(player.maxMana, player.mana + player.combat.manaRegen / 5);
        if (action.type === 'buy' && buyComponent(player, roster.catalog?.items?.[action.item], action.item, bases[player.team])) {
          events.push({ tick: state.tick, type: 'purchase', player: player.id, item: action.item });
        }
      }
      if (action.type === 'move') {
        const speed = (player.champion ? player.champion.movespeed / (riftRules ? mapUnit : 67) : 5) *
          (player.ghostUntil > state.tick ? 1.24 : 1) * (player.slowUntil > state.tick ? 0.5 : 1);
        if (limits) limitMovement(player, action, speed, limits.turnRadiansPerTick);
        else moveToward(player, action, speed);
      }
      if (action.type === 'spell' && player.spells && castSpell(player, action, views[index], state.tick, hit, riftRules)) {
        events.push({ tick: state.tick, type: 'spell', player: player.id, spell: action.spell });
      }
      if (questMode) advanceQuest(player, state.tick);
      if (action.type === 'recall' && !views[index].visible.some(unit =>
        unit.team && distance(player, unit) <= 12)) {
        Object.assign(player, bases[player.team], { hp: player.maxHp ?? 100 });
        if (riftRules) player.mana = player.maxMana;
        if (limits) delete player.heading;
      }
    }

    for (const [index, player] of state.players.entries()) {
      const action = orders[index];
      if (!activePlayers.includes(player) || teleporting.has(player) || !['attack', 'ability'].includes(action.type)) continue;
      const target = views[index].visible.find(unit => unit.id === action.target);
      if (action.type === 'ability') {
        if (riftRules && castChampionSkill(player, target, views[index].visible, state.tick, mapUnit, hit)) {
          events.push({ tick: state.tick, type: 'ability', player: player.id, ability: player.skill.id });
        }
        continue;
      }
      if (!target || distance(player, target) > (player.range ?? 10) ||
          (riftRules && structureProtected(target, state.units))) {
        if (limits) delete player.windup;
        continue;
      }
      if (riftRules) {
        if ((player.nextAttack ?? 0) > state.tick) continue;
        if (limits) {
          if (player.windup?.target !== target.id) {
            player.windup = { target: target.id, readyAt: state.tick + limits.attackWindupTicks };
            continue;
          }
          if (player.windup.readyAt > state.tick) continue;
          delete player.windup;
        }
        player.nextAttack = Math.max(state.tick - 0.999, player.nextAttack ?? state.tick) +
          1 / player.combat.attackSpeed;
        const amount = player.combat.ad;
        const meleeBonus = target.kind === 'tower' && player.champion.attackrange < 300 ? 1.2 : 1;
        hit(player, target, amount * meleeBonus);
        continue;
      }
      if (target.kind === 'nexus' && state.units.some(unit =>
        unit.kind === 'tower' && unit.team === target.team && alive(unit))) continue;
      const damageRoll = 14 + Math.floor(rng() * 5);
      const baseDamage = player.champion?.attackdamage;
      const amount = baseDamage === undefined ? damageRoll : baseDamage * (damageRoll / 16);
      hit(player, target, baseDamage !== undefined && target.kind !== 'player' ? amount / 4 : amount);
    }

    if (riftRules ? state.tick % 30 === 0 : state.tick % 20 === 1) {
      teams.forEach(team => lanes.forEach((path, lane) => {
        const wave = riftRules ? [465, 465, 465, 284, 284, 284] : [32];
        wave.forEach((hp, index) => {
          state.units.push({
            id: team + '-wave-' + lane + '-' + state.tick + (riftRules ? '-' + index : ''),
            kind: 'minion', hp, team, ...bases[team], lane, waypoint: 1,
            expiresAt: state.tick + (riftRules ? 180 : 100),
            ...(riftRules && { maxHp: hp, attackDamage: index < 3 ? 12 : 24, range: index < 3 ? 1.1 : 4 }),
          });
        });
      }));
    }
    const combatants = [...state.units, ...activePlayers];
    for (const unit of state.units.filter(alive)) {
      if (riftRules && unit.team === null) {
        const target = activePlayers.find(player => player.id === unit.aggro);
        const home = { x: unit.homeX, y: unit.homeY };
        if (!target || distance(home, target) > unit.leash) {
          if (unit.aggro) {
            unit.aggro = null;
            unit.hp = unit.maxHp;
            Object.assign(unit, home);
          }
        } else if (distance(unit, target) <= unit.range) {
          if ((unit.nextShot ?? 0) <= state.tick) {
            unit.nextShot = state.tick + 1 / unit.attackSpeed;
            hit(unit, target, unit.attackDamage);
          }
        } else if (unit.kind === 'camp' || unit.id === 'rift-herald') {
          moveToward(unit, target, 275 / mapUnit);
        }
        continue;
      }
      if (unit.kind !== 'tower' && unit.kind !== 'minion') continue;
      const target = combatants.find(candidate =>
        candidate.team && candidate.team !== unit.team && alive(candidate) &&
        (candidate.kind === 'minion' || candidate.kind === 'player' ||
          (unit.kind === 'minion' && (candidate.kind === 'tower' ||
            (riftRules && ['inhibitor', 'nexus'].includes(candidate.kind))))) &&
        (!riftRules || !structureProtected(candidate, state.units)) &&
        distance(unit, candidate) <= (riftRules ? (unit.range ?? 750 / mapUnit) : 9));
      if (target) {
        if (riftRules) {
          if (unit.kind === 'tower' && (unit.nextShot ?? 0) > state.tick) continue;
          if (unit.kind === 'tower') unit.nextShot = Math.max(state.tick - 0.999, unit.nextShot ?? state.tick) + 1.2;
          hit(unit, target, unit.attackDamage);
        } else hit(unit, target, unit.kind === 'tower' ? 20 : 5);
      } else if (unit.kind === 'minion') {
        const path = unit.team === 'blue' ? lanes[unit.lane] : [...lanes[unit.lane]].reverse();
        const waypoint = path[unit.waypoint];
        moveToward(unit, waypoint, riftRules ? 325 / mapUnit : 3);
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
      if (target.kind === 'player') {
        target.respawnAt = state.tick + (riftRules ? 10 : 8);
        delete target.teleport;
        if (limits) {
          const index = state.players.indexOf(target);
          for (const queued of queuedOrders) queued[index] = idle;
          delete target.windup;
          delete target.heading;
        }
      }
      if (riftRules) {
        if (target.respawn) target.respawnAt = state.tick + target.respawn;
        if (target.tier === 'nexus') target.respawnAt = state.tick + 180;
        if (target.kind === 'inhibitor') target.respawnAt = state.tick + 300;
      }
      const credited = hits.find(({ attacker }) => attacker.kind === 'player')?.attacker;
      if (credited) {
        credited.gold += target.kind === 'minion' ? 20 : 75;
        if (!riftRules) credited.xp += target.kind === 'minion' ? 10 : 40;
        if (questMode) {
          if (credited.role === 'bot' && credited.quest.completedAt !== null) {
            credited.gold += target.kind === 'minion' ? 2 : target.kind === 'player' ? 40 : 0;
          }
          questKill(credited, target, state.tick);
        }
      }
      if (riftRules) {
        const eligible = target.kind === 'minion' ? state.players.filter(player =>
          alive(player) && player.team !== target.team && distance(player, target) <= 1600 / mapUnit) : [credited].filter(Boolean);
        const xp = target.kind === 'minion' ? (target.maxHp === 465 ? 60.45 : 29.76) :
          target.kind === 'player' ? 100 : target.kind === 'objective' ? 240 : target.kind === 'camp' ? 95 : 0;
        for (const player of eligible) {
          player.xp += xp * (eligible.length > 1 ? 1.24 : 1) / eligible.length;
          refreshChampion(player);
        }
      }
      events.push({ tick: state.tick, type: 'defeated', target: target.id, credited: credited?.id ?? null });
      if (riftRules && target.kind === 'nexus') break;
    }
    state.units = state.units.filter(unit => unit.kind !== 'minion' || (alive(unit) && unit.expiresAt > state.tick));
    const surviving = state.units.filter(unit => unit.kind === 'nexus' && alive(unit));
    state.winner = surviving.length === 1 ? surviving[0].team : null;
    state.done = surviving.length < 2 || (maxTicks !== null && state.tick >= maxTicks);
    const rewards = state.players.map(player => state.winner ? (player.team === state.winner ? 1 : -1) : 0);
    frames?.push({ actions: submitted, events });
    return { ...snapshot(), done: state.done, rewards, events: structuredClone(events) };
  }

  return {
    snapshot,
    step,
    serializeReplay: () => {
      if (!frames) throw new Error('Replay recording is disabled');
      return JSON.stringify({ version: roster ? 'abstract-1-champion-stats' : 'abstract-1', seed, maxTicks, ...(roster && { loadout: roster }), ...(questMode && { questMode }), ...(riftRules && { riftRules }), ...(limits && { mechanicalProfile }), ...(spellPicks && { spellPicks }), frames });
    },
  };
}

export const waitActions = () => Array.from({ length: 10 }, () => ({ ...idle }));
