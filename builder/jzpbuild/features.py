"""Generate the GSUB half of the feature file (classes + substitution lookups).

The goal is semantic equivalence with the previously hand-maintained
fontForgeFeatures.fea of the FontForge pipeline (removed; git tag
fontforge-final): every glyph class and
substitution rule is derived from components.csv, glyphRename.csv, and
algorithmic hui/decimal matrices. Hand-written disambiguation rules live in
inputs/edge_cases.fea and are included verbatim.

Rule ORDER within the hui lookups is load-bearing (a 2-token hui like
`one one` must be tried before its 1-token prefix `one`); hui_sequence()
below is the one place that order is spelled out.
"""

import contextvars

from fontTools.agl import UV2AGL

from . import config
from .data import (
    GlyphRow, load_components, load_char_to_glyph_name_rows, load_design,
    resolve_char_to_glyph_name,
)
from .positioning.emit import EMPTY_PARTS
from .validate import validate_or_raise

# ---------------------------------------------------------------------------
# static configuration that is not derivable from the CSV

# ASCII digit glyph names
DIGIT = {0: "zero", 1: "one", 2: "two", 3: "three", 4: "four", 5: "five",
         6: "six", 7: "seven", 8: "eight", 9: "nine"}

# hui number -> ascii glyph token sequence
def hui_ascii(n: int) -> str:
    if n <= 9:
        return DIGIT[n]
    return f"one {DIGIT[n - 10]}"

# hui number -> Chinese ch_* glyph token sequence
def hui_ch(n: int) -> str:
    if n <= 10:
        return f"ch_{n}"
    return f"ch_10 ch_{n - 10}"

# 。 点 點 徽: a decimal point (十点二 = 十徽二 = 10.2), and alone at the end of the number they end it
# (十徽 = 10, 十二徽 = 12). 分 may close the decimal (十徽二分 = 10.2). Before a word starting with 半
# (半轮, 半扶), 徽 ends the number instead (名九徽半轮 = 9 then 半轮; 名九半轮 is still 9.5 then 轮).
PERIOD_SUBS = ["ch_period", "ch_dian", "ch_dian_trad", "ch_hui"]
HUI_END = "ch_hui"          # 徽
FEN = "ch_fen"              # 分
# 弦 絃 after a number: it's a string (名九七弦 = hui 9, string 7, not 9.7); S does the same in ASCII (s97S)
STRING_MARK_GLYPHS = ("ch_xian", "ch_xian_trad")
STRING_MARK_LATIN = "S"
XIAN = f"[ {' '.join(STRING_MARK_GLYPHS)} {STRING_MARK_LATIN} ]"

# The Builder's spelling preview generates GSUB from an unsaved design and unsaved
# rows; it sets this for the duration of one call (per thread, so concurrent
# requests don't see each other's design).
_DESIGN_OVERRIDE: contextvars.ContextVar = contextvars.ContextVar("design_override", default=None)


def _design():
    return _DESIGN_OVERRIDE.get() or load_design()


def hui_sequence(spell, wai: str = "ch_wai", last: int = 10) -> list[tuple[str, int]]:
    """(input token sequence, hui number) pairs in the order every hui lookup
    enumerates them: 11-13 first (so they aren't shadowed by their shorter
    1-token prefixes), then 外 as 13, then 1..`last`. `spell` renders one
    hui number as tokens (hui_ascii, hui_ch, ...); `wai` is 外's own glyph
    in the same spelling system."""
    return ([(spell(h), h) for h in (11, 12, 13)] + [(wai, 13)]
            + [(spell(h), h) for h in range(1, last + 1)])


def decimals(spell) -> list[tuple[str, int]]:
    """(decimal token, md_* suffix) for the decimals 1..9 plus 半 (= .5)."""
    return [(spell(d), d) for d in range(1, 10)] + [("ch_ban", 5)]


_LEGACY_AREA = {"area_char": "char", "area_chord": "chord", "area_fy": "fy", "area_left": "left",
                "area_hui": "hui", "area_mod_jc": "jc", "area_mod_zhu": "zhu",
                "area_right": "right", "area_string": "string"}


def hui_class_glyphs(rows: list[GlyphRow]) -> list[str]:
    return list(_design().areas["hui"].glyphs)


def area_glyphs(rows: list[GlyphRow], area: str) -> list[str]:
    """Member glyphs of a design.json area (legacy column names accepted)."""
    return list(_design().areas[_LEGACY_AREA.get(area, area)].glyphs)


def all_component_glyphs(rows: list[GlyphRow]) -> list[str]:
    """Everything that can appear inside a composed word (@area_wild)."""
    names = {r.glyph_name for r in rows}
    names.update(_design().all_glyphs())
    names.update(["blank", "blank_bar", "blank_colon"])
    return sorted(names)


def vertical_only_glyphs() -> list[str]:
    """Glyphs only a vertical word can place: in an area a layout opening with the colon
    uses, and in no area any other layout uses (上, 下, 退…). A word holding one gets its
    `:` without it being typed (gen_auto_colon), since no other word type could lay it out."""
    design = _design()
    colon_areas = {n for n, a in design.areas.items() if "blank_colon" in a.glyphs}

    def areas(slots) -> set[str]:
        return {e.area for s in slots for alt in s.alternatives for e in alt}

    vertical: list[str] = []
    other: set[str] = set()
    for layout in design.layouts:
        first = layout.slots[0] if layout.slots else None
        opens_with_colon = bool(colon_areas) and first is not None and not first.optional \
            and areas([first]) <= colon_areas
        for name in sorted(areas(layout.slots), key=list(design.areas).index):
            glyphs = design.areas[name].glyphs
            if opens_with_colon:
                vertical += [g for g in glyphs if g not in vertical]
            else:
                other.update(glyphs)
    return [g for g in vertical if g not in other and g not in MARKERS]


