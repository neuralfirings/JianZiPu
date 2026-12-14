"""Apps that measure text the way Qt does (MuseScore's lyric frame, click area and spacing) must see
the whole composed character (emit.ink_box).

Qt measures a run (QFontMetricsF::tightBoundingRect -> QFontEngine::tightBoundingBox) from the
shaped glyphs with their offsets, but leaves out every glyph whose advance is 0. qt_box below does
the same; ink_box is the true box, every glyph with ink at its drawn place. The font must make the
two the same, draw every glyph where it drew it before, and keep every run exactly as wide.

    python3 tests/test_ink_box.py NEW.ttf [OLD.ttf]    # a report; OLD (e.g. a release) for before/after
"""

import csv
import json
import random
import sys
from pathlib import Path

import uharfbuzz as hb
from fontTools.ttLib import TTFont

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from jzpbuild import config  # noqa: E402
from jzpbuild.positioning import emit  # noqa: E402

FEATURES = {"liga": True, "kern": True}

# single notes, chords with |, vertical and stacked words, nao, # and +, Chinese and Latin
SAMPLES = [
    "s7k5", "#s7k5", "s7.5k5", "d10u6", "名七勾三", "#名七勾三", "#名九勾五 #名九勾五", "名七半急勾五",
    "大撮大九,七|散,二", "#大撮大九,七|散,二", "Cv9,6|03", "C88|99", "DCs7,5|02", "TT3", "BL5",
    "撥大九四六弦|散五", "撮散三｜名六，五", "s9U5,6", "v7U43", "U432",
    ":shang79", ":fenkai", ":banlun", ":大息", "shang34", "lun3shang", ":shang51", ":v8.5banlun7",
    "::cong[zaizuo", ":cong,[,zai,zuo", ":zhi4v7zhangsuo3", "：大八五半轮七",
    "s7naok5", "nao", ":nao", "s9k5nao", "名七猱勾五", ":shang34nao",
    "s9k3+s9k3", "勾五+勾五+", "k5 k5", "s7k5 0k3", "s7.5>k5 jiul7 0k3 s9,4 C88|99",
    "名七半急勾五 就打七 散勾三 勾三 泛音中九挑六 大五六掩五 名九掐起",
]


def corpus() -> list[str]:
    """SAMPLES plus every usage example on the font page, filled with each glyph's first Latin and
    Chinese spelling."""
    spell = {}
    with open(config.BUILDER_DIR / "inputs/components.csv", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            spell[row["glyph_name"]] = [v.split()[0] for v in (row.get("latin"), row.get("simplified")) if v]
    out = list(SAMPLES)
    glossary = Path(config.BUILDER_DIR).parent / "site/glossary.json"
    if glossary.exists():
        for sec in json.loads(glossary.read_text(encoding="utf-8")).get("sections", {}).values():
            for row in sec.get("rows", []):
                for i, template in enumerate(row.get("usage") or sec.get("usage") or []):
                    names = spell.get(row.get("glyph"), [])
                    if "{}" in template and i < len(names):
                        out.append(template.replace("{}", names[i]))
    return list(dict.fromkeys(out))


class Font:
    def __init__(self, path: str):
        self.hb = hb.Font(hb.Face(hb.Blob.from_file_path(path)))
        tt = TTFont(path)
        glyf = tt["glyf"]
        self.bounds = {}
        for name in tt.getGlyphOrder():
            g = glyf[name]
            self.bounds[name] = (g.xMin, g.yMin, g.xMax, g.yMax) if g.numberOfContours else None

    def shape(self, text: str):
        """[(glyph, pen_x, x_advance, x_offset, y_offset)]"""
        buf = hb.Buffer()
        buf.add_str(text)
        buf.guess_segment_properties()
        hb.shape(self.hb, buf, FEATURES)
        out, pen = [], 0
        for info, p in zip(buf.glyph_infos, buf.glyph_positions):
            out.append((self.hb.glyph_to_string(info.codepoint), pen, p.x_advance, p.x_offset, p.y_offset))
            pen += p.x_advance
        return out

    def drawn(self, text: str):
        """Each glyph with ink and where it is drawn, and the run's width."""
        run = self.shape(text)
        return ([(g, pen + xo, yo) for g, pen, _, xo, yo in run if self.bounds[g]],
                sum(xa for _, _, xa, _, _ in run))

    def ink_box(self, text: str, lone: bool = True):
        """Every glyph with ink; with lone=False, less the lone parts (lone_parts)."""
        run = self.shape(text)
        skip = set() if lone else self.lone_parts(run)
        return _union((pen + xo + b[0], yo + b[1], pen + xo + b[2], yo + b[3])
                      for i, (g, pen, _, xo, yo) in enumerate(run) if (b := self.bounds[g]) and i not in skip)

    def lone_parts(self, run) -> set[int]:
        """Glyphs with ink, no width and no glyph with ink beside them: a character of one part
        with nothing after it (散, 滚 typed alone in Chinese), which has nothing to share a width
        with and so stays out of Qt's measure, as before (emit.ink_box). Typed with # or in Latin it
        has a width of its own."""
        inked = [bool(self.bounds[g]) for g, *_ in run]
        return {i for i, (g, _, xa, _, _) in enumerate(run)
                if inked[i] and not xa and not any(0 <= j < len(run) and inked[j] for j in (i - 1, i + 1))}

    def qt_box(self, text: str):
        """QFontEngine::tightBoundingBox: glyphs with advance 0 left out, the pen moved by the rest;
        an empty glyph counts as a point."""
        boxes, pen = [], 0
        for g, _, xa, xo, yo in self.shape(text):
            if not xa:
                continue
            b = self.bounds[g] or (0, 0, 0, 0)
            boxes.append((pen + xo + b[0], yo + b[1], pen + xo + b[2], yo + b[3]))
            pen += xa
        return _union(boxes)


def _union(boxes):
    boxes = list(boxes)
    if not boxes:
        return None
    return (min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes))


