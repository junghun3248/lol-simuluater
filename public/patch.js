const el = id => document.getElementById(id);
const categories = {
  championFull: '챔피언과 스킬', item: '아이템', runesReforged: '룬',
  summoner: '소환사 주문', map: '지도',
};
const defaultPicks = ['Garen', 'Warwick', 'Annie', 'Ashe', 'Leona', 'Darius', 'Vi', 'Ahri', 'Jinx', 'Braum'];
const stats = { hp: '기본 체력', attackdamage: '기본 공격력', armor: '기본 방어력', movespeed: '이동 속도', attackrange: '공격 사거리' };
const entryName = item => item.name || item.MapName || '이름 없음 · ' + item.catalogId;
const text = value => value?.replace(/<[^>]*>/g, ' ') ?? '';
const data = new Map();
let entries = [];
let frames = [];
let timer;

async function get(url) {
  const result = await fetch(url);
  const body = await result.json();
  if (!result.ok) throw new Error(body.error);
  return body;
}

async function catalog(name) {
  if (!data.has(name)) data.set(name, await get('/api/patch/catalog?name=' + name));
  return data.get(name);
}

function renderDetail() {
  const item = entries[Number(el('entry').value)];
  const category = el('category').value;
  if (!item || !el('entry').selectedOptions.length) {
    el('detail').textContent = '';
    return;
  }
  const lines = [entryName(item)];
  if (category === 'championFull') {
    lines.push(...Object.entries(stats).map(([key, name]) => name + ' ' + item.stats[key]));
    lines.push(...[item.passive, ...item.spells].map(spell => spell.name + '\n' + text(spell.description)));
  } else {
    lines.push(text(item.longDesc ?? item.description));
    if (item.gold) {
      lines.push('총 가격 ' + item.gold.total, '소환사의 협곡 데이터 ' + (item.maps?.['11'] ? '있음' : '없음'));
    }
  }
  el('detail').textContent = lines.join('\n\n');
}

function filter() {
  const q = el('filter').value.trim().toLocaleLowerCase();
  el('entry').replaceChildren(...entries.flatMap((item, index) => {
    const name = entryName(item);
    return name && name.toLocaleLowerCase().includes(q) ? [new Option(name, index)] : [];
  }));
  el('count').textContent = el('entry').options.length + '개 항목';
  el('entry').selectedIndex = 0;
  renderDetail();
}

async function browse() {
  const category = el('category').value;
  try {
    const raw = await catalog(category);
    if (el('category').value !== category) return;
    entries = Array.isArray(raw) ? raw.flatMap(tree => tree.slots.flatMap(slot => slot.runes)) : Object.entries(raw.data).map(([catalogId, item]) => ({ ...item, catalogId }));
    filter();
  } catch (error) {
    el('count').textContent = error.message;
  }
}

function roster(champions) {
  const options = Object.values(champions).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  for (const [offset, team] of ['블루 · 중앙 집결', '레드 · 분산 압박'].entries()) {
    const group = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = team;
    group.append(legend);
    for (const [index, role] of ['탑', '정글', '미드', '바텀', '서포터'].entries()) {
      const label = document.createElement('label');
      const select = document.createElement('select');
      label.textContent = role;
      select.name = 'champion';
      select.replaceChildren(...options.map(champion => new Option(champion.name, champion.id)));
      select.value = defaultPicks[offset * 5 + index];
      label.append(select);
      group.append(label);
    }
    el('picks').append(group);
  }
}

function show() {
  const frame = frames[Number(el('tick').value)];
  if (!frame) return;
  const canvas = el('field');
  const ctx = canvas.getContext('2d');
  const px = value => value * canvas.width / 100;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#527263';
  ctx.lineWidth = 14;
  const lanes = [[[8, 92], [8, 8], [92, 8]], [[8, 92], [92, 8]], [[8, 92], [92, 92], [92, 8]]];
  for (const lane of lanes) {
    ctx.beginPath();
    lane.forEach(([x, y], index) => index ? ctx.lineTo(px(x), px(y)) : ctx.moveTo(px(x), px(y)));
    ctx.stroke();
  }
  for (const unit of [...frame.units, ...frame.players]) {
    if (!unit.hp) continue;
    ctx.fillStyle = unit.team === 'blue' ? '#78b9ff' : unit.team === 'red' ? '#ff8294' : '#ffe192';
    const x = px(unit.x);
    const y = px(unit.y);
    if (unit.kind === 'player') {
      ctx.fillText(unit.champion.name, x + 4, y - 8 - frame.players.indexOf(unit) % 5 * 10);
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, 2 * Math.PI);
      ctx.fill();
    } else {
      const size = unit.kind === 'nexus' ? 22 : unit.kind === 'tower' ? 13 : 6;
      ctx.fillRect(x - size / 2, y - size / 2, size, size);
    }
  }
  el('status').textContent = frame.tick + '틱' + (frame.done ? ' · ' + ({ blue: '블루 승', red: '레드 승' }[frame.winner] ?? '무승부') : '');
  el('health').replaceChildren(...['blue', 'red'].map(team => {
    const group = document.createElement('div');
    for (const player of frame.players.filter(unit => unit.team === team)) {
      const line = document.createElement('p');
      line.textContent = player.champion.name + ' · 체력 ' + Math.round(player.hp) + '/' + player.maxHp;
      group.append(line);
    }
    return group;
  }));
}

function pause() {
  clearInterval(timer);
  timer = null;
  el('play').textContent = '재생';
}

el('category').addEventListener('change', browse);
el('filter').addEventListener('input', filter);
el('entry').addEventListener('change', renderDetail);
el('tick').addEventListener('input', show);
el('play').addEventListener('click', () => {
  if (timer) return pause();
  if (Number(el('tick').value) === frames.length - 1) el('tick').value = 0;
  el('play').textContent = '일시정지';
  timer = setInterval(() => {
    el('tick').value = Number(el('tick').value) + 1;
    show();
    if (Number(el('tick').value) >= frames.length - 1) pause();
  }, 100);
});
el('roster').addEventListener('submit', async event => {
  event.preventDefault();
  pause();
  el('run').disabled = true;
  el('status').textContent = '경기 생성 중';
  try {
    const params = new URLSearchParams(new FormData(event.target));
    ({ frames } = await get('/api/patch/match?' + params));
    el('tick').max = frames.length - 1;
    el('tick').value = 0;
    el('tick').disabled = el('play').disabled = false;
    show();
  } catch (error) {
    el('status').textContent = error.message;
  } finally {
    el('run').disabled = false;
  }
});

try {
  const patch = await get('/api/patch');
  el('version').textContent = '패치 ' + patch.patch + ' · Data Dragon ' + patch.version;
  el('notes').href = patch.notes;
  el('category').replaceChildren(...patch.catalogs.map(name => new Option(categories[name], name)));
  roster((await catalog('championFull')).data);
  el('run').disabled = false;
  await browse();
} catch (error) {
  el('version').textContent = error.message;
}
