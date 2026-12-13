-- The status "In Next" for Change Requests (after 013_feedback_next.sql; safe to run again).
--
-- Next is the branch `next`, the line the next release is made from (docs/maintainers/releasing.md "Next"). The
-- local Builder's Release screen › Add to Next commits the kept changes there and marks their requests in_next;
-- Build candidate then marks them in_candidate as before. Statuses in order:
--   sent → in_review → in_next → in_candidate → released   (or declined / withdrawn)
-- The author can't withdraw an in_next request: only sent, or in_review with nothing kept (withdraw_change_request
-- in 004 is unchanged). The notify function emails the author on the change, like the others.

alter table public.change_requests drop constraint if exists change_requests_status_check;
alter table public.change_requests add constraint change_requests_status_check
  check (status in ('sent', 'in_review', 'in_next', 'in_candidate', 'released', 'declined', 'withdrawn'));
