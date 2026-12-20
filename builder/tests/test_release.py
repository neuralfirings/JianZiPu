"""Font releases (jzpbuild/release.py): what a release branch may change, starting a release,
building candidates, and publishing, against a scratch git repo with a local "GitHub" (a bare repo).
The font build and the test run are stubbed; nothing leaves the machine.

Run:  cd builder && python3 -m pytest tests/test_release.py
"""

import json
import subprocess
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from jzpbuild import release, snapshot  # noqa: E402
from jzpbuild.release import ReleaseError  # noqa: E402


def sh(repo, *args):
    return subprocess.run(["git", *args], cwd=repo, check=True, capture_output=True, text=True).stdout.strip()


@pytest.fixture
def repo(tmp_path):
    origin = tmp_path / "neuralfirings" / "JianZiPu.git"
    origin.parent.mkdir()
    sh(tmp_path, "init", "--bare", "-b", "main", str(origin))
    work = tmp_path / "work"
    sh(tmp_path, "clone", str(origin), str(work))
    for k, v in (("user.name", "Test"), ("user.email", "t@example.com"), ("commit.gpgsign", "false"), ("tag.gpgsign", "false")):
        sh(work, "config", k, v)
    (work / "builder" / "inputs").mkdir(parents=True)
    (work / "builder" / "inputs" / "design.json").write_text('{"v": 1}\n')
    (work / "builder" / "VERSION").write_text("3.100\n")
    (work / "builder" / "jzpbuild").mkdir()
    (work / "builder" / "jzpbuild" / "x.py").write_text("x = 1\n")
    (work / "site").mkdir()
    (work / "site" / "JianZiPu.ttf").write_bytes(b"old font")
    (work / "CHANGELOG.md").write_text("# Changelog\n\n## [Unreleased]\n\n## [3.100] - 2026-10-19\n\n- the first\n")
    sh(work, "add", "-A")
    sh(work, "commit", "-m", "start")
    sh(work, "push", "-u", "origin", "main")
    return work


def fake_build(out, commit, log):
    out.write_bytes(f"font from {commit}".encode())


def no_tests(log):
    pass


def candidate(repo, notes="- wider hui", **kw):
    kw = {"build": fake_build, "tests": no_tests, "next_font": no_build, **kw}
    return release.candidate(notes, "3.200: Hui spacing (Mei)", repo=repo, log=lambda _: None, today="2026-10-21", **kw)


def test_scope_both_ways():
    files = ["builder/inputs/design.json", "site/JianZiPu.ttf", "app/src/x.ts", "CHANGELOG.md", "builder/VERSION"]
    assert release.scope(files, "release/3.200") == ["app/src/x.ts"]
    # CHANGELOG.md is open to both: a code change queues a line under Unreleased
    assert release.scope(files, "feat/release-management") == ["builder/inputs/design.json", "site/JianZiPu.ttf", "builder/VERSION"]
    assert release.scope(["builder/tests/JianZiPu.ttf"], "release/3.200") == []
    assert release.scope(["builder/inputsx/a"], "release/3.200") == ["builder/inputsx/a"]   # a folder, not a prefix


def test_scope_lets_a_release_regenerate_only_the_glossary():
    assert release.scope(["site/index.html"], "release/3.200") == ["site/index.html"]
    assert release.scope(["site/index.html"], "release/3.200", glossary_only=True) == []
    assert release.scope(["site/index.html"], "fix/site") == []
    # the glossary is kept online, apart from the font: the repository's copy is no font file. A candidate
    # writes it (from the published glossary), and a code branch may change it too
    assert release.scope(["site/glossary.json"], "release/3.200") == []
    assert release.scope(["site/glossary.json"], "fix/site") == []
    # the next release's page has the same tables, regenerated the same way
    assert release.scope(["site/vnext.html"], "release/3.200") == ["site/vnext.html"]
    assert release.scope(["site/index.html", "site/vnext.html"], "release/3.200", {"site/vnext.html"}) == ["site/index.html"]
    assert release.scope(["site/vnext.html"], "fix/site") == []


CSV_HEAD = "glyph_name,vert_variant,common,latin,latin_alt,simplified,traditional,pinyin\n"
PAGE = "<h3>6. Glossary</h3>\n<!-- glossary 2a -->\n<!-- /glossary 2a -->\n<p>hand-written</p>\n"


