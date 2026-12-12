import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import ts from 'typescript';

test('AI API authorizes every operation and keeps preview, generation and explicit save separate', async () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../drizzle/0016_lowly_epoch.sql', import.meta.url), 'utf8'));
  const db = { prepare(sql) { let args = []; return {
    bind(...values) { args = values; return this; },
    async run() { const r = sqlite.prepare(sql).run(...args); return { meta: { changes: r.changes } }; },
    async first() { return sqlite.prepare(sql).get(...args) || null; },
    async all() { return { results: sqlite.prepare(sql).all(...args) }; },
  }; }};
  const owner = 'owner@example.com';
  globalThis.__aiTestEnv = { DB: db, OPS_OWNER_EMAIL: owner };
  globalThis.__aiTestUser = null;
  globalThis.__aiTestSource = { title: '2026-10 月账分析', sourceText: '合成测试数据：家庭结余100；短租待补。', sourceVersion: 18, existingReports: [] };
  let calls = 0, sourceReads = 0;
  globalThis.__aiTestBuildSource = async (_, requestedOwner, scope) => {
    sourceReads++; assert.equal(requestedOwner, owner);
    if (!scope || !['finance', 'weekly', 'chief'].includes(scope.kind)) { const e = new Error('invalid scope'); e.status = 400; throw e; }
    return { ...globalThis.__aiTestSource };
  };
  globalThis.__aiTestCall = async () => { calls++; return { text: '测试分析，仅供核对。', chargeMicros: 1000 }; };
  let source = readFileSync(new URL('../app/api/ai-reports/route.ts', import.meta.url), 'utf8')
    .replace('import { env } from "cloudflare:workers";', 'const env = globalThis.__aiTestEnv;')
    .replace('import { getChatGPTUser } from "../../chatgpt-auth";', 'const getChatGPTUser = async () => globalThis.__aiTestUser;')
    .replace('callAIReport, ', '')
    .replace('"../../../lib/ai-reports.ts"', JSON.stringify(new URL('../lib/ai-reports.ts', import.meta.url).href))
    .replace('import { AIReportSourceError, buildAIReportSource } from "../../../lib/ai-report-sources.ts";', 'class AIReportSourceError extends Error { status = 400; } const buildAIReportSource = (...args) => globalThis.__aiTestBuildSource(...args); const callAIReport = (...args) => globalThis.__aiTestCall(...args);');
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  const api = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'));
  const post = (input, origin = 'https://jr.example', contentType = 'application/json') => api.POST(new Request('https://jr.example/api/ai-reports', {
    method: 'POST', headers: { ...(contentType ? { 'Content-Type': contentType } : {}), ...(origin ? { Origin: origin } : {}) },
    body: typeof input === 'string' ? input : JSON.stringify(input),
  }));
  const scope = { kind: 'finance', month: '2026-10', version: 18 };
  const count = () => sqlite.prepare('SELECT COUNT(*) AS n FROM ai_report_runs').get().n;
  try {
    for (const action of ['preview', 'generate', 'save_finance', 'usage']) assert.equal((await post({ action, scope })).status, 401);
    globalThis.__aiTestUser = { email: 'other@example.com' };
    assert.equal((await post({ action: 'preview', scope })).status, 401);
    assert.equal(sourceReads, 0); assert.equal(calls, 0); assert.equal(count(), 0);
    globalThis.__aiTestUser = { email: owner.toUpperCase() };
    assert.equal((await post({ action: 'preview', scope }, 'https://evil.example')).status, 403);
    assert.equal((await post({ action: 'preview', scope }, null)).status, 403);
    assert.equal((await post({ action: 'preview', scope }, 'https://jr.example', 'text/plain')).status, 400);
    assert.equal((await post('{not-json')).status, 400);
    assert.equal((await post('x'.repeat(64_001))).status, 400);
    assert.equal((await post({ action: 'delete-all', scope })).status, 400);
    let response = await post({ action: 'preview', scope });
    assert.equal(response.status, 200); assert.equal(response.headers.get('Cache-Control'), 'no-store');
    let preview = await response.json();
    assert.equal(preview.configured, false); assert.equal(preview.savedAnalysis, null);
    assert.equal(preview.usage.limitUsd, 20); assert.equal(calls, 0); assert.equal(count(), 0);
    assert.equal((await post({ action: 'generate', scope, sourceHash: preview.sourceHash, requestId: crypto.randomUUID() })).status, 503);
    assert.equal(calls, 0); assert.equal(count(), 0);
    globalThis.__aiTestEnv.OPENAI_API_KEY = 'test-only-not-a-real-key';
    preview = await (await post({ action: 'preview', scope })).json();
    assert.equal(preview.configured, true);
    assert.equal(JSON.stringify(preview).includes('test-only-not-a-real-key'), false);
    assert.equal((await post({ action: 'generate', scope, sourceHash: 'stale', requestId: crypto.randomUUID() })).status, 409);
    assert.equal(count(), 0); assert.equal(calls, 0);
    const id = crypto.randomUUID(), generate = { action: 'generate', scope, sourceHash: preview.sourceHash, requestId: id };
    globalThis.__aiTestSource.sourceText += '新数据';
    assert.equal((await post(generate)).status, 409); assert.equal(calls, 0);
    preview = await (await post({ action: 'preview', scope })).json(); generate.sourceHash = preview.sourceHash;
    const result = await (await post(generate)).json();
    assert.equal(result.id, id); assert.equal(result.text, '测试分析，仅供核对。'); assert.equal(result.sourceVersion, 18);
    assert.equal(calls, 1); assert.equal(count(), 1);
    assert.equal(sqlite.prepare('SELECT saved_text FROM ai_report_runs WHERE id=?').get(id).saved_text, null);
    assert.equal((await post(generate)).status, 409); assert.equal(calls, 1);
    assert.equal((await post({ action: 'save_finance', id, text: '不匹配的文字' })).status, 409);
    const saved = await (await post({ action: 'save_finance', id, text: result.text })).json();
    assert.equal(saved.savedAnalysis.id, id); assert.equal(calls, 1);
    preview = await (await post({ action: 'preview', scope })).json();
    assert.equal(preview.savedAnalysis.text, result.text); assert.equal(calls, 1);
    const chief = { kind: 'chief', day: '2026-11-03' }, chiefPreview = await (await post({ action: 'preview', scope: chief })).json(), chiefId = crypto.randomUUID();
    assert.equal(chiefPreview.usage.limitUsd, 20); assert.equal(chiefPreview.usage.usedAndReservedUsd, 0.001);
    const chiefResult = await (await post({ action: 'generate', scope: chief, sourceHash: chiefPreview.sourceHash, requestId: chiefId })).json();
    assert.equal(chiefResult.id, chiefId); assert.equal(calls, 2); assert.equal(count(), 2);
    const readsBeforeUsage = sourceReads;
    const history = await (await post({ action: 'usage' })).json();
    assert.equal(history.usage.usedAndReservedUsd, 0.002); assert.equal(history.records.length, 2);
    assert.deepEqual(new Set(history.records.map(row => row.kind)), new Set(['finance', 'chief']));
    assert.equal(history.records[0].status, 'completed');
    assert.doesNotMatch(JSON.stringify(history), /测试分析|sourceText|test-only-not-a-real-key/);
    assert.equal(sourceReads, readsBeforeUsage); assert.equal(calls, 2); assert.equal(count(), 2);
    assert.equal((await post({ action: 'save_finance', id: chiefId, text: chiefResult.text })).status, 409);
    globalThis.__aiTestSource.sourceText = '字'.repeat(30_000);
    assert.equal((await post({ action: 'preview', scope })).status, 400);
    assert.equal(calls, 2); assert.equal(count(), 2);
    globalThis.__aiTestSource.sourceText = '合成测试数据';
    preview = await (await post({ action: 'preview', scope })).json();
    globalThis.__aiTestCall = async () => { calls++; throw new Error('private-internal-detail'); };
    response = await post({ action: 'generate', scope, sourceHash: preview.sourceHash, requestId: crypto.randomUUID() });
    assert.equal(response.status, 503); assert.doesNotMatch(await response.text(), /private-internal-detail/);
    assert.equal(calls, 3); assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM ai_report_runs WHERE status='uncertain'").get().n, 1);
    assert.equal(sqlite.prepare("SELECT charge_micros FROM ai_report_runs WHERE status='uncertain'").get().charge_micros, 50_000);
  } finally {
    sqlite.close();
    for (const key of ['__aiTestEnv', '__aiTestUser', '__aiTestSource', '__aiTestBuildSource', '__aiTestCall']) delete globalThis[key];
  }
});
