import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import ts from 'typescript';
import { blankFinanceMonth, buildFinanceAIReport, carriedInvestmentCount, carryFinanceValuations, changeFinanceCategory, copyFinanceNames, defaultSnapshotDate, financeComparison, financeHistory, financeMetricValue, financeObservations, financeSummary, financeTrendPoint, financeTrendStartMonth, fromFinanceDraft, getFinanceCarrySource, getFinanceMonth, getFinanceTrends, newFinanceMonth, parseFinanceAmount, restoreFinanceDraft, saveFinanceMonth, shiftFinanceMonth, toFinanceDraft, validateFinanceMonth } from '../lib/monthly-finance.ts';

function database() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../drizzle/0007_yummy_nebula.sql', import.meta.url), 'utf8'));
  sqlite.exec(readFileSync(new URL('../drizzle/0014_finance_valuation_date.sql', import.meta.url), 'utf8'));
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

test('accounting month and balance date are independent, including recovered cross-month drafts', () => {
  const november = { ...month([entry('cash', 0)], '2026-11'), snapshotDate: '2026-10-31' };
  assert.equal(validateFinanceMonth(november).snapshotDate, '2026-10-31');
  const draft = toFinanceDraft(november);
  assert.deepEqual(restoreFinanceDraft(JSON.stringify(draft), '2026-11'), draft);
  assert.equal(restoreFinanceDraft(JSON.stringify(draft), '2026-10'), null);
  assert.equal(validateFinanceMonth({ ...november, month: '2026-10', snapshotDate: '2026-10-18' }).month, '2026-10');
  for (const snapshotDate of ['2026-02-30', '2026-13-01', '1999-12-31', '2101-01-01', 'not-a-date']) {
    assert.throws(() => validateFinanceMonth({ ...november, snapshotDate }));
  }
});

test('current and future months default to the actual Brisbane date, not a future month end', t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-10-31T02:00:00Z') });
  assert.equal(defaultSnapshotDate('2026-10'), '2026-10-31');
  assert.equal(defaultSnapshotDate('2026-11'), '2026-10-31');
  assert.equal(defaultSnapshotDate('2027-01'), '2026-10-31');
  assert.equal(defaultSnapshotDate('2026-09'), '2026-09-30');
});

test('existing valuation dates survive balance-date edits and fresh cross-month valuations are not carried', () => {
  const data = { ...month([{ ...entry('investment', 12345), valuationDate: '2026-10-31' }], '2026-11'), snapshotDate: '2026-10-31' };
  const draft = toFinanceDraft(data);
  assert.equal(carriedInvestmentCount(fromFinanceDraft(draft)), 0);
  const later = fromFinanceDraft({ ...draft, snapshotDate: '2026-11-02' });
  assert.equal(later.entries[0].valuationDate, '2026-10-31');
  assert.equal(carriedInvestmentCount(later), 1);
  const inMonth = toFinanceDraft({ ...data, entries: [{ ...data.entries[0], valuationDate: '2026-11-01' }], snapshotDate: '2026-11-01' });
  assert.equal(fromFinanceDraft({ ...inMonth, snapshotDate: '2026-11-03' }).entries[0].valuationDate, '2026-11-01');
  const edited = fromFinanceDraft({ ...draft, snapshotDate: '2026-11-02', entries: [{ ...draft.entries[0], amount: '150.00', valuationDate: undefined }] });
  assert.equal(edited.entries[0].valuationDate, '2026-11-02');
  assert.equal(carriedInvestmentCount(edited), 0);
  assert.throws(() => fromFinanceDraft({ ...draft, snapshotDate: '2026-10-30' }), /估值日期/);
});

test('saved completeness depends on entered values, never the legacy reviewed flag', () => {
  const entries = [entry('cash', 0), entry('property', 10000, '测试房产', 0)];
  for (const reviewed of [false, true]) {
    assert.equal(financeSummary(validateFinanceMonth(month(entries, '2026-10', reviewed))).complete, true);
    for (const partial of [[], [entry('cash')], [entry('cash', 0, '')], [entry('property', 10000, '测试房产')]]) {
      assert.equal(financeSummary(validateFinanceMonth(month(partial, '2026-10', reviewed))).complete, false);
    }
  }
  const previous = month(entries, '2026-10', false), current = month(entries, '2026-11', false);
  assert.ok(financeComparison(current, previous));
  assert.match(financeObservations(current, previous).join(' '), /已填.*不代表.*全部/);
  const report = buildFinanceAIReport(current, [previous, current].map(financeTrendPoint));
  assert.doesNotMatch(report, /草稿|已核对|标记已核对/);
  assert.match(report, /已填项目完整/);
});

