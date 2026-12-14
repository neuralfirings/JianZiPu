"""GPOS feature text from a Design: one chained-context rule per word shape.

Two lookups hold the rules, `pos_y` (centering + cursive chain) and `pos_x`
(plain x adjustments), with identical contexts, so both consume the same
glyph runs. Within a lookup a longer rule is tried before a shorter one at
the same position; once a rule matches, its glyphs are consumed and no other
rule can reposition them. That ordering is the only scoping mechanism and it
is the same one the classic single-lookup build relied on.
"""

from __future__ import annotations

import itertools
import re
from dataclasses import dataclass, field

from .. import config
from .resolve import Unresolvable, pins_needed, resolve
from .schema import Design, Layout
from .shapes import Shape, enumerate_shapes

WILD = "@area_wild"


def _ident(text: str) -> str:
    return re.sub(r"[^A-Za-z0-9_.]", "_", text)


def _fmt(v: float) -> str:
    return str(int(round(v)))


@dataclass
class Rule:
    layout: str
    shape: Shape
    bucket: tuple
    tokens: list[str]
    y_lookups: list[list[str]]     # per token
    x_lookups: list[list[str]]

    def render(self, which: str) -> str:
        lks = self.y_lookups if which == "y" else self.x_lookups
        parts = [t + "'" + "".join(f" lookup {n}" for n in names) for t, names in zip(self.tokens, lks)]
        return "  pos " + " ".join(parts) + ";"


@dataclass
class Emission:
    lines: list[str]
    rules: list[Rule]
    skipped: list[tuple[str, Shape, dict]]
    pair_lookups: int
    other_classes: dict[str, list[str]] = field(default_factory=dict)


class _Registry:
    """Lookup definitions shared by every rule, named by content."""

    def __init__(self, design: Design):
        self.design = design
        self.pairs: dict[tuple[str, str, int], str] = {}
        self.cens: dict[int, str] = {}
        self.xs: dict[int, str] = {}
        self.other: dict[str, list[str]] = {}

    def glyphs_of(self, token: str) -> list[str]:
        if token.startswith("@area_"):
            return self.design.areas[token[len("@area_"):]].glyphs
        if token.startswith("@"):
            return self.other[token]
        return [token]

    def pair(self, tok_a: str, tok_b: str, dy: int) -> str:
        return self.pairs.setdefault((tok_a, tok_b, dy), f"cur{len(self.pairs)}")

    def cen(self, y: int) -> str:
        return self.cens.setdefault(y, "cen_" + _fmt(y).replace("-", "m"))

    def x(self, v: int) -> str:
        return self.xs.setdefault(v, "x_" + _fmt(v).replace("-", "m"))

    def render(self) -> list[str]:
        out = []
        for name, glyphs in self.other.items():
            out.append(f"{name} = [ {' '.join(glyphs)} ];")
        for (a, b, dy), name in self.pairs.items():
            ga, gb = self.glyphs_of(a), self.glyphs_of(b)
            both = set(ga) & set(gb)
            out.append(f"lookup {name} {{")
            # child.y = parent.y + exit(parent) - entry(child): exit 0, entry -dy
            if both:
                for g in ga:
                    out.append(f"  pos cursive {g} <anchor 0 {-dy}> <anchor 0 0>;" if g in both
                               else f"  pos cursive {g} <anchor NULL> <anchor 0 0>;")
                for g in gb:
                    if g not in both:
                        out.append(f"  pos cursive {g} <anchor 0 {-dy}> <anchor NULL>;")
            else:
                out.append(f"  pos cursive {a} <anchor NULL> <anchor 0 0>;")
                out.append(f"  pos cursive {b} <anchor 0 {-dy}> <anchor NULL>;")
            out.append(f"}} {name};")
        for y, name in self.cens.items():
            out += [f"lookup {name} {{", f"  pos {WILD} <0 {y} 0 0>;", f"}} {name};"]
        for v, name in self.xs.items():
            out += [f"lookup {name} {{", f"  pos {WILD} <{v} 0 0 0>;", f"}} {name};"]
        return out


