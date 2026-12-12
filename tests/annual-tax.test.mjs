import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { blankTaxRecord, estimateAnnualTax, fromTaxDraft, getTaxRecord, restoreTaxDraft, saveTaxRecord, taxHistory, toTaxDraft, validateTaxRecord } from '../lib/annual-tax.ts';
import { blankFinanceMonth, financeSummary, saveFinanceMonth } from '../lib/monthly-finance.ts';

function database() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys=ON;');
  for (const name of ['0007_yummy_nebula.sql','0008_new_boomer.sql','0014_finance_valuation_date.sql']) sqlite.exec(readFileSync(new URL('../drizzle/' + name, import.meta.url),'utf8'));
  function prepare(sql) { let values = []; return { bind(...args) { values = args; return this; }, async run() { return { meta: { changes: sqlite.prepare(sql).run(...values).changes } }; }, async first() { return sqlite.prepare(sql).get(...values) || null; }, async all() { return { results: sqlite.prepare(sql).all(...values) }; } }; }
  let queue = Promise.resolve();
  const db = { prepare, batch(list) { const run = queue.then(async () => { sqlite.exec('BEGIN'); try { const results = []; for (const stmt of list) results.push(await stmt.run()); sqlite.exec('COMMIT'); return results; } catch(e) { sqlite.exec('ROLLBACK'); throw e; } }); queue = run.catch(() => {}); return run; } };
  return { sqlite, db };
}
const owner = 'owner@example.com';
const input = (salary = 0, person = 'Taylor') => ({ ...blankTaxRecord(person), salaryCents: salary * 100, residency: 'resident', medicare: 'ordinary', requestId: crypto.randomUUID() });
const entry = (category, amount, name = '税务测试') => ({ key: crypto.randomUUID(), category, amountCents: amount === null ? null : amount * 100, name });

