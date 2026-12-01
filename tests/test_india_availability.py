"""India availability records and the gate that reads them.

A page may name an India streaming home only from a dated, first-party record, and only as far as a logged-out page read goes. These tests
lock the record schema (through the same validator the build uses), the expiry rule, the
title rule and the templates that used to assert availability from a bare platform field.
"""

from __future__ import annotations

import json
import re
import subprocess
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
        "status": "title_page",
        "service": "Netflix",
        "season_scope": {"confirmed": None, "shown_on_page": [1, 2]},
        "plan": {"confirmed": None, "page_cta": "Join now"},
        "languages_shown": {"audio": ["English"], "subtitles": None},
        "checks": [
            {
                "service": "Netflix",
                "url": "https://www.netflix.com/in/title/1",
                "fetched_at": "2026-12-01T00:45+05:30",
                "method": "logged-out page read",
                "result": "title_page",
                "page_says": "Season tabs 1 to 2",
            }
        ],
    }
    rec.update(over)
    return rec


NOW = "Date.parse('2026-12-03T00:00:00Z')"


def errors(rec, slug="x"):
    return node(f"c.recordErrors({json.dumps(rec)}, {json.dumps(slug)}, {NOW})")


def test_records_exist():
    assert RECORDS


@pytest.mark.parametrize("path", RECORDS, ids=lambda p: p.stem)
def test_every_record_is_valid_and_has_a_series(path):
    rec = json.loads(path.read_text(encoding="utf-8"))
    assert node(f"c.recordErrors({json.dumps(rec)}, {json.dumps(path.stem)})") == []
    assert (ROOT / "data" / "series" / path.name).exists()


def test_good_record_passes():
    assert errors(good()) == []


@pytest.mark.parametrize(
    "url",
    [
        "https://www.netflix.com/in/",
        "https://www.justwatch.com/in/tv-show/x",
        "https://www.netflix.com/title/1",
        "https://www.hotstar.com/us/shows/x/1",
        "https://www.netflix.com.evil.example/in/title/1",
    ],
)
def test_generic_or_non_first_party_urls_fail(url):
    rec = good()
    rec["checks"][0]["url"] = url
    assert errors(rec)


@pytest.mark.parametrize(
    "over",
    [
        {"season_scope": {"confirmed": [1], "shown_on_page": [1]}},
        {"season_scope": None},
        {"plan": {"confirmed": "base", "page_cta": "Join now"}},
        {"plan": None},
        {"status": "confirmed"},
        {"status": "unconfirmed"},
        {"languages_shown": {"audio": [], "subtitles": None}},
        {"service": "JioHotstar"},
    ],
)
def test_access_claims_and_missing_scope_fail(over):
    assert errors(good(**over))


@pytest.mark.parametrize("key", ["season_scope", "plan", "languages_shown", "checks"])
def test_required_fields(key):
    rec = good()
    del rec[key]
    assert errors(rec)


def test_undated_future_and_unlisted_checks_fail():
    for key, value in [("fetched_at", None), ("fetched_at", "2026-12-01"), ("fetched_at", "2027-01-01T00:00+05:30"), ("result", "no_title_page"), ("page_says", "")]:
        rec = good()
        rec["checks"][0][key] = value
        assert errors(rec), key


def test_newer_contradiction_and_wrong_show_fail():
    rec = good()
    rec["checks"].append({**rec["checks"][0], "fetched_at": "2026-12-02T00:00+05:30", "result": "not_available_notice"})
    assert errors(rec)
    assert node(f"c.titlePage({json.dumps(rec)}, {NOW})") is None
    rec = good(slug="succession", service="JioHotstar")
    rec["checks"][0].update(service="JioHotstar", url="https://www.hotstar.com/in/shows/the-bear/1")
    assert any("another show" in e for e in errors(rec, "succession"))


def test_title_page_read_expires():
    rec = json.dumps(good())
    assert node(f"c.titlePage({rec}, {NOW})")["service"] == "Netflix"
    assert node(f"c.titlePage({rec}, Date.parse('2027-07-01T00:00:00Z'))") is None


@pytest.mark.parametrize("platform, keeps", [("Netflix", True), ("ABC", False), ("BBC One / Netflix", False), ("JioHotstar", False)])
def test_title_keeps_a_service_only_with_its_own_title_page(platform, keeps):
    assert node(f"c.titleMayNameService({json.dumps(platform)}, {json.dumps(good())}, {NOW})") is keeps


