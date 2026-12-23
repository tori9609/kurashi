-- 暮らし帳 追加分29:やることにメモ欄とチェックリスト(中の小さな項目。リマインダーのサブタスクのような形)
-- GitHub に上げると自動で流れます(手で流すときは SQL Editor に貼り付けて Run。何度実行しても大丈夫です)。
-- 見せる範囲は、やること本体の「ふたりに見せる/自分だけ」にそのまま従います(chores_rw の決まりで行ごと守られる)。
-- 今までのやることは、どちらも空のまま(何も変わりません)。

alter table chores add column if not exists memo text;         -- メモ(なくてもよい)
alter table chores drop constraint if exists chores_memo_len;
alter table chores add constraint chores_memo_len check (memo is null or char_length(memo) <= 1000);

alter table chores add column if not exists checklist jsonb;   -- チェックリスト [{"t":"項目","d":true/false}, ...](なくてもよい)
alter table chores drop constraint if exists chores_checklist_shape;
alter table chores add constraint chores_checklist_shape check (
  checklist is null or case when jsonb_typeof(checklist) = 'array' then jsonb_array_length(checklist) <= 50 else false end);

notify pgrst, 'reload schema';
