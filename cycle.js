// ふたりの暮らし帳:からだの記録(生理日の記録・予測、体調、基礎体温、ピル)(2026-12-07)
// ・記録は本人だけが読み書きできる。相手に見えるのは、本人が「見せる」にした項目だけ(基本は見せない)。
// ・予測は過去の周期の平均から出す目安。避妊には使えない。
// ・計算(cycleStats・predict・dayMarks・shareItems・plan)は画面と切り離し、tests/money.test.mjs で確かめる。
import { C, DAY_MS, W, closeBtn, field, h, ic, sb, sheetWrap, wdClass, weekOrder, weekStart } from './core.js';
import { museMail } from './muse.js';

// ---------- 日付(YYYY-MM-DD の文字のまま計算する。時差でずれないように) ----------
export const addD = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const diffD = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY_MS);
const WD = '日月火水木金土';
export const mdw = s => { const d = new Date(s + 'T00:00:00Z'); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${WD[d.getUTCDay()]})`; };
const avg = a => a.reduce((x, y) => x + y, 0) / a.length;

// ---------- 計算 ----------
// 周期のまとめ。周期(開始日から次の開始日まで)は15〜60日だけを数える(記録のつけ忘れで極端な値になるのを除く)
export function cycleStats(periods, set = {}) {
  const ps = [...(periods || [])].filter(p => p.start_date).sort((a, b) => a.start_date.localeCompare(b.start_date));
  const lens = [];
  for (let i = 1; i < ps.length; i++) { const d = diffD(ps[i - 1].start_date, ps[i].start_date); if (d >= 15 && d <= 60) lens.push(d); }
  const recent = lens.slice(-6);
  const durs = ps.filter(p => p.end_date).map(p => diffD(p.start_date, p.end_date) + 1).filter(d => d >= 1 && d <= 14).slice(-6);
  return {
    ps, lens, recent, count: ps.length,
    avg: recent.length ? Math.round(avg(recent)) : (set.def_cycle || 28),
    periodLen: durs.length ? Math.round(avg(durs)) : (set.def_len || 5),
    min: recent.length ? Math.min(...recent) : null, max: recent.length ? Math.max(...recent) : null,
    // 目安:周期が25〜38日の外にある、または最近の周期の差が7日以上(3回以上の記録があるときだけ見る)
    irregular: recent.length >= 3 && (Math.max(...recent) - Math.min(...recent) >= 7 || recent.some(d => d < 25 || d > 38)),
  };
}
// 予測。次の予定日から n 回分を出す。予定日を過ぎても14日以内なら「遅れ」とし、それより過ぎたら記録のつけ忘れとみて先へ送る
export function predict(periods, today, set = {}, n = 3) {
  const st = cycleStats(periods, set);
  if (!st.ps.length) return { st, none: true, list: [] };
  const last = st.ps.at(-1), curDay = diffD(last.start_date, today) + 1;
  const inPeriod = curDay >= 1 && (last.end_date ? today <= last.end_date : curDay <= 10);
  let next = addD(last.start_date, st.avg), late = 0, stale = false;
  if (today > next) {
    late = diffD(next, today);
    if (late > 14) { while (next < today) next = addD(next, st.avg); late = 0; stale = true; }
  }
  const list = [];
  for (let i = 0; i < n; i++) {
    const s = addD(next, i * st.avg), ov = addD(s, -14);
    list.push({ start: s, end: addD(s, st.periodLen - 1), ov, fertileStart: addD(ov, -5), fertileEnd: addD(ov, 1), pmsStart: addD(s, -7), pmsEnd: addD(s, -1) });
  }
  return { st, last, curDay, inPeriod, late, stale, next: list[0], list };
}
// カレンダーの印:per=記録した生理、pred=予測の生理、fer=妊娠しやすい時期、ov=排卵日の目安、pms=PMSの時期
export function dayMarks(ds, pr, today, set = {}) {
  const m = new Set();
  if (!pr || pr.none) return m;
  for (const p of pr.st.ps) {
    const end = p.end_date || (p === pr.last && pr.inPeriod ? (today < addD(p.start_date, pr.st.periodLen - 1) ? addD(p.start_date, pr.st.periodLen - 1) : today) : addD(p.start_date, pr.st.periodLen - 1));
    if (ds >= p.start_date && ds <= end) m.add('per');
  }
  // 今の周期(最後の開始日から次の予定日まで)と、その先の予測
  for (const c of pr.list) {
    if (!m.has('per') && ds >= c.start && ds <= c.end && ds >= today) m.add('pred');
    if (set.show_fertile !== false) { if (ds >= c.fertileStart && ds <= c.fertileEnd && ds > pr.last.start_date) m.add('fer'); if (ds === c.ov && ds > pr.last.start_date) m.add('ov'); }
    if (ds >= c.pmsStart && ds <= c.pmsEnd && ds > pr.last.start_date) m.add('pms');
  }
  if (m.has('per')) { m.delete('pred'); m.delete('pms'); }
  return m;
}
// 通知係が読む予測(cycle_plan の1行)
export function planRow(pr) {
  if (!pr || pr.none) return { last_start: null, next_start: null, next_end: null, pms_start: null, fertile_start: null, fertile_end: null, ovulation: null, cycle_len: null };
  const n = pr.next;
  return { last_start: pr.last.start_date, next_start: n.start, next_end: n.end, pms_start: n.pmsStart, fertile_start: n.fertileStart, fertile_end: n.fertileEnd, ovulation: n.ov, cycle_len: pr.st.avg };
}
// 相手に見せる分。本人が「見せる」にした項目だけを入れる(メモ・量・ほかの項目は入れない)
export function shareItems(set, pr, days, today) {
  const it = {};
  if (!set || !pr || pr.none) return it;
  if (set.share_period) it.period = { next_start: pr.next.start, next_end: pr.next.end, in_period: !!pr.inPeriod };
  if (set.share_pms) it.pms = { start: pr.next.pmsStart, end: pr.next.pmsEnd };
  if (set.share_fertile && set.show_fertile !== false) it.fertile = { start: pr.next.fertileStart, end: pr.next.fertileEnd, ov: pr.next.ov };
  const recent = (days || []).filter(d => d.date <= today && d.date > addD(today, -3));
  if (set.share_cond) it.cond = recent.filter(d => d.pain != null || d.mood || d.symptoms?.length).map(d => ({ date: d.date, pain: d.pain, mood: d.mood || null, symptoms: d.symptoms || [] }));
  if (set.share_temp && set.show_temp !== false) it.temp = (days || []).filter(d => d.temp != null && d.date > addD(today, -30)).map(d => [d.date, Number(d.temp)]);
  if (set.share_pill && set.show_pill) it.pill = { today: !!(days || []).find(d => d.date === today)?.pill };
  return it;
}
// 相手の画面に出す文(共有された分から)
export function shareLines(items, today) {
  const L = [];
  const p = items?.period;
  if (p) L.push(p.in_period ? '今は生理中です' : `次の生理予定日 ${mdw(p.next_start)}ごろ${p.next_start > today ? `(あと${diffD(today, p.next_start)}日)` : ''}`);
  const q = items?.pms;
  if (q) L.push(today >= q.start && today <= q.end ? '今はPMS(生理前の不調)が出やすい時期です' : `PMSが出やすい時期 ${mdw(q.start)}〜`);
  const f = items?.fertile;
  if (f) L.push(today >= f.start && today <= f.end ? '今は妊娠しやすい時期(目安)です' : `妊娠しやすい時期(目安) ${mdw(f.start)}〜${mdw(f.end)}`);
  for (const c of items?.cond || []) L.push(`${mdw(c.date)} 体調:${[PAIN[c.pain] ? '痛み ' + PAIN[c.pain] : '', c.mood || '', ...(c.symptoms || [])].filter(Boolean).join('・')}`);
  if (items?.temp?.length) { const t = items.temp.at(-1); L.push(`基礎体温 ${t[1].toFixed(2)}℃(${mdw(t[0])})`); }
  if (items?.pill) L.push(items.pill.today ? '今日のピル:飲みました' : '今日のピル:まだ記録がありません');
  return L;
}

// ---------- 選べる項目 ----------
export const FLOW = { spot: '少し', light: '少なめ', medium: 'ふつう', heavy: '多い' };
export const PAIN = ['なし', '少し', 'つらい', 'とてもつらい'];
export const MOODS = ['ふつう', '元気', 'いらいら', '落ちこみ', '不安', 'だるい'];
export const SYMPTOMS = ['腹痛', '腰痛', '頭痛', '胸のはり', 'むくみ', '眠い', '肌あれ', '食欲が増える', '吐き気', 'おりもの'];
const SHARE = [['share_period', '生理予定日・生理中かどうか'], ['share_pms', 'PMSの時期'], ['share_fertile', '妊娠しやすい時期(目安)'], ['share_cond', '体調(痛み・気分・症状。メモは見せません)'], ['share_temp', '基礎体温'], ['share_pill', 'ピルを飲んだか']];
export const DEFAULT_SET = { enabled: true, show_fertile: true, show_temp: true, show_pill: false, def_cycle: 28, def_len: 5, remind_days: 5, remind_period: true, remind_pms: true, remind_late: true, remind_pill: false, pill_time: null, discreet: true, viewers: [], share_period: false, share_pms: false, share_fertile: false, share_cond: false, share_temp: false, share_pill: false };

// ---------- 読み込みと保存 ----------
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const cy = () => (C.st.cy ||= { set: null, periods: [], days: [], shared: [], m: today().slice(0, 7) });
// まだ SQL(追加分28)を流していなくても、ほかの画面は動くようにする
export async function loadCycle() {
  const c = cy(), me = C.st.me.user_id;
  const [s, sh] = await Promise.all([sb().from('cycle_settings').select('*').eq('owner', me).maybeSingle(), sb().from('cycle_share').select('*').neq('owner', me)]);
  c.ready = !s.error; c.set = s.data || null; c.shared = sh.error ? [] : sh.data || [];
  if (c.set?.enabled) {
    const [p, d] = await Promise.all([sb().from('cycle_periods').select('*').eq('owner', me).order('start_date'),
      sb().from('cycle_days').select('*').eq('owner', me).gte('date', addD(today(), -400)).order('date')]);
    c.periods = p.data || []; c.days = d.data || [];
    syncCycle().catch(() => {});   // 開くたびに予測を新しくし、通知係と相手に見せる分を更新する
  }
}
export const cyPred = () => { const c = cy(); return predict(c.periods, today(), c.set || DEFAULT_SET); };
async function syncCycle() {
  const c = cy(), set = c.set; if (!set) return;
  const pr = cyPred(), base = { owner: C.st.me.user_id, household_id: h(), updated_at: new Date().toISOString() };
  await sb().from('cycle_plan').upsert({ ...base, ...planRow(pr) }, { onConflict: 'owner' });
  const items = shareItems(set, pr, c.days, today()), viewers = (set.viewers || []).filter(u => C.st.members.some(m => m.user_id === u));
  if (viewers.length && Object.keys(items).length) await sb().from('cycle_share').upsert({ ...base, viewers, items }, { onConflict: 'owner' });
  else await sb().from('cycle_share').delete().eq('owner', C.st.me.user_id);
}
async function reloadCycle() { await loadCycle(); C.render(); }

// ---------- 画面:ホームのカード ----------
export function bodyHomeHtml() {
  const c = C.st.cy; if (!c) return '';
  const own = c.set?.enabled ? (() => {
    const pr = cyPred(), t = today();
    const head = pr.none ? 'まだ記録がありません。生理が始まった日を記録すると、次の予定日を出します'
      : pr.inPeriod ? `生理 ${pr.curDay}日目` : pr.late ? `予定日(${mdw(pr.next.start)})を${pr.late}日過ぎています`
      : `次の生理予定日まで あと${diffD(t, pr.next.start)}日(${mdw(pr.next.start)}ごろ)`;
    return `<a class="row" href="#body">${ic('cycle', 'lead')}<span class="main"><span class="name">${head}</span><span class="sub">からだの記録(自分だけ)</span></span>${ic('right')}</a>`;
  })() : '';
  const t = today();
  const others = (c.shared || []).map(s => { const L = shareLines(s.items, t); return L.length ? `<div class="row">${ic('cycle', 'lead')}<span class="main"><span class="name">${C.esc(C.nameOf(s.owner))}さんから共有</span>${L.map(l => `<span class="sub">${C.esc(l)}</span>`).join('')}</span></div>` : ''; }).join('');
  if (!own && !others) return '';
  return `<section class="card list"><h2 class="group-title">${ic('cycle')}からだ</h2>${own}${others}</section>`;
}

// ---------- 画面:からだの記録 ----------
const dot = cls => `<i class="cy-${cls}"></i>`;
function monthGrid(c, pr, set) {
  const [y, m] = c.m.split('-').map(Number), first = `${c.m}-01`, ws = weekStart(), startW = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() - ws + 7) % 7, days = new Date(Date.UTC(y, m, 0)).getUTCDate(), t = today();
  const rec = new Set((c.days || []).filter(d => d.pain != null || d.mood || d.symptoms?.length || d.temp != null || d.memo || d.flow || d.pill).map(d => d.date));
  let cells = weekOrder(ws).map(d => `<span class="wd${wdClass(d)}">${W[d]}</span>`).join('') + '<span></span>'.repeat(startW);
  for (let i = 0; i < days; i++) {
    const ds = addD(first, i), mk = dayMarks(ds, pr, t, set);
    cells += `<button class="cy-day ${[...mk].join(' ')}${ds === t ? ' today' : ''}" data-act="cyDay" data-d="${ds}" aria-label="${mdw(ds)}${mk.has('per') ? ' 生理' : mk.has('pred') ? ' 生理予定' : ''}">
      <span>${i + 1}</span>${rec.has(ds) ? '<b></b>' : ''}</button>`;
  }
  return `<div class="cal-head"><button class="iconbtn" data-act="cyMonth" data-n="-1" aria-label="前の月">${ic('left')}</button><b>${y}年${m}月</b><button class="iconbtn" data-act="cyMonth" data-n="1" aria-label="次の月">${ic('right')}</button></div>
    <div class="cy-cal">${cells}</div>
    <p class="cy-legend muted">${dot('per')}生理 ${dot('pred')}予定 ${set.show_fertile !== false ? `${dot('fer')}妊娠しやすい時期 ${dot('ov')}排卵日の目安 ` : ''}${dot('pms')}PMS</p>`;
}
function tempChart(days) {
  const pts = days.filter(d => d.temp != null && d.date > addD(today(), -60)).map(d => [d.date, Number(d.temp)]);
  if (pts.length < 2) return '<p class="muted">2日以上記録すると、グラフになります。毎朝、起き上がる前に測るのが目安です。</p>';
  const lo = Math.min(35.8, ...pts.map(p => p[1])), hi = Math.max(37.2, ...pts.map(p => p[1])), W = 320, H = 120, x0 = pts[0][0], span = Math.max(1, diffD(x0, pts.at(-1)[0]));
  const X = d => 8 + diffD(x0, d) / span * (W - 16), Y = v => 8 + (hi - v) / (hi - lo) * (H - 16);
  const line = pts.map(p => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ');
  return `<svg class="cy-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="基礎体温のグラフ(最近60日)">
    <line x1="0" x2="${W}" y1="${Y(36.7)}" y2="${Y(36.7)}" class="ref"/><text x="${W - 4}" y="${Y(36.7) - 3}" text-anchor="end">36.7</text>
    <polyline points="${line}"/>${pts.map(p => `<circle cx="${X(p[0]).toFixed(1)}" cy="${Y(p[1]).toFixed(1)}" r="2.4"/>`).join('')}</svg>
    <p class="muted">最後 ${pts.at(-1)[1].toFixed(2)}℃(${mdw(pts.at(-1)[0])})</p>`;
}
export function viewBody() {
  const c = cy(), esc = C.esc;
  if (!c.ready) return `<main class="screen"><div class="head"><div><small><a href="#home" class="back">${ic('left')}ホーム</a></small><h1>からだの記録</h1></div></div>
    <section class="card"><p class="muted">データベースの準備(SQL 追加分28)がまだです。GitHubに上げると自動で反映されます。</p></section></main>`;
  if (!c.set?.enabled) return `<main class="screen"><div class="head"><div><small><a href="#home" class="back">${ic('left')}ホーム</a></small><h1>からだの記録</h1></div></div>
    <section class="card stack"><p style="margin:0">生理日・体調・基礎体温・ピルを記録して、次の生理予定日やPMSの時期を予測します。</p>
    <p class="muted">記録は自分だけが見られます。相手に見せるかどうかは、あとから項目ごとに選べます(はじめは全部「見せない」)。</p>
    <button class="btn primary" data-act="cyEnable">からだの記録を使う</button></section></main>`;
  const set = c.set, pr = cyPred(), t = today();
  const status = pr.none ? '<p style="margin:0">生理が始まった日を記録すると、次の予定日を出します。前回の開始日がわかれば、カレンダーの日付を押して記録してください。</p>'
    : `<p class="cy-big">${pr.inPeriod ? `生理 <b>${pr.curDay}</b>日目` : pr.late ? `予定日を <b>${pr.late}</b>日過ぎています` : `次の生理まで あと<b>${diffD(t, pr.next.start)}</b>日`}</p>
       <p class="muted">${pr.inPeriod ? `終わったら「生理が終わった」を押してください` : `予定日 ${mdw(pr.next.start)}ごろ・周期 ${pr.curDay}日目`}${pr.stale ? '(しばらく記録がないため、先の予定日を出しています)' : ''}</p>`;
  const mainBtn = !pr.none && pr.inPeriod && !pr.last.end_date
    ? `<button class="btn primary" data-act="cyEnd" data-d="${t}">生理が終わった(今日)</button>`
    : `<button class="btn primary" data-act="cyStart" data-d="${t}">生理が始まった(今日)</button>`;
  const fut = pr.none ? '' : `<section class="card list"><h2 class="group-title">${ic('cal')}これからの予定(目安)</h2>
    ${pr.list.map((x, i) => `<div class="row"><span class="main"><span class="name">生理予定 ${mdw(x.start)}〜${mdw(x.end)}</span>
      <span class="sub">PMS ${mdw(x.pmsStart)}〜${set.show_fertile !== false ? `・妊娠しやすい時期 ${mdw(x.fertileStart)}〜${mdw(x.fertileEnd)}(排卵日の目安 ${mdw(x.ov)})` : ''}</span></span>${i === 0 ? '<span class="tag">次</span>' : ''}</div>`).join('')}
    <p class="muted hint" style="padding:8px 0">予測は過去の周期の平均から出した目安です。避妊には使えません。体調が気になるときは婦人科に相談してください。</p></section>`;
  const st = pr.st, hist = [...st.ps].reverse().slice(0, 12);
  const stats = `<section class="card list"><h2 class="group-title">${ic('chart')}周期</h2>
    <div class="row"><span class="main"><span class="name">平均の周期 ${st.avg}日・生理の日数 ${st.periodLen}日</span>
      <span class="sub">${st.recent.length ? `最近${st.recent.length}回の周期 ${st.min}〜${st.max}日` : `記録が2回たまるまでは、設定の${set.def_cycle}日で計算します`}</span></span></div>
    ${st.irregular ? `<p class="banner warn" role="status">周期がばらつきがちです(目安:25〜38日、差は6日以内)。続くようなら婦人科に相談すると安心です。</p>` : ''}
    ${hist.map((p, i) => { const next = st.ps[st.ps.length - i], len = next ? diffD(p.start_date, next.start_date) : null;
      return `<div class="row"><span class="main"><span class="name">${mdw(p.start_date)}${p.end_date ? '〜' + mdw(p.end_date) : '〜(記録中)'}</span>
        <span class="sub">${p.end_date ? diffD(p.start_date, p.end_date) + 1 + '日間' : ''}${len ? `・周期 ${len}日` : ''}</span></span>
        <button class="pill" data-act="cyDel" data-id="${p.id}" aria-label="${mdw(p.start_date)}の記録を消す">消す</button></div>`; }).join('')}
    ${st.ps.length ? '<button class="btn text" data-act="cyCsv">周期の一覧を書き出す(受診のときに)</button>' : ''}</section>`;
  const temp = set.show_temp !== false ? `<section class="card stack"><h2 class="group-title" style="margin:0">${ic('chart')}基礎体温</h2>${tempChart(c.days)}</section>` : '';
  const todayRow = c.days.find(d => d.date === t);
  const pill = set.show_pill ? `<section class="card stack"><h2 class="group-title" style="margin:0">ピル</h2>
    <button class="btn${todayRow?.pill ? ' green' : ''}" data-act="cyPill" aria-pressed="${!!todayRow?.pill}">${todayRow?.pill ? `${ic('tick')}今日は飲みました` : '今日のピルを飲んだ'}</button></section>` : '';
  const sharedTo = (set.viewers || []).map(u => C.nameOf(u)), shareOn = SHARE.filter(([k]) => set[k]).map(([, l]) => l.split('(')[0]);
  return `<main class="screen">
  <div class="head"><div><small><a href="#home" class="back">${ic('left')}ホーム</a></small><h1>からだの記録</h1></div>
    <div class="nav"><button class="iconbtn" data-act="cySet" aria-label="からだの記録の設定">${ic('edit')}</button></div></div>
  <section class="card stack">${status}${mainBtn}<button class="btn" data-act="cyDay" data-d="${t}">今日の体調を記録</button></section>
  <section class="card stack">${monthGrid(c, pr, set)}<p class="muted hint">日付を押すと、その日の記録や、生理の開始・終了を入れられます。</p></section>
  ${fut}${stats}${temp}${pill}
  <section class="card stack"><h2 class="group-title" style="margin:0">${ic('mail')}Museに頼む</h2>
    <p class="muted hint">次の予定日などをMuseに伝え、Museからも知らせてもらいます。送った内容はMeta(Muse)に渡ります。</p>
    <button class="btn" data-act="cyMuse">予定日をMuseに伝える</button></section>
  <p class="muted" style="text-align:center;font-size:0.8125rem">${sharedTo.length && shareOn.length ? `${esc(sharedTo.join('・'))}さんに見せている項目:${esc(shareOn.join('・'))}` : '相手には何も見せていません'}</p>
  </main>`;
}

// ---------- シート ----------
const chips = (name, opts, sel, type = 'radio') => `<div class="chips">${opts.map(([v, l]) => `<label><input type="${type}" name="${name}" value="${C.esc(v)}" ${(Array.isArray(sel) ? sel.includes(v) : sel === v) ? 'checked' : ''}><span>${C.esc(l)}</span></label>`).join('')}</div>`;
export function cyDayHtml() {
  const c = cy(), s = C.st.sheet, ds = s.d, d = c.days.find(x => x.date === ds) || {}, set = c.set || DEFAULT_SET;
  const pr = cyPred(), inPer = dayMarks(ds, pr, today(), set).has('per'), started = c.periods.find(p => p.start_date === ds);
  return sheetWrap(`${mdw(ds)}の記録`, `<form class="stack" data-form="cyDay" novalidate>
    <div class="two">${started ? `<button class="btn" type="button" data-act="cyDel" data-id="${started.id}">この日の開始を取り消す</button>`
      : `<button class="btn" type="button" data-act="cyStart" data-d="${ds}">この日に始まった</button>`}
      <button class="btn" type="button" data-act="cyEnd" data-d="${ds}" ${inPer || pr.last ? '' : 'disabled'}>この日に終わった</button></div>
    ${field('cyFlow', '量', chips('cyFlow', [['', '記録しない'], ...Object.entries(FLOW)], d.flow || ''))}
    ${field('cyPain', '痛み', chips('cyPain', [['', '記録しない'], ...PAIN.map((l, i) => [String(i), l])], d.pain == null ? '' : String(d.pain)))}
    ${field('cyMood', '気分', chips('cyMood', [['', '記録しない'], ...MOODS.map(m => [m, m])], d.mood || ''))}
    ${field('cySym', '体調(いくつでも)', chips('cySym', SYMPTOMS.map(x => [x, x]), d.symptoms || [], 'checkbox'))}
    ${set.show_temp !== false ? field('cyTemp', '基礎体温(℃)', `<input id="cyTemp" type="text" inputmode="decimal" placeholder="例:36.45" value="${d.temp ?? ''}">`) : ''}
    ${set.show_pill ? `<label class="switch"><input type="checkbox" id="cyPillIn" ${d.pill ? 'checked' : ''}><span>ピルを飲んだ</span></label>` : ''}
    ${field('cyMemo', 'メモ(自分だけ)', `<input id="cyMemo" type="text" maxlength="200" value="${C.esc(d.memo || '')}" placeholder="例:薬を飲んだ、受診した">`)}
    <p class="err" id="err" hidden></p>
    <button class="btn primary" type="submit">保存</button>${closeBtn('やめる')}</form>`);
}
export function cySetHtml() {
  const set = { ...DEFAULT_SET, ...(cy().set || {}) }, me = C.st.me.user_id;
  const sw = (k, l) => `<label class="switch"><input type="checkbox" id="cs_${k}" ${set[k] ? 'checked' : ''}><span>${l}</span></label>`;
  const others = C.st.members.filter(m => m.user_id !== me);
  return sheetWrap('からだの記録の設定', `<form class="stack" data-form="cySet" novalidate>
    <h3 class="sub-title">出す項目</h3>${sw('show_fertile', '妊娠しやすい時期・排卵日の目安')}${sw('show_temp', '基礎体温')}${sw('show_pill', 'ピル')}
    <h3 class="sub-title">記録が少ないうちの目安</h3>
    <div class="two">${field('cs_def_cycle', '周期(日)', `<input id="cs_def_cycle" type="number" inputmode="numeric" min="15" max="60" value="${set.def_cycle}">`)}
      ${field('cs_def_len', '生理の日数', `<input id="cs_def_len" type="number" inputmode="numeric" min="1" max="14" value="${set.def_len}">`)}</div>
    <h3 class="sub-title">お知らせ(この端末で通知を受け取っているとき。お知らせ箱にも残ります)</h3>
    ${sw('remind_period', '生理予定日の前に知らせる')}
    ${field('cs_remind_days', '何日前に知らせるか', `<input id="cs_remind_days" type="number" inputmode="numeric" min="0" max="14" value="${set.remind_days}">`)}
    ${sw('remind_pms', 'PMSの時期に入ったら知らせる')}${sw('remind_late', '予定日を3日過ぎたら知らせる')}
    ${sw('remind_pill', 'ピルの時間を知らせる')}
    ${field('cs_pill_time', 'ピルの時刻', `<input id="cs_pill_time" type="time" value="${(set.pill_time || '').slice(0, 5)}">`)}
    ${sw('discreet', '通知の文をぼかす(ロック画面には「からだの記録にお知らせがあります」とだけ出す)')}
    <h3 class="sub-title">相手に見せる(はじめは全部見せない)</h3>
    <p class="muted hint">見せる人と項目の両方を選んだときだけ、その人のホームに出ます。メモは見せません。</p>
    ${others.length ? `<div class="chips">${others.map(m => `<label><input type="checkbox" name="csViewer" value="${m.user_id}" ${(set.viewers || []).includes(m.user_id) ? 'checked' : ''}><span>${C.esc(m.display_name)}</span></label>`).join('')}</div>` : '<p class="muted">ほかのメンバーがいません</p>'}
    ${SHARE.map(([k, l]) => sw(k, l)).join('')}
    <p class="err" id="err" hidden></p>
    <button class="btn primary" type="submit">保存</button>${closeBtn('やめる')}
    <button class="btn danger" type="button" data-act="cyDisable">からだの記録を使わない(記録は残ります)</button></form>`);
}
export function cyMuseHtml() {
  const pr = cyPred(), set = cy().set || DEFAULT_SET;
  if (pr.none) return sheetWrap('Museに伝える', `<p class="muted">まだ予定日を出せません。生理が始まった日を記録してください。</p>${closeBtn()}`);
  const n = pr.next, opts = [['period', `生理予定日 ${mdw(n.start)}ごろ(${set.remind_days}日前に知らせてもらう)`, true], ['pms', `PMSの時期 ${mdw(n.pmsStart)}〜`, true],
    ...(set.show_fertile !== false ? [['fertile', `妊娠しやすい時期(目安) ${mdw(n.fertileStart)}〜${mdw(n.fertileEnd)}`, false]] : []),
    ...(set.show_pill && set.pill_time ? [['pill', `毎日${set.pill_time.slice(0, 5)}にピルの時間`, false]] : [])];
  return sheetWrap('予定日をMuseに伝える', `<form class="stack" data-form="cyMuse" novalidate>
    <p class="muted hint">選んだ内容だけを、あなたのMuseにメールで頼みます。Museが日にちになったら知らせてくれます。送った内容はMeta(Muse)に渡ります。</p>
    ${opts.map(([k, l, on]) => `<label class="switch"><input type="checkbox" name="cyMuseK" value="${k}" ${on ? 'checked' : ''}><span>${l}</span></label>`).join('')}
    ${field('museTo', 'Museのメールアドレス', `<input id="museTo" type="email" inputmode="email" autocomplete="off" placeholder="例:○○@muse.ai" value="${C.esc(localStorage.getItem('kurashi.museMail') || '')}">`)}
    <p class="err" id="err" hidden></p>
    <button class="btn primary" type="submit">${ic('mail')}メールでMuseに頼む</button>${closeBtn('やめる')}</form>`);
}

// ---------- 操作 ----------
const vals = name => [...document.querySelectorAll(`input[name="${name}"]:checked`)].map(x => x.value);
const one = name => vals(name)[0] ?? '';
const v = id => (document.getElementById(id)?.value ?? '').trim();
const on = id => !!document.getElementById(id)?.checked;
const bad = m => { const e = document.getElementById('err'); if (e) { e.textContent = m; e.hidden = false; } return true; };
function saveCsvFile(rows, name) {
  const text = '﻿' + rows.map(r => r.map(x => `"${String(x ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const file = new File([text], name, { type: 'text/csv' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) return navigator.share({ files: [file] }).catch(() => {});
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click();
}
export async function cySubmit(f) {
  const c = cy(), me = C.st.me.user_id, run = C.run;
  if (f === 'cyDay') {
    const ds = C.st.sheet.d, tRaw = v('cyTemp').replace(/[０-９．]/g, x => x === '．' ? '.' : String.fromCharCode(x.charCodeAt(0) - 0xFEE0));
    const temp = tRaw ? Number(tRaw) : null;
    if (temp != null && !(temp >= 34 && temp <= 42)) return bad('基礎体温は 36.45 のように入れてください');
    const pain = one('cyPain'), row = { owner: me, household_id: h(), date: ds, flow: one('cyFlow') || null, pain: pain === '' ? null : Number(pain), mood: one('cyMood') || null,
      symptoms: vals('cySym'), temp, pill: document.getElementById('cyPillIn') ? on('cyPillIn') : (c.days.find(d => d.date === ds)?.pill ?? null), memo: v('cyMemo') || null, updated_at: new Date().toISOString() };
    const empty = !row.flow && row.pain == null && !row.mood && !row.symptoms.length && row.temp == null && !row.pill && !row.memo;
    if (empty) await run(sb().from('cycle_days').delete().eq('owner', me).eq('date', ds), '記録を消しました');
    else await run(sb().from('cycle_days').upsert(row, { onConflict: 'owner,date' }), '記録しました');
    C.st.sheet = null; await reloadCycle(); return true;
  }
  if (f === 'cySet') {
    const num = (id, lo, hi, def) => { const n = Number(v(id)); return Number.isFinite(n) && n >= lo && n <= hi ? Math.round(n) : def; };
    const row = { owner: me, household_id: h(), enabled: true, updated_at: new Date().toISOString(),
      def_cycle: num('cs_def_cycle', 15, 60, 28), def_len: num('cs_def_len', 1, 14, 5), remind_days: num('cs_remind_days', 0, 14, 5), pill_time: v('cs_pill_time') || null, viewers: vals('csViewer') };
    for (const k of ['show_fertile', 'show_temp', 'show_pill', 'remind_period', 'remind_pms', 'remind_late', 'remind_pill', 'discreet', ...SHARE.map(x => x[0])]) row[k] = on('cs_' + k);
    if (row.remind_pill && !row.pill_time) return bad('ピルの時間を知らせるときは、時刻を入れてください');
    const sharing = row.viewers.length && SHARE.some(([k]) => row[k]);
    await run(sb().from('cycle_settings').upsert(row, { onConflict: 'owner' }), sharing ? `保存しました。${row.viewers.map(u => C.nameOf(u)).join('・')}さんに、選んだ項目が見えます` : '保存しました(相手には何も見せていません)');
    C.st.sheet = null; await reloadCycle(); return true;
  }
  if (f === 'cyMuse') {
    const to = v('museTo'), ks = vals('cyMuseK'), set = c.set || DEFAULT_SET, n = cyPred().next;
    if (!/^[^@\s]+@[^@\s]+$/.test(to)) return bad('Museのメールアドレスを入れてください');
    if (!ks.length) return bad('伝える内容を1つ以上選んでください');
    try { localStorage.setItem('kurashi.museMail', to); } catch { /* 覚えられなくても送る */ }
    const L = { period: `・${addD(n.start, -set.remind_days)}(${mdw(addD(n.start, -set.remind_days))})に「生理予定日(${mdw(n.start)}ごろ)の${set.remind_days}日前です」と知らせてください。`,
      pms: `・${n.pmsStart}(${mdw(n.pmsStart)})に「今日からPMSが出やすい時期です」と知らせてください。`,
      fertile: `・${n.fertileStart}〜${n.fertileEnd} は妊娠しやすい時期(目安)です。始まる日に知らせてください。`,
      pill: `・毎日${(set.pill_time || '').slice(0, 5)}に「ピルの時間です」と知らせてください。`};
    const body = ['Museへのお願い(暮らし帳から送信)', '', '私のからだの記録の予定です。次の日にちになったら、Museのアプリで私に知らせてください。', ...ks.map(k => L[k]),
      '・この内容はほかの人に伝えたり、暮らし帳に書き込んだりしないでください。', '・予定日が変わったら、もう一度このメールを送ります。前の分は取り消してください。'].join('\n');
    museMail(to, 'Museへのお願い:からだの予定のお知らせ', body);
    C.st.sheet = null; C.render(); return true;
  }
  return false;
}
export async function cyClick(act, el) {
  const c = cy(), me = C.st.me.user_id, run = C.run;
  switch (act) {
    case 'cyEnable': await run(sb().from('cycle_settings').upsert({ owner: me, household_id: h(), enabled: true }, { onConflict: 'owner' }), 'からだの記録を使い始めました(相手には見せません)'); await reloadCycle(); return true;
    case 'cyDisable': await run(sb().from('cycle_settings').update({ enabled: false, viewers: [] }).eq('owner', me), 'からだの記録を止めました(相手にも見えなくなります)');
      await sb().from('cycle_share').delete().eq('owner', me); C.st.sheet = null; await reloadCycle(); return true;
    case 'cyMonth': { const [y, m] = c.m.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 + Number(el.dataset.n), 1)); c.m = d.toISOString().slice(0, 7); C.render(); return true; }
    case 'cyDay': C.st.sheet = { type: 'cyDay', form: true, d: el.dataset.d }; C.render(); return true;
    case 'cySet': C.st.sheet = { type: 'cySet', form: true }; C.render(); return true;
    case 'cyMuse': C.st.sheet = { type: 'cyMuse', form: true }; C.render(); return true;
    case 'cyStart': {
      const ds = el.dataset.d, pr = cyPred();
      if (c.periods.some(p => p.start_date === ds)) { C.toast('この日は、すでに開始日になっています'); return true; }
      if (!pr.none && dayMarks(ds, pr, today(), c.set).has('per') && ds !== pr.last.start_date) { C.toast('この日は、すでに生理中として記録されています'); return true; }
      // 前の記録が「記録中」のままなら、前の日までで終わったことにする
      const prev = [...c.periods].filter(p => p.start_date < ds).pop();
      if (prev && !prev.end_date) await sb().from('cycle_periods').update({ end_date: addD(prev.start_date, Math.min(pr.st.periodLen, diffD(prev.start_date, ds)) - 1), updated_at: new Date().toISOString() }).eq('id', prev.id);
      await run(sb().from('cycle_periods').insert({ owner: me, household_id: h(), start_date: ds }), `${mdw(ds)}に始まったと記録しました`);
      C.st.sheet = null; await reloadCycle(); return true;
    }
    case 'cyEnd': {
      const ds = el.dataset.d, p = [...c.periods].filter(x => x.start_date <= ds).pop();
      if (!p) { C.toast('先に「始まった日」を記録してください'); return true; }
      if (diffD(p.start_date, ds) > 14) { C.toast(`開始日(${mdw(p.start_date)})から15日以上あいています。開始日を先に記録してください`); return true; }
      await run(sb().from('cycle_periods').update({ end_date: ds, updated_at: new Date().toISOString() }).eq('id', p.id), `${mdw(ds)}に終わったと記録しました`);
      C.st.sheet = null; await reloadCycle(); return true;
    }
    case 'cyDel': {
      const p = c.periods.find(x => x.id === el.dataset.id); if (!p) return true;
      if (!window.confirm(`${mdw(p.start_date)}からの生理の記録を消しますか?(体調の記録は残ります)`)) return true;
      await run(sb().from('cycle_periods').delete().eq('id', p.id), '消しました'); C.st.sheet = null; await reloadCycle(); return true;
    }
    case 'cyPill': {
      const t = today(), d = c.days.find(x => x.date === t);
      await run(sb().from('cycle_days').upsert({ owner: me, household_id: h(), date: t, pill: !d?.pill, symptoms: d?.symptoms || [], updated_at: new Date().toISOString() }, { onConflict: 'owner,date' }), d?.pill ? '取り消しました' : '記録しました');
      await reloadCycle(); return true;
    }
    case 'cyCsv': {
      const st = cycleStats(c.periods, c.set || DEFAULT_SET);
      saveCsvFile([['開始日', '終了日', '日数', '周期(次の開始まで)'], ...st.ps.map((p, i) => [p.start_date, p.end_date || '', p.end_date ? diffD(p.start_date, p.end_date) + 1 : '', st.ps[i + 1] ? diffD(p.start_date, st.ps[i + 1].start_date) : ''])], `からだの記録_周期_${today()}.csv`);
      return true;
    }
  }
  return false;
}
