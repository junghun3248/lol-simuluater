import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMatch, waitActions } from '../src/match.mjs';
import { advanceRiftUnits, physicalDamage, riftUnits, structureProtected } from '../src/rift-26-23.mjs';

const bases = { blue: { x: 8, y: 92 }, red: { x: 92, y: 8 } };
const lanes = [[bases.blue, { x: 8, y: 8 }, bases.red], [bases.blue, bases.red],
  [bases.blue, { x: 92, y: 92 }, bases.red]];

test('physical damage applies positive and negative armor and percentage penetration', () => {
  assert.equal(physicalDamage(100, 100), 50);
  assert.ok(Math.abs(physicalDamage(300, -50) - 400) < 1e-9);
  assert.ok(Math.abs(physicalDamage(170, 100, 0.3) - 100) < 1e-9);
});

test('rift structures require lane progression and spawn objectives at verified times', () => {
  const units = riftUnits(bases, lanes);
  const get = id => units.find(unit => unit.id === id);
  assert.equal(get('red-tower-outer-0').hp, 9000);
  assert.equal(get('red-tower-inner-0').hp, 5000);
  assert.equal(get('red-tower-inhibitor-0').hp, 4750);
  assert.equal(get('red-tower-nexus-1').hp, 3500);
  assert.equal(get('red-nexus').hp, 5500);
  for (const id of ['red-tower-outer-0', 'red-tower-inner-0', 'red-tower-inhibitor-0', 'red-inhibitor-0',
    'red-tower-nexus-1', 'red-tower-nexus--1', 'red-nexus']) {
    assert.equal(structureProtected(get(id), units), false);
    get(id).hp = 0;
  }
  assert.equal(get('baron-nashor').hp, 0);
  advanceRiftUnits(units, 300);
  assert.equal(get('infernal-drake').hp, 5106.25);
  advanceRiftUnits(units, 480);
  assert.equal(get('voidgrub-0').hp, 2269);
  advanceRiftUnits(units, 900);
  assert.equal(get('rift-herald').hp, 11718);
  advanceRiftUnits(units, 1200);
  assert.equal(get('baron-nashor').hp, 17791.75);
});

test('rift games reject tick caps and spawn full early minion waves at 30 seconds', () => {
  const champion = { id: 'sample', name: 'Sample', hp: 600, attackdamage: 60, armor: 30,
    movespeed: 335, attackrange: 500 };
  const loadout = { version: '16.23.1', champions: Array(10).fill(champion) };
  assert.throws(() => createMatch(42, { loadout, riftRules: true }), /no tick limit/);
  const match = createMatch(42, { loadout, riftRules: true, maxTicks: null });
  for (let i = 0; i < 29; i++) match.step(waitActions());
  assert.equal(match.snapshot().state.units.filter(unit => unit.kind === 'minion').length, 0);
  assert.equal(match.step(waitActions()).state.units.filter(unit => unit.kind === 'minion').length, 36);
});

test('rift mode ends on an actual nexus kill after opening one lane', () => {
  const champion = { id: 'fixture', name: 'Fixture', hp: 100000, attackdamage: 20000, armor: 30,
    movespeed: 500, attackrange: 650, attackspeed: 1 };
  const loadout = { version: '16.23.1', champions: Array(10).fill(champion) };
  const match = createMatch(42, { loadout, riftRules: true, maxTicks: null });
  const route = ['red-tower-outer-1', 'red-tower-inner-1', 'red-tower-inhibitor-1',
    'red-inhibitor-1', 'red-tower-nexus--1', 'red-tower-nexus-1', 'red-nexus'];
  let frame = match.snapshot();
  for (const id of route) {
    for (let attempt = 0; attempt < 55 && frame.state.units.find(unit => unit.id === id).hp > 0; attempt++) {
      const target = frame.state.units.find(unit => unit.id === id);
      const player = frame.state.players[0];
      const orders = waitActions();
      orders[0] = Math.hypot(player.x - target.x, player.y - target.y) <= player.range
        ? { type: 'attack', target: id } : { type: 'move', x: target.x, y: target.y };
      frame = match.step(orders);
      if (id !== 'red-nexus') assert.equal(frame.state.done, false);
    }
    assert.equal(frame.state.units.find(unit => unit.id === id).hp, 0, id);
  }
  assert.equal(frame.state.done, true);
  assert.equal(frame.state.winner, 'blue');
  assert.equal(frame.rewards[0], 1);
});
