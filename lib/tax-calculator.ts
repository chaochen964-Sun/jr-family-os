import { calculateRentalPortfolio, type RentalProperty } from "./rental-tax.ts";
export { blankRentalProperty, rentalExpenseFields, calculateRentalProperty, calculateQldLandTax } from "./rental-tax.ts";
export type { RentalProperty, RentalExpenseKey } from "./rental-tax.ts";
import { calculateResidentTax2025, TaxError, type TaxRecord } from "./annual-tax.ts";
import { parseFinanceAmount } from "./monthly-finance.ts";

export type TaxCalculatorInput = {
  mode: "total" | "parts" | "rental"; properties?: RentalProperty[]; nonRentalDeductions?: string; taxable: string; salary: string; trust: string;
  rental: string; other: string; deductions: string; medicare: TaxRecord["medicare"];
};
export function blankTaxCalculator(): TaxCalculatorInput {
  return { mode: "total", taxable: "", salary: "", trust: "", rental: "", other: "", deductions: "", medicare: "ordinary" };
}
export function calculateTaxScenario(input: TaxCalculatorInput) {
  if (!["total", "parts", "rental"].includes(input.mode)) throw new TaxError("请选择有效的试算方式");
  const read = (value: string) => {
    if (typeof value !== "string" || value.length > 40) throw new TaxError("请输入有效的试算金额");
    const amount = parseFinanceAmount(value);
    if (amount !== null && amount > 9_999_999_999) throw new TaxError("每项试算金额不超过 99,999,999.99 澳元");
    return amount;
  };
  let income: number, deductions = 0;
  const portfolio = input.mode === "rental" ? calculateRentalPortfolio(input.properties ?? []) : null;
  if (input.mode === "total") {
    const amount = read(input.taxable);
    if (amount === null) return null;
    income = amount;
  } else {
    const parts = [input.salary,input.trust,...(input.mode === "rental" ? [] : [input.rental]),input.other].map(read), deduction = read(input.mode === "rental" ? input.nonRentalDeductions ?? "" : input.deductions);
    if (parts.every(v => v === null) && deduction === null && !portfolio?.entered) return null;
    income = parts.reduce<number>((sum,v) => sum + (v ?? 0),0) + (portfolio?.income ?? 0);
    deductions = (deduction ?? 0) + (portfolio?.deductions ?? 0);
  }
  const taxableCents = Math.max(0,income - deductions);
  return { income, deductions, taxableCents, portfolio, result: calculateResidentTax2025(taxableCents,input.medicare) };
}

const dollars = (cents: number) => new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(cents / 100);
export function calculatorFormulaLines(scenario: NonNullable<ReturnType<typeof calculateTaxScenario>>, medicare: TaxRecord["medicare"]) {
  const r = scenario.result, x = dollars(r.taxable * 100);
  const lito = r.taxable <= 37500 ? "$700.00" : r.taxable <= 45000 ? `$700.00 − (${x} − $37,500.00) × 5%` : r.taxable < 66667 ? `max(0, $325.00 − (${x} − $45,000.00) × 1.5%)` : "$0.00（收入已达到抵免退出区间）";
  const levy = medicare === "unknown" ? "待确认，未计入小计" : medicare === "exempt" ? "$0.00（按全年完全豁免假设）" : r.taxable <= 28011 ? "$0.00（不超过 $28,011）" : r.taxable <= 35013 ? `(${x} − $28,011.00) × 10% = ${dollars(r.medicareCents!)}` : `${x} × 2% = ${dollars(r.medicareCents!)}`;
  return {
    lito: `${lito} = ${dollars(r.availableLitoCents)}`,
    usedLito: `min(所得税 ${dollars(r.baseCents)}, 可用抵免 ${dollars(r.availableLitoCents)}) = ${dollars(r.litoCents)}`,
    levy,
    total: `${dollars(r.baseCents)} − ${dollars(r.litoCents)}${r.medicareCents === null ? "（Medicare 未计）" : ` ＋ ${dollars(r.medicareCents)}`} = ${dollars(r.subtotalCents)}`,
  };
}
