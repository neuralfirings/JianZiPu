<!-- Generated from app/src/routes/help/+page.svelte by `npm run help:export` in app/. Edit the page, not this file. -->

# How to use the Builder

The JZP Font Builder is where the JianZiPu font is made: the drawings of its parts, how each part is typed, and how the parts sit together in a 减字 character. This page walks through each screen in the order you'd usually use them.

Changing the Builder itself? The [design guide](https://builder.jianzipufont.com/help/design.html) says how it looks and behaves, on a computer and on a phone.

## Getting started

A JianZiPu character is built from parts, much as an English word is built from letters. You type a short code such as `s7k5`, and the font swaps each piece for a drawn part (名, 七, 勾, 五) and stacks them into one character. The Builder has a screen for each of those steps:

- **[Glyphs](https://builder.jianzipufont.com/glyphs)**: The drawn parts. Each one belongs to an area (finger, hui, string…), and each has spellings: what you type to get it.
- **[Layouts](https://builder.jianzipufont.com/layouts)**: How the parts of each kind of character sit together: which parts it has, the gaps between them, and how it's centred.
- **[Build & test](https://builder.jianzipufont.com/test)**: Build the real font file and type in it.

A usual round: change a glyph or a rule, watch it in the live preview, **Save**, then **Build font** and check the result in real text.

> The Builder runs in two ways. **Online**, for invited testers, everything you do goes into [your own draft](https://jianzipufont.com/help/#draft); the real font doesn't change until your draft is reviewed. **On your own computer** (the **Local files** chip in the header), Save writes the files in `builder/inputs/`, which you then commit.

### On a phone

The Builder is made for a computer, but it opens on a phone too. Controls are larger there, the screens are tabs along the bottom, and tapping a button that shows only an icon also shows its name for a moment. Drawing glyphs, Review (apart from your own changes), making a release and importing or exporting the design need a mouse and a big screen, so on a phone they say so first: **Copy link** copies the page's address to open on a computer, and **Open anyway** opens the tool on the phone until you reload the page.

## How words are typed

Every box where you type words in the Builder, and the font itself, read the same codes. A word is its parts in order, with no spaces; a space starts the next word.

| Type | You get |
| --- | --- |
| `s7k5` | 名 (finger) + 七 (hui) + 勾 (right hand) + 五 (string). Typed in Chinese, `名七勾五` gives the same character. |
| `0k3` | 散 (open string) + 勾 + string 3. |
| `s7,5` | A comma separates hui and string when there's no right-hand technique. |
| `U43` `U432` | Up to three strings after a right-hand stroke, stacked top to bottom: 历四三 or 历四三二 (`k432` works for 勾 too). |
| `s7.6k5` | A dot makes a position decimal (七徽六 or 七点六). `13+` is 徽外. |
| `s7>\k5` | Modifiers: `>` 急, `/` 绰, `\` 注. |
| `fys9k5` | `fy` (or `fanyin`) adds 泛音. |
| `:fenkai` `:shang79` | A colon starts a vertical word: one to five rows, each a character or a finger + hui (five rows are taller than a line: give the text more line height). A glyph's vertical form is used after the colon. New in 3.300: a word with a part only a vertical word can hold (上, 下, 分开…) gets its colon without one: `shang79` is `:shang79`. Type the colon for a word that would otherwise be read as a standard note: `:lun3`, `:v8`. |
| `::cong[zaizuo` | Two colons start a 2 × 2 word: the first two characters make the left column, top then bottom, the next two the right column. Two or three characters work too. |
| `:cong,zai` | Between characters a comma just separates them: `:cong,zai` is the same as `:congzai`. After a number it still splits it: `:1,3` is one then three, `:13` thirteen. |
| `C03\|s6,5` | Chords: `C` 撮 (also `DC`, `FC`), the left note, `\|`, the right note. `TT` 双弹 and `BL` 拨剌 work the same way. |
| `#` `+` | A word typed in ASCII takes its own width. A word typed in Chinese has none: it needs a space or `+` after it, or `#` before it. `+` is an advance that is not a space, for lyrics in a music program; `#` on its own is an empty cell. |

The exact keys for each part are its spellings, listed and edited in [Glyphs → List view](https://builder.jianzipufont.com/glyphs?view=typing). The **Sample set…** menus in Layouts and Build & test hold ready-made word lists (basic words, decimals, modifiers, chords, vertical words, Chinese input, edge cases).

## Glyphs

[Glyphs](https://builder.jianzipufont.com/glyphs) lists every drawn part. The sidebar groups them by **area** (all glyphs in an area share a box size and can stand in for each other in a word); **Unassigned** holds drawings that aren't in an area yet, so the font can't place them.

![The Glyphs screen: areas in the sidebar, the Right hand area as tiles, and the inspector for 勾 below](https://builder.jianzipufont.com/help/glyphs.jpg)
*The Right hand area as tiles, with 勾 (`lg_gou`) selected: its areas, file and spellings below, and Try it on the right.*

### Finding and adding

- **Search** finds a glyph by spelling, character, pinyin, name or decimal: `k`, `勾`, `gou`, `lg_gou` and `7.6` all work.
- **+ New glyph** opens a new drawing: give it a name (such as `md_9`), pick its area, and start blank, from an SVG file, or from an image to trace. **Several SVG files** adds many at once: drop the files on the dialog (or choose them), and each becomes a glyph named after its file, in the area you picked. Each file is checked the way the build reads it, and the list says which to fix (a name already taken, a file with nothing to draw) before **Add**. It's one step Undo takes back; the files are written when you Save (online, into your draft).
- With an area picked, **+ Add glyphs** puts existing drawings into it. One glyph can be in several areas.
- Click a tile to select it; double-click it (or press Enter, or its **Edit** pill) to open the [glyph editor](https://jianzipufont.com/help/#editor).

On a phone, two menus above the tiles pick the area and a spelling filter, and tapping a tile opens the glyph's card over the tiles: its areas, its spellings to edit, and Try it. **All glyphs** goes back. Drawing needs a computer, and so do **+ New glyph**, the reference weight and the CSV import and export.

Below the tiles, the inspector shows the selected glyph: its areas, its file, buttons for **Edit outline**, **Replace…** and **Trace…**, its spellings (Latin Entry and its Alt, 简体, 繁體, Vertical form, PinYin, editable here in every view, List view and Glossary included), where the glossary shows it (click a line to see it there; the Glossary tab changes it), and **Try it**, which types each spelling and any word you enter through the unsaved spellings, live. Hover a spelling's tile to see what it types: a glyph only a vertical word can hold (尚, 上…) types with a colon in front, `tang` giving `:尚`, since the font adds the colon itself.

On a computer, drag the sidebar's right edge or the glyph panel's top edge to resize them (or focus the edge and use the arrow keys; Home puts it back). **Fold the sidebar away** on the sidebar's edge folds it away; **Show the sidebar** on the thin strip left behind brings it back. The glyph panel opens when you click a glyph's drawing: a tile, or the drawing at the start of a List view row (selecting a row to edit its spellings leaves it as it is). **Close** closes it. The Builder remembers the sizes in this browser.

### Typing: spellings

The **Tiles | List view | Glossary** switch: List view turns the screen into a table of every glyph's spellings. Each column is one way to type the glyph:

![The List view for the Left hand area: glyph names with their Latin entries, 简体 characters and pinyin](https://builder.jianzipufont.com/help/typing.jpg)
*List view, showing the Left hand area: `s` types 名, `d` types 中.*

- Latin Entry: What you type on an English keyboard: a one-letter shortcut (`k`) or the pinyin (`lun`). On an empty cell, Tab accepts the faint, slanted suggestion made from the pinyin; until you take it, it isn't a spelling and typing it gives separate letters.
- Latin Entry (Alt): A second way to type it (`bl`, `fy`). Both Latin columns take letters, digits, `[` and `]`, not starting with a digit. A glyph spelled `[` also answers to 【 typed in Chinese (and `]` to 】), unless another glyph's Chinese spelling claims 【 itself.
- Number/Symbol: Digits and symbols typed the same in any input mode (`7`, `13+`, `/`). Shown, not edited here.
- 简体 / 繁體: The characters as typed with a Chinese input method. 繁體 only when it differs from 简体. Chinese punctuation such as 【 】 or 《 》 can be a spelling too, except the marks the font reads itself: 。 ， ： ｜ (and 点 徽 alone).
- Vertical form: The glyph the font swaps in after a colon (the centred version).
- PinYin: For search and labels only; never typed.
- Glossary: Read-only: where the glossary on jianzipufont.com shows the glyph, a section at a time: *1c: own row*, or *3e: in 少息, 大息* when it's part of words. Click it to go to that row in the Glossary view. **not in the glossary** marks a glyph with spellings that no section shows; click it to add it to one. The search box above the list finds glyphs by this column too: a section (`1c`, or its title), a word (`少息`), or `not in the glossary`.

- Enter keeps a cell and moves down (⇧Enter moves up), Tab moves right, Esc puts the old value back.
- Paste a range copied from a spreadsheet to fill down and across in one step.
- **More** → **Import spellings (CSV)…** and **Export spellings (CSV)** move the whole table in and out. Before an import, the dialog counts what it would change; **Show changes** lists it, row by row: each changed field with its old value struck out and the new one after it (or *emptied*, when the file's cell is empty and you replace), the new rows, and the glyphs not in the file, which an import never removes. The list follows the option you pick (replace, or only fill empty fields), and Import does exactly that. An import only changes the screen until you Save.
- A cell can hold several spellings, separated by spaces: `gou ggou` in Latin Entry (Alt), `牽 牽甲` in 繁體. Each one types the glyph. The first is the main one: the glyph's tile shows it, the glossary's examples start with it, and the font page's Write it in 简体 / 繁體 / ASCII buttons write it. With several, the line under the cell names the one it's about (*ggou: already used by …*).
- Each spelling is checked as you type. Two glyphs can't share a spelling (except a glyph and its own vertical form): a **clash** holds Save until it's fixed. A spelling that types something else gets a warning, but Save still works.
- The **Typing** filters in the sidebar (Needs attention, Clashes, No spellings yet, Vertical pairs, Unsaved) narrow the table to what needs work.

On a phone, List view is a list of cards, one per glyph: its spellings and anything wrong with them. Tap a card to edit its spellings on the glyph's card. Pasting a range and the CSV import and export need the table, on a computer.

### The glossary

**Glossary**, the third view, is the glossary on jianzipufont.com: its sections in page order, each with its rows in the order the page shows them. A row is one glyph, or a word written together, such as :少息. Its 中文, ASCII and 拼音 come from the glyphs' spellings; its **Definition** is its own, a few plain words on what it means or asks the player to do (`pluck the string inward with the middle finger`). The columns are 中文, ASCII, 拼音, **Input**, **Output** and Definition, as on the page; a section on the page shows a Definition column, last, once one of its rows has one.

A **custom row** is written by hand: nothing in it is made from the spellings. Use it for the few rows that need it, such as one row for a character with a simplified and a traditional glyph (牵 · 牽), or an example with a note in it. On a row, **Edit** opens its editor; **Advanced**, the link under its box, opens its cells, filled with the row's as a start (a custom row's pencil opens them straight away). For a new custom row, press **+ Add an entry**, then **Advanced** under its box: what you typed there starts its cells, and the row goes at the end of the section:

- **中文, ASCII, 拼音:** exactly as the page should show them (`牵 · 牽`, `qian, Q`).
- **Stands for:** the glyphs the row is for, picked with the search menu, or none, for a term that isn't a glyph of its own (a row for 虚, beside rows for 虚按 and 虛罨). It suggests glyphs whose spelling is in what you typed (*add 牽 · qian1_md_trad?*), but only adds one when you press it. These glyphs count as having their row (the glossary check doesn't ask for them), and the row waits for the font until all of them are released. Their other rows stay: a glyph can have several rows (牵 and 牵甲), each with its own definition.
- **Input:** what to type, a line each, in any script; `<r>…</r>` shows red. It can say anything, like `s9 (foo)`: nothing checks it.
- **Output:** what the page draws in the font, a line each, independent of the Input; `<r>…</r>` draws the glyphs that text types in red (`s9<r>xuyan</r>6`). The glossary check types these lines and says if the font can't draw something in them. A line the released font can't write yet (it uses a new glyph or spelling of your draft's) is drawn at **Publish glossary**, and the page shows that drawing, without its red, until a release brings it.

**Back to generated rows** in the custom row's editor, or turning **Advanced** off and saying so, puts one ordinary row per glyph in its place.

The glossary is a guide to writing with the font, not part of it, so it's kept apart from the font and its releases. It's saved online, and it reaches jianzipufont.com when an admin publishes it. The bar above the sections says where yours stands:

- **In your draft** (everyone who isn't an admin): your glossary changes stay in your draft, where nobody else sees them. Send them in a Change Request. An admin keeps the rows they want, and only what an admin publishes is public.
- **Admins** edit the glossary itself. **Save** stores it online as a new version (it doesn't go into your draft, and autosave leaves it alone, so every version is one you meant). The bar then says **Saved, not on the font page yet**. **Review and publish…** shows what would go on the page (how many rows, which ones wait, anything the check found) and nothing is public yet; **Publish glossary** in that box puts the saved version there, and Cancel leaves the page as it was. Once published, the page has it within a minute or so, and the bar says **On the font page**. The font itself doesn't change. While a release candidate is on the preview page (`jianzipufont.com/vnext`), that page shows the candidate's own glossary: a Publish from the local Builder on that release branch writes it again too, with the branch's spellings, and the message says so. From anywhere else it waits for the next candidate.
- **History…** lists every saved version, with who saved it and what changed. **Bring back** makes an older version your unsaved changes; Save makes it the newest. Nothing is ever lost.
- A row can be in the glossary before its glyph is in the font, such as a row kept from a Change Request whose glyph waits for the next release. In the table it says **waits for *glyph***. The font page can't type such a row, so Review and publish draws it: each one goes on the page as a faded row marked **Draft (not live yet)**, with its words and a picture of its example drawn from the glyphs in your Builder (a glyph that's only in a kept Change Request is drawn on its own, from the request). **Show them** in the box lists the pictures, each with badges: **new** (not on the page yet: this publish puts it there) or **draft on the page** (shown as a draft already), and **in a Change Request** when its glyph is in one that's sent, in review or in a release candidate (hover it for which). Visitors can comment on a draft. When a release brings the glyph, the row is typed like the rest, by itself. A row that can't be drawn (your Builder has no drawing or spelling for its glyph) is listed in the box and left off the page until the release.
- On your own computer, sign in as an admin on the Review screen to edit the glossary. Without that, the Glossary view shows `site/glossary.json`, the repository's copy, which each release replaces with the published glossary.

- **Not in the glossary**, above the sections, lists the glyphs that have spellings but no row in any section (it's there only while there are some). Leaving one out is fine, such as a shorthand only some people type: the glossary check notes it, and a release goes on. Drag one by its grip **grip** into a section, or onto a section title to put it straight under it, as you'd move a row; once it's in, it leaves the list. Click its drawing to see it in the glyph panel.
- A character on its way into the font is a row too: add its row with a `*` for its glyph until it's drawn (a custom row, from + Add an entry's Advanced), and save. Review › Feedback links the requests for it to the row by its id, and the update email links to the row on the font page.
- Drag a row by its grip **grip** to move it, within its section or into another; a blue line shows where it lands (red where it can't go), and Esc puts it back. On a phone, press and hold the grip first. Dropped on a folded section's title, it goes to the end of that section.
- Each row has an id of its own, like `r7kq2m`, given the first time the glossary is saved with the row, and kept when you move or edit it. The font page's link to a row uses it (`jianzipufont.com/#r7kq2m`), so a link keeps finding its row when rows move; the row's number (`#60`) still works as a link too, but it changes when a row above it moves.
- The glossary has **section titles** (1: Left Hand) and, under each, **subtitles** (1a: Left Hand Finger), each subtitle with its table; beside each, how many entries it holds. Drag a section title or a subtitle by its grip **grip** to move it: a subtitle within its section title or under another (dropped on a section title, it goes first). Entries can sit straight under a section title, before its subtitles: **+ Add an entry** under the title adds one there, and a row dropped on the title's heading (or on the box that shows under it while you drag) goes there; the page shows them right under the heading. Clearing a subtitle's title does the same; moving or removing the last of them leaves the title with only its subtitles. Folding first makes the moves short. Click a section title or a subtitle to fold it away, its description with it, or open it again. The links at the top fold or unfold them all: **Fold all sections** and **Unfold all sections** for the section titles, **Fold all subsections** and **Unfold all subsections** for the subtitles. The Builder remembers which are folded in this browser.
- Next to a section title or a subtitle, **Rename** renames it (a section title also takes its **Name in the page's contents**, the short name in the page's side menu, such as *Left hand*), **Describe** adds or edits its description, and **Delete** deletes it: a subtitle once its rows are moved or removed, a section title once its subtitles are. Click a description to edit it too.
- A description is a little Markdown: a blank line starts a paragraph, `**bold**`, `*italic*`, `` `s9k3` `` for a typed example (the page's grey pill), `[a link](https://…)`, lines starting “- ” for a list, and the page's own `<u>`, `<jzp>` (drawn in the font) and `<small>`. Any other HTML shows as text. The preview under the box shows it as the page will.
- **Foot of the page**, at the end of the glossary, is what the font page shows at its foot, above the copyright line, as you write it: thanks to the people a definition comes from, and footnotes for their books. Click **Add text and footnotes** (or the text, to edit it). It's Markdown, as in the descriptions, with headings too, and the page's contents list them: `# Thank you` on a line of its own is a heading like *How to type*, listed beside it; `## Footnotes` one like *1. Left Hand*, listed under the `#` heading before it; `###` a smaller one, not listed. Write each footnote on a line of its own starting `[^1]:`, as `[^1]: Author, *Title* (year), page. [Where to find it](https://…)`; a line after it with no blank line between goes on the same footnote, and a label can be a word too (`[^smith]`). Footnotes are numbered 1, 2, 3 in the order written, and footnotes written together make one numbered list where they stand, so put them under a heading of your own such as `## Footnotes`. Write `[^1]` in a description or a row's definition and the page shows a small raised number linking down to that footnote. A `[^2]` with no footnote of that label is shown as typed, and the Builder says so under the box. Definitions take the same Markdown as descriptions now: `**bold**`, `*italic*`, links and footnotes. Once you leave a definition's box it shows as the page will (the footnote's number, the italics); click it, or Tab to it, to edit the text again. A definition taller than 3 lines shows 3, with **More** to read the rest and **Less** to fold it again, here and on the page. Write a spelling between double braces, `{{u}}`, in a description, a definition or the foot of the page, and the page draws it in the font, in the line of text (single braces stay as typed). A spelling the font can't write yet (a new glyph, or a new spelling of one of its glyphs, in your draft or a kept Change Request) shows as its drawing, at the size the font writes, here and on the page. Notation in the text sits in a faint grey box, a draft's tan, so it reads as notation, and is drawn as big as the Output column, each in the same square box, made bigger where its ink goes past it (a chord like `C3|4`); hover it (on the page, or Tab to it) to see how to type it: its main 简体 spelling, then its main ASCII one (*掐起 · c*), whichever spelling you wrote, after *draft:* for a draft. **Publish glossary** draws the drafts for the page, until a release brings the glyph. The foot of the page and a description keep what you typed when you click away from the box, as **Done** does; Escape drops it. As an admin, **Save** keeps it online, and **Publish glossary** puts it on the page.
- **Add subtitle**, under a section title's last subtitle, adds one with its title; give it a default example under its title if its rows should share one. **Add section title**, at the very end, adds a section title; give it subtitles, then rows.
- **Shown** next to a section title or a subtitle switches it off the page (**Hidden**) and back. A hidden one is faded here and left out of the page, a section title with everything under it; its glyphs count as left out on purpose, so the check doesn't report them. The switch is its own, whatever the title says (`99: Hidden in Glossary` is just a subtitle that's switched off).
- **中文** and **ASCII** list a row's spellings a line each, here and on the font page on a computer (a phone keeps them on one line): 中文 its first simplified and first traditional spelling, ASCII its first Latin one. Short 中文 stays on one line, as `分开 · 分開` (4 characters or fewer in all). When a glyph has several longer spellings (掐拨剌三声, 掐泼剌三声…), the others fold under **2 more** (in the Builder, point at it to read them); **Less** folds them again.
- **Input** is how to type the row's example, in Chinese and in ASCII, and **Output** is that example drawn as the font sets it, made from the Input (click it to see the glyph in the glyph panel). A section can have a **default example**, typed under its title with `{}` where each row's glyph goes (`s9{}k3` and `名九{}勾三`, as the 1 and 2 sections have): a row without an example of its own shows it, faded, with its glyph in red (`s9/k3`, the `/` red). Leave it empty, as a new subtitle starts, and each row is typed on its own after a colon (`:vxi`), all in black, a word standing vertically; a glyph only a vertical word can hold (上, 退, 带起…) needs no colon, since the font sets it vertically by itself, so it shows without one (`shang`), and the page drops those colons too once the font it offers does that; give it a longer example (`0k5` for 散) and its glyph is red there too. The rule is the same for every row, a glyph or a word: its glyphs are red when the example has more in it than the row itself (`s9k6 daiqi` marks 带起), and all in black when the example is just the row (`:daiqi`). A row with an example word of its own that isn't typed after a colon (`s9/k3`) is spelled as in that word, without the colon (`/`, not `:/`). Click either Input line and type another example, in either language on either line (what you type decides which it is) (`s9k3` or `名九勾三`, `:vxi7`): the Builder types it through the spellings as they are now and makes the other line from the glyphs' spellings, so you only type one. What you type stays as you typed it (`s9bl7` keeps `bl`, not `banlun`); typed with the glyph's first spelling, the page also lists the example with each of its other spellings. In the Chinese it makes, a hui number before a numeral or 半 gets a comma (名九，半轮七; 名九半 would read as 9.5). Where a glyph has no spelling in the other language, that line stays as it was and you type it yourself. Emptying a line gives the row its default example back.
- **Show in the glyph panel** shows the row's glyph in the glyph panel at the bottom; for a word, a menu lists its glyphs (大 and 息 for 大息) to choose from. Clicking the Output drawing does the same.
- **+ Add an entry** under a section types what you give it as in the font, unsaved spellings and new glyphs included: one glyph (`k`, `勾`, or its name, `lg_gou`) or a word (`:shaoxi`, `少息`). It goes at the end of the section; drag it into place.
- **Edit** edits a row (press it again to close the editor, as Cancel): it shows the row as it was entered (or, for a row from before, its ASCII spelling, or its Chinese when it has none), and you type it again, as for **+ Add**; Enter keeps it, Esc leaves it. The definition stays, and so does its example while the glyph is the same.
- **Remove** removes a row from its section. A glyph can have rows in two sections (散 in 1d and 3c).
- A word can go in any section: even where there's a default example, its example is the word typed on its own after a colon, standing vertically. `4: Uncategorized` is for a glyph that doesn't fit a section yet.
- Every move, addition and definition is one step for Undo, and they save with Save: for an admin as a new version of the glossary online, for everyone else into your draft, going in a Change Request like any other change. Review takes each row on its own (added, taken out, or a new definition or example); a subtitle's title, description, example and the order of its rows are one change more, and a new subtitle comes whole with its rows. The search box above narrows the view to rows whose name, spellings, pinyin or definition hold what you type.
- **More** → **Check the glossary…** shows the tables as a release would write them, unsaved changes included(online, the font's with all of your draft's changes), with any glyph left out and any example that types another glyph. Its search box (like the one on the font page) shows the rows whose ASCII, Chinese, pinyin or definition holds what you type, tone marks optional.

## The glyph editor

Opening a glyph, or [+ New glyph](https://builder.jianzipufont.com/glyphs/new), brings up the editor: a drawing canvas with the glyph's box, a tool rail on the left and panels around it.

![The glyph editor with 勾 on the canvas, tools on the left, Selection, Compare and Glyph panels on the right and the Tester below](https://builder.jianzipufont.com/help/editor.jpg)
*勾 in the editor: tools on the left, panels on the right, and the Tester showing it in words below.*

### Drawing

- Tools: Select `V`, Pen `P`, Pencil `⇧P`, Rectangle `R`, Ellipse `O`, Text `T`, Hand `H` (or hold Space), Zoom `Z`. **Keyboard shortcuts** on the rail lists every shortcut.
- Select (`V`) picks shapes: a click picks one and draws a box round it; `⇧`-click adds or removes a shape, and the box holds them all. Drag inside the box to move them; drag a corner or an edge of the box to scale them from the opposite side (`⇧` keeps the proportions). To turn them, drag from just outside a corner of the box, where the pointer becomes a curved arrow: they turn about the box's middle, the angle shows beside the pointer, and `⇧` turns in 15° steps. The Selection panel's **turn** field and its 90° buttons turn by a set amount. Dragging across empty canvas picks every shape the box touches.
- To edit points, double-click a shape: its points show (`Esc`, or a click off it, closes them). Click a point and drag it (arrow keys nudge it, `⇧` × 10). A selected point shows its curve handles; drag a handle's round end to bend the curve. On a smooth point the opposite handle follows; on a free point each handle moves alone (`⌥`-drag also moves one handle of a smooth point alone). Double-click a point for its next kind: **corner** (no handles), then **smooth** (handles in one line), then **free** (the handles bent off their line, so you see it changed, each moving alone), then corner again. The Selection panel's Corner, Smooth and Free buttons do the same for every picked point. `⇧`-click adds points to the selection, and `⇧`-drag a box around them picks several. Two or more picked points get a box of their own, like shapes: drag anywhere inside it to move them together, a corner or an edge to scale them, or just outside a corner to turn them (their curve handles turn with them). With the Pen, click the outline to add a point, or click a point to remove it.
- Combine two selected shapes with Union, Subtract, Intersect or Exclude (hover to preview). **Simplify…** removes points; **Merge…** merges points that sit closer together than the distance you set (in units) into one, at their average place, keeping the curves on either side (with points selected, only those); **Thicken…** makes strokes heavier or lighter; **Clean up** fixes overlaps.
- Lines drawn with the Pen or Pencil are strokes until **Outline line(s)** turns them into filled shapes. Save does this for you.
- Copy (`⌘C`) or cut (`⌘X`) the selected shapes and paste them (`⌘V`), into the same glyph or another one. In the same glyph a pasted copy lands a little down and to the right, so you can see it, and a cut one goes back where it was; in another glyph they land where they were. With a shape's points open (double-click it), they take just the pieces of it whose points you picked, such as one stroke of a glyph drawn as one path: a copy becomes a shape of its own, and a cut leaves the rest of the shape. Each paste is one Undo step and leaves the pasted shapes selected. The copy is SVG on your clipboard too, so it pastes into a drawing program, or into the editor in another tab.
- Text (`T`) starts a glyph from a Chinese character in TW-Kai, the font the Chinese characters come from. Click on the canvas where it goes and type, one character or a few: it shows faded, centred on your click (click again to move it). **Size** is how many units the character's em takes, at first the box's height. `Enter` (or **Make shapes**) turns it into shapes you edit like any other, as one Undo step; `Esc` leaves it. Take away what you don't need with Select and `⌫`, or double-click a shape for its points; the strokes of a character overlap, which **Clean up** (or the build) merges.
- Tick **Use JianZiPu font** in the Text bar to type in the font itself: type spellings as you would in the Tester (`0k5`, `散勾五`, `:shang`, several words with spaces) and you get its characters, laid out as the Tester draws them, from the spellings and drawings in your Builder, unsaved and unreleased glyphs included (this glyph's own unsaved outline too). **Size** is the units one character of the font takes. A spelling the font doesn't turn into a drawn glyph is left out, and the bar says which. `Enter` makes them shapes, or a reference with **As reference**.
- Tick **As reference** in the Text bar to add the character as a guide instead: it shows in translucent blue, and `Enter` (or **Add reference**) puts it on the canvas picked. A reference isn't part of the glyph: it's never saved, Undo leaves it alone, and the outline stays editable where they overlap. Drag it to move it, and use its dashed box to scale it or, from just outside a corner, to turn it; click its ink to pick it again, or its name under **References** in the Compare panel. `⌫` (or the panel's **Remove**) takes it off. A glyph's references stay while the Builder is open, so they're still there when you come back to it from another screen; reloading the page clears them. The compare glyph turns and scales the same way.
- **SVG file…** imports a drawing (fit to the box, or keep its size; replace or add). You can also drop a file on the canvas or paste SVG text.
- **Image to trace…** turns a scan or photo into an outline: adjust Threshold, Corners and Simplify in the Trace panel, then **Use this outline**. The image itself stays in your browser.

### The panels

Each panel's **?** shows the same text as below.

- **Selection**: The position and size of what is selected: points (corner, smooth or free; two or more turn by a set amount) or whole shapes (move, scale, turn, centre in the box), or the picked references and compare glyph (turn, or take off). With nothing selected it shows the glyph's shape count and its estimated stroke weight.
- **Compare**: Things to measure against while drawing: a **reference dot** (`D`) at the stroke weight to aim for, another glyph laid over this one (`G`), or the last saved outline (`L`). **References** lists the characters typed with the Text tool's **As reference**: click one to pick it, or remove it. None of these is saved with the glyph.
- **Glyph**: Which areas the glyph is in (and so its box size), and the file it saves to. A drawing imported at another size keeps its file's box (660 × 660, say) and the panel says so: **Scale to 350 × 350** scales it into its area's box, centred, as one Undo step, so its lines and the reference weight are measured like the other glyphs'.
- **Typing**: The glyph's spellings: what you type to get it, in Latin letters, numbers and symbols, 简体 and 繁體. Two glyphs can't share a spelling. The same fields are in [Glyphs → List view](https://builder.jianzipufont.com/glyphs?view=typing). Under them, each spelling is typed on its own through the spellings as they are now, saved or not: a check mark when it gives this glyph, a warning (hover it) when it gives something else, most often a clash or a typo. A new glyph or Chinese character is drawn in without a Build. To see the glyph in words, use the Tester.
- **Checks**: Problems the build would trip on: an empty glyph, parts outside the box, open lines and specks, each with a button to fix it. **Check as built** runs the same conversion as the font build.
- **Tester**: Words that use this glyph, drawn live as you edit (a Simplify, Merge or Thicken preview too, before you press Apply), so you can see it in context before saving. Type your own too: the words sit side by side as in running text (hover one for what was typed). **Show cells** rules each word into cells of 1000 units, the room one character takes. Click a glyph in a word to outline it and see its name and area, each with **Edit**: its outline, or Layouts with that word and area; double-click it to edit its outline (Back returns here) Words are drawn at their true size, as the font draws them: a five-row vertical word reaches past the line instead of shrinking. While a redraw takes a moment, grey placeholders stand in for the words.
- **Trace**: Turns the image you opened into an outline. Adjust **Threshold** (or **Auto**), specks, corners and simplify, then **Use this outline**. The image stays in your browser. `Esc` leaves trace mode.

### Saving a glyph

The editor has its own **Save glyph** (`⌘S`) and its own undo. Edits that aren't saved yet are kept in the browser, and leaving asks whether to save or discard them. Online, saving puts the glyph into your draft. On your own computer, saving writes `builder/inputs/svg/<name>.svg` at once; if the file changed on disk meanwhile, you're asked which version to keep. A new glyph joins its area on its first save. The font picks up the new drawing at the next **Build font**.

**Rename…**, next to the glyph's name in the editor, gives it another name; so does clicking the name, or the pencil beside it, in the Glyphs screen's glyph panel (in List view, click a glyph's name to open that panel). The name is the glyph's ID, so the new one goes everywhere the old one was used: its drawing, its spellings, other glyphs' Vertical form, its areas and the spacing rules that name it. A box lists what changes before you confirm, and it's one step: Undo (or **Undo** on the note that follows) takes all of it back. Online you can rename only glyphs your draft added; the font's own glyphs are renamed on the Builder on your own computer. The glossary's rows follow it too. On your own computer the drawing's file moves when you Save. Save or discard your edits to the drawing first.

## Layouts

[Layouts](https://builder.jianzipufont.com/layouts) is where the parts are arranged. A **word type** is one kind of character (a standard note, a chord, a vertical word…): which parts it has, in which order, and how they're spaced. The canvas shows one example word; the panels around it edit it.

![The Layouts screen: word types and structure on the left, the standard word on the canvas with part boxes, area properties and tester below](https://builder.jianzipufont.com/help/layouts.jpg)
*The standard word type: its parts on the left, an example word with its part boxes in the middle.*

### The canvas

- Click a part to select it (Tab cycles through parts). Drag it, or nudge it with the arrow keys, to change its gap. Double-click a part to edit its glyph's outline; **Back** in the editor returns here, the word still on the canvas.
- Arrows show spacing rules: click one to edit it. Drag a part's ○ handle onto another part's edge to attach it there.
- **boxes** and **glyphs** switch the outlines on the canvas (the Tester always shows plain words); `b` toggles boxes, `⇧1` fits the word.
- On a phone: a swipe scrolls, even when it starts on the canvas; a tap selects a part or an arrow; press and hold a part (or a ○ handle): a ring fills around your finger, then the part lifts with a thicker outline and a shadow. Drag it; the rule's arrow and the line under the canvas show the gap, and letting go is one undo step.

### The panels

Panels can be docked left, right or below, folded and resized. A panel folded below becomes a tab at the foot of that strip (click it to open the panel again), and when every panel there is folded, the strip is just its tabs, right under the canvas. **More** → **Reset panel layouts** puts them back. Each panel's **?** shows the same text as below.

- **Word types**: Pick the word type to edit: a standard note, a vertical word, the two halves of a chord. Each shows how many positioning rules it makes; **skipped** lists shapes that get no rule. With **Advanced** on you can add, duplicate or delete word types.
- **Structure**: The parts of the word type, in order. Tick a part to include it in the example word and pick which glyph it shows. **anchor** marks the first part of the chain, which carries the word's position. With **Advanced** on you can add, remove, reorder and make parts optional or repeating.
- **Page center**: The point on the page that centring aims for, in font units. Every word type that is centred uses it.
- **Font budget**: How many positioning rules each word type makes, and an estimate of their size. The build stores each rule as its own small table, so size is far from a limit (a single lookup can hold 65,535). What to watch is **skipped**: word shapes that get no rule because a part has nothing placing it, so those words won't be laid out. The **rules · KB** pill in the header opens this panel; it shows **!** while anything is skipped.
- **Spacing**: How the selected part sits against the others, vertically or horizontally (the **Vertical** and **Horizontal** tabs). A rule reads as a sentence: "its top edge sits at the bottom of 七 + gap". Rows change the gap when certain glyphs are present; *otherwise* covers the rest. **+ new rule** picks the glyphs it applies to, and the canvas previews every combination. You can also drag the part on the canvas (on a phone, press and hold it first).
- **Centering**: Which parts the word is centred on, and where. When a word is centred on an axis, the whole word is shifted to the target, so a start height on that axis (marked * on the canvas) doesn't move it: change the gaps between parts instead, or the target here.
- **Area Properties**: An area is a set of glyphs that share a box size and can stand in for each other in a word (all the strings, all the hui numbers…). Here: the box size (type to preview, `Enter` applies, `Esc` cancels), the word types that use the area, and its glyphs (**Manage** to add or remove). **Delete area** works only on an empty area nothing uses. The **Chord divider** and **Vertical marker** areas also have **Width of |** (or **:**): how far the next part moves after the divider, and the divider's own width in the font; it sets the box width too. The dividers have no drawing: **+ Add glyphs** finds them by their symbol (`|`, `:`, or `::` for the marker of a 2 × 2 word, which takes no width).
- **Tester**: Words drawn by the live preview, unsaved changes included. Type your own, pick a **Sample set…** or **Random**. It works as the glyph editor's Tester: **Show cells** rules each word into cells of 1000 units, the room one character takes; the words sit side by side as in running text (hover one for what was typed); click a glyph to outline it and see its name and area, each with **Edit**: the outline, or the word on the canvas with that area open; double-click a glyph to edit its outline. **Build & test** opens the same words next to the built font Words are drawn at their true size, as the font draws them: a five-row vertical word reaches past the line instead of shrinking. While a redraw takes a moment, grey placeholders stand in for the words.

Structural edits (adding, removing or reordering parts, new word types, recognition rules) are behind the **Advanced** checkbox in the header, so they aren't changed by accident. It's off again after a reload.

On a phone, the canvas stays at the top and the panels are sections under it, in a fixed order: tapping a part opens its **Spacing** just below the canvas, and pressing and holding it drags it. In Spacing, drag a rule row by its grip to change the order, and press and hold a base in the *relative to* line to drag it to another place in the line. Reordering the parts in **Structure** and the **Advanced** edits need a computer.

## Build & test

[Build & test](https://builder.jianzipufont.com/test) makes the real font file and shows text in it.

- **Build font** builds from the saved files. Online, it builds from your draft as it is now, unsaved edits included. On your own computer, with unsaved changes the button reads **Save & build** and saves first. It takes about half a minute; the build log opens below.
- Each build is a separate file. **Download JianZiPu.ttf** saves it; earlier builds from this session stay in the list.
- **Font** is the font the page shows: the newest build, an earlier one, or any **.ttf file** you open (the released font, say). It's loaded into the page under its own name, so a JianZiPu installed on your computer never stands in for it.
- When the Builder has changes the released font doesn't have yet, a note at the top says so (**Builds include changes that aren't in the released font … yet**) and lists them. They go out with the next release; close the note to hide it until another change is queued. A font built here says "dev build, not a release" in its version.

![Build and test, Test the design view: each word drawn live above the same word in the built font](https://builder.jianzipufont.com/help/build-design.jpg)
***Test the design** with Compare both: the live drawing on top, the built font below. Under each word, what was typed and the glyphs it became.*

### Two views

- **Test the design**: One cell per word, to check your design without building. **Live preview** draws from the design and the spellings as they are now, unsaved changes and new glyphs included, with optional boxes; **Font** shows the built font; **Compare both** puts them one above the other. Click a glyph in a live word to outline it and see its name and area, each with **Edit**: its outline, or Layouts with that word and area; double-click it to edit its outline (Back returns here). **show cells** rules each word into cells of 1000 units, the room one character takes, the font's words too, so you can see how many cells a word takes. Words are drawn at their true size in both, so a five-row vertical word reaches past its cell as it would past a line of text; while a redraw takes a moment, grey placeholders stand in for the words. **+ Save as set** keeps the current words as a sample set.
- **Test the font file**: Running text in the font file, as a reader sees it. Switch **liga** (substitution) and **kern** (positioning) off to see the raw parts, try **vertical columns**, or **compare with a second font** side by side.

![Build and test, Test the font file view: the same words as running text in the built font](https://builder.jianzipufont.com/help/build-font.jpg)
***Test the font file**: the same words as running text in the built font.*

On a phone, the words come first and the box you type in sits under them, above the keyboard. The line at the top (**No build yet**, or when the last build was made) opens the build, font and view settings and the build log.

A character the font doesn't have is drawn by another font in red, so it can't pass for part of the font. In Test the design, **warning** under a word means some of its parts matched no word type; hover over it, tap it or tab to it for which glyph and why.

## Saving and undo

- Edits to the design and the spellings stay in the browser until you **Save** (`⌘S`). The header shows **unsaved** with a count; click it to see the list or **Discard all**.
- **Undo** **Redo** in the header (`⌘Z`, `⇧⌘Z`) undo and redo whole steps, such as one rule change or one paste. Hover them to see which step.
- Save waits while a spelling clashes, and says which ones; fix them in [Glyphs → List view](https://builder.jianzipufont.com/glyphs?view=typing&f=attention).
- Unsaved work survives a reload: the Builder offers to restore it.
- On a phone, the header is one row (the screen's name, its status, **Undo** **Redo** on Glyphs and Layouts, and **More**), the screens are tabs at the bottom, and **Save** sits in a bar above the tabs while something is unsaved.
- Online, your draft also saves itself 30 seconds after an edit, when you change screen, and when you leave the tab.
- On your own computer, Save writes `design.json` and `components.csv` in `builder/inputs/` (glyph files are saved from the editor). If a file changed on disk since you opened it, you choose: reload it, overwrite it, or export yours first. Then commit the files with git.
- On your own computer, **More** → **Export…** / **Import…** move the design (word types, areas, sample sets) as one JSON file; an import becomes unsaved changes you can look over first.

## Your draft (online)

Invited testers use the Builder online. You sign in with a link sent to your email (no password). Everything you change goes into your own **draft**: only you see it, and nothing you do changes the real font or anyone else's work.

- Your draft starts from the font as it is that day, and **Your changes** are what your draft does differently from that font. The **Your draft** pill in the header shows which font that is (“compared with the font of 21 Oct (3.200)”) and how much you've changed. **See my changes** lists the changes item by item.
- On that list, **Undo this change** puts one item back the way the font has it: a glyph, a glyph's spellings, an area or a word type. For a word type, **Show the spacing rules** lists each rule you changed, and each has its own Undo. Every undo is one step you can take back with **Undo**. To throw everything away at once, use **More** → **Discard my draft…**.
- To share your work, **More** → **Export my draft (.zip)…** and send the file. **Import a draft (.zip)…** opens one again.
- When the font changes after your draft started, a banner says what changed: “JianZiPu 3.300 is out: …” for a new release, or “The font was updated on 12 Nov: Chinese spellings for 79 glyphs” when it changed without a new number. Your draft doesn't have those changes until you bring them in: **Bring the updates into my draft…** (or **More** → **Bring the font's updates into my draft…**). Changes to things you didn't touch come in on their own; where you both changed the same thing you pick **Keep mine** or **Take the font's**. Your own changes stay, and from then on Your changes compares your draft with the font as it is now. **Not now** hides the banner until the font changes again; **Your draft** in the top bar (it says *font updated*) and the **More** menu still bring the updates in.
- **Feedback** in the header goes to the font's maintainer. Confusing, broken or lovely, it's all useful.

## Change Requests

When some of your changes are ready for the real font, send them as a **Change Request** (a CR). The font's maintainer looks at each change, keeps or skips it, and replies.

- On [Your changes](https://builder.jianzipufont.com/review?mine), choose **Send Change Request…**. Every change is ticked to start with; untick any you want to keep working on (**Select all** and **Clear all** above the list tick or untick them all at once). Each glyph you add to an area is a change of its own, apart from the area's box, so new glyphs in the same area can go in different requests; ticking a new glyph ticks its spellings and its place in an area with it. A change that needs a new glyph you already sent in another request (its spellings, its place in an area) can't be ticked: it says which request it waits for. Send it once that request is kept, or withdraw that request and send both together. Give it a title (it becomes its line in the release notes), say what you changed and why (for the reviewer only, never published), and how you'd like to be credited in the release notes: your name the way it should read, such as *Mei Chen* or *Mei Chen (Taipei Qin Society)*, or nothing for no credit.
- **Save as draft** keeps the request with your draft, ticks and notes included, so you can finish it later, on this computer or another. It shows on [Your Change Requests](https://builder.jianzipufont.com/requests) as **Draft · not sent**, with **Continue…** to pick it up again.
- Before it goes, the Builder saves your draft, checks the chosen spellings don't clash, and builds a font with just those changes.
- Once sent, those changes are **locked** in your draft: you can look at them and try words, but not edit or undo them. Everything else stays yours to change.
- [Your Change Requests](https://builder.jianzipufont.com/requests) shows each one's status, the maintainer's reply, and what you sent. You get an email when the status changes.
- Statuses: **Sent**, **In review**, **In a release candidate** (a test version of the next font), **Released**, **Declined**, **Withdrawn**. A request can be partly kept: "3 of 5 changes in v3.200".
- **Withdraw…** takes a request back, until the maintainer keeps one of its changes. Withdrawn and declined requests unlock their changes in your draft, and so does every change the maintainer skips, as soon as they save their decisions: fix it and send it in a new request.
- When your changes are released, they fold away on Your changes under **In the font now**, and the request moves to **Released** on Your Change Requests (a declined or withdrawn one goes to **Declined or withdrawn**). **Bring 3.300 into my draft…** (with the new number) compares your draft with the new release, and they drop out of Your changes. Released changes aren't locked: they're the font's now, and you can change them again like any other part.

## Reviewing Change Requests

Signed in as an admin, [Review](https://builder.jianzipufont.com/review) lists the Change Requests testers sent, newest first. An email with a link to each one arrives when it's sent. Review works on your own computer and, for admins only, on the online Builder too: decide there from anywhere, then make the release on your own computer. Online, Review's **Release** button is off, marked *Only on your own computer*: a release runs git and pushes to GitHub.

- Open a request to see its title, notes and how its author wants to be credited, then each change before and after: glyphs drawn over each other, spellings side by side, design changes with sample words and the JSON. **Keep** or **Skip** each one, or **Keep all**.
- **Changed in your Builder too** on a change means your Builder has changed the same thing since the request was sent (on main, or by a request you tried): it shows before, the request's version and yours side by side (for a word type, **Show JSON changes** compares yours with the request's), and **Conflicts** lists them. Keep or Skip as usual; when the release adds kept changes, you pick which version wins.
- **Try in Build & test**, beside Save decisions, brings the changes you're keeping into your Builder as unsaved changes (one undo step) and opens Build & test on the request's words: each new glyph's spelling and its glossary example. **Test the design** shows them without saving anything; on your own computer **Save & build** would write them to your files, and online they go into your own draft, which saves as you go. Undo takes them back out, then decide. A change your Builder already has is left alone; one your Builder has changed too (main, or another request you tried) comes in as the request has it, and the message says how many did.
- Write a reply if you like, then **Save decisions**. Leaving a request with Keep / Skip or a reply not saved asks first. Nothing goes into the font yet: the request becomes **In review** (or **Declined** if you skipped everything) and its author gets an email. The changes you skipped unlock in the tester's draft at once, so they can fix them and send them again; the kept ones stay locked until the release. Kept font changes (glyphs, spellings, the design) go into the next [release candidate](https://jianzipufont.com/help/#release). Kept glossary changes don't wait for one: Save decisions saves them into [the glossary](https://jianzipufont.com/help/#glossary-online) as a new version, and **Review and publish…** (Glyphs › Glossary) puts them on the font page when you choose. A request whose kept changes were all glossary ones is done at once: its status is **In the glossary**.
- **Feedback** (the second tab) is the font page's feedback, as an **Inbox** or a **Table** (View, at the start of the bar; it stays as you left it). The menus work in both: **Show** by status: tick any number of statuses in its menu, or pick **Open** (New, Read and Need info together, as it starts) or **All** at its top; each says how many it holds, **Kind**, **Glossary ID** (linked to a row of the glossary, or not), **From** (each person who wrote, by email or else the name they gave, with how many messages: pick one to see everything they sent) and **Find** (a message's short id like `#a1b2c3d4`, or its words). **Examples in** picks the font the examples are drawn in: Stable (the released font), a release candidate (each one built is listed, newest first) or the next release's (built from main). **Inbox**: messages on the left, newest first; opening one marks a New one Read and shows the whole message, who sent it, where on the page, a request's details and its pictures (open one full size). Under **Glossary**, choose the row it's about or became (a menu with a search box: its 中文, pinyin, spelling, id or section), with **On the font page** to see it there; write its **Example**, what to type to write it (`k3 勾三`, in ASCII, 中文 or both), drawn under the box; and **Comments** for the person, which go in the update email. Then set its status, a ticket link or your own note (only admins see it) and **Save**. A row gets its id when the glossary is saved, so one added since isn't listed yet. Working on a new character? Add its row in Glyphs › Glossary, with a `*` for its glyph until it's drawn, save, then choose it. A comment on a draft row of the page comes with that row chosen: Save keeps it. **WIP** is only a status: it says you've taken a request on. **Copy** copies a message's short id, for a note such as “dup of feedback #a1b2c3d4”. **Table**: the same messages, a row each. Its columns: ID (opens the message in the Inbox), Email of requestor, Feedback info (what they sent, a line each: Chinese (pinyin), photo, type such as Glossary row feedback or New request, the message, and where they saw it), then the ones you fill in: Glossary ID, Example (drawn under its box), Comments and Status. Date and Your note can be added, and each part of Feedback info can have a column of its own (Chinese, Pinyin, Photo, Type, Description, Source). The tick at the start of a row selects it for an email; the one in the heading selects every row shown, or none. **Columns** ticks which show and sets their order with the arrows, or drag a column's heading onto another; the browser remembers it. A cell saves when you leave it. **Email the 2 selected…** (with rows ticked in the Table) or **Email them an update…** (with one person chosen in From, nothing ticked) writes an email on those messages, oldest first: for each, what they sent, where it stands in plain words (*in progress*, *done*…), its example drawn in the font chosen, a link to its glossary row (on jianzipufont.com or, for a font still to be released, its `/vnext` page: **Glossary links go to** changes it) and your comments. Nothing is sent from here. **Copy email** puts the examples' pictures on the web (email apps don't load the font) and copies the email as you see it (paste it into a new message); **Copy HTML** copies its HTML code instead, for a tool that takes HTML; **Open your email app** starts a message to them with its subject: paste it in, read it over and send. An update is for one person: when the ticked rows are from several, the email warns you and is addressed to the first only. A message set to **In next release** (a status of its own, beside Done, for what the next release brings) is told so: its example is drawn in the next release's font, here and in the email, and its glossary link goes to `/vnext`. The email each message sends the admins opens it here. Messages linked to a coming character before (coming characters are retired) say so under Glossary: link them to the glossary row, and **Remove the old link**.
- **Current drafts** below the requests shows what each tester is working on now. Opening a draft or a **.zip** and choosing **Apply** brings changes in directly, as one undoable step of unsaved changes (online, into your own draft). A **Conflict** means you changed the same thing since the draft started: pick whose version to use.

## Making a release

On your own computer, [Release](https://builder.jianzipufont.com/release) (from Review, or **More** → **Make a release…**) turns kept changes into a new version of the font. It runs git for you, with your own GitHub sign-in.

1. **Start a release candidate** with the next version number, such as 3.200. The Builder makes the branch `release/3.200` from main. A release branch holds only font files; Builder code goes to main on its own branch.
2. **Add the changes you kept in Review**: every change you chose Keep for goes into the release. **Copy them in** copies them from the reviewed requests into the release's files, oldest first, as unsaved changes (nothing reaches git until you Save). Each request says **In this release**, *N to copy in*, or *N changed here since: pick*, for changes your Builder changed after the request was sent: for each, **Use the request's** or **Keep your Builder's**, then **Apply**; when you keep your Builder's for all of them, the button says **Done: keep your Builder's**. Once a request is in, what you change of it afterwards (a spelling added to its glyph) shows as *changed by you since* and stays as you saved it.
3. Check the result in Layouts and Build & test, adjust, then Save.
4. **Build candidate** runs the tests, builds the font, writes the version and the changelog entry (it starts with any code changes queued under *Unreleased* in `CHANGELOG.md`), and tags `v3.200-rc.1`. GitHub publishes it as a pre-release, and the requests' authors get an email. On the font page, the drafts whose glyphs are all in the candidate turn to **In release 3.200**, with a link to the test font. The candidate also gets a glossary page of its own, the font site with `?rc=3.200-rc.1` (the Release screen links it): the saved glossary drawn with the candidate's font, the rows whose glyphs are new in it marked **new**. The preview page, `jianzipufont.com/vnext`, draws with the newest candidate's font and its Download gives that font, until the release is published: send that to people who should try the candidate (for a candidate built before this, **Put 3.200-rc.1 there**). Open the pull request from there. If testers find a problem, fix it and build again (`rc.2`).
5. Merge the pull request on GitHub with **Create a merge commit** (not squash or rebase, which would leave the candidate's tag off main), then **Publish**: main is tagged `v3.200`, GitHub publishes the release with the font attached, jianzipufont.com serves the new font, and the requests become **Released**. The published glossary is written again for the new font, so rows that waited for its glyphs show now. In Review's **Feedback**, set the requests for the characters it brings to **Done**, and **Email them an update…** (From, then the button) to tell the people who asked.

Version numbers have a three-digit minor part (3.100, 3.200, 3.201), because the font stores the version as a number. Raise the first number only when existing documents would look different or break.

The full process, with testing a candidate and what to do when a step fails, is in `docs/maintainers/releasing.md` in the repository.

## Keyboard shortcuts

**Everywhere**

- `⌘S`: Save
- `⌘Z` / `⇧⌘Z`: Undo / redo (not while typing in a field)

**Glyphs → List view**

- `Enter` / `⇧Enter`: Keep the cell, move down / up
- `Tab`: Next cell; accepts a suggestion in an empty Latin Entry
- `Esc`: Put the old value back

**Layouts**

- `Tab` / `⇧Tab`: Next / previous part
- arrows (`⇧` × 10): Nudge the selected part's gap
- `b`: Show or hide boxes
- `⇧1`, `+`, `−`: Fit, zoom in, zoom out
- `⌫`: Delete the selected rule arrow

**Glyph editor**

- `⌘S`, `⌘Z`: Save the glyph, undo in the glyph
- `⌘C` `⌘X` `⌘V`: Copy, cut and paste the selected shapes
- `V` `P` `⇧P` `R` `O` `T` `H` `Z`: Select, Pen, Pencil, Rectangle, Ellipse, Text, Hand, Zoom
- `D` `G` `L`: Reference dot, compare glyph, last saved
- `⇧1` / `⇧0` / `⇧2`: Fit / 100% / fit the selection
- `⇧G`: Grid
- `⌥⌘O`: Outline lines
- drag just outside a box corner (`⇧` 15° steps): Turn the picked shapes, points or references

## When something looks wrong

- **A character shows in red**: The font doesn't have it yet: a new glyph or spelling isn't in a build. **Build font** again. The live previews (Try it, Check the glossary, and Live preview in Build & test) don't need a Build for a new glyph or spelling: they draw a new glyph in from its drawing and copy a new Chinese character from the base font. There, red means a character not even the base font has.
- **The live preview and the font differ**: The live preview includes unsaved changes; the font is only what was saved when it was built. Save and build.
- **warning under a word**: Some parts of the word matched no word type, so the font won't place them; hover over the warning, or tap it, for which glyph and why. A new glyph in no area: add it to one in Layouts › Area Properties (Glyphs › Unassigned lists them). Otherwise check the spelling, or the word type's parts in Layouts.
- **Save is waiting**: A spelling clashes with another glyph's or isn't valid. **Show them** lists the cells to fix.
- **A new glyph never appears in words**: It needs an area (**Unassigned** in Glyphs) and at least one spelling.
- **The build failed**: The first error is shown above the build log; the log has the rest. [Messages and errors](https://jianzipufont.com/help/#messages-build) lists the usual ones and their fixes.

## Messages and errors

What the Builder's messages say, word for word, and what to do about each. Words in *italics* stand for a name or number that changes.

### Signing in

- **“This email isn't on the pilot list”**: That address wasn't invited: the online Builder is for a few invited testers. If you were invited at another address, use that one; otherwise press **Ask for an invite**.
- **“This sign-in link has expired”**: A link works once, for an hour, in the browser you asked for it from. Press **Email me a new link** and open the new one in the same browser.
- **“We can't reach the sign-in service right now. Try again in a minute.”**: The sign-in service isn't answering. Check your connection and send the link again in a minute. “The sign-in service isn't answering. Try again in a minute.” is the same thing, seen from the server.
- **“For security purposes, you can only request this after *n* seconds.”**: Links were asked for too quickly (the sign-in service's own words; “Email rate limit exceeded” is another). Wait, then send again.
- **“You've been signed out. Your unsaved changes are kept in this browser.”**: The sign-in ran out. Press **Sign in again** and open the emailed link; your changes are still there afterwards. “Sign in first.” means the same.
- **“Sign-in is not set up on this server.”**: The server has no sign-in settings. Only whoever runs it can fix this (`SUPABASE_URL` and `SUPABASE_ANON_KEY`).

### Your draft (online)

- **“Your draft isn't saved. We can't reach the server.”**: You're offline, or the server can't be reached (the header says **Not saved · offline**). Your changes are kept in this browser and save by themselves when the connection is back; **Try again** retries now. Don't clear the browser's data or close a private window meanwhile.
- **“Your draft isn't saved. The server turned it down: …”**: The connection works, but the draft storage said no; the reason follows. Your changes are kept in this browser. Press **Try again**; if it fails again, **Export my draft** to keep a copy and **Send feedback** with the reason.
- **“The Builder is taking a break: we can't reach it right now. Your saved draft is safe.”**: The Builder's server didn't answer while loading; the reason is in brackets at the end. Press **Retry** in a minute.
- **“Your draft was saved by a newer version of the Builder than this page. Reload the page to get it.”**: You (or another tab) used a newer Builder since this page loaded. **Reload the page**.
- **“Your saved draft can't be opened: … It is still stored and nothing has been changed.”**: The stored draft is damaged; the reason follows. Retrying won't help, and nothing is lost yet: **Send feedback** so it can be recovered.
- **“Your draft was saved somewhere else”**: Another tab or computer saved (or discarded) your draft after you opened it here. Pick the version that stays; **Export this one first** keeps a copy of this tab's.
- **“Restored *n* changes from your last visit that hadn't reached your draft.”**: Edits from last time that hadn't been saved yet. **Save them** or **Discard them**. On your own computer it reads “Restored unsaved changes from your last session.”
- **“This Builder is read-only: your changes are kept in your own draft.”**: The page is an old copy of the Builder. Reload it.

### Saving

- **“Save is waiting”**: Some spellings would stop the font from building; the dialog lists them. **Show them** opens [Glyphs → List view](https://builder.jianzipufont.com/glyphs?view=typing&f=attention) at the cells to fix, or **Undo last change**. Your changes are kept meanwhile.
- **“design.json changed on disk” / “components.csv changed on disk”**: On your own computer: the file changed since you opened it (a git pull, another tab, an editor). **Export mine first**, then **Reload from disk**; or **Overwrite** if yours should win.
- **“Not saved: …”**: On your own computer: the server couldn't write a file; the reason follows (“Not saved: *name*.svg: …” for a glyph file). Your changes are still here. Fix the cause, then **Try again**. “Not saved: can't reach the web server” means the server stopped: start it again (below) and press **Try again**.
- **“Can't reach the web server. Run: cd builder && python3 -m jzpbuild.webserver”**: On your own computer: the Builder's server isn't running. Start it with that command and reload.
- **“This Builder only answers on localhost.”**: Open it at `http://127.0.0.1:5713`, or start the server with `--host` and the address you use.
- **“unknown endpoint *path*”**: The page and the server are different versions. Restart the server and reload.

### Spellings

- **“*k*” types 2 glyphs (*a, b*). A spelling can make only one glyph.**: A clash (under the cell: “already used by …”): two glyphs share a spelling, and Save waits until it's fixed. Give one of them another spelling. If one is the vertical form of the other, link them in **Vertical form** instead of repeating the spelling.
- **“start with a letter: a leading digit is read as a string or position number”**: A Latin Entry must start with a letter; digits at the start mean strings and hui.
- **“use only letters a–z, A–Z, digits, [ and ]”**: Latin entries take no accents or other symbols. A space separates two spellings, so it can't be inside one.
- **“alone it marks a position; it can't type a glyph”**: 点, 點, 徽, 。 and ， on their own are kept for position numbers. In the Save is waiting list: “*x*” alone marks a position; it can't type a glyph.
- **“Chinese characters and Chinese punctuation (【 】 《 》…) only”**: The 简体 and 繁體 columns take Chinese characters and Chinese punctuation, not Latin letters or digits. A space separates two spellings (`牽 牽甲`); with several, the message starts with the one that's wrong.
- **“… is read by the font itself (a position, a comma, the vertical colon or the chord bar), so a spelling can't hold it”**: 。 ， ： ｜ already mean something when typed (。 a position like 点, ， a separator, ： the start of vertical text, ｜ a chord's divider), so a glyph can't take them as a spelling.
- **“*name* doesn't exist” / “Vertical form *name* doesn't exist.”**: The Vertical form names a glyph with no drawing and no area. Make that glyph first, or fix the name.
- **“… isn't a glyph's spelling: check the spellings, or give the glyph name.”**: From **+ Add** in the Glossary view: part of what you typed doesn't become a glyph. Check that each glyph has that spelling, type it another way (in Latin: `:shaoxi`), or give the glyph's name (`lg_gou`).
- **“… isn't in the font yet (Build font once, or add the base font), so it can't be typed in Chinese here: type it in Latin (:shaoxi), or give the glyph name.”**: The characters aren't in the font this Builder types with yet. Type it in Latin or by the glyph's name, or **Build font** once and try again.
- **“*example* doesn't type *glyph* (…): an example has the row's glyph in it.”**: From an Example line: the example you typed doesn't contain the row's glyph (or a word's glyphs), so it isn't an example of that row. Put the glyph in (its spelling, typed as in the font).
- **“The ASCII example can't be made automatically, since *part* has no ASCII spelling yet: click it to type it yourself.” (or Chinese)**: A glyph in the example can be typed only one way so far, so the Builder couldn't write the other line, which stays as it was. Click that line and type it yourself, or give the glyph a spelling in that language. An example can hold several words, separated by a space (`名九勾三 推出`): the space stays as it is in both lines.
- **“*lun* without the colon types *lg_lun*; its vertical form, *md_lun*, needs the colon, so the page keeps *:lun*.” (or “… isn't set vertically, so the page keeps …”)**: You edited a row in the Glossary view and left the colon out, but the font needs it for what that row shows: `lun` on its own is the right hand's 轮, and only `:lun` gives the vertical 轮. The row keeps the colon on the page. A glyph that only a vertical word can hold (打圆, 滚, 上…) needs none, and shows without it.
- **“*中文 line* and *ASCII line* type different glyphs: click a line to fix it.”**: A row's example, in the Glossary view: its two lines don't type the same glyphs, so someone copying one from the page gets something else. The Builder checks every example this way as it draws them. Usually a number: after a finger, two Chinese numerals, or a numeral and 半, read as a decimal position (名十二 is 名 and 10.2, 名九半 is 名 and 9.5), so write 名十二徽 or 名九，半轮; the Builder adds the 徽 or the comma itself when it makes the Chinese line. Click the line that's wrong and type it again.
- **“Delete or move its subtitles first.”**: A section title is deleted only once it holds no subtitle: delete each of them first.
- **“It has *n* rows: move or remove them first.”**: A subtitle is deleted only once it's empty, so no row is lost by accident: drag its rows to another subtitle, or remove them.
- **“*where* points to the footnote [^2], which the glossary's footnotes don't have: add a line [^2]: … to the foot of the page in Glyphs > Glossary.”**: From **Check the glossary…** and **Publish glossary**: a description or a definition has `[^2]`, but Foot of the page, at the end of Glyphs → Glossary, has no line starting `[^2]:`, so the page shows `[^2]` as typed. Add the footnote, or fix the label. In the Glossary view it reads “*where* points to [^2], which isn't a footnote here: the page shows it as typed. Add a line [^2]: … to the foot of the page.”
- **“*title* isn't under a section title, so the page doesn't show it: put it under one in Glyphs > Glossary.”**: From **Check the glossary…**: a subtitle no section title holds (one whose section title was skipped in Review, say). The Glossary view lists it under *Not under a section title*; pick one there.
- **“*name* is in *section* already.”**: A section has one row per glyph or word. Move the row that's there, or pick another section.
- **“*name* isn't in the glossary, so the glossary check reports it.”**: From List view's Glossary column: the glyph has spellings and no section shows it. Pick a section and **Add**, or a hidden one to leave it off the page on purpose; or drag it from **Not in the glossary** at the top of the Glossary view.
- **“The glossary can't be made, so a release would stop here.”**: From **Check the glossary…**: the glossary and the spellings disagree, and the message after it says how. Usually a glyph in a section has no ASCII or Chinese spelling for its example; fix the spelling or the row in the Glossary view, then **Check again**.
- **“waits for *glyph*” / “*N* rows wait for the font.”**: In the Glossary view, Review and publish and Check the glossary: the row names a glyph this font hasn't got. Usually its glyph waits for the next release: the font page shows the row as a draft, with a picture, until then, and types it by itself afterwards. If the glyph was renamed or deleted instead, edit the row or remove it.
- **“In *subtitle* (*id*), row *2*, *name*: its definition is *2100* characters, and the most is 2000: shorten it. Fix it in Glyphs > Glossary.”**: From **Review and publish…** or **Check the glossary…**: one row can't be written for the page, and the message says which subtitle and row. A definition holds up to 2000 characters (the Glossary view marks a longer one under its box; the page shows a definition taller than 3 lines folded, with More), an example up to 200, and a word up to 12 glyphs. Fix that row, Save, and publish again. Nothing was published.
- **“The glossary was saved somewhere else since you opened it.”**: Another admin, or another tab, saved the glossary after you opened it. Choose **Load that version** (your glossary changes here go) or **Keep this one** (yours is saved on top). The other one stays in **History…** either way.
- **“The glossary table is missing: run supabase/010_glossary.sql in the Supabase SQL editor.”**: The glossary is kept in Supabase, and this project hasn't got its table or its bucket yet. Run that file once (`docs/maintainers/setup.md`), then Save again. Until then the Glossary view shows the repository's copy.
- **“Tagged *v3.400-rc.1*, but its pages weren't put up: …”**: From **Build candidate**: the candidate is built and tagged, but its font on the preview page (`/vnext`) or its glossary page (`?rc=3.400-rc.1`) couldn't be stored. Check you're signed in as an admin and that `supabase/010_glossary.sql` has been run, then press **Put 3.400-rc.1 there** on the Release screen, or build the next candidate, which puts its own pages up.
- **“*3.400-rc.1* wasn't put on the preview page: …”**: From **Put … there** on the Release screen. Check you're signed in as an admin and on the release branch (its `site/JianZiPu.ttf` is the candidate's font).
- **“joins *a* + *b*: typing *ab* gives this glyph instead of …”**: A warning: the spelling is two other spellings run together, so typing it no longer gives those two. Save still works; change it unless that's what you want.
- **Typing “*x*” gives *a + b*, not *glyph*.**: Typed alone, the spelling makes something else, because a longer or earlier spelling catches it. Change this spelling or the one that catches it. Save still works. With several, the banner counts them (“*N* spellings type something else”); its **Show** lists them in List view under Needs attention.
- **“not in the font yet. It arrives with the next Build.”**: The spelling uses a Chinese character the font doesn't have yet, and this Builder has no base font (`src_font/TW-Kai-98.ttf`) to copy it from: a Build adds it once the base font is there. Where the base font is (online, and on your own computer once you've copied it in), previews copy new characters in themselves, like new glyphs.
- **“the base font (TW-Kai) doesn't have this character, so the font can't type it.”**: The base font has no such character, so no Build can add it either. Use another spelling, or ask for the character to be drawn as a glyph of its own.
- **“*name* has no drawing yet, so it can't be previewed. Draw it in the glyph editor.”**: The glyph has spellings but no drawing, so there's nothing to type it into. Draw it, or **Replace…** it with a file; once it has a drawing, Try it and Check the glossary use it without a Build.
- **“Build the font once to preview spellings.”**: Try it needs one build first: **Build font**.
- **“Can't read *file*: no glyph_name column”**: A spellings CSV needs a header row that includes `glyph_name`. **Export spellings (CSV)** gives a file of the right shape to start from.

### The glyph editor

- **“Saved inputs/svg/*name*.svg · Layouts and the Tester use it now; the font needs a Build.” / “Saved *name* to your draft · …”**: The glyph is saved (to the file on your own computer, to your draft online). The font shows it after the next **Build font**.
- **“*name* is in your draft, not saved yet: …”**: Online: the outline is in your draft, but the draft itself didn't save; the reason follows (spelling problems to fix first, offline, or the server turned it down). It's kept in this browser, and the banner at the top says what to do.
- **“*name*.svg already exists on disk.” / “*name* already exists.”**: A new glyph's name is taken. Open that glyph instead, or pick another name.
- **“*name*.svg changed on disk”**: Someone, or another tab, wrote the file since you opened it. **Compare** shows the disk version as a dashed outline; then **Load disk version** or **Overwrite with mine**.
- **“the glyph is empty” / “Empty: nothing to save yet”**: There is nothing to save: draw or import something first.
- **“Sticks out of the box”**: Part of the drawing is outside the glyph's box, and Layouts places glyphs by their box. **Fit to box** or **Center** in the Selection panel, or change the area's box size in Layouts → Area Properties.
- **“*n* open lines: outlined on save”**: Pen or Pencil lines that aren't filled shapes yet. **Outline now**, or let Save do it.
- **“*n* specks under 6 units”**: Tiny bits, usually left by tracing. **Remove them**.
- **“the SVG needs a viewBox (or width and height)”**: The SVG file has no size. Export it again from the drawing program with a size or artboard.
- **“Unable to convert to picosvg: BadElement: …”**: The SVG holds something that isn't a shape, most often text. Convert text to outlines (paths) in the drawing program and import again.
- **“syntax error: line *n*, column *n*”**: The file isn't a valid SVG. Export it again from the drawing program.
- **“glyph names use letters, digits, '_', '-' and '.', e.g. md_9 or lg_gou”**: Rename the glyph with only those characters (the new-glyph dialog says “Letters, digits, _ - and. only.”).
- **“TW-Kai has no *字*. A simplified character may be there in its traditional form.”**: The Text tool's font hasn't got that character, so it's left out. TW-Kai is a traditional font: type the traditional form (这 → 這), or draw the character another way.
- **“The base font isn't here: copy TW-Kai-98.ttf into builder/src_font/.”**: On your own computer, the Text tool reads the base font, which isn't in the repository. Copy `TW-Kai-98.ttf` into `builder/src_font/` (the font build needs it there too) and type again.
- **“Can't trace *file*: it isn't an image this browser can read. Try a PNG or JPEG.”**: The file isn't an image, or is a kind the browser can't open (HEIC, TIFF, PDF…). Save it as PNG or JPEG and open that. “trace failed: …” means the image opened but couldn't be traced: try another image or a different Threshold.

### Layouts and areas

- **“Not placed: *part* has no vertical rule in this shape”**: Nothing tells the part where to sit in this word, so it's drawn at 0 in a red dashed box. Select it and add a rule in Spacing. If it already has one, look at the rule's rows: when none matches the glyphs in this word and there's no “otherwise” row, the rule doesn't apply. Add an otherwise row, or one for these glyphs.
- **“*n* skipped” / “Why *n* shapes are skipped”**: Some combinations of parts get no positioning rule, so the font won't place those words. The list gives the reason for each; usually “no rule row for … and no "otherwise"”: add an otherwise row to that rule.
- **“no unconditional last entry; words whose glyphs match no entry are not positioned”**: In Font budget: a spacing rule has only rows for particular glyphs. Add an otherwise row.
- **“Can't attach *A* to *B*: *B* is already placed relative to *A*”**: That would go round in a circle. Attach the other way round, or remove the existing rule first.
- **“Can't delete *area*”**: Only an empty area that no word type uses can be deleted. The banner lists what's left: remove its glyphs, and take it out of those word types in Structure (Advanced).
- **“The font can't be built from this design: …”**: The design names something that isn't there any more, such as “standard/hui: unknown area 'x'”, usually after an edit, an import or a merge renamed or removed an area or a part. The banner's **Undo** button takes back the last change; or fix the named word type in Layouts with **Advanced** on.
- **“Couldn't check the design: …”**: The server didn't answer the check run after each edit. **Check again**; if the server stopped, start it again.
- **“"*x*" is already a word type.” / “"*x*" can't be an id: use letters, digits and _ only, starting with a letter.”**: When adding or duplicating a word type: the question asks again with the reason. Type another id, or Cancel.

### Build & test

- **“ValidationError: input validation failed”**: The lines under it name the problem; usually a spelling claimed by two glyphs (“latin spelling 'k' is claimed by multiple glyphs”). Fix it in [Glyphs → List view](https://builder.jianzipufont.com/glyphs?view=typing&f=attention) and build again.
- **“FeatureLibError: The following glyph names are referenced but are missing from the glyph set”**: A spelling names a glyph that has no drawing, or a vertical form is missing. Draw or import that glyph, or remove its spellings.
- **“FileNotFoundError: … src_font/TW-Kai-98.ttf”**: The base font is missing. On your own computer, copy `TW-Kai-98.ttf` into `builder/src_font/` (it isn't in git). Online, the server couldn't fetch it: send **Feedback**.
- **“a build is already running” / “Another font is being built right now; try again in a minute.” / “You just built a font; try again in *n* seconds.”**: Builds run one at a time, with a short pause between yours online. Wait, then **Build font** again.
- **“no build *id* (builds live only while this server runs)” / “could not load build …”**: Builds are kept only until the server restarts. Build again.
- **“too many words (*n*); at most 2000 at a time”**: Test fewer words at once.
- **“Something went wrong on the server. Try again, or send feedback.”**: An error the server didn't expect. Try again; if it happens again, send **Feedback** saying what you did just before.

### Drafts, review and import

- **“*file* isn't a Builder draft: it has no manifest.json.”**: The .zip wasn't made by **Export my draft**. A design file goes in through **More** → **Import…** instead.
- **“This draft was made with a newer Builder. Update this Builder first.”**: On your own computer: pull the latest code, rebuild the app (`npm run build` in `app/`) and restart the server.
- **“That file is not a .zip.” / “… in the zip is not valid JSON.” / “The draft has no usable design.json.” / “The draft lists … but has no file for it.”**: The file is damaged or was changed by hand. Ask for a fresh export.
- **“Pick *n* conflicts first”**: Apply waits until every **Conflict** has a side picked.
- **“This isn't a Builder design file (needs version 2, layouts[] and areas{}).”**: **Import…** takes a design.json exported by the Builder.
- **“Couldn't reach the form service. Check your connection and try again.” / “Not sent: …”**: **Feedback** or **Ask for an invite** didn't go. Check your connection (an ad blocker can stop it too) and send again.
- **“Supabase has no feedback table yet: run supabase/006_feedback.sql.”**: Review's **Feedback** reads the font page's messages from Supabase, and that table isn't there yet. Run `supabase/006_feedback.sql` (then 007, 008 and 009) in the SQL editor of the Supabase project.
- **“Glossary ID, Example and Comments need three new columns in Supabase: run supabase/012_feedback_table.sql in its SQL editor, then reload.”**: Review › Feedback's glossary row, example and comments are kept in columns the feedback table gets from `supabase/012_feedback_table.sql`. Run it in the SQL editor of the Supabase project (it also moves any link already made to a glossary row into the new column), then reload. Until then the rest of Feedback works as before.
- **“Supabase's feedback table has no glossary ID, example or comments yet: run supabase/012_feedback_table.sql.”**: Saving a glossary row, example or comments before that file was run. Run it as above, then save again.
- **“Supabase doesn't know the status In next release yet: run supabase/013_feedback_next.sql.”**: The status In next release came after the feedback table was made. Run `supabase/013_feedback_next.sql` in the Supabase project's SQL editor, then set it again.
- **“The glossary bucket doesn't take pictures yet: run supabase/013_feedback_next.sql, then copy again.”**: Copy email and Copy HTML put each example's picture in the public `glossary` bucket (email apps don't load the font, and Gmail and Outlook don't show pictures written into the email itself), which took only the glossary's files before. The same file lets it take pictures: run it, then copy again.
- **“140 glossary rows have no id yet, so Glossary ID can't list them: a row gets its id when the glossary is saved.”**: Review › Feedback links a message to a glossary row by the row's id, and a row gets one the first time the glossary is saved with it. **Give every row an id** beside the message saves the glossary with each row that has none given one (the rows that have one keep it) (online: a new version, noted “Gave every row its id” in History); nothing else changes. With other changes unsaved it waits: save or undo them first.
- **“Couldn't draw the example word for *glyph*, so nothing was published. Check that it types in Build & test, then try again.”**: From **Publish draft to glossary**: the glyph's glossary row has an example, and the page shows that whole word as the drawing, but the Builder couldn't lay it out (the server didn't answer, or the example doesn't type). Type the example in Build & test's **Test the design**; fix it in Glyphs › Glossary if it doesn't type, then publish again.
- **“Your Keep / Skip choices on “*title*” aren't saved on the request yet.”**: You chose Keep or Skip (or wrote a reply) on a Change Request and then went to leave it. **Save decisions and leave** saves them as **Save decisions** would; **Leave without saving** drops them, and the request opens with its saved decisions next time.
- **“Nothing to try: your Builder already has these changes.”**: **Try in Build & test** found nothing to bring in: every change you're keeping in this request is in your Builder already (it's in the font, or you tried the request before and haven't undone it). Undo the earlier try, or just test it in Build & test as it is.

### On a phone

- **“*The glyph editor* needs a computer. It's made for a mouse and a big screen. Open this page on a computer, or open it here anyway.”**: The same note stands in for Review, making a release, and importing and exporting the design. Press **Copy link** and open the link on a computer, or **Open anyway** to use the tool on the phone until you reload the page.

---

This is the help page of the JZP Font Builder (https://builder.jianzipufont.com) as plain text. The same page with screenshots: https://jianzipufont.com/help/. The JianZiPu font itself, with its typing guide: https://jianzipufont.com/.
