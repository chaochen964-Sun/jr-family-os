import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { blankFinanceMonth, financeTrendPoint } from '../lib/monthly-finance.ts';

const source = readFileSync(new URL('../app/finance-insights.tsx', import.meta.url), 'utf8')
  .replace('"react"', JSON.stringify(import.meta.resolve('react')))
  .replace('"../lib/monthly-finance"', JSON.stringify(new URL('../lib/monthly-finance.ts', import.meta.url).href));
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX } }).outputText
  .replaceAll('"react/jsx-runtime"', JSON.stringify(import.meta.resolve('react/jsx-runtime')));
const { FinanceInsights } = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'));
const row = (key, reviewed, amount) => ({ ...blankFinanceMonth(key), version: 1, reviewed, savedAt: '2026-09-08T02:00:00Z', entries: [{ key: crypto.randomUUID(), name: '不要出现在汇总的账户名称', category: 'household_income', amountCents: amount, mortgageCents: null }] });
test('trend rendering shows an honest empty state and not fake AI or zero-month data', () => {
  const html = renderToStaticMarkup(createElement(FinanceInsights, { month: '2026-09', saved: null, previous: null, trends: [], dirty: false }));
  assert.match(html, /没有已核对月份/); assert.match(html, /网页内 AI 尚未接通/); assert.match(html, /自动规则分析/);
  assert.match(html, /未填写/); assert.doesNotMatch(html, /<circle|<svg/);
  assert.match(html, /button[^>]*disabled[^>]*>复制月报给 GPT 分析/);
});
test('trend rendering leaves gaps, shows zero as a valid point and hides draft amounts', () => {
  const jul = row('2026-07', true, 0), aug = row('2026-08', false, 999999), sep = row('2026-09', true, 2000);
  const html = renderToStaticMarkup(createElement(FinanceInsights, { month: '2026-09', saved: sep, previous: aug, trends: [jul, aug, sep].map(financeTrendPoint), dirty: true }));
  assert.equal((html.match(/<circle/g) || []).length, 2);
  // Only the zero reference line; no line is drawn across the draft August gap.
  assert.equal((html.match(/<line/g) || []).length, 1);
  assert.match(html, /\$0\.00/); assert.match(html, /\$20\.00/); assert.doesNotMatch(html, /9,999\.99|不要出现在/);
  assert.match(html, /未保存修改/); assert.match(html, /本月与上月均保存/);
});

test('comparison tables and analysis never display fixed-asset, pension or net-worth values', () => {
  const aug = row('2026-08', true, 0), sep = row('2026-09', true, 0);
  const assets = (value) => [{ key: crypto.randomUUID(), name: '房子', category: 'property', amountCents: value, mortgageCents: 0 }, { key: crypto.randomUUID(), name: 'Super', category: 'pension', amountCents: value * 2, mortgageCents: null }, { key: crypto.randomUUID(), name: '银行', category: 'savings', amountCents: 30000, mortgageCents: null }, { key: crypto.randomUUID(), name: '基金', category: 'investment', amountCents: 40000, mortgageCents: null }];
  aug.entries.push(...assets(8_000_000)); sep.entries.push(...assets(9_000_000));
  const html = renderToStaticMarkup(createElement(FinanceInsights, { month: '2026-09', saved: sep, previous: aug, trends: [aug, sep].map(financeTrendPoint), dirty: false }));
  assert.match(html, /可对比资产合计/); assert.match(html, /\$700\.00/); assert.match(html, /流动资金＋股票基金/);
  assert.doesNotMatch(html, /\$80,000\.00|\$90,000\.00|\$160,000\.00|\$180,000\.00|<th>资产减负债|所填资产减负债/);
});