test('2025–26 resident bracket boundaries use 16%, not next-year 15%', () => {
  for (const [salary,base] of [[0,0],[18200,0],[18201,.16],[45000,4288],[45001,4288.30],[135000,31288],[135001,31288.37],[190000,51638],[190001,51638.45],[200000,56138]]) assert.equal(estimateAnnualTax(input(salary)).baseCents,Math.round(base * 100),String(salary));
  assert.equal(estimateAnnualTax(input(45000)).marginalRate,16);
  assert.equal(estimateAnnualTax({ ...input(50000),year:'2026-27' }).ready,false);
});
test('LITO phases out and cannot offset Medicare or create a refund', () => {
  for (const [salary,offset] of [[0,0],[19000,128],[37500,700],[40000,575],[45000,325],[60000,100],[66666,.01],[66667,0],[100000,0]]) assert.equal(estimateAnnualTax(input(salary)).litoCents,Math.round(offset * 100),String(salary));
  assert.equal(estimateAnnualTax(input(19000)).incomeTaxCents,0);
  assert.equal(estimateAnnualTax(input(30000)).medicareCents,19890);
});
test('Medicare uses enacted 2025–26 thresholds; unknown is null not zero', () => {
  for (const [salary,levy] of [[28011,0],[28012,.10],[30000,198.9],[35013,700.2],[35014,700.28],[100000,2000]]) assert.equal(estimateAnnualTax(input(salary)).medicareCents,Math.round(levy * 100));
  const pending = estimateAnnualTax({ ...input(100000),medicare:'unknown' }); assert.equal(pending.medicareCents,null); assert.equal(pending.subtotalCents,pending.incomeTaxCents);
  assert.equal(estimateAnnualTax({ ...input(100000),medicare:'exempt' }).medicareCents,0);
});
test('gross and RFBA never double count salary; named deductions and assessed distributions compose', () => {
  const data = { ...input(70000),grossCents:9500000,rfbaCents:3000000,withheldCents:2500000,entries:[entry('trust',10000),entry('rental_income',20000),entry('rental_deduction',8000),entry('other_income',2000),entry('other_deduction',4000)] };
  const s = estimateAnnualTax(data); assert.equal(s.income,10200000); assert.equal(s.deductions,1200000); assert.equal(s.taxableCents,9000000); assert.equal(s.baseCents,1778800); assert.equal(s.subtotalCents,1958800); assert.equal(s.afterWithheldCents,-541200);
  assert.deepEqual(estimateAnnualTax({ ...data,grossCents:9999900,rfbaCents:9999900 }),s);
  assert.equal(estimateAnnualTax({ ...input(100),entries:[entry('rental_deduction',500)] }).taxableCents,0);
});
test('blank salary, unknown residency and incomplete rows cannot generate a numeric estimate', () => {
  for (const patch of [{ salaryCents:null },{ residency:'unknown' },{ residency:'other' },{ entries:[entry('trust',null)] },{ entries:[entry('trust',0,'')] }]) assert.equal(estimateAnnualTax({ ...input(),...patch }).ready,false);
  assert.equal(estimateAnnualTax(input(0)).ready,true);
  assert.equal(estimateAnnualTax(input(90000.99)).taxableCents,9000000);
});
test('validation preserves blank vs zero; reviewed is completeness not tax eligibility', () => {
  const d = toTaxDraft(blankTaxRecord('Morgan')); assert.equal(d.salary,'');
  assert.equal(fromTaxDraft(d).salaryCents,null); d.salary = '0'; assert.equal(fromTaxDraft(d).salaryCents,0);
  assert.equal(validateTaxRecord({ ...fromTaxDraft(d),reviewed:true }).residency,'unknown');
  for (const patch of [{ year:'2026-27' },{ person:'Other' },{ salaryCents:-1 },{ rfbaCents:1.5 },{ salaryCents:1e15 },{ version:-1 },{ note:'a'.repeat(3001) },{ entries:Array.from({length:101},() => entry('trust',1)) },{ reviewed:true,salaryCents:null }]) assert.throws(() => validateTaxRecord({ ...input(),...patch }));
  const row = entry('trust',0); assert.throws(() => validateTaxRecord({ ...input(),entries:[row,row] }));
  assert.throws(() => fromTaxDraft({ ...d,salary:'1e3' }));
});
test('unfinished draft text restores safely within correct person and year', () => {
  const d = { ...toTaxDraft(input()),salary:'待问会计',entries:[{ key:crypto.randomUUID(),category:'trust',name:'待确认',amount:'不知道' }] };
  assert.deepEqual(restoreTaxDraft(JSON.stringify(d),'Taylor'),d);
  assert.equal(restoreTaxDraft(JSON.stringify(d),'Alex'),null);
  assert.equal(restoreTaxDraft('{bad','Taylor'),null);
});
test('owner and person scoped records persist with immutable revisions, without affecting monthly assets', async () => {
  const {db,sqlite} = database(); try {
    await saveFinanceMonth(db,owner,{ ...blankFinanceMonth('2026-09'),requestId:crypto.randomUUID() });
    const rowsBefore = sqlite.prepare('SELECT * FROM finance_entries').all();
    const original = input(70000); original.entries.push(entry('trust',0));
    const one = await saveTaxRecord(db,owner,original); assert.equal(one.version,1); assert.equal((await saveTaxRecord(db,owner,original)).version,1);
    assert.deepEqual((await getTaxRecord(db,owner,'Taylor')).entries,original.entries);
    assert.equal(await getTaxRecord(db,'other@example.com','Taylor'),null); assert.deepEqual(await taxHistory(db,'other@example.com','Taylor'),[]);
    const two = await saveTaxRecord(db,owner,{ ...one,salaryCents:8000000,entries:[],requestId:crypto.randomUUID() });
    assert.equal(two.version,2); assert.equal((await getTaxRecord(db,owner,'Taylor',1)).salaryCents,7000000);
    await assert.rejects(saveTaxRecord(db,owner,{ ...one,requestId:crypto.randomUUID() }),e => e.status===409);
    await saveTaxRecord(db,owner,input(50000,'Alex')); await saveTaxRecord(db,owner,input(0,'Morgan'));
    assert.equal((await getTaxRecord(db,owner,'Taylor')).salaryCents,8000000);
    assert.equal((await getTaxRecord(db,owner,'Alex')).salaryCents,5000000);
    assert.deepEqual((await taxHistory(db,owner,'Taylor')).map(r => r.version),[2,1]);
    assert.deepEqual(sqlite.prepare('SELECT * FROM finance_entries').all(),rowsBefore);
  } finally { sqlite.close(); }
});
test('same-request conflicting edits and concurrent devices cannot append to winning revisions', async () => {
  const {db,sqlite} = database(); try {
    const a = { ...input(),entries:[entry('trust',1000)] }, b = { ...a,entries:[entry('trust',2000),entry('trust',3000)] };
    const result = await Promise.allSettled([saveTaxRecord(db,owner,a),saveTaxRecord(db,owner,b)]);
    assert.equal(result.filter(r => r.status==='fulfilled').length,1);
    const winner = result[0].status==='fulfilled' ? a : b;
    assert.deepEqual((await getTaxRecord(db,owner,'Taylor')).entries,winner.entries);
    assert.equal(sqlite.prepare('SELECT count(*) n FROM tax_entries').get().n,winner.entries.length);
    const head = await getTaxRecord(db,owner,'Taylor');
    const next = await Promise.allSettled([saveTaxRecord(db,owner,{...head,requestId:crypto.randomUUID(),salaryCents:100}),saveTaxRecord(db,owner,{...head,requestId:crypto.randomUUID(),salaryCents:200})]);
    assert.equal(next.filter(r => r.status==='fulfilled').length,1); assert.equal((await getTaxRecord(db,owner,'Taylor')).version,2);
  } finally { sqlite.close(); }
});
test('transaction failures do not leave partial tax data; bounded insert supports 100 rows', async () => {
  const {db,sqlite} = database(); try {
    sqlite.exec("CREATE TRIGGER fail_tax BEFORE INSERT ON tax_entries BEGIN SELECT RAISE(ABORT,'simulated'); END");
    const data = { ...input(),entries:Array.from({length:100},(_,i) => entry('trust',i)) };
    await assert.rejects(saveTaxRecord(db,owner,data)); assert.equal(await getTaxRecord(db,owner,'Taylor'),null);
    sqlite.exec('DROP TRIGGER fail_tax');
    const saved = await saveTaxRecord(db,owner,data); assert.deepEqual(saved.entries,data.entries);
  } finally { sqlite.close(); }
});
test('tax API enforces owner identity, same origin, body size, year and version with sanitized failures', async () => {
  const {db,sqlite} = database(); globalThis.__taxEnv = { DB:db, OPS_OWNER_EMAIL:owner }; globalThis.__taxUser = null;
  const source = readFileSync(new URL('../app/api/tax/route.ts',import.meta.url),'utf8').replace('import { env } from "cloudflare:workers";','const env = globalThis.__taxEnv;').replace('import { getChatGPTUser } from "../../chatgpt-auth";','const getChatGPTUser = async () => globalThis.__taxUser;').replace('"../../../lib/annual-tax"',JSON.stringify(new URL('../lib/annual-tax.ts',import.meta.url).href));
  const compiled = ts.transpileModule(source,{ compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext} }).outputText;
  const api = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'));
  const get = (query='?year=2025-26&person=Taylor') => api.GET(new Request('https://jr.example/api/tax'+query));
  const post = (value,origin='https://jr.example') => api.POST(new Request('https://jr.example/api/tax',{method:'POST',headers:{'content-type':'application/json','origin':origin,'x-jr-sync-key':'not-valid-for-tax'},body:JSON.stringify(value)}));
  try {
    assert.equal((await get()).status,401); assert.equal((await post(input())).status,401); globalThis.__taxUser={email:'other@example.com'}; assert.equal((await get()).status,401);
    globalThis.__taxUser={email:owner}; assert.equal((await post(input(),'https://evil.example')).status,403);
    assert.equal((await get('?year=2026-27&person=Taylor')).status,400); assert.equal((await get('?year=2025-26&person=Unknown')).status,400);
    assert.equal((await post({...input(),note:'x'.repeat(128001)})).status,400);
    const result = await post(input(70000)); assert.equal(result.status,200); assert.equal(result.headers.get('cache-control'),'no-store');
    assert.equal((await get('?year=2025-26&person=Taylor&version=1')).status,200); assert.equal((await get('?year=2025-26&person=Taylor&version=8')).status,404); assert.equal((await get('?year=2025-26&person=Taylor&version=-1')).status,400);
    assert.equal((await post(input())).status,409); sqlite.close(); const fail = await get(); assert.equal(fail.status,503); assert.doesNotMatch(JSON.stringify(await fail.json()),/SQL|owner@example/);
  } finally { delete globalThis.__taxUser; delete globalThis.__taxEnv; }
});
test('fixed asset equity deducts house and vehicle loans once, permits negative equity and flags missing debt', () => {
  const records = [{ key:crypto.randomUUID(),category:'property',name:'House',amountCents:100000000,mortgageCents:60000000 },{ key:crypto.randomUUID(),category:'vehicle',name:'Car',amountCents:2000000,mortgageCents:3000000 },{ key:crypto.randomUUID(),category:'cash',name:'Cash',amountCents:100000,mortgageCents:null }];
  const s = financeSummary({entries:records,reviewed:true}); assert.equal(s.fixedEquity,39000000); assert.equal(s.net,39100000); assert.equal(s.fixedComplete,true); assert.equal(s.comparableAssets,100000);
  assert.equal(financeSummary({entries:[records[1]],reviewed:true}).fixedEquity,-1000000);
  assert.equal(financeSummary({entries:[{...records[0],mortgageCents:null}],reviewed:false}).fixedComplete,false);
});
test('rendered estimate discloses unknown charges, exclusions, draft status, and nonfinal PAYG', async () => {
  const calculatorSource = readFileSync(new URL('../app/tax-calculator.tsx',import.meta.url),'utf8').replace('"react"',JSON.stringify(import.meta.resolve('react'))).replace('"../lib/tax-calculator"',JSON.stringify(new URL('../lib/tax-calculator.ts',import.meta.url).href));
  const calculatorCompiled = ts.transpileModule(calculatorSource,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText.replaceAll('"react/jsx-runtime"',JSON.stringify(import.meta.resolve('react/jsx-runtime')));
  const calculatorUrl = 'data:text/javascript;base64,' + Buffer.from(calculatorCompiled).toString('base64');
  const source = readFileSync(new URL('../app/annual-tax.tsx',import.meta.url),'utf8').replace('"react"',JSON.stringify(import.meta.resolve('react'))).replace('"../lib/annual-tax"',JSON.stringify(new URL('../lib/annual-tax.ts',import.meta.url).href)).replace('"./tax-calculator"',JSON.stringify(calculatorUrl));
  const compiled = ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText.replaceAll('"react/jsx-runtime"',JSON.stringify(import.meta.resolve('react/jsx-runtime')));
  const { TaxEstimate } = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'));
  const html = renderToStaticMarkup(createElement(TaxEstimate,{ person:'Taylor',medicare:'unknown',reviewed:false,invalid:'',calculation:estimateAnnualTax({...input(90000),medicare:'unknown',withheldCents:5000000}) }));
  assert.match(html,/草稿预览/); assert.match(html,/待确认 · 未包含/); assert.match(html,/不含 Medicare/); assert.match(html,/并非确定退款/); assert.match(html,/MLS/); assert.match(html,/HELP/); assert.match(html,/SAPTO/);
  const pending = renderToStaticMarkup(createElement(TaxEstimate,{person:'Morgan',medicare:'unknown',reviewed:false,invalid:'',calculation:estimateAnnualTax(blankTaxRecord('Morgan'))}));
  assert.doesNotMatch(pending,/\$0\.00/);
});
