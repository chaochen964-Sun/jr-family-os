import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import ts from 'typescript';
import { saveNote, convertNote, getNote, listNotes, restoreNoteDraft } from '../lib/notes.ts';
import { saveCapture, readSmartCapture, validateCapture, reminderShortcutURL, emptyCapture } from '../lib/smart-capture.ts';
import { cleanItem } from '../lib/operations.ts';
import { reportSections } from '../lib/weekly-reports.ts';

function database() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../drizzle/0012_operation_deletions.sql',import.meta.url),'utf8'));
  sqlite.exec(readFileSync(new URL('../drizzle/0005_lethal_mystique.sql', import.meta.url), 'utf8'));
  sqlite.exec(readFileSync(new URL('../drizzle/0006_woozy_the_fallen.sql', import.meta.url), 'utf8'));
  sqlite.exec(readFileSync(new URL('../drizzle/0013_weekly_report_kind.sql',import.meta.url),'utf8'));
  sqlite.exec('PRAGMA foreign_keys=ON; PRAGMA optimize;');
  function prepare(sql) {
    let values = [];
    return {
      bind(...args) { values = args; return this; },
      async run() { const r = sqlite.prepare(sql).run(...values); return { meta: { changes: r.changes } }; },
      async first() { return sqlite.prepare(sql).get(...values) || null; },
      async all() { return { results: sqlite.prepare(sql).all(...values) }; },
    };
  }
  let queue = Promise.resolve();
  const db = { prepare, batch(statements) {
    const run = queue.then(async () => {
      sqlite.exec('BEGIN');
      try { const result = []; for (const statement of statements) result.push(await statement.run()); sqlite.exec('COMMIT'); return result; }
      catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    });
    queue = run.catch(() => {}); return run;
  }};
  return { db, sqlite };
}
const owner = 'owner@example.com';
const draft = (body = '打电话前先查一下资料\n第二行备注', title = '') => ({ id: crypto.randomUUID(), title, body, version: 0 });

test('weekly report segregation preserves legacy text and guards edits, conversion and capture', async () => {
  const {db,sqlite}=database();
  try {
    const legacy=draft('本周一句话总览\n原文与补充确认保留\n\n一、店铺\n本周未收到新数据/待补', 'AI Chief of Staff｜总管周报 2026.09.21–09.27');
    sqlite.prepare("INSERT INTO ops_notes(id,owner_email,title,body,version,created_at,updated_at) VALUES (?,?,?,?,3,?,?)").run(legacy.id,owner,legacy.title,legacy.body,'2026-09-28T01:02:00Z','2026-09-28T01:23:00Z');
    const report=(await listNotes(db,owner,0,'weekly_report')).notes[0];
    assert.equal(report.body,legacy.body); assert.equal(report.version,3);
    assert.equal(report.updated_at,'2026-09-28T01:23:00Z'); assert.equal(report.kind,'weekly_report');
    assert.equal((await listNotes(db,owner,0)).notes.length,0);
    assert.equal((await listNotes(db,'other@example.com',0,'weekly_report')).notes.length,0);
    await assert.rejects(convertNote(db,owner,report), e=>e.status===404);
    await assert.rejects(saveNote(db,owner,{...report,body:'stale memo edit'}),e=>e.status===404);
    await assert.rejects(saveNote(db,owner,{...legacy,id:crypto.randomUUID()}),e=>e.status===409);
    const edited=await saveNote(db,owner,{...report,title:'自定义周报标题',body:report.body+'\n补充'},'weekly_report');
    assert.equal(edited.kind,'weekly_report'); assert.equal(edited.version,4);
    assert.equal(sqlite.prepare('SELECT kind FROM ops_notes WHERE id=?').get(report.id).kind,'weekly_report');
    assert.equal((await listNotes(db,owner,0)).notes.length,0);
    await assert.rejects(saveNote(db,owner,{...report,body:'stale report edit'},'weekly_report'),e=>e.status===409);
    await assert.rejects(saveCapture(db,owner,{...emptyCapture(report.id),title:'报告',body:'same UUID',kind:'note'}),e=>e.status===404);
    await saveNote(db,owner,draft('提到周报的普通备忘','想看看 Chief of Staff 周报'));
    assert.equal((await listNotes(db,owner,0)).notes.length,1);
    for(let i=0;i<21;i++) await saveNote(db,owner,draft('本周未收到新数据/待补','另一周 '+i),'weekly_report');
    assert.equal((await listNotes(db,owner,0,'weekly_report')).notes.length,20);
    assert.equal((await listNotes(db,owner,20,'weekly_report')).notes.length,2);
    assert.equal(sqlite.prepare('SELECT count(*) n FROM ops_items').get().n,0);
  } finally {sqlite.close();}
});

