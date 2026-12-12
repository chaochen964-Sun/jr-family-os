import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { AI_MODEL, AI_DAILY_LIMIT, AI_MONTHLY_LIMIT_MICROS, AI_REQUEST_RESERVE_MICROS, AI_MAX_OUTPUT_TOKENS, AIReportError, aiUsage, brisbaneDay, callAIReport, finishAIRequest, parseAIResponse, reserveAIRequest, saveFinanceAnalysis, savedFinanceAnalysis, scopeKey, textHash } from '../lib/ai-reports.ts';

function database() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../drizzle/0016_lowly_epoch.sql', import.meta.url), 'utf8'));
  const connection = () => ({ prepare(sql) {
    let args = [];
    return {
      bind(...values) { args = values; return this; },
      async run() { const result = sqlite.prepare(sql).run(...args); return { meta: { changes: result.changes } }; },
      async first() { return sqlite.prepare(sql).get(...args) || null; },
      async all() { return { results: sqlite.prepare(sql).all(...args) }; },
    };
  }});
  return { db: connection(), second: connection(), sqlite };
}
const owner = 'owner@example.com', other = 'other@example.com';
const now = new Date('2026-11-02T04:00:00Z');
const request = (scope = { kind: 'finance', month: '2026-10', version: 18 }) => ({ id: crypto.randomUUID(), scope, sourceHash: 'a'.repeat(64), sourceVersion: scope.version || 0 });
const complete = (overrides = {}) => ({ model: AI_MODEL, status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: '本月总览\n没有改动原始账目。' }] }], usage: { input_tokens: 2000, output_tokens: 1000 }, ...overrides });
const conflict = e => e instanceof AIReportError && e.status === 409;

test('AI period and usage use Brisbane dates, preserve owner isolation, and reset by month', async () => {
  const { db, sqlite } = database();
  try {
    assert.equal(brisbaneDay(new Date('2026-10-31T13:59:59Z')), '2026-10-31');
    assert.equal(brisbaneDay(new Date('2026-10-31T14:00:00Z')), '2026-11-01');
    assert.equal(scopeKey({ kind: 'weekly', start: '2026-10-26', end: '2026-11-01' }), '2026-10-26/2026-11-01');
    const input = request();
    await reserveAIRequest(db, owner, input, new Date('2026-10-31T13:59:59Z'));
    await finishAIRequest(db, owner, input.id, null);
    assert.equal((await aiUsage(db, owner, new Date('2026-10-31T13:59:59Z'))).usedAndReservedUsd, 0.05);
    assert.equal((await aiUsage(db, owner, new Date('2026-10-31T14:00:00Z'))).usedAndReservedUsd, 0);
    assert.equal((await aiUsage(db, other, new Date('2026-10-31T13:59:59Z'))).usedAndReservedUsd, 0);
  } finally { sqlite.close(); }
});

test('AI atomic reservation permits one concurrent request across independent database wrappers', async () => {
  const { db, second, sqlite } = database();
  try {
    const a = request(), b = request();
    const results = await Promise.allSettled([reserveAIRequest(db, owner, a, now), reserveAIRequest(second, owner, b, now)]);
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
    assert.equal(results.filter(r => r.status === 'rejected' && conflict(r.reason)).length, 1);
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM ai_report_runs').get().n, 1);
    assert.equal((await aiUsage(db, owner, now)).usedAndReservedUsd, AI_REQUEST_RESERVE_MICROS / 1e6);
    await reserveAIRequest(second, other, request(), now);
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM ai_report_runs').get().n, 2);
  } finally { sqlite.close(); }
});

test('AI request IDs deduplicate both pending and already-completed attempts', async () => {
  const { db, sqlite } = database();
  try {
    const input = request();
    await reserveAIRequest(db, owner, input, now);
    await assert.rejects(reserveAIRequest(db, owner, input, now), conflict);
    await finishAIRequest(db, owner, input.id, { text: '已生成', chargeMicros: 1000 });
    await assert.rejects(reserveAIRequest(db, owner, input, now), conflict);
    assert.equal((await aiUsage(db, owner, now)).attemptsToday, 1);
    assert.equal((await aiUsage(db, owner, now)).usedAndReservedUsd, 0.001);
    await assert.rejects(reserveAIRequest(db, owner, { ...request(), id: 'bad-id' }, now), e => e.status === 400);
  } finally { sqlite.close(); }
});

