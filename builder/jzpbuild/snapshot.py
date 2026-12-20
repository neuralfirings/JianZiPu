"""A version's own page: the font page as it stood for that version, frozen at jianzipufont.com/v<version>
(site/v<version>/: index.html, JianZiPu.ttf, version.json), linked from the version's release notes.

Frozen means it never changes after: its glossary is written into the page (the published one for that
font, or the tables the page file has), and it talks to nothing. The pages already work that way without
their two settings: with no feedback address (window.FEEDBACK_URL) they load no published glossary, no
drafts (so no Coming next) and show no feedback buttons, and with no sign-up form (window.EO_FORM_ID)
Download gives the font file at once. The page refers to its font and version.json by relative paths,
so copies of those in the folder are what it draws and downloads.

A version is frozen when the next one comes out: the Release screen's Build candidate for 4.000 writes
3.301's page from main (release.candidate), where 3.301 is still the released version: main's page, the
glossary last published for 3.301's font, and its font. Each candidate writes it again; the last one goes
live when the release merges. Until then the newest version's address forwards to the live page
(site/_redirects, redirect_current), so its release notes can link it from the day it's out.

    cd builder && python3 -m jzpbuild.snapshot 3.301                 # the released version, from site/ and the published glossary
    cd builder && python3 -m jzpbuild.snapshot 3.301 --ref origin/main   # from main's files, as Build candidate does
"""
from __future__ import annotations

import argparse
import html
import json
import re
import subprocess
import sys
from pathlib import Path

from . import config

SITE_URL = "https://jianzipufont.com"
VERSION_RE = re.compile(r"\d+\.\d{3}")


class SnapshotError(Exception):
    """A version page that can't be written, in words for the Release screen."""


def folder(version: str) -> str:
    """Where a version's page lives in the repository (and so its address: jianzipufont.com/v3.301)."""
    return f"site/v{version}"


def url(version: str) -> str:
    return f"{SITE_URL}/v{version}"


def is_version_page(path: str) -> bool:
    """A file of a version's page (site/v3.301/…), as release.scope sees it: not site/vnext.html."""
    return re.match(r"site/v\d+\.\d{3}/", path) is not None


def _put(page: str, name: str, text: str) -> str:
    """The page with the generated block `name` (between <!-- glossary name … --> and <!-- /glossary name -->)
    holding `text`, as the page's own script puts the published glossary in."""
    rx = re.compile(r"(<!-- glossary " + re.escape(name) + r"(?=[\s:-])[^>]*-->)(.*?)(<!-- /glossary " + re.escape(name) + r" -->)", re.S)
    if not rx.search(page):
        raise SnapshotError(f"the page has no glossary {name} block to write the glossary into")
    return rx.sub(lambda m: m.group(1) + "\n" + text + "\n" + m.group(3), page, count=1)


def _setting(page: str, name: str) -> str:
    """The page with window.<name> = '' (its feedback address, its sign-up form): a frozen page talks to nothing."""
    return re.sub(r"(window\." + re.escape(name) + r"\s*=\s*)'[^']*'", r"\1''", page)


def freeze(page: str, version: str, date: str = "", notes_url: str = "", published: dict | None = None) -> str:
    """The page as version `version`'s own: its glossary written in (`published`: the published glossary, whose
    html, nav and footer replace the page file's tables; None: the tables as the file has them), nothing live,
    a line at the top saying which version it is, and kept out of search results (the current page is the one
    to find)."""
    if published is not None:
        if str(published.get("font") or "") != version:
            raise SnapshotError(f"the published glossary is for font {published.get('font') or '(none)'}, not {version}")
        for name, key in (("all", "html"), ("nav", "nav"), ("footer", "footer")):
            if isinstance(published.get(key), str):
                page = _put(page, name, published[key])
    for name in ("FEEDBACK_URL", "EO_FORM_ID", "TURNSTILE_SITEKEY"):
        page = _setting(page, name)
    # the next release's page draws with its own font file; as a version's page, with the version's
    page = page.replace("JianZiPu-vnext.ttf", "JianZiPu.ttf")
    # the tab icon is the font page's, from the site's root: the version's folder has no copy (vnext's dotted one
    # would say "next release")
    page = re.sub(r'href="\./(?:vnext-)?(favicon|apple-touch-icon)', r'href="../\1', page)
    page = re.sub(r'\s*<p class="vnext-note"[^>]*>.*?</p>', "", page, count=1, flags=re.S)
    page = re.sub(r'\s*<span class="vnext-badge">.*?</span>', "", page, count=1, flags=re.S)
    # the title, and search engines: the current page, not this one
    page = re.sub(r"<title>.*?</title>", f"<title>JianZiPu Font {html.escape(version)}</title>", page, count=1, flags=re.S)
    page = re.sub(r'\s*<meta name="robots"[^>]*>', "", page)
    page = re.sub(r'\s*<link rel="canonical"[^>]*>', "", page)
    head = f'\n  <meta name="robots" content="noindex">\n  <link rel="canonical" href="{SITE_URL}/">'
    page, n = re.subn(r"(<head[^>]*>)", lambda m: m.group(1) + head, page, count=1)
    if not n:
        page = head.strip() + "\n" + page
    when = f", released {html.escape(_day(date))}" if date else ""
    notes = f' · <a href="{html.escape(notes_url)}">Release notes</a>' if notes_url else ""
    note = (f'\n  <div class="version-page-note" role="note" style="background:#f2efe9;border-bottom:1px solid #ddd8d1;'
            f'padding:8px 16px;font-size:.95rem;text-align:center">'
            f"This is the page for JianZiPu {html.escape(version)}{when}, as it was: its glossary and its font. "
            f'<a href="/">The current page</a>{notes}</div>')
    page, n = re.subn(r"(<body[^>]*>)", lambda m: m.group(1) + note, page, count=1)
    return page if n else note.strip() + "\n" + page


