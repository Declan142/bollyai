import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { compareFilms } from "./film-order.mjs";

const film = (slug, score, extra = {}) => ({
  slug, status: "ott", date_modified: "2026-12-01T00:00:00+05:30",
  bollymeter: score ? { score } : null, box_office: { totals: {} }, ...extra
});
const lead = (...films) => films.sort(compareFilms)[0].slug;

test("an unscored film never leads over a scored one", () => {
  const scored = film("scored", 5.9);
  assert.equal(lead(film("newer", null, { date_modified: "2026-12-24T00:00:00+05:30" }), scored), "scored");
  assert.equal(lead(film("live", null, { status: "live" }), scored), "scored");
  const gross = { totals: { worldwide_gross_inr_cr: { value: { low: 900, high: 1000 } } } };
  assert.equal(lead(film("big", null, { box_office: gross }), scored), "scored");
});

test("between scored films a live run leads, then the newest release, then the newest edit", () => {
  assert.equal(lead(film("old", 8), film("live", 5, { status: "live" })), "live");
  assert.equal(lead(film("old", 8), film("new", 5, { date_modified: "2026-12-24T00:00:00+05:30" })), "new");
  const out = (value) => ({ release_date: { value } });
  assert.equal(lead(film("edited", 8, { ...out("2024-07-26"), date_modified: "2026-12-24T00:00:00+05:30" }), film("released", 5, out("2026-05-22"))), "released");
});

test("the committed catalogue leads with a scored film", () => {
  const dir = new URL("../../data/films/", import.meta.url);
  const films = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8")));
  assert.ok(films.sort(compareFilms)[0].bollymeter);
});