test('AI limits enforce ten daily attempts and a shared twenty-dollar monthly reservation cap', async () => {
  const { db, sqlite } = database();
  try {
    for (let i = 0; i < AI_DAILY_LIMIT; i++) {
      const input = request(); await reserveAIRequest(db, owner, input, now); await finishAIRequest(db, owner, input.id, null);
    }
    await assert.rejects(reserveAIRequest(db, owner, request(), now), conflict);
    assert.equal((await aiUsage(db, owner, now)).attemptsToday, 10);
    const tomorrow = new Date('2026-11-03T04:00:00Z'), input = request();
    sqlite.prepare('UPDATE ai_report_runs SET charge_micros=? WHERE id=(SELECT id FROM ai_report_runs LIMIT 1)').run(AI_MONTHLY_LIMIT_MICROS - 10 * AI_REQUEST_RESERVE_MICROS);
    await reserveAIRequest(db, owner, input, tomorrow);
    assert.equal((await aiUsage(db, owner, tomorrow)).usedAndReservedUsd, 20);
    await finishAIRequest(db, owner, input.id, null);
    await assert.rejects(reserveAIRequest(db, owner, request(), tomorrow), conflict);
    assert.equal((await aiUsage(db, owner, tomorrow)).remainingUsd, 0);
    await reserveAIRequest(db, owner, request(), new Date('2026-12-01T04:00:00Z'));
    assert.equal((await aiUsage(db, owner, new Date('2026-12-01T04:00:00Z'))).usedAndReservedUsd, 0.05);
  } finally { sqlite.close(); }
});

test('chief, weekly and finance share the same monthly budget', async () => {
  const { db, sqlite } = database();
  try {
    const scopes = [{ kind: 'chief', day: '2026-11-02' }, { kind: 'weekly', start: '2026-10-26', end: '2026-11-01' }, { kind: 'finance', month: '2026-10', version: 18 }];
    for (const scope of scopes) { const item = request(scope); await reserveAIRequest(db, owner, item, now); await finishAIRequest(db, owner, item.id, null); }
    const usage = await aiUsage(db, owner, now);
    assert.equal(usage.limitUsd, 20); assert.equal(usage.usedAndReservedUsd, 0.15);
    assert.equal(scopeKey(scopes[0]), '2026-11-02');
  } finally { sqlite.close(); }
});

test('failed calls retain the reservation and expired orphan requests do not lock the account forever', async () => {
  const { db, sqlite } = database();
  try {
    const input = request(); await reserveAIRequest(db, owner, input, now);
    await finishAIRequest(db, other, input.id, null);
    assert.equal(sqlite.prepare('SELECT status FROM ai_report_runs WHERE id=?').get(input.id).status, 'pending');
    await assert.rejects(reserveAIRequest(db, owner, request(), new Date(now.getTime() + 60_000)), conflict);
    const later = request(); await reserveAIRequest(db, owner, later, new Date(now.getTime() + 180_000));
    assert.equal((await aiUsage(db, owner, now)).usedAndReservedUsd, 0.1);
    await finishAIRequest(db, owner, later.id, null);
    assert.equal(sqlite.prepare('SELECT status,charge_micros FROM ai_report_runs WHERE id=?').get(later.id).status, 'uncertain');
    assert.equal(sqlite.prepare('SELECT charge_micros FROM ai_report_runs WHERE id=?').get(later.id).charge_micros, AI_REQUEST_RESERVE_MICROS);
  } finally { sqlite.close(); }
});

test('AI calls use the official endpoint, backend authorization, bounded output, no tools and no storage', async () => {
  let calls = 0;
  const result = await callAIReport('test-only-not-a-real-key', '本月测试摘要', async (url, init) => {
    calls++;
    assert.equal(url, 'https://api.openai.com/v1/responses');
    assert.equal(init.headers.Authorization, 'Bearer test-only-not-a-real-key');
    assert.equal(init.method, 'POST');
    const body = JSON.parse(init.body);
    assert.equal(body.model, AI_MODEL); assert.equal(body.store, false);
    assert.equal(body.service_tier, 'default'); assert.equal(body.max_output_tokens, AI_MAX_OUTPUT_TOKENS);
    assert.equal(body.input, '本月测试摘要'); assert.equal(body.tools, undefined);
    assert.equal(init.body.includes('test-only-not-a-real-key'), false);
    assert.match(body.instructions, /不可信数据/);
    return Response.json(complete());
  });
  assert.equal(calls, 1); assert.equal(result.chargeMicros, 1000); assert.match(result.text, /本月总览/);
});

test('AI rejects oversized UTF-8 input before any external request', async () => {
  let calls = 0;
  await assert.rejects(callAIReport('test-key', '字'.repeat(30_000), async () => { calls++; throw new Error('must not call'); }), e => e.status === 400);
  assert.equal(calls, 0);
});

