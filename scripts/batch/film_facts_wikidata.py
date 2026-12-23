#!/usr/bin/env python3
"""Fill release date with its country, director, cast and running time for every film, from Wikidata.

Date rule: the earliest US date that Wikidata has not withdrawn, else no date. India rows are not used:
most only repeat the US day (Zootopia 2 says 26 November 2025, but it opened in India on the 28th).
A date tied to a city, a state or a cinema does not count, because that is usually a premiere. The country is stored beside
the date (`release_date.place`), and pages never show a date without it.

Usage: python3 scripts/batch/film_facts_wikidata.py [--dry-run] [--cache FILE]
"""
from __future__ import annotations

import argparse
import json
import time
import urllib.parse
import urllib.request
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

FILMS = Path(__file__).resolve().parents[2] / "data" / "films"
API = "https://www.wikidata.org/w/api.php?"
US, MINUTE, ENGLISH = "Q30", "Q7727", "Q1860"
CAST_SHOWN = 6
# Wikidata and Wikipedia give different US days for these (checked 24 Dec 2026), so no date is printed.
CONTESTED = {
    "Q40083273": "A Minecraft Movie: Wikidata 5 April 2025, Wikipedia 4 April 2025",
    "Q122741016": "Hamnet: Wikidata 27 November 2025, Wikipedia 26 November 2025",
    "Q124393045": "Frankenstein: Wikidata 7 November 2025 (Netflix), Wikipedia 17 October 2025 (cinemas)",
}
# The studio's own page beats Wikidata, which has a later US day for both (pages read 24 Dec 2026).
STUDIO = {
    "Q125975336": ("2026-02-06", "https://a24films.com/films/pillion", "2026-12-24T04:12:00+05:30"),
    "Q125971387": ("2025-10-24", "https://www.focusfeatures.com/bugonia", "2026-12-24T04:12:00+05:30"),
}


def fetch(ids: list[str], props: str) -> dict:
    out: dict = {}
    for start in range(0, len(ids), 50):
        query = {"action": "wbgetentities", "ids": "|".join(ids[start:start + 50]), "props": props,
                 "languages": "en|mul", "format": "json"}
        request = urllib.request.Request(API + urllib.parse.urlencode(query), headers={"User-Agent": "film-facts/1.0"})
        with urllib.request.urlopen(request, timeout=60) as response:
            out |= json.load(response)["entities"]
        time.sleep(6)  # the API answers 429 when asked faster
    return out


def claims(entity: dict, prop: str) -> list[dict]:
    rows = [c for c in entity.get("claims", {}).get(prop, [])
            if c["rank"] != "deprecated" and c["mainsnak"]["snaktype"] == "value"]
    return rows


def ids(entity: dict, prop: str) -> list[str]:
    return [c["mainsnak"]["datavalue"]["value"]["id"] for c in claims(entity, prop)]


def release(entity: dict) -> tuple[str | None, str | None]:
    dates: list[str] = []
    for claim in claims(entity, "P577"):
        value = claim["mainsnak"]["datavalue"]["value"]
        if value["precision"] != 11:
            continue
        for place in claim.get("qualifiers", {}).get("P291", []):
            if place["snaktype"] == "value" and place["datavalue"]["value"]["id"] == US:
                dates.append(value["time"][1:11])
    return (min(dates), "US") if dates else (None, None)


def runtime(entity: dict) -> int | None:
    """Only when Wikidata gives one length. Several lengths mean several cuts, so none is printed."""
    found = {round(float(c["mainsnak"]["datavalue"]["value"]["amount"])) for c in claims(entity, "P2047")
             if c["mainsnak"]["datavalue"]["value"]["unit"].endswith("/" + MINUTE)}
    return found.pop() if len(found) == 1 else None


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--cache", type=Path, help="reuse or write the raw answers here")
    args = parser.parse_args()
    files = {path: json.loads(path.read_text(encoding="utf-8")) for path in sorted(FILMS.glob("*.json"))}
    if args.cache and args.cache.exists():
        raw = json.loads(args.cache.read_text(encoding="utf-8"))
    else:
        films = fetch([film["qid"]["value"] for film in files.values()], "claims")
        people = sorted({pid for e in films.values() for pid in ids(e, "P57") + ids(e, "P161")[:CAST_SHOWN]})
        raw = {"films": films, "names": fetch(people, "labels"),
               "fetched_at": datetime.now(ZoneInfo("Asia/Kolkata")).isoformat(timespec="seconds")}
        if args.cache:
            args.cache.write_text(json.dumps(raw), encoding="utf-8")

    def name(pid: str) -> str | None:
        labels = raw["names"].get(pid, {}).get("labels", {})
        return (labels.get("en") or labels.get("mul") or {}).get("value")

    for path, film in files.items():
        qid = film["qid"]["value"]
        entity, at = raw["films"][qid], raw["fetched_at"]
        value, place = (None, None) if qid in CONTESTED else release(entity)
        source, read_at = f"https://www.wikidata.org/wiki/{qid}#P577", at
        if qid in STUDIO:
            (value, source, read_at), place = STUDIO[qid], "US"
        before = film["release_date"].get("value")
        film["release_date"] = {"value": value, "place": place, "source": source, "fetched_at": read_at,
                                "confidence": "verified" if value else "unverified"}
        film["credits"] = {
            "source": "wikidata", "source_url": f"https://www.wikidata.org/wiki/{qid}", "fetched_at": at,
            "director": [n for n in map(name, ids(entity, "P57")) if n],
            "cast": [n for n in map(name, ids(entity, "P161")[:CAST_SHOWN]) if n],
            "runtime_min": runtime(entity),
        }
        languages = ids(entity, "P364")
        note = "" if not languages or ENGLISH in languages else f" LANGUAGE {languages} file={film['original_language']['value']}"
        print(f"{film['title']['value'][:34]:35}{before} -> {value} {place} | {film['credits']['director']} | "
              f"{len(film['credits']['cast'])} cast | {film['credits']['runtime_min']}{note}")
        if not args.dry_run:
            path.write_text(json.dumps(film, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
