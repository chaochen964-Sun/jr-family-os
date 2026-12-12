import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { businessMonthlyReports as records } from '../data/business-monthly-reports.server.ts';

const file = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const compile = source => ts.transpileModule(source, { compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext,
} }).outputText;
const importSource = source => import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

test('monthly API uses current owner identity, fails closed, never writes or caches private records', async () => {
  globalThis.__monthlyEnv = { OPS_OWNER_EMAIL: ' owner@example.com ' };
  globalThis.__monthlyUser = null;
  const route = file('../app/api/business/monthly-reports/route.ts');
  assert.doesNotMatch(route, /\.prepare\(|\.batch\(|INSERT|UPDATE|DELETE|POST\(/);
  const source = route
    .replace('import { env } from "cloudflare:workers";', 'const env = globalThis.__monthlyEnv;')
    .replace('import { getChatGPTUser } from "../../../chatgpt-auth";', 'const getChatGPTUser = async () => { if (globalThis.__monthlyAuthThrows) throw new Error("private authentication details"); return globalThis.__monthlyUser; };')
    .replace('"../../../../data/business-monthly-reports.server"', JSON.stringify(new URL('../data/business-monthly-reports.server.ts', import.meta.url).href));
  const api = await importSource(compile(source));
  try {
    assert.deepEqual(Object.keys(api).sort(), ['GET', 'dynamic']);
    assert.equal(api.dynamic, 'force-dynamic');
    for (const user of [null, { email: 'someone@example.com' }]) {
      globalThis.__monthlyUser = user;
      const res = await api.GET();
      assert.equal(res.status, 401);
      assert.equal(res.headers.get('cache-control'), 'no-store');
      assert.equal(Object.hasOwn(await res.json(), 'records'), false);
    }
    globalThis.__monthlyUser = { email: 'Owner@Example.com' };
    const res = await api.GET();
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.deepEqual((await res.json()).records, records);
    delete globalThis.__monthlyEnv.OPS_OWNER_EMAIL;
    const missingOwner = await api.GET();
    assert.equal(missingOwner.status, 503);
    assert.equal(Object.hasOwn(await missingOwner.json(), 'records'), false);
    globalThis.__monthlyEnv.OPS_OWNER_EMAIL = 'owner@example.com';
    globalThis.__monthlyAuthThrows = true;
    const failed = await api.GET();
    assert.equal(failed.status, 503);
    assert.doesNotMatch(JSON.stringify(await failed.json()), /private authentication details|records/);
  } finally {
    delete globalThis.__monthlyEnv;
    delete globalThis.__monthlyUser;
    delete globalThis.__monthlyAuthThrows;
  }
});

