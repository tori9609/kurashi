// やることのメモ欄とチェックリストの試験(2026-12-23 追加)。`node tools/check.mjs` から実行される。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { C } from '../core.js';
import { choreRow, ckOf, sheetHtml } from '../features.js';

const A = '11111111-1111-1111-1111-111111111111';
const chore = o => ({ id: 'c1', name: '車検の予約', category: '用事・手続き', freq: 'once', due: null, last_done: null, archived: false, is_private: false, created_by: A, assignee: null, ...o });
// app.js が渡す道具のうち、画面づくりに使う分だけ(esc は app.js と同じもの)
Object.assign(C, { esc: s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])), nameOf: () => 'とり', colorOf: () => '#888' });
const setup = list => { C.st = { me: { user_id: A, display_name: 'とり' }, members: [{ user_id: A, display_name: 'とり' }], chores: list }; };

test('チェックリストの読み取り:配列でないもの・空の項目は数えない', () => {
  assert.deepEqual(ckOf({ checklist: null }), []);
  assert.deepEqual(ckOf({}), []);
  assert.deepEqual(ckOf({ checklist: '壊れた値' }), []);
  assert.equal(ckOf({ checklist: [{ t: '車検証', d: true }, { t: '  ', d: false }, null] }).length, 1);
});

test('一覧:使ったときだけ「メモあり」「2/5」の印を出す', () => {
  setup([]);
  assert.doesNotMatch(choreRow(chore({})), /sub marks/);   // メモ欄を足す前のデータ
  assert.doesNotMatch(choreRow(chore({ memo: '  ', checklist: [] })), /sub marks/);
  const both = choreRow(chore({ memo: '持ち物', checklist: [{ t: 'a', d: true }, { t: 'b', d: true }, { t: 'c', d: false }, { t: 'd', d: false }, { t: 'e', d: false }] }));
  assert.match(both, /メモあり/);
  assert.match(both, /2\/5/);
  assert.doesNotMatch(both, /持ち物/);   // 一覧には中身を出さない
  assert.match(choreRow(chore({ checklist: [{ t: 'a', d: true }] })), /class="mk all"/);   // 全部済み
  assert.doesNotMatch(choreRow(chore({ checklist: [{ t: 'a', d: true }] })), /メモあり/);
});

test('直す画面:メモの全文とチェックリストが出る', () => {
  const c = chore({ memo: '1行目\n2行目\n3行目\n4行目' });
  setup([c]); C.st.sheet = { type: 'chore', id: 'c1', form: true };
  const html = sheetHtml();
  assert.match(html, /<textarea id="chMemo" rows="5" maxlength="1000"[^>]*>1行目\n2行目\n3行目\n4行目<\/textarea>/);
  assert.match(html, /見せる範囲\(メモも同じ\)/);
  assert.match(html, /id="ckList"><\/ul>/);   // チェックリストは空
  C.st.chores[0].checklist = [{ t: '<印鑑>', d: true }, { t: '車検証', d: false }];
  const h2 = sheetHtml();
  assert.match(h2, /<span id="ckCount">1\/2<\/span>/);
  assert.match(h2, /class="ck-item on"><label><input type="checkbox" data-act="ckTick" checked><span class="t">&lt;印鑑&gt;<\/span>/);
  C.st.sheet = { type: 'choreNew', form: true };
  assert.match(sheetHtml(), /<textarea id="chMemo" rows="3"[^>]*><\/textarea>/);
});
