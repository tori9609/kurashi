// 暮らし帳ウィジェット(Scriptable 用)
// 2026-12-26 軽い版: iOS更新のあと真っ黒になったので、描く部品と取るデータを減らした。
//   大サイズのカレンダーは5週→2週(今週と来週)。どこかで失敗しても、前回の内容か短い文字で出す。
// 暮らし帳の「設定 → ホーム画面のウィジェット」の「スクリプトをコピー」で、鍵が入った状態でコピーされます。
// ここを直接書き換える必要はありません。

const KEY = "__KEY__";            // あなたのウィジェット用の鍵(読むだけ。人に見せない)
const API = "__URL__/rest/v1/rpc/widget_data";
const APIKEY = "__APIKEY__";      // 公開用の鍵
const WEEK_START = __WS__;        // 0 = 日曜始まり、1 = 月曜始まり(アプリの設定から入ります)
const WEB = "https://tori9609.github.io/kurashi/";
// 押したときに開く先。false:Safariで開く(標準)
// true にすると webapp:// で開こうとするが、Scriptable からは開けず Scriptable が開いたままになる(2026-12-07に確認)
const OPEN_IN_APP = false;
const APP = OPEN_IN_APP ? WEB.replace(/^https:\/\//, "webapp://") : WEB;
const SHOW_PRIVATE = false;       // true にすると「自分だけ」の予定・やることも出す(ロック画面で人に見える点に注意)
const SHOW_BALANCE = true;        // false にすると「収支」(自分の収入と払った分)を出さず、ふたりの支出だけにする

// ---------- 色と文字 ----------
const C = {   // 暮らし帳と同じ色(基本の色＝藍紫、緑＝ふたり、赤＝急ぎ・超過・日曜、青＝土曜)
  bg: Color.dynamic(new Color("#F5F6F8"), new Color("#17191E")),
  ink: Color.dynamic(new Color("#16181D"), new Color("#F1F2F4")),
  sub: Color.dynamic(new Color("#5D6370"), new Color("#9EA3AD")),
  faint: Color.dynamic(new Color("#B0B4BC"), new Color("#5A5F68")),
  accent: new Color("#4F46E5"),
  pastAccent: Color.dynamic(new Color("#A5A0F0"), new Color("#6E68C8")),
  sat: Color.dynamic(new Color("#1A5FD0"), new Color("#8FB4FF")),
  red: Color.dynamic(new Color("#C2261B"), new Color("#FF7A6E")),
  redBg: Color.dynamic(new Color("#FDECEA"), new Color("#4A1D1A")),
  shared: new Color("#1F8A5B"),
  white: new Color("#FFFFFF"),
};
const W = "日月火水木金土";
const yen = n => "¥" + Math.round(n || 0).toLocaleString("ja-JP");
const hex = (h, a) => /^#?[0-9a-f]{6}$/i.test(h || "") ? new Color(h, a) : new Color("#1F8A5B", a);   // 色の値がおかしいときは緑

// ---------- データを取る(取れないときは前回の分を出す) ----------
async function load() {
  let fm, path;
  try { fm = FileManager.local(); path = fm.joinPath(fm.documentsDirectory(), "kurashi-widget.json"); } catch (e) { fm = null; }
  const cached = () => { try { return fm && fm.fileExists(path) ? JSON.parse(fm.readString(path)) : null; } catch (e) { return null; } };
  try {
    const r = new Request(API);
    r.method = "POST";
    r.timeoutInterval = 12;
    r.headers = { apikey: APIKEY, "Content-Type": "application/json" };
    // カレンダーは今週と来週だけなので、7日前〜14日先で足りる
    r.body = JSON.stringify({ p_token: KEY, p_back: 7, p_ahead: 14, p_private: SHOW_PRIVATE });
    const j = await r.loadJSON();
    if (r.response.statusCode >= 300 || !j || !j.events) throw new Error((j && j.message) || "読み込めませんでした");
    try { if (fm) fm.writeString(path, JSON.stringify(j)); } catch (e) { }
    return { data: j, stale: false };
  } catch (e) {
    return { data: cached(), stale: true, err: String((e && e.message) || e) };
  }
}

// ---------- 日付 ----------
const D = s => new Date(s + "T00:00:00");
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (s, n) => { const d = D(s); d.setDate(d.getDate() + n); return ymd(d); };
const md = s => { const d = D(s); return `${d.getMonth() + 1}/${d.getDate()}(${W[d.getDay()]})`; };
const dayLabel = (s, today) => s === today ? "今日" : s === addDays(today, 1) ? "明日" : md(s);

// ---------- 表示の部品 ----------
function text(stack, s, size, opt = {}) {
  const t = stack.addText(s);
  t.font = opt.bold ? Font.boldSystemFont(size) : Font.systemFont(size);
  t.textColor = opt.color || C.ink;
  t.lineLimit = opt.lines || 1;
  t.minimumScaleFactor = 0.75;
  if (opt.center) t.centerAlignText();
  return t;
}
function col(parent, url) { const s = parent.addStack(); s.layoutVertically(); s.spacing = 2; if (url) s.url = APP + url; return s; }
function row(parent) { const s = parent.addStack(); s.layoutHorizontally(); s.centerAlignContent(); return s; }
const title = (stack, s, size, color) => text(stack, s, size, { bold: true, color: color || C.sub });
const more = (stack, n, size) => { if (n > 0) text(stack, `ほか${n}件`, size - 2, { color: C.sub }); };

// 今日やること(期限切れは赤、終えたものは薄く ✓)
function todos(stack, d, max, size) {
  const left = d.chores.filter(c => !c.done);
  title(stack, `✅ 今日やること ${left.length}件`, size - 1);
  if (!d.chores.length) { text(stack, "今日はありません", size, { color: C.sub }); return; }
  d.chores.slice(0, max).forEach(c => {
    const r = row(stack), color = c.done ? C.faint : c.late ? C.red : C.ink;
    text(r, c.done ? "✓ " : c.late ? "❗" : "・", size, { color });
    text(r, c.name + (c.late ? "(期限切れ)" : ""), size, { color, bold: !!c.late });
  });
  more(stack, d.chores.length - max, size);
}
// 買い物(急ぎは赤い帯で目立たせる)
function shopping(stack, d, max, size) {
  const s = d.shopping, urgent = s.filter(x => x.urgent).length;
  title(stack, `🛒 買い物 ${s.length}件${urgent ? `(急ぎ${urgent})` : ""}`, size - 1);
  if (!s.length) { text(stack, "買う物はありません", size, { color: C.sub }); return; }
  s.slice(0, max).forEach(x => {
    const label = x.name + (x.qty > 1 ? ` ×${x.qty}` : "");
    if (x.urgent) {
      const b = row(stack); b.backgroundColor = C.redBg; b.cornerRadius = 5; b.setPadding(1, 4, 1, 6);
      text(b, "急ぎ ", size - 2, { bold: true, color: C.red }); text(b, label, size, { bold: true, color: C.red });
    } else text(stack, "・" + label, size);
  });
  more(stack, s.length - max, size);
}
// これからの予定(今日から先だけを一覧で)
function evLine(stack, e, size) {
  const r = row(stack);
  const dot = r.addText("●"); dot.font = Font.systemFont(size - 4); dot.textColor = hex(e.color);
  r.addSpacer(4);
  text(r, (e.time ? e.time + " " : "") + (e.private ? "🔒" : "") + e.title, size);
}
function upcoming(stack, d, max, size, withHead = true) {
  const list = d.events.filter(e => e.date >= d.today);
  if (withHead) title(stack, "📅 これからの予定", size - 1);
  if (!list.length) { text(stack, "2週間先まで予定はありません", size, { color: C.sub }); return; }
  let used = 0, last = "";
  for (const e of list) {
    const head = e.date !== last;
    if (used + (head ? 2 : 1) > max) { more(stack, list.length - list.indexOf(e), size); break; }
    if (head) { const near = e.date === d.today || e.date === addDays(d.today, 1);
      text(stack, dayLabel(e.date, d.today) + (near ? " " + md(e.date) : ""), size - 2, { bold: true, color: C.sub }); used++; last = e.date; }
    evLine(stack, e, size); used++;
  }
}
// 今週と来週のカレンダー(2週)。日付の下に件名を lines 件まで(入りきらない分は「+件数」)
// 部品を少なくするため、1日を「縦に並べた文字」だけで作る(今日は藍紫の太字、過ぎた日は薄く)
function miniCal(stack, d, width, lines) {
  const back = (D(d.today).getDay() - WEEK_START + 7) % 7;
  const start = addDays(d.today, -back), cw = Math.floor(width / 7), ch = 14 + lines * 11;
  const byDay = {}; d.events.forEach(e => { (byDay[e.date] = byDay[e.date] || []).push(e); });
  const hd = row(stack);
  for (let i = 0; i < 7; i++) {
    const c = hd.addStack(); c.size = new Size(cw, 13); const wd = (i + WEEK_START) % 7;
    text(c, W[wd], 9, { color: wd === 0 ? C.red : wd === 6 ? C.sat : C.sub, center: true });
  }
  for (let wk = 0; wk < 2; wk++) {
    const r = row(stack); r.topAlignContent();
    for (let i = 0; i < 7; i++) {
      const s = addDays(start, wk * 7 + i), dd = D(s), isT = s === d.today, evs = byDay[s] || [], past = s < d.today;
      const c = r.addStack(); c.layoutVertically(); c.size = new Size(cw, ch); c.spacing = 0;
      const label = dd.getDate() === 1 ? `${dd.getMonth() + 1}/1` : String(dd.getDate());
      text(c, label, 10, { bold: isT, center: true, color: isT ? C.accent : past ? C.faint : C.ink });
      const show = evs.length > lines ? evs.slice(0, lines - 1) : evs;
      show.forEach(e => {
        const tx = c.addText(e.title); tx.font = Font.mediumSystemFont(8); tx.lineLimit = 1;
        tx.textColor = past ? C.faint : hex(e.color);
      });
      if (evs.length > lines) text(c, `+${evs.length - show.length}`, 8, { color: C.sub });
      c.addSpacer();
    }
  }
}
// 今月のお金:自分の収支(自分の収入 − 自分が払った分)を大きく、ふたりの支出と1日あたりあと使える額を小さく
const rng = d => d.from ? `${D(d.from).getMonth() + 1}/${D(d.from).getDate()}〜${D(d.to).getMonth() + 1}/${D(d.to).getDate()}` : "今月";
const sign = n => `${n >= 0 ? "+" : "−"}${yen(Math.abs(n))}`;
function perDay(d) {   // あと使える額:予算 − 使った分 − これから払う固定費 を、今日を含む残りの日数で割る
  if (!d.budget) return null;
  const rest = d.budget - d.spent - (d.upcoming || 0), left = d.days_left || 1;
  return rest >= 0 ? { s: `1日 ${yen(Math.floor(rest / left))}(あと${left}日)`, ok: true } : { s: `予算超え ${yen(-rest)}`, ok: false };
}
function money(stack, d, size) {
  const bal = (d.income || 0) - (d.paid || 0), showBal = SHOW_BALANCE && d.income !== undefined, pd = perDay(d);
  const r1 = row(stack);
  if (showBal) {
    text(r1, `💴 ${rng(d)} の収支`, size, { color: C.sub }); r1.addSpacer();
    text(r1, sign(bal), size + 1, { bold: true, color: bal >= 0 ? C.shared : C.red });
  } else text(r1, `💴 ${rng(d)} ふたりの支出 ${yen(d.spent)}`, size, { color: C.sub });
  const r2 = row(stack);
  text(r2, showBal ? `収入 ${yen(d.income || 0)}・払った ${yen(d.paid || 0)}` : "", size - 1, { color: C.sub }); r2.addSpacer();
  if (pd) text(r2, pd.s, size - 1, { bold: true, color: pd.ok ? C.shared : C.red });
  else if (showBal) text(r2, `ふたり ${yen(d.spent)}`, size - 1, { color: C.sub });
}
// Parameter に「お金」と書いたときの、お金だけの表示
function moneyBig(stack, d, small) {
  const bal = (d.income || 0) - (d.paid || 0), pd = perDay(d);
  text(stack, `💴 ${rng(d)}`, small ? 11 : 13, { color: C.sub });
  if (SHOW_BALANCE) {
    text(stack, "収支", small ? 11 : 12, { color: C.sub });
    text(stack, sign(bal), small ? 24 : 30, { bold: true, color: bal >= 0 ? C.shared : C.red });
    text(stack, `収入 ${yen(d.income || 0)}`, small ? 11 : 13);
    text(stack, `払った ${yen(d.paid || 0)}`, small ? 11 : 13);
  }
  text(stack, `ふたりの支出 ${yen(d.spent)}`, small ? 11 : 13, { color: SHOW_BALANCE ? C.sub : C.ink, bold: !SHOW_BALANCE });
  if (pd) text(stack, pd.s, small ? 11 : 13, { bold: true, color: pd.ok ? C.shared : C.red });
}
function header(w, d, stale, compact) {
  const h = row(w);
  text(h, "暮らし帳", 12, { bold: true, color: C.accent });
  if (!compact) { h.addSpacer(6); text(h, md(d.today), 11, { color: C.sub }); }
  h.addSpacer();
  text(h, stale ? "⚠︎ 前回の内容" : `${d.at} 更新`, 10, { color: stale ? C.red : C.sub });
  w.addSpacer(6);
}

// ---------- ウィジェットを組み立てる ----------
// ウィジェットの「Parameter」に「予定」「やること」「買い物」と書くと、それだけを大きく出す
async function build(family, param) {
  const want = (param || "").trim();
  const { data: d, stale, err } = await load();
  const w = new ListWidget();
  w.backgroundColor = C.bg;
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
  if (!d) {
    w.setPadding(12, 12, 12, 12);
    text(w, "暮らし帳", 12, { bold: true, color: C.accent });
    text(w, "読み込めませんでした", 13, { lines: 2 });
    text(w, err || "", 10, { color: C.sub, lines: 3 });
    w.url = APP + "#settings";
    return w;
  }
  d.chores = d.chores || []; d.shopping = d.shopping || []; d.events = d.events || []; d.spent = d.spent || 0;
  const next = d.events.find(e => e.date >= d.today);
  const left = d.chores.filter(c => !c.done).length, urgent = d.shopping.filter(x => x.urgent).length;

  // ---- ロック画面 ----
  if (family === "accessoryInline") {
    w.addText(next ? `${dayLabel(next.date, d.today)} ${next.time || ""} ${next.title}`.replace(/\s+/g, " ") : `やること${left}・買い物${d.shopping.length}`);
    w.url = APP + "#calendar"; return w;
  }
  if (family === "accessoryCircular") {
    const shop = want === "買い物", s = col(w);
    text(s, shop ? "🛒" : "✅", 12, { center: true }); text(s, String(shop ? d.shopping.length : left), 18, { bold: true, center: true });
    w.url = APP + (shop ? "#shopping" : "#chores"); return w;
  }
  if (family === "accessoryRectangular") {
    if (want === "お金") {
      const bal = (d.income || 0) - (d.paid || 0);
      text(w, `💴 ${rng(d)}`, 11, { bold: true });
      text(w, SHOW_BALANCE ? `収支 ${sign(bal)}` : `ふたり ${yen(d.spent)}`, 14, { bold: true });
      text(w, SHOW_BALANCE ? `ふたり ${yen(d.spent)}` : (perDay(d)?.s || ""), 11);
      w.url = APP + "#kakeibo"; return w;
    }
    if (next) { text(w, `${dayLabel(next.date, d.today)} ${next.time || "終日"}`, 11, { bold: true }); text(w, next.title, 13); }
    else text(w, "予定はありません", 13);
    text(w, `✅${left}  🛒${d.shopping.length}${urgent ? `(急ぎ${urgent})` : ""}`, 11);
    w.url = APP + "#calendar"; return w;
  }

  // ---- ホーム画面 ----
  w.setPadding(12, 14, 12, 14);
  header(w, d, stale, family === "small");
  const big = family === "large" || family === "extraLarge";
  if (want === "予定") {
    if (big) { miniCal(col(w, "#calendar"), d, 300, 3); w.addSpacer(8); upcoming(col(w, "#calendar"), d, 6, 12); }
    else upcoming(col(w, "#calendar"), d, family === "small" ? 4 : 5, 13, family !== "small");
    w.url = APP + "#calendar";
  } else if (want === "お金") { moneyBig(col(w, "#kakeibo"), d, family === "small"); w.url = APP + "#kakeibo";
  } else if (want === "やること") { todos(col(w, "#chores"), d, big ? 14 : 5, 13); w.url = APP + "#chores"; }
  else if (want === "買い物") { shopping(col(w, "#shopping"), d, big ? 14 : 5, 13); w.url = APP + "#shopping"; }
  else if (family === "small") {
    todos(col(w, "#chores"), d, 3, 12);
    w.addSpacer();
    text(w, `🛒 ${d.shopping.length}件${urgent ? `  急ぎ${urgent}` : ""}`, 11, { bold: urgent > 0, color: urgent ? C.red : C.sub });
    w.url = APP + "#chores";
  } else if (family === "medium") {
    const r = w.addStack(); r.layoutHorizontally(); r.topAlignContent();
    const a = col(r, "#chores"); a.size = new Size(150, 0); todos(a, d, 4, 12);
    r.addSpacer(10);
    shopping(col(r, "#shopping"), d, 4, 12);
    w.addSpacer();
    money(w, d, 10);
    w.url = APP + "#home";
  } else {
    miniCal(col(w, "#calendar"), d, 300, 2);   // 件名がカレンダーに出るので、予定の一覧は省く
    w.addSpacer(8);
    const r = w.addStack(); r.layoutHorizontally(); r.topAlignContent();
    const b = col(r, "#chores"); b.size = new Size(150, 0); todos(b, d, 5, 12);
    r.addSpacer(10);
    shopping(col(r, "#shopping"), d, 5, 12);
    w.addSpacer();
    money(w, d, 11);
    w.url = APP + "#home";
  }
  return w;
}

// どこかで失敗しても真っ黒にしない:短い文字だけのウィジェットを出す
function fallback(e) {
  const w = new ListWidget();
  w.backgroundColor = C.bg; w.setPadding(12, 12, 12, 12);
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
  text(w, "暮らし帳", 12, { bold: true, color: C.accent });
  text(w, "表示できませんでした", 13, { lines: 2 });
  text(w, String((e && e.message) || e || "").slice(0, 80), 10, { color: C.sub, lines: 3 });
  w.url = WEB;
  return w;
}
let widget;
try { widget = await build(config.widgetFamily || "large", args.widgetParameter); }
catch (e) { widget = fallback(e); }
if (config.runsInWidget) Script.setWidget(widget);
else await widget.presentLarge();   // アプリの中で ▶ を押したときの見本
Script.complete();
