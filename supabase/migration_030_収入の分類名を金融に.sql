-- 2027-01-02 収入の分類名「投資」を「金融」に変える(本人の希望)。
-- これまでの記録・固定費・予算・お店の分類も、同じ名前にそろえる。何回実行しても同じ結果になる。
update transactions set category = '金融' where category = '投資';
update fixed_costs set category = '金融' where category = '投資';
update budgets b set category = '金融'
 where b.category = '投資'
   and not exists (select 1 from budgets x where x.household_id = b.household_id and x.category = '金融');
update shop_categories set category = '金融' where category = '投資';
notify pgrst, 'reload schema';
