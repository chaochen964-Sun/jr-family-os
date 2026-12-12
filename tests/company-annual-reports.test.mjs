import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { companyAnnualReports } from '../data/company-annual-reports.server.ts';
const file = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const compile = source => ts.transpileModule(source, { compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX,
} }).outputText;
const importSource = source => import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
test('annual reports API uses existing owner authentication, fails closed and never writes', async () => {
  globalThis.__annualEnv = { OPS_OWNER_EMAIL: 'owner@example.com' };
  globalThis.__annualUser = null;
  let source = file('../app/api/business/annual-reports/route.ts')
    .replace('import { env } from "cloudflare:workers";', 'const env = globalThis.__annualEnv;')
    .replace('import { getChatGPTUser } from "../../../chatgpt-auth";', 'const getChatGPTUser = async () => { if (globalThis.__annualAuthThrows) throw new Error("internal auth details"); return globalThis.__annualUser; };')
    .replace('"../../../../data/company-annual-reports.server"', JSON.stringify(new URL('../data/company-annual-reports.server.ts', import.meta.url).href));
  const api = await importSource(compile(source));
  try {
    assert.equal(api.dynamic, 'force-dynamic');
    assert.deepEqual(Object.keys(api).sort(), ['GET', 'dynamic']);
    for (const user of [null, {email:'someone@example.com'}]) {
      globalThis.__annualUser = user;
      const res = await api.GET();
      assert.equal(res.status, 401);
      assert.equal(res.headers.get('cache-control'), 'no-store');
      assert.equal(Object.hasOwn(await res.json(), 'reports'), false);
    }
    globalThis.__annualUser = {email:'Owner@Example.com'};
    const res = await api.GET();
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.deepEqual((await res.json()).reports, companyAnnualReports);
    delete globalThis.__annualEnv.OPS_OWNER_EMAIL;
    assert.equal((await api.GET()).status, 503);
    globalThis.__annualEnv.OPS_OWNER_EMAIL = 'owner@example.com';
    globalThis.__annualAuthThrows = true;
    const failed = await api.GET();
    assert.equal(failed.status, 503);
    assert.doesNotMatch(JSON.stringify(await failed.json()), /internal auth details|reports/);
  } finally {
    delete globalThis.__annualEnv; delete globalThis.__annualUser; delete globalThis.__annualAuthThrows;
  }
});
