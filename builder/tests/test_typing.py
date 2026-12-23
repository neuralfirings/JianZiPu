"""Tests for spellings (components.csv) as the Builder edits them: the clash and format checks
that pause Save, the generated digit lookup, the hash-checked CSV write, and the in-memory
preview font (GSUB from unsaved rows compiled into a real build).

The preview tests build the font once per session (about 15 s).

Run:  cd builder && python3 -m pytest tests/test_typing.py
"""

import csv
import io
import json
import sys
import threading
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from jzpbuild import config, webserver, features, typing_preview as tp  # noqa: E402
from jzpbuild.data import GlyphRow  # noqa: E402

DESIGN = json.loads(config.DESIGN_JSON.read_text(encoding="utf-8"))


def csv_records():
    return list(csv.DictReader(io.StringIO(config.COMPONENTS_CSV.read_text(encoding="utf-8-sig"))))


def spelled(*glyphs):
    """How the spellings in components.csv type these glyphs in one vertical word: each glyph's main Latin
    spelling (or its digit), a comma between them so that no two run together into another spelling."""
    recs = {r["glyph_name"]: r for r in csv_records()}
    return ":" + ",".join((recs[g]["latin"] or recs[g]["common"]).split()[0] for g in glyphs)


def row(name, **kw):
    return GlyphRow(glyph_name=name, **kw)


# ---------------------------------------------------------------- checks

def test_shipped_spellings_have_no_issues():
    assert tp.issues(tp.rows_from(csv_records(), DESIGN))["errors"] == []


def test_csv_has_only_the_kept_columns():
    assert list(csv_records()[0].keys()) == list(tp.ROW_FIELDS)


def test_a_clash_names_the_spelling_and_both_glyphs():
    errs = tp.issues([row("lg_gou", latin="k"), row("lg_tuo", latin="k")])["errors"]
    assert len(errs) == 1
    e = errs[0]
    assert e["kind"] == "clash" and e["value"] == "k" and e["glyphs"] == ["lg_gou", "lg_tuo"]
    assert "k" in e["message"] and "lg_gou" in e["message"] and "lg_tuo" in e["message"]


def test_latin_and_short_form_share_one_namespace():
    errs = tp.issues([row("lg_banlun", latin="banlun", latin_alt="bl"), row("md_x", latin="bl")])["errors"]
    assert [e["value"] for e in errs] == ["bl"]


def test_a_vertical_pair_may_share_a_spelling():
    rows = [row("lg_lun", latin="lun", vert_variant="md_lun"), row("md_lun", latin="lun")]
    assert tp.issues(rows)["errors"] == []


def test_different_areas_alone_do_not_excuse_a_shared_spelling():
    rows = [row("lg_yan", latin="V", areas={"right"}), row("md_yan", latin="V", areas={"char"})]
    assert [e["kind"] for e in tp.issues(rows)["errors"]] == ["clash"]


@pytest.mark.parametrize("field,value,needle", [
    ("latin", "4xi", "start with a letter"),
    ("latin", "ban-lun", "only letters"),
    ("latin_alt", "0.5", "start with a letter"),
    ("simplified", "abc", "Chinese characters and Chinese punctuation"),
    ("simplified", "点", "marks a position"),
    ("simplified", "名：", "read by the font itself"),
    ("traditional", "｜", "read by the font itself"),
])
def test_malformed_spellings_are_errors(field, value, needle):
    errs = tp.issues([row("md_x", **{field: value})])["errors"]
    assert len(errs) == 1 and needle in errs[0]["message"]


def test_vertical_form_must_exist():
    errs = tp.issues([row("lg_lun", vert_variant="md_nope")])["errors"]
    assert errs and "md_nope" in errs[0]["message"]


def test_vertical_forms_store_only_the_link():
    """md_lun & co. no longer repeat their partner's spellings (owner decision 2026-10-17)."""
    recs = {r["glyph_name"]: r for r in csv_records()}
    for r in recs.values():
        v = r["vert_variant"]
        if v and v in recs:
            for f in ("latin", "latin_alt", "simplified", "traditional"):
                assert not (recs[v][f] and recs[v][f] == r[f]), f"{v}.{f} repeats {r['glyph_name']}'s"


# ---------------------------------------------------------------- generator

def test_digit_spellings_get_their_own_lookup_defined_before_the_numbers():
    lines = features.gen_gsub()
    text = "\n".join(lines)
    assert "lookup l2j_digit_liga {" in text
    for k in ("z h i four by md_zhi4", "x i four by md_xi4", "f u four by md_fu"):
        assert k in text
    # lookups run in definition order: it must be defined before the ASCII number lookups
    assert text.index("lookup l2j_digit_liga {") < text.index("lookup s2j_liga {")
    assert "lookup l2j_digit_liga;" in text


def test_a_spelling_a_digit_spelling_could_cut_into_runs_with_it():
    # banfu2: 半扶 then string 2 (left to right, the longest spelling first), not 半 then fu2
    rs = [row("md_banfu", latin="banfu", latin_alt="bf"), row("md_ban", latin="ban"), row("fu2_md", latin="fu2"),
          row("md_banfux", latin="banfux"), row("lg_gou", latin="k gou")]
    entries = features.digit_entries(rs)
    assert [k for k, _ in entries] == ["banfux", "banfu", "fu2", "bf"]          # (bf: then u2 is u, string 2)
    assert "lun" not in dict(entries) and "gou" not in dict(entries)


def test_a_spelling_with_one_of_those_further_in_runs_with_them_too():
    # zhu runs with huan4 (zhu ends in the hu it starts with), so zhezhusheng, with zhu in its middle, must too: that lookup
    # runs over the whole word first and would take the zhu out of it (z + 合 + 注 + 声), and so on for any
    # spelling holding zhezhusheng
    rs = [row("mod_zhu", latin="zhu"), row("huan4_md", latin="huan4"), row("he2_md", latin="he"), row("sheng1_md", latin="sheng"),
          row("zhe2zhu2sheng1_md", latin="zhezhusheng"), row("md_x", latin="xzhezhusheng"), row("lg_gou", latin="k gou")]
    entries = dict(features.digit_entries(rs))
    assert {"huan4", "zhu", "zhezhusheng", "xzhezhusheng"} <= set(entries)
    assert "he" not in entries and "sheng" not in entries and "gou" not in entries