def test_a_candidate_regenerates_the_glossary_and_scope_allows_only_that(repo):
    (repo / "builder" / "inputs" / "components.csv").write_text(CSV_HEAD + "lg_gou,,,k,,勾,,gōu\n")
    sec = {"title": "2a: Basic Right Hand", "kind": "usage", "usage": ["0{}5", "散{}五"], "rows": [{"glyph": "lg_gou"}]}
    (repo / "site" / "glossary.json").write_text(json.dumps({"sections": {"2a": sec}}))
    (repo / "site" / "index.html").write_text(PAGE)
    sh(repo, "add", "-A")
    sh(repo, "commit", "-m", "glossary")
    sh(repo, "push", "origin", "main")
    release.start("3.200", repo=repo, log=lambda _: None)
    (repo / "builder" / "inputs" / "components.csv").write_text(CSV_HEAD + "lg_gou,,,k,,勾,,gōu\nlg_tiao,,,u,,挑,,tiāo\n")
    sec["rows"].append({"glyph": "lg_tiao"})            # the Builder's Glyphs > Glossary
    (repo / "site" / "glossary.json").write_text(json.dumps({"sections": {"2a": sec}}))
    # a candidate that stopped at the tests left the page regenerated in the working tree: the next one goes ahead
    assert release.regenerate_glossary(repo) and "site/index.html" in release.dirty_files(repo)
    assert release.glossary_only("origin/main", None, repo=repo)
    release._check_scope(repo, "release/3.200")
    candidate(repo)
    page = (repo / "site" / "index.html").read_text()
    assert '<td class="zh">挑<' in page and "<p>hand-written</p>" in page
    assert not release.dirty_files(repo)
    assert release.glossary_only("origin/main", "HEAD", repo=repo)
    files = sh(repo, "diff", "--name-only", "origin/main...HEAD").splitlines()
    assert "site/index.html" in files and "site/glossary.json" in files
    assert release.scope(files, "release/3.200", release.glossary_only("origin/main", "HEAD", repo=repo)) == []
    # a hand-written change on the release branch is still out of scope
    (repo / "site" / "index.html").write_text(page.replace("hand-written", "changed"))
    sh(repo, "commit", "-am", "edit the page")
    assert not release.glossary_only("origin/main", "HEAD", repo=repo)
    with pytest.raises(ReleaseError, match="site/index.html"):
        candidate(repo)


def test_changelog_section_goes_under_unreleased_and_is_replaced_on_a_new_candidate():
    text = "# Changelog\n\n## [Unreleased]\n\n## [3.100] - 2026-10-19\n\n- the first\n"
    once = release.changelog_with(text, "3.200", "- wider hui", "2026-10-21")
    assert once.index("## [3.200] - 2026-10-21") < once.index("## [3.100]")
    assert once.index("## [Unreleased]") < once.index("## [3.200]")
    again = release.changelog_with(once, "3.200", "- wider hui\n- new glyph", "2026-10-22")
    assert again.count("## [3.200]") == 1 and "- new glyph" in again and "2026-10-21" not in again
    assert "- the first" in again


def test_a_candidate_takes_the_queued_lines_and_empties_unreleased():
    text = "# Changelog\n\n## [Unreleased]\n\n### Added\n- auto colon\n\n## [3.100] - 2026-10-19\n\n- the first\n"
    out = release.changelog_with(text, "3.200", "### Added\n- auto colon", "2026-10-21")
    assert release.changelog_section(out, "Unreleased") == ""
    assert release.changelog_section(out, "3.200") == "### Added\n- auto colon"
    assert out.index("## [Unreleased]") < out.index("## [3.200]") < out.index("## [3.100]")


def queue(repo, line):
    """A code change on main that alters the built font, with its line under Unreleased."""
    cl = repo / "CHANGELOG.md"
    cl.write_text(cl.read_text().replace("## [Unreleased]\n", f"## [Unreleased]\n\n### Added\n- {line}\n", 1))
    (repo / "builder" / "jzpbuild" / "x.py").write_text(f"x = {line!r}\n")
    sh(repo, "commit", "-am", line)
    sh(repo, "push", "origin", "main")


def test_queued_code_changes_go_into_the_next_release(repo):
    queue(repo, "auto colon")
    assert release.scope(sh(repo, "diff", "--name-only", "HEAD~1").splitlines(), "feat/auto-colon") == []
    assert release.status(repo)["unreleased"] == "### Added\n- auto colon"
    release.start("3.200", repo=repo, log=lambda _: None)
    st = release.status(repo)
    assert st["unreleased"] == "### Added\n- auto colon" and st["previous_notes"] == ""
    candidate(repo, notes="### Added\n- auto colon")
    # the second candidate starts from the first one's entry, which took the queued line
    st = release.status(repo)
    assert st["unreleased"] == "" and st["previous_notes"] == "### Added\n- auto colon"
    # merged; a code change queued on main after the candidate doesn't hold up the release
    sh(repo, "push", "origin", "release/3.200:main")
    sh(repo, "switch", "main")
    sh(repo, "merge", "--ff-only", "origin/main")
    queue(repo, "next thing")
    sh(repo, "switch", "release/3.200")
    assert release.publish(repo=repo, log=lambda _: None)["tag"] == "v3.200"
    assert release.status(repo)["unreleased"] == "### Added\n- next thing"


def test_versions_need_a_three_digit_minor():
    assert release.parse_version("3.200") == (3, 200)
    with pytest.raises(ReleaseError):
        release.parse_version("3.2")


def test_start_refuses_a_lower_version_or_a_dirty_copy(repo):
    with pytest.raises(ReleaseError, match="higher number"):
        release.start("3.100", repo=repo, log=lambda _: None)
    (repo / "builder" / "inputs" / "design.json").write_text('{"v": 2}\n')
    with pytest.raises(ReleaseError, match="clean copy"):
        release.start("3.200", repo=repo, log=lambda _: None)


