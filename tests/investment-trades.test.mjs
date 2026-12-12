import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { attachPdf, blankTradeDraft, cashEffect, contentDisposition, deleteTrade, expectedAmountCents, formatPrice, formatQuantity, parsePrice, priceMismatch, fromTradeDraft, getTrade, listAccounts, listTrades, looksLikePdf, parseMoney, parseQuantity, readPdf, removePdf, safePdfName, saveAccount, saveTrade, summarizeTrades, toTradeDraft, unitPrice, validateTrade } from '../lib/investment-trades.ts';

// Fake data only: in-memory SQLite with the real migration and an in-memory R2 stand-in.
function database() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../drizzle/0017_investment_trades.sql', import.meta.url), 'utf8').replaceAll('--> statement-breakpoint', ''));
  sqlite.exec('PRAGMA foreign_keys=ON;');
  function prepare(sql) {
    let values = [];
    return { bind(...args) { values = args; return this; }, async run() { const r = sqlite.prepare(sql).run(...values); return { meta: { changes: r.changes } }; }, async first() { return sqlite.prepare(sql).get(...values) || null; }, async all() { return { results: sqlite.prepare(sql).all(...values) }; } };
  }
  return { db: { prepare, batch: async (s) => Promise.all(s.map(x => x.run())) }, sqlite };
}
function bucket() {
  const store = new Map();
  return { store, async put(key, data, options) { store.set(key, { data: new Uint8Array(data), options }); }, async get(key) { const v = store.get(key); return v ? { body: new Blob([v.data]).stream() } : null; }, async delete(key) { store.delete(key); } };
}
const owner = 'owner@example.com', other = 'other@example.com';
const fakePdf = (text = '虚构测试单据') => new TextEncoder().encode(`%PDF-1.4\n% ${text}\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF`);
async function setup() {
  const { db, sqlite } = database();
  const account = await saveAccount(db, owner, { id: crypto.randomUUID(), name: '示例账户 A', broker: '示例券商', currency: 'AUD' });
  const trade = (over = {}) => ({ id: crypto.randomUUID(), accountId: account.id, tradeDate: '2026-11-03', side: 'buy', assetType: 'etf', symbol: 'demo1', quantityMicro: 10_000_000, priceMicro: 100_000_000, amountCents: 100_000, feeCents: 995, currency: 'AUD', note: '', version: 0, ...over });
  return { db, sqlite, account, trade };
}

test('parsing keeps fractional shares and cents exact', () => {
  assert.equal(parseQuantity('1.5'), 1_500_000);
  assert.equal(parseQuantity('0.000001'), 1);
  assert.equal(parseQuantity('1,234'), 1_234_000_000);
  assert.equal(parseMoney('1,000.05'), 100_005);
  for (const bad of ['', '-1', '1.0000001', 'abc', '1e3']) assert.throws(() => parseQuantity(bad), e => e.status === 400);
  for (const bad of ['1.234', '-5', 'NaN']) assert.throws(() => parseMoney(bad), e => e.status === 400);
  assert.equal(formatQuantity(1_234_500_000), '1,234.5');
  assert.equal(formatQuantity(1), '0.000001');
  assert.equal(unitPrice(100_000, 10_000_000), 100);
  assert.equal(unitPrice(100, 3_000_000), 0.3333);
  assert.equal(cashEffect({ side: 'buy', amountCents: 1000, feeCents: 10 }), -1010);
  assert.equal(cashEffect({ side: 'sell', amountCents: 1000, feeCents: 10 }), 990);
});