def _buckets(design: Design, layout: Layout, shape: Shape, reg: _Registry) -> list[dict[str, str | None]]:
    """Every combination of pinned glyph identities this shape needs: for
    each element some conditional gap names, one option per named glyph plus
    an "other" option (None) when the area holds glyphs no entry names."""
    pins = pins_needed(layout, shape, design)
    if not pins:
        return [{}]
    axes = []
    for name, glyphs in pins.items():
        area = design.areas[shape.element(name).area]
        options: list[str | None] = list(glyphs)
        rest = [g for g in area.glyphs if g not in glyphs]
        if rest:
            cls = f"@pos_{_ident(layout.name)}__{_ident(name)}__other"
            reg.other[cls] = rest
            options.append(None)
        axes.append((name, options))
    return [dict(zip((n for n, _ in axes), combo))
            for combo in itertools.product(*(opts for _, opts in axes))]


def _token(design: Design, layout: Layout, shape: Shape, name: str, pinned: dict[str, str | None]) -> str:
    e = shape.element(name)
    if name in pinned:
        g = pinned[name]
        return g if g else f"@pos_{_ident(layout.name)}__{_ident(name)}__other"
    return f"@area_{e.area}"


def build_rules(design: Design) -> tuple[list[Rule], list, _Registry]:
    reg = _Registry(design)
    rules: list[Rule] = []
    skipped = []
    for li, layout in enumerate(design.layouts):
        for shape in enumerate_shapes(layout):
            for pinned in _buckets(design, layout, shape, reg):
                try:
                    pos = resolve(design, layout, shape, {n: g for n, g in pinned.items() if g})
                except Unresolvable as err:
                    skipped.append((layout.name, shape, pinned, str(err), err.info))
                    continue
                tokens = [_token(design, layout, shape, e.name, pinned) for e in shape.elements]
                y_lk: list[list[str]] = []
                x_lk: list[list[str]] = []
                pen = 0
                root = True
                prev_tok = prev_y = None
                for e, tok in zip(shape.elements, tokens):
                    x, y = pos[e.name]
                    adv = design.areas[e.area].advance
                    xoff = int(round(x)) - pen
                    x_lk.append([reg.x(xoff)] if xoff else [])
                    if adv:                      # chain breaker: consumed, never attached
                        y_lk.append([])
                        pen += adv - (SPACE if COLON in design.areas[e.area].glyphs else 0)
                        root = True
                        continue
                    if root:
                        y_lk.append([reg.cen(int(round(y)))])
                        root = False
                    else:
                        dy = int(round(y)) - prev_y
                        y_lk.append([reg.pair(prev_tok, tok, dy)])
                    prev_tok, prev_y = tok, int(round(y))
                if not any(x_lk):
                    x_lk[0] = [reg.x(0)]
                rules.append(Rule(layout.name, shape, tuple(sorted(pinned.items())), tokens, y_lk, x_lk))
    order = {l.name: i for i, l in enumerate(design.layouts)}
    rules.sort(key=lambda r: (-len(r.tokens), order[r.layout], r.shape.sort_key(), str(r.bucket)))
    return rules, skipped, reg


# fontTools compiles each run of rules between `subtable;` breaks as one block and gives up when a
# block passes the 64 KB offset limit ("All candidates overflowed"), which a big design reaches at
# ~1,600 rules. Breaking the run every so many rules keeps each block small; matching is unchanged,
# because subtables are tried in order, just as the rules are within one.
RULES_PER_SUBTABLE = 300


def _with_breaks(lines: list[str]) -> list[str]:
    out: list[str] = []
    for i, line in enumerate(lines):
        if i and i % RULES_PER_SUBTABLE == 0:
            out.append("  subtable;")
        out.append(line)
    return out


