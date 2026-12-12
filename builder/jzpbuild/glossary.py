"""The glossary on the public font page (site/index.html, "6. Glossary"), generated from
site/glossary.json and components.csv so its spellings can't drift from the font's.

The glossary itself is kept online, apart from the font (supabase/010_glossary.sql): admins edit it
in the Builder's Glyphs > Glossary, and Publish glossary stores it, written by fragment() here, where
the page loads it from. site/glossary.json is the repository's copy of the published one (pull(); a
release candidate takes it), and the tables this module writes into the page file are what a reader
without JavaScript and a search engine see. A row whose glyph isn't in components.csv yet waits
(waiting()): the tables leave it out until a release has the glyph.

site/glossary.json lists the sections (by id: "1c"), each with its title, how its table is laid out
(an example word per row, or a vertical table) and its rows in page order. A row is one glyph
({"glyph": "lg_gou"}) or a word written together ({"word": "少息", "glyphs": ["md_shao", "md_xi"]}),
with an optional "meaning". Its ASCII, Chinese and pinyin come from the glyphs' spellings in
components.csv. The Builder edits the rows in Glyphs > Glossary. This module rewrites each table
between `<!-- glossary <id> -->` and `<!-- /glossary <id> -->` in the page; the headings and text
around the tables stay as written.

    python3 -m jzpbuild.glossary            # rewrite the tables
    python3 -m jzpbuild.glossary --check    # exit 1 if a table is out of date or a glyph has no row
    python3 -m jzpbuild.glossary --pull     # first copy the published glossary into site/glossary.json

`check_typing()` (tests/test_glossary.py) also types every example on the page, the lessons
included, through the spellings in components.csv, and reports the ones whose spellings give
different glyphs.
"""

from __future__ import annotations

import argparse
import contextvars
import csv
import html
import json
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path

from . import config

# components.csv's columns (typing_preview.ROW_FIELDS); not imported from there, so the release
# scope check can read the page with the standard library alone
FIELDS = ("glyph_name", "vert_variant", "common", "latin", "latin_alt", "simplified", "traditional", "pinyin")


def is_hidden(sec: dict) -> bool:
    """Left off the page on purpose (its switch is off in the Builder): `"hidden": true`, or the old kind 'hidden'."""
    return bool(sec.get("hidden")) or sec.get("kind") == "hidden"


def default_example(sec: dict) -> tuple[str, str] | None:
    """The section's default example, [ASCII, 中文] templates with {} for each row's glyph (s9{}k3), shown
    by its rows without one of their own; None: each row typed on its own, after a colon where it needs one.
    An older file's "kind" still counts: 'vertical' (or 'hidden') had none, 'usage' always one."""
    if sec.get("kind") in ("vertical", "hidden"):
        return None
    u = sec.get("usage")
    if isinstance(u, (list, tuple)) and len(u) == 2 and all(isinstance(x, str) for x in u) and any(x.strip() for x in u):
        return (u[0].strip(), u[1].strip())
    return ("{}", "{}") if sec.get("kind") == "usage" else None


def effective(sections: dict[str, dict], groups: list[dict]) -> dict[str, dict]:
    """`sections` with every subtitle under a hidden section title hidden too."""
    off = {sid for g in groups if g.get("hidden") for sid in g.get("sections", [])}
    return {sid: ({**sec, "hidden": True} if sid in off else sec) for sid, sec in sections.items()}

BLOCK_RE = re.compile(r"(<!-- glossary (\S+)[^>]*-->)(.*?)(<!-- /glossary \2 -->)", re.S)
INDENT = " " * 8
MAX_MEANING = 2000      # the page shows 3 lines of a definition, then More (its script)
MAX_USAGE = 200
MAX_WORD_GLYPHS = 12
MAX_TITLE = 120
MAX_DESCRIPTION = 4000
MAX_FOOTER = 20000
ID_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,31}")
ALL, NAV, FOOTER = "all", "nav", "footer"   # FOOTER: the footnotes at the foot of the page (footer_html)
SPELLINGS = "spellings"     # the font page's converter (中文 / ASCII buttons in its preview): spelling_table() as JSON
# the footnotes the glossary's text may point to ([^1]): label -> its number, from the footer (notes_of)
_NOTES: contextvars.ContextVar = contextvars.ContextVar("glossary_notes", default={})
# glyphs the page's font sets vertically by themselves, so their spellings need no colon (render, check)
_VO: contextvars.ContextVar = contextvars.ContextVar("glossary_vertical_only", default=frozenset())


def _colon(*glyphs: str) -> str:
    """The colon that starts a vertical word, unless one of its glyphs gets it from the font (shang = :shang)."""
    return "" if _VO.get().intersection(glyphs) else ":"


def vertical_only_for(design: dict | None = None) -> frozenset:
    """The glyphs only a vertical word can place (features.vertical_only_glyphs), for `design` (default the
    file's); the font sets a word holding one vertically without its colon. Empty if it can't be worked out."""
    try:
        from . import features
        from .positioning import schema
        token = features._DESIGN_OVERRIDE.set(schema.parse_design(design)) if design is not None else None
        try:
            return frozenset(features.vertical_only_glyphs())
        finally:
            if token is not None:
                features._DESIGN_OVERRIDE.reset(token)
    except Exception:
        return frozenset()


def site_vertical_only(font: Path | None = None, rows: dict[str, dict] | None = None) -> frozenset:
    """vertical_only_for(), if the page's font (site/JianZiPu.ttf) already sets such a glyph vertically
    without the colon; else nothing (an older font: the page keeps the colon its readers need)."""
    vo = vertical_only_for()
    try:
        import uharfbuzz as hb
        rows = load_rows() if rows is None else rows
        probe = next((first(rows[g], "latin") for g in sorted(vo) if g in rows and first(rows[g], "latin")), None)
        if not probe:
            return frozenset()
        hbfont = hb.Font(hb.Face(hb.Blob.from_file_path(str(font or config.SITE_FONT))))
        buf = hb.Buffer()
        buf.add_str(probe)
        buf.guess_segment_properties()
        hb.shape(hbfont, buf, {"liga": True})
        head = hbfont.glyph_to_string(buf.glyph_infos[0].codepoint) if buf.glyph_infos else ""
        return vo if head == "blank_colon" else frozenset()
    except Exception:
        return frozenset()     # the page's two markers: every section title, subtitle and table; the contents links


class GlossaryError(Exception):
    """site/glossary.json and components.csv don't agree; the message says how."""


@dataclass
class Row:
    ascii: str
    chinese: str
    pinyin: str
    usage: str                  # the Output cell's HTML: the example drawn in the font
    examples: list[list[str]]   # each example's spellings as plain text, to type in check_typing()
    meaning: str = ""           # the row's definition as HTML (meaning_html); a section with any gets a Definition column
    glyphs: tuple[str, ...] = ()  # the glyph(s) the row is for
    typed: list[str] = field(default_factory=list)  # the Input cell: what to type for the Output, one HTML line each
    id: str = ""                # its row's id (r7kq2m): the page's anchor for it, which a reorder leaves alone


@dataclass
class Entry:
    """One row of a section as site/glossary.json lists it: a glyph, or a word (several glyphs)."""
    glyphs: tuple[str, ...]
    word: str = ""              # the word's text (少息); "" for a glyph's row
    meaning: str = ""
    usage: tuple[str, str] | None = None   # its own example word as [ASCII, 中文] templates (a usage section)
    custom: dict | None = None  # a custom row: every cell written by hand (clean_custom), its glyphs what it stands for
    id: str = ""                # its id (ROW_ID), given by the Builder when the glossary is saved

    @property
    def glyph(self) -> str:
        return self.glyphs[0] if self.glyphs else ""   # a custom row may stand for none

    @property
    def name(self) -> str:
        return self.word or self.glyph


def load_rows(path: Path | None = None) -> dict[str, dict]:
    """components.csv's rows by glyph name."""
    with open(path or config.COMPONENTS_CSV, newline="", encoding="utf-8-sig") as f:
        recs = [{k: str(r.get(k) or "").strip() for k in FIELDS} for r in csv.DictReader(f)]
    return {r["glyph_name"]: r for r in recs if r["glyph_name"]}


def load_file(path: Path | None = None) -> dict:
    """site/glossary.json as it is: {"about": [...], "sections": {id: {title, usage?, ..., rows}}}."""
    return json.loads((path or config.GLOSSARY_SECTIONS).read_text(encoding="utf-8"))


def load_sections(path: Path | None = None) -> dict[str, dict]:
    return load_file(path)["sections"]


def load_groups(path: Path | None = None) -> list[dict]:
    """The section titles ("1: Left Hand"), each with its subtitles (the sections' ids) in page order."""
    return load_file(path).get("groups", [])


def load_footer(path: Path | None = None) -> str:
    """The text at the foot of the glossary: its footnotes ([^1]: …) and anything else (footer_html)."""
    return str(load_file(path).get("footer") or "")


def one_group(sections: dict[str, dict]) -> list[dict]:
    """Every section under one untitled section title (a page or a test without groups)."""
    return [{"id": "glossary", "title": "", "sections": list(sections)}]


def section_order(sections: dict[str, dict], groups: list[dict]) -> list[str]:
    """The sections in page order: by their section titles, then any no title holds."""
    seen = [sid for g in groups for sid in g.get("sections", []) if sid in sections]
    return list(dict.fromkeys(seen + list(sections)))


