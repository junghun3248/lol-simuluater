const itemFields = {
  FlatPhysicalDamageMod: 'ad', FlatHPPoolMod: 'hp', FlatArmorMod: 'armor',
  FlatSpellBlockMod: 'mr', FlatMagicDamageMod: 'ap',
};

export const componentIds = ['1036', '1028', '1029', '1033', '1052'];

export function combatCatalog(champions, items) {
  const skills = {};
  for (const [id, index, base, ap] of [['Ryze', 1, 60, 0.7], ['Syndra', 0, 90, 0.7]]) {
    const spell = champions[id].spells[index];
    skills[id] = { id: spell.id, range: spell.range[0], cost: spell.cost[0], cooldown: spell.cooldown[0], base, ap };
  }
  return {
    skills,
    items: Object.fromEntries(componentIds.map(id => {
      const item = items[id];
      if (!item.maps['11'] || !item.gold.purchasable) throw new Error('Invalid Rift component: ' + id);
      return [id, { name: item.name, cost: item.gold.total, stats: Object.fromEntries(
        Object.entries(item.stats).filter(([field]) => field in itemFields)
          .map(([field, value]) => [itemFields[field], value])) }];
    })),
  };
}

export function growthFactor(level) {
  const levels = level - 1;
  return levels * (0.7025 + 0.0175 * levels);
}

export function refreshChampion(player) {
  const { champion, xp } = player;
  let level = 1;
  while (level < 18 && xp >= level * (230 + 50 * level)) level++;
  const f = growthFactor(level);
  const bonus = { hp: 0, ad: 0, armor: 0, mr: 0, ap: 0 };
  for (const item of player.items) {
    for (const [key, value] of Object.entries(item.stats)) bonus[key] += value;
  }
  const grown = (key, fallback = 0) => (champion[key] ?? fallback) + (champion[key + 'perlevel'] ?? 0) * f;
  const hp = grown('hp') + bonus.hp;
  const mana = grown('mp');
  if (player.hp > 0) player.hp = Math.min(hp, player.hp + hp - player.maxHp);
  player.mana = Math.min(mana, (player.mana ?? mana) + mana - (player.maxMana ?? mana));
  player.maxHp = hp;
  player.maxMana = mana;
  player.level = level;
  player.combat = {
    ad: grown('attackdamage') + bonus.ad, armor: grown('armor') + bonus.armor,
    mr: grown('spellblock') + bonus.mr, ap: bonus.ap,
    attackSpeed: (champion.attackspeed ?? 0.625) * (1 + (champion.attackspeedperlevel ?? 0) * f / 100),
    hpRegen: grown('hpregen'), manaRegen: grown('mpregen'),
  };
}

export function buyComponent(player, item, id, base) {
  if (!item?.stats || !Number.isFinite(item.cost) || player.items.length >= 6 || player.gold < item.cost ||
      Math.hypot(player.x - base.x, player.y - base.y) > 3) return false;
  player.gold -= item.cost;
  player.items.push({ id, ...item });
  refreshChampion(player);
  return true;
}

export function castChampionSkill(player, target, visible, tick, unitScale, hit) {
  const skill = player.skill;
  if (!skill || !target || player.mana < skill.cost || tick < (player.skillReadyAt ?? 0) ||
      Math.hypot(player.x - target.x, player.y - target.y) > skill.range / unitScale) return false;
  const legalTarget = unit => ['player', 'minion', 'camp', 'objective'].includes(unit.kind);
  if (!legalTarget(target)) return false;
  player.mana -= skill.cost;
  player.skillReadyAt = tick + skill.cooldown;
  const damage = skill.base + skill.ap * player.combat.ap;
  if (skill.id === 'RyzeW') {
    hit(player, target, damage, 'magic');
    target.slowUntil = tick + 1.5;
  } else if (skill.id === 'SyndraQ') {
    for (const unit of visible) {
      if (legalTarget(unit) && Math.hypot(unit.x - target.x, unit.y - target.y) <= 210 / unitScale) {
        hit(player, unit, damage, 'magic');
      }
    }
  }
  return true;
}