def covers(outer, inner) -> bool:
    if inner is None:
        return True
    return outer is not None and outer[0] <= inner[0] and outer[1] <= inner[1] and outer[2] >= inner[2] and outer[3] >= inner[3]


def check(new: Font, old: Font | None, texts: list[str]) -> list[str]:
    """What's wrong, one line each: a run Qt sees only part of, or (against OLD) a glyph drawn
    elsewhere or a run of another width."""
    problems = []
    for text in texts:
        if not covers(new.qt_box(text), new.ink_box(text, lone=False)):
            problems.append(f"{text!r}: Qt sees {new.qt_box(text)}, the ink is {new.ink_box(text, lone=False)}")
        if old is not None and new.drawn(text) != old.drawn(text):
            problems.append(f"{text!r}: drawn differently: {old.drawn(text)} -> {new.drawn(text)}")
    return problems


# ------------------------------------------------------------- the rules, on a font of their own

def _toy_font(tmp: Path) -> str:
    """Parts a b c (in @ink_part), x and space (not), all 0 wide with a square of ink each, and
    the lookups emit.ink_box writes."""
    from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
    from fontTools.fontBuilder import FontBuilder
    from fontTools.pens.ttGlyphPen import TTGlyphPen

    names = [".notdef", "a", "b", "c", "x", "space"]
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(names)
    fb.setupCharacterMap({ord(n): n for n in "abcx"} | {32: "space"})
    glyphs = {}
    for n in names:
        pen = TTGlyphPen(None)
        if n not in (".notdef", "space"):
            pen.moveTo((0, 0)); pen.lineTo((0, 100)); pen.lineTo((100, 100)); pen.lineTo((100, 0)); pen.closePath()
        glyphs[n] = pen.glyph()
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics({n: (1000 if n in ("x", "space") else 0, 0) for n in names})
    fb.setupHorizontalHeader(ascent=800, descent=-200)
    fb.setupNameTable({"familyName": "Toy", "styleName": "Regular"})
    fb.setupOS2()
    fb.setupPost()
    # a word's own rules move its parts; here each part steps up by its index, like a stack
    fea = "\n".join([f"{emit.INK} = [ a b c ];", *emit.ink_lookups(),
                     "lookup up { pos b <0 300 0 0>; pos c <0 600 0 0>; } up;",
                     "feature kern {", "  lookup up;", *emit.ink_box(), "} kern;"])
    addOpenTypeFeaturesFromString(fb.font, fea)
    path = tmp / "toy.ttf"
    fb.save(str(path))
    return str(path)


