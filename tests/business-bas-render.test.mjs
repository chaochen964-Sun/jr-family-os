import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const source = readFileSync(new URL('../app/business-bas-archive.tsx', import.meta.url), 'utf8').replace('"react"', JSON.stringify(import.meta.resolve('react')));
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX } }).outputText.replaceAll('"react/jsx-runtime"', JSON.stringify(import.meta.resolve('react/jsx-runtime')));
const { BasArchiveContent } = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'));

test('BAS shows each store separately and only opens trusted Gmail links', () => {
  const html = renderToStaticMarkup(createElement(BasArchiveContent, { note: {
    title: '店铺 BAS 签署记录｜2026 年 7–9 月',
    body: ['期间：2026-07-01 至 2026-09-30', '测试店铺 A\n文件：a.pdf\n已签\n签署完成邮件：https://mail.google.com/mail/u/?authuser=owner%40example.com#all/abcd', '测试店铺 B\n文件：b.pdf\n已签\n签署完成邮件：https://mail.google.com.evil.example/'].join('\n\n')
  }}));
  assert.match(html, /<h4>测试店铺 A<\/h4>.*<h4>测试店铺 B<\/h4>/);
  assert.equal((html.match(/<a /g) || []).length, 1);
  assert.match(html, /href="https:\/\/mail\.google\.com\/mail\/u\//);
  assert.match(html, /rel="noopener noreferrer"/);
});
