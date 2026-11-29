-- 2026-11-27 Claude が、市場に影響の大きい発表(経済指標・中央銀行・主要企業の決算)の予定を入れる
-- 本人の許可(2026-11-27):本人にだけ見える形で入れる。色はほかの人と重ならない色(画面側で source = 'claude' を金色で表示)
-- だれの予定か:とり(同居人ではないほう)。見せる範囲:自分だけ(is_private = true)。同居人には見えない
-- 時刻は日本時間。米国は夏時間(2027-03-14〜11-06)で1時間早い。FOMC は米国14時=日本時間の翌朝
-- 決算は会社の正式発表前の「予想日」(EDINETの決算予定から)。日付が決まったら直す
-- 何回実行しても同じ結果になる(ext_id で二重に入らない)。暮らし帳で自由に直したり消したりできる
-- 出典:BLS(米CPI・雇用統計)、FRB 2026-11-12 改定版(FOMC)、日本銀行 2026-07-31(日銀会合)、e-Stat(全国CPI)
do $$
declare h uuid; ut uuid; us uuid; n_before int; n_after int;
begin
  select household_id, user_id into h, us from members
   where display_name ilike any (array['%しまだ%', '%島田%', '%ゆう%']) order by joined_at limit 1;
  if us is null then
    select household_id into h from members where is_admin order by joined_at limit 1;
    select user_id into us from members where household_id = h and not is_admin order by joined_at limit 1;
  end if;
  select user_id into ut from members where household_id = h and user_id <> us order by is_admin desc, joined_at limit 1;
  if h is null or ut is null then raise exception '予定を入れる人(とり)が見つかりません'; end if;

  select count(*) into n_before from events where source = 'claude';
  insert into events(household_id, date, time, title, for_user, is_private, created_by, source, ext_id, calendar_name)
  select h, v.d::date, v.t::time, v.title, ut, true, ut, 'claude', 'claude-ev:' || v.d || ':' || v.k, '経済指標・決算(Claude)'
    from (values
('2026-12-10','04:00','FOMC 結果発表(会見は4:30)','fomc'),
('2026-12-10','22:30','米 CPI(消費者物価)','uscpi'),
('2026-12-18','08:30','日本 全国CPI','jpcpi'),
('2026-12-18','12:00','日銀会合 結果(昼ごろ)・総裁会見15:30','boj'),
('2027-01-08',null,'決算 ファーストリテイリング(予想日)','e9983'),
('2027-01-13','22:30','米 CPI(消費者物価)','uscpi'),
('2027-01-22','08:30','日本 全国CPI','jpcpi'),
('2027-01-22','12:00','日銀会合 結果(昼ごろ)・総裁会見15:30','boj'),
('2027-01-28',null,'決算 アドバンテスト(予想日)','e6857'),
('2027-01-28','04:00','FOMC 結果発表(会見は4:30)','fomc'),
('2027-02-05',null,'決算 東京エレクトロン(予想日)','e8035'),
('2027-02-05',null,'決算 トヨタ自動車(予想日)','e7203'),
('2027-02-05','22:30','米 雇用統計','usnfp'),
('2027-02-11','22:30','米 CPI(消費者物価)','uscpi'),
('2027-02-12',null,'決算 ソフトバンクグループ(予想日)','e9984'),
('2027-02-19','08:30','日本 全国CPI','jpcpi'),
('2027-03-10','22:30','米 CPI(消費者物価)','uscpi'),
('2027-03-18','03:00','FOMC 結果発表(会見は3:30)','fomc'),
('2027-03-18','12:00','日銀会合 結果(昼ごろ)・総裁会見15:30','boj'),
('2027-03-19','08:30','日本 全国CPI','jpcpi'),
('2027-04-02','21:30','米 雇用統計','usnfp'),
('2027-04-13','21:30','米 CPI(消費者物価)','uscpi'),
('2027-04-28','12:00','日銀会合 結果(昼ごろ)・総裁会見15:30','boj'),
('2027-04-29','03:00','FOMC 結果発表(会見は3:30)','fomc'),
('2027-05-07','21:30','米 雇用統計','usnfp'),
('2027-05-12','21:30','米 CPI(消費者物価)','uscpi'),
('2027-06-04','21:30','米 雇用統計','usnfp'),
('2027-06-10','03:00','FOMC 結果発表(会見は3:30)','fomc'),
('2027-06-10','21:30','米 CPI(消費者物価)','uscpi'),
('2027-06-11','12:00','日銀会合 結果(昼ごろ)・総裁会見15:30','boj'),
('2027-07-02','21:30','米 雇用統計','usnfp'),
('2027-07-14','21:30','米 CPI(消費者物価)','uscpi'),
('2027-07-22','12:00','日銀会合 結果(昼ごろ)・総裁会見15:30','boj'),
('2027-07-29','03:00','FOMC 結果発表(会見は3:30)','fomc'),
('2027-08-06','21:30','米 雇用統計','usnfp'),
('2027-08-11','21:30','米 CPI(消費者物価)','uscpi'),
('2027-09-14','21:30','米 CPI(消費者物価)','uscpi'),
('2027-09-16','03:00','FOMC 結果発表(会見は3:30)','fomc'),
('2027-09-22','12:00','日銀会合 結果(昼ごろ)・総裁会見15:30','boj'),
('2027-10-14','21:30','米 CPI(消費者物価)','uscpi'),
('2027-10-29','12:00','日銀会合 結果(昼ごろ)・総裁会見15:30','boj'),
('2027-11-10','22:30','米 CPI(消費者物価)','uscpi'),
('2027-11-18','04:00','FOMC 結果発表(会見は4:30)','fomc'),
('2027-12-03','22:30','米 雇用統計','usnfp'),
('2027-12-10','22:30','米 CPI(消費者物価)','uscpi'),
('2027-12-17','12:00','日銀会合 結果(昼ごろ)・総裁会見15:30','boj')
    ) as v(d, t, title, k)
   where not exists (select 1 from events e where e.ext_id = 'claude-ev:' || v.d || ':' || v.k and e.created_by = ut);
  select count(*) into n_after from events where source = 'claude';
  raise notice 'Claude の予定: % 件 → % 件', n_before, n_after;
end $$;
