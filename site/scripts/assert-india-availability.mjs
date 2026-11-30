// Build lint: no rendered series page may name an India streaming home without a fresh
// first-party record in data/availability/in. Runs on site/out after next build.
import fs from "node:fs";
import path from "node:path";
import { confirmedHome, recordErrors, titleProblem } from "../lib/availability-core.mjs";

const out = path.join(process.cwd(), "out", "series");
const data = path.resolve(process.cwd(), "..", "data");
if (!fs.existsSync(out)) {
  console.error("site/out/series does not exist; run next build first.");
  process.exit(1);
}
const recDir = path.join(data, "availability", "in");
const problems = [];
const records = new Map();
for (const file of fs.existsSync(recDir) ? fs.readdirSync(recDir).filter((f) => f.endsWith(".json")) : []) {
  const slug = file.replace(/\.json$/, "");
  const record = JSON.parse(fs.readFileSync(path.join(recDir, file), "utf8"));
  problems.push(...recordErrors(record, slug));
  if (!fs.existsSync(path.join(data, "series", file))) problems.push(`${slug}: record has no series file`);
  records.set(slug, record);
}

// Text as a reader sees it, plus script bodies, so JSON-LD and the flight payload are covered.
const strip = (html) => html.replace(/<!--.*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;|&apos;/g, "'").replace(/\\u0026|&amp;/g, "&").replace(/\s+/g, " ");
const CLAIMS = [
  / streams (?:free with ads )?on ([^.:;?!"]{1,60}?) in India/g,
  / needs an? ([^.:;?!"]{1,60}?) subscription in India/g,
  /(?<!Where to )Watch [^.:;?!"]{1,80}? on ([^.:;?!"]{1,60}?) in India -/g,
  /included with an? ([^.:;?!"]{1,60}?) subscription/g,
  /plays in full on ([^.:;?!"]{1,60})/g
];

let pages = 0;
for (const slug of fs.readdirSync(out)) {
  for (const rel of ["index.html", "where-to-watch/index.html"]) {
    const file = path.join(out, slug, rel);
    if (!fs.existsSync(file)) continue;
    const jsonFile = path.join(data, "series", `${slug}.json`);
    if (!fs.existsSync(jsonFile)) continue;
    pages++;
    const html = fs.readFileSync(file, "utf8");
    const record = records.get(slug) ?? null;
    const home = confirmedHome(record);
    // strip() drops meta tags, so their content is checked as text too.
    const metas = [...html.matchAll(/<meta[^>]+content="([^"]*)"/g)].map((m) => m[1]).join(" . ");
    const text = ` ${strip(html)} . ${strip(metas)}`;
    for (const re of CLAIMS) {
      for (const m of text.matchAll(re)) {
        if (home && m[1].trim() === home.service && m[0].startsWith(" streams on")) continue;
        problems.push(`${slug}/${rel}: unsupported India claim "${m[0].trim()}"`);
      }
    }
    for (const script of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
      const ld = JSON.parse(script[1]);
      for (const q of ld["@type"] === "FAQPage" ? ld.mainEntity : []) {
        if (!home && / streams on | is (?:available|included) (?:on|with) /.test(q.acceptedAnswer.text) && /watch|which service/i.test(q.name))
          problems.push(`${slug}/${rel}: FAQ JSON-LD claims a home: "${q.acceptedAnswer.text.slice(0, 90)}"`);
      }
    }
    if (rel !== "index.html") {
      const title = (html.match(/<title>([^<]*)/)?.[1] ?? "").replace(/&amp;/g, "&");
      const platform = JSON.parse(fs.readFileSync(jsonFile, "utf8")).platform.value;
      if (titleProblem(platform, record) && title.includes(`Stream on ${platform}`))
        problems.push(`${slug}/${rel}: title still says "Stream on ${platform}"`);
      if (home && (!html.includes(home.url) || !title.includes("Stream on")))
        problems.push(`${slug}/${rel}: confirmed page must link its source and say so in the title`);
    }
  }
}
if (problems.length) {
  console.error(`India availability gate: ${problems.length} problem(s)\n${problems.slice(0, 60).join("\n")}`);
  process.exit(1);
}
console.log(`India availability gate: ${pages} pages checked, ${records.size} records, 0 problems`);