test('report sections retain unrecognised text and script-like content without interpreting it',()=>{
  const body='本周一句话总览\n总览文字\n\n一、店铺\n<script>unsafe</script>\n\n下周最重要的5件事\n1. 月结\n2. 核对';
  const sections=reportSections(body);
  assert.equal(sections.length,3);
  assert.equal(sections[1].body,'<script>unsafe</script>');
  assert.equal(sections[2].body,'1. 月结\n2. 核对');
  assert.deepEqual(reportSections('不认识的标题\n保留全文'),[{heading:'报告正文',body:'不认识的标题\n保留全文'}]);
  assert.equal(reportSections('1）各家店\n待补\n2. 短租\n待补').length,2);
});

test('smart capture keeps verbatim input, validates model dates and preserves explicit no-reminder intent', () => {
  const raw = '读书会 & 咖啡 + 100%：明天上午十点半', id = crypto.randomUUID();
  const model = { title: '读书会', kind: 'event', category: '阅读', date: '2099-12-28', time: '10:30', remind: false, body: 'AI must not replace the original' };
  const parse = m => readSmartCapture('#text=' + encodeURIComponent(raw) + '&model=' + encodeURIComponent(JSON.stringify(m)), id);
  const parsed = parse(model).draft;
  assert.equal(parsed.body, raw); assert.equal(parsed.remind, false); assert.equal(parsed.category, '阅读');
  assert.equal(reminderShortcutURL(parsed, 'https://jr.example'), null);
  const enabled = { ...parsed, remind: true };
  const link = new URL(reminderShortcutURL(enabled, 'https://jr.example'));
  const native = JSON.parse(link.searchParams.get('text'));
  assert.equal(link.protocol, 'shortcuts:'); assert.equal(native.due, '2099-12-28T10:30:00+10:00'); assert.ok(native.body.includes(raw));
  for (const bad of ['2099-02-29', '2099-13-01', 'not-a-date']) { const p = parse({ ...model, date: bad }); assert.equal(p.draft.date, ''); assert.ok(p.warning); }
  assert.equal(parse({ ...model, date: '', time: '10:30' }).draft.time, '');
  assert.equal(parse({ ...model, time: '' }).draft.remind, false);
  assert.throws(() => validateCapture({ ...enabled, date: '2020-01-01' }), /已经过去/);
  assert.throws(() => validateCapture({ ...enabled, kind: 'note' }), /手机提醒/);
  assert.throws(() => validateCapture({ ...enabled, time: '25:00' }), /时间无效/);
});

test('text model output accepts plain or fenced JSON and preserves dictation on unreadable responses', () => {
  const raw = '明天下午三点提醒我买咖啡 & 牛奶 + 100% 📝', id = crypto.randomUUID();
  const model = JSON.stringify({ title: '买咖啡和牛奶', kind: 'task', category: '家庭', date: '2099-09-29', time: '15:00', remind: true });
  const parse = response => readSmartCapture('#text=' + encodeURIComponent(raw) + '&model=' + encodeURIComponent(response), id);
  const expected = parse(model);
  assert.equal(expected.draft.kind, 'task'); assert.equal(expected.draft.body, raw);
  for (const response of ['  ' + model + '\n', '```json\n' + model + '\n```', '```\r\n' + model + '\r\n```'])
    assert.deepEqual(parse(response), expected);
  for (const response of ['I cannot respond to this request.', 'null', '[]', 'Here is the result:\n' + model, '```json\n{broken}\n```']) {
    const result = parse(response);
    assert.equal(result.draft.body, raw); assert.equal(result.draft.remind, false);
    assert.equal(result.draft.date, ''); assert.ok(result.warning);
  }
});

