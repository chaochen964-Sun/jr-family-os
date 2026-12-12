import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import ts from 'typescript';
import { blankFinanceMonth, saveFinanceMonth } from '../lib/monthly-finance.ts';

// Synthetic business/learning fixtures: no production records or external services.
const businessFixture = [{ businessName: 'Store A（含 Food Van）', bookMonth: '2026-09', periodStart: '2026-08-31', periodEnd: '2026-10-04', verifiedOn: '2026-10-15', currency: 'AUD', status: 'incomplete', totals: { revenue: null, payments: '123.45', employmentPayments: '23.00', surplus: null }, missingItems: ['最后一周收入待补'], notes: ['人工是支付合计的子项'], source: { filename: 'DO_NOT_SEND_ATTACHMENT' } }, { businessName: 'Outside period', bookMonth: '2026-07', periodStart: '2026-07-01', periodEnd: '2026-07-31' }];
const source = readFileSync(new URL('../lib/ai-report-sources.ts', import.meta.url), 'utf8')
  .replace('"./monthly-finance"', JSON.stringify(new URL('../lib/monthly-finance.ts', import.meta.url).href))
  .replace(/import \{ businessMonthlyReports \} from [^;]+;/, `const businessMonthlyReports=${JSON.stringify(businessFixture)};`)
  .replace(/import \{ academy \} from [^;]+;/, 'const academy={current:{courseCode:"RT101",weekCode:"W04",note:"第四周进行中"}};');
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
const { AIReportSourceError, buildAIReportSource, weeklyReportTitlePeriod } = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'));
const owner = 'owner@example.com', other = 'other@example.com';
const period = { kind: 'weekly', start: '2026-10-01', end: '2026-10-07' };