# Widths. A word's parts are 0 wide and the space after the word is its width, as it always was.
# A word typed in Latin with no space after it now takes its width itself (word_advance): its last
# part gets the space's width, so `k5` is 1000, `k5 k5` 2000 and `k5  k5` 3000. A word typed in
# Chinese is as before: end it with a space or a +.
#
# What shapes these rules (measured with test fonts on an iPhone and in Word, 2026-11):
#   - Safari and every iPhone browser draw a typed space at the width the font file gives it,
#     whatever a rule says; the rule only changes the measured width, so text is drawn in one
#     place and measured in another. So no rule here changes a space: a rule changes the word,
#     the colon or the #, and looks at the space after it, never the other way round.
#   - Safari measures text in pieces between the places a line may break. A word typed in Latin
#     is one piece with the space after it, so a rule sees both. Each Chinese character is a
#     piece of its own.
#   - Word shapes Chinese text and the space after it as separate runs, so a rule never sees a
#     Chinese word and its space together.
#   Both are why only a word typed in Latin takes its width: the font marks those words
#   (features.gen_word_mark), and a rule on a marked word is safe in all three places.
#
# A vertical word's width (its colon area's advance) is likewise paid out as the space after it:
# the colon gives back the space's width (COLON_WIDTH) and the positioning counts its advance
# less that width (build_rules). Only a colon typed straight after a word, with no space, keeps
# its full advance: it is that word's width, which word_advance leaves alone (a part with a part
# after it is not the last one).
#
# A typed # is a blank cell on its own. In front of a word or a space it is 0 wide (HASH_WIDTH)
# and moves nothing; a word after a # takes its width like a word typed in Latin.
COLON = "blank_colon"
SPACE = config.UPEM          # the space's advance (base.py); a lone # is as wide
HASH = "numbersign"
MARK = "word_mark"             # in front of a word typed in Latin letters (features.gen_word_mark)
COLON_WIDTH = [
    "  lookup colon_width {",
    f"    ignore pos {WILD} {COLON}';",
    f"    pos {COLON}' <0 0 -{SPACE} 0>;",
    "  } colon_width;",
]
_DEPTH = 10                  # the most parts a word has


def word_advance(own_width: list[str]) -> list[str]:
    """The last part of a word takes the space's width when no space follows, if the word starts
    with the mark of a word typed in Latin or with a #. A word typed in Chinese has neither and is
    left alone (features.gen_word_mark says why)."""
    starts = f"[{HASH} {MARK}]"
    return [
        "  lookup word_advance {",
        f"    ignore pos {WILD}' {WILD};",            # not the word's last part
        f"    ignore pos {WILD}' @space_char;",       # the space is the width
        *([f"    ignore pos [{' '.join(own_width)}]';"] if own_width else []),   # : and | have a width already
        *(f"    pos {' '.join([starts] + [WILD] * n)} {WILD}' <0 0 {SPACE} 0>;" for n in range(_DEPTH, -1, -1)),
        "  } word_advance;",
    ]


HASH_WIDTH = [
    "  lookup hash_width {",
    f"    pos {HASH}' {WILD} <0 0 -{SPACE} 0>;",
    f"    pos {HASH}' @space_char <0 0 -{SPACE} 0>;",
    "  } hash_width;",
]


# Every part of a word gets a small width of its own, and the same amount back in its placement,
# so that apps built on Qt see the whole character. Qt measures text (QFontMetricsF::
# tightBoundingRect, QFontEngine::tightBoundingBox) by leaving out every glyph whose advance is 0.
# A word's parts are all 0 wide, so MuseScore framed a lyric around the one or two parts that had
# a width (a chord's second half, the last part of a word typed in Latin) and nothing else; the
# frame is also where a lyric can be clicked and what its spacing sees.
#
# A run of parts p1..pn (any glyphs of @ink_part in a row, whatever words they make) gets these
# pens, in INK_STEP units: p1 at 0, then s, 0, s, 0, … and the last part at s when n is even, at
# 2s when n is odd (so it moves too); after the run the pen is back where it was. Each part's
# placement takes off its pen, so every part is drawn exactly where it was and the run is exactly
# as wide as before, cut anywhere into runs: a run shaped on its own (Safari's pieces, Word's runs)
# comes to 0 as well. Only a lone part keeps 0 wide; it has no others to frame. @ink_part is
# @area_wild less the parts that draw nothing (EMPTY_PARTS: the colon, the chord's |…),
# which stay out of Qt's measure: Qt counts an empty glyph with a width as a point on the baseline.
#
# Apps that round each advance to a whole pixel (Qt with full hinting on Windows and Linux) round
# s too: at MuseScore's measuring size (360 dpi, a 10 pt lyric is 50 px) 20 units is 1 px, which
# survives the rounding, and a part is then drawn at most a pixel from where it was. The pens only
# swing between 0 and 2s, so the rounding never adds up along a word.
INK = "@ink_part"
EMPTY_PARTS = ("blank", "blank_bar", "blank_colon", "blank_grid")   # a word's parts that draw nothing
INK_STEP = 20
INK_DEPTH = 32               # parts counted back to the start of a run; a run longer than this
                             # gets the wrong pen after it (off by s, never more)
