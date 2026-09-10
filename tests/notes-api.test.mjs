import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import ts from 'typescript';
import { saveNote, convertNote, getNote, listNotes, restoreNoteDraft } from '../lib/notes.ts';

function database() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../drizzle/0005_lethal_mystique.sql', import.meta.url), 'utf8'));
  sqlite.exec(readFileSync(new URL('../drizzle/0006_woozy_the_fallen.sql', import.meta.url), 'utf8'));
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
    .replace('"../../../lib/notes"', JSON.stringify(new URL('../lib/notes.ts', import.meta.url).href));
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  const api = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'));
  const get = (query = '') => api.GET(new Request('https://jr.example/api/notes' + query));
  const post = (payload, origin = 'https://jr.example') => api.POST(new Request('https://jr.example/api/notes', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}), 'x-jr-sync-key': 'test-sync-must-not-authorize-notes' }, body: JSON.stringify(payload),
  }));
  try {
    assert.equal((await get()).status, 401);
    assert.equal((await post({ action: 'save', ...draft() })).status, 401);
    globalThis.__notesUser = { email: 'other@example.com' };
    assert.equal((await get()).status, 401);
    globalThis.__notesUser = { email: owner };
    assert.equal((await post({ action: 'save', ...draft() }, 'https://evil.example')).status, 403);
    assert.equal((await post({ action: 'save', ...draft() }, null)).status, 403);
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
    const plan = sqlite.prepare('EXPLAIN QUERY PLAN SELECT id FROM ops_notes WHERE owner_email=? ORDER BY updated_at DESC,id DESC LIMIT 21').all(owner);
    assert.ok(plan.some(row => row.detail.includes('idx_ops_notes_owner_updated')));
    sqlite.close();
    const unavailable = await get(); assert.equal(unavailable.status, 503);
    assert.doesNotMatch(JSON.stringify(await unavailable.json()), /SQL|D1|owner@example/);
  } finally { delete globalThis.__notesEnv; delete globalThis.__notesUser; }
});