# A 2 × 2 word is typed with two colons: `::` becomes the colon and this marker, so the word is
# still a vertical word to every rule that looks for the colon (the automatic colon, the centred
# forms, the width) and the marker tells the grid word type apart from a stack of rows.
GRID = "blank_grid"
MARKERS = ("blank_colon", GRID)


def vertical_reach() -> int:
    """How many glyphs the rules that look along a vertical word (the automatic colon, the centred
    forms) may have to look past: the longest vertical word less its colon and the glyph looked
    for, so five rows of finger + 徽 are covered. Never fewer than the 6 they always had."""
    from .positioning.shapes import enumerate_shapes
    design = _design()
    colon_areas = {n for n, a in design.areas.items() if "blank_colon" in a.glyphs}
    longest = 0
    for layout in design.layouts:
        first = layout.slots[0] if layout.slots else None
        if first and not first.optional and {e.area for alt in first.alternatives for e in alt} <= colon_areas:
            longest = max([longest] + [len(s.elements) for s in enumerate_shapes(layout)])
    return max(6, longest - 2)


def has_grid() -> bool:
    """Whether a design area holds the grid marker (only then is `::` read as a grid)."""
    return any(GRID in a.glyphs for a in _design().areas.values())


def gen_grid_colon() -> list[str]:
    """`::` -> blank_colon blank_grid, ahead of the single colon (`:` -> blank_colon)."""
    if not has_grid():
        return []
    return ["",
            "  # two colons start a 2 x 2 word: the colon, then the grid marker",
            "  lookup grid_colon {",
            "    sub colon' colon by blank_colon;",
            f"    sub blank_colon colon' by {GRID};",
            "  } grid_colon;",
            ""]


# ---------------------------------------------------------------------------
# class definitions


def gen_classes(rows: list[GlyphRow]) -> list[str]:
    vert_pairs = [(r.glyph_name, r.vert_variant) for r in rows if r.vert_variant]
    lines = ["# area classes (generated from design.json)"]
    for name, area in _design().areas.items():
        lines.append(f"  @area_{name} = [ {' '.join(area.glyphs)} ];")
    lines += [
        "  # legacy aliases (classic gpos.py, edge_cases.fea)",
        "  @area_right_all = @area_right;",
        "  @area_cuo_bar = @area_bar;",
        "  @area_left_rt = @area_left;",
        "  @area_hui_rt = @area_hui;",
        "  @area_jc_rt = @area_jc;",
        "  @area_zhu_rt = @area_zhu;",
        "  @area_string_rt = @area_string;",
        "  @area_string_top = @area_string;",
        "  @area_string_bottom = @area_string;",
        "",
        f"  @area_period_subs = [ {' '.join(PERIOD_SUBS)} ];",
        "",
        "  @area_char_colon = @area_colon;",
    ]
    for i in (1, 2, 3, 4):
        lines += [
            f"  @area_char{i} = @area_char;",
            f"  @area_left_{i} = @area_left;",
            f"  @area_hui_{i} = @area_hui;",
        ]
    lines += [
        "",
        "  # vert-mode conversions: left-aligned glyph -> centered variant when in char layout",
        f"  @area_to_md_for_vert_from = [ {' '.join(p[0] for p in vert_pairs)} ];",
        f"  @area_to_md_for_vert_to =   [ {' '.join(p[1] for p in vert_pairs)} ];",
        "",
        f"  @area_wild = [ {' '.join(all_component_glyphs(rows))} ];",
        "  # the parts with ink, which get a small width each (positioning/emit.py, ink_box)",
        f"  @ink_part = [ {' '.join(g for g in all_component_glyphs(rows) if g not in EMPTY_PARTS)} ];",
        "",
    ]
    vertical_only = vertical_only_glyphs()
    if vertical_only:
        lines += [
            "  # glyphs only a vertical word can place, and what a word without a typed colon holds",
            f"  @area_vert_only = [ {' '.join(vertical_only)} ];",
            f"  @auto_colon_word = [ {' '.join(word_start_glyphs(rows))} ];",
            "",
        ]
    lines += [
        "  # right-hand technique selectors (one layout family each)",
    ]
    for key, members in config.RIGHT_SELECTORS.items():
        lines.append(f"  @area_right__{key} = [ {' '.join(members)} ];")
    lines += [
        "  @area_chord__cuo = @area_chord;",
        "",
        "  # special characters",
        "  @new_word_char = [ numbersign blank_colon ];",
        "  @space_char = [ space advance ];",
    ]
    return lines


# ---------------------------------------------------------------------------
# symbol (ASCII digit) lookups


def gen_s2j_lat_ch_period_liga() -> list[str]:
    """<ascii hui> <period-like char> <ascii decimal> -> md_H.D (e.g. 7点6)."""
    lines = ["lookup s2j_lat_ch_period_liga {"]
    for dd, target in decimals(DIGIT.__getitem__):
        parts = [f"sub {tok} @area_period_subs {dd} by md_{h}.{target};"
                 for tok, h in hui_sequence(hui_ascii)]
        lines.append("  " + "  ".join(parts))
    # 10徽2分 -> md_10.2 (分 closing the decimal)
    for d in range(1, 10):
        parts = [f"sub {tok} @area_period_subs {DIGIT[d]} {FEN} by md_{h}.{d};" for tok, h in hui_sequence(hui_ascii)]
        lines.append("  " + "  ".join(parts))
    lines.append("} s2j_lat_ch_period_liga;")
    return lines


