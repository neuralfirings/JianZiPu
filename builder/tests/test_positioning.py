"""Unit tests for jzpbuild.positioning: shapes, resolver, emitter.

Run:  cd builder && python3 -m pytest tests/test_positioning.py
  or  python3 tests/test_positioning.py   (no pytest needed)
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

try:
    import pytest
except ImportError:          # plain `python3 tests/test_positioning.py` works too
    class _Approx:
        def __init__(self, v, tol=1e-6):
            self.v, self.tol = v, tol

        def __eq__(self, other):
            return abs(other - self.v) <= self.tol

    class pytest:  # noqa: N801
        @staticmethod
        def fixture(f):
            return f

        approx = _Approx

from jzpbuild.positioning import emit, resolve, schema, shapes  # noqa: E402
from jzpbuild import config  # noqa: E402
import json  # noqa: E402

TOY = {
    "version": 2,
    "center": {"x": 500, "y": 300},
    "areas": {
        "a": {"size": [100, 100], "glyphs": ["g_a1", "g_a2"]},
        "b": {"size": [100, 50], "glyphs": ["g_b"]},
        "c": {"size": [100, 100], "glyphs": ["g_c", "g_a1"]},
        "col": {"size": [1000, 1000], "glyphs": ["blank_colon"], "advance": 1000},
    },
    "layouts": [
        {
            "name": "word",
            "slots": [
                {"name": "a", "optional": True, "alternatives": [["a"]]},
                {"name": "b", "alternatives": [["b"]]},
                {"name": "c", "optional": True, "alternatives": [["c"], ["c1:c", "c2:c"]]},
            ],
            "relationships": [
                {"axis": "x", "elem": "a", "base": None, "gap": 0},
                {"axis": "x", "elem": "b", "base": None, "gap": 10},
                {"axis": "x", "elem": "c", "base": None, "gap": 20},
                {"axis": "x", "elem": "c1", "base": None, "gap": 20},
                {"axis": "x", "elem": "c2", "base": None, "gap": 20},
                {"axis": "y", "elem": "a", "base": None, "gap": 0},
                {"axis": "y", "elem": "b", "base": "a", "base_edge": "bottom",
                 "gap": [{"when_base": ["g_a1"], "value": -10}, {"value": 0}]},
                {"axis": "y", "elem": "b", "base": None, "gap": 500},
                {"axis": "y", "elem": "c", "base": "b", "gap": -5},
                {"axis": "y", "elem": "c1", "base": "b", "gap": -5},
                {"axis": "y", "elem": "c2", "base": "c1", "gap": 0},
            ],
            "center": {"y": ["a", "b"], "y_phantom": ["c"]},
        },
        {
            "name": "vert",
            "slots": [
                {"name": "col", "alternatives": [["col"]]},
                {"name": "row", "repeat": [1, 3], "alternatives": [["c"], ["a", "b"]]},
            ],
            "relationships": [
                {"axis": "x", "elem": "col", "base": None, "gap": 0},
                {"axis": "y", "elem": "col", "base": None, "gap": 0},
                {"axis": "x", "elem": "c", "base": None, "gap": 300},
                {"axis": "x", "elem": "a", "base": None, "gap": 200},
                {"axis": "x", "elem": "b", "base": "a", "base_edge": "right", "elem_edge": "left", "gap": 0},
                {"axis": "y", "elem": "c", "base": "prev", "base_edge": "bottom", "gap": -20},
                {"axis": "y", "elem": "a", "base": "prev", "base_edge": "bottom", "gap": -20},
                {"axis": "y", "elem": "c", "base": None, "gap": 0},
                {"axis": "y", "elem": "a", "base": None, "gap": 0},
                {"axis": "y", "elem": "b", "base": "a", "base_edge": "top", "elem_edge": "top", "gap": 0},
            ],
            "center": {"y": ["row"]},
        },
    ],
}


@pytest.fixture
def design():
    return schema.parse_design(TOY)


def test_shapes_word(design):
    L = design.layout("word")
    names = [s.names for s in shapes.enumerate_shapes(L)]
    assert ["a", "b", "c1", "c2"] in names and ["b"] in names
    assert names[0] == ["a", "b", "c1", "c2"]          # longest first
    assert len(names) == 2 * 3                           # a? x (none | c | c1+c2)


def test_shapes_vert_repeat(design):
    L = design.layout("vert")
    ss = shapes.enumerate_shapes(L)
    assert len(ss) == 2 + 4 + 8
    one_row_pair = next(s for s in ss if s.names == ["col", "a@1", "b@1"])
    two_rows = next(s for s in ss if s.names == ["col", "c@1", "c@2"])
    # same length: the single finger+position row sorts before two char rows
    assert ss.index(one_row_pair) < ss.index(two_rows)


def test_resolve_chain_and_conditional_gap(design):
    L = design.layout("word")
    sh = next(s for s in shapes.enumerate_shapes(L) if s.names == ["a", "b"])
    pos = resolve.resolve(design, L, sh, {"a": "g_a1"}, center=False)
    assert pos["a"] == (0, 0) and pos["b"] == (10, -60)       # b.top = a.bottom - 10
    pos = resolve.resolve(design, L, sh, {"a": "g_a2"}, center=False)
    assert pos["b"] == (10, -50)


def test_resolve_first_present_base_wins(design):
    L = design.layout("word")
    sh = next(s for s in shapes.enumerate_shapes(L) if s.names == ["b"])
    assert resolve.resolve(design, L, sh, center=False)["b"] == (10, 500)


def test_centering_with_phantom(design):
    L = design.layout("word")
    sh = next(s for s in shapes.enumerate_shapes(L) if s.names == ["a", "b"])
    pos = resolve.resolve(design, L, sh, {"a": "g_a2"})
    # a 0..100, b -50..0, phantom c (b.bottom-5 - 100) -155..-55 -> mid -27.5 -> shift 327.5
    assert pos["a"][1] == pytest.approx(327.5)
    sh2 = next(s for s in shapes.enumerate_shapes(L) if s.names == ["a", "b", "c"])
    assert resolve.resolve(design, L, sh2, {"a": "g_a2"})["a"][1] == pytest.approx(327.5)


def _without_b_page_rule():
    import copy
    toy = copy.deepcopy(TOY)
    word = toy["layouts"][0]
    word["relationships"] = [r for r in word["relationships"] if not (r["axis"] == "y" and r["elem"] == "b" and r["base"] is None)]
    return schema.parse_design(toy)


def test_resolve_lenient_parks_the_unplaceable_part():
    d = _without_b_page_rule()
    L = d.layout("word")
    sh = next(s for s in shapes.enumerate_shapes(L) if s.names == ["b", "c"])
    try:
        resolve.resolve(d, L, sh, center=False)
        raise AssertionError("strict resolve should fail: b has no y rule without a")
    except resolve.Unresolvable:
        pass
    missing = {}
    pos = resolve.resolve(d, L, sh, center=False, missing=missing)
    assert list(missing) == ["b"] and list(missing["b"]) == ["y"]
    assert "no relationship positions b on y" in missing["b"]["y"]
    assert pos["b"] == (10, 0)                    # x from its rule, y parked at 0
    assert pos["c"] == (20, -105)                 # c still hangs off b: top = b.bottom - 5


def test_resolve_payload_reports_unplaced():
    from jzpbuild import webserver
    d = _without_b_page_rule()
    L = d.layout("word")
    sh = next(s for s in shapes.enumerate_shapes(L) if s.names == ["b"])
    r = webserver.resolve_payload(d, "word", [list(c) if isinstance(c, tuple) else c for c in sh.choice], None, center=False)
    assert r["ok"] is False and "b on y" in r["error"]
    assert list(r["unplaced"]) == ["b"]
    assert r["elements"][0]["x"] == 10 and r["elements"][0]["y"] == 0
    ok = webserver.resolve_payload(schema.parse_design(TOY), "word", [list(c) if isinstance(c, tuple) else c for c in sh.choice], None)
    assert ok["ok"] and ok["unplaced"] == {}


def test_resolve_vert_prev(design):
    L = design.layout("vert")
    sh = next(s for s in shapes.enumerate_shapes(L) if s.names == ["col", "c@1", "a@2", "b@2"])
    pos = resolve.resolve(design, L, sh, center=False)
    assert pos["c@1"] == (300, 0) and pos["a@2"] == (200, -120) and pos["b@2"] == (300, -70)


def test_pins_only_for_conditional_gaps(design):
    L = design.layout("word")
    sh = next(s for s in shapes.enumerate_shapes(L) if s.names == ["a", "b"])
    assert resolve.pins_needed(L, sh, design) == {"a": ["g_a1"]}
    sh = next(s for s in shapes.enumerate_shapes(L) if s.names == ["b"])
    assert resolve.pins_needed(L, sh, design) == {}


def test_emit_structure(design):
    em = emit.gen_gpos(design)
    text = "\n".join(em.lines)
    assert "lookup pos_y {" in text and "lookup pos_x {" in text
    # the colon is a breaker: it gets no lookup, the row after it gets a centering lookup
    row_rule = next(r for r in em.rules if r.shape.names == ["col", "c@1", "c@2"])
    assert row_rule.y_lookups[0] == [] and row_rule.y_lookups[1][0].startswith("cen_")
    assert row_rule.y_lookups[2][0].startswith("cur")
    # x after the colon is pen-relative, and the colon's advance less the space's width moves the
    # pen: the space after a vertical word pays its width (emit.COLON_WIDTH), so here nothing
    assert row_rule.x_lookups[1] == ["x_300"]
    # glyph on both sides of a pair (g_a1 is in a and c) gets both anchors
    pair = next(l for l in em.lines if l.startswith("  pos cursive g_a1 <anchor 0 ") and "<anchor 0 0>;" in l)
    assert pair
    # bucket "other" class for the a area
    assert "@pos_word__a__other = [ g_a2 ];" in text


def test_no_rule_changes_a_space(design):
    """Safari draws a typed space as wide as the font file says, whatever a rule says, so a rule that
    changes a space is measured in one place and drawn in another. The colon gives the space's width
    back itself, and nothing reaches for the space."""
    text = "\n".join(emit.gen_gpos(design).lines)
    assert "@space_char'" not in text and "space'" not in text
    assert "@new_word_char" not in text
    assert "    ignore pos @area_wild blank_colon';\n    pos blank_colon' <0 0 -1000 0>;" in text


def test_a_latin_word_without_a_space_takes_its_width(design):
    """The last part of a word gets the space's width when no space follows, if the word starts with
    the mark of a word typed in Latin or with a #: `k5` is 1000 wide. A word typed in Chinese has
    neither and is as before; Safari and Word never show the font such a word with what is around it."""
    text = "\n".join(emit.gen_gpos(design).lines)
    assert ("  lookup word_advance {\n"
            "    ignore pos @area_wild' @area_wild;\n"
            "    ignore pos @area_wild' @space_char;\n"
            "    ignore pos [blank_colon]';\n") in text
    assert "    pos [numbersign word_mark] @area_wild' <0 0 1000 0>;\n  } word_advance;" in text
    assert "    pos [numbersign word_mark] @area_wild @area_wild @area_wild' <0 0 1000 0>;" in text
    assert "    pos @area_wild @area_wild' <0 0 1000 0>;" not in text       # never without the mark or a #
    assert not any(l.strip().startswith("script ") for l in emit.gen_gpos(design).lines)   # Safari mishandles that


def test_a_hash_moves_nothing(design):
    """A # is a blank cell on its own and 0 wide before a word or a space; it no longer pulls the
    parts after it back, and the space after a # word keeps its width."""
    text = "\n".join(emit.gen_gpos(design).lines)
    assert "    pos numbersign' @area_wild <0 0 -1000 0>;" in text
    assert "    pos numbersign' @space_char <0 0 -1000 0>;" in text
    assert "<-1000 0 0 0>" not in text


