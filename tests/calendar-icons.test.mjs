import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import ts from 'typescript';
import {calendarIcons, calendarIconDay, calendarIconImage, calendarIconMonth, readCalendarIcons, setCalendarIconDay, renameCalendarIcon} from '../lib/calendar-icons.ts';

function database() {
  const sqlite = new DatabaseSync(':memory:');
  // Apply the complete existing migration chain too: no repeated Action Lab tables.
  for (const file of readdirSync(new URL('../drizzle/', import.meta.url)).filter(file => file.endsWith('.sql')).sort())
    sqlite.exec(readFileSync(new URL('../drizzle/' + file, import.meta.url), 'utf8'));
  const db = {prepare(sql) {let values = []; return {
    bind(...args) {values = args; return this;},
    async run() {const result = sqlite.prepare(sql).run(...values); return {meta: {changes: result.changes}};},
    async first() {return sqlite.prepare(sql).get(...values) || null;},
    async all() {return {results: sqlite.prepare(sql).all(...values)};},
  };}};
  return {db, sqlite};
}
const owner = 'owner@example.com';

test('preset identities, dates and names are bounded and calendar-correct', async () => {
  assert.equal(calendarIcons.length, 11);
  assert.equal(calendarIcons[0].key, 'jr-ring'); assert.equal(calendarIcons[0].label, '家庭纪念日');
  assert.deepEqual(calendarIcons.slice(-4).map(icon => [icon.key, icon.label]), [
    ['day-shift', '白班'], ['night-shift', '夜班'], ['iph-shift', 'IPH 班'], ['training', '培训'],
  ]);
  assert.equal(calendarIconImage('day-shift'), '/calendar-icons/day-shift-full.svg');
  assert.equal(calendarIconImage('night-shift'), '/calendar-icons/night-shift-full.svg');
  assert.equal(calendarIconImage('iph-shift'), '/calendar-icons/iph-shift-single.svg');
  assert.equal(calendarIconImage('training'), '/calendar-icons/training-full.svg');
  assert.match(readFileSync(new URL('../public/calendar-icons/day-shift-full.svg', import.meta.url), 'utf8'), />白班</);
  assert.match(readFileSync(new URL('../public/calendar-icons/night-shift-full.svg', import.meta.url), 'utf8'), />夜班</);
  assert.match(readFileSync(new URL('../public/calendar-icons/iph-shift-single.svg', import.meta.url), 'utf8'), />IPH</);
  assert.match(readFileSync(new URL('../public/calendar-icons/training-full.svg', import.meta.url), 'utf8'), />培训</);
  assert.equal(calendarIconDay('2028-02-29'), '2028-02-29');
  for (const value of ['2026-02-29', '2026-04-31', '2026-13-01', '2026-9-01', '2026-09-01T00:00:00Z', '1899-09-01'])
    assert.throws(() => calendarIconDay(value));
  for (const value of [null, '', '2026-00', '2026-13', '2200-01']) assert.throws(() => calendarIconMonth(value));
  const {db, sqlite} = database();
  try {
    for (const label of ['', '   ', 'a'.repeat(33), 'one\ntwo'])
      await assert.rejects(renameCalendarIcon(db, owner, {iconKey: 'sunflower', label, version: 0}), e => e.status === 400);
    await assert.rejects(setCalendarIconDay(db, owner, {day: '2026-09-17', iconKey: 'unknown', present: true}));
    await assert.rejects(setCalendarIconDay(db, owner, {day: '2026-09-17', iconKey: 'jr-ring', present: 'true'}));
    await setCalendarIconDay(db, owner, {day: '2026-09-17', iconKey: 'iris', present: true});
    await renameCalendarIcon(db, owner, {iconKey: 'iris', label: '我自己的含义', version: 0});
    const replaced = await readCalendarIcons(db, owner, '2026-09');
    assert.equal(replaced.meanings.find(icon => icon.key === 'iris').name, '星夜漩涡');
    assert.equal(replaced.meanings.find(icon => icon.key === 'iris').label, '我自己的含义');
    assert.deepEqual(replaced.days.map(day => ({...day})), [{day: '2026-09-17', iconKey: 'iris'}]);
    await setCalendarIconDay(db, owner, {day: '2026-09-18', iconKey: 'cypress', present: true});
    await renameCalendarIcon(db, owner, {iconKey: 'cypress', label: '休息', version: 0});
    const plum = await readCalendarIcons(db, owner, '2026-09');
    assert.equal(plum.meanings.find(icon => icon.key === 'cypress').name, '白梅花枝');
    assert.equal(plum.meanings.find(icon => icon.key === 'cypress').label, '休息');
    assert.ok(plum.days.some(day => day.day === '2026-09-18' && day.iconKey === 'cypress'));
    await setCalendarIconDay(db, owner, {day: '2026-09-19', iconKey: 'night-shift', present: true});
    assert.ok((await readCalendarIcons(db, owner, '2026-09')).days.some(day => day.day === '2026-09-19' && day.iconKey === 'night-shift'));
  } finally {sqlite.close();}
});

