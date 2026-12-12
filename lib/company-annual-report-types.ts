export type ReportAmount = { label: string; amount: number; pages: number[]; note?: string };

export type CompanyAnnualReport = {
  id: string;
  kind: "company_annual_report" | "trust_annual_report";
  version: number;
  title: string;
  company: { name: string; abn: string; business: string; mappingEvidence: string[] };
  period: { start: string; end: string; commencedThisYear: boolean };
  currency: "AUD";
  receivedOn: string;
  source: { filename: string; pageCount: number };
  confirmation: { date: string; by: string; numericNote: string };
  status: { review: string; signature: string; lodgement: string; pages: number[] };
  accountingResult: number;
  taxResult: number;
  cashAndBank: number;
  keyFigures: ReportAmount[];
  taxNote: string;
  profitAndLoss: ReportAmount[];
  balanceSheet: ReportAmount[];
  tax: { payable: number | null; refund: number | null; lossCarriedForward: number | null; reconciliation: string; pages: number[] };
  supplementarySections?: { title: string; note: string; rows: ReportAmount[] }[];
  invoice: { number: string; issuedOn: string; dueOn: string; total: number; gst: number; paymentStatus: string; pages: number[] };
  reviewItems: { text: string; status: "pending" | "resolved"; pages: number[] }[];
};