def test_no_digit_lookup_without_digit_spellings():
    rows = [row("lg_gou", latin="k", areas={"right"})]
    assert features.gen_l2j_digit_liga(rows) == []
    assert "l2j_digit_liga" not in "\n".join(features.gen_liga_feature(digit_lookup=False))


def test_vertical_only_glyphs_are_the_ones_no_other_word_type_places():
    vert = features.vertical_only_glyphs()
    assert {"md_shang", "md_xia", "md_xi4", "md_san2", "md_lun"} <= set(vert)
    # in the char area too, but also a hui, finger, string or right-hand glyph
    assert not {"md_3", "md_13", "md_ming", "md_san", "lg_lun", "blank_colon"} & set(vert)


def test_the_auto_colon_runs_after_the_typed_colon_and_before_the_vertical_forms():
    text = "\n".join(features.gen_gsub())
    assert "@area_vert_only = [ " in text and "lookup auto_colon_insert {" in text
    feature = text[text.index("feature liga {"):]
    assert feature.index("sub colon by blank_colon;") < feature.index("lookup auto_colon {") \
        < feature.index("@area_to_md_for_vert_from'")


TOY_DESIGN = {
    "version": 2,
    "areas": {
        "colon": {"size": [1000, 1000], "glyphs": ["blank_colon"], "advance": 1000},
        "left": {"size": [350, 350], "glyphs": ["md_ming"]},
        "hui": {"size": [350, 350], "glyphs": ["md_3"]},
        "right": {"size": [660, 660], "glyphs": ["lg_lun"]},
        "char": {"size": [350, 350], "glyphs": ["md_3", "md_ming", "md_shang"]},
    },
    "layouts": [
        {"name": "standard", "slots": [{"name": n, "optional": True, "alternatives": [[n]]}
                                       for n in ("left", "hui", "right")]},
        {"name": "vertical", "slots": [{"name": "colon", "alternatives": [["colon"]]},
                                       {"name": "row", "repeat": [1, 4], "alternatives": [["char"], ["left", "hui"]]}]},
    ],
}


def test_a_word_only_a_vertical_layout_places_gets_its_colon():
    from fontTools.fontBuilder import FontBuilder
    from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
    from fontTools.pens.ttGlyphPen import TTGlyphPen
    import uharfbuzz as hb
    from jzpbuild.positioning import schema

    keys = {"S": "md_shang", "3": "md_3", "M": "md_ming", "L": "lg_lun", ":": "colon", " ": "space"}
    rows = [row("md_shang", areas={"char"}), row("md_3", areas={"hui", "char"}),
            row("md_ming", areas={"left", "char"}), row("lg_lun", areas={"right"})]
    token = features._DESIGN_OVERRIDE.set(schema.parse_design(TOY_DESIGN))
    try:
        assert features.vertical_only_glyphs() == ["md_shang"]
        fea = "\n".join([
            f"@area_wild = [ {' '.join(features.all_component_glyphs(rows))} ];",
            f"@area_vert_only = [ {' '.join(features.vertical_only_glyphs())} ];",
            f"@auto_colon_word = [ {' '.join(features.word_start_glyphs(rows))} ];",
            *features.gen_auto_colon_insert(rows),
            "feature liga {", "  sub colon by blank_colon;", *features.gen_auto_colon(), "} liga;",
        ])
    finally:
        features._DESIGN_OVERRIDE.reset(token)

    glyphs = [".notdef", "blank", "blank_bar", "blank_colon", *keys.values()]
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(glyphs)
    fb.setupCharacterMap({ord(k): g for k, g in keys.items()})
    fb.setupGlyf({g: TTGlyphPen(None).glyph() for g in glyphs})
    fb.setupHorizontalMetrics({g: (1000, 0) for g in glyphs})
    fb.setupHorizontalHeader()
    fb.setupPost()
    addOpenTypeFeaturesFromString(fb.font, fea)
    out = io.BytesIO()
    fb.save(out)
    font = hb.Font(hb.Face(out.getvalue()))

    def typed(text):
        buf = hb.Buffer()
        buf.add_str(text)
        buf.guess_segment_properties()
        hb.shape(font, buf, {"liga": True})
        return " ".join(font.glyph_to_string(i.codepoint) for i in buf.glyph_infos)

    assert typed("S33") == typed(":S33") == "blank_colon md_shang md_3 md_3"
    assert typed("M3S") == "blank_colon md_ming md_3 md_shang"             # found further on in the word
    assert typed("L3 S") == "lg_lun md_3 space blank_colon md_shang"        # one word at a time
    assert typed("M3") == "md_ming md_3"                                    # a standard word stays one
    assert typed("M3:S") == "md_ming md_3 blank_colon md_shang"             # a typed colon ends the look
    assert typed("S:M3") == "blank_colon md_shang blank_colon md_ming md_3"


# The 2 x 2 word type, the fifth row and the third string as inputs/design.json has them, for a design that hasn't yet
# (they reach design.json with a release; the code that reads them comes first)
GRID_AREA = {"label": "2 × 2 marker", "size": [1000, 1000], "glyphs": ["blank_grid"]}
GRID_LAYOUT = {
    "name": "grid", "label": "2 × 2 (after ::)",
    "slots": [{"name": "colon", "alternatives": [["colon"]]}, {"name": "grid", "alternatives": [["grid"]]},
              {"name": "c1", "alternatives": [["c1:char"]]},
              {"name": "c2", "alternatives": [["c2:char"]], "optional": True},
              {"name": "c3", "alternatives": [["c3:char"]], "optional": True, "requires": ["c2"]},
              {"name": "c4", "alternatives": [["c4:char"]], "optional": True, "requires": ["c3"]}],
    "relationships": [
        *({"axis": a, "elem": e, "base": None, "gap": 0} for e in ("colon", "grid") for a in ("x", "y")),
        {"axis": "x", "elem": "c1", "base": None, "gap": 325}, {"axis": "y", "elem": "c1", "base": None, "gap": 0},
        {"axis": "x", "elem": "c2", "base": "c1", "base_edge": "left", "elem_edge": "left", "gap": 0},
        {"axis": "y", "elem": "c2", "base": "c1", "base_edge": "bottom", "gap": -35},
        {"axis": "x", "elem": "c3", "base": "c1", "base_edge": "right", "elem_edge": "left", "gap": 0},
        {"axis": "y", "elem": "c3", "base": "c1", "base_edge": "top", "elem_edge": "top", "gap": 0},
        {"axis": "x", "elem": "c4", "base": "c3", "base_edge": "left", "elem_edge": "left", "gap": 0},
        {"axis": "y", "elem": "c4", "base": "c3", "base_edge": "bottom", "gap": -35}],
    "center": {"y": ["c1", "c2", "c3", "c4"], "x": ["c1", "c2", "c3", "c4"]},
}