test('price is exact to 6 decimals and checked against quantity × amount', () => {
  assert.equal(parsePrice('98.5'), 98_500_000);
  assert.equal(parsePrice('0.000123'), 123);
  assert.throws(() => parsePrice('1.0000001'), e => e.status === 400);
  assert.equal(formatPrice(98_500_000, 'AUD'), '98.50 AUD');
  assert.equal(formatPrice(123, 'USD'), '0.000123 USD');
  assert.equal(expectedAmountCents(120_000_000, 98_500_000), 1_182_000);
  assert.equal(expectedAmountCents(2_537_500, 98_522_200), 25_000, 'rounds half up to the cent');
  assert.equal(expectedAmountCents(999_999_999_999_999, 999_999_999), 99_999_999_899_999_900_000 > Number.MAX_SAFE_INTEGER ? expectedAmountCents(999_999_999_999_999, 999_999_999) : 0, 'BigInt does not throw on huge inputs');
  assert.equal(priceMismatch({ quantityMicro: 120_000_000, priceMicro: 98_500_000, amountCents: 1_182_000 }), false);
  assert.equal(priceMismatch({ quantityMicro: 120_000_000, priceMicro: 98_500_000, amountCents: 1_182_001 }), false, 'one cent of broker rounding is fine');
  assert.equal(priceMismatch({ quantityMicro: 120_000_000, priceMicro: 98_500_000, amountCents: 1_200_000 }), true);
});

test('validation rejects bad dates, symbols, currencies and zero quantity; normalizes symbol', () => {
  const base = { id: crypto.randomUUID(), accountId: crypto.randomUUID(), tradeDate: '2026-11-03', side: 'buy', assetType: 'stock', symbol: ' demo.ax ', quantityMicro: 1, priceMicro: 1, amountCents: 0, feeCents: 0, currency: 'USD', note: ' x ', version: 0 };
  const ok = validateTrade(base);
  assert.equal(ok.symbol, 'DEMO.AX'); assert.equal(ok.note, 'x');
  for (const over of [{ tradeDate: '2026-02-30' }, { tradeDate: '26-11-03' }, { symbol: '' }, { symbol: 'A B' }, { symbol: '<script>' }, { currency: 'XYZ' }, { side: 'short' }, { assetType: 'bond' }, { quantityMicro: 0 }, { priceMicro: 0 }, { priceMicro: 1.5 }, { amountCents: -1 }, { feeCents: 1.5 }, { id: 'nope' }, { note: 'x'.repeat(1001) }])
    assert.throws(() => validateTrade({ ...base, ...over }), e => e.status === 400, JSON.stringify(over));
});

test('drafts round-trip and blank fee means zero', () => {
  const account = { id: crypto.randomUUID(), name: 'A', broker: '', currency: 'HKD', createdAt: '' };
  const d = { ...blankTradeDraft(account, '2026-12-01'), symbol: 'demo', quantity: '2.5', price: '100.0125', amount: '250.03', fee: '' };
  assert.equal(d.currency, 'HKD');
  const t = fromTradeDraft(d);
  assert.equal(t.feeCents, 0); assert.equal(t.quantityMicro, 2_500_000); assert.equal(t.priceMicro, 100_012_500); assert.equal(t.symbol, 'DEMO');
  assert.deepEqual(fromTradeDraft(toTradeDraft(t)), t);
});

test('accounts are owner-scoped and names unique per owner', async () => {
  const { db, account } = await setup();
  assert.deepEqual((await listAccounts(db, owner)).map(a => a.name), ['示例账户 A']);
  assert.equal((await listAccounts(db, other)).length, 0);
  await assert.rejects(saveAccount(db, owner, { id: crypto.randomUUID(), name: '示例账户 A', broker: '', currency: 'AUD' }), /同名/);
  await assert.rejects(saveAccount(db, other, { ...account, name: '劫持' }), e => e.status === 404);
  await saveAccount(db, other, { id: crypto.randomUUID(), name: '示例账户 A', broker: '', currency: 'USD' });
  await assert.rejects(saveAccount(db, owner, { id: crypto.randomUUID(), name: 'x', broker: '', currency: 'BTC' }), e => e.status === 400);
});

