-- The status "In next release", and pictures for the update email (after 012_feedback_table.sql; safe to run again).
--
-- Done says its change is in the released font; next says it's in the next release, which /vnext shows: the
-- update email draws such a message's example in the next release's font and links its glossary row on /vnext.
--
-- The update email's examples are PNGs in the public glossary bucket (mail/<sha>.png): email apps don't load a
-- web font. The bucket took only JSON and fonts until now.

alter type public.feedback_status add value if not exists 'next' after 'wip';
comment on type public.feedback_status is
  'new: not looked at; read: seen; wip: taken on; next: in the next release (on /vnext); done: in the released font; ticket: made into a ticket (old rows); wont_do: not changing it; need_info: asked the sender for more';

update storage.buckets
   set allowed_mime_types = array['application/json', 'font/ttf', 'application/octet-stream', 'image/png']
 where id = 'glossary';