@pytest.mark.parametrize("platform", ["ABC", "Netflix", "Prime Video", "Apple TV+", "JioHotstar", "HBO Max", "MGM+"])
def test_title_never_names_a_service_without_a_fresh_record(platform):
    assert node(f"c.titleMayNameService({json.dumps(platform)}, null, {NOW})") is False
    late = "Date.parse('2027-07-01T00:00:00Z')"
    assert node(f"c.titleMayNameService({json.dumps(platform)}, {json.dumps(good())}, {late})") is False


@pytest.mark.parametrize("word", ["JustWatch", "IMDb 8.2", "Letterboxd", "TMDB", "themoviedb.org"])
def test_aggregator_mentions_fail(word):
    rec = good()
    rec["checks"][0]["page_says"] = f"Season tabs 1 to 2, {word}"
    assert any("banned aggregator" in e for e in errors(rec))


def test_same_moment_contradiction_voids_the_title_page():
    rec = good()
    for order in (1, 0):
        contra = {**good()["checks"][0], "result": "not_available_notice"}
        rec["checks"] = [good()["checks"][0]]
        rec["checks"].insert(order, contra)
        assert errors(rec)
        assert node(f"c.titlePage({json.dumps(rec)}, {NOW})") is None


LINT = ROOT / "site" / "scripts" / "assert-india-availability.mjs"
WTW = (
    '<html><head><title>{title}</title><meta property="og:title" content="{og}"/><meta name="twitter:title" content="{tw}"/>{head}</head>'
    "<body><h1>{h1}</h1><p>{body}</p></body></html>"
)
NEUTRAL = {"title": "Where to Watch X in India? Not Confirmed Yet", "h1": "Where to Watch X in India", "head": "", "body": "We have not confirmed where X streams in India."}
PAGE_BODY = 'A <a href="https://www.netflix.com/in/title/1">title page</a> exists on Netflix in India. Seasons are not confirmed.'
NET = {"series": {"x": {"qid": "Q1", "networks": ["AMC"], "seasons_total": 1}}}


def wtw(**over):
    fields = {**NEUTRAL, **over}
    fields.setdefault("og", fields["title"])
    fields.setdefault("tw", fields["title"])
    return WTW.format(**fields)


def series_json(title="X", platform="Netflix", origin="United States"):
    return json.dumps({"title": {"value": title}, "origin": origin, "platform": {"value": platform}})


def run_lint(tmp_path, rel="where-to-watch/index.html", html=None, record=None, known=None, series=None, more=None, others=None):
    for d in ("data/series", "data/availability/in", "site"):
        (tmp_path / d).mkdir(parents=True)
    (tmp_path / "data/availability/original-network.json").write_text(json.dumps(NET))
    (tmp_path / "data/series/x.json").write_text(series or series_json())
    for slug, text in (others or {}).items():
        (tmp_path / f"data/series/{slug}.json").write_text(text)
    for path, text in (more or {}).items():
        (tmp_path / "site/out" / path).parent.mkdir(parents=True, exist_ok=True)
        (tmp_path / "site/out" / path).write_text(text)
    if record:
        (tmp_path / "data/availability/in/x.json").write_text(json.dumps(record))
    if known:
        (tmp_path / "data/availability/known-claims.json").write_text(json.dumps({"pages": known}))
    page = tmp_path / "site/out/series/x" / rel
    page.parent.mkdir(parents=True, exist_ok=True)
    page.write_text(html or wtw())
    return subprocess.run(["node", str(LINT)], cwd=tmp_path / "site", capture_output=True, text=True)


def test_lint_passes_a_neutral_page(tmp_path):
    assert run_lint(tmp_path).returncode == 0