test('smart capture commits an editable agenda item atomically, deduplicates retries, and keeps notes separate', async () => {
  const { db, sqlite } = database();
  const input = { ...emptyCapture(crypto.randomUUID()), title: '读书会', body: '周日读书会，带上笔记本', kind: 'event', category: '阅读', date: '2099-12-28', time: '10:30', remind: true };
  try {
    await Promise.all([saveCapture(db, owner, input), saveCapture(db, owner, input)]);
    assert.equal(sqlite.prepare('SELECT count(*) n FROM ops_items').get().n, 1);
    assert.equal(sqlite.prepare('SELECT count(*) n FROM ops_notes').get().n, 1);
    const item = sqlite.prepare('SELECT * FROM ops_items').get();
    assert.equal(item.due_at, '2099-12-28T10:30:00+10:00'); assert.equal(item.title, '[阅读] 读书会'); assert.equal(item.status, 'todo');
    assert.equal(cleanItem({ externalId: item.external_id, title: item.title, body: item.body, occurredAt: item.occurred_at, kind: item.kind, dueAt: item.due_at }).kind, 'event');
    await assert.rejects(saveCapture(db, 'other@example.com', input), e => e.status === 404);
    await assert.rejects(saveCapture(db, owner, { ...input, title: '不同内容' }), e => e.status === 409);
    await assert.rejects(saveCapture(db, owner, { ...input, date: '2099-12-29' }), e => e.status === 409);
    const note = { ...input, id: crypto.randomUUID(), kind: 'note', remind: false, date: '', time: '' };
    await saveCapture(db, owner, note);
    assert.equal((await getNote(db, owner, note.id)).task_id, null);
    assert.equal(sqlite.prepare('SELECT count(*) n FROM ops_items').get().n, 1);
    sqlite.exec("CREATE TRIGGER fail_capture BEFORE INSERT ON ops_notes BEGIN SELECT RAISE(ABORT, 'simulated failure'); END");
    await assert.rejects(saveCapture(db, owner, { ...input, id: crypto.randomUUID() }));
    assert.equal(sqlite.prepare('SELECT count(*) n FROM ops_items').get().n, 1);
  } finally { sqlite.close(); }
});

test('deleted captures and converted notes cannot be recreated by stale save retries', async () => {
  const {db,sqlite}=database();
  try {
    const d={...emptyCapture(crypto.randomUUID()),title:'Deleted task',body:'private original',kind:'task'};
    const task='capture:'+d.id;
    sqlite.prepare('INSERT INTO ops_deleted_items VALUES (?,?,?,?)').run(task,owner,owner+':manual',task);
    await assert.rejects(saveCapture(db,owner,d));
    await assert.rejects(saveNote(db,owner,{...d,version:0}));
    assert.equal(sqlite.prepare('SELECT count(*) n FROM ops_notes').get().n,0);
    assert.equal(sqlite.prepare('SELECT count(*) n FROM ops_items').get().n,0);
    const note=draft();
    sqlite.prepare('INSERT INTO ops_deleted_items VALUES (?,?,?,?)').run('note:'+note.id,owner,owner+':manual','note:'+note.id);
    await assert.rejects(saveNote(db,owner,note));
  } finally {sqlite.close();}
});

test('temporary drafts restore title-only and unsaved edits without accepting malformed storage', () => {
  for (const value of [draft('', '只写了标题'), draft('正文\n第二行'), { ...draft('修改尚未保存'), version: 3 }])
    assert.deepEqual(restoreNoteDraft(JSON.stringify(value)), value);
  assert.equal(restoreNoteDraft(null), null);
  assert.equal(restoreNoteDraft('not json'), null);
  assert.equal(restoreNoteDraft(JSON.stringify({ id: 'bad', title: 'title', body: '', version: 0 })), null);
});

