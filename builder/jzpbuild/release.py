"""Font releases: a release candidate on its own branch, then the release
(docs/maintainers/releasing.md). The local Builder's Release screen calls these through the web server; the
command line does the same:

    python3 -m jzpbuild.release status
    python3 -m jzpbuild.release next-start                     # switch to `next`, with main's code merged in
    python3 -m jzpbuild.release next-add --message "Next: …"    # commit the design on `next` and push it
    python3 -m jzpbuild.release start 3.200                    # branch release/3.200 from origin/next (or main)
    python3 -m jzpbuild.release switch release/3.200           # back to a release you started
    python3 -m jzpbuild.release candidate --notes notes.md     # commit, build, tag v3.200-rc.N, push
    python3 -m jzpbuild.release publish                        # after the release PR is merged: tag v3.200
    python3 -m jzpbuild.release scope --base origin/main --head HEAD --branch <name>   # CI check
    python3 -m jzpbuild.release notes v3.200-rc.1    # CI: check the tag matches the files, print its notes

A release branch carries only font files (FONT_PATHS); Builder code goes to main on its own
branches. Each candidate is merged into `next`, and so is main after a release, so Next is always
"the open release + what's held for the one after". `next` is the line the next release is made from: approved changes go there as soon as you
choose (Add to Next), and it differs from main only in font files too; main's code comes into it
only by merging main. `scope` checks both directions, here and in CI (.github/workflows/scope.yml). CHANGELOG.md
is open to both: a code change that alters the built font adds a line under "## [Unreleased]", and
the next candidate's notes start from those lines (queued_notes).
Stdlib and the git command line only.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable, Iterable

from . import config, snapshot

REPO = config.BUILDER_DIR.parent
PREFIX = "release/"
# the long-lived line the next release is made from (docs/maintainers/releasing.md "Next")
NEXT = "next"
# What a release changes, and the only paths a release branch may touch (repo-relative; a trailing
# slash is a folder). Code branches may touch none of them.
FONT_PATHS = ("builder/inputs/", "builder/VERSION", "site/JianZiPu.ttf", "site/version.json")
# open to every branch: a release writes its section, a code change queues a line under Unreleased
SHARED_PATHS = ("CHANGELOG.md",)
# also allowed on a release branch: the classic-positioning golden, if a release refreshes it, and the
# repository's copy of the glossary, which a candidate takes from the published one (the glossary is kept
# online, apart from the font, so the copy is no font file: a code branch may change it too)
GOLDEN = "builder/tests/JianZiPu.ttf"           # the shaping test's golden font
RELEASE_EXTRA = (GOLDEN, "site/glossary.json", "site/_redirects")
# the font page, whose glossary tables a release regenerates from site/glossary.json and components.csv (glossary.py):
# allowed on a release branch when nothing else in it changed
GLOSSARY_PAGE = "site/index.html"
# the next release's page (while there is one): the same tables, regenerated and allowed the same way
VNEXT_PAGE = "site/vnext.html"
PAGES = (GLOSSARY_PAGE, VNEXT_PAGE)
# the repository's copy of the glossary. The glossary itself is kept online (the Builder's Glyphs > Glossary saves
# it to Supabase, Publish glossary puts it on the page); a candidate copies the published one here (pull_glossary)
GLOSSARY_FILE = "site/glossary.json"
VERSION_RE = re.compile(r"\d+\.\d{3}")
# Next's font as Add to Next, or a candidate's merge into Next, last built it (builder/cache/ is gitignored), with the
# commit it was built from beside it: the Release screen puts it online with Next's files (the online Builder's
# line, the font page's vnext and Review's examples)
NEXT_FONT = config.BUILDER_DIR / "cache" / "next" / "JianZiPu.ttf"


class ReleaseError(Exception):
    """A step that can't go ahead, in words for the Release screen."""


Log = Callable[[str], None]


def git(*args: str, repo: Path = REPO, check: bool = True) -> str:
    r = subprocess.run(["git", *args], cwd=repo, capture_output=True, text=True)
    if check and r.returncode != 0:
        raise ReleaseError(f"git {' '.join(args)}: {(r.stderr or r.stdout).strip()}")
    return r.stdout.strip()


def _under(path: str, prefixes: tuple[str, ...]) -> bool:
    return any(path == p or (p.endswith("/") and path.startswith(p)) for p in prefixes)


def font_line(branch: str) -> bool:
    """A branch that carries only font files: a release branch, or `next`."""
    return branch.startswith(PREFIX) or branch == NEXT


def scope(files: list[str], branch: str, glossary_only: bool | Iterable[str] = False) -> list[str]:
    """The files a branch may not change: anything but font files (and CHANGELOG.md) on a release
    branch or `next`, and any font file on every other branch. `glossary_only`: the font pages (PAGES) whose
    changes are only their generated glossary tables, which a release may make (True: the font page)."""
    ok = {GLOSSARY_PAGE} if glossary_only is True else set(glossary_only or ())
    if font_line(branch):
        # the version before's own page (site/v3.100/, snapshot.py), frozen by each candidate, goes with the release
        return [f for f in files if not _under(f, FONT_PATHS + SHARED_PATHS + RELEASE_EXTRA) and f not in ok
                and not snapshot.is_version_page(f)]
    return [f for f in files if _under(f, FONT_PATHS)]