test('partial reviewed records and cross-month dates save without rewriting earlier history', async () => {
  const { db, sqlite } = database();
  try {
    const october = await saveFinanceMonth(db, owner, { ...month([entry('cash', 12345)], '2026-10', false), snapshotDate: '2026-10-05' });
    const before = await getFinanceMonth(db, owner, '2026-10');
    const input = { ...month([entry('cash'), entry('property', 12345, '测试房产')], '2026-11', true), snapshotDate: '2026-10-31' };
    const november = await saveFinanceMonth(db, owner, input);
    assert.equal(november.month, '2026-11'); assert.equal(november.snapshotDate, '2026-10-31');
    assert.equal(november.reviewed, true); assert.equal(november.entries[0].amountCents, null);
    assert.equal(november.entries[1].mortgageCents, null); assert.equal(financeSummary(november).complete, false);
    assert.equal((await saveFinanceMonth(db, owner, input)).version, 1);
    assert.deepEqual(await getFinanceMonth(db, owner, '2026-10'), before);
    assert.deepEqual(await getFinanceMonth(db, owner, '2026-10', october.version), before);
    assert.equal((await getFinanceTrends(db, owner, '2026-11'))[0].summary.complete, true);
  } finally { sqlite.close(); }
});

test('new months inherit valuations and loans, but not bank, credit balances or flows', () => {
  const old = { ...month(['property', 'vehicle', 'investment', 'pension', 'savings', 'cash', 'credit', 'household_income', 'rental_expense'].map(c => entry(c, 12345, c, ['property', 'vehicle'].includes(c) ? 1000 : null)), '2026-08'), snapshotDate: '2026-08-31' };
  old.entries[2].valuationDate = '2026-06-30';
  const before = structuredClone(old), next = newFinanceMonth(old, '2026-09');
  assert.deepEqual(next.entries.map(e => e.amount), ['123.45', '123.45', '123.45', '123.45', '', '', '', '', '']);
  assert.deepEqual(next.entries.map(e => e.mortgage), ['10.00', '10.00', '', '', '', '', '', '', '']);
  assert.deepEqual(next.entries.slice(0, 4).map(e => e.valuationDate), ['2026-08-31', '2026-08-31', '2026-06-30', '2026-08-31']);
  assert.equal(next.version, 0); assert.equal(next.reviewed, false); assert.deepEqual(old, before);
  assert.equal(newFinanceMonth(fromFinanceDraft(next), '2027-01').entries[2].valuationDate, '2026-06-30');
  const amended = { ...next, entries: next.entries.map((e, i) => i === 2 ? { ...e, amount: '999', valuationDate: undefined } : e) };
  assert.equal(fromFinanceDraft(amended).entries[2].valuationDate, next.snapshotDate);
  assert.equal(fromFinanceDraft({ ...next, snapshotDate: '2026-09-15' }).entries[2].valuationDate, '2026-06-30');
  assert.deepEqual(restoreFinanceDraft(JSON.stringify(next), '2026-09'), next);
  for (const valuationDate of ['2026-02-30', '2026-10-01', 'bad']) assert.throws(() => validateFinanceMonth({ ...fromFinanceDraft(next), entries: [{ ...fromFinanceDraft(next).entries[2], valuationDate }] }));
});

test('mortgage carry is independent of a filled valuation and preserves manual loan input', () => {
  const source = month([entry('property', null, '房产', 76543210)], '2026-09');
  const draft = toFinanceDraft(month([{ ...source.entries[0], amountCents: 100000000, mortgageCents: null, valuationDate: '2026-08-31' }], '2026-10', true));
  const before = structuredClone(draft), copied = carryFinanceValuations(draft, source);
  assert.equal(copied.entries[0].mortgage, '765432.10');
  assert.equal(copied.entries[0].amount, '1000000.00');
  assert.equal(copied.entries[0].valuationDate, '2026-08-31');
  assert.equal(copied.reviewed, false);
  assert.deepEqual(draft, before);
  assert.equal(carryFinanceValuations(copied, source), copied);
  for (const mortgage of ['0', '123.45', '还在核对']) {
    const typed = { ...draft, entries: [{ ...draft.entries[0], mortgage }] };
    assert.equal(carryFinanceValuations(typed, source), typed);
  }
  const next = newFinanceMonth(fromFinanceDraft(copied), '2026-11');
  assert.equal(next.entries[0].mortgage, '765432.10');
  assert.equal(financeSummary(fromFinanceDraft(next)).fixedEquity, 23456790);
});

test('unknown, ambiguous or reclassified mortgage sources are not treated as zero', () => {
  const draft = toFinanceDraft(month([entry('property', 10000, '房产')], '2026-10'));
  const unknown = month([entry('property', null, '房产')], '2026-09');
  const ambiguous = month([entry('property', null, '房产', 300), entry('property', null, '房产', 400)], '2026-09');
  const reclassified = month([{ ...draft.entries[0], category: 'vehicle', amountCents: null, mortgageCents: 500 }], '2026-09');
  for (const source of [unknown, ambiguous, reclassified, month([], '2026-09')]) {
    assert.equal(carryFinanceValuations(draft, source), draft);
    assert.equal(fromFinanceDraft(draft).entries[0].mortgageCents, null);
  }
  const zero = carryFinanceValuations(draft, month([entry('property', null, '房产', 0)], '2026-09'));
  assert.equal(zero.entries[0].mortgage, '0.00');
});