test('notes persist independently; saves and conversions are idempotent and owner-scoped', async () => {
  const { db, sqlite } = database();
  try {
    const input = draft(), original = await saveNote(db, owner, input);
    assert.equal(original.version, 1); assert.equal(original.body, input.body);
    assert.equal((await getNote(db, owner, input.id)).body, input.body);
    assert.equal(await getNote(db, 'other@example.com', input.id), null);
    assert.equal((await listNotes(db, 'other@example.com', 0)).notes.length, 0);
    assert.equal(sqlite.prepare('SELECT count(*) n FROM ops_items').get().n, 0);
    assert.equal(sqlite.prepare('SELECT count(*) n FROM ops_sources').get().n, 0);
    assert.equal((await saveNote(db, owner, input)).version, 1);
    await assert.rejects(saveNote(db, 'other@example.com', input), e => e.status === 404);
    await assert.rejects(convertNote(db, 'other@example.com', original), e => e.status === 404);
    const edited = await saveNote(db, owner, { ...original, body: '新的内容\n保留换行', title: '泳池测水' });
    assert.equal(edited.version, 2);
    assert.equal((await saveNote(db, owner, { ...original, body: edited.body, title: edited.title })).version, 2);
    await assert.rejects(saveNote(db, owner, { ...original, body: '另一设备旧版本' }), e => e.status === 409);
    await assert.rejects(convertNote(db, owner, original), e => e.status === 409);
    assert.equal(sqlite.prepare('SELECT count(*) n FROM ops_items').get().n, 0);
    const results = await Promise.all([convertNote(db, owner, edited), convertNote(db, owner, edited)]);
    assert.equal(results[0].note.task_id, results[1].note.task_id);
    assert.equal(sqlite.prepare('SELECT count(*) n FROM ops_items').get().n, 1);
    const task = sqlite.prepare('SELECT * FROM ops_items').get();
    assert.equal(task.title, edited.title); assert.equal(task.body, edited.body);
    assert.equal(task.kind, 'task'); assert.equal(task.status, 'new');
    assert.equal(task.due_at, null); assert.equal(task.end_at, null); assert.equal(task.next_step, '');
    assert.equal((await getNote(db, owner, input.id)).body, edited.body);
    assert.equal((await convertNote(db, owner, edited)).alreadyConverted, true);
    await assert.rejects(saveNote(db, owner, { ...edited, body: '更改转换后的原文' }), e => e.status === 409);
    // A long first line supplies a bounded title; complete content is retained.
    const long = await saveNote(db, owner, draft('字'.repeat(12000)));
    await convertNote(db, owner, long);
    const longTask = sqlite.prepare('SELECT title,body FROM ops_items WHERE id=?').get(`note:${long.id}`);
    assert.equal(longTask.title.length, 300); assert.equal(longTask.body.length, 12000);
  } finally { sqlite.close(); }
});

test('conversion rolls back on failure and refuses an edit racing its transaction', async () => {
  const { db, sqlite } = database();
  try {
    const note = await saveNote(db, owner, draft());
    sqlite.exec("CREATE TRIGGER test_fail BEFORE UPDATE OF task_id ON ops_notes BEGIN SELECT RAISE(ABORT, 'simulated failure'); END");
    await assert.rejects(convertNote(db, owner, note));
    assert.equal((await getNote(db, owner, note.id)).task_id, null);
    assert.equal(sqlite.prepare('SELECT count(*) n FROM ops_items').get().n, 0);
    sqlite.exec('DROP TRIGGER test_fail');
    const racingDb = { ...db, batch: async statements => {
      await saveNote(db, owner, { ...note, body: '在另一设备更新的内容' });
      return db.batch(statements);
    }};
    await assert.rejects(convertNote(racingDb, owner, note), e => e.status === 409);
    assert.equal(sqlite.prepare('SELECT count(*) n FROM ops_items').get().n, 0);
    assert.equal((await getNote(db, owner, note.id)).body, '在另一设备更新的内容');
  } finally { sqlite.close(); }
});

