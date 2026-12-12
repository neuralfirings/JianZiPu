"""Shared by every test: nothing here talks to Supabase.

The local Builder reads builder/.env (SUPABASE_URL and the anon key, for the Review and Release
screens) into its environment, and a release candidate runs these tests from it. With SUPABASE_URL
set, glossary.supabase_url() would point tests that mean to stay on this machine at the real
published glossary. release.run_tests() leaves those settings out too; this covers a plain
`python3 -m pytest` from a shell that has them.
"""

import pytest


@pytest.fixture(autouse=True)
def _no_supabase(monkeypatch):
    for k in ("SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_KEY"):
        monkeypatch.delenv(k, raising=False)
