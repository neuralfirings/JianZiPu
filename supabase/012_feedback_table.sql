-- Review › Feedback's Table view (after 011_feedback_wip.sql; safe to run again).
--
-- Three columns an admin fills in, a message at a time:
--   glossary_id  the glossary row the message is about or became (its id, r7kq2m: app/src/lib/glossary.ts);
--                it replaces the link to a coming character (upcoming_id, 008), which stays for old messages
--   example      what to type to write it (k3 勾三), drawn in the font the table shows
--   comments     words for the person who wrote, in the update email the Builder makes (the note stays the admins' own)
-- Admins already update every column of the table (006), so no policy changes.

alter table public.feedback add column if not exists glossary_id text;
alter table public.feedback add column if not exists example text;
alter table public.feedback add column if not exists comments text;

-- a link made to a glossary row before this column (Link to one… › In the glossary) moves into it
update public.feedback set glossary_id = upcoming_id, upcoming_id = null
  where glossary_id is null and upcoming_id ~ '^r[23456789abcdefghjkmnpqrstuvwxyz]{5}$';

comment on column public.feedback.glossary_id is 'the glossary row (its id, r7kq2m) the message is about or became';
comment on column public.feedback.example is 'what to type to write it (k3 勾三), for the update email';
comment on column public.feedback.comments is 'words for the sender, in the update email (note: the admins'' own)';