test('notes API requires owner session and same origin, validates input and paginates', async () => {
  const { db, sqlite } = database();
  globalThis.__notesEnv = { DB: db, OPS_OWNER_EMAIL: owner };
  globalThis.__notesUser = null;
  let source = readFileSync(new URL('../app/api/notes/route.ts', import.meta.url), 'utf8')
    .replace('import { env } from "cloudflare:workers";', 'const env = globalThis.__notesEnv;')
    .replace('import { getChatGPTUser } from "../../chatgpt-auth";', 'const getChatGPTUser = async () => globalThis.__notesUser;')
    .replace('"../../../lib/notes"', JSON.stringify(new URL('../lib/notes.ts', import.meta.url).href))
    .replace('"../../../lib/smart-capture.ts"', JSON.stringify(new URL('../lib/smart-capture.ts', import.meta.url).href));
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  const api = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'));
  const get = (query = '') => api.GET(new Request('https://jr.example/api/notes' + query));
  const post = (payload, origin = 'https://jr.example') => api.POST(new Request('https://jr.example/api/notes', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}), 'x-jr-sync-key': 'test-sync-must-not-authorize-notes' }, body: JSON.stringify(payload),
  }));
  try {
    assert.equal((await get()).status, 401);
    assert.equal((await get('?kind=business_bas')).status, 401);
    assert.equal((await post({ action: 'save', ...draft() })).status, 401);
    assert.equal((await post({ action: 'capture', ...emptyCapture(crypto.randomUUID()), title: '手机事项', body: '原文' })).status, 401);
    globalThis.__notesUser = { email: 'other@example.com' };
    assert.equal((await get()).status, 401);
    assert.equal((await get('?kind=business_bas')).status, 401);
    globalThis.__notesUser = { email: owner };
    assert.equal((await post({ action: 'save', ...draft() }, 'https://evil.example')).status, 403);
    assert.equal((await post({ action: 'save', ...draft() }, null)).status, 403);
    assert.equal((await post({ action: 'capture', ...emptyCapture(crypto.randomUUID()), title: '手机事项', body: '原文' }, 'https://evil.example')).status, 403);
    assert.equal((await post({ action: 'save', ...draft('   ') })).status, 400);
    assert.equal((await post({ action: 'save', ...draft('字'.repeat(12001)) })).status, 400);
    assert.equal((await post({ action: 'save', ...draft('正文', 'x'.repeat(301)) })).status, 400);
    assert.equal((await post({ action: 'save', ...draft(), version: -1 })).status, 400);
    assert.equal((await post({ action: 'save', ...draft(), id: "' OR 1=1 --" })).status, 400);
    assert.equal((await post({ action: 'delete-all' })).status, 400);
    assert.equal((await post({ action: 'save', ...draft('x'.repeat(65000)) })).status, 400);
    const input = draft('<script>alert(1)</script>\n纯文本');
    const response = await post({ action: 'save', ...input });
    assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store');
    const { note } = await response.json();
    const secondDevice = await (await get()).json();
    assert.equal(secondDevice.notes[0].body, input.body);
    assert.equal(Object.hasOwn(secondDevice.notes[0], 'owner_email'), false);
    assert.equal((await post({ action: 'convert', id: note.id, version: note.version })).status, 200);
    assert.equal((await post({ action: 'convert', id: crypto.randomUUID(), version: 1 })).status, 404);
    for (let i = 0; i < 22; i++) await saveNote(db, owner, draft(`记录 ${i}`));
    const first = await (await get()).json(), second = await (await get('?offset=20')).json();
    assert.equal(first.notes.length, 20); assert.equal(first.hasMore, true);
    assert.equal(second.notes.length, 3); assert.equal(second.hasMore, false);
    assert.equal(new Set([...first.notes, ...second.notes].map(n => n.id)).size, 23);
    assert.equal((await get('?offset=-1')).status, 400);
    assert.equal((await get('?offset=1.5')).status, 400);
    assert.equal((await get('?kind=invalid')).status,400);
    assert.equal((await post({action:'save',...draft(),kind:'invalid'})).status,400);
    const reportResult=await post({action:'save',...draft('本周一句话总览\n无新增数据','测试周报'),kind:'weekly_report'});
    assert.equal(reportResult.status,200);
    const {note:report}=await reportResult.json();
    assert.equal((await (await get('?kind=weekly_report')).json()).notes[0].id,report.id);
    assert.equal((await (await get()).json()).notes.some(n=>n.id===report.id),false);
    assert.equal((await post({action:'convert',id:report.id,version:report.version})).status,404);
    const bas = draft('期间：2026-07-01 至 2026-09-30\n\n测试店铺\n签署完成邮件：https://mail.google.com/mail/u/?authuser=owner%40example.com#all/abcdef', '店铺 BAS 签署记录｜2026 年 7–9 月');
    const stamp = '2026-11-19T00:00:00Z';
    sqlite.prepare("INSERT INTO ops_notes(id,owner_email,title,body,version,created_at,updated_at) VALUES (?,?,?,?,1,?,?)").run(bas.id,owner,bas.title,bas.body,stamp,stamp);
    const fromArchive = (await (await get('?kind=business_bas')).json()).notes;
    assert.deepEqual(fromArchive, [{...bas, version:1, task_id:null, created_at:stamp, updated_at:stamp, kind:'business_bas'}]);
    assert.equal(await getNote(db,owner,bas.id),null);
    assert.equal((await post({action:'convert',id:bas.id,version:1})).status,404);
    assert.equal((await post({action:'save',...bas,id:crypto.randomUUID()})).status,409);
    assert.equal(sqlite.prepare('SELECT count(*) n FROM ops_notes WHERE title=?').get(bas.title).n,1);
    assert.equal(sqlite.prepare('SELECT kind FROM ops_notes WHERE id=?').get(bas.id).kind,'note');
    const plan = sqlite.prepare('EXPLAIN QUERY PLAN SELECT id FROM ops_notes WHERE owner_email=? ORDER BY updated_at DESC,id DESC LIMIT 21').all(owner);
    assert.ok(plan.some(row => row.detail.includes('idx_ops_notes_owner_updated')));
    sqlite.close();
    const unavailable = await get(); assert.equal(unavailable.status, 503);
    assert.doesNotMatch(JSON.stringify(await unavailable.json()), /SQL|D1|owner@example/);
  } finally { delete globalThis.__notesEnv; delete globalThis.__notesUser; }
});
