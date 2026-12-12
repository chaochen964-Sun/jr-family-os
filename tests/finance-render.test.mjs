import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { blankFinanceMonth, financeTrendPoint, newFinanceMonth } from '../lib/monthly-finance.ts';

const source = readFileSync(new URL('../app/finance-insights.tsx', import.meta.url), 'utf8')
  .replace('"react"', JSON.stringify(import.meta.resolve('react')))
  .replace('import { AIReportPanel } from "./ai-report-panel";', 'const AIReportPanel = () => null;')
  .replace('"../lib/monthly-finance"', JSON.stringify(new URL('../lib/monthly-finance.ts', import.meta.url).href));
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX } }).outputText
  .replaceAll('"react/jsx-runtime"', JSON.stringify(import.meta.resolve('react/jsx-runtime')));
const { FinanceInsights } = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'));
// Exercise the second selectable metric without adding a test-only prop to production.
const assetCompiled = compiled.replace('useState("combined")', 'useState("comparableAssets")');
assert.notEqual(assetCompiled, compiled);
const { FinanceInsights: AssetInsights } = await import('data:text/javascript;base64,' + Buffer.from(assetCompiled).toString('base64'));
const row = (key, reviewed, amount) => ({ ...blankFinanceMonth(key), version: 1, reviewed, savedAt: '2026-09-08T02:00:00Z', entries: [{ key: crypto.randomUUID(), name: '不要出现在汇总的账户名称', category: 'household_income', amountCents: amount, mortgageCents: null }] });
test('mobile balance-date controls stack and constrain the native date field', () => {
  const css = readFileSync(new URL('../app/monthly-finance.css', import.meta.url), 'utf8');
  const editor = readFileSync(new URL('../app/monthly-finance.tsx', import.meta.url), 'utf8');
  const mobile = css.slice(css.indexOf('@media(max-width: 700px) {\n  .mf-heading'));
  assert.match(css, /\.mf-controls label \{[^}]*grid-template-columns: minmax\(0, 1fr\);[^}]*min-width: 0;[^}]*max-width: 100%;/);
  assert.match(css, /\.mf-controls input\[type=date\] \{ max-width: 100%; \}/);
  assert.match(mobile, /\.mf-controls \{ display: grid; grid-template-columns: minmax\(0, 1fr\); align-items: stretch; \}/);
  assert.match(mobile, /\.mf-controls > button \{ min-width: 0; width: 100%; white-space: normal; \}/);
  assert.match(editor, /余额截至日期<input required type="date"/);
});
test('monthly editor saves without a review checkbox and keeps accounting month separate from balance date', () => {
  const editor = readFileSync(new URL('../app/monthly-finance.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(editor, /<input\b[^>]*type="checkbox"|本月已核对|标记已核对|已保存为草稿/);
  assert.match(editor, /归属月份<input disabled=\{busy\} type="month" min="2000-01" max="2100-12"/);
  assert.match(editor, /余额截至日期<input required type="date" min="2000-01-01" max="2100-12-31"/);
  assert.match(editor, /余额日期可与归属月份不同，例如 11 月账使用 10 月 31 日余额。保存时间自动记录。/);
  assert.match(editor, /每个月单独保存。切换月份不会移动已有记录。/);
  assert.match(editor, /月账已保存/);
  assert.match(editor, /type="submit"[^>]*>\{busy \? "保存 \/ 读取中…" : "保存月账"\}/);
  assert.match(editor, /空白项保留为待补，不按 0 计算/);
  assert.match(editor, /comparison = dirty \? null : financeComparison\(saved, previous\)/);
  assert.match(editor, /dirty \? "保存月账后显示变化"/);
});
test('trend rendering shows an honest empty state and not fake AI or zero-month data', () => {
  const html = renderToStaticMarkup(createElement(FinanceInsights, { month: '2026-09', saved: null, previous: null, trends: [], dirty: false }));
  assert.match(html, /当前指标还没有可显示的月份/); assert.match(html, /也可以复制给 GPT/); assert.match(html, /自动规则分析/);
  assert.match(html, /未填写/); assert.doesNotMatch(html, /<circle|<svg/);
  assert.match(html, /button[^>]*disabled[^>]*>复制月报给 GPT 分析/);
});
test('trend rendering leaves gaps, shows zero as a valid point and hides incomplete amounts despite the legacy review flag', () => {
  const sep = row('2026-09', false, 0), oct = row('2026-10', true, 999999), nov = row('2026-11', false, 2000);
  oct.entries.push({ key: crypto.randomUUID(), name: '金额待补', category: 'household_expense', amountCents: null, mortgageCents: null });
  const html = renderToStaticMarkup(createElement(FinanceInsights, { month: '2026-11', saved: nov, previous: oct, trends: [sep, oct, nov].map(financeTrendPoint), dirty: true }));
  assert.equal((html.match(/<circle/g) || []).length, 2);
  // Only the zero reference line; no line is drawn across the incomplete October gap.
  assert.equal((html.match(/<line/g) || []).length, 1);
  assert.match(html, /\$0\.00/); assert.match(html, /\$20\.00/); assert.doesNotMatch(html, /9,999\.99|不要出现在/);
  assert.match(html, /已保存 · 待补/);
  assert.match(html, /未保存修改/); assert.match(html, /本月与上月均已保存/);
});

test('asset chart and comparison stay available when rental expenses are incomplete', () => {
  const sep = row('2026-09', false, 2000), oct = row('2026-10', false, 2000);
  for (const [data, cash] of [[sep, 90000], [oct, 100000]]) data.entries.push(
    { key: crypto.randomUUID(), name: '现金', category: 'cash', amountCents: cash, mortgageCents: null },
    { key: crypto.randomUUID(), name: '信用卡', category: 'credit', amountCents: 10000, mortgageCents: null },
    ...Array.from({ length: 4 }, (_, i) => ({ key: crypto.randomUUID(), name: `待补费用 ${i + 1}`, category: 'rental_expense', amountCents: null, mortgageCents: null })),
    { key: crypto.randomUUID(), name: '房产', category: 'property', amountCents: 10000000, mortgageCents: null },
  );
  const props = { month: '2026-10', saved: oct, previous: sep, trends: [sep, oct].map(financeTrendPoint), dirty: false };
  const assets = renderToStaticMarkup(createElement(AssetInsights, props));
  assert.equal((assets.match(/<circle/g) || []).length, 2);
  assert.equal((assets.match(/<line/g) || []).length, 2);
  assert.match(assets, /2026-10：\$900\.00/);
  assert.match(assets, /<th>可对比净资产<\/th><td>\$900\.00<\/td><td>\$800\.00<\/td><td>\+\$100\.00<\/td>/);
  assert.doesNotMatch(assets, /<th>短租结余<\/th><td>|<th>合计结余<\/th><td>|待补费用/);
  const flows = renderToStaticMarkup(createElement(FinanceInsights, props));
  assert.doesNotMatch(flows, /<circle/);
  assert.match(flows, /本月收支尚未填齐.*已保存的资产余额已填齐，可切换「可对比净资产」查看/);
  assert.match(flows, /<td>\$20\.00<\/td><td>—<\/td><td>—<\/td><td>\$900\.00<\/td>/);
});

test('cash-flow chart ignores missing asset balances and property loans', () => {
  const sep = row('2026-09', false, 1000), oct = row('2026-10', false, 2000);
  for (const data of [sep, oct]) data.entries.push(
    { key: crypto.randomUUID(), name: '储蓄', category: 'savings', amountCents: null, mortgageCents: null },
    { key: crypto.randomUUID(), name: '房产', category: 'property', amountCents: 10000000, mortgageCents: null },
  );
  const props = { month: '2026-10', saved: oct, previous: sep, trends: [sep, oct].map(financeTrendPoint), dirty: false };
  const flows = renderToStaticMarkup(createElement(FinanceInsights, props));
  assert.equal((flows.match(/<circle/g) || []).length, 2); assert.equal((flows.match(/<line/g) || []).length, 2);
  assert.match(flows, /<th>合计结余<\/th><td>\$20\.00<\/td><td>\$10\.00<\/td><td>\+\$10\.00<\/td>/);
  assert.doesNotMatch(flows, /<th>可对比净资产<\/th><td>/);
  assert.doesNotMatch(renderToStaticMarkup(createElement(AssetInsights, props)), /<circle/);
});

test('asset chart keeps explicit zero, leaves relevant gaps and never fabricates empty asset groups', () => {
  const data = ['2026-09', '2026-10', '2026-11'].map((key, i) => ({ ...row(key, false, 0), entries: [{ key: crypto.randomUUID(), name: '现金', category: 'cash', amountCents: i === 1 ? null : i * 1000, mortgageCents: null }] }));
  const html = renderToStaticMarkup(createElement(AssetInsights, { month: '2026-11', saved: data[2], previous: data[1], trends: data.map(financeTrendPoint), dirty: false }));
  assert.equal((html.match(/<circle/g) || []).length, 2); assert.equal((html.match(/<line/g) || []).length, 1);
  assert.match(html, /2026-09：\$0\.00/); assert.match(html, /2026-11：\$20\.00/);
  for (const entries of [[], [{ key: crypto.randomUUID(), name: '房产', category: 'property', amountCents: 10000000, mortgageCents: 0 }]]) {
    const saved = { ...row('2026-10', false, 0), entries };
    const props = { month: saved.month, saved, previous: null, trends: [financeTrendPoint(saved)], dirty: false };
    assert.doesNotMatch(renderToStaticMarkup(createElement(AssetInsights, props)), /<circle/);
    assert.doesNotMatch(renderToStaticMarkup(createElement(FinanceInsights, props)), /<circle/);
  }
});

test('complete saved months are comparable without manual review and disclose their scope', () => {
  const sep = row('2026-09', false, 1000), oct = row('2026-10', false, 2000);
  const html = renderToStaticMarkup(createElement(FinanceInsights, { month: '2026-10', saved: oct, previous: sep, trends: [sep, oct].map(financeTrendPoint), dirty: false }));
  assert.equal((html.match(/<circle/g) || []).length, 2);
  assert.equal((html.match(/<line/g) || []).length, 2);
  assert.match(html, /2026-10 与 2026-09 的变化 · 仅两月均填齐的指标/);
  assert.match(html, /<th>家庭收入<\/th><td>\$20\.00<\/td><td>\$10\.00<\/td><td>\+\$10\.00<\/td>/);
  assert.match(html, /填写完整不代表没有遗漏项目/);
  assert.match(html, /<td>已保存<\/td>/);
  assert.doesNotMatch(html, /草稿|已核对|checkbox|不要出现在/);
});

test('comparison tables and analysis never display fixed-asset, pension or net-worth values', () => {
  const aug = row('2026-09', true, 0), sep = row('2026-10', true, 0);
  const assets = (value) => [{ key: crypto.randomUUID(), name: '房子', category: 'property', amountCents: value, mortgageCents: 0 }, { key: crypto.randomUUID(), name: 'Super', category: 'pension', amountCents: value * 2, mortgageCents: null }, { key: crypto.randomUUID(), name: '银行', category: 'savings', amountCents: 30000, mortgageCents: null }, { key: crypto.randomUUID(), name: '基金', category: 'investment', amountCents: 40000, mortgageCents: null }];
  aug.entries.push(...assets(8_000_000)); sep.entries.push(...assets(9_000_000));
  const html = renderToStaticMarkup(createElement(FinanceInsights, { month: '2026-10', saved: sep, previous: aug, trends: [aug, sep].map(financeTrendPoint), dirty: false }));
  assert.match(html, /可对比净资产/); assert.match(html, /\$700\.00/); assert.match(html, /流动资金＋股票基金－信用卡欠款/);
  assert.doesNotMatch(html, /\$80,000\.00|\$90,000\.00|\$160,000\.00|\$180,000\.00|<th>资产减负债|所填资产减负债/);
});

test('rendered comparisons and observations disclose credit debt and its net effect', () => {
  const aug = row('2026-09', true, 0), sep = row('2026-10', true, 0);
  for (const [data, debt] of [[aug, 10000], [sep, 30000]]) data.entries.push(
    { key: crypto.randomUUID(), name: '现金', category: 'cash', amountCents: 20000, mortgageCents: null },
    { key: crypto.randomUUID(), name: '信用卡', category: 'credit', amountCents: debt, mortgageCents: null },
  );
  const html = renderToStaticMarkup(createElement(FinanceInsights, { month: '2026-10', saved: sep, previous: aug, trends: [aug, sep].map(financeTrendPoint), dirty: false }));
  assert.match(html, /信用卡欠款（扣减项）/);
  assert.match(html, /<th>可对比净资产<\/th><td>-\$100\.00<\/td><td>\$100\.00<\/td><td>-\$200\.00<\/td>/);
  assert.match(html, /信用卡欠款增加 \$200\.00/);
  assert.doesNotMatch(html, /不扣负债|不称净资产/);
});

test('September baseline excludes even complete August and centers its single point', () => {
  const aug = row('2026-08', true, 999999), sep = row('2026-09', true, 2000);
  const html = renderToStaticMarkup(createElement(FinanceInsights, { month: '2026-09', saved: sep, previous: aug, trends: [aug, sep].map(financeTrendPoint), dirty: false }));
  assert.equal((html.match(/<circle/g) || []).length, 1);
  assert.match(html, /cx="399"/);
  assert.match(html, /正式趋势从 2026-09 开始/);
  assert.doesNotMatch(html, /<th>2026-08|9,999\.99|金额变化/);
});

test('common-name picker deduplicates saved names, keeps private names dynamic and offers no amounts', async () => {
  const editor = readFileSync(new URL('../app/monthly-finance.tsx', import.meta.url), 'utf8')
    .replace('"react"', JSON.stringify(import.meta.resolve('react')))
    .replace('"../lib/monthly-finance"', JSON.stringify(new URL('../lib/monthly-finance.ts', import.meta.url).href))
    .replace('import { FinanceInsights } from "./finance-insights";', 'const FinanceInsights = () => null;');
  const js = ts.transpileModule(editor, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX } }).outputText
    .replaceAll('"react/jsx-runtime"', JSON.stringify(import.meta.resolve('react/jsx-runtime')));
  const { financeQuickNames, financeEditTime } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
  const defaultRentalNames = financeQuickNames('rental_expense', [], []);
  for (const name of ['电费（月付）', '电费（季付）', '保险（月付）', '保险（年付）', 'Council（季付）']) assert.ok(defaultRentalNames.includes(name));
  assert.ok(!defaultRentalNames.includes('物业'));
  assert.equal(financeEditTime('2026-09-30T14:12:11Z'), '2026/10/01 00:12');
  assert.equal(financeEditTime('2026-09-30T14:12:11Z', true), '2026/10/01 00:12:11');
  assert.equal(financeEditTime(null), '时间未知');
  assert.equal(financeEditTime('invalid'), '时间未知');
  assert.match(editor, /Last Edit：\{saved \? financeEditTime\(saved.savedAt\) : "尚未保存"\}/);
  assert.doesNotMatch(editor, /第 \$\{(?:saved\.version|version|r\.version)\} 版/);
  const source = {...row('2026-09', true, 987654), entries:[{key:crypto.randomUUID(),category:'household_expense', name:' 已有名字 '},{key:crypto.randomUUID(),category:'household_expense', name:' 我的季付项目 '},{key:crypto.randomUUID(),category:'rental_expense', name:'另一账本'}]};
  const names = financeQuickNames('household_expense', [{key:crypto.randomUUID(),category:'household_expense',name:'已有名字'}], [source,source,null]);
  assert.equal(names.filter(n => n === '我的季付项目').length, 1);
  assert.ok(names.includes('AI 工具与额度'));
  assert.ok(!names.includes('已有名字') && !names.includes('另一账本'));
  assert.ok(names.every(n => typeof n === 'string'));
  assert.doesNotMatch(editor, /Taylor 工资|FS 贷款 monthly|amount: name/);
  const moved = [{ ...source.entries[1], category: 'rental_expense', amount: '', mortgage: '' }];
  assert.ok(!financeQuickNames('household_expense', moved, [source]).includes('我的季付项目'));
  const september = {...row('2026-09', true, 0), entries:['Residence 保险 monthly','网 monthly'].map(name => ({key:crypto.randomUUID(),category:'rental_expense',name,amountCents:0,mortgageCents:null}))};
  const october = newFinanceMonth(september, '2026-10');
  const correctedSource = newFinanceMonth(september, '2026-10');
  const rentalNames = financeQuickNames('rental_expense', october.entries, [null, correctedSource]);
  assert.ok(!rentalNames.includes('Residence 保险 monthly') && !rentalNames.includes('网 monthly'));
  const blankDraftNames = financeQuickNames('rental_expense', [], [correctedSource]);
  assert.ok(!blankDraftNames.includes('Residence 保险 monthly') && !blankDraftNames.includes('网 monthly'));
  assert.ok(blankDraftNames.includes('短租网络（月付，不含 Residence A）'));
  assert.ok(financeQuickNames('household_expense', [], [correctedSource]).includes('Residence 保险 monthly'));
  assert.ok(!financeQuickNames('household_expense', october.entries, [correctedSource]).includes('Residence A 网络（月付）'));
  assert.match(editor, /quickSource = carrySource \? newFinanceMonth\(carrySource, month\) : null/);
  assert.match(editor, /financeQuickNames\(group.category, draft.entries, \[saved, quickSource\]\)/);
});
