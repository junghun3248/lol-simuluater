import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMacroTelemetry, groupsOf } from '../experiments/macro-telemetry.mjs';
import { advanceTeleport, castSpell } from '../src/summoner-spells.mjs';

test('five active players can be classified as 1-1-1-2 and multi-lane pressure is distinct', () => {
  const positions = [[20, 35], [44, 32], [60, 48], [50, 70], [51, 73]];
  const players = ['top', 'jungle', 'mid', 'bot', 'support'].map((role, index) => ({
    id: 'blue-' + role, role, team: 'blue', x: positions[index][0], y: positions[index][1], hp: 500, gold: 500, items: [],
  }));
  assert.deepEqual(groupsOf(players).map(group => group.length), [1, 1, 1, 2]);
  const units = [0, 1].map(lane => ({ id: 'red-tower-' + lane, kind: 'tower', team: 'red', lane, hp: 100 }));
  const stats = createMacroTelemetry();
  stats.record({ tick: 600, players, units }, []);
  for (const unit of units) unit.hp = 90;
  stats.record({ tick: 605, players, units }, [
    { type: 'teleport-arrival', player: 'blue-support', from: { x: 95, y: 95 } },
  ]);
  players[0].hp = 0;
  stats.record({ tick: 610, players, units }, []);
  const blue = stats.summary().blue;
  assert.equal(blue.fiveActiveSamples, 2);
  assert.equal(blue.formations['1-1-1-2'], 2);
  assert.equal(blue.longestFormationSeconds['1-1-1-2'], 5);
  assert.equal(blue.simultaneousLanePressureSamples, 1);
  assert.equal(blue.supportWithBotSamples, 3);
  assert.equal(blue.supportGoldAndItemsShare, 0.2);
});

test('teleport channels, travels, and can be canceled if the ally dies during channel', () => {
  const player = { id: 'blue-top', role: 'top', x: 10, y: 10, level: 9,
    spells: [{ id: 'Teleport', readyAt: 0 }] };
  const target = { id: 'ally-tower', kind: 'tower', hp: 100, x: 80, y: 80 };
  const action = { spell: 'Teleport', target: target.id };
  const view = { allies: [target] };
  assert.equal(castSpell(player, action, view, 600, () => {}, true), true);
  assert.equal(advanceTeleport(player, 601, view.allies), null);
  assert.equal(player.x, 10);
  assert.equal(advanceTeleport(player, 602, []).type, 'teleport-canceled');
  player.spells[0].readyAt = 0;
  assert.equal(castSpell(player, action, view, 650, () => {}, true), true);
  assert.equal(advanceTeleport(player, 657, view.allies).type, 'teleport-arrival');
  assert.equal(player.x, 80);
});
