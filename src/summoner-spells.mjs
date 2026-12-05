// Level-one values where available. Abstract range, damage and timing use engine units.
export const summonerSpells = {
  Flash: { name: '점멸', cooldown: 300 },
  Heal: { name: '회복', cooldown: 240 },
  Ghost: { name: '유체화', cooldown: 240 },
  Barrier: { name: '방어막', cooldown: 180 },
  Ignite: { name: '점화', cooldown: 180 },
  Teleport: { name: '순간이동', cooldown: 300 },
  Smite: { name: '강타', cooldown: 90 },
};

export const freeSpellChoices = Object.keys(summonerSpells).filter(id => id !== 'Smite');

export function legalSpellPicks(role, picks) {
  return Array.isArray(picks) && picks.length === 2 && picks[0] !== picks[1] &&
    Array.from(picks).every(id => Object.hasOwn(summonerSpells, id)) &&
    picks.includes('Smite') === (role === 'jungle');
}

export function castSpell(player, action, view, tick, hit, riftRules = false) {
  if (action.spell === 'Smite' && player.role !== 'jungle') return false;
  const spell = player.spells.find(candidate => candidate.id === action.spell);
  if (!spell || spell.readyAt > tick) return false;
  if (spell.id === 'Teleport') {
    if (!riftRules) return false;
    const target = view.allies.find(unit => unit.id === action.target && teleportTarget(unit));
    if (!target) return false;
    const from = { x: player.x, y: player.y };
    const to = { x: target.x, y: target.y };
    const unleashed = tick >= 600;
    const travel = Math.hypot(to.x - from.x, to.y - from.y) * 148 / (unleashed ? 4500 : 1000);
    const arrivesAt = tick + 3 + Math.ceil(Math.min(unleashed ? 4 : 8, Math.max(0.5, travel)));
    const cooldown = unleashed ? 330 - 10 * Math.min(9, (player.level ?? 1) - 1) : 300;
    player.teleport = { from, to, target: target.id, channelEnds: tick + 3, arrivesAt };
    spell.readyAt = arrivesAt + cooldown;
    return true;
  }
  if (spell.id === 'Flash') {
    const distance = Math.hypot(action.x - player.x, action.y - player.y);
    const fraction = Math.min(1, 8 / (distance || 1));
    player.x += (action.x - player.x) * fraction;
    player.y += (action.y - player.y) * fraction;
  }
  if (spell.id === 'Heal') {
    const ally = view.allies.filter(unit => unit.kind === 'player' && unit !== player &&
      Math.hypot(unit.x - player.x, unit.y - player.y) <= 12).sort((a, b) => a.hp - b.hp)[0];
    for (const target of [player, ally].filter(Boolean)) target.hp = Math.min(target.maxHp, target.hp + 80);
  }
  if (spell.id === 'Ghost') player.ghostUntil = tick + 10;
  if (spell.id === 'Barrier') {
    player.shield = 100;
    player.shieldUntil = tick + 2;
  }
  if (spell.id === 'Ignite' || spell.id === 'Smite') {
    const target = view.visible.find(unit => unit.id === action.target);
    const legal = spell.id === 'Ignite' ? target?.kind === 'player' : ['camp', 'objective', 'minion'].includes(target?.kind);
    if (!legal || Math.hypot(target.x - player.x, target.y - player.y) > 12) return false;
    hit(player, target, spell.id === 'Ignite' ? 70 : riftRules ? 600 : 45, true);
  }
  spell.readyAt = tick + summonerSpells[spell.id].cooldown;
  return true;
}

export const teleportTarget = unit => unit.hp > 0 && ['tower', 'minion'].includes(unit.kind);

export function advanceTeleport(player, tick, allies) {
  const teleport = player.teleport;
  if (!teleport) return null;
  if (tick <= teleport.channelEnds && !allies.some(unit => unit.id === teleport.target && teleportTarget(unit))) {
    delete player.teleport;
    return { type: 'teleport-canceled', player: player.id };
  }
  if (tick < teleport.arrivesAt) return null;
  Object.assign(player, teleport.to);
  delete player.teleport;
  delete player.heading;
  return { type: 'teleport-arrival', player: player.id, from: teleport.from, target: teleport.target };
}