def with_grid(design: dict) -> dict:
    if "grid" not in design["areas"]:
        design["areas"]["grid"] = GRID_AREA
        design["layouts"].append(GRID_LAYOUT)
    three = ["string_top:string", "string_mid:string", "string_bottom:string"]
    for layout in design["layouts"]:
        for s in layout["slots"]:
            if layout["name"] == "vertical" and s.get("repeat"):
                s["repeat"] = [s["repeat"][0], max(s["repeat"][1], 5)]
            if layout["name"] == "standard" and s["name"] == "string" and three not in s["alternatives"]:
                s["alternatives"].append(three)
                layout["relationships"][:0] = [
                    {"axis": "y", "elem": "string_mid", "base": "string_top", "base_edge": "bottom", "elem_edge": "top", "gap": -42},
                    {"axis": "y", "elem": "string_bottom", "base": "string_mid", "base_edge": "bottom", "elem_edge": "top", "gap": -42},
                    {"axis": "x", "elem": "string_mid", "base": None, "gap": 325}]
    return design


@pytest.fixture(scope="module")
def grid_design():
    return with_grid(json.loads(config.DESIGN_JSON.read_text(encoding="utf-8")))


@pytest.fixture(scope="module")
def shipped(grid_design):
    """The released font's glyphs with the rules from the shipped spellings and the design, with its
    2 x 2 word type and fifth row (GSUB and GPOS)."""
    import uharfbuzz as hb
    from jzpbuild.data import load_components
    p = tp.FONTS.get(config.SITE_FONT, load_components(), grid_design, gpos=True)
    font = hb.Font(hb.Face(p.font_bytes))

    def laid(text):
        """(glyph, x, y offset) per glyph, x where it's drawn (the pen plus its offset: a part's
        small width moves the pen, emit.ink_box), without the mark of a word typed in Latin."""
        buf = hb.Buffer()
        buf.add_str(text + " ")
        buf.guess_segment_properties()
        hb.shape(font, buf, {})
        out, pen = [], 0
        for i, q in zip(buf.glyph_infos, buf.glyph_positions):
            if font.glyph_to_string(i.codepoint) not in (features.WORD_MARK, "space"):
                out.append((font.glyph_to_string(i.codepoint), pen + q.x_offset, q.y_offset))
            pen += q.x_advance
        return out
    return laid


def test_a_comma_between_characters_keeps_one_vertical_word(shipped):
    names = lambda text: [g for g, _, _ in shipped(text)]
    assert names(":cong,[,zai,zuo") == names(":cong[zaizuo") \
        == ["blank_colon", "cong2_md", "bracket_left_md", "zai4_md", "zuo4_md"]
    assert names(":*,*,*,*") == ["blank_colon"] + ["md_placeholder"] * 4
    assert names(":shang,xia") == names("shang,xia") == ["blank_colon", "md_shang", "md_xia"]
    # after a number the comma still splits it
    assert names(":1,3") == ["blank_colon", "md_1", "md_3"] and names(":13") == ["blank_colon", "md_13"]
    assert len({y for _, _, y in shipped(":cong,[,zai,zuo")[1:]}) == 4        # stacked, not side by side


def test_a_vertical_word_has_up_to_five_rows(shipped, grid_design):
    glyphs = ["md_zhi4", "md_da", "md_7", "md_chang", "md_suo", "md_3"]
    five = shipped(spelled(*glyphs))                 # :zhi4v7zhangsuo3 with today's spellings
    assert [g for g, _, _ in five] == ["blank_colon", *glyphs]
    rows = [y for g, _, y in five if g != "md_7" and g != "blank_colon"]
    assert rows == sorted(rows, reverse=True) and len(set(rows)) == 5
    # five finger + hui rows: the centred forms and the automatic colon look that far
    from jzpbuild.positioning import schema
    token = features._DESIGN_OVERRIDE.set(schema.parse_design(grid_design))
    try:
        assert features.vertical_reach() >= 9
    finally:
        features._DESIGN_OVERRIDE.reset(token)
    assert len({y for _, _, y in shipped(spelled(*["md_ming", "md_3"] * 5))[1:]}) == 5


def test_a_right_hand_stroke_takes_up_to_three_strings(shipped):
    for text, right in (("U432", "lg_li"), ("历四三二", "lg_li"), ("k432", "lg_gou")):
        laid = shipped(text)
        assert [g for g, _, _ in laid] == [right, "md_4", "md_3", "md_2"], text
        strings = [(x, y) for _, x, y in laid[1:]]
        assert len({x for x, _ in strings}) == 1 and [y for _, y in strings] == sorted({y for _, y in strings}, reverse=True), text
    assert [g for g, _, _ in shipped("U43")] == ["lg_li", "md_4", "md_3"]
    assert [g for g, _, _ in shipped("s7U432")] == ["md_ming", "md_7", "lg_li", "md_4", "md_3", "md_2"]


def test_a_digit_spelling_doesnt_cut_into_the_spelling_before_it(shipped):
    names = lambda text: [g for g, _, _ in shipped(text)]
    assert names("banfu4") == ["blank_colon", "md_banfu", "md_4"]                 # not 半 + fu4
    assert names("fu4") == ["blank_colon", "md_fu"]


