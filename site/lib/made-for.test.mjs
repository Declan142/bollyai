import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { madeOnlyFor } from "./availability-core.mjs";

test("a show with another network on its row is not listed as made for a service", () => {
  assert.equal(madeOnlyFor({ networks: ["Syfy", "Amazon Prime Video"] }, ["Amazon Prime Video"]), false);
  assert.equal(madeOnlyFor({ networks: ["HBO", "HBO Max"] }, ["HBO", "HBO Max"]), true);
  assert.equal(madeOnlyFor({ networks: [] }, ["HBO"]), false);
  assert.equal(madeOnlyFor(null, ["HBO"]), false);
});

test("the shows two networks made stay out, on the real data", () => {
  const { series } = JSON.parse(readFileSync(new URL("../../data/availability/original-network.json", import.meta.url), "utf8"));
  for (const slug of ["the-expanse", "ripper-street"]) assert.equal(madeOnlyFor(series[slug], ["Amazon Prime Video", "Prime Video"]), false, slug);
  assert.equal(madeOnlyFor(series["criminal-minds"], ["Paramount+"]), false);
});