function database() {
  const sqlite = new DatabaseSync(':memory:');
  for (const file of ['0005_lethal_mystique.sql', '0006_woozy_the_fallen.sql', '0007_yummy_nebula.sql', '0010_action_lab.sql', '0013_weekly_report_kind.sql', '0014_finance_valuation_date.sql']) sqlite.exec(readFileSync(new URL('../drizzle/' + file, import.meta.url), 'utf8'));
  const reads = [];
  function prepare(sql) {
    reads.push(sql); let values = [];
    return { bind(...args) { values = args; return this; }, async run() { const result = sqlite.prepare(sql).run(...values); return { meta: { changes: result.changes } }; }, async first() { return sqlite.prepare(sql).get(...values) || null; }, async all() { return { results: sqlite.prepare(sql).all(...values) }; } };
  }
  const db = { prepare, async batch(statements) { sqlite.exec('BEGIN'); try { const results = []; for (const statement of statements) results.push(await statement.run()); sqlite.exec('COMMIT'); return results; } catch (error) { sqlite.exec('ROLLBACK'); throw error; } } };
  const addSource = (id = 'manual', provider = 'manual', label = '家庭日历', account = owner, enabled = 1) => sqlite.prepare('INSERT INTO ops_sources(id,owner_email,provider,label,enabled,status,last_synced_at,feed_url) VALUES(?,?,?,?,?,?,?,?)').run(id, account, provider, label, enabled, 'ready', '2026-10-08T00:00:00Z', 'SECRET_FEED_URL');
  const addItem = (id, { sourceId = 'manual', account = owner, title = id, body = 'RAW_PRIVATE_BODY', kind = 'task', status = 'todo', due = '2026-10-02', end = null, occurred = '2026-10-02T01:00:00Z', next = '', updated = '2026-10-01T00:00:00Z' } = {}) => sqlite.prepare('INSERT INTO ops_items(id,source_id,owner_email,external_id,title,body,occurred_at,kind,status,next_step,due_at,end_at,source_url,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id, sourceId, account, id, title, body, occurred, kind, status, next, due, end, 'SECRET_SOURCE_URL', updated);
  const addReport = (id, title, { account = owner, kind = 'weekly_report', created = '2026-12-31', version = 2 } = {}) => sqlite.prepare('INSERT INTO ops_notes(id,owner_email,title,body,version,created_at,updated_at,kind) VALUES(?,?,?,?,?,?,?,?)').run(id, account, title, 'OLD_REPORT_BODY_DO_NOT_SEND', version, created, created, kind);
  return { sqlite, db, reads, addSource, addItem, addReport };
}
function dataOf(result) { return JSON.parse(result.sourceText.slice(result.sourceText.indexOf('\n\n{') + 2)); }

test('real dates, order and 31-day maximum are validated before reading', async () => {
  const failDb = { prepare() { throw new Error('must not query'); } };
  for (const scope of [null, {}, { kind: 'bad' }, { kind: 'weekly' }, { ...period, start: '2026-2-01' }, { ...period, start: '2026-02-30' }, { ...period, end: '2026-09-01' }, { ...period, end: '2026-11-01' }, { kind: 'finance', month: '1900-10', version: 1 }, { kind: 'finance', month: '2026-10', version: 0 }]) {
    await assert.rejects(buildAIReportSource(failDb, owner, scope), error => error instanceof AIReportSourceError && error.status === 400);
  }
  const { db, sqlite } = database();
  try { const result = await buildAIReportSource(db, owner, { ...period, end: '2026-10-31' }); assert.equal(dataOf(result).previousPeriod.end, '2026-09-30'); } finally { sqlite.close(); }
});

test('report title periods support legacy, full Chinese, day-only and cross-year forms', () => {
  for (const title of ['总管周报 2026-10-01 至 2026-10-07', 'JR 2026.10.01–10.07', '2026年10月1日–7日', '2026年10月1–7日', '2026年10月1日至2026年10月7日']) assert.deepEqual(weeklyReportTitlePeriod(title), { start: '2026-10-01', end: '2026-10-07' }, title);
  assert.deepEqual(weeklyReportTitlePeriod('2026.12.28–01.03'), { start: '2026-12-28', end: '2027-01-03' });
  for (const title of ['2026.02.30–03.01', '2026-10-07 至 2026-10-01', '只有创建日期 2026-10-01', '无日期']) assert.equal(weeklyReportTitlePeriod(title), null);
});

test('chief sources only current owner tasks and seven-day rental status; no private bodies or other modules', async () => {
  const f = database(), day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Brisbane', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  try {
    f.addSource(); f.addSource('other', 'manual', 'OTHER_SOURCE', other); f.addSource('airbnb', 'airbnb_ical', 'Kingsized Ensuite PRIVATE_GUEST');
    f.addItem('today-task', { title: 'TEST_TASK', due: day, occurred: day, next: 'NEXT_STEP' });
    f.addItem('other-task', { sourceId: 'other', title: 'OTHER_PRIVATE', due: day, occurred: day });
    f.addItem('guest', { sourceId: 'airbnb', title: 'PRIVATE_GUEST', kind: 'reservation', due: day, occurred: day });
    const before = f.sqlite.prepare('SELECT total_changes() n').get().n;
    const result = await buildAIReportSource(f.db, owner, { kind: 'chief', day });
    const data = dataOf(result);
    assert.equal(data.period.start, day); assert.ok(data.operations.tasksAndEvents.some(item => item.title === 'TEST_TASK'));
    assert.equal(data.operations.rentalCalendar[0].property, 'Kingsized Ensuite');
    assert.doesNotMatch(result.sourceText, /RAW_PRIVATE_BODY|SECRET_|PRIVATE_GUEST|OTHER_PRIVATE/);
    assert.match(result.sourceText, /Kingsized 由家里自行清洁/);
    assert.ok(f.reads.every(sql => /^SELECT\b/.test(sql))); assert.equal(f.sqlite.prepare('SELECT total_changes() n').get().n, before);
    await assert.rejects(buildAIReportSource(f.db, owner, { kind: 'chief', day: '2020-01-01' }), error => error.status === 409);
  } finally { f.sqlite.close(); }
});