def test_a_release_from_start_to_publish(repo):
    assert release.start("3.200", repo=repo, log=lambda _: None) == {"branch": "release/3.200"}
    (repo / "builder" / "inputs" / "design.json").write_text('{"v": 2}\n')     # Add kept changes + Save
    r = candidate(repo)
    assert r["tag"] == "v3.200-rc.1"
    assert r["pr_url"] == "https://github.com/neuralfirings/JianZiPu/compare/main...release/3.200?expand=1"
    assert (repo / "builder" / "VERSION").read_text() == "3.200\n"
    design_commit = sh(repo, "rev-parse", "--short", "HEAD~1")
    assert (repo / "site" / "JianZiPu.ttf").read_bytes() == f"font from {design_commit}".encode()
    assert json.loads((repo / "site" / "version.json").read_text()) == {
        "version": "3.200", "date": "2026-10-21", "notes_url": "https://github.com/neuralfirings/JianZiPu/releases/tag/v3.200"}
    assert "## [3.200] - 2026-10-21\n\n- wider hui" in (repo / "CHANGELOG.md").read_text()
    assert sh(repo, "log", "--format=%s", "-2").splitlines() == ["v3.200-rc.1: JianZiPu 3.200, release candidate 1", "3.200: Hui spacing (Mei)"]
    assert "v3.200-rc.1" in sh(repo, "ls-remote", "--tags", "origin")
    assert not release.dirty_files(repo)

    # a fix, and a second candidate
    (repo / "builder" / "inputs" / "design.json").write_text('{"v": 3}\n')
    assert candidate(repo)["tag"] == "v3.200-rc.2"

    # not merged yet
    with pytest.raises(ReleaseError, match="merge the release pull request"):
        release.publish(repo=repo, log=lambda _: None)
    # merged on GitHub (here: main fast-forwards to the branch, plus a Builder-code commit)
    sh(repo, "push", "origin", "release/3.200:main")
    sh(repo, "switch", "main")
    sh(repo, "merge", "--ff-only", "origin/main")
    (repo / "builder" / "jzpbuild" / "x.py").write_text("x = 2\n")
    sh(repo, "commit", "-am", "Builder code")
    sh(repo, "push", "origin", "main")
    sh(repo, "switch", "release/3.200")
    p = release.publish(repo=repo, log=lambda _: None)
    assert p == {"tag": "v3.200", "version": "3.200", "release_url": "https://github.com/neuralfirings/JianZiPu/releases/tag/v3.200",
                 "next": {"merged": False, "why": "there's no Next yet"}}
    assert sh(repo, "rev-list", "-n", "1", "v3.200") == sh(repo, "rev-parse", "origin/main")
    assert release.current_branch(repo) == "main"
    with pytest.raises(ReleaseError, match="already released"):
        release.publish("3.200", repo=repo, log=lambda _: None)


def test_a_release_branch_refuses_code(repo):
    release.start("3.200", repo=repo, log=lambda _: None)
    (repo / "builder" / "jzpbuild" / "x.py").write_text("x = 3\n")
    with pytest.raises(ReleaseError, match="only font files.*builder/jzpbuild/x.py"):
        candidate(repo)


def test_publish_refuses_when_font_files_moved_on_main_after_the_candidate(repo):
    release.start("3.200", repo=repo, log=lambda _: None)
    (repo / "builder" / "inputs" / "design.json").write_text('{"v": 2}\n')
    candidate(repo)
    sh(repo, "push", "origin", "release/3.200:main")
    sh(repo, "switch", "main")
    sh(repo, "merge", "--ff-only", "origin/main")
    (repo / "builder" / "inputs" / "design.json").write_text('{"v": 9}\n')
    sh(repo, "commit", "-am", "sneaky design change")
    sh(repo, "push", "origin", "main")
    with pytest.raises(ReleaseError, match="Font files changed on main"):
        release.publish("3.200", repo=repo, log=lambda _: None)


def test_the_local_server_runs_one_release_step_at_a_time(monkeypatch):
    from jzpbuild import webserver
    import threading
    gate = threading.Event()
    r = webserver.ReleaseRunner()
    assert r.start("start", lambda log: (log("fetching"), gate.wait(5), {"branch": "release/3.200"})[-1]) == (True, None)
    assert r.start("candidate", lambda log: None) == (False, "start is still running")
    gate.set()
    for _ in range(100):
        if r.job["state"] == "done":
            break
        threading.Event().wait(0.02)
    assert r.job["result"] == {"branch": "release/3.200"} and r.job["log"] == ["fetching", "done"]
    assert r.start("publish", lambda log: (_ for _ in ()).throw(ReleaseError("not merged"))) == (True, None)
    for _ in range(100):
        if r.job["state"] == "done":
            break
        threading.Event().wait(0.02)
    assert r.job["error"] == "not merged"


def test_a_tag_must_match_the_version_in_its_files_and_brings_its_notes(repo):
    release.start("3.200", repo=repo, log=lambda _: None)
    (repo / "builder" / "inputs" / "design.json").write_text('{"v": 2}\n')
    candidate(repo, notes="### Changed\n\n- Hui spacing (thanks to Mei Chen)")
    notes = release.tag_notes("v3.200-rc.1", repo=repo)
    assert notes.startswith("This is a release candidate")
    assert "- Hui spacing (thanks to Mei Chen)" in notes and "3.100" not in notes
    assert not release.tag_notes("v3.200", repo=repo).startswith("This is a release candidate")
    with pytest.raises(ReleaseError, match="version 3.200"):
        release.tag_notes("v3.300", repo=repo)
    with pytest.raises(ReleaseError, match="isn't a release tag"):
        release.tag_notes("v3.2", repo=repo)