# ---------------------------------------------------------------- descriptions: a little Markdown

# the page's own tags a description may use as they are; anything else is shown as text
_TAGS = re.compile(r"&lt;(/?)(u|jzp|text|small|br ?/?)&gt;")
_LINK = re.compile(r"\[([^\]]+)\]\(((?:https?://|/|#)[^\s()<>\"]*)\)")


_NOTE_REF = re.compile(r"\[\^([A-Za-z0-9_-]{1,32})\](?!:)")
_HEADING = re.compile(r"^(#{1,5})\s+(.+?)\s*#*$")
_NOTE_DEF = re.compile(r"^\[\^([A-Za-z0-9_-]{1,32})\]:\s*(.*)$")


def _note_ref(m: re.Match) -> str:
    """[^1] as a superscript number linking to its footnote; one the footer doesn't define stays as typed."""
    n = _NOTES.get().get(m.group(1))
    return f'<sup class="fnref"><a href="#fn-{m.group(1)}">{n}</a></sup>' if n else m.group(0)


def _footer_parts(text: str) -> list[list]:
    """The footer in order: runs of other text ["text", [line…]] and of footnotes ["notes", [[label, text]…]].
    A line `[^1]: Its reference` starts a footnote, and the lines after it, up to a blank line or the next
    one, go on it; footnotes with only blank lines between them are one list. A label used twice: the
    second line shows as typed."""
    parts: list[list] = []
    seen: set[str] = set()
    cont = False
    for line in (text or "").split("\n"):
        m = _NOTE_DEF.match(line.strip())
        if m and m.group(1) not in seen:
            seen.add(m.group(1))
            if not parts or parts[-1][0] != "notes":
                parts.append(["notes", []])
            parts[-1][1].append([m.group(1), m.group(2).strip()])
            cont = True
        elif cont and not m and line.strip():
            n = parts[-1][1][-1]
            n[1] = f"{n[1]} {line.strip()}".strip()
        else:
            cont = False
            if not line.strip() and parts and parts[-1][0] == "notes":
                continue
            if not parts or parts[-1][0] != "text":
                parts.append(["text", []])
            parts[-1][1].append(line)
    return parts


def footnotes(text: str) -> tuple[str, list[tuple[str, str]]]:
    """The footer's other text, and its footnotes in order as (label, text) (_footer_parts)."""
    parts = _footer_parts(text)
    rest = "\n\n".join("\n".join(p[1]) for p in parts if p[0] == "text")
    return rest, [(label, t) for p in parts if p[0] == "notes" for label, t in p[1]]


def notes_of(footer: str) -> dict[str, int]:
    """The footer's footnotes by label, each with its number on the page (1, 2… in the footer's order)."""
    return {label: i for i, (label, _) in enumerate(footnotes(footer)[1], 1)}


def footer_headings(footer: str) -> list[tuple[int, str, str]]:
    """The foot of the page's headings in order, as (level, id, text): # (1) is in the contents beside How to
    type, ## (2) under it like 1. Left Hand; the id (foot-thank-you) is the heading's on the page (footer_html)."""
    out: list[tuple[int, str, str]] = []
    seen: set[str] = set()
    for kind, body in _footer_parts(footer):
        for l in body if kind == "text" else []:
            if not (m := _HEADING.match(l.strip())):
                continue
            plain = re.sub(r"<[^>]+>", "", _inline(_esc(_NOTE_REF.sub("", m.group(2)))))
            text = html.unescape(re.sub(r"\s+", " ", plain)).strip()
            base = "foot-" + (re.sub(r"\W+", "-", text.lower()).strip("-_") or "section")
            hid, i = base, 2
            while hid in seen:
                hid, i = f"{base}-{i}", i + 1
            seen.add(hid)
            out.append((len(m.group(1)), hid, text))
    return out


def footer_html(footer: str) -> str:
    """The text at the foot of the page, above the copyright line: the footer as written, a little Markdown
    (as a description, headings included: # Thank you, each with its id for the contents), each run of footnotes a numbered list where it
    stands, each footnote's id fn-<label> for [^label] to link to. Empty when the footer is."""
    parts = _footer_parts(footer)
    if not any(p[0] == "notes" or "\n".join(p[1]).strip() for p in parts):
        return ""
    token = _NOTES.set(notes_of(footer))
    try:
        lines = ['<section class="glossary-notes" id="footnotes">']
        n = 1
        ids = iter([h[1] for h in footer_headings(footer)])
        for kind, body in parts:
            if kind == "text":
                lines += ["  " + l for l in markdown("\n".join(body), ids).split("\n") if l]
                continue
            lines.append('  <ol class="footnotes"' + (f' start="{n}"' if n > 1 else "") + ">")
            lines += [f'    <li id="fn-{label}">{_inline(_esc(t))}</li>' for label, t in body]
            lines.append("  </ol>")
            n += len(body)
        lines.append("</section>")
        return "\n".join(INDENT + l for l in lines)
    finally:
        _NOTES.reset(token)


def meaning_html(text: str) -> str:
    """A row's definition on the page: one paragraph of the descriptions' Markdown (**bold**, links, [^1]…).
    The page's script folds one longer than 3 lines, with More to show the rest."""
    return "<br />".join(_inline(l.strip()) for l in _esc(text.strip()).split("\n") if l.strip())


def clean_footer(x) -> str:
    """The footer as the glossary keeps it (text, the footnotes and anything else), or ValueError."""
    return _text(x, "the footnotes", MAX_FOOTER)


def _inline(s: str) -> str:
    codes: list[str] = []
    def keep(m: re.Match) -> str:
        codes.append(m.group(1))
        return f"\0{len(codes) - 1}\0"
    s = re.sub(r"`([^`]+)`", keep, s)                      # `s9k3`: a typed example, the page's grey pill
    s = _TAGS.sub(lambda m: "<" + m.group(1) + m.group(2) + ">", s)
    s = re.sub(r"\{\{([^{}\n]+)\}\}", r"<jzp>\1</jzp>", s)   # {{u}}: drawn in the font, as the page's <jzp>
    s = _NOTE_REF.sub(_note_ref, s)                        # [^1]: a footnote, before [links](…) read it as one
    s = _LINK.sub(lambda m: f'<a href="{m.group(2)}">{m.group(1)}</a>', s)
    s = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", s)
    s = re.sub(r"(?<![*\w])\*(?!\s)(.+?)(?<!\s)\*(?![*\w])", r"<em>\1</em>", s)
    return re.sub(r"\0(\d+)\0", lambda m: f"<text>{codes[int(m.group(1))]}</text>", s)


def markdown(text: str, ids=None) -> str:
    """A description's HTML: paragraphs (a blank line between), a line break within one, lists of
    "- " lines, # headings (# is the page's h3, as How to type; ## its h4, as 1. Left Hand; `ids`: each one's id), **bold**, *italic*, `typed examples`, [links](https://…),
    footnotes ([^1], defined in the footer: footer_html), {{u}} drawn in the font, and the page's <u>, <jzp>,
    <text>, <small> and <br>. Any other HTML is escaped (app/src/lib/glossary.ts has the same)."""
    out = []

    def run(lines: list[str]) -> None:
        if not lines:
            return
        if all(l.startswith("- ") for l in lines):
            out.append("<ul>" + "".join(f"<li>{_inline(l[2:])}</li>" for l in lines) + "</ul>")
        else:
            out.append("<p>" + "<br />".join(_inline(l) for l in lines) + "</p>")

    for block in re.split(r"\n\s*\n", html.escape(text.strip(), quote=False)):
        lines: list[str] = []
        for l in (l.strip() for l in block.strip().split("\n")):
            if not l:
                continue
            if m := _HEADING.match(l):          # # Thank you: the page's h3, as How to type; ## an h4, as 1. Left Hand
                run(lines)
                lines = []
                h = min(len(m.group(1)) + 2, 6)
                hid = next(ids, None) if ids is not None else None
                out.append(f"<h{h}" + (f' id="{hid}"' if hid else "") + f">{_inline(m.group(2))}</h{h}>")
            else:
                lines.append(l)
        run(lines)
    return "\n".join(out)


# A row's id: r and 5 of these (no 0/o, 1/l/i to misread), given once by the Builder (newRowId in lib/glossary.ts) and
# kept through edits and reorders: the page's anchor for the row (#r7kq2m), so a link to it still finds it.
ROW_ID_CHARS = "23456789abcdefghjkmnpqrstuvwxyz"
ROW_ID = re.compile(rf"^r[{ROW_ID_CHARS}]{{5}}$")


