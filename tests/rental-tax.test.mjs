import test from 'node:test';
import assert from 'node:assert/strict';
import {blankRentalProperty, calculateRentalProperty, calculateRentalPortfolio, calculateQldLandTax} from '../lib/rental-tax.ts';
import {blankTaxCalculator, calculateTaxScenario} from '../lib/tax-calculator.ts';
const property = (rent='40000', share='50') => ({...blankRentalProperty(), rent, share});
const expense = (p,key,amount,percent='100',basis='property') => {p.expenses[key]={amount,percent,basis};return p;};
test('ownership, expense-specific private use and personal bills are apportioned once',()=>{
 const p=expense(expense(expense(property(),'interest','20000','80'),'council','2000'),'landTax','1300','100','personal');
 const r=calculateRentalProperty(p);
 assert.equal(r.income,2000000); assert.equal(r.deductions,1030000); assert.equal(r.net,970000);
 assert.equal(r.expenses.find(e=>e.key==='landTax').deduction,130000);
 assert.equal(calculateRentalProperty(expense(property(),'interest','10000','100','personal')).deductions,1000000);
 assert.equal(calculateRentalProperty(expense(property(),'repairs','1000','0')).deductions,0);
});
test('rental losses combine with wages and multiple properties without double counting legacy totals',()=>{
 const loss=expense(property('20000','100'),'interest','30000');
 const gain=property('10000','50');
 const s=calculateTaxScenario({...blankTaxCalculator(),mode:'rental',salary:'90000',rental:'999999',deductions:'999999',nonRentalDeductions:'1000',properties:[loss,gain]});
 assert.equal(s.portfolio.income,2500000); assert.equal(s.portfolio.deductions,3000000);
 assert.equal(s.taxableCents,8400000); assert.equal(s.result.subtotalCents,1766800);
 const total=calculateTaxScenario({...blankTaxCalculator(),mode:'total',taxable:'90000',properties:[{bad:true}]});
 assert.equal(total.result.subtotalCents,1958800);
 const old=calculateTaxScenario({...blankTaxCalculator(),mode:'parts',salary:'90000',nonRentalDeductions:'999999',properties:[loss]});
 assert.equal(old.result.subtotalCents,1958800);
});
test('empty, zero, losses, decimal ownership and invalid input stay distinct',()=>{
 assert.equal(calculateTaxScenario({...blankTaxCalculator(),mode:'rental',properties:[blankRentalProperty()]}),null);
 assert.equal(calculateRentalProperty(property('0')).entered,true);
 assert.equal(calculateRentalProperty(property('100.01','33.33')).income,3333);
 for(const share of ['', '0','-1','100.01','NaN','50.001']) assert.throws(()=>calculateRentalProperty(property('10',share)));
 for(const amount of ['abc','-1','1e4','100000000']) assert.throws(()=>calculateRentalProperty(property(amount)));
 assert.throws(()=>calculateRentalProperty(expense(property(),'interest','10','101')));
 assert.throws(()=>calculateRentalPortfolio(Array.from({length:21},blankRentalProperty)));
 assert.equal(calculateTaxScenario({...blankTaxCalculator(),mode:'rental',properties:[expense(property('0'),'interest','1000')]}).taxableCents,0);
});
test('QRO published examples and all individual tax thresholds',()=>{
 assert.equal(calculateQldLandTax(''),null);
 for(const [value,dollars] of [[0,0],[599999,0],[600000,500],[680000,1300],[1000000,4500],[3000000,37500],[5000000,62500],[6400000,87000],[10000000,150000],[11000000,172500]]) assert.equal(calculateQldLandTax(String(value)).cents,dollars*100,String(value));
 for(const value of ['-1','abc','1e6']) assert.throws(()=>calculateQldLandTax(value));
});