def glossary_only(base: str, head: str | None, repo: Path = REPO, page: str = GLOSSARY_PAGE) -> bool:
    """`page` (a font page) at `head` (a commit; None: the working tree) differs from the merge base with
    `base` only in its generated glossary tables."""
    from . import glossary
    mb = git("merge-base", base, head or "HEAD", repo=repo)
    old = git("show", f"{mb}:{page}", repo=repo, check=False)
    new = git("show", f"{head}:{page}", repo=repo, check=False) if head else \
        (repo / page).read_text(encoding="utf-8") if (repo / page).exists() else ""
    # git() trims its output, so the committed page has lost its last newline and the working tree's hasn't
    return glossary.strip_generated(old).strip() == glossary.strip_generated(new).strip()


def generated_pages(files: list[str], base: str, head: str | None, repo: Path = REPO) -> set[str]:
    """The font pages among `files` that changed only in their generated glossary tables."""
    return {p for p in PAGES if p in files and glossary_only(base, head, repo, p)}


def parse_version(v: str) -> tuple[int, int]:
    if not VERSION_RE.fullmatch(v or ""):
        raise ReleaseError(f"A version looks like 3.200 (major, then a three-digit minor), not {v!r}.")
    major, minor = v.split(".")
    return int(major), int(minor)


def github_slug(repo: Path = REPO) -> str:
    """owner/name of the origin remote, from any of its URL forms."""
    url = git("remote", "get-url", "origin", repo=repo)
    m = re.search(r"[/:]([^/:]+)/([^/]+?)(?:\.git)?/?$", url)
    if not m:
        raise ReleaseError(f"can't tell the GitHub repository from {url}")
    return f"{m.group(1)}/{m.group(2)}"


def dirty_files(repo: Path = REPO) -> list[str]:
    """Files with changes not committed yet (new ones included)."""
    r = subprocess.run(["git", "status", "--porcelain", "-z", "--untracked-files=all"], cwd=repo, capture_output=True, text=True)
    if r.returncode != 0:
        raise ReleaseError(f"git status: {r.stderr.strip()}")
    out, parts = [], r.stdout.split("\0")
    i = 0
    while i < len(parts):
        entry = parts[i]
        if len(entry) > 3:
            out.append(entry[3:])
            if entry[0] in "RC":          # a rename: the old path follows
                i += 1
        i += 1
    return out


def current_branch(repo: Path = REPO) -> str:
    return git("rev-parse", "--abbrev-ref", "HEAD", repo=repo)


def rc_tags(version: str, repo: Path = REPO) -> list[str]:
    tags = git("tag", "--list", f"v{version}-rc.*", repo=repo).split()
    return sorted(tags, key=lambda t: int(t.rsplit(".", 1)[-1]) if t.rsplit(".", 1)[-1].isdigit() else 0)


def _ref(name: str, repo: Path) -> str | None:
    return git("rev-parse", "--verify", "--quiet", name, repo=repo, check=False) or None


def next_status(repo: Path = REPO) -> dict | None:
    """The `next` line as this copy last saw it (local refs only): its commit, when, and how many commits
    it holds that main hasn't (merges of main left out). None when there's no `next` yet."""
    ref = next((r for r in ("refs/remotes/origin/next", "refs/heads/next") if _ref(r, repo)), None)
    if not ref:
        return None
    main = next((r for r in ("refs/remotes/origin/main", "refs/heads/main") if _ref(r, repo)), None)
    ahead = int(git("rev-list", "--count", "--no-merges", f"{main}..{ref}", repo=repo, check=False) or 0) if main else 0
    return {"commit": git("rev-parse", "--short", ref, repo=repo), "date": git("log", "-1", "--format=%cI", ref, repo=repo),
            "subject": git("log", "-1", "--format=%s", ref, repo=repo), "ahead": ahead,
            "unpushed": bool(_ref("refs/heads/next", repo) and _ref("refs/remotes/origin/next", repo)
                             and git("rev-list", "--count", "origin/next..next", repo=repo, check=False) not in ("", "0"))}


def status(repo: Path = REPO) -> dict:
    """Where things stand, without touching the network."""
    branch = current_branch(repo)
    version = (repo / "builder" / "VERSION").read_text().strip() if (repo / "builder" / "VERSION").exists() else None
    release = branch[len(PREFIX):] if branch.startswith(PREFIX) else None
    tags = git("tag", "--list", "v*", "--sort=-creatordate", repo=repo).split()[:8]
    out = {"branch": branch, "release": release, "version": version, "dirty": dirty_files(repo), "tags": tags,
           "candidates": rc_tags(release, repo) if release else [], "repo": None, "next": next_status(repo),
           "open_releases": open_releases(repo),
           **queued_notes(release, repo)}
    try:
        out["repo"] = github_slug(repo)
    except ReleaseError:
        pass
    return out


def _merge_main(repo: Path, log: Log):
    """Merge origin/main into the branch you're on, for today's code. On a clash (both changed the same
    lines of a font file since they parted) nothing is merged, and the error names the files."""
    if subprocess.run(["git", "merge-base", "--is-ancestor", "origin/main", "HEAD"], cwd=repo).returncode == 0:
        return
    r = subprocess.run(["git", "merge", "--no-edit", "-m", f"Merge main into {current_branch(repo)}", "origin/main"],
                       cwd=repo, capture_output=True, text=True)
    if r.returncode != 0:
        clash = git("diff", "--name-only", "--diff-filter=U", repo=repo, check=False).splitlines()
        git("merge", "--abort", repo=repo, check=False)
        raise ReleaseError(f"main can't be merged into {current_branch(repo)}: "
                           + (f"{', '.join(clash[:6])} changed on both" if clash else (r.stderr or r.stdout).strip())
                           + ". Nothing was merged. Merge it by hand (docs/maintainers/releasing.md \"When main and Next clash\"), then try again.")
    log(f"merged main ({git('rev-parse', '--short', 'origin/main', repo=repo)}) in")


