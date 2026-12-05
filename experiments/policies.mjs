const base = { blue: { x: 8, y: 92 }, red: { x: 92, y: 8 } };
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const lanes = [1, 0, 1, 2, 2];
const roles = ['top', 'jungle', 'mid', 'bot', 'support'];

// Relative lane numbers exchange the outside lanes after a 180-degree side swap.
function laneOrder(self, policy) {
  const relative = policy === 'split' ? lanes[roles.indexOf(self.role)] : 1;
  const order = [relative, ...[1, 0, 2].filter(lane => lane !== relative)];
  return self.team === 'blue' ? order : order.map(lane => 2 - lane);
}

export const defaultPolicies = ['group', 'split', 'objective'];
export const policies = [...defaultPolicies, 'route', 'dwell'];

export function chooseAction({ self, visible }, policy, memory) {
  if (!self.hp) return { type: 'wait' };
  const enemy = self.team === 'blue' ? 'red' : 'blue';
  const nearby = visible.filter(unit => distance(self, unit) <= (self.range ? Math.min(9, self.range) : 9));
  const opponent = nearby.find(unit => unit.kind === 'player');
  if (opponent) return { type: 'attack', target: opponent.id };

  if (self.hp <= (self.maxHp ?? 100) / 4 && !visible.some(unit => unit.team === enemy && distance(self, unit) <= 12)) {
    return { type: 'recall' };
  }

  const tower = nearby.find(unit => unit.kind === 'tower');
  if (tower) return { type: 'attack', target: tower.id };
  const minion = nearby.find(unit => unit.kind === 'minion');
  if (minion) return { type: 'attack', target: minion.id };

  if ((policy === 'objective' || policy === 'route' || policy === 'dwell') && !memory.objectiveCleared) {
    const objective = { x: 62, y: 62 };
    const target = nearby.find(unit => unit.kind === 'objective');
    if (policy === 'objective' && target) return { type: 'attack', target: target.id };
    if (distance(self, objective) > 9) return { type: 'move', ...objective };
    if (policy === 'dwell' && (memory.dwellTicks ?? 0) < 2) {
      memory.dwellTicks = (memory.dwellTicks ?? 0) + 1;
      return { type: 'wait' };
    }
    memory.objectiveCleared = true;
  }

  const nextTower = laneOrder(self, policy).find(lane => !memory.clearedTowers.has(lane));
  if (nextTower === undefined) {
    const nexus = nearby.find(unit => unit.kind === 'nexus');
    return nexus ? { type: 'attack', target: nexus.id } : { type: 'move', ...base[enemy] };
  }
  const { x, y } = base[enemy];
  const corner = [{ x: 8, y: 8 }, base[self.team], { x: 92, y: 92 }][nextTower];
  const target = { x: x + (corner.x - x) * 0.38, y: y + (corner.y - y) * 0.38 };
  if (distance(self, target) <= Math.min(8, self.range ?? 8) && !visible.some(unit => unit.id === enemy + '-tower-' + nextTower)) {
    memory.clearedTowers.add(nextTower);
    return { type: 'wait' };
  }
  return { type: 'move', ...target };
}