def gen_s2j_liga() -> list[str]:
    lines = ["lookup s2j_liga {", "  # decimal liga"]
    for h in range(1, 14):
        parts = [f"sub {hui_ascii(h)} period by md_{h}.blank;"]
        parts += [f"sub {hui_ascii(h)} period {DIGIT[d]} by md_{h}.{d};" for d in range(1, 10)]
        lines.append("  " + " ".join(parts))
    lines += [
        "",
        "  # whole hui liga",
        "  sub one comma by md_1; # :1,3 (one three) v. :13 (thirteen)",
        "  sub one zero by md_10;",
        "  sub one one by md_11;",
        "  sub one two by md_12;",
        "  sub one three plus by md_wai;",
        "  sub one three by md_13;",
        "} s2j_liga;",
    ]
    return lines


def gen_s2j_single() -> list[str]:
    return [
        "lookup s2j_single {",
        "  sub [  zero one two three four five six seven eight nine ]",
        "    by [ md_san md_1 md_2 md_3 md_4 md_5 md_6 md_7 md_8 md_9 ];",
        "  sub slash by mod_chuo;",
        "  sub backslash by mod_zhu;",
        "  sub greater by mod_ji;",
        "  sub asterisk by md_placeholder;",
        "} s2j_single;",
    ]


# ---------------------------------------------------------------------------
# latin lookups


BRACKETS = {"[": "bracketleft", "]": "bracketright"}
# ~ marks a variant at the end of a spelling (an~2 is 按乙, an~3 按丙: the number follows the heavenly stem in
# its 简体, 甲 being the plain one); with its digit it goes in l2j_digit_liga, ahead of the number lookups
LATIN_MARKS = {**BRACKETS, "~": "asciitilde"}


def spell_latin(key: str) -> str:
    """'zhi4' -> 'z h i four' (letters stay letters, digits, [ ] and ~ become glyph names)."""
    return " ".join(DIGIT[int(c)] if c.isdigit() else LATIN_MARKS.get(c, c) for c in key)


def latin_entries(rows: list[GlyphRow]) -> dict[str, str]:
    """latin spelling -> glyph, deduped: non-area_char rows win.

    The area_char duplicates (md_lun, md_banlun, md_yan, md_jiu2, ...) are the
    centered vert-mode variants; they are reached via @area_to_md_for_vert
    conversion, not by direct input, so the lg_*/original glyph wins the key.
    """
    entries: dict[str, tuple[str, bool]] = {}  # key -> (glyph, is_char_row)
    for r in rows:
        keys = []
        keys += r.spells("latin") + r.spells("latin_alt")    # each field may hold several, space-separated
        # uppercase multi-letter chord keys live in the `common` column
        if r.common and len(r.common) > 1 and r.common.isalpha():
            keys.append(r.common)
        is_char = r.in_area("area_char") and len(r.areas) == 1
        for k in keys:
            if k not in entries or (entries[k][1] and not is_char):
                entries[k] = (r.glyph_name, is_char)
    return {k: g for k, (g, _) in entries.items()}


def gen_l2j_liga(rows: list[GlyphRow]) -> list[str]:
    entries = latin_entries(rows)
    multi = [(k, g) for k, g in entries.items() if len(k) > 1]
    # longest first so greedy ligature matching prefers the longer spelling
    multi.sort(key=lambda kg: -len(kg[0]))
    lines = ["lookup l2j_liga {"]
    lines += [f"  sub {spell_latin(k)} by {g};" for k, g in multi]
    lines.append("} l2j_liga;")
    return lines


def digit_entries(rows: list[GlyphRow]) -> list[tuple[str, str]]:
    """Latin spellings that contain a digit (zhi4, xi4, fu4), longest first, and the spellings they could
    cut into.

    The number lookups (s2j_*) run before latin input and would read the digit
    as a string or position number (xi4 -> 息 + string 4), so these spellings
    get their own lookup that runs ahead of the number lookups. A letters-only spelling that ends where a
    digit spelling begins (banfu, before fu2 in banfu2) runs there too: typing goes left to right, the
    longest spelling first, so banfu2 is 半扶 + string 2, not 半 + fu2. So does every spelling with one of
    those in it, at its start (banfuX) or further in (zhezhusheng, with zhu): this lookup runs over the whole
    word before the others, so it would take the zhu out of zhezhusheng first, leaving z + 合 + 注 + 声."""
    entries = latin_entries(rows)
    digits = {k for k in entries if any(c.isdigit() for c in k)}
    heads = {k[:next(i for i, c in enumerate(k) if c.isdigit())] for k in digits}
    words = [k for k in entries if k not in digits and len(k) > 1]
    # a spelling whose end is the start of a digit spelling: their letters overlap
    cut = {k for k in words for h in heads for i in range(1, len(h) + 1) if len(k) > i and k.endswith(h[:i])}
    # and every spelling with one of these in it, until none is left out (a spelling found here can be in another)
    early = digits | cut
    while more := {k for k in words if k not in early and any(len(k) > len(c) and c in k for c in early)}:
        early |= more
    cut = early - digits
    out = [(k, entries[k]) for k in digits | cut]
    out.sort(key=lambda kg: (-len(kg[0]), kg[0]))
    return out


def gen_l2j_digit_liga(rows: list[GlyphRow]) -> list[str]:
    entries = digit_entries(rows)
    if not entries:
        return []
    lines = ["lookup l2j_digit_liga { # spellings with a digit, ahead of the number lookups"]
    lines += [f"  sub {spell_latin(k)} by {g}; # {k}" for k, g in entries]
    lines.append("} l2j_digit_liga;")
    return lines