_INK = {"in": (0, 1), "back": (-1, -1), "on": (-1, 1), "last": (-2, -2)}   # (placement, advance) in s


def ink_lookups() -> list[str]:
    """The single adjustments ink_box calls, defined outside the feature."""
    s = INK_STEP
    return [line for name, (dx, adv) in _INK.items()
            for line in (f"lookup ink_{name} {{", f"  pos {INK} <{dx * s} 0 {adv * s} 0>;", f"}} ink_{name};")]


def _ink_kind(before: int, after: int) -> str | None:
    """Which adjustment a part gets, with `before` parts before it in its run (capped at
    INK_DEPTH) and `after` parts after it (capped at 2). ink_box and run_spacing both follow this."""
    if after == 0:
        return None if before == 0 else ("back" if before % 2 else "last")
    if before % 2 == 0:
        return "in"
    return "back" if after >= 2 else "on"


def ink_box() -> list[str]:
    """The lookup in `kern` that gives each part its INK_STEP (see above). Counted from the run's
    start, deepest first, so the first rule that matches has the exact count; at one count a rule
    that looks two or one parts ahead comes before the one that looks at none."""
    lines = ["  lookup ink_box {"]
    for before in range(INK_DEPTH, -1, -1):
        for after in (2, 1, 0):
            kind = _ink_kind(before, after)
            if kind is None:
                continue
            tokens = [INK] * before + [f"{INK}' lookup ink_{kind}"] + [INK] * after
            lines.append(f"    pos {' '.join(tokens)};")
    lines.append("  } ink_box;")
    return lines


def ink_steps(glyphs: list[str], parts: set[str]) -> tuple[list[int], list[int]]:
    """What ink_box adds to each glyph of a run: (placement, advance), for run_spacing and tests.
    `parts` is @ink_part's glyphs."""
    dx, adv = [0] * len(glyphs), [0] * len(glyphs)
    start = None
    for i, g in enumerate(glyphs):
        if g not in parts:
            start = None
            continue
        if start is None:
            start = i
        after = 0
        while after < 2 and i + 1 + after < len(glyphs) and glyphs[i + 1 + after] in parts:
            after += 1
        kind = _ink_kind(min(i - start, INK_DEPTH), after)
        if kind:
            dx[i], adv[i] = (v * INK_STEP for v in _INK[kind])
    return dx, adv


def run_spacing(design: Design, glyphs: list[str]) -> tuple[list[int], list[int]]:
    """What the font's width rules do to a run of glyphs, for the Builder's preview (/api/words):
    each glyph's advance and its extra x placement, after COLON_WIDTH, word_advance and HASH_WIDTH
    above, and ink_box's small widths with their placements, which cancel out. Advances start as
    the font's own: a control glyph's is its area's advance (base.control_widths), the space,
    `advance` and `#` one em, a part of a word and the mark of a word typed in Latin nothing.
    Change this with those rules."""
    def width(g: str) -> int:
        if g in config.CONTROL_GLYPHS:
            return next((a.advance for a in design.areas.values() if g in a.glyphs and a.advance > 0),
                        config.CONTROL_GLYPHS[g][1])
        if g in ("space", HASH):
            return SPACE
        return next((a.advance for a in design.areas.values() if g in a.glyphs), 0)
    wild = set(design.all_glyphs()) | {"blank", "blank_bar", COLON}
    spaces = ("space", "advance")
    own_width = {g for a in design.areas.values() if a.advance for g in a.glyphs}
    adv = [width(g) for g in glyphs]
    dx = [0] * len(glyphs)

    def starts_word(i: int) -> bool:
        """`[# mark] WILD{n} glyph'` for some n in 0..10: a # or a mark within reach, only parts between."""
        for n in range(_DEPTH + 1):
            j = i - 1 - n
            if j < 0 or (n and glyphs[j + 1] not in wild):
                return False
            if glyphs[j] in (HASH, MARK):
                return True
        return False
    colon = any(COLON in a.glyphs and a.advance for a in design.areas.values())
    for i, g in enumerate(glyphs):
        after = glyphs[i + 1] if i + 1 < len(glyphs) else None
        if colon and g == COLON and not (i and glyphs[i - 1] in wild):
            adv[i] -= SPACE                                    # COLON_WIDTH
        if g in wild and after not in wild and after not in spaces and g not in own_width and starts_word(i):
            adv[i] += SPACE                                    # word_advance
        if g == HASH and (after in wild or after in spaces):
            adv[i] -= SPACE                                    # HASH_WIDTH
    ink_dx, ink_adv = ink_steps(glyphs, wild - set(EMPTY_PARTS))   # ink_box
    return [a + b for a, b in zip(adv, ink_adv)], [a + b for a, b in zip(dx, ink_dx)]