test('car loan defaults are zero, without overwriting a known or entered debt', () => {
  const source = month([entry('vehicle', 10000, '无车贷'), entry('vehicle', 20000, '有车贷', 5000)], '2026-09');
  const next = newFinanceMonth(source, '2026-10');
  assert.deepEqual(next.entries.map(e => e.mortgage), ['0.00', '50.00']);
  assert.deepEqual(newFinanceMonth(fromFinanceDraft(next), '2026-11').entries.map(e => e.mortgage), ['0.00', '50.00']);
  for (const mortgage of ['0', '456.78', '待核实']) {
    const typed = { ...next, entries: next.entries.map(e => ({ ...e, mortgage })) };
    assert.equal(carryFinanceValuations(typed, source), typed);
  }
  const existing = toFinanceDraft(month([entry('vehicle', 10000, '无车贷')], '2026-10'));
  assert.equal(carryFinanceValuations(existing, source).entries[0].mortgage, '0.00');
  const cash = toFinanceDraft(month([entry('cash', 10000)]));
  assert.equal(changeFinanceCategory(cash, cash.entries[0].key, 'vehicle').entries[0].mortgage, '0.00');
  assert.equal(changeFinanceCategory(cash, cash.entries[0].key, 'property').entries[0].mortgage, '');
});

test('fill is idempotent, keeps entered zero/invalid input/loans and only matches unambiguous imported names', () => {
  const source = { ...month([entry('property', 10000, '房产', 200), entry('investment', 0, '零余额'), entry('investment', 30, '重名'), entry('investment', 40, '重名')], '2026-08'), snapshotDate: '2026-08-31' };
  const draft = toFinanceDraft(month([entry('property', null, '房产', 150), entry('investment', null, '零余额'), entry('investment', null, '重名'), entry('pension', null, '房产')]));
  const copied = carryFinanceValuations(draft, source);
  assert.deepEqual(copied.entries.map(e => e.amount), ['100.00', '0.00', '', '']);
  assert.equal(copied.entries[0].mortgage, '1.50'); assert.deepEqual(copied.entries.map(e => e.key), draft.entries.map(e => e.key));
  assert.equal(carryFinanceValuations(copied, source), copied);
  for (const amount of ['0', '1.23', '还在核对']) {
    const typed = { ...draft, entries: [{ ...draft.entries[0], amount }] };
    assert.equal(carryFinanceValuations(typed, source), typed);
  }
  const renamed = { ...draft, entries: [{ ...draft.entries[0], key: source.entries[0].key, name: '新名称' }] };
  assert.equal(carryFinanceValuations(renamed, source).entries[0].amount, '100.00');
  assert.equal(carryFinanceValuations(draft, { ...source, month: '2026-10' }), draft);
  const duplicate = { ...draft, entries: [draft.entries[0], { ...draft.entries[0], key: crypto.randomUUID() }] };
  assert.equal(carryFinanceValuations(duplicate, source), duplicate);
});

test('future drafts from September allocate only confirmed Hunt insurance and network names, without carrying expense amounts', () => {
  const source = month([
    entry('rental_expense', 100, 'Residence 保险 monthly'), entry('rental_expense', 200, '网 monthly'),
    entry('rental_expense', 300, '出租日用品'), entry('rental_expense', 400, '其他保险'),
    entry('rental_income', 500, '网 monthly'), entry('household_expense', 600, '其他费用'),
  ], '2026-09', true);
  const before = structuredClone(source), next = newFinanceMonth(source, '2026-10');
  assert.equal(next.entries.length, source.entries.length + 1);
  assert.deepEqual(next.entries.slice(0, 2).map(e => [e.key, e.category, e.name]), [
    [source.entries[0].key, 'household_expense', 'Residence 保险 monthly'],
    [source.entries[1].key, 'rental_expense', '短租网络（月付，不含 Residence A）'],
  ]);
  assert.deepEqual(next.entries.slice(2, -1).map(e => [e.category, e.name]), source.entries.slice(2).map(e => [e.category, e.name]));
  assert.equal(next.entries.at(-1).name, 'Residence A 网络（月付）');
  assert.equal(next.entries.at(-1).category, 'household_expense');
  assert.ok(next.entries.every(e => e.amount === '' && e.mortgage === ''));
  assert.equal(new Set(next.entries.map(e => e.key)).size, next.entries.length);
  assert.equal(next.reviewed, false); assert.equal(next.version, 0);
  assert.deepEqual(source, before);
  const november = newFinanceMonth(fromFinanceDraft(next), '2026-11');
  assert.deepEqual(november.entries.map(e => [e.key, e.category, e.name]), next.entries.map(e => [e.key, e.category, e.name]));
  for (const target of ['2026-08', '2026-09']) assert.deepEqual(newFinanceMonth(source, target).entries.map(e => [e.category, e.name]), source.entries.map(e => [e.category, e.name]));
  for (const sourceMonth of ['2026-08', '2026-10']) assert.deepEqual(newFinanceMonth({ ...source, month: sourceMonth }, '2026-11').entries.map(e => [e.category, e.name]), source.entries.map(e => [e.category, e.name]));
  assert.deepEqual(copyFinanceNames(source, '2026-10').entries.map(e => [e.category, e.name]), source.entries.map(e => [e.category, e.name]));
});

