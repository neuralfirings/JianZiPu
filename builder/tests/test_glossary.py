"""The glossary on the font page (jzpbuild/glossary.py): the tables in site/index.html are the ones
components.csv and site/glossary.json make, every glyph with a spelling has a row, and every example
on the page (lessons included) types the glyphs it shows.

Run:  cd builder && python3 -m pytest tests/test_glossary.py
"""

import json
import re
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from jzpbuild import config, features, glossary, typing_preview  # noqa: E402
from jzpbuild.glossary import GlossaryError  # noqa: E402

FIELDS = glossary.FIELDS


def rows(*recs: str) -> dict[str, dict]:
    """'lg_gou,,,k,,勾,,gōu' -> the row dict load_rows() makes."""
    out = {}
    for line in recs:
        r = dict(zip(FIELDS, line.split(",")))
        out[r["glyph_name"]] = {f: r.get(f, "") for f in FIELDS}
    return out


def g(name: str, meaning: str = "") -> dict:
    """A glyph's row in site/glossary.json."""
    return {"glyph": name, **({"meaning": meaning} if meaning else {})}


def w(word: str, *glyphs: str, meaning: str = "") -> dict:
    """A word's row in site/glossary.json."""
    return {"word": word, "glyphs": list(glyphs), **({"meaning": meaning} if meaning else {})}


def usage(sid: str, *rs, template=("{}", "{}"), **more) -> dict:
    return {"title": f"{sid}: {sid.upper()}", "usage": list(template), **more, "rows": list(rs)}


def vertical(sid: str, *rs) -> dict:
    return {"title": f"{sid}: {sid.upper()}", "rows": list(rs)}


def page(*ids: str) -> str:
    return "<p>hand</p>\n" + "".join(f"<!-- glossary {i} -->\n<!-- /glossary {i} -->\n" for i in ids)


# ---------------------------------------------------------------- the page in the repo

def test_the_page_is_up_to_date():
    text = config.SITE_INDEX.read_text(encoding="utf-8")
    assert glossary.render(text) == text, "run `cd builder && python3 -m jzpbuild.glossary` and commit site/index.html"


def test_the_shipped_glossary_has_no_rows_it_cant_show():
    # (a glyph with spellings and no row is a note, unlisted(): a shorthand can be typed and not listed)
    assert glossary.missing(glossary.load_rows(), glossary.load_sections()) == []


def test_every_example_on_the_page_types_what_it_shows():
    pytest.importorskip("uharfbuzz")
    problems = glossary.check_typing()
    assert problems == [], "\n".join(problems)


def test_the_next_releases_page_is_up_to_date_and_its_examples_type():
    """site/vnext.html, the next release's page while there is one: the same tables, and its examples
    typed through the spellings like index.html's."""
    if not config.SITE_VNEXT.exists():
        pytest.skip("no site/vnext.html")
    text = config.SITE_VNEXT.read_text(encoding="utf-8")
    assert glossary.render(text) == text, "run `cd builder && python3 -m jzpbuild.glossary` and commit site/vnext.html"
    pytest.importorskip("uharfbuzz")
    problems = glossary.check_typing(page=text)
    assert problems == [], "\n".join(problems)


# ---------------------------------------------------------------- the generator

def test_the_columns_match_the_builders():
    from jzpbuild import typing_preview
    assert glossary.FIELDS == typing_preview.ROW_FIELDS


def test_the_scope_check_needs_only_the_standard_library():
    # .github/workflows/scope.yml runs release.py (and so glossary.py) with nothing installed
    import subprocess
    code = ("import sys; sys.modules['fontTools'] = None; sys.modules['uharfbuzz'] = None; "
            "from jzpbuild import release, glossary; print('ok')")
    r = subprocess.run([sys.executable, "-c", code], cwd=config.BUILDER_DIR, capture_output=True, text=True)
    assert r.stdout.strip() == "ok", r.stderr


def test_usage_rows_fill_the_template_with_the_glyphs_spellings():
    r = rows("lg_gou,,,k,,勾,,gōu", "lg_li,,,U,,历,,lì")
    sec = {"2a": usage("2a", g("lg_gou"), {"glyph": "lg_li", "usage": ["0{}65", "散{}六五"]}, template=("0{}5", "散{}五"))}
    out = glossary.render(page("2a"), r, sec)
    assert '<td class="ascii">k</td>' in out and '<td class="zh">勾<' in out and '<span class="py">gōu</span>' in out
    assert "<jzp>0<r>k</r>5</jzp>" in out and "<txs>散<r>勾</r>五</txs>" in out
    assert "<txs>散<r>历</r>六五</txs>" in out
    assert out.startswith("<p>hand</p>")
    assert glossary.render(out, r, sec) == out


def test_rows_show_every_spelling_and_an_id():
    r = rows("mod_fanyin,,,fanyin,fy,泛音,泛音,fànyīn", "mod_chuo,,/,,,绰,綽,chuò", "lg_banlun,,,banlun,bl,半轮,半輪,bàn lún")
    sec = {"1c": usage("1c", g("mod_fanyin"), g("mod_chuo"), template=("{}s9u6", "{}名九挑六")), "2c": vertical("2c", g("lg_banlun"))}
    out = glossary.render(page("1c", "2c"), r, sec)
    assert '<td class="ascii"><span class="nw">fanyin</span><span class="sep">, </span><span class="nw">fy</span></td>' in out and '<td class="zh">泛音<' in out          # the same traditional isn't repeated
    assert "<txs><r>fanyin</r>s9u6</txs>" in out and "<txs><r>fy</r>s9u6</txs>" in out
    assert '<td class="zh"><span class="nw">绰</span><span class="sep"> · </span><span class="nw">綽</span>' in out and "<txs><r>綽</r>名九挑六</txs>" in out
    assert "<span class=\"nw\">:bl</span>" in out and "<span class=\"nw\">:半輪</span>" in out
    # one count down the whole page: 1c has rows 1 and 2, so 2c starts at 3
    assert '<tr id="1" data-g=' in out and '<a href="#2">2</a>' in out and '<tr id="3" data-g=' in out and 'id="4"' not in out
    ex = [e for w, e in glossary.examples(out, r, sec)]          # every spelling gets typed
    assert ["泛音名九挑六", "fanyins9u6", "fys9u6"] in ex and ["绰名九挑六", "綽名九挑六", "/s9u6"] in ex


def test_a_row_with_an_id_is_anchored_by_it_and_its_number_stays_an_anchor_too():
    r = rows("mod_fanyin,,,fanyin,fy,泛音,泛音,fànyīn", "mod_chuo,,/,,,绰,綽,chuò")
    sec = {"1c": usage("1c", {"id": "r7kq2m", **g("mod_fanyin")}, g("mod_chuo"), template=("{}s9u6", "{}名九挑六"))}
    out = glossary.render(page("1c"), r, sec)
    assert '<tr id="r7kq2m" data-g=' in out and '<a href="#r7kq2m" id="1">1</a>' in out   # a link to #1 still finds it
    assert '<tr id="2" data-g=' in out and '<a href="#2">2</a>' in out                     # a row without one yet: its number


def test_a_row_keeps_its_id_and_one_that_isnt_an_id_is_dropped():
    assert glossary.clean_row({"glyph": "lg_gou", "id": "r7kq2m"}) == {"id": "r7kq2m", "glyph": "lg_gou"}
    assert list(glossary.clean_row({"glyph": "lg_gou", "id": "r7kq2m"}))[0] == "id"          # first in the file
    for bad in ("r0kq2m", "r7kq2", "bad!", 7):
        assert "id" not in glossary.clean_row({"glyph": "lg_gou", "id": bad})
    assert glossary.ROW_ID_CHARS == "23456789abcdefghjkmnpqrstuvwxyz"                        # as glossary.ts


def test_spellings_are_escaped():
    r = rows("mod_ji,,>,,,急,,jí")
    out = glossary.render(page("1b"), r, {"1b": usage("1b", g("mod_ji"), template=("s9{}k3", "名九{}勾三"))})
    assert '<td class="ascii">&gt;</td>' in out and "s9<r>&gt;</r>k3" in out


def test_vertical_rows_words_partners_and_numbers_in_the_files_order():
    r = rows("md_san,md_san2,0,,,散,,sàn", "md_san2,,,san,,,,", "md_1,,1,,,一,,yī",
             "md_2,,2,,,二,,èr", "md_dai,,,dai,,带,,dài", "md_qi,,,qi,,起,,qǐ")
    sec = {"3c": vertical("3c", g("md_1"), g("md_2"), g("md_san"), w("带起", "md_dai", "md_qi"), g("md_qi"))}
    out = glossary.render(page("3c"), r, sec)
    assert '<td class="ascii">:1..:2</td>' in out and '<td class="zh">:一..:二<' in out
    assert '<td class="ascii"><span class="nw">:0</span><span class="sep">, </span><span class="nw">:san</span></td>' in out and '<td class="zh">:散<' in out and '<span class="py">sàn</span>' in out
    assert '<td class="ascii">:daiqi</td>' in out and "<jzp>:带起</jzp>" in out and '<span class="py">dài qǐ</span>' in out
    assert out.index(":1..:2") < out.index(":san") < out.index(":daiqi") < out.index('<td class="ascii">:qi</td>')   # as listed
    assert glossary.missing(r, sec) == []                        # md_san2 by its partner, md_dai in a word
    sec["3c"]["rows"] = [g("md_qi"), *sec["3c"]["rows"][:-1]]     # moved to the top: first on the page
    out = glossary.render(page("3c"), r, sec)
    assert out.index('<td class="ascii">:qi</td>') < out.index(":1..:2")