def gen_gpos(design: Design) -> Emission:
    rules, skipped, reg = build_rules(design)
    lines = ["# --- positioning (jzpbuild.positioning): one rule per word shape, cursive chains ---"]
    lines += reg.render()
    lines += ink_lookups()
    lines.append("lookup pos_y {")
    lines += _with_breaks([r.render("y") for r in rules])
    lines.append("} pos_y;")
    lines.append("lookup pos_x {")
    lines += _with_breaks([r.render("x") for r in rules])
    lines.append("} pos_x;")
    lines += ["", "feature kern {", "  lookup pos_y;", "  lookup pos_x;"]
    colon = any(COLON in a.glyphs and a.advance for a in design.areas.values())
    if colon:
        lines += COLON_WIDTH
    own_width = sorted({g for a in design.areas.values() if a.advance for g in a.glyphs})
    lines += word_advance(own_width) + HASH_WIDTH + ink_box()
    lines.append("} kern;")
    return Emission(lines=lines, rules=rules, skipped=skipped, pair_lookups=len(reg.pairs),
                    other_classes=dict(reg.other))


# ---------------------------------------------------------------- statistics

_BYTES_PER_TOKEN = 2
_BYTES_PER_LOOKUP_RECORD = 4
_BYTES_PER_RULE = 14


def stats(design: Design) -> dict:
    """Shape/rule counts and a byte estimate, for the editor's badge."""
    rules, skipped, reg = build_rules(design)
    per_layout: dict[str, dict] = {}
    for l in design.layouts:
        mine = [r for r in rules if r.layout == l.name]
        per_layout[l.name] = {
            "shapes": len(enumerate_shapes(l)),
            "rules": len(mine),
            "skipped": sum(1 for s in skipped if s[0] == l.name),
            "est_bytes": sum(_BYTES_PER_RULE + _BYTES_PER_TOKEN * len(r.tokens)
                             + _BYTES_PER_LOOKUP_RECORD * sum(len(x) for x in r.y_lookups) for r in mine),
        }
    total = sum(v["est_bytes"] for v in per_layout.values())
    return {"rules": len(rules), "skipped": len(skipped), "pair_lookups": len(reg.pairs),
            "centering_lookups": len(reg.cens), "x_lookups": len(reg.xs),
            "est_bytes": total, "per_layout": per_layout,
            "skipped_by_layout": skipped_groups(skipped)}


def skipped_groups(skipped, max_examples: int = 8) -> dict[str, list[dict]]:
    """Skipped shape/glyph combinations grouped by cause, per layout, for the
    editor: {layout: [{kind, elem, axis, base, count, glyphs, examples}]}."""
    groups: dict[str, dict[tuple, dict]] = {}
    for lname, shape, pinned, msg, info in skipped:
        kind = info.get("kind", "other")
        key = (kind, info.get("elem") or ",".join(info.get("elems", [])), str(info.get("axis")), str(info.get("base")))
        g = groups.setdefault(lname, {}).setdefault(key, {
            "kind": kind, "elem": info.get("elem"), "elems": info.get("elems"), "axis": info.get("axis"),
            "base": info.get("base"), "count": 0, "base_glyphs": set(), "elem_glyphs": set(), "examples": []})
        g["count"] += 1
        if info.get("base_glyph"):
            g["base_glyphs"].add(info["base_glyph"])
        if info.get("elem_glyph"):
            g["elem_glyphs"].add(info["elem_glyph"])
        if len(g["examples"]) < max_examples:
            g["examples"].append({"names": list(shape.names), "pinned": {k: v for k, v in pinned.items() if v}, "message": msg})
    out: dict[str, list[dict]] = {}
    for lname, by_key in groups.items():
        lst = []
        for g in by_key.values():
            g["base_glyphs"] = sorted(g["base_glyphs"])
            g["elem_glyphs"] = sorted(g["elem_glyphs"])
            lst.append(g)
        out[lname] = sorted(lst, key=lambda g: -g["count"])
    return out