test('September template deduplicates household network and preserves unsplit network at the 200-item cap', () => {
  const rentalNetwork = entry('rental_expense', 100, '网 monthly');
  const insurance = entry('rental_expense', 200, 'Residence 保险 monthly');
  const source = month([rentalNetwork, insurance, ...Array.from({ length: 198 }, () => entry('cash', 0))], '2026-09', true);
  const full = newFinanceMonth(source, '2026-10');
  assert.equal(full.entries.length, 200);
  assert.equal(full.entries[0].name, '网 monthly');
  assert.equal(full.entries[1].category, 'household_expense');
  assert.deepEqual(full.entries.map(e => e.key), source.entries.map(e => e.key));
  const at199 = newFinanceMonth({ ...source, entries: source.entries.slice(0, 199) }, '2026-10');
  assert.equal(at199.entries.length, 200); assert.equal(at199.entries[0].name, '短租网络（月付，不含 Residence A）');
  assert.equal(at199.entries.at(-1).name, 'Residence A 网络（月付）');
  const existing = entry('household_expense', 300, 'Residence A 网络（月付）');
  const alreadyNamed = newFinanceMonth({ ...source, entries: [...source.entries.slice(0, 199), existing] }, '2026-10');
  assert.equal(alreadyNamed.entries.length, 200);
  assert.equal(alreadyNamed.entries.filter(e => e.category === 'household_expense' && e.name === existing.name).length, 1);
  assert.equal(alreadyNamed.entries.at(-1).key, existing.key);
  assert.equal(alreadyNamed.entries[0].name, '短租网络（月付，不含 Residence A）');
  const nearMatch = newFinanceMonth(month([entry('rental_expense', 100, '网 monthly 待确认'), entry('rental_expense', 200, 'Residence 保险')]), '2026-10');
  assert.deepEqual(nearMatch.entries.map(e => [e.category, e.name]), [['rental_expense', '网 monthly 待确认'], ['rental_expense', 'Residence 保险']]);
});

test('latest earlier month preserves deletions and gaps, metadata persists without rewriting historical records', async () => {
  const { db, sqlite } = database();
  try {
    const aug = await saveFinanceMonth(db, owner, { ...month([entry('investment', 10000, 'ETF'), entry('vehicle', 50000, '车辆', 0)], '2026-08'), snapshotDate: '2026-08-31' });
    assert.equal((await getFinanceCarrySource(db, owner, '2026-10')).month, '2026-08');
    assert.equal(await getFinanceCarrySource(db, 'other@example.com', '2026-10'), null);
    assert.equal(await getFinanceCarrySource(db, owner, '2026-08'), null);
    const sep = await saveFinanceMonth(db, owner, { ...fromFinanceDraft(newFinanceMonth(aug, '2026-09')), requestId: crypto.randomUUID() });
    assert.equal(sep.entries[0].valuationDate, '2026-08-31');
    assert.deepEqual((await getFinanceMonth(db, owner, '2026-08')).entries, aug.entries);
    assert.equal((await getFinanceTrends(db, owner, '2026-09'))[0].carriedInvestments, 1);
    assert.match(buildFinanceAIReport(sep, [financeTrendPoint(sep)]), /"carriedInvestmentCount": 1/);
    const cleared = await saveFinanceMonth(db, owner, { ...sep, entries: [{ ...sep.entries[0], amountCents: null, valuationDate: undefined }], requestId: crypto.randomUUID() });
    const latest = await getFinanceCarrySource(db, owner, '2027-01');
    assert.equal(latest.version, cleared.version);
    const january = newFinanceMonth(latest, '2027-01');
    assert.equal(january.entries.length, 1); assert.equal(january.entries[0].amount, '');
    assert.equal((await getFinanceMonth(db, owner, '2026-09', 1)).entries[0].valuationDate, '2026-08-31');
    await assert.rejects(saveFinanceMonth(db, owner, { ...sep, requestId: crypto.randomUUID() }), e => e.status === 409);
  } finally { sqlite.close(); }
});

