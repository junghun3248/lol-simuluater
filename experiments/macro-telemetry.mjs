const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const bases = [{ x: 8, y: 92 }, { x: 92, y: 8 }];
const nearBase = player => bases.some(base => distance(player, base) <= 14);
const groupsWithin = 10;
const sampleEvery = 5;

export function groupsOf(players) {
  const unassigned = new Set(players);
  const groups = [];
  for (const player of unassigned) {
    const group = [player];
    unassigned.delete(player);
    for (const member of group) {
      for (const other of unassigned) {
        if (distance(member, other) > groupsWithin) continue;
        group.push(other);
        unassigned.delete(other);
      }
    }
    groups.push(group);
  }
  return groups;
}

export function createMacroTelemetry() {
  let lastTowers = new Map();
  const teams = Object.fromEntries(['blue', 'red'].map(team => [team, {
    fiveActiveSamples: 0, formations: {}, longestFormationSeconds: {}, simultaneousLanePressureSamples: 0,
    supportActiveSamples: 0, supportSoloSamples: 0, supportWithBotSamples: 0, supportGoldAndItemsShare: null,
    recentFormation: null, streak: 0, pressureLanes: new Set(),
  }]));

  function record(state, events) {
    if (state.tick < 600) return;
    const towers = state.units.filter(unit => unit.kind === 'tower' && Number.isInteger(unit.lane));
    for (const tower of towers) {
      const previous = lastTowers.get(tower.id);
      if (previous !== undefined && tower.hp < previous) {
        const opponent = tower.team === 'blue' ? 'red' : 'blue';
        teams[opponent].pressureLanes.add(tower.lane);
      }
    }
    lastTowers = new Map(towers.map(unit => [unit.id, unit.hp]));
    for (const event of events) {
      if (event.type !== 'teleport-arrival') continue;
      const player = state.players.find(unit => unit.id === event.player);
      const team = teams[player.team];
      team.teleports ??= { aloneToGroup: 0, other: 0 };
      const peers = state.players.filter(unit => unit.team === player.team && unit.id !== player.id && unit.hp > 0);
      const soloOrigin = peers.every(peer => distance(peer, event.from) > groupsWithin);
      const joinsGroup = peers.filter(peer => distance(peer, player) <= groupsWithin).length >= 2;
      team.teleports[soloOrigin && joinsGroup ? 'aloneToGroup' : 'other']++;
    }

    if (state.tick % sampleEvery !== 0) return;
    for (const [team, stats] of Object.entries(teams)) {
      const active = state.players.filter(player => player.team === team && player.hp > 0 && !nearBase(player));
      const groups = groupsOf(active);
      if (active.length === 5) {
        stats.fiveActiveSamples++;
        const formation = groups.map(group => group.length).sort((a, b) => a - b).join('-');
        stats.formations[formation] = (stats.formations[formation] ?? 0) + 1;
        stats.streak = stats.recentFormation === formation ? stats.streak + sampleEvery : 0;
        stats.longestFormationSeconds[formation] = Math.max(stats.longestFormationSeconds[formation] ?? 0, stats.streak);
        stats.recentFormation = formation;
      } else {
        stats.streak = 0;
        stats.recentFormation = null;
      }
      if (stats.pressureLanes.size >= 2) stats.simultaneousLanePressureSamples++;
      stats.pressureLanes.clear();
      const support = groups.find(group => group.some(player => player.role === 'support'));
      if (support) {
        stats.supportActiveSamples++;
        if (support.length === 1) stats.supportSoloSamples++;
        if (support.some(player => player.role === 'bot')) stats.supportWithBotSamples++;
      }
      const roster = state.players.filter(player => player.team === team);
      const resources = player => player.gold + player.items.reduce((sum, item) => sum + item.cost, 0);
      const teamGold = roster.reduce((total, player) => total + resources(player), 0);
      stats.supportGoldAndItemsShare = teamGold ? resources(roster.find(player => player.role === 'support')) / teamGold : null;
    }
  }

  return {
    record,
    summary: () => Object.fromEntries(Object.entries(teams).map(([team, stats]) => {
      const { recentFormation, streak, pressureLanes, ...summary } = stats;
      return [team, summary];
    })),
  };
}
