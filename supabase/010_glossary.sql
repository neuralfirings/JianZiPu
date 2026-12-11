-- The glossary, kept apart from the font (after 009_upcoming.sql; safe to run again).
--
-- The font page's glossary used to be a font file (site/glossary.json), changed only through a
-- release. It is a guide to writing with the font, not part of it, so it now lives here: admins edit
-- it in the Builder's Glyphs > Glossary and it reaches the page when one of them presses Publish
-- glossary, whatever the font's releases are doing.
--
-- What it makes:
--   glossary_versions  every save of the glossary is a row: the whole glossary as the Builder holds it
--                      ({rows: {subtitle id: [row…]}, layout: {groups, sections}}), who saved it and a
--                      note. The newest row is the glossary; the older ones are its history (the
--                      Builder's History… restores one by saving it again). published_at marks the
--                      rows that were published.
--                      Signed-in people read it (a tester's draft starts from it); only admins write.
--   bucket glossary    public; what the font page loads:
--                        published.json      the published glossary: its rows and titles, its HTML as the
--                                            page shows it, and the font version it was written with
--                        drafts.json         its rows whose glyphs aren't in the font yet, each with a drawing
--                                            of its example: the page shows them as drafts
--                        rc/<version>.json   the same for a release candidate, with the glyphs new in it
--                        rc/<version>.ttf    that candidate's font
--                      Only admins write (the Builder does, at Publish glossary and at Build candidate).
--
-- Nothing a tester writes is public before an admin publishes: a tester's glossary rows stay in their
-- draft until an admin keeps them in Review (which saves a version here), and a version reaches the page
-- only at Publish glossary.

create table if not exists public.glossary_versions (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  author text not null default '',             -- their name, for History
  note text not null default '',               -- what changed: "3 rows edited", "Change Request: 引 and 上"
  doc jsonb not null,                          -- {rows: {…}, layout: {groups: […], sections: {…}}}
  published_at timestamptz,                    -- set when this version was published
  published_by uuid references auth.users (id) on delete set null,
  constraint glossary_doc_shape check (jsonb_typeof(doc -> 'rows') = 'object' and jsonb_typeof(doc -> 'layout') = 'object')
);
create index if not exists glossary_versions_published_idx on public.glossary_versions (published_at desc) where published_at is not null;
alter table public.glossary_versions enable row level security;

do $$ begin
  if to_regprocedure('public.is_admin()') is not null then
    execute 'drop policy if exists "glossary: signed-in people read" on public.glossary_versions';
    execute 'create policy "glossary: signed-in people read" on public.glossary_versions for select to authenticated using (true)';
    execute 'drop policy if exists "glossary: admins save" on public.glossary_versions';
    execute 'create policy "glossary: admins save" on public.glossary_versions for insert to authenticated with check (public.is_admin())';
    execute 'drop policy if exists "glossary: admins publish" on public.glossary_versions';
    execute 'create policy "glossary: admins publish" on public.glossary_versions for update to authenticated using (public.is_admin()) with check (public.is_admin())';
  end if;
end $$;

-- A save says which version it started from: one made from an older version than the newest is
-- refused, so two admins (or two tabs) can't write over each other without seeing it.
create or replace function public.save_glossary(doc jsonb, expected bigint, note text default '', author text default '')
  returns public.glossary_versions
  language plpgsql security invoker set search_path = public as $$
declare
  latest bigint;
  made public.glossary_versions;
begin
  if not public.is_admin() then
    raise exception 'Only admins save the glossary.' using errcode = '42501';
  end if;
  select max(id) into latest from public.glossary_versions;
  if latest is distinct from expected then
    raise exception 'glossary_conflict: the glossary was saved somewhere else since you opened it' using errcode = 'P0001';
  end if;
  insert into public.glossary_versions (doc, note, author) values (save_glossary.doc, save_glossary.note, save_glossary.author)
  returning * into made;
  return made;
end;
$$;

-- ---------------------------------------------------------------- what the page loads

insert into storage.buckets (id, name, public, allowed_mime_types)
values ('glossary', 'glossary', true, array['application/json', 'font/ttf', 'application/octet-stream', 'image/png'])   -- image/png: the update email's examples (013)
on conflict (id) do update set public = true, allowed_mime_types = excluded.allowed_mime_types;
do $$ begin
  if to_regprocedure('public.is_admin()') is not null then
    execute 'drop policy if exists "glossary files: admins write" on storage.objects';
    execute 'create policy "glossary files: admins write" on storage.objects for all to authenticated using (bucket_id = ''glossary'' and public.is_admin()) with check (bucket_id = ''glossary'' and public.is_admin())';
  end if;
end $$;