def gen_l2j_single(rows: list[GlyphRow]) -> list[str]:
    entries = latin_entries(rows)
    single = [(k, g) for k, g in entries.items() if len(k) == 1 and (k.isalpha() or k in BRACKETS)]
    lines = ["lookup l2j_single {"]
    lines += [f"  sub {spell_latin(k)} by {g};" for k, g in single]
    lines.append("} l2j_single;")
    return lines


# ---------------------------------------------------------------------------
# Chinese lookups


def gen_c2j_char_symbols() -> list[str]:
    """， ： ｜ typed in Chinese become , : | ahead of the Chinese spellings (after the number and
    Latin lookups, so 名九，三 still reads its comma there)."""
    return [
        "lookup c2j_char_symbols {",
        "  sub [ ch_comma ch_colon ch_bar ]",
        "  by [ comma colon bar ];",
        "} c2j_char_symbols;",
    ]


BRACKETS_ZH = [("【", "ch_bracketleft", "bracketleft"), ("】", "ch_bracketright", "bracketright")]


def gen_c2j_bracket_symbols(rows: list[GlyphRow]) -> list[str]:
    """【 】 typed in Chinese become [ ], ahead of the Latin lookups, so a Latin spelling with [ or ]
    answers to them too (brackets mean nothing else to the font). A bracket a Chinese spelling uses
    (typing_preview.CHINESE_RE allows them) is left alone, so it types that glyph instead."""
    claimed = {ch for r in rows for w in r.spells("simplified") + r.spells("traditional") for ch in w}
    keep = [(c, a) for ch, c, a in BRACKETS_ZH if ch not in claimed]
    if not keep:
        return []
    return ["lookup c2j_bracket_symbols {",
            *[f"  sub {c} by {a};" for c, a in keep],
            "} c2j_bracket_symbols;"]


def gen_c2j_char_left(rows: list[GlyphRow], c2g: dict[str, str]) -> list[str]:
    lines = ["lookup c2j_char_left { # this way, 名七五 is interpreted as s7.5"]
    for r in rows:
        if not r.in_area("area_left"):
            continue
        for w in r.spells("simplified"):
            if len(w) == 1:        # a longer one is a ligature, in c2j_char_liga
                lines.append(f"  sub {c2g[w]} by {r.glyph_name}; # {c2g[w]}={w}")
    lines.append("} c2j_char_left;")
    return lines


def point_entries(rows: list[GlyphRow]) -> list[tuple[str, str]]:
    """(spelling, glyph) of the words that start with a point (点子), and any longer spelling with one further in,
    the longest first. Not one with a number after the point: 点二 is a decimal (十点二 = 10.2)."""
    entries = {**chinese_entries(rows, "traditional"), **chinese_entries(rows, "simplified")}
    first = [k for k in entries if len(k) > 1 and k[0] in "点點徽。" and k[1] not in CH_NUMERIC]
    return sorted(((k, g) for k, g in entries.items() if any(p in k for p in first)), key=lambda e: (-len(e[0]), e[0]))


def gen_c2j_point_word(rows: list[GlyphRow], c2g: dict[str, str]) -> list[str]:
    """A word that starts with a point is read whole before the numbers: 三点子轻连 is 3, 点子, 轻, 连, where 三点
    would otherwise be 3 with its point and leave 子. Empty when no spelling is such a word."""
    entries = point_entries(rows)
    if not entries:
        return []
    return ["lookup c2j_point_word {",
            *[f"  sub {' '.join(c2g[c] for c in k)} by {g}; # {k}" for k, g in entries],
            "} c2j_point_word;"]


def gen_c2j_hui_before_word(rows: list[GlyphRow], c2g: dict[str, str]) -> list[str]:
    """徽 before a word that starts with 半 (半轮, 半扶…) ends the hui number, as a comma does: 名九徽半轮六
    is 9, then 半轮 (名九，半轮六), where 徽半 would otherwise be .5. So does a point (徽 点 點 。 or a dot)
    before a number, in Chinese or in digits, that 弦 marks as a string: 名九徽七弦 and 名9徽7弦 are 9,
    string 7. Runs before every decimal lookup, the Latin-digit ones included."""
    seconds = sorted({c2g[v[1]] for r in rows for v in r.spells("simplified") + r.spells("traditional")
                      if len(v) >= 2 and v[0] == "半" and v[1] in c2g})
    lines = ["lookup c2j_hui_before_word {"]
    lines += [f"  sub {HUI_END}' ch_ban {g} by comma;" for g in seconds] or ["  sub ch_hui' ch_ban ch_hui by ch_hui;"]
    # a number then 弦 is a string, whatever point comes before it: 名九徽七弦 = 名九，七弦 (9, string 7), not 9.7
    # the number in Chinese or in digits (名9徽7弦), the point Chinese or a dot (名9.7弦)
    digits = " ".join([hui_ch(d) for d in range(1, 10)] + [DIGIT[d] for d in range(1, 10)])
    lines.append(f"  sub [ {' '.join(PERIOD_SUBS)} period ]' [ {digits} ] {XIAN} by comma;")
    lines.append("} c2j_hui_before_word;")
    return lines