def _fetch(repo: Path, log: Log, tags: bool = False):
    log("fetching main and next from GitHub ...")
    git("fetch", "origin", "main", *(["--tags"] if tags else []), repo=repo)
    # no `next` on GitHub yet: the first Add to Next makes it
    if git("ls-remote", "--heads", "origin", NEXT, repo=repo, check=False):
        git("fetch", "origin", f"+refs/heads/{NEXT}:refs/remotes/origin/{NEXT}", repo=repo)


def next_start(repo: Path = REPO, log: Log = print) -> dict:
    """Switch to `next` (made from main the first time), up to date with GitHub and with main's code merged in.
    Font files saved and not committed (changes kept in Review before switching) come along: they're put
    aside, and brought back on next. Anything else not committed (code) stops the switch."""
    if current_branch(repo) == NEXT and dirty_files(repo):
        raise ReleaseError("Next has changes that aren't committed: Add them to Next, or put them aside, first.")
    dirty = dirty_files(repo)
    other = [f for f in dirty if not _under(f, FONT_PATHS)]
    if other:
        raise ReleaseError("Save and commit (or put aside) these first, switching to Next brings only font files along: "
                           + ", ".join(other[:6]) + (f" and {len(other) - 6} more" if len(other) > 6 else ""))
    if not dirty:
        return _next_start(repo, log)
    was = current_branch(repo)
    git("stash", "push", "--include-untracked", "-m", f"Switch to Next: saved changes from {was}", "--", *dirty, repo=repo)
    log(f"put aside {len(dirty)} saved file{'s' if len(dirty) != 1 else ''} to bring to Next")
    try:
        out = _next_start(repo, log)
    except Exception:
        if current_branch(repo) != was:
            git("switch", was, repo=repo, check=False)
        git("stash", "pop", repo=repo, check=False)
        raise
    # a new file here may already be on next (a glyph Next has, kept again from a draft): git won't bring
    # back an untracked file over one, so next's copy makes way and the saved one shows as a change to it
    new = git("ls-tree", "-r", "--name-only", "stash@{0}^3", repo=repo, check=False).splitlines() \
        if _ref("stash@{0}^3", repo) else []
    for f in new:
        if (repo / f).exists():
            (repo / f).unlink()
    r = subprocess.run(["git", "stash", "pop"], cwd=repo, capture_output=True, text=True)
    if r.returncode != 0:
        clash = git("diff", "--name-only", "--diff-filter=U", repo=repo, check=False).splitlines()
        # leave next as it was (the stash keeps everything): the files the pop touched, and the new ones it brought
        git("reset", "-q", "--merge", repo=repo, check=False)
        git("checkout", "HEAD", "--", *FONT_PATHS[:1], repo=repo, check=False)
        for f in new:
            if (repo / f).exists() and not git("ls-files", "--", f, repo=repo, check=False):
                (repo / f).unlink()
        raise ReleaseError("On Next now, but your saved changes clash with what Next has"
                           + (f" ({', '.join(clash[:6])})" if clash else "")
                           + ", likely because Next already has some of them. They're kept in git's stash and Next is left"
                           " as it was: Approve them again in Review (it now compares with Next's files, so only what's new"
                           " shows), Save, then git stash drop.")
    log(f"brought the {len(dirty)} saved file{'s' if len(dirty) != 1 else ''} along")
    return out


def _next_start(repo: Path, log: Log) -> dict:
    _fetch(repo, log)
    remote = _ref(f"refs/remotes/origin/{NEXT}", repo)
    if _ref(f"refs/heads/{NEXT}", repo):
        if current_branch(repo) != NEXT:
            git("switch", NEXT, repo=repo)
        if remote and subprocess.run(["git", "merge", "--ff-only", f"origin/{NEXT}"], cwd=repo, capture_output=True).returncode != 0:
            if subprocess.run(["git", "merge-base", "--is-ancestor", f"origin/{NEXT}", "HEAD"], cwd=repo).returncode != 0:
                raise ReleaseError("Your next and GitHub's have gone different ways. Bring them together by hand "
                                   "(git pull on the branch next), then try again.")
    else:
        git("switch", "-c", NEXT, f"origin/{NEXT}" if remote else "origin/main", repo=repo)
        log(f"made the branch {NEXT} from {'origin/' + NEXT if remote else 'origin/main'}")
    _merge_main(repo, log)
    return {"branch": NEXT, "commit": git("rev-parse", "--short", "HEAD", repo=repo)}


def check_build(repo: Path, out: Path, log: Log):
    """Build the font from the working tree: Add to Next pushes only a design that builds."""
    build_release_font(out, git("rev-parse", "--short", "HEAD", repo=repo), log)


def keep_next_font(built: Path, commit: str, font: Path | None = None):
    """Keep a font built from Next's `commit` as Next's font (NEXT_FONT). A build that wrote nothing keeps nothing."""
    font = font or NEXT_FONT
    if not built.exists():
        return
    font.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(built, font)
    font.with_suffix(".json").write_text(json.dumps({"commit": commit}))


def next_font(commit: str, font: Path | None = None) -> Path | None:
    """Next's font, if the one kept was built from `commit` (a full hash)."""
    font = font or NEXT_FONT
    try:
        return font if font.exists() and json.loads(font.with_suffix(".json").read_text())["commit"] == commit else None
    except (OSError, ValueError, KeyError):
        return None