test('placements survive reads, are owner/month scoped, and add/remove retries never duplicate', async () => {
  const {db, sqlite} = database();
  try {
    const input = {day: '2026-09-17', iconKey: 'jr-ring', present: true};
    await Promise.all([setCalendarIconDay(db, owner, input), setCalendarIconDay(db, owner, input)]);
    await setCalendarIconDay(db, owner, {...input, iconKey: 'sunflower'});
    await setCalendarIconDay(db, owner, {...input, day: '2026-10-17'});
    assert.equal((await readCalendarIcons(db, owner, '2026-09')).days.length, 2);
    assert.equal((await readCalendarIcons(db, owner, '2026-10')).days.length, 1);
    assert.equal((await readCalendarIcons(db, 'another@example.com', '2026-09')).days.length, 0);
    await setCalendarIconDay(db, 'another@example.com', {...input, present: false});
    assert.equal((await readCalendarIcons(db, owner, '2026-09')).days.length, 2);
    await setCalendarIconDay(db, owner, {...input, present: false});
    await setCalendarIconDay(db, owner, {...input, present: false});
    assert.equal((await readCalendarIcons(db, owner, '2026-09')).days.length, 1);
    assert.equal((await readCalendarIcons(db, owner, '2026-10')).days.length, 1);
    assert.equal(sqlite.prepare('SELECT count(*) n FROM ops_items').get().n, 0);
  } finally {sqlite.close();}
});

test('renames update past/future meanings, preserve dates, and detect conflicting device edits', async () => {
  const {db, sqlite} = database();
  try {
    for (const day of ['2025-09-17', '2027-09-17']) await setCalendarIconDay(db, owner, {day, iconKey: 'jr-ring', present: true});
    const original = {iconKey: 'jr-ring', label: '  结婚纪念日  ', version: 0};
    const first = await renameCalendarIcon(db, owner, original);
    assert.equal(first.label, '结婚纪念日'); assert.equal(first.version, 1);
    assert.equal((await renameCalendarIcon(db, owner, original)).version, 1);
    await assert.rejects(renameCalendarIcon(db, owner, {...original, label: '另一设备', version: 0}), e => e.status === 409);
    const next = await renameCalendarIcon(db, owner, {...original, label: '家庭重要日', version: 1});
    assert.equal(next.version, 2);
    for (const month of ['2025-09', '2027-09']) {
      const value = await readCalendarIcons(db, owner, month);
      assert.equal(value.meanings[0].label, '家庭重要日'); assert.equal(value.days.length, 1);
    }
    assert.equal((await readCalendarIcons(db, 'another@example.com', '2027-09')).meanings[0].label, '家庭纪念日');
  } finally {sqlite.close();}
});

