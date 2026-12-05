// Sources and modeled omissions are recorded in experiments/RIFT_26_23.md.
export const mapUnit = 148;
const towerStats = {
  outer: { hp: 9000, armor: 40, attackDamage: 187 },
  inner: { hp: 5000, armor: 60, attackDamage: 187 },
  inhibitor: { hp: 4750, armor: 60, attackDamage: 187 },
  nexus: { hp: 3500, armor: 60, attackDamage: 165 },
};
const neutrals = [
  { id: 'blue-sentinel', kind: 'camp', hp: 2300, maxLevelHp: 6210, minLevel: 1, armor: 42, mr: 42, attackDamage: 66, attackSpeed: 0.493, attackRange: 150, leashRange: 650, x: 28, y: 54, spawnAt: 55, respawn: 300 },
  { id: 'red-brambleback', kind: 'camp', hp: 2300, maxLevelHp: 6210, minLevel: 1, armor: 42, mr: 42, attackDamage: 66, attackSpeed: 0.493, attackRange: 150, leashRange: 650, x: 72, y: 46, spawnAt: 55, respawn: 300 },
  { id: 'infernal-drake', kind: 'objective', hp: 5106.25, maxLevelHp: 10000, minLevel: 6, armor: 65.6, mr: 47.8, attackDamage: 70, attackSpeed: 0.5, attackRange: 500, leashRange: 1100, x: 62, y: 62, spawnAt: 300, respawn: 300 },
  ...[0, 1, 2].map((index) => ({ id: 'voidgrub-' + index, kind: 'objective', hp: 2269, maxLevelHp: 4700, minLevel: 7, armor: 72.76, mr: 51.38, attackDamage: 21.69, attackSpeed: 0.5, attackRange: 500, leashRange: 1000,
    x: 35 + index * 3, y: 38, spawnAt: 480, despawnAt: 885 })),
  { id: 'rift-herald', kind: 'objective', hp: 11718, maxLevelHp: 18900, minLevel: 9, armor: 87.92, mr: 58.96, attackDamage: 99.5, attackSpeed: 0.4, attackRange: 250, leashRange: 1200, x: 38, y: 38, spawnAt: 900, despawnAt: 1185 },
  { id: 'baron-nashor', kind: 'objective', hp: 17791.75, maxLevelHp: 19190, minLevel: 11, armor: 104.2, mr: 67.1, attackDamage: 350.5, attackSpeed: 0.625, attackRange: 955, leashRange: 1300, x: 38, y: 38, spawnAt: 1200, respawn: 360 },
];

export function physicalDamage(raw, armor, penetration = 0) {
  const effectiveArmor = armor >= 0 ? armor * (1 - penetration) : armor;
  return raw * (effectiveArmor >= 0 ? 100 / (100 + effectiveArmor) : 2 - 100 / (100 - effectiveArmor));
}

export function riftUnits(bases, lanes) {
  const walk = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const tower = (team, tier, id, point, lane) => {
    const stats = towerStats[tier];
    return { id: team + '-tower-' + id, team, kind: 'tower', tier, lane,
      ...point, ...stats, maxHp: stats.hp };
  };
  return Object.entries(bases).flatMap(([team, base]) => {
    const opposingBase = bases[team === 'blue' ? 'red' : 'blue'];
    return [
      { id: team + '-nexus', kind: 'nexus', team, hp: 5500, maxHp: 5500, armor: 0, ...base },
      ...lanes.flatMap((path, lane) => {
        const waypoint = path.length === 3 ? path[1] : opposingBase;
        return [
          tower(team, 'outer', 'outer-' + lane, walk(base, waypoint, 0.38), lane),
          tower(team, 'inner', 'inner-' + lane, walk(base, waypoint, 0.24), lane),
          tower(team, 'inhibitor', 'inhibitor-' + lane, walk(base, waypoint, 0.14), lane),
          { id: team + '-inhibitor-' + lane, team, kind: 'inhibitor', lane, hp: 4000, maxHp: 4000,
            armor: 20, ...walk(base, waypoint, 0.10) },
        ];
      }),
      ...[-1, 1].map(offset => tower(team, 'nexus', 'nexus-' + offset,
        { x: base.x + 3 + offset * 2, y: base.y - 3 + offset * 2 })),
    ];
  }).concat(neutrals.map(unit => ({ ...unit, hp: 0, maxHp: unit.hp, baseHp: unit.hp, team: null,
    range: unit.attackRange / mapUnit, leash: unit.leashRange / mapUnit, homeX: unit.x, homeY: unit.y })));
}

export function structureProtected(unit, units) {
  if (!['nexus', 'tower', 'inhibitor'].includes(unit.kind)) return false;
  const alive = predicate => units.some(other => other.team === unit.team && other.hp > 0 && predicate(other));
  const tower = tier => alive(other => other.kind === 'tower' && other.tier === tier && other.lane === unit.lane);
  const noInhibitorDown = () => !units.some(other => other.team === unit.team && other.kind === 'inhibitor' && other.hp <= 0);
  if (unit.kind === 'nexus') return noInhibitorDown() || alive(other => other.tier === 'nexus');
  if (unit.kind === 'inhibitor') return tower('inhibitor');
  if (unit.tier === 'nexus') return noInhibitorDown();
  if (unit.tier === 'inhibitor') return tower('inner');
  if (unit.tier === 'inner') return tower('outer');
  return false;
}

export function advanceRiftUnits(units, tick, players = []) {
  const average = players.length ? Math.ceil(players.reduce((sum, player) => sum + player.level, 0) / players.length) : 1;
  for (const unit of units) {
    if (unit.team === null && (unit.spawnAt === tick || unit.respawnAt === tick)) {
      unit.level = Math.min(18, Math.max(unit.minLevel, average));
      const fraction = (unit.level - unit.minLevel) / (18 - unit.minLevel);
      unit.maxHp = unit.baseHp + (unit.maxLevelHp - unit.baseHp) * fraction;
      Object.assign(unit, { hp: unit.maxHp, aggro: null, x: unit.homeX, y: unit.homeY, nextShot: 0 });
    }
    if (unit.despawnAt === tick) unit.hp = 0;
    if (unit.team !== null && unit.respawnAt === tick) unit.hp = unit.maxHp * (unit.tier === 'nexus' ? 0.4 : 1);
    if (unit.hp <= 0 || unit.hp >= unit.maxHp) continue;
    if (unit.kind === 'inhibitor') unit.hp = Math.min(unit.maxHp, unit.hp + 15);
    const tiers = unit.tier === 'nexus' ? [0.4, 0.7, 1] : unit.tier === 'inhibitor' ? [0.3, 0.75, 1] : null;
    if (tiers) {
      const ceiling = tiers.find(fraction => unit.maxHp * fraction >= unit.hp) * unit.maxHp;
      unit.hp = Math.min(ceiling, unit.hp + (unit.tier === 'nexus' ? 6 : 3));
    }
  }
}
