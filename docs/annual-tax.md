# Annual tax estimate — FY 2025–26

Reviewed 2026-09-09. This feature records manual annual inputs for Alex, Taylor and Morgan independently. It does not import monthly ledger data or send records to an AI, accountant or ATO. Only the configured Site owner can access `/api/tax`; normalized D1 records have atomic version checks and immutable revisions. No TFNs are requested.

## Scope

Full-year Australian adult tax residents, ordinary income rates, LITO, optional ordinary-individual Medicare levy baseline or user-confirmed full exemption. Unknown or unsupported residency prevents estimates. Blank salary/added item amounts prevent numeric estimates; zero is explicit. Gross salary and RFBA are informational, never added to taxable income. The salary field is taxable **employment** income, not the final whole-return taxable income. Trust inputs are assessed distributions, not cash received. Deductions must be eligible personal shares; eligibility is not determined by this calculator.

Rates: 0 through $18,200; 16% to $45,000; 30% to $135,000; 37% to $190,000; 45% thereafter. LITO up to $700, tapering at 5% after $37,500, then 1.5% after $45,000, exhausted at $66,667, capped to income tax. Medicare ordinary individual threshold $28,011, phase-in 10% of excess through $35,013, then 2%. Do not use the next financial year's 15% first bracket or prior-year Medicare thresholds. Dollar rounding makes this an estimate, not an assessment.

Sources:

- [Income Tax Rates Act, Schedule 7](https://www.legislation.gov.au/C2004A03348/2026-07-01/2026-07-01/text/original/epub/OEBPS/document_1/document_1.html)
- [ITAA 1997, sections 61-110 and 61-115](https://www.legislation.gov.au/C2004A05138/2025-01-01/2025-01-01/text/original/epub/OEBPS/document_2/document_2.html)
- [Medicare Levy Act, sections 3/6/7/8](https://www.legislation.gov.au/C2004A03351/2026-07-01/2026-07-01/text/original/epub/OEBPS/document_1/document_1.html)
- [Act 58 of 2026, Schedule 5, item 14 applies amendments to 2025–26](https://www.legislation.gov.au/C2026A00058/asmade/2026-06-30/text/original/epub/OEBPS/document_1/document_1.html)
- [ATO employer FBT guide, salary sacrifice and RFBA](https://www.ato.gov.au/law/view/document?DocID=SAV%2FFBTGEMP%2F00002&PiT=99991231235958)

## Not included

MLS, HELP/HECS or other study loan repayments, SAPTO, small-business tax offset, franking/foreign tax credits, special-rate income, Medicare family reduction/SAPTO higher threshold/partial-year exemptions. These are displayed as excluded, never inferred to be zero. RFBA can affect MLS/HELP. Private hospital insurance does not itself exempt basic Medicare. Morgan is not automatically part of Alex/Taylor's Medicare family tax unit. PAYG difference is a **subtotal difference**, never promised as a final tax bill/refund. Unsupported situations may store records but need a registered tax agent.

## Fixed assets

`fixedEquity = property value + vehicle value - mortgage balances - vehicle loan balances`. The fixed-asset card shows this net figure only once amounts/loans are complete. `assetGroups.fixed` remains gross to preserve full asset/liability accounting. Full net worth still subtracts all liabilities exactly once. Monthly comparison continues to use liquid funds plus investments only, excluding fixed assets and pensions and not subtracting debt. Existing inputs are not rewritten.

## Temporary formula calculator

The calculator below annual records is independent React state, not durable records: no API reads/writes or browser storage. Refreshing or leaving the finance page clears it. Switching people or the monthly/tax tabs does not affect it while the finance workspace remains mounted. Reset clears only hypothetical inputs.

Direct mode accepts the final annual taxable income after deductions. Component mode adds taxable employment, assessed Trust distribution, gross rental share and other assessable income, then subtracts eligible deductions. It never adds the inactive mode's values. Component blanks explicitly mean zero for hypothetical calculations; completely blank forms still show an empty state. Validation hides stale results. Both modes assume an ordinary full-year adult resident and share `calculateResidentTax2025` with annual records; no second set of tax rates. Per-band amounts/tax, LITO cap, Medicare formula and final subtotal are shown, with exclusions visible. No estimate is labelled actual take-home, final refund, or final tax bill.
