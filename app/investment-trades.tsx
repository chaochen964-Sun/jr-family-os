"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { assetTypes, blankTradeDraft, cashEffect, expectedAmountCents, formatMoney, formatPrice, formatQuantity, fromTradeDraft, maxPdfBytes, parseMoney, parsePrice, parseQuantity, priceMismatch, summarizeTrades, toTradeDraft, tradeCurrencies, type AssetType, type InvestmentAccount, type Trade, type TradeCurrency, type TradeDraft, type TradeFile } from "../lib/investment-trades";

const sideLabel = { buy: "买入", sell: "卖出" } as const;
const assetLabel: Record<AssetType, string> = { stock: "股票", etf: "ETF" };
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Brisbane", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const size = (bytes: number) => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
const fileUrl = (id: string, download = false) => `/api/investments/files?id=${encodeURIComponent(id)}${download ? "&download=1" : ""}`;

async function call(url: string, init?: RequestInit) {
  const controller = new AbortController(), timer = window.setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(url, { ...init, cache: "no-store", signal: controller.signal });
    let body; try { body = await response.json(); } catch { throw new Error("未收到可读取的结果，请确认登录后重试。输入会保留。"); }
    if (!response.ok) throw new Error(body.error || "交易记录暂时无法读取或保存，请重试。");
    return body;
  } finally { window.clearTimeout(timer); }
}
const post = (body: unknown) => call("/api/investments", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export function InvestmentTrades() {
  const [accounts, setAccounts] = useState<InvestmentAccount[]>([]), [trades, setTrades] = useState<Trade[]>([]), [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<string>("all"), [draft, setDraft] = useState<TradeDraft | null>(null), [newAccount, setNewAccount] = useState(false);

  useEffect(() => {
    let live = true;
    call("/api/investments")
      .then(v => { if (live) { setAccounts(v.accounts); setTrades(v.trades); setTruncated(v.truncated); setError(""); } })
      .catch(e => { if (live) setError((e as Error).message); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, []);

  const accountName = useMemo(() => new Map(accounts.map(a => [a.id, a.broker ? `${a.name}（${a.broker}）` : a.name])), [accounts]);
  const visible = selected === "all" ? trades : trades.filter(t => t.accountId === selected);
  const holdings = useMemo(() => summarizeTrades(visible), [visible]);
  const current = accounts.find(a => a.id === selected) ?? accounts[0];
  function startTrade() { if (current) { setDraft(blankTradeDraft(current, today())); setNotice(""); } }
  function replaceTrade(t: Trade) { setTrades(list => [t, ...list.filter(x => x.id !== t.id)].sort((a, b) => b.tradeDate.localeCompare(a.tradeDate) || b.createdAt.localeCompare(a.createdAt))); }

  return <section className="it-root" aria-labelledby="it-title">
    <div className="mf-heading"><div><p>STOCK &amp; ETF TRADES</p><h2 id="it-title">股票与 ETF 买卖记录</h2></div><span>按账户手动记录 · 可附 PDF</span></div>
    <p className="it-boundary">只记录成交事实：券商、账户、日期、数量、成交价、金额、币种和费用。不估值、不计算盈亏或税务结果，也不连接券商账户。卖出回款是收到的钱，不是利润。</p>
    {loading ? <p>正在读取…</p> : <>
      {error && <p role="alert" className="it-error">{error}</p>}
      {notice && <p role="status" className="it-notice">{notice}</p>}
      <nav className="it-accounts" aria-label="投资账户">
        <button type="button" aria-pressed={selected === "all"} onClick={() => setSelected("all")}>全部账户</button>
        {accounts.map(a => <button type="button" key={a.id} aria-pressed={selected === a.id} onClick={() => setSelected(a.id)}>{a.name}<small>{a.broker ? `${a.broker} · ` : ""}{a.currency}</small></button>)}
        <button type="button" className="it-add" onClick={() => setNewAccount(v => !v)}>＋ 新账户</button>
      </nav>
      {(newAccount || !accounts.length) && <AccountForm onSaved={a => { setAccounts(list => [...list, a].sort((x, y) => x.name.localeCompare(y.name))); setSelected(a.id); setNewAccount(false); setNotice(`已添加账户「${a.name}」`); }} onCancel={accounts.length ? () => setNewAccount(false) : undefined} />}
      {accounts.length > 0 && !draft && <button type="button" className="it-primary" onClick={startTrade}>＋ 记一笔交易{selected !== "all" && current ? `（${current.name}）` : ""}</button>}
      {draft && <TradeForm key={draft.id} draft={draft} accounts={accounts} onCancel={() => setDraft(null)} onSaved={t => { replaceTrade(t); setDraft(null); setNotice(`已保存 ${t.symbol} ${sideLabel[t.side]}。可在下方记录中上传 PDF。`); }} />}
      {holdings.length > 0 && <Holdings holdings={holdings} accountName={accountName} showAccount={selected === "all"} />}
      <h3 className="it-list-title">交易记录 <small>{visible.length} 笔</small></h3>
      {truncated && <p className="it-boundary">只显示最近 500 笔；更早的记录仍保存在数据库中。</p>}
      {!visible.length ? <p className="it-empty">{accounts.length ? "这个账户还没有交易记录。" : "先添加一个投资账户，再记录交易。"}</p> :
        <ol className="it-list">{visible.map(t => <TradeCard key={t.id} trade={t} account={accountName.get(t.accountId) ?? "未知账户"}
          onEdit={() => setDraft(toTradeDraft(t))}
          onDeleted={() => { setTrades(list => list.filter(x => x.id !== t.id)); setNotice(`已删除 ${t.symbol} ${t.tradeDate} 的记录`); }}
          onFiles={files => replaceTrade({ ...t, files })} onError={setError} />)}</ol>}
    </>}
  </section>;
}

function AccountForm({ onSaved, onCancel }: { onSaved: (a: InvestmentAccount) => void; onCancel?: () => void }) {
  const [name, setName] = useState(""), [broker, setBroker] = useState(""), [currency, setCurrency] = useState<TradeCurrency>("AUD"), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    try { onSaved((await post({ action: "save_account", account: { id: crypto.randomUUID(), name, broker, currency } })).account); }
    catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }
  return <form className="it-card it-form" onSubmit={save}>
    <h3>新投资账户</h3>
    <div className="it-grid">
      <label>账户名称<input required maxLength={80} value={name} onChange={e => setName(e.target.value)} placeholder="例如：示例账户 A · 个人" /></label>
      <label>券商（可选）<input maxLength={80} value={broker} onChange={e => setBroker(e.target.value)} placeholder="例如：示例券商" /></label>
      <label>默认币种<select value={currency} onChange={e => setCurrency(e.target.value as TradeCurrency)}>{tradeCurrencies.map(c => <option key={c}>{c}</option>)}</select></label>
    </div>
    {error && <p role="alert" className="it-error">{error}</p>}
    <div className="it-actions"><button className="it-primary" disabled={busy}>{busy ? "正在保存…" : "保存账户"}</button>{onCancel && <button type="button" onClick={onCancel} disabled={busy}>取消</button>}</div>
  </form>;
}

function TradeForm({ draft: initial, accounts, onSaved, onCancel }: { draft: TradeDraft; accounts: InvestmentAccount[]; onSaved: (t: Trade) => void; onCancel: () => void }) {
  const [d, setD] = useState(initial), [busy, setBusy] = useState(false), [error, setError] = useState("");
  // Amount follows quantity × price until the person types their own (e.g. the broker's rounded figure).
  const [amountAuto, setAmountAuto] = useState(!initial.version);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { ref.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, []);
  const set = <K extends keyof TradeDraft>(k: K, v: TradeDraft[K]) => setD(x => {
    const next = { ...x, [k]: v };
    if (amountAuto && (k === "quantity" || k === "price")) {
      try { next.amount = (expectedAmountCents(parseQuantity(next.quantity), parsePrice(next.price)) / 100).toFixed(2); } catch { /* keep typing */ }
    }
    return next;
  });
  const preview = useMemo(() => {
    try { const q = parseQuantity(d.quantity), p = parsePrice(d.price), a = parseMoney(d.amount), f = d.fee.trim() ? parseMoney(d.fee) : 0; return { expected: expectedAmountCents(q, p), mismatch: priceMismatch({ quantityMicro: q, priceMicro: p, amountCents: a }), cash: cashEffect({ side: d.side, amountCents: a, feeCents: f }) }; }
    catch { return null; }
  }, [d.quantity, d.price, d.amount, d.fee, d.side]);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    try { onSaved((await post({ action: "save_trade", trade: fromTradeDraft(d) })).trade); }
    catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }
  return <form ref={ref} className="it-card it-form" onSubmit={save} aria-label={d.version ? "修改交易" : "记一笔交易"}>
    <h3>{d.version ? "修改交易" : "记一笔交易"}</h3>
    <fieldset className="it-toggle"><legend>方向</legend>{(["buy", "sell"] as const).map(s => <label key={s} className={d.side === s ? `on ${s}` : ""}><input type="radio" name="side" checked={d.side === s} onChange={() => set("side", s)} />{sideLabel[s]}</label>)}</fieldset>
    <div className="it-grid">
      <label>账户<select value={d.accountId} onChange={e => { const a = accounts.find(x => x.id === e.target.value); setD(x => ({ ...x, accountId: e.target.value, currency: x.version ? x.currency : a?.currency ?? x.currency })); }}>{accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
      <label>交易日期<input type="date" required value={d.tradeDate} onChange={e => set("tradeDate", e.target.value)} /></label>
      <label>类型<select value={d.assetType} onChange={e => set("assetType", e.target.value as AssetType)}>{assetTypes.map(a => <option key={a} value={a}>{assetLabel[a]}</option>)}</select></label>
      <label>代码<input required autoCapitalize="characters" autoComplete="off" maxLength={20} value={d.symbol} onChange={e => set("symbol", e.target.value)} placeholder="例如：VAS 或 VAS.AX" /></label>
      <label>数量<input required inputMode="decimal" value={d.quantity} onChange={e => set("quantity", e.target.value)} placeholder="股数 / 份额" /></label>
      <label>成交价（每股 / 份）<input required inputMode="decimal" value={d.price} onChange={e => set("price", e.target.value)} placeholder="例如 98.50" /></label>
      <label>成交金额（不含费用）<input required inputMode="decimal" value={d.amount} onChange={e => { setAmountAuto(false); set("amount", e.target.value); }} placeholder="自动＝数量 × 成交价，可按成交单修改" /></label>
      <label>费用（佣金等）<input inputMode="decimal" value={d.fee} onChange={e => set("fee", e.target.value)} placeholder="没有可留空" /></label>
      <label>币种<select value={d.currency} onChange={e => set("currency", e.target.value as TradeCurrency)}>{tradeCurrencies.map(c => <option key={c}>{c}</option>)}</select></label>
    </div>
    <label className="it-note">备注（可选）<textarea maxLength={1000} rows={2} value={d.note} onChange={e => set("note", e.target.value)} /></label>
    <p className="it-derived" aria-live="polite">{preview ? <>{d.side === "buy" ? "买入共支出" : "卖出到账"} <b>{formatMoney(Math.abs(preview.cash), d.currency)}</b>（{d.side === "buy" ? "成交金额＋费用" : "成交金额－费用；这是回款，不是利润"}）{preview.mismatch && <em className="it-warn">成交金额与 数量 × 成交价（{formatMoney(preview.expected, d.currency)}）相差超过 0.5%，请对照成交单核对。</em>}</> : "填写数量、成交价和金额后显示现金变动。"}</p>
    {error && <p role="alert" className="it-error">{error}</p>}
    <div className="it-actions"><button className="it-primary" disabled={busy}>{busy ? "正在保存…" : "保存交易"}</button><button type="button" onClick={onCancel} disabled={busy}>取消</button></div>
  </form>;
}

function Holdings({ holdings, accountName, showAccount }: { holdings: ReturnType<typeof summarizeTrades>; accountName: Map<string, string>; showAccount: boolean }) {
  return <div className="it-card it-holdings">
    <h3>按代码汇总 <small>只根据已记录的交易</small></h3>
    <div className="it-table" role="table" aria-label="按代码汇总">
      <div role="row" className="it-row head"><span role="columnheader">代码</span><span role="columnheader">仍持有</span><span role="columnheader">已卖出</span><span role="columnheader">买入金额</span><span role="columnheader">卖出回款（非利润）</span><span role="columnheader">累计费用</span></div>
      {holdings.map(h => <div role="row" className="it-row" key={`${h.accountId}|${h.symbol}|${h.currency}`}>
        <span role="cell"><b>{h.symbol}</b><small>{assetLabel[h.assetType]} · {h.currency}{showAccount ? ` · ${accountName.get(h.accountId) ?? ""}` : ""}</small></span>
        <span role="cell" data-label="仍持有">{h.netQuantityMicro < 0 ? "—" : formatQuantity(h.netQuantityMicro)}{h.netQuantityMicro === 0 && h.soldQuantityMicro > 0 && <em className="it-tag">已全部卖出</em>}{h.oversold && <em className="it-warn">卖出多于记录的买入，可能缺少早期买入记录</em>}</span>
        <span role="cell" data-label="已卖出">{formatQuantity(h.soldQuantityMicro)}<small>共买入 {formatQuantity(h.boughtQuantityMicro)}</small></span>
        <span role="cell" data-label="买入金额">{formatMoney(h.boughtCents, h.currency)}</span>
        <span role="cell" data-label="卖出回款（非利润）">{formatMoney(h.soldCents, h.currency)}</span>
        <span role="cell" data-label="累计费用">{formatMoney(h.feeCents, h.currency)}</span>
      </div>)}
    </div>
    <p className="it-boundary">按券商账户和币种分开汇总，不做汇率换算。「仍持有」＝记录的买入数量－卖出数量。卖出回款是到账金额，不是利润；本页不计算盈亏或市值。</p>
  </div>;
}

function TradeCard({ trade: t, account, onEdit, onDeleted, onFiles, onError }: { trade: Trade; account: string; onEdit: () => void; onDeleted: () => void; onFiles: (files: TradeFile[]) => void; onError: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  async function remove() {
    if (!window.confirm(`删除 ${t.tradeDate} ${t.symbol} ${sideLabel[t.side]} 这条记录？附件会一起隐藏。`)) return;
    setBusy(true);
    try { await post({ action: "delete_trade", id: t.id, version: t.version }); onDeleted(); } catch (e) { onError((e as Error).message); } finally { setBusy(false); }
  }
  async function upload(file: File | undefined) {
    if (!file) return;
    if (file.size > maxPdfBytes) { onError("PDF 最大 10 MB，请压缩后再上传"); return; }
    setBusy(true);
    try {
      const form = new FormData(); form.set("tradeId", t.id); form.set("file", file);
      const v = await call("/api/investments/files", { method: "POST", body: form });
      onFiles([...t.files, v.file]); onError("");
    } catch (e) { onError((e as Error).message); } finally { setBusy(false); }
  }
  async function removeFile(f: TradeFile) {
    if (!window.confirm(`删除附件「${f.filename}」？`)) return;
    setBusy(true);
    try { await call(`/api/investments/files?id=${encodeURIComponent(f.id)}`, { method: "DELETE" }); onFiles(t.files.filter(x => x.id !== f.id)); } catch (e) { onError((e as Error).message); } finally { setBusy(false); }
  }
  return <li className="it-card it-trade" aria-busy={busy}>
    <header><span className={`it-side ${t.side}`}>{sideLabel[t.side]}</span><strong>{t.symbol}</strong><small>{assetLabel[t.assetType]}</small><time dateTime={t.tradeDate}>{t.tradeDate}</time></header>
    <dl>
      <div><dt>账户</dt><dd>{account}</dd></div>
      <div><dt>数量</dt><dd>{formatQuantity(t.quantityMicro)}</dd></div>
      <div><dt>成交价</dt><dd>{formatPrice(t.priceMicro, t.currency)}</dd></div>
      <div><dt>成交金额</dt><dd>{formatMoney(t.amountCents, t.currency)}</dd></div>
      <div><dt>费用</dt><dd>{formatMoney(t.feeCents, t.currency)}</dd></div>
      <div><dt>{t.side === "buy" ? "共支出" : "到账（非利润）"}</dt><dd className={cashEffect(t) < 0 ? "out" : "in"}>{cashEffect(t) < 0 ? "−" : "+"}{formatMoney(Math.abs(cashEffect(t)), t.currency)}</dd></div>
    </dl>
    {priceMismatch(t) && <p className="it-warn">成交金额与 数量 × 成交价 相差超过 0.5%，请对照成交单核对。</p>}
    {t.note && <p className="it-trade-note">{t.note}</p>}
    <div className="it-files">
      {t.files.map(f => <div className="it-file" key={f.id}><span aria-hidden="true">PDF</span><b title={f.filename}>{f.filename}</b><small>{size(f.bytes)}</small>
        <a href={fileUrl(f.id)} target="_blank" rel="noopener noreferrer">预览</a><a href={fileUrl(f.id, true)} download={f.filename}>下载</a><button type="button" onClick={() => removeFile(f)} disabled={busy} aria-label={`删除附件 ${f.filename}`}>删除</button></div>)}
      <label className="it-upload">{busy ? "正在处理…" : "＋ 上传 PDF"}<input type="file" accept="application/pdf,.pdf" disabled={busy} onChange={e => { void upload(e.target.files?.[0]); e.target.value = ""; }} /></label>
    </div>
    <div className="it-actions"><button type="button" onClick={onEdit} disabled={busy}>修改</button><button type="button" className="danger" onClick={remove} disabled={busy}>删除</button></div>
  </li>;
}
