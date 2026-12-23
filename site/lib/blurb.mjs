// Episode blurbs. The older drafting script copied the first 280 or 300 characters of a review,
// so many blurbs stop in the middle of a sentence and carry raw Markdown marks. This tidies the
// text for display: marks go, and an unfinished last sentence is dropped. No word is ever added.
const CLOSERS = `"'\u201d\u2019)\\]`;
const FINISHED = new RegExp(`[.!?\u2026][${CLOSERS}]*$`);
const SENTENCE_END = new RegExp(`[.!?\u2026][${CLOSERS}]*(?=\\s)`, "g");
const NOT_AN_END = /(?:\b(?:Mr|Mrs|Ms|Dr|St|Sr|Jr|Prof|Capt|Lt|Sgt|Det|Gen|vs|No)|\b[A-Z])\.$/;

const count = (text, mark) => text.split(mark).length - 1;
const balanced = (text) =>
  count(text, "\u201c") === count(text, "\u201d") && count(text, '"') % 2 === 0 && count(text, "(") === count(text, ")");

// Asterisks inside a word are part of a title ("Insecure as F**k") and stay.
export const dropBoldMarks = (text) => text.replace(/([^\W\d_]\*+[^\W\d_])|\*\*/g, (_, word) => word ?? "");

export function stripMarks(text) {
  return dropBoldMarks(text)
    .replace(/(^|[^\w*])\*(\S(?:[^*]*?\S)?)\*(?![\w*])/g, "$1$2")
    .replace(/(^|\s)\*(?=\S)/g, "$1");
}

export function tidyBlurb(raw) {
  if (typeof raw !== "string") return raw;
  const text = stripMarks(raw).trim();
  if (!text || FINISHED.test(text)) return text;
  const cuts = [...text.matchAll(SENTENCE_END)]
    .map((match) => text.slice(0, match.index + match[0].length))
    .filter((cut) => !NOT_AN_END.test(cut));
  return cuts.findLast(balanced) ?? cuts.at(-1) ?? text;
}
