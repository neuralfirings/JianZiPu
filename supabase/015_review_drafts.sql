-- An admin's review of a Change Request, kept while it's under way (after 014_next.sql; safe to run again).
--
-- Review › a Change Request has two saves (app/src/routes/review/+page.svelte):
--   Save draft      this table: Approve / Reject / Feedback so far, a note on each glyph, the glyphs looked at, the reply. The admins'
--                   alone: the author never sees it. It saves as the admin goes too, so a long review can be left and
--                   picked up again, on this computer or another.
--   Save decisions  the request itself (decisions, reply, status), and the email to the author, written in the Builder
--                   from these notes and sent through the send-update function. It replaces the notify function's
--                   automatic "reviewed" email: notify sends nothing for an update that sets reviewed_at (events.ts).
--
-- picks: {"<item id>": "keep" (approved) | "skip" (rejected) | "feedback" | "undecided"}, and "@emailed":
-- {"<glyph>": "<what the last email said about it>"} (the list's Reviewed, not emailed); notes: {"<glyph>": "…", "": "<a note on the other changes>"};
-- examples: {"<glyph>": "cao shangcaoxia"}, words drawn on the glyph's card in the email (the Words tester's
-- Add example to email); seen: the glyphs looked at; emailed_at: when the last email about this review went.

create table if not exists public.review_drafts (
  request_id uuid primary key references public.change_requests (id) on delete cascade,
  picks jsonb not null default '{}'::jsonb,
  notes jsonb not null default '{}'::jsonb,
  examples jsonb not null default '{}'::jsonb,
  seen text[] not null default '{}',
  reply text not null default '' check (length(reply) <= 20000),
  emailed_at timestamptz,
  updated_by uuid default auth.uid() references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.review_drafts enable row level security;

drop trigger if exists review_drafts_touch on public.review_drafts;
create trigger review_drafts_touch before update on public.review_drafts
  for each row execute function public.touch_updated_at();

drop policy if exists "review drafts: admins" on public.review_drafts;
create policy "review drafts: admins" on public.review_drafts for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
