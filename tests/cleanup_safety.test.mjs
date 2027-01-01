// 大掃除(2026-12-26)の前に、今の動きを書き留めておく試験(仕様化テスト)。
// 期待する値は、直す前のコードで実際に出た値をそのまま写した。直したあとも同じ値なら、動きは変わっていない。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shopKey, choreDue } from '../features.js';
import { soonItems } from '../receipt.js';
import { habitFor } from '../kakeibo.js';

test('お店の名前のそろえ方(全角・記号・空白を消す)', () => {
  const S = ['セブン-イレブン 岡崎店', 'ＡＭＡＺＯＮ．ＣＯ．ＪＰ', 'スギ薬局(森越)', '【無印良品】', 'a_b/c#d*e', '', null, 'ｶﾌｪ・ﾄﾞ・ｸﾘｴ'];
  assert.deepEqual(S.map(shopKey), ['セブンイレブン岡崎店', 'amazoncojp', 'スギ薬局森越', '無印良品', 'abcde', '', '', 'カフェドクリエ']);
});

test('家計簿の「いつもの」は、表記ゆれのあるお店の名前でも同じお店として数える', () => {
  const list = ['セブン-イレブン 岡崎店', 'セブンイレブン岡崎店', 'ｾﾌﾞﾝｲﾚﾌﾞﾝ岡崎店'].map(shop => ({ shop, category: '食費', amount: 300, scope: 'shared' }));
  const hb = habitFor('セブンイレブン 岡崎店', list, []);
  assert.equal(hb?.n, 3);
  assert.equal(hb?.cat, '食費');
});

test('やることの「今日やる日か」(日数の数え方)', () => {
  const cs = [
    { freq: 'monthly', last_done: '2026-11-26' }, { freq: 'monthly', last_done: '2026-11-27' },
    { freq: 'weekly', last_done: '2026-12-19' }, { freq: 'weekly', last_done: '2026-12-20' },
    { freq: 'once' }, { freq: 'once', due: '2026-12-27' },
    { freq: 'daily', last_done: '2026-12-26' }, { weekdays: '5,6', last_done: '2026-12-01' },
  ];
  assert.deepEqual(cs.map(c => choreDue(c, '2026-12-26')), [true, false, true, false, true, false, false, true]);
});

test('そろそろ買う物(追加した日の間隔の真ん中の値で判断)', () => {
  const names = [
    { name: '牛乳', added_dates: ['2026-12-01', '2026-12-08', '2026-12-15'] },
    { name: '米', added_dates: ['2026-10-01', '2026-11-01', '2026-12-01'] },
    { name: '卵', added_dates: ['2026-12-20', '2026-12-22', '2026-12-24'] },
  ];
  assert.deepEqual(soonItems(names, [{ name: '卵', done: false }], '2026-12-26'), [{ name: '牛乳', every: 7, since: 11 }]);
});

test('お知らせの記録(activity)は、今の家のIDと文をそのまま activities に入れる', async () => {
  const { C, activity } = await import('../core.js');
  const calls = [], keep = { st: C.st, sb: C.sb };
  C.st = { me: { household_id: 'H1' } };
  C.sb = () => ({ from: t => ({ insert: row => { calls.push([t, row]); return Promise.resolve({}); } }) });
  activity('とりさんが買い物に行きます');
  Object.assign(C, keep);
  assert.deepEqual(calls, [['activities', { household_id: 'H1', message: 'とりさんが買い物に行きます' }]]);
});