def test_every_part_counts_and_nothing_moves(tmp_path):
    font = Font(_toy_font(tmp_path))
    rng = random.Random(7)
    texts = ["a", "ab", "abc", "abca", "abcab", "x", "axb", "ab ab", "abc x a", "a" * (emit.INK_DEPTH + 1)]
    texts += ["".join(rng.choice("abcx ") for _ in range(rng.randint(1, 14))) for _ in range(300)]
    for text in texts:
        run = font.shape(text)
        # drawn where it was: a part at its pen before ink_box plus its own rules' offset (0 here)
        pen = 0
        for (g, at, xa, xo, yo), ch in zip(run, text):
            assert at + xo == pen, (text, run)
            pen += 1000 if ch in "x " else 0
        assert sum(r[2] for r in run) == pen, text                       # as wide as before
        # every part with another part beside it has a width, so Qt counts it
        for i, (g, _, xa, _, _) in enumerate(run):
            lone = not any(0 <= j < len(text) and text[j] in "abc" for j in (i - 1, i + 1))
            if g in "abc" and not lone:
                assert xa, (text, i, run)
        if all(len(w) > 1 for w in text.replace("x", " ").split()):      # a lone part has no width
            assert covers(font.qt_box(text), font.ink_box(text)), text
        # the Builder's preview (run_spacing) adds what the font adds
        dx, adv = emit.ink_steps(list(text), set("abc"))
        assert [r[2] - (1000 if ch in "x " else 0) for r, ch in zip(run, text)] == adv, text
        assert [r[3] for r in run] == dx, text


def test_kern_ends_with_ink_box():
    from jzpbuild.positioning.schema import load_design
    lines = emit.gen_gpos(load_design()).lines
    assert lines[lines.index("} kern;") - 1] == "  } ink_box;"


# ------------------------------------------------------------- the real font

def without_ink_box(path: str, out: Path) -> str:
    """The font with ink_box taken out of `kern` (its last lookup, test_kern_ends_with_ink_box), to
    compare against: everything must be drawn as it is there."""
    tt = TTFont(path)
    for fr in tt["GPOS"].table.FeatureList.FeatureRecord:
        if fr.FeatureTag == "kern":
            fr.Feature.LookupListIndex = fr.Feature.LookupListIndex[:-1]
            fr.Feature.LookupCount = len(fr.Feature.LookupListIndex)
    tt.save(str(out))
    return str(out)


def test_built_font_frames_whole_characters(tmp_path):
    from test_shaping import _built_font
    path = _built_font()
    assert check(Font(path), Font(without_ink_box(path, tmp_path / "before.ttf")), corpus()) == []


if __name__ == "__main__":
    new = Font(sys.argv[1])
    old = Font(sys.argv[2]) if len(sys.argv) > 2 else None
    texts = corpus()
    if old:
        def area(b):
            return 0 if b is None else (b[2] - b[0]) * (b[3] - b[1])
        print(f"{'text':<28} {'Qt box before':<26} {'Qt box after':<26} ink box")
        for t in SAMPLES:
            print(f"{t:<28} {str(old.qt_box(t)):<26} {str(new.qt_box(t)):<26} {new.ink_box(t)}")
        before = sum(covers(old.qt_box(t), old.ink_box(t)) for t in texts)
        print(f"\nbefore: Qt sees the whole character in {before}/{len(texts)} texts")
    problems = check(new, old, texts)
    lone = [t for t in texts if new.lone_parts(new.shape(t))]
    print(f"{len(lone)} texts hold a lone part (no width, left out of Qt's measure): {' '.join(lone)}")
    print("\n".join(problems[:40]))
    print(f"after: {len(texts) - len({p.split(':')[0] for p in problems})}/{len(texts)} texts fully framed"
          + (" and drawn as before" if old else ""))
    sys.exit(1 if problems else 0)
