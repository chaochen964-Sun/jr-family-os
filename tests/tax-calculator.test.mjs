import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { blankTaxCalculator, calculateTaxScenario, calculatorFormulaLines } from '../lib/tax-calculator.ts';
import { blankTaxRecord, calculateResidentTax2025, estimateAnnualTax } from '../lib/annual-tax.ts';

const scenario = (taxable,patch={}) => calculateTaxScenario({ ...blankTaxCalculator(),taxable:String(taxable),...patch });
test('blank and zero remain distinct; invalid entries never become stale/zero estimates', () => {
  assert.equal(calculateTaxScenario(blankTaxCalculator()),null);
  assert.equal(scenario(0).result.subtotalCents,0);
  assert.equal(scenario('1,000.99').result.taxable,1000);
  for (const taxable of ['-1','-0.1','abc','1e5','Infinity','1.001','100000000','1,23']) assert.throws(() => scenario(taxable));
  assert.throws(() => scenario(10,{medicare:'bad'}));
  assert.throws(() => calculateResidentTax2025(-100,'ordinary'));
});
test('known tax outputs, LITO cap and actual marginal band match annual saved-record calculations', () => {
  for (const [income,total] of [[0,0],[22575,0],[22576,.16],[30000,1386.9],[45000,4863],[50000,6538],[90000,19588],[100000,22788],[200000,60138]]) {
    const quick = scenario(income).result;
    assert.equal(quick.subtotalCents,Math.round(total*100),String(income));
    const annual = estimateAnnualTax({...blankTaxRecord('Taylor'),residency:'resident',medicare:'ordinary',salaryCents:income*100});
    for (const key of ['baseCents','litoCents','medicareCents','subtotalCents','marginalRate']) assert.equal(annual[key],quick[key],key);
    assert.equal(quick.bands.reduce((sum,b) => sum+b.taxCents,0),quick.baseCents);
    assert.equal(quick.bands.reduce((sum,b) => sum+b.amountCents,0),income*100);
  }
  assert.equal(scenario(45000).result.marginalRate,16); assert.equal(scenario(45001).result.marginalRate,30);
  assert.equal(scenario(100000).result.subtotalCents-scenario(90000).result.subtotalCents,320000);
});
test('income mode isolation prevents double-counting and ignores inactive fields', () => {
  const input={...blankTaxCalculator(),mode:'parts',taxable:'999999',salary:'70000',trust:'10000',rental:'20000',other:'2000',deductions:'12000'};
  const s=calculateTaxScenario(input); assert.equal(s.income,10200000); assert.equal(s.deductions,1200000); assert.equal(s.result.taxable,90000); assert.equal(s.result.subtotalCents,1958800);
  const total=calculateTaxScenario({...input,mode:'total',taxable:'90000',salary:'invalid inactive value'});
  assert.equal(total.result.subtotalCents,s.result.subtotalCents); assert.equal(total.deductions,0);
  assert.equal(calculateTaxScenario({...blankTaxCalculator(),mode:'parts'}),null);
  assert.equal(calculateTaxScenario({...blankTaxCalculator(),mode:'parts',trust:'10000'}).income,1000000);
  assert.equal(calculateTaxScenario({...blankTaxCalculator(),mode:'parts',deductions:'100'}).result.taxable,0);
  assert.throws(() => calculateTaxScenario({...input,salary:'-1'}));
});
test('formula strings reflect Medicare phase-in, full levy, unknown and exempt assumptions', () => {
  for (const [income,levy] of [[28011,0],[28012,.1],[35013,700.2],[35014,700.28]]) assert.equal(scenario(income).result.medicareCents,Math.round(levy*100));
  assert.match(calculatorFormulaLines(scenario(30000),'ordinary').levy,/10%.*\$198\.90/);
  assert.match(calculatorFormulaLines(scenario(90000),'ordinary').levy,/2%.*\$1,800\.00/);
  assert.match(calculatorFormulaLines(scenario(50000),'ordinary').lito,/1\.5%.*\$250\.00/);
  assert.match(calculatorFormulaLines(scenario(19000),'ordinary').usedLito,/min.*\$128\.00/);
  const unknown=scenario(90000,{medicare:'unknown'}); assert.equal(unknown.result.medicareCents,null); assert.match(calculatorFormulaLines(unknown,'unknown').total,/Medicare 未计/);
  const exempt=scenario(90000,{medicare:'exempt'}); assert.equal(exempt.result.medicareCents,0); assert.match(calculatorFormulaLines(exempt,'exempt').levy,/全年完全豁免假设/);
});