def test_two_colons_start_a_2_by_2_word(shipped):
    for text in ("::cong[zaizuo", "::cong,[,zai,zuo", "：：从【再作"):
        laid = shipped(text)
        assert [g for g, _, _ in laid] == ["blank_colon", "blank_grid", "cong2_md", "bracket_left_md", "zai4_md", "zuo4_md"], text
        (_, x1, y1), (_, x2, y2), (_, x3, y3), (_, x4, y4) = laid[2:]
        # 1 top left, 2 below it, 3 top right, 4 below 3
        assert x1 == x2 < x3 == x4 and y1 == y3 > y2 == y4, text
    assert [g for g, _, _ in shipped("::shang,xia")] == ["blank_colon", "blank_grid", "md_shang", "md_xia"]
    assert [g for g, _, _ in shipped(":shang")] == ["blank_colon", "md_shang"]      # one colon is still a stack


# ---------------------------------------------------------------- CSV write

@pytest.fixture
def csv_copy(tmp_path, monkeypatch):
    p = tmp_path / "components.csv"
    p.write_text(config.COMPONENTS_CSV.read_text(encoding="utf-8"), encoding="utf-8")
    monkeypatch.setattr(config, "COMPONENTS_CSV", p)
    yield p
    webserver.data.cache_clear_all()


def test_write_keeps_order_drops_empty_rows_and_returns_the_new_hash(csv_copy):
    payload = webserver.glyphs_payload()
    rows = [{"glyph_name": r["glyph"], **{k: r[k] for k in tp.ROW_FIELDS if k != "glyph_name"}}
            for r in payload["glyphs"]]
    for r in rows:
        if r["glyph_name"] == "lg_tiao":
            r["latin"] = "t"
    res = webserver.write_glyph_rows(list(reversed(rows)), payload["hash"])
    text = csv_copy.read_text(encoding="utf-8")
    assert res["ok"] and res["hash"] == webserver._hash(text)
    saved = list(csv.DictReader(io.StringIO(text)))
    names = [r["glyph_name"] for r in saved]
    assert names[:3] == payload["order"][:3]                     # file order, not request order
    assert "md_1.1" not in names                                  # decimals have nothing to say
    assert next(r for r in saved if r["glyph_name"] == "lg_tiao")["latin"] == "t"


def test_the_old_glossary_columns_are_dropped_on_save(csv_copy):
    # components.csv is the font's alone: the glossary lives in site/glossary.json
    payload = webserver.glyphs_payload()
    rows = [{"glyph_name": r["glyph"], **{k: r[k] for k in tp.ROW_FIELDS if k != "glyph_name"}, "glossary": "2a: X"}
            for r in payload["glyphs"]]
    webserver.write_glyph_rows(rows, payload["hash"])
    text = csv_copy.read_text(encoding="utf-8")
    assert text.splitlines()[0].endswith(",simplified,traditional,pinyin") and "2a: X" not in text


def test_write_refuses_a_stale_hash(csv_copy):
    with pytest.raises(webserver.CsvConflict):
        webserver.write_glyph_rows([], "0000000000000000")


def test_write_refuses_a_clash_and_leaves_the_file(csv_copy):
    before = csv_copy.read_text(encoding="utf-8")
    rows = [{"glyph_name": "lg_gou", "latin": "k"}, {"glyph_name": "lg_tuo", "latin": "k"}]
    with pytest.raises(webserver.SpellingErrors) as e:
        webserver.write_glyph_rows(rows)
    assert e.value.errors[0]["value"] == "k"
    assert csv_copy.read_text(encoding="utf-8") == before


# ---------------------------------------------------------------- preview font

@pytest.fixture(scope="session")
def built_font(tmp_path_factory):
    import subprocess
    if not config.SOURCE_FONT.exists():
        pytest.skip("needs the base font (src_font/TW-Kai-98.ttf), which isn't in the repo")
    out = tmp_path_factory.mktemp("font") / "JianZiPu.ttf"
    subprocess.run([sys.executable, "-m", "jzpbuild", "-o", str(out), "--fea-out", ""],
                   cwd=Path(__file__).resolve().parent.parent, check=True, capture_output=True)
    return out


def test_every_shipped_spelling_round_trips(built_font):
    rows = tp.rows_from(csv_records(), DESIGN)
    p = tp.FONTS.get(built_font, rows, DESIGN)
    assert tp.roundtrip(p, rows) == []
    assert p.not_built == [] and p.missing_chars == {}


@pytest.mark.parametrize("word,glyphs", [
    ("xi4", ["blank_colon", "md_xi4"]), ("fu4", ["blank_colon", "md_fu"]), ("zhi4", ["blank_colon", "md_zhi4"]),
    ("s7xi4", ["blank_colon", "md_ming", "md_7", "md_xi4"]), (":lun", ["blank_colon", "md_lun"]),
    ("lun", ["lg_lun"]), ("san", ["blank_colon", "md_san2"]), ("就", ["md_jiu"]),
    ("shang34", ["blank_colon", "md_shang", "md_3", "md_4"]), (":shang34", ["blank_colon", "md_shang", "md_3", "md_4"]),
    ("lun3shang", ["blank_colon", "md_lun", "md_3", "md_shang"]), ("lun3", ["lg_lun", "md_3"]),
])
def test_built_font_types_these(built_font, word, glyphs):
    rows = tp.rows_from(csv_records(), DESIGN)
    assert tp.shape(tp.FONTS.get(built_font, rows, DESIGN), [word])[0]["glyphs"] == glyphs


def test_unsaved_spelling_previews_without_a_build(built_font):
    recs = csv_records()
    for r in recs:
        if r["glyph_name"] == "lg_tiao":
            r["latin"] = "t"
    p = tp.FONTS.get(built_font, tp.rows_from(recs, DESIGN), DESIGN)
    a, b = tp.shape(p, ["s7t5", "s7u5"])
    assert a["glyphs"] == ["md_ming", "md_7", "lg_tiao", "md_5"]
    assert b["glyphs"][2] == "u" and b["texts"][2] == "u"       # the old spelling is now a stray letter


