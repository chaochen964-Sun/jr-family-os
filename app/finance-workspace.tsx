"use client";
import { useState, type ReactNode } from "react";
import { MonthlyFinance } from "./monthly-finance";
import { AnnualTax } from "./annual-tax";
import { InvestmentTrades } from "./investment-trades";

export function FinanceWorkspace({ children, onAIBusy, onAIDirty }: { children: ReactNode; onAIBusy?: (busy: boolean) => void; onAIDirty?: (dirty: boolean) => void }) {
  const [area,setArea] = useState("monthly"), [taxOpened,setTaxOpened] = useState(false), [tradesOpened,setTradesOpened] = useState(false);
  return <div className="jr-finance">
    <nav className="mf-tabs" aria-label="财务功能"><button type="button" className={area === "monthly" ? "selected" : ""} aria-pressed={area === "monthly"} onClick={() => setArea("monthly")}>月账与资产</button><button type="button" className={area === "tax" ? "selected" : ""} aria-pressed={area === "tax"} onClick={() => { setTaxOpened(true); setArea("tax"); }}>年度税务 · 2025–26</button><button type="button" className={area === "trades" ? "selected" : ""} aria-pressed={area === "trades"} onClick={() => { setTradesOpened(true); setArea("trades"); }}>股票与 ETF</button></nav>
    <div hidden={area !== "monthly"}><MonthlyFinance onAIBusy={onAIBusy} onAIDirty={onAIDirty}>{children}</MonthlyFinance></div>
    {taxOpened && <div hidden={area !== "tax"}><AnnualTax /></div>}
    {tradesOpened && <div hidden={area !== "trades"}><InvestmentTrades /></div>}
  </div>;
}
