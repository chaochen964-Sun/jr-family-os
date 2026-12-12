import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const source = readFileSync(new URL('../app/ai-report-panel.tsx', import.meta.url), 'utf8').replace('"react"', JSON.stringify(import.meta.resolve('react')));
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX } }).outputText.replaceAll('"react/jsx-runtime"', JSON.stringify(import.meta.resolve('react/jsx-runtime')));
const { AIReportPanel } = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'));
test('chief exposes a deliberate AI preview without changing other reports or triggering requests on render', () => {
  const html = renderToStaticMarkup(createElement(AIReportPanel, { scope: { kind: 'chief', day: '2026-11-03' } }));
  assert.match(html, /AI 今日简报/); assert.match(html, /手动任务及今起七天的日程、房态/); assert.doesNotMatch(html, /US\$20|API 预算/);
  assert.match(html, /检查本期资料/); assert.doesNotMatch(html, /月账 AI 分析|AI 整理本期周报|生成周报|保存分析/);
  const finance = renderToStaticMarkup(createElement(AIReportPanel, { scope: { kind: 'finance', month: '2026-10', version: 1 } }));
  assert.match(finance, /月账 AI 分析/); assert.doesNotMatch(finance, /US\$20|API 预算/);
});