def clean_row(x) -> dict:
    """A row as site/glossary.json keeps it, or ValueError saying what's wrong with it. An id that isn't one is left out."""
    if not isinstance(x, dict):
        raise ValueError("a glossary row is an object")
    meaning = str(x.get("meaning") or "").strip()
    if len(meaning) > MAX_MEANING:
        raise ValueError(f"its definition is {len(meaning)} characters, and the most is {MAX_MEANING}: shorten it")
    if x.get("word") is not None:
        word = str(x["word"]).strip()
        gs = x.get("glyphs")
        if not word or not isinstance(gs, list) or not all(isinstance(g, str) and g.strip() for g in gs) \
                or (not gs and x.get("custom") is None):
            # a custom row may stand for no glyph: a term written out by hand (虚, said of the notes after it)
            raise ValueError("a word's row has the word and its glyphs")
        if len(gs) > MAX_WORD_GLYPHS:
            raise ValueError(f"a word of more than {MAX_WORD_GLYPHS} glyphs")
        out = {"word": word, "glyphs": [g.strip() for g in gs]}
        if x.get("custom") is not None:
            out["custom"] = clean_custom(x["custom"])
    elif isinstance(x.get("glyph"), str) and x["glyph"].strip():
        out = {"glyph": x["glyph"].strip()}
    else:
        raise ValueError("a glossary row names a glyph or a word")
    usage = x.get("usage")
    if usage is not None:
        if not (isinstance(usage, list) and len(usage) == 2 and all(isinstance(u, str) for u in usage)):
            raise ValueError("a row's usage is its example as [ASCII, 中文]")
        usage = [u.strip() for u in usage]
        if any(len(u) > MAX_USAGE for u in usage):
            raise ValueError(f"an example longer than {MAX_USAGE} characters")
    typed = str(x.get("typed") or "").strip()
    if len(typed) > MAX_USAGE:
        raise ValueError(f"an entry longer than {MAX_USAGE} characters")
    rid = x.get("id")
    return {**({"id": rid} if isinstance(rid, str) and ROW_ID.match(rid) else {}),
            **out, **({"meaning": meaning} if meaning else {}), **({"usage": usage} if usage and any(usage) else {}),
            **({"typed": typed} if typed else {})}


CUSTOM_LINES = 6           # a custom row's Input or Output lines, at most


def clean_custom(c) -> dict:
    """A custom row's cells, written by hand (the Builder's Make this row custom): its 中文, ASCII and 拼音 as shown,
    its Input lines (what to type, any script, <r>…</r> marking red) and its Output lines (drawn in the font,
    independent of the Input). ValueError when they aren't that."""
    if not isinstance(c, dict):
        raise ValueError("a custom row's cells are an object")
    out: dict = {}
    for k in ("zh", "ascii", "pinyin"):
        v = c.get(k, "")
        if not isinstance(v, str) or len(v) > MAX_USAGE:
            raise ValueError(f"a custom row's {k} is text of up to {MAX_USAGE} characters")
        if v.strip():
            out[k] = v.strip()
    for k in ("input", "output"):
        v = c.get(k, [])
        if not isinstance(v, list) or len(v) > CUSTOM_LINES or not all(isinstance(x, str) and len(x) <= MAX_USAGE for x in v):
            raise ValueError(f"a custom row's {k} is up to {CUSTOM_LINES} lines of up to {MAX_USAGE} characters")
        lines = [x.strip() for x in v if x.strip()]
        if lines:
            out[k] = lines
    return out


def clean_rows(sid: str, rows: list, title: str = "") -> list[dict]:
    """A subtitle's rows, each as clean_row() keeps it; a row that isn't one is named, with its subtitle,
    so the Builder can say which row to fix."""
    out = []
    for i, r in enumerate(rows, 1):
        try:
            out.append(clean_row(r))
        except ValueError as e:
            name = (r.get("word") or r.get("glyph") or "") if isinstance(r, dict) else ""
            where = f"{title.strip()} ({sid})" if title.strip() and title.strip() != sid else sid
            raise ValueError(f"In {where}, row {i}{f', {name}' if name else ''}: {e}. Fix it in Glyphs > Glossary.") from e
    return out


def with_rows(sections: dict[str, dict], rows_by_section: dict) -> dict[str, dict]:
    """`sections` with each section's rows replaced by the Builder's (unsaved ones). Refuses a
    section that isn't there, a row that isn't one, or a glyph or word twice in one section."""
    if not isinstance(rows_by_section, dict):
        raise ValueError("glossary: an object of rows by section")
    out = {sid: dict(sec) for sid, sec in sections.items()}
    for sid, rows in rows_by_section.items():
        if sid not in out:
            raise ValueError(f"glossary: there's no section {sid}")
        if not isinstance(rows, list):
            raise ValueError(f"glossary: section {sid}'s rows are a list")
        out[sid]["rows"] = clean_rows(sid, rows, str(out[sid].get("title", "")))
    return out


def _text(x, what: str, limit: int, required: bool = False) -> str:
    if x is not None and not isinstance(x, str):
        raise ValueError(f"{what}: text, please")
    t = (x or "").strip()
    if required and not t:
        raise ValueError(f"{what} is empty")
    if len(t) > limit:
        raise ValueError(f"{what} is longer than {limit} characters")
    return t


def _id(x, what: str) -> str:
    if not isinstance(x, str) or not ID_RE.fullmatch(x):
        raise ValueError(f"{what}: an id of letters, digits, - and _ (up to 32), please")
    return x


def with_layout(sections: dict[str, dict], layout, rows_by_section: dict | None = None) -> tuple[dict[str, dict], list[dict]]:
    """The Builder's section titles and subtitles (unsaved ones), checked, with each subtitle's rows: the
    Builder's where it sends them, else the file's. `layout` is {"groups": [{id, title, nav?, description?,
    sections: [id…]}], "sections": {id: {title, usage?, description?}}}. A subtitle the layout drops
    goes only when it has no rows. Returns (sections in page order, groups)."""
    if not isinstance(layout, dict) or not isinstance(layout.get("groups"), list) or not isinstance(layout.get("sections"), dict):
        raise ValueError("layout: the section titles and subtitles, please")
    metas = {}
    for sid, m in layout["sections"].items():
        _id(sid, "a subtitle's id")
        if not isinstance(m, dict):
            raise ValueError(f"subtitle {sid}: an object, please")
        hidden = bool(m.get("hidden")) or m.get("kind") == "hidden"   # the old kind 'hidden': switched off
        u = m.get("usage")
        if u is not None and not (isinstance(u, list) and len(u) == 2 and all(isinstance(x, str) and len(x) <= MAX_USAGE for x in u)):
            raise ValueError(f"subtitle {sid}: its default example is [ASCII, 中文], each up to {MAX_USAGE} characters")
        # no title: rows straight under the section title, before its subtitles
        meta = {"title": _text(m.get("title"), f"subtitle {sid}'s title", MAX_TITLE), **({"hidden": True} if hidden else {})}
        if ex := default_example(m):
            meta["usage"] = list(ex)
        if d := _text(m.get("description"), f"subtitle {sid}'s description", MAX_DESCRIPTION):
            meta["description"] = d
        metas[sid] = meta
    groups, held = [], set()
    if len(layout["groups"]) > 100:
        raise ValueError("too many section titles")
    for g in layout["groups"]:
        if not isinstance(g, dict):
            raise ValueError("a section title: an object, please")
        gid = _id(g.get("id"), "a section title's id")
        if any(x["id"] == gid for x in groups):
            raise ValueError(f"two section titles have the id {gid}")
        secs = g.get("sections") or []
        if not isinstance(secs, list) or any(not isinstance(x, str) or x not in metas for x in secs):
            raise ValueError(f"the section title {gid} lists a subtitle that isn't there")
        if held.intersection(secs):
            raise ValueError(f"{', '.join(sorted(held.intersection(secs)))} is under two section titles")
        held.update(secs)
        out = {"id": gid, "title": _text(g.get("title"), f"the section title {gid}", MAX_TITLE, True)}
        if nav := _text(g.get("nav"), f"the section title {gid}'s short name", 40):
            out["nav"] = nav
        if d := _text(g.get("description"), f"the section title {gid}'s description", MAX_DESCRIPTION):
            out["description"] = d
        if g.get("hidden"):
            out["hidden"] = True
        groups.append({**out, "sections": list(secs)})
    rows_by_section = rows_by_section or {}
    for sid in sections:
        if sid not in metas:
            # the Builder sends every subtitle's rows: one it leaves out has none (deleted with its title)
            left = rows_by_section.get(sid, []) if rows_by_section else sections[sid].get("rows", [])
            if left:
                raise ValueError(f"subtitle {sid} still has {len(left)} row(s): move or remove them before deleting it")
    out = {}
    for sid in section_order(metas, groups):
        rows = rows_by_section[sid] if sid in rows_by_section else sections.get(sid, {}).get("rows", [])
        if not isinstance(rows, list):
            raise ValueError(f"glossary: section {sid}'s rows are a list")
        out[sid] = {**metas[sid], "rows": clean_rows(sid, rows, metas[sid].get("title", ""))}
    if extra := [sid for sid in rows_by_section if sid not in out]:
        raise ValueError(f"glossary: there's no section {extra[0]}")
    return out, groups


def entries(sid: str, sec: dict, rows: dict[str, dict] | None = None) -> list[Entry]:
    """The section's rows in page order."""
    out = []
    for r in sec.get("rows", []):
        r = clean_row(r)
        if "word" in r:
            out.append(Entry(tuple(r["glyphs"]), r["word"], r.get("meaning", ""), tuple(r["usage"]) if "usage" in r else None,
                             r.get("custom"), r.get("id", "")))
        else:
            out.append(Entry((r["glyph"],), "", r.get("meaning", ""), tuple(r["usage"]) if "usage" in r else None, id=r.get("id", "")))
    return out


