// Level-one values where available. Abstract range, damage and timing use engine units.
export const summonerSpells = {
  Flash: { name: '점멸', cooldown: 300 },
  Heal: { name: '회복', cooldown: 240 },
  Ghost: { name: '유체화', cooldown: 240 },
  Barrier: { name: '방어막', cooldown: 180 },
  Ignite: { name: '점화', cooldown: 180 },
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