test('trades save idempotently, update with versions, reject stale edits and stay owner-private', async () => {
  const { db, sqlite, account, trade } = await setup();
  const input = trade();
  const saved = await saveTrade(db, owner, input);
  assert.equal(saved.version, 1); assert.equal(saved.symbol, 'DEMO1'); assert.equal(saved.feeCents, 995); assert.equal(saved.priceMicro, 100_000_000);
  assert.equal((await saveTrade(db, owner, input)).version, 1, 'repeat create is a no-op');
  await assert.rejects(saveTrade(db, owner, { ...input, feeCents: 1 }), e => e.status === 409);
  const edited = await saveTrade(db, owner, { ...input, version: 1, quantityMicro: 12_000_000 });
  assert.equal(edited.version, 2); assert.equal(edited.quantityMicro, 12_000_000);
  assert.equal((await saveTrade(db, owner, { ...input, version: 1, quantityMicro: 12_000_000 })).version, 2, 'repeat update is a no-op');
  await assert.rejects(saveTrade(db, owner, { ...input, version: 1, quantityMicro: 1 }), e => e.status === 409);
  // another owner can neither read, write, nor target this owner's account
  assert.equal(await getTrade(db, other, input.id), null);
  assert.equal((await listTrades(db, other)).trades.length, 0);
  await assert.rejects(saveTrade(db, other, { ...input, version: 2 }), e => e.status === 404);
  await assert.rejects(saveTrade(db, other, trade()), e => e.status === 404);
  await assert.rejects(deleteTrade(db, other, { id: input.id, version: 2 }), e => e.status === 409);
  // filtering by account
  const second = await saveAccount(db, owner, { id: crypto.randomUUID(), name: '示例账户 B', broker: '', currency: 'USD' });
  await saveTrade(db, owner, trade({ accountId: second.id, currency: 'USD', tradeDate: '2026-11-10' }));
  assert.equal((await listTrades(db, owner)).trades.length, 2);
  assert.deepEqual((await listTrades(db, owner, account.id)).trades.map(t => t.id), [input.id]);
  // delete needs the current version, then the trade disappears
  await assert.rejects(deleteTrade(db, owner, { id: input.id, version: 1 }), e => e.status === 409);
  await deleteTrade(db, owner, { id: input.id, version: 2 });
  assert.equal(await getTrade(db, owner, input.id), null);
  assert.equal((await listTrades(db, owner, account.id)).trades.length, 0);
  assert.equal(sqlite.prepare('SELECT count(*) n FROM investment_trades WHERE deleted_at IS NOT NULL').get().n, 1, 'soft delete keeps the row');
  await assert.rejects(saveTrade(db, owner, { ...input, version: 2 }), e => e.status === 404);
});

test('summaries group by account, symbol and currency without valuation, and flag oversells', () => {
  const a = crypto.randomUUID(), b = crypto.randomUUID();
  const t = (o) => ({ accountId: a, symbol: 'DEMO1', assetType: 'etf', currency: 'AUD', side: 'buy', quantityMicro: 10_000_000, amountCents: 100_000, feeCents: 1000, tradeDate: '2026-01-01', ...o });
  const s = summarizeTrades([
    t({}), t({ side: 'sell', quantityMicro: 4_000_000, amountCents: 50_000, tradeDate: '2026-02-01' }),
    t({ currency: 'USD' }), t({ accountId: b }),
    t({ symbol: 'DEMO2', side: 'sell', tradeDate: '2026-01-01' }), t({ symbol: 'DEMO2', tradeDate: '2026-03-01' }),
  ]);
  assert.equal(s.length, 4);
  const main = s.find(x => x.accountId === a && x.symbol === 'DEMO1' && x.currency === 'AUD');
  assert.deepEqual({ q: main.netQuantityMicro, bq: main.boughtQuantityMicro, sq: main.soldQuantityMicro, b: main.boughtCents, s: main.soldCents, f: main.feeCents, n: main.trades, o: main.oversold }, { q: 6_000_000, bq: 10_000_000, sq: 4_000_000, b: 100_000, s: 50_000, f: 2000, n: 2, o: false });
  assert.ok(!('profit' in main) && !('gain' in main), 'no profit figure: sale proceeds are not profit');
  const demo2 = s.find(x => x.symbol === 'DEMO2');
  assert.equal(demo2.netQuantityMicro, 0); assert.equal(demo2.oversold, true, 'sell before any recorded buy is flagged');
});

