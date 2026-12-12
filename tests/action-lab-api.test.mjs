import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import ts from 'typescript';

test('action lab persists cards, experiments, life reviews and weekly loops', async () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../drizzle/0010_action_lab.sql', import.meta.url), 'utf8').replaceAll('--> statement-breakpoint', ''));
  function prepare(sql) { let values = []; return {
    bind(...args) { values = args; return this; },
    async run() { const result = sqlite.prepare(sql).run(...values); return { meta: { changes: result.changes } }; },
    async first() { return sqlite.prepare(sql).get(...values) || null; },
    async all() { return { results: sqlite.prepare(sql).all(...values) }; },
  }; }
  globalThis.__actionLabEnv = { OPS_OWNER_EMAIL: 'owner@example.com', DB: { prepare, batch: async statements => Promise.all(statements.map(statement => statement.run())) } };
  globalThis.__actionLabUser = { email: 'owner@example.com' };
  let source = readFileSync(new URL('../app/api/action-lab/route.ts', import.meta.url), 'utf8');
  source = source.replace('import { env } from "cloudflare:workers";', 'const env = globalThis.__actionLabEnv;')
    .replace('import { getChatGPTUser } from "../../chatgpt-auth";', 'const getChatGPTUser=async()=>globalThis.__actionLabUser;')
    .replace('"../../../lib/action-lab"', JSON.stringify(new URL('../lib/action-lab.ts', import.meta.url).href));
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  const api = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'));
  const request = payload => new Request('https://test.example/api/action-lab', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://test.example' }, body: JSON.stringify(payload) });
  let data = await (await api.GET(new Request('https://test.example/api/action-lab'))).json();
  assert.equal(data.projects.length, 10);
  assert.ok(data.projects.some(project => project.name === 'Taylor工作'));
  const card = { title: 'Food Van 新路线', source: '自己', why: '验证真实需求', value: '找到第一批付费用户', path: '先问客户，不先做车身设计', cost: '2 小时', test: '问 10 个工地', goCriteria: '3 人愿意预订', stopCriteria: '无人愿意付费', nextAction: '列出 10 个对象', feedbackDate: '2026-09-20', status: 'Test' };
  assert.equal((await api.POST(request({ action: 'save_card', card }))).status, 200);
  assert.equal((await api.POST(request({ action: 'save_experiment', experiment: { trigger: '看到新机会就开工', oldPattern: '马上做网站', newPattern: '先写 TEST', experiment: '延迟 24 小时', result: '', learning: '', systemUpdate: '', status: 'Test' } }))).status, 200);
  assert.equal((await api.POST(request({ action: 'save_snapshot', snapshot: { cashOffset: '估算 50k', investments: '', propertyValueDebt: '待补', monthlyFixedCost: '', businessCapital: '', rubyIncome: '', jackIncome: '', goals: '现金流稳定\n孩子教育\nTaylor 写作' } }))).status, 200);
  const taylor = data.projects.find(project => project.name === 'Taylor工作');
  assert.equal((await api.POST(request({ action: 'save_life_project', project: { ...taylor, monthlyValue: '稳定工资', stress: 3, certainty: 5, growth: 2, rubyWillingness: 3, biggestIssue: '体力消耗', decision: '维持现金流' } }))).status, 200);
  assert.equal((await api.POST(request({ action: 'save_weekly', review: { weekStart: '2026-09-14', completed: '完成 Action Lab', outcomes: '可保存', delays: '', newPits: '两个新点子', dropCandidates: '未验证产品', nextThree: '只做三件事' } }))).status, 200);
  data = await (await api.GET(new Request('https://test.example/api/action-lab'))).json();
  assert.equal(data.cards[0].title, 'Food Van 新路线');
  assert.equal(data.experiments[0].trigger, '看到新机会就开工');
  assert.equal(data.snapshot.cashOffset, '估算 50k');
  assert.equal(data.projects.find(project => project.name === 'Taylor工作').decision, '维持现金流');
  assert.equal(data.weekly[0].nextThree, '只做三件事');
  globalThis.__actionLabUser = { email: 'other@example.com' };
  assert.equal((await api.GET(new Request('https://test.example/api/action-lab'))).status, 401);
  sqlite.close();
  delete globalThis.__actionLabEnv; delete globalThis.__actionLabUser;
});