test('operations use both owners, enabled sources, safe fields and actual calendar periods', async () => {
  const f = database();
  try {
    f.addSource(); f.addSource('other', 'manual', 'OTHER_SOURCE', other); f.addSource('disabled', 'manual', 'DISABLED_SOURCE', owner, 0);
    f.addSource('sms', 'sms'); f.addSource('mail', 'gmail'); f.addSource('airbnb', 'airbnb_ical', 'Sample’s Nest #1 · PRIVATE_GUEST');
    f.addItem('current', { title: '付款 AUD 123.45', next: '核对 example@example.net https://example.invalid/token' });
    f.addItem('previous', { due: '2026-09-27', occurred: '2026-09-27' });
    f.addItem('local-midnight', { due: '2026-09-30T15:00:00Z' });
    f.addItem('too-early', { due: '2026-09-30T13:00:00Z' });
    f.addItem('future', { due: '2026-10-20' });
    f.addItem('source-owner-leak', { sourceId: 'other' }); f.addItem('item-owner-leak', { account: other });
    f.addItem('disabled-leak', { sourceId: 'disabled' }); f.addItem('ignored-leak', { status: 'ignored' });
    f.addItem('sms-leak', { sourceId: 'sms' }); f.addItem('mail-leak', { sourceId: 'mail' });
    f.addItem('guest-leak', { sourceId: 'airbnb', title: 'PRIVATE_GUEST_NAME', next: 'PRIVATE_GUEST_PHONE', kind: 'reservation', due: '2026-09-30', end: '2026-10-03' });
    const before = f.sqlite.prepare('SELECT total_changes() n').get().n;
    const result = await buildAIReportSource(f.db, owner, period), data = dataOf(result);
    assert.equal(f.sqlite.prepare('SELECT total_changes() n').get().n, before);
    assert.ok(f.reads.every(sql => /^SELECT\b/.test(sql)));
    assert.deepEqual(data.currentOperations.tasksAndEvents.map(item => item.title).sort(), ['local-midnight', '付款 AUD 123.45']);
    assert.ok(data.previousOperations.tasksAndEvents.some(item => item.title === 'previous'));
    assert.ok(data.currentOpenTasks.items.some(item => item.title === 'future'));
    assert.match(data.currentOpenTasks.asOf, /不是本期新增/);
    assert.equal(data.currentOperations.rentalCalendar[0].property, 'Sample’s Nest #1');
    assert.equal(data.currentOperations.rentalCalendar[0].platform, 'Airbnb');
    assert.equal(data.currentOperations.rentalCalendar[0].stale, true);
    assert.doesNotMatch(result.sourceText, /RAW_PRIVATE_BODY|SECRET_|PRIVATE_GUEST|owner-leak|disabled-leak|ignored-leak|sms-leak|mail-leak|example@example|https:\/\/example/);
    assert.match(result.sourceText, /Kingsized 由家里自行清洁/);
    assert.equal(result.sourceText, (await buildAIReportSource(f.db, owner, period)).sourceText);
  } finally { f.sqlite.close(); }
});

test('monthly business and learning configuration remain explicitly historical, not current-week facts', async () => {
  const { db, sqlite } = database();
  try {
    const result = await buildAIReportSource(db, owner, period), data = dataOf(result);
    assert.equal(data.businessBookMonthBackground.length, 1);
    assert.equal(data.businessBookMonthBackground[0].bookMonth, '2026-09');
    assert.equal(data.businessBookMonthBackground[0].periodEnd, '2026-10-04');
    assert.equal(data.businessBookMonthBackground[0].totals.revenue, null);
    assert.match(data.businessBookMonthBackground[0].scopeWarning, /不是本周金额/);
    assert.match(data.learningHistoricalConfiguration.scopeWarning, /不能当作本周新进度/);
    assert.match(result.sourceText, /Store A 已含 Food Van，不重复相加/);
    assert.doesNotMatch(result.sourceText, /DO_NOT_SEND_ATTACHMENT|Outside period/);
    assert.ok(data.missing.some(message => message.includes('ProjectX')));
  } finally { sqlite.close(); }
});

