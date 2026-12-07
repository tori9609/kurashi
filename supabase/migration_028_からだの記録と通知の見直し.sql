-- 暮らし帳 追加分28:からだの記録(生理日の記録・予測)と、通知の見直し(2026-12-07)
-- 何度実行しても大丈夫です。
--
-- 【からだの記録】記録した本人だけが読み書きできる。相手に見えるのは、本人が「見せる」にした項目だけ。
--   ・cycle_periods / cycle_days / cycle_settings / cycle_plan … 本人だけ(相手もMuseも読めない)
--   ・cycle_share … 本人が選んだ人(viewers)だけが読める。中身は本人の端末が、見せる項目だけを書き込む
--   ・cycle_plan は、通知係(サーバー)が予定日のお知らせを送るために読む
-- 【通知の見直し】
--   ・notify_inbox … 届いた通知を、アプリの中の「お知らせ箱」にも残す(端末に届かなくても見られる)
--   ・push_sends … 端末へ送った結果(成功・失敗と理由)。状態チェックで原因を見るため
--   ・push_status() … 通知係が最後に動いた時刻と、送った結果のまとめを返す

-- ---------- からだの記録 ----------
create table if not exists cycle_periods (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  household_id uuid not null references households(id) on delete cascade,
  start_date date not null,
  end_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or end_date >= start_date)
);
create unique index if not exists cycle_periods_start on cycle_periods (owner, start_date);

create table if not exists cycle_days (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  household_id uuid not null references households(id) on delete cascade,
  date date not null,
  flow text check (flow in ('spot', 'light', 'medium', 'heavy')),   -- 量:少し・少なめ・ふつう・多い
  pain smallint check (pain between 0 and 3),                       -- 痛み:なし・少し・つらい・とてもつらい
  mood text,                                                        -- 気分
  symptoms text[] not null default '{}',                            -- 体調(頭痛・腹痛・腰痛・眠い・むくみ・肌あれ など)
  temp numeric(4,2) check (temp is null or temp between 34 and 42), -- 基礎体温
  pill boolean,                                                     -- ピルを飲んだ
  memo text,
  updated_at timestamptz not null default now(),
  unique (owner, date)
);

create table if not exists cycle_settings (
  owner uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  household_id uuid not null references households(id) on delete cascade,
  enabled boolean not null default true,
  show_fertile boolean not null default true,   -- 妊娠しやすい時期の目安を出す
  show_temp boolean not null default true,      -- 基礎体温
  show_pill boolean not null default false,     -- ピル
  def_cycle smallint not null default 28 check (def_cycle between 15 and 60),
  def_len smallint not null default 5 check (def_len between 1 and 14),
  remind_days smallint not null default 5 check (remind_days between 0 and 14),   -- 予定日の何日前に知らせるか
  remind_period boolean not null default true,
  remind_pms boolean not null default true,
  remind_late boolean not null default true,
  remind_pill boolean not null default false,
  pill_time time,
  discreet boolean not null default true,       -- 通知の文をぼかす(ロック画面で人に見えても困らないように)
  -- 見せる相手と項目(基本は見せない)
  viewers uuid[] not null default '{}',
  share_period boolean not null default false,
  share_pms boolean not null default false,
  share_fertile boolean not null default false,
  share_cond boolean not null default false,
  share_temp boolean not null default false,
  share_pill boolean not null default false,
  updated_at timestamptz not null default now()
);

-- 本人の端末が計算した予測(通知係が読む)
create table if not exists cycle_plan (
  owner uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  household_id uuid not null references households(id) on delete cascade,
  last_start date,
  next_start date,
  next_end date,
  pms_start date,
  fertile_start date,
  fertile_end date,
  ovulation date,
  cycle_len smallint,
  updated_at timestamptz not null default now()
);

