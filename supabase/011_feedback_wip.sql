-- WIP no longer makes a coming character (after 010_glossary.sql; safe to run again).
--
-- 009 added a trigger: setting a character request to WIP added its row to `upcoming` (a coming
-- character, Planned). Taking a request on and showing it on the font page are two decisions, so they're
-- two steps now: WIP is only a status, and Review › Feedback has "Add as a coming character" under
-- Coming character (the Builder writes the row, app/src/lib/upcoming.ts createUpcoming).
--
-- Rows the trigger made before stay as they are, linked to their requests.

drop trigger if exists feedback_take_on on public.feedback;
drop function if exists public.feedback_take_on();
comment on type public.feedback_status is
  'new: not looked at; read: seen; wip: taken on; ticket: made into a ticket (link in ticket); wont_do: not changing it; need_info: asked the sender for more; done: its character is released';
