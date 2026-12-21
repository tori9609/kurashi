// お金と日付の計算の試験(2026-11-25 追加)。`node tools/check.mjs` から実行される。
// 精算の例は、実際に使いたい分け方(割り勘・7割負担・おごり・返してもらった額・端数だけ)から作った。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { C, toNum } from '../core.js';
import { payDate, perMonth, perYear } from '../features.js';
import { settle, shiftMonth } from '../kakeibo.js';
import { splitByCategory } from '../receipt.js';

const A = '11111111-1111-1111-1111-111111111111', B = '22222222-2222-2222-2222-222222222222';
const members = [{ user_id: A }, { user_id: B }];
const tx = (o) => ({ scope: 'shared', kind: 'expense', paid_by: A, amount: 1000, split: null, repaid_amount: 0, ...o });
function diffs(list) {
  C.st = { members, tx: list };
  const r = settle(), d = Object.fromEntries(r.bal.map(x => [x.m.user_id, Math.round(x.diff)]));
  assert.equal(d[A] + d[B], 0, '精算の差の合計は必ず0');
  return d;
}

test('全角や円・カンマが入っても数字として読む', () => {
  assert.equal(toNum('１,２００円'), 1200);
  assert.equal(toNum(''), 0);
});

test('支払日は月末を越えない(うるう年も)', () => {
  assert.equal(payDate('2026-02', 31), '2026-02-28');
  assert.equal(payDate('2028-02', 31), '2028-02-29');
  assert.equal(payDate('2026-04', 0), '2026-04-01');
});

test('年払いは月あたり12で割り、月払いは12倍が1年分', () => {
  assert.equal(perMonth({ cycle: 'yearly', amount: 12000 }), 1000);
  assert.equal(perYear({ cycle: 'monthly', amount: 500 }), 6000);
});

test('月の行き来は年をまたげる', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
});

test('割り勘:払った人が半分を受け取る', () => assert.deepEqual(diffs([tx({})]), { [A]: 500, [B]: -500 }));
test('相手が7割負担', () => assert.deepEqual(diffs([tx({ split: `u:${B}:70` })]), { [A]: 700, [B]: -700 }));
test('自分のおごりは精算なし', () => assert.deepEqual(diffs([tx({ split: `u:${A}:100` })]), { [A]: 0, [B]: 0 }));
test('1000円の支払いに820円返してもらって済み', () => assert.deepEqual(diffs([tx({ split: 'deal', repaid_amount: 820 })]), { [A]: 0, [B]: 0 }));
test('合計1212円のうち、相手は端数の12円だけ負担', () => assert.deepEqual(diffs([tx({ amount: 1212, split: `y:${B}:12` })]), { [A]: 12, [B]: -12 }));
test('収入と自分だけの支出は精算に入れない', () => {
  assert.deepEqual(diffs([tx({ kind: 'income' }), tx({ scope: 'personal' })]), { [A]: 0, [B]: 0 });
});

test('レシートの分類分け:合計は必ずレシートの金額に合う', () => {
  const items = [{ name: '牛乳', price: 200, category: '食費' }, { name: '洗剤', price: 300, category: '日用品' }];
  const r = splitByCategory(items, 540);   // 税などで40円の差
  assert.equal(r.reduce((a, x) => a + x.amount, 0), 540);
  assert.equal(r.find(x => x.category === '日用品').amount, 340);   // 差は金額の大きい分類に寄せる
  assert.deepEqual(splitByCategory([], 100), []);
});

// ---------- からだの記録の日付計算(2026-12-07) ----------
import { cycleStats, predict, dayMarks, shareItems, shareLines, addD, diffD } from '../cycle.js';
const P = (...ds) => ds.map(([s, e]) => ({ start_date: s, end_date: e || null }));

test('日付の足し引きは月・年・うるう年をまたげる', () => {
  assert.equal(addD('2026-12-30', 5), '2027-01-04');
  assert.equal(addD('2028-02-28', 1), '2028-02-29');
  assert.equal(diffD('2026-11-14', '2026-12-12'), 28);
});

