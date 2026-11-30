// Build lint: no rendered series page may say a title streams on a service in India. A fresh
// first-party record in data/availability/in allows only "a title page exists". Covers every
// page under site/out/series: hub, where-to-watch, seasons, episodes, explainers, endings,
// predictions; visible text, JSON-LD, the flight payload and meta tags.
import fs from "node:fs";
import path from "node:path";
import { indiaClaims, recordErrors, titleMayNameService, titlePage } from "../lib/availability-core.mjs";

const out = path.join(process.cwd(), "out", "series");
const data = path.resolve(process.cwd(), "..", "data");
if (!fs.existsSync(out)) {
  console.error("site/out/series does not exist; run next build first.");
  process.exit(1);
}
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const recDir = path.join(data, "availability", "in");
const problems = [];
const records = new Map();
for (const file of fs.existsSync(recDir) ? fs.readdirSync(recDir).filter((f) => f.endsWith(".json")) : []) {
  const slug = file.replace(/\.json$/, "");
  const record = readJson(path.join(recDir, file));
  problems.push(...recordErrors(record, slug));
  if (!fs.existsSync(path.join(data, "series", file))) problems.push(`${slug}: record has no series file`);
  records.set(slug, record);
}
// Prose in files another lane owns, listed one exact phrase per page until that lane fixes it.
const knownFile = path.join(data, "availability", "known-claims.json");
const known = fs.existsSync(knownFile) ? readJson(knownFile).pages : {};

const decode = (s) => s.replace(/&#x27;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\\u0026|&amp;/g, "&");
const strip = (html) => decode(html.replace(/<!--.*?-->/g, "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ");
function* htmlFiles(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) yield* htmlFiles(full);
    else if (e.name.endsWith(".html")) yield full;
  }
}

let pages = 0;
const pending = [];
for (const file of htmlFiles(out)) {
  const rel = path.relative(out, file).split(path.sep).join("/");
  const slug = rel.split("/")[0];
  const jsonFile = path.join(data, "series", `${slug}.json`);
  if (!fs.existsSync(jsonFile)) continue;
  pages++;
  const html = fs.readFileSync(file, "utf8");
  const record = records.get(slug) ?? null;
  const page = titlePage(record);
  // strip() drops meta tags, so their content is checked as text too.
  const metas = decode([...html.matchAll(/<meta[^>]+content="([^"]*)"/g)].map((m) => m[1]).join(" . "));
  const text = ` ${strip(html)} . ${metas}`;
  for (const claim of new Set(indiaClaims(text, page))) {
    if ((known[rel] ?? []).includes(claim)) pending.push(`${rel}: "${claim}"`);
    else problems.push(`${rel}: unsupported India claim "${claim}"`);
  }
  if (rel === `${slug}/where-to-watch/index.html`) {
    const title = decode(html.match(/<title>([^<]*)/)?.[1] ?? "");
    const platform = readJson(jsonFile).platform.value;
    const named = title.match(/ in India - On (.+), Seasons Not Confirmed/)?.[1];
    if (/stream on/i.test(title) || (named && (!titleMayNameService(platform, record) || named !== page.service)))
      problems.push(`${rel}: title claims a service the record does not support: "${title}"`);
    if (!named && !/ in India - What Is Confirmed/.test(title)) problems.push(`${rel}: unexpected where-to-watch title: "${title}"`);
    if (page && (!html.includes(page.url) || !/Seasons are not confirmed/i.test(text))) problems.push(`${rel}: title-page record must link its source and say seasons are not confirmed`);
    if (!page && !/not confirmed where/i.test(text)) problems.push(`${rel}: page without a record must say the India home is not confirmed`);
  }
}
if (pending.length) console.warn(`India availability gate: ${pending.length} known claim(s) awaiting their own lane\n${pending.join("\n")}`);
if (problems.length) {
  console.error(`India availability gate: ${problems.length} problem(s)\n${problems.slice(0, 60).join("\n")}`);
  process.exitCode = 1; // let a long list flush before the process ends
} else console.log(`India availability gate: ${pages} pages checked, ${records.size} records, 0 problems`);