const source=readFileSync(new URL('../app/tax-calculator.tsx',import.meta.url),'utf8').replace('"react"',JSON.stringify(import.meta.resolve('react'))).replace('"../lib/tax-calculator"',JSON.stringify(new URL('../lib/tax-calculator.ts',import.meta.url).href));
const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText.replaceAll('"react/jsx-runtime"',JSON.stringify(import.meta.resolve('react/jsx-runtime')));
const {TaxCalculator,TaxCalculatorResult,RentalPropertyResult,QldLandTax}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
const render=(input) => renderToStaticMarkup(createElement(TaxCalculatorResult,{input:{...blankTaxCalculator(),...input}}));
test('calculator renders formulas with visible scope, hypothetical state, exclusions and reset', () => {
  const html=renderToStaticMarkup(createElement(TaxCalculator));
  assert.match(html,/快速税务计算器/); assert.match(html,/清空试算/); assert.match(html,/不读取或修改/); assert.match(html,/全年澳洲成年税务居民/); assert.match(html,/MLS/); assert.match(html,/HELP/); assert.match(html,/SAPTO/);
  assert.doesNotMatch(html,/type="submit"|保存试算/);
  assert.match(render({taxable:'90000'}),/\$19,588\.00/);
  assert.match(render({taxable:'90000'}),/计算过程/); assert.match(render({taxable:'90000'}),/\$45,000\.00 × 30% = \$13,500\.00/);
  assert.match(render({taxable:'90000',medicare:'unknown'}),/不含 Medicare/);
});
test('empty/invalid input has no stale totals; numeric zero is displayed', () => {
  assert.doesNotMatch(render({}),/\$0\.00/); assert.match(render({taxable:'0'}),/\$0\.00/);
  const bad=render({taxable:'abc'}); assert.match(bad,/role="alert"/); assert.doesNotMatch(bad,/\$19,588|基础税额估算 · 全年/);
});
test('temporary calculations have no record writes, reads or browser storage', () => {
  const helper=readFileSync(new URL('../lib/tax-calculator.ts',import.meta.url),'utf8');
  assert.doesNotMatch(source+helper,/\bfetch\s*\(|\/api\/|saveTaxRecord|getTaxRecord|sessionStorage|localStorage/);
  assert.match(source,/setInput\(blankTaxCalculator\(\)\)/);
  const input={...blankTaxCalculator(),taxable:'90000'}, before=JSON.stringify(input); calculateTaxScenario(input); assert.equal(JSON.stringify(input),before);
  assert.equal(blankTaxCalculator().taxable,'');
  const annual=readFileSync(new URL('../app/annual-tax.tsx',import.meta.url),'utf8');
  assert.ok(annual.indexOf('<TaxCalculator />')>annual.indexOf('<TaxEditor person={p} />'));
});


test('rental worksheet and land tax display their scope and never show stale invalid results', async () => {
 const {blankRentalProperty}=await import('../lib/rental-tax.ts');
 const html=renderToStaticMarkup(createElement(TaxCalculator));
 assert.match(html,/工资＋出租房明细/); assert.match(html,/添加出租房/); assert.match(html,/本人金额（不再乘产权）/); assert.match(html,/不含下方出租房费用/);
 const p={...blankRentalProperty(),rent:'40000',share:'50'};
 assert.match(renderToStaticMarkup(createElement(RentalPropertyResult,{property:p})),/\$20,000.00/);
 const land=(value,eligible=true)=>renderToStaticMarkup(createElement(QldLandTax,{value,eligible,onChange:()=>{},onEligible:()=>{}}));
 assert.match(land('680000'),/预计地税 \$1,300.00/);
 assert.doesNotMatch(land('680000',false),/预计地税/);
 assert.match(land('bad'),/role="alert"/); assert.doesNotMatch(land('bad'),/预计地税/);
 assert.match(land('680000'),/不自动计入/);
 assert.match(render({mode:'rental',properties:[p]}),/出租房汇总 · 本人份额/);
});