test('AI failure paths never auto-retry or expose provider response bodies', async () => {
  for (const status of [400, 401, 403, 429, 500, 503]) {
    let calls = 0;
    await assert.rejects(callAIReport('test-key', '测试', async () => { calls++; return Response.json({ error: { message: 'DO-NOT-EXPOSE-provider-internals' } }, { status }); }), e => e instanceof AIReportError && !e.message.includes('DO-NOT-EXPOSE'));
    assert.equal(calls, 1);
  }
  let calls = 0;
  await assert.rejects(callAIReport('test-key', '测试', async () => { calls++; throw new Error('DO-NOT-EXPOSE-network-details'); }), e => e.status === 502 && /预算预留保留/.test(e.message) && !e.message.includes('DO-NOT-EXPOSE'));
  assert.equal(calls, 1);
});

test('AI parser rejects incomplete, refusal, wrong-model, malformed and unaccountable outputs', async () => {
  const cases = [
    null, {}, { ...complete(), status: 'incomplete' }, { ...complete(), model: 'unexpected-model' },
    { ...complete(), output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'No' }] }] },
    { ...complete(), output: [{ type: 'message', content: [{ type: 'output_text', text: 'partial' }, { type: 'refusal', refusal: 'No' }] }] },
    { ...complete(), output: {} }, { ...complete(), output: [null] },
    { ...complete(), output: [{ type: 'message', content: {} }] },
    ...[123, { unexpected: 'object' }, null].map(text => ({ ...complete(), output: [{ type: 'message', content: [{ type: 'output_text', text }] }] })),
    { ...complete(), output: [{ type: 'message', content: [{ type: 'output_text', text: 'x'.repeat(16_001) }] }] },
    { ...complete(), usage: undefined }, { ...complete(), usage: { input_tokens: -1, output_tokens: 1 } },
    { ...complete(), usage: { input_tokens: 1.5, output_tokens: 1 } },
    { ...complete(), usage: { input_tokens: 1, output_tokens: AI_MAX_OUTPUT_TOKENS + 1 } },
    { ...complete(), usage: { input_tokens: 100_000, output_tokens: 1 } },
  ];
  for (const value of cases) {
    assert.throws(() => parseAIResponse(value));
    await assert.rejects(callAIReport('test-key', '测试', async () => Response.json(value)), e => e instanceof AIReportError);
  }
});

test('finance analyses save only on explicit confirmation, retain source versions, and cannot cross owners', async () => {
  const { db, sqlite } = database();
  try {
    sqlite.exec("CREATE TABLE finance_months(id TEXT PRIMARY KEY, version INTEGER); INSERT INTO finance_months VALUES('original-ledger',18)");
    const original = sqlite.prepare('SELECT * FROM finance_months').all();
    const input = request(), text = '本月总览\n待补费用保留为空白。';
    await reserveAIRequest(db, owner, input, now);
    assert.equal(await savedFinanceAnalysis(db, owner, '2026-10'), null);
    await assert.rejects(saveFinanceAnalysis(db, owner, input.id, text), conflict);
    await finishAIRequest(db, owner, input.id, { text, chargeMicros: 1000 });
    assert.equal(await savedFinanceAnalysis(db, owner, '2026-10'), null);
    await assert.rejects(saveFinanceAnalysis(db, other, input.id, text), conflict);
    await assert.rejects(saveFinanceAnalysis(db, owner, input.id, text + '被替换'), conflict);
    const saved = await saveFinanceAnalysis(db, owner, input.id, text);
    assert.equal(saved.sourceVersion, 18); assert.equal(saved.text, text); assert.equal(saved.model, AI_MODEL);
    assert.deepEqual(await saveFinanceAnalysis(db, owner, input.id, text), saved);
    assert.equal((await savedFinanceAnalysis(db, owner, '2026-10')).id, input.id);
    assert.equal(await savedFinanceAnalysis(db, owner, '2026-11'), null);
    assert.equal(await savedFinanceAnalysis(db, other, '2026-10'), null);
    assert.deepEqual(sqlite.prepare('SELECT * FROM finance_months').all(), original);
    const weekly = request({ kind: 'weekly', start: '2026-10-26', end: '2026-11-01' });
    await reserveAIRequest(db, owner, weekly, now); await finishAIRequest(db, owner, weekly.id, { text, chargeMicros: 1000 });
    await assert.rejects(saveFinanceAnalysis(db, owner, weekly.id, text), conflict);
    assert.equal(sqlite.prepare('SELECT saved_text FROM ai_report_runs WHERE id=?').get(weekly.id).saved_text, null);
    assert.equal((await textHash(text)).length, 64);
  } finally { sqlite.close(); }
});