def test_big_lookups_are_broken_into_subtables(monkeypatch):
    """Over ~1,600 rules in one run, fontTools gives up ("All candidates overflowed"); a break every
    RULES_PER_SUBTABLE rules keeps each run small, in the same order."""
    rules = [f"  pos r{i}' lookup x;" for i in range(7)]
    monkeypatch.setattr(emit, "RULES_PER_SUBTABLE", 3)
    out = emit._with_breaks(rules)
    assert out == rules[:3] + ["  subtable;"] + rules[3:6] + ["  subtable;"] + rules[6:]
    assert emit._with_breaks(rules[:3]) == rules[:3]


def test_emitted_fea_compiles_with_real_design():
    """The real design file compiles through feaLib (no font needed: parse only)."""
    from fontTools.feaLib.parser import Parser
    from io import StringIO
    from jzpbuild.genfea import generate
    text = generate()
    Parser(StringIO(text), glyphNames=()).parse()


if __name__ == "__main__":
    import inspect
    failed = 0
    d = design()
    for name, fn in list(globals().items()):
        if name.startswith("test_") and callable(fn):
            try:
                fn(d) if inspect.signature(fn).parameters else fn()
                print("ok  ", name)
            except Exception as e:  # noqa: BLE001
                failed += 1
                print("FAIL", name, repr(e))
    sys.exit(1 if failed else 0)


