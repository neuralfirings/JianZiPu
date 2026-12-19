# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

JianZiPu is a font system for rendering traditional Chinese guqin notation (减字谱). It uses OpenType glyph layering/substitution so that typed ASCII/Chinese characters are substituted and positioned into composite musical notation glyphs.

The website lives at https://guqintabs.com/jianzipu. Glyphs, spellings and
layouts are designed in the web editor in `app/` (the JZP Font Builder, served
by the Python web server), and `inputs/design.json` + `jzpbuild/positioning/` (cursive-attachment
GPOS) is the only layout model — see `docs/ROADMAP.md` for decisions and phases.

## Commands

```bash
# The Builder (web UI): the primary interface for glyphs, spellings and layouts
cd app && npm install && npm run build                 # build the Builder app (served by the webserver); npm run dev for HMR on :5173
cd builder && python3 -m jzpbuild.webserver      # API + Builder app at http://127.0.0.1:5713/
cd builder && python3 -m jzpbuild.webserver --hosted   # pilot mode: read-only, Supabase sign-in + drafts (needs SUPABASE_URL/ANON_KEY; see builder/README.md "Hosted pilot")

# Font build from the command line (the Builder runs the same pipeline)
cd builder && python3 -m jzpbuild  # → builder/JianZiPu.ttf
cd builder && python3 -m jzpbuild --fea-only  # regenerate feature file only
cd builder && python3 -m jzpbuild -o /path/to/JianZiPu.ttf  # write the font somewhere else
cd builder && python3 -m jzpbuild.release status            # releases: next-start | next-add | start <version> | candidate | publish (the Builder's Release screen runs these)
cd builder && python3 -m jzpbuild --classic_pos  # legacy positioning from inputs/layouts.json + gpos.py (parity only)
cd builder && python3 -m jzpbuild.glossary       # rewrite the glossary tables in site/index.html from components.csv + site/glossary.json (--check: CI-style; --pull: first copy the published glossary into site/glossary.json)

# Tests
cd builder && python3 tests/test_shaping.py NEW.ttf  # shaping regression vs tests/JianZiPu.ttf (golden)
cd builder && python3 -m pytest tests/test_positioning.py tests/test_glyphs.py tests/test_webserver.py tests/test_typing.py tests/test_hosted.py tests/test_emails.py tests/test_glossary.py tests/test_ink_box.py  # unit tests (positioning model, SVG flattening, SVG endpoints, spellings/typing preview, hosted mode, Supabase email templates, the site glossary, whole characters for Qt/MuseScore)
cd app && npm run help:shots          # retake the Help page screenshots (static/help/*.jpg) from a running Builder; BASE=http://127.0.0.1:<port> for another port
cd app && npm run help:export         # write the public help from the help page: site/help/index.html, site/help.md, site/llms.txt, app/static/llms.txt (CI checks they're current)
cd app && npm run phone:check         # every phone screen at 390 px with touch, against a running Builder (BASE=…; CI runs it)
cd app && npm test                    # Vitest unit tests (rules, shapes, gaps, panels store, glyph editor scene/ops/tools, typing, cmap, draft bundle/merge, app state)
deno test supabase/functions/notify supabase/functions/feedback supabase/functions/send-update   # the Change Request emails (events + templates); the font page's feedback (checks + email); Review › Feedback's update emails (checks)
```

Default build output is `builder/JianZiPu.ttf` (gitignored, as is the
`--fea-out` copy `builder/JianZiPu.fea`); nothing tracked is
overwritten unless you pass `-o`. A plain build reads only from
`builder/inputs/` (tracked: `design.json`, `components.csv`,
`svg/`; `layouts.json` only for `--classic_pos`). The base font
`builder/src_font/TW-Kai-98.ttf` is gitignored and must be copied in
by hand once. Dev tool: the Builder app (`app/`, see below; its Build & test screen
live-tests any built .ttf). `.claude/launch.json` has a `builder` entry that
starts the web server.

The old FontForge pipeline (`src-fontforge/`: `scripts.cjs`, the
`fontForge*.py` scripts, the `.sfd` sources and v3.x backups) was removed on
2026-10-18; it is in git history under the tag `fontforge-final`. The
regression fallback is now the classic positioning path below
(`--classic_pos`, golden `tests/JianZiPu.ttf`).