test('周期の平均は最近6回まで、15〜60日の外(つけ忘れ)は数えない', () => {
  const st = cycleStats(P(['2026-06-01'], ['2026-06-30'], ['2026-07-28'], ['2026-10-20'], ['2026-11-19']), { def_cycle: 28 });
  assert.deepEqual(st.lens, [29, 28, 30]);   // 7/28→10/20 の84日は除く
  assert.equal(st.avg, 29);
  assert.equal(cycleStats([], { def_cycle: 30 }).avg, 30);   // 記録がないうちは設定の値
});

test('生理の日数は終わりの日を記録した回の平均、なければ設定の値', () => {
  assert.equal(cycleStats(P(['2026-10-01', '2026-10-05'], ['2026-10-29', '2026-11-04'])).periodLen, 6);   // 5日と7日
  assert.equal(cycleStats(P(['2026-10-01']), { def_len: 4 }).periodLen, 4);
});

test('次の予定日・排卵日の目安・妊娠しやすい時期・PMSを出す', () => {
  const pr = predict(P(['2026-10-17', '2026-10-21'], ['2026-11-14', '2026-11-18']), '2026-12-07', { def_cycle: 28, def_len: 5 });
  assert.equal(pr.st.avg, 28);
  assert.equal(pr.next.start, '2026-12-12');
  assert.equal(pr.next.end, '2026-12-16');
  assert.equal(pr.next.ov, '2026-11-28');           // 予定日の14日前
  assert.equal(pr.next.fertileStart, '2026-11-23');  // 排卵日の5日前から
  assert.equal(pr.next.fertileEnd, '2026-11-29');    // 1日後まで
  assert.equal(pr.next.pmsStart, '2026-12-05');      // 予定日の7日前から
  assert.equal(pr.list[1].start, '2027-01-09');      // 年をまたぐ
  assert.equal(pr.curDay, 24);
  assert.equal(pr.inPeriod, false);
});

test('予定日を過ぎたら遅れの日数、15日以上過ぎたら記録のつけ忘れとみて先へ送る', () => {
  const late = predict(P(['2026-11-01']), '2026-12-02', { def_cycle: 28 });
  assert.equal(late.next.start, '2026-11-29');
  assert.equal(late.late, 3);
  const stale = predict(P(['2026-09-01']), '2026-12-07', { def_cycle: 28 });
  assert.equal(stale.late, 0);
  assert.equal(stale.stale, true);
  assert.ok(stale.next.start >= '2026-12-07');
});

test('終わりを記録していなければ、開始から10日までは生理中とみる', () => {
  assert.equal(predict(P(['2026-12-03']), '2026-12-07').inPeriod, true);
  assert.equal(predict(P(['2026-12-03']), '2026-12-07').curDay, 5);
  assert.equal(predict(P(['2026-12-03', '2026-12-06']), '2026-12-07').inPeriod, false);
});

test('カレンダーの印:記録した生理・予定・妊娠しやすい時期', () => {
  const ps = P(['2026-10-17', '2026-10-21'], ['2026-11-14', '2026-11-18']), t = '2026-12-07', pr = predict(ps, t, {});
  assert.ok(dayMarks('2026-11-15', pr, t).has('per'));
  assert.ok(dayMarks('2026-12-13', pr, t).has('pred'));
  assert.ok(dayMarks('2026-11-28', pr, t).has('ov'));
  assert.ok(dayMarks('2026-11-25', pr, t).has('fer'));
  assert.ok(!dayMarks('2026-11-25', pr, t, { show_fertile: false }).has('fer'));
});

test('相手に見せる分は、見せるにした項目だけ(基本は何も見せない)', () => {
  const pr = predict(P(['2026-11-14', '2026-11-18']), '2026-12-07', {}), days = [{ date: '2026-12-07', pain: 2, mood: 'だるい', symptoms: ['腹痛'], memo: '秘密のメモ', temp: 36.5, pill: true }];
  assert.deepEqual(shareItems({}, pr, days, '2026-12-07'), {});
  const it = shareItems({ share_period: true, share_cond: true }, pr, days, '2026-12-07');
  assert.deepEqual(Object.keys(it).sort(), ['cond', 'period']);
  assert.ok(!JSON.stringify(it).includes('秘密のメモ'));   // メモは見せない
  assert.ok(!('temp' in it) && !('pill' in it) && !('fertile' in it));
  assert.match(shareLines(it, '2026-12-07')[0], /12\/12\(土\)ごろ/);
});

