import assert from "node:assert/strict";
import test from "node:test";
import { stripMarks, tidyBlurb } from "./blurb.mjs";

test("a blurb cut mid-sentence ends at its last full sentence", () => {
  assert.equal(tidyBlurb("She arrives early. Nobody is ready. The writing turns every firs"), "She arrives early. Nobody is ready.");
});

test("a finished blurb is left alone", () => {
  for (const text of ["It lands.", "Does it land?", "He says \u201cno.\u201d", 'He says "no."']) assert.equal(tidyBlurb(text), text);
});

test("raw Markdown marks never reach the page", () => {
  assert.equal(tidyBlurb("**Emily** meets *Le Figaro*. Then **Syl"), "Emily meets Le Figaro.");
  assert.equal(stripMarks("a 2 * 3 grid"), "a 2 * 3 grid");
  assert.equal(stripMarks("**\u201cInsecure as F**k\u201d** and The End of the F***ing World"), "\u201cInsecure as F**k\u201d and The End of the F***ing World");
});

test("an initial or a title is not a sentence end, and a quote is not left open", () => {
  assert.equal(tidyBlurb("The case opens. It belongs to Dr. Reid and th"), "The case opens.");
  assert.equal(tidyBlurb("The case opens. She asks, \u201cWho is it? Tell m"), "The case opens.");
});

test("text with no full sentence is kept, not emptied", () => {
  assert.equal(tidyBlurb("A cold open with no stop"), "A cold open with no stop");
});