def test_a_candidate_freezes_the_released_versions_page_from_main_and_the_release_links_its_own(repo):
    page = ('<html><head><title>x</title></head><body>'
            "<script>window.FEEDBACK_URL = 'https://abc.supabase.co/functions/v1/feedback';</script>"
            "<!-- glossary all: x --><tr id=\"1\"></tr><!-- /glossary all --></body></html>")
    (repo / "site" / "index.html").write_text(page)
    (repo / "site" / "version.json").write_text(json.dumps({"version": "3.100", "date": "2026-10-19", "notes_url": "https://x/v3.100"}))
    (repo / "site" / "_redirects").write_text("/old /new 301\n")
    sh(repo, "add", "-A")
    sh(repo, "commit", "-m", "the page")
    sh(repo, "push", "origin", "main")
    release.start("3.200", repo=repo, log=lambda _: None)
    (repo / "builder" / "inputs" / "design.json").write_text('{"v": 2}\n')
    asked = []
    published = {"font": "3.100", "html": '<tr id="r85k5b"></tr>'}
    candidate(repo, frozen=lambda p, v: asked.append(v) or published)
    assert asked == ["3.100"]
    out = repo / "site" / "v3.100"                                        # 3.100 frozen as main has it
    assert '<tr id="r85k5b">' in (out / "index.html").read_text() and "window.FEEDBACK_URL = ''" in (out / "index.html").read_text()
    assert (out / "JianZiPu.ttf").read_bytes() == b"old font"             # 3.100's font, not the one just built
    assert json.loads((out / "version.json").read_text())["version"] == "3.100"
    assert not (repo / "site" / "v3.200").exists()                       # 3.200 is the live page until 3.300
    assert (repo / "site" / "_redirects").read_text().splitlines()[0] == "/old /new 301"
    assert "/v3.200 / 302" in (repo / "site" / "_redirects").read_text()
    assert not release.dirty_files(repo)                                  # committed with the candidate
    assert release.scope(["site/v3.100/index.html", "site/v3.100/JianZiPu.ttf", "site/_redirects"], "release/3.200") == []
    assert release.scope(["site/v3.100/index.html"], "fix/page") == []
    assert "This version's page, with its glossary: https://jianzipufont.com/v3.200" in release.tag_notes("v3.200", repo=repo)
    assert "jianzipufont.com/v3.200" not in release.tag_notes("v3.200-rc.1", repo=repo)
    # a second candidate freezes 3.100 again (a glossary fix published meanwhile is in it) and keeps one redirect
    published["html"] = '<tr id="r85k5b" class="fixed"></tr>'
    (repo / "builder" / "inputs" / "design.json").write_text('{"v": 3}\n')
    candidate(repo, frozen=lambda p, v: published)
    assert 'class="fixed"' in (out / "index.html").read_text()
    assert (repo / "site" / "_redirects").read_text().count("/v3.200 / 302") == 1


def test_the_newest_versions_address_forwards_to_the_live_page_until_its_frozen(tmp_path):
    (tmp_path / "site").mkdir()
    f = snapshot.redirect_current("4.000", tmp_path)
    assert f.read_text().endswith("/v4.000 / 302\n/v4.000/ / 302\n")
    snapshot.redirect_current("4.100", tmp_path)
    assert "/v4.000" not in f.read_text() and f.read_text().count("/v4.100") == 2


PYTEST_OUTPUT = """........F.......
=================================== FAILURES ===================================
______________________ test_shaping_matches_current_font _______________________
tests/test_shaping.py:114: in test_shaping_matches_current_font
    assert compare_fonts(str(config.CURRENT_FONT), str(new)) == 0
E   AssertionError: assert 5 == 0
----------------------------- Captured stdout call -----------------------------
DIFF for 'C88|99':
  >> ('blank_bar', (500, 0, 0, 0))    ('blank_bar', (1000, 0, 0, 0))
73/78 inputs shape identically
=========================== short test summary info ============================
FAILED tests/test_shaping.py::test_shaping_matches_current_font - AssertionError: assert 5 == 0
1 failed, 155 passed in 113.63s (0:01:53)
"""


def test_a_failed_test_run_says_which_test_and_why():
    failed, details = release.test_failures(PYTEST_OUTPUT)
    assert failed == ["tests/test_shaping.py::test_shaping_matches_current_font"]
    assert "E   AssertionError: assert 5 == 0" in details
    assert "DIFF for 'C88|99':" in details and not any("short test summary" in l for l in details)


def test_candidate_logs_the_failure_and_names_the_test(monkeypatch):
    class R:
        returncode = 1
        stdout = PYTEST_OUTPUT
        stderr = ""
    monkeypatch.setattr(release.subprocess, "run", lambda *a, **k: R())
    said = []
    with pytest.raises(ReleaseError, match=r"tests failed \(test_shaping_matches_current_font\)"):
        release.run_tests(said.append)
    assert "  FAILED tests/test_shaping.py::test_shaping_matches_current_font" in said
    assert "  E   AssertionError: assert 5 == 0" in said


