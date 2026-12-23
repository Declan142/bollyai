"""L5 calendar truth: no row publishes on a catalogue page alone, old archives obey the same rule."""
import json
from pathlib import Path
import sys

REPO_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO_ROOT / "engine" / "fetchers"))

import ott_announcements as oa  # noqa: E402

DATA = REPO_ROOT / "data"


def ann(sources, platform="Netflix", date="2026-12-04"):
    return oa.announcement_from_dict({"id": "x", "title": "X", "platform": platform, "date": date, "sources": sources})


def test_single_wikidata_row_is_rejected_whatever_its_type():
    for kind in ("press", "catalogue", "trade", "official_social"):
        row = ann([{"name": "Wikidata", "url": "https://www.wikidata.org/wiki/Q141182280", "type": kind}])
        assert oa.verified_receipts(row) == (), kind


def test_wikipedia_list_page_typed_as_press_is_rejected():
    row = ann([{"name": "Wikipedia", "url": "https://en.wikipedia.org/wiki/List_of_Netflix_original_films_(since_2026)", "type": "press"}])
    assert oa.verified_receipts(row) == ()


def test_wikidata_plus_one_trade_is_still_not_enough():
    row = ann([
        {"name": "Wikidata", "url": "https://www.wikidata.org/wiki/Q1", "type": "catalogue"},
        {"name": "Deadline", "url": "https://deadline.com/2026/12/x/", "type": "trade"},
    ])
    assert oa.verified_receipts(row) == ()


def test_platform_first_party_page_passes():
    row = ann([{"name": "Netflix Tudum", "url": "https://www.netflix.com/tudum/articles/new-on-netflix", "type": "press"}])
    assert len(oa.verified_receipts(row)) == 1


def test_every_committed_archive_entry_passes_the_rule():
    assert oa.audit_week_archives(DATA, write=False) == []
    calendar = json.loads((DATA / "ott" / "calendar.json").read_text(encoding="utf8"))
    for entry in calendar["entries"]:
        row = oa.announcement_from_dict({"id": entry["id"], "title": "t", "platform": oa.unwrap_claim(entry["platform"]), "date": oa.unwrap_claim(entry["release_date"]), "sources": entry["sources"]})
        assert oa.verified_receipts(row), entry["id"]


def test_audit_drops_a_stale_wikidata_entry_and_fixes_the_count(tmp_path):
    archive = tmp_path / "ott" / "calendar"
    archive.mkdir(parents=True)
    bad = {"id": "film-bad", "platform": {"value": "Netflix"}, "release_date": {"value": "2026-10-09"}, "title": {"value": "Bad"},
           "sources": [{"name": "Wikidata", "url": "https://www.wikidata.org/wiki/Q1", "type": "press"}]}
    good = {"id": "film-good", "platform": {"value": "Netflix"}, "release_date": {"value": "2026-10-09"}, "title": {"value": "Good"},
            "sources": [{"name": "Netflix Tudum", "url": "https://www.netflix.com/tudum/articles/x", "type": "press"}]}
    path = archive / "2026-W41.json"
    path.write_text(json.dumps({"week": {"entry_count": 2}, "entries": [bad, good]}))
    dropped = oa.audit_week_archives(tmp_path)
    saved = json.loads(path.read_text())
    assert [d["id"] for d in dropped] == ["film-bad"]
    assert [e["id"] for e in saved["entries"]] == ["film-good"] and saved["week"]["entry_count"] == 1


def test_14th_and_cliff_booth_carry_netflix_tudum_dates():
    rows = {r["id"]: r for r in json.loads((DATA / "ott" / "announcements.json").read_text(encoding="utf8"))}
    assert rows["film-14th"]["date"] == "2026-12-04"
    assert rows["film-the-further-mis-adventures-of-cliff-booth"]["date"] == "2026-12-23"
    for key in ("film-14th", "film-the-further-mis-adventures-of-cliff-booth"):
        assert oa.verified_receipts(oa.announcement_from_dict(rows[key])), key


def test_new_december_rows_cite_dated_per_title_pages_not_the_rolling_monthly_list():
    rows = json.loads((DATA / "ott" / "announcements.json").read_text(encoding="utf8"))
    for row in rows:
        if row["id"] in ("film-14th", "film-the-further-mis-adventures-of-cliff-booth", "series-emily-in-paris-s6"):
            for source in row["sources"]:
                assert not source["url"].endswith("/tudum/articles/new-on-netflix"), row["id"]
    ids = {r["id"] for r in rows}
    assert "film-ray-gunn" not in ids
    for key in ("film-14th", "film-the-further-mis-adventures-of-cliff-booth", "series-emily-in-paris-s6", "series-neuromancer"):
        row = next(r for r in rows if r["id"] == key)
        assert "not India-specific" in row["sources"][0]["name"], key


