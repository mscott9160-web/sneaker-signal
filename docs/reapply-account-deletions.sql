-- Run after restoring a backup, so accounts deleted after that backup stay deleted.
-- Operator only. First load the NEWEST account-deletions.sql (from the newest backup folder, not
-- the restored one) into a scratch table, then run this. Done records only: a pending one means
-- the deletion failed and the person still has an account.
--
--   create temporary table newest_deletions (like private.account_deletions);
--   \copy newest_deletions from 'account-deletions.csv' csv header null 'NULL'
--
begin;
delete from auth.users where id in (select user_id from newest_deletions where status = 'done');
insert into private.account_deletions
  select * from newest_deletions n
  where not exists (select 1 from private.account_deletions a where a.id = n.id);
commit;
