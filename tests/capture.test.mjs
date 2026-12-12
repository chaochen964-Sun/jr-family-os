import test from 'node:test';
import assert from 'node:assert/strict';
import { captureText, mergeCaptureDraft, NOTE_BODY_LIMIT } from '../lib/notes.ts';

test('shortcut handoff preserves Chinese, punctuation and drafts without executing or saving text', () => {
  const body = '周五修水龙头 & 问 Alex？\nhttps://example.com/?a=1#片段 + 100%';
  assert.equal(captureText('#text=' + encodeURIComponent(body)), body);
  assert.equal(captureText(''), null);
  assert.equal(captureText('#text=%20'), null);
  assert.throws(() => captureText('#text=' + '字'.repeat(NOTE_BODY_LIMIT + 1)));
  const original = { id: crypto.randomUUID(), title: '', body: '上次未保存的内容', version: 0 };
  assert.deepEqual(mergeCaptureDraft(original, null, 'unused'), original);
  assert.deepEqual(mergeCaptureDraft(original, original.body, 'unused'), original);
  assert.equal(mergeCaptureDraft(original, body, 'unused').body, original.body + '\n\n' + body);
  assert.equal(mergeCaptureDraft(null, body, 'new-id').id, 'new-id');
  assert.throws(() => mergeCaptureDraft({ ...original, body: '字'.repeat(NOTE_BODY_LIMIT) }, body, 'unused'));
  assert.equal(original.body, '上次未保存的内容');
});