def gen_c2j_char_deci_period_liga() -> list[str]:
    """Chinese hui + period-like char (+ optional Chinese decimal)."""
    lines = ["lookup c2j_char_deci_period_liga {"]
    # bare hui + period char (十二徽 -> md_12)
    parts = [f"sub {tok} @area_period_subs by md_{h};" for tok, h in hui_sequence(hui_ch)]
    lines.append("  " + "  ".join(parts))
    # hui + period char + decimal (十点二 -> md_10.2)
    for dd, target in decimals(hui_ch):
        parts = [f"sub {tok} @area_period_subs {dd} by md_{h}.{target};"
                 for tok, h in hui_sequence(hui_ch)]
        lines.append("  " + "  ".join(parts))
    # hui + period char + decimal + 分 (十徽二分 -> md_10.2: 分 closes the decimal)
    for d in range(1, 10):
        parts = [f"sub {tok} @area_period_subs {hui_ch(d)} {FEN} by md_{h}.{d};" for tok, h in hui_sequence(hui_ch)]
        lines.append("  " + "  ".join(parts))
    lines.append("} c2j_char_deci_period_liga;")
    return lines


def gen_c2j_char_deci_liga_parts() -> list[str]:
    """Safari-compatible multi-step Chinese decimal ligatures.

    Safari can't handle `a b' c' -> d` contextual ligatures, only
    `a b c' -> d`, so hui+decimal collapses in two steps: first the decimal
    glyph absorbs the pair meaning (part1), then the leftover hui glyph is
    merged away (part2). ch_10 alone ("十二" = 10+2 vs 12) needs its own
    pass (parts 3/4) so that 十一/十二/十三 aren't shadowed.
    """
    # ch_10 is left out of parts 1/2 (last=9) and handled in parts 3/4 --
    # here it would shadow 十一/十二/十三.
    decs = " ".join(dd for dd, _ in decimals(hui_ch))
    lines = ["lookup c2j_char_deci_liga_part1 {"]
    # 名九七弦: 七 is a string (弦), not 9.7
    lines += [f"  ignore sub @area_left {tok} [ {decs} ]' {XIAN};" for tok, _ in hui_sequence(hui_ch, last=9)]
    for dd, target in decimals(hui_ch):
        parts = [f"sub @area_left {tok} {dd}' by md_{h}.{target};"
                 for tok, h in hui_sequence(hui_ch, last=9)]
        lines.append("  " + "  ".join(parts))
    lines.append("} c2j_char_deci_liga_part1;")

    lines.append("lookup c2j_char_deci_liga_part2 {")
    for d in range(1, 10):
        parts = [f"sub {tok} md_{h}.{d} by md_{h}.{d};" for tok, h in hui_sequence(hui_ch, last=9)]
        lines.append("  " + "  ".join(parts))
    lines.append("} c2j_char_deci_liga_part2;")

    lines.append("lookup c2j_char_deci_liga_part3 {")
    lines.append(f"  ignore sub @area_left ch_10 [ {decs} ]' {XIAN};")
    # 十 + a decimal: 十四 … 十九 and 十半 (10.4, 10.5). 十一 十二 十三 are hui 11, 12, 13 (c2j_char_liga):
    # 10.2 is written 十徽二 or 十点二
    for dd, target in decimals(hui_ch):
        if dd not in ("ch_1", "ch_2", "ch_3"):
            lines.append(f"  sub @area_left ch_10 {dd}' by md_10.{target};")
    lines.append("} c2j_char_deci_liga_part3;")

    lines.append("lookup c2j_char_deci_liga_part4 {")
    for d in range(1, 10):
        lines.append(f"  sub ch_10 md_10.{d} by md_10.{d};")
    lines.append("} c2j_char_deci_liga_part4;")
    return lines


def chinese_entries(rows: list[GlyphRow], col: str) -> dict[str, str]:
    """Chinese spelling -> glyph for the given column, non-area_char rows win."""
    entries: dict[str, tuple[str, bool]] = {}
    for r in rows:
        is_char = r.in_area("area_char") and len(r.areas) == 1
        for key in r.spells(col):
            if key not in entries or (entries[key][1] and not is_char):
                entries[key] = (r.glyph_name, is_char)
    return {k: g for k, (g, _) in entries.items()}


# Chinese number spellings handled by the deci lookups, not the generic ones
CH_NUMERIC = {"一", "二", "三", "四", "五", "六", "七", "八", "九", "十",
              "十一", "十二", "十三", "外", "就", "半", "散"}


def gen_c2j_liga(rows: list[GlyphRow], c2g: dict[str, str], col: str, name: str) -> list[str]:
    entries = chinese_entries(rows, col)
    lines = [f"lookup {name} {{"]
    # 十一/十二/十三 must still ligate to md_11/12/13 ahead of single 十
    if col == "simplified":
        for key in ("十一", "十三", "十二"):
            names = " ".join(c2g[c] for c in key)
            note = " ".join(f"{c2g[c]}={c}" for c in key)
            lines.append(f"  sub {names} by {entries.pop(key)}; # {note}")
    for key, glyph in entries.items():
        if len(key) > 1 and key not in CH_NUMERIC:
            names = " ".join(c2g[c] for c in key)
            note = " ".join(f"{c2g[c]}={c}" for c in key)
            lines.append(f"  sub {names} by {glyph}; # {note}")
    lines.append(f"}} {name};")
    return lines


def gen_c2j_single(rows: list[GlyphRow], c2g: dict[str, str], col: str, name: str) -> list[str]:
    # left-hand chars (名中食大跪) are handled earlier by c2j_char_left
    left_keys = {k for r in rows if r.in_area("area_left") for k in r.spells(col)}
    entries = chinese_entries(rows, col)
    lines = [f"lookup {name} {{"]
    for key, glyph in entries.items():
        if len(key) == 1 and key not in left_keys:
            lines.append(f"  sub {c2g[key]} by {glyph}; # {c2g[key]}={key}")
    lines.append(f"}} {name};")
    return lines