@pytest.mark.parametrize(
    "rel, over",
    [
        ("where-to-watch/index.html", {"title": "Where to Watch X in India - Stream on Netflix"}),
        ("where-to-watch/index.html", {"title": "Where to Watch X in India - On Netflix, Seasons Not Confirmed"}),
        ("where-to-watch/index.html", {"title": "Where to Watch X in India? Netflix, Seasons TBC"}),
        ("where-to-watch/index.html", {"title": "Where to Watch X in India - What Is Confirmed"}),
        ("where-to-watch/index.html", {"title": "Where to Watch X in India? Not Confirmed"}),
        ("where-to-watch/index.html", {"title": "Where to Watch X in India? Not Confirmed Yet | BollyAI"}),
        ("where-to-watch/index.html", {"og": "Where to Watch X in India"}),
        ("where-to-watch/index.html", {"tw": "Where to Watch X in India"}),
        ("where-to-watch/index.html", {"h1": "Where to Watch Y in India"}),
        ("where-to-watch/index.html", {"h1": ""}),
        ("where-to-watch/index.html", {"body": "A page about X."}),
        ("where-to-watch/index.html", {"head": '<meta name="description" content="X streams on Netflix in India.">'}),
        ("where-to-watch/index.html", {"body": NEUTRAL["body"] + " A title page for X exists on Netflix in India."}),
        ("index.html", {"body": "X <strong>streams on</strong> <b>Netflix</b> in India."}),
        ("index.html", {"head": '<script type="application/ld+json">{"text":"X streams on ABC in India."}</script>'}),
        ("s1/index.html", {"body": "Season 1 is a MUST-WATCH. 6 episodes on ABC from 1 May 2020."}),
        ("s1/e1/index.html", {"body": "Premiered on FX (Disney+ Hotstar in India)."}),
        ("explainer/a/index.html", {"body": "X is on Amazon Prime Video India."}),
        ("explainer/a/index.html", {"body": "Per JustWatch, yes."}),
        ("ending-explained/index.html", {"body": "Now on JioHotstar India."}),
    ],
)
def test_lint_fails_rendered_claims(tmp_path, rel, over):
    done = run_lint(tmp_path, rel, wtw(**over))
    assert done.returncode == 1 and "problem(s)" in done.stderr, done.stdout + done.stderr


@pytest.mark.parametrize(
    "platform, state, code",
    [
        ("Netflix", "Netflix, Seasons TBC", 0),
        ("Netflix", "JioHotstar, Seasons TBC", 1),
        ("Netflix", "Stream on Netflix", 1),
        ("Netflix", "Not Confirmed Yet", 1),
        ("Netflix", "Seasons Not Confirmed", 1),
        ("ABC", "Seasons Not Confirmed", 0),
        ("ABC", "Netflix, Seasons TBC", 1),
        ("ABC", "Not Confirmed Yet", 1),
    ],
)
def test_lint_title_with_a_title_page(tmp_path, platform, state, code):
    html = wtw(title=f"Where to Watch X in India? {state}", body=PAGE_BODY)
    done = run_lint(tmp_path, html=html, record=past(good()), series=series_json(platform=platform))
    assert done.returncode == code, done.stderr
    assert bool(code) == ("is not the title the record supports" in done.stderr)


def test_expired_record_puts_the_title_back_to_not_confirmed(tmp_path):
    assert run_lint(tmp_path / "a", record=STALE).returncode == 0
    html = wtw(title="Where to Watch X in India? Netflix, Seasons TBC")
    assert run_lint(tmp_path / "b", html=html, record=STALE).returncode == 1


def title_for(name, page=None, named=False):
    return node(f"c.whereToWatchTitle({json.dumps(name)}, {json.dumps(page)}, {json.dumps(named)})")


@pytest.mark.parametrize(
    "size, state",
    [(1, "Not Confirmed Yet"), (16, "Not Confirmed Yet"), (17, "Not Confirmed"), (20, "Not Confirmed"), (21, "Unconfirmed"), (22, "Unconfirmed"), (40, "Unconfirmed")],
)
def test_title_keeps_its_state_and_stays_under_60_when_the_name_allows(size, state):
    title = title_for("N" * size)
    assert title == f"Where to Watch {'N' * size} in India? {state}"
    assert len(title) < 60 or size > 22


@pytest.mark.parametrize(
    "named, size, state",
    [(True, 11, "Netflix, Seasons TBC"), (True, 30, "Netflix, Seasons TBC"), (False, 12, "Seasons Not Confirmed"), (False, 13, "Seasons TBC"), (False, 30, "Seasons TBC")],
)
def test_title_of_a_show_with_a_title_page(named, size, state):
    assert title_for("N" * size, {"service": "Netflix"}, named) == f"Where to Watch {'N' * size} in India? {state}"


