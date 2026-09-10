import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import ts from 'typescript';
import { blankFinanceMonth, buildFinanceAIReport, changeFinanceCategory, copyFinanceNames, financeComparison, financeHistory, financeObservations, financeSummary, financeTrendPoint, fromFinanceDraft, getFinanceMonth, getFinanceTrends, parseFinanceAmount, restoreFinanceDraft, saveFinanceMonth, shiftFinanceMonth, toFinanceDraft, validateFinanceMonth } from '../lib/monthly-finance.ts';

function database() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../drizzle/0007_yummy_nebula.sql', import.meta.url), 'utf8'));
  sqlite.exec('PRAGMA foreign_keys=ON;');
  function prepare(sql) {
    let values = [];
    return { bind(...args) { values = args; return this; }, async run() { const r = sqlite.prepare(sql).run(...values); return { meta: { changes: r.changes } }; }, async first() { return sqlite.prepare(sql).get(...values) || null; }, async all() { return { results: sqlite.prepare(sql).all(...values) }; } };
  }
  let queue = Promise.resolve();
  const db = { prepare, batch(statements) {
    const run = queue.then(async () => {
      sqlite.exec('BEGIN');
      try { const results = []; for (const statement of statements) results.push(await statement.run()); sqlite.exec('COMMIT'); return results; }
      catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    });
    queue = run.catch(() => {}); return run;
  } };
  return { db, sqlite };
}
const owner = 'owner@example.com';
const entry = (category, amountCents = null, name = '测试项目', mortgageCents = null) => ({ key: crypto.randomUUID(), category, name, amountCents, mortgageCents });
const month = (entries = [], key = '2026-09', reviewed = false) => ({ ...blankFinanceMonth(key), entries, reviewed, requestId: crypto.randomUUID() });

test('cents parsing is exact; blank, zero, commas and invalid input stay distinct', () => {
  assert.equal(parseFinanceAmount(''), null); assert.equal(parseFinanceAmount(' 0 '), 0);
  assert.equal(parseFinanceAmount('0.29'), 29); assert.equal(parseFinanceAmount('1,234.56'), 123456);
  assert.equal(parseFinanceAmount('100.5'), 10050);
  for (const input of ['-1', '1e4', 'Infinity', '1.001', '1,23', '1.234,56', '$20', '1e309', '100000000000']) assert.throws(() => parseFinanceAmount(input));
  const draft = toFinanceDraft(month([entry('cash', 0), entry('credit', null)]));
  assert.equal(draft.entries[0].amount, '0.00'); assert.equal(draft.entries[1].amount, '');
  assert.deepEqual(fromFinanceDraft(draft).entries.map(e => e.amountCents), [0, null]);
});

test('balances and income stay separate; null and blank names prevent a reviewed total', () => {
  const data = month([entry('property', 100_000_000, '房产', 60_000_000), entry('household_income', 1_000_000), entry('household_expense', 800_000), entry('rental_income', 300_000), entry('rental_expense', 100_000)], '2026-09', true);
  const summary = financeSummary(data);
  assert.equal(summary.assets, 100_000_000); assert.equal(summary.liabilities, 60_000_000); assert.equal(summary.net, 40_000_000); assert.equal(summary.combined, 400_000); assert.equal(summary.complete, true);
  assert.equal(financeSummary({ ...data, entries: [...data.entries, entry('cash')] }).complete, false);
  assert.equal(financeSummary({ ...data, entries: [...data.entries, entry('cash', 0)] }).complete, true);
  assert.equal(financeSummary({ ...data, entries: [...data.entries, entry('cash', 0, '   ')] }).complete, false);
  const before = financeSummary(month([entry('savings', 100000), entry('cash', 0)], '2026-09', true));
  const after = financeSummary(month([entry('savings', 50000), entry('cash', 50000)], '2026-09', true));
  assert.equal(before.net, after.net); assert.equal(before.combined, after.combined);
});

