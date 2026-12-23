// India availability truth gate, shared by the pages, the Ask index, the build lint and tests.
// A logged-out page read can prove one thing: the service's India site has a page for the title.
// It cannot prove which seasons play, or whether the base plan or a paid add-on is needed, so
// those fields must stay null and no page may say a title "streams on X in India".

export const RECORD_MAX_AGE_DAYS = 180;
const dayMs = 86_400_000;

// Service name -> the only URL shape accepted as first-party India evidence. Add a service
// here only after one of its India title pages has been opened and read.
const FIRST_PARTY = {
  Netflix: /^https:\/\/www\.netflix\.com\/in\/title\/\d+$/,
  JioHotstar: /^https:\/\/www\.hotstar\.com\/in\/shows\/([a-z0-9-]+)\/\d+$/,
  "Apple TV": /^https:\/\/tv\.apple\.com\/in\/show\/([a-z0-9-]+)\/umc\.cmc\.[a-z0-9]+$/
};
const squash = (s) => String(s).replace(/[^a-z0-9]/g, "");

const BANNED = /justwatch|imdb|letterboxd|themoviedb|tmdb/i;
const RESULTS = new Set(["title_page", "not_available_notice", "no_title_page"]);

// "2026-12-01T00:45+05:30" (seconds optional) -> epoch ms, NaN when malformed.
export function stamp(value) {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?\+05:30$/.test(value)) return NaN;
  return Date.parse(value);
}

const strings = (v) => Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === "string" && x.trim());

export function recordErrors(record, slug, now = Date.now()) {
  const errors = [];
  const bad = (m) => errors.push(`${slug}: ${m}`);
  if (!record || typeof record !== "object") return [`${slug}: not an object`];
  if (record.slug !== slug) bad("slug does not match file name");
  if (record.country !== "IN") bad("country must be IN");
  if (BANNED.test(JSON.stringify(record))) bad("banned aggregator source");
  if (/[–—]/.test(JSON.stringify(record))) bad("en/em dash");
  const checks = Array.isArray(record.checks) ? record.checks : [];
  if (!checks.length) bad("needs at least one check");
  for (const c of checks) {
    const shape = FIRST_PARTY[c?.service];
    const match = shape && String(c.url).match(shape);
    if (!shape) bad(`unknown service ${c?.service}`);
    else if (!match) bad(`not a first-party India URL: ${c.url}`);
    else if (match[1] && !squash(match[1]).includes(squash(slug))) bad(`URL is for another show: ${c.url}`);
    const at = stamp(c?.fetched_at);
    if (!Number.isFinite(at)) bad("check needs fetched_at with +05:30 time");
    else if (at > now) bad("check is dated in the future");
    if (!RESULTS.has(c?.result)) bad(`bad check result ${c?.result}`);
    if (typeof c?.page_says !== "string" || !c.page_says.trim()) bad("check needs page_says");
  }
  if (record.status === "title_page") {
    if (!newestCheck(record)) bad("title_page needs a title_page check on that service, with no newer contradiction");
    const s = record.season_scope;
    if (!s || s.confirmed !== null) bad("season_scope.confirmed must be null: a logged-out page cannot confirm seasons");
    if (!s || !(s.shown_on_page === null || (Array.isArray(s.shown_on_page) && s.shown_on_page.every(Number.isInteger)))) bad("season_scope.shown_on_page must be a list of season numbers or null");
    const plan = record.plan;
    if (!plan || plan.confirmed !== null) bad("plan.confirmed must be null: base plan or add-on is not shown on a logged-out page");
    if (!plan || typeof plan.page_cta !== "string" || !plan.page_cta) bad("plan.page_cta must quote the page");
    const l = record.languages_shown;
    if (l === undefined || (l !== null && !strings(l.audio) && !strings(l.subtitles))) bad("languages_shown must be null or list audio or subtitles");
  } else if (record.status === "unconfirmed") {
    if (checks.some((c) => c?.result === "title_page")) bad("unconfirmed record carries a title_page check");
  } else bad(`bad status ${record.status}`);
  return errors;
}

// The newest check on the recorded service, and only if it found the title page. A check at the
// same moment that contradicts it counts against it.
function newestCheck(record) {
  const mine = (Array.isArray(record.checks) ? record.checks : []).filter((c) => c?.service === record.service);
  const newest = Math.max(...mine.map((c) => stamp(c.fetched_at)));
  const latest = mine.filter((c) => stamp(c.fetched_at) === newest);
  return latest.length && latest.every((c) => c.result === "title_page") ? latest[0] : null;
}

// The service's India title page, while the read is fresh. Null means nothing is on file.
export function titlePage(record, now = Date.now()) {
  if (!record || record.status !== "title_page") return null;
  const check = newestCheck(record);
  if (!check || now - stamp(check.fetched_at) > RECORD_MAX_AGE_DAYS * dayMs) return null;
  return { service: record.service, url: check.url, checked_at: check.fetched_at, languages: record.languages_shown };
}

export function platformTokens(platform) {
  return String(platform)
    .split(/[/,&]|\band\b/i)
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
}

const canonical = (t) => ({ "amazon prime video": "prime video", "apple tv+": "apple tv" })[t] ?? t;

export function sameService(platform, service) {
  const tokens = platformTokens(platform).map(canonical);
  return tokens.length === 1 && tokens[0] === canonical(service.toLowerCase());
}

