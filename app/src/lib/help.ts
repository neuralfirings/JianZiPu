// Help text, written once. HELP_SECTIONS is the help page's contents list (one entry per
// section of routes/help/+page.svelte, in page order). PANEL_HELP is what each dockable panel's
// ? shows; the help page renders the same entries in its Layouts and glyph editor sections, so a
// panel's help is edited here and nowhere else. help.test.ts checks every panel has an entry and
// every link lands. When a feature changes, update its entry here (see CLAUDE.md).
import type { PanelId, EditorPanelId } from './panels.svelte';

export const HELP_SECTIONS: { id: string; title: string }[] = [
  { id: 'start', title: 'Getting started' },
  { id: 'typing', title: 'How words are typed' },
  { id: 'glyphs', title: 'Glyphs' },
  { id: 'editor', title: 'The glyph editor' },
  { id: 'layouts', title: 'Layouts' },
  { id: 'build', title: 'Build & test' },
  { id: 'saving', title: 'Saving and undo' },
  { id: 'draft', title: 'Your draft (online)' },
  { id: 'requests', title: 'Change Requests' },
  { id: 'review', title: 'Reviewing Change Requests' },
  { id: 'release', title: 'Making a release' },
  { id: 'keys', title: 'Keyboard shortcuts' },
  { id: 'trouble', title: 'When something looks wrong' },
  { id: 'messages', title: 'Messages and errors' }
];

/** One panel's help: `html` is trusted, static markup (links, <strong>, <kbd>, <code>). */
export type HelpTopic = { title: string; html: string };
export type PanelHelp<Id extends string> = { section: string; topics: Record<Id, HelpTopic> };

/** The help page anchor for one panel's entry, e.g. #layouts-spacing. */
export const helpAnchor = (section: string, id: string) => `${section}-${id}`;

export const LAYOUTS_HELP: PanelHelp<PanelId> = {
  section: 'layouts',
  topics: {
    types: { title: 'Word types', html: 'Pick the word type to edit: a standard note, a vertical word, the two halves of a chord. Each shows how many positioning rules it makes; <strong>skipped</strong> lists shapes that get no rule. With <strong>Advanced</strong> on you can add, duplicate or delete word types.' },
    structure: { title: 'Structure', html: 'The parts of the word type, in order. Tick a part to include it in the example word and pick which glyph it shows. <strong>anchor</strong> marks the first part of the chain, which carries the word\'s position. With <strong>Advanced</strong> on you can add, remove, reorder and make parts optional or repeating.' },
    pagecenter: { title: 'Page center', html: 'The point on the page that centring aims for, in font units. Every word type that is centred uses it.' },
    budget: { title: 'Font budget', html: 'How many positioning rules each word type makes, and an estimate of their size. The build stores each rule as its own small table, so size is far from a limit (a single lookup can hold 65,535). What to watch is <strong>skipped</strong>: word shapes that get no rule because a part has nothing placing it, so those words won\'t be laid out. The <strong>rules · KB</strong> pill in the header opens this panel; it shows <strong>!</strong> while anything is skipped.' },
    spacing: { title: 'Spacing', html: 'How the selected part sits against the others, vertically or horizontally (the <strong>Vertical</strong> and <strong>Horizontal</strong> tabs). A rule reads as a sentence: "its top edge sits at the bottom of 七 + gap". Rows change the gap when certain glyphs are present; <em>otherwise</em> covers the rest. <strong>+ new rule</strong> picks the glyphs it applies to, and the canvas previews every combination. You can also drag the part on the canvas (on a phone, press and hold it first). A base with an amber link mark is a <strong>shared rule</strong>: written for a whole slot (like the string slot), it places the first part of each of its options that has no rule of its own, so the one-string word and the first of three strings can move together. The selected part uses it because it has none of its own; the note under it names the other parts it places, and <strong>Give … its own</strong> copies it for the selected part, which then moves on its own.' },
    centering: { title: 'Centering', html: 'Which parts the word is centred on, and where. When a word is centred on an axis, the whole word is shifted to the target, so a start height on that axis (marked <strong>*</strong> on the canvas) doesn\'t move it: change the gaps between parts instead, or the target here.' },
    glyphs: { title: 'Area Properties', html: 'An area is a set of glyphs that share a box size and can stand in for each other in a word (all the strings, all the hui numbers…). Here: the box size (type to preview, <kbd>Enter</kbd> applies, <kbd>Esc</kbd> cancels), the word types that use the area, and its glyphs (<strong>Manage</strong> to add or remove). <strong>Delete area</strong> works only on an empty area nothing uses. The <strong>Chord divider</strong> and <strong>Vertical marker</strong> areas also have <strong>Width of |</strong> (or <strong>:</strong>): how far the next part moves after the divider, and the divider\'s own width in the font; it sets the box width too. The dividers have no drawing: <strong>+ Add glyphs</strong> finds them by their symbol (<kbd>|</kbd>, <kbd>:</kbd>, or <kbd>::</kbd> for the marker of a 2 × 2 word, which takes no width).' },
    tester: { title: 'Tester', html: 'Words drawn by the live preview, unsaved changes included. A spacing rule for some glyphs moves only words that use one of them: a rule for 挑 moves <code>\\u3</code> (注 挑三), not <code>\\k3</code> (注 勾三). Type your own, pick a <strong>Sample set…</strong> or <strong>Random</strong>. It works as the glyph editor\'s Tester: <strong>Show cells</strong> rules each word into cells of 1000 units, the room one character takes; the words sit side by side as in running text (hover one for what was typed); click a glyph to outline it and see its name and area, each with <strong>Edit</strong>: the outline, or the word on the canvas with that area open; double-click a glyph to edit its outline. <strong>Build &amp; test</strong> opens the same words next to the built font Words are drawn at their true size, as the font draws them: a five-row vertical word reaches past the line instead of shrinking. While a redraw takes a moment, grey placeholders stand in for the words.' }
  }
};