test('month validation rejects malformed/overflow data and accepts partial drafts', () => {
  const data = month([entry('cash')]);
  assert.equal(validateFinanceMonth(data).entries[0].amountCents, null);
  for (const patch of [{ month: '2026-13' }, { version: -1 }, { snapshotDate: '2026-09-31' }, { snapshotDate: '2026-08-31' }, { reviewed: true }, { note: 'x'.repeat(3001) }, { entries: Array.from({ length: 201 }, () => entry('cash', 0)) }]) assert.throws(() => validateFinanceMonth({ ...data, ...patch }));
  for (const patch of [{ amountCents: Number.MAX_SAFE_INTEGER }, { amountCents: -1 }, { amountCents: 0.2 }, { mortgageCents: 1 }, { category: 'hacked' }, { name: 'x'.repeat(161) }]) assert.throws(() => validateFinanceMonth({ ...data, entries: [{ ...data.entries[0], ...patch }] }));
  assert.throws(() => validateFinanceMonth({ ...data, entries: [data.entries[0], data.entries[0]] }));
  assert.equal(validateFinanceMonth({ ...month([], '2028-02'), snapshotDate: '2028-02-29' }).snapshotDate, '2028-02-29');
  assert.throws(() => validateFinanceMonth({ ...month([], '2027-02'), snapshotDate: '2027-02-29' }));
});

test('four asset classes include homes, vehicles and pensions once; comparable assets exclude them and debt', () => {
  const data = month([entry('property', 100_000_000, '房子', 60_000_000), entry('vehicle', 5_000_000, '车', 1_000_000), entry('savings', 1_000_000), entry('cash', 50000), entry('investment', 2_000_000), entry('pension', 8_000_000), entry('credit', 10000)], '2026-09', true);
  const s = financeSummary(validateFinanceMonth(data));
  assert.deepEqual(s.assetGroups, { fixed: 105_000_000, liquid: 1_050_000, investment: 2_000_000, pension: 8_000_000 });
  assert.equal(s.assets, 116_050_000); assert.equal(s.liabilities, 61_010_000); assert.equal(s.net, 55_040_000);
  assert.equal(s.comparableAssets, 3_050_000); assert.equal(s.combined, 0);
  const previous = { ...data, month: '2026-08', entries: data.entries.map(e => ['property', 'vehicle', 'pension', 'credit'].includes(e.category) ? { ...e, amountCents: e.amountCents + 900_000 } : e) };
  const diff = financeComparison(data, previous);
  assert.equal(diff.comparableAssets, 0); assert.equal(diff.liquid, 0); assert.equal(diff.investment, 0);
  assert.equal(Object.hasOwn(diff, 'assets'), false); assert.equal(Object.hasOwn(diff, 'net'), false);
  assert.match(financeObservations(data, previous).join(' '), /可对比资产（流动资金＋股票基金）没有变化/);
  const report = buildFinanceAIReport(data, [previous, data].map(financeTrendPoint));
  const payload = JSON.parse(report.slice(report.indexOf('\n[') + 1));
  assert.equal(payload[1].comparableAssets, 3_050_000);
  for (const key of ['assets', 'net', 'sums', 'pension', 'fixed', 'liabilities', 'mortgages', 'vehicleLoans']) assert.equal(Object.hasOwn(payload[1], key), false);
  assert.doesNotMatch(JSON.stringify(payload), /100000000|8000000|60000000/);
});

test('reclassifying keeps identities and values without dropping known, unknown or invalid loans', () => {
  const data = month([entry('investment', 25000, '养老金旧记录'), entry('property', 100000, '已有贷款的车', 50000)], '2026-09', true);
  const draft = toFinanceDraft(data), pension = changeFinanceCategory(draft, draft.entries[0].key, 'pension');
  assert.equal(pension.reviewed, false); assert.equal(pension.entries[0].key, draft.entries[0].key);
  assert.equal(pension.entries[0].name, draft.entries[0].name); assert.equal(pension.entries[0].amount, draft.entries[0].amount);
  assert.equal(draft.entries[0].category, 'investment');
  assert.equal(financeSummary(fromFinanceDraft(pension)).assets, financeSummary(data).assets);
  assert.equal(financeSummary(fromFinanceDraft(pension)).net, financeSummary(data).net);
  const car = changeFinanceCategory(pension, draft.entries[1].key, 'vehicle');
  assert.equal(car.entries[1].mortgage, '500.00');
  assert.equal(fromFinanceDraft(car).entries[1].mortgageCents, 50000);
  for (const value of ['500.00', '', '格式错误']) {
    const withLoan = { ...draft, entries: [{ ...draft.entries[1], mortgage: value }] };
    assert.throws(() => changeFinanceCategory(withLoan, withLoan.entries[0].key, 'cash'));
    assert.equal(withLoan.entries[0].mortgage, value);
  }
  const noLoan = { ...draft, entries: [{ ...draft.entries[1], mortgage: '0' }] };
  assert.equal(changeFinanceCategory(noLoan, noLoan.entries[0].key, 'investment').entries[0].mortgage, '');
  assert.throws(() => fromFinanceDraft({ ...draft, entries: [{ ...draft.entries[1], category: 'investment' }] }));
  assert.throws(() => changeFinanceCategory(draft, draft.entries[0].key, 'credit'));
  const copied = copyFinanceNames(fromFinanceDraft(car), '2026-10');
  assert.deepEqual(copied.entries.map(e => [e.category, e.amount, e.mortgage]), [['pension', '', ''], ['vehicle', '', '']]);
  assert.deepEqual(restoreFinanceDraft(JSON.stringify(copied), '2026-10'), copied);
  assert.throws(() => validateFinanceMonth({ ...fromFinanceDraft(copied), reviewed: true }));
});