-- 相手に見せる分(本人が選んだ項目だけ)
create table if not exists cycle_share (
  owner uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  household_id uuid not null references households(id) on delete cascade,
  viewers uuid[] not null default '{}',
  items jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

do $$ declare t text; begin
  foreach t in array array['cycle_periods', 'cycle_days', 'cycle_settings', 'cycle_plan'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists own_only on %I', t);
    execute format('create policy own_only on %I for all using (owner = auth.uid()) with check (owner = auth.uid() and is_member(household_id))', t);
  end loop;
end $$;
alter table cycle_share enable row level security;
drop policy if exists share_own on cycle_share;
create policy share_own on cycle_share for all using (owner = auth.uid()) with check (owner = auth.uid() and is_member(household_id));
drop policy if exists share_read on cycle_share;
create policy share_read on cycle_share for select using (auth.uid() = any(viewers) and is_member(household_id));

-- ---------- AIのメンバー(Museなど)を、人と分ける ----------
-- 割り勘・精算・担当・払った人の選択肢には、人だけを入れる。AIは記録を見たり登録したりはできる
alter table members add column if not exists is_agent boolean not null default false;
update members m set is_agent = true
  from auth.users u
  where u.id = m.user_id and not m.is_agent
    and (u.email ilike '%@muse.ai' or m.display_name ilike 'muse%' or m.display_name like 'ミューズ%');
-- 管理者が、同じ暮らし帳のメンバーを「AI」「人」に切り替える
create or replace function set_member_agent(p_user uuid, p_agent boolean) returns void
language plpgsql security definer set search_path = public as $$
declare hh uuid; begin
  select household_id into hh from members where user_id = auth.uid() and is_admin;
  if hh is null then raise exception '管理者だけが変えられます'; end if;
  update members set is_agent = p_agent where user_id = p_user and household_id = hh;
  if not found then raise exception '同じ暮らし帳のメンバーではありません'; end if;
end $$;
grant execute on function set_member_agent(uuid, boolean) to authenticated;

-- ---------- 通知の見直し ----------
-- お知らせ箱(本人だけが読める。既読にするのも本人)
create table if not exists notify_inbox (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  body text not null,
  url text not null default '#home',
  delivered boolean not null default false,   -- 端末に届けられたか
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists notify_inbox_user on notify_inbox (user_id, created_at desc);
alter table notify_inbox enable row level security;
drop policy if exists inbox_own on notify_inbox;
create policy inbox_own on notify_inbox for select using (user_id = auth.uid());
drop policy if exists inbox_read on notify_inbox;
create policy inbox_read on notify_inbox for update using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists inbox_del on notify_inbox;
create policy inbox_del on notify_inbox for delete using (user_id = auth.uid());

-- たまった通知を、お知らせ箱へ入れたかどうか(送り直しのたびに箱へ入らないように)
alter table notify_queue add column if not exists boxed boolean not null default false;

-- 端末へ送った結果
create table if not exists push_sends (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  host text,
  status int,
  reason text,
  at timestamptz not null default now()
);
create index if not exists push_sends_user on push_sends (user_id, at desc);
alter table push_sends enable row level security;
drop policy if exists sends_own on push_sends;
create policy sends_own on push_sends for select using (user_id = auth.uid());

-- 通知の状態(状態チェックで使う)
create or replace function push_status() returns jsonb
language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); tick text; begin
  if u is null then return '{}'::jsonb; end if;
  select value into tick from app_meta where key = 'push_tick_at';
  return jsonb_build_object(
    'tick_at', tick,
    'subs', (select count(*) from push_subs where user_id = u),
    'last_ok', (select max(at) from push_sends where user_id = u and status between 200 and 299),
    'last_ng', (select jsonb_build_object('at', at, 'status', status, 'reason', reason, 'host', host)
                  from push_sends where user_id = u and (status is null or status >= 300) order by at desc limit 1),
    'unread', (select count(*) from notify_inbox where user_id = u and read_at is null));
end $$;
grant execute on function push_status() to authenticated;

notify pgrst, 'reload schema';
