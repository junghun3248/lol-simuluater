import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMatch, waitActions } from '../src/match.mjs';
import { buyComponent, castChampionSkill, refreshChampion } from '../src/rift-progression.mjs';
import { advanceRiftUnits, riftUnits } from '../src/rift-26-23.mjs';

const champion = { id: 'Ryze', name: 'Ryze', hp: 620, hpperlevel: 124, mp: 300, mpperlevel: 70,
  armor: 22, armorperlevel: 4.7, spellblock: 32, attackdamage: 55, movespeed: 340, attackrange: 550 };
const skill = { id: 'RyzeW', cost: 50, range: 615, base: 60, ap: 0.7, cooldown: 11 };
const item = { name: 'Amplifying Tome', cost: 400, stats: { ap: 20 } };

test('XP thresholds, health growth, purchases and magic damage share the same combat stats', () => {
  const player = { champion, hp: 620, maxHp: 620, items: [], xp: 279, gold: 500, x: 8, y: 92, skill };
  refreshChampion(player);
  assert.equal(player.level, 1);
  player.xp = 280;
  refreshChampion(player);
  assert.equal(player.level, 2);
  assert.ok(Math.abs(player.maxHp - 709.28) < 1e-9);
  assert.equal(buyComponent(player, item, '1052', { x: 92, y: 8 }), false);
  assert.equal(buyComponent(player, item, '1052', { x: 8, y: 92 }), true);
  assert.equal(player.gold, 100);
  const target = { kind: 'player', x: 10, y: 92 };
  const hits = [];
  const hit = (...params) => hits.push(params);
  assert.equal(castChampionSkill(player, target, [target], 1, 148, hit), true);
  assert.deepEqual(hits, [[player, target, 74, 'magic']]);
  assert.equal(player.mana, player.maxMana - 50);
  assert.equal(target.slowUntil, 2.5);
  assert.equal(castChampionSkill(player, target, [target], 2, 148, hit), false);
});

test('neutral health is selected on spawn from average champion levels', () => {
  const blue = { x: 8, y: 92 };
  const red = { x: 92, y: 8 };
  const lanes = [[blue, { x: 8, y: 8 }, red], [blue, red], [blue, { x: 92, y: 92 }, red]];
  const units = riftUnits({ blue, red }, lanes);
  advanceRiftUnits(units, 1200, Array(10).fill({ level: 18 }));
  const baron = units.find(unit => unit.id === 'baron-nashor');
  assert.equal(baron.level, 18);
  assert.equal(baron.hp, 19190);
});

test('a damaged sentinel retaliates and recovers after its attacker leaves leash range', () => {
  const loadout = { version: '16.23.1', champions: Array(10).fill(champion), catalog: {
    items: { '1052': item }, skills: { Ryze: skill },
  } };
  const match = createMatch(2, { loadout, riftRules: true, maxTicks: null });
  const orders = waitActions();
  orders[0] = { type: 'buy', item: '1052' };
  let frame = match.step(orders);
  assert.equal(frame.state.players[0].items.length, 1);
  orders[0] = { type: 'move', x: 28, y: 55 };
  for (let tick = 1; tick < 55; tick++) frame = match.step(orders);
  orders[0] = { type: 'attack', target: 'blue-sentinel' };
  frame = match.step(orders);
  assert.equal(frame.state.units.find(unit => unit.id === 'blue-sentinel').aggro, 'blue-top');
  assert.ok(frame.state.players[0].hp < frame.state.players[0].maxHp);
  orders[0] = { type: 'move', x: 40, y: 55 };
  for (let tick = 0; tick < 8; tick++) frame = match.step(orders);
  const sentinel = frame.state.units.find(unit => unit.id === 'blue-sentinel');
  assert.equal(sentinel.aggro, null);
  assert.equal(sentinel.hp, sentinel.maxHp);
});