def next_add(message: str = "", repo: Path = REPO, log: Log = print, push: bool = True,
             build: Callable[[Path, Path, Log], None] = check_build) -> dict:
    """Commit the saved design on `next` ("Next: <request titles>") once it builds, and push it. With nothing
    new (the requests' changes were in Next already), nothing is committed: `added` is False."""
    if current_branch(repo) != NEXT:
        raise ReleaseError(f"Switch to Next first: you're on {current_branch(repo)}.")
    _check_scope(repo, NEXT)
    git("add", "--", "builder/inputs", repo=repo)
    staged = bool(git("diff", "--cached", "--name-only", repo=repo))
    unpushed = not _ref(f"refs/remotes/origin/{NEXT}", repo) or \
        git("rev-list", "--count", f"origin/{NEXT}..HEAD", repo=repo, check=False) not in ("", "0")
    if not staged and not unpushed:
        log("Next already has every saved change: nothing to commit")
        return {"branch": NEXT, "commit": git("rev-parse", "--short", "HEAD", repo=repo),
                "date": git("log", "-1", "--format=%cI", repo=repo), "added": False}
    import tempfile
    with tempfile.TemporaryDirectory() as d:
        built = Path(d) / "JianZiPu.ttf"
        build(repo, built, log)
        if staged:
            git("commit", "-m", message.strip() or "Next: design changes", repo=repo)
            log("committed the design")
        keep_next_font(built, git("rev-parse", "HEAD", repo=repo))
    if push:
        log("pushing next to GitHub ...")
        git("push", "-u", "origin", NEXT, repo=repo)
    return {"branch": NEXT, "commit": git("rev-parse", "--short", "HEAD", repo=repo),
            "date": git("log", "-1", "--format=%cI", repo=repo), "added": True}


def build_tree_font(tree: Path, out: Path, commit: str, log: Log):
    """Build the font from a scratch worktree of this repository (its own builder code and inputs); the base font,
    which git doesn't keep, is linked in from this copy."""
    src = config.BUILDER_DIR / "src_font"
    (tree / "builder" / "src_font").mkdir(parents=True, exist_ok=True)
    for f in src.glob("*.ttf"):
        link = tree / "builder" / "src_font" / f.name
        if not link.exists():
            link.symlink_to(f)
    build_release_font(out, commit, log, builder_dir=tree / "builder")


def merge_into_next(source: str, repo: Path = REPO, log: Log = print, push: bool = True,
                    font: Callable[[Path, Path, str, Log], None] = build_tree_font) -> dict:
    """Bring `source` (a release branch, or origin/main after a release) into `next`, so Next stays "the release
    + what's held for the one after". Done in a scratch worktree: your own copy stays on its branch.
    Returns {"merged": True, "commit"}, {"merged": False, "why": …} when there's no Next or it has it already,
    or {"merged": False, "clash": [files]} when both changed the same lines (nothing is merged)."""
    import tempfile
    if current_branch(repo) == NEXT:
        return {"merged": False, "why": "you're on next"}
    if git("ls-remote", "--heads", "origin", NEXT, repo=repo, check=False):
        git("fetch", "origin", f"+refs/heads/{NEXT}:refs/remotes/origin/{NEXT}", repo=repo)
    local, remote = _ref(f"refs/heads/{NEXT}", repo), _ref(f"refs/remotes/origin/{NEXT}", repo)
    if not (local or remote):
        return {"merged": False, "why": "there's no Next yet"}
    ancestor = lambda a, b: subprocess.run(["git", "merge-base", "--is-ancestor", a, b], cwd=repo).returncode == 0
    if local and remote and not ancestor(remote, local):
        if not ancestor(local, remote):
            return {"merged": False, "why": "your next and GitHub's have gone different ways"}
        local = None                           # GitHub's is ahead: start from it
    base = local or remote
    if ancestor(source, base):
        return {"merged": False, "why": "Next has it already"}
    with tempfile.TemporaryDirectory() as d:
        tree = Path(d) / "next"
        git("worktree", "add", "--detach", str(tree), base, repo=repo)
        try:
            r = subprocess.run(["git", "merge", "--no-edit", "-m", f"Merge {source.replace('origin/', '')} into {NEXT}", source],
                               cwd=tree, capture_output=True, text=True)
            if r.returncode != 0:
                clash = git("diff", "--name-only", "--diff-filter=U", repo=tree, check=False).splitlines()
                git("merge", "--abort", repo=tree, check=False)
                log(f"Next wasn't brought up to date: {', '.join(clash) or (r.stderr or r.stdout).strip()} changed on both")
                return {"merged": False, "clash": clash or [(r.stderr or r.stdout).strip()]}
            head = git("rev-parse", "HEAD", repo=tree)
            built = Path(d) / "JianZiPu.ttf"
            try:                               # Next's font, for the online Builder and the page (a failed build: none)
                font(tree, built, head[:7], log)
                keep_next_font(built, head)
            except ReleaseError as e:
                log(f"Next's font wasn't built: {e}")
        finally:
            git("worktree", "remove", "--force", str(tree), repo=repo, check=False)
    git("update-ref", f"refs/heads/{NEXT}", head, repo=repo)
    if push:
        git("push", "origin", f"{NEXT}:{NEXT}", repo=repo)
    log(f"brought {source.replace('origin/', '')} into Next ({head[:7]})")
    return {"merged": True, "commit": head[:7]}


LINE_REF = re.compile(rf"{NEXT}|{PREFIX}\d+\.\d{{3}}")


def _blobs(repo: Path, specs: list[str]) -> list[bytes | None]:
    """The contents of `ref:path` specs, read in one git process (None for one that isn't there)."""
    r = subprocess.run(["git", "cat-file", "--batch"], cwd=repo, input="".join(s + "\n" for s in specs).encode(), capture_output=True)
    out, i = [], 0
    data = r.stdout
    for _ in specs:
        nl = data.index(b"\n", i)
        head = data[i:nl].split()
        if len(head) < 3 or head[-1] == b"missing":
            out.append(None)
            i = nl + 1
            continue
        size = int(head[2])
        out.append(data[nl + 1:nl + 1 + size])
        i = nl + 1 + size + 1
    return out