def spellings(rec: dict) -> list[str]:
    """What types the glyph from an English keyboard, main spelling first. A field may hold several,
    separated by spaces (gou ggou), each a spelling of its own."""
    return list(dict.fromkeys(w for f in ("latin", "latin_alt", "common") for w in rec[f].split()))


def first(rec: dict, f: str) -> str:
    """A field's main spelling: the first of the ones it holds ('' when none)."""
    return next(iter(rec.get(f, "").split()), "")


def has_spelling(rec: dict) -> bool:
    return any(rec[f] for f in ("latin", "latin_alt", "common", "simplified", "traditional"))


def _esc(s: str) -> str:
    return html.escape(s, quote=False)


ZH_FOLD, ASCII_FOLD = 8, 16   # a cell's spellings longer than this in all: the page folds the others (as the Builder)


def _list(items: list[str], lead: tuple[str, ...] = (), limit: int = 0) -> str:
    """Spellings for one cell, escaped; two or more each in a span of its own (kept on one line), a separator between
    (a phone breaks at it; a computer stacks them a line each). `lead` (else the first) go first; the others are
    marked `rest` when all of them run longer than `limit` characters, and the page folds those under "N more"."""
    items = list(dict.fromkeys(i for i in items if i))
    if len(items) <= 1:
        return _esc(items[0]) if items else ""
    firsts = [i for i in dict.fromkeys(lead) if i in items] or items[:1]
    order = firsts + [i for i in items if i not in firsts]
    fold = bool(limit) and len("".join(order)) > limit
    out = []
    for k, i in enumerate(order):
        rest = " rest" if fold and k >= len(firsts) else ""
        out.append((f'<span class="sep{rest}">, </span>' if k else "") + f'<span class="nw{rest}">{_esc(i)}</span>')
    return "".join(out)


def _plain(s: str) -> str:
    return html.unescape(re.sub(r"<[^>]+>", "", s))


def _fill(template: str, spelling: str) -> str:
    return template.replace("{}", f"<r>{_esc(spelling)}</r>")


def _partner(rows: dict[str, dict], g: str) -> dict | None:
    """The row of g's vertical form, when that form has spellings of its own (散's :san)."""
    v = rows[g]["vert_variant"]
    return rows.get(v) if v else None


def _is_number(rec: dict) -> bool:
    """md_1 to md_13 (散's 0 is a string, not a number)."""
    return rec["common"].isdigit() and int(rec["common"]) > 0


def _rec(rows: dict[str, dict], sid: str, e: Entry, g: str) -> dict:
    if g not in rows:
        raise GlossaryError(f"glossary {sid}: {e.name} uses {g}, which isn't a glyph in components.csv "
                            f"(renamed or deleted?). Fix the row in Glyphs > Glossary.")
    return rows[g]


def chinese(rec: dict) -> list[str]:
    """The glyph's Chinese spellings: simplified, then traditional when it differs (each field may hold several)."""
    return list(dict.fromkeys(rec["simplified"].split() + rec["traditional"].split()))


def _usage_row(default: tuple[str, str], g: str, rec: dict, meaning: str = "", own: tuple[str, str] | None = None) -> Row:
    """`own`: the row's own example ([ASCII, 中文] templates, either may be empty), else the section's default."""
    sp, zh = spellings(rec), chinese(rec)
    if not sp or not first(rec, "simplified"):
        raise GlossaryError(f"{g} needs an ASCII and a Chinese spelling for an example word.")
    ta, tz = own or default
    # the glyph in red only when the example has more in it than the glyph ({} alone: plain)
    fill = _fill if marks_glyph((ta, tz)) else _unmarked
    # the same example with each spelling: Chinese (traditional too) under Chinese, ASCII under ASCII
    # one example per spelling where {} stands for the glyph; one where a spelling was written out (s9<r>bl</r>7)
    zs = list(dict.fromkeys(fill(tz, c) for c in zh)) if tz else []
    as_ = list(dict.fromkeys(fill(ta, s) for s in sp)) if ta else []
    a = (as_ or zs)[0]
    return Row(_list(sp, limit=ASCII_FOLD), _list(zh, (first(rec, "simplified"), first(rec, "traditional")), ZH_FOLD),
               _esc(rec["pinyin"]), f"<jzp>{a}</jzp>",
               [[_plain(x) for x in zs + as_]], meaning_html(meaning), (g,), zs + as_)


def marks_glyph(usage) -> bool:
    """An example with more in it than the row's glyph alone (s9{}k3, :{}5; not {} or :{}): the glyph is marked in it."""
    def more(t: str) -> bool:      # the glyph ({} or a spelling written out, <r>bl</r>) and something besides
        bare = re.sub(r"<r>[^<]*</r>", "{}", t) if "{}" not in t else t
        return "{}" in bare and bool(re.sub(r"[:：]?\{\}", "", re.sub(r"</?r>", "", bare), count=1).strip())
    return any(more(t) for t in usage)


def _unmarked(t: str, spelling: str) -> str:
    return re.sub(r"</?r>", "", t).replace("{}", _esc(spelling))


def mark_word_in(usage: tuple[str, str], recs: list[dict]) -> tuple[str, str]:
    """A word row's example with the word marked <r>…</r>, for one saved before words were (s9k6 daiqi):
    its spelling in each language, the glyphs' main spellings run together (or their second ones).
    Whether it's red is then marks_glyph's rule, as for a glyph (as markWordIn in the Builder)."""
    out = []
    for x, langs in zip(usage, (spellings, chinese)):
        if not x or "<r>" in x:
            out.append(x)
            continue
        runs = {"".join((langs(r)[n] if len(langs(r)) > n else (langs(r) or [""])[0]) for r in recs) for n in (0, 1)}
        hit = next((a for a in sorted(filter(None, runs), key=len, reverse=True) if _esc(a) in x), None)
        out.append(x.replace(_esc(hit), f"<r>{_esc(hit)}</r>", 1) if hit else x)
    return out[0], out[1]


def _own_example(e: Entry, sa: str, sz: str, usage: tuple[str, str] | None = None) -> tuple[str, list[str], list[str]]:
    """A vertical row's own example (the Builder's Input column): its Output, drawn from the ASCII
    (else the Chinese), its Input lines (Chinese, then ASCII), and those as plain text to type.
    {} is the glyph's spelling, marked red when the example has more in it than the glyph (:{}5),
    not when it's the row on its own (:{}). A line whose glyph has no spelling in its language (a glyph spelled
    only in Chinese) is left out, not written with the glyph missing: {}fu would be fu, another word (as
    rowTemplate in the Builder)."""
    ta, tz = usage = usage or e.usage
    fill = _fill if marks_glyph(usage) else _unmarked
    ta, tz = ("" if "{}" in ta and not sa else ta), ("" if "{}" in tz and not sz else tz)
    a = fill(ta, sa) if ta else ""
    z = fill(tz, sz) if tz else ""
    lines = [x for x in (z, a) if x]
    return f"<jzp>{a or z}</jzp>", lines, [_plain(x) for x in (a, z) if x]


def alone(e: Entry) -> bool:
    """A vertical section's row or a word is typed on its own after a colon, unless its own example
    isn't a vertical word: / in Vibratos and Slides with the example s9/k3 is spelled /, not :/
    (as alone() in the Builder's GlossaryTable.svelte)."""
    lines = [t.strip() for t in (e.usage or ()) if t and t.strip()]
    return not lines or any(t[0] in ":：" for t in lines)


def _vertical_row(rows: dict[str, dict], e: Entry) -> Row:
    col = _colon if alone(e) else (lambda *_: "")    # the colon a glyph needs, where the row is typed on its own
    if e.word:                       # a word: each glyph's main spelling, run together
        recs = [rows[g] for g in e.glyphs]
        if not all(spellings(r) and first(r, "simplified") for r in recs):
            raise GlossaryError(f"every glyph of the word {e.word} ({' + '.join(e.glyphs)}) needs an ASCII and a Chinese spelling.")
        a = col(*e.glyphs) + "".join(spellings(r)[0] for r in recs)
        z = col(*e.glyphs) + "".join(first(r, "simplified") for r in recs)
        out, typed, examples = f"<jzp>{_esc(z)}</jzp>", [_esc(z), _esc(a)], [[a, z]]
        if e.usage:                  # the word red where its example has more in it than the word
            out, typed, own = _own_example(e, "", "", mark_word_in(e.usage, recs))
            examples.append(own)
        return Row(_esc(a), _esc(z), _esc(" ".join(r["pinyin"] for r in recs if r["pinyin"])),
                   out, examples, meaning_html(e.meaning), e.glyphs, typed)
    g = e.glyph
    rec, other = rows[g], _partner(rows, g)
    v = rec["vert_variant"]
    # each spelling with the colon its glyph needs: none for one the font sets vertically itself (:0 but san)
    if not alone(e):                 # spelled as in an example word: its own spellings, no colon
        other = None
    sp = [col(g) + s for s in spellings(rec)] + ([col(v) + s for s in spellings(other)] if other else [])
    zhs = [col(g) + c for c in chinese(rec)] or ([col(v) + c for c in chinese(other)] if other else [])
    by, of = (rec, g) if chinese(rec) else (other or rec, v)       # whose Chinese it shows: its first ones lead
    lead = tuple(col(of) + first(by, f) for f in ("simplified", "traditional") if first(by, f))
    zh = zhs[0] if zhs else ""
    py = rec["pinyin"] or (other or {}).get("pinyin", "")
    examples = [[s] + zhs for s in sp] or ([zhs] if zhs else [])
    out = f"<jzp>{_esc(zh or (sp[0] if sp else ''))}</jzp>"
    typed = [_esc(x) for x in zhs + sp]
    if e.usage:
        out, typed, own = _own_example(e, sp[0].lstrip(":") if sp else "", zh.lstrip(":"))
        examples.append(own)
    return Row(_list(sp, limit=ASCII_FOLD), _list(zhs, lead, ZH_FOLD), _esc(py),
               out, examples, meaning_html(e.meaning), (g,), typed)


