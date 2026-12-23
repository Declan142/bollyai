#!/usr/bin/env python3
"""Fill release date with its country, director, cast and running time for every film, from Wikidata.

Date rule: two sources or no date. Wikidata's earliest US date (not withdrawn) must equal the first
"United States" date in the film box of the English Wikipedia article. If they differ, or the box names
no US date, no date is kept. A studio page listed in STUDIO beats both. India rows are not used: most only
repeat the US day (Zootopia 2 says 26 November 2025, but it opened in India on the 28th).
A date tied to a city, a state or a cinema does not count, because that is usually a premiere. The country is stored beside
the date (`release_date.place`), and pages never show a date without it.

Usage: python3 scripts/batch/film_facts_wikidata.py [--dry-run] [--cache FILE]
"""
from __future__ import annotations

import argparse
import json
import re
import time
import urllib.parse
import urllib.request
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

FILMS = Path(__file__).resolve().parents[2] / "data" / "films"
API = "https://www.wikidata.org/w/api.php?"
WIKIPEDIA = "https://en.wikipedia.org/w/api.php?"
US, MINUTE, ENGLISH = "Q30", "Q7727", "Q1860"
CAST_SHOWN = 6
# Dates read on the studio's own page: value, page, when it was read.
STUDIO = {
    "Q125975336": ("2026-02-06", "https://a24films.com/films/pillion", "2026-12-24T04:12:00+05:30"),
    "Q125971387": ("2025-10-24", "https://www.focusfeatures.com/bugonia", "2026-12-24T04:12:00+05:30"),
    "Q118996994": ("2026-07-10", "https://movies.disney.com/moana-2026", "2026-12-24T04:19:00+05:30"),
    # Inside Out 2
    "Q113877606": ("2024-06-14", "https://movies.disney.com/inside-out-2",
                   "2026-12-24T05:04:00+05:30"),
    # Moana 2
    "Q124457266": ("2024-11-27", "https://movies.disney.com/moana-2",
                   "2026-12-24T05:04:00+05:30"),
    # Tron: Ares
    "Q120237363": ("2025-10-10", "https://movies.disney.com/tron-ares",
                   "2026-12-24T05:04:00+05:30"),
    # Eternity
    "Q126203157": ("2025-11-26", "https://a24films.com/films/eternity",
                   "2026-12-24T05:04:00+05:30"),
    # Hamnet
    "Q122741016": ("2025-11-26", "https://www.focusfeatures.com/hamnet",
                   "2026-12-24T05:04:00+05:30"),
    # A Minecraft Movie
    "Q40083273": ("2025-04-04", "https://www.warnerbros.com/movies/minecraft-movie",
                   "2026-12-24T05:04:00+05:30"),
    # Frankenstein, select theaters; on Netflix from 7 November
    "Q124393045": ("2025-10-17", "https://www.netflix.com/tudum/features/new-fall-movies-on-netflix-2025",
                   "2026-12-24T05:04:00+05:30"),
    # KPop Demon Hunters
    "Q130268157": ("2025-06-20", "https://www.netflix.com/tudum/articles/kpop-demon-hunters-release-date-cast-news",
                   "2026-12-24T05:04:00+05:30"),
    # The Rip
    "Q131189949": ("2026-01-16", "https://www.netflix.com/tudum/articles/the-rip-first-look-photos-teaser",
                   "2026-12-24T05:04:00+05:30"),
    # Apex
    "Q132672651": ("2026-04-24", "https://www.netflix.com/tudum/articles/apex-charlize-theron-stunts",
                   "2026-12-24T05:04:00+05:30"),
    # The Punisher: One Last Kill
    "Q135411818": ("2026-05-12", "https://www.marvel.com/articles/tv-shows/a-marvel-television-special-presentation-the-punisher-one-last-kill-may-12-teaser-poster",
                   "2026-12-24T05:04:00+05:30"),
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


def film_boxes(qids: list[str]) -> dict[str, dict]:
    """The lead section of each film's English Wikipedia article, by Wikidata id."""
    titles = {e["sitelinks"]["enwiki"]["title"]: qid for qid, e in fetch(qids, "sitelinks").items() if "enwiki" in e["sitelinks"]}
    out, names = {}, list(titles)
    for start in range(0, len(names), 25):
        query = {"action": "query", "prop": "revisions", "rvprop": "content", "rvslots": "main", "rvsection": 0,
                 "titles": "|".join(names[start:start + 25]), "format": "json", "formatversion": 2}
        request = urllib.request.Request(WIKIPEDIA + urllib.parse.urlencode(query), headers={"User-Agent": "film-facts/1.0"})
        with urllib.request.urlopen(request, timeout=60) as response:
            for page in json.load(response)["query"]["pages"]:
                out[titles[page["title"]]] = {"title": page["title"], "text": page["revisions"][0]["slots"]["main"]["content"]}
        time.sleep(3)
    return out


def box_us_date(text: str) -> str | None:
    """First date the film box itself gives to the United States. A date with no country is not a US date."""
    start = re.search(r"\|\s*released\s*=", text)
    if not start:
        return None
    box = re.split(r"\n\s*\|\s*\w+\s*=", text[start.end():])[0]
    found = [f"{y}-{int(m):02}-{int(d):02}" for y, m, d, place in
             re.findall(r"(\d{4})\|\s*(\d{1,2})\|\s*(\d{1,2})\|([^|{}]*)", box) if "United States" in place]
    return min(found) if found else None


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
               "boxes": film_boxes(list(films)), "fetched_at": datetime.now(ZoneInfo("Asia/Kolkata")).isoformat(timespec="seconds")}
        if args.cache:
            args.cache.write_text(json.dumps(raw), encoding="utf-8")

    def name(pid: str) -> str | None:
        labels = raw["names"].get(pid, {}).get("labels", {})
        return (labels.get("en") or labels.get("mul") or {}).get("value")

    for path, film in files.items():
        qid = film["qid"]["value"]
        entity, at = raw["films"][qid], raw["fetched_at"]
        value, _ = release(entity)
        box = raw["boxes"].get(qid, {})
        before = film["release_date"].get("value")
        if qid in STUDIO:
            value, source, read_at = STUDIO[qid]
            second = None
        else:
            source, read_at = f"https://www.wikidata.org/wiki/{qid}#P577", at
            second = "https://en.wikipedia.org/wiki/" + box["title"].replace(" ", "_") if box else None
            if value is None or value != box_us_date(box.get("text", "")):
                value = second = None
        film["release_date"] = {"value": value, "place": "US" if value else None, "source": source, "second_source": second,
                                "fetched_at": read_at, "confidence": "verified" if value else "unverified"}
        film["credits"] = {
            "source": "wikidata", "source_url": f"https://www.wikidata.org/wiki/{qid}", "fetched_at": at,
            "director": [n for n in map(name, ids(entity, "P57")) if n],
            "cast": [n for n in map(name, ids(entity, "P161")[:CAST_SHOWN]) if n],
            "runtime_min": runtime(entity),
        }
        languages = ids(entity, "P364")
        note = "" if not languages or ENGLISH in languages else f" LANGUAGE {languages} file={film['original_language']['value']}"
        print(f"{film['title']['value'][:34]:35}{before} -> {value} | {film['credits']['director']} | "
              f"{len(film['credits']['cast'])} cast | {film['credits']['runtime_min']}{note}")
        if not args.dry_run:
            path.write_text(json.dumps(film, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