test('cents parsing is exact; blank, zero, commas and invalid input stay distinct', () => {
  assert.equal(parseFinanceAmount(''), null); assert.equal(parseFinanceAmount(' 0 '), 0);
  assert.equal(parseFinanceAmount('0.29'), 29); assert.equal(parseFinanceAmount('1,234.56'), 123456);
  assert.equal(parseFinanceAmount('100.5'), 10050);
  for (const input of ['-1', '1e4', 'Infinity', '1.001', '1,23', '1.234,56', '$20', '1e309', '100000000000']) assert.throws(() => parseFinanceAmount(input));
  const draft = toFinanceDraft(month([entry('cash', 0), entry('credit', null)]));
  assert.equal(draft.entries[0].amount, '0.00'); assert.equal(draft.entries[1].amount, '');
  assert.deepEqual(fromFinanceDraft(draft).entries.map(e => e.amountCents), [0, null]);
});

test('balances and income stay separate; null and blank names prevent a complete total', () => {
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
  for (const patch of [{ month: '2026-13' }, { version: -1 }, { snapshotDate: '2026-09-31' }, { reviewed: 'true' }, { note: 'x'.repeat(3001) }, { entries: Array.from({ length: 201 }, () => entry('cash', 0)) }]) assert.throws(() => validateFinanceMonth({ ...data, ...patch }));
  for (const patch of [{ amountCents: Number.MAX_SAFE_INTEGER }, { amountCents: -1 }, { amountCents: 0.2 }, { mortgageCents: 1 }, { category: 'hacked' }, { name: 'x'.repeat(161) }]) assert.throws(() => validateFinanceMonth({ ...data, entries: [{ ...data.entries[0], ...patch }] }));
  assert.throws(() => validateFinanceMonth({ ...data, entries: [data.entries[0], data.entries[0]] }));
  assert.equal(validateFinanceMonth({ ...month([], '2028-02'), snapshotDate: '2028-02-29' }).snapshotDate, '2028-02-29');
  assert.throws(() => validateFinanceMonth({ ...month([], '2027-02'), snapshotDate: '2027-02-29' }));
});

test('comparable net assets subtract credit once; gross assets and overall net worth stay unchanged', () => {
  const data = month([entry('property', 100_000_000, '房子', 60_000_000), entry('vehicle', 5_000_000, '车', 1_000_000), entry('savings', 1_000_000), entry('cash', 50000), entry('investment', 2_000_000), entry('pension', 8_000_000), entry('credit', 10000)], '2026-10', true);
  const s = financeSummary(validateFinanceMonth(data));
  assert.deepEqual(s.assetGroups, { fixed: 105_000_000, liquid: 1_050_000, investment: 2_000_000, pension: 8_000_000 });
  assert.equal(s.assets, 116_050_000); assert.equal(s.liabilities, 61_010_000); assert.equal(s.net, 55_040_000);
  assert.equal(s.comparableAssets, 3_040_000); assert.equal(s.combined, 0);
  const previous = { ...data, month: '2026-09', entries: data.entries.map(e => ['property', 'vehicle', 'pension', 'credit'].includes(e.category) ? { ...e, amountCents: e.amountCents + 900_000 } : e) };
  const diff = financeComparison(data, previous);
  assert.equal(diff.comparableAssets, 900_000); assert.equal(diff.liquid, 0); assert.equal(diff.investment, 0); assert.equal(diff.creditCardDebt, -900_000);
  assert.equal(Object.hasOwn(diff, 'assets'), false); assert.equal(Object.hasOwn(diff, 'net'), false);
  assert.match(financeObservations(data, previous).join(' '), /可对比净资产（流动资金＋股票基金－信用卡欠款）增加 \$9,000\.00/);
  assert.match(financeObservations(data, previous).join(' '), /信用卡欠款减少 \$9,000\.00/);
  const report = buildFinanceAIReport(data, [previous, data].map(financeTrendPoint));
  const payload = JSON.parse(report.slice(report.indexOf('\n[') + 1));
  assert.equal(payload[1].comparableAssets, 3_040_000); assert.equal(payload[1].creditCardDebt, 10000);
  for (const key of ['assets', 'net', 'sums', 'pension', 'fixed', 'liabilities', 'mortgages', 'vehicleLoans']) assert.equal(Object.hasOwn(payload[1], key), false);
  assert.doesNotMatch(JSON.stringify(payload), /100000000|8000000|60000000/);
});

