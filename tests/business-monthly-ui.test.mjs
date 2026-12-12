import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const file = path => readFileSync(new URL(path, import.meta.url), 'utf8');
test('client fetches private records and supplies responsive, accessible read-only states', () => {
  const source = file('../app/business-monthly-reports.tsx');
  assert.doesNotMatch(source, /business-monthly-reports\.server/);
  assert.match(source, /cache: "no-store"/);
  assert.match(source, /controller\.abort\(\)/);
  assert.match(source, /role="alert"/);
  assert.match(source, /role="status"/);
  assert.match(source, /重新读取月度汇总/);
  const css = file('../app/business-monthly-reports.css');
  assert.match(css, /max-width: 720px/);
  assert.match(css, /repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(css, /font-variant-numeric: tabular-nums/);
  assert.match(css, /focus-visible/);
  const dashboard = file('../app/dashboard.tsx');
  assert.match(dashboard, /<BusinessMonthlyReports \/>/);
  assert.match(dashboard, /<CompanyAnnualReports \/>/);
  assert.doesNotMatch(dashboard, /当周净利润|17–21 Aug 利润仅/);
});