test('existing reports are matched by their titled period, not creation time; bodies stay private', async () => {
  const f = database();
  try {
    f.addReport('standard', '总管周报 2026-10-01 至 2026-10-07');
    f.addReport('legacy', 'JR双周工作汇总｜2026.10.01–10.07');
    f.addReport('chinese', '周报2026年10月1–7日');
    f.addReport('wrong-period', '总管周报 2026-09-24 至 2026-09-30', { created: '2026-10-01' });
    f.addReport('other-owner', '总管周报 2026-10-01 至 2026-10-07', { account: other });
    f.addReport('ordinary-note', '总管周报 2026-10-01 至 2026-10-07', { kind: 'note' });
    const result = await buildAIReportSource(f.db, owner, period);
    assert.deepEqual(result.existingReports.map(report => report.id), ['chinese', 'legacy', 'standard']);
    assert.ok(result.existingReports.every(report => Object.keys(report).sort().join() === 'id,title,version'));
    assert.doesNotMatch(result.sourceText, /OLD_REPORT_BODY_DO_NOT_SEND/);
    assert.ok(f.reads.filter(sql => sql.includes('ops_notes')).every(sql => !sql.includes('body')));
  } finally { f.sqlite.close(); }
});

test('review free text is owner-filtered, marked in preview and omitted whole when too long', async () => {
  const f = database();
  try {
    const insert = f.sqlite.prepare('INSERT INTO weekly_reviews(id,owner_email,week_start,completed,outcomes,delays,next_three,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)');
    insert.run('review', owner, '2026-10-05', '已核对', 'x'.repeat(500) + ' AUD 123456.78', '', '稍后核实', '2026-10-05', '2026-10-05');
    insert.run('other-review', other, '2026-10-05', 'PRIVATE_OTHER_REVIEW', '', '', '', '2026-10-05', '2026-10-05');
    const result = await buildAIReportSource(f.db, owner, period), reviews = dataOf(result).ownerWeeklyReviews;
    assert.equal(reviews.includesFreeText, true); assert.equal(reviews.items.length, 1);
    assert.equal(reviews.items[0].completed, '已核对'); assert.match(reviews.items[0].outcomes, /本字段未发送/);
    assert.doesNotMatch(result.sourceText, /123456|PRIVATE_OTHER_REVIEW/);
    assert.match(result.sourceText, /周复盘自由文本，请在预览核对/);
  } finally { f.sqlite.close(); }
});

test('large sources mark truncation and fit the input allowance without partial amounts', async () => {
  const f = database();
  try {
    f.addSource();
    for (let index = 0; index < 70; index++) f.addItem('task-' + index.toString().padStart(3, '0'), { title: '甲'.repeat(200) + ' AUD 12345.67', next: '乙'.repeat(200) + ' AUD 98765.43' });
    const result = await buildAIReportSource(f.db, owner, period), data = dataOf(result);
    assert.ok(Buffer.byteLength(result.sourceText) <= 65_000);
    assert.equal(data.currentOperations.truncated, true); assert.equal(data.currentOpenTasks.truncated, true);
    assert.ok(data.currentOperations.tasksAndEvents.length < 60);
    for (const item of [...data.currentOperations.tasksAndEvents, ...data.currentOpenTasks.items]) { assert.ok(item.title.endsWith('AUD 12345.67')); assert.ok(item.nextStep.endsWith('AUD 98765.43')); }
  } finally { f.sqlite.close(); }
});

test('finance uses saved owner data, rejects stale versions, and excludes account names and notes', async () => {
  const f = database();
  try {
    const saved = await saveFinanceMonth(f.db, owner, { ...blankFinanceMonth('2026-10'), snapshotDate: '2026-10-31', note: 'PRIVATE_FINANCE_NOTE', requestId: crypto.randomUUID(), entries: [{ key: crypto.randomUUID(), category: 'cash', name: 'PRIVATE_ACCOUNT_NAME', amountCents: 12345, mortgageCents: null }] });
    const result = await buildAIReportSource(f.db, owner, { kind: 'finance', month: saved.month, version: saved.version });
    assert.equal(result.sourceVersion, saved.version); assert.match(result.sourceText, /12345/);
    assert.doesNotMatch(result.sourceText, /PRIVATE_FINANCE_NOTE|PRIVATE_ACCOUNT_NAME/);
    await assert.rejects(buildAIReportSource(f.db, other, { kind: 'finance', month: saved.month, version: saved.version }), error => error.status === 404);
    await assert.rejects(buildAIReportSource(f.db, owner, { kind: 'finance', month: saved.month, version: saved.version + 1 }), error => error.status === 409);
  } finally { f.sqlite.close(); }
});