def test_a_candidate_runs_the_tests_on_the_font_it_built_without_supabase(repo, monkeypatch):
    release.start("3.200", repo=repo, log=lambda _: None)
    (repo / "builder" / "inputs" / "design.json").write_text('{"v": 2}\n')
    seen = []
    candidate(repo, tests=lambda log: seen.append((repo / "site" / "JianZiPu.ttf").read_text()))
    design = sh(repo, "rev-parse", "--short", "HEAD~1")
    assert seen == [f"font from {design}"]          # the release's font, not the last release's

    class R:
        returncode = 0
        stdout = "1 passed"
        stderr = ""
    got = {}
    monkeypatch.setenv("SUPABASE_URL", "https://abc123.supabase.co")
    monkeypatch.setattr(release.subprocess, "run", lambda *a, **k: (got.update(k), R())[1])
    release.run_tests(lambda _: None)
    assert "SUPABASE_URL" not in got["env"] and got["env"].get("PATH")


def test_a_candidate_whose_tests_fail_keeps_its_design_and_goes_on(repo):
    release.start("3.200", repo=repo, log=lambda _: None)
    (repo / "builder" / "inputs" / "design.json").write_text('{"v": 2}\n')

    def failing(log):
        raise ReleaseError("The builder tests failed (test_x)")
    with pytest.raises(ReleaseError, match="test_x"):
        candidate(repo, tests=failing)
    assert sh(repo, "log", "-1", "--format=%s") == "3.200: Hui spacing (Mei)"     # the design, committed
    assert sorted(release.dirty_files(repo)) == ["builder/VERSION", "site/JianZiPu.ttf"]
    release._check_scope(repo, "release/3.200")                                    # still in scope
    # the shaping golden replaced, its differences intended: it goes in with the design
    (repo / "builder" / "tests").mkdir(parents=True, exist_ok=True)
    (repo / "builder" / "tests" / "JianZiPu.ttf").write_bytes(b"new golden")
    res = candidate(repo)
    assert res["tag"] == "v3.200-rc.1" and not release.dirty_files(repo)
    assert "builder/tests/JianZiPu.ttf" in sh(repo, "show", "--name-only", "--format=", "HEAD~1").splitlines()
    assert sh(repo, "log", "--format=%s", "origin/main..HEAD").splitlines() == [      # (the fix: a design commit of its own)
        "v3.200-rc.1: JianZiPu 3.200, release candidate 1", "3.200: Hui spacing (Mei)", "3.200: Hui spacing (Mei)"]


def test_a_candidate_regenerates_the_next_releases_page_too(repo):
    (repo / "builder" / "inputs" / "components.csv").write_text(CSV_HEAD + "lg_gou,,,k,,勾,,gōu\n")
    sec = {"title": "2a: Basic Right Hand", "kind": "usage", "usage": ["0{}5", "散{}五"], "rows": [{"glyph": "lg_gou"}]}
    (repo / "site" / "glossary.json").write_text(json.dumps({"sections": {"2a": sec}}))
    (repo / "site" / "index.html").write_text(PAGE)
    (repo / "site" / "vnext.html").write_text(PAGE.replace("hand-written", "next"))
    sh(repo, "add", "-A")
    sh(repo, "commit", "-m", "glossary")
    sh(repo, "push", "origin", "main")
    release.start("3.200", repo=repo, log=lambda _: None)
    (repo / "builder" / "inputs" / "components.csv").write_text(CSV_HEAD + "lg_gou,,,k,,勾,,gōu\nlg_tiao,,,u,,挑,,tiāo\n")
    sec["rows"].append({"glyph": "lg_tiao"})
    (repo / "site" / "glossary.json").write_text(json.dumps({"sections": {"2a": sec}}))
    candidate(repo)
    for name in ("index.html", "vnext.html"):
        assert '<td class="zh">挑<' in (repo / "site" / name).read_text()
    files = sh(repo, "diff", "--name-only", "origin/main...HEAD").splitlines()
    assert "site/vnext.html" in files and not release.dirty_files(repo)
    assert release.scope(files, "release/3.200", release.generated_pages(files, "origin/main", "HEAD", repo)) == []
    # a hand-written change to the next release's page is still out of scope
    (repo / "site" / "vnext.html").write_text((repo / "site" / "vnext.html").read_text().replace("next", "changed"))
    sh(repo, "commit", "-am", "edit the next page")
    with pytest.raises(ReleaseError, match="site/vnext.html"):
        candidate(repo)