test('API enforces owner authentication, origin, bounded input and no-store responses', async () => {
  const {db, sqlite} = database();
  globalThis.__iconEnv = {DB: db, OPS_OWNER_EMAIL: owner}; globalThis.__iconUser = null;
  const source = readFileSync(new URL('../app/api/calendar-icons/route.ts', import.meta.url), 'utf8')
    .replace("import {env} from 'cloudflare:workers';", 'const env = globalThis.__iconEnv;')
    .replace("import {getChatGPTUser} from '../../chatgpt-auth';", 'const getChatGPTUser = async () => globalThis.__iconUser;')
    .replace("'../../../lib/calendar-icons'", JSON.stringify(new URL('../lib/calendar-icons.ts', import.meta.url).href));
  const compiled = ts.transpileModule(source, {compilerOptions: {target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext}}).outputText;
  const api = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'));
  const get = (query = '?month=2026-09') => api.GET(new Request('https://jr.example/api/calendar-icons' + query));
  const post = (body, origin = 'https://jr.example') => api.POST(new Request('https://jr.example/api/calendar-icons', {
    method: 'POST', headers: {'Content-Type': 'application/json', ...(origin ? {Origin: origin} : {}), 'x-jr-sync-key': 'not-owner-auth'}, body: JSON.stringify(body),
  }));
  const input = {action: 'set_day', day: '2026-09-17', iconKey: 'jr-ring', present: true};
  try {
    assert.equal((await get()).status, 401); assert.equal((await post(input)).status, 401);
    globalThis.__iconUser = {email: 'other@example.com'}; assert.equal((await get()).status, 401);
    globalThis.__iconUser = {email: owner};
    assert.equal((await post(input, null)).status, 403);
    assert.equal((await post(input, 'https://unrelated.example')).status, 403);
    assert.equal((await get('?month=bad')).status, 400);
    assert.equal((await post({...input, iconKey: 'invalid'})).status, 400);
    assert.equal((await post({...input, extra: 'x'.repeat(5000)})).status, 400);
    assert.equal((await post({action: 'delete-all'})).status, 400);
    const response = await post(input);
    assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store');
    const saved = await (await get()).json();
    assert.deepEqual(saved.days, [{day: input.day, iconKey: input.iconKey}]);
    const day = '2026-12-09', nextDay = '2027-03-05';
    const vase = {action: 'set_vase_mark', day, iconKey: 'activity-vase', present: true};
    const walk = {...vase, iconKey: 'activity-dog-walk'};
    sqlite.prepare('INSERT INTO calendar_icon_days (owner_email,day,icon_key,created_at) VALUES (?,?,?,?)')
      .run(owner, '2026-12-10', 'study-classic', '2026-12-09');
    assert.deepEqual((await (await get('?month=2026-12')).json()).vaseMarks, []);
    assert.equal((await post(walk, 'https://unrelated.example')).status, 403);
    globalThis.__iconUser = {email: 'another@example.com'};
    assert.equal((await post(vase)).status, 401);
    globalThis.__iconUser = {email: owner};
    assert.equal((await post(walk)).status, 409);
    assert.equal((await post({...vase, day: '2027-02-29'})).status, 400);
    assert.equal((await post({...vase, iconKey: 'night-shift'})).status, 400);
    assert.equal((await post({...vase, iconKey: 'study-classic'})).status, 400);
    assert.equal((await post({...vase, action: 'set_day'})).status, 400);
    assert.equal((await post({...vase, present: 'yes'})).status, 400);
    assert.equal((await post(vase)).status, 200);
    assert.equal((await post(vase)).status, 200);
    assert.deepEqual((await (await get('?month=2026-12')).json()).vaseMarks, [{day, iconKey: 'activity-vase'}]);
    for (const iconKey of ['activity-dog-walk', 'activity-exercise', 'activity-reading', 'activity-family']) {
      assert.equal((await post({...vase, iconKey})).status, 200);
      assert.equal((await post({...vase, iconKey})).status, 200);
    }
    assert.equal((await post({...vase, day: nextDay})).status, 200);
    const month = await (await get('?month=2026-12')).json();
    assert.deepEqual(month.days, []);
    assert.deepEqual(month.vaseMarks, ['activity-dog-walk', 'activity-exercise', 'activity-family', 'activity-reading', 'activity-vase']
      .map(iconKey => ({day, iconKey})));
    assert.deepEqual((await (await get('?month=2027-03')).json()).vaseMarks, [{day: nextDay, iconKey: 'activity-vase'}]);
    assert.deepEqual((await readCalendarIcons(db, 'another@example.com', '2026-12')).vaseMarks, []);
    assert.equal((await post({...vase, present: false})).status, 409);
    assert.equal((await post({...walk, present: false})).status, 200);
    assert.deepEqual((await (await get('?month=2026-12')).json()).vaseMarks, month.vaseMarks.slice(1));
    assert.equal((await post({...vase, day: nextDay, present: false})).status, 200);
    assert.equal((await post({...vase, day: nextDay, present: false})).status, 200);
    assert.deepEqual((await (await get('?month=2027-03')).json()).vaseMarks, []);
    assert.equal(sqlite.prepare("SELECT count(*) n FROM calendar_icon_days WHERE icon_key='study-classic'").get().n, 1);
    assert.equal(sqlite.prepare('SELECT count(*) n FROM ops_items').get().n, 0);
    assert.doesNotMatch(JSON.stringify(saved), /owner@example/);
    sqlite.close();
    const failed = await get(); assert.equal(failed.status, 503);
    assert.doesNotMatch(JSON.stringify(await failed.json()), /SELECT|SQLITE|owner@example/);
  } finally {delete globalThis.__iconEnv; delete globalThis.__iconUser;}
});
