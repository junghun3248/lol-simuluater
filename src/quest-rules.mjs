export const laneQuests = {
  top: { target: 1200, lane: 0, minion: 2, takedown: 15 },
  mid: { target: 1350, lane: 1, minion: 2, takedown: 25 },
  bot: { target: 1350, lane: 2, minion: 3, takedown: 15 },
};

export function addProgress(player, amount, tick) {
  if (!player.quest || player.quest.completedAt !== null) return;
  player.quest.points = Math.min(player.quest.target, player.quest.points + amount);
  if (player.quest.points >= player.quest.target) {
    player.quest.completedAt = tick;
    if (player.role === 'bot') player.gold += 300;
  }
}

export function inQuestLane(player) {
  const { x, y } = player;
  if (Math.hypot(x - 8, y - 92) < 15 || Math.hypot(x - 92, y - 8) < 15) return false;
  if (player.role === 'top') return x <= 16 || y <= 16;
  if (player.role === 'bot') return x >= 84 || y >= 84;
  return Math.abs(x + y - 100) <= 11;
}

export function advanceQuest(player, tick) {
  if (!laneQuests[player.role] || !player.hp || tick < 65 || player.quest.completedAt !== null) return;
  const lane = inQuestLane(player);
  const grace = !lane && player.quest.roam > 0;
  if (lane) player.quest.roam = Math.min(60, player.quest.roam + 0.5);
  if (grace) player.quest.roam = Math.max(0, player.quest.roam - 1);
  addProgress(player, lane || grace ? 1.5 : 1 / 3, tick);
}

export function questKill(player, target, tick) {
  const rule = laneQuests[player.role];
  if (!rule || tick < 65) return;
  const progress = player.quest.points / player.quest.target;
  const ownLane = target.lane === rule.lane;
  const multiplier = ownLane || player.quest.roam > 0 ? 1 : 1 - 0.75 * (1 - progress);
  const points = { minion: (ownLane ? rule.minion : rule.minion / 2) * multiplier,
    tower: (ownLane ? 50 : 25) * multiplier, player: rule.takedown, objective: 30 };
  addProgress(player, points[target.kind] ?? 0, tick);
}