def _marked(s: str) -> str:
    """Text for the page, escaped, but its <r>…</r> (what's red) kept."""
    return _esc(s).replace("&lt;r&gt;", "<r>").replace("&lt;/r&gt;", "</r>")


def _custom_row(e: Entry) -> Row:
    """A custom row (clean_custom): its cells as written. Its Output lines are drawn in the font, one under the
    other; the check types each to see the font draws all of it (`examples`, one line each), never its Input."""
    c = e.custom or {}
    outs = c.get("output", [])
    out = "".join(f"<jzp>{_marked(o)}</jzp>" + ("<br>" if i < len(outs) - 1 else "") for i, o in enumerate(outs))
    # 中文 written 牵 · 牽 reads as a generated row's two spellings: the page's faint dot between them
    zh = [x.strip() for x in c.get("zh", "").split("·")]
    asc = [x.strip() for x in c.get("ascii", "").split(",")]
    return Row(_list([x for x in asc if x], limit=ASCII_FOLD) if len(asc) > 1 else _esc(c.get("ascii", "")),
               _list([x for x in zh if x], limit=ZH_FOLD) if len(zh) > 1 else _esc(c.get("zh", "")), _esc(c.get("pinyin", "")), out,
               [[_plain(o)] for o in outs], meaning_html(e.meaning), e.glyphs, [_marked(x) for x in c.get("input", [])])


def _number_row(recs: list[dict]) -> Row:
    lo, hi = recs[0], recs[-1]
    zh = lambda r: first(r, "simplified")
    a = f":{lo['common']}..:{hi['common']}"
    z = f":{zh(lo)}..:{zh(hi)}"
    usage = " ".join(f"<jzp>:{_esc(zh(r))}</jzp>" for r in (lo, hi))
    typed = [_esc(f":{zh(lo)} :{zh(hi)}"), _esc(f":{lo['common']} :{hi['common']}")]
    return Row(_esc(a), _esc(z), "", usage,
               [[f":{r['common']}", f":{zh(r)}"] for r in recs], glyphs=tuple(r["glyph_name"] for r in recs), typed=typed)


def section_rows(sid: str, sec: dict, rows: dict[str, dict]) -> list[Row]:
    if is_hidden(sec):                    # switched off: its glyphs are left out on purpose, no table
        return []
    ex = default_example(sec)
    out: list[Row] = []
    numbers: list[dict] = []
    first_number = ""           # the id of a run of numbers' first row: the one page row they make goes by it

    def add(row: Row, rid: str) -> None:
        row.id = rid
        out.append(row)
    # a row with a glyph the font hasn't got waits for it (waiting()): the page shows it once a release has it
    have = in_font(rows)
    for e in [e for e in entries(sid, sec) if not lacking(e, rows, have)] + [None]:
        if e is not None and e.custom is not None:      # written by hand: nothing generated
            if numbers:
                add(_number_row(numbers), first_number)
                numbers = []
            add(_custom_row(e), e.id)
            continue
        if ex is None and e is not None and not e.word and not e.meaning and not e.usage and _is_number(rows[e.glyph]):
            if not numbers:
                first_number = e.id
            numbers.append(rows[e.glyph])
            continue
        if numbers:
            add(_number_row(numbers), first_number)
            numbers = []
        if e is None:
            break
        if ex is not None and not e.word:
            add(_usage_row(ex, e.glyph, rows[e.glyph], e.meaning, e.usage), e.id)
        else:                   # a vertical section's row, or a word anywhere: typed on its own after a colon
            add(_vertical_row(rows, e), e.id)
    return out


def table_html(sid: str, sec: dict, rows: dict[str, dict], start: int = 1) -> str:
    """The section's table; its rows are numbered `start`, `start` + 1… (one count down the whole page).
    Columns: ID | 中文 (simplified · traditional, the pinyin under it) | ASCII | Example (what to type →
    the glyph) | Definition. The Definition column (the rows' "meaning") joins it, last, once any of
    its rows has one. Each cell has a class (gid, zh, ascii, ex, meaning): the page's phone layout,
    its search and its feedback form find them by it."""
    cls = "table table-sm" if default_example(sec) else "table"
    body = section_rows(sid, sec, rows)
    meaning = any(r.meaning for r in body)
    widths = (16, 12, 40, 26) if meaning else (22, 16, 56, 0)
    lines = [f'<table class="{cls}">', "  <thead>", "    <tr>", '      <th class="gid" width="6%">ID</th>']
    lines += [f'      <th width="{w}%">{h}</th>' for h, w in zip(("中文", "ASCII", "Example"), widths)]   # Chinese first: the term a player reads
    lines += ([f'      <th width="{widths[3]}%">Definition</th>'] if meaning else [])
    lines += ["    </tr>", "  </thead>"]
    for n, r in enumerate(body, start):
        # its id (r7kq2m), which a reorder leaves alone; a row saved before rows had ids goes by its number. The number
        # shows, and stays an anchor too, so an older link (#34) still lands on the row now 34th
        rid = r.id or str(n)
        num = f' id="{n}"' if r.id else ""
        # data-g: the row's glyphs, so a release candidate's page can mark the rows whose glyphs are new in it
        lines += [f'  <tr id="{rid}" data-g="{_esc(" ".join(r.glyphs))}">', f'    <td class="gid"><a href="#{rid}"{num}>{n}</a></td>',
                  f'    <td class="{_zh_class(r)}">{_zh_cell(r)}</td>', f'    <td class="ascii">{r.ascii}</td>',
                  f'    <td class="ex">{_example_cell(r)}</td>',
                  *([f'    <td class="meaning">{r.meaning}</td>'] if meaning else []), "  </tr>"]
    lines.append("</table>")
    return "\n".join(INDENT + l if l else l for l in lines)


ZH_STACK = 4   # a 中文 cell whose spellings run longer than this in all stacks them a line each (分开 · 分開 doesn't)


def _zh_class(r: Row) -> str:
    spelled = "".join(_plain(x) for x in re.findall(r'<span class="nw[^"]*">(.*?)</span>', r.chinese)).replace(":", "")
    return "zh stack" if len(spelled) > ZH_STACK else "zh"


def _zh_cell(r: Row) -> str:
    """The 中文 cell: simplified · traditional (each kept on one line; a computer stacks them), then the pinyin, smaller."""
    zh = re.sub(r'(<span class="sep[^"]*">), </span>', r"\1 · </span>", r.chinese)
    return zh + (f'<span class="py">{r.pinyin}</span>' if r.pinyin else "")


def _example_cell(r: Row) -> str:
    """The Example cell: a slip with what to type (each way on a line of its own: Chinese, then ASCII),
    an arrow, and the glyph the font draws for it."""
    typed = "".join(f"{INDENT}        <txs>{x}</txs>\n" for x in r.typed)
    return (f'\n{INDENT}      <div class="slip">\n'
            f'{INDENT}      <div class="ex-in">\n{typed}{INDENT}      </div>\n'
            f'{INDENT}      <span class="ex-arrow" aria-hidden="true">→</span>\n'
            f'{INDENT}      <div class="ex-out">{r.usage}</div>\n'
            f'{INDENT}      </div>\n{INDENT}    ')


def in_font(rows: dict[str, dict]) -> set[str]:
    """The glyphs components.csv gives the font: its rows, and each vertical form a row links to, which may
    have no row of its own (bo1la4_md, typed with its partner's spellings after a colon)."""
    return set(rows) | {r["vert_variant"] for r in rows.values() if r.get("vert_variant")}


def lacking(e: "Entry", rows: dict[str, dict], have: set[str] | None = None) -> list[str]:
    """The glyphs of a row that the font hasn't got. A custom row is written by hand, so a vertical form
    with no row of its own counts (in_font); any other row is spelled from its glyphs' rows."""
    have = in_font(rows) if have is None else have
    return [g for g in e.glyphs if g not in (have if e.custom is not None else rows)]


def waiting(rows: dict[str, dict], sections: dict[str, dict]) -> list[dict]:
    """The rows the page leaves out because a glyph of theirs isn't in the font (components.csv) yet:
    {section, name, glyphs: the ones it lacks}. The glossary is kept apart from the font (the Builder's
    Glyphs > Glossary saves it online), so a row can be there before its glyph is released; a glyph
    renamed or deleted in the font leaves its row here too."""
    out, have = [], in_font(rows)
    for sid, sec in sections.items():
        if is_hidden(sec):
            continue
        for e in entries(sid, sec):
            if lacks := lacking(e, rows, have):
                out.append({"section": sid, "name": e.word or e.glyph, "glyphs": lacks})
    return out


