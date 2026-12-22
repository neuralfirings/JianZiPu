-- The status "In Next" for Change Requests (after 013_feedback_next.sql; safe to run again).
--
-- Next is the branch `next`, the line the next release is made from (docs/maintainers/releasing.md "Next"). The
-- local Builder's Release screen › Add to Next commits the approved changes there and marks their requests in_next;
-- Build candidate then marks them in_candidate as before. Statuses in order:
--   sent → in_review → in_next → in_candidate → released   (or declined / withdrawn)
-- The author can't withdraw an in_next request: only sent, or in_review with nothing kept (withdraw_change_request
-- in 004 is unchanged). The notify function emails the author on the change, like the others.

alter table public.change_requests drop constraint if exists change_requests_status_check;
alter table public.change_requests add constraint change_requests_status_check
  check (status in ('sent', 'in_review', 'in_next', 'in_candidate', 'released', 'declined', 'withdrawn'));

-- ---------------------------------------------------------------- the lines online
-- The online Builder's drafts can be on Stable (the server's own files), the open release's Candidate, or Next
-- (app/src/lib/lines.ts). The local Builder's Release screen puts Candidate and Next here after Build candidate and
-- Add to Next (and Put Next online); everyone reads them, admins write:
--   lines/<line>/latest.json     where the line stands: {line, commit, version, date, design_hash, csv_hash, data, ttf}
--   lines/<line>/<commit>.json   its files: {design, glyphs (the catalog, spellings included), svgs}
--   lines/<line>/<commit>.ttf    its font (the font page's Next examples and Review › Feedback's "Examples in")
insert into storage.buckets (id, name, public, allowed_mime_types)
values ('lines', 'lines', true, array['application/json', 'font/ttf', 'application/octet-stream'])
on conflict (id) do update set public = true, allowed_mime_types = excluded.allowed_mime_types;
do $$ begin
  if to_regprocedure('public.is_admin()') is not null then
    execute 'drop policy if exists "lines: admins write" on storage.objects';
    execute 'create policy "lines: admins write" on storage.objects for all to authenticated using (bucket_id = ''lines'' and public.is_admin()) with check (bucket_id = ''lines'' and public.is_admin())';
  end if;
end $$;
