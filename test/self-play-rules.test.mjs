import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addProgress, advanceQuest } from '../src/quest-rules.mjs';
import { castSpell } from '../src/summoner-spells.mjs';
import { createMatch, waitActions } from '../src/match.mjs';

test('quest opens at tick 65, banks roaming time and caps completion', () => {
  const player = { role: 'bot', x: 90, y: 60, hp: 100, gold: 500,
    quest: { points: 0, target: 1350, completedAt: null, roam: 0 } };
  advanceQuest(player, 64);
  assert.equal(player.quest.points, 0);
  advanceQuest(player, 65);
  assert.equal(player.quest.points, 1.5);
  player.x = 40;
  advanceQuest(player, 66);
  assert.equal(player.quest.points, 3);
  assert.equal(player.quest.roam, 0);
  addProgress(player, 1400, 67);
  addProgress(player, 10, 68);
  assert.equal(player.quest.completedAt, 67);
  assert.equal(player.quest.points, 1350);
  assert.equal(player.gold, 800);
});

test('only a selected spell can be cast, and its cooldown is enforced', () => {
  const player = { x: 20, y: 20, hp: 100, maxHp: 600, spells: [{ id: 'Flash', readyAt: 0 }] };
  const action = { spell: 'Flash', x: 50, y: 20 };
  const view = { allies: [], visible: [] };
  assert.equal(castSpell(player, { ...action, spell: 'Heal' }, view, 1), false);
  assert.equal(castSpell(player, action, view, 1), true);
  assert.equal(player.x, 28);
  assert.equal(castSpell(player, action, view, 2), false);
  assert.equal(player.spells[0].readyAt, 301);
});

test('patch quests and spells add no intermediate fitness reward', () => {
  const champion = { id: 'demo', name: 'Demo', hp: 600, attackdamage: 65, armor: 30,
    movespeed: 335, attackrange: 550 };
  const match = createMatch(1, {
    questMode: true, spellPicks: Array.from({ length: 10 }, (_, i) => i % 5 === 1 ? ['Smite', 'Heal'] : ['Flash', 'Heal']),
    loadout: { version: '16.23.1', champions: Array(10).fill(champion) },
  });
  const actions = waitActions();
  actions[0] = { type: 'spell', spell: 'Flash', x: 20, y: 80 };
  const frame = match.step(actions);
  assert.ok(frame.events.some(event => event.type === 'spell'));
  assert.deepEqual(frame.rewards, Array(10).fill(0));
  assert.equal(frame.observations[0].visible.some(unit => unit.id === 'red-nexus'), false);
  assert.equal(frame.observations[0].self.quest.points, 0);
});

test('ranked role binding rejects lane Smite and requires it in both jungles', () => {
  const champion = { id: 'demo', name: 'Demo', hp: 600, attackdamage: 65, armor: 30,
    movespeed: 335, attackrange: 550 };
  const loadout = { version: '16.23.1', champions: Array(10).fill(champion) };
  const valid = Array.from({ length: 10 }, (_, i) => i % 5 === 1 ? ['Heal', 'Smite'] : ['Flash', 'Heal']);
  assert.doesNotThrow(() => createMatch(1, { loadout, spellPicks: valid }));
  for (const index of valid.keys()) {
    const spellPicks = structuredClone(valid);
    spellPicks[index] = index % 5 === 1 ? ['Flash', 'Heal'] : ['Flash', 'Smite'];
    assert.throws(() => createMatch(1, { loadout, spellPicks }), /Smite is required/);
  }
  assert.equal(castSpell({ role: 'mid', spells: [{ id: 'Smite', readyAt: 0 }] },
    { spell: 'Smite' }, {}, 1), false);
});