def _shown(rows: dict[str, dict], sections: dict[str, dict]) -> set[str]:
    """The glyphs some row of the glossary shows (a vertical form by its partner's row)."""
    shown: set[str] = set()
    for sid, sec in sections.items():
        for e in entries(sid, sec):
            for g in e.glyphs:
                if g in rows:
                    shown.add(g)
                    if default_example(sec) is None and not e.word and _partner(rows, g):
                        shown.add(rows[g]["vert_variant"])
    return shown


def unlisted(rows: dict[str, dict], sections: dict[str, dict]) -> list[str]:
    """Glyphs with spellings that no row shows: a note, not a problem. A glyph can be typed and not be in the
    glossary (a shorthand only some people use); the Builder lists them in Glyphs > Glossary's Not in the
    glossary, to add one there when it should be."""
    shown = _shown(rows, sections)
    return [f"{g} ({first(r, 'simplified') or spellings(r)[0]}) has spellings but no row in the glossary, so the page "
            f"doesn't list it. Fine for a shorthand; to list it, add it to a section in Glyphs > Glossary."
            for g, r in rows.items() if has_spelling(r) and g not in shown]


def missing(rows: dict[str, dict], sections: dict[str, dict]) -> list[str]:
    """Rows the page can't show as they are (the glyphs no row shows are unlisted(), a note)."""
    problems = []
    for sid, sec in sections.items():
        seen: set[str] = set()
        for e in entries(sid, sec):
            key = "word " + e.word if e.word else e.glyph
            if key in seen:
                problems.append(f"glossary {sid}: {e.name} is in the section twice.")
            seen.add(key)
            if e.word and len(e.glyphs) < 2 and e.custom is None:
                problems.append(f"glossary {sid}: the word {e.word} is one glyph; give the glyph its own row instead.")
    return problems


def missing_layout(sections: dict[str, dict], groups: list[dict]) -> list[str]:
    """A subtitle no section title holds (so the page doesn't show it), or a section title naming one that isn't there."""
    problems, held = [], {}
    for g in groups:
        for sid in g.get("sections", []):
            if sid not in sections:
                problems.append(f"site/glossary.json: the section title {g.get('title') or g.get('id')!r} lists {sid}, which isn't a section.")
            elif sid in held:
                problems.append(f"site/glossary.json: {sid} is under two section titles, {held[sid]!r} and {g.get('title')!r}.")
            held.setdefault(sid, g.get("title") or g.get("id"))
    for sid, sec in sections.items():
        if sid not in held and not is_hidden(sec):
            problems.append(f"{sec.get('title') or sid} isn't under a section title, so the page doesn't show it: "
                            f"put it under one in Glyphs > Glossary.")
    return problems


def missing_notes(sections: dict[str, dict], groups: list[dict], footer: str) -> list[str]:
    """A footnote the glossary's text points to ([^2]) that its footer doesn't define."""
    notes = notes_of(footer)
    texts = [(g.get("title") or g.get("id", ""), g.get("description", "")) for g in groups]
    texts += [(sec.get("title") or sid, sec.get("description", "")) for sid, sec in sections.items()]
    texts += [(f"{sec.get('title') or sid}, {r.get('word') or r.get('glyph')}", r.get("meaning", ""))
              for sid, sec in sections.items() for r in sec.get("rows", []) if isinstance(r, dict)]
    out = []
    for where, t in texts:
        for label in dict.fromkeys(m.group(1) for m in _NOTE_REF.finditer(t or "")):
            if label not in notes:
                out.append(f"{where} points to the footnote [^{label}], which the glossary's footnotes don't have: "
                           f"add a line [^{label}]: … to the foot of the page in Glyphs > Glossary.")
    return out


def _desc(text: str, cls: str) -> list[str]:
    return [f'<div class="{cls}">', *("  " + l for l in markdown(text).split("\n")), "</div>"] if text.strip() else []


def page_html(sections: dict[str, dict], groups: list[dict], rows: dict[str, dict], start: int = 1) -> tuple[str, int]:
    """Every section title, its description, its subtitles with theirs, and their tables, in page
    order; and how many rows the tables numbered. A section title with only hidden subtitles is left
    out, and a subtitle with the section title's own title shows it once."""
    lines: list[str] = []
    count = start - 1
    for g in groups:
        shown = [] if g.get("hidden") else [sid for sid in g.get("sections", []) if sid in sections and not is_hidden(sections[sid])]
        if not shown:
            continue
        if lines:
            lines.append("")
        gid = g.get("id", "")
        lines.append(f'<h4 id="glossary-{_esc(gid)}">{_esc(g.get("title", ""))}</h4>')
        lines += _desc(g.get("description", ""), "glossary-desc")
        for sid in shown:
            sec = sections[sid]
            if sec.get("title", "").strip() and sec["title"].strip() != g.get("title", "").strip():
                lines.append(f'<label id="glossary-{_esc(sid)}">{_esc(sec.get("title", ""))}</label>')
            lines += _desc(sec.get("description", ""), "glossary-subdesc")
            lines += [l[len(INDENT):] if l.startswith(INDENT) else l for l in table_html(sid, sec, rows, count + 1).split("\n")]
            count += len(section_rows(sid, sec, rows))
    return "\n".join(INDENT + l if l else l for l in lines), count - start + 1


def nav_html(sections: dict[str, dict], groups: list[dict], footer: str = "") -> str:
    """The contents' links to the section titles (each one's short `nav` name, else its title), then to the
    foot of the page's # headings (beside Glossary) and ## ones (under the one before, as a section title)."""
    out = []
    for g in groups:
        if not g.get("hidden") and any(sid in sections and not is_hidden(sections[sid]) for sid in g.get("sections", [])):
            out.append(f'{INDENT}<a class="sub" href="#glossary-{_esc(g.get("id", ""))}">{_esc(g.get("nav") or g.get("title", ""))}</a>')
    for level, hid, text in footer_headings(footer):
        if level <= 2:
            out.append(f'{INDENT}<a' + (' class="sub"' if level == 2 else "") + f' href="#{hid}">{_esc(text)}</a>')
    return "\n".join(out)


def render(page: str, rows: dict[str, dict] | None = None, sections: dict[str, dict] | None = None,
           groups: list[dict] | None = None, vertical_only: frozenset | None = None, footer: str | None = None) -> str:
    """`page` with the glossary regenerated: the whole of it between `<!-- glossary all -->` markers,
    its contents links between `<!-- glossary nav -->` and its footnotes between `<!-- glossary footer -->`,
    or (an older page, the tests) a table per section's own marker."""
    rows = load_rows() if rows is None else rows
    if sections is None:
        sections = load_sections()
        groups = load_groups() if groups is None else groups
        footer = load_footer() if footer is None else footer
        vertical_only = site_vertical_only(rows=rows) if vertical_only is None else vertical_only
    groups = one_group(sections) if groups is None else groups
    sections = effective(sections, groups)
    token = _VO.set(frozenset(vertical_only)) if vertical_only is not None else None
    notes = _NOTES.set(notes_of(footer or ""))
    try:
        return _render(page, rows, sections, groups, footer or "")
    finally:
        _NOTES.reset(notes)
        if token is not None:
            _VO.reset(token)


def _render(page: str, rows: dict[str, dict], sections: dict[str, dict], groups: list[dict], footer: str = "") -> str:
    seen = set()
    count = 0                         # rows numbered so far, in page order

    def sub(m: re.Match) -> str:
        sid = m.group(2)
        nonlocal count
        if sid == ALL:
            seen.update(sections)
            body, n = page_html(sections, groups, rows, count + 1)
            count += n
            return f"{m.group(1)}\n{body}\n{INDENT}{m.group(4)}"
        if sid == NAV:
            return f"{m.group(1)}\n{nav_html(sections, groups, footer)}\n{INDENT}{m.group(4)}"
        if sid == SPELLINGS:
            return f"{m.group(1)}\n{spellings_html(rows)}\n{INDENT}{m.group(4)}"
        if sid == FOOTER:
            body = footer_html(footer)
            return f"{m.group(1)}\n{body}\n{INDENT}{m.group(4)}" if body else f"{m.group(1)}{m.group(4)}"
        if sid not in sections:
            raise GlossaryError(f"site/index.html has a glossary marker for {sid}, which site/glossary.json doesn't define.")
        seen.add(sid)
        html = table_html(sid, sections[sid], rows, count + 1)
        count += len(section_rows(sid, sections[sid], rows))
        return f"{m.group(1)}\n{html}\n{INDENT}{m.group(4)}"

    out = BLOCK_RE.sub(sub, page)
    if unused := [s for s in sections if s not in seen and not is_hidden(sections[s])]:
        raise GlossaryError(f"site/index.html has no glossary marker for section(s) {', '.join(unused)}.")
    return out


def fragment(rows: dict[str, dict], sections: dict[str, dict], groups: list[dict],
             vertical_only: frozenset | None = None, footer: str = "") -> dict:
    """The glossary as the page shows it, for Publish glossary (the Builder) to store where the page
    loads it from: {html: everything between the `glossary all` markers, nav: the contents links,
    footer: the footnotes at the foot of the page (between the `glossary footer` markers), rows: how many
    it numbered, waiting: the rows left out until their glyphs are in the font}.
    `vertical_only`: the glyphs the font sets vertically without their colon (default the released font's)."""
    sections = effective(sections, groups)
    token = _VO.set(frozenset(site_vertical_only(rows=rows) if vertical_only is None else vertical_only))
    notes = _NOTES.set(notes_of(footer))
    try:
        body, n = page_html(sections, groups, rows)
        return {"html": body, "nav": nav_html(sections, groups, footer), "footer": footer_html(footer), "rows": n,
                "waiting": waiting(rows, sections)}
    finally:
        _NOTES.reset(notes)
        _VO.reset(token)


