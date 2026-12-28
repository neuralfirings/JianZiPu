# Reviewing Change Requests

Testers improve the font in the online Builder (builder.jianzipufont.com). Each
tester works in a private **draft**. When some of their changes are ready, they
send them as a **Change Request** (a CR). The maintainer decides on each change
on the Review screen, in the local Builder or in the online one (where only
admins see Review). Approved font changes (glyphs, spellings, the design) reach the
font only through a release, made in the **local** Builder
([releasing.md](releasing.md)); on the way, you can add them to **Next**, the
line the next release is made from ([releasing.md](releasing.md#next)). Approved glossary changes go into the glossary, which
is kept apart from the font: see [The glossary](#the-glossary) below.

```
tester (online Builder)          maintainer (Review: online or local; Release: local)
  draft ──Send Change Request──▶ Sent ──Review: Approve / Reject──▶ In review ──Add to Next──▶ In Next
  ──Build candidate──▶ In a release candidate ──Publish──▶ Released
                         (In review goes straight to a candidate too, if it wasn't added to Next)
                         (all rejected: Declined; the tester can Withdraw until a change is approved)
```

## What a tester sees

The Builder's own help, the "Change Requests" section at `/help#requests`, is
the tester's guide. In short:

- On Your changes (`/review?mine`), they undo single changes, or choose **Send
  Change Request…**. They tick which changes go, then add a title, notes, and
  how they'd like to be credited. **Save as draft** keeps an unfinished request
  for later.
- Before a request goes, the Builder saves the draft, checks the spellings
  don't clash, and builds a font from just those changes. A request that
  arrives has built at least once.
- If their draft lost something they sent (they discarded it, or imported another
  over it), Send warns that those changes **take out what you already sent**, leaves
  them unticked, and asks again if they tick them. If one still reaches you, its
  drawings are tagged **deleted** and marked On top of the earlier request:
  approving them removes what that request adds.
- Nothing is locked once sent: changes **stack**, like commits on a pull
  request. A tester can change a sent change again; their next request then
  carries only what changed since, marked **On top of "<the earlier title>"**,
  with Before being the earlier request's version. It holds the earlier
  change too: approve it and you approve both (5 → 8 rejected, 8 → 7 approved: 7), and
  its On top of badge says "not taken there" when you rejected or declined the
  earlier one. To drop both, reject both. Changes of a withdrawn or
  declined request, and the ones you reject, are the draft's own again. A glyph
  a request still open adds keeps its name until that request is done.
- Your Change Requests (`/requests`) shows each request's status, your reply,
  and what was sent. They can **Withdraw** a request until you approve one of its
  changes.
- They get an email at every status change (from the `notify` function), with
  your reply in it.
- Your Change Requests lists open requests first, then **Released** and
  **Declined or withdrawn**, each folded.

## Reviewing

1. You get an email ("New Change Request: …") with a link to Review. (No email?
   The `notify` function and its webhook must be set up: see
   [setup.md](setup.md), "Change Request emails".)
2. Open Review, in either Builder. Online (builder.jianzipufont.com), the
   **Review** tab shows once you're signed in with an account whose `role` in
   `profiles` is `admin`; testers don't see it. Your decisions are saved in
   Supabase, so the local Builder's Release screen finds them later. Locally:
   start the local Builder and open http://127.0.0.1:5713/review. Sign in with
   your admin email (a magic link). The list shows the open requests; the
   filter shows the rest. Work on `main` (or the PR branch you're testing) with
   a rebuilt app: `git pull`, then `cd app && npm run build`, then restart the
   web server.
3. **Review** a request. You see:
   - at the top: who sent it, their notes, and how they want to be credited;
   - then each change, before and after: glyphs drawn over each other
     (a line under them says what changed, *Moved 1 unit right, the same shape*,
     and **Show changes** rings and zooms in on each spot that differs),
     spellings side by side, design changes with sample words and the JSON, and
     glossary rows whole, before and after, as the font page has them (中文,
     ASCII, 拼音, Input, Output, Definition), the cells that changed marked. Each row
     added, taken out or edited is a change of its own, and an approved new row goes
     between the same rows as in the draft; a subtitle's title, description,
     example and row order are one more change, and a new or removed subtitle is
     one change with its rows.
   **By glyph** (the default) lists the glyphs the request touches on the
   left; pick one to see its drawing, character entry, area and glossary row
   together, each with its own Approve / Reject / Feedback / Undecided, plus the same for the whole glyph, and
   **Words**: the glyph alone and between 上 and 下, drawn before and as **The
   request** has it, whatever you decide (a rejected glyph still shows what was
   sent; Try in Build & test tries your decisions together). **Add example to
   email** beside The request puts the words typed there on the glyph's card in
   the decisions email, as a picture (`cao shangcaoxia`: the requester's glyph
   next to 上 and 下, with your note on why it's rejected). A glossary row
   written with several glyphs is under each new one in it, saying *Contains
   multiple new characters*: it's one change, so deciding it under one decides it
   under all. **Other changes** under the list holds the rest (word types, area
   boxes, the glossary's subtitles, and rows for characters the request doesn't
   change otherwise), each with a note of its own for the email. **By kind** shows the
   changes as sections instead: every drawing, every spelling, and so on.
   A change your Builder has also changed since the request was sent (on main,
   or by a request you tried) is marked **Changed in your Builder too**, with
   before, the request's version and yours side by side (for a word type, **Show
   JSON changes** compares yours with the request's); **Conflicts** lists them.
   Approve or Reject it as usual: the Release screen's **Copy them in** asks which
   version wins when the release takes it. "Your Builder" is your files plus any unsaved changes,
   so undo tried requests first: while a request's own changes are in your
   Builder, nothing in it shows as a clash.
4. **Try it** (optional). **Try in Build & test**, beside Save decisions, brings
   the changes you haven't rejected into your Builder as unsaved changes, one undo step,
   and opens Build & test on the request's words (each new glyph's spelling and
   its glossary example). Use **Test the design**: it draws them live and saves
   nothing. Don't press **Save & build**: on your computer it saves first, which
   writes the tried changes into the font files. Online, your own draft saves
   as you go, so the tried changes stay in it until you Undo them. To try several requests
   together, go back and press it on each; every request is its own undo step.
   **Undo** (once per request) takes them back out; the header returns to
   **Saved**. A change your Builder already has is left alone; one your Builder has
   changed too (main since the request was sent, or another request you
   tried) comes in as the request has it, so you see the request's version; the
   message names them ("this one replaces what your Builder had …: Word type ·
   chord"). To see how they differ, Undo, then use **Conflicts** on the request's
   page (step 3). Undo before you **Save** anything else, or the tried changes
   are saved with it.
5. Choose **Approve** or **Reject** for each change, or **Approve all**.
   **Feedback** is for a change you can't decide until the tester changes it or
   answers you: it stays undecided on the request, and the email gives it a
   section of its own. **Undecided** puts a change back. Every change starts
   **Undecided**: the glyph list says *Undecided · 3*, *1 of 3 decided*,
   *Approved · 3*, *Rejected · 3*, *Approved 1 of 3* or *Feedback · 3* (with
   *Conflict* under it when your Builder has changed the glyph too). **Filter**,
   above the list, has a checkbox for each kind of glyph to show: **Unread**; **Undecided**, **Approved**,
   **Rejected**, **Feedback** (any part of it); **Unsaved**, **Saved, not
   emailed**, **Emailed**; **With a note**; **Conflicts**; **Needs another glyph**; **Wrong box size** (the
   font doesn't scale drawings, so a 350 box in a 660 area comes out about half
   the size it should be, in Words as in the font: mark it Feedback, or approve it and scale it
   yourself in the glyph editor); **Tiny drawing change**; **No visible change** (By kind has some of
   them at the top). Approved and Rejected together show both; filters of
   different kinds narrow the list. The open glyph stays listed until you open
   another, and ticked glyphs a filter hides stay ticked. A **bold** name with
   *Unsaved* under it has changes you haven't saved: what you decided, its note,
   its example, or marking it as unread. **Save draft** clears it. *Decided* means
   all of it is approved or rejected, but no email has told the author yet;
   *Emailed* means one has told them what's there now, Feedback included (change
   it and it's no longer Emailed). Neither: something is still undecided, or has
   Feedback you haven't emailed. Drag the list's right edge to make it wider or narrower.
   In By glyph, write **Your note** on a glyph as you go (too thin, not needed,
   send it again): the notes go into the email at step 7, and only admins see
   them until then. A blue dot marks an unread glyph, as in
   an inbox: opening it takes the dot off, and **Mark as unread** (above an open glyph, or in the list
   once some are ticked) puts it back, and changes nothing else. A new glyph
   goes together with its spellings and its place in an area. An area's box,
   advance and label are one change, and each glyph that joins or leaves the
   area is a change of its own, so you can approve some new members and reject
   others (a new or removed area is one change, members and all). A request
   sent before this split lists an area whole; Review shows it as these
   changes, each with the decision the area had. Likewise a request sent while
   a glossary subtitle was one change shows as its rows, each with the
   subtitle's decision.
6. If you like, write a reply. The tester sees it on Your Change Requests and at
   the top of the email.

   **Save draft** (beside Save decisions) keeps your review so far: Approve / Reject,
   your notes and examples, the glyphs you've read and the reply, so you can stop
   and come back later, on this computer or another. Nothing saves by itself: the
   bar says *Unsaved changes*, and leaving the request, or Try in Build & test,
   asks whether to save first. (Glyphs you've only read are saved with the draft
   but aren't asked about.) It's yours: the tester sees nothing until step 7.
   (It's the `review_drafts` table, `supabase/015_review_drafts.sql`.)
7. **Save decisions + email…** A big request can go in rounds: tick the glyphs
   to save now in the list (**Select all**, or **Reviewed, not emailed** for the
   ones with a decision, Feedback, a note or an example that no email has told
   the author about yet, or that you've changed since, but no unread ones;
   **Other changes** has its own tick). It takes the ticked glyphs as they stand: approved and rejected
   changes are saved on the request, Feedback and undecided ones stay undecided
   (Feedback ones go in the email under No decision yet (have feedback);
   undecided ones under Still deciding, only with a note or example); unticked
   glyphs stay in your draft, which is saved too. Nothing ticked (or By kind) takes everything. It
   opens the email
   to the author, written from your notes, much like Review › Feedback's update
   email:
   - your reply first, then **Approved**, **Partially Approved** (some of a
     glyph's changes, not all), **Rejected**,
     **No decision yet (have feedback)** and **Still deciding** (a card for each
     glyph: a box for its drawing, Glyph Design, beside it one for its character
     entry, with what a changed field said before, and one for its areas, each
     with its decision: Approved, Rejected, Have Feedback (in orange) or Still
     deciding (a drawing the request leaves alone says Approved, and
     that it isn't changed); your note and example if there
     are any; then a box for each glossary row, laid out as on the font page,
     Before and After where it changed; under Rejected the glossary rows come
     first, then your note after **Notes:**), and the
     other changes (word types, areas, the glossary's subtitles), a box for each
     with its decision, then your note on it after **Notes:**; while some changes are still undecided it says you're still going
     through the rest (subject "An update on your Change Request: …");
   - From `hi@jianzipufont.com`, BCC `hi@jianzipufont.com`, a subject, and the
     email itself, all editable there.

   **Send now** saves the decisions on the request (it becomes **In review**, or
   **Declined** once everything is rejected), then sends the email. With changes
   still undecided, the request stays open for the next round, and in the list
   under **To review**, even once its approved changes are In Next or released.
   Approving more puts it back to In review, for the next Add to Next (or Copy
   them in, when it's in an open release); a round that approves nothing more
   leaves it In Next. The email replaces the automatic "Your Change Request has been reviewed" email, so the author gets
   only yours. **Save without an email** saves them and sends nothing; **Copy
   email** copies it to send yourself.
   - An approved **character entry** or **place in an area** whose new glyph's
     drawing you didn't approve waits: the font build stops on a glyph that's
     named but not drawn. Review says so under it; the Release screen leaves it
     out (**Waits for a drawing**) and brings it in with a later request whose
     drawing you approve, even after this one is released.
   - An entry that links to a new glyph as its **vertical form** depends on it:
     Review says so under both, and warns (**Needs**, *Needs another* in the
     list, a count in the bar at the bottom) while the entry is approved and
     that glyph's drawing or place in an area isn't. The link is left out of the
     font until the drawing is approved.
   - Approved **glossary** changes (rows, a subtitle's settings, the titles) are
     saved into the glossary right then, as a new version with the note "Change
     Request: *title*". They aren't public yet: **Review and publish…** (Glyphs › Glossary) does that.
   - A request with every change decided whose approved ones were all glossary ones is finished: its status
     is **In the glossary** (stored as `released`, with no font version), its
     author gets that email.

Saving decisions doesn't change the font or your files. The approved font changes
wait for Add to Next or the next release candidate, whichever comes first. Until then, you can open the request again
and change your decisions. A glossary change you approved is in the glossary
already: switching it to Reject later doesn't take it out, so edit the glossary
(or bring an older version back with **History…**) to undo it.

**Sending changes back** (a missing definition, say): write what's needed in the
reply or the glyph's note, **Reject** those changes (or leave them undecided to
ask a question first), then **Save decisions + email…**. The tester fixes them
and sends them in a new request; the approved ones go on to the release. A fix to a
change you approved comes as a change **On top of** this request. Reject all and the
request becomes Declined, and the tester gets your reply either way. There's no "needs changes" status.

**Withdraw**: a tester can withdraw a request until you approve one of its
changes. Approving one (and saving) takes Withdraw away; the database enforces it
too. If they withdraw one while you're reviewing it, Review says **Withdrawn by its
author** and saves and emails nothing (a decision saved on it would put it back In
review). It looks when you open the request, at **Save decisions + email…** and
again before it saves. Your draft of the review stays, to copy your notes from.

To try approved changes together, use the Release screen's **Copy them in** on
Next or a release branch ([releasing.md](releasing.md)). Or open the tester's current
draft (below) and **Apply** it, then look in Build & test's **Test the design**
without saving.

## The glossary

The glossary on the font page is a guide to writing with the font, not part of
the font, so it doesn't go through releases. It lives in Supabase
(`glossary_versions`, `supabase/010_glossary.sql`) and you edit it in Glyphs ›
**Glossary**, signed in as an admin, in either Builder.

```
tester's draft ──Change Request──▶ Review: Approve ──Save decisions──▶ a glossary version (not public)
your own edits in Glyphs › Glossary ──Save──▶ a glossary version (not public)
                          Review and publish… ──▶ jianzipufont.com
```

- **Who writes.** Only admins (`profiles.role = 'admin'`); the database
  enforces it. A tester's glossary rows stay in their draft, where nobody else
  sees them, until you approve them in Review. So spam, nonsense, or five people's
  versions of the same row never reach the public: you reject them, or approve one.
- **Save** stores the whole glossary as a new version. Online, autosave leaves
  the glossary alone, so each version is one you meant to make.
- **Review and publish…** shows how many rows would go on the page and which
  wait. Nothing is public until you press **Publish glossary** in that box,
  which puts the saved version on jianzipufont.com (within a minute or so). The bar
  above the glossary says **On the font page** or **Saved, not on the font page
  yet**.
- **Rows that wait become drafts.** A row can name a glyph the released font
  hasn't got: one you drew in your own draft, or one approved in a Change Request
  before its release. The page can't type it, so publishing draws it: each
  waiting row goes on the next release's page (`/vnext`; jianzipufont.com itself
  leaves them out) as a faded **Draft (not live yet)** row, with its
  words and a picture of its example, drawn from the glyphs in your Builder
  (`drafts.json` in the `glossary` bucket). A glyph that's only in a Change Request
  is drawn from the request, its example laid out the same way. Once Next's font has
  the glyph, `/vnext` types the example in that font instead of showing the picture. Visitors can comment on a
  draft: to ask for comments, send them `https://jianzipufont.com/vnext#coming`,
  which opens the page with **Show only these** on, listing just the drafts.
  Once a release has the glyph, the row is typed like the rest, by
  itself. A row whose glyph neither your Builder nor a Change Request knows is
  listed in the box and left off the page. If a waiting row's glyph was renamed or deleted, edit the
  row or remove it.
- **A row approved, its glyph rejected.** The row goes on `/vnext` marked
  **Not yet available**, never with the rejected drawing (`waits` and `note` in
  `drafts.json`):

  | You approved | You rejected | `/vnext` shows |
  | --- | --- | --- |
  | the row | the drawing and the character entry | its name and definition, an empty box, no spelling |
  | a row with several characters | one character's drawing | the others drawn, an empty box for that one |
  | the row and the drawing | the character entry | the drawing, "How to type it isn't decided yet" |
  | the row and the character entry | the drawing | how to type it, an empty box |

  Its name comes from the rejected entry, since nothing else says what to call
  it. Once a later request's drawing or entry is approved, publish the glossary
  again and it's an ordinary draft.
- **A character on its way into the font** is a row too: add its row in
  Glyphs › Glossary, a custom row (+ Add an entry's Advanced) with a `*` for its
  glyph until it's drawn, and **Save**, which gives the row its id (`r7kq2m`).
  Review › Feedback links the requests for it to the row by that id (below), and
  the update email links to the row on the font page. Published, the page shows
  it as written, with the `*` (it names no glyph, so it waits for none). Once the glyph is drawn
  (by a tester, approved in their Change Request, or by you) and the row names it,
  publishing puts it on the page as a draft. See
  [releasing.md](releasing.md#characters-on-their-way).
- **History…** lists every version with its author and note. **Bring back**
  makes an older one your unsaved changes; Save makes it the newest.
- **Two admins at once.** A save made on top of an older version than the
  newest is refused with a choice: load the other version, or keep yours.
- **On your own computer**, sign in as an admin (the Review screen) to edit the
  glossary. Not signed in, Glyphs › Glossary shows `site/glossary.json`, the
  repository's copy, and Save writes that file; the next release replaces it
  with the published glossary.

What the page shows, and when:

- A visitor's browser loads the published glossary when the page opens and puts
  it in place of the tables written in the page file. Those tables are the copy
  for readers without JavaScript and for search engines; each release writes
  them again from the published glossary ([releasing.md](releasing.md), "The
  glossary").
- The published glossary is written with the released font's spellings, and the
  page uses it only while that is the font it serves. That holds on whatever branch
  you publish from: on Next or a release branch, the local Builder reads the released
  font's files from `origin/main`. After a release, the
  Release screen's Publish step writes it again for the new font.

## Feedback

Review has one more tab for admins, online and local: **Feedback**, the font
page's messages (the `feedback` table) with their pictures from the private
`feedback` bucket. **View** switches between **Inbox** and **Table**; the
menus work in both:

- **Show** (statuses: tick any number, or Open or All), **Kind**, **Glossary ID** (Any, Linked to a row, Not
  linked), **From** (everyone who wrote, by email, else the name they gave,
  with how many messages) and **Find** (a message's short id, `#a1b2c3d4`, or
  its words).
- **Examples in** picks the font the examples are drawn in: Stable (the
  released font, `/site/JianZiPu.ttf`), each release candidate (`rc/<tag>.ttf`
  in the public `glossary` bucket, newest first), or Next (its font as the
  Release screen last put it online, `lines/next/<commit>.ttf`; before that,
  `/site/JianZiPu-vnext.ttf`, built from main).

**Inbox.** Messages on the left, newest first; opening a New one marks it Read.
A message shows what was sent, where on the page, a request's details and its
pictures, then:

- **Glossary**: the row it's about or became, chosen from a menu with a search
  box (its 中文, pinyin, spelling, id or section), with **On the font page** to
  see it there. A row gets its id when the glossary is saved, so save one you
  just added first. A comment on a draft row of the page (`upcoming_id` =
  `g-…`) comes with its row chosen: **Save** keeps it.
- **Example**: what to type to write it (`k3 勾三`), drawn in the chosen font.
- **Comments**: words for the person, which go in the update email.
- **Status** (New, Read, Need info, WIP, In next release, Done, Won't do;
  **WIP** is only a status; **In next release**: the update email says so and
  links its row on `/vnext`; with Examples in on Stable, its example is drawn
  in the newest release candidate (in Next while there's none), else in the font chosen;
  `supabase/013_feedback_next.sql`), a **Ticket** link, **Your note** (only admins see it), then
  **Save**. **Copy** copies the short id, for a "dup of feedback …" note.

A message linked to a coming character before they were retired (`u12`) says
so: choose its glossary row, then **Remove the old link**.

**Table.** The same messages, a row each: ID (opens the message in the Inbox),
Email of requestor, Feedback info (a line each: Chinese (pinyin), photo, type
(Glossary row feedback, New request, Page feedback, Contact, Comment on a
draft), the message, where they saw it), then Glossary ID, Example, Comments
and Status; Date and Your note can be added, and each part of Feedback info
can have its own column. The tick at the start of a row selects it for an
email (the heading's selects every row shown, or none). **Columns** ticks which show and sets their order with the
arrows, or drag a heading onto another; the browser remembers it. A cell saves
when you leave it.

**Email the N selected…** (rows ticked in the Table) or **Email them an
update…** (one person chosen in From, nothing ticked) previews an HTML email on
those messages, oldest first (ticked rows from several people: a warning, and
it is addressed to the first only): for each, what they sent, where it
stands in plain words (*in progress*, *done*), its example drawn as a picture
in the chosen font, a link to its glossary row (**Glossary links go to**
jianzipufont.com or `/vnext`), and your comments. **Copy email** uploads the
pictures to the public `glossary` bucket (`mail/`, named by each picture's
hash) and copies the email as shown (**Copy HTML**: its HTML code); nothing is
sent from the Builder; **Open your email app** starts a message with their
address and the subject: paste it in, read it over and send. The admins' email
for each message opens it here.

Use this screen rather than the Supabase dashboard: it shows the pictures and
the page, and writes the same rows.

## Statuses

| Status | Meaning | Set by |
| --- | --- | --- |
| Sent | Waiting for review | the tester, by sending |
| In review | Decisions saved; approved changes wait for the next release | you, Save decisions |
| In Next | Its approved changes are in Next, the line the next release is made from. It goes into the next release started (one already open holds it for the release after) | Add to Next ([releasing.md](releasing.md#next)) |
| Declined | Every change rejected | you, Save decisions |
| Withdrawn | Taken back by the tester | the tester, until a change is approved |
| In a release candidate | Its approved changes are in `v<version>-rc.N` | Build candidate |
| Released | Its approved changes are in `v<version>` | Publish |
| In the glossary | Its approved changes were all glossary ones, saved in the glossary (stored as Released, with no version) | you, Save decisions |

A request can be partly approved. The tester sees, for example, "3 of 5 changes in
v3.300". The tester can keep working on any of it meanwhile: a later change
comes in a new request, on top of this one. If you open
the request again and switch a rejected change to Approve, the request's own copy
of it is what goes into the font, not the tester's later edits.

These rules are enforced in the database (`supabase/004_change_requests.sql`),
not just by the app:

- a tester can only create requests with status Sent;
- a tester can only withdraw while nothing in the request is approved;
- only admins change anything else.

## Testers' drafts, without a request

Below the requests, **Current drafts** lists what each tester is working on
right now, whether or not they've sent it. Someone can also send you a draft
`.zip` (Export from their ⋯ menu); open it with **Open a .zip…**.

Either way, choose Approve or Reject for each change, then **Apply**. The approved
changes become one undoable step of unsaved changes, glyph files included. A
**Conflict** means you changed the same thing since their draft started, so
pick whose version to use.

Changes applied this way skip the request flow: no statuses, no emails, no
credit in the changelog. Use it for your own drafts, or to look at work in
progress. To take the changes, do this on a release branch and **Save** there
([releasing.md](releasing.md)), so the change goes out with a version number
like every other font change.

## After a release

When a release is published, its requests become Released and their authors
get an email. In the online Builder:

- The released changes fold away on Your changes, under **In the font now**.
- The requests move to **Released** on Your Change Requests (declined and
  withdrawn ones are under **Declined or withdrawn**).
- Testers see "JianZiPu 3.300 is out", with **Set reference font to 3.300
  (latest)…**. A tester's draft is compared with a reference font (a
  release), and this moves it to the new one: the released changes leave
  Your changes, and anything still unsent stays.

A tester can change released changes again, like any part of the font, in a
new Change Request.