# ---------------------------------------------------------------------------
# md-glyph number lookups (post-conversion, shared by ASCII and Chinese input)


def gen_char_deci_liga_parts() -> list[str]:
    """hui-glyph + string-glyph collapse (s7 5 -> s7.5) in Safari-safe steps."""
    md_hui = "md_{}".format
    lines = ["lookup char_deci_liga_part1 {"]
    # s97弦 / 名九七弦: a number before 弦 is a string, not a decimal
    singles = " ".join(f"md_{d}" for d in range(1, 10))
    lines += [f"  ignore sub @area_left {tok} [ {singles} ]' {XIAN};" for tok, _ in hui_sequence(md_hui, wai="md_wai")]
    for d in range(1, 10):
        parts = [f"sub @area_left {tok} md_{d}' by md_{h}.{d};"
                 for tok, h in hui_sequence(md_hui, wai="md_wai")]
        lines.append("  " + "  ".join(parts))
    lines.append("} char_deci_liga_part1;")

    lines.append("lookup char_deci_liga_part2 {")
    for d in range(1, 10):
        parts = [f"sub {tok} md_{h}.{d} by md_{h}.{d};" for tok, h in hui_sequence(md_hui, wai="md_wai")]
        lines.append("  " + "  ".join(parts))
    lines.append("} char_deci_liga_part2;")
    return lines


def gen_string_marks(rows: list[GlyphRow]) -> list[str]:
    """弦 (絃) after a string's number, or S typed after it, is consumed: 七弦 = 7S = string 7. Defined after
    the decimal merges, which leave a number before 弦 alone (their ignore rules).

    A number that starts its word types the number's string-only copy when it is the whole word (五 = 5 =
    md_5_str, schema.string_twins, which only the string area holds: a lone number is a string, as :5 draws
    it) or 弦 follows it (五弦 = 5S). After another part of the word (名九七弦, k5S) the number is read in its
    place as before, and keeps its own glyph."""
    twin = {num: t for t, num in _design().twins.items()}
    nums = [g for g in area_glyphs(rows, "string") if g.startswith("md_") and g not in twin.values()]
    lines = []
    alone = [g for g in nums if g in twin]
    if alone:
        # a number that is its whole word is a string too (3 = 三 = string 3, as :3 and 3S draw it): nothing of
        # the word before it, nothing after it (a 3, or 三徽 typed alone is one md_3 by now, so a string too).
        # 弦 / S after it is string_alone's; a comma or point still there belongs to the word.
        before = " ".join(["@area_wild", "colon", "bar", "comma", "period", "underscore", "blank", *PERIOD_SUBS, FEN])
        after = " ".join(["@area_wild", "colon", "bar", "comma", "period", "underscore", "blank", *PERIOD_SUBS, FEN, *STRING_MARK_GLYPHS, STRING_MARK_LATIN])
        lines += ["lookup number_alone {",
                  # a comma, point or gap before it is still there too (:suo,3, 0.5, s7_5): the word goes on
                  f"  ignore sub [ {before} ] [ {' '.join(alone)} ]';",
                  f"  ignore sub [ {' '.join(alone)} ]' [ {after} ];"]
        lines += [f"  sub {g}' by {twin[g]};" for g in alone]
        lines.append("} number_alone;")
        lines += ["lookup string_alone {",
                  # a colon or chord bar is still typed then (they're read after the numbers): :5S and |5S are :5 and |5
                  f"  ignore sub [ @area_wild colon bar ] [ {' '.join(alone)} ]' {XIAN}';"]
        lines += [f"  sub {g}' {XIAN}' by {twin[g]};" for g in alone]
        lines.append("} string_alone;")
    lines.append("lookup string_marks {")
    for x in (*STRING_MARK_GLYPHS, STRING_MARK_LATIN):
        lines.append("  " + " ".join(f"sub {g} {x} by {g};" for g in nums))
    lines.append("} string_marks;")
    return lines


def gen_hui_and_commas(rows: list[GlyphRow]) -> list[str]:
    """A comma after a hui glyph is consumed (s7,5 = hui 7 + string 5).

    Must be spelled out per glyph: `sub @area_hui comma by @area_hui;`
    doesn't work.
    """
    lines = ["lookup hui_and_commas {"]
    parts = [f"sub {g} comma by {g};" for g in hui_class_glyphs(rows)]
    lines.append("  " + " ".join(parts))
    # 徽 ends the hui number as a comma does (十徽 = 10, 名九徽半轮六 = 名九，半轮六)
    lines.append("  " + " ".join(f"sub {g} {HUI_END} by {g};" for g in hui_class_glyphs(rows)))
    lines += [
        "  # special case for :名九，半轮六 otherwise it would get s9.5 (wrong) instead of s9 (right)",
        "  sub comma md_banlun by md_banlun;",
        "  sub comma lg_banlun by lg_banlun;",
        "} hui_and_commas;",
    ]
    return lines


# ---------------------------------------------------------------------------
# automatic colon: shang34 = :shang34


def word_start_glyphs(rows: list[GlyphRow]) -> list[str]:
    """What can start a word without a typed `:` (@area_wild minus the colon itself)."""
    return [g for g in all_component_glyphs(rows) if g not in MARKERS]


def gen_auto_colon_insert(rows: list[GlyphRow]) -> list[str]:
    """X -> blank_colon X, for the first glyph of a word that needs its colon."""
    if not vertical_only_glyphs():
        return []
    lines = ["lookup auto_colon_insert {"]
    lines += [f"  sub {g} by blank_colon {g};" for g in word_start_glyphs(rows)]
    lines.append("} auto_colon_insert;")
    return lines


