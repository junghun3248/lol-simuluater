// Conservative settings for a one-second simulation tick, not measured human limits.
export const humanProxy = Object.freeze({
  id: 'coarse-human-v1',
  commandDelayTicks: 1,
  turnRadiansPerTick: Math.PI / 2,
  attackWindupTicks: 1,
});

export function limitMovement(player, target, speed, turnLimit) {
  const dx = target.x - player.x;
  const dy = target.y - player.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 1e-9) return;
  const desired = Math.atan2(dy, dx);
  const prior = player.heading ?? desired;
  const delta = Math.atan2(Math.sin(desired - prior), Math.cos(desired - prior));
  player.heading = prior + Math.max(-turnLimit, Math.min(turnLimit, delta));
  const stride = Math.min(distance, speed);
  player.x = Math.min(100, Math.max(0, player.x + Math.cos(player.heading) * stride));
  player.y = Math.min(100, Math.max(0, player.y + Math.sin(player.heading) * stride));
}
