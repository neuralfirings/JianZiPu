<script lang="ts">
  // How to use the Builder: one page, a contents list on the left (scroll-spied), a section per
  // screen. Sections and their order come from lib/help.ts; help.test.ts checks the links.
  import { onMount } from 'svelte';
  import * as I from '$lib/icons';
  import { hosted } from '$lib/hosted.svelte';
  import { PHONE_MEDIA } from '$lib/phone.svelte';
  import { HELP_SECTIONS, LAYOUTS_HELP, EDITOR_HELP, helpAnchor, type PanelHelp } from '$lib/help';

  // everyone: the copy for the public help (scripts/help-export.mjs), with both the online and the
  // own-computer wording; in the app only the one that applies shows.
  let { everyone = false }: { everyone?: boolean } = $props();
  let online = $derived(everyone || hosted.isHosted);
  let local = $derived(everyone || !hosted.isHosted);
  let scroller: HTMLElement;
  let current = $state(HELP_SECTIONS[0].id);
  // a phone: the contents are one sticky line naming the section you're in; it opens the list
  let contentsOpen = $state(false);
  let currentTitle = $derived(HELP_SECTIONS.find((s) => s.id === current)?.title ?? '');

  onMount(() => {
    const narrow = window.matchMedia?.(PHONE_MEDIA).matches ?? false;
    const seen = new Map<string, boolean>();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) seen.set(e.target.id, e.isIntersecting);
      const first = HELP_SECTIONS.find((s) => seen.get(s.id));
      if (first) current = first.id;
    }, { root: scroller, rootMargin: `${narrow ? '-60px' : '0px'} 0px -70% 0px` });   // a phone: below the contents line
    for (const s of HELP_SECTIONS) { const el = document.getElementById(s.id); if (el) io.observe(el); }
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    return () => io.disconnect();
  });
</script>