def test_missing_names_rows_that_cant_be_shown_and_unlisted_the_glyphs_with_no_row():
    r = rows("lg_gou,,,k,,勾,,gōu", "lg_tiao,,,u,,挑,,tiāo")
    sec = {"2a": usage("2a", g("lg_tiao"), g("lg_tiao"), g("lg_gone"), w("挑挑", "lg_tiao", "lg_tiao"))}
    problems = glossary.missing(r, sec)
    assert not any("lg_gou" in p for p in problems)                  # typed, not listed: a note, not a problem
    notes = glossary.unlisted(r, sec)
    assert len(notes) == 1 and notes[0].startswith("lg_gou") and "no row" in notes[0] and "Glyphs > Glossary" in notes[0]
    assert any("lg_tiao is in the section twice" in p for p in problems)
    assert not any("lg_gone" in p for p in problems)                 # not in the font yet: it waits (below)
    assert not any("挑挑" in p for p in problems)                     # a word fits an example-word section too


def test_a_glyph_can_have_a_row_in_two_sections():
    r = rows("md_san,,0,,,散,,sàn")
    sec = {"1d": usage("1d", g("md_san"), template=("{}k5", "{}勾五")), "3c": vertical("3c", g("md_san"))}
    assert glossary.missing(r, sec) == []
    out = glossary.render(page("1d", "3c"), r, sec)
    assert '<td class="ascii">0</td>' in out and '<td class="ascii">:0</td>' in out


def test_the_files_must_agree():
    r = rows("lg_gou,,,k,,勾,,gōu")
    with pytest.raises(GlossaryError, match="no glossary marker"):
        glossary.render(page(), r, {"2a": usage("2a", g("lg_gou"))})
    with pytest.raises(GlossaryError, match="doesn't define"):
        glossary.render(page("2a"), r, {})


def test_a_row_waits_while_the_font_lacks_one_of_its_glyphs():
    # the glossary is saved apart from the font, so a row can be there before its glyph is released
    r = rows("lg_gou,,,k,,勾,,gōu")
    sec = {"2a": usage("2a", g("lg_gou"), g("lg_new"), w("勾新", "lg_gou", "lg_new")),
           "2b": {**vertical("2b", g("lg_new")), "hidden": True}}
    assert glossary.waiting(r, sec) == [{"section": "2a", "name": "lg_new", "glyphs": ["lg_new"]},
                                        {"section": "2a", "name": "勾新", "glyphs": ["lg_new"]}]   # a hidden subtitle's don't count
    out = glossary.render(page("2a"), r, sec)
    assert out.count('<tr id="') == 1 and "lg_new" not in out       # the page shows the row it can type
    assert glossary.missing(r, sec) == []
    r2 = {**r, **rows("lg_new,,,n,,新,,xīn")}                         # released: all three are on the page
    assert glossary.waiting(r2, sec) == []
    assert glossary.render(page("2a"), r2, sec).count('<tr id="') == 3


def test_a_row_with_one_language_of_example_still_makes_its_row():
    r = rows("lg_gou,,,k,,勾,,gōu")
    out = glossary.render(page("2a"), r, {"2a": usage("2a", {"glyph": "lg_gou", "usage": ["0{}5", ""]})})
    assert "<jzp>0<r>k</r>5</jzp>" in out and "<txs>散" not in out
    out = glossary.render(page("2a"), r, {"2a": usage("2a", {"glyph": "lg_gou", "usage": ["", "散{}五"]})})
    assert "<jzp>散<r>勾</r>五</jzp>" in out


def test_a_vertical_row_can_have_an_example_of_its_own():
    r = rows("md_da,,,v,,大,,dà", "md_xi,,,xi,,息,,xī", "md_san,,0,,,散,,sàn")
    sec = {"3e": vertical("3e", {"word": "大息", "glyphs": ["md_da", "md_xi"], "usage": [":vxi7", ":大息七"]},
                          {"glyph": "md_san", "usage": [":{}5", ":{}五"]})}
    out = glossary.render(page("3e"), r, sec)
    # a glyph or a word alike: red in an example with more in it than the row (:vxi7, :05), plain on its own
    assert '<div class="ex-out"><jzp>:<r>vxi</r>7</jzp></div>' in out and '<div class="ex-out"><jzp>:<r>0</r>5</jzp></div>' in out and "<txs>:<r>大息</r>七</txs>" in out
    alone = glossary.render(page("3e"), r, {"3e": vertical("3e", {"word": "大息", "glyphs": ["md_da", "md_xi"], "usage": [":vxi", ":大息"]},
                                                            {"glyph": "md_san", "usage": ["{}", "{}"]})})
    assert "<r>" not in alone.split("<table")[1]
    ex = [e for _, e in glossary.examples(out, r, sec)]
    assert [":vxi7", ":大息七"] in ex and [":05", ":散五"] in ex and [":daxi", ":大息"] not in ex


def test_a_glyph_spelled_in_one_language_shows_its_example_in_that_one():
    # 滾乙 is spelled only in Chinese: its example {}沸 / {}fu is written in Chinese alone, not as "fu",
    # which would be 沸 without it (the Builder's rowTemplate leaves that line out the same way)
    r = rows("gun3_b_md,,,,,滾乙,,gǔn", "md_fu2,,,fu,,沸,,fèi", "fu2gun3_md,,,fugun,,,,fú gǔn")
    sec = {"2c": vertical("2c", {"glyph": "gun3_b_md", "usage": ["{}fu", "{}沸"]},
                          {"glyph": "fu2gun3_md", "usage": ["qia{}", "掐{}"]})}
    out = glossary.render(page("2c"), r, sec)
    ex = [e for _, e in glossary.examples(out, r, sec)]
    assert ["滾乙沸"] in ex and not any("fu" in e for e in ex if "滾乙沸" in e)
    assert ["qiafugun"] in ex and not any("掐" in x for e in ex for x in e)        # spelled only in ASCII
    assert "<txs>fu</txs>" not in out and "<text>掐</text>" not in out


def test_rows_from_the_builder_are_checked():
    secs = {"2a": usage("2a")}
    assert glossary.with_rows(secs, {"2a": [{"glyph": " lg_gou ", "meaning": ""}]})["2a"]["rows"] == [{"glyph": "lg_gou"}]
    assert secs["2a"]["rows"] == []                                  # a copy: the loaded sections stay
    assert glossary.with_rows(secs, {"2a": [{"glyph": "a", "usage": ["", ""]}]})["2a"]["rows"] == [{"glyph": "a"}]
    assert glossary.with_rows(secs, {"2a": [{"glyph": "a", "typed": " k "}]})["2a"]["rows"] == [{"glyph": "a", "typed": "k"}]
    for bad in ({"9z": []}, {"2a": [{"nope": 1}]}, {"2a": [{"word": "x", "glyphs": "a b"}]}, {"2a": "x"}, [],
                {"2a": [{"glyph": "a", "usage": "s9k3"}]}):
        with pytest.raises(ValueError):
            glossary.with_rows(secs, bad)


def test_the_file_keeps_one_row_per_line():
    doc = {"about": ["a"], "sections": {"2a": usage("2a", g("lg_gou"), w("带起", "md_dai", "md_qi", meaning="m"))}}
    text = glossary.dumps(doc)
    assert json.loads(text) == doc
    assert '        {"word": "带起", "glyphs": ["md_dai", "md_qi"], "meaning": "m"}\n' in text
    assert glossary.dumps(json.loads(config.GLOSSARY_SECTIONS.read_text(encoding="utf-8"))) == \
        config.GLOSSARY_SECTIONS.read_text(encoding="utf-8"), "site/glossary.json is written as the Builder writes it"


def test_strip_generated_keeps_only_the_hand_written_page():
    sec = {"2a": usage("2a", g("lg_gou"))}
    a = glossary.render(page("2a"), rows("lg_gou,,,k,,勾,,gōu"), sec)
    b = glossary.render(page("2a"), rows("lg_gou,,,g,,勾,,gōu"), sec)
    assert a != b and glossary.strip_generated(a) == glossary.strip_generated(b) == glossary.strip_generated(page("2a"))


def test_hand_written_examples_are_split_at_sentences():
    text = ("<p>Use <text>外</text> or <text>13+</text> for <jzp>:wai</jzp>. Then <text>散</text>.</p>"
            "<li><text>名九勾五</text> or <text>s9k5</text> → <jzp>s9k5</jzp></li>")
    ex = [e for w, e in glossary.examples(text, {}, {})]
    assert ex == [["外", "13+", ":wai"], ["名九勾五", "s9k5", "s9k5"]]


# ---------------------------------------------------------------- the Definition column

def test_a_hand_written_table_row_is_one_example():
    text = ('<table><tr><th>Type</th></tr><tr><td><text>名九七弦</text><span><text>名97弦</text> · '
            '<text>s9,7</text></span></td><td><jzp>名九七弦</jzp></td><td>hui 9 · string 7</td></tr></table>')
    out = glossary.examples(page=text, rows={}, sections={}, groups=[])
    assert [ex for _, ex in out] == [["名九七弦", "名97弦", "s9,7", "名九七弦"]]


