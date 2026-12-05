import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMatch, waitActions } from '../src/match.mjs';
import { humanProxy, limitMovement } from '../src/mechanical-limits.mjs';

const champion = { id: 'fixture', name: 'Fixture', hp: 900, armor: 30, attackdamage: 70,
  movespeed: 350, attackrange: 550 };
const loadout = { version: '16.23.1', champions: Array(10).fill(champion) };
const options = { maxTicks: null, riftRules: true, loadout, mechanicalProfile: humanProxy.id };

function step(match, order) {
  const orders = waitActions();
  orders[0] = order;
  return match.step(orders);
}

test('direction changes cannot exceed the cap or the movement budget', () => {
  const player = { x: 50, y: 50, heading: 0 };
  limitMovement(player, { x: 40, y: 50 }, 2, Math.PI / 2);
  assert.ok(Math.abs(player.x - 50) < 1e-10);
  assert.equal(Math.abs(player.y - 50), 2);
  assert.equal(Math.abs(player.heading), Math.PI / 2);
});

test('orders execute one tick later and the replay keeps submitted input', () => {
  const match = createMatch(42, options);
  const move = { type: 'move', x: 25, y: 92 };
  const wait = { type: 'wait' };
  assert.equal(step(match, move).state.players[0].x, 8);
  assert.ok(step(match, wait).state.players[0].x > 8);
  const replay = JSON.parse(match.serializeReplay());
  assert.equal(replay.mechanicalProfile, humanProxy.id);
  assert.deepEqual(replay.frames[0].actions[0], move);
  const restored = createMatch(replay.seed, { ...options, mechanicalProfile: replay.mechanicalProfile });
  for (const frame of replay.frames) restored.step(frame.actions);
  assert.deepEqual(restored.snapshot(), match.snapshot());
});

test('a movement order can cancel attack windup, and a held attack can hit', () => {
  const match = createMatch(42, options);
  const move = { type: 'move', x: 28, y: 54 };
  for (let i = 0; i < 55; i++) step(match, move);
  const attack = { type: 'attack', target: 'blue-sentinel' };
  const hp = frame => frame.state.units.find(unit => unit.id === attack.target).hp;
  const baseline = hp(step(match, attack));
  const windup = step(match, move);
  assert.equal(windup.state.players[0].windup.target, attack.target);
  assert.equal(hp(windup), baseline);
  const canceled = step(match, attack);
  assert.equal(canceled.state.players[0].windup, undefined);
  assert.equal(hp(canceled), baseline);
  assert.equal(hp(step(match, attack)), baseline);
  assert.ok(hp(step(match, attack)) < baseline);
});
