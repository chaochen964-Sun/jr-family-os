import { TaxError } from "./annual-tax.ts";
import { parseFinanceAmount } from "./monthly-finance.ts";

export const rentalExpenseFields = [
  ["interest", "贷款利息（不含本金）"], ["landTax", "地税 Land tax"],
  ["council", "市政费 Council rates"], ["water", "水费"],
  ["insurance", "房屋／房东保险"], ["agent", "中介管理及招租费"],
  ["repairs", "维修保养（不含资本改善）"], ["strata", "物业费（可当年扣除部分）"],
  ["other", "其他已核对的出租费用"], ["depreciation", "折旧／资本工程年度扣除额"],
] as const;
export type RentalExpenseKey = typeof rentalExpenseFields[number][0];
export type RentalExpense = { amount: string; percent: string; basis: "property" | "personal" };
export type RentalProperty = { name: string; share: string; rent: string; expenses: Record<RentalExpenseKey, RentalExpense> };
export function blankRentalProperty(): RentalProperty {
  return { name: "", share: "100", rent: "", expenses: Object.fromEntries(rentalExpenseFields.map(([key]) => [key, { amount: "", percent: "100", basis: key === "landTax" ? "personal" : "property" }])) as RentalProperty["expenses"] };
}
export function rentalAmount(value: string): number | null {
  if (typeof value !== "string" || value.length > 40) throw new TaxError("请输入有效金额");
  const n = parseFinanceAmount(value);
  if (n !== null && n > 9_999_999_999) throw new TaxError("每项金额不能超过 99,999,999.99 澳元");
  return n;
}
function percentage(value: string) {
  if (typeof value !== "string" || !/^\d{1,3}(\.\d{1,2})?$/.test(value.trim())) throw new TaxError("比例请填 0 至 100，最多两位小数");
  const n = Math.round(Number(value) * 100);
  if (n > 10000) throw new TaxError("比例不能超过 100%");
  return n;
}
export function calculateRentalProperty(property: RentalProperty) {
  const share = percentage(property.share);
  if (share === 0) throw new TaxError("持有比例必须大于 0%");
  const rent = rentalAmount(property.rent);
  let entered = rent !== null;
  const expenses = rentalExpenseFields.map(([key, label]) => {
    const field = property.expenses[key], amount = rentalAmount(field.amount);
    const percent = percentage(field.percent);
    if (!["property", "personal"].includes(field.basis)) throw new TaxError("请选择费用金额口径");
    entered ||= amount !== null;
    // Integer cents and basis points. Round only the final attributable amount.
    const deduction = Math.round((amount ?? 0) * percent / 10000 * (field.basis === "property" ? share / 10000 : 1));
    return { key, label, deduction, needsReview: amount !== null && amount > 0 && (percent !== 10000 || key === "depreciation" || key === "repairs" || key === "other") };
  });
  const income = Math.round((rent ?? 0) * share / 10000);
  const deductions = expenses.reduce((sum, e) => sum + e.deduction, 0);
  return { entered, income, deductions, net: income - deductions, expenses };
}
export function calculateRentalPortfolio(properties: RentalProperty[]) {
  if (!Array.isArray(properties) || properties.length > 20) throw new TaxError("最多添加 20 套出租房");
  const rows = properties.map(calculateRentalProperty);
  return { rows, entered: rows.some(r => r.entered), income: rows.reduce((s, r) => s + r.income, 0), deductions: rows.reduce((s, r) => s + r.deductions, 0) };
}

// QRO individual (non-absentee, non-trustee) rates checked 11 September 2026.
// Input is the owner's aggregate Samplesland taxable land value AFTER exemptions.
// https://qro.qld.gov.au/land-tax/calculate/individual/
export function calculateQldLandTax(value: string) {
  const cents = rentalAmount(value);
  if (cents === null) return null;
  const dollars = cents / 100;
  const bands = [[10000000,150000,2.25],[5000000,62500,1.75],[3000000,37500,1.25],[1000000,4500,1.65],[600000,500,1]];
  const band = bands.find(([threshold]) => dollars >= threshold);
  if (!band) return { cents: 0, threshold: 600000, base: 0, rate: 0, excess: 0 };
  const [threshold, base, rate] = band, excess = dollars - threshold;
  return { cents: Math.round(base * 100 + excess * rate), threshold, base, rate, excess };
}
