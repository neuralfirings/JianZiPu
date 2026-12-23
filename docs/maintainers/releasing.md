# Releasing the font

How a new version of JianZiPu goes from approved Change Requests to a font people
download. Everything here runs from the **local** Builder's Release screen
(`/release`) on the maintainer's computer. The online Builder can't make a
release.

The first release made this way was 3.200 (October 2026). Its pull request,
https://github.com/neuralfirings/JianZiPu/pull/48, is a good example of what
one looks like.

## The short version

1. On Review, online or on your computer, decide on the Change Requests (see [reviewing.md](reviewing.md)):
   try each one first with **Try in Build & test** (Test the design, then
   Undo). Approved glossary rows go into the glossary at once; if you like, put
   them on the font page as drafts for comments with **Review and publish…**
   in Glyphs › Glossary.
2. As often as you like: Release → **Switch to Next**, **Copy them in** (the
   changes you approved in Review), check them, **Save**, then **Add to Next**. The
   requests become **In Next** ([Next](#next)).
3. Release → **Start release** `3.300`: it starts from Next, and the requests
   In Next are in it. A request approved since stays held for the release after
   (add it to Next); **Add to this release** only if it can't wait, then **Copy
   them in**, check in Layouts and Build & test, and **Save**.
4. **Publish glossary** if the release's new glyphs have glossary rows you
   haven't published (the Release screen says so), then **Build candidate**. This
   tags `v3.300-rc.1`, GitHub publishes a pre-release, and the candidate gets a
   glossary page of its own. https://jianzipufont.com/vnext now draws with its
   font and its Download gives it: send that to people who should try it.
5. Open the pull request, test the candidate, and build `rc.2` and so on if
   something needs fixing.
6. Merge the pull request with **Create a merge commit**, not squash or rebase.
7. Release → **Publish**. This tags `v3.300` and GitHub publishes the release.
8. In Review › Feedback, set the visitors' requests for characters this release
   added to **Done**, and write to the people who asked with **Email them an
   update…** ([Characters on their way](#characters-on-their-way)).

## Next

Next is the branch `next`: the line the next release is made from. There are
three lines in all:

| Line | Where it lives | Holds |
| --- | --- | --- |
| Stable | `main` (font files arrive only through a release) | the released font |
| Candidate | `release/<version>`, tagged `v<version>-rc.N` | a test version of the next release |
| Next | the branch `next` | every change approved for the next release, from the day you add it |

You don't have to wait for a release to take approved changes in. On the Release
screen's **Next** section:

1. **Switch to Next.** The Builder fetches from GitHub, switches to `next`
   (making it from main the first time), and merges main into it, so it has
   today's code. Font files saved and not committed (changes you approved in
   Review before switching) come along: they're put aside, and brought back
   on `next`. Anything else not committed (code) stops the switch. If what you
   bring clashes with Next (Next already has some of it), Next is left as it
   was and your files stay in `git stash`: Approve them again in Review on Next,
   Save, then `git stash drop`.
2. **Copy them in**: the same step as a release's ([step 2](#2-add-the-changes-you-approved-in-review)),
   over the requests that are In review with approved changes. A request already In
   Next shows **In Next**.
3. Look them over and **Save**.
4. **Add to Next.** The Builder builds the font to check it (nothing is kept),
   commits `builder/inputs/` as "Next: <request titles>" and pushes `next`. The
   requests become **In Next**, and their authors get an email.

Next differs from main only in font files, like a release branch
([Scope rules](#scope-rules)). Code never goes into it directly, only by
merging main, which Switch to Next does each time. **Start release** then
branches from GitHub's `next` (from main while there is no Next) and merges
main in as well, so a release holds everything in Next plus today's code,
and the requests In Next then are the release's.

### While a release is open

Next is then "the open release + what's held for the one after":

- **A request for the release after** (the usual case): add it to Next as
  above. The release doesn't see it: its step 2 lists it under **Approved, not in
  this release**, and it stays **In Next** when the release is published.
- **An important fix that can't wait**: on the release branch, choose **Add to
  this release** on it, then **Copy them in**. It reaches Next with the
  candidate.
- **A fix you make on the release branch** reaches Next on its own: every
  **Build candidate** merges the release branch into `next` and pushes it, and
  **Publish** merges main into it. This runs in a scratch copy, so your own
  stays on its branch.

If a candidate's fix and a request held in Next changed the same lines, the
candidate is still built, Next is left as it was, and the screen says which
files clashed ([When main and Next clash](#troubleshooting) has the fix by
hand; merge the release branch instead of main).

Moving between them: **Switch to Next** and **Switch to release 3.300** on the
Release screen. Either needs your changes saved and committed first.

### The lines online

Testers' drafts are on one of the three lines, and a new draft starts on Next,
so what they make goes on top of everyone else's approved changes. The online
Builder reads Candidate and Next from the public Supabase bucket `lines`
(`supabase/014_next.sql`), which the Release screen fills from your computer:

- **Add to Next** builds Next's font into `builder/cache/next/` (it checks it
  builds anyway) and puts Next online: `lines/next/<commit>.json` (its design,
  spellings and drawings), `lines/next/<commit>.ttf`, then
  `lines/next/latest.json`, which says where Next stands.
- **Build candidate** puts the candidate online (`lines/candidate/…`, with the
  candidate's `site/JianZiPu.ttf`), and Next again after merging the release
  into it; **Publish** puts Next online after merging main into it.
- **Put Next online** in the Next section does it by hand, for a Next pushed
  from another computer (its font only if it was built here) or after a step
  couldn't (the screen says so). The section shows which Next is online, and
  warns when it isn't the one you have.

A tester moves a draft between lines with **Change line…** in the Your draft
popover: Stable (the released font), the candidate while its release isn't
out (to fix something in it), and Next. It's a three-way merge from the line
the draft is on to the one chosen, like bringing in updates, so the tester's
own changes stay. A Change Request records the line it's on (`onTop`'s
`base.line`); Review's three-way merge takes care of the rest. When a
candidate's release is out, drafts on it are asked to move to Stable or Next.

A hosted build sends the server everything the draft has that the server's
files (Stable) don't, Next's changes included, so a draft on Next builds
Next's font plus the tester's changes.

## Before you start

- You need a one-time setup: see [setup.md](setup.md), "Your computer".
- Get the latest main and rebuild the Builder app. `app/build/` isn't in git,
  so `git pull` alone leaves you with the screens from your last build:

  ```bash
  git switch main && git pull
  ```
  ```bash
  cd app && npm install && npm run build
  ```
- Start the local Builder (`cd builder && python3 -m jzpbuild.webserver`) and
  open http://127.0.0.1:5713/release. If it was already running, restart it
  after the pull so it runs the new code too.
- Sign in as the admin on Review. Without signing in, the Release screen can't
  see the Change Requests, and **Build candidate** and **Publish** stay greyed
  out.
- Your copy must be clean, with no uncommitted changes. Commit or stash them
  first.
- Supabase needs `supabase/012_feedback_table.sql`,
  `supabase/013_feedback_next.sql` and `supabase/014_next.sql` (the In Next
  status, and the `lines` bucket for [the lines online](#the-lines-online)) run for Review › Feedback's glossary links,
  the In next release status and update emails, and the `notify` function with its webhook
  for the testers' emails ([setup.md](setup.md)).

## Step by step

### 1. Start a release candidate

Type the version (the screen suggests the next one; see
[Versions](#versions)) and choose **Start release**. The Builder fetches main
and Next from GitHub, creates the branch `release/<version>` from `origin/next`
(from `origin/main` while there's no Next), and merges main into it. You are
now working on that branch: the Builder's files are Next's, with main's code.
Commits on your `next` that aren't pushed yet are left out: **Add to Next**
first (the screen warns you).

A release branch holds **only font files**:

- `builder/inputs/`
- `builder/VERSION`
- `CHANGELOG.md` (open to code branches too, for the Unreleased lines)
- `site/JianZiPu.ttf`
- `site/version.json`
- `builder/tests/JianZiPu.ttf`

Builder code goes to main on its own branch (see [Scope rules](#scope-rules)).

### 2. Add the changes you approved in Review

In Review you chose Approve or Reject for each change in a Change Request. The
release holds the requests that were In Next when it started (Start release
records them, which is why it needs the admin sign-in); their changes are in its
files already. Others you approved are listed under **Approved, not in this release**,
held for the one after: **Add to this release** puts one in (**Add all** for
every one, as when there's no Next), and **Leave out** takes a request you added
back out before it's in. **Copy them in** copies the release's requests'
changes into its files, oldest request first, as
unsaved changes; nothing reaches git until you **Save**. Each request's row
says where it stands:

- **In this release**: your Builder has every change you approved in it.
- **N to copy in**: changes still to copy.
- **N changed here since: pick**: changes your Builder has changed since the
  request was sent (main, or an earlier request). The button then says **Pick
  versions…**.
- **Waits for a drawing: _glyph_**: you approved how that new glyph is typed, or
  its place in an area, but not its drawing. The font can't be built with a glyph
  that has no drawing, so that part isn't copied in; it comes in with a later
  request whose drawing you approve.

For changes changed here since, the screen opens that request with each marked
**Conflict**: before, the request's version and your Builder's now, side by
side. Pick one (**Use the request's** or **Keep your Builder's**), then
**Apply**, and it carries on with the next request. When you keep your
Builder's for every change shown, there is nothing to apply: the button says
**Done: keep your Builder's**, and it carries on the same way.

**Preview** beside a request shows its changes your Builder doesn't have as
the request does (the ones to copy in, and the ones changed here since, with
your Builder's version beside them) without copying anything in. It stays
there once a request is in, for the ones you changed since.

Only approved changes come in. Rejected ones stay in the tester's draft, to send
again. A request on top of an earlier one (**On top of** in Review) holds that
one's change too, like a commit holds its parent's: a glyph 5 long, 5 → 8 in
the first request and 8 → 7 in the second. Approve the second and it comes in at
7, whether you approved the first or not; there's nothing to pick. Only when your
Builder changed it some other way since (6, say) is it a conflict here.

**Seeing a clash before this step.** You don't have to wait for Copy them in
to find one. In Review, with your Builder on main and nothing tried (Undo or
Discard first), a request's page marks each such change **Changed in your
Builder too**, and its **Conflicts** button lists them; for a word type, **Show
JSON changes** shows how the two versions differ. **Try in Build & test** shows
the request's version of them and names them in its message. Two requests that
change the same word type clash with each other only here, once the first one
is in; decide which should win before you start, and say so in your replies.

### 3. Check and adjust

Look the result over in Layouts (the word strip) and in Build & test. **Test
the design** draws each word live, unsaved changes included; **Save & build**
saves first, then builds a font to type in (on the release branch that's what
you want). A warning under a word says, when you hover over or tap it, which
glyph isn't drawn and why: usually a new glyph in no area (add it in Layouts ›
Area Properties) or one the word type's spacing rules don't name. Glyphs ›
Glossary shows the same for a row. Fix anything you like here: you are the last
reviewer, and that includes a request's own changes (a spelling added to its new
glyph, a gap moved). Once a request is in, a change you make to it here shows as
**N changed by you since** beside its **In this release**, and stays as you
saved it: there's nothing to copy in again. Then **Save**, which writes `builder/inputs/`. Glossary changes
you make here are saved into the glossary online, as on any other branch: the
glossary isn't a font file ([The glossary](#the-glossary)).

### 4. Build the candidate

The changelog entry is filled in from the lines code changes queued under
`## [Unreleased]` in `CHANGELOG.md` (see [A fix that doesn't come from a Change
Request](#a-fix-that-doesnt-come-from-a-change-request)), then the requests'
titles and credits ("thanks to Mei Chen"). A second candidate starts from the
first one's entry. Edit it before you build. It becomes the `CHANGELOG.md` section
and the GitHub release notes. Use the Keep a Changelog headings: `### Added`,
`### Changed`, `### Fixed`, `### Removed`.

**Build candidate** then does this:

1. Checks the branch carries only font files.
2. Copies the **published** glossary from Supabase into `site/glossary.json`
   (the repository's copy), then rewrites the glossary tables on the font page
   (`site/index.html`, and `site/vnext.html` when there is one) from it and
   `components.csv` (`python3 -m jzpbuild.glossary --pull`), so the page files
   have the published glossary with this release's spellings: rows that waited
   for the release's new glyphs are in it now. With no network, or nothing
   published yet, the files stay as they are and the log says so. See
   [The glossary](#the-glossary).
3. Commits `builder/inputs/` and the pages as "3.300: changes from N Change Requests".
4. Writes `builder/VERSION` and builds the font into `site/JianZiPu.ttf`, with
   name ID 5 "Version 3.300; git-<that commit>" and `head.fontRevision` 3.3,
   then rewrites the glossary tables once more with the new font.
5. Runs the builder tests (`cd builder && python3 -m pytest tests`) on that
   font: the tests that type the page's examples need the font that goes with
   this release's spellings, not the last release's. They run without the
   Supabase settings in `builder/.env`, so they never read or write the live
   glossary. If they fail, it stops there and the log shows which test failed
   and why ([Troubleshooting](#troubleshooting)); the design commit and the
   built font stay, so fix what the log names, **Save**, and **Build
   candidate** again.
6. Writes `site/version.json` and the `CHANGELOG.md` entry (and empties
   `## [Unreleased]`: its lines are in the entry now), freezes the released
   version's page, `site/v3.200/`, as main has it (see
   [Version pages](#version-pages)), then commits them
   as "v3.300-rc.1: JianZiPu 3.300, release candidate 1".
7. Tags `v3.300-rc.1`, and pushes the branch and the tag.
8. Marks the requests as In a release candidate, which emails their authors.
9. Puts up the candidate's own glossary page,
   `https://jianzipufont.com/?rc=3.300-rc.1#glossary` (the Release screen links
   it): the saved glossary written with the candidate's spellings, drawn with
   the candidate's font, the rows whose glyphs are new in it marked **new** and
   listed at the top. It's a file pair in the public `glossary` bucket
   (`rc/3.300-rc.1.json` and `.ttf`). Each candidate gets its own; send the
   address to people who should try the candidate. The page shows the glossary
   as saved, published or not, so look it over before you send it.
10. Puts the candidate on the preview page, https://jianzipufont.com/vnext:
   `rc/latest.json` in the same bucket names the newest candidate, and
   `vnext.html` reads it. While that candidate is newer than the released font
   (`site/version.json`), the page draws with its font and glossary, its
   Download gives `JianZiPu-3.300-rc.1.ttf` straight away (no sign-up form: the
   form's email links to the released font), and its version line says
   "Release candidate 3.300-rc.1" with a link to the pre-release. Once the
   release is published the page goes back to `JianZiPu-vnext.ttf`. The page
   shows the candidate's glossary page (`rc/<tag>.json`), so a later **Publish
   glossary** reaches it only when it's done in the local Builder on the release
   branch whose last candidate the page offers: Publish then writes that file
   again with the branch's spellings. A glyph added since the candidate isn't in
   its font, so its row shows properly only from the next candidate. A candidate
   built before this step existed: **Put 3.300-rc.1 there** on the Release
   screen (on the release branch, whose `site/JianZiPu.ttf` is that candidate's
   font).

So every candidate is **two commits**: the design, then the built font. The
font records the hash of the design commit it was built from, and that hash
only exists once the design is committed.

Pushing the tag starts `.github/workflows/release.yml`. It checks that the tag
matches `builder/VERSION` and `site/version.json`, then publishes a GitHub
**pre-release** with `JianZiPu.ttf` attached and the changelog entry as notes.
CI can't build the font, because the TW-Kai base font isn't in the repository.
It attaches the font committed at the tag.

### 5. Open the pull request and test the candidate

The screen links to the pull request ("compare main…release/3.300"). Its checks
must pass: `scope`, `app`, `builder`, `emails`. The diff should touch only the
font files listed above.

Ways to try the candidate:

- **The pre-release.** Download `JianZiPu.ttf` from the
  [releases page](https://github.com/neuralfirings/JianZiPu/releases), install
  it (Font Book on a Mac) and type in a real document. Uninstall the old version
  first, since both have the same name.
- **Build & test** in the Builder: "Test the font file" → open a local file →
  `site/JianZiPu.ttf`. Compare it with a second font, such as the last release.
- **The website.** Run `cd site && python3 -m http.server 8000` and open
  http://localhost:8000. Opening `index.html` straight from disk can't load
  `version.json`.
- **Testers.** Send them the pre-release link. Pre-releases never show as the
  "latest" release, so nobody gets one by accident.

To fix a problem, stay on the release branch and fix it in the Builder, then
**Save** and **Build candidate** again. That makes `rc.2`, another pre-release,
and updates the same pull request.

### 6. Merge the pull request

On GitHub, merge with **Create a merge commit**. Squash and rebase rewrite the
commits, so the candidate's tag would no longer be on main, and Publish would
refuse to go ahead.

Merging doesn't make the GitHub release, but main now has the new files:

- Cloudflare redeploys jianzipufont.com from main, so the site starts serving
  the new `site/JianZiPu.ttf` at this point.
- Railway redeploys the hosted Builder from main.

Publish right after merging. The site's "Release notes" link points at the
`v3.300` release, which doesn't exist until you publish.

### 7. Publish

Go back to the Release screen while still on `release/3.300`, and choose
**Publish v3.300**. It does this:

1. Checks that the last candidate's tag is on main, and that no font file
   changed on main after it. The release is exactly the candidate testers tried.
2. Tags main as `v3.300` and pushes the tag. The workflow then publishes the
   GitHub release as **latest**, with the font attached.
3. Marks the requests Released, which emails their authors.
4. Switches your copy back to `main` and pulls.
5. Writes the published glossary again for the new font. The live page uses a
   published glossary only when it was written for the font it serves, so until
   this step the page shows the tables in its file (which the candidate wrote
   from the same glossary). Rows that waited as drafts for this release's
   glyphs are real rows from then on. If it fails, **Review and publish…** in
   Glyphs › Glossary does the same.

After that:

- https://github.com/neuralfirings/JianZiPu/releases/latest/download/JianZiPu.ttf
  always serves the newest font.
- The EmailOctopus download email links to
  `https://jianzipufont.com/JianZiPu.ttf`, which is also the newest.
- In the hosted Builder (redeployed at the merge), testers see "JianZiPu
  3.300 is out" and choose **Set reference font to 3.300 (latest)…**, which
  drops their released changes out of Your changes.
- In Review › Feedback, set the requests for the characters this release added
  to **Done**, and write to the people who asked with **Email them an update…**
  ([Characters on their way](#characters-on-their-way)).

You can delete the `release/3.300` branch on GitHub. The tags keep its history.

## Version pages

Each version has a page of its own, frozen as it was: https://jianzipufont.com/v3.301,
https://jianzipufont.com/v4.000 and so on. Its release notes on GitHub link it
("This version's page, with its glossary"). It is a folder in `site/`
(`v3.301/index.html`, `JianZiPu.ttf`, `version.json`) written by
`builder/jzpbuild/snapshot.py`:

- The font page as visitors last saw it for that version, with the glossary
  last published for that version's font written into its tables: nothing
  later changes it, and it has no drafts and no Coming next.
- Its own copy of that version's font: the examples are drawn in it and
  Download gives it.
- No feedback form and no sign-up: the page talks to nothing (the snapshot
  empties `window.FEEDBACK_URL` and `window.EO_FORM_ID`, which the page already
  works without).
- A line at the top says which version it is, with links to the current page
  and the release notes, and the page asks search engines to list the current
  page instead.

**When:** a version is frozen when the next one comes out. Each **Build
candidate** for 3.300 freezes 3.200 from main (still 3.200's page, font and
published glossary at that point), so a glossary fix you publish while 3.200
is current is in it if a candidate comes after. It goes live when the release
merges. Until then the newest version's address forwards to the live page
(`site/_redirects`, which each candidate points at its own version), so the
release notes' link works from the day it's out. `scope` lets a release branch
carry both.

To freeze one by hand:

```bash
cd builder && python3 -m jzpbuild.snapshot 3.301
```

It reads `site/version.json`, `site/JianZiPu.ttf` and `site/index.html`, which
must be that version's (the released version on main), and the published
glossary when it's for that font. `--ref origin/main` reads main's files, as
Build candidate does; `--no-published` keeps the page file's own tables.
3.301's page was made this way, the day before 4.000's next candidate.

## Versions

A version is `MAJOR.MINOR`, and the minor part always has three digits: 3.100,
3.200, 3.201. Fonts store their version as a number (`head.fontRevision`), so
3.10 would equal 3.1. The three digits keep the numbers in order.

| Change | Example | Next version |
| --- | --- | --- |
| New glyphs, spellings, spacing, layout fixes | the usual release | 3.200 → 3.300 |
| A small fix to the last release, nothing new | a wrong gap | 3.300 → 3.301 |
| Existing documents would look different or break: PUA codepoints move, a spelling is removed or changes meaning | | 3.x → 4.000 |

This is semantic versioning adapted to fonts. The "patch" and "minor" levels
share the three-digit part.

The version lives in `builder/VERSION`, and only a release changes it.
`CHANGELOG.md` lists every version. Tags: `v3.300-rc.1` for a candidate and
`v3.300` for the release.

## A fix that doesn't come from a Change Request

- **A font fix** (the design, a glyph, a spelling): start a release, for
  example 3.301. Make the change in the local Builder on the release branch,
  **Save**, and build a candidate. Font files never change on main any other
  way.
- **A Builder code fix**: an ordinary branch and pull request to main. It
  doesn't need a release. Railway deploys it when it merges.
- **A code change that changes the font the Builder builds** (a new
  substitution rule, say): an ordinary pull request to main that also adds a
  line under `## [Unreleased]` in `CHANGELOG.md`. Every build from then on has
  it: Build & test lists the queued lines ("Builds include changes that aren't
  in the released font 3.200 yet"), and a font built outside a release says
  "dev build, not a release" in its version. It goes out with the next
  release, whose changelog entry starts from those lines.

## Scope rules

`jzpbuild/release.py` `FONT_PATHS` is the one list of font files:

- A `release/*` branch and `next` may change only those files (plus the
  shaping golden `builder/tests/JianZiPu.ttf`, `CHANGELOG.md`, and
  `site/index.html` when only its generated glossary tables changed). Each is
  compared with main from where they last met, so main's code merged into them
  doesn't count.
- Every other branch may change none of them.
- `CHANGELOG.md` (`SHARED_PATHS`) is open to both: a release writes its
  section, and a code change that alters the built font queues a line under
  `## [Unreleased]`.

**Build candidate** and **Add to Next** check this, and so does
`.github/workflows/scope.yml` on every pull request and every push to `next`.

Some code changes must also touch font files on purpose, such as a
`design.json` format change that converts the file. For those, an admin adds
the label **`font-files`** to the pull request, and the check lets it through.

The ruleset on main (see [setup.md](setup.md)) makes `scope` a required check,
so the rule holds without anyone having to remember it.

## The glossary

The glossary on the font page ("6. Glossary") is a guide to writing with the
font, not part of it. It's kept online, apart from the font: admins edit it in
Glyphs › Glossary and **Review and publish…** puts it on the page, whenever they
choose ([reviewing.md](reviewing.md), "The glossary"). A release doesn't change
the glossary. It does two things with it:

- A candidate copies the published glossary into `site/glossary.json` and
  writes the page file's tables from it with the release's spellings (step 2 of
  Build candidate). Those tables are what a reader without JavaScript and a
  search engine see; everyone else's browser loads the published glossary when
  the page opens.
- A glossary row whose glyph isn't in the released font waits: the page leaves
  it out. The release that brings the glyph brings the row onto the page, in the
  page file at once and in the published glossary at Publish.

So `site/glossary.json` is the repository's copy of the published glossary, not
the source, and no longer a font file: a release branch may change it (a
candidate does) and so may a code branch. `cd builder && python3 -m
jzpbuild.glossary --pull` copies the published glossary in by hand.

The tables are made from that glossary and the spellings in `components.csv`, so
their spellings are the font's:

- `site/glossary.json` holds the whole glossary: its section titles (`groups`:
  "1: Left Hand", a short `nav` name for the page's contents, a description, and
  its subtitles in order) and its subtitles (`sections`, by id, `1c`), each with
  its title, a description, how its table looks (an example word per row,
  `0{}5` / `散{}五` with `{}` the glyph, or a vertical table) and its **rows in
  page order**. A row is a glyph (`{"glyph": "lg_gou"}`) or a word written
  together (`{"word": "带起", "glyphs": ["md_dai", "md_qi"]}`), with an optional
  `"meaning"` for the Definition column (a section gets that column once one of
  its rows has one).
- Each row has an `"id"` (`r` and 5 of `23456789abcdefghjkmnpqrstuvwxyz`,
  `r7kq2m`), given by the Builder the first time the glossary is saved with the
  row and kept when it moves or changes (`withIds` in `app/src/lib/glossary.ts`;
  `clean_row` in `glossary.py` keeps it). The page anchors a row by it
  (`<tr id="r7kq2m">`), with its number as a second anchor (`#60`, which changes
  when a row above it moves). Feedback can link a message to a row by it.
- A section can have a default example, `"usage": [ASCII, 中文]`, with `{}`
  where the row's glyph goes (the Builder's "Default example" under a
  subtitle). Without one, each row is typed on its own after a colon where the
  font needs one. A row's own `"usage"` replaces either (the Builder's Input
  column, where you type the example in one language and the other is made
  from the spellings), e.g. `[":vxi7", ":大息七"]`. Older files said which with
  `"kind": "usage"` or `"vertical"`; it still reads, and isn't written.
- A **custom row** is a word row with a `"custom"` object: `zh`, `ascii`, `pinyin`, and `input` and `output`
  lines, all written by hand in Glyphs → Glossary (**Make this row custom**). Its `glyphs` are what it stands
  for. The page shows the cells as written; the check types only its `output` lines (each must draw with
  nothing left over), never its `input`.
- `"typed"` keeps what was typed to add or edit a row (`:shaoxi`, `勾`); the
  Builder shows it again when the row is edited. A row without one opens with
  its ASCII spelling, or its Chinese when it has none.
- The rows are edited in the Builder's Glyphs → **Glossary**: drag a row to
  move it, + Add to put a glyph or a word in a section, a definition and (in a
  usage section) an example per row. The
  Builder saves them online (not signed in as an admin on your own computer, it
  writes the file, one row per line, so a diff shows the rows that moved).
- Every glyph with a spelling is in some section, on its own or in a word.
  `4: Uncategorized` is for a glyph that doesn't fit a section yet. A subtitle
  or a section title with `"hidden": true` (the Builder's eye switch) is left
  off the page, a section title with everything under it, and its glyphs count
  as left out on purpose, so the check doesn't report them (`99: Hidden in
  Glossary` is a subtitle switched off; the old `"kind": "hidden"` still reads
  as one).
  A word can go in any section: among example words it shows typed on its own
  after a colon, as in a vertical section.
- A Change Request carries the glossary a row at a time: Review approves or rejects
  each row added, taken out or edited on its own (an approved new row goes between
  the same rows as in the draft), with its example shown under it; a
  subtitle's title, description, example and order are one more change. Approved
  glossary changes are saved into the glossary at Save decisions; they don't
  wait for a release.
- A glyph only a vertical word can hold (上, 退…) gets its colon from the font,
  so the page writes its spellings without one, but only once `site/JianZiPu.ttf`
  does that (the generator types one such spelling with it to see). A
  candidate rewrites the glossary again after building the font, so the
  release that brings a change like that brings the page's new spellings too.
- `cd builder && python3 -m jzpbuild.glossary` rewrites the glossary between the
  `<!-- glossary all -->` markers in `site/index.html` (every section title,
  subtitle, description and table) and the contents links between
  `<!-- glossary nav -->`, and the foot of the page (its thanks and footnotes,
  `footer` in `site/glossary.json`) between `<!-- glossary footer -->` above the
  copyright line; the rest of the page stays as written. Descriptions
  are a little Markdown (`builder/jzpbuild/glossary.py` `markdown()`, the same
  as the Builder's preview): any HTML but the page's `<u>`, `<jzp>`, `<text>`,
  `<small>` and `<br>` is escaped.
- The page's preview has **Write it in 简体 / 繁體 / ASCII** buttons. They shape
  what's typed with the page's font (HarfBuzz, as its downloads do) and write
  each glyph back from a spelling table that `python3 -m jzpbuild.glossary`
  writes into the page between the `<!-- glossary spellings -->` markers
  (`spelling_table()`: each glyph's main ASCII, 简体 and 繁體 spelling from
  `components.csv`, and the hui decimals). It's regenerated with the tables, so
  a release's new spellings reach the buttons with it.
- Each row shows every spelling: the ASCII ones (`fanyin, fy`) and the
  Chinese ones (simplified, then traditional when it differs: `绰, 綽`), with
  the example word typed each way.
- Each row has an ID, one count down the whole glossary (1a's rows are 1–5,
  1b's start at 6…), which links to the row (`jianzipufont.com/#12`). IDs go
  by position, so a row added anywhere renumbers the rows after it.

`builder/tests/test_glossary.py` fails when the page's tables are out of date,
when a row can't be shown, or when an example anywhere on the page (the lessons
too) doesn't type what it shows. A glyph with spellings and no row is only a
note: a shorthand can be typed without being listed. Check the glossary and
Publish glossary list them, and the glossary command prints them as `note:`
lines. To list a new glyph, its row goes in the **published** glossary: approve
its row in Review, then **Publish glossary** (the Release screen offers it when
the saved glossary isn't the published one). The row waits, off the live page,
until the release.

## The next release's page (vnext)

There are two font pages. `site/index.html` (jianzipufont.com) is the released font's page: it
draws with `site/JianZiPu.ttf` and shows no drafts. `site/vnext.html` (jianzipufont.com/vnext)
is the next release's page: it shows the glossary's draft rows (characters on their way, under
Coming next, where visitors comment on them; `window.JZP_DRAFTS = true` at the top of the page
turns them on) and draws with the newest release candidate's font while there is one newer than
the released font, its Download giving that font (step 10 of Build candidate). Otherwise it draws
with Next's font, as the Release screen last put it online (`lines/next/latest.json`,
[the lines online](#the-lines-online)), and before Next is online with `site/JianZiPu-vnext.ttf`,
a font built from main (`cd builder && python3 -m jzpbuild -o ../site/JianZiPu-vnext.ttf`;
rebuild it when the font's inputs change); Download gives that font as `JianZiPu-vNext.ttf`.
Its heading carries a **vNext** badge. It is kept out of search results (`noindex`, and
`X-Robots-Tag` in `site/_headers`). `python3 -m jzpbuild.glossary` updates the glossary tables in
both pages, and `tests/test_glossary.py` checks both.

The two pages share their code: a change to the page's text or scripts goes in both. When the
next release changes the page a lot (new rules it explains, examples only the next font draws
right), make the change in `vnext.html` only, and after the release is published open a pull
request that copies it into `index.html` with what makes it the released page put back:

- the `@font-face` for `./JianZiPu.ttf` (vnext's is in a `<noscript>`, its script picks the font:
  take out that script's font part, `JZP_FONT`/`JZP_OFFER`, the Next font (`lines/next`) with
  them, and the candidate branch of the Download script), and the SVG/PNG download's `fetch`
  pointed back at `./JianZiPu.ttf`;
- `window.JZP_DRAFTS = false`;
- the title row's link back to "Test vNext" (to `/vnext`; vnext's is "Looking for the released font?", to `./`),
  and "Next version" after Older versions in the version line;
- no `noindex` meta, `.vnext-note` paragraph, vNext badge (`.vnext-badge`) and their CSS, `<title>` change, or
  Download script branch that gives `JianZiPu-vnext.ttf`.

`vnext.html`, `JianZiPu-vnext.ttf` and their lines in `_headers` stay: the next release's page
is always there.

## Characters on their way

The next release's page (`/vnext`) shows characters on their way into the font as faded
**Draft (not live yet)** rows under Coming next (the released font's page doesn't), so guqin experts can see
what's coming and comment before a release. They're glossary rows like any
other: a row whose glyph isn't in the released font waits, and **Publish
glossary** draws it (`drafts.json` beside `published.json` in the public
`glossary` bucket; [reviewing.md](reviewing.md), "The glossary").

| Stage | How it gets there | The font page shows |
| --- | --- | --- |
| a request | A visitor presses **Request a character** (中文, pinyin, meaning, where seen, photo, email). You get an email; it's in Review › Feedback as a **Character request**. | nothing |
| a glossary row | In Glyphs › Glossary, add its row: a custom row (+ Add an entry's Advanced) with a `*` for its glyph until it's drawn. **Save** gives it its id (`r7kq2m`). | once the glossary is published, the row as you wrote it, its Output the `*` (a custom row names no glyph, so it doesn't wait for one) |
| a draft | A tester draws the glyph and sends it with its row in a Change Request; you approve it in Review (or draw it yourself and put the glyph in the row). **Review and publish…** › **Publish glossary**. | on `/vnext`, a faded **Draft (not live yet)** row with its example as the font will set it; visitors can comment |
| not yet available | You approve the row in Review but reject its glyph's drawing, or its character entry, then publish the glossary. | on `/vnext`, a faded **Not yet available** row that says what it waits for, without what you rejected ([reviewing.md](reviewing.md), "The glossary") |
| in Next | **Add to Next** puts the glyph in Next and Next's font online (or **Put Next online**). | the same draft row on `/vnext`, its badge **Draft (vNext)**: the font `/vnext` draws with and its Download give have the glyph, so its example is typed in that font, not shown as the picture stored at Publish (a custom row keeps its picture) |
| in a candidate | **Build candidate** puts the glyph in the candidate's font: its glossary page (`?rc=3.300-rc.1`) and `/vnext` draw the row with it. | the same draft on `/vnext`, drawn in the candidate's font |
| released | **Publish** writes the published glossary for the new font. | the real row, on jianzipufont.com too |

What you do by hand, all in Review › Feedback (online or on your computer):

- Take a request on (**WIP**, only a status). Under **Glossary**, choose its
  row (a menu with a search box), write its **Example** (what to type, such as
  `k3 勾三`) and any **Comments** for the person, then **Save**. A row added
  since the glossary was last saved has no id yet: save the glossary first. A
  duplicate request: choose the same row. **Glossary ID: Not linked** lists the
  messages still without one.
- A comment on a draft row of the page (kind `comment`, its `upcoming_id` the
  draft's `g-…` id) comes with its row already chosen: **Save** keeps it.
- After a release, set those requests to **Done**, pick the person in **From**,
  and use **Email them an update…** (below). **Show: Done** lists them.
- The Table view shows the same messages a row each, to fill in Glossary ID,
  Example and Comments for many at once.

**Email them an update…** (with one person chosen in From) previews an email on
the messages the menus show, oldest first: what they sent, where it stands in
plain words, its example drawn in the font **Examples in** picks (Stable, a
release candidate, or the next release), a link to its glossary row
(**Glossary links go to** jianzipufont.com or `/vnext`), and your comments.
**Copy email** puts the example pictures in the public `glossary` bucket
(`mail/`, named by the picture's hash) and copies the email; **Open your email
app** starts a message with their address and the subject: paste, read it over
and send.

**The old coming characters.** A request used to become a "coming
character": a row of the `upcoming` table with its drawing in the public
`upcoming` bucket (`supabase/009_upcoming.sql`), shown as a ghost marked
Planned, Draft design or In release. The Builder no longer writes them, and
`site/vnext.html` no longer shows them; the live `site/index.html` still reads
what's left (the feedback function's `GET`) until it's replaced after the next
release. A message linked to one (`u12`) says so in the Inbox: choose its
glossary row, then **Remove the old link**. `supabase/012_feedback_table.sql`
moved links that were already glossary row ids into `glossary_id`.

## Doing it from the command line

The Release screen runs these commands. They work just as well in a terminal,
from `builder/`:

```bash
python3 -m jzpbuild.release status                  # branch, version, tags, candidates, Next
python3 -m jzpbuild.release next-start              # switch to next, with main merged in
python3 -m jzpbuild.release next-add --message "Next: hui spacing"   # commit, check it builds, push
python3 -m jzpbuild.release start 3.300
python3 -m jzpbuild.release switch release/3.300    # back to a release you started
python3 -m jzpbuild.release candidate --notes notes.md --message "3.300: hui spacing"
python3 -m jzpbuild.release publish                 # after the merge
```

The command line doesn't change the requests' statuses; only the Release
screen does that, signed in. If you release from the terminal, set them from
the Release screen afterwards, or in Supabase (table `change_requests`, columns
`status` and `release`).

## Troubleshooting

**When main and Next clash ("main can't be merged into next: … changed on
both", or "Next wasn't brought up to date" after a candidate or Publish).**
Switch to Next and Start release merge main in first; Build candidate merges
the release branch into Next, and Publish merges main. That clashes
only when both changed the same lines of a font file since they last met:
usually a release adjusted a change after it left Next (in Check and adjust, or
for a second candidate), and Next changed the same lines again since. Nothing
was merged. Merge by hand, keeping what Next should have, and push:

```bash
git switch next && git pull
git merge origin/main      # or origin/release/3.300 after a candidate; fix the files it names, then:
git add builder/inputs && git commit && git push
```

For `design.json`, the Builder's Import (Layouts) helps to look at the two
versions. Then Switch to Next again.

**"The builder tests failed (test_shaping_matches_current_font)".**
`tests/test_shaping.py` types 78 sample inputs with HarfBuzz and compares the
glyphs and positions with the golden font `builder/tests/JianZiPu.ttf` (v3.1).
It builds with the legacy `--classic_pos` positioning, so it mostly guards
typing (which glyphs an input becomes). It also catches changes that reach the
classic path, such as the width of a control glyph. Each `DIFF for '…'` line
shows the golden's glyph and numbers against the new build's.

- If the difference is a mistake, fix it and build again.
- If it's intended, the golden can be replaced on the release branch.
  `builder/tests/JianZiPu.ttf` is allowed there. Do this only when every listed
  difference is intended, because the golden is what the test protects. The
  golden is built with the classic positioning, the way the test builds:

  ```bash
  cd builder && python3 -m jzpbuild --classic_pos -o tests/JianZiPu.ttf --fea-out ""
  ```

  Then **Build candidate** again: it commits the golden with the design.

For example, 3.200 first failed because the chord divider `|` had become 1000
units wide where v3.1 had 500. Setting **Width of |** in Area Properties back
to 500 fixed it.

**"The builder tests failed" in `test_glossary.py`.** These come from the
release's spellings and the published glossary, not from code:

- A row the page can't show (a glyph twice in a section, a word of one glyph)
  fails `test_the_shipped_glossary_has_no_rows_it_cant_show`. Fix it in Glyphs ›
  Glossary, Save, and **Publish glossary** (the candidate takes the published
  one). A glyph with spellings and no row doesn't fail anything.
- A test that says an example types differently in ASCII and in Chinese names
  the example and both glyph lists: one of the spellings it uses changed. Fix
  the spelling in Glyphs › List view or the example in Glyphs › Glossary.

Then **Save** and **Build candidate** again: it goes on from the design commit
and the font it built.

**Build candidate is greyed out.** It is greyed out in any of these cases:

- you're not on a `release/` branch;
- you're not signed in as the admin (Review → Sign in; your local
  `builder/.env` needs `SUPABASE_URL` and `SUPABASE_ANON_KEY`);
- approved changes are still waiting to be added.

**I pulled, but the Builder doesn't show the latest changes.** Check that
you're on main (`git branch --show-current`). Publish switches you back to main
only when your copy is clean, so you may still be on the last release branch.
Then rebuild the app (`cd app && npm install && npm run build`), because
`app/build/` isn't in git, and restart the Builder. Changes to the font itself,
such as new typing rules, also need a Build before a preview shows them.

**"Save or put aside your changes first".** Start needs a clean copy. Run
`git status`, then commit or `git stash` what's there.

**"On Next now, but your saved changes clash with what Next has".** Switch to
Next brought saved font files along and Next already had some of the same
lines. Next is as it was and the files are in `git stash`: Approve the changes
again in Review (it now compares with Next's files), Save, then `git stash drop`.

**"v3.300-rc.N isn't on main yet".** Either the pull request isn't merged, or it
was squashed or rebased. If it was squashed, first check that main has exactly
the candidate's font files:

```bash
git diff v3.300-rc.N origin/main -- builder/inputs builder/VERSION CHANGELOG.md site/JianZiPu.ttf site/version.json
```

If that prints nothing, tag by hand:

```bash
git tag -a v3.300 origin/main -m "JianZiPu 3.300" && git push origin v3.300
```

Then mark the requests Released in Supabase. If it prints differences, build a
new candidate.

**The release pull request conflicts in `CHANGELOG.md`.** A code change queued
a line under Unreleased on main after the candidate emptied it. On the release
branch, run `git merge origin/main`, keep both the new version's section and
the new line under Unreleased (it goes out with the next release), commit and
push. Build a new candidate only if you want that change in this release.

**"Font files changed on main after …".** Something reached main outside the
release, through the `font-files` label or an admin bypass. On the release
branch, run `git merge origin/main`, check the result, and build a new
candidate.

**The `scope` check failed on a code pull request.** The branch touches a font
file. Move that change to a release, or add the `font-files` label if it's
meant to be there.

**The release workflow failed.** Look in GitHub → Actions → release. The notes
step refuses a tag whose files say a different version. After fixing it, delete
the tag (`git push origin :refs/tags/<tag>`, plus `git tag -d <tag>`) and build
or publish again.

**The Builder still shows the old design after a step.** The screen reloads the
design after each step. If it didn't, reload the page.

**Authors got no email.** Open
`https://<project>.supabase.co/functions/v1/notify`: "Requested function was
not found" means `notify` isn't deployed; `forbidden` means it is. Then check
its logs (Edge Functions → `notify` → Logs), the webhook (Integrations →
Database Webhooks, on `change_requests`), the secrets, and Resend's logs; see
[setup.md](setup.md), "Change Request emails". An email goes only when a
status changes, and none is sent for changes made before the webhook existed.

**A draft row doesn't show on the font page.** In order:

- The glossary with its row isn't published: **Review and publish…** in Glyphs ›
  Glossary says so, and lists it as **new**.
- Your Builder can't draw its glyph (a glyph renamed or deleted): the box lists the row and leaves it off the page.
- Its subtitle or section title is hidden (the eye switch).

**A draft's example shows the word in pieces, or a glyph missing.** The new
glyph fits no word type with the glyphs around it: it's in no area, or the
design's spacing rules (Layouts › Spacing, `when_base` in `design.json`) don't
name it. Build & test's warning under the word says which. It's fixed in the
tester's draft, then sent again.

## Where things live

| What | Where |
| --- | --- |
| The design (sources of truth) | `builder/inputs/` (`design.json`, `components.csv`, `svg/`) |
| The version | `builder/VERSION` |
| What each version changed | `CHANGELOG.md` |
| The released font (built, committed by each candidate) | `site/JianZiPu.ttf`, plus `site/version.json` for the website |
| The glossary on the font page | Supabase `glossary_versions` and the public `glossary` bucket (`supabase/010_glossary.sql`), edited and published in the Builder (`app/src/lib/glossaryStore.ts`); the page loads the published one (the script after its glossary). `site/glossary.json` is the repository's copy, and `builder/jzpbuild/glossary.py` writes the tables from it with the spellings in `components.csv` |
| Characters on their way (the page's draft rows) | glossary rows whose glyph isn't released, drawn by **Publish glossary** into `drafts.json` in the public `glossary` bucket (`app/src/lib/glossaryDrafts.ts`) |
| The font page's feedback and its links to glossary rows | Supabase `feedback` table (`supabase/006`–`008`, `011`, `012`), Review › Feedback (`app/src/lib/feedback.ts`); the retired coming characters' `upcoming` table and bucket (`supabase/009_upcoming.sql`) hold only old data |
| Downloads of every version | [GitHub Releases](https://github.com/neuralfirings/JianZiPu/releases) |
| The release steps, Next | `builder/jzpbuild/release.py`, the screen `app/src/routes/release/` |
| The line the next release is made from | the branch `next` |
| The tag workflow and the scope check | `.github/workflows/release.yml`, `.github/workflows/scope.yml` |
| Change Requests and their emails | `supabase/004_change_requests.sql` (`014_next.sql`: the In Next status), `supabase/functions/notify/` |
