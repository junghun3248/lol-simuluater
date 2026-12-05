import { readFile } from 'node:fs/promises';
import patch from '../config/kr-patch.json' with { type: 'json' };
import { chooseAction } from '../experiments/policies.mjs';
import { createMatch } from './match.mjs';

const cache = new Map();
async function catalog(name) {
  if (!cache.has(name)) {
    const file = new URL('../.patch-cache/' + patch.version + '/' + name + '.json', import.meta.url);
    cache.set(name, readFile(file, 'utf8').then(JSON.parse).catch(error => {
      cache.delete(name);
      throw error;
    }));
  }
  return cache.get(name);
}

export async function patchPreview(url, res) {
  const reply = (status, data) => res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-cache',
  }).end(JSON.stringify(data));

  try {
    if (url.pathname === '/api/patch') return reply(200, patch);
    if (url.pathname === '/api/patch/catalog') {
      const name = url.searchParams.get('name');
      return patch.catalogs.includes(name) ? reply(200, await catalog(name)) : reply(404, { error: 'Catalog not found' });
    }
    if (url.pathname !== '/api/patch/match') return reply(404, { error: 'Route not found' });
    const seed = Number(url.searchParams.get('seed') ?? 42);
    const ids = url.searchParams.getAll('champion');
    const available = (await catalog('championFull')).data;
    if (ids.length !== 10 || !ids.every(id => Object.hasOwn(available, id))) {
      return reply(400, { error: '양 팀의 챔피언을 5명씩 선택하세요.' });
    }
    const champions = ids.map(id => {
      const { name, stats } = available[id];
      const { hp, attackdamage, armor, movespeed, attackrange } = stats;
      return { id, name, hp, attackdamage, armor, movespeed, attackrange };
    });
    const match = createMatch(seed, { maxTicks: 180, loadout: { version: patch.version, champions } });
    const memories = champions.map(() => ({ clearedTowers: new Set() }));
    const frames = [];
    let frame = match.snapshot();
    while (true) {
      frames.push({ ...frame.state, events: frame.events ?? [] });
      if (frame.state.done) break;
      frame = match.step(frame.observations.map((view, index) =>
        chooseAction(view, index < 5 ? 'group' : 'split', memories[index])));
    }
    return reply(200, { seed, patch, frames });
  } catch (error) {
    if (error.code === 'ENOENT') return reply(503, { error: '패치 데이터가 필요합니다. node scripts/sync-patch.mjs' });
    if (error instanceof RangeError) return reply(400, { error: '시드는 1–4294967295 범위의 정수여야 합니다.' });
    console.error(error);
    return reply(500, { error: '패치 데이터를 처리하지 못했습니다.' });
  }
}