test('credit-aware comparisons preserve inputs, allow negative net assets and distinguish missing from zero debt', () => {
  const previous = month([entry('savings', 2_000_000), entry('investment', 1_500_000), entry('credit', 200_000)], '2026-09', true);
  const current = month([entry('savings', 2_100_000), entry('investment', 1_400_000), entry('credit', 300_000)], '2026-10', true);
  const original = structuredClone(current);
  const diff = financeComparison(current, previous);
  assert.equal(financeSummary(previous).comparableAssets, 3_300_000);
  assert.equal(financeSummary(current).comparableAssets, 3_200_000);
  assert.equal(diff.comparableAssets, -100_000);
  assert.equal(diff.comparableAssets, diff.liquid + diff.investment - diff.creditCardDebt);
  const negative = month([entry('cash', 100_000), entry('credit', 300_000)], '2026-09', true);
  assert.equal(financeSummary(negative).comparableAssets, -200_000);
  const missing = month([entry('cash', 100_000), entry('credit', null)], '2026-09', false);
  assert.equal(financeSummary(missing).comparableComplete, false);
  assert.equal(financeComparison(missing, previous), null);
  const report = buildFinanceAIReport(missing, [financeTrendPoint(missing)]);
  assert.equal(JSON.parse(report.slice(report.indexOf('\n[') + 1))[0].comparableAssets, null);
  const zero = month([entry('cash', 0), entry('investment', 0), entry('credit', 0)], '2026-09', true);
  assert.equal(financeSummary(zero).comparableComplete, true);
  assert.equal(financeSummary(zero).comparableAssets, 0);
  const excluded = ['property', 'vehicle', 'pension'].map(category => entry(category, 10_000_000, category, category === 'pension' ? null : 5_000_000));
  assert.equal(financeSummary({ ...current, entries: [...current.entries, ...excluded] }).comparableAssets, 3_200_000);
  assert.deepEqual(current, original);
});

test('each metric requires related rows, accepts explicit zero and ignores unrelated missing values', () => {
  for (const entries of [[], [entry('property', 10000, '房产', null)], [entry('pension', 10000)]]) {
    const summary = financeSummary(month(entries));
    for (const metric of ['household', 'rental', 'combined', 'comparableAssets']) assert.equal(financeMetricValue(summary, metric), null);
    assert.equal(summary.comparableComplete, false);
  }
  const zero = month([entry('cash', 0), entry('credit', 0), entry('household_expense', 0), entry('rental_income', 0)]);
  const summary = financeSummary(zero);
  for (const metric of ['household', 'rental', 'combined', 'comparableAssets']) assert.equal(financeMetricValue(summary, metric), 0);
  for (const field of ['comparableComplete', 'householdComplete', 'rentalComplete', 'combinedComplete']) assert.equal(summary[field], true);
  const unnamed = financeSummary(month([...zero.entries, entry('rental_expense', 0, '  ')]));
  assert.equal(unnamed.rentalComplete, false); assert.equal(unnamed.combinedComplete, false);
  assert.equal(unnamed.householdComplete, true); assert.equal(unnamed.comparableComplete, true);
  const unknownDebt = financeSummary(month([...zero.entries, entry('credit')]));
  assert.equal(financeMetricValue(unknownDebt, 'comparableAssets'), null);
  assert.equal(financeMetricValue(unknownDebt, 'combined'), 0);
});

test('saved asset comparisons survive four missing rental expenses and an unknown property loan', () => {
  const current = month([
    entry('savings', 100000), entry('cash', 5000), entry('investment', 50000), entry('credit', 10000),
    entry('household_income', 30000), entry('household_expense', 10000), entry('rental_income', 20000),
    ...Array.from({ length: 4 }, (_, i) => entry('rental_expense', null, `待补费用 ${i + 1}`)),
    entry('property', 10000000, '不参与净资产曲线的房产', null), entry('pension', null),
  ], '2026-10', false);
  const previous = { ...current, month: '2026-09', entries: current.entries.map(e => e.category === 'savings' ? { ...e, amountCents: 90000 } : e) };
  const original = structuredClone({ current, previous });
  const summary = financeSummary(current), diff = financeComparison(current, previous);
  assert.equal(summary.complete, false); assert.equal(summary.comparableComplete, true);
  assert.equal(summary.householdComplete, true); assert.equal(summary.rentalComplete, false); assert.equal(summary.combinedComplete, false);
  assert.equal(financeMetricValue(summary, 'comparableAssets'), 145000);
  assert.equal(financeMetricValue(summary, 'household'), 20000);
  assert.equal(financeMetricValue(summary, 'rental'), null); assert.equal(financeMetricValue(summary, 'combined'), null);
  assert.equal(diff.comparableAssets, 10000); assert.equal(diff.liquid, 10000); assert.equal(diff.creditCardDebt, 0);
  assert.equal(diff.household, 0); assert.equal(diff.householdIncome, 0); assert.equal(diff.householdExpense, 0);
  for (const key of ['rental', 'rentalIncome', 'rentalExpense', 'combined']) assert.equal(diff[key], null);
  const report = buildFinanceAIReport(current, [previous, current].map(financeTrendPoint));
  const payload = JSON.parse(report.slice(report.indexOf('\n[') + 1))[1];
  assert.equal(payload.comparableAssets, 145000); assert.equal(payload.householdSurplus, 20000);
  for (const key of ['rentalIncome', 'rentalExpense', 'rentalSurplus', 'combinedSurplus']) assert.equal(payload[key], null);
  assert.doesNotMatch(report, /待补费用|不参与净资产曲线的房产/);
  assert.match(financeObservations(current, previous).join(' '), /可对比净资产.*增加 \$100\.00/);
  assert.deepEqual({ current, previous }, original);
});