def line_files(ref: str, repo: Path = REPO) -> dict:
    """A line's font inputs as a branch here has them (Next, or a release branch): for the online Builder's line
    picker, which the Release screen puts online after Add to Next and Build candidate."""
    if not LINE_REF.fullmatch(ref or ""):
        raise ReleaseError(f"{ref!r} isn't Next or a release branch.")
    commit = _ref(f"refs/heads/{ref}", repo)
    if not commit:
        raise ReleaseError(f"There's no branch {ref} here.")
    svg_dir = "builder/inputs/svg/"
    names = [p for p in git("ls-tree", "-r", "--name-only", commit, svg_dir, repo=repo).splitlines() if p.endswith(".svg")]
    paths = ["builder/inputs/design.json", "builder/inputs/components.csv", "builder/VERSION", *names]
    blobs = _blobs(repo, [f"{commit}:{p}" for p in paths])
    if blobs[0] is None or blobs[1] is None:
        raise ReleaseError(f"{ref} has no design.json or components.csv.")
    return {"ref": ref, "commit": commit, "date": git("log", "-1", "--format=%cI", commit, repo=repo),
            "design": blobs[0].decode("utf-8"), "csv": blobs[1].decode("utf-8-sig"),
            "version": (blobs[2] or b"").decode().strip() or None,
            "svgs": {Path(p).stem: b.decode("utf-8") for p, b in zip(names, blobs[3:]) if b is not None}}


def line_font(ref: str, repo: Path = REPO) -> bytes | None:
    """The line's font: a release branch's own (its candidate's site/JianZiPu.ttf), Next's as last built here."""
    if not LINE_REF.fullmatch(ref or ""):
        raise ReleaseError(f"{ref!r} isn't Next or a release branch.")
    commit = _ref(f"refs/heads/{ref}", repo)
    if not commit:
        return None
    if ref == NEXT:
        f = next_font(commit)
        return f.read_bytes() if f else None
    return _blobs(repo, [f"{commit}:site/JianZiPu.ttf"])[0]


def open_releases(repo: Path = REPO) -> list[str]:
    """Versions with a release branch here that aren't released yet, oldest first."""
    out = []
    for b in git("for-each-ref", "--format=%(refname:short)", f"refs/heads/{PREFIX}", repo=repo).split():
        v = b[len(PREFIX):]
        if VERSION_RE.fullmatch(v) and not git("tag", "--list", f"v{v}", repo=repo):
            out.append(v)
    return sorted(out, key=parse_version)


def switch(branch: str, repo: Path = REPO, log: Log = print) -> dict:
    """Go back to a release branch you started (the Release screen's Switch to release …)."""
    if not (branch.startswith(PREFIX) and VERSION_RE.fullmatch(branch[len(PREFIX):])):
        raise ReleaseError(f"{branch} isn't a release branch.")
    if current_branch(repo) == branch:
        return {"branch": branch}
    if dirty_files(repo):
        raise ReleaseError(f"Save or put aside your changes first: switching to {branch} needs a clean copy.")
    if not _ref(f"refs/heads/{branch}", repo):
        raise ReleaseError(f"There's no branch {branch} here.")
    git("switch", branch, repo=repo)
    log(f"switched to {branch}")
    return {"branch": branch}


def start(version: str, repo: Path = REPO, log: Log = print) -> dict:
    """A release branch for `version`, from Next as it is on GitHub now (from main when there's no Next),
    with main's code merged in."""
    want = parse_version(version)
    if dirty_files(repo):
        raise ReleaseError("Save or put aside your changes first: a release starts from a clean copy.")
    _fetch(repo, log, tags=True)
    have = git("show", "origin/main:builder/VERSION", repo=repo, check=False).strip() or "0.000"
    if want <= parse_version(have):
        raise ReleaseError(f"The font on main is already version {have}; a new release needs a higher number.")
    branch = f"{PREFIX}{version}"
    if git("rev-parse", "--verify", "--quiet", f"refs/heads/{branch}", repo=repo, check=False):
        raise ReleaseError(f"The branch {branch} already exists. Switch to it to carry on with that release.")
    if git("tag", "--list", f"v{version}", repo=repo):
        raise ReleaseError(f"v{version} has already been released.")
    base = f"origin/{NEXT}" if _ref(f"refs/remotes/origin/{NEXT}", repo) else "origin/main"
    git("switch", "-c", branch, base, repo=repo)
    log(f"started {branch} from {base} ({git('rev-parse', '--short', 'HEAD', repo=repo)})")
    try:
        _merge_main(repo, log)
    except ReleaseError:
        git("switch", "-", repo=repo, check=False)
        git("branch", "-D", branch, repo=repo, check=False)
        raise
    return {"branch": branch}


def _check_scope(repo: Path, branch: str):
    committed = git("diff", "--name-only", "origin/main...HEAD", repo=repo).splitlines()
    files = sorted(set(committed + dirty_files(repo)))
    bad = scope(files, branch, generated_pages(files, "origin/main", None, repo) if font_line(branch) else ())
    if bad:
        raise ReleaseError(f"{'Next' if branch == NEXT else 'A release branch'} carries only font files, and these aren't: "
                           + ", ".join(bad[:8]) + (" …" if len(bad) > 8 else "")
                           + ". Builder code goes to main on its own branch.")


