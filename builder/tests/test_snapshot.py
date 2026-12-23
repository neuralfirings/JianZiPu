"""A version's own page (jzpbuild/snapshot.py): the font page frozen at jianzipufont.com/v<version>.

Run:  cd builder && python3 -m pytest tests/test_snapshot.py
"""

import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from jzpbuild import snapshot  # noqa: E402
from jzpbuild.snapshot import SnapshotError  # noqa: E402

PAGE = """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="robots" content="noindex">
  <title>JianZiPu Font: next release preview</title>
  <link rel="icon" href="./vnext-favicon.ico" sizes="any">
  <link rel="apple-touch-icon" sizes="180x180" href="./vnext-apple-touch-icon.png">
  <style>@font-face { font-family: 'JianZiPu'; src: url('./JianZiPu-vnext.ttf'); }</style>
  <script>window.EO_FORM_ID = 'dc6d7afe';</script>
  <script>window.FEEDBACK_URL = 'https://abc.supabase.co/functions/v1/feedback';
    window.TURNSTILE_SITEKEY = '0x4AAA';</script>
</head>
<body>
  <h1>JianZiPu Font <span class="vnext-badge">vNext</span></h1>
  <p class="vnext-note" id="vnext-note">A preview of the next release. <a href="./">The page for the released font</a></p>
  <nav><!-- glossary nav: contents --><a href="#glossary-1a">old</a><!-- /glossary nav --></nav>
  <!-- glossary all: generated --><table><tr id="1"></tr></table><!-- /glossary all -->
  <!-- glossary footer: footnotes --><!-- /glossary footer -->
  <script>fetch(new URL('./JianZiPu-vnext.ttf', location.href));</script>
</body>
</html>
"""

PUBLISHED = {"font": "3.301", "html": '<table><tr id="r85k5b"></tr></table>', "nav": '<a href="#glossary-1a">Left Hand</a>', "footer": "<ol><li>a note</li></ol>"}


def test_a_frozen_page_talks_to_nothing_and_says_which_version_it_is():
    out = snapshot.freeze(PAGE, "3.301", "2026-11-13", "https://github.com/o/r/releases/tag/v3.301")
    assert "window.FEEDBACK_URL = ''" in out and "window.EO_FORM_ID = ''" in out and "window.TURNSTILE_SITEKEY = ''" in out
    assert "supabase" not in out and "dc6d7afe" not in out
    assert "JianZiPu-vnext.ttf" not in out and out.count("./JianZiPu.ttf") == 2
    assert "vnext-note" not in out and "vnext-badge" not in out and "<h1>JianZiPu Font</h1>" in out
    assert "<title>JianZiPu Font 3.301</title>" in out
    assert out.count('name="robots"') == 1 and '<link rel="canonical" href="https://jianzipufont.com/">' in out
    assert 'This is the page for JianZiPu 3.301, released 13 Nov 2026, as it was' in out
    assert '<a href="https://github.com/o/r/releases/tag/v3.301">Release notes</a>' in out
    assert out.index("version-page-note") > out.index("<body>")
    assert '<tr id="1">' in out                       # no published glossary given: the page file's tables


def test_a_frozen_page_has_the_font_pages_tab_icon_from_the_sites_root():
    out = snapshot.freeze(PAGE, "3.301")
    assert '<link rel="icon" href="../favicon.ico" sizes="any">' in out
    assert 'href="../apple-touch-icon.png"' in out and "vnext-" not in out
    page = PAGE.replace("./vnext-", "./")             # the font page's own links
    assert 'href="../favicon.ico"' in snapshot.freeze(page, "3.301")


def test_the_published_glossary_is_written_into_the_page():
    out = snapshot.freeze(PAGE, "3.301", published=PUBLISHED)
    assert '<tr id="r85k5b">' in out and '<tr id="1">' not in out
    assert '<a href="#glossary-1a">Left Hand</a>' in out and ">old<" not in out
    assert "<ol><li>a note</li></ol>\n<!-- /glossary footer -->" in out
    with pytest.raises(SnapshotError, match="for font 3.200, not 3.301"):
        snapshot.freeze(PAGE, "3.301", published={**PUBLISHED, "font": "3.200"})


def test_write_puts_the_page_its_font_and_its_version_in_its_folder(tmp_path):
    (tmp_path / "site").mkdir()
    (tmp_path / "site" / "index.html").write_text(PAGE)
    (tmp_path / "site" / "JianZiPu.ttf").write_bytes(b"font 3.301")
    info = {"version": "3.301", "date": "2026-11-13", "notes_url": "https://x/v3.301"}
    (tmp_path / "site" / "version.json").write_text(json.dumps(info))
    out = snapshot.write("3.301", repo=tmp_path)
    assert out == tmp_path / "site" / "v3.301"
    assert (out / "JianZiPu.ttf").read_bytes() == b"font 3.301"
    assert json.loads((out / "version.json").read_text()) == info
    assert "released 13 Nov 2026" in (out / "index.html").read_text()
    with pytest.raises(SnapshotError, match="is for version 3.301, not 3.400"):
        snapshot.write("3.400", repo=tmp_path)
    with pytest.raises(SnapshotError, match="isn't a version"):
        snapshot.write("3.4", repo=tmp_path)


def test_version_pages_are_not_the_next_release_page():
    assert snapshot.is_version_page("site/v3.301/index.html")
    assert not snapshot.is_version_page("site/vnext.html") and not snapshot.is_version_page("site/v3.301")
    assert snapshot.url("4.000") == "https://jianzipufont.com/v4.000"
