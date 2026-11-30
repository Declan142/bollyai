"""India availability records and the gate that reads them.

A page may name an India streaming home only from a dated, first-party record. These tests
lock the record schema (through the same validator the build uses), the expiry rule, the
title rule and the templates that used to assert availability from a bare platform field.
"""

from __future__ import annotations

import json
import re
import subprocess
from datetime import date
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
RECORDS = sorted((ROOT / "data" / "availability" / "in").glob("*.json"))
CORE = (ROOT / "site" / "lib" / "availability-core.mjs").as_uri()


def node(expr: str):
    code = f"import * as c from {json.dumps(CORE)}; console.log(JSON.stringify({expr}));"
    done = subprocess.run(["node", "--input-type=module", "-e", code], capture_output=True, text=True, check=True)
    return json.loads(done.stdout)


def good(**over):
    rec = {
        "slug": "x",
        "country": "IN",
        "status": "confirmed",
        "home": {"service": "Netflix", "access": "subscription", "seasons_listed": 2},
        "checks": [
            {
                "service": "Netflix",
                "url": "https://www.netflix.com/in/title/1",
                "fetched_on": "2026-12-01",
                "method": "page read",
                "result": "listed",
                "page_says": "2 Seasons",
            }
        ],
        "checked_on": "2026-12-01",
    }
    rec.update(over)
    return rec


NOW = "Date.parse('2026-12-02T00:00:00Z')"


def errors(rec):
    return node(f"c.recordErrors({json.dumps(rec)}, 'x', {NOW})")


def test_records_exist():
    assert RECORDS


@pytest.mark.parametrize("path", RECORDS, ids=lambda p: p.stem)
def test_every_record_is_valid_and_has_a_series(path):
    rec = json.loads(path.read_text(encoding="utf-8"))
    assert node(f"c.recordErrors({json.dumps(rec)}, {json.dumps(path.stem)})") == []
    assert (ROOT / "data" / "series" / path.name).exists()
    for check in rec["checks"]:
        assert date.fromisoformat(check["fetched_on"]) <= date.today()


def test_good_record_passes():
    assert errors(good()) == []


@pytest.mark.parametrize(
    "url",
    [
        "https://www.justwatch.com/in/tv-show/x",
        "https://www.netflix.com/title/1",
        "https://www.hotstar.com/us/shows/x/1",
        "https://www.netflix.com.evil.example/in/title/1",
        "https://en.wikipedia.org/wiki/X",
    ],
)
def test_non_first_party_urls_fail(url):
    rec = good()
    rec["checks"][0]["url"] = url
    assert errors(rec)


def test_undated_future_and_unlisted_records_fail():
    for key, value in [("fetched_on", None), ("fetched_on", "2027-01-01"), ("result", "not_available_notice"), ("page_says", "")]:
        rec = good()
        rec["checks"][0][key] = value
        assert errors(rec), key
    assert errors(good(home=None))
    assert errors(good(status="unconfirmed", home=None))


def test_newer_contradiction_and_wrong_show_fail():
    rec = good()
    rec["checks"].append({**rec["checks"][0], "fetched_on": "2026-12-02", "result": "not_available_notice"})
    rec["checked_on"] = "2026-12-02"
    assert errors(rec)
    assert node(f"c.confirmedHome({json.dumps(rec)}, {NOW})") is None
    rec = good(slug="succession", home={"service": "JioHotstar", "access": "subscription", "seasons_listed": 1})
    rec["checks"][0].update(service="JioHotstar", url="https://www.hotstar.com/in/shows/the-bear/1")
    assert any("another show" in e for e in node(f"c.recordErrors({json.dumps(rec)}, 'succession', {NOW})"))


def test_confirmation_expires():
    rec = json.dumps(good())
    assert node(f"c.confirmedHome({rec}, {NOW})")["service"] == "Netflix"
    assert node(f"c.confirmedHome({rec}, Date.parse('2027-07-01T00:00:00Z'))") is None


@pytest.mark.parametrize(
    "platform, changes",
    [("ABC", True), ("BBC One / Netflix", True), ("Max", True), ("JioHotstar", True), ("Netflix", False)],
)
def test_title_rule_with_a_netflix_record(platform, changes):
    assert bool(node(f"c.titleProblem({json.dumps(platform)}, {json.dumps(good())}, {NOW})")) is changes


def test_title_stays_when_only_unverified():
    for platform in ["Netflix", "Prime Video", "Apple TV+", "JioHotstar", "HBO Max", "MGM+"]:
        assert node(f"c.titleProblem({json.dumps(platform)}, null, {NOW})") is None


def test_templates_no_longer_assert_from_the_platform_field():
    files = [
        ROOT / "site/app/series/[slug]/where-to-watch/page.tsx",
        ROOT / "site/lib/series.ts",
        ROOT / "site/lib/jsonld.ts",
        ROOT / "site/components/AskClient.tsx",
    ]
    for path in files:
        text = path.read_text(encoding="utf-8")
        assert not re.search(r"streams on (<strong>)?\{?\$?\{?(series\.platform|plat\b|rec\.p\b)", text), path
    assert not (ROOT / "site/lib/platforms.ts").exists()