// A <title> may name a service only while a fresh title page is on file for exactly that
// service. Otherwise it is neutral. "Stream on" is never allowed.
export function titleMayNameService(platform, record, now = Date.now()) {
  const page = titlePage(record, now);
  return Boolean(page) && sameService(platform, page.service);
}

// The where-to-watch <title> and H1, used by the template and checked by the build lint.
// The H1 is the question and the title is the same question plus its honest state. The wording
// with the most detail that keeps the title under 60 characters wins; a name too long for all
// of them gets the shortest. No " | BollyAI" tail: it would push the state out of view.
export const TITLE_MAX = 59;
const COUNTRY_SHORT = { "United States": "US", "United Kingdom": "UK" };

// Two shows with one name are told apart by country: "Shameless (US)", "Shameless (UK)".
export function whereToWatchName(series, all) {
  const name = series.title.value;
  const shared = all.some((s) => s.slug !== series.slug && s.title.value === name);
  return shared ? `${name} (${COUNTRY_SHORT[series.origin] ?? series.origin})` : name;
}

export const whereToWatchHeading = (name) => `Where to Watch ${name} in India`;

// page is the fresh title page or null; named says the title may name its service.
export function whereToWatchTitle(name, page, named) {
  const states = !page
    ? ["Not Confirmed Yet", "Not Confirmed", "Unconfirmed"]
    : named
      ? [`${page.service}, Seasons TBC`]
      : ["Seasons Not Confirmed", "Seasons TBC"];
  const titles = states.map((state) => `${whereToWatchHeading(name)}? ${state}`);
  return titles.find((title) => title.length <= TITLE_MAX) ?? titles.at(-1);
}

// Same network, the name readers use.
const NETWORK_SHORT = { "American Broadcasting Company": "ABC", "CBC Television": "CBC" };

// "BBC One and HBO" from a data/availability/original-network.json row, "" without one.
export function networkLabel(row) {
  const names = (row?.networks ?? []).map((n) => NETWORK_SHORT[n] ?? n);
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

// A show counts as made for a service only when every network on its row is that service. With another
// network on the row, some seasons were made by someone else and the score may belong to them.
export const madeOnlyFor = (row, names) => Boolean(row?.networks?.length) && row.networks.every((n) => names.includes(n));

export const madeForLine = (row) => (networkLabel(row) ? ` Made for ${networkLabel(row)}, per Wikidata.` : "");

// Availability wording no page may carry, in any template or prose field.
const SERVICE = "(?:Amazon )?(?:Netflix|Prime Video|JioHotstar|Disney\\+ Hotstar|Hotstar|Apple TV\\+?|SonyLIV|ZEE5|HBO Max|Lionsgate Play|MGM\\+|MX Player)";
const CLAIMS = [
  / streams? (?:free with ads )?on ([^.:;?!"]{1,60}?) in India/g,
  / needs an? ([^.:;?!"]{1,60}?) (?:subscription|plan) in India/g,
  /(?<!Where to )Watch [^.:;?!"]{1,80}? on ([^.:;?!"]{1,60}?) in India -/g,
  /included with an? ([^.:;?!"]{1,60}?) subscription/g,
  /plays in full on ([^.:;?!"]{1,60})/g,
  /\d+ episodes? on [^.:;]{1,50}? from \d/g,
  /still dropping on [A-Z]/g,
  new RegExp(`\\bon (?:the )?${SERVICE} India\\b(?!['\u2019]s)`, "g"),
  new RegExp(`\\b${SERVICE} in India\\b`, "g"),
  new RegExp(`\\b[Ss]treaming (?:now )?on ${SERVICE}`, "g"),
  new RegExp(`\\b(?:is|are) (?:now |also |both )?available (?:to stream |to watch )?on ${SERVICE}`, "g"),
  new RegExp(`\\b${SERVICE} India (?:offers|provides|carries|streams|shows)\\b`, "g"),
  /\b(?:is|are) (?:all |now |currently )?available (?:to stream |to watch )?in India\b/g,
  /\b[Ss]treaming in India\b/g,
  /justwatch/gi
];

// Claims found in reader-visible text. "exists on X in India" is the one allowed sentence, and
// only when page (the fresh title page) is on that same service.
export function indiaClaims(text, page = null) {
  const found = [];
  for (const re of CLAIMS) {
    for (const m of text.matchAll(re)) {
      const allowed = page && m[0] === `${page.service} in India` && text.slice(0, m.index).endsWith("exists on ");
      if (!allowed) found.push(m[0].trim());
    }
  }
  return found;
}

// The one India line a watch-list card may carry, for the pick's own fresh title page (or none).
export function watchLine(page, dateText) {
  return page
    ? `A title page exists on ${page.service} in India (read on ${dateText}). Seasons and plan not confirmed.`
    : "India streaming home not confirmed.";
}

// Every string in a data file that feeds pages, titles or meta tags, as [json path, text].
function* everyString(value, at = "") {
  if (typeof value === "string") yield [at, value];
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) yield* everyString(v, at ? `${at}.${k}` : k);
}

// Source files that reach pages without passing through data/series: no availability prose, and
// no bare platform or where field for a template to turn into a claim.
export function sourceClaims(json) {
  const found = [];
  for (const [at, text] of everyString(json)) {
    if (/(?:^|\.)(?:where|platform|streaming_on|available_on)(?:\.|$)/.test(at)) found.push([at, `field "${at}"`]);
    for (const claim of new Set(indiaClaims(` ${text} `))) found.push([at, claim]);
  }
  return found;
}