def test_a_character_the_font_lacks_is_reported_not_compiled(built_font, monkeypatch, tmp_path):
    from fontTools.ttLib import TTFont
    monkeypatch.setattr(tp.config, "SOURCE_FONT", tmp_path / "none.ttf")   # no base font to copy it from
    # a character the built font hasn't got (a release can bring any of them in as a spelling)
    cmap = TTFont(built_font)["cmap"].getBestCmap()
    ch = next(c for c in "往兮乎耶哉矣焉淼焱" if ord(c) not in cmap)
    recs = csv_records()
    for r in recs:
        if r["glyph_name"] == "md_tang":
            r["simplified"] = ch
    p = tp.FONTS.get(built_font, tp.rows_from(recs, DESIGN), DESIGN)
    assert p.missing_chars.get("md_tang") == [ch]
    s = tp.shape(p, [ch])[0]
    assert s["glyphs"] == [".notdef"] and s["texts"] == [ch]


def test_a_glyph_missing_from_the_build_is_left_out(built_font):
    design = json.loads(json.dumps(DESIGN))
    design["areas"]["char"]["glyphs"].append("md_wang")
    recs = csv_records() + [{"glyph_name": "md_wang", "latin": "wang"}]
    p = tp.FONTS.get(built_font, tp.rows_from(recs, design), design)
    assert p.not_built == ["md_wang"]


SQUARE = '<svg viewBox="0 0 350 350" xmlns="http://www.w3.org/2000/svg"><path d="M10 10h100v100h-100z" fill="black"/></svg>'


def test_a_new_glyph_is_drawn_in_from_its_drawing_without_a_build():
    pytest.importorskip("uharfbuzz")
    from fontTools.ttLib import TTFont
    import io
    font = config.SITE_FONT                     # the released font: md_wang isn't in it
    design = json.loads(json.dumps(DESIGN))
    design["areas"]["char"]["glyphs"].append("md_wang")
    rows = tp.rows_from(csv_records() + [{"glyph_name": "md_wang", "latin": "wang"}], design)
    plain = tp.FONTS.get(font, rows, design)         # (a release's new glyphs aren't in it yet either)
    assert "md_wang" in plain.not_built and plain.drawn == []
    p = tp.FONTS.get(font, rows, design, lambda n: SQUARE if n == "md_wang" else None)
    assert p.drawn == ["md_wang"] and "md_wang" not in p.not_built
    assert "md_wang" in tp.shape(p, ["wang"])[0]["glyphs"]
    assert "GPOS" in TTFont(io.BytesIO(p.font_bytes))       # the build's positioning, kept
    full = tp.FONTS.get(font, rows, design, lambda n: SQUARE if n == "md_wang" else None, gpos=True)
    assert full.key != p.key and tp.FONTS.by_key(full.key) is full
    t = TTFont(io.BytesIO(full.font_bytes))
    assert "md_wang" in t.getGlyphOrder() and "md_wang" in t["cmap"].getBestCmap().values()
    # a drawing the build couldn't read either stays out, reported like a glyph with none
    bad = tp.FONTS.get(font, rows, design, lambda n: "<svg" if n == "md_wang" else None)
    assert "md_wang" in bad.not_built and bad.drawn == []


def fake_base_font(path):
    """A stand-in for TW-Kai with only 淼 and 焱, a square each."""
    from fontTools.fontBuilder import FontBuilder
    from fontTools.pens.ttGlyphPen import TTGlyphPen

    def square():
        pen = TTGlyphPen(None)
        pen.moveTo((100, 100)); pen.lineTo((100, 900)); pen.lineTo((900, 900)); pen.lineTo((900, 100)); pen.closePath()
        return pen.glyph()
    fb = FontBuilder(1024, isTTF=True)
    names = [".notdef", "uni6DFC", "uni7131"]
    fb.setupGlyphOrder(names)
    fb.setupCharacterMap({0x6DFC: "uni6DFC", 0x7131: "uni7131"})
    fb.setupGlyf({n: square() for n in names})
    fb.setupHorizontalMetrics({n: (1024, 100) for n in names})
    fb.setupHorizontalHeader(ascent=900, descent=-124)
    fb.setupNameTable({"familyName": "Fake", "styleName": "Regular"})
    fb.setupOS2()
    fb.setupPost()
    fb.save(str(path))
    return path


def test_a_new_character_is_copied_in_from_the_base_font(tmp_path, monkeypatch):
    pytest.importorskip("uharfbuzz")
    font = config.SITE_FONT
    # 淼 and 焱 aren't in the released font (and no glyph is spelled with them)
    rows = tp.rows_from([dict(r, simplified="淼焱") if r["glyph_name"] == "md_tang" else r for r in csv_records()], DESIGN)
    monkeypatch.setattr(config, "SOURCE_FONT", tmp_path / "none.ttf")
    p = tp.FONTS.get(font, rows, DESIGN)
    # (on a release branch the released font also lacks the release's own new characters: only 淼 and 焱 count here)
    assert p.missing_chars.get("md_tang") == ["淼焱"] and {"淼", "焱"} <= p.lacking and p.copied == []
    monkeypatch.setattr(config, "SOURCE_FONT", fake_base_font(tmp_path / "TW-Kai-98.ttf"))
    p = tp.FONTS.get(font, rows, DESIGN)
    assert p.copied == ["淼", "焱"] and "md_tang" not in p.missing_chars and not {"淼", "焱"} & p.lacking
    assert "md_tang" in tp.shape(p, ["淼焱"])[0]["glyphs"]


# ---------------------------------------------------------------- HTTP