# ---------------------------------------------------------------- the published glossary (kept online)

PUBLISHED = "storage/v1/object/public/glossary/published.json"


def supabase_url(page: str | None = None) -> str | None:
    """The Supabase project the font page talks to (its window.FEEDBACK_URL), or SUPABASE_URL when set."""
    import os
    if os.environ.get("SUPABASE_URL"):
        return os.environ["SUPABASE_URL"].rstrip("/")
    page = config.SITE_INDEX.read_text(encoding="utf-8") if page is None and config.SITE_INDEX.exists() else page or ""
    m = re.search(r"FEEDBACK_URL\s*=\s*'(https://[a-z0-9-]+\.supabase\.co)/", page)
    return m.group(1) if m else None


def fetch_published(url: str | None = None, timeout: float = 15) -> dict | None:
    """What Publish glossary last stored: {id, published_at, rows: {section: [row…]}, layout, …}; None
    when nothing has been published yet. Raises GlossaryError when it can't be read."""
    import urllib.error
    import urllib.request
    base = url or supabase_url()
    if not base:
        raise GlossaryError("can't tell where the published glossary is: set SUPABASE_URL")
    try:
        # a query of its own each time: the storage's cache keeps a file for a minute, and a publish may be seconds old
        with urllib.request.urlopen(f"{base}/{PUBLISHED}?t={int(__import__('time').time())}", timeout=timeout) as r:
            got = json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        if e.code in (400, 404):                 # no such file yet
            return None
        raise GlossaryError(f"the published glossary couldn't be read: HTTP {e.code}") from e
    except (OSError, ValueError) as e:
        raise GlossaryError(f"the published glossary couldn't be read: {e}") from e
    if not isinstance(got, dict) or not isinstance(got.get("rows"), dict) or not isinstance(got.get("layout"), dict):
        raise GlossaryError("the published glossary isn't in the form Publish glossary writes")
    return got


def with_published(doc: dict, published: dict) -> dict:
    """site/glossary.json's contents with the published glossary's titles, rows and footnotes (its `about` stays)."""
    try:
        sections, groups = with_layout({}, published["layout"], published["rows"])
        footer = clean_footer(published["layout"].get("footer"))
    except ValueError as e:
        raise GlossaryError(f"the published glossary can't be used: {e}") from e
    out = {k: v for k, v in doc.items() if k != "footer"}
    return {**out, **({"footer": footer} if footer else {}), "groups": groups, "sections": sections}


def pull(path: Path | None = None, url: str | None = None) -> bool | None:
    """Copy the published glossary into site/glossary.json (the repository's copy: what the page file's
    tables are written from, for readers without JavaScript and for search engines). True when the file
    changed, None when nothing has been published yet."""
    path = path or config.GLOSSARY_SECTIONS
    published = fetch_published(url)
    if published is None:
        return None
    old = path.read_text(encoding="utf-8")
    new = dumps(with_published(json.loads(old), published))
    if new != old:
        path.write_text(new, encoding="utf-8")
    return new != old


def spelling_table(rows: dict[str, dict]) -> dict[str, list[str]]:
    """Each glyph's main spelling in each script, for the font page's converter (its preview's 简体, 繁體 and
    ASCII buttons): glyph -> [ASCII, 简体, 繁體]. The page shapes what's typed with the font, then writes each glyph
    back in the script asked for. A vertical form without spellings of its own takes its partner's; the hui
    decimals the font makes from two spellings (md_7.5: 7.5, 七半) are written out as the font reads them, with a
    4th form for one that starts a word (七徽半: 七半 needs a finger before it)."""
    out: dict[str, list[str]] = {}
    partner = {r["vert_variant"]: g for g, r in rows.items() if r["vert_variant"]}
    for g, r in rows.items():
        p = rows.get(partner.get(g, ""), {})
        # each field's main spelling (the first, where it holds several)
        one = lambda *fs: next((v for x in (r, p) for f in fs if (v := first(x, f))), "")
        ascii_ = one("latin", "latin_alt", "common")
        simp, trad = one("simplified", "traditional"), one("traditional", "simplified")
        if ascii_ or simp:
            out[g] = [ascii_, simp, trad]
    zh = {n: first(rows[f"md_{n}"], "simplified") for n in range(1, 14) if first(rows.get(f"md_{n}", {}), "simplified")}
    for h in range(1, 14):
        for d in range(1, 10):
            if h not in zh or d not in zh:
                continue
            # 十一 十二 十三 are hui 11-13, so 10.1-10.3 are written 十徽一 (features.gen_c2j_char_deci_liga_parts)
            sep = "徽" if h == 10 and d <= 3 else ""
            dec = "半" if d == 5 else zh[d]
            c, alone = zh[h] + sep + dec, zh[h] + "徽" + dec
            # a 4th form for a hui with no finger before it: 七半 reads as 7.5 only after one (名七半), 七徽半 anywhere
            out.setdefault(f"md_{h}.{d}", [f"{h}.{d}", c, c, alone])
    return dict(sorted(out.items()))