test('new category saves preserve old revisions and every comparison consumer uses liquid plus stocks only', async () => {
  const { db, sqlite } = database();
  try {
    const original = await saveFinanceMonth(db, owner, month([entry('investment', 1000, '原先的养老金记录'), entry('property', 5000, '车辆旧分类', 0), entry('savings', 300)], '2026-08', true));
    const adjusted = changeFinanceCategory(changeFinanceCategory(toFinanceDraft(original), original.entries[0].key, 'pension'), original.entries[1].key, 'vehicle');
    const revised = await saveFinanceMonth(db, owner, { ...fromFinanceDraft(adjusted), reviewed: true, requestId: crypto.randomUUID() });
    assert.deepEqual((await getFinanceMonth(db, owner, '2026-08', 1)).entries, original.entries);
    assert.equal(revised.entries.length, original.entries.length);
    assert.deepEqual(revised.entries.map(e => [e.key,e.name,e.amountCents,e.mortgageCents]), original.entries.map(e => [e.key,e.name,e.amountCents,e.mortgageCents]));
    const sep = await saveFinanceMonth(db, owner, { ...revised, month: '2026-09', snapshotDate: '2026-09-30', version: 0, requestId: crypto.randomUUID(), entries: revised.entries.map(e => e.category === 'savings' ? { ...e, amountCents: 500 } : e) });
    const trends = await getFinanceTrends(db, owner, '2026-09');
    assert.deepEqual(trends.map(p => p.summary.comparableAssets), [300, 500]);
    assert.equal(financeComparison(sep, revised).comparableAssets, 200);
    assert.equal(financeSummary(revised).net, financeSummary(original).net);
  } finally { sqlite.close(); }
});

test('copying names crosses years but leaves amounts blank and original unchanged; invalid drafts recover', () => {
  const old = month([entry('savings', 1234, '同名账户'), entry('savings', 5678, '同名账户'), entry('property', 10_000, '房产', 5000)], '2026-12', true);
  const copied = copyFinanceNames(old, shiftFinanceMonth(old.month, 1));
  assert.equal(copied.month, '2027-01'); assert.equal(copied.reviewed, false); assert.equal(copied.version, 0);
  assert.deepEqual(copied.entries.map(e => [e.amount, e.mortgage]), [['', ''], ['', ''], ['', '']]);
  assert.deepEqual(copied.entries.map(e => e.key), old.entries.map(e => e.key));
  copied.entries[0].name = '修改名称'; assert.equal(old.entries[0].name, '同名账户');
  copied.entries[0].amount = '还没有查';
  assert.deepEqual(restoreFinanceDraft(JSON.stringify(copied), '2027-01'), copied);
  assert.equal(restoreFinanceDraft(JSON.stringify(copied), '2026-12'), null);
  assert.equal(restoreFinanceDraft('malformed', '2027-01'), null);
});

test('owner-scoped saves persist across devices with immutable, recoverable history and month isolation', async () => {
  const { db, sqlite } = database();
  try {
    const input = month([entry('cash', 1000)]), first = await saveFinanceMonth(db, owner, input);
    assert.equal(first.version, 1); assert.equal((await saveFinanceMonth(db, owner, input)).version, 1);
    assert.equal((await getFinanceMonth(db, owner, '2026-09')).entries[0].amountCents, 1000);
    assert.equal(await getFinanceMonth(db, 'other@example.com', '2026-09'), null);
    assert.deepEqual(await financeHistory(db, 'other@example.com', '2026-09'), []);
    const edited = await saveFinanceMonth(db, owner, { ...first, entries: [], requestId: crypto.randomUUID() });
    assert.equal(edited.version, 2); assert.equal(edited.entries.length, 0);
    assert.equal((await getFinanceMonth(db, owner, '2026-09', 1)).entries[0].amountCents, 1000);
    assert.deepEqual((await financeHistory(db, owner, '2026-09')).map(r => r.version), [2, 1]);
    await assert.rejects(saveFinanceMonth(db, owner, { ...first, requestId: crypto.randomUUID() }), e => e.status === 409);
    await saveFinanceMonth(db, owner, month([entry('cash', 2000)], '2026-10'));
    assert.equal((await getFinanceMonth(db, owner, '2026-09')).version, 2);
    const restored = await saveFinanceMonth(db, owner, { ...first, version: 2, requestId: crypto.randomUUID() });
    assert.equal(restored.version, 3); assert.equal(restored.entries[0].amountCents, 1000);
    assert.equal(sqlite.prepare('SELECT count(*) n FROM finance_revisions').get().n, 4);
  } finally { sqlite.close(); }
});

