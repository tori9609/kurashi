// ふたりの暮らし帳:Muse(MetaのAIエージェント)にメールで頼む(2026-12-07)
// レシートや紙のお知らせの写真と頼みごとの文を、iPhoneの共有シートからメールで Muse の @muse.ai アドレスへ送る。
// 送り主は本人のメールアドレス(Museに登録したアドレス)なので、Museは本人からの頼みとして受け取り、
// 暮らし帳の参加者として自分でログインして登録する。暮らし帳から Muse へ直接つなぐ仕組み(鍵・料金)は持たない。
import { C, closeBtn, field, ic, ls, sheetWrap } from './core.js';
const KEY = 'kurashi.museMail';
const URL_APP = 'https://tori9609.github.io/kurashi/';
export const MUSE_KINDS = {
  receipt: { label: 'レシート', title: 'レシートの登録' },
  paper: { label: '紙のお知らせ', title: '紙のお知らせから予定の登録' },
};
// Museへの頼みごとの文(メールの本文)。kind:'receipt'|'paper'、who:払った人・頼んだ人の名前、note:ひとこと
export function museText(kind, who, note = '') {
  const common = [
    '・メモ欄の先頭に「Muse登録」と書く。',
    '・読めないところは推測で埋めず、その件は登録せずに質問する。質問はまとめて1回にする。',
    '・登録したもの以外(ほかの記録・設定)は変えない。暮らし帳の内容を外部に送ったり保存したりしない。',
    '・終わったら、登録した内容を一覧にして返信する。',
  ];
  const body = kind === 'paper' ? [
    `添付の紙(お知らせ・予約票など)から予定とやることを読み取り、暮らし帳(${URL_APP})に登録してください。`,
    '・日付と時刻があるものは「予定」、期限だけのもの(提出物・持ち物など)は「やること」として登録する。',
    '・見せる範囲は「ふたりに見せる」にする。',
    '・同じ日に同じ名前の予定・やることがすでにあれば、登録せずに知らせる。',
  ] : [
    `添付のレシートを読み取り、暮らし帳(${URL_APP})の家計簿に支出として登録してください。`,
    `・日付・お店・金額はレシートのとおりに入れる。払った人は「${who}」にする。`,
    '・品目の分類(食費・日用品など)が分かれるときは、分類ごとに分けて登録する。',
    '・見せる範囲は「ふたりに見せる」にする。',
    '・同じ日・同じ金額の記録がすでにあれば(カード利用の取り込みなど)、登録せずに知らせる。',
  ];
  return ['Museへのお願い(暮らし帳から送信)', '', ...body, ...common, ...(note.trim() ? ['', `ひとこと:${note.trim()}`] : [])].join('\n');
}
export function openMuse(kind, file) {
  if (!file) return;
  C.st.sheet = { type: 'muse', form: true, kind, file }; C.render();
}
export function museHtml() {
  const { esc } = C, s = C.st.sheet, k = MUSE_KINDS[s.kind];
  return sheetWrap(`Museに頼む(${k.label})`, `<div class="stack">
    <p class="muted hint" style="margin:0;font-size:0.8125rem">写真と頼みごとの文をメールでMuseに送ります。Museが暮らし帳にログインして登録し、終わるとメールで返事が来ます。登録した記録はふたりに見える範囲に入ります(人に見せたくないものは頼まないでください)。</p>
    ${field('museTo', 'Museのメールアドレス', `<input id="museTo" type="email" inputmode="email" autocomplete="off" placeholder="例:○○@muse.ai" value="${esc(ls(KEY) || '')}">`)}
    ${field('museNote', 'ひとこと(なくてもよい)', `<input id="museNote" type="text" maxlength="80" placeholder="${s.kind === 'paper' ? '例:持ち物もやることに入れて' : '例:割り勘で/自分の分だけ'}">`)}
    <ol class="muted hint" style="margin:0;padding-left:1.3em;font-size:0.7812rem">
      <li>下のボタンを押すと、アドレスがコピーされ、共有の画面が開きます。</li>
      <li>「メール」を選び、宛先欄を長押しして貼り付けます。</li>
      <li>送り主が、Museに登録したご自分のアドレスになっているか確かめて送信します。</li></ol>
    <p class="err" id="err" hidden></p>
    <button class="btn primary" type="button" data-act="museSend">${ic('mail')}メールでMuseに送る</button>${closeBtn('やめる')}</div>`);
}
export async function sendMuse() {
  const s = C.st.sheet, to = (document.getElementById('museTo')?.value || '').trim(), note = document.getElementById('museNote')?.value || '';
  const bad = m => { const e = document.getElementById('err'); if (e) { e.textContent = m; e.hidden = false; } };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return bad('Museのメールアドレスを入れてください(@muse.ai で終わるアドレス)');
  ls(KEY, to);
  const text = museText(s.kind, C.st.me?.display_name || '私', note), title = `暮らし帳:${MUSE_KINDS[s.kind].title}のお願い`;
  // 共有の画面は、ボタンを押したすぐあとでないと開けないため、コピーは待たずに進める
  try { navigator.clipboard?.writeText(to).catch(() => {}); } catch {}
  if (navigator.canShare?.({ files: [s.file] })) {
    try { await navigator.share({ files: [s.file], title, text }); }
    catch (e) { if (e?.name === 'AbortError') return; return bad(`共有の画面を開けませんでした(${e?.message || e})`); }
    C.st.sheet = null; C.render(); C.toast('送ったら、Museの返事のメールを待ってください。登録された記録のメモには「Muse登録」と付きます');
    return;
  }
  // 写真を共有できない環境(パソコンなど):メールの下書きだけ作り、写真は手で添付してもらう
  location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(text)}`;
  C.st.sheet = null; C.render(); C.toast('この端末では写真を自動で付けられません。メールに写真を添付して送ってください');
}

// ---------- 文だけのお願い(写真なし)をMuseにメールで送る(2026-12-07) ----------
// iPhoneでは「メール」アプリの下書きが開く。送り主が、Museに登録した自分のアドレスか確かめて送信してもらう
export function museMail(to, subject, body) {
  ls(KEY, to);
  location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  C.toast('メールの下書きを開きました。送り主を確かめて送信してください');
}
// 通知の代わりにMuseから知らせてもらう。kind:'week'(これから7日分を伝える)|'patrol'(毎日の見回りを頼む)
// lines:'week' のときの予定・やることの行(「12/8(月) 10:00 歯医者(30分前に知らせる)」の形)
export function museNotifyText(kind, who, lines = []) {
  if (kind === 'patrol') return ['Museへのお願い(暮らし帳から送信)', '',
    `毎日 朝7時と夜20時に、暮らし帳(${URL_APP})にログインして、次を確かめ、${who}に関係するものをMuseのアプリで${who}に知らせてください。`,
    '・朝7時:今日の予定、今日やること(期限切れも)、急ぎの買い物', '・夜20時:明日の予定、カード利用の確認待ちの件数',
    '・知らせることがない日は、知らせなくてよい。', '・暮らし帳の記録や設定は変えない(見るだけ)。内容をほかの人や外部に送らない。',
    '・このお願いは、やめてと伝えるまで続けてください。'].join('\n');
  return ['Museへのお願い(暮らし帳から送信)', '', `${who}のこれからの予定とやることです。それぞれの時刻になったら、Museのアプリで${who}に知らせてください。`, '',
    ...(lines.length ? lines.map(l => '・' + l) : ['・(この7日間に予定・やることはありません)']), '',
    '・時刻の書いていない予定・やることは、その日の朝7時に知らせてください。', '・この内容をほかの人や外部に送らないでください。'].join('\n');
}
export function museNotifyHtml() {
  const { esc } = C;
  return sheetWrap('Museから知らせてもらう', `<form class="stack" data-form="museNotify" novalidate>
    <p class="muted hint" style="margin:0;font-size:0.8125rem">端末に通知が届かないときの備えです。あなたのMuseにメールで頼み、Museのアプリから知らせてもらいます。</p>
    <div class="chips"><label><input type="radio" name="museNk" value="patrol" checked><span>毎日の見回りを頼む(1回送れば続く)</span></label>
      <label><input type="radio" name="museNk" value="week"><span>これから7日分の予定を伝える</span></label></div>
    <p class="muted hint" style="margin:0;font-size:0.7812rem">見回りでは、Museが暮らし帳にログインして、ふたりに見える予定・やること・買い物を見ます(「自分だけ」の予定やからだの記録は、Museには見えません)。7日分を伝えるときは、「自分だけ」の予定も名前を伏せずにMeta(Muse)へ送ります。</p>
    ${field('museTo', 'Museのメールアドレス', `<input id="museTo" type="email" inputmode="email" autocomplete="off" placeholder="例:○○@muse.ai" value="${esc(ls(KEY) || '')}">`)}
    <p class="err" id="err" hidden></p>
    <button class="btn primary" type="submit">${ic('mail')}メールでMuseに頼む</button>${closeBtn('やめる')}</form>`);
}