def test_shared_names_are_told_apart_by_country(tmp_path):
    shows = [{"slug": s, "origin": o, "title": {"value": t}} for s, o, t in [("a", "United States", "Ghosts"), ("b", "United Kingdom", "Ghosts"), ("c", "Norway", "Ghosts"), ("d", "Norway", "Dag")]]
    assert node(f"{json.dumps(shows)}.map((s, i, all) => c.whereToWatchName(s, all))") == ["Ghosts (US)", "Ghosts (UK)", "Ghosts (Norway)", "Dag"]
    uk = {"y": series_json(origin="United Kingdom")}
    page = {"series/y/where-to-watch/index.html": wtw(title="Where to Watch X (UK) in India? Not Confirmed Yet", h1="Where to Watch X (UK) in India")}
    us = wtw(title="Where to Watch X (US) in India? Not Confirmed Yet", h1="Where to Watch X (US) in India")
    ok = run_lint(tmp_path / "a", html=us, others=uk, more=page)
    assert ok.returncode == 0, ok.stderr
    assert run_lint(tmp_path / "b", others=uk, more={"series/y/where-to-watch/index.html": wtw()}).returncode == 1


def test_where_to_watch_title_is_unique_across_the_site(tmp_path):
    same = {"series/y/where-to-watch/index.html": wtw(title="Where to Watch X (US) in India? Not Confirmed Yet", h1="Where to Watch X (US) in India")}
    us = wtw(title="Where to Watch X (US) in India? Not Confirmed Yet", h1="Where to Watch X (US) in India")
    done = run_lint(tmp_path / "a", html=us, others={"y": series_json()}, more=same)
    assert done.returncode == 1 and "duplicate title" in done.stderr
    done = run_lint(tmp_path / "b", more={"films/x/index.html": wtw()})
    assert done.returncode == 1 and "films/x/index.html" in done.stderr
    other = "<html><head><title>Browse</title></head></html>"
    assert run_lint(tmp_path / "c", more={"browse/index.html": other, "shows/index.html": other}).returncode == 0


@pytest.mark.parametrize("rel", ["index.html", "where-to-watch/index.html"])
@pytest.mark.parametrize("label, code", [("AMC", 0), ("HBO", 1), ("AMC and HBO", 1)])
def test_series_pages_name_the_network_in_the_wikidata_file(tmp_path, rel, label, code):
    html = wtw(body=NEUTRAL["body"] + f" It was made for {label}, per Wikidata.")
    done = run_lint(tmp_path, rel, html)
    assert done.returncode == code, done.stderr
    assert bool(code) == ("does not match original-network.json" in done.stderr)


def test_network_label_is_the_wikidata_row_in_readers_words():
    row = {"networks": ["BBC One", "CBC Television", "American Broadcasting Company"]}
    assert node(f"c.networkLabel({json.dumps(row)})") == "BBC One, CBC and ABC"
    assert node("[c.networkLabel(null), c.madeForLine(undefined), c.madeForLine({networks: []})]") == ["", "", ""]
    assert node('c.madeForLine({networks: ["AMC", "BBC"]})') == " Made for AMC and BBC, per Wikidata."


SERVICES = ["Netflix", "Prime Video", "Amazon Prime Video", "JioHotstar", "Disney+ Hotstar", "Hotstar", "Apple TV", "Apple TV+", "SonyLIV", "ZEE5", "HBO Max", "Lionsgate Play", "MGM+", "MX Player"]


@pytest.mark.parametrize("service", SERVICES)
@pytest.mark.parametrize("text", ["X is on {} India.", "X plays, {} in India.", "X, now streaming on {}.", "X is available on {}.", "{} India offers X."])
def test_every_service_is_caught_in_every_wording(service, text):
    claims = node(f"c.indiaClaims({json.dumps(' ' + text.format(service) + ' ')})")
    assert any(service in claim for claim in claims), claims


@pytest.mark.parametrize("field", ["where", "platform", "streaming_on", "available_on"])
@pytest.mark.parametrize("wrap", [lambda f: {f: "MUBI"}, lambda f: {"picks": [{f: {"value": "MUBI"}}]}])
def test_every_bare_home_field_is_caught(field, wrap):
    assert len(node(f"c.sourceClaims({json.dumps(wrap(field))})")) == 1
    assert node(f"c.sourceClaims({json.dumps({field + 'x': 'MUBI'})})") == []


def test_known_claim_is_one_exact_phrase_on_one_page(tmp_path):
    html = wtw(body="Now on JioHotstar India.")
    known = {"x/s1/index.html": ["on JioHotstar India"]}
    assert run_lint(tmp_path / "a", "s1/index.html", html, known=known).returncode == 0
    assert run_lint(tmp_path / "b", "s2/index.html", html, known=known).returncode == 1