{#snippet panelList(h: PanelHelp<string>)}
  <dl class="panels">
    {#each Object.entries(h.topics) as [id, t] (id)}
      <dt id={helpAnchor(h.section, id)}>{t.title}</dt><dd>{@html t.html}</dd>
    {/each}
  </dl>
{/snippet}

<div class="page" bind:this={scroller}>
  <details class="otp" bind:open={contentsOpen}>
    <summary><span class="otp-label">Contents</span>{#if !everyone}<span class="otp-now">{currentTitle}</span>{/if}<span class="otp-chev"><I.Dropdown /></span></summary>
    <nav aria-label="Contents">
      {#each HELP_SECTIONS as s}
        <a href="#{s.id}" aria-current={current === s.id ? 'true' : undefined} onclick={() => (contentsOpen = false)}>{s.title}</a>
      {/each}
    </nav>
  </details>
  <div class="layout">
    <nav class="toc" aria-label="Contents">
      <p class="toc-title">Contents</p>
      {#each HELP_SECTIONS as s}
        <a href="#{s.id}" aria-current={current === s.id ? 'true' : undefined}>{s.title}</a>
      {/each}
    </nav>

    <article>
      <h1>How to use the Builder</h1>
      <p class="lede">The JZP Font Builder is where the JianZiPu font is made: the drawings of its parts, how each part is typed, and how the parts sit together in a 减字 character. This page walks through each screen in the order you'd usually use them.</p>
      <p class="muted">Changing the Builder itself? The <a href="/help/design.html">design guide</a> says how it looks and behaves, on a computer and on a phone.</p>

      <!-- ─────────────────────────────────────────────── -->
      <section id="start">
        <h2>Getting started</h2>
        <p>A JianZiPu character is built from parts, much as an English word is built from letters. You type a short code such as <code>s7k5</code>, and the font swaps each piece for a drawn part (名, 七, 勾, 五) and stacks them into one character. The Builder has a screen for each of those steps:</p>
        <dl class="steps">
          <dt><a href="/glyphs">Glyphs</a></dt><dd>The drawn parts. Each one belongs to an area (finger, hui, string…), and each has spellings: what you type to get it.</dd>
          <dt><a href="/layouts">Layouts</a></dt><dd>How the parts of each kind of character sit together: which parts it has, the gaps between them, and how it's centred.</dd>
          <dt><a href="/test">Build & test</a></dt><dd>Build the real font file and type in it.</dd>
        </dl>
        <p>A usual round: change a glyph or a rule, watch it in the live preview, <strong>Save</strong>, then <strong>Build font</strong> and check the result in real text.</p>
        <div class="banner info"><span class="ic"><I.Info /></span><div>
          {#if everyone}
            The Builder runs in two ways. <strong>Online</strong>, for invited testers, everything you do goes into <a href="#draft">your own draft</a>; the real font doesn't change until your draft is reviewed. <strong>On your own computer</strong> (the <span class="chip dashed">Local files</span> chip in the header), Save writes the files in <code>builder/inputs/</code>, which you then commit.
          {:else if hosted.isHosted}
            You're using the online Builder. Everything you do goes into <a href="#draft">your own draft</a>; the real font doesn't change until your draft is reviewed.
          {:else}
            You're using the Builder on your own computer (the <span class="chip dashed">Local files</span> chip in the header). Save writes the files in <code>builder/inputs/</code>, which you then commit.
          {/if}
        </div></div>
        <h3 id="phone">On a phone</h3>
        <p>The Builder is made for a computer, but it opens on a phone too. Controls are larger there, the screens are tabs along the bottom, and tapping a button that shows only an icon also shows its name for a moment. Drawing glyphs, Review (apart from your own changes), making a release and importing or exporting the design need a mouse and a big screen, so on a phone they say so first: <strong>Copy link</strong> copies the page's address to open on a computer, and <strong>Open anyway</strong> opens the tool on the phone until you reload the page.</p>
      </section>

      <!-- ─────────────────────────────────────────────── -->
      <section id="typing">
        <h2>How words are typed</h2>
        <p>Every box where you type words in the Builder, and the font itself, read the same codes. A word is its parts in order, with no spaces; a space starts the next word.</p>
        <table class="ref">
          <thead><tr><th>Type</th><th>You get</th></tr></thead>
          <tbody>
            <tr><td><code>s7k5</code></td><td>名 (finger) + 七 (hui) + 勾 (right hand) + 五 (string). Typed in Chinese, <code>名七勾五</code> gives the same character.</td></tr>
            <tr><td><code>0k3</code></td><td>散 (open string) + 勾 + string 3.</td></tr>
            <tr><td><code>s7,5</code></td><td>A comma separates hui and string when there's no right-hand technique.</td></tr>
            <tr><td><code>U43</code> <code>U432</code></td><td>Up to three strings after a right-hand stroke, stacked top to bottom: 历四三 or 历四三二 (<code>k432</code> works for 勾 too).</td></tr>
            <tr><td><code>s7.6k5</code></td><td>A dot makes a position decimal (七徽六 or 七点六). <code>13+</code> is 徽外.</td></tr>
            <tr><td><code>s7&gt;\k5</code></td><td>Modifiers: <code>&gt;</code> 急, <code>/</code> 绰, <code>\</code> 注.</td></tr>
            <tr><td><code>fys9k5</code></td><td><code>fy</code> (or <code>fanyin</code>) adds 泛音.</td></tr>
            <tr><td><code>:fenkai</code> <code>:shang79</code></td><td>A colon starts a vertical word: one to five rows, each a character or a finger + hui (five rows are taller than a line: give the text more line height). A glyph's vertical form is used after the colon. New in 3.300: a word with a part only a vertical word can hold (上, 下, 分开…) gets its colon without one: <code>shang79</code> is <code>:shang79</code>. Type the colon for a word that would otherwise be read as a standard note: <code>:lun3</code>, <code>:v8</code>.</td></tr>
            <tr><td><code>::cong[zaizuo</code></td><td>Two colons start a 2 × 2 word: the first two characters make the left column, top then bottom, the next two the right column. Two or three characters work too.</td></tr>
            <tr><td><code>:cong,zai</code></td><td>Between characters a comma just separates them: <code>:cong,zai</code> is the same as <code>:congzai</code>. After a number it still splits it: <code>:1,3</code> is one then three, <code>:13</code> thirteen.</td></tr>
            <tr><td><code>C03|s6,5</code></td><td>Chords: <code>C</code> 撮 (also <code>DC</code>, <code>FC</code>), the left note, <code>|</code>, the right note. <code>TT</code> 双弹 and <code>BL</code> 拨剌 work the same way.</td></tr>
            <tr><td><code>#</code> <code>+</code></td><td>A word typed in ASCII takes its own width. A word typed in Chinese has none: it needs a space or <code>+</code> after it, or <code>#</code> before it. <code>+</code> is an advance that is not a space, for lyrics in a music program; <code>#</code> on its own is an empty cell.</td></tr>
          </tbody>
        </table>
        <p>The exact keys for each part are its spellings, listed and edited in <a href="/glyphs?view=typing">Glyphs → List view</a>. The <strong>Sample set…</strong> menus in Layouts and Build & test hold ready-made word lists (basic words, decimals, modifiers, chords, vertical words, Chinese input, edge cases).</p>
      </section>

      <!-- ─────────────────────────────────────────────── -->
      <section id="glyphs">
        <h2>Glyphs</h2>
        <p><a href="/glyphs">Glyphs</a> lists every drawn part. The sidebar groups them by <strong>area</strong> (all glyphs in an area share a box size and can stand in for each other in a word); <strong>Unassigned</strong> holds drawings that aren't in an area yet, so the font can't place them.</p>
        <figure><a href="/help/glyphs.jpg" target="_blank"><img src="/help/glyphs.jpg" alt="The Glyphs screen: areas in the sidebar, the Right hand area as tiles, and the inspector for 勾 below" width="1280" height="800" loading="lazy" /></a><figcaption>The Right hand area as tiles, with 勾 (<code>lg_gou</code>) selected: its areas, file and spellings below, and Try it on the right.</figcaption></figure>
        <h3>Finding and adding</h3>
        <ul>
          <li><strong>Search</strong> finds a glyph by spelling, character, pinyin, name or decimal: <code>k</code>, <code>勾</code>, <code>gou</code>, <code>lg_gou</code> and <code>7.6</code> all work.</li>
          <li><strong>+ New glyph</strong> opens a new drawing: give it a name (such as <code>md_9</code>), pick its area, and start blank, from an SVG file, or from an image to trace. <strong>Several SVG files</strong> adds many at once: drop the files on the dialog (or choose them), and each becomes a glyph named after its file, in the area you picked. Each file is checked the way the build reads it, and the list says which to fix (a name already taken, a file with nothing to draw) before <strong>Add</strong>. It's one step Undo takes back; the files are written when you Save (online, into your draft).</li>
          <li>With an area picked, <strong>+ Add glyphs</strong> puts existing drawings into it. One glyph can be in several areas.</li>
          <li>Click a tile to select it; double-click it (or press Enter, or its <strong>Edit</strong> pill) to open the <a href="#editor">glyph editor</a>.</li>
        </ul>
        <p>On a phone, two menus above the tiles pick the area and a spelling filter, and tapping a tile opens the glyph's card over the tiles: its areas, its spellings to edit, and Try it. <strong>All glyphs</strong> goes back. Drawing needs a computer, and so do <strong>+ New glyph</strong>, the reference weight and the CSV import and export.</p>
        <p>Below the tiles, the inspector shows the selected glyph: its areas, its file, buttons for <strong>Edit outline</strong>, <strong>Replace…</strong> and <strong>Trace…</strong>, its spellings (Latin Entry and its Alt, 简体, 繁體, Vertical form, PinYin, editable here in every view, List view and Glossary included), where the glossary shows it (click a line to see it there; the Glossary tab changes it), and <strong>Try it</strong>, which types each spelling and any word you enter through the unsaved spellings, live. Hover a spelling's tile to see what it types: a glyph only a vertical word can hold (尚, 上…) types with a colon in front, <code>tang</code> giving <code>:尚</code>, since the font adds the colon itself.</p>
        <p>On a computer, drag the sidebar's right edge or the glyph panel's top edge to resize them (or focus the edge and use the arrow keys; Home puts it back). <I.Prev class="inl" aria-label="Fold the sidebar away" /> on the sidebar's edge folds it away; <I.Next class="inl" aria-label="Show the sidebar" /> on the thin strip left behind brings it back. The glyph panel opens when you click a glyph's drawing: a tile, or the drawing at the start of a List view row (selecting a row to edit its spellings leaves it as it is). <I.Close class="inl" aria-label="Close" /> closes it. The Builder remembers the sizes in this browser.</p>

        <h3>Typing: spellings</h3>
        <p>The <strong>Tiles | List view | Glossary</strong> switch: List view turns the screen into a table of every glyph's spellings. Each column is one way to type the glyph:</p>
        <figure><a href="/help/typing.jpg" target="_blank"><img src="/help/typing.jpg" alt="The List view for the Left hand area: glyph names with their Latin entries, 简体 characters and pinyin" width="1280" height="800" loading="lazy" /></a><figcaption>List view, showing the Left hand area: <code>s</code> types 名, <code>d</code> types 中.</figcaption></figure>
        <table class="ref">
          <tbody>
            <tr><th>Latin Entry</th><td>What you type on an English keyboard: a one-letter shortcut (<code>k</code>) or the pinyin (<code>lun</code>). On an empty cell, Tab accepts the faint, slanted suggestion made from the pinyin; until you take it, it isn't a spelling and typing it gives separate letters.</td></tr>
            <tr><th>Latin Entry (Alt)</th><td>A second way to type it (<code>bl</code>, <code>fy</code>). Both Latin columns take letters, digits, <code>[</code> and <code>]</code>, not starting with a digit. A glyph spelled <code>[</code> also answers to 【 typed in Chinese (and <code>]</code> to 】), unless another glyph's Chinese spelling claims 【 itself.</td></tr>
            <tr><th>Number/Symbol</th><td>Digits and symbols typed the same in any input mode (<code>7</code>, <code>13+</code>, <code>/</code>). Shown, not edited here.</td></tr>
            <tr><th>简体 / 繁體</th><td>The characters as typed with a Chinese input method. 繁體 only when it differs from 简体. Chinese punctuation such as 【 】 or 《 》 can be a spelling too, except the marks the font reads itself: 。 ， ： ｜ (and 点 徽 alone).</td></tr>
            <tr><th>Vertical form</th><td>The glyph the font swaps in after a colon (the centred version).</td></tr>
            <tr><th>PinYin</th><td>For search and labels only; never typed.</td></tr>
            <tr><th>Glossary</th><td>Read-only: where the glossary on jianzipufont.com shows the glyph, a section at a time: <em>1c: own row</em>, or <em>3e: in 少息, 大息</em> when it's part of words. Click it to go to that row in the Glossary view. <span class="pill draft"><I.Warn size={14} />not in the glossary</span> marks a glyph with spellings that no section shows; click it to add it to one. The search box above the list finds glyphs by this column too: a section (<code>1c</code>, or its title), a word (<code>少息</code>), or <code>not in the glossary</code>.</td></tr>
          </tbody>
        </table>
        <ul>
          <li>Enter keeps a cell and moves down (⇧Enter moves up), Tab moves right, Esc puts the old value back.</li>
          <li>Paste a range copied from a spreadsheet to fill down and across in one step.</li>
          <li><I.More class="inl" aria-label="More" /> → <strong>Import spellings (CSV)…</strong> and <strong>Export spellings (CSV)</strong> move the whole table in and out. Before an import, the dialog counts what it would change; <strong>Show changes</strong> lists it, row by row: each changed field with its old value struck out and the new one after it (or <em>emptied</em>, when the file's cell is empty and you replace), the new rows, and the glyphs not in the file, which an import never removes. The list follows the option you pick (replace, or only fill empty fields), and Import does exactly that. An import only changes the screen until you Save.</li>
          <li>A cell can hold several spellings, separated by spaces: <code>gou ggou</code> in Latin Entry (Alt), <code>牽 牽甲</code> in 繁體. Each one types the glyph. The first is the main one: the glyph's tile shows it, the glossary's examples start with it, and the font page's Write it in 简体 / 繁體 / ASCII buttons write it. With several, the line under the cell names the one it's about (<em>ggou: already used by …</em>).</li>
          <li>Each spelling is checked as you type. Two glyphs can't share a spelling (except a glyph and its own vertical form): a <span class="pill danger"><I.Problem size={14} />clash</span> holds Save until it's fixed. A spelling that types something else gets a warning, but Save still works.</li>
          <li>The <strong>Typing</strong> filters in the sidebar (Needs attention, Clashes, No spellings yet, Vertical pairs, Unsaved) narrow the table to what needs work.</li>
        </ul>
        <p>On a phone, List view is a list of cards, one per glyph: its spellings and anything wrong with them. Tap a card to edit its spellings on the glyph's card. Pasting a range and the CSV import and export need the table, on a computer.</p>

        <h3 id="glossary">The glossary</h3>
        <p><strong>Glossary</strong>, the third view, is the glossary on jianzipufont.com: its sections in page order, each with its rows in the order the page shows them. A row is one glyph, or a word written together, such as :少息. Its 中文, ASCII and 拼音 come from the glyphs' spellings; its <strong>Definition</strong> is its own, a few plain words on what it means or asks the player to do (<code>pluck the string inward with the middle finger</code>). The columns are 中文, ASCII, 拼音, <strong>Input</strong>, <strong>Output</strong> and Definition, as on the page; a section on the page shows a Definition column, last, once one of its rows has one.</p>
        <p id="glossary-custom">A <strong>custom row</strong> is written by hand: nothing in it is made from the spellings. Use it for the few rows that need it, such as one row for a character with a simplified and a traditional glyph (牵 · 牽), or an example with a note in it. On a row, <I.EditRow class="inl" aria-label="Edit" /> opens its editor; <strong>Advanced</strong>, the link under its box, opens its cells, filled with the row's as a start (a custom row's pencil opens them straight away). For a new custom row, press <strong>+ Add an entry</strong>, then <strong>Advanced</strong> under its box: what you typed there starts its cells, and the row goes at the end of the section:</p>
        <ul>
          <li><strong>中文, ASCII, 拼音:</strong> exactly as the page should show them (<code>牵 · 牽</code>, <code>qian, Q</code>).</li>
          <li><strong>Stands for:</strong> the glyphs the row is for, picked with the search menu, or none, for a term that isn't a glyph of its own (a row for 虚, beside rows for 虚按 and 虛罨). It suggests glyphs whose spelling is in what you typed (<em>add 牽 · qian1_md_trad?</em>), but only adds one when you press it. These glyphs count as having their row (the glossary check doesn't ask for them), and the row waits for the font until all of them are released. Their other rows stay: a glyph can have several rows (牵 and 牵甲), each with its own definition.</li>
          <li><strong>Input:</strong> what to type, a line each, in any script; <code>&lt;r&gt;…&lt;/r&gt;</code> shows red. It can say anything, like <code>s9 (foo)</code>: nothing checks it.</li>
          <li><strong>Output:</strong> what the page draws in the font, a line each, independent of the Input; <code>&lt;r&gt;…&lt;/r&gt;</code> draws the glyphs that text types in red (<code>s9&lt;r&gt;xuyan&lt;/r&gt;6</code>). The glossary check types these lines and says if the font can't draw something in them. A line the released font can't write yet (it uses a new glyph or spelling of your draft's) is drawn at <strong>Publish glossary</strong>, and the page shows that drawing, without its red, until a release brings it.</li>
        </ul>
        <p><strong>Back to generated rows</strong> in the custom row's editor, or turning <strong>Advanced</strong> off and saying so, puts one ordinary row per glyph in its place.</p>
        <p id="glossary-online">The glossary is a guide to writing with the font, not part of it, so it's kept apart from the font and its releases. It's saved online, and it reaches jianzipufont.com when an admin publishes it. The bar above the sections says where yours stands:</p>
        <ul>
          <li><strong>In your draft</strong> (everyone who isn't an admin): your glossary changes stay in your draft, where nobody else sees them. Send them in a Change Request. An admin keeps the rows they want, and only what an admin publishes is public.</li>
          <li><strong>Admins</strong> edit the glossary itself. <strong>Save</strong> stores it online as a new version (it doesn't go into your draft, and autosave leaves it alone, so every version is one you meant). The bar then says <strong>Saved, not on the font page yet</strong>. <strong>Review and publish…</strong> shows what would go on the page (how many rows, which ones wait, anything the check found) and nothing is public yet; <strong>Publish glossary</strong> in that box puts the saved version there, and Cancel leaves the page as it was. Once published, the page has it within a minute or so, and the bar says <strong>On the font page</strong>. The font itself doesn't change. While a release candidate is on the preview page (<code>jianzipufont.com/vnext</code>), that page shows the candidate's own glossary: a Publish from the local Builder on that release branch writes it again too, with the branch's spellings, and the message says so. From anywhere else it waits for the next candidate.</li>
          <li><strong>History…</strong> lists every saved version, with who saved it and what changed. <strong>Bring back</strong> makes an older version your unsaved changes; Save makes it the newest. Nothing is ever lost.</li>
          <li>A row can be in the glossary before its glyph is in the font, such as a row kept from a Change Request whose glyph waits for the next release. In the table it says <strong>waits for <em>glyph</em></strong>. The font page can't type such a row, so Review and publish draws it: each one goes on the page as a faded row marked <strong>Draft (not live yet)</strong>, with its words and a picture of its example drawn from the glyphs in your Builder (a glyph that's only in a kept Change Request is drawn on its own, from the request). <strong>Show them</strong> in the box lists the pictures, each with badges: <strong>new</strong> (not on the page yet: this publish puts it there) or <strong>draft on the page</strong> (shown as a draft already), and <strong>in a Change Request</strong> when its glyph is in one that's sent, in review or in a release candidate (hover it for which). Visitors can comment on a draft. When a release brings the glyph, the row is typed like the rest, by itself. A row that can't be drawn (your Builder has no drawing or spelling for its glyph) is listed in the box and left off the page until the release.</li>
          <li>On your own computer, sign in as an admin on the Review screen to edit the glossary. Without that, the Glossary view shows <code>site/glossary.json</code>, the repository's copy, which each release replaces with the published glossary.</li>
        </ul>
        <ul>
          <li><strong>Not in the glossary</strong>, above the sections, lists the glyphs that have spellings but no row in any section (it's there only while there are some). Leaving one out is fine, such as a shorthand only some people type: the glossary check notes it, and a release goes on. Drag one by its grip <I.Grip class="inl" aria-label="grip" /> into a section, or onto a section title to put it straight under it, as you'd move a row; once it's in, it leaves the list. Click its drawing to see it in the glyph panel.</li>
          <li>A character on its way into the font is a row too: add its row with a <code>*</code> for its glyph until it's drawn (a custom row, from + Add an entry's Advanced), and save. Review › Feedback links the requests for it to the row by its id, and the update email links to the row on the font page.</li>
          <li>Drag a row by its grip <I.Grip class="inl" aria-label="grip" /> to move it, within its section or into another; a blue line shows where it lands (red where it can't go), and Esc puts it back. On a phone, press and hold the grip first. Dropped on a folded section's title, it goes to the end of that section.</li>
          <li>Each row has an id of its own, like <code>r7kq2m</code>, given the first time the glossary is saved with the row, and kept when you move or edit it. The font page's link to a row uses it (<code>jianzipufont.com/#r7kq2m</code>), so a link keeps finding its row when rows move; the row's number (<code>#60</code>) still works as a link too, but it changes when a row above it moves.</li>
          <li>The glossary has <strong>section titles</strong> (1: Left Hand) and, under each, <strong>subtitles</strong> (1a: Left Hand Finger), each subtitle with its table; beside each, how many entries it holds. Drag a section title or a subtitle by its grip <I.Grip class="inl" aria-label="grip" /> to move it: a subtitle within its section title or under another (dropped on a section title, it goes first). Entries can sit straight under a section title, before its subtitles: <strong>+ Add an entry</strong> under the title adds one there, and a row dropped on the title's heading (or on the box that shows under it while you drag) goes there; the page shows them right under the heading. Clearing a subtitle's title does the same; moving or removing the last of them leaves the title with only its subtitles. Folding first makes the moves short. Click a section title or a subtitle to fold it away, its description with it, or open it again. The links at the top fold or unfold them all: <strong>Fold all sections</strong> and <strong>Unfold all sections</strong> for the section titles, <strong>Fold all subsections</strong> and <strong>Unfold all subsections</strong> for the subtitles. The Builder remembers which are folded in this browser.</li>
          <li>Next to a section title or a subtitle, <I.EditRow class="inl" aria-label="Rename" /> renames it (a section title also takes its <strong>Name in the page's contents</strong>, the short name in the page's side menu, such as <em>Left hand</em>), <I.Description class="inl" aria-label="Describe" /> adds or edits its description, and <I.Close class="inl" aria-label="Delete" /> deletes it: a subtitle once its rows are moved or removed, a section title once its subtitles are. Click a description to edit it too.</li>
          <li>A description is a little Markdown: a blank line starts a paragraph, <code>**bold**</code>, <code>*italic*</code>, <code>`s9k3`</code> for a typed example (the page's grey pill), <code>[a link](https://…)</code>, lines starting “- ” for a list, and the page's own <code>&lt;u&gt;</code>, <code>&lt;jzp&gt;</code> (drawn in the font) and <code>&lt;small&gt;</code>. Any other HTML shows as text. The preview under the box shows it as the page will.</li>
          <li><strong>Foot of the page</strong>, at the end of the glossary, is what the font page shows at its foot, above the copyright line, as you write it: thanks to the people a definition comes from, and footnotes for their books. Click <strong>Add text and footnotes</strong> (or the text, to edit it). It's Markdown, as in the descriptions, with headings too, and the page's contents list them: <code># Thank you</code> on a line of its own is a heading like <em>How to type</em>, listed beside it; <code>## Footnotes</code> one like <em>1. Left Hand</em>, listed under the <code>#</code> heading before it; <code>###</code> a smaller one, not listed. Write each footnote on a line of its own starting <code>[^1]:</code>, as <code>[^1]: Author, *Title* (year), page. [Where to find it](https://…)</code>; a line after it with no blank line between goes on the same footnote, and a label can be a word too (<code>[^smith]</code>). Footnotes are numbered 1, 2, 3 in the order written, and footnotes written together make one numbered list where they stand, so put them under a heading of your own such as <code>## Footnotes</code>. Write <code>[^1]</code> in a description or a row's definition and the page shows a small raised number linking down to that footnote. A <code>[^2]</code> with no footnote of that label is shown as typed, and the Builder says so under the box. Definitions take the same Markdown as descriptions now: <code>**bold**</code>, <code>*italic*</code>, links and footnotes. Once you leave a definition's box it shows as the page will (the footnote's number, the italics); click it, or Tab to it, to edit the text again. A definition taller than 3 lines shows 3, with <strong>More</strong> to read the rest and <strong>Less</strong> to fold it again, here and on the page. Write a spelling between double braces, <code>{'{{u}}'}</code>, in a description, a definition or the foot of the page, and the page draws it in the font, in the line of text (single braces stay as typed). A spelling the font can't write yet (a new glyph, or a new spelling of one of its glyphs, in your draft or a kept Change Request) shows as its drawing, at the size the font writes, here and on the page. Notation in the text sits in a faint grey box, a draft's tan, so it reads as notation, and is drawn as big as the Output column, each in the same square box, made bigger where its ink goes past it (a chord like <code>C3|4</code>); hover it (on the page, or Tab to it) to see how to type it: its main 简体 spelling, then its main ASCII one (<em>掐起 · c</em>), whichever spelling you wrote, after <em>draft:</em> for a draft. <strong>Publish glossary</strong> draws the drafts for the page, until a release brings the glyph. The foot of the page and a description keep what you typed when you click away from the box, as <strong>Done</strong> does; Escape drops it. As an admin, <strong>Save</strong> keeps it online, and <strong>Publish glossary</strong> puts it on the page.</li>
          <li><strong>Add subtitle</strong>, under a section title's last subtitle, adds one with its title; give it a default example under its title if its rows should share one. <strong>Add section title</strong>, at the very end, adds a section title; give it subtitles, then rows.</li>
          <li><I.Shown class="inl" aria-label="Shown" /> next to a section title or a subtitle switches it off the page (<I.Hidden class="inl" aria-label="Hidden" />) and back. A hidden one is faded here and left out of the page, a section title with everything under it; its glyphs count as left out on purpose, so the check doesn't report them. The switch is its own, whatever the title says (<code>99: Hidden in Glossary</code> is just a subtitle that's switched off).</li>
          <li><strong>中文</strong> and <strong>ASCII</strong> list a row's spellings a line each, here and on the font page on a computer (a phone keeps them on one line): 中文 its first simplified and first traditional spelling, ASCII its first Latin one. Short 中文 stays on one line, as <code>分开 · 分開</code> (4 characters or fewer in all). When a glyph has several longer spellings (掐拨剌三声, 掐泼剌三声…), the others fold under <strong>2 more</strong> (in the Builder, point at it to read them); <strong>Less</strong> folds them again.</li>
          <li><strong>Input</strong> is how to type the row's example, in Chinese and in ASCII, and <strong>Output</strong> is that example drawn as the font sets it, made from the Input (click it to see the glyph in the glyph panel). A section can have a <strong>default example</strong>, typed under its title with <code>{'{}'}</code> where each row's glyph goes (<code>s9{'{}'}k3</code> and <code>名九{'{}'}勾三</code>, as the 1 and 2 sections have): a row without an example of its own shows it, faded, with its glyph in red (<code>s9/k3</code>, the <code>/</code> red). Leave it empty, as a new subtitle starts, and each row is typed on its own after a colon (<code>:vxi</code>), all in black, a word standing vertically; a glyph only a vertical word can hold (上, 退, 带起…) needs no colon, since the font sets it vertically by itself, so it shows without one (<code>shang</code>), and the page drops those colons too once the font it offers does that; give it a longer example (<code>0k5</code> for 散) and its glyph is red there too. The rule is the same for every row, a glyph or a word: its glyphs are red when the example has more in it than the row itself (<code>s9k6 daiqi</code> marks 带起), and all in black when the example is just the row (<code>:daiqi</code>). A row with an example word of its own that isn't typed after a colon (<code>s9/k3</code>) is spelled as in that word, without the colon (<code>/</code>, not <code>:/</code>). Click either Input line and type another example, in either language on either line (what you type decides which it is) (<code>s9k3</code> or <code>名九勾三</code>, <code>:vxi7</code>): the Builder types it through the spellings as they are now and makes the other line from the glyphs' spellings, so you only type one. What you type stays as you typed it (<code>s9bl7</code> keeps <code>bl</code>, not <code>banlun</code>); typed with the glyph's first spelling, the page also lists the example with each of its other spellings. In the Chinese it makes, a hui number before a numeral or 半 gets a comma (名九，半轮七; 名九半 would read as 9.5). Where a glyph has no spelling in the other language, that line stays as it was and you type it yourself. Emptying a line gives the row its default example back.</li>
          <li><I.GlyphPanel class="inl" aria-label="Show in the glyph panel" /> shows the row's glyph in the glyph panel at the bottom; for a word, a menu lists its glyphs (大 and 息 for 大息) to choose from. Clicking the Output drawing does the same.</li>
          <li><strong>+ Add an entry</strong> under a section types what you give it as in the font, unsaved spellings and new glyphs included: one glyph (<code>k</code>, <code>勾</code>, or its name, <code>lg_gou</code>) or a word (<code>:shaoxi</code>, <code>少息</code>). It goes at the end of the section; drag it into place.</li>
          <li><I.EditRow class="inl" aria-label="Edit" /> edits a row (press it again to close the editor, as Cancel): it shows the row as it was entered (or, for a row from before, its ASCII spelling, or its Chinese when it has none), and you type it again, as for <strong>+ Add</strong>; Enter keeps it, Esc leaves it. The definition stays, and so does its example while the glyph is the same.</li>
          <li><I.Close class="inl" aria-label="Remove" /> removes a row from its section. A glyph can have rows in two sections (散 in 1d and 3c).</li>
          <li>A word can go in any section: even where there's a default example, its example is the word typed on its own after a colon, standing vertically. <code>4: Uncategorized</code> is for a glyph that doesn't fit a section yet.</li>
          <li>Every move, addition and definition is one step for Undo, and they save with Save: for an admin as a new version of the glossary online, for everyone else into your draft, going in a Change Request like any other change. Review takes each row on its own (added, taken out, or a new definition or example); a subtitle's title, description, example and the order of its rows are one change more, and a new subtitle comes whole with its rows. The search box above narrows the view to rows whose name, spellings, pinyin or definition hold what you type.</li>
          <li><I.More class="inl" aria-label="More" /> → <strong>Check the glossary…</strong> shows the tables as a release would write them, unsaved changes included{#if online} (online, the font's with all of your draft's changes){/if}, with any glyph left out and any example that types another glyph. Its search box (like the one on the font page) shows the rows whose ASCII, Chinese, pinyin or definition holds what you type, tone marks optional.</li>
        </ul>
      </section>

      <!-- ─────────────────────────────────────────────── -->
      <section id="editor">
        <h2>The glyph editor</h2>
        <p>Opening a glyph, or <a href="/glyphs/new">+ New glyph</a>, brings up the editor: a drawing canvas with the glyph's box, a tool rail on the left and panels around it.</p>
        <figure><a href="/help/editor.jpg" target="_blank"><img src="/help/editor.jpg" alt="The glyph editor with 勾 on the canvas, tools on the left, Selection, Compare and Glyph panels on the right and the Tester below" width="1280" height="800" loading="lazy" /></a><figcaption>勾 in the editor: tools on the left, panels on the right, and the Tester showing it in words below.</figcaption></figure>
        <h3>Drawing</h3>
        <ul>
          <li>Tools: Select <kbd>V</kbd>, Pen <kbd>P</kbd>, Pencil <kbd>⇧P</kbd>, Rectangle <kbd>R</kbd>, Ellipse <kbd>O</kbd>, Text <kbd>T</kbd>, Hand <kbd>H</kbd> (or hold Space), Zoom <kbd>Z</kbd>. <I.Shortcuts class="inl" aria-label="Keyboard shortcuts" /> on the rail lists every shortcut.</li>
          <li>Select (<kbd>V</kbd>) picks shapes: a click picks one and draws a box round it; <kbd>⇧</kbd>-click adds or removes a shape, and the box holds them all. Drag inside the box to move them; drag a corner or an edge of the box to scale them from the opposite side (<kbd>⇧</kbd> keeps the proportions). To turn them, drag from just outside a corner of the box, where the pointer becomes a curved arrow: they turn about the box's middle, the angle shows beside the pointer, and <kbd>⇧</kbd> turns in 15° steps. The Selection panel's <strong>turn</strong> field and its 90° buttons turn by a set amount. Dragging across empty canvas picks every shape the box touches.</li>
          <li>To edit points, double-click a shape: its points show (<kbd>Esc</kbd>, or a click off it, closes them). Click a point and drag it (arrow keys nudge it, <kbd>⇧</kbd> × 10). A selected point shows its curve handles; drag a handle's round end to bend the curve. On a smooth point the opposite handle follows; on a free point each handle moves alone (<kbd>⌥</kbd>-drag also moves one handle of a smooth point alone). Double-click a point for its next kind: <strong>corner</strong> (no handles), then <strong>smooth</strong> (handles in one line), then <strong>free</strong> (the handles bent off their line, so you see it changed, each moving alone), then corner again. The Selection panel's Corner, Smooth and Free buttons do the same for every picked point. <kbd>⇧</kbd>-click adds points to the selection, and <kbd>⇧</kbd>-drag a box around them picks several. Two or more picked points get a box of their own, like shapes: drag anywhere inside it to move them together, a corner or an edge to scale them, or just outside a corner to turn them (their curve handles turn with them). With the Pen, click the outline to add a point, or click a point to remove it.</li>
          <li>Combine two selected shapes with Union <I.Union class="inl" />, Subtract <I.Subtract class="inl" />, Intersect <I.Intersect class="inl" /> or Exclude <I.Exclude class="inl" /> (hover to preview). <strong>Simplify…</strong> removes points; <strong>Merge…</strong> merges points that sit closer together than the distance you set (in units) into one, at their average place, keeping the curves on either side (with points selected, only those); <strong>Thicken…</strong> makes strokes heavier or lighter; <strong>Clean up</strong> fixes overlaps.</li>
          <li>Lines drawn with the Pen or Pencil are strokes until <strong>Outline line(s)</strong> turns them into filled shapes. Save does this for you.</li>
          <li>Copy (<kbd>⌘C</kbd>) or cut (<kbd>⌘X</kbd>) the selected shapes and paste them (<kbd>⌘V</kbd>), into the same glyph or another one. In the same glyph a pasted copy lands a little down and to the right, so you can see it, and a cut one goes back where it was; in another glyph they land where they were. With a shape's points open (double-click it), they take just the pieces of it whose points you picked, such as one stroke of a glyph drawn as one path: a copy becomes a shape of its own, and a cut leaves the rest of the shape. Each paste is one Undo step and leaves the pasted shapes selected. The copy is SVG on your clipboard too, so it pastes into a drawing program, or into the editor in another tab.</li>
          <li>Text (<kbd>T</kbd>) starts a glyph from a Chinese character in TW-Kai, the font the Chinese characters come from. Click on the canvas where it goes and type, one character or a few: it shows faded, centred on your click (click again to move it). <strong>Size</strong> is how many units the character's em takes, at first the box's height. <kbd>Enter</kbd> (or <strong>Make shapes</strong>) turns it into shapes you edit like any other, as one Undo step; <kbd>Esc</kbd> leaves it. Take away what you don't need with Select and <kbd>⌫</kbd>, or double-click a shape for its points; the strokes of a character overlap, which <strong>Clean up</strong> (or the build) merges.</li>
          <li>Tick <strong>Use JianZiPu font</strong> in the Text bar to type in the font itself: type spellings as you would in the Tester (<code>0k5</code>, <code>散勾五</code>, <code>:shang</code>, several words with spaces) and you get its characters, laid out as the Tester draws them, from the spellings and drawings in your Builder, unsaved and unreleased glyphs included (this glyph's own unsaved outline too). <strong>Size</strong> is the units one character of the font takes. A spelling the font doesn't turn into a drawn glyph is left out, and the bar says which. <kbd>Enter</kbd> makes them shapes, or a reference with <strong>As reference</strong>.</li>
          <li>Tick <strong>As reference</strong> in the Text bar to add the character as a guide instead: it shows in translucent blue, and <kbd>Enter</kbd> (or <strong>Add reference</strong>) puts it on the canvas picked. A reference isn't part of the glyph: it's never saved, Undo leaves it alone, and the outline stays editable where they overlap. Drag it to move it, and use its dashed box to scale it or, from just outside a corner, to turn it; click its ink to pick it again, or its name under <strong>References</strong> in the Compare panel. <kbd>⌫</kbd> (or the panel's <I.Close class="inl" aria-label="Remove" />) takes it off. A glyph's references stay while the Builder is open, so they're still there when you come back to it from another screen; reloading the page clears them. The compare glyph turns and scales the same way.</li>
          <li><strong>SVG file…</strong> imports a drawing (fit to the box, or keep its size; replace or add). You can also drop a file on the canvas or paste SVG text.</li>
          <li><strong>Image to trace…</strong> turns a scan or photo into an outline: adjust Threshold, Corners and Simplify in the Trace panel, then <strong>Use this outline</strong>. The image itself stays in your browser.</li>
        </ul>
        <h3>The panels</h3>
        <p>Each panel's <I.Help class="inl" aria-label="?" /> shows the same text as below.</p>
        {@render panelList(EDITOR_HELP)}
        <h3>Saving a glyph</h3>
        <p>The editor has its own <strong>Save glyph</strong> (<kbd>⌘S</kbd>) and its own undo. Edits that aren't saved yet are kept in the browser, and leaving asks whether to save or discard them. {#if online}Online, saving puts the glyph into your draft.{/if} {#if local}On your own computer, saving writes <code>builder/inputs/svg/&lt;name&gt;.svg</code> at once; if the file changed on disk meanwhile, you're asked which version to keep.{/if} A new glyph joins its area on its first save. The font picks up the new drawing at the next <strong>Build font</strong>.</p>
        <p><strong>Rename…</strong>, next to the glyph's name in the editor, gives it another name; so does clicking the name, or the pencil beside it, in the Glyphs screen's glyph panel (in List view, click a glyph's name to open that panel). The name is the glyph's ID, so the new one goes everywhere the old one was used: its drawing, its spellings, other glyphs' Vertical form, its areas and the spacing rules that name it. A box lists what changes before you confirm, and it's one step: Undo (or <strong>Undo</strong> on the note that follows) takes all of it back. {#if online}Online you can rename only glyphs your draft added; the font's own glyphs are renamed on the Builder on your own computer.{/if} The glossary's rows follow it too. {#if local}On your own computer the drawing's file moves when you Save.{/if} Save or discard your edits to the drawing first.</p>
      </section>

      <!-- ─────────────────────────────────────────────── -->
      <section id="layouts">
        <h2>Layouts</h2>
        <p><a href="/layouts">Layouts</a> is where the parts are arranged. A <strong>word type</strong> is one kind of character (a standard note, a chord, a vertical word…): which parts it has, in which order, and how they're spaced. The canvas shows one example word; the panels around it edit it.</p>
        <figure><a href="/help/layouts.jpg" target="_blank"><img src="/help/layouts.jpg" alt="The Layouts screen: word types and structure on the left, the standard word on the canvas with part boxes, area properties and tester below" width="1280" height="800" loading="lazy" /></a><figcaption>The standard word type: its parts on the left, an example word with its part boxes in the middle.</figcaption></figure>
        <h3>The canvas</h3>
        <ul>
          <li>Click a part to select it (Tab cycles through parts). Drag it, or nudge it with the arrow keys, to change its gap. Double-click a part to edit its glyph's outline; <strong>Back</strong> in the editor returns here, the word still on the canvas.</li>
          <li>Arrows show spacing rules: click one to edit it. Drag a part's ○ handle onto another part's edge to attach it there.</li>
          <li><strong>boxes</strong> and <strong>glyphs</strong> switch the outlines on the canvas (the Tester always shows plain words); <kbd>b</kbd> toggles boxes, <kbd>⇧1</kbd> fits the word.</li>
          <li>On a phone: a swipe scrolls, even when it starts on the canvas; a tap selects a part or an arrow; press and hold a part (or a ○ handle): a ring fills around your finger, then the part lifts with a thicker outline and a shadow. Drag it; the rule's arrow and the line under the canvas show the gap, and letting go is one undo step.</li>
        </ul>
        <h3>The panels</h3>
        <p>Panels can be docked left, right or below, folded and resized. A panel folded below becomes a tab at the foot of that strip (click it to open the panel again), and when every panel there is folded, the strip is just its tabs, right under the canvas. <I.More class="inl" aria-label="More" /> → <strong>Reset panel layouts</strong> puts them back. Each panel's <I.Help class="inl" aria-label="?" /> shows the same text as below.</p>
        {@render panelList(LAYOUTS_HELP)}
        <p>Structural edits (adding, removing or reordering parts, new word types, recognition rules) are behind the <strong>Advanced</strong> checkbox in the header, so they aren't changed by accident. It's off again after a reload.</p>
        <p>On a phone, the canvas stays at the top and the panels are sections under it, in a fixed order: tapping a part opens its <strong>Spacing</strong> just below the canvas, and pressing and holding it drags it. In Spacing, drag a rule row by its grip to change the order, and press and hold a base in the <em>relative to</em> line to drag it to another place in the line. Reordering the parts in <strong>Structure</strong> and the <strong>Advanced</strong> edits need a computer.</p>
      </section>

      <!-- ─────────────────────────────────────────────── -->
      <section id="build">
        <h2>Build & test</h2>
        <p><a href="/test">Build & test</a> makes the real font file and shows text in it.</p>
        <ul>
          <li><strong>Build font</strong> builds from the saved files. {#if online}Online, it builds from your draft as it is now, unsaved edits included.{/if} {#if local}On your own computer, with unsaved changes the button reads <strong>Save & build</strong> and saves first.{/if} It takes about half a minute; the build log opens below.</li>
          <li>Each build is a separate file. <strong>Download JianZiPu.ttf</strong> saves it; earlier builds from this session stay in the list.</li>
          <li><strong>Font</strong> is the font the page shows: the newest build, an earlier one, or any <strong>.ttf file</strong> you open (the released font, say). It's loaded into the page under its own name, so a JianZiPu installed on your computer never stands in for it.</li>
          <li>When the Builder has changes the released font doesn't have yet, a note at the top says so (<strong>Builds include changes that aren't in the released font … yet</strong>) and lists them. They go out with the next release; close the note to hide it until another change is queued. A font built here says "dev build, not a release" in its version.</li>
        </ul>
        <figure><a href="/help/build-design.jpg" target="_blank"><img src="/help/build-design.jpg" alt="Build and test, Test the design view: each word drawn live above the same word in the built font" width="1280" height="800" loading="lazy" /></a><figcaption><strong>Test the design</strong> with Compare both: the live drawing on top, the built font below. Under each word, what was typed and the glyphs it became.</figcaption></figure>
        <h3>Two views</h3>
        <dl class="panels">
          <dt>Test the design</dt><dd>One cell per word, to check your design without building. <strong>Live preview</strong> draws from the design and the spellings as they are now, unsaved changes and new glyphs included, with optional boxes; <strong>Font</strong> shows the built font; <strong>Compare both</strong> puts them one above the other. Click a glyph in a live word to outline it and see its name and area, each with <strong>Edit</strong>: its outline, or Layouts with that word and area; double-click it to edit its outline (Back returns here). <strong>show cells</strong> rules each word into cells of 1000 units, the room one character takes, the font's words too, so you can see how many cells a word takes. Words are drawn at their true size in both, so a five-row vertical word reaches past its cell as it would past a line of text; while a redraw takes a moment, grey placeholders stand in for the words. <strong>+ Save as set</strong> keeps the current words as a sample set.</dd>
          <dt>Test the font file</dt><dd>Running text in the font file, as a reader sees it. Switch <strong>liga</strong> (substitution) and <strong>kern</strong> (positioning) off to see the raw parts, try <strong>vertical columns</strong>, or <strong>compare with a second font</strong> side by side.</dd>
        </dl>
        <figure><a href="/help/build-font.jpg" target="_blank"><img src="/help/build-font.jpg" alt="Build and test, Test the font file view: the same words as running text in the built font" width="1280" height="800" loading="lazy" /></a><figcaption><strong>Test the font file</strong>: the same words as running text in the built font.</figcaption></figure>
        <p>On a phone, the words come first and the box you type in sits under them, above the keyboard. The line at the top (<strong>No build yet</strong>, or when the last build was made) opens the build, font and view settings and the build log.</p>
        <p>A character the font doesn't have is drawn by another font <span class="miss">in red</span>, so it can't pass for part of the font. In Test the design, <I.Warn class="inl badge-warn" aria-label="warning" /> under a word means some of its parts matched no word type; hover over it, tap it or tab to it for which glyph and why.</p>
      </section>

      <!-- ─────────────────────────────────────────────── -->
      <section id="saving">
        <h2>Saving and undo</h2>
        <ul>
          <li>Edits to the design and the spellings stay in the browser until you <strong>Save</strong> (<kbd>⌘S</kbd>). The header shows <span class="pill draft"><I.Unsaved size={14} />unsaved</span> with a count; click it to see the list or <strong>Discard all</strong>.</li>
          <li><I.Undo class="inl" aria-label="Undo" /> <I.Redo class="inl" aria-label="Redo" /> in the header (<kbd>⌘Z</kbd>, <kbd>⇧⌘Z</kbd>) undo and redo whole steps, such as one rule change or one paste. Hover them to see which step.</li>
          <li>Save waits while a spelling clashes, and says which ones; fix them in <a href="/glyphs?view=typing&f=attention">Glyphs → List view</a>.</li>
          <li>Unsaved work survives a reload: the Builder offers to restore it.</li>
          <li>On a phone, the header is one row (the screen's name, its status, <I.Undo class="inl" aria-label="Undo" /> <I.Redo class="inl" aria-label="Redo" /> on Glyphs and Layouts, and <I.More class="inl" aria-label="More" />), the screens are tabs at the bottom, and <strong>Save</strong> sits in a bar above the tabs while something is unsaved.</li>
          {#if online}
            <li>Online, your draft also saves itself 30 seconds after an edit, when you change screen, and when you leave the tab.</li>
          {/if}
          {#if local}
            <li>On your own computer, Save writes <code>design.json</code> and <code>components.csv</code> in <code>builder/inputs/</code> (glyph files are saved from the editor). If a file changed on disk since you opened it, you choose: reload it, overwrite it, or export yours first. Then commit the files with git.</li>
            <li>On your own computer, <I.More class="inl" aria-label="More" /> → <strong>Export…</strong> / <strong>Import…</strong> move the design (word types, areas, sample sets) as one JSON file; an import becomes unsaved changes you can look over first.</li>
          {/if}
        </ul>
      </section>

      <!-- ─────────────────────────────────────────────── -->
      <section id="draft">
        <h2>Your draft (online)</h2>
        <p>Invited testers use the Builder online. You sign in with a link sent to your email (no password). Everything you change goes into your own <strong>draft</strong>: only you see it, and nothing you do changes the real font or anyone else's work.</p>
        <ul>
          <li>Your draft starts from the font as it is that day, and <strong>Your changes</strong> are what your draft does differently from that font. The <span class="pill draft"><I.Draft size={14} />Your draft</span> pill in the header shows which font that is (“compared with the font of 21 Oct (3.200)”) and how much you've changed. <strong>See my changes</strong> lists the changes item by item.</li>
          <li>On that list, <strong>Undo this change</strong> puts one item back the way the font has it: a glyph, a glyph's spellings, an area or a word type. For a word type, <strong>Show the spacing rules</strong> lists each rule you changed, and each has its own Undo. Every undo is one step you can take back with <I.Undo class="inl" aria-label="Undo" />. To throw everything away at once, use <I.More class="inl" aria-label="More" /> → <strong>Discard my draft…</strong>.</li>
          <li>To share your work, <I.More class="inl" aria-label="More" /> → <strong>Export my draft (.zip)…</strong> and send the file. <strong>Import a draft (.zip)…</strong> opens one again.</li>
          <li>When the font changes after your draft started, a banner says what changed: “JianZiPu 3.300 is out: …” for a new release, or “The font was updated on 12 Nov: Chinese spellings for 79 glyphs” when it changed without a new number. Your draft doesn't have those changes until you bring them in: <strong>Bring the updates into my draft…</strong> (or <I.More class="inl" aria-label="More" /> → <strong>Bring the font's updates into my draft…</strong>). Changes to things you didn't touch come in on their own; where you both changed the same thing you pick <strong>Keep mine</strong> or <strong>Take the font's</strong>. Your own changes stay, and from then on Your changes compares your draft with the font as it is now. <strong>Not now</strong> hides the banner until the font changes again; <strong>Your draft</strong> in the top bar (it says <em>font updated</em>) and the <I.More class="inl" aria-label="More" /> menu still bring the updates in.</li>
          <li><strong>Feedback</strong> in the header goes to the font's maintainer. Confusing, broken or lovely, it's all useful.</li>
        </ul>
      </section>

      <!-- ─────────────────────────────────────────────── -->
      <section id="requests">
        <h2>Change Requests</h2>
        <p>When some of your changes are ready for the real font, send them as a <strong>Change Request</strong> (a CR). The font's maintainer looks at each change, keeps or skips it, and replies.</p>
        <ul>
          <li>On <a href="/review?mine">Your changes</a>, choose <strong>Send Change Request…</strong>. Every change is ticked to start with; untick any you want to keep working on (<strong>Select all</strong> and <strong>Clear all</strong> above the list tick or untick them all at once). Each glyph you add to an area is a change of its own, apart from the area's box, so new glyphs in the same area can go in different requests; ticking a new glyph ticks its spellings and its place in an area with it. A change can need a new glyph you already sent in another request (its spellings, its place in an area): it goes on top of that request, which carries the glyph. Give it a title (it becomes its line in the release notes), say what you changed and why (for the reviewer only, never published), and how you'd like to be credited in the release notes: your name the way it should read, such as <em>Mei Chen</em> or <em>Mei Chen (Taipei Qin Society)</em>, or nothing for no credit.</li>
          <li><strong>Save as draft</strong> keeps the request with your draft, ticks and notes included, so you can finish it later, on this computer or another. It shows on <a href="/requests">Your Change Requests</a> as <strong>Draft · not sent</strong>, with <strong>Continue…</strong> to pick it up again.</li>
          <li>Before it goes, the Builder saves your draft, checks the chosen spellings don't clash, and builds a font with just those changes.</li>
          <li>Nothing is locked once it's sent: like commits on a pull request, your changes stack. Once you've sent one, <strong>Show</strong> at the top of Your changes picks what's listed: each of your Change Requests (what it holds), and <strong>Current draft</strong> (changes in no request yet, or changed since you sent them), with <strong>Select all</strong> and <strong>Clear all</strong>. On Your changes a sent change says where it is now: <span class="pill info"><I.Send size={14} />Sent Dec 10 · its title</span>, then Kept, In the 3.400 candidate or Released in 3.400. Change it again and it says <span class="pill draft"><I.Unsaved size={14} />Changed since “its title”</span>: Before is what you sent, After is yours now, and only that difference is offered when you send again. A change sent and then changed again (a glyph, a spelling, an area, a word type, a glossary row) shows a row for each step, each with its own before and after (for a glyph, the two drawn over each other too), and the badges on the rows: the request's, then <em>Changed since</em>. The request's row has <strong>Revert in my draft…</strong>, which puts your draft back the way the font has it (a change on top of the request, b → a, to send if you want it taken out); the Changed since row has <strong>Undo</strong>, back the way you sent it. The list is in parts, each folding away with its heading and shown even with no changes: <strong>Glyph design</strong> (the drawings), <strong>Character entry</strong> (how each glyph is typed), <strong>Area: edit character assigned to areas</strong> (which glyphs are in which area, and areas added or taken out), <strong>Layout</strong> (word types and their spacing rules, an area's box size, the page center and the rest) and <strong>Glossary</strong>. {#if online}An admin's glossary edits aren't in their draft, so Glossary there says so instead of listing them: Save keeps them as a new version online, and <strong>Review and publish…</strong> in Glyphs › Glossary puts them on the font page.{/if} A glyph, and a glyph added to an area, says how it's typed (<code>typed ji · 急</code>). The new request shows it as <strong>On top of “its title”</strong>, so the maintainer sees what changed since (a glyph shows a row for the earlier request and one for this request). Like a commit, it holds the earlier change too: a glyph 5 long, 5 → 8 in the first request and 8 → 7 in the second, is 7 if the maintainer keeps the second, even when they skip the first (its badge then says <em>not taken there</em>). <strong>Undo this change</strong> on a changed-again one puts it back the way you sent it. A change a request still holds (sent, in review, kept, in a candidate or released) has <strong>Revert in my draft…</strong> instead, and it asks first: reverting changes only your draft, so the request keeps what you sent, and its review goes on (a kept change stays in the release). The revert is a change on top, to send like any other. To have the maintainer reject a change, email <a href="mailto:hi@jianzipufont.com">hi@jianzipufont.com</a>; the box links it, and for a request not yet reviewed, Withdraw on Your Change Requests takes the whole request back. A change the maintainer skips, or one in a declined request, comes back to your current draft, marked <span class="pill danger"><I.Problem size={14} />Declined in “its title”</span>: change it, or send it again. A glyph a request still open adds keeps its name until that request is released or declined.</li>
          <li><a href="/requests">Your Change Requests</a> shows each one's status, the maintainer's reply, and what you sent. You get an email when the status changes.</li>
          <li>Statuses: <strong>Sent</strong>, <strong>In review</strong>, <strong>In Next</strong> (in the line the next release is made from), <strong>In a release candidate</strong> (a test version of the next font), <strong>Released</strong>, <strong>Declined</strong>, <strong>Withdrawn</strong>. A request can be partly kept: "3 of 5 changes in v3.200".</li>
          <li><strong>Withdraw…</strong> takes a request back, until the maintainer keeps one of its changes. The changes of a withdrawn or declined request, and every change the maintainer skips, are your draft's own again (no longer on top of that request): fix them and send them in a new request.</li>
          <li>When your changes are released, they fold away on Your changes under <strong>In the font now</strong>, and the request moves to <strong>Released</strong> on Your Change Requests (a declined or withdrawn one goes to <strong>Declined or withdrawn</strong>). <strong>Bring 3.300 into my draft…</strong> (with the new number) compares your draft with the new release, and they drop out of Your changes. You can change released changes again like any other part of the font.</li>
        </ul>
      </section>

      <!-- ─────────────────────────────────────────────── -->
      <section id="review">
        <h2>Reviewing Change Requests</h2>
        <p>Signed in as an admin, <a href="/review">Review</a> lists the Change Requests testers sent, newest first. An email with a link to each one arrives when it's sent. Review works on your own computer and, for admins only, on the online Builder too: decide there from anywhere, then make the release on your own computer. Online, Review's <strong>Release</strong> button is off, marked <em>Only on your own computer</em>: a release runs git and pushes to GitHub.</p>
        <ul>
          <li>Open a request to see its title, notes and how its author wants to be credited, then each change before and after: glyphs drawn over each other, spellings side by side, design changes with sample words and the JSON. <strong>Show sample words, before and after</strong> draws words both ways, at first ones that use what changed (a spacing rule's glyphs, an area's members: a rule for 挑 starts with words such as <code>\u3</code>, since a word without 挑 doesn't move), then whatever you type, with one set of controls (size, sample set, cells): <strong>Side by side</strong>, or <strong>Overlay</strong>, one over the other in the glyph overlay's colours (before orange, after blue). <strong>Keep</strong> or <strong>Skip</strong> each one, or <strong>Keep all</strong>.</li>
          <li><span class="pill draft"><I.Warn size={14} />Changed in your Builder too</span> on a change means your Builder has changed the same thing since the request was sent (on main, or by a request you tried): it shows before, the request's version and yours side by side (for a word type, <strong>Show JSON changes</strong> compares yours with the request's), and <strong>Conflicts</strong> lists them. Keep or Skip as usual; when the release adds kept changes, you pick which version wins.</li>
          <li><strong>Try in Build & test</strong>, beside Save decisions, brings the changes you're keeping into your Builder as unsaved changes (one undo step) and opens Build & test on the request's words: each new glyph's spelling and its glossary example. <strong>Test the design</strong> shows them without saving anything; on your own computer <strong>Save &amp; build</strong> would write them to your files, and online they go into your own draft, which saves as you go. Undo takes them back out, then decide. A change your Builder already has is left alone; one your Builder has changed too (main, or another request you tried) comes in as the request has it, and the message says how many did.</li>
          <li>Write a reply if you like, then <strong>Save decisions</strong>. Leaving a request with Keep / Skip or a reply not saved asks first. Nothing goes into the font yet: the request becomes <strong>In review</strong> (or <strong>Declined</strong> if you skipped everything) and its author gets an email. The tester can go on changing any of it: a later change comes as a new request <strong>On top of</strong> this one, its Before being this request's version. Kept font changes (glyphs, spellings, the design) go into the next <a href="#release">release candidate</a>. Kept glossary changes don't wait for one: Save decisions saves them into <a href="#glossary-online">the glossary</a> as a new version, and <strong>Review and publish…</strong> (Glyphs › Glossary) puts them on the font page when you choose. A request whose kept changes were all glossary ones is done at once: its status is <strong>In the glossary</strong>.</li>
          <li><strong>Feedback</strong> (the second tab) is the font page's feedback, as an <strong>Inbox</strong> or a <strong>Table</strong> (View, at the start of the bar; it stays as you left it). The menus work in both: <strong>Show</strong> by status: tick any number of statuses in its menu, or pick <strong>Open</strong> (New, Read and Need info together, as it starts) or <strong>All</strong> at its top; each says how many it holds, <strong>Kind</strong>, <strong>Glossary ID</strong> (linked to a row of the glossary, or not), <strong>From</strong> (each person who wrote, by email or else the name they gave, with how many messages: pick one to see everything they sent) and <strong>Find</strong> (a message's short id like <code>#a1b2c3d4</code>, or its words). <strong>Examples in</strong> picks the font the examples are drawn in: Stable (the released font), a release candidate (each one built is listed, newest first) or the next release's (built from main).
            <ul>
              <li><strong>Inbox</strong>: messages on the left, newest first; opening one marks a New one Read and shows the whole message, who sent it, where on the page, a request's details and its pictures (open one full size). Under <strong>Glossary</strong>, choose the row it's about or became (a menu with a search box: its 中文, pinyin, spelling, id or section), with <strong>On the font page</strong> to see it there; write its <strong>Example</strong>, what to type to write it (<code>k3 勾三</code>, in ASCII, 中文 or both), drawn under the box; and <strong>Comments</strong> for the person, which go in the update email. Then set its status, a ticket link or your own note (only admins see it) and <strong>Save</strong>. A row gets its id when the glossary is saved, so one added since isn't listed yet. Working on a new character? Add its row in Glyphs › Glossary, with a <code>*</code> for its glyph until it's drawn, save, then choose it. A comment on a draft row of the page comes with that row chosen: Save keeps it. <strong>WIP</strong> is only a status: it says you've taken a request on. <strong>Copy</strong> copies a message's short id, for a note such as “dup of feedback #a1b2c3d4”.</li>
              <li><strong>Table</strong>: the same messages, a row each. Its columns: ID (opens the message in the Inbox), Email of requestor, Feedback info (what they sent, a line each: Chinese (pinyin), photo, type such as Glossary row feedback or New request, the message, and where they saw it), then the ones you fill in: Glossary ID, Example (drawn under its box), Comments and Status. Date and Your note can be added, and each part of Feedback info can have a column of its own (Chinese, Pinyin, Photo, Type, Description, Source). The tick at the start of a row selects it for an email; the one in the heading selects every row shown, or none. <strong>Columns</strong> ticks which show and sets their order with the arrows, or drag a column's heading onto another; the browser remembers it. A cell saves when you leave it.</li>
              <li><strong>Email the 2 selected…</strong> (with rows ticked in the Table) or <strong>Email them an update…</strong> (with one person chosen in From, nothing ticked) writes an email on those messages, oldest first: for each, what they sent, where it stands in plain words (<em>in progress</em>, <em>done</em>…), its example drawn in the font chosen, a link to its glossary row (on jianzipufont.com or, for a font still to be released, its <code>/vnext</code> page: <strong>Glossary links go to</strong> changes it) and your comments. Nothing is sent from here. <strong>Copy email</strong> puts the examples' pictures on the web (email apps don't load the font) and copies the email as you see it (paste it into a new message); <strong>Copy HTML</strong> copies its HTML code instead, for a tool that takes HTML; <strong>Open your email app</strong> starts a message to them with its subject: paste it in, read it over and send. An update is for one person: when the ticked rows are from several, the email warns you and is addressed to the first only. A message set to <strong>In next release</strong> (a status of its own, beside Done, for what the next release brings) is told so, and its glossary link goes to <code>/vnext</code>. Examples, here and in the email, are drawn in the font chosen in Examples in; with Stable chosen, the ones In next release are drawn in the newest release candidate instead (Stable doesn't have them yet; the Next release font, <code>site/JianZiPu-vnext.ttf</code>, is rebuilt by hand and can be older than the candidates).</li>
            </ul>
            The email each message sends the admins opens it here. Messages linked to a coming character before (coming characters are retired) say so under Glossary: link them to the glossary row, and <strong>Remove the old link</strong>.</li>
          <li><strong>Current drafts</strong> below the requests shows what each tester is working on now. Opening a draft or a <strong>.zip</strong> and choosing <strong>Apply</strong> brings changes in directly, as one undoable step of unsaved changes (online, into your own draft). A <span class="pill danger"><I.Problem size={14} />Conflict</span> means you changed the same thing since the draft started: pick whose version to use.</li>
        </ul>
      </section>

      <!-- ─────────────────────────────────────────────── -->
      <section id="release">
        <h2>Making a release</h2>
        <p>On your own computer, <a href="/release">Release</a> (from Review, or <I.More class="inl" aria-label="More" /> → <strong>Make a release…</strong>) turns kept changes into a new version of the font. It runs git for you, with your own GitHub sign-in.</p>
        <p><strong>Next</strong>, at the top of the screen, is the line the next release is made from: the branch <code>next</code>. Add kept changes to it whenever you like, without waiting for a release. <strong>Switch to Next</strong> (it merges main in, for today's code), <strong>Copy them in</strong> as below, Save, then <strong>Add to Next</strong>: the Builder checks the font builds, commits the saved design as "Next: <em>titles</em>" and pushes it. The requests become <strong>In Next</strong>, and their authors get an email. Like a release branch, Next holds only font files.</p>
        <ol>
          <li><strong>Start a release candidate</strong> with the next version number, such as 3.200. The Builder makes the branch <code>release/3.200</code> from Next as it is on GitHub (from main while there's no Next), and merges main in. A release branch holds only font files; Builder code goes to main on its own branch.</li>
          <li><strong>Add the changes you kept in Review</strong>: every change you chose Keep for goes into the release. The ones in Next are there already; <strong>Copy them in</strong> copies the rest from the reviewed requests into the release's files, oldest first, as unsaved changes (nothing reaches git until you Save). Each request says <strong>In this release</strong>, <em>N to copy in</em>, or <em>N changed here since: pick</em>, for changes your Builder changed after the request was sent: for each, <strong>Use the request's</strong> or <strong>Keep your Builder's</strong>, then <strong>Apply</strong>; when you keep your Builder's for all of them, the button says <strong>Done: keep your Builder's</strong>. Once a request is in, what you change of it afterwards (a spelling added to its glyph) shows as <em>changed by you since</em> and stays as you saved it.</li>
          <li>Check the result in Layouts and Build & test, adjust, then Save.</li>
          <li><strong>Build candidate</strong> runs the tests, builds the font, writes the version and the changelog entry (it starts with any code changes queued under <em>Unreleased</em> in <code>CHANGELOG.md</code>), and tags <code>v3.200-rc.1</code>. It also freezes the released version's page, <code>jianzipufont.com/v3.100</code>: the font page as visitors last saw it, with the glossary last published for that font written in (no drafts, no feedback form) and its own copy of that font. It goes live with the release; the new version's own address, which its release notes link, shows the live page until the next release freezes it. GitHub publishes the candidate as a pre-release, and the requests' authors get an email. On the font page, the drafts whose glyphs are all in the candidate turn to <strong>In release 3.200</strong>, with a link to the test font. The candidate also gets a glossary page of its own, the font site with <code>?rc=3.200-rc.1</code> (the Release screen links it): the saved glossary drawn with the candidate's font, the rows whose glyphs are new in it marked <strong>new</strong>. The preview page, <code>jianzipufont.com/vnext</code>, draws with the newest candidate's font and its Download gives that font, until the release is published: send that to people who should try the candidate (for a candidate built before this, <strong>Put 3.200-rc.1 there</strong>). Open the pull request from there. If testers find a problem, fix it and build again (<code>rc.2</code>).</li>
          <li>Merge the pull request on GitHub with <strong>Create a merge commit</strong> (not squash or rebase, which would leave the candidate's tag off main), then <strong>Publish</strong>: main is tagged <code>v3.200</code>, GitHub publishes the release with the font attached, jianzipufont.com serves the new font, and the requests become <strong>Released</strong>. The published glossary is written again for the new font, so rows that waited for its glyphs show now. In Review's <strong>Feedback</strong>, set the requests for the characters it brings to <strong>Done</strong>, and <strong>Email them an update…</strong> (From, then the button) to tell the people who asked.</li>
        </ol>
        <p>Version numbers have a three-digit minor part (3.100, 3.200, 3.201), because the font stores the version as a number. Raise the first number only when existing documents would look different or break.</p>
        <p>The full process, with testing a candidate and what to do when a step fails, is in <code>docs/maintainers/releasing.md</code> in the repository.</p>
      </section>

      <!-- ─────────────────────────────────────────────── -->
      <section id="keys">
        <h2>Keyboard shortcuts</h2>
        <table class="ref keys">
          <tbody>
            <tr><th colspan="2">Everywhere</th></tr>
            <tr><td><kbd>⌘S</kbd></td><td>Save</td></tr>
            <tr><td><kbd>⌘Z</kbd> / <kbd>⇧⌘Z</kbd></td><td>Undo / redo (not while typing in a field)</td></tr>
            <tr><th colspan="2">Glyphs → List view</th></tr>
            <tr><td><kbd>Enter</kbd> / <kbd>⇧Enter</kbd></td><td>Keep the cell, move down / up</td></tr>
            <tr><td><kbd>Tab</kbd></td><td>Next cell; accepts a suggestion in an empty Latin Entry</td></tr>
            <tr><td><kbd>Esc</kbd></td><td>Put the old value back</td></tr>
            <tr><th colspan="2">Layouts</th></tr>
            <tr><td><kbd>Tab</kbd> / <kbd>⇧Tab</kbd></td><td>Next / previous part</td></tr>
            <tr><td>arrows (<kbd>⇧</kbd> × 10)</td><td>Nudge the selected part's gap</td></tr>
            <tr><td><kbd>b</kbd></td><td>Show or hide boxes</td></tr>
            <tr><td><kbd>⇧1</kbd>, <kbd>+</kbd>, <kbd>−</kbd></td><td>Fit, zoom in, zoom out</td></tr>
            <tr><td><kbd>⌫</kbd></td><td>Delete the selected rule arrow</td></tr>
            <tr><th colspan="2">Glyph editor</th></tr>
            <tr><td><kbd>⌘S</kbd>, <kbd>⌘Z</kbd></td><td>Save the glyph, undo in the glyph</td></tr>
            <tr><td><kbd>⌘C</kbd> <kbd>⌘X</kbd> <kbd>⌘V</kbd></td><td>Copy, cut and paste the selected shapes</td></tr>
            <tr><td><kbd>V</kbd> <kbd>P</kbd> <kbd>⇧P</kbd> <kbd>R</kbd> <kbd>O</kbd> <kbd>T</kbd> <kbd>H</kbd> <kbd>Z</kbd></td><td>Select, Pen, Pencil, Rectangle, Ellipse, Text, Hand, Zoom</td></tr>
            <tr><td><kbd>D</kbd> <kbd>G</kbd> <kbd>L</kbd></td><td>Reference dot, compare glyph, last saved</td></tr>
            <tr><td><kbd>⇧1</kbd> / <kbd>⇧0</kbd> / <kbd>⇧2</kbd></td><td>Fit / 100% / fit the selection</td></tr>
            <tr><td><kbd>⇧G</kbd></td><td>Grid</td></tr>
            <tr><td><kbd>⌥⌘O</kbd></td><td>Outline lines</td></tr>
            <tr><td>drag just outside a box corner (<kbd>⇧</kbd> 15° steps)</td><td>Turn the picked shapes, points or references</td></tr>
          </tbody>
        </table>
      </section>

      <!-- ─────────────────────────────────────────────── -->
      <section id="trouble">
        <h2>When something looks wrong</h2>
        <dl class="panels">
          <dt>A character shows in red</dt><dd>The font doesn't have it yet: a new glyph or spelling isn't in a build. <strong>Build font</strong> again. The live previews (Try it, Check the glossary, and Live preview in Build & test) don't need a Build for a new glyph or spelling: they draw a new glyph in from its drawing and copy a new Chinese character from the base font. There, red means a character not even the base font has.</dd>
          <dt>The live preview and the font differ</dt><dd>The live preview includes unsaved changes; the font is only what was saved when it was built. Save and build.</dd>
          <dt><I.Warn class="inl badge-warn" aria-label="warning" /> under a word</dt><dd>Some parts of the word matched no word type, so the font won't place them; hover over the warning, or tap it, for which glyph and why. A new glyph in no area: add it to one in Layouts › Area Properties (Glyphs › Unassigned lists them). Otherwise check the spelling, or the word type's parts in Layouts.</dd>
          <dt>Save is waiting</dt><dd>A spelling clashes with another glyph's or isn't valid. <strong>Show them</strong> lists the cells to fix.</dd>
          <dt>A new glyph never appears in words</dt><dd>It needs an area (<strong>Unassigned</strong> in Glyphs) and at least one spelling.</dd>
          <dt>The build failed</dt><dd>The first error is shown above the build log; the log has the rest. <a href="#messages-build">Messages and errors</a> lists the usual ones and their fixes.</dd>
        </dl>
      </section>

      <!-- ─────────────────────────────────────────────── -->
      <section id="messages">
        <h2>Messages and errors</h2>
        <p>What the Builder's messages say, word for word, and what to do about each. Words in <em>italics</em> stand for a name or number that changes.</p>

        <h3 id="messages-signin">Signing in</h3>
        <dl class="panels messages">
          <dt>“This email isn't on the pilot list”</dt><dd>That address wasn't invited: the online Builder is for a few invited testers. If you were invited at another address, use that one; otherwise press <strong>Ask for an invite</strong>.</dd>
          <dt>“This sign-in link has expired”</dt><dd>A link works once, for an hour, in the browser you asked for it from. Press <strong>Email me a new link</strong> and open the new one in the same browser.</dd>
          <dt>“We can't reach the sign-in service right now. Try again in a minute.”</dt><dd>The sign-in service isn't answering. Check your connection and send the link again in a minute. “The sign-in service isn't answering. Try again in a minute.” is the same thing, seen from the server.</dd>
          <dt>“For security purposes, you can only request this after <em>n</em> seconds.”</dt><dd>Links were asked for too quickly (the sign-in service's own words; “Email rate limit exceeded” is another). Wait, then send again.</dd>
          <dt>“You've been signed out. Your unsaved changes are kept in this browser.”</dt><dd>The sign-in ran out. Press <strong>Sign in again</strong> and open the emailed link; your changes are still there afterwards. “Sign in first.” means the same.</dd>
          <dt>“Sign-in is not set up on this server.”</dt><dd>The server has no sign-in settings. Only whoever runs it can fix this (<code>SUPABASE_URL</code> and <code>SUPABASE_ANON_KEY</code>).</dd>
        </dl>

        <h3 id="messages-draft">Your draft (online)</h3>
        <dl class="panels messages">
          <dt>“Your draft isn't saved. We can't reach the server.”</dt><dd>You're offline, or the server can't be reached (the header says <strong>Not saved · offline</strong>). Your changes are kept in this browser and save by themselves when the connection is back; <strong>Try again</strong> retries now. Don't clear the browser's data or close a private window meanwhile.</dd>
          <dt>“Your draft isn't saved. The server turned it down: …”</dt><dd>The connection works, but the draft storage said no; the reason follows. Your changes are kept in this browser. Press <strong>Try again</strong>; if it fails again, <strong>Export my draft</strong> to keep a copy and <strong>Send feedback</strong> with the reason.</dd>
          <dt>“The Builder is taking a break: we can't reach it right now. Your saved draft is safe.”</dt><dd>The Builder's server didn't answer while loading; the reason is in brackets at the end. Press <strong>Retry</strong> in a minute.</dd>
          <dt>“Your draft was saved by a newer version of the Builder than this page. Reload the page to get it.”</dt><dd>You (or another tab) used a newer Builder since this page loaded. <strong>Reload the page</strong>.</dd>
          <dt>“Your saved draft can't be opened: … It is still stored and nothing has been changed.”</dt><dd>The stored draft is damaged; the reason follows. Retrying won't help, and nothing is lost yet: <strong>Send feedback</strong> so it can be recovered.</dd>
          <dt>“Your draft was saved somewhere else”</dt><dd>Another tab or computer saved (or discarded) your draft after you opened it here. Pick the version that stays; <strong>Export this one first</strong> keeps a copy of this tab's.</dd>
          <dt>“Restored <em>n</em> changes from your last visit that hadn't reached your draft.”</dt><dd>Edits from last time that hadn't been saved yet. <strong>Save them</strong> or <strong>Discard them</strong>. On your own computer it reads “Restored unsaved changes from your last session.”</dd>
          <dt>“This Builder is read-only: your changes are kept in your own draft.”</dt><dd>The page is an old copy of the Builder. Reload it.</dd>
        </dl>

        <h3 id="messages-saving">Saving</h3>
        <dl class="panels messages">
          <dt>“Save is waiting”</dt><dd>Some spellings would stop the font from building; the dialog lists them. <strong>Show them</strong> opens <a href="/glyphs?view=typing&f=attention">Glyphs → List view</a> at the cells to fix, or <strong>Undo last change</strong>. Your changes are kept meanwhile.</dd>
          <dt>“design.json changed on disk” / “components.csv changed on disk”</dt><dd>On your own computer: the file changed since you opened it (a git pull, another tab, an editor). <strong>Export mine first</strong>, then <strong>Reload from disk</strong>; or <strong>Overwrite</strong> if yours should win.</dd>
          <dt>“Not saved: …”</dt><dd>On your own computer: the server couldn't write a file; the reason follows (“Not saved: <em>name</em>.svg: …” for a glyph file). Your changes are still here. Fix the cause, then <strong>Try again</strong>. “Not saved: can't reach the web server” means the server stopped: start it again (below) and press <strong>Try again</strong>.</dd>
          <dt>“Can't reach the web server. Run: cd builder && python3 -m jzpbuild.webserver”</dt><dd>On your own computer: the Builder's server isn't running. Start it with that command and reload.</dd>
          <dt>“This Builder only answers on localhost.”</dt><dd>Open it at <code>http://127.0.0.1:5713</code>, or start the server with <code>--host</code> and the address you use.</dd>
          <dt>“unknown endpoint <em>path</em>”</dt><dd>The page and the server are different versions. Restart the server and reload.</dd>
        </dl>

        <h3 id="messages-typing">Spellings</h3>
        <dl class="panels messages">
          <dt>“<em>k</em>” types 2 glyphs (<em>a, b</em>). A spelling can make only one glyph.</dt><dd>A clash (under the cell: “already used by …”): two glyphs share a spelling, and Save waits until it's fixed. Give one of them another spelling. If one is the vertical form of the other, link them in <strong>Vertical form</strong> instead of repeating the spelling.</dd>
          <dt>“start with a letter: a leading digit is read as a string or position number”</dt><dd>A Latin Entry must start with a letter; digits at the start mean strings and hui.</dd>
          <dt>“use only letters a–z, A–Z, digits, [ and ]”</dt><dd>Latin entries take no accents or other symbols. A space separates two spellings, so it can't be inside one.</dd>
          <dt>“alone it marks a position; it can't type a glyph”</dt><dd>点, 點, 徽, 。 and ， on their own are kept for position numbers. In the Save is waiting list: “<em>x</em>” alone marks a position; it can't type a glyph.</dd>
          <dt>“Chinese characters and Chinese punctuation (【 】 《 》…) only”</dt><dd>The 简体 and 繁體 columns take Chinese characters and Chinese punctuation, not Latin letters or digits. A space separates two spellings (<code>牽 牽甲</code>); with several, the message starts with the one that's wrong.</dd>
          <dt>“… is read by the font itself (a position, a comma, the vertical colon or the chord bar), so a spelling can't hold it”</dt><dd>。 ， ： ｜ already mean something when typed (。 a position like 点, ， a separator, ： the start of vertical text, ｜ a chord's divider), so a glyph can't take them as a spelling.</dd>
          <dt>“<em>name</em> doesn't exist” / “Vertical form <em>name</em> doesn't exist.”</dt><dd>The Vertical form names a glyph with no drawing and no area. Make that glyph first, or fix the name.</dd>
          <dt>“… isn't a glyph's spelling: check the spellings, or give the glyph name.”</dt><dd>From <strong>+ Add</strong> in the Glossary view: part of what you typed doesn't become a glyph. Check that each glyph has that spelling, type it another way (in Latin: <code>:shaoxi</code>), or give the glyph's name (<code>lg_gou</code>).</dd>
          <dt>“… isn't in the font yet (Build font once, or add the base font), so it can't be typed in Chinese here: type it in Latin (:shaoxi), or give the glyph name.”</dt><dd>The characters aren't in the font this Builder types with yet. Type it in Latin or by the glyph's name, or <strong>Build font</strong> once and try again.</dd>
          <dt>“<em>example</em> doesn't type <em>glyph</em> (…): an example has the row's glyph in it.”</dt><dd>From an Example line: the example you typed doesn't contain the row's glyph (or a word's glyphs), so it isn't an example of that row. Put the glyph in (its spelling, typed as in the font).</dd>
          <dt>“The ASCII example can't be made automatically, since <em>part</em> has no ASCII spelling yet: click it to type it yourself.” (or Chinese)</dt><dd>A glyph in the example can be typed only one way so far, so the Builder couldn't write the other line, which stays as it was. Click that line and type it yourself, or give the glyph a spelling in that language. An example can hold several words, separated by a space (<code>名九勾三 推出</code>): the space stays as it is in both lines.</dd>
          <dt>“<em>lun</em> without the colon types <em>lg_lun</em>; its vertical form, <em>md_lun</em>, needs the colon, so the page keeps <em>:lun</em>.” (or “… isn't set vertically, so the page keeps …”)</dt><dd>You edited a row in the Glossary view and left the colon out, but the font needs it for what that row shows: <code>lun</code> on its own is the right hand's 轮, and only <code>:lun</code> gives the vertical 轮. The row keeps the colon on the page. A glyph that only a vertical word can hold (打圆, 滚, 上…) needs none, and shows without it.</dd>
          <dt>“<em>中文 line</em> and <em>ASCII line</em> type different glyphs: click a line to fix it.”</dt><dd>A row's example, in the Glossary view: its two lines don't type the same glyphs, so someone copying one from the page gets something else. The Builder checks every example this way as it draws them. Usually a number: after a finger, two Chinese numerals, or a numeral and 半, read as a decimal position (名十二 is 名 and 10.2, 名九半 is 名 and 9.5), so write 名十二徽 or 名九，半轮; the Builder adds the 徽 or the comma itself when it makes the Chinese line. Click the line that's wrong and type it again.</dd>
          <dt>“Delete or move its subtitles first.”</dt><dd>A section title is deleted only once it holds no subtitle: delete each of them first.</dd>
          <dt>“It has <em>n</em> rows: move or remove them first.”</dt><dd>A subtitle is deleted only once it's empty, so no row is lost by accident: drag its rows to another subtitle, or remove them.</dd>
          <dt>“<em>where</em> points to the footnote [^2], which the glossary's footnotes don't have: add a line [^2]: … to the foot of the page in Glyphs > Glossary.”</dt><dd>From <strong>Check the glossary…</strong> and <strong>Publish glossary</strong>: a description or a definition has <code>[^2]</code>, but Foot of the page, at the end of Glyphs → Glossary, has no line starting <code>[^2]:</code>, so the page shows <code>[^2]</code> as typed. Add the footnote, or fix the label. In the Glossary view it reads “<em>where</em> points to [^2], which isn't a footnote here: the page shows it as typed. Add a line [^2]: … to the foot of the page.”</dd>
          <dt>“<em>title</em> isn't under a section title, so the page doesn't show it: put it under one in Glyphs > Glossary.”</dt><dd>From <strong>Check the glossary…</strong>: a subtitle no section title holds (one whose section title was skipped in Review, say). The Glossary view lists it under <em>Not under a section title</em>; pick one there.</dd>
          <dt>“<em>name</em> is in <em>section</em> already.”</dt><dd>A section has one row per glyph or word. Move the row that's there, or pick another section.</dd>
          <dt>“<em>name</em> isn't in the glossary, so the glossary check reports it.”</dt><dd>From List view's Glossary column: the glyph has spellings and no section shows it. Pick a section and <strong>Add</strong>, or a hidden one to leave it off the page on purpose; or drag it from <strong>Not in the glossary</strong> at the top of the Glossary view.</dd>
          <dt>“The glossary can't be made, so a release would stop here.”</dt><dd>From <strong>Check the glossary…</strong>: the glossary and the spellings disagree, and the message after it says how. Usually a glyph in a section has no ASCII or Chinese spelling for its example; fix the spelling or the row in the Glossary view, then <strong>Check again</strong>.</dd>
          <dt>“waits for <em>glyph</em>” / “<em>N</em> rows wait for the font.”</dt><dd>In the Glossary view, Review and publish and Check the glossary: the row names a glyph this font hasn't got. Usually its glyph waits for the next release: the font page shows the row as a draft, with a picture, until then, and types it by itself afterwards. If the glyph was renamed or deleted instead, edit the row or remove it.</dd>
          <dt>“In <em>subtitle</em> (<em>id</em>), row <em>2</em>, <em>name</em>: its definition is <em>2100</em> characters, and the most is 2000: shorten it. Fix it in Glyphs > Glossary.”</dt><dd>From <strong>Review and publish…</strong> or <strong>Check the glossary…</strong>: one row can't be written for the page, and the message says which subtitle and row. A definition holds up to 2000 characters (the Glossary view marks a longer one under its box; the page shows a definition taller than 3 lines folded, with More), an example up to 200, and a word up to 12 glyphs. Fix that row, Save, and publish again. Nothing was published.</dd>
          <dt>“The glossary was saved somewhere else since you opened it.”</dt><dd>Another admin, or another tab, saved the glossary after you opened it. Choose <strong>Load that version</strong> (your glossary changes here go) or <strong>Keep this one</strong> (yours is saved on top). The other one stays in <strong>History…</strong> either way.</dd>
          <dt>“The glossary table is missing: run supabase/010_glossary.sql in the Supabase SQL editor.”</dt><dd>The glossary is kept in Supabase, and this project hasn't got its table or its bucket yet. Run that file once (<code>docs/maintainers/setup.md</code>), then Save again. Until then the Glossary view shows the repository's copy.</dd>
          <dt>“Tagged <em>v3.400-rc.1</em>, but its pages weren't put up: …”</dt><dd>From <strong>Build candidate</strong>: the candidate is built and tagged, but its font on the preview page (<code>/vnext</code>) or its glossary page (<code>?rc=3.400-rc.1</code>) couldn't be stored. Check you're signed in as an admin and that <code>supabase/010_glossary.sql</code> has been run, then press <strong>Put 3.400-rc.1 there</strong> on the Release screen, or build the next candidate, which puts its own pages up.</dd>
          <dt>“main can't be merged into next: <em>files</em> changed on both. Nothing was merged.”</dt><dd>From <strong>Switch to Next</strong> or <strong>Start release</strong>: main and Next both changed the same lines of a font file since they last met, usually a release that adjusted a change after it left Next. Merge them by hand (<code>docs/maintainers/releasing.md</code>, “When main and Next clash”), then try again.</dd>
          <dt>“Next carries only font files, and these aren't: …”</dt><dd>From <strong>Add to Next</strong>: files other than the design are changed on the branch <code>next</code>. Builder code goes to main on its own branch and comes into Next when main is merged in; put the change aside (<code>git stash</code>) and add again.</dd>
          <dt>“Your next and GitHub's have gone different ways.”</dt><dd>From <strong>Switch to Next</strong>: the branch <code>next</code> on your computer and on GitHub each have commits the other lacks. Run <code>git pull</code> on <code>next</code>, fix any clash, then switch again.</dd>
          <dt>“Supabase doesn't know the status In Next yet: run supabase/014_next.sql.”</dt><dd>From <strong>Add to Next</strong>: Next was pushed, but the requests couldn't be marked In Next. Run <code>supabase/014_next.sql</code> in the Supabase project's SQL editor, then <strong>Add to Next</strong> again: with nothing new to push, it just marks them.</dd>
          <dt>“<em>3.400-rc.1</em> wasn't put on the preview page: …”</dt><dd>From <strong>Put … there</strong> on the Release screen. Check you're signed in as an admin and on the release branch (its <code>site/JianZiPu.ttf</code> is the candidate's font).</dd>
          <dt>“joins <em>a</em> + <em>b</em>: typing <em>ab</em> gives this glyph instead of …”</dt><dd>A warning: the spelling is two other spellings run together, so typing it no longer gives those two. Save still works; change it unless that's what you want.</dd>
          <dt>Typing “<em>x</em>” gives <em>a + b</em>, not <em>glyph</em>.</dt><dd>Typed alone, the spelling makes something else, because a longer or earlier spelling catches it. Change this spelling or the one that catches it. Save still works. With several, the banner counts them (“<em>N</em> spellings type something else”); its <strong>Show</strong> lists them in List view under Needs attention.</dd>
          <dt>“not in the font yet. It arrives with the next Build.”</dt><dd>The spelling uses a Chinese character the font doesn't have yet, and this Builder has no base font (<code>src_font/TW-Kai-98.ttf</code>) to copy it from: a Build adds it once the base font is there. Where the base font is (online, and on your own computer once you've copied it in), previews copy new characters in themselves, like new glyphs.</dd>
          <dt>“the base font (TW-Kai) doesn't have this character, so the font can't type it.”</dt><dd>The base font has no such character, so no Build can add it either. Use another spelling, or ask for the character to be drawn as a glyph of its own.</dd>
          <dt>“<em>name</em> has no drawing yet, so it can't be previewed. Draw it in the glyph editor.”</dt><dd>The glyph has spellings but no drawing, so there's nothing to type it into. Draw it, or <strong>Replace…</strong> it with a file; once it has a drawing, Try it and Check the glossary use it without a Build.</dd>
          <dt>“Build the font once to preview spellings.”</dt><dd>Try it needs one build first: <strong>Build font</strong>.</dd>
          <dt>“Can't read <em>file</em>: no glyph_name column”</dt><dd>A spellings CSV needs a header row that includes <code>glyph_name</code>. <strong>Export spellings (CSV)</strong> gives a file of the right shape to start from.</dd>
        </dl>

        <h3 id="messages-editor">The glyph editor</h3>
        <dl class="panels messages">
          <dt>“Saved inputs/svg/<em>name</em>.svg · Layouts and the Tester use it now; the font needs a Build.” / “Saved <em>name</em> to your draft · …”</dt><dd>The glyph is saved (to the file on your own computer, to your draft online). The font shows it after the next <strong>Build font</strong>.</dd>
          <dt>“<em>name</em> is in your draft, not saved yet: …”</dt><dd>Online: the outline is in your draft, but the draft itself didn't save; the reason follows (spelling problems to fix first, offline, or the server turned it down). It's kept in this browser, and the banner at the top says what to do.</dd>
          <dt>“<em>name</em>.svg already exists on disk.” / “<em>name</em> already exists.”</dt><dd>A new glyph's name is taken. Open that glyph instead, or pick another name.</dd>
          <dt>“<em>name</em>.svg changed on disk”</dt><dd>Someone, or another tab, wrote the file since you opened it. <strong>Compare</strong> shows the disk version as a dashed outline; then <strong>Load disk version</strong> or <strong>Overwrite with mine</strong>.</dd>
          <dt>“the glyph is empty” / “Empty: nothing to save yet”</dt><dd>There is nothing to save: draw or import something first.</dd>
          <dt>“Sticks out of the box”</dt><dd>Part of the drawing is outside the glyph's box, and Layouts places glyphs by their box. <strong>Fit to box</strong> or <strong>Center</strong> in the Selection panel, or change the area's box size in Layouts → Area Properties.</dd>
          <dt>“<em>n</em> open lines: outlined on save”</dt><dd>Pen or Pencil lines that aren't filled shapes yet. <strong>Outline now</strong>, or let Save do it.</dd>
          <dt>“<em>n</em> specks under 6 units”</dt><dd>Tiny bits, usually left by tracing. <strong>Remove them</strong>.</dd>
          <dt>“the SVG needs a viewBox (or width and height)”</dt><dd>The SVG file has no size. Export it again from the drawing program with a size or artboard.</dd>
          <dt>“Unable to convert to picosvg: BadElement: …”</dt><dd>The SVG holds something that isn't a shape, most often text. Convert text to outlines (paths) in the drawing program and import again.</dd>
          <dt>“syntax error: line <em>n</em>, column <em>n</em>”</dt><dd>The file isn't a valid SVG. Export it again from the drawing program.</dd>
          <dt>“glyph names use letters, digits, '_', '-' and '.', e.g. md_9 or lg_gou”</dt><dd>Rename the glyph with only those characters (the new-glyph dialog says “Letters, digits, _ - and . only.”).</dd>
          <dt>“TW-Kai has no <em>字</em>. A simplified character may be there in its traditional form.”</dt><dd>The Text tool's font hasn't got that character, so it's left out. TW-Kai is a traditional font: type the traditional form (这 → 這), or draw the character another way.</dd>
          <dt>“The base font isn't here: copy TW-Kai-98.ttf into builder/src_font/.”</dt><dd>On your own computer, the Text tool reads the base font, which isn't in the repository. Copy <code>TW-Kai-98.ttf</code> into <code>builder/src_font/</code> (the font build needs it there too) and type again.</dd>
          <dt>“Can't trace <em>file</em>: it isn't an image this browser can read. Try a PNG or JPEG.”</dt><dd>The file isn't an image, or is a kind the browser can't open (HEIC, TIFF, PDF…). Save it as PNG or JPEG and open that. “trace failed: …” means the image opened but couldn't be traced: try another image or a different Threshold.</dd>
        </dl>

        <h3 id="messages-layouts">Layouts and areas</h3>
        <dl class="panels messages">
          <dt>“Not placed: <em>part</em> has no vertical rule in this shape”</dt><dd>Nothing tells the part where to sit in this word, so it's drawn at 0 in a red dashed box. Select it and add a rule in Spacing. If it already has one, look at the rule's rows: when none matches the glyphs in this word and there's no “otherwise” row, the rule doesn't apply. Add an otherwise row, or one for these glyphs.</dd>
          <dt>“<em>n</em> skipped” / “Why <em>n</em> shapes are skipped”</dt><dd>Some combinations of parts get no positioning rule, so the font won't place those words. The list gives the reason for each; usually “no rule row for … and no "otherwise"”: add an otherwise row to that rule.</dd>
          <dt>“no unconditional last entry; words whose glyphs match no entry are not positioned”</dt><dd>In Font budget: a spacing rule has only rows for particular glyphs. Add an otherwise row.</dd>
          <dt>“Can't attach <em>A</em> to <em>B</em>: <em>B</em> is already placed relative to <em>A</em>”</dt><dd>That would go round in a circle. Attach the other way round, or remove the existing rule first.</dd>
          <dt>“Can't delete <em>area</em>”</dt><dd>Only an empty area that no word type uses can be deleted. The banner lists what's left: remove its glyphs, and take it out of those word types in Structure (Advanced).</dd>
          <dt>“The font can't be built from this design: …”</dt><dd>The design names something that isn't there any more, such as “standard/hui: unknown area 'x'”, usually after an edit, an import or a merge renamed or removed an area or a part. The banner's <strong>Undo</strong> button takes back the last change; or fix the named word type in Layouts with <strong>Advanced</strong> on.</dd>
          <dt>“Couldn't check the design: …”</dt><dd>The server didn't answer the check run after each edit. <strong>Check again</strong>; if the server stopped, start it again.</dd>
          <dt>“"<em>x</em>" is already a word type.” / “"<em>x</em>" can't be an id: use letters, digits and _ only, starting with a letter.”</dt><dd>When adding or duplicating a word type: the question asks again with the reason. Type another id, or Cancel.</dd>
        </dl>

        <h3 id="messages-build">Build & test</h3>
        <dl class="panels messages">
          <dt>“ValidationError: input validation failed”</dt><dd>The lines under it name the problem; usually a spelling claimed by two glyphs (“latin spelling 'k' is claimed by multiple glyphs”). Fix it in <a href="/glyphs?view=typing&f=attention">Glyphs → List view</a> and build again.</dd>
          <dt>“FeatureLibError: The following glyph names are referenced but are missing from the glyph set”</dt><dd>A spelling names a glyph that has no drawing, or a vertical form is missing. Draw or import that glyph, or remove its spellings.</dd>
          <dt>“FileNotFoundError: … src_font/TW-Kai-98.ttf”</dt><dd>The base font is missing. On your own computer, copy <code>TW-Kai-98.ttf</code> into <code>builder/src_font/</code> (it isn't in git). Online, the server couldn't fetch it: send <strong>Feedback</strong>.</dd>
          <dt>“a build is already running” / “Another font is being built right now; try again in a minute.” / “You just built a font; try again in <em>n</em> seconds.”</dt><dd>Builds run one at a time, with a short pause between yours online. Wait, then <strong>Build font</strong> again.</dd>
          <dt>“no build <em>id</em> (builds live only while this server runs)” / “could not load build …”</dt><dd>Builds are kept only until the server restarts. Build again.</dd>
          <dt>“too many words (<em>n</em>); at most 2000 at a time”</dt><dd>Test fewer words at once.</dd>
          <dt>“Something went wrong on the server. Try again, or send feedback.”</dt><dd>An error the server didn't expect. Try again; if it happens again, send <strong>Feedback</strong> saying what you did just before.</dd>
        </dl>

        <h3 id="messages-review">Drafts, review and import</h3>
        <dl class="panels messages">
          <dt>“<em>file</em> isn't a Builder draft: it has no manifest.json.”</dt><dd>The .zip wasn't made by <strong>Export my draft</strong>. A design file goes in through <I.More class="inl" aria-label="More" /> → <strong>Import…</strong> instead.</dd>
          <dt>“This draft was made with a newer Builder. Update this Builder first.”</dt><dd>On your own computer: pull the latest code, rebuild the app (<code>npm run build</code> in <code>app/</code>) and restart the server.</dd>
          <dt>“That file is not a .zip.” / “… in the zip is not valid JSON.” / “The draft has no usable design.json.” / “The draft lists … but has no file for it.”</dt><dd>The file is damaged or was changed by hand. Ask for a fresh export.</dd>
          <dt>“Pick <em>n</em> conflicts first”</dt><dd>Apply waits until every <span class="pill danger"><I.Problem size={14} />Conflict</span> has a side picked.</dd>
          <dt>“This isn't a Builder design file (needs version 2, layouts[] and areas&#123;&#125;).”</dt><dd><strong>Import…</strong> takes a design.json exported by the Builder.</dd>
          <dt>“Couldn't reach the form service. Check your connection and try again.” / “Not sent: …”</dt><dd><strong>Feedback</strong> or <strong>Ask for an invite</strong> didn't go. Check your connection (an ad blocker can stop it too) and send again.</dd>
          <dt>“Supabase has no feedback table yet: run supabase/006_feedback.sql.”</dt><dd>Review's <strong>Feedback</strong> reads the font page's messages from Supabase, and that table isn't there yet. Run <code>supabase/006_feedback.sql</code> (then 007, 008 and 009) in the SQL editor of the Supabase project.</dd>
          <dt>“Glossary ID, Example and Comments need three new columns in Supabase: run supabase/012_feedback_table.sql in its SQL editor, then reload.”</dt><dd>Review › Feedback's glossary row, example and comments are kept in columns the feedback table gets from <code>supabase/012_feedback_table.sql</code>. Run it in the SQL editor of the Supabase project (it also moves any link already made to a glossary row into the new column), then reload. Until then the rest of Feedback works as before.</dd>
          <dt>“Supabase's feedback table has no glossary ID, example or comments yet: run supabase/012_feedback_table.sql.”</dt><dd>Saving a glossary row, example or comments before that file was run. Run it as above, then save again.</dd>
          <dt>“Supabase doesn't know the status In next release yet: run supabase/013_feedback_next.sql.”</dt><dd>The status In next release came after the feedback table was made. Run <code>supabase/013_feedback_next.sql</code> in the Supabase project's SQL editor, then set it again.</dd>
          <dt>“The glossary bucket doesn't take pictures yet: run supabase/013_feedback_next.sql, then copy again.”</dt><dd>Copy email and Copy HTML put each example's picture in the public <code>glossary</code> bucket (email apps don't load the font, and Gmail and Outlook don't show pictures written into the email itself), which took only the glossary's files before. The same file lets it take pictures: run it, then copy again.</dd>
          <dt>“140 glossary rows have no id yet, so Glossary ID can't list them: a row gets its id when the glossary is saved.”</dt><dd>Review › Feedback links a message to a glossary row by the row's id, and a row gets one the first time the glossary is saved with it. <strong>Give every row an id</strong> beside the message saves the glossary with each row that has none given one (the rows that have one keep it) (online: a new version, noted “Gave every row its id” in History); nothing else changes. With other changes unsaved it waits: save or undo them first.</dd>
          <dt>“Couldn't draw the example word for <em>glyph</em>, so nothing was published. Check that it types in Build & test, then try again.”</dt><dd>From <strong>Publish draft to glossary</strong>: the glyph's glossary row has an example, and the page shows that whole word as the drawing, but the Builder couldn't lay it out (the server didn't answer, or the example doesn't type). Type the example in Build & test's <strong>Test the design</strong>; fix it in Glyphs › Glossary if it doesn't type, then publish again.</dd>
          <dt>“Your Keep / Skip choices on “<em>title</em>” aren't saved on the request yet.”</dt><dd>You chose Keep or Skip (or wrote a reply) on a Change Request and then went to leave it. <strong>Save decisions and leave</strong> saves them as <strong>Save decisions</strong> would; <strong>Leave without saving</strong> drops them, and the request opens with its saved decisions next time.</dd>
          <dt>“Nothing to try: your Builder already has these changes.”</dt><dd><strong>Try in Build & test</strong> found nothing to bring in: every change you're keeping in this request is in your Builder already (it's in the font, or you tried the request before and haven't undone it). Undo the earlier try, or just test it in Build & test as it is.</dd>
        </dl>

        <h3 id="messages-phone">On a phone</h3>
        <dl class="panels messages">
          <dt>“<em>The glyph editor</em> needs a computer. It's made for a mouse and a big screen. Open this page on a computer, or open it here anyway.”</dt><dd>The same note stands in for Review, making a release, and importing and exporting the design. Press <strong>Copy link</strong> and open the link on a computer, or <strong>Open anyway</strong> to use the tool on the phone until you reload the page.</dd>
        </dl>
      </section>
    </article>
  </div>
</div>

<style>
  .page { height: 100%; overflow: auto; }
  .layout { display: grid; grid-template-columns: 200px minmax(0, 720px); gap: var(--space-8); padding: var(--space-7) var(--space-6) var(--space-9); justify-content: center; }
  .toc { position: sticky; top: var(--space-7); align-self: start; display: flex; flex-direction: column; gap: var(--space-1); }
  .toc-title { font: 600 var(--t-panel) var(--font-display); margin: 0 0 var(--space-3); }
  .toc a { display: block; padding: var(--space-2) var(--space-4); border-left: 2px solid transparent; color: var(--ink-muted); text-decoration: none; }
  .toc a:hover { color: var(--ink); background: var(--bg-hover); }
  .toc a[aria-current="true"] { color: var(--ink); border-left-color: var(--sel-border); background: var(--sel-bg); }
  article { font-size: var(--t-body); line-height: 22px; }
  h1 { margin: 0 0 var(--space-4); }
  .lede { font-size: var(--t-panel); line-height: 24px; color: var(--ink-muted); margin: 0 0 var(--space-7); }
  section { padding-top: var(--space-6); margin-bottom: var(--space-7); border-top: 1px solid var(--border); scroll-margin-top: var(--space-5); }
  h2 { margin: 0 0 var(--space-4); }
  h3 { margin: var(--space-6) 0 var(--space-3); }
  p { margin: 0 0 var(--space-4); }
  ul { margin: 0 0 var(--space-4); padding-left: var(--space-6); }
  li { margin-bottom: var(--space-2); }
  code { font: var(--t-label) var(--font-mono); background: var(--bg-panel); border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 0 4px; white-space: nowrap; }
  dl { margin: 0 0 var(--space-4); display: grid; grid-template-columns: max-content 1fr; gap: var(--space-3) var(--space-6); }
  dt { font-weight: 600; }
  dd { margin: 0; }
  table.ref { width: 100%; border-collapse: collapse; margin: 0 0 var(--space-5); }
  table.ref th, table.ref td { text-align: left; vertical-align: top; padding: var(--space-3) var(--space-4); border-bottom: 1px solid var(--border); }
  table.ref thead th { font-size: var(--t-small); color: var(--ink-muted); }
  table.ref tbody th { width: 150px; font-weight: 600; }
  table.ref td:first-child { white-space: nowrap; }
  table.keys th[colspan] { padding-top: var(--space-5); font: 600 var(--t-panel) var(--font-display); }
  figure { margin: var(--space-5) 0 var(--space-6); }
  figure img { display: block; width: 100%; height: auto; border: 1px solid var(--border); border-radius: var(--radius-md); }
  figcaption { margin-top: var(--space-3); font-size: var(--t-label); color: var(--ink-muted); }
  .banner { margin-top: var(--space-5); flex-wrap: nowrap; }
  .banner > div { flex: 1; min-width: 0; }
  .miss { color: var(--status-danger); }
  dt[id] { scroll-margin-top: var(--space-5); }
  /* messages are long: the quote above, what to do below */
  dl.messages { grid-template-columns: minmax(0, 1fr); gap: var(--space-1); }
  dl.messages dd { margin-bottom: var(--space-4); }
  h3[id] { scroll-margin-top: var(--space-5); }
  dt:target, dt:target + dd { background: var(--sel-bg); }
  .otp { display: none; }
  @media (max-width: 759.98px) {
    .layout { grid-template-columns: minmax(0, 1fr); gap: var(--space-5); padding: var(--space-5) var(--space-5) var(--space-8); }
    .toc { display: none; }
    /* "On this page": one sticky line with the current section; the list drops down over the text */
    .otp { display: block; position: sticky; top: 0; z-index: 3; background: var(--bg-panel); border-bottom: 1px solid var(--border); }
    .otp summary { display: flex; align-items: center; gap: var(--space-4); min-height: var(--control-touch); padding: 0 var(--space-5); cursor: pointer; list-style: none; }
    .otp summary::-webkit-details-marker { display: none; }
    .otp-label { color: var(--ink-muted); }
    .otp-now { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 600 var(--t-panel)/1.2 var(--font-display); }
    .otp-chev { display: inline-flex; margin-left: auto; color: var(--ink-muted); transition: transform 120ms ease-out; }
    .otp[open] .otp-chev { transform: rotate(180deg); }
    .otp nav { position: absolute; left: 0; right: 0; top: 100%; max-height: 65dvh; overflow: auto; display: flex; flex-direction: column; padding: var(--space-2) 0; background: var(--bg-panel); border-bottom: 1px solid var(--border); box-shadow: var(--shadow-float); }
    .otp nav a { display: flex; align-items: center; min-height: var(--control-touch); padding: 0 var(--space-5); border-left: 3px solid transparent; color: var(--ink); text-decoration: none; }
    .otp nav a[aria-current="true"] { border-left-color: var(--sel-border); background: var(--sel-bg); font-weight: 600; }
    section[id], h3[id], dt[id] { scroll-margin-top: calc(var(--control-touch) + var(--space-4)); }
    dl { grid-template-columns: 1fr; gap: var(--space-1); }
    dd { margin-bottom: var(--space-3); }
    table.ref td:first-child { white-space: normal; }
  }
</style>