def gen_auto_colon() -> list[str]:
    """A word holding a glyph only a vertical word can place gets its `:` in front.

    Runs after the inline `sub colon by blank_colon`, so a typed colon counts as part of
    the word (and as a word start: `:shang` keeps one colon), and before the vert-mode
    conversions, so `lun3shang` also gets md_lun. The look-ahead stops at a space, a `+`
    or a typed colon, none of which is in @auto_colon_word."""
    if not vertical_only_glyphs():
        return []
    word = "@auto_colon_word"
    lines = ["", "  # a word only a vertical layout can place gets its colon: shang34 = :shang34",
             "  lookup auto_colon {",
             f"    ignore sub @area_wild {word}';"]
    for n in range(vertical_reach(), -1, -1):
        between = "".join(f" {word}" for _ in range(n))
        lines.append(f"    sub {word}' lookup auto_colon_insert{between} @area_vert_only;")
    lines.append("    sub @area_vert_only' lookup auto_colon_insert;")
    lines.append("  } auto_colon;")
    return lines


# ---------------------------------------------------------------------------
# whole words while typing


def typed_glyphs(c2g: dict[str, str]) -> list[str]:
    """Every glyph a spelling can be typed with: printable ASCII but the space, and the
    characters of the Chinese spellings (the same characters base.py keeps)."""
    ascii_names = [UV2AGL[u] for u in config.BASE_KEEP_CODEPOINTS if u > 0x20 and u in UV2AGL]
    return list(dict.fromkeys(ascii_names + sorted(set(c2g.values()))))


def gen_hold_words(c2g: dict[str, str]) -> list[str]:
    """Changes no glyph; it tells the shaper that a word can't be split. HarfBuzz marks every
    match of a contextual rule unsafe to break, so a run of typed characters is unsafe to break
    anywhere inside it. Without this, a browser that reshapes only the end of a word as you
    type (Chrome keeps the shaped `sh` of `shan` when the `g` comes) shows `shang` as
    md_ming + lg_tuo + `ang` instead of md_shang, and `daiqi` horizontally.

    Chrome 153 still splits a run whose glyphs are one per character with a single advance
    (`sh`, `ba`: two zero-width glyphs): it stores such a run compactly and treats every
    offset in it as safe to break, whatever the font says (ShapeResult::
    CachedPreviousSafeToBreakOffset). Later Chromium only does that for fixed-pitch fonts."""
    return ["lookup hold_words { # no substitution: a typed word is unsafe to break",
            f"  @typed = [ {' '.join(typed_glyphs(c2g))} ];",
            "  ignore sub @typed' @typed;",
            "} hold_words;"]


WORD_MARK = "word_mark"
def word_starters() -> list[str]:
    """The characters a word typed in Latin can start with: printable ASCII but the space, # (it has
    rules of its own) and + (an advance, not part of a word)."""
    return [UV2AGL[u] for u in config.BASE_KEEP_CODEPOINTS
            if 0x20 < u < 0x7F and u in UV2AGL and chr(u) not in "#+"]


def gen_word_mark() -> list[str]:
    """A zero-width mark in front of every word typed in Latin (ASCII), which lets that word take
    its width when no space follows it (positioning/emit.py: word_advance). A word typed in Chinese
    gets none and keeps today's behaviour, the space or + after it is its width, because two
    programs never show the font a Chinese word together with what is around it:
      - Safari measures it a character at a time, so a part that took a width alone would be
        counted once per character;
      - Word shapes Chinese and the space after it as separate runs, so a word that took its
        width when it saw no space would take it before every space too.
    A character after any other typed character is inside a word and gets no mark, except after a
    +, which ends a word. The mark is
    told apart by where it came from, not by script: Safari mishandles a rule that only one script
    has when a line mixes Latin and Chinese (all measured with test fonts, 2026-11)."""
    starters = word_starters()
    cls = f"[{' '.join(starters)}]"
    # lookups run in the order they are written, so these come before every spelling lookup:
    # there a letter is still a letter, and a Chinese character is still in @typed
    return (["lookup word_mark_insert {"]
            + [f"  sub {c} by {WORD_MARK} {c};" for c in starters]
            + ["} word_mark_insert;",
               "lookup word_mark_latin {",
               # a + ends a word (it is an advance), so what follows it starts one: k7+k7. Not the +
               # of 13+, which is a spelling (past the 13th hui) inside a word
               f"  ignore sub one three plus {cls}';",
               f"  sub plus {cls}' lookup word_mark_insert;",
               f"  ignore sub @typed {cls}';",
               f"  sub {cls}' lookup word_mark_insert;",
               "} word_mark_latin;"])


# ---------------------------------------------------------------------------
# feature block