test('saved income and expense comparisons do not depend on missing bank balances or mortgages', () => {
  const previous = month([entry('household_income', 10000), entry('household_expense', 3000), entry('rental_income', 2000), entry('rental_expense', 500), entry('cash'), entry('property', 10000000, '测试房产')], '2026-09');
  const current = { ...previous, month: '2026-10', entries: previous.entries.map(e => e.category === 'household_income' ? { ...e, amountCents: 12000 } : e) };
  const summary = financeSummary(current), diff = financeComparison(current, previous);
  assert.equal(summary.complete, false); assert.equal(summary.combinedComplete, true); assert.equal(summary.comparableComplete, false);
  assert.equal(financeMetricValue(summary, 'combined'), 10500); assert.equal(financeMetricValue(summary, 'comparableAssets'), null);
  assert.equal(diff.combined, 2000); assert.equal(diff.household, 2000); assert.equal(diff.rental, 0);
  for (const key of ['comparableAssets', 'liquid', 'investment', 'creditCardDebt']) assert.equal(diff[key], null);
  const report = buildFinanceAIReport(current, [previous, current].map(financeTrendPoint));
  const payload = JSON.parse(report.slice(report.indexOf('\n[') + 1))[1];
  assert.equal(payload.combinedSurplus, 10500);
  for (const key of ['liquid', 'investment', 'creditCardDebt', 'comparableAssets']) assert.equal(payload[key], null);
  assert.equal(financeComparison({ ...current, month: '2026-11' }, previous), null);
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
  assert.equal(financeSummary(validateFinanceMonth({ ...fromFinanceDraft(copied), reviewed: true })).complete, false);
});

test('expense allocation moves only between household and rental, without changing values or source month', () => {
  const source = month([entry('rental_expense', 1234, '测试费用')], '2026-09', true);
  const before = structuredClone(source), draft = toFinanceDraft(source);
  const moved = changeFinanceCategory(draft, draft.entries[0].key, 'household_expense');
  assert.equal(moved.reviewed, false);
  assert.deepEqual(moved.entries[0], { ...draft.entries[0], category: 'household_expense', valuationDate: undefined });
  assert.equal(financeSummary(fromFinanceDraft(moved)).combined, financeSummary(source).combined);
  assert.deepEqual(changeFinanceCategory(moved, moved.entries[0].key, 'rental_expense').entries[0], { ...draft.entries[0], valuationDate: undefined });
  assert.equal(changeFinanceCategory(moved, moved.entries[0].key, 'household_expense'), moved);
  for (const category of ['household_income', 'rental_income', 'property', 'savings', 'credit']) assert.throws(() => changeFinanceCategory(moved, moved.entries[0].key, category));
  for (const category of ['household_income', 'rental_income', 'cash']) {
    const other = toFinanceDraft(month([entry(category, 1234)]));
    assert.throws(() => changeFinanceCategory(other, other.entries[0].key, 'household_expense'));
  }
  assert.deepEqual(source, before); assert.deepEqual(draft, toFinanceDraft(source));
});

