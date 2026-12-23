import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

const site = new URL("../", import.meta.url);
const filmsDir = new URL("../data/films/", site);
const films = readdirSync(filmsDir)
  .filter((file) => file.endsWith(".json"))
  .map((file) => JSON.parse(readFileSync(new URL(file, filmsDir), "utf8")));

test("every film date on file names its country, India or US", () => {
  assert.ok(films.length > 0);
  for (const { slug, release_date } of films) {
    if (release_date.value === null) assert.equal(release_date.place, null, slug);
    else {
      assert.match(release_date.value, /^\d{4}-\d\d-\d\d$/, slug);
      assert.ok(["India", "US"].includes(release_date.place), `${slug} has a date without a place`);
    }
  }
});

test("pages take film dates from filmRelease, which carries the place", () => {
  for (const dir of ["app", "components"]) {
    for (const file of readdirSync(new URL(`${dir}/`, site), { recursive: true })) {
      if (!/\.tsx?$/.test(file)) continue;
      const source = readFileSync(new URL(`${dir}/${file}`, site), "utf8");
      assert.doesNotMatch(source, /\b(?:film|lead|item)\.release_date\b/, `${dir}/${file} prints a film date without its place`);
    }
  }
});