def pull_glossary(repo: Path = REPO, log: Log = print) -> bool:
    """Copy the glossary published from the Builder (it's kept online, apart from the font) into
    site/glossary.json, so the page file's tables are written from it; True when the file changed.
    A page with no Supabase address, nothing published yet, or no network leaves the file as it is."""
    from . import glossary
    page, sections = repo / GLOSSARY_PAGE, repo / GLOSSARY_FILE
    if not (page.exists() and sections.exists()):
        return False
    url = glossary.supabase_url(page.read_text(encoding="utf-8"))
    if not url:
        return False
    try:
        got = glossary.pull(sections, url)
    except glossary.GlossaryError as e:
        log(f"the published glossary wasn't fetched ({e}): the page keeps the glossary in site/glossary.json")
        return False
    if got is None:
        log("no glossary has been published from the Builder yet: the page keeps the one in site/glossary.json")
    return bool(got)


def regenerate_glossary(repo: Path = REPO) -> bool:
    """Rewrite the glossary tables of the font page (and of the next release's page, while there is one)
    from site/glossary.json and components.csv; True when they changed."""
    from . import glossary
    sections = repo / GLOSSARY_FILE
    pages = [repo / p for p in PAGES if (repo / p).exists()]
    if not (pages and sections.exists()):
        return False
    changed = False
    for page in pages:
        try:
            changed = glossary.write(page, repo / "builder" / "inputs" / "components.csv", sections) or changed
        except glossary.GlossaryError as e:
            raise ReleaseError(f"The glossary on {page.relative_to(repo)} can't be made from site/glossary.json and components.csv: {e}") from e
    return changed


def queued_notes(release: str | None = None, repo: Path = REPO) -> dict:
    """What the next candidate's changelog entry starts from: the lines code changes queued under
    Unreleased, and on a release branch the entry its last candidate wrote (which took the lines
    queued until then)."""
    cl = repo / "CHANGELOG.md"
    text = cl.read_text() if cl.exists() else ""
    return {"unreleased": changelog_section(text, "Unreleased"),
            "previous_notes": changelog_section(text, release) if release else ""}


def changelog_with(text: str, version: str, notes: str, date: str) -> str:
    """CHANGELOG.md with the section for `version` written (replaced if it is there already) under
    the title and an emptied Unreleased section: its lines are in `notes` (queued_notes)."""
    head = f"## [{version}] - {date}"
    body = notes.strip()
    section = f"{head}\n\n{body}\n" if body else f"{head}\n"
    lines = text.splitlines(keepends=True)
    out, i, done = [], 0, False
    while i < len(lines):
        if re.match(rf"## \[{re.escape(version)}\]", lines[i]):
            out.append(section + "\n")
            i += 1
            while i < len(lines) and not lines[i].startswith("## "):
                i += 1
            done = True
            continue
        out.append(lines[i])
        if lines[i].lower().startswith("## [unreleased]"):
            out.append("\n")
            i += 1
            while i < len(lines) and not lines[i].startswith("## "):
                i += 1
            continue
        i += 1
    if done:
        return "".join(out)
    # first version heading that isn't Unreleased: the new section goes just above it
    for j, line in enumerate(out):
        if line.startswith("## ") and not line.lower().startswith("## [unreleased]"):
            return "".join(out[:j]) + section + "\n" + "".join(out[j:])
    return "".join(out).rstrip("\n") + "\n\n" + section


def build_release_font(out: Path, source_commit: str, log: Log = print, builder_dir: Path | None = None):
    log(f"building the font ({source_commit}) ...")
    r = subprocess.run([sys.executable, "-m", "jzpbuild", "-o", str(out), "--fea-out", "", "--source-commit", source_commit],
                       cwd=builder_dir or config.BUILDER_DIR, capture_output=True, text=True)
    out = (r.stdout + r.stderr).splitlines()
    for line in out[-3:] if r.returncode == 0 else out[-40:]:
        log("  " + line)
    if r.returncode != 0:
        raise ReleaseError("The font did not build; the log below has the build's last lines.")


MAX_FAILURE_LINES = 150


def test_failures(output: str) -> tuple[list[str], list[str]]:
    """From pytest's output (-rf): the failed tests' ids, and the FAILURES section (each test's
    assertion and captured output), so the Release screen can say what failed."""
    lines = output.splitlines()
    failed = [l.split(" ", 1)[1].split(" - ")[0] for l in lines if l.startswith(("FAILED ", "ERROR "))]
    start = next((i for i, l in enumerate(lines) if re.match(r"=+ (FAILURES|ERRORS) =+", l)), None)
    end = next((i for i, l in enumerate(lines) if re.match(r"=+ short test summary info =+", l)), len(lines))
    details = lines[start + 1:end] if start is not None else []
    if len(details) > MAX_FAILURE_LINES:
        details = details[:MAX_FAILURE_LINES] + [f"… {len(details) - MAX_FAILURE_LINES} more lines: run `cd builder && python3 -m pytest tests -q` to see them all"]
    return failed, details


# settings the local Builder reads from builder/.env that a test run must not see: with them, tests that are
# meant to stay on this machine would read the real published glossary from Supabase
NOT_FOR_TESTS = ("SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_KEY")


def run_tests(log: Log = print):
    log("running the builder tests ...")
    env = {k: v for k, v in os.environ.items() if k not in NOT_FOR_TESTS}
    r = subprocess.run([sys.executable, "-m", "pytest", "tests", "-q", "-rf", "--tb=short"],
                       cwd=config.BUILDER_DIR, capture_output=True, text=True, env=env)
    log("  " + ((r.stdout.strip().splitlines() or [""])[-1]))
    if r.returncode == 0:
        return
    failed, details = test_failures(r.stdout + r.stderr)
    for t in failed:
        log(f"  FAILED {t}")
    for line in details:
        log("  " + line)
    names = ", ".join(t.split("::")[-1] for t in failed) or "see the log"
    raise ReleaseError(f"The builder tests failed ({names}); fix them before building a candidate. The log below has the details.")