def test_a_candidate_takes_the_published_glossary_and_writes_the_page_from_it(repo):
    # the glossary is kept online: main's copy has one row; the published one has a row for the release's new glyph
    (repo / "builder" / "inputs" / "components.csv").write_text(CSV_HEAD + "lg_gou,,,k,,勾,,gōu\n")
    sec = {"title": "2a: Basic Right Hand", "usage": ["0{}5", "散{}五"], "rows": [{"glyph": "lg_gou"}]}
    (repo / "site" / "glossary.json").write_text(json.dumps({"sections": {"2a": sec}}))
    (repo / "site" / "index.html").write_text(PAGE)
    sh(repo, "add", "-A")
    sh(repo, "commit", "-m", "glossary")
    sh(repo, "push", "origin", "main")
    release.start("3.200", repo=repo, log=lambda _: None)
    (repo / "builder" / "inputs" / "components.csv").write_text(CSV_HEAD + "lg_gou,,,k,,勾,,gōu\nlg_tiao,,,u,,挑,,tiāo\n")

    def published(r, log):                         # as pull_glossary() leaves the file
        sec2 = {**sec, "rows": [*sec["rows"], {"glyph": "lg_tiao", "meaning": "pluck outward"}]}
        (r / "site" / "glossary.json").write_text(json.dumps({"sections": {"2a": sec2}}))
        return True

    candidate(repo, glossary=published)
    page = (repo / "site" / "index.html").read_text()
    assert 'data-g="lg_tiao"' in page and "pluck outward" in page           # the waiting row is on the page now
    files = sh(repo, "diff", "--name-only", "origin/main...HEAD").split()
    assert "site/glossary.json" in files
    assert release.scope(files, "release/3.200", release.glossary_only("origin/main", "HEAD", repo=repo)) == []
    # no Supabase address on the page, nothing published, no network: the copy in the repository stays
    assert release.pull_glossary(repo, log=lambda _: None) is False


# --- Next: the line the next release is made from ---------------------------------------------------

def no_build(*_):
    pass


def test_next_may_change_font_files_but_not_code():
    files = ["builder/inputs/design.json", "builder/VERSION", "app/src/x.ts", "CHANGELOG.md"]
    assert release.scope(files, "next") == ["app/src/x.ts"]
    assert release.scope(files, "nextish") == ["builder/inputs/design.json", "builder/VERSION"]


def test_add_to_next_then_a_release_made_from_it(repo):
    assert release.status(repo)["next"] is None
    assert release.next_start(repo=repo, log=lambda _: None)["branch"] == "next"
    (repo / "builder" / "inputs" / "design.json").write_text('{"v": 2}\n')       # Copy them in + Save
    r = release.next_add("Next: Hui spacing", repo=repo, log=lambda _: None, build=no_build)
    assert sh(repo, "log", "-1", "--format=%s") == "Next: Hui spacing"
    assert sh(repo, "rev-parse", "origin/next") == sh(repo, "rev-parse", "HEAD") and r["commit"]
    st = release.status(repo)["next"]
    assert st["ahead"] == 1 and st["subject"] == "Next: Hui spacing" and not st["unpushed"]
    assert r["added"]
    again = release.next_add("Next: again", repo=repo, log=lambda _: None, build=lambda *_: pytest.fail("built"))
    assert not again["added"] and again["commit"] == r["commit"]

    # code lands on main meanwhile; the next Add to Next merges it in first
    sh(repo, "switch", "main")
    queue(repo, "auto colon")
    release.next_start(repo=repo, log=lambda _: None)
    assert (repo / "builder" / "jzpbuild" / "x.py").read_text() == "x = 'auto colon'\n"
    assert (repo / "builder" / "inputs" / "design.json").read_text() == '{"v": 2}\n'
    # code never goes into next on its own
    (repo / "builder" / "jzpbuild" / "x.py").write_text("x = 5\n")
    with pytest.raises(ReleaseError, match="Next carries only font files.*x.py"):
        release.next_add("Next: code", repo=repo, log=lambda _: None, build=no_build)
    sh(repo, "checkout", "--", ".")

    # a release starts from next, with main's code
    sh(repo, "switch", "main")
    assert release.start("3.200", repo=repo, log=lambda _: None) == {"branch": "release/3.200"}
    assert (repo / "builder" / "inputs" / "design.json").read_text() == '{"v": 2}\n'
    assert sh(repo, "diff", "--name-only", "origin/main...HEAD").splitlines() == ["builder/inputs/design.json"]
    assert candidate(repo)["tag"] == "v3.200-rc.1"


def test_a_switch_to_next_or_a_release_that_clashes_with_main_merges_nothing(repo):
    release.next_start(repo=repo, log=lambda _: None)
    (repo / "builder" / "inputs" / "design.json").write_text('{"v": "next"}\n')
    release.next_add("Next: one", repo=repo, log=lambda _: None, build=no_build)
    # main's design moved another way (a release that was adjusted after it left next)
    sh(repo, "switch", "main")
    (repo / "builder" / "inputs" / "design.json").write_text('{"v": "main"}\n')
    sh(repo, "commit", "-am", "released design")
    sh(repo, "push", "origin", "main")
    before = sh(repo, "rev-parse", "next")
    with pytest.raises(ReleaseError, match="design.json changed on both"):
        release.next_start(repo=repo, log=lambda _: None)
    assert sh(repo, "rev-parse", "HEAD") == before and not release.dirty_files(repo)
    sh(repo, "switch", "main")
    with pytest.raises(ReleaseError, match="changed on both"):
        release.start("3.200", repo=repo, log=lambda _: None)
    assert release.current_branch(repo) == "main"
    assert not sh(repo, "branch", "--list", "release/3.200")


def test_a_release_with_no_next_starts_from_main(repo):
    release.start("3.200", repo=repo, log=lambda _: None)
    assert sh(repo, "rev-parse", "HEAD") == sh(repo, "rev-parse", "origin/main")