export const EDITOR_HELP: PanelHelp<EditorPanelId> = {
  section: 'editor',
  topics: {
    selection: { title: 'Selection', html: 'The position and size of what is selected: points (corner, smooth or free; two or more turn by a set amount) or whole shapes (move, scale, turn, centre in the box), or the picked references and compare glyph (turn, or take off). With nothing selected it shows the glyph\'s shape count and its estimated stroke weight.' },
    compare: { title: 'Reference', html: 'Things to measure against while drawing: <strong>Grid by</strong> the area\'s box or a character\'s 1000 × 1000 square (for the grid and the 米字格; the box sits in its middle), a <strong>reference dot</strong> (<kbd>D</kbd>) at the stroke weight to aim for (drag it over the body of a main stroke, not a taper; the number beside it sets the weight for this session), the <strong>Characters</strong> 永 書 鬱 from the base font at size 1000, the font\'s own em (click one to add it as a reference you can drag, turn or scale, again to take it off), another glyph laid over this one (<kbd>G</kbd>), or the last saved outline (<kbd>L</kbd>). <strong>References</strong> lists the characters typed with the Text tool\'s <strong>As reference</strong>: click one to pick it, or remove it. None of these is saved with the glyph.' },
    glyph: { title: 'Glyph', html: 'Which areas the glyph is in (and so its box size), and the file it saves to. The font doesn\'t scale drawings: one whose box isn\'t its area\'s size (350 × 350 in a 660 × 660 area, say) looks right on its own here and comes out about half the size in words, in the Tester as in the font. The panel, the line under the canvas and Checks say so, and <strong>Scale to 660 × 660</strong> scales the drawing into its area\'s box, centred, as one Undo step. Saving isn\'t held up.' },
    typing: { title: 'Typing', html: 'The glyph\'s spellings: what you type to get it, in Latin letters, numbers and symbols, 简体 and 繁體. Two glyphs can\'t share a spelling. The same fields are in <a href="/glyphs?view=typing">Glyphs → List view</a>. Under them, each spelling is typed on its own through the spellings as they are now, saved or not: a check mark when it gives this glyph, a warning (hover it) when it gives something else, most often a clash or a typo. A new glyph or Chinese character is drawn in without a Build. To see the glyph in words, use the Tester.<br><br><strong>Choosing a Latin Entry:</strong> the pinyin without tone marks (<code>fu</code> 拂). Another glyph with the same sound adds its tone number (<code>fu4</code> 復), even when it has the first one\'s tone too (<code>fu2</code> 伏). A third with the same sound and tone adds a letter after the number (<code>fu2b</code>). A variant, written with 乙, 丙, 丁… in 简体 and 繁體 (甲 is the plain one), adds <code>~2</code>, <code>~3</code>, <code>~4</code>… at the very end: <code>an~2</code> 按乙, <code>fu2b~2</code>.' },
    checks: { title: 'Checks', html: 'Problems the build would trip on: an empty glyph, a box that isn\'t its area\'s size, parts outside the box, open lines and specks, each with a button to fix it. <strong>Check as built</strong> runs the same conversion as the font build.' },
    tester: { title: 'Tester', html: 'Words that use this glyph, drawn live as you edit (a Simplify, Merge or Thicken preview too, before you press Apply), so you can see it in context before saving. Type your own too: the words sit side by side as in running text (hover one for what was typed). <strong>Show cells</strong> rules each word into cells of 1000 units, the room one character takes. Click a glyph in a word to outline it and see its name and area, each with <strong>Edit</strong>: its outline, or Layouts with that word and area; double-click it to edit its outline (Back returns here) Words are drawn at their true size, as the font draws them: a five-row vertical word reaches past the line instead of shrinking. While a redraw takes a moment, grey placeholders stand in for the words. A new glyph draws only once it\'s in an area: until then its words are empty, and a note under them says so (<strong>+ Add to area…</strong> in the Glyph panel).' },
    trace: { title: 'Trace', html: 'Turns the image you opened into an outline. Adjust <strong>Threshold</strong> (or <strong>Auto</strong>), specks, corners and simplify, then <strong>Use this outline</strong>. The image stays in your browser. <kbd>Esc</kbd> leaves trace mode.' }
  }
};