def _bad(i):
    return {"id": f"bad-{i}", "platform": {"value": "Netflix"}, "release_date": {"value": "2026-10-09"}, "title": {"value": f"B{i}"},
            "sources": [{"name": "Wikidata", "url": "https://www.wikidata.org/wiki/Q1", "type": "press"}]}


def _good(i=0):
    return {"id": f"good-{i}", "platform": {"value": "Netflix"}, "release_date": {"value": "2026-10-09"}, "title": {"value": "G"},
            "sources": [{"name": "Netflix Tudum", "url": "https://www.netflix.com/tudum/articles/x", "type": "press"}]}


def _write_archive(root, entries):
    archive = root / "ott" / "calendar"
    archive.mkdir(parents=True, exist_ok=True)
    path = archive / "2026-W41.json"
    path.write_text(json.dumps({"week": {"entry_count": len(entries)}, "entries": entries}))
    return path


def test_audit_aborts_with_nothing_written_when_publisher_map_is_empty(tmp_path, monkeypatch):
    path = _write_archive(tmp_path, [_good(i) for i in range(16)])
    before = path.read_text()
    monkeypatch.setattr(oa, "PUBLISHERS", {"platforms": {}, "aliases": {}, "trades": []})
    import pytest
    with pytest.raises(oa.ArchiveAuditAbort):
        oa.audit_week_archives(tmp_path)
    assert path.read_text() == before


def test_audit_aborts_above_the_cap_and_when_everything_would_go(tmp_path):
    import pytest
    path = _write_archive(tmp_path, [_good()] + [_bad(i) for i in range(4)])
    before = path.read_text()
    with pytest.raises(oa.ArchiveAuditAbort):
        oa.audit_week_archives(tmp_path)
    assert path.read_text() == before
    path = _write_archive(tmp_path, [_bad(0), _bad(1)])
    before = path.read_text()
    with pytest.raises(oa.ArchiveAuditAbort):
        oa.audit_week_archives(tmp_path)
    assert path.read_text() == before


def test_audit_tolerates_malformed_rows_and_keeps_them(tmp_path):
    weird = ["not a dict", None, {"id": "no-sources"}, {"id": "s", "sources": "oops", "platform": 5}]
    path = _write_archive(tmp_path, [_good(), _bad(0)] + weird)
    dropped = oa.audit_week_archives(tmp_path)
    saved = json.loads(path.read_text())["entries"]
    assert "bad-0" in [d["id"] for d in dropped]
    assert "not a dict" in saved and None in saved and _good() in saved


def test_regen_exits_nonzero_and_writes_nothing_when_audit_aborts(tmp_path, monkeypatch, capsys):
    sys.path.insert(0, str(REPO_ROOT / "engine"))
    import regen_ott_weekly as regen
    (tmp_path / "ott").mkdir(exist_ok=True)
    (tmp_path / "ott" / "announcements.json").write_text("[]")
    path = _write_archive(tmp_path, [_good()] + [_bad(i) for i in range(4)])
    before = path.read_text()
    code = regen.main(["--data-dir", str(tmp_path), "--no-fetch", "--today", "2026-12-01"])
    assert code == 1 and path.read_text() == before
    assert not (tmp_path / "ott" / "calendar.json").exists()


def test_regen_with_fetch_on_aborts_before_the_registry_is_touched(tmp_path, monkeypatch):
    sys.path.insert(0, str(REPO_ROOT / "engine"))
    import regen_ott_weekly as regen
    (tmp_path / "ott").mkdir(exist_ok=True)
    registry = tmp_path / "ott" / "announcements.json"
    registry.write_text("[]")
    path = _write_archive(tmp_path, [_good()] + [_bad(i) for i in range(4)])
    before = path.read_text()
    called = []
    monkeypatch.setattr(regen, "fetch_western_ott", lambda **kw: called.append(1) or [{"id": "new", "platform": "Netflix", "date": "2026-12-02", "title": "N", "origin": "fetched", "sources": []}])
    code = regen.main(["--data-dir", str(tmp_path), "--today", "2026-12-01"])
    assert code == 1 and not called
    assert registry.read_text() == "[]" and path.read_text() == before


def test_harry_potter_date_stands_without_the_india_home_source():
    """JioStar's page shows where HBO Max is in India, not the premiere date, so two trades must carry the date alone."""
    rows = {r["id"]: r for r in json.loads((DATA / "ott" / "announcements.json").read_text(encoding="utf8"))}
    row = rows["series-harry-potter-s1"]
    assert "JioHotstar" in row["sources"][0]["name"]
    trades = [s for s in row["sources"] if s["type"] == "trade"]
    assert len(oa.verified_receipts(ann(trades, platform=row["platform"], date=row["date"]))) == 2
