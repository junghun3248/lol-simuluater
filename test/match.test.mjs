import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMatch, waitActions } from '../src/match.mjs';

test('ten fixed roles get team vision and isolated snapshots', () => {
  const match = createMatch();
  const { state, observations } = match.snapshot();
  assert.equal(state.players.length, 10);
  for (const team of ['blue', 'red']) {
    assert.equal(new Set(state.players.filter(player => player.team === team).map(player => player.role)).size, 5);
  }
  assert.ok(observations.every(view => view.visible.length === 0));
  observations[0].self.hp = 0;
  assert.equal(match.snapshot().state.players[0].hp, 100);
});

test('replays reproduce a complete match and reject invalid batches atomically', () => {
  const match = createMatch(13, { maxTicks: 80 });
  assert.throws(() => match.step(new Array(10)), /action object/);
  assert.equal(match.snapshot().state.tick, 0);
  for (let tick = 0; tick < 80; tick++) {
    const orders = waitActions();
    orders[0] = { type: 'move', x: 28, y: 43 };
    if (tick > 15) orders[0] = { type: 'attack', target: 'north-camp' };
    match.step(orders);
  }
  const replay = JSON.parse(match.serializeReplay());
  const reproduced = createMatch(replay.seed, { maxTicks: replay.maxTicks });
  for (const frame of replay.frames) reproduced.step(frame.actions);
  assert.equal(reproduced.serializeReplay(), match.serializeReplay());
  assert.deepEqual(reproduced.snapshot(), match.snapshot());
  assert.equal(match.snapshot().state.done, true);
  assert.equal(match.snapshot().state.players[0].gold, 575);
  assert.throws(() => match.step(waitActions()), /complete/);
});

test('unlimited matches pass the default cap and end on nexus destruction', () => {
  const match = createMatch(42, { maxTicks: null, recordReplay: false });
  for (let i = 0; i < 1801; i++) match.step(waitActions());
  assert.equal(match.snapshot().state.tick, 1801);
  assert.equal(match.snapshot().state.done, false);
  assert.throws(() => match.serializeReplay(), /recording is disabled/);
  function orderAllBlue(action) {
    return match.step(waitActions().map((wait, index) => index < 5 ? action : wait));
  }
  function march(x, y) {
    for (let tick = 0; tick < 38; tick++) orderAllBlue({ type: 'move', x, y });
  }
  const attack = target => orderAllBlue({ type: 'attack', target });
  march(92, 8);
  assert.equal(attack('red-nexus').state.units.find(unit => unit.id === 'red-nexus').hp, 240);
  for (const tower of match.snapshot().state.units.filter(unit => unit.team === 'red' && unit.kind === 'tower')) {
    for (let tick = 0; tick < 36 && match.snapshot().state.units.find(unit => unit.id === tower.id).hp; tick++) {
      const current = match.snapshot().state.players.slice(0, 5);
      match.step(waitActions().map((wait, index) => {
        if (index >= 5) return wait;
        return Math.hypot(current[index].x - tower.x, current[index].y - tower.y) <= 10
          ? { type: 'attack', target: tower.id }
          : { type: 'move', x: tower.x, y: tower.y };
      }));
    }
    assert.equal(match.snapshot().state.units.find(unit => unit.id === tower.id).hp, 0);
  }
  march(92, 8);
  let result = attack('red-nexus');
  while (!result.done && result.state.tick < 2101) {
    const orders = waitActions();
    for (const [index, player] of result.state.players.slice(0, 5).entries()) {
      orders[index] = Math.hypot(player.x - 92, player.y - 8) <= 10
        ? { type: 'attack', target: 'red-nexus' }
        : { type: 'move', x: 92, y: 8 };
    }
    result = match.step(orders);
  }
  assert.equal(result.state.winner, 'blue');
  assert.deepEqual(result.rewards, [1, 1, 1, 1, 1, -1, -1, -1, -1, -1]);
});

test('patch loadout drives champion health, speed and damage and is stored in the replay', () => {
  const champion = { id: 'sample', name: 'Sample', hp: 620, attackdamage: 80,
    armor: 32, movespeed: 335, attackrange: 650 };
  const loadout = { version: 'test-patch', champions: Array.from({ length: 10 }, () => champion) };
  const match = createMatch(42, { loadout });
  const orders = waitActions();
  orders[0] = { type: 'move', x: 28, y: 43 };
  let frame = match.step(orders);
  const player = frame.state.players[0];
  assert.equal(player.hp, 620);
  assert.equal(player.range, 10);
  assert.ok(Math.abs(Math.hypot(player.x - 8, player.y - 92) - 5) < 1e-9);
  for (let tick = 1; tick < 11; tick++) frame = match.step(orders);
  orders[0] = { type: 'attack', target: 'north-camp' };
  frame = match.step(orders);
  assert.ok(frame.state.units.find(unit => unit.id === 'north-camp').hp < 65);
  const replay = JSON.parse(match.serializeReplay());
  assert.deepEqual(replay.loadout, loadout);
  assert.throws(() => createMatch(42, { loadout: { ...loadout, champions: new Array(10) } }), /loadout/);
});