def test_next_stays_the_open_release_plus_what_is_held_for_the_one_after(repo):
    # CR1 in Next, then release 3.200 starts from it
    release.next_start(repo=repo, log=lambda _: None)
    (repo / "builder" / "inputs" / "design.json").write_text('{"v": "cr1"}\n')
    release.next_add("Next: CR1", repo=repo, log=lambda _: None, build=no_build)
    release.start("3.200", repo=repo, log=lambda _: None)
    assert release.status(repo)["open_releases"] == ["3.200"]
    # CR6 comes in, held for the release after: into Next, not the candidate
    release.next_start(repo=repo, log=lambda _: None)
    (repo / "builder" / "inputs" / "cr6.txt").write_text("held\n")
    release.next_add("Next: CR6", repo=repo, log=lambda _: None, build=no_build)
    assert release.switch("release/3.200", repo=repo, log=lambda _: None) == {"branch": "release/3.200"}
    assert not (repo / "builder" / "inputs" / "cr6.txt").exists()
    # a fix on the candidate reaches Next when it's built
    (repo / "builder" / "inputs" / "design.json").write_text('{"v": "cr1 fixed"}\n')
    r = candidate(repo)
    assert r["next"]["merged"] and release.current_branch(repo) == "release/3.200"
    nxt = lambda f: sh(repo, "show", f"origin/next:builder/inputs/{f}")
    assert nxt("design.json") == '{"v": "cr1 fixed"}' and nxt("cr6.txt") == "held"
    assert sh(repo, "rev-parse", "next") == sh(repo, "rev-parse", "origin/next")
    assert release.scope(sh(repo, "diff", "--name-only", "origin/main...origin/next").splitlines(), "next") == []
    # published: main into Next again (code that landed on main meanwhile comes too)
    sh(repo, "push", "origin", "release/3.200:main")
    sh(repo, "switch", "main")
    sh(repo, "merge", "--ff-only", "origin/main")
    queue(repo, "auto colon")
    sh(repo, "switch", "release/3.200")
    p = release.publish(repo=repo, log=lambda _: None, next_font=no_build)
    assert p["next"]["merged"]
    assert sh(repo, "show", "origin/next:builder/jzpbuild/x.py") == "x = 'auto colon'" and nxt("cr6.txt") == "held"
    assert release.status(repo)["open_releases"] == []
    # the release after starts from Next, with CR6 in it
    release.start("3.300", repo=repo, log=lambda _: None)
    assert (repo / "builder" / "inputs" / "cr6.txt").read_text() == "held\n"


def test_a_candidate_whose_fix_clashes_with_next_is_still_built_and_leaves_next_as_it_was(repo):
    release.next_start(repo=repo, log=lambda _: None)
    (repo / "builder" / "inputs" / "design.json").write_text('{"v": "cr1"}\n')
    release.next_add("Next: CR1", repo=repo, log=lambda _: None, build=no_build)
    release.start("3.200", repo=repo, log=lambda _: None)
    release.next_start(repo=repo, log=lambda _: None)
    (repo / "builder" / "inputs" / "design.json").write_text('{"v": "cr6"}\n')
    release.next_add("Next: CR6", repo=repo, log=lambda _: None, build=no_build)
    before = sh(repo, "rev-parse", "origin/next")
    release.switch("release/3.200", repo=repo, log=lambda _: None)
    (repo / "builder" / "inputs" / "design.json").write_text('{"v": "cr1 fixed"}\n')
    r = candidate(repo)
    assert r["tag"] == "v3.200-rc.1" and r["next"] == {"merged": False, "clash": ["builder/inputs/design.json"]}
    assert sh(repo, "rev-parse", "origin/next") == before == sh(repo, "rev-parse", "next")
    assert not release.dirty_files(repo) and len(sh(repo, "worktree", "list").splitlines()) == 1     # the scratch one is gone


def test_switch_goes_only_to_a_release_branch(repo):
    with pytest.raises(ReleaseError, match="isn't a release branch"):
        release.switch("main", repo=repo, log=lambda _: None)
    with pytest.raises(ReleaseError, match="no branch"):
        release.switch("release/3.900", repo=repo, log=lambda _: None)


def test_a_lines_files_and_font_for_the_online_builder(repo, tmp_path, monkeypatch):
    monkeypatch.setattr(release, "NEXT_FONT", tmp_path / "cache" / "next.ttf")
    (repo / "builder" / "inputs" / "svg").mkdir()
    (repo / "builder" / "inputs" / "svg" / "lg_gou.svg").write_text("<svg>gou</svg>\n")
    (repo / "builder" / "inputs" / "components.csv").write_text(CSV_HEAD + "lg_gou,,,k,,勾,,gōu\n")
    sh(repo, "add", "-A")
    sh(repo, "commit", "-m", "inputs")
    sh(repo, "push", "origin", "main")
    release.next_start(repo=repo, log=lambda _: None)
    (repo / "builder" / "inputs" / "svg" / "lg_tiao.svg").write_text("<svg>tiao</svg>\n")
    built = lambda repo_, out, log: out.write_bytes(b"next font")
    release.next_add("Next: tiao", repo=repo, log=lambda _: None, build=built)
    f = release.line_files("next", repo)
    assert f["commit"] == sh(repo, "rev-parse", "next") and f["version"] == "3.100"
    assert f["svgs"] == {"lg_gou": "<svg>gou</svg>\n", "lg_tiao": "<svg>tiao</svg>\n"}      # as on disk, last newline kept
    assert f["csv"] == (repo / "builder" / "inputs" / "components.csv").read_text() and f["design"] == '{"v": 1}\n'
    assert release.line_font("next", repo) == b"next font"
    # a candidate's merge into Next builds Next's font again, from the merged files
    release.start("3.200", repo=repo, log=lambda _: None)
    (repo / "builder" / "inputs" / "design.json").write_text('{"v": "fix"}\n')
    seen = {}
    def tree_font(tree, out, commit, log):
        seen["design"] = (tree / "builder" / "inputs" / "design.json").read_text()
        out.write_bytes(b"merged font")
    candidate(repo, next_font=tree_font)
    assert seen["design"] == '{"v": "fix"}\n' and release.line_font("next", repo) == b"merged font"
    assert release.line_font("release/3.200", repo).startswith(b"font from")       # the candidate's own
    # Next moves on without a font build here: there's no font for it until one is built
    release.next_start(repo=repo, log=lambda _: None)
    (repo / "builder" / "inputs" / "x.json").write_text("{}\n")
    release.next_add("Next: x", repo=repo, log=lambda _: None, build=no_build)
    assert release.line_font("next", repo) is None
    with pytest.raises(ReleaseError, match="isn't Next"):
        release.line_files("main", repo)