def candidate(notes: str, message: str = "", repo: Path = REPO, log: Log = print, push: bool = True,
              build: Callable[[Path, str, Log], None] = build_release_font, tests: Callable[[Log], None] = run_tests,
              today: str | None = None, glossary: Callable[[Path, Log], bool] = pull_glossary,
              frozen: Callable[[str, str], dict | None] = snapshot.published_for,
              next_font: Callable[[Path, Path, str, Log], None] = build_tree_font) -> dict:
    """Commit the design on the release branch, build the font into site/, run the tests, write the
    version and the changelog, and tag the next release candidate. The page file's glossary is the one
    published from the Builder (`glossary` fetches it), written with this release's spellings.
    The tests run on the font just built: tests that type with site/JianZiPu.ttf need the font that
    goes with the release's spellings, not the last release's. Tests that fail leave the design
    committed and the font built (both in scope); the next candidate goes on from there."""
    branch = current_branch(repo)
    if not branch.startswith(PREFIX):
        raise ReleaseError(f"Start a release first: you're on {branch}, not a {PREFIX}… branch.")
    version = branch[len(PREFIX):]
    parse_version(version)
    _check_scope(repo, branch)
    if glossary(repo, log):
        log("took the published glossary into site/glossary.json")
    if regenerate_glossary(repo):
        log("updated the glossary on the font page")
    # the design, the pages, and a shaping golden you replaced because its differences are intended
    git("add", "--", "builder/inputs", *[p for p in (*PAGES, GLOSSARY_FILE, GOLDEN) if (repo / p).exists()], repo=repo)
    if git("diff", "--cached", "--name-only", repo=repo):
        git("commit", "-m", message.strip() or f"{version}: design changes for the release", repo=repo)
        log("committed the design")
    source = git("rev-parse", "--short", "HEAD", repo=repo)
    (repo / "builder" / "VERSION").write_text(version + "\n")
    build(repo / "site" / "JianZiPu.ttf", source, log)
    # the glossary again with the font just built: what it sets vertically by itself needs no colon on the page
    if regenerate_glossary(repo):
        log("updated the glossary on the font page for the new font")
    tests(log)
    date = today or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    slug = github_slug(repo)
    (repo / "site" / "version.json").write_text(json.dumps(
        {"version": version, "date": date, "notes_url": f"https://github.com/{slug}/releases/tag/v{version}"}, indent=2) + "\n")
    cl = repo / "CHANGELOG.md"
    cl.write_text(changelog_with(cl.read_text() if cl.exists() else "# Changelog\n", version, notes, date))
    # the released version is frozen now, as main has it (its page, its font, the glossary last published for it):
    # jianzipufont.com/v<that version> from the day this release is out; this one's address shows the live page
    git("fetch", "origin", "main", repo=repo, check=False)      # main as it is now: the page visitors see
    prev = snapshot.released_version(repo, "origin/main")
    main_page = snapshot.read_file(repo, GLOSSARY_PAGE, "origin/main")
    if prev and prev != version and main_page is not None:
        try:
            snapshot.write(prev, repo=repo, ref="origin/main", published=frozen(main_page.decode("utf-8"), prev))
        except snapshot.SnapshotError as e:
            raise ReleaseError(f"{prev}'s page can't be frozen: {e}") from e
        log(f"froze {prev}'s page: {snapshot.url(prev)}")
    if (repo / "site").is_dir():
        snapshot.redirect_current(version, repo)
    n = len(rc_tags(version, repo)) + 1
    tag = f"v{version}-rc.{n}"
    git("add", "--", "builder/VERSION", "site/JianZiPu.ttf", "site/version.json", "CHANGELOG.md",
        *[p for p in (*PAGES, snapshot.REDIRECTS, *([snapshot.folder(prev)] if prev else [])) if (repo / p).exists()], repo=repo)
    git("commit", "-m", f"{tag}: JianZiPu {version}, release candidate {n}", repo=repo)
    git("tag", "-a", tag, "-m", f"JianZiPu {version}, release candidate {n}", repo=repo)
    log(f"tagged {tag}")
    if push:
        log("pushing to GitHub ...")
        git("push", "-u", "origin", branch, repo=repo)
        git("push", "origin", tag, repo=repo)
    # Next stays this candidate + what's held for the release after (a clash leaves Next as it was: say so)
    nxt = merge_into_next(branch, repo, log, push, next_font)
    return {"tag": tag, "version": version, "branch": branch, "next": nxt,
            "pr_url": f"https://github.com/{slug}/compare/main...{branch}?expand=1",
            "release_url": f"https://github.com/{slug}/releases/tag/{tag}"}


