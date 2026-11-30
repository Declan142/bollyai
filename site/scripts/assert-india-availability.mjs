// Build lint: no rendered series page or watch list, and no source file that feeds one outside
// data/series (data/recommendations, data/episodes), may say a title streams on a service in
// India. A fresh first-party record in data/availability/in allows only "a title page exists". Covers every
// page under site/out/series: hub, where-to-watch, seasons, episodes, explainers, endings,
// predictions; visible text, JSON-LD, the flight payload and meta tags.
import fs from "node:fs";
import path from "node:path";
import { indiaClaims, recordErrors, sourceClaims, titleMayNameService, titlePage, watchLine } from "../lib/availability-core.mjs";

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
// strip() drops meta tags, so their content is checked as text too.
const readable = (html) => ` ${strip(html)} . ${decode([...html.matchAll(/<meta[^>]+content="([^"]*)"/g)].map((m) => m[1]).join(" . "))}`;
function* htmlFiles(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) yield* htmlFiles(full);
    else if (e.name.endsWith(".html")) yield full;
  }
}

let pages = 0;
const pending = [];
function report(where, claims) {
  for (const claim of new Set(claims)) {
    if ((known[where] ?? []).includes(claim)) pending.push(`${where}: "${claim}"`);
    else problems.push(`${where}: unsupported India claim "${claim}"`);
  }
}
for (const file of htmlFiles(out)) {
  const rel = path.relative(out, file).split(path.sep).join("/");
  const slug = rel.split("/")[0];
  const jsonFile = path.join(data, "series", `${slug}.json`);
  if (!fs.existsSync(jsonFile)) continue;
  pages++;
  const html = fs.readFileSync(file, "utf8");
  const record = records.get(slug) ?? null;
  const page = titlePage(record);
  const text = readable(html);
  report(rel, indiaClaims(text, page));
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

// Watch lists. Each card may say one of two things, decided by the card's own series record.
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const lineFor = (page) => escape(watchLine(page, "@")).replace("@", "\\d{1,2} [A-Z][a-z]+ \\d{4}");
const netFile = path.join(data, "availability", "original-network.json");
const networks = fs.existsSync(netFile) ? readJson(netFile).series : {};
const listDir = path.join(data, "recommendations");
const lists = fs.existsSync(listDir) ? fs.readdirSync(listDir).filter((f) => f.endsWith(".json")) : [];
const watchOut = path.join(process.cwd(), "out", "watch");
for (const file of lists) {
  const slug = file.replace(/\.json$/, "");
  const rel = `/watch/${slug}/index.html`;
  const htmlFile = path.join(watchOut, slug, "index.html");
  if (!fs.existsSync(htmlFile)) {
    problems.push(`${rel}: page missing from the build`);
    continue;
  }
  const html = fs.readFileSync(htmlFile, "utf8");
  const cards = html.match(/<li class="pick-card">[\s\S]*?<\/li>/g) ?? [];
  const picks = readJson(path.join(listDir, file)).picks.length;
  if (cards.length !== picks) problems.push(`${rel}: found ${cards.length} cards for ${picks} picks`);
  for (const card of cards) {
    const own = card.match(/href="\/series\/([^/"]+)\/"/)?.[1] ?? "";
    const line = strip(card.match(/<p class="pick-card__where">([\s\S]*?)<\/p>/)?.[1] ?? "").trim();
    const m = line.match(new RegExp(`^(?:Series|Film) ${lineFor(titlePage(records.get(own) ?? null))}( Made for .+, per Wikidata\\.)?(?: Read the verdict →)?$`));
    if (!m) problems.push(`${rel}: card "${own || "no page"}" carries an unsupported line "${line}"`);
    else if (m[1] && !networks[own]?.networks?.length) problems.push(`${rel}: card "${own}" names a network with no Wikidata row`);
  }
}
// Whole text of every watch page, with only those checked sentences set aside.
for (const file of fs.existsSync(watchOut) ? htmlFiles(watchOut) : []) {
  pages++;
  const rel = `/watch/${path.relative(watchOut, file).split(path.sep).join("/")}`;
  const html = fs.readFileSync(file, "utf8");
  let text = readable(html);
  for (const own of new Set([...html.matchAll(/href="\/series\/([^/"]+)\/"/g)].map((m) => m[1]))) {
    const page = titlePage(records.get(own) ?? null);
    if (page) text = text.replace(new RegExp(lineFor(page), "g"), " ");
  }
  report(rel, indiaClaims(text));
}

// Source files that reach titles, meta tags and JSON-LD without passing through data/series.
let sources = 0;
function* jsonFiles(dir) {
  for (const e of fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) yield* jsonFiles(full);
    else if (e.name.endsWith(".json")) yield full;
  }
}
for (const dir of ["recommendations", "episodes"]) {
  for (const file of jsonFiles(path.join(data, dir))) {
    sources++;
    const rel = path.relative(data, file).split(path.sep).join("/");
    report(`/data/${rel}`, sourceClaims(readJson(file)).map(([, claim]) => claim));
  }
}

if (pending.length) console.warn(`India availability gate: ${pending.length} known claim(s) awaiting their own lane\n${pending.join("\n")}`);
if (problems.length) {
  console.error(`India availability gate: ${problems.length} problem(s)\n${problems.slice(0, 60).join("\n")}`);
  process.exitCode = 1; // let a long list flush before the process ends
} else console.log(`India availability gate: ${pages} pages and ${sources} source files checked, ${records.size} records, 0 problems`);