test('saved history and trends use liquid plus stocks minus credit without changing old revisions', async () => {
  const { db, sqlite } = database();
  try {
    const original = await saveFinanceMonth(db, owner, month([entry('investment', 1000, '原先的养老金记录'), entry('property', 5000, '车辆旧分类', 0), entry('savings', 300), entry('credit', 100)], '2026-09', true));
    const adjusted = changeFinanceCategory(changeFinanceCategory(toFinanceDraft(original), original.entries[0].key, 'pension'), original.entries[1].key, 'vehicle');
    const revised = await saveFinanceMonth(db, owner, { ...fromFinanceDraft(adjusted), reviewed: true, requestId: crypto.randomUUID() });
    assert.deepEqual((await getFinanceMonth(db, owner, '2026-09', 1)).entries, original.entries);
    assert.equal(revised.entries.length, original.entries.length);
    assert.deepEqual(revised.entries.map(e => [e.key,e.name,e.amountCents,e.mortgageCents]), original.entries.map(e => [e.key,e.name,e.amountCents,e.mortgageCents]));
    const oct = await saveFinanceMonth(db, owner, { ...revised, month: '2026-10', snapshotDate: '2026-10-31', version: 0, requestId: crypto.randomUUID(), entries: revised.entries.map(e => e.category === 'savings' ? { ...e, amountCents: 500 } : e) });
    const trends = await getFinanceTrends(db, owner, '2026-10');
    assert.deepEqual(trends.map(p => p.summary.comparableAssets), [200, 400]);
    assert.equal(financeComparison(oct, revised).comparableAssets, 200);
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

test('comparison and trends use contiguous complete records without treating missing as zero', async () => {
  const { db, sqlite } = database();
  try {
    const sep = await saveFinanceMonth(db, owner, month([entry('household_expense', 100), entry('rental_income', 100)], '2026-09', true));
    const oct = await saveFinanceMonth(db, owner, month([entry('household_expense', 200), entry('rental_income', 100)], '2026-10', true));
    const diff = financeComparison(oct, sep); assert.equal(diff.combined, -100); assert.equal(diff.householdExpense, 100);
    assert.deepEqual(financeComparison({ ...oct, reviewed: false }, sep), diff);
    assert.equal(financeComparison({ ...oct, month: '2026-11' }, sep), null);
    const changed = await saveFinanceMonth(db, owner, { ...oct, entries: [entry('cash', null)], reviewed: false, requestId: crypto.randomUUID() });
    const trends = await getFinanceTrends(db, owner, '2026-10');
    assert.deepEqual(trends.map(t => t.month), ['2026-09', '2026-10']);
    assert.equal(trends[0].summary.combined, 0); assert.equal(trends[1].summary.complete, false); assert.equal(trends[1].version, 2);
    assert.deepEqual(await getFinanceTrends(db, 'other@example.com', '2026-10'), []);
    assert.deepEqual((await getFinanceTrends(db, owner, '2026-09')).map(t => t.month), ['2026-09']);
    const report = buildFinanceAIReport(changed, trends);
    assert.doesNotMatch(report, /owner@example|测试项目|Infinity|NaN/);
    assert.match(report, /未填完整/);
    assert.doesNotMatch(report, /草稿|已核对/);
    assert.match(financeObservations(oct, sep).join(' '), /支出超过收入/);
    assert.match(financeObservations(changed, sep).join(' '), /暂不/);
    assert.equal(financeTrendPoint(oct).summary.combined, -100);
  } finally { sqlite.close(); }
});

test('September is the formal baseline; older months remain readable and unchanged but never enter trends or reports', async () => {
  const { db, sqlite } = database();
  try {
    assert.equal(financeTrendStartMonth, '2026-09');
    const aug = await saveFinanceMonth(db, owner, month([entry('cash', 876543, '旧月测试账户')], '2026-08', true));
    const sep = await saveFinanceMonth(db, owner, month([entry('cash', 12345, '新月测试账户')], '2026-09', true));
    const snapshot = () => ['finance_months', 'finance_revisions', 'finance_entries'].map(table => sqlite.prepare(`SELECT * FROM ${table} ORDER BY id`).all());
    const before = snapshot();
    assert.equal(financeComparison(sep, aug), null);
    assert.equal(financeComparison(aug, { ...aug, month: '2026-07' }), null);
    assert.deepEqual(await getFinanceTrends(db, owner, '2026-08'), []);
    const trends = await getFinanceTrends(db, owner, '2026-09');
    assert.deepEqual(trends.map(p => p.month), ['2026-09']);
    assert.deepEqual(await getFinanceTrends(db, owner, '2027-09'), []);
    assert.deepEqual(await getFinanceMonth(db, owner, '2026-08'), aug);
    assert.deepEqual(await getFinanceMonth(db, owner, '2026-08', 1), aug);
    assert.deepEqual(await getFinanceCarrySource(db, owner, '2026-09'), aug);
    assert.match(financeObservations(sep, aug).join(' '), /2026-09 是正式起点.*建立基线.*不与旧软件/);
    assert.match(financeObservations(aug, null).join(' '), /仅作历史背景/);
    const report = buildFinanceAIReport(sep, [aug, sep].map(financeTrendPoint));
    const payload = JSON.parse(report.slice(report.indexOf('\n[') + 1));
    assert.deepEqual(payload.map(p => p.month), ['2026-09']);
    assert.doesNotMatch(report, /876543|旧月测试账户|新月测试账户/);
    assert.match(report, /正式趋势从 2026-09 开始/);
    assert.match(report, /店铺代付在月末已结清.*不要默认它是.*差额的原因/);
    assert.match(report, /Residence A.*水电、物业、网络、保险.*家庭管理账/);
    assert.match(report, /不是税务分摊口径/);
    assert.match(report, /平台到账月份可能不同于住宿归属期/);
    assert.match(report, /多月水电账单和一次性整修.*不能据此推断以后支出肯定减少/);
    assert.deepEqual(snapshot(), before);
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