def publish(version: str | None = None, repo: Path = REPO, log: Log = print, push: bool = True,
            next_font: Callable[[Path, Path, str, Log], None] = build_tree_font) -> dict:
    """After the release PR is merged: tag main as the release (the tag's workflow publishes it)."""
    branch = current_branch(repo)
    version = version or (branch[len(PREFIX):] if branch.startswith(PREFIX) else None)
    if not version:
        raise ReleaseError("Which release? Switch to its release branch, or name the version.")
    parse_version(version)
    log("fetching main from GitHub ...")
    git("fetch", "origin", "main", "--tags", repo=repo)
    if git("tag", "--list", f"v{version}", repo=repo):
        raise ReleaseError(f"v{version} is already released.")
    cands = rc_tags(version, repo)
    if not cands:
        raise ReleaseError(f"There is no release candidate for {version} yet. Build one first.")
    last = cands[-1]
    merged = subprocess.run(["git", "merge-base", "--is-ancestor", last, "origin/main"], cwd=repo).returncode == 0
    if not merged:
        raise ReleaseError(f"{last} isn't on main yet: merge the release pull request on GitHub first.")
    moved = git("diff", "--name-only", last, "origin/main", "--", *FONT_PATHS, repo=repo)
    if moved:
        raise ReleaseError(f"Font files changed on main after {last} ({', '.join(moved.splitlines()[:4])}). "
                           "Build a new candidate so the release is exactly what testers tried.")
    tag = f"v{version}"
    git("tag", "-a", tag, "origin/main", "-m", f"JianZiPu {version}", repo=repo)
    log(f"tagged {tag} on main")
    if push:
        git("push", "origin", tag, repo=repo)
        log("pushed: GitHub publishes the release")
    nxt = merge_into_next("origin/main", repo, log, push, next_font)
    if not dirty_files(repo):
        git("switch", "main", repo=repo)
        git("merge", "--ff-only", "origin/main", repo=repo, check=False)
    slug = github_slug(repo)
    return {"tag": tag, "version": version, "release_url": f"https://github.com/{slug}/releases/tag/{tag}", "next": nxt}


def changelog_section(text: str, version: str) -> str:
    """The body of one version's CHANGELOG section (empty if there is none)."""
    m = re.search(rf"^## \[{re.escape(version)}\][^\n]*\n(.*?)(?=^## |\Z)", text, re.S | re.M)
    return m.group(1).strip() if m else ""


def tag_notes(tag: str, repo: Path = REPO) -> str:
    """For the release workflow: refuse a tag that doesn't match the version in the files it
    points at, and return the release notes (its CHANGELOG section)."""
    m = re.fullmatch(r"v(\d+\.\d{3})(-rc\.\d+)?", tag)
    if not m:
        raise ReleaseError(f"{tag} isn't a release tag (v3.200 or v3.200-rc.1)")
    version = m.group(1)
    have = (repo / "builder" / "VERSION").read_text().strip()
    site = json.loads((repo / "site" / "version.json").read_text()).get("version") if (repo / "site" / "version.json").exists() else None
    if have != version or site != version:
        raise ReleaseError(f"{tag} points at files for version {have} (site/version.json: {site}); build the release with the Release screen")
    cl = repo / "CHANGELOG.md"
    body = changelog_section(cl.read_text(), version) if cl.exists() else ""
    pre = "This is a release candidate: a test version of the next font. " if m.group(2) else ""
    # a release links its own page: the live page while it's the newest, frozen when the next one is out
    page = f"\n\nThis version's page, with its glossary: {snapshot.url(version)}" if not m.group(2) else ""
    return f"{pre}{body}{page}\n\nDownload JianZiPu.ttf below, or from https://jianzipufont.com.".strip() + "\n"


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="jzpbuild.release", description=__doc__.split("\n\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("status")
    sub.add_parser("next-start")
    p = sub.add_parser("switch")
    p.add_argument("branch", help="release/<version>")
    p = sub.add_parser("next-add")
    p.add_argument("--message", type=str, default="", help='commit message, "Next: <request titles>"')
    p.add_argument("--no-push", action="store_true")
    p = sub.add_parser("start")
    p.add_argument("version")
    p = sub.add_parser("candidate")
    p.add_argument("--notes", type=str, default=None, help="a Markdown file with this version's changelog entry")
    p.add_argument("--message", type=str, default="", help="commit message for the design changes")
    p.add_argument("--no-push", action="store_true")
    p = sub.add_parser("publish")
    p.add_argument("version", nargs="?")
    p.add_argument("--no-push", action="store_true")
    p = sub.add_parser("notes", help="check a tag against the files and print its release notes (CI)")
    p.add_argument("tag")
    p = sub.add_parser("scope", help="list files this branch may not change (CI)")
    p.add_argument("--base", default="origin/main")
    p.add_argument("--head", default="HEAD")
    p.add_argument("--branch", required=True)
    args = ap.parse_args(argv)
    try:
        if args.cmd == "status":
            print(json.dumps(status(), indent=2))
        elif args.cmd == "next-start":
            print(json.dumps(next_start(), indent=2))
        elif args.cmd == "switch":
            print(json.dumps(switch(args.branch), indent=2))
        elif args.cmd == "next-add":
            print(json.dumps(next_add(args.message, push=not args.no_push), indent=2))
        elif args.cmd == "start":
            start(args.version)
        elif args.cmd == "candidate":
            notes = Path(args.notes).read_text() if args.notes else ""
            print(json.dumps(candidate(notes, args.message, push=not args.no_push), indent=2))
        elif args.cmd == "publish":
            print(json.dumps(publish(args.version, push=not args.no_push), indent=2))
        elif args.cmd == "notes":
            sys.stdout.write(tag_notes(args.tag))
        elif args.cmd == "scope":
            files = git("diff", "--name-only", f"{args.base}...{args.head}").splitlines()
            bad = scope(files, args.branch, generated_pages(files, args.base, args.head) if font_line(args.branch) else ())
            kind = "a release branch or next may change only font files" if font_line(args.branch) else \
                "font files change only through a release branch (release/<version>)"
            for f in bad:
                print(f"::error file={f}::{kind}")
            print(f"{len(files)} files changed; {len(bad)} outside scope ({kind}).")
            return 1 if bad else 0
    except ReleaseError as e:
        print(f"error: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