test('concurrent edits and same-request conflicting payloads cannot append to immutable versions', async () => {
  const { db, sqlite } = database();
  try {
    const a = month([entry('cash', 500)]);
    const identical = await Promise.all([saveFinanceMonth(db, owner, a), saveFinanceMonth(db, owner, a)]);
    assert.equal(identical[0].version, identical[1].version);
    const base = { ...identical[0], requestId: crypto.randomUUID() };
    const secondInput = { ...base, entries: [...base.entries, entry('cash', 900)] };
    const results = await Promise.allSettled([saveFinanceMonth(db, owner, base), saveFinanceMonth(db, owner, secondInput)]);
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
    const saved = await getFinanceMonth(db, owner, '2026-09');
    // Hashing is asynchronous: either request may win. Only that request's exact
    // entries may persist; the losing payload must never append extra rows.
    assert.deepEqual(saved.entries, results[0].status === 'fulfilled' ? base.entries : secondInput.entries);
    assert.equal((await getFinanceMonth(db, owner, '2026-09', 1)).entries.length, 1);
    const racers = await Promise.allSettled([saveFinanceMonth(db, owner, { ...saved, requestId: crypto.randomUUID(), note: 'a' }), saveFinanceMonth(db, owner, { ...saved, requestId: crypto.randomUUID(), note: 'b' })]);
    assert.equal(racers.filter(r => r.status === 'fulfilled').length, 1);
    assert.equal((await getFinanceMonth(db, owner, '2026-09')).version, 3);
    // Same mutation key reused concurrently for a different month must not point
    // the second month's head at the first month's revision.
    const common = crypto.randomUUID();
    await Promise.allSettled([saveFinanceMonth(db, owner, { ...month([entry('cash', 1)], '2026-11'), requestId: common }), saveFinanceMonth(db, owner, { ...month([entry('cash', 2)], '2026-12'), requestId: common })]);
    const nov = await getFinanceMonth(db, owner, '2026-11'), dec = await getFinanceMonth(db, owner, '2026-12');
    assert.equal([nov, dec].filter(Boolean).length, 1);
  } finally { sqlite.close(); }
});

test('failed batch rolls back header, revision and all entries; retry succeeds', async () => {
  const { db, sqlite } = database();
  try {
    const original = await saveFinanceMonth(db, owner, month([entry('cash', 100)]));
    sqlite.exec("CREATE TRIGGER fail_entry BEFORE INSERT ON finance_entries BEGIN SELECT RAISE(ABORT, 'simulated'); END");
    const input = { ...original, requestId: crypto.randomUUID(), entries: [entry('cash', 200)] };
    await assert.rejects(saveFinanceMonth(db, owner, input));
    assert.equal((await getFinanceMonth(db, owner, '2026-09')).version, 1);
    assert.equal(sqlite.prepare('SELECT count(*) n FROM finance_revisions').get().n, 1);
    sqlite.exec('DROP TRIGGER fail_entry');
    assert.equal((await saveFinanceMonth(db, owner, input)).version, 2);
  } finally { sqlite.close(); }
});

test('200 line items save with bounded statements and retain null, zero and exact order', async () => {
  const { db, sqlite } = database();
  try {
    let statements = 0;
    const bounded = { ...db, batch: list => { statements = list.length; return db.batch(list); } };
    const data = month(Array.from({ length: 200 }, (_, i) => entry('savings', i === 0 ? null : i, `账户 ${i}`)));
    const saved = await saveFinanceMonth(bounded, owner, data);
    assert.equal(statements, 4); assert.equal(saved.entries.length, 200);
    assert.deepEqual(saved.entries, data.entries);
    assert.equal((await getFinanceTrends(db, owner, '2026-09'))[0].summary.missing, 1);
  } finally { sqlite.close(); }
});