def test_the_line_payload_hashes_like_the_base_and_lists_glyphs_like_the_catalog(monkeypatch):
    from jzpbuild import webserver
    design = (webserver.config.DESIGN_JSON).read_text(encoding="utf-8")
    text = webserver._read_csv_text()
    monkeypatch.setattr(release, "line_files", lambda ref: {"ref": ref, "commit": "c" * 40, "date": "2026-12-12T10:00:00+00:00",
                                                             "version": "3.301", "design": design, "csv": text, "svgs": {"lg_gou": "<svg/>"}})
    monkeypatch.setattr(release, "line_font", lambda ref: None)
    p = webserver.line_payload("next")
    base = webserver.base_payload()
    assert p["design_hash"] == base["design_hash"] and p["csv_hash"] == base["csv_hash"]
    gou = next(g for g in p["glyphs"] if g["glyph"] == "lg_gou")
    assert gou["svg"] and gou == next(g for g in webserver.glyphs_payload()["glyphs"] if g["glyph"] == "lg_gou")
    assert p["font"] is False and p["svgs"] == {"lg_gou": "<svg/>"}


def test_switch_to_next_brings_saved_font_files_along(repo):
    """Changes kept in Review before switching come along to Next: edits, new glyphs, and a glyph Next has."""
    release.next_start(repo=repo, log=lambda _: None)
    svg = repo / "builder" / "inputs" / "svg"
    svg.mkdir(parents=True, exist_ok=True)
    (svg / "yin.svg").write_text("<svg>next</svg>\n")
    release.next_add("Next: yin", repo=repo, log=lambda _: None, build=no_build)
    sh(repo, "switch", "main")
    svg.mkdir(parents=True, exist_ok=True)
    (repo / "builder" / "inputs" / "design.json").write_text('{"v": "kept"}\n')
    (svg / "chuo.svg").write_text("<svg>new</svg>\n")
    (svg / "yin.svg").write_text("<svg>kept</svg>\n")      # untracked on main, on next already
    logs = []
    assert release.next_start(repo=repo, log=logs.append)["branch"] == "next"
    assert (repo / "builder" / "inputs" / "design.json").read_text() == '{"v": "kept"}\n'
    assert (svg / "chuo.svg").read_text() == "<svg>new</svg>\n" and (svg / "yin.svg").read_text() == "<svg>kept</svg>\n"
    assert sorted(release.dirty_files(repo)) == ["builder/inputs/design.json", "builder/inputs/svg/chuo.svg",
                                                  "builder/inputs/svg/yin.svg"]
    assert any("brought the 3 saved files along" in l for l in logs)
    assert not sh(repo, "stash", "list")


def test_switch_to_next_with_code_not_committed_stops(repo):
    (repo / "builder" / "jzpbuild" / "x.py").write_text("x = 9\n")
    (repo / "builder" / "inputs" / "design.json").write_text('{"v": "kept"}\n')
    with pytest.raises(ReleaseError, match="brings only font files along: builder/jzpbuild/x.py"):
        release.next_start(repo=repo, log=lambda _: None)
    assert release.current_branch(repo) == "main" and not sh(repo, "stash", "list")


def test_switch_to_next_whose_saved_changes_clash_leaves_next_clean(repo):
    release.next_start(repo=repo, log=lambda _: None)
    (repo / "builder" / "inputs" / "design.json").write_text('{"v": "next"}\n')
    release.next_add("Next: one", repo=repo, log=lambda _: None, build=no_build)
    sh(repo, "switch", "main")
    (repo / "builder" / "inputs" / "design.json").write_text('{"v": "kept"}\n')
    (repo / "builder" / "inputs" / "chuo.svg").write_text("<svg>new</svg>\n")
    with pytest.raises(ReleaseError, match=r"clash with what Next has \(builder/inputs/design.json\).*stash"):
        release.next_start(repo=repo, log=lambda _: None)
    assert release.current_branch(repo) == "next" and not release.dirty_files(repo)
    assert len(sh(repo, "stash", "list").splitlines()) == 1