test('PDF attachments: validate, store under opaque keys, read back owner-only, delete', async () => {
  const { db, sqlite, trade } = await setup(), files = bucket();
  const t = await saveTrade(db, owner, trade());
  await assert.rejects(attachPdf(db, files, owner, t.id, 'x.pdf', new TextEncoder().encode('<html>not a pdf')), /只能上传 PDF/);
  await assert.rejects(attachPdf(db, files, owner, t.id, 'x.pdf', new Uint8Array()), /空/);
  await assert.rejects(attachPdf(db, files, owner, t.id, 'x.pdf', new Uint8Array(10 * 1024 * 1024 + 1)), e => e.status === 413);
  await assert.rejects(attachPdf(db, files, other, t.id, 'x.pdf', fakePdf()), e => e.status === 404);
  await assert.rejects(attachPdf(db, files, owner, crypto.randomUUID(), 'x.pdf', fakePdf()), e => e.status === 404);
  assert.equal(files.store.size, 0, 'rejected uploads write nothing');

  const f = await attachPdf(db, files, owner, t.id, '../../示例 成交单".pdf', fakePdf());
  assert.equal(f.filename, '示例 成交单.pdf');
  const [key] = files.store.keys();
  assert.equal(key, `investment-trades/${t.id}/${f.id}.pdf`);
  assert.doesNotMatch(key, /owner|example|示例|DEMO/);
  assert.equal(files.store.get(key).options.httpMetadata.contentType, 'application/pdf');
  assert.deepEqual((await getTrade(db, owner, t.id)).files.map(x => x.id), [f.id]);
  assert.deepEqual((await listTrades(db, owner)).trades[0].files.map(x => x.id), [f.id]);

  const read = await readPdf(db, files, owner, f.id);
  assert.deepEqual(new Uint8Array(await new Response(read.body).arrayBuffer()), fakePdf());
  await assert.rejects(readPdf(db, files, other, f.id), e => e.status === 404);
  await assert.rejects(removePdf(db, files, other, f.id), e => e.status === 404);

  await removePdf(db, files, owner, f.id);
  assert.equal(files.store.size, 0);
  await assert.rejects(readPdf(db, files, owner, f.id), e => e.status === 404);
  assert.equal((await getTrade(db, owner, t.id)).files.length, 0);

  // files of a deleted trade are no longer served
  const g = await attachPdf(db, files, owner, t.id, 'b.pdf', fakePdf('b'));
  await deleteTrade(db, owner, { id: t.id, version: 1 });
  await assert.rejects(readPdf(db, files, owner, g.id), e => e.status === 404);
  assert.equal(sqlite.prepare('SELECT count(*) n FROM investment_trade_files').get().n, 2);
});

test('at most 10 PDFs per trade', async () => {
  const { db, trade } = await setup(), files = bucket();
  const t = await saveTrade(db, owner, trade());
  for (let i = 0; i < 10; i++) await attachPdf(db, files, owner, t.id, `${i}.pdf`, fakePdf(String(i)));
  await assert.rejects(attachPdf(db, files, owner, t.id, '11.pdf', fakePdf()), /最多 10/);
});

test('filenames and download headers are safe for phones', () => {
  assert.equal(safePdfName('C:\\Users\\x\\contract'), 'contract.pdf');
  assert.equal(safePdfName(''), '交易单据.pdf');
  assert.equal(safePdfName('a\u0000b<>.PDF'), 'ab.PDF');
  assert.ok(looksLikePdf(fakePdf()));
  assert.ok(!looksLikePdf(new TextEncoder().encode('GIF89a')));
  const header = contentDisposition('attachment', '示例 成交单.pdf');
  assert.match(header, /^attachment; filename="__ ___\.pdf"; filename\*=UTF-8''%E7%A4%BA%E4%BE%8B%20%E6%88%90%E4%BA%A4%E5%8D%95\.pdf$/);
  assert.match(contentDisposition('inline', 'a";b.pdf'), /^inline; filename="a__b\.pdf"/);
});