def test_a_meaning_column_joins_only_a_section_that_has_one():
    r = rows("lg_gou,,,k,,勾,,gōu", "lg_tiao,,,u,,挑,,tiāo", "lg_lun,,,lun,,轮,,lún")
    sec = {"2a": usage("2a", g("lg_gou", "Pluck the string inward with the middle finger <m>"), g("lg_tiao"), template=("0{}5", "散{}五")),
           "2c": vertical("2c", g("lg_lun"))}
    out = glossary.render(page("2a", "2c"), r, sec)
    a, c = out.split("<!-- glossary 2c -->")
    assert '<th width="26%">Definition</th>' in a and '<td class="meaning">Pluck the string inward with the middle finger &lt;m&gt;</td>' in a
    assert '<td class="meaning"></td>' in a                                  # every row of the section gets the cell
    assert a.index(">ASCII</th>") < a.index(">Example</th>") < a.index(">Definition</th>")   # Definition is last
    assert "Definition" not in c and '<th width="16%">ASCII</th>' in c          # 2c has none: no Definition column
    assert glossary.render(out, r, sec) == out


def test_a_meaning_belongs_to_the_row_and_keeps_a_number_on_its_own():
    r = rows("md_1,,1,,,一,,yī", "md_2,,2,,,二,,èr", "md_3,,3,,,三,,sān")
    sec = {"3c": vertical("3c", g("md_1"), g("md_2", "two"), g("md_3"))}
    out = glossary.render(page("3c"), r, sec)
    assert '<td class="meaning">two</td>' in out and ":1..:3" not in out and out.count("<tr id=") == 3


def test_a_csv_with_the_old_glossary_columns_still_loads(tmp_path):
    p = tmp_path / "components.csv"
    p.write_text("glyph_name,vert_variant,common,latin,latin_alt,simplified,traditional,pinyin,glossary,glossary_order,meaning\n"
                 "lg_gou,,,k,,勾,,gōu,2a,1,x\n", encoding="utf-8")
    assert glossary.load_rows(p)["lg_gou"] == {**{f: "" for f in FIELDS}, "glyph_name": "lg_gou", "latin": "k", "simplified": "勾", "pinyin": "gōu"}


# ---------------------------------------------------------------- the Builder's check

def shipped(**extra) -> list[dict]:
    """components.csv as the Builder sends it, plus `extra` rows by glyph name."""
    import csv
    with open(config.COMPONENTS_CSV, newline="", encoding="utf-8-sig") as f:
        recs = list(csv.DictReader(f))
    return recs + [{"glyph_name": g, **r} for g, r in extra.items()]


def drawings(**svgs):
    """The drawings the Builder's check draws in, as it finds them locally: `svgs` by glyph name, else
    inputs/svg/<name>.svg, so a release's new glyphs (not in the released font yet) are drawn in too."""
    from jzpbuild import webserver
    return webserver.svg_source({"svgs": svgs})


def test_layout(shown=(), hidden=()) -> tuple[dict, dict[str, list]]:
    """The shipped section titles and subtitles plus a section title of the test's own: subtitle 9x with
    the example s9{}6 holding `shown`, and 9y, switched off, holding `hidden`. As the Builder sends
    them (`layout`, `glossary`), so the tests don't hang on how the shipped glossary is laid out."""
    layout = {"groups": glossary.load_groups() + [{"id": "test", "title": "Test", "sections": ["9x", "9y"]}],
              "sections": {**{sid: {k: v for k, v in sec.items() if k != "rows"} for sid, sec in glossary.load_sections().items()},
                           "9x": {"title": "9x: Test", "usage": ["s9{}6", "名九{}六"]},
                           "9y": {"title": "9y: Hidden", "hidden": True}}}
    return layout, {"9x": list(shown), "9y": list(hidden)}


test_layout.__test__ = False     # a helper, not a test


def laid_out(shown=(), hidden=()) -> dict:
    """check()'s `sections` and `groups` for test_layout()."""
    secs, groups = glossary.with_layout(glossary.load_sections(), *test_layout(shown, hidden))
    return {"sections": secs, "groups": groups}


# a new glyph's spellings no shipped glyph has, in characters the released font hasn't got
NEW = {"latin": "mz", "simplified": "淼焱", "pinyin": "miǎoyàn"}


def test_the_check_passes_the_shipped_files():
    pytest.importorskip("uharfbuzz")
    out = glossary.check(glossary.records(shipped()), svg=drawings())
    assert out["ok"] and out["problems"] == [] and out["typing"] == [] and out["not_built"] == []
    text = config.SITE_INDEX.read_text(encoding="utf-8")
    secs = glossary.load_sections()
    assert [t["id"] for t in out["tables"]] == [sid for sid in glossary.section_order(secs, glossary.load_groups())
                                                if not glossary.is_hidden(secs[sid])]
    # the tables the next release writes: its font sets some glyphs vertically without their colon
    text = glossary.render(text, vertical_only=glossary.vertical_only_for())
    assert all(t["html"] in text for t in out["tables"])


def test_the_check_shows_unsaved_rows_and_waits_for_a_build_for_a_new_glyph():
    pytest.importorskip("uharfbuzz")
    out = glossary.check(glossary.records(shipped(md_foo=NEW, md_bar={"latin": "zz"})), svg=drawings(),
                         **laid_out([g("md_foo", "Push the string out")], [g("md_bar")]))
    t = next(t for t in out["tables"] if t["id"] == "9x")
    assert '<td class="ascii">mz</td>' in t["html"] and '<td class="meaning">Push the string out</td>' in t["html"]
    assert out["not_built"] == ["md_bar", "md_foo"] and out["typing"] == []   # not a false alarm: Build, then check
    assert out["problems"] == []


SQUARE = '<svg viewBox="0 0 350 350" xmlns="http://www.w3.org/2000/svg"><path d="M10 10h100v100h-100z" fill="black"/></svg>'


def test_the_check_draws_a_new_glyph_in_from_its_drawing(monkeypatch, tmp_path):
    pytest.importorskip("uharfbuzz")
    monkeypatch.setattr(config, "SOURCE_FONT", tmp_path / "none.ttf")   # no base font to copy 出 推 from
    out = glossary.check(glossary.records(shipped(md_foo=NEW)), svg=drawings(md_foo=SQUARE), **laid_out([g("md_foo")]))
    assert out["ok"] and "md_foo" in out["drawn"] and out["not_built"] == [] and out["typing"] == []
    assert {"淼", "焱"} <= set(out["missing_chars"])     # characters only a Build adds: its examples wait
    assert out["font_key"] and typing_preview.FONTS.by_key(out["font_key"]).font_bytes


def test_the_check_reports_what_a_release_would_stop_on():
    out = glossary.check(glossary.records(shipped(md_foo={"latin": "mz"})), **laid_out([g("md_foo")]))
    assert not out["ok"] and "needs an ASCII and a Chinese spelling" in out["error"]


def test_the_check_notes_a_new_glyph_with_no_row():
    out = glossary.check(glossary.records(shipped(md_foo={"latin": "mz", "simplified": "淼焱"})))
    assert out["ok"] and any(p.startswith("md_foo") and "no row in the glossary" in p for p in out["unlisted"])
    assert not any(p.startswith("md_foo") for p in out["problems"])           # a note: a release goes on