def gen_liga_feature(digit_lookup: bool = True, bracket_lookup: bool = False, point_lookup: bool = False) -> list[str]:
    wild_repeat = lambda n: " ".join(["@area_wild"] * n)
    lines = [
        "feature liga {",
        "  # for showing correctly in font pickers",
        "  sub J lg_ti' a lg_pi Z lg_ti P lg_tiao by i;",
        "  sub J i a lg_pi' Z lg_ti P lg_tiao by n;",
        "  sub J i a n Z lg_ti' P lg_tiao by i;",
        "  sub J i a n Z i P lg_tiao' by u;",
        "",
        "  # whole words while typing (see gen_hold_words)",
        "  lookup hold_words;",
        "",
        "  # a mark in front of a word typed in Latin letters (see gen_word_mark)",
        "  lookup word_mark_latin;",
        "",
        *gen_grid_colon(),
        "  # some special symbols",
        "  sub underscore by blank;",
        "  sub bar by blank_bar;",
        "  sub colon by blank_colon;",
        "  sub asterisk by md_placeholder; # not sure why but this doesn't work when inside lookup",
        "  sub plus by advance; # for music programs where space separates words per note",
        "",
        "  # special cases (hand-maintained, see edge_cases.fea)",
        "  lookup ch_dc_sub;",
        "",
    ]
    if bracket_lookup:
        lines += ["  # 【 】 typed in Chinese: [ ], before the Latin spellings read them",
                  "  lookup c2j_bracket_symbols;", ""]
    if digit_lookup:
        lines += ["  # latin spellings with a digit (zhi4, xi4): before the numbers read the digit",
                  "  lookup l2j_digit_liga;", ""]
    if point_lookup:
        lines += ["  # words that start with a point (点子): before a number takes the point",
                  "  lookup c2j_point_word; # 三点子", ""]
    lines += [
        "  # a point that ends the hui number (名九徽半轮, 名9徽7弦): before any decimal reads it",
        "  lookup c2j_hui_before_word; # 名九徽半轮 = 名九，半轮",
        "",
        "  # common inputs",
        "  lookup s2j_lat_ch_period_liga; # 7点6",
        "  lookup s2j_liga; # 7.6",
        "  lookup s2j_single; # > /",
        "",
        "  # chinese input",
        "  lookup c2j_char_symbols;",
        "  lookup c2j_char_left;",
        "  lookup c2j_char_deci_period_liga;",
        "  lookup c2j_char_deci_liga_part1;",
        "  lookup c2j_char_deci_liga_part2;",
        "  lookup c2j_char_deci_liga_part3;",
        "  lookup c2j_char_deci_liga_part4;",
        "  lookup c2j_char_liga;",
        "  lookup c2j_trad_liga;",
        "  lookup c2j_char_single;",
        "  lookup c2j_trad_single;",
        "",
        "  # latin input",
        "  lookup l2j_liga;",
        "  lookup l2j_single;",
        "",
        "  # numbers",
        *(["  lookup number_alone; # 3 = string 3, as :3 draws it (3, = hui 3)"] if _design().twins else []),
        "  lookup hui_and_commas;",
        *(["  lookup string_alone; # 五弦 = 5S: a string, not the hui a lone 5 is"] if _design().twins else []),
        "  lookup string_marks; # 七弦",
        "  lookup char_deci_liga_part1;",
        "  lookup char_deci_liga_part2;",
        "",
    ]
    lines += [
        "",
        "  # commas left over (a comma after a number was read by the number lookups) go before the",
        "  # automatic colon, which would otherwise take a comma for the end of a word: :cong,zai is",
        "  # one vertical word, not two",
        "  sub comma by NULL;",
    ]
    lines += gen_auto_colon()
    lines += [
        "",
        "  # vert mode: convert to centered variants when following colon",
    ]
    for n in range(vertical_reach(), -1, -1):
        ctx = f" {wild_repeat(n)}" if n else ""
        lines.append(f"  sub blank_colon{ctx} @area_to_md_for_vert_from' by @area_to_md_for_vert_to;")
    lines += [
        "} liga;",
    ]
    return lines


# ---------------------------------------------------------------------------


def gen_gsub(rows: list[GlyphRow] | None = None, validate: bool = True) -> list[str]:
    """The GSUB feature file. `rows` defaults to components.csv; the Builder's
    preview passes unsaved rows (and validate=False: it reports clashes itself)."""
    rows = load_components() if rows is None else rows
    if validate:
        validate_or_raise(rows, load_char_to_glyph_name_rows())
    c2g = resolve_char_to_glyph_name(rows)
    edge_cases = config.EDGE_CASES_FEA.read_text().splitlines()

    sections = [
        ["languagesystem DFLT dflt;",
         "languagesystem hani dflt;",
         "languagesystem latn dflt;", ""],
        gen_classes(rows), [""],
        # the first lookup: it reads the characters as typed
        gen_hold_words(c2g), [""],
        gen_word_mark(), [""],
        edge_cases, [""],
        # defined before the number lookups: lookups run in definition order
        gen_c2j_bracket_symbols(rows),
        gen_l2j_digit_liga(rows), [""],
        gen_c2j_point_word(rows, c2g),
        gen_c2j_hui_before_word(rows, c2g),
        gen_s2j_lat_ch_period_liga(),
        gen_s2j_liga(),
        gen_s2j_single(), [""],
        gen_l2j_liga(rows),
        gen_l2j_single(rows), [""],
        gen_c2j_char_symbols(),
        gen_c2j_char_left(rows, c2g),
        gen_c2j_char_deci_period_liga(),
        gen_c2j_char_deci_liga_parts(),
        gen_c2j_liga(rows, c2g, "simplified", "c2j_char_liga"),
        gen_c2j_liga(rows, c2g, "traditional", "c2j_trad_liga"),
        gen_c2j_single(rows, c2g, "simplified", "c2j_char_single"),
        gen_c2j_single(rows, c2g, "traditional", "c2j_trad_single"), [""],
        gen_char_deci_liga_parts(),
        gen_hui_and_commas(rows),
        gen_string_marks(rows), [""],
        gen_auto_colon_insert(rows), [""],
        gen_liga_feature(digit_lookup=bool(digit_entries(rows)), bracket_lookup=bool(gen_c2j_bracket_symbols(rows)),
                         point_lookup=bool(point_entries(rows))),
    ]
    out = []
    for s in sections:
        out.extend(s)
    return out