def test_from_india_explainer_has_no_aggregator_or_home_claim():
    text = (ROOT / "data/explainers/from/where-to-watch-from-in-india.json").read_text(encoding="utf-8")
    assert not re.search(r"justwatch|prime video|9 of 10", text, re.I)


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


# Watch lists and source files outside data/series.
OPEN_LINE = "India streaming home not confirmed."
PAGE_LINE = "A title page exists on Netflix in India (read on 1 December 2026). Seasons and plan not confirmed."


def card(line, slug="x", kind="Series"):
    inner = f'<p class="pick-card__where"><span class="pick-card__type">{kind}</span><span>{line}</span></p>'
    return f'<li class="pick-card"><a href="/series/{slug}/">{inner}</a></li>' if slug else f'<li class="pick-card">{inner}</li>'


def run_watch(tmp_path, cards, record=None, extra="", head="", picks=None, files=None, page=True, known=None, net=False):
    lists = tmp_path / "data/recommendations"
    lists.mkdir(parents=True)
    (lists / "best.json").write_text(json.dumps({"slug": "best", "picks": picks if picks is not None else [{"title": "X"}] * len(cards)}))
    for rel, value in (files or {}).items():
        (tmp_path / "data" / rel).parent.mkdir(parents=True, exist_ok=True)
        (tmp_path / "data" / rel).write_text(json.dumps(value))
    if page:
        out = tmp_path / "site/out/watch/best/index.html"
        out.parent.mkdir(parents=True)
        out.write_text(f"<html><head>{head}</head><body><ol>{''.join(cards)}</ol><p>{extra}</p></body></html>")
    (tmp_path / "data/availability/in").mkdir(parents=True)
    (tmp_path / "data/availability/original-network.json").write_text(json.dumps(NET if net else {"series": {}}))
    (tmp_path / "data/series").mkdir()
    (tmp_path / "data/series/x.json").write_text(series_json())
    if record:
        (tmp_path / "data/availability/in/x.json").write_text(json.dumps(record))
    if known:
        (tmp_path / "data/availability/known-claims.json").write_text(json.dumps({"pages": known}))
    (tmp_path / "site/out/series").mkdir(parents=True)
    return subprocess.run(["node", str(LINT)], cwd=tmp_path / "site", capture_output=True, text=True)


def past(rec):
    rec["checks"][0]["fetched_at"] = "2026-11-30T10:00+05:30"
    return rec


@pytest.mark.parametrize(
    "line, record, net",
    [
        (OPEN_LINE, None, False),
        (OPEN_LINE + " Made for AMC, per Wikidata.", None, True),
        (OPEN_LINE + " Made for AMC, per Wikidata. Read the verdict →", None, True),
        (PAGE_LINE, past(good()), False),
        (PAGE_LINE.replace("A title page", "A title<!-- --> page") + " Made for AMC, per Wikidata.", past(good()), True),
    ],
)
def test_watch_cards_that_pass(tmp_path, line, record, net):
    done = run_watch(tmp_path, [card(line)], record, net=net)
    assert done.returncode == 0, done.stderr


STALE = past(good())
STALE["checks"][0]["fetched_at"] = "2026-01-01T10:00+05:30"


@pytest.mark.parametrize(
    "line, slug, record",
    [
        ("Streaming on Netflix", "x", None),
        ("Streaming on JioHotstar (HBO)", "x", past(good())),
        ("Streaming on Hulu", "x", None),
        ("Netflix", "x", None),
        ("", "x", None),
        (PAGE_LINE, "x", None),
        (PAGE_LINE, "x", STALE),
        (PAGE_LINE, "y", past(good())),
        (PAGE_LINE, None, past(good())),
        (PAGE_LINE.replace("Netflix", "JioHotstar"), "x", past(good())),
        (PAGE_LINE.replace(" Seasons and plan not confirmed.", ""), "x", past(good())),
        (OPEN_LINE, "x", past(good())),
        (OPEN_LINE + " Made for BBC One, per Wikidata.", "y", None),
        (OPEN_LINE + " On Netflix.", "x", None),
        (OPEN_LINE + " Made for AMC, per Wikidata.", "x", None),
    ],
)
def test_watch_cards_that_fail(tmp_path, line, slug, record):
    done = run_watch(tmp_path, [card(line, slug)], record)
    assert done.returncode == 1, done.stdout
    assert "problem(s)" in done.stderr and "card" in done.stderr