def _day(date: str) -> str:
    """2026-11-13 → 13 Nov 2026"""
    m = re.fullmatch(r"(\d{4})-(\d{2})-(\d{2})", date)
    if not m:
        return date
    months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
    return f"{int(m.group(3))} {months[int(m.group(2)) - 1]} {m.group(1)}"


def read_file(repo: Path, path: str, ref: str | None) -> bytes | None:
    """A file of the repository: in the working tree, or at `ref` (origin/main); None when it isn't there."""
    if ref is None:
        f = repo / path
        return f.read_bytes() if f.exists() else None
    r = subprocess.run(["git", "show", f"{ref}:{path}"], cwd=repo, capture_output=True)
    return r.stdout if r.returncode == 0 else None


def released_version(repo: Path, ref: str | None = None) -> str | None:
    """The version site/version.json names (in the working tree, or at `ref`)."""
    raw = read_file(repo, "site/version.json", ref)
    try:
        v = json.loads(raw).get("version") if raw else None
    except ValueError:
        return None
    return v if isinstance(v, str) and VERSION_RE.fullmatch(v) else None


def write(version: str, repo: Path | None = None, page: str = "site/index.html", published: dict | None = None,
          ref: str | None = None) -> Path:
    """Write site/v<version>/ from the page file `page`, site/JianZiPu.ttf and site/version.json, which must be
    the version's (the page shows it and links its release notes from it); read at `ref` (a commit, like
    origin/main) or, None, from the working tree. Its folder."""
    if not VERSION_RE.fullmatch(version):
        raise SnapshotError(f"{version} isn't a version (3.301)")
    repo = repo or config.BUILDER_DIR.parent
    raw = read_file(repo, "site/version.json", ref)
    info = json.loads(raw) if raw else {}
    if info.get("version") != version:
        raise SnapshotError(f"site/version.json is for version {info.get('version') or '(none)'}, not {version}")
    src, font = read_file(repo, page, ref), read_file(repo, "site/JianZiPu.ttf", ref)
    if src is None or font is None:
        raise SnapshotError(f"{page if src is None else 'site/JianZiPu.ttf'} isn't there")
    out = repo / folder(version)
    out.mkdir(parents=True, exist_ok=True)
    frozen = freeze(src.decode("utf-8"), version, info.get("date", ""), info.get("notes_url", ""), published)
    (out / "index.html").write_text(frozen, encoding="utf-8")
    (out / "JianZiPu.ttf").write_bytes(font)
    (out / "version.json").write_text(json.dumps(info, indent=2) + "\n")
    return out


REDIRECTS = "site/_redirects"
_CURRENT = "# the newest version's page is the live page, until the next release freezes it (jzpbuild/snapshot.py)"


def redirect_current(version: str, repo: Path | None = None) -> Path:
    """site/_redirects with the newest version's address (jianzipufont.com/v4.000) forwarding to the live page, in
    place of the one before it (frozen now, a folder of its own). Other lines in the file stay."""
    repo = repo or config.BUILDER_DIR.parent
    f = repo / REDIRECTS
    keep = [l for l in (f.read_text().splitlines() if f.exists() else [])
            if l != _CURRENT and not re.fullmatch(r"/v\d+\.\d{3}/? / 302", l.strip())]
    while keep and not keep[-1].strip():
        keep.pop()
    lines = keep + ([""] if keep else []) + [_CURRENT, f"/v{version} / 302", f"/v{version}/ / 302"]
    f.write_text("\n".join(lines) + "\n")
    return f


def published_for(page: str, version: str) -> dict | None:
    """The glossary last published, when it's for `version`'s font (the page's Supabase project, from its
    feedback address); None when it isn't, or can't be read (the page file's own tables are used then)."""
    from . import glossary
    try:
        base = glossary.supabase_url(page)
        got = glossary.fetch_published(base) if base else None
    except Exception:
        return None
    return got if got and str(got.get("font") or "") == version else None


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="python3 -m jzpbuild.snapshot", description=__doc__.split("\n\n")[0])
    ap.add_argument("version", help="the version whose page to write, as site/version.json has it (3.301)")
    ap.add_argument("--page", default="site/index.html", help="the page file to freeze (default: site/index.html, the released page)")
    ap.add_argument("--ref", default=None, help="read the files at this commit (origin/main) instead of the working tree")
    ap.add_argument("--no-published", action="store_true", help="keep the page file's glossary tables instead of the published glossary")
    a = ap.parse_args(argv)
    try:
        published = None
        if not a.no_published:
            from . import glossary
            published = glossary.fetch_published()
            if published is None:
                raise SnapshotError("nothing is published: use --no-published to keep the page file's tables")
        out = write(a.version, page=a.page, published=published, ref=a.ref)
    except (SnapshotError, OSError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 1
    except Exception as e:   # the published glossary couldn't be read
        print(f"error: {e}", file=sys.stderr)
        return 1
    print(f"wrote {out.relative_to(config.BUILDER_DIR.parent)}/: {url(a.version)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