test('comparison and trends use contiguous reviewed months without treating missing as zero', async () => {
  const { db, sqlite } = database();
  try {
    const aug = await saveFinanceMonth(db, owner, month([entry('household_expense', 100), entry('rental_income', 100)], '2026-08', true));
    const sep = await saveFinanceMonth(db, owner, month([entry('household_expense', 200), entry('rental_income', 100)], '2026-09', true));
    const diff = financeComparison(sep, aug); assert.equal(diff.combined, -100); assert.equal(diff.householdExpense, 100);
    assert.equal(financeComparison({ ...sep, reviewed: false }, aug), null);
    assert.equal(financeComparison({ ...sep, month: '2026-10' }, aug), null);
    const changed = await saveFinanceMonth(db, owner, { ...sep, entries: [entry('cash', null)], reviewed: false, requestId: crypto.randomUUID() });
    const trends = await getFinanceTrends(db, owner, '2026-09');
    assert.deepEqual(trends.map(t => t.month), ['2026-08', '2026-09']);
    assert.equal(trends[0].summary.combined, 0); assert.equal(trends[1].summary.complete, false); assert.equal(trends[1].version, 2);
    assert.deepEqual(await getFinanceTrends(db, 'other@example.com', '2026-09'), []);
    assert.deepEqual((await getFinanceTrends(db, owner, '2026-08')).map(t => t.month), ['2026-08']);
    const report = buildFinanceAIReport(changed, trends);
    assert.doesNotMatch(report, /owner@example|测试项目|Infinity|NaN/);
    assert.match(report, /草稿/);
    assert.match(financeObservations(sep, aug).join(' '), /支出超过收入/);
    assert.match(financeObservations(changed, aug).join(' '), /暂不/);
    assert.equal(financeTrendPoint(sep).summary.combined, -100);
  } finally { sqlite.close(); }
});

test('finance API enforces owner auth, origin, size and revision checks with no bridge-key bypass', async () => {
  const { db, sqlite } = database();
  globalThis.__financeEnv = { DB: db, OPS_OWNER_EMAIL: owner }; globalThis.__financeUser = null;
  const source = readFileSync(new URL('../app/api/finance/route.ts', import.meta.url), 'utf8')
    .replace('import { env } from "cloudflare:workers";', 'const env = globalThis.__financeEnv;')
    .replace('import { getChatGPTUser } from "../../chatgpt-auth";', 'const getChatGPTUser = async () => globalThis.__financeUser;')
    .replace('"../../../lib/monthly-finance"', JSON.stringify(new URL('../lib/monthly-finance.ts', import.meta.url).href));
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  const api = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'));
  const get = (query = '?month=2026-09') => api.GET(new Request('https://jr.example/api/finance' + query));
  const post = (payload, origin = 'https://jr.example') => api.POST(new Request('https://jr.example/api/finance', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}), 'x-jr-sync-key': 'cannot-authorize' }, body: JSON.stringify(payload) }));
  try {
    assert.equal((await get()).status, 401); assert.equal((await post(month())).status, 401);
    globalThis.__financeUser = { email: 'someone@example.com' }; assert.equal((await get()).status, 401);
    globalThis.__financeUser = { email: owner };
    assert.equal((await post(month(), 'https://evil.example')).status, 403); assert.equal((await post(month(), null)).status, 403);
    assert.equal((await get('?month=2026-99')).status, 400); assert.equal((await get('?month=2026-09&version=-1')).status, 400);
    assert.equal((await post({ ...month(), note: 'x'.repeat(256001) })).status, 400);
    const response = await post(month([entry('cash', 0)], '2026-09', true));
    assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store');
    const data = await (await get()).json(); assert.equal(data.data.entries[0].amountCents, 0); assert.equal(data.trends.length, 1);
    assert.equal(Object.hasOwn(data.data, 'owner_email'), false);
    assert.equal((await get('?month=2026-09&version=1')).status, 200); assert.equal((await get('?month=2026-09&version=99')).status, 404);
    assert.equal((await post({ ...month(), entries: [], version: 0 })).status, 409);
    sqlite.close(); const failed = await get(); assert.equal(failed.status, 503); assert.doesNotMatch(JSON.stringify(await failed.json()), /SQL|D1|owner@example/);
  } finally { delete globalThis.__financeEnv; delete globalThis.__financeUser; }
});