# ---------------------------------------------------------------- string-only copies (五弦, 5S)

def _design_dict():
    return json.loads(config.DESIGN_JSON.read_text(encoding="utf-8"))


def test_a_number_both_areas_hold_gets_a_string_only_copy():
    d = _design_dict()
    sd = schema.parse_design(d)
    assert sd.twins["md_5_str"] == "md_5" and "md_san_str" not in sd.twins          # 散 is no string
    assert "md_5_str" in sd.areas["string"].glyphs and "md_5_str" not in sd.areas["hui"].glyphs
    # the copy is where its number is, but never a hui
    assert all(("md_5_str" in a.glyphs) == ("md_5" in a.glyphs) for n, a in sd.areas.items() if n != "hui")
    # the design file never lists them
    assert "md_5_str" not in json.dumps(d)
    assert schema.string_twins({"hui": ["md_1", "md_san"], "string": ["md_1", "md_x"]}) == {"md_1_str": "md_1"}
    assert schema.string_twins({"string": ["md_1"]}) == {}


def test_a_gap_that_names_a_number_names_its_copy_too():
    d = _design_dict()
    layout = next(l for l in d["layouts"] if l["name"] == "standard")
    gap = [{"when_elem": ["md_5"], "value": 7}, {"value": 1}]
    layout["relationships"].append({"axis": "x", "elem": "string", "base": "right", "gap": gap})
    sd = schema.parse_design(d)
    rel = sd.layout("standard").relationships[-1]
    assert rel.gap[0]["when_elem"] == ["md_5", "md_5_str"]
    assert gap[0]["when_elem"] == ["md_5"]                                         # the file's own is left alone


def test_a_lone_string_only_copy_is_a_word_in_the_strings_place():
    # the standard word type needs one of its parts (requires_any); with the copies it takes a lone string too,
    # which only a copy can be alone: a lone number still reads as a hui
    from jzpbuild import webserver
    d = _design_dict()
    std = next(l for l in d["layouts"] if l["name"] == "standard")
    assert "string" not in std["requires_any"]
    sd = schema.parse_design(d)
    assert "string" in sd.layout("standard").requires_any and "string" not in std["requires_any"]   # the file's own is left alone
    out = webserver.words_payload(sd, ["5S", "5"], runs=[["md_5_str"], ["md_5"]])["words"]
    place = [[(e["glyph"], e["area"], e["x"], e["y"]) for p in w["pieces"] for e in p["elements"]] for w in out]
    assert place == [[("md_5_str", "string", 325.0, 125.0)], [("md_5", "hui", 500.0, 317.5)]]
    # two numbers are still a hui and a string, not two stacked strings
    two = webserver.words_payload(sd, ["43"], runs=[["md_4", "md_3"]])["words"][0]
    assert [e["area"] for p in two["pieces"] for e in p["elements"]] == ["hui", "string"]