// ---------- AIのメンバー(Muse)は割り勘・精算に入れない(2026-12-07) ----------
test('精算は人のメンバーだけで割り、AIが払った人になっている支出は知らせる', () => {
  const M = '33333333-3333-3333-3333-333333333333';
  C.st = { members, tx: [tx({ amount: 3000 }), tx({ paid_by: M, amount: 900 })] };   // members は人だけ(app.js が Muse を外す)
  const r = settle(), d = Object.fromEntries(r.bal.map(x => [x.m.user_id, Math.round(x.diff)]));
  assert.equal(r.bal.length, 2);
  assert.equal(d[A], 3000 - 1950);   // 3900円を2人で割る(3人では割らない)
  assert.equal(r.stray.length, 1);
});

test('遊び代は「交際費」に分ける(イオンシネマは食費にしない)(2026-12-07)', async () => {
  const { guessCat } = await import('../kakeibo.js');
  C.st = { tx: [] };
  assert.equal(guessCat('イオンシネマ岡崎'), '交際費');
  assert.equal(guessCat('カラオケまねきねこ'), '交際費');
  assert.equal(guessCat('イオン岡崎店'), '食費');
});

test('前回までと同じ設定:似たお店の最近3件のうち2件以上でそろった値だけを使う(2026-12-07)', async () => {
  const { habitFor } = await import('../kakeibo.js');
  const r = (shop, date, o = {}) => ({ shop, date, category: '日用品', scope: 'shared', split: null, paid_by: A, kind: 'expense', ...o });
  const hist = [r('スギ薬局 岡崎店', '2026-12-01'), r('スギ薬局岡崎店', '2026-11-20', { paid_by: B }), r('スギ薬局 岡崎店', '2026-11-02', { split: 'u:' + A + ':70' }), r('スギ薬局', '2026-10-01', { category: '医療' })];
  const hb = habitFor('ｽｷﾞ薬局 岡崎店', hist, members);
  assert.equal(hb.n, 3);                 // 最近の3件だけ
  assert.equal(hb.cat, '日用品');
  assert.equal(hb.scope, 'shared');
  assert.equal(hb.split, 'equal');       // 割り勘が2件(空は割り勘)
  assert.equal(hb.who, A);               // A が2件
  assert.equal(habitFor('スギ薬局', [hist[0]], members), null);   // 1件だけでは決めない
  const mine = [r('デイ-エムエムドットコム', '2026-12-02', { scope: 'private', category: '趣味' }), r('デイエムエムドットコム', '2026-11-02', { scope: 'private', category: '趣味' })];
  const h2 = habitFor('デイ-エムエムドットコム', mine, members);
  assert.equal(h2.scope, 'private'); assert.equal(h2.split, null); assert.equal(h2.cat, '趣味');
  assert.equal(habitFor('どこか', [r('どこか', '2026-12-01', { paid_by: 'muse' }), r('どこか', '2026-11-01', { paid_by: 'muse' })], members).who, null);   // 人でない払った人は使わない
});

// 週の始まり(2026-12-21 追加)。どのカレンダーも leadDays / weekOrder で並べる
import { leadDays, weekOrder } from '../core.js';
test('週の始まりに合わせて、1日の前に空けるマスと曜日の並びが変わる', () => {
  // 2026年12月1日は火曜日
  assert.equal(leadDays(2026, 11, 0), 2, '日曜始まりなら日・月の2マス空ける');
  assert.equal(leadDays(2026, 11, 1), 1, '月曜始まりなら月の1マス空ける');
  // 2026年2月1日は日曜日
  assert.equal(leadDays(2026, 1, 0), 0);
  assert.equal(leadDays(2026, 1, 1), 6, '月曜始まりで1日が日曜なら6マス空ける');
  assert.deepEqual(weekOrder(0), [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(weekOrder(1), [1, 2, 3, 4, 5, 6, 0]);
});
