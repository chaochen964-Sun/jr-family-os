export type BusinessMonthlyAmount = {
  label: string;
  amount: string | null;
  note?: string;
};

export type BusinessMonthlyReport = {
  id: string;
  kind: "business_book_month_summary";
  version: number;
  businessId: "store_a" | "store_b";
  businessName: string;
  legalEntity: string;
  bookMonth: string;
  periodStart: string;
  periodEnd: string;
  currency: "AUD";
  verifiedOn: string;
  weekCount: number;
  completeWeekCount: number;
  status: "complete_as_recorded" | "incomplete";
  totals: {
    revenue: string | null;
    payments: string | null;
    employmentPayments: string | null;
    surplus: string | null;
  };
  notes: string[];
  missingItems: string[];
  knownSubtotals: BusinessMonthlyAmount[];
  components: BusinessMonthlyAmount[];
  source: {
    filename: string;
    sheet: string;
    sha256: string;
    sourceCells: { period: string; ranges: Record<string, string | string[]> }[];
  };
};