def spellings_html(rows: dict[str, dict]) -> str:
    """The table as the page carries it: a JSON script its converter reads (no tag-closing text inside)."""
    text = json.dumps(spelling_table(rows), ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    return f'{INDENT}<script type="application/json" id="jzp-spellings">{text}</script>'


def descriptions_html(sections: dict[str, dict], groups: list[dict]) -> str:
    """Every description as the page shows it, for examples() to type."""
    texts = [g.get("description", "") for g in groups] + [s.get("description", "") for s in sections.values()]
    return "\n".join(markdown(t) for t in texts if t.strip())


def strip_generated(page: str) -> str:
    """`page` with the generated tables emptied: what's left is written by hand."""
    return BLOCK_RE.sub(lambda m: m.group(1) + m.group(4), page)


def examples(page: str | None = None, rows: dict[str, dict] | None = None,
             sections: dict[str, dict] | None = None, skip: set[str] = frozenset(),
             groups: list[dict] | None = None) -> list[tuple[str, list[str]]]:
    """Every example on the page as (where, spellings that must type the same glyph): the generated
    tables' rows, and the hand-written ones (<text>/<txs> spellings and the <jzp> rendering they
    give, in the lessons and around the tables)."""
    page = config.SITE_INDEX.read_text(encoding="utf-8") if page is None else page
    rows = load_rows() if rows is None else rows
    if sections is None:
        sections, groups = load_sections(), load_groups() if groups is None else groups
    groups = groups or []
    sections = effective(sections, groups)
    out = []
    for sid, sec in sections.items():
        for r in section_rows(sid, sec, rows):
            if not skip.intersection(r.glyphs):          # `skip`: glyphs the font hasn't got yet
                out += [(f"glossary {sid}", ex) for ex in r.examples]
    # the hand-written page, and the descriptions the glossary is written with
    text = re.sub(r"<script.*?</script>|<style.*?</style>|<!--(?! glossary| /glossary).*?-->", " ",
                  strip_generated(page) + "\n" + descriptions_html(sections, groups), flags=re.S)
    # a hand-written table row is one example: what you type in one cell, what it gives in the next
    for m in re.finditer(r"<(li|tr|td|p)\b[^>]*>(.*?)</\1>", text, re.S):
        where = "page: " + re.sub(r"\s+", " ", _plain(m.group(2))).strip()[:60]
        # an example is a run of spellings and the rendering they give (`a or b → <jzp>`), joined
        # by a few words at most; a sentence end or a longer gap drops the spellings before it
        cur: list[str] = []
        last = 0
        for el in re.finditer(r"<(text|txs|jzp)\b[^>]*>(.*?)</\1>", m.group(2), re.S):
            gap = _plain(m.group(2)[last:el.start()])
            if re.search(r"[.!?;:](\s|$)", gap) or len(gap.strip()) > 30:
                cur = []
            last = el.end()
            if c := _plain(el.group(2)).strip():
                cur.append(c)
            if el.group(1) == "jzp":
                out.append((where, cur))
                cur = []
    return [(w, ex) for w, ex in out if len(ex) > 1 or w.startswith("glossary")]


def check_typing(font: Path | None = None, page: str | None = None, rows: dict[str, dict] | None = None,
                 design: dict | None = None, sections: dict[str, dict] | None = None, svg=None) -> list[str]:
    """Type every example through components.csv's spellings (or `rows`: the Builder's unsaved ones),
    compiled onto the released font (or `font`, a build) the way the Builder's Typing preview does, so
    a release's new spellings count before it's built, and return the examples whose spellings give
    different glyphs (a vertical form counts as its glyph), or letters the font didn't turn into a
    glyph. A glyph the font hasn't got is drawn in from its SVG (`svg(name)`, see typing_preview);
    examples using one with no drawing either are skipped."""
    return _typing(font, page, rows, design, sections, svg)[0]


def _typing(font, page, rows, design, sections, svg=None, gpos=False, groups=None):
    """check_typing(), the glyphs it skipped because the font hasn't got them, and the preview font."""
    from . import typing_preview
    font = font or config.SITE_FONT
    design = json.loads(config.DESIGN_JSON.read_text(encoding="utf-8")) if design is None else design
    rows = load_rows() if rows is None else rows
    grows = typing_preview.rows_from(list(rows.values()), design)
    prev = typing_preview.FONTS.get(font, grows, design, svg, gpos)
    skip = set(prev.not_built)
    horizontal = {r["vert_variant"]: g for g, r in rows.items() if r["vert_variant"]}
    problems = []
    for where, ex in examples(page, rows, sections, skip, groups):
        if prev.lacking and any(ch in prev.lacking for x in ex for ch in x):
            continue                                   # a character only a Build adds: wait for it
        typed = typing_preview.shape(prev, ex)
        # the same glyph, written on its own after a colon or not (外, :wai)
        glyphs = [[horizontal.get(g, g) for g in t["glyphs"] if g not in ("blank_colon", "blank_grid")] for t in typed]
        if any(g in skip for gs in glyphs for g in gs):
            continue
        leftover = sorted({t for s in typed for g, t in zip(s["glyphs"], s["texts"])
                           if g not in prev.glyphs or g == ".notdef" or (len(g) == 1 and g.isalpha())})
        if len({json.dumps(g) for g in glyphs}) > 1 or leftover:
            detail = "; ".join(f"{w} -> {' '.join(g)}" for w, g in zip(ex, glyphs))
            problems.append(f"[{where}] {detail}" + (f" (not a glyph: {', '.join(leftover)})" if leftover else ""))
    return problems, sorted(skip), prev


def records(recs: list[dict]) -> dict[str, dict]:
    """The Builder's spelling records (unsaved ones included) as load_rows() gives the CSV's."""
    out = {}
    for rec in recs:
        r = {k: str(rec.get(k) or "").strip() for k in FIELDS}
        if r["glyph_name"]:
            out[r["glyph_name"]] = r
    return out


def in_glossary(sections: dict[str, dict]) -> set[str]:
    """The glyphs some section shows, on their own or in a word (hidden ones included)."""
    return {g for sid, sec in sections.items() for e in entries(sid, sec) for g in e.glyphs}


def check(rows: dict[str, dict], design: dict | None = None, font: Path | None = None, svg=None,
          sections: dict[str, dict] | None = None, groups: list[dict] | None = None, footer: str | None = None) -> dict:
    """The Builder's "Check the glossary": with these spellings, what the font page's glossary
    would leave out or get wrong, and its tables as they would be written (each section's HTML,
    numbered down the page). `font`: the build to type the examples with (default the released one);
    `svg(name)`: the drawing of a glyph it hasn't got. The examples are typed in a preview font: `font`
    plus those glyphs, these spellings and the design's positioning, which `font_key` names
    (typing_preview.FONTS.by_key) so the Builder can draw the tables in it; `drawn` lists the glyphs
    drawn in from their files. `sections`, `groups`: the glossary with the Builder's unsaved rows and
    titles (with_rows, with_layout); `footer`: its footnotes, which the tables' [^1] link to."""
    sections = load_sections() if sections is None else sections
    groups = load_groups() if groups is None else groups
    footer = load_footer() if footer is None else footer
    # the next release's font sets these vertically without their colon (it's built from this design)
    token = _VO.set(vertical_only_for(design))
    notes = _NOTES.set(notes_of(footer))
    try:
        return _check(rows, design, font, svg, sections, groups, footer)
    finally:
        _NOTES.reset(notes)
        _VO.reset(token)


def _check(rows, design, font, svg, sections, groups, footer="") -> dict:
    page = config.SITE_INDEX.read_text(encoding="utf-8")
    out: dict = {"ok": True, "problems": [], "typing": [], "tables": []}
    sections = effective(sections, groups)
    order = [sid for sid in section_order(sections, groups) if not is_hidden(sections[sid])]
    try:
        out["problems"] = missing(rows, sections) + missing_layout(sections, groups) + missing_notes(sections, groups, footer)
        out["unlisted"] = unlisted(rows, sections)          # a note: typed, not in the glossary
        out["waiting"] = waiting(rows, sections)
        render(page, rows, sections, groups, footer=footer)   # the same errors a release would stop on
        count = 0
        for sid in order:
            sec = sections[sid]
            out["tables"].append({"id": sid, "title": sec.get("title") or next((g.get("title") for g in groups if sid in g.get("sections", [])), sid),
                                  "html": table_html(sid, sec, rows, count + 1)})
            count += len(section_rows(sid, sec, rows))
    except GlossaryError as e:
        return {**out, "ok": False, "error": str(e)}
    out["typing"], unbuilt, prev = _typing(font, page, rows, design, sections, svg, gpos=True, groups=groups)
    # glyphs the glossary shows that have no drawing at all: their examples wait for one
    shown = in_glossary(sections)
    out["not_built"] = [g for g in unbuilt if g in shown]
    out["drawn"] = [g for g in prev.drawn if g in shown]
    out["missing_chars"] = sorted(prev.lacking)
    out["font_key"] = prev.key
    return out


def dumps(data: dict) -> str:
    """site/glossary.json's text: each section's settings on a line of their own and one row per
    line, so a change in the Builder shows in a diff as the rows it moved."""
    j = lambda v: json.dumps(v, ensure_ascii=False, separators=(", ", ": "))
    lines = ["{"]
    rest = [k for k in data if k != "sections"]
    for k in rest:
        v = data[k]
        if isinstance(v, list):
            lines.append(f'  {j(k)}: [' + ("" if v else "],"))
            lines += [f"    {j(x)}," for x in v]
            if v:
                lines[-1] = lines[-1][:-1]
                lines.append("  ],")
        else:
            lines.append(f"  {j(k)}: {j(v)},")
    lines.append('  "sections": {')
    secs = list(data.get("sections", {}).items())
    for i, (sid, sec) in enumerate(secs):
        lines.append(f"    {j(sid)}: {{")
        keys = [k for k in sec if k != "rows"]
        for k in keys:
            lines.append(f"      {j(k)}: {j(sec[k])},")
        rows = sec.get("rows", [])
        lines.append('      "rows": [' + ("]" if not rows else ""))
        if rows:
            lines += [f"        {j(r)}," for r in rows]
            lines[-1] = lines[-1][:-1]
            lines.append("      ]")
        lines.append("    }" + ("," if i < len(secs) - 1 else ""))
    lines += ["  }", "}"]
    return "\n".join(lines) + "\n"


def write(path: Path | None = None, csv_path: Path | None = None, sections_path: Path | None = None) -> bool:
    """Rewrite the page's glossary tables; True when the file changed."""
    path = path or config.SITE_INDEX
    old = path.read_text(encoding="utf-8")
    rows = load_rows(csv_path)
    # the colon the page's font (beside it) adds by itself isn't written: as render(page) with nothing else does
    new = render(old, rows, load_sections(sections_path), load_groups(sections_path),
                 vertical_only=site_vertical_only(path.with_name(config.SITE_FONT.name), rows), footer=load_footer(sections_path))
    if new != old:
        path.write_text(new, encoding="utf-8")
    return new != old


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="jzpbuild.glossary", description=__doc__.split("\n\n")[0])
    ap.add_argument("--check", action="store_true", help="change nothing; exit 1 if the page is out of date")
    ap.add_argument("--pull", action="store_true",
                    help="first copy the glossary published from the Builder into site/glossary.json (a release does this too)")
    args = ap.parse_args(argv)
    if args.pull:
        try:
            got = pull()
        except GlossaryError as e:
            print(f"error: {e}", file=sys.stderr)
            return 1
        print("nothing has been published yet: site/glossary.json stays" if got is None
              else f"wrote {config.GLOSSARY_SECTIONS}" if got else "site/glossary.json is the published glossary")
    # site/index.html, and site/vnext.html (the next release's page) while there is one
    pages = [p for p in (config.SITE_INDEX, config.SITE_VNEXT) if p.exists()]
    try:
        rows, sections, groups, footer = load_rows(), load_sections(), load_groups(), load_footer()
        problems = missing(rows, sections) + missing_layout(sections, groups) + missing_notes(sections, groups, footer)
        texts = {p: p.read_text(encoding="utf-8") for p in pages}
        news = {p: render(t, rows, sections, groups, vertical_only=site_vertical_only(rows=rows), footer=footer) for p, t in texts.items()}
    except GlossaryError as e:
        print(f"error: {e}", file=sys.stderr)
        return 1
    for p in problems:
        print(f"error: {p}", file=sys.stderr)
    for n in unlisted(rows, effective(sections, groups)):
        print(f"note: {n}")
    for w in waiting(rows, effective(sections, groups)):
        print(f"waiting: {w['name']} ({w['section']}) is left off the page until the font has {', '.join(w['glyphs'])}")
    stale = [p for p in pages if news[p] != texts[p]]
    if args.check:
        for p in stale:
            print(f"error: site/{p.name}'s glossary is out of date: run `cd builder && python3 -m jzpbuild.glossary`.",
                  file=sys.stderr)
        if stale:
            return 1
    elif stale:
        for p in stale:
            p.write_text(news[p], encoding="utf-8")
            print(f"wrote {p}")
    else:
        print("the glossary is up to date")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