Help text: the Builder's help lives in `app/src/lib/help.ts` (each panel's ? popover, `LAYOUTS_HELP`
/ `EDITOR_HELP`, and the help page's sections list) and `app/src/routes/help/+page.svelte` (the rest
of the page, which also renders the panel entries). Before committing a feature change, check
whether any help text describes what changed and update it in that one place; retake screenshots
with `npm run help:shots` when a screen's look changed. Then run `npm run help:export` and commit
what it writes: the Builder's pages are empty without JavaScript and behind sign-in, so the public
copies on jianzipufont.com (`/help/`, `/help.md`, `/llms.txt`) are what search engines and AI tools
read. The export renders the page with `everyone` (both the online and own-computer wording), so
keep `{#if online}`/`{#if local}` text readable side by side. The "Messages and errors" section
quotes the app's messages word for word so a pasted message finds its fix: when you change a
message's wording, change it there too.

Run both test suites after any code change (`npm test` in `app/`, `python3 -m pytest tests` in
`builder/`; `tests/test_shaping.py` additionally needs a freshly built font and compares it
with the golden).

## Architecture

### Repo layout

- **`builder/`** — the font build pipeline (below) and the web server that serves the Builder app (`app/`) at builder.jianzipufont.com; renamed from `font/` on 2026-10-19. `README.md` there is the detailed reference.
- **`site/`** — the public font page at jianzipufont.com (static: `index.html`, `keyboard.png`, and the released `JianZiPu.ttf`), deployed by Cloudflare Pages from `main`. The glossary is kept apart from the font: it lives in Supabase (`supabase/010_glossary.sql`: `glossary_versions`, every save a version, admins write; the public `glossary` bucket), admins edit it in Glyphs → Glossary (`app/src/lib/glossaryStore.ts`, `GlossaryPublish.svelte`: Save = a new version, **Publish glossary** stores `published.json` with the HTML that `POST /api/glossary/render` writes from the released font's spellings, History brings a version back), a tester's rows stay in their draft until Review's Save decisions keeps them into a version (`keptGlossary` in `lib/requests.ts`; a request with only glossary changes kept ends as `released` with no version, shown as In the glossary), and the page loads the published glossary when it opens (the script after its glossary: the page's other scripts are `type="text/plain" data-late` and run after the swap; `?rc=<version>` shows a release candidate's glossary in its font, from `rc/<version>.json` + `.ttf`, written by the Release screen's Build candidate). A row whose glyph isn't in `components.csv` waits (`glossary.waiting()`): the page file leaves it out until a release has the glyph, and Publish draws it meanwhile (`lib/glossaryDrafts.ts`: its example laid out by the admin's Builder, stored in `drafts.json` beside `published.json`, with its `words`: each `{{u}}` in a definition, description or the foot of the page, and each custom row's Output line (`customOutputs`), that uses such a glyph or a spelling the server's `components.csv` types differently, drawn (`app.drawnWords`, `jzpWords`/`withDrawnWords` in `lib/glossaryDrafts.ts`) and shown on the draft tint (its tooltip "draft: 掐起 · c"), with `hints`: how to type each (`app.wordHints`, `lib/spellOut.ts`, a port of the page's `rewrite()` and `spelling_table`, which the page uses for its own words' tooltips; each inline jzp's box is its em grown to its ink, measured on a canvas: `lib/jzpBox.ts`, the page's `fit` script); the page shows it as a faded Draft row under Coming next, where visitors comment on it: kind `comment`, `upcoming_id` = its `g-…` id). A character on its way into the font is just such a row (a custom row with a `*` for its glyph until it's drawn), and Review › Feedback links the requests for it by the row's id (`r7kq2m`). `site/glossary.json` is the repository's copy of the published glossary (`python3 -m jzpbuild.glossary --pull`; a release candidate does it), no longer a font file. The page file's glossary tables (between `<!-- glossary <id> -->` markers), the copy for readers without JavaScript, are generated by `builder/jzpbuild/glossary.py` (the Builder previews them from unsaved spellings: More → Check the glossary…, `POST /api/glossary/check`; online from the tester's draft, which is why the `Dockerfile` copies `site/index.html`, `site/glossary.json` and `site/JianZiPu.ttf`) from `site/glossary.json` (its section titles, `groups`, each with a description and its subtitles in order, all between one `<!-- glossary all -->` marker pair plus the contents links in `<!-- glossary nav -->` and, above the copyright line, the foot of the page in `<!-- glossary footer -->` (`footer` in `site/glossary.json` and the layout: Markdown with headings and footnotes `[^1]: …`, `footer_html`/`footerHtml`, edited in Glyphs → Glossary's Foot of the page, merged as one item `glossary-footer`); descriptions and definitions are a little Markdown (headings, links, `[^1]` linking to a footnote), `markdown()`/`meaning_html()` in `glossary.py` and `markdown`/`meaningHtml` in `lib/glossary.ts`, other HTML escaped; and each subtitle's title, description, optional default example (none: each row typed on its own after a colon), and its rows in page order: a glyph, or a word written together like :带起, with an optional meaning and, in a usage section, an optional example of its own, or a custom row (a word row with `custom`: its 中文, ASCII, 拼音, Input lines and Output lines all written by hand, its glyphs what it stands for (none for a term that isn't a glyph of its own, like 虚; a glyph may have several rows), added from a row's editor or + Add an entry's Advanced; `clean_custom`/`_custom_row` in `glossary.py`, `cleanCustom`/`isCustom` in `lib/glossary.ts`, the editor in `GlossaryTable.svelte`) (`usage`, made in either language by `usageFrom` in `lib/glossary.ts`); edited in the Builder's Glyphs → Glossary, `app/src/lib/glossary.ts` + `GlossaryTable.svelte`, saved online by admins, else with `PUT /api/glossary`; a tester's are carried by drafts and Review a row at a time) and `components.csv`'s spellings; never edit the tables by hand. The same command writes the page preview's spelling table (`<!-- glossary spellings -->`, `spelling_table()`), which its Write it in 简体 / 繁體 / ASCII buttons use after shaping the text with HarfBuzz. A release candidate pulls the published glossary into `site/glossary.json` and regenerates the tables, and `scope` allows that one change to `index.html` on a release branch. `tests/test_glossary.py` also types every example on the page, the lessons included, through the CSV's spellings. A font is published as a release from the local Builder's Release screen (`/release`, `jzpbuild/release.py`): kept changes go to the branch `next` as you choose (the screen's Next section: Switch to Next merges main in, Copy them in, Save, Add to Next commits "Next: <titles>", pushes, and marks the requests `in_next`, `supabase/014_next.sql`), then a `release/<version>` branch made from `origin/next` (main while there's none) with main merged in (Start release records the requests In Next then as its own: `change_requests.release`; others kept are held for the release after, `heldBack`, unless added with Add to this release), holding only font files; each Build candidate merges the release branch into `next` and Publish merges main (`merge_into_next`, in a scratch worktree), so Next is the open release plus what's held; those steps (and Put Next online) put Next and the candidate online for the online Builder (the public `lines` bucket, `supabase/014_next.sql`: `<line>/latest.json`, `<line>/<commit>.json` and `.ttf`; the local server's `GET /api/release/line?ref=` and `line.ttf`, Next's font built into `builder/cache/next/`; `publishLine` in `lib/lines.ts`), where each draft is on a line (`BaseVersion.line`: Stable, Candidate or Next; new drafts start on Next; Change line… = the update dialog's line picker, a three-way merge to the chosen line; `app.lineData`, `lineSvgs`, `serverSvgs` in `state.svelte.ts`, and a hosted build sends what differs from the server's Stable); candidates tagged `v<version>-rc.N`, then `v<version>` on main; `.github/workflows/release.yml` turns each tag into a GitHub Release with the font, `scope.yml` keeps font files and code on separate branches (release branches and `next` hold only font files, checked on pull requests and on pushes to `next`). The version is `builder/VERSION` (three-digit minor, 3.100); `CHANGELOG.md` lists each version (see `docs/maintainers/releasing.md`). A page change that waits for the next release goes in `site/vnext.html` (drawn with the newest candidate's font, else Next's from the `lines` bucket, else `site/JianZiPu-vnext.ttf`, built from main; `releasing.md` "The next release's page") and replaces `index.html` in a pull request after the release. Each version has a frozen page of its own at jianzipufont.com/v<version> (`site/v3.301/`: the page with its glossary written in, no drafts or feedback, its own copy of the font; `builder/jzpbuild/snapshot.py`, frozen when the next version comes out: each Build candidate writes the released version's from main, and points `site/_redirects` at the live page for its own version, which its release notes link (`tag_notes`); `releasing.md` "Version pages"). Preview with the `site` entry in `.claude/launch.json`, or at `/site/` on any Builder server (a pull request's Railway preview shows that branch's page; builder.jianzipufont.com/site is main's, the same as jianzipufont.com; `_serve_site` in `webserver.py`, the `Dockerfile` copies all of `site/`).
- **`builder/jzpbuild/positioning/`** — the positioning model: `schema.py` (design file) → `shapes.py` (word shapes) → `resolve.py` (x/y) → `emit.py` (cursive-attachment GPOS). `tests/test_positioning.py` covers it. Widths: a word's parts are 0 wide and the space after it is its width; a word typed in Latin also takes its width itself when no space follows (`emit.word_advance`), which it can because `features.gen_word_mark` puts a zero-width `word_mark` glyph in front of it. A word typed in Chinese gets no mark (Safari measures it a character at a time, Word shapes it apart from its space), so it needs a space or `+` after it or a `#` before it. No rule changes a space: Safari draws a space as wide as the font file says. The comments above `COLON_WIDTH` in `emit.py` have the measurements.
- **`builder/jzpbuild/webserver.py`** — stdlib HTTP server: JSON API (`/api/design`, `/api/resolve`, `/api/words`, `/api/glyphs`, `/api/typing/preview`, `/api/build`, `/api/config`, `/api/base`…) plus the built app at `/`. `--hosted` (`jzpbuild/hosted.py`) is the pilot mode on Railway: read-only, POSTs need a Supabase-signed-in tester, builds per tester from their draft, base font fetched from Supabase Storage.
- **Hosted pilot** — `Dockerfile` (Railway), `supabase/00*_*.sql` run in order (001 profiles, the private `assets` bucket; 002 the `drafts` table with `save_draft()`; 003 retires the old drafts bucket, after `python3 -m jzpbuild.migrate_drafts`; 004 Change Requests; 005 `drafts.request_draft`, a Change Request saved before sending; 006 `feedback`, messages from the font page's feedback form with a status (new/read/need_info/wont_do; `ticket` only on old rows, the ticket is its own link), 007 their `kind` (row/page/contact: Contact me uses the same form), 008 the kinds `request` (Request a character: `details` holds its 中文, pinyin and where it was seen) and `comment` (on a draft row of the page, `upcoming_id` = its `g-…` id; on old rows a coming character), 010 the glossary kept online: `glossary_versions` with `save_glossary()`, the public `glossary` bucket; 011 WIP only a status (drops 009's trigger); 012 `feedback.glossary_id` (the glossary row a message is about or became, moved from `upcoming_id` where that was an `r…` id), `example` and `comments` (Review › Feedback's Table and update email); 013 the status `next` (In next release: its example in the next release's font, its row linked on /vnext) and PNGs in the `glossary` bucket (the email's examples, `mail/`); 009 the statuses `wip`/`done` and the retired coming characters: the `upcoming` table and public bucket (the font page's old ghost rows, listed by the feedback function's `GET`, which only the live `index.html` still reads until `vnext.html` replaces it; the Builder no longer writes them, an old link `u12` shows in the Inbox with Remove the old link); the form runs Cloudflare Turnstile when `window.TURNSTILE_SITEKEY` and the `TURNSTILE_SECRET` secret are set (`TURNSTILE_REQUIRED` then refuses messages without a check), taken by the Edge Function `supabase/functions/feedback` and emailed to the admins through Resend; the form is in `site/index.html`, its address `window.FEEDBACK_URL`), `supabase/emails/` (the auth email templates and subjects, pasted into the dashboard by hand; `preview.html` there fills each template's variables with your values, served by `python3 -m http.server`), spec `docs/PILOT-UX.md`. A tester's work is a draft bundle (`app/src/lib/bundle.ts`: manifest + design.json + components.csv + the glossary's rows + changed SVGs + base copies), one row per tester in the Supabase `drafts` table; the owner merges drafts in the local Builder's `/review` (three-way, `app/src/lib/merge.ts`) and commits. The Supabase service key stays on the server, never in the app or repo.
- **`app/`** — the JZP Font Builder (SvelteKit 2 / Svelte 5, static build, no backend of its own). Screens: Glyphs (grouped by area; Tiles | List view | Glossary switch, Glossary = the font page's glossary a section at a time, rows dragged into order, with Not in the glossary (glyphs with spellings no row shows) above to drag from (`GlossaryTable.svelte`), List view = spreadsheet of the `components.csv` spellings with clash checks, paste, CSV import/export, and Try it through the unsaved spellings via `/api/typing/preview` — see `docs/KEY-ENTRY-UX.md`; + the glyph editor at `/glyphs/<name>/edit` and `/glyphs/new`: Paper.js canvas, paperjs-offset for thicken/outline, esm-potrace-wasm for tracing, a Text tool that types characters in the base font as shapes (`lib/glyphed/text.ts`, `GET /api/base-font/outline`, `jzpbuild/base_outline.py`), dockable panels like Layouts (Selection/Compare/Glyph/Typing/Try it/Checks/Tester); writes `inputs/svg/<name>.svg` via `PUT /api/svg/<name>`), Layouts (canvas + dockable panels: Structure/Spacing/Centering/Area Properties…; Area Properties (`AreaPanel.svelte`, helpers in `lib/areas.ts`) replaced the old Areas screen: area switcher, box size with a canvas preview before Enter applies it, members with the position decimals as a 13 × 10 grid, + New area and Delete area (only an empty area no word type uses; otherwise a banner says why); deep link `/layouts?area=<id>&g=<glyph>`; the panel frame is `PanelWorkspace` + one `PanelStore` per screen in `lib/panels.svelte.ts`, the word strip is the shared `WordTester`), Build & test (`/test`: each build goes to its own temp dir, served at `/api/builds/<id>/JianZiPu.ttf`, downloadable; one exact TTF loaded via FontFace under its own family, from a build or a local file; "Test the design" view (`view=words`) = live preview vs font per word, "Test the font file" view (`view=text`) = running text with liga/kern/vertical and a second font; `/tester` redirects to the font-file view, helpers in `lib/buildtest.ts`), Review (`/review`, admin (`profiles.role`), local or hosted, the tab shows online only for admins: Change Requests (Keep/Skip per item + reply, Save decisions on the request, leaving with them unsaved asks first; `?request=<id>`), then testers' current drafts or a .zip, Keep/Skip per item, Apply = one undo step (hosted: into the admin's own draft); tab `?tab=feedback` (the font page's feedback, View Inbox | Table; filters Show, Kind, Glossary ID (linked to a row or not), From, Find, and Examples in: the font the examples are drawn in, Stable `/site/JianZiPu.ttf`, each candidate's `rc/<tag>.ttf` in the `glossary` bucket, Next (`lines/next/<commit>.ttf`, else `/site/JianZiPu-vnext.ttf`), `lib/feedbackFonts.ts`; Inbox `FeedbackInbox.svelte`: status, ticket, note, pictures through the Supabase client, a short id, its glossary row (`glossary_id`, a searchable picker, `lib/feedbackRows.ts`), example and comments, `&f=<id>` opens one; Table `FeedbackTable.svelte`: columns ticked and ordered, saved in the browser (Feedback info: a message's parts a line each), a cell saves on leaving it, rows ticked for the email; Email them an update… `FeedbackMail.svelte`: an HTML email to each sender, a tab each, editable in place, with From/BCC (`hi@jianzipufont.com`) and Subject, examples drawn as PNGs (`lib/exampleSvg.ts`) uploaded to the `glossary` bucket's `mail/`; Send now goes through the admin-only Edge Function `supabase/functions/send-update` (Resend, only to the messages' sender) and adds "Emailed an update on <date>" to each note; under a Glossary ID, `FeedbackAlso.svelte`: other people who asked for that row, and the same sender's other messages on it to close as duplicates (Won't do + "Duplicate of #…" in the note; `alsoAsked` in `lib/feedback.ts`); `lib/feedback.ts`); hosted, not an admin: Import a .zip, `?mine` = Your changes: Undo this change per item or per spacing rule, Send Change Request…), Your Change Requests (`/requests`, hosted: status, reply, what was sent, Withdraw; nothing is locked once sent: changes stack like commits, `stackOf`/`rebase`/`stacked` in `lib/requests.ts` put the draft on top of its requests' changes (Sent, and the ones not skipped since; withdrawn and declined hold nothing), Your changes and Send offer only what changed since, and a request records the one each change is on (`manifest.onTop`, shown as On top of in Review)), Release (`/release`, local: start a release branch, add kept changes, build a candidate, publish; `lib/release.ts`, server side `jzpbuild/release.py`); Import/Export of `design.json`, draft .zip. Design and spelling edits stay in the browser until Save (hash-checked, writes `design.json` and `components.csv`, waits while a spelling clashes; the glossary: an admin's Save makes a version online, `app.glossaryDirect`, never on an autosave; a local Builder not signed in as an admin writes `site/glossary.json`); glyph files save from the editor at once (hosted: into the draft), glyph files from a Review Apply wait in `app.pendingSvgs` for Save. App state is `lib/state.svelte.ts`; hosted sign-in `lib/hosted.svelte.ts`, draft storage `lib/drafts.ts`, pilot dialogs `lib/pilot.svelte.ts` + `PilotDialogs.svelte`. Characters a font lacks show in red (cmap parsed in `app/src/lib/cmap.ts`).
- **`docs/maintainers/`** — tracked: the maintainer guides (`reviewing.md` Change Requests, `releasing.md` the release process, versions, scope rules and troubleshooting, `setup.md` the one-time setup of Supabase, Railway, Resend, GitHub, Cloudflare, EmailOctopus); `CONTRIBUTING.md` at the root is the contributor entry point. When a review, release or setup step changes, update these (and the Builder's help) in the same change.
- **`docs/`** (everything else) — local only (gitignored since 2026-10-19, `docs/*` with `!docs/maintainers/`; older copies are in git history): UX specs, one per screen or feature (`*-UX.md` plus Kat's HTML wireframes); `docs/BUILDER-UX.md` is the main spec (written against the previous data model; the app maps its Layouts screen onto `design.json`; areas live in the Area Properties panel, see `docs/AREAS-PLACEMENT-UX.md`). `docs/ROADMAP.md` holds the decisions. Superseded reviews and wireframes are in `docs/archive/`.

### Font pipeline (builder/, pure Python)

```
Builder app (app/) ──(webserver API)──▶ builder/inputs/{design.json, components.csv, svg/}
builder/src_font/TW-Kai-98.ttf ──(jzpbuild/base.py: subset + ch_* rename + metrics)──▶ base glyphs
inputs/svg/*.svg ──(jzpbuild/glyphs.py: picosvg + pathops + cu2qu)──▶ PUA component glyphs
builder/inputs/{components.csv, edge_cases.fea} ──(features.py)──▶ GSUB .fea
builder/inputs/design.json ──(jzpbuild/positioning/)──▶ GPOS .fea   (--classic_pos: gpos.py + layouts.json)
                                  └──(fontTools feaLib)──▶ builder/JianZiPu.ttf
```

### Key input files (sources of truth)

- `builder/inputs/design.json` — the positioning design (version 2): `areas` (box size, member glyphs, advance), `layouts` (word types: slots with alternatives/repeat, spacing `relationships` with glyph-conditional gaps, `center`). Edited by the Builder app; also importable/exportable there.
- `builder/inputs/components.csv` — the spellings: `glyph_name,vert_variant,common,latin,latin_alt,simplified,traditional,pinyin` (glyph_name is the ID; pinyin is reference only; a spelling field may hold several, space-separated (`gou ggou`, `牽 牽甲`), each typing the glyph, the first the main one: `data.words`/`GlyphRow.spells`, `glossary.first`, `T.spells`/`T.main` in `lib/typing.ts`; the font page's glossary is `site/glossary.json`, not a column here; a vertical form stores only the `vert_variant` link on its partner plus spellings of its own). Drives ALL generated substitution rules, including `l2j_digit_liga` for Latin spellings with a digit (zhi4/xi4/fu4). Edited in the Builder's Glyphs → List view; area membership lives in `design.json`.
- `builder/inputs/glyphRename.csv` — optional overrides: unicode char → ch_* glyph name for Han chars that want a mnemonic name; any other referenced character still builds fine with an auto-derived uniXXXX name
- `builder/inputs/edge_cases.fea` — the few hand-maintained disambiguation rules (today only `ch_dc_sub`)
- `builder/inputs/layouts.json` + `builder/jzpbuild/gpos.py` — legacy classic positioning (frame geometry + declarative rule builders), only used by `--classic_pos` and `tests/parity_report.py`
- `builder/jzpbuild/config.py` — metrics, name table, PUA codepoints, all generated-artifact paths (single source of truth, no fallbacks)


### SVG components

`builder/inputs/svg/` contains all PUA glyph SVGs, drawn or imported in the Builder's glyph editor:
- `lg_*` — large glyphs (strokes: 勾 gou, 挑 tiao, etc.)
- `md_*` — medium glyphs (finger positions, strings)
- Other prefixes for hui markers, decorations, etc.

### Design system (Builder UI)

The Builder follows the JZP Font Builder design system:
https://claude.ai/artifact/SNGE3ACTZxtP2PLRatJnv8 (read it with the Artifact tool, `project/README.md`
first, then `tokens.json`, `states.md`, `canvas-and-overlays.md`, `layout-and-density.md` and the
component READMEs). `app/static/help/design.html` (served at `/help/design.html`) is a static snapshot
of it for people without access to the artifact; after changing the design system, refresh it with
`app/scripts/design-export.py` (its header says how) and commit it. In short: pale rice paper (`--bg-app`, `--bg-panel`), calligraphy-ink black, one seal red
`--accent` (anchor, highlighted component, destructive actions only); link blue (`--link`) for links,
focus and selection (`--sel-bg` + `--sel-border`); every status is colour + icon + word (`.pill.saved`
✓, `.pill.draft` ● dashed, `.pill.danger` ×, `.pill.info` ◐); EB Garamond for titles and panel titles,
Literata for everything else, mono for spellings and ids; edges not shadows (shadows only on menus,
toasts, dialogs, drags); sentence case, no emoji, no exclamation marks.

- Tokens live in `app/src/app.css` under the system's names (`--bg-*`, `--ink*`, `--border*`,
  `--status-*`, `--ov-*` canvas overlays, `--space-1…9`, `--radius-*`, `--control-*`, `--t-caption…title`,
  `--font-*`), with both themes. Use them; never add literal colours or off-scale spacing.
- Shared classes in `app.css`: buttons (`.primary` one per view, `.quiet`, `.danger`, `.sm`, `.lg`),
  `.chip` (choices; `aria-pressed`/`.accent` for on, `.dashed` for "any"), `.pill` (status), `.tag`,
  `.banner.info|draft|danger|saved` (with a `<span class="ic">` icon), `.toast`, `.modal-bg` + `.modal`
  (dialog), `.float` (menus, popovers).
- Fonts are self-hosted from `@fontsource-variable/{literata,eb-garamond}` (imported in
  `routes/+layout.svelte`); Chinese is TW-Kai (emfont's "CNSKai") then LXGW WenKai TC, loaded by
  `lib/webfonts.ts` (`--font-cjk`; the same order as the font page), with Noto Serif SC / Songti as the offline fallback.
- Icons are Lucide (`@lucide/svelte`), imported only through `app/src/lib/icons.ts`, which names each
  one by its job (`<I.Close />`, `<I.Folded />`, `<I.Warn />`…); 16px / 1.5px is set once in
  `routes/+layout.svelte`, square caps in `app.css`. Use those names instead of text symbols
  (×, ▾, ⋯, ✓…); `{@html}` help strings can't hold components, so name the button in words there.
- Icon-only buttons say what they do with `data-tip="…"` (instant tooltip, `lib/tooltip.ts`; add
  `data-tip-side="right"` beside a left rail) plus an `aria-label`, not `title`, which shows only after a delay.
- Phones: desktop is the Builder; everything phone-only sits below one breakpoint, `@media (max-width: 759.98px)`
  in CSS and `phone.on` (`lib/phone.svelte.ts`) in code. Phone behaviour lives in the shared pieces (the
  top bar and bottom tabs in `routes/+layout.svelte`, `PanelWorkspace`'s phone arrangement,
  `NeedsComputer`), not per-screen media queries. Every route says what it is on a phone in `SCREENS`
  there (a new route needs a computer until it's added; `phone.test.ts` checks), phone edits go through
  the same state functions as desktop, and a phone screen goes into `scripts/phone-check.mjs`. On a
  phone the controls are a size up (`--control-touch` 44 px for the large ones) and a finger drags on a
  canvas only after a press and hold (`lib/hold.ts`). Help screenshots stay desktop-only.
- Canvas: part boxes 1px `--ov-part`, anchor `--ov-anchor`, active part 2px `--ov-active` with
  `--ov-handle` handles, area/rule base `--ov-area`, measurements `--ov-measure`, guides dashed
  `--ov-guide`; Review's Before / After use `--ov-before` (dashed) / `--ov-after` (`SvgText` `tone`).