@pytest.mark.parametrize("made", ["", " Made for HBO, per Wikidata.", " Made for AMC and HBO, per Wikidata.", " Made for AMCX, per Wikidata.", " Made for AMC, per Wikidata. Made for HBO, per Wikidata."])
def test_watch_card_network_must_be_the_wikidata_row(tmp_path, made):
    done = run_watch(tmp_path, [card(OPEN_LINE + made)], net=True)
    assert done.returncode == 1 and "unsupported line" in done.stderr
    assert run_watch(tmp_path / "other", [card(OPEN_LINE + " Made for AMC, per Wikidata.", "y")], net=True).returncode == 1


@pytest.mark.parametrize(
    "over",
    [
        {"extra": "Every title here is available in India right now."},
        {"extra": "Both are available on Netflix India."},
        {"extra": "Netflix India provides dubbing."},
        {"extra": "X is available on Netflix."},
        {"extra": "Full catalogue now streaming on Netflix."},
        {"extra": "Now streaming on MX Player."},
        {"extra": "Streaming in India"},
        {"head": '<meta name="description" content="Available now: X is on Netflix India.">'},
        {"head": '<script type="application/ld+json">{"text":"Netflix India offers all titles."}</script>'},
        {"picks": []},
        {"picks": [{"title": "X"}, {"title": "Y"}]},
        {"page": False},
    ],
)
def test_watch_page_text_and_missing_cards_fail(tmp_path, over):
    done = run_watch(tmp_path, [card(OPEN_LINE)], **over)
    assert done.returncode == 1, done.stdout


def test_watch_page_line_cannot_excuse_other_text(tmp_path):
    done = run_watch(tmp_path, [card(PAGE_LINE)], past(good()), extra="X is now on Netflix in India.")
    assert done.returncode == 1 and 'claim "Netflix in India"' in done.stderr


@pytest.mark.parametrize(
    "rel, value, code",
    [
        ("episodes/x/S01E01.json", {"verdict_line": "Streams on JioHotstar India tonight."}, 1),
        ("episodes/x/S01E01.json", {"threads": [{"text": "X is available on Netflix."}]}, 1),
        ("episodes/x/S01E01.json", {"where": "Netflix"}, 1),
        ("episodes/x/S01E01.json", {"info": {"platform": {"value": "Netflix"}}}, 1),
        ("episodes/x/S01E01.json", {"recap": "Per JustWatch, yes."}, 1),
        ("episodes/x/S01E01.json", {"recap": "Where the story goes next, nobody knows."}, 0),
        ("recommendations/old/b.json", {"picks": [{"title": "X", "where": "Netflix"}]}, 1),
    ],
)
def test_source_files_outside_data_series(tmp_path, rel, value, code):
    done = run_watch(tmp_path, [card(OPEN_LINE)], files={rel: value})
    assert done.returncode == code, done.stderr + done.stdout


def test_known_claim_outside_series_is_one_phrase_on_one_path(tmp_path):
    text = "Streaming in India"
    known = {"/watch/best/index.html": [text]}
    assert run_watch(tmp_path / "a", [card(OPEN_LINE)], extra=text, known=known).returncode == 0
    assert run_watch(tmp_path / "b", [card(OPEN_LINE)], extra=text, known={"/watch/other/index.html": [text]}).returncode == 1
    both = run_watch(tmp_path / "c", [card(OPEN_LINE)], extra=text + ". X is available on Netflix.", known=known)
    assert both.returncode == 1


def test_watch_template_and_data_carry_no_platform_field():
    page = (ROOT / "site/app/watch/[slug]/page.tsx").read_text(encoding="utf-8")
    assert "watchCardLine(pickSeriesSlug(pick))" in page and "pick.where" not in page
    for path in (ROOT / "data/recommendations").glob("*.json"):
        assert all("where" not in pick for pick in json.loads(path.read_text(encoding="utf-8"))["picks"]), path


@pytest.mark.parametrize("path", sorted((ROOT / "site/public").rglob("*.svg")), ids=lambda p: str(p.relative_to(ROOT)))
def test_published_svgs_are_well_formed(path):
    import xml.dom.minidom

    xml.dom.minidom.parse(str(path))