def test_http_check_locally_and_online(monkeypatch):
    pytest.importorskip("uharfbuzz")
    import json
    import threading
    import urllib.error
    import urllib.request
    from http.server import ThreadingHTTPServer
    from jzpbuild import hosted, webserver
    srv = ThreadingHTTPServer(("127.0.0.1", 0), webserver.Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{srv.server_address[1]}"

    def post(body, token=None):
        headers = {"Content-Type": "application/json", **({"Authorization": f"Bearer {token}"} if token else {})}
        req = urllib.request.Request(base + "/api/glossary/check", data=json.dumps(body).encode(), method="POST",
                                     headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as err:
            return err.code, json.loads(err.read())

    def font(url):
        with urllib.request.urlopen(base + url, timeout=30) as r:
            return r.read()[:4] in (b"\x00\x01\x00\x00", b"OTTO", b"true")
    try:
        status, res = post({"rows": shipped()[::-1]})       # the Builder sends them in any order
        assert status == 200 and res["ok"] and res["problems"] == [] and res["tables"]
        text = config.SITE_INDEX.read_text(encoding="utf-8")
        text = glossary.render(text, vertical_only=glossary.vertical_only_for())   # as the next release writes them
        assert all(t["html"] in text for t in res["tables"])
        assert post({"rows": "nope"})[1]["ok"] is False
        assert font(res["font_url"]) and font("/api/glossary/font")
        # online: a signed-in tester checks their draft's spellings; signed out, nothing
        s = hosted.Settings(hosted=True, supabase_url="https://example.supabase.co", supabase_anon_key="anon")
        auth = hosted.Auth(s)
        monkeypatch.setattr(auth, "fetch_user", lambda token: {"id": "user-a"} if token == "tok-a" else None)
        monkeypatch.setattr(webserver, "SETTINGS", s)
        monkeypatch.setattr(webserver, "AUTH", auth)
        assert post({"rows": shipped()})[0] == 401
        new = NEW
        layout, rows_ = test_layout([g("md_foo")])
        assert post({"rows": shipped(), "glossary": {"9z": []}}, "tok-a")[1]["ok"] is False
        status, res = post({"rows": shipped(md_foo=new)}, "tok-a")       # no row for it yet: a note
        assert any(p.startswith("md_foo") for p in res["unlisted"])
        status, res = post({"rows": shipped(md_foo=new), "layout": layout, "glossary": rows_}, "tok-a")
        assert status == 200 and res["ok"] and res["not_built"] == ["md_foo"]
        assert any('<td class="ascii">mz</td>' in t["html"] for t in res["tables"])
        assert font(res["font_url"]) and font("/api/glossary/font")
        # the draft's drawing of it comes with the request: drawn in, typed, and the tables' font has it
        status, res = post({"rows": shipped(md_foo=new), "layout": layout, "glossary": rows_, "svgs": {"md_foo": SQUARE}}, "tok-a")
        assert status == 200 and "md_foo" in res["drawn"] and res["not_built"] == [] and res["typing"] == []
        assert res["font_url"].startswith("/api/preview-fonts/") and font(res["font_url"])
    finally:
        srv.shutdown()


# ---------------------------------------------------------------- 4: Uncategorized and 99: Hidden in Glossary

def test_a_hidden_section_has_no_table_and_leaves_its_glyphs_out_on_purpose():
    sec = {"2a": usage("2a", g("lg_gou"), template=("0{}5", "散{}五")), "99": {"title": "99: Hidden in Glossary", "kind": "hidden", "rows": [g("md_tc")]}}
    r = rows("lg_gou,,,k,,勾,,gōu", "md_tc,,,tc,,,,", "md_left,,,lf,,左,,zuǒ")
    notes = glossary.unlisted(r, sec)
    assert not any("md_tc" in p for p in notes)                  # hidden on purpose: not even a note
    assert any("md_left" in p for p in notes) and glossary.missing(r, sec) == []   # in no section: a note
    out = glossary.render(page("2a"), r, sec)                     # no marker for 99, and none needed
    assert "tc" not in out and glossary.section_rows("99", sec["99"], r) == []
    assert [sorted(ex) for _, ex in glossary.examples(out, r, sec)] == [sorted(["0k5", "散勾五"])]


def test_the_shipped_section_titles_are_on_the_page_unless_hidden():
    secs, groups = glossary.load_sections(), glossary.load_groups()
    text = config.SITE_INDEX.read_text(encoding="utf-8")
    for grp in groups:
        shown = not grp.get("hidden") and any(not glossary.is_hidden(secs[sid]) for sid in grp["sections"])
        assert (f'<h4 id="glossary-{grp["id"]}">' in text) == shown, grp["id"]
    for sid, sec in secs.items():
        if glossary.is_hidden(sec):
            assert f'<label id="glossary-{sid}">' not in text, sid


def test_a_word_row_shows_its_meaning_and_its_glyphs_count_as_shown():
    r = rows("md_shao,,,shao,,少,,shǎo", "md_xi,,,xi,,息,,xī")
    sec = {"3e": vertical("3e", w("少息", "md_shao", "md_xi", meaning="a short rest"))}
    out = glossary.render(page("3e"), r, sec)
    assert '<td class="ascii">:shaoxi</td>' in out and '<td class="meaning">a short rest</td>' in out
    assert glossary.missing(r, sec) == []                             # 少 and 息 are shown in the word


def test_write_and_the_command_leave_out_the_colon_the_pages_font_adds(tmp_path, monkeypatch):
    """A release's font may set 少 vertically by itself: the page then writes 少息 without its colon,
    whether the candidate (write()) or `python3 -m jzpbuild.glossary` writes it, as render(page) checks."""
    csv_ = tmp_path / "components.csv"
    csv_.write_text(",".join(FIELDS) + "\nmd_shao,,,shao,,少,,shǎo\nmd_xi,,,xi,,息,,xī\n", encoding="utf-8")
    secs = tmp_path / "glossary.json"
    secs.write_text(json.dumps({"groups": [{"id": "other", "title": "Other", "sections": ["3e"]}],
                                "sections": {"3e": vertical("3e", w("少息", "md_shao", "md_xi"))}}), encoding="utf-8")
    index = tmp_path / "index.html"
    asked = []
    monkeypatch.setattr(glossary, "site_vertical_only", lambda font=None, rows=None: asked.append(font) or frozenset({"md_shao"}))
    index.write_text(page("3e"), encoding="utf-8")
    assert glossary.write(index, csv_, secs) and '<td class="ascii">shaoxi</td>' in index.read_text(encoding="utf-8")
    assert asked == [tmp_path / "JianZiPu.ttf"]                     # the font beside the page
    monkeypatch.setattr(config, "SITE_INDEX", index)
    monkeypatch.setattr(config, "SITE_VNEXT", tmp_path / "vnext.html")   # none: main() must not touch the real one
    monkeypatch.setattr(config, "COMPONENTS_CSV", csv_)
    monkeypatch.setattr(config, "GLOSSARY_SECTIONS", secs)
    index.write_text(page("3e"), encoding="utf-8")
    assert glossary.main(["--check"]) == 1 and glossary.main([]) == 0
    assert '<td class="ascii">shaoxi</td>' in index.read_text(encoding="utf-8") and glossary.main(["--check"]) == 0
    monkeypatch.setattr(glossary, "site_vertical_only", lambda font=None, rows=None: frozenset())   # an older font
    assert glossary.write(index, csv_, secs) and '<td class="ascii">:shaoxi</td>' in index.read_text(encoding="utf-8")


def test_the_shipped_glossary_has_its_words():
    secs = glossary.load_sections()
    words = [e for sid, sec in secs.items() for e in glossary.entries(sid, sec) if e.word]
    rows_ = glossary.load_rows()
    assert words and all(e.glyphs and not glossary.lacking(e, rows_) for e in words)
    assert not (config.INPUTS_DIR / "words.csv").exists()


# ---------------------------------------------------------------- section titles, subtitles and descriptions

def test_descriptions_are_a_little_markdown_and_nothing_else():
    md = glossary.markdown
    assert md("Preface with `:`. **Best** use *Chinese*.") == "<p>Preface with <text>:</text>. <strong>Best</strong> use <em>Chinese</em>.</p>"
    assert md("<u>Vertical only</u>\n<small>see [this](#glossary-left)</small>") == \
        '<p><u>Vertical only</u><br /><small>see <a href="#glossary-left">this</a></small></p>'
    assert md("one\n\n- a\n- `s9k3`") == "<p>one</p>\n<ul><li>a</li><li><text>s9k3</text></li></ul>"
    assert md("ex: <jzp>Cs9,3|05</jzp>") == "<p>ex: <jzp>Cs9,3|05</jzp></p>"
    # anything else is text: a tag with attributes, a script, a javascript: link
    bad = md('<img src=x onerror=alert(1)> <script>x</script> <u onclick="x">u</u> [x](javascript:alert(1))')
    assert "<img" not in bad and "<script" not in bad and "<u " not in bad and 'href="javascript' not in bad
    assert md("  ") == ""


def test_the_page_is_generated_from_titles_subtitles_and_descriptions():
    r = rows("lg_gou,,,k,,勾,,gōu", "md_qi,,,qi,,起,,qǐ", "md_x,,,zz,,,,")
    sec = {"2a": {**usage("2a", g("lg_gou"), template=("0{}5", "散{}五")), "title": "2a: Basic", "description": "Pluck **inward**."},
           "3b": {**vertical("3b", g("md_qi")), "title": "4: Other"},
           "99": {"title": "99: Hidden", "kind": "hidden", "rows": [g("md_x")]}}
    groups = [{"id": "right", "title": "2: Right Hand", "nav": "Right hand", "description": "Use `0` for open strings.", "sections": ["2a"]},
              {"id": "other", "title": "4: Other", "sections": ["3b"]}, {"id": "hidden", "title": "Hidden", "sections": ["99"]}]
    page_ = ('<nav>\n<!-- glossary nav -->\n<!-- /glossary nav -->\n</nav>\n<p>hand</p>\n'
             '<!-- glossary all: generated -->\n<!-- /glossary all -->\n<p>after</p>')
    out = glossary.render(page_, r, sec, groups)
    assert '<a class="sub" href="#glossary-right">Right hand</a>' in out and '#glossary-other">4: Other</a>' in out
    assert "#glossary-hidden" not in out                                    # only hidden subtitles: not on the page
    assert '<h4 id="glossary-right">2: Right Hand</h4>' in out and '<p>Use <text>0</text> for open strings.</p>' in out
    assert '<label id="glossary-2a">2a: Basic</label>' in out and '<div class="glossary-subdesc">' in out
    assert '<label id="glossary-3b">' not in out                            # the same title as its section title: once
    assert out.index("<h4 id=\"glossary-right\"") < out.index("2a: Basic") < out.index("<h4 id=\"glossary-other\"") < out.index("<p>after</p>")
    assert '<tr id="2" data-g=' in out and "zz" not in out                          # one count down the page; hidden left out
    assert glossary.render(out, r, sec, groups) == out
    assert glossary.strip_generated(out) == glossary.strip_generated(page_)
    # the descriptions' examples are typed like the page's
    assert ["0"] not in [e for _, e in glossary.examples(out, r, sec, groups=groups)]
    assert glossary.missing_layout(sec, groups) == []
    assert any("isn't under a section title" in p for p in glossary.missing_layout(sec, groups[:1]))
    assert any("isn't a section" in p for p in glossary.missing_layout(sec, groups + [{"id": "x", "title": "X", "sections": ["9z"]}]))


def test_the_builders_titles_and_subtitles_are_checked():
    secs = {"2a": {**usage("2a", g("lg_gou")), "title": "2a: Basic"}, "2b": vertical("2b")}
    lay = {"groups": [{"id": "right", "title": " 2: Right ", "description": "x", "sections": ["2a", "2c"]}],
           "sections": {"2a": {"title": "2a: Basic", "kind": "usage", "usage": ["0{}5", "散{}五"]},
                        "2c": {"title": "2c: New", "kind": "vertical", "description": "*new*", "evil": 1}}}
    out, groups = glossary.with_layout(secs, lay)
    assert list(out) == ["2a", "2c"] and out["2a"]["rows"] == [g("lg_gou")] and out["2c"] == {
        "title": "2c: New", "description": "*new*", "rows": []}
    assert groups == [{"id": "right", "title": "2: Right", "description": "x", "sections": ["2a", "2c"]}]
    # a subtitle with rows can't be dropped; one without can (2b had none)
    with pytest.raises(ValueError, match="still has 1 row"):
        glossary.with_layout(secs, {**lay, "groups": [{"id": "r", "title": "R", "sections": ["2c"]}],
                                    "sections": {"2c": lay["sections"]["2c"]}})
    out, _ = glossary.with_layout(secs, lay, {"2c": [g("md_x")]})               # rows for a new subtitle
    assert out["2c"]["rows"] == [g("md_x")]
    # a subtitle the Builder dropped with its rows (its rows left out too): gone, whatever the file had
    out, _ = glossary.with_layout(secs, {**lay, "groups": [{"id": "r", "title": "R", "sections": ["2c"]}],
                                         "sections": {"2c": lay["sections"]["2c"]}}, {"2c": [g("lg_gou")]})
    assert list(out) == ["2c"] and out["2c"]["rows"] == [g("lg_gou")]
    for bad in ({"groups": [], "sections": {"bad id": {"title": "x"}}}, {"groups": [{"id": "a", "title": "", "sections": []}], "sections": {}},
                {"groups": [{"id": "a", "title": "A", "sections": ["2z"]}], "sections": {}}, {"groups": "x", "sections": {}},
                {"groups": [], "sections": {"2a": {"title": "t", "usage": "s9{}k3"}}},
                {"groups": [{"id": "a", "title": "A", "sections": ["2a"]}, {"id": "b", "title": "B", "sections": ["2a"]}],
                 "sections": {"2a": {"title": "t"}}}):
        with pytest.raises(ValueError):
            glossary.with_layout({}, bad)


def test_the_shipped_glossary_has_its_section_titles():
    groups = glossary.load_groups()
    ids = [g["id"] for g in groups]
    assert ids and len(set(ids)) == len(ids)
    assert glossary.missing_layout(glossary.load_sections(), groups) == []
    text = config.SITE_INDEX.read_text(encoding="utf-8")
    assert "<!-- glossary all" in text and "<!-- glossary nav" in text and "<!-- glossary 1a" not in text


def test_visibility_is_its_own_switch_on_subtitles_and_section_titles():
    r = rows("lg_gou,,,k,,勾,,gōu", "md_qi,,,qi,,起,,qǐ", "md_x,,,zz,,,,")
    sec = {"2a": usage("2a", g("lg_gou"), template=("0{}5", "散{}五")), "3b": {**vertical("3b", g("md_qi")), "hidden": True},
           "3c": vertical("3c", g("md_x"))}
    groups = [{"id": "right", "title": "2: Right", "sections": ["2a", "3b"]}, {"id": "other", "title": "3: Other", "hidden": True, "sections": ["3c"]}]
    page_ = "<!-- glossary nav -->\n<!-- /glossary nav -->\n<!-- glossary all -->\n<!-- /glossary all -->"
    out = glossary.render(page_, r, sec, groups)
    assert "0<r>k</r>5" in out and ":qi" not in out and "zz" not in out          # a hidden subtitle, a hidden section title
    assert "#glossary-other" not in out and "#glossary-right" in out
    assert glossary.missing(r, sec) == [] and glossary.missing_layout(sec, groups) == []   # left out on purpose
    # the Builder's switch: the old kind 'hidden' reads as vertical and off
    out_secs, out_groups = glossary.with_layout({}, {"groups": [{"id": "x", "title": "X", "hidden": True, "sections": ["9"]}],
                                                     "sections": {"9": {"title": "9", "kind": "hidden"}}})
    assert out_secs["9"] == {"title": "9", "hidden": True, "rows": []} and out_groups[0]["hidden"] is True


def test_rows_can_sit_straight_under_a_section_title():
    r = rows("lg_gou,,,k,,勾,,gōu", "md_qi,,,qi,,起,,qǐ")
    sec = {"x": {**vertical("x", g("md_qi")), "title": ""}, "1a": {**usage("1a", g("lg_gou"), template=("0{}5", "散{}五")), "title": "1a: Sub"}}
    groups = [{"id": "one", "title": "1: Title", "sections": ["x", "1a"]}]
    out = glossary.render("<!-- glossary all -->\n<!-- /glossary all -->", r, sec, groups)
    assert out.index('<h4 id="glossary-one">') < out.index(":qi") < out.index('<label id="glossary-1a">')
    assert '<label id="glossary-x">' not in out and glossary.missing(r, sec) == []
    assert glossary.with_layout({}, {"groups": [{"id": "one", "title": "1", "sections": ["x"]}], "sections": {"x": {"title": "", "kind": "vertical"}}})[0]["x"]["title"] == ""


def test_an_example_keeps_the_spelling_typed_for_the_glyph():
    r = rows("lg_banlun,,,banlun,bl,半轮,,bàn lún", "md_ming,,,s,,名,,míng", "md_9,,9,,,九,,jiǔ", "md_7,,7,,,七,,qī")
    sec = {"2c": usage("2c", {"glyph": "lg_banlun", "usage": ["s9<r>bl</r>7", "名九，{}七"]}, template=("{}", "{}")),
           "3c": vertical("3c", {"glyph": "lg_banlun", "usage": [":<r>bl</r>", ":{}"]})}
    out = glossary.render(page("2c", "3c"), r, sec)
    assert out.count("<txs>s9<r>bl</r>7</txs>") == 1 and "<txs>名九，<r>半轮</r>七</txs>" in out   # once, not once per spelling
    assert "<jzp>:bl</jzp>" in out                                  # the row on its own: nothing marked
    assert glossary.marks_glyph(["s9<r>bl</r>7", ""]) and not glossary.marks_glyph([":<r>bl</r>", ":{}"])


def test_a_glyph_the_font_sets_vertically_by_itself_needs_no_colon():
    r = rows("md_shang,,,shang,,上,,shàng", "md_san,md_san2,0,,,散,,sàn", "md_san2,,,san,,,,", "md_dai,,,dai,,带,,dài", "md_qi,,,qi,,起,,qǐ")
    sec = {"3c": vertical("3c", g("md_shang"), g("md_san"), w("带起", "md_dai", "md_qi"))}
    off = glossary.render(page("3c"), r, sec)
    assert '<td class="ascii">:shang</td>' in off and '<td class="ascii">:daiqi</td>' in off                    # an older font: every colon kept
    on = glossary.render(page("3c"), r, sec, vertical_only=frozenset({"md_shang", "md_san2", "md_qi"}))
    assert '<td class="ascii">shang</td>' in on and '<td class="zh">上<' in on and "<jzp>上</jzp>" in on
    assert '<span class="nw">:0</span><span class="sep">, </span><span class="nw">san</span>' in on            # 0 still needs its colon; san doesn't
    assert '<td class="ascii">daiqi</td>' in on                                                   # a word holding one: no colon either


def test_input_and_output_columns_in_both_kinds_of_section():
    r = rows("lg_gou,,,k,,勾,,gōu", "md_da,,,v,,大,,dà", "md_xi,,,xi,,息,,xī")
    a = glossary.render(page("2a"), r, {"2a": usage("2a", g("lg_gou"), template=("0{}5", "散{}五"))})
    assert '<th width="56%">Example</th>' in a and "Input</th>" not in a and "Usage</th>" not in a
    # the slip: what to type for it, Chinese then ASCII, then the drawing on its own
    assert '<div class="ex-out"><jzp>0<r>k</r>5</jzp></div>' in a and "<txs>散<r>勾</r>五</txs>" in a
    v = glossary.render(page("3e"), r, {"3e": vertical("3e", {"word": "大息", "glyphs": ["md_da", "md_xi"]})})
    assert "<txs>:大息</txs>" in v and "<txs>:vxi</txs>" in v and '<div class="ex-out"><jzp>:大息</jzp></div>' in v


def test_a_vertical_row_with_an_example_word_of_its_own_has_no_colon():
    r = rows("mod_chuo,,/,,,绰,綽,chuò", "md_9,,9,,,九,,jiǔ", "md_ming,,,s,,名,,míng", "lg_gou,,,k,,勾,,gōu", "md_3,,3,,,三,,sān")
    out = glossary.render(page("1d"), r, {"1d": vertical("1d", {"glyph": "mod_chuo", "usage": ["s9{}k3", "名九{}勾三"]})})
    assert '<td class="ascii">/</td>' in out and ":/" not in out and "<jzp>s9<r>/</r>k3</jzp>" in out   # spelled as in its example
    out = glossary.render(page("1d"), r, {"1d": vertical("1d", {"glyph": "mod_chuo", "usage": [":{}", ""]})})
    assert '<td class="ascii">:/</td>' in out                                                # an example on its own keeps the colon


def test_a_default_example_decides_the_table_and_older_files_kind_still_reads():
    assert glossary.default_example({"usage": ["s9{}k3", "名九{}勾三"]}) == ("s9{}k3", "名九{}勾三")
    assert glossary.default_example({}) is None and glossary.default_example({"usage": ["", " "]}) is None
    assert glossary.default_example({"kind": "usage"}) == ("{}", "{}")              # an older file's example-word section
    assert glossary.default_example({"kind": "vertical", "usage": ["{}", "{}"]}) is None
    r = rows("lg_gou,,,k,,勾,,gōu")
    lay = {"groups": [{"id": "r", "title": "R", "sections": ["2a", "2b"]}],
           "sections": {"2a": {"title": "2a", "usage": ["0{}5", "散{}五"]}, "2b": {"title": "2b", "usage": ["", ""]}}}
    out, _ = glossary.with_layout({}, lay, {"2a": [g("lg_gou")], "2b": []})
    assert out["2a"]["usage"] == ["0{}5", "散{}五"] and "usage" not in out["2b"] and "kind" not in out["2a"]   # no kind written
    assert "<jzp>0<r>k</r>5</jzp>" in glossary.render(page("2a"), r, {"2a": out["2a"]})


# ---------------------------------------------------------------- the glossary kept online (published from the Builder)

def _app_shape():
    """site/glossary.json as the Builder holds it: rows by section, and the titles (its layout)."""
    doc = glossary.load_file()
    rows_by = {sid: sec.get("rows", []) for sid, sec in doc["sections"].items()}
    layout = {"groups": doc["groups"], "sections": {sid: {k: v for k, v in sec.items() if k != "rows"} for sid, sec in doc["sections"].items()}}
    if doc.get("footer"):               # the foot of the page, with the footnotes its definitions link to
        layout["footer"] = doc["footer"]
    return rows_by, layout


def test_publish_renders_the_glossary_the_page_has():
    from jzpbuild import webserver
    rows_by, layout = _app_shape()
    # as a candidate writes the page (the files here): on main the same as the live page, and on a release
    # branch the live page's glossary is written with the released font's spellings, where this release's rows wait
    res = webserver.glossary_render({"glossary": rows_by, "layout": layout, "for": "candidate"})
    assert res["ok"] and res["font"] == config.FONT_VERSION and res["waiting"] == [] and res["problems"] == []
    page = config.SITE_INDEX.read_text(encoding="utf-8")
    assert res["html"] in page and res["nav"] in page          # the page file's tables are this glossary's
    # a row for a glyph the font hasn't got yet is held back, and said (the files here: on a release branch the
    # live page's would hold back this release's rows too)
    sid = next(iter(rows_by))
    res = webserver.glossary_render({"glossary": {**rows_by, sid: [*rows_by[sid], {"glyph": "md_not_yet", "meaning": "soon"}]},
                                     "layout": layout, "for": "candidate"})
    assert res["ok"] and res["waiting"] == [{"section": sid, "name": "md_not_yet", "glyphs": ["md_not_yet"]}]
    assert "md_not_yet" not in res["html"] and "soon" not in res["html"]
    assert webserver.glossary_render({"glossary": "nope", "layout": layout})["ok"] is False
    assert webserver.glossary_render({"glossary": rows_by, "layout": {"groups": [{"id": "x", "title": "X", "sections": ["zz"]}], "sections": {}}})["ok"] is False


def test_pull_copies_the_published_glossary_into_the_repository_copy(tmp_path, monkeypatch):
    rows_by, layout = _app_shape()
    f = tmp_path / "glossary.json"
    f.write_text(config.GLOSSARY_SECTIONS.read_text(encoding="utf-8"), encoding="utf-8")
    monkeypatch.setattr(glossary, "fetch_published", lambda url=None: {"id": 7, "rows": rows_by, "layout": layout})
    assert glossary.pull(f) is False                          # the same glossary: the file stays byte for byte
    sid = next(iter(rows_by))
    changed = {**rows_by, sid: [*rows_by[sid], {"glyph": "md_not_yet", "meaning": "soon"}]}
    monkeypatch.setattr(glossary, "fetch_published", lambda url=None: {"id": 8, "rows": changed, "layout": layout})
    assert glossary.pull(f) is True
    doc = json.loads(f.read_text(encoding="utf-8"))
    assert doc["sections"][sid]["rows"][-1] == {"glyph": "md_not_yet", "meaning": "soon"} and doc["about"]
    monkeypatch.setattr(glossary, "fetch_published", lambda url=None: None)   # nothing published yet
    assert glossary.pull(f) is None
    assert glossary.supabase_url("window.FEEDBACK_URL = 'https://abc123.supabase.co/functions/v1/feedback';") == "https://abc123.supabase.co"


def test_on_a_release_branch_the_live_glossary_is_written_with_the_released_spellings(monkeypatch):
    from jzpbuild import webserver
    rows_by, layout = _app_shape()
    released = {n: r for n, r in glossary.load_rows().items() if n != "lg_gou"}       # main's font has no 勾 yet
    monkeypatch.setattr(webserver, "_released_files", lambda: (released, "3.200", None))
    live = webserver.glossary_render({"glossary": rows_by, "layout": layout})
    assert live["ok"] and live["font"] == "3.200" and live["new"] == []
    assert any(w["glyphs"] == ["lg_gou"] for w in live["waiting"])                    # its rows wait for the release
    assert 'data-g="lg_gou"' not in live["html"]
    cand = webserver.glossary_render({"glossary": rows_by, "layout": layout, "for": "candidate"})
    assert cand["ok"] and cand["font"] == config.FONT_VERSION and cand["waiting"] == []
    assert 'data-g="lg_gou"' in cand["html"]                                          # the candidate's page has them


def test_next_and_release_branches_take_the_released_files_and_the_others_their_own(monkeypatch):
    # Publish from the local Builder on Next wrote Next's glyphs on the live page as if they were released
    from jzpbuild import release, webserver
    monkeypatch.setattr(webserver.SETTINGS, "hosted", False)
    shown = {"origin/main:builder/inputs/components.csv": "glyph_name,latin,simplified\nlg_gou,k,勾\n", "origin/main:builder/VERSION": "3.200\n"}
    monkeypatch.setattr(release, "git", lambda *a, **kw: shown[a[1]])
    for branch, live in (("next", True), ("release/3.300", True), ("main", False), ("claude/next-page", False)):
        monkeypatch.setattr(release, "current_branch", lambda *a, b=branch: b)
        got = webserver._released_files()
        assert bool(got) == live, branch
        if got:
            assert set(got[0]) == {"lg_gou"} and got[1] == "3.200"
            if got[2]:
                got[2].unlink()


def test_on_a_release_branch_publish_is_told_what_the_released_font_has(monkeypatch, tmp_path):
    from fontTools.fontBuilder import FontBuilder
    from fontTools.ttLib.tables._g_l_y_f import Glyph
    from jzpbuild import webserver
    monkeypatch.setattr(webserver, "_released_files", lambda: None)                  # main: the files here are it
    assert webserver.released_payload() == {"ok": True, "release": False}
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder([".notdef", "md_ming"])
    fb.setupGlyf({".notdef": Glyph(), "md_ming": Glyph()})
    fb.setupHorizontalMetrics({".notdef": (500, 0), "md_ming": (500, 0)})
    fb.setupHorizontalHeader()
    fb.setupPost()
    font = tmp_path / "released.ttf"
    fb.save(str(font))
    released = {"md_ming": {"glyph_name": "md_ming", "latin": "s"}}
    monkeypatch.setattr(webserver, "_released_files", lambda: (released, "3.301", font))
    res = webserver.released_payload()
    assert res == {"ok": True, "release": True, "version": "3.301", "rows": [released["md_ming"]], "glyphs": [".notdef", "md_ming"]}
    assert not font.exists()                                                          # its temporary copy, removed


def test_a_row_that_cant_be_kept_is_named_with_its_subtitle():
    from jzpbuild import webserver
    rows_by, layout = _app_shape()
    sid = next(iter(rows_by))
    title = layout["sections"][sid]["title"]
    bad = {**rows_by, sid: [rows_by[sid][0], {**rows_by[sid][1], "meaning": "x" * 2100}]}
    res = webserver.glossary_render({"glossary": bad, "layout": layout})
    name = rows_by[sid][1].get("word") or rows_by[sid][1]["glyph"]
    assert res["ok"] is False
    assert res["error"] == (f"In {title} ({sid}), row 2, {name}: its definition is 2100 characters, and the most is 2000: "
                            "shorten it. Fix it in Glyphs > Glossary.")


def _rewrite(font, table, text: str, to: int) -> str:
    """The page's converter (site/index.html rewrite()), in Python: shape, then each cluster's glyphs in script `to`."""
    import uharfbuzz as hb
    to_ascii, to_zh = {"，": ",", "｜": "|", "：": ":"}, {",": "，", "|": "｜"}
    marks = to_ascii if to == 0 else to_zh
    out_lines = []
    for line in text.split("\n"):
        buf = hb.Buffer()
        buf.add_str(line)
        buf.guess_segment_properties()
        hb.shape(font, buf, {"liga": True})
        # uharfbuzz's clusters count characters; the page's (harfbuzzjs) count UTF-16 units: both index the text
        data = line
        infos = buf.glyph_infos
        starts = sorted({g.cluster for g in infos})
        out = ""
        for k, c in enumerate(starts):
            src = data[c:starts[k + 1] if k + 1 < len(starts) else len(data)]
            spelled = []
            for g in infos:
                if g.cluster != c:
                    continue
                sp = table.get(font.glyph_to_string(g.codepoint))
                if sp:
                    spelled.append(sp[3] if to > 0 and len(sp) > 3 and (not out or out[-1].isspace()) else sp[to])
            spelled = [x for x in spelled if x]
            out += ("".join(spelled) + "".join(marks.get(ch, ch) for ch in src if ch in to_ascii or ch in to_zh)) if spelled \
                else "".join(marks.get(ch, ch) for ch in src)
        out_lines.append(out)
    return "\n".join(out_lines)


def test_the_page_converter_writes_text_in_each_script_and_back():
    hb = pytest.importorskip("uharfbuzz")
    font = hb.Font(hb.Face(hb.Blob.from_file_path(str(config.SITE_FONT))))
    rows = glossary.load_rows()
    table = glossary.spelling_table(rows)
    assert table["md_7.5"] == ["7.5", "七半", "七半", "七徽半"] and table["md_10.2"][1] == "十徽二"
    assert table["md_san2"][1] == "散"                                   # a vertical form takes its partner's Chinese

    def glyphs(text):
        buf = hb.Buffer()
        buf.add_str(text)
        buf.guess_segment_properties()
        hb.shape(font, buf, {"liga": True})
        # (a word typed in Latin gets a zero-width mark in front, one in Chinese none: the same glyphs otherwise)
        return [font.glyph_to_string(g.codepoint) for g in buf.glyph_infos
                if font.glyph_to_string(g.codepoint) not in ("blank_colon", features.WORD_MARK)]

    page = config.SITE_INDEX.read_text(encoding="utf-8")
    examples = re.findall(r"fillIn\(this, \"([^\"]+)\"\)", page)
    assert len(examples) >= 2
    for text in examples + [":shang 7.5", "十徽二 名十半"]:
        want = glyphs(text)
        for to in (0, 1, 2):
            got = _rewrite(font, table, text, to)
            assert glyphs(got) == want, (text, to, got)
    # the table is on the page, as the page's converter reads it
    assert 'id="jzp-spellings">' + json.dumps(table, ensure_ascii=False, separators=(",", ":")) in page


def test_a_custom_row_shows_its_cells_as_written_and_stands_for_its_glyphs():
    r = rows("lg_gou,,,k,,勾,,gōu", "md_qian,,,qian,Q,牵,,qiān", "md_qian_t,,,,,,牽,qiān")
    custom = {"word": "牵", "glyphs": ["md_qian", "md_qian_t"], "meaning": "pull",
              "custom": {"zh": "牵 · 牽", "ascii": "qian, Q", "pinyin": "qiān",
                         "input": ["<r>牵</r>勾", "<r>牽</r>勾", "<r>qian</r>k (both)"], "output": ["qiank", "牽勾"]}}
    sec = {"2a": usage("2a", g("lg_gou"), custom, template=("0{}5", "散{}五"))}
    assert glossary.clean_row(custom)["custom"]["input"][2] == "<r>qian</r>k (both)"
    out = glossary.render(page("2a"), r, sec)
    # its 中文's · drawn as a generated row's: the faint dot, each side kept on one line
    assert ('<td class="zh"><span class="nw">牵</span><span class="sep"> · </span><span class="nw">牽</span><span class="py">qiān</span></td>' in out
            and '<td class="ascii"><span class="nw">qian</span><span class="sep">, </span><span class="nw">Q</span></td>' in out)
    assert "<txs><r>qian</r>k (both)</txs>" in out                       # its Input as written, red kept
    assert "<jzp>qiank</jzp><br><jzp>牽勾</jzp>" in out                     # its Output, independent of the Input
    assert 'data-g="md_qian md_qian_t"' in out
    assert glossary.missing(r, sec) == []                                 # both glyphs have their row; one glyph alone is fine too
    assert glossary.missing(r, {"2a": usage("2a", g("lg_gou"), {**custom, "glyphs": ["md_qian"]}, g("md_qian_t"))}) == []
    # the check types its Output lines, not its Input (which may say anything)
    ex = [x for where, x in glossary.examples("", r, sec) if where == "glossary 2a"]
    assert ["qiank"] in ex and ["牽勾"] in ex and not any("(both)" in " ".join(x) for x in ex)
    # it waits while the font lacks a glyph it stands for
    assert glossary.waiting(rows("lg_gou,,,k,,勾,,gōu", "md_qian,,,qian,Q,牵,,qiān"), sec) == [{"section": "2a", "name": "牵", "glyphs": ["md_qian_t"]}]
    with pytest.raises(ValueError, match="up to 6 lines"):
        glossary.clean_row({**custom, "custom": {"input": ["x"] * 7}})


def test_a_field_with_several_spellings_shows_them_all_and_writes_with_the_first():
    r = rows("lg_gou,,,k,gou ggou,勾,鉤 勾甲,gōu", "md_7,,7,,,七,,qī")
    assert glossary.spellings(r["lg_gou"]) == ["k", "gou", "ggou"]
    assert glossary.chinese(r["lg_gou"]) == ["勾", "鉤", "勾甲"]
    out = glossary.render(page("2a"), r, {"2a": usage("2a", g("lg_gou"), template=("{}7", "{}七"))})
    assert '<td class="ascii"><span class="nw">k</span><span class="sep">, </span><span class="nw">gou</span><span class="sep">, </span><span class="nw">ggou</span></td>' in out
    assert ('<span class="nw">勾</span><span class="sep"> · </span><span class="nw">鉤</span><span class="sep"> · </span>'
            '<span class="nw">勾甲</span>') in out
    assert "<txs><r>勾甲</r>七</txs>" in out and "<txs><r>ggou</r>7</txs>" in out      # an example for each
    assert glossary.spelling_table(r)["lg_gou"] == ["k", "勾", "鉤"]      # the converter writes each field's first


def test_a_custom_row_may_stand_for_no_glyph():
    """A term that isn't a glyph of its own (虚, said of the notes after it), beside rows for its words."""
    r = rows("lg_gou,,,k,,勾,,gōu")
    xu = {"word": "虚", "glyphs": [], "meaning": "empty: the left hand only",
          "custom": {"zh": "虚 · 虛", "ascii": "xu", "pinyin": "xū", "input": ["虚"], "output": []}}
    assert glossary.clean_row(xu)["glyphs"] == []
    with pytest.raises(ValueError):
        glossary.clean_row({"word": "虚", "glyphs": []})           # an ordinary word still needs its glyphs
    sec = {"2a": vertical("2a", xu, g("lg_gou"))}
    out = glossary.render(page("2a"), r, sec)
    assert '<td class="ascii">xu</td>' in out and "empty: the left hand only" in out
    assert glossary.missing(r, sec) == [] and glossary.waiting(r, sec) == []


def test_a_custom_rows_output_keeps_its_red_marks():
    r = rows("lg_gou,,,k,,勾,,gōu", "md_7,,7,,,七,,qī")
    row = {"word": "勾", "glyphs": ["lg_gou"], "custom": {"zh": "勾", "input": ["<r>勾</r>七"], "output": ["s9<r>k</r>7"]}}
    out = glossary.render(page("2a"), r, {"2a": vertical("2a", row)})
    assert "<jzp>s9<r>k</r>7</jzp>" in out                      # drawn red on the page, as an example's glyph is
    assert ["s9k7"] in [x for _, x in glossary.examples("", r, {"2a": vertical("2a", row)})]   # the check types it plain


# ---------------------------------------------------------------- footnotes: [^1] in the text, [^1]: … at the foot of the page

FOOT = ("Sources, used with permission.\n\n[^1]: Smith, *Guqin Notation* (2001), p. 12. [The book](https://example.com/b)\n"
        "[^lee]: Lee, a second\n  line of it.\n[^1]: the same label again")


def test_the_footer_holds_numbered_footnotes_and_other_text():
    rest, notes = glossary.footnotes(FOOT)
    assert notes == [("1", "Smith, *Guqin Notation* (2001), p. 12. [The book](https://example.com/b)"), ("lee", "Lee, a second line of it.")]
    assert "Sources, used with permission." in rest and "[^1]: the same label again" in rest   # a label twice shows as typed
    assert glossary.notes_of(FOOT) == {"1": 1, "lee": 2}
    html = glossary.footer_html(FOOT)
    assert '<li id="fn-1">Smith, <em>Guqin Notation</em> (2001), p. 12. <a href="https://example.com/b">The book</a></li>' in html
    assert '<li id="fn-lee">Lee, a second line of it.</li>' in html and "<p>Sources, used with permission.</p>" in html
    assert glossary.footer_html("") == "" and glossary.footer_html("  \n ") == ""
    assert "<h3" not in html                                    # no heading of its own


def test_the_foot_of_the_page_is_written_as_given_headings_and_all():
    f = ("# Thank you\n\nTo Smith and Lee, for their *definitions*.\n\n## Footnotes\n\n[^1]: Smith, p. 12\n\n"
         "[^lee]: Lee, a\n  second line\n\nMore text.\n[^3]: three")
    html = glossary.footer_html(f)
    order = ['<h3 id="foot-thank-you">Thank you</h3>', "<p>To Smith and Lee, for their <em>definitions</em>.</p>", '<h4 id="foot-footnotes">Footnotes</h4>',
             '<ol class="footnotes">', '<li id="fn-1">Smith, p. 12</li>', '<li id="fn-lee">Lee, a second line</li>',
             "<p>More text.</p>", '<ol class="footnotes" start="3">', '<li id="fn-3">three</li>']
    assert [html.index(x) for x in order] == sorted(html.index(x) for x in order)
    assert glossary.notes_of(f) == {"1": 1, "lee": 2, "3": 3}
    assert glossary.markdown("# Big\ntext\n### Small ###") == "<h3>Big</h3>\n<p>text</p>\n<h5>Small</h5>"


def test_the_foot_of_the_pages_headings_are_in_the_contents():
    f = "# Thank you *all* [^1]\n\nText.\n\n## Footnotes\n\n[^1]: Smith\n\n## Footnotes\n### Not in the contents"
    assert glossary.footer_headings(f) == [(1, "foot-thank-you-all", "Thank you all"), (2, "foot-footnotes", "Footnotes"),
                                           (2, "foot-footnotes-2", "Footnotes"), (3, "foot-not-in-the-contents", "Not in the contents")]
    groups = [{"id": "right", "title": "2: Right", "nav": "Right hand", "sections": ["2a"]}]
    sec = {"2a": usage("2a", g("lg_gou", ""), template=("0{}5", "散{}五"))}
    nav = glossary.nav_html(sec, groups, f).split("\n")
    assert [l.strip() for l in nav] == ['<a class="sub" href="#glossary-right">Right hand</a>', '<a href="#foot-thank-you-all">Thank you all</a>',
                                        '<a class="sub" href="#foot-footnotes">Footnotes</a>', '<a class="sub" href="#foot-footnotes-2">Footnotes</a>']
    html = glossary.footer_html(f)
    assert '<h4 id="foot-footnotes-2">Footnotes</h4>' in html and '<h5 id="foot-not-in-the-contents">' in html
    out = glossary.fragment(rows("lg_gou,,,k,,勾,,gōu"), sec, groups, footer=f)
    assert '<a href="#foot-thank-you-all">' in out["nav"] and 'id="foot-thank-you-all"' in out["footer"]


def test_text_points_to_a_footnote_and_one_that_isnt_there_stays_as_typed():
    r = rows("lg_gou,,,k,,勾,,gōu")
    sec = {"2a": {**usage("2a", g("lg_gou", "Pull inwards[^1], *gently* [^9]"), template=("0{}5", "散{}五")), "description": "After Lee[^lee]."}}
    groups = [{"id": "right", "title": "2: Right", "description": "See [^1].", "sections": ["2a"]}]
    page_ = "<!-- glossary all -->\n<!-- /glossary all -->\n<p>x</p>\n<!-- glossary footer --><!-- /glossary footer -->"
    out = glossary.render(page_, r, sec, groups, footer=FOOT)
    assert 'Pull inwards<sup class="fnref"><a href="#fn-1">1</a></sup>, <em>gently</em> [^9]' in out   # a definition is Markdown too
    assert 'After Lee<sup class="fnref"><a href="#fn-lee">2</a></sup>.' in out and 'See <sup class="fnref"><a href="#fn-1">1</a></sup>' in out
    assert out.index("<p>x</p>") < out.index('<section class="glossary-notes" id="footnotes"') < out.index("<!-- /glossary footer -->")
    assert glossary.missing_notes(sec, groups, FOOT) == [
        "2a: 2A, lg_gou points to the footnote [^9], which the glossary's footnotes don't have: add a line [^9]: … to the foot of the page in Glyphs > Glossary."]
    # no footer: the markers stay empty, every [^1] as typed
    bare = glossary.render(page_, r, sec, groups)
    assert "<!-- glossary footer --><!-- /glossary footer -->" in bare and "fnref" not in bare and "Pull inwards[^1]" in bare
    assert glossary.strip_generated(out) == glossary.strip_generated(bare)


def test_the_footer_is_published_saved_and_pulled_with_the_glossary(tmp_path, monkeypatch):
    from jzpbuild import webserver
    rows_by, layout = _app_shape()
    # the shipped glossary's own footnotes (its definitions link to them) and one more
    bare = {k: v for k, v in layout.items() if k != "footer"}
    foot = (layout["footer"] + "\n" if layout.get("footer") else "") + "[^zz9]: A source"
    notes = lambda res: [p for p in res["problems"] if "footnote" in p]
    res = webserver.glossary_render({"glossary": rows_by, "layout": {**bare, "footer": foot}})
    assert res["ok"] and '<li id="fn-zz9">A source</li>' in res["footer"] and notes(res) == []
    assert webserver.glossary_render({"glossary": rows_by, "layout": bare})["footer"] == ""
    sid = next(iter(rows_by))
    bad = {**rows_by, sid: [{**rows_by[sid][0], "meaning": "x[^zz8]"}, *rows_by[sid][1:]]}
    assert any("[^zz8]" in p for p in webserver.glossary_render({"glossary": bad, "layout": layout})["problems"])
    # pull: the published footer goes into the repository's copy, and one taken away goes from it
    f = tmp_path / "glossary.json"
    f.write_text(config.GLOSSARY_SECTIONS.read_text(encoding="utf-8"), encoding="utf-8")
    monkeypatch.setattr(glossary, "fetch_published", lambda url=None: {"id": 9, "rows": rows_by, "layout": {**bare, "footer": "[^zz9]: A source"}})
    assert glossary.pull(f) is True and glossary.load_footer(f) == "[^zz9]: A source"
    monkeypatch.setattr(glossary, "fetch_published", lambda url=None: {"id": 10, "rows": rows_by, "layout": bare})
    assert glossary.pull(f) is True and glossary.load_footer(f) == ""
    # the local Builder's Save writes it into site/glossary.json
    monkeypatch.setattr(config, "GLOSSARY_SECTIONS", f)
    assert webserver.write_glossary(rows_by, None, {**layout, "footer": "[^a]: Saved"})["ok"]
    assert glossary.load_footer(f) == "[^a]: Saved" and webserver.glossary_footer() == "[^a]: Saved"
    assert list(json.loads(f.read_text(encoding="utf-8")))[-1] == "sections"
    webserver.write_glossary(rows_by, None, {**layout, "footer": ""})
    assert "footer" not in json.loads(f.read_text(encoding="utf-8"))


def test_double_braces_draw_a_spelling_in_the_font_and_single_ones_stay():
    assert glossary.meaning_html("A {{u}} movement, {x}") == "A <jzp>u</jzp> movement, {x}"
    assert glossary.markdown("Type {{s9k3}}, not `{{s9k3}}`") == "<p>Type <jzp>s9k3</jzp>, not <text>{{s9k3}}</text></p>"
    assert glossary.markdown("{{}} and {{a\nb}}") == "<p>{{}} and {{a<br />b}}</p>"


def test_a_definition_can_be_long_the_page_folds_it():
    assert glossary.clean_row({"glyph": "lg_gou", "meaning": "word " * 300})["meaning"] == ("word " * 300).strip()
    assert "def-" not in glossary.meaning_html("word " * 300)      # the page's script folds it, not the HTML


def test_a_cells_long_spellings_lead_with_the_first_ones_and_fold_the_rest():
    r = rows("lg_gou,,,qiabolasansheng,qbl3s qpl3s,掐拨剌三声 掐泼剌三声,掐撥剌三聲 掐潑剌三聲,qiā")
    out = glossary.render("<!-- glossary 2a -->\n<!-- /glossary 2a -->", r, {"2a": usage("2a", g("lg_gou"), template=("0{}5", "散{}五"))})
    zh = re.search(r'<td class="zh stack">(.*?)</td>', out).group(1)          # long: stacked a line each
    assert zh.startswith('<span class="nw">掐拨剌三声</span><span class="sep"> · </span><span class="nw">掐撥剌三聲</span>'
                         '<span class="sep rest"> · </span><span class="nw rest">掐泼剌三声</span>')       # simplified, traditional, then the rest
    asc = re.search(r'<td class="ascii">(.*?)</td>', out).group(1)
    assert asc == ('<span class="nw">qiabolasansheng</span><span class="sep rest">, </span><span class="nw rest">qbl3s</span>'
                   '<span class="sep rest">, </span><span class="nw rest">qpl3s</span>')
    short = glossary.render("<!-- glossary 2a -->\n<!-- /glossary 2a -->", rows("lg_gou,,,k,gou ggou,勾 勾甲,鉤,gōu"),
                            {"2a": usage("2a", g("lg_gou"), template=("0{}5", "散{}五"))})
    assert "rest" not in short                                        # short enough: all shown
    assert '<td class="zh"><span class="nw">勾</span>' in short      # 勾 · 鉤 · 勾甲: 4 characters, on one line