@pytest.fixture
def server(built_font, monkeypatch):
    monkeypatch.setattr(webserver, "_preview_base_font", lambda *_: built_font)
    srv = ThreadingHTTPServer(("127.0.0.1", 0), webserver.Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{srv.server_address[1]}"
    srv.shutdown()


def post(base, path, body):
    req = urllib.request.Request(base + path, data=json.dumps(body).encode(), method="POST",
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as err:
        return err.code, json.loads(err.read())


def test_http_preview_words_roundtrip_and_changes(server):
    saved = csv_records()
    edited = [dict(r) for r in saved]
    for r in edited:
        if r["glyph_name"] == "lg_tiao":
            r["latin"] = "t"
    status, res = post(server, "/api/typing/preview", {
        "rows": edited, "words": ["s7t5"], "base_rows": saved, "compare_words": ["s7u5", "s7k5"]})
    assert status == 200 and res["ok"] and res["errors"] == [] and res["roundtrip"] == []
    w = res["words"][0]
    assert w["glyphs"] == ["md_ming", "md_7", "lg_tiao", "md_5"] and w["texts"] == ["s", "7", "t", "5"]
    assert w["pieces"][0]["layout"]                                  # positioned like /api/words
    assert [c["word"] for c in res["changed"]] == ["s7u5"]


def test_http_preview_reports_a_clash(server):
    edited = csv_records()
    for r in edited:
        if r["glyph_name"] == "lg_tuo":
            r["latin"] = "k"
    status, res = post(server, "/api/typing/preview", {"rows": edited})
    assert status == 200 and [e["value"] for e in res["errors"]] == ["k"]


def test_words_typed_through_unsaved_spellings_and_new_glyphs(monkeypatch):
    """Build & test's live preview and the Layouts word strip (/api/words with rows): no Build needed."""
    pytest.importorskip("uharfbuzz")
    monkeypatch.setattr(webserver, "_preview_base_font", lambda *_: config.SITE_FONT)
    design = json.loads(json.dumps(DESIGN))
    design["areas"]["char"]["glyphs"].append("md_wang")
    body = {"design": design, "words": ["s9wang5"], "svgs": {"md_wang": SQUARE},
            "rows": csv_records() + [{"glyph_name": "md_wang", "latin": "wang"}]}
    out = webserver.words_typed_payload(body, webserver._design_from(body))
    assert "md_wang" in out["drawn"] and "md_wang" in out["words"][0]["glyphs"]   # (and a release's new glyphs, from disk)
    del body["svgs"]                                        # no drawing: the letters stay letters
    out = webserver.words_typed_payload(body, webserver._design_from(body))
    assert "md_wang" not in out["words"][0]["glyphs"] and "w" in out["words"][0]["glyphs"]


# ---------------------------------------------------------------- several spellings in one field

def test_a_field_holds_several_spellings_each_checked_on_its_own():
    rows = [row("lg_gou", latin="k", latin_alt="gou ggou", simplified="勾", traditional="鉤 勾甲"), row("lg_tuo", latin="h")]
    assert tp.issues(rows)["errors"] == []
    assert {"k", "gou", "ggou"} <= set(features.latin_entries(rows))
    assert features.chinese_entries(rows, "traditional") == {"鉤": "lg_gou", "勾甲": "lg_gou"}
    errs = tp.issues(rows + [row("lg_ti", latin_alt="ti ggou", simplified="剔 a")])["errors"]
    assert [(e["kind"], e["value"]) for e in errs] == [("clash", "ggou"), ("invalid", "a")]


def test_every_spelling_of_a_field_types_its_glyph():
    pytest.importorskip("uharfbuzz")
    recs = [dict(r, latin_alt="gou ggou", traditional="勾托 鉤") if r["glyph_name"] == "lg_gou" else r for r in csv_records()]
    p = tp.FONTS.get(config.SITE_FONT, tp.rows_from(recs, DESIGN), DESIGN)
    for w in ("s9k7", "s9gou7", "s9ggou7", "名九勾七", "名九勾托七"):
        assert tp.shape(p, [w])[0]["glyphs"] == ["md_ming", "md_9", "lg_gou", "md_7"], w
    # the round trip types each of them alone (鉤 too, unless the font lacks it: then it's reported, not typed)
    assert [f for f in tp.roundtrip(p, tp.rows_from(recs, DESIGN)) if f["glyph"] == "lg_gou"] == []


# ---------------------------------------------------------------- [ ] and 【 】

@pytest.mark.parametrize("field,value", [("latin", "["), ("latin", "]"), ("latin_alt", "[k"), ("simplified", "【"),
                                         ("traditional", "【反】"), ("simplified", "《》")])
def test_brackets_and_chinese_punctuation_are_spellings(field, value):
    rows = tp.rows_from([{"glyph_name": "md_x", field: value}], DESIGN)
    assert [e for e in tp.issues(rows, {"md_x"})["errors"] if e["glyph"] == "md_x"] == []


def without_brackets(recs: list[dict]) -> list[dict]:
    """The spelling records minus any glyph spelled with [ ] 【 】, so a test's own glyph is the one that claims them."""
    return [r for r in recs if not any(ch in (r.get(f) or "") for f in tp.ROW_FIELDS[2:] for ch in "[]【】")]


def test_bracket_spellings_compile_and_type():
    """[ in Latin types its glyph, and so does 【 (which becomes [ first); a glyph that claims 【
    in Chinese takes it instead."""
    pytest.importorskip("uharfbuzz")
    from jzpbuild import features
    rows = tp.rows_from(without_brackets(csv_records()) + [{"glyph_name": "md_tang2", "latin": "["}], DESIGN)
    fea = "\n".join(features.gen_gsub(rows, validate=False))
    assert "sub bracketleft by md_tang2;" in fea and "sub ch_bracketleft by bracketleft;" in fea
    assert fea.index("lookup c2j_bracket_symbols {") < fea.index("lookup l2j_liga {")
    rows2 = tp.rows_from(without_brackets(csv_records()) + [{"glyph_name": "md_tang2", "latin": "["}, {"glyph_name": "md_tang3", "simplified": "【"}], DESIGN)
    fea2 = "\n".join(features.gen_gsub(rows2, validate=False))
    assert "sub ch_bracketleft by bracketleft;" not in fea2 and "sub ch_bracketright by bracketright;" in fea2
    assert "ch_bracketleft" not in fea2.split("lookup c2j_char_symbols {")[1].split("}")[0]



def test_brackets_type_their_glyph():
    pytest.importorskip("uharfbuzz")
    recs = [dict(r, latin="[") if r["glyph_name"] == "md_placeholder" else r for r in without_brackets(csv_records())]
    p = tp.FONTS.get(config.SITE_FONT, tp.rows_from(recs, DESIGN), DESIGN)
    assert "md_placeholder" in tp.shape(p, ["["])[0]["glyphs"]
    assert "md_placeholder" in tp.shape(p, ["【"])[0]["glyphs"]      # 【 is [ to the font
    recs = [dict(r, simplified="【") if r["glyph_name"] == "md_jiu" else r for r in recs]
    p = tp.FONTS.get(config.SITE_FONT, tp.rows_from(recs, DESIGN), DESIGN)
    assert "md_jiu" in tp.shape(p, ["【"])[0]["glyphs"] and "md_placeholder" in tp.shape(p, ["["])[0]["glyphs"]


# 徽 a decimal point (分 may close it) or, alone, the end of the number; 十一–十三 whole; 弦 marks a string
HUI_AND_STRING = {
    "名九半轮六": ["md_ming", "md_9.5", "lg_lun", "md_6"],            # 9.5 first, without 徽
    "名九，半轮六": ["md_ming", "md_9", "lg_banlun", "md_6"],
    "名九徽半轮六": ["md_ming", "md_9", "lg_banlun", "md_6"],          # 徽 before 半轮: 9, then 半轮
    "名九徽半勾六": ["md_ming", "md_9.5", "lg_gou", "md_6"],
    "名十二勾五": ["md_ming", "md_12", "lg_gou", "md_5"],             # s12k5
    "名十二徽勾五": ["md_ming", "md_12", "lg_gou", "md_5"],
    "名十徽勾五": ["md_ming", "md_10", "lg_gou", "md_5"],
    "名十徽二勾五": ["md_ming", "md_10.2", "lg_gou", "md_5"],          # s10.2k5
    "名十徽二分勾五": ["md_ming", "md_10.2", "lg_gou", "md_5"],
    "名十点二勾五": ["md_ming", "md_10.2", "lg_gou", "md_5"],
    "名七徽六挑五": ["md_ming", "md_7.6", "lg_tiao", "md_5"],
    "名十一": ["md_ming", "md_11"], "名十三": ["md_ming", "md_13"], "跪十一剔二": ["md_gui", "md_11", "lg_ti", "md_2"],
    "名十一二": ["md_ming", "md_11.2"], "名十四": ["md_ming", "md_10.4"], "名十半": ["md_ming", "md_10.5"],
    "名九七弦": ["md_ming", "md_9", "md_7"],                          # string 7, not 9.7
    # a chord: 弦 closes its first half before the bar (撥: thumb, hui 9.4, string 6 | open string 5), as Bv9.4,6|05
    "撥大九四六弦|散五": ["xl_bo", "md_da", "md_9.4", "md_6", "blank_bar", "md_san", "md_5"],
    "撥大九四六弦｜散五": ["xl_bo", "md_da", "md_9.4", "md_6", "blank_bar", "md_san", "md_5"],
    "撥大九四弦|散五": ["xl_bo", "md_da", "md_9", "md_4", "blank_bar", "md_san", "md_5"],
    # 弦 wins over a point before its number: 9, string 7 (not 9.7)
    "名九徽七弦": ["md_ming", "md_9", "md_7"], "名九点七弦": ["md_ming", "md_9", "md_7"],
    "撮名七徽五弦|二": ["xl_cuo", "md_ming", "md_7", "md_5", "blank_bar", "md_2"],
    # a number alone is a string (its string-only copy), as :5 draws it; 弦 there changes nothing, and S does what 弦 does
    "五": ["md_5_str"], "5": ["word_mark", "md_5_str"], "5 5": ["word_mark", "md_5_str", "space", "word_mark", "md_5_str"],
    "#5": ["numbersign", "md_5_str"], "5+": ["word_mark", "md_5_str", "advance"], "五弦": ["md_5_str"],
    "43": ["word_mark", "md_4", "md_3"], "3.5": ["word_mark", "md_3.5"], "3k": ["word_mark", "md_3", "lg_gou"],
    "3|5": ["word_mark", "md_3", "blank_bar", "md_5"], "13": ["word_mark", "md_13"], "0": ["word_mark", "md_san"],
    "3_": ["word_mark", "md_3", "blank"], "_5": ["word_mark", "blank", "md_5"],                # a gap in the word: as before "五絃": ["md_5_str"], "5S": ["word_mark", "md_5_str"], "k5S": ["word_mark", "lg_gou", "md_5"], "：五弦": ["blank_colon", "md_5"], "撮名七｜五弦": ["xl_cuo", "md_ming", "md_7", "blank_bar", "md_5"],
    "撮名五四弦｜名五，四": ["xl_cuo", "md_ming", "md_5", "md_4", "blank_bar", "md_ming", "md_5", "md_4"],
    "Cs54S|s5,4": ["word_mark", "xl_cuo", "md_ming", "md_5", "md_4", "blank_bar", "md_ming", "md_5", "md_4"],
    "s54S": ["word_mark", "md_ming", "md_5", "md_4"], "s54": ["word_mark", "md_ming", "md_5.4"],
    "S": ["word_mark", "S"],                                         # S alone is a letter
    "名九七": ["md_ming", "md_9.7"],
}


def test_hui_ends_the_number_and_xian_marks_a_string(built_font):
    hb = pytest.importorskip("uharfbuzz")
    font = hb.Font(hb.Face(hb.Blob.from_file_path(str(built_font))))
    got = {}
    for text in HUI_AND_STRING:
        buf = hb.Buffer()
        buf.add_str(text)
        buf.guess_segment_properties()
        hb.shape(font, buf, {})
        got[text] = [font.glyph_to_string(i.codepoint) for i in buf.glyph_infos]
    assert got == HUI_AND_STRING


def test_the_rules_for_hui_and_xian_are_generated():
    from jzpbuild import features
    fea = "\n".join(features.gen_gsub())
    assert "ch_hui" in fea.split("@area_period_subs = [")[1].split("]")[0]           # 徽 is a decimal point
    assert "sub ch_10 @area_period_subs ch_2 ch_fen by md_10.2;" in fea and "sub md_12 ch_hui by md_12;" in fea
    assert "sub ch_hui' ch_ban" in fea and "by comma;" in fea                       # 徽 before 半轮: a comma
    assert "sub @area_left ch_10 ch_2' by md_10.2;" not in fea                      # 十二 is twelve
    assert "sub md_7 ch_xian by md_7;" in fea and "sub md_7 S by md_7;" in fea and "lookup string_marks;" in fea
    assert "sub md_7' [ ch_xian ch_xian_trad S ]' by md_7_str;" in fea and "lookup string_alone;" in fea
    assert "sub md_7' by md_7_str;" in fea and fea.index("lookup number_alone;") < fea.index("lookup hui_and_commas;")


# the same with the numbers in digits (名9徽7弦): it reads like the Chinese, whatever the point or 弦
MIXED = [("名九半轮六", "名9.5轮6"), ("名九，半轮六", "名9,半轮6"), ("名九徽半轮六", "名9徽半轮6"), ("名九徽半勾六", "名9徽半勾6"),
         ("名十二勾五", "名12勾5"), ("名十二徽勾五", "名12徽勾5"), ("名十徽勾五", "名10徽勾5"), ("名十徽二勾五", "名10徽2勾5"),
         ("名十徽二分勾五", "名10徽2分勾5"), ("名十点二勾五", "名10点2勾5"), ("名七徽六挑五", "名7徽6挑5"), ("名九七", "名97"),
         ("名九七弦", "名97弦"), ("名九徽七弦", "名9徽7弦"), ("名九点七弦", "名9点7弦"), ("名九点七弦", "名9.7弦"),
         ("撥大九四六弦|散五", "撥大9.46弦|散5"), ("撮名七徽五弦|二", "撮名7徽5弦|2"),
         # S after a number is 弦
         ("名九七弦", "名97S"), ("名九徽七弦", "名9徽7S"), ("名九点七弦", "名9.7S"), ("撥大九四六弦|散五", "撥大9.46S|散5"),
         ("撮名七徽五弦|二", "撮名7徽5S|2")]


def test_numbers_in_digits_read_like_the_chinese(built_font):
    hb = pytest.importorskip("uharfbuzz")
    font = hb.Font(hb.Face(hb.Blob.from_file_path(str(built_font))))

    def shape(text):
        buf = hb.Buffer()
        buf.add_str(text)
        buf.guess_segment_properties()
        hb.shape(font, buf, {})
        return [font.glyph_to_string(i.codepoint) for i in buf.glyph_infos]
    assert {m: shape(m) for _, m in MIXED} == {m: shape(z) for z, m in MIXED}


# ---------------------------------------------------------------- words that start with a point (点子)

def test_a_word_that_starts_with_a_point_is_read_before_the_numbers():
    rs = [row("md_dian", simplified="点子", traditional="點子"), row("md_x", simplified="勾点子"), row("md_y", simplified="点二"), row("lg_gou", simplified="勾")]
    assert features.point_entries(rs) == [("勾点子", "md_x"), ("点子", "md_dian"), ("點子", "md_dian")]   # not 点二: a decimal
    assert features.point_entries(rs[2:]) == [] and features.gen_c2j_point_word(rs[2:], {}) == []


def test_a_word_that_starts_with_a_point_types_after_a_number():
    pytest.importorskip("uharfbuzz")
    # 点子's second character stands in by one the font has: 勾
    recs = [dict(r, simplified="点勾", traditional="點勾") if r["glyph_name"] == "lg_tuo" else r for r in csv_records()]
    p = tp.FONTS.get(config.SITE_FONT, tp.rows_from(recs, DESIGN), DESIGN)

    def shape(w):
        return tp.shape(p, [w])[0]["glyphs"]
    for w in ("名九点勾七", "名九點勾七", "名9点勾7"):
        assert shape(w) == ["md_ming", "md_9", "lg_tuo", "md_7"], w
    assert shape("名十二点勾七") == ["md_ming", "md_12", "lg_tuo", "md_7"]
    # a point before a number, or at its end, reads as before
    assert shape("名十点二勾五") == ["md_ming", "md_10.2", "lg_gou", "md_5"]
    assert shape("名九点七弦") == ["md_ming", "md_9", "md_7"]
    assert shape("名十点托五")[:2] == ["md_ming", "md_10"]


# ---------------------------------------------------------------- variants: ~ and a number at the end

def test_a_variant_spelling_ends_in_a_tilde_and_its_number():
    rows = [row("md_an", latin="an"), row("md_an2", latin="an~2"), row("md_fu2b2", latin="fu2b~2")]
    assert tp.issues(rows)["errors"] == []
    for bad in ("an~", "~2", "an~x", "a~2b", "an~2~3"):
        errs = tp.issues(rows + [row("md_bad", latin=bad)])["errors"]
        assert [(e["kind"], e["value"]) for e in errs] == [("invalid", bad)], bad


def test_a_variant_spelling_types_through_the_digit_lookup_with_its_tilde():
    assert features.spell_latin("an~2") == "a n asciitilde two"
    assert features.spell_latin("fu2b~2") == "f u two b asciitilde two"
    entries = dict(features.digit_entries([row("md_an", latin="an"), row("md_an2", latin="an~2")]))
    assert entries["an~2"] == "md_an2"


# ---------------------------------------------------------------- a number as a string: 五弦, 5S

def test_s_and_xian_alone_type_no_glyph():
    rows = [row("md_a", latin="a")]
    for field, v in (("latin", "S"), ("latin_alt", "S"), ("simplified", "弦"), ("traditional", "絃")):
        errs = tp.issues(rows + [row("md_bad", **{field: v})])["errors"]
        assert [(e["kind"], e["value"]) for e in errs] == [("invalid", v)], v
        assert "marks a string" in errs[0]["message"]
    assert tp.issues(rows + [row("md_ok", latin="Sa", simplified="弦外")])["errors"] == []   # in a longer spelling, fine


def test_the_preview_font_adds_the_string_only_copies_a_build_lacks():
    pytest.importorskip("uharfbuzz")
    p = tp.FONTS.get(config.SITE_FONT, tp.rows_from(csv_records(), DESIGN), DESIGN)      # the released font hasn't got them
    assert tp.shape(p, ["5S", "五弦"])[0]["glyphs"][-1] == "md_5_str"
    assert tp.shape(p, ["五弦"])[0]["glyphs"] == ["md_5_str"]
